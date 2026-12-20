import test from 'node:test';
import assert from 'node:assert/strict';
import { getStockStatus, presentBranchInventory, reconcileOpeningStock } from './inventory.js';

const ingredient = { id: 'flour', name: 'Flour', unit: 'kg', status: 'active', reorderPoint: 10, safetyStock: 2 };

test('missing or unreconciled balances stay unverified, including known zero movement balances', () => {
  assert.equal(getStockStatus(null), 'unverified');
  assert.equal(getStockStatus({ quantity: 0, isReconciled: false }), 'unverified');
});

test('verified zero, low, and normal quantities use their branch reorder thresholds', () => {
  const base = { isReconciled: true, reorderPoint: 10, safetyStock: 2 };
  assert.equal(getStockStatus({ ...base, quantity: 0 }), 'out_of_stock');
  assert.equal(getStockStatus({ ...base, quantity: 10 }), 'low_stock');
  assert.equal(getStockStatus({ ...base, quantity: 10.1 }), 'normal');
});

test('branch summaries use independent balances and mark missing setup incomplete', () => {
  const branchA = presentBranchInventory([ingredient], [{ branchId: 'A', ingredientId: ingredient.id, quantity: 5, reorderPoint: 10, safetyStock: 2, isReconciled: true }]);
  const branchB = presentBranchInventory([ingredient], [{ branchId: 'B', ingredientId: ingredient.id, quantity: 15, reorderPoint: 10, safetyStock: 2, isReconciled: true }]);
  const branchC = presentBranchInventory([ingredient], []);
  assert.equal(branchA.low_stock, 1);
  assert.equal(branchB.normal, 1);
  assert.equal(branchC.unverified, 1);
  assert.equal(branchC.setupComplete, false);
  assert.equal(branchC.items[0].currentStock, null);
});

test('verified balances with missing thresholds remain incomplete and do not fabricate a low-stock result', () => {
  const summary = presentBranchInventory([ingredient], [{ branchId: 'A', ingredientId: ingredient.id, quantity: 5, reorderPoint: 10, safetyStock: null, isReconciled: true }]);
  assert.equal(summary.threshold_missing, 1);
  assert.equal(summary.low_stock, 0);
  assert.equal(summary.setupComplete, false);
});

function makeOpeningTx() {
  const balances = new Map();
  const transactions = new Map();
  const tx = {
    balances,
    transactions,
    inventoryTransaction: {
      findMany: async ({ where }) => [...transactions.keys()].filter(key => where.idempotencyKey.in.includes(key)).map(idempotencyKey => ({ idempotencyKey })),
      create: async ({ data }) => { transactions.set(data.idempotencyKey, data); return data; },
    },
    ingredient: {
      findMany: async ({ where }) => where.id.in.includes(ingredient.id) && where.OR.some(scope => scope.branchId === null || scope.branchId === where.OR[1]?.branchId)
        ? [{ id: ingredient.id, name: ingredient.name, unit: ingredient.unit }]
        : [],
    },
    branchInventoryBalance: {
      findMany: async ({ where }) => [...balances.values()].filter(row => row.branchId === where.branchId && where.ingredientId.in.includes(row.ingredientId) && row.isReconciled && row.safetyStock != null),
      upsert: async ({ where, create, update }) => {
        const key = `${where.branchId_ingredientId.branchId}:${where.branchId_ingredientId.ingredientId}`;
        const row = { ...(balances.get(key) || create), ...update };
        balances.set(key, row);
        return row;
      },
    },
  };
  return tx;
}

const openingLine = quantity => ({ ingredientId: 'flour', quantity, unit: 'kg', reorderPoint: 10, safetyStock: 2 });

test('opening counts are branch-specific and retries are idempotent', async () => {
  const tx = makeOpeningTx();
  const request = { actorId: 'owner', idempotencyKey: 'request-key', lines: [openingLine(0)] };
  assert.deepEqual(await reconcileOpeningStock(tx, { ...request, branchId: 'A' }), { duplicate: false });
  assert.deepEqual(await reconcileOpeningStock(tx, { ...request, branchId: 'A' }), { duplicate: true });
  assert.deepEqual(await reconcileOpeningStock(tx, { ...request, branchId: 'B', lines: [openingLine(6)] }), { duplicate: false });
  assert.equal(tx.balances.get('A:flour').quantity, 0);
  assert.equal(tx.balances.get('B:flour').quantity, 6);
  assert.equal(tx.transactions.size, 2);
  assert.equal(presentBranchInventory([ingredient], [tx.balances.get('A:flour')]).out_of_stock, 1);
});

test('opening counts reject unit mismatches and already verified balances', async () => {
  const tx = makeOpeningTx();
  await assert.rejects(reconcileOpeningStock(tx, { branchId: 'A', actorId: 'owner', idempotencyKey: 'request-key', lines: [{ ...openingLine(1), unit: 'g' }] }), { code: 'INVENTORY_UNIT_MISMATCH' });
  tx.balances.set('A:flour', { branchId: 'A', ingredientId: 'flour', quantity: 4, isReconciled: true, safetyStock: 1 });
  await assert.rejects(reconcileOpeningStock(tx, { branchId: 'A', actorId: 'owner', idempotencyKey: 'request-key', lines: [openingLine(1)] }), { code: 'INVENTORY_ALREADY_RECONCILED' });
});
