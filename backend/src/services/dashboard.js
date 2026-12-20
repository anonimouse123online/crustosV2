const productionStatusFields = Object.freeze({
  draft: 'draftProduction',
  scheduled: 'scheduledProduction',
  in_progress: 'inProgressProduction',
  completed: 'completedProduction',
});

/** Aggregate Prisma production groupBy rows without relying on branch ownership. */
export function summarizeProductionCounts(rows = []) {
  const summary = {
    productionOrders: 0,
    pendingProduction: 0,
    draftProduction: 0,
    scheduledProduction: 0,
    inProgressProduction: 0,
    completedProduction: 0,
  };

  for (const row of rows) {
    const count = Number(row?._count?._all ?? 0);
    if (!Number.isFinite(count) || count < 0) continue;
    summary.productionOrders += count;
    const field = productionStatusFields[row?.status];
    if (field) summary[field] += count;
    if (row?.status === 'draft' || row?.status === 'scheduled') summary.pendingProduction += count;
  }

  return summary;
}

/** Operational totals deliberately include active branches regardless of owner assignment. */
export function summarizeActiveBranchOperations(branches = []) {
  return branches.filter(branch => branch.status === 'active').reduce((totals, branch) => {
    totals.branches += 1;
    for (const field of ['staffCount', 'productionOrders', 'pendingProduction', 'draftProduction', 'scheduledProduction', 'inProgressProduction', 'completedProduction', 'purchaseOrders']) {
      totals[field] += Number(branch[field] ?? 0);
    }
    return totals;
  }, {
    branches: 0,
    staffCount: 0,
    productionOrders: 0,
    pendingProduction: 0,
    draftProduction: 0,
    scheduledProduction: 0,
    inProgressProduction: 0,
    completedProduction: 0,
    purchaseOrders: 0,
  });
}

export function summarizeInventoryWarnings(branches = []) {
  const activeBranches = branches.filter(branch => branch.status === 'active');
  return {
    lowStockIngredients: activeBranches.reduce((sum, branch) => sum + branch.inventory.low_stock, 0),
    outOfStockIngredients: activeBranches.reduce((sum, branch) => sum + branch.inventory.out_of_stock, 0),
    knownWarningCount: activeBranches.reduce((sum, branch) => sum + branch.inventory.warningCount, 0),
    unverified: activeBranches.reduce((sum, branch) => sum + branch.inventory.unverified, 0),
    branchesWithWarnings: activeBranches.filter(branch => branch.inventory.warningCount > 0).length,
    branchesWithIncompleteSetup: activeBranches.filter(branch => !branch.inventory.setupComplete).length,
  };
}
