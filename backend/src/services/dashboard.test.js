import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeActiveBranchOperations, summarizeInventoryWarnings } from './dashboard.js';

test('consolidated operational totals include unowned active branches and exclude inactive branches', () => {
  const activeOwned = { status: 'active', owner: { id: 'owner-1' }, purchaseOrders: 3 };
  const activeUnowned = { status: 'active', owner: null, purchaseOrders: 4 };
  const inactive = { status: 'inactive', owner: null, purchaseOrders: 9 };
  const totals = summarizeActiveBranchOperations([activeOwned, activeUnowned, inactive]);
  assert.equal(totals.branches, 2);
  assert.equal(totals.purchaseOrders, 7);
});

test('global inventory warnings aggregate verified states only from active branches', () => {
  const warnings = summarizeInventoryWarnings([
    { status: 'active', inventory: { low_stock: 2, out_of_stock: 1, warningCount: 3, unverified: 19, setupComplete: false } },
    { status: 'inactive', inventory: { low_stock: 5, out_of_stock: 2, warningCount: 7, unverified: 11, setupComplete: false } },
  ]);
  assert.deepEqual(warnings, { lowStockIngredients: 2, outOfStockIngredients: 1, knownWarningCount: 3, unverified: 19, branchesWithWarnings: 1, branchesWithIncompleteSetup: 1 });
});
