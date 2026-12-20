export function assignedBranchId(user) {
  return user?.operational_branch_id || user?.operationalBranchId || '';
}

export function inventoryLoadErrorMessage(error) {
  if (error?.status === 401) return 'Your session has expired. Sign in again to load inventory.';
  if (error?.status === 403) return 'You do not have permission to access this branch.';
  if (error?.status === 404) return 'This bakery or its inventory could not be found.';
  return 'Unable to load inventory. Please retry.';
}
