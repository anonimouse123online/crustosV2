import { prisma } from '../db.js';
import { AppError } from '../errors.js';
import { assertBranchRecordAccess } from '../middleware/auth.js';

const dec = x => Number(x ?? 0);
const positive = (x, field) => { if (!Number.isFinite(Number(x)) || Number(x) <= 0) throw new AppError(400, `${field} must be greater than zero`, 'INVALID_QUANTITY'); return Number(x); };
export function assertInventoryItemBranch(itemBranchId, movementBranchId) {
  if (!movementBranchId) throw new AppError(400, 'A branch is required for every inventory movement', 'BRANCH_REQUIRED');
  if (itemBranchId && itemBranchId !== movementBranchId) throw new AppError(403, 'Inventory item belongs to another branch', 'BRANCH_FORBIDDEN');
}

export async function createSaleInTransaction(tx, input, user, { transactionDate = new Date() } = {}) {
  if (!user?.sub || !user.role) throw new AppError(401, 'Authentication required', 'UNAUTHENTICATED');
  if (!['admin', 'manager', 'owner', 'cashier'].includes(user.role)) throw new AppError(403, 'Permission denied', 'FORBIDDEN');
  const branchId = user.operationalBranchId || user.branchId || null;
  if (!branchId) throw new AppError(403, 'This account has no valid operational bakery assignment.', 'OPERATIONAL_BRANCH_REQUIRED');
  if (input.branchId && input.branchId !== branchId) throw new AppError(403, 'Sales can only be recorded for the account operational bakery.', 'BRANCH_FORBIDDEN');
  if (user.authorizedBranchIds && !user.authorizedBranchIds.includes(branchId)) throw new AppError(403, 'Branch access denied', 'BRANCH_FORBIDDEN');
  assertBranchRecordAccess(user, branchId);

  const prior = input.idempotencyKey ? await tx.saleTransaction.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: { items: true, branch: true } }) : null;
  if (prior) {
    // A globally unique key is only a lookup token. Never let it authorize access
    // to a different branch or silently replay a different sale request.
    if (prior.branchId !== branchId) throw new AppError(409, 'Idempotency key conflicts with an existing sale.', 'IDEMPOTENCY_CONFLICT');
    assertBranchRecordAccess(user, prior.branchId);
    if (!matchesSaleRetry(prior, input)) throw new AppError(409, 'Idempotency key conflicts with an existing sale.', 'IDEMPOTENCY_CONFLICT');
    return prior;
  }
  if (!input.items?.length) throw new AppError(400, 'At least one sale item is required');
  const ids = input.items.map(i => i.productId);
  const products = await tx.product.findMany({ where: { id: { in: ids }, status: 'active' } });
  if (products.length !== new Set(ids).size) throw new AppError(400, 'One or more products are unavailable');
  if (products.some(product => product.branchId && product.branchId !== branchId)) throw new AppError(403, 'Product belongs to another branch', 'BRANCH_FORBIDDEN');
  const items = input.items.map(i => {
    const product = products.find(p => p.id === i.productId);
    const quantity = positive(i.quantity, 'quantity');
    const price = dec(product.sellingPrice);
    return { productId: product.id, productNameSnapshot: product.name, quantity, unitPrice: price, discountAmount: 0, subtotal: Number((price * quantity).toFixed(2)) };
  });
  const subtotal = Number(items.reduce((a, i) => a + i.subtotal, 0).toFixed(2));
  const discountRate = ['senior', 'pwd'].includes(input.discountType) ? 0.2 : input.discountType === 'promotional' ? Math.min(100, Math.max(0, input.promoDiscount || 0)) / 100 : 0;
  const discountAmount = Number((subtotal * discountRate).toFixed(2));
  const settings = await tx.appSetting.findFirst({ orderBy: { createdAt: 'desc' } });
  const taxAmount = Number(((subtotal - discountAmount) * (dec(settings?.taxRate ?? 12) / 100)).toFixed(2));
  const total = Number((subtotal - discountAmount + taxAmount).toFixed(2));
  const tendered = Number(input.amountTendered ?? total);
  if (input.paymentMethod === 'cash' && tendered < total) throw new AppError(400, 'Insufficient payment');
  const sale = await tx.saleTransaction.create({ data: {
    idempotencyKey: input.idempotencyKey, branchId, transactionNumber: input.transactionNumber || `TXN-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
    cashierId: user.sub || undefined, cashierName: user.fullName || input.cashierName, customerName: input.customerName,
    transactionDate, transactionTime: transactionDate.toTimeString().slice(0,8),
    items: { create: items }, subtotal, discountAmount, discountType: input.discountType || 'none', taxAmount, totalAmount: total,
    paymentMethod: input.paymentMethod, amountTendered: tendered, changeAmount: Math.max(0, tendered-total), loyaltyPointsEarned: Math.floor(total/100),
  }, include: { items: true, branch: true } });

  for (const [index, item] of items.entries()) {
    const product = products.find(row => row.id === item.productId);
    await postInventoryTransaction(tx, {
      itemType: 'product', itemId: item.productId, transactionType: 'sale', quantity: item.quantity,
      branchId, unit: product.unit, unitCost: product.costPrice == null ? undefined : dec(product.costPrice),
      referenceId: sale.id, referenceType: 'sale',
      idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:sale-item:${index}` : undefined,
      transactionDate, createdById: user.sub,
    });
  }

  return sale;
}

export async function createSale(input, user) {
  const create = () => prisma.$transaction(tx => createSaleInTransaction(tx, input, user), { isolationLevel: 'Serializable' });
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await create();
    } catch (error) {
      // Concurrent serializable transactions may lose either at the global
      // idempotency index or at PostgreSQL's serialization check. Retry the
      // authenticated read path so the loser returns the winner's sale.
      const retryable = error.code === 'P2002' || error.code === 'P2034';
      if (!retryable || !input.idempotencyKey || attempt >= 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 10 * (attempt + 1)));
    }
  }
}

function matchesSaleRetry(prior, input) {
  if (prior.paymentMethod !== input.paymentMethod || prior.discountType !== (input.discountType || 'none')) return false;
  if (input.transactionNumber && prior.transactionNumber !== input.transactionNumber) return false;
  if (input.amountTendered !== undefined && Number(prior.amountTendered) !== Number(input.amountTendered)) return false;

  const requested = (input.items || []).map(item => `${item.productId}:${Number(item.quantity)}`).sort();
  const recorded = (prior.items || []).map(item => `${item.productId}:${Number(item.quantity)}`).sort();
  if (requested.length !== recorded.length || requested.some((item, index) => item !== recorded[index])) return false;

  if (input.discountType === 'promotional') {
    const expectedDiscount = Number((Number(prior.subtotal) * (Math.min(100, Math.max(0, input.promoDiscount || 0)) / 100)).toFixed(2));
    if (Number(prior.discountAmount) !== expectedDiscount) return false;
  }
  return true;
}

export async function receivePurchaseOrderInTransaction(tx, id, user) {
  const po = await tx.purchaseOrder.findUnique({ where: { id }, include: { items: true } });
  if (!po) throw new AppError(404, 'Purchase order not found');
  if (!po.branchId) throw new AppError(409, 'Purchase order has no branch assignment and cannot update branch stock');
  if (user.role === 'admin' && user.branchId && po.branchId !== user.branchId) throw new AppError(403, 'Purchase order does not match the selected branch context.', 'BRANCH_FORBIDDEN');
  if (user.role === 'admin' && !user.branchId) throw new AppError(403, 'Select a permitted branch before receiving purchases.', 'BRANCH_CONTEXT_REQUIRED');
  if (user.role !== 'admin' && po.branchId !== user.branchId) throw new AppError(403, 'Branch access denied');
  if (user.role === 'owner' && !(await tx.branch.findFirst({ where: { id: po.branchId, ownerId: user.sub } }))) throw new AppError(403, 'Branch access denied');
  if (po.status === 'received') return po;
  if (!['submitted','confirmed','partially_received'].includes(po.status)) throw new AppError(409, 'Purchase order is not ready to receive');
  for (const item of po.items) {
    const remaining = dec(item.quantity) - dec(item.receivedQuantity);
    if (remaining <= 0) continue;
    const ingredient = await tx.ingredient.findUnique({ where: { id: item.ingredientId }, select: { branchId: true, unit: true } });
    if (!ingredient || (ingredient.branchId && ingredient.branchId !== po.branchId)) throw new AppError(403, 'Purchase item belongs to another branch');
    if (item.unit !== ingredient.unit) throw new AppError(409, `Purchase unit for ${item.ingredientNameSnapshot} must match the ingredient stock unit (${ingredient.unit}); unit conversion is not configured.`, 'INVENTORY_UNIT_MISMATCH');
    await tx.branchInventoryBalance.upsert({
      where: { branchId_ingredientId: { branchId: po.branchId, ingredientId: item.ingredientId } },
      create: { branchId: po.branchId, ingredientId: item.ingredientId, quantity: remaining },
      update: { quantity: { increment: remaining }, updatedAt: new Date() },
    });
    await tx.purchaseOrderItem.update({ where: { id: item.id }, data: { receivedQuantity: item.quantity } });
    await tx.inventoryTransaction.create({ data: { branchId: po.branchId, itemType: 'ingredient', ingredientId: item.ingredientId, itemNameSnapshot: item.ingredientNameSnapshot, transactionType: 'purchase_receipt', quantity: remaining, unit: item.unit, unitCost: item.unitPrice, referenceId: po.id, referenceType: 'purchase_order', createdById: user.sub } });
  }
  return tx.purchaseOrder.update({ where: { id }, data: { status: 'received', receivedAt: new Date() }, include: { items: true } });
}

export async function receivePurchaseOrder(id, user) {
  return prisma.$transaction(tx => receivePurchaseOrderInTransaction(tx, id, user), { isolationLevel: 'Serializable' });
}

export async function postInventoryTransaction(tx, input) {
  const linkField = input.itemType === 'ingredient' ? { ingredientId: input.itemId } : { productId: input.itemId };
  if (input.idempotencyKey) {
    const prior = await tx.inventoryTransaction.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (prior) return prior;
  }
  const model = input.itemType === 'ingredient' ? tx.ingredient : tx.product;
  const item = await model.findUnique({ where: { id: input.itemId } });
  if (!item) throw new AppError(404, 'Inventory item not found');
  assertInventoryItemBranch(item.branchId, input.branchId);
  if (input.itemType === 'ingredient' && input.unit && input.unit !== item.unit) throw new AppError(400, `Inventory quantity must use the ingredient's catalog unit (${item.unit}).`, 'INVENTORY_UNIT_MISMATCH');
  const signed = ['purchase_receipt','production_in','transfer_in','opening','adjustment'].includes(input.transactionType) ? 1 : ['sale','production_out','transfer_out','waste','adjustment_out'].includes(input.transactionType) ? -1 : 0;
  if (signed && input.itemType === 'ingredient') {
    const where = { branchId_ingredientId: { branchId: input.branchId, ingredientId: input.itemId } };
    if (signed < 0) {
      const changed = await tx.branchInventoryBalance.updateMany({
        where: { branchId: input.branchId, ingredientId: input.itemId, quantity: { gte: Number(input.quantity) } },
        data: { quantity: { decrement: Number(input.quantity) }, updatedAt: new Date() },
      });
      if (!changed.count) throw new AppError(409, 'Insufficient branch stock');
    } else {
      await tx.branchInventoryBalance.upsert({ where, create: { branchId: input.branchId, ingredientId: input.itemId, quantity: input.quantity }, update: { quantity: { increment: Number(input.quantity) }, updatedAt: new Date() } });
    }
  }
  return tx.inventoryTransaction.create({ data: { ...linkField, branchId: input.branchId || null, itemType: input.itemType, itemNameSnapshot: item.name, transactionType: input.transactionType, quantity: input.quantity, unit: input.unit || item.unit, unitCost: input.unitCost, referenceId: input.referenceId, referenceType: input.referenceType, notes: input.notes, idempotencyKey: input.idempotencyKey, createdById: input.createdById, transactionDate: input.transactionDate ? new Date(input.transactionDate) : undefined } });
}

export async function createInventoryTransaction(input, user) {
  const branchId = user.operationalBranchId || user.branchId || null;
  if (!branchId) throw new AppError(403, 'This account has no valid operational bakery assignment.', 'OPERATIONAL_BRANCH_REQUIRED');
  if (input.branchId && input.branchId !== branchId) throw new AppError(403, 'Inventory operations are limited to the account operational bakery.', 'BRANCH_FORBIDDEN');
  input.branchId = branchId;
  return prisma.$transaction(tx => postInventoryTransaction(tx, { ...input, createdById: user.sub }), { isolationLevel: 'Serializable' });
}
