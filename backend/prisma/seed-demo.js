import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { createSaleInTransaction, postInventoryTransaction, receivePurchaseOrderInTransaction } from '../src/services/business.js';

const prisma = new PrismaClient();
const DEMO_TAG = 'CRUSTOS_DEMO_V1';
const KEY_PREFIX = 'CRUSTOS-DEMO-V1-';
const COMPANY_NAME = 'Crustos Demo Bakery — DEMO DATA';
const round2 = value => Number(value.toFixed(2));
const dateAgo = (days, hour = 8, minute = 0) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, minute, 0, 0);
  return date;
};
const ymd = date => `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;

function assertDevelopmentDatabase() {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo seeding is disabled when NODE_ENV=production.');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  let url;
  try { url = new URL(process.env.DATABASE_URL); } catch { throw new Error('DATABASE_URL is invalid.'); }
  if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname) || url.pathname !== '/crustos_v2') {
    throw new Error('Refusing to seed: only the dedicated local crustos_v2 database is allowed.');
  }
}

async function inspectOwnership(tx) {
  const [branches, products, ingredients, suppliers, recipes, recipeLines, inventoryTransactions,
    inventoryChecks, inventoryBreakdowns, purchaseOrders, purchaseItems, productionOrders,
    productionLines, sales, saleItems, forecasts, settings, users] = await Promise.all([
    tx.branch.findMany(), tx.product.findMany(), tx.ingredient.findMany(), tx.supplier.findMany(),
    tx.recipe.findMany(), tx.recipeIngredient.findMany(), tx.inventoryTransaction.findMany(),
    tx.inventoryCheck.findMany(), tx.inventoryBreakdown.findMany(), tx.purchaseOrder.findMany(),
    tx.purchaseOrderItem.findMany(), tx.productionOrder.findMany(), tx.productionOrderIngredient.findMany(),
    tx.saleTransaction.findMany(), tx.saleItem.findMany(), tx.forecast.findMany(), tx.appSetting.findMany(),
    tx.user.findMany(),
  ]);
  const empty = [branches, products, ingredients, suppliers, recipes, recipeLines, inventoryTransactions,
    inventoryChecks, inventoryBreakdowns, purchaseOrders, purchaseItems, productionOrders,
    productionLines, sales, saleItems, forecasts, settings, users].every(rows => rows.length === 0);
  if (empty) return { existingDemo: false };

  const branchIds = new Set(branches.filter(row => row.code.startsWith(KEY_PREFIX)).map(row => row.id));
  const productIds = new Set(products.filter(row => row.sku?.startsWith(KEY_PREFIX)).map(row => row.id));
  const ingredientIds = new Set(ingredients.filter(row => row.sku?.startsWith(KEY_PREFIX)).map(row => row.id));
  const supplierIds = new Set(suppliers.filter(row => row.code?.startsWith(KEY_PREFIX)).map(row => row.id));
  const recipeIds = new Set(recipes.filter(row => row.instructions?.startsWith(DEMO_TAG) && productIds.has(row.productId)).map(row => row.id));
  const purchaseOrderIds = new Set(purchaseOrders.filter(row => row.poNumber?.startsWith(KEY_PREFIX)).map(row => row.id));
  const productionOrderIds = new Set(productionOrders.filter(row => row.orderNumber?.startsWith(KEY_PREFIX)).map(row => row.id));
  const saleIds = new Set(sales.filter(row => row.transactionNumber.startsWith(`${KEY_PREFIX}SALE-`)).map(row => row.id));
  const hasDemoBusinessRows = [branches, products, ingredients, suppliers, recipes, recipeLines,
    inventoryTransactions, inventoryChecks, inventoryBreakdowns, purchaseOrders, purchaseItems,
    productionOrders, productionLines, sales, saleItems].some(rows => rows.length > 0);
  const allMarked =
    branches.every(row => branchIds.has(row.id)) &&
    products.every(row => productIds.has(row.id)) &&
    ingredients.every(row => ingredientIds.has(row.id)) &&
    suppliers.every(row => supplierIds.has(row.id)) &&
    recipes.every(row => recipeIds.has(row.id)) &&
    recipeLines.every(row => recipeIds.has(row.recipeId)) &&
    purchaseOrders.every(row => purchaseOrderIds.has(row.id)) &&
    purchaseItems.every(row => purchaseOrderIds.has(row.purchaseOrderId)) &&
    productionOrders.every(row => productionOrderIds.has(row.id)) &&
    productionLines.every(row => productionOrderIds.has(row.productionOrderId)) &&
    sales.every(row => saleIds.has(row.id)) &&
    saleItems.every(row => saleIds.has(row.saleTransactionId)) &&
    inventoryChecks.every(row => row.notes?.startsWith(DEMO_TAG)) &&
    inventoryBreakdowns.every(row => row.notes?.startsWith(DEMO_TAG)) &&
    inventoryTransactions.every(row => row.idempotencyKey?.startsWith(KEY_PREFIX) || (row.referenceType === 'purchase_order' && purchaseOrderIds.has(row.referenceId))) &&
    forecasts.length === 0 && users.length === 0 && settings.length <= 1 &&
    settings.every(row => row.companyName === COMPANY_NAME || hasDemoBusinessRows);
  if (!allMarked) throw new Error('Refusing to mix demonstration records with existing business data. No records were changed.');
  return { existingDemo: true, branchIds, productIds, ingredientIds, supplierIds, recipeIds, purchaseOrderIds, productionOrderIds, saleIds };
}

async function main() {
  assertDevelopmentDatabase();
  const counts = {};
  const tally = (table, kind, amount = 1) => {
    counts[table] ??= { inserted: 0, reused: 0 };
    counts[table][kind] += amount;
  };
  const result = await prisma.$transaction(async tx => {
    const ownership = await inspectOwnership(tx);
    const branches = [];
    for (const row of [
      { code: `${KEY_PREFIX}MAIN`, name: 'Crustos Demo — Main Bakery', address: 'Sample District, Metro Manila (fictional)', contactNumber: null, managerName: 'Demo Bakery Manager', isCommissary: true, status: 'active' },
      { code: `${KEY_PREFIX}DOWNTOWN`, name: 'Crustos Demo — Downtown Outlet', address: 'Demo Commercial Center, Metro Manila (fictional)', contactNumber: null, managerName: 'Demo Outlet Manager', isCommissary: false, status: 'active' },
    ]) {
      const prior = await tx.branch.findUnique({ where: { code: row.code } });
      branches.push(prior || await tx.branch.create({ data: row }));
      tally('branches', prior ? 'reused' : 'inserted');
    }
    const branchByCode = new Map(branches.map(row => [row.code, row]));
    const mainBranch = branchByCode.get(`${KEY_PREFIX}MAIN`);
    const outlet = branchByCode.get(`${KEY_PREFIX}DOWNTOWN`);

    const supplierSpecs = [
      { code: 'FLOUR', name: 'Demo Flour & Milling Supply', contactPerson: 'Demo Supplier Contact', paymentTerms: 'Net 14' },
      { code: 'DAIRY', name: 'Demo Dairy & Egg Cooperative', contactPerson: 'Demo Supplier Contact', paymentTerms: 'Net 7' },
      { code: 'SWEET', name: 'Demo Sugar & Sweeteners Trading', contactPerson: 'Demo Supplier Contact', paymentTerms: 'Net 14' },
      { code: 'PACK', name: 'Demo Bakery Packaging Supply', contactPerson: 'Demo Supplier Contact', paymentTerms: 'Cash on delivery' },
      { code: 'BAKE', name: 'Demo General Baking Materials', contactPerson: 'Demo Supplier Contact', paymentTerms: 'Net 14' },
    ];
    const suppliers = {};
    for (const spec of supplierSpecs) {
      const code = `${KEY_PREFIX}SUP-${spec.code}`;
      const prior = await tx.supplier.findUnique({ where: { code } });
      const row = prior || await tx.supplier.create({ data: { ...spec, code, status: 'active', notes: `${DEMO_TAG}: fictional supplier; contact details intentionally omitted.` } });
      suppliers[spec.code] = row;
      tally('suppliers', prior ? 'reused' : 'inserted');
    }

    const ingredientSpecs = [
      ['APF', 'All-purpose flour', 'Flour', 'kg', 48, 30, 15, 150, 'FLOUR'],
      ['BREAD', 'Bread flour', 'Flour', 'kg', 54, 25, 12, 120, 'FLOUR'],
      ['SUGAR', 'White sugar', 'Sweetener', 'kg', 72, 20, 10, 80, 'SWEET'],
      ['BROWN', 'Brown sugar', 'Sweetener', 'kg', 88, 8, 4, 35, 'SWEET'],
      ['SALT', 'Fine salt', 'Baking essentials', 'kg', 22, 4, 2, 20, 'BAKE'],
      ['YEAST', 'Instant yeast', 'Baking essentials', 'kg', 260, 2, 1, 12, 'BAKE'],
      ['BUTTER', 'Butter', 'Dairy', 'kg', 390, 7, 3, 30, 'DAIRY'],
      ['MARG', 'Margarine', 'Dairy', 'kg', 165, 8, 4, 35, 'DAIRY'],
      ['MILK', 'Fresh milk', 'Dairy', 'L', 98, 12, 6, 50, 'DAIRY'],
      ['EGGS', 'Eggs', 'Dairy', 'pc', 9.5, 60, 30, 300, 'DAIRY'],
      ['CHEESE', 'Cheese', 'Dairy', 'kg', 440, 4, 2, 25, 'DAIRY'],
      ['UBE', 'Ube filling', 'Fillings', 'kg', 230, 3, 1.5, 20, 'SWEET'],
      ['COCO', 'Coconut filling', 'Fillings', 'kg', 190, 4, 2, 22, 'SWEET'],
      ['CHOC', 'Chocolate chips', 'Fillings', 'kg', 360, 4, 2, 24, 'BAKE'],
      ['BAKING', 'Baking powder', 'Baking essentials', 'kg', 190, 2, 1, 12, 'BAKE'],
      ['VANILLA', 'Vanilla extract', 'Flavoring', 'L', 420, 1.5, 0.75, 8, 'BAKE'],
      ['OIL', 'Cooking oil', 'Oils', 'L', 145, 8, 4, 40, 'BAKE'],
      ['CONDENSED', 'Condensed milk', 'Dairy', 'kg', 150, 4, 2, 24, 'DAIRY'],
    ];
    const ingredients = {};
    for (const [key, name, category, unit, costPerUnit, reorderPoint, safetyStock, maxStock, supplierKey] of ingredientSpecs) {
      const sku = `${KEY_PREFIX}ING-${key}`;
      let row = await tx.ingredient.findUnique({ where: { sku } });
      const reused = Boolean(row);
      if (!row) row = await tx.ingredient.create({ data: {
        name, sku, category, unit, costPerUnit, currentStock: 0, reorderPoint, safetyStock,
        maxStock, minOrderQty: Math.max(1, reorderPoint), leadTimeDays: 3 + (key.length % 5),
        preferredSupplierId: suppliers[supplierKey].id, status: 'active',
      } });
      ingredients[key] = row;
      tally('ingredients', reused ? 'reused' : 'inserted');
    }

    const productSpecs = [
      ['PANDESAL', 'Pandesal', 'Bread', 3, 1.15, 'piece', 1],
      ['SPANISH', 'Spanish Bread', 'Bread', 12, 4.2, 'piece', 2],
      ['ENSAYMADA', 'Ensaymada', 'Pastry', 25, 10.5, 'piece', 2],
      ['CHEESEBREAD', 'Cheese Bread', 'Bread', 15, 6.3, 'piece', 2],
      ['UBE', 'Ube Bread', 'Bread', 18, 7.4, 'piece', 2],
      ['MONAY', 'Monay', 'Bread', 10, 3.9, 'piece', 2],
      ['PANDECOCO', 'Pan de Coco', 'Bread', 12, 4.8, 'piece', 2],
      ['BANANA', 'Banana Bread', 'Cake', 65, 27, 'loaf', 4],
      ['MUFFIN', 'Chocolate Muffin', 'Pastry', 45, 18, 'piece', 3],
      ['CINNAMON', 'Cinnamon Roll', 'Pastry', 55, 22, 'piece', 2],
      ['CHEESEROLL', 'Cheese Roll', 'Pastry', 20, 8.1, 'piece', 2],
      ['EGGPIE', 'Egg Pie Slice', 'Cake', 40, 17, 'slice', 2],
      ['WHOLEWHEAT', 'Whole Wheat Bread', 'Bread', 85, 36, 'loaf', 4],
      ['CROISSANT', 'Chocolate Croissant', 'Pastry', 75, 31, 'piece', 2],
      ['COOKIES', 'Butter Cookies', 'Cookies', 35, 13.5, 'pack', 14],
    ];
    const products = {};
    for (const [key, name, category, sellingPrice, costPrice, unit, shelfLifeDays] of productSpecs) {
      const sku = `${KEY_PREFIX}SKU-${key}`;
      let row = await tx.product.findUnique({ where: { sku } });
      const reused = Boolean(row);
      if (!row) row = await tx.product.create({ data: {
        name, sku, category, productType: 'baked_good', sellingPrice, costPrice, unit,
        shelfLifeDays, reorderPoint: 10, safetyStock: 4, status: 'active',
        description: `${DEMO_TAG}: fictional sample product and price for demonstration only.`,
      } });
      products[key] = row;
      tally('products', reused ? 'reused' : 'inserted');
    }

    const recipeSpecs = {
      PANDESAL: [['APF', 18, 'kg'], ['SUGAR', 2.2, 'kg'], ['SALT', 0.3, 'kg'], ['YEAST', 0.35, 'kg'], ['MARG', 1.5, 'kg'], ['MILK', 1.5, 'L'], ['EGGS', 2, 'pc']],
      SPANISH: [['APF', 16, 'kg'], ['SUGAR', 2.5, 'kg'], ['BROWN', 1.2, 'kg'], ['YEAST', 0.3, 'kg'], ['MARG', 1.5, 'kg'], ['BUTTER', 1, 'kg'], ['MILK', 1, 'L']],
      ENSAYMADA: [['BREAD', 12, 'kg'], ['SUGAR', 2, 'kg'], ['YEAST', 0.28, 'kg'], ['BUTTER', 2.5, 'kg'], ['EGGS', 12, 'pc'], ['CHEESE', 1.8, 'kg'], ['MILK', 1.2, 'L']],
      CHEESEBREAD: [['APF', 14, 'kg'], ['SUGAR', 1.5, 'kg'], ['YEAST', 0.28, 'kg'], ['MARG', 1.2, 'kg'], ['CHEESE', 2.5, 'kg'], ['MILK', 1, 'L']],
      UBE: [['APF', 13, 'kg'], ['SUGAR', 1.8, 'kg'], ['YEAST', 0.25, 'kg'], ['MARG', 1, 'kg'], ['UBE', 4, 'kg'], ['MILK', 0.8, 'L']],
      MONAY: [['APF', 15, 'kg'], ['SUGAR', 1.8, 'kg'], ['SALT', 0.3, 'kg'], ['YEAST', 0.3, 'kg'], ['MARG', 1, 'kg'], ['MILK', 0.8, 'L']],
      PANDECOCO: [['APF', 14, 'kg'], ['SUGAR', 1.8, 'kg'], ['YEAST', 0.28, 'kg'], ['MARG', 1, 'kg'], ['COCO', 4, 'kg'], ['CONDENSED', 1.2, 'kg']],
      BANANA: [['APF', 5, 'kg'], ['BROWN', 1.8, 'kg'], ['EGGS', 18, 'pc'], ['BUTTER', 1.5, 'kg'], ['BAKING', 0.18, 'kg'], ['VANILLA', 0.12, 'L']],
      MUFFIN: [['APF', 6, 'kg'], ['SUGAR', 2.4, 'kg'], ['EGGS', 20, 'pc'], ['MILK', 2, 'L'], ['CHOC', 2.2, 'kg'], ['BAKING', 0.2, 'kg'], ['OIL', 1.5, 'L']],
      CINNAMON: [['BREAD', 10, 'kg'], ['SUGAR', 2.2, 'kg'], ['BROWN', 2, 'kg'], ['YEAST', 0.25, 'kg'], ['BUTTER', 2, 'kg'], ['MILK', 1.4, 'L']],
      CHEESEROLL: [['APF', 12, 'kg'], ['SUGAR', 1.4, 'kg'], ['YEAST', 0.25, 'kg'], ['MARG', 1.2, 'kg'], ['CHEESE', 2.2, 'kg'], ['EGGS', 6, 'pc']],
      EGGPIE: [['APF', 4, 'kg'], ['SUGAR', 2, 'kg'], ['EGGS', 36, 'pc'], ['MILK', 3, 'L'], ['CONDENSED', 2, 'kg'], ['BUTTER', 1.5, 'kg'], ['VANILLA', 0.1, 'L']],
      WHOLEWHEAT: [['BREAD', 12, 'kg'], ['APF', 5, 'kg'], ['SUGAR', 1.4, 'kg'], ['YEAST', 0.3, 'kg'], ['OIL', 0.8, 'L'], ['SALT', 0.3, 'kg']],
      CROISSANT: [['BREAD', 12, 'kg'], ['SUGAR', 1.8, 'kg'], ['YEAST', 0.3, 'kg'], ['BUTTER', 4, 'kg'], ['CHOC', 2.5, 'kg'], ['MILK', 1, 'L']],
      COOKIES: [['APF', 7, 'kg'], ['SUGAR', 2.8, 'kg'], ['BUTTER', 3.2, 'kg'], ['EGGS', 12, 'pc'], ['VANILLA', 0.15, 'L'], ['BAKING', 0.12, 'kg']],
    };
    const recipes = {};
    for (const [key, product] of Object.entries(products)) {
      let recipe = await tx.recipe.findFirst({ where: { productId: product.id, version: `${DEMO_TAG}-1` } });
      const reused = Boolean(recipe);
      if (!recipe) recipe = await tx.recipe.create({ data: {
        productId: product.id, version: `${DEMO_TAG}-1`, batchSize: 100, batchUnit: 'pieces',
        minimumBatchQty: 1, yieldPercentage: 96, isActive: true,
        instructions: `${DEMO_TAG}: sample 100-piece batch; quantities are illustrative and should be reviewed before real production.`,
      } });
      recipes[key] = recipe;
      tally('recipes', reused ? 'reused' : 'inserted');
      for (const [ingredientKey, quantity, unit] of recipeSpecs[key]) {
        const lineKey = { recipeId: recipe.id, ingredientId: ingredients[ingredientKey].id };
        const line = await tx.recipeIngredient.findUnique({ where: { recipeId_ingredientId: lineKey } });
        if (!line) {
          await tx.recipeIngredient.create({ data: { ...lineKey, quantity, unit } });
          tally('recipe_ingredients', 'inserted');
        } else tally('recipe_ingredients', 'reused');
      }
    }

    const setting = await tx.appSetting.findFirst({ orderBy: { createdAt: 'desc' } });
    if (!setting) {
      await tx.appSetting.create({ data: {
        companyName: COMPANY_NAME, currency: 'PHP', currencySymbol: '₱', taxRate: 12,
        defaultBranchId: mainBranch.id, defaultBranchName: mainBranch.name,
        lowStockThreshold: 10, defaultReorderPoint: 20, defaultSafetyStock: 5, lowStockAlerts: true,
      } });
      tally('app_settings', 'inserted');
    } else tally('app_settings', 'reused');

    const poSpecs = [
      { supplier: 'FLOUR', status: 'received', days: 27, lines: [['APF', 70], ['BREAD', 55], ['SUGAR', 24], ['YEAST', 2.5], ['SALT', 6]] },
      { supplier: 'DAIRY', status: 'received', days: 22, lines: [['BUTTER', 12], ['MARG', 10], ['MILK', 18], ['EGGS', 120], ['CHEESE', 8]] },
      { supplier: 'SWEET', status: 'received', days: 17, lines: [['UBE', 8], ['COCO', 8], ['CHOC', 6], ['BAKING', 2], ['VANILLA', 1], ['CONDENSED', 8]] },
      { supplier: 'BAKE', status: 'received', days: 9, lines: [['OIL', 12], ['BAKING', 2], ['VANILLA', 0.8], ['CHOC', 3], ['CONDENSED', 6], ['EGGS', 80], ['YEAST', 2]] },
      { supplier: 'FLOUR', status: 'confirmed', days: 4, lines: [['APF', 50], ['BREAD', 35], ['SUGAR', 20], ['YEAST', 1.5]] },
      { supplier: 'DAIRY', status: 'submitted', days: 2, lines: [['BUTTER', 8], ['MILK', 20], ['EGGS', 60], ['CHEESE', 6]] },
      { supplier: 'PACK', status: 'draft', days: 1, lines: [['APF', 10], ['SUGAR', 8], ['COCO', 4]] },
    ];
    const purchaseOrders = [];
    for (let index = 0; index < poSpecs.length; index++) {
      const spec = poSpecs[index];
      const poNumber = `${KEY_PREFIX}PO-${String(index + 1).padStart(3, '0')}`;
      let po = await tx.purchaseOrder.findUnique({ where: { poNumber }, include: { items: true } });
      if (!po) {
        const orderDate = dateAgo(spec.days);
        const items = spec.lines.map(([key, quantity]) => {
          const ingredient = ingredients[key];
          const unitPrice = Number(ingredient.costPerUnit);
          return { ingredientId: ingredient.id, ingredientNameSnapshot: ingredient.name, quantity, unit: ingredient.unit, unitPrice, totalPrice: round2(quantity * unitPrice) };
        });
        const subtotal = round2(items.reduce((sum, item) => sum + item.totalPrice, 0));
        po = await tx.purchaseOrder.create({ data: {
          poNumber, supplierId: suppliers[spec.supplier].id, branchId: mainBranch.id, orderDate,
          expectedDelivery: spec.status === 'received' ? orderDate : dateAgo(Math.max(0, spec.days - 3)),
          status: spec.status === 'received' ? 'confirmed' : spec.status, subtotal, taxAmount: 0,
          totalAmount: subtotal, notes: `${DEMO_TAG}: fictional sample purchase order.`,
          items: { create: items },
        }, include: { items: true } });
        tally('purchase_orders', 'inserted');
        tally('purchase_order_items', 'inserted', items.length);
      } else {
        tally('purchase_orders', 'reused');
        tally('purchase_order_items', 'reused', po.items.length);
      }
      if (spec.status === 'received' && po.status !== 'received') {
        po = await receivePurchaseOrderInTransaction(tx, po.id, { role: 'admin', branchId: null });
      }
      purchaseOrders.push(po);
    }

    const stockReductions = [['YEAST', 3.5], ['CHEESE', 6], ['EGGS', 155], ['UBE', 6.5]];
    for (let index = 0; index < stockReductions.length; index++) {
      const [key, quantity] = stockReductions[index];
      const idempotencyKey = `${KEY_PREFIX}WASTE-${key}`;
      const prior = await tx.inventoryTransaction.findUnique({ where: { idempotencyKey } });
      if (!prior) {
        await postInventoryTransaction(tx, {
          itemType: 'ingredient', itemId: ingredients[key].id, transactionType: 'waste', quantity,
          branchId: mainBranch.id, unit: ingredients[key].unit, unitCost: Number(ingredients[key].costPerUnit),
          idempotencyKey, transactionDate: dateAgo(2 + index),
          notes: `${DEMO_TAG}: illustrative sample waste adjustment; not linked to a production order.`,
        });
        tally('inventory_transactions', 'inserted');
      } else tally('inventory_transactions', 'reused');
    }
    // Count receipt rows produced by the shared transactional receiving service.
    const receivedOrderIds = purchaseOrders.filter(po => po.status === 'received').map(po => po.id);
    const receiptTransactions = await tx.inventoryTransaction.count({ where: { referenceType: 'purchase_order', referenceId: { in: receivedOrderIds } } });
    counts.inventory_transactions ??= { inserted: 0, reused: 0 };
    counts.inventory_transactions.inserted += ownership.existingDemo ? 0 : receiptTransactions;
    counts.inventory_transactions.reused += ownership.existingDemo ? receiptTransactions : 0;

    const refreshedIngredients = await tx.ingredient.findMany();
    for (let index = 0; index < refreshedIngredients.length; index++) {
      const ingredient = refreshedIngredients[index];
      const day = 1 + (index % 6);
      const checkDate = dateAgo(day, 15, index);
      const endingQty = Number(ingredient.currentStock);
      const variance = index % 3 === 0 ? -0.25 : index % 3 === 1 ? 0 : 0.2;
      const beginningQty = Math.max(0, endingQty - variance);
      const notes = `${DEMO_TAG}: fictional sample cycle count.`;
      const prior = await tx.inventoryCheck.findFirst({ where: { itemId: ingredient.id, checkDate, notes } });
      if (!prior) {
        await tx.inventoryCheck.create({ data: {
          branchId: mainBranch.id, checkDate, itemType: 'ingredient', itemId: ingredient.id,
          itemNameSnapshot: ingredient.name, unit: ingredient.unit, beginningQty, endingQty,
          variance: endingQty - beginningQty, recordedBy: 'Demo Bakery Team', notes,
        } });
        tally('inventory_checks', 'inserted');
      } else tally('inventory_checks', 'reused');
    }

    const productionSpecs = Array.from({ length: 12 }, (_, index) => {
      const productKey = Object.keys(products)[index % Object.keys(products).length];
      const status = index < 6 ? 'completed' : index < 8 ? 'in_progress' : index < 10 ? 'scheduled' : 'draft';
      const plannedQuantity = 60 + (index * 17) % 95;
      const actualQuantity = status === 'completed' ? plannedQuantity - (index % 4) * 2 : null;
      return { index, productKey, status, plannedQuantity, actualQuantity };
    });
    const productionOrders = [];
    for (const spec of productionSpecs) {
      const orderNumber = `${KEY_PREFIX}PROD-${String(spec.index + 1).padStart(3, '0')}`;
      let order = await tx.productionOrder.findUnique({ where: { orderNumber } });
      if (!order) {
        const plannedDate = dateAgo((spec.index * 2) % 25, 5, spec.index);
        order = await tx.productionOrder.create({ data: {
          orderNumber, branchId: spec.index % 3 === 0 ? outlet.id : mainBranch.id,
          productId: products[spec.productKey].id, recipeId: recipes[spec.productKey].id,
          plannedQuantity: spec.plannedQuantity, actualQuantity: spec.actualQuantity, unit: 'piece', plannedDate,
          status: spec.status, operatorName: 'Demo Bakery Team', wasteQuantity: spec.status === 'completed' ? spec.index % 3 : null,
          notes: `${DEMO_TAG}: fictional production work order; no ingredient consumption was posted.`,
          aiSuggested: false,
        } });
        tally('production_orders', 'inserted');
      } else tally('production_orders', 'reused');
      productionOrders.push(order);
    }

    const saleCountsByDay = [2, 3, 4, 3, 2, 5, 4];
    let saleIndex = 0;
    for (let daysAgo = 29; daysAgo >= 0; daysAgo--) {
      const dayIndex = 29 - daysAgo;
      const count = saleCountsByDay[dayIndex % saleCountsByDay.length];
      for (let saleOnDay = 1; saleOnDay <= count; saleOnDay++) {
        const transactionDate = dateAgo(daysAgo, 7 + ((saleIndex * 3) % 12), (saleIndex * 7) % 60);
        const transactionNumber = `${KEY_PREFIX}SALE-${ymd(transactionDate)}-${String(saleOnDay).padStart(2, '0')}`;
        let sale = await tx.saleTransaction.findUnique({ where: { transactionNumber }, include: { items: true } });
        if (!sale) {
          const keys = Object.keys(products);
          const itemCount = 1 + ((saleIndex + daysAgo) % 3);
          const picked = [];
          if (saleIndex % 3 === 0) picked.push('PANDESAL');
          for (let offset = 0; picked.length < itemCount; offset++) {
            const key = keys[(saleIndex * 5 + offset * 7 + daysAgo) % keys.length];
            if (!picked.includes(key)) picked.push(key);
          }
          const items = picked.map((key, lineIndex) => {
            const product = products[key];
            const quantity = key === 'PANDESAL' ? 6 + ((saleIndex + lineIndex * 3) % 18) : 1 + ((saleIndex + lineIndex) % 5);
            return { productId: product.id, quantity };
          });
          const discountType = saleIndex % 31 === 0 ? 'pwd' : saleIndex % 23 === 0 ? 'senior' : saleIndex % 11 === 0 ? 'promotional' : 'none';
          const paymentMethod = ['cash', 'gcash', 'maya', 'card', 'cash', 'bank_transfer', 'store_credit'][saleIndex % 7];
          sale = await createSaleInTransaction(tx, {
            idempotencyKey: `${KEY_PREFIX}SALE-${ymd(transactionDate)}-${String(saleOnDay).padStart(2, '0')}`,
            branchId: saleIndex % 4 === 0 ? outlet.id : mainBranch.id, transactionNumber,
            customerName: `Demo Walk-in ${String((saleIndex % 9) + 1).padStart(2, '0')}`,
            items, discountType, promoDiscount: discountType === 'promotional' ? 10 : undefined, paymentMethod,
          }, { role: 'admin', fullName: 'Demo Bakery Cashier' }, { transactionDate });
          tally('sale_transactions', 'inserted');
          tally('sale_items', 'inserted', items.length);
        } else {
          tally('sale_transactions', 'reused');
          tally('sale_items', 'reused', sale.items.length);
        }
        saleIndex++;
      }
    }

    const breakdownProducts = ['PANDESAL', 'SPANISH', 'ENSAYMADA', 'CHEESEBREAD', 'UBE'];
    for (let days = 0; days < 3; days++) {
      const breakdownDate = dateAgo(days, 0);
      for (const branch of [mainBranch, outlet]) {
        for (let index = 0; index < breakdownProducts.length; index++) {
          const product = products[breakdownProducts[index]];
          const beginningQty = 35 + index * 7;
          const producedQty = 50 + ((days + index) % 5) * 8;
          const pullOutQty = 2 + ((days + index) % 4);
          const balanceQty = beginningQty + producedQty - pullOutQty;
          const unitPrice = Number(product.sellingPrice);
          const notes = `${DEMO_TAG}: illustrative daily bakery breakdown for demonstration.`;
          const where = { branchId_breakdownDate_shift_productId: { branchId: branch.id, breakdownDate, shift: 'AM', productId: product.id } };
          const prior = await tx.inventoryBreakdown.findUnique({ where });
          if (!prior) {
            await tx.inventoryBreakdown.create({ data: {
              branchId: branch.id, breakdownDate, shift: 'AM', productId: product.id, kg: 0,
              beginningQty, producedQty, pullOutQty, balanceQty, unitPrice, totalQty: balanceQty,
              totalAmount: round2(balanceQty * unitPrice), notes,
            } });
            tally('inventory_breakdowns', 'inserted');
          } else tally('inventory_breakdowns', 'reused');
        }
      }
    }

    const summary = await tx.$queryRaw`SELECT current_database() AS database_name`;
    return { database: summary[0]?.database_name, saleCount: saleIndex };
  }, { isolationLevel: 'Serializable', maxWait: 15000, timeout: 120000 });

  console.log(JSON.stringify({ status: 'seed complete', database: result.database, salesInDataset: result.saleCount, records: counts }, null, 2));
}

main().catch(error => {
  console.error(`Demo seed failed: ${error.message}`);
  process.exitCode = 1;
}).finally(async () => prisma.$disconnect());
