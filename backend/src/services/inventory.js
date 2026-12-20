export function getStockStatus(balance) {
  if (!balance?.isReconciled) return 'unverified';
  const quantity = Number(balance.quantity);
  if (quantity === 0) return 'out_of_stock';
  if (balance.reorderPoint == null || balance.safetyStock == null) return 'threshold_missing';
  if (quantity <= Number(balance.reorderPoint)) return 'low_stock';
  return 'normal';
}

export function summarizeInventory(items) {
  const summary = items.reduce((counts, item) => {
    counts.totalIngredients += 1;
    if (item.stockStatus !== 'threshold_missing') counts[item.stockStatus] = (counts[item.stockStatus] || 0) + 1;
    if (item.isReconciled && !item.thresholdsComplete) counts.threshold_missing += 1;
    return counts;
  }, { totalIngredients: 0, reconciledIngredients: 0, unverified: 0, threshold_missing: 0, low_stock: 0, out_of_stock: 0, normal: 0 });
  summary.reconciledIngredients = summary.totalIngredients - summary.unverified;
  summary.warningCount = summary.low_stock + summary.out_of_stock;
  summary.setupComplete = summary.totalIngredients > 0 && summary.unverified === 0 && summary.threshold_missing === 0;
  return summary;
}

export function presentBranchInventory(ingredients, balances) {
  const byIngredient = new Map(balances.map(balance => [balance.ingredientId, balance]));
  const items = ingredients.map(ingredient => {
    const balance = byIngredient.get(ingredient.id);
    const stockStatus = getStockStatus(balance);
    const verified = balance?.isReconciled === true;
    return {
      id: ingredient.id,
      name: ingredient.name,
      sku: ingredient.sku,
      category: ingredient.category,
      unit: ingredient.unit,
      status: ingredient.status,
      stockStatus,
      isReconciled: verified,
      thresholdsComplete: verified && balance.reorderPoint != null && balance.safetyStock != null,
      currentStock: verified ? Number(balance.quantity) : null,
      reorderPoint: verified ? Number(balance.reorderPoint) : null,
      safetyStock: verified && balance.safetyStock != null ? Number(balance.safetyStock) : null,
      defaultReorderPoint: ingredient.reorderPoint == null ? null : Number(ingredient.reorderPoint),
      defaultSafetyStock: ingredient.safetyStock == null ? null : Number(ingredient.safetyStock),
      lastUpdatedAt: verified ? balance.updatedAt : null,
      reconciledAt: verified ? balance.reconciledAt : null,
      reconciledBy: verified ? balance.reconciledBy : null,
    };
  });
  return { ...summarizeInventory(items.filter(item => item.status === 'active')), items };
}

export async function getBranchInventorySnapshot(db, branchId) {
  const [ingredients, balances] = await Promise.all([
    db.ingredient.findMany({
      where: { status: 'active', OR: [{ branchId: null }, { branchId }] },
      orderBy: { name: 'asc' },
    }),
    db.branchInventoryBalance.findMany({
      where: { branchId },
      include: { reconciledBy: { select: { id: true, fullName: true } } },
      orderBy: { updatedAt: 'desc' },
    }),
  ]);
  return presentBranchInventory(ingredients, balances);
}
import { AppError } from '../errors.js';


export async function reconcileOpeningStock(tx, { branchId, actorId, idempotencyKey, lines, now = new Date() }) {
  const ingredientIds = lines.map(line => line.ingredientId);
  const keys = lines.map(line => `${idempotencyKey}:${branchId}:${line.ingredientId}`);
  const priorMovements = await tx.inventoryTransaction.findMany({ where: { idempotencyKey: { in: keys } }, select: { idempotencyKey: true } });
  if (priorMovements.length === keys.length) return { duplicate: true };
  if (priorMovements.length) throw new AppError(409, 'This opening stock request was only partially recorded. Refresh inventory before retrying.', 'INVENTORY_RETRY_CONFLICT');
  const [ingredients, completeBalances] = await Promise.all([
    tx.ingredient.findMany({ where: { id: { in: ingredientIds }, status: 'active', OR: [{ branchId: null }, { branchId }] }, select: { id: true, name: true, unit: true } }),
    tx.branchInventoryBalance.findMany({ where: { branchId, ingredientId: { in: ingredientIds }, isReconciled: true, safetyStock: { not: null } }, select: { ingredientId: true } }),
  ]);
  if (ingredients.length !== ingredientIds.length) throw new AppError(403, 'One or more ingredients are unavailable to this branch.', 'BRANCH_FORBIDDEN');
  if (completeBalances.length) throw new AppError(409, 'Some selected ingredients already have verified stock. Refresh inventory before continuing.', 'INVENTORY_ALREADY_RECONCILED');
  const ingredientById = new Map(ingredients.map(item => [item.id, item]));
  for (const line of lines) {
    const ingredient = ingredientById.get(line.ingredientId);
    if (ingredient.unit !== line.unit) throw new AppError(400, `The count unit for ${ingredient.name} must be ${ingredient.unit}.`, 'INVENTORY_UNIT_MISMATCH');
    const where = { branchId_ingredientId: { branchId, ingredientId: ingredient.id } };
    await tx.branchInventoryBalance.upsert({
      where,
      create: { branchId, ingredientId: ingredient.id, quantity: line.quantity, reorderPoint: line.reorderPoint, safetyStock: line.safetyStock, isReconciled: true, reconciledAt: now, reconciledById: actorId },
      update: { quantity: line.quantity, reorderPoint: line.reorderPoint, safetyStock: line.safetyStock, isReconciled: true, reconciledAt: now, reconciledById: actorId },
    });
    await tx.inventoryTransaction.create({ data: {
      idempotencyKey: `${idempotencyKey}:${branchId}:${ingredient.id}`, branchId, itemType: 'ingredient', ingredientId: ingredient.id,
      itemNameSnapshot: ingredient.name, transactionType: 'opening', quantity: line.quantity, unit: ingredient.unit,
      referenceId: idempotencyKey, referenceType: 'physical_opening_count',
      notes: 'Physical opening count; branch balance set to the counted quantity.', createdById: actorId, transactionDate: now,
    } });
  }
  return { duplicate: false };
}
