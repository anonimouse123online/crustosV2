import test from 'node:test';
import assert from 'node:assert/strict';
import { assignedBranchId, inventoryLoadErrorMessage } from './branch-inventory.js';

test('branch owners always resolve inventory to their authenticated branch assignment', () => {
  assert.equal(assignedBranchId({ role: 'owner', operational_branch_id: 'assigned-branch', branch_id: 'viewed-branch' }), 'assigned-branch');
  assert.equal(assignedBranchId({ role: 'owner', operationalBranchId: 'assigned-branch' }), 'assigned-branch');
  assert.equal(assignedBranchId({ role: 'owner', branch_id: 'viewed-branch' }), '');
  assert.equal(assignedBranchId({ role: 'owner' }), '');
});

test('inventory failures distinguish authorization from server and network errors', () => {
  assert.equal(inventoryLoadErrorMessage({ status: 403 }), 'You do not have permission to access this branch.');
  assert.match(inventoryLoadErrorMessage({ status: 401 }), /session has expired/);
  assert.match(inventoryLoadErrorMessage({ status: 404 }), /could not be found/);
  assert.equal(inventoryLoadErrorMessage({ status: 500 }), 'Unable to load inventory. Please retry.');
  assert.equal(inventoryLoadErrorMessage(new Error('Network error')), 'Unable to load inventory. Please retry.');
});
