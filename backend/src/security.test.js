import test from 'node:test';
import assert from 'node:assert/strict';
import { assertBranchRecordAccess, getOperationalBranchId } from './middleware/auth.js';
import { principalFromStaff } from './services/auth.js';
import { assertInventoryItemBranch } from './services/business.js';
import { isDevPasswordProvisioningEnabled, validateProvisioningEnvironment } from './services/provisioning.js';

test('branch record authorization allows global admin and only an assigned branch to branch users', () => {
  assert.doesNotThrow(() => assertBranchRecordAccess({ role: 'admin', branchId: null }, 'branch-b'));
  assert.doesNotThrow(() => assertBranchRecordAccess({ role: 'owner', branchId: 'branch-a' }, 'branch-a'));
  assert.throws(() => assertBranchRecordAccess({ role: 'owner', branchId: 'branch-a' }, 'branch-b'), { code: 'BRANCH_FORBIDDEN' });
  assert.throws(() => assertBranchRecordAccess({ role: 'cashier', branchId: null }, 'branch-a'), { code: 'BRANCH_FORBIDDEN' });
});

test('current database account data replaces stale JWT role and branch claims', () => {
  const principal = principalFromStaff({ id: 'staff-a', username: 'user-a', fullName: 'User A', role: 'owner', branchId: 'branch-a', status: 'active' });
  assert.deepEqual(principal, { sub: 'staff-a', username: 'user-a', fullName: 'User A', role: 'owner', branchId: 'branch-a' });
  assert.throws(() => principalFromStaff({ id: 'staff-a', status: 'inactive' }), { code: 'UNAUTHENTICATED' });
});

test('operational bakery comes only from the authenticated assignment or sole owned branch', () => {
  assert.equal(getOperationalBranchId({ role: 'admin', assignedBranchId: 'branch-a', authorizedBranchIds: ['branch-a', 'branch-b'] }), 'branch-a');
  assert.equal(getOperationalBranchId({ role: 'admin', ownedBranchId: 'branch-a', branchId: 'branch-b', authorizedBranchIds: ['branch-a', 'branch-b'] }), 'branch-a');
  assert.equal(getOperationalBranchId({ role: 'owner', assignedBranchId: 'branch-b', authorizedBranchIds: ['branch-a', 'branch-b'] }), 'branch-b');
  assert.equal(getOperationalBranchId({ role: 'owner', authorizedBranchIds: ['branch-a'] }), 'branch-a');
  assert.equal(getOperationalBranchId({ role: 'owner', branchId: 'viewed-branch', authorizedBranchIds: ['branch-a', 'branch-b'] }), null);
  assert.equal(getOperationalBranchId({ role: 'admin', authorizedBranchIds: ['branch-a', 'branch-b'] }), null);
  assert.equal(getOperationalBranchId({ role: 'admin', branchId: 'viewed-branch', authorizedBranchIds: ['viewed-branch', 'other-branch'] }), null);
  assert.equal(getOperationalBranchId({ role: 'cashier', assignedBranchId: 'branch-a', branchId: 'branch-b', authorizedBranchIds: ['branch-a', 'branch-b'] }), 'branch-a');
  assert.equal(getOperationalBranchId({ role: 'cashier', assignedBranchId: 'inactive', authorizedBranchIds: [] }), null);
});

test('forecasting cannot switch from the authenticated operational branch to a viewed bakery', () => {
  const admin = { role: 'admin', assignedBranchId: 'ww', authorizedBranchIds: ['ww', 'other'], branchId: 'other', viewedBranchId: 'other' };
  const owner = { role: 'owner', assignedBranchId: 'ww', authorizedBranchIds: ['ww'], branchId: 'other', viewedBranchId: 'other' };
  assert.equal(getOperationalBranchId(admin), 'ww');
  assert.equal(getOperationalBranchId(owner), 'ww');
});

test('inventory movements require the active branch and reject branch-owned items from another branch', () => {
  assert.doesNotThrow(() => assertInventoryItemBranch(null, 'branch-a'));
  assert.doesNotThrow(() => assertInventoryItemBranch('branch-a', 'branch-a'));
  assert.throws(() => assertInventoryItemBranch('branch-b', 'branch-a'), { code: 'BRANCH_FORBIDDEN' });
  assert.throws(() => assertInventoryItemBranch(null, null), { code: 'BRANCH_REQUIRED' });
});

test('manual password provisioning is opt-in and rejected outside development', () => {
  assert.equal(isDevPasswordProvisioningEnabled({ NODE_ENV: 'development', ALLOW_DEV_PASSWORD_PROVISIONING: 'true' }), true);
  assert.equal(isDevPasswordProvisioningEnabled({ NODE_ENV: 'development' }), false);
  assert.equal(isDevPasswordProvisioningEnabled({ NODE_ENV: 'production', ALLOW_DEV_PASSWORD_PROVISIONING: 'true' }), false);
  assert.doesNotThrow(() => validateProvisioningEnvironment({ NODE_ENV: 'development', ALLOW_DEV_PASSWORD_PROVISIONING: 'true' }));
  assert.throws(() => validateProvisioningEnvironment({ NODE_ENV: 'production', ALLOW_DEV_PASSWORD_PROVISIONING: 'true' }), /only be enabled when NODE_ENV=development/);
});
