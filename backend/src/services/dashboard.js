/** Operational totals deliberately include active branches regardless of owner assignment. */
export function summarizeActiveBranchOperations(branches = []) {
  return branches.filter(branch => branch.status === 'active').reduce((totals, branch) => {
    totals.branches += 1;
    for (const field of ['staffCount', 'purchaseOrders']) {
      totals[field] += Number(branch[field] ?? 0);
    }
    return totals;
  }, {
    branches: 0,
    staffCount: 0,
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
