import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeActiveBranchOperations, summarizeInventoryWarnings, summarizeProductionCounts } from './dashboard.js';

test('production summaries expose separate statuses and preserve a valid zero', () => {
  assert.deepEqual(summarizeProductionCounts([
    { status: 'in_progress', _count: { _all: 2 } },
    { status: 'scheduled', _count: { _all: 3 } },
    { status: 'completed', _count: { _all: 7 } },
    { status: 'draft', _count: { _all: 3 } },
  ]), {
    productionOrders: 15,
    pendingProduction: 6,
    draftProduction: 3,
    scheduledProduction: 3,
    inProgressProduction: 2,
    completedProduction: 7,
  });
  assert.equal(summarizeProductionCounts([]).inProgressProduction, 0);
});

test('consolidated operational totals include unowned active branches and exclude inactive branches', () => {
  const activeOwned = { status: 'active', owner: { id: 'owner-1' }, productionOrders: 3, inProgressProduction: 0 };
  const activeUnowned = { status: 'active', owner: null, productionOrders: 4, inProgressProduction: 1 };
  const inactive = { status: 'inactive', owner: null, productionOrders: 9, inProgressProduction: 8 };
  const totals = summarizeActiveBranchOperations([activeOwned, activeUnowned, inactive]);
  assert.equal(totals.branches, 2);
  assert.equal(totals.productionOrders, 7);
  assert.equal(totals.inProgressProduction, 1);
});

test('global inventory warnings aggregate verified states only from active branches', () => {
  const warnings = summarizeInventoryWarnings([
    { status: 'active', inventory: { low_stock: 2, out_of_stock: 1, warningCount: 3, unverified: 19, setupComplete: false } },
    { status: 'inactive', inventory: { low_stock: 5, out_of_stock: 2, warningCount: 7, unverified: 11, setupComplete: false } },
  ]);
  assert.deepEqual(warnings, { lowStockIngredients: 2, outOfStockIngredients: 1, knownWarningCount: 3, unverified: 19, branchesWithWarnings: 1, branchesWithIncompleteSetup: 1 });
});
