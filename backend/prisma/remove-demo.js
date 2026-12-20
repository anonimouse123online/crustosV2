import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const DEMO_TAG = 'CRUSTOS_DEMO_V1';
const KEY_PREFIX = 'CRUSTOS-DEMO-V1-';

function assertLocalDevelopmentDatabase() {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo removal is disabled when NODE_ENV=production.');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  let url;
  try { url = new URL(process.env.DATABASE_URL); } catch { throw new Error('DATABASE_URL is invalid.'); }
  if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname) || url.pathname !== '/crustos_v2') {
    throw new Error('Refusing removal: only the dedicated local crustos_v2 database is allowed.');
  }
  if (process.env.CONFIRM_REMOVE_CRUSTOS_DEMO !== 'YES') {
    throw new Error('Set CONFIRM_REMOVE_CRUSTOS_DEMO=YES to remove only the marked demo dataset.');
  }
}

async function main() {
  assertLocalDevelopmentDatabase();
  const result = await prisma.$transaction(async tx => {
    const [branches, products, ingredients, suppliers, recipes, recipeLines, inventoryTransactions,
      inventoryChecks, inventoryBreakdowns, purchaseOrders, purchaseItems, productionOrders,
      productionLines, sales, saleItems, forecasts, users] = await Promise.all([
      tx.branch.findMany(), tx.product.findMany(), tx.ingredient.findMany(), tx.supplier.findMany(),
      tx.recipe.findMany(), tx.recipeIngredient.findMany(), tx.inventoryTransaction.findMany(),
      tx.inventoryCheck.findMany(), tx.inventoryBreakdown.findMany(), tx.purchaseOrder.findMany(),
      tx.purchaseOrderItem.findMany(), tx.productionOrder.findMany(), tx.productionOrderIngredient.findMany(),
      tx.saleTransaction.findMany(), tx.saleItem.findMany(), tx.forecast.findMany(), tx.user.findMany(),
    ]);
    const branchIds = new Set(branches.filter(row => row.code.startsWith(KEY_PREFIX)).map(row => row.id));
    const productIds = new Set(products.filter(row => row.sku?.startsWith(KEY_PREFIX)).map(row => row.id));
    const supplierIds = new Set(suppliers.filter(row => row.code?.startsWith(KEY_PREFIX)).map(row => row.id));
    const recipeIds = new Set(recipes.filter(row => row.instructions?.startsWith(DEMO_TAG) && productIds.has(row.productId)).map(row => row.id));
    const poIds = new Set(purchaseOrders.filter(row => row.poNumber?.startsWith(KEY_PREFIX)).map(row => row.id));
    const productionIds = new Set(productionOrders.filter(row => row.orderNumber?.startsWith(KEY_PREFIX)).map(row => row.id));
    const saleIds = new Set(sales.filter(row => row.transactionNumber.startsWith(`${KEY_PREFIX}SALE-`)).map(row => row.id));
    const allMarked = branches.every(row => branchIds.has(row.id)) &&
      products.every(row => productIds.has(row.id)) &&
      ingredients.every(row => row.sku?.startsWith(KEY_PREFIX)) &&
      suppliers.every(row => supplierIds.has(row.id)) &&
      recipes.every(row => recipeIds.has(row.id)) &&
      recipeLines.every(row => recipeIds.has(row.recipeId)) &&
      purchaseOrders.every(row => poIds.has(row.id)) &&
      purchaseItems.every(row => poIds.has(row.purchaseOrderId)) &&
      productionOrders.every(row => productionIds.has(row.id)) &&
      productionLines.every(row => productionIds.has(row.productionOrderId)) &&
      sales.every(row => saleIds.has(row.id)) &&
      saleItems.every(row => saleIds.has(row.saleTransactionId)) &&
      inventoryChecks.every(row => row.notes?.startsWith(DEMO_TAG)) &&
      inventoryBreakdowns.every(row => row.notes?.startsWith(DEMO_TAG)) &&
      inventoryTransactions.every(row => row.idempotencyKey?.startsWith(KEY_PREFIX) || (row.referenceType === 'purchase_order' && poIds.has(row.referenceId))) &&
      forecasts.length === 0 && users.length === 0;
    if (!allMarked) throw new Error('Refusing removal because unmarked business records exist. No records were changed.');
    if (![branches, products, ingredients, suppliers, recipes, inventoryTransactions, inventoryChecks,
      inventoryBreakdowns, purchaseOrders, productionOrders, sales].some(rows => rows.length)) {
      return { status: 'no demo records found', deleted: {} };
    }

    const branchIdList = [...branchIds];
    if (branchIdList.length && await tx.staffUser.count({ where: { branchId: { in: branchIdList } } })) {
      throw new Error('A staff account now references a demo branch. Reassign it before removing demo data.');
    }

    const deleted = {};
    const del = async (name, model, where) => { deleted[name] = (await model.deleteMany({ where })).count; };
    await del('sale_items', tx.saleItem, { saleTransactionId: { in: [...saleIds] } });
    await del('sale_transactions', tx.saleTransaction, { id: { in: [...saleIds] } });
    await del('inventory_breakdowns', tx.inventoryBreakdown, { notes: { startsWith: DEMO_TAG } });
    await del('inventory_checks', tx.inventoryCheck, { notes: { startsWith: DEMO_TAG } });
    await del('inventory_transactions', tx.inventoryTransaction, { OR: [
      { idempotencyKey: { startsWith: KEY_PREFIX } },
      { referenceType: 'purchase_order', referenceId: { in: [...poIds] } },
    ] });
    await del('production_orders', tx.productionOrder, { id: { in: [...productionIds] } });
    await del('purchase_orders', tx.purchaseOrder, { id: { in: [...poIds] } });
    await del('recipes', tx.recipe, { id: { in: [...recipeIds] } });
    const markerSettings = await tx.appSetting.findMany({ where: { companyName: { startsWith: 'Crustos Demo Bakery' } } });
    const exactDemoSettings = markerSettings.filter(row => row.companyName === 'Crustos Demo Bakery — DEMO DATA').map(row => row.id);
    await del('demo_settings', tx.appSetting, { id: { in: exactDemoSettings } });
    const settingsToDetach = await tx.appSetting.findMany({ where: { defaultBranchId: { in: branchIdList } } });
    const customSettings = settingsToDetach.filter(row => !exactDemoSettings.includes(row.id));
    for (const row of customSettings) {
      await tx.appSetting.update({ where: { id: row.id }, data: { defaultBranchId: null, defaultBranchName: null } });
    }
    if (customSettings.length) deleted.settings_detached_from_demo_branches = customSettings.length;
    await del('products', tx.product, { sku: { startsWith: KEY_PREFIX } });
    await del('ingredients', tx.ingredient, { sku: { startsWith: KEY_PREFIX } });
    await del('suppliers', tx.supplier, { code: { startsWith: KEY_PREFIX } });
    await del('branches', tx.branch, { code: { startsWith: KEY_PREFIX } });
    return { status: 'demo records removed', deleted };
  }, { isolationLevel: 'Serializable', maxWait: 15000, timeout: 120000 });
  console.log(JSON.stringify(result, null, 2));
}

main().catch(error => {
  console.error(`Demo removal failed: ${error.message}`);
  process.exitCode = 1;
}).finally(async () => prisma.$disconnect());
