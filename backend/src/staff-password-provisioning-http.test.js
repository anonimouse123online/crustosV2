import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from './db.js';

test('Super Administrators and same-branch owners can set staff passwords in production', async () => {
  const originalEnv = {
    JWT_SECRET: process.env.JWT_SECRET,
    NODE_ENV: process.env.NODE_ENV,
    ALLOW_DEV_PASSWORD_PROVISIONING: process.env.ALLOW_DEV_PASSWORD_PROVISIONING,
  };
  const passwordHash = await bcrypt.hash('ExistingStaffPassword123!', 4);
  const branchA = { id: 'staff-password-branch-a', name: 'Bakery A', status: 'active', ownerId: 'staff-password-owner-a' };
  const branchB = { id: 'staff-password-branch-b', name: 'Bakery B', status: 'active', ownerId: 'staff-password-owner-b' };
  const accounts = new Map([
    ['staff-password-admin', { id: 'staff-password-admin', username: 'staff-password-admin', fullName: 'Super Admin', role: 'admin', branchId: null, status: 'active', passwordHash, branch: null, ownedBranch: null }],
    ['staff-password-owner-a', { id: 'staff-password-owner-a', username: 'staff-password-owner-a', fullName: 'Owner A', role: 'owner', branchId: branchA.id, status: 'active', passwordHash, branch: branchA, ownedBranch: branchA }],
    ['staff-password-owner-b', { id: 'staff-password-owner-b', username: 'staff-password-owner-b', fullName: 'Owner B', role: 'owner', branchId: branchB.id, status: 'active', passwordHash, branch: branchB, ownedBranch: branchB }],
    ['staff-password-cashier', { id: 'staff-password-cashier', username: 'staff-password-cashier', fullName: 'Cashier', role: 'cashier', branchId: branchA.id, status: 'active', passwordHash, branch: branchA, ownedBranch: null }],
    ['staff-password-pending-a', { id: 'staff-password-pending-a', username: 'pending-a', fullName: 'Pending A', role: 'cashier', branchId: branchA.id, status: 'pending', passwordHash, branch: branchA, ownedBranch: null }],
    ['staff-password-pending-b', { id: 'staff-password-pending-b', username: 'pending-b', fullName: 'Pending B', role: 'cashier', branchId: branchB.id, status: 'pending', passwordHash, branch: branchB, ownedBranch: null }],
  ]);
  let createdSequence = 0;
  const createdUsers = [];
  const activationTokens = new Map([
    ['staff-password-pending-a', [{ id: 'activation-a', consumedAt: null }]],
    ['staff-password-pending-b', [{ id: 'activation-b', consumedAt: null }]],
  ]);
  const originals = {
    staffFindUnique: prisma.staffUser.findUnique,
    staffCreate: prisma.staffUser.create,
    staffUpdate: prisma.staffUser.update,
    branchFindMany: prisma.branch.findMany,
    branchFindFirst: prisma.branch.findFirst,
    tokenUpdateMany: prisma.accountActivationToken.updateMany,
    tokenCreate: prisma.accountActivationToken.create,
    auditCreate: prisma.accountAuditEvent.create,
    transaction: prisma.$transaction,
  };

  try {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'staff-password-http-test-secret-with-at-least-32-characters';
    delete process.env.ALLOW_DEV_PASSWORD_PROVISIONING;

    prisma.staffUser.findUnique = async ({ where }) => {
      if (where.id) return accounts.get(where.id) || null;
      if (where.username) return [...accounts.values()].find(account => account.username === where.username) || null;
      return null;
    };
    prisma.staffUser.create = async ({ data }) => {
      const user = { id: `staff-password-created-${++createdSequence}`, ...data, branch: [...[branchA, branchB]].find(branch => branch.id === data.branchId) || null, ownedBranch: null };
      accounts.set(user.id, user);
      createdUsers.push(user);
      return user;
    };
    prisma.staffUser.update = async ({ where, data }) => {
      const user = accounts.get(where.id);
      Object.assign(user, data);
      return { ...user, branch: [...[branchA, branchB]].find(branch => branch.id === user.branchId) || null };
    };
    prisma.branch.findMany = async ({ where }) => [branchA, branchB].filter(branch => {
      if (where.status && branch.status !== where.status) return false;
      if (where.id && branch.id !== where.id) return false;
      if (!where.OR) return true;
      return where.OR.some(condition => condition.ownerId === branch.ownerId
        || (condition.id === branch.id && condition.OR?.some(item => item.ownerId === null || item.ownerId === branch.ownerId)));
    });
    prisma.branch.findFirst = async ({ where }) => {
      const branch = [branchA, branchB].find(item => item.id === where.id);
      if (!branch) return null;
      const allowed = where.OR.some(condition => condition.ownerId === branch.ownerId
        || (condition.id === branch.id && condition.OR?.some(item => item.ownerId === null || item.ownerId === branch.ownerId)));
      return allowed ? { id: branch.id } : null;
    };
    prisma.accountActivationToken.updateMany = async ({ where, data }) => {
      for (const token of activationTokens.get(where.userId) || []) {
        if (where.consumedAt === null && token.consumedAt === null) Object.assign(token, data);
      }
      return { count: (activationTokens.get(where.userId) || []).length };
    };
    prisma.accountActivationToken.create = async ({ data }) => data;
    prisma.accountAuditEvent.create = async ({ data }) => data;
    prisma.$transaction = async (work, options) => {
      if (options) assert.equal(options.isolationLevel, 'Serializable');
      return work(prisma);
    };

    const { app } = await import('./app.js');
    const server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
    const tokens = Object.fromEntries([...accounts.keys()].map(id => [id, jwt.sign({ sub: id }, process.env.JWT_SECRET)]));
    const request = (path, { method = 'GET', token, body } = {}) => fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

    try {
      const adminPassword = 'AdminSetStaffPassword123!';
      const adminCreate = await request('/staff', {
        method: 'POST', token: tokens['staff-password-admin'],
        body: { fullName: 'Admin Created Cashier', username: 'admin-created-cashier', role: 'cashier', branchId: branchA.id, password: adminPassword },
      });
      const adminCreateBody = await adminCreate.json();
      assert.equal(adminCreate.status, 201);
      assert.equal(adminCreateBody.user.status, 'active');
      assert.equal(adminCreateBody.activationUrl, undefined);
      assert.equal(adminCreateBody.user.passwordHash, undefined);
      assert.doesNotMatch(JSON.stringify(adminCreateBody), new RegExp(adminPassword));
      const adminCreatedAccount = createdUsers.at(-1);
      assert.notEqual(adminCreatedAccount.passwordHash, adminPassword);
      assert.equal(await bcrypt.compare(adminPassword, adminCreatedAccount.passwordHash), true);

      const adminLogin = await request('/auth/login', { method: 'POST', body: { username: adminCreatedAccount.username, password: adminPassword } });
      const adminLoginBody = await adminLogin.json();
      assert.equal(adminLogin.status, 200);
      assert.equal(adminLoginBody.user.status, undefined);
      assert.equal(adminLoginBody.user.username, 'admin-created-cashier');
      assert.equal(adminLoginBody.user.passwordHash, undefined);
      assert.ok(adminLoginBody.token);

      const ownerPassword = 'OwnerSetStaffPassword123!';
      const ownerCreate = await request('/staff', {
        method: 'POST', token: tokens['staff-password-owner-a'],
        body: { fullName: 'Owner Created Cashier', username: 'owner-created-cashier', role: 'cashier', branchId: branchA.id, password: ownerPassword, confirmPassword: ownerPassword },
      });
      const ownerCreateBody = await ownerCreate.json();
      assert.equal(ownerCreate.status, 201);
      assert.equal(ownerCreateBody.user.status, 'active');
      assert.equal(ownerCreateBody.user.branchId, branchA.id);
      assert.equal(ownerCreateBody.activationUrl, undefined);
      assert.notEqual(createdUsers.at(-1).passwordHash, ownerPassword);
      const ownerCreatedAccount = createdUsers.at(-1);
      const ownerInitialHash = ownerCreatedAccount.passwordHash;
      const ownerActivePasswordChange = await request(`/staff/${ownerCreatedAccount.id}`, {
        method: 'PATCH', token: tokens['staff-password-owner-a'],
        body: { password: 'OwnerChangedActivePassword123!', confirmPassword: 'OwnerChangedActivePassword123!' },
      });
      assert.equal(ownerActivePasswordChange.status, 403);
      assert.equal(ownerCreatedAccount.passwordHash, ownerInitialHash);

      const pendingPassword = 'OwnerActivatedStaff123!';
      const pendingUpdate = await request('/staff/staff-password-pending-a', {
        method: 'PATCH', token: tokens['staff-password-owner-a'],
        body: { password: pendingPassword, confirmPassword: pendingPassword },
      });
      const pendingUpdateBody = await pendingUpdate.json();
      assert.equal(pendingUpdate.status, 200);
      assert.equal(pendingUpdateBody.status, 'active');
      assert.equal(pendingUpdateBody.passwordHash, undefined);
      assert.equal(await bcrypt.compare(pendingPassword, accounts.get('staff-password-pending-a').passwordHash), true);
      assert.ok(activationTokens.get('staff-password-pending-a')[0].consumedAt instanceof Date);

      const crossBranchCreate = await request('/staff', {
        method: 'POST', token: tokens['staff-password-owner-a'],
        body: { fullName: 'Wrong Branch', username: 'wrong-branch-cashier', role: 'cashier', branchId: branchB.id, password: ownerPassword, confirmPassword: ownerPassword },
      });
      assert.equal(crossBranchCreate.status, 403);
      assert.equal(accounts.has('wrong-branch-cashier'), false);

      const crossBranchUpdate = await request('/staff/staff-password-pending-b', {
        method: 'PATCH', token: tokens['staff-password-owner-a'],
        body: { password: pendingPassword, confirmPassword: pendingPassword },
      });
      assert.equal(crossBranchUpdate.status, 404);
      assert.equal(accounts.get('staff-password-pending-b').status, 'pending');
      assert.equal(activationTokens.get('staff-password-pending-b')[0].consumedAt, null);

      const adminPendingPassword = 'AdminActivatedStaff123!';
      const adminPendingUpdate = await request('/staff/staff-password-pending-b', {
        method: 'PATCH', token: tokens['staff-password-admin'],
        body: { password: adminPendingPassword },
      });
      const adminPendingUpdateBody = await adminPendingUpdate.json();
      assert.equal(adminPendingUpdate.status, 200);
      assert.equal(adminPendingUpdateBody.status, 'active');
      assert.equal(adminPendingUpdateBody.passwordHash, undefined);
      assert.equal(await bcrypt.compare(adminPendingPassword, accounts.get('staff-password-pending-b').passwordHash), true);
      assert.ok(activationTokens.get('staff-password-pending-b')[0].consumedAt instanceof Date);

      const cashierCreate = await request('/staff', {
        method: 'POST', token: tokens['staff-password-cashier'],
        body: { fullName: 'Forbidden', username: 'cashier-created-user', role: 'cashier', branchId: branchA.id, password: adminPassword },
      });
      assert.equal(cashierCreate.status, 403);
      const cashierUpdate = await request('/staff/staff-password-pending-a', {
        method: 'PATCH', token: tokens['staff-password-cashier'], body: { password: adminPassword },
      });
      assert.equal(cashierUpdate.status, 403);
      assert.equal(accounts.has('cashier-created-user'), false);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  } finally {
    process.env.JWT_SECRET = originalEnv.JWT_SECRET;
    process.env.NODE_ENV = originalEnv.NODE_ENV;
    if (originalEnv.ALLOW_DEV_PASSWORD_PROVISIONING === undefined) delete process.env.ALLOW_DEV_PASSWORD_PROVISIONING;
    else process.env.ALLOW_DEV_PASSWORD_PROVISIONING = originalEnv.ALLOW_DEV_PASSWORD_PROVISIONING;
    prisma.staffUser.findUnique = originals.staffFindUnique;
    prisma.staffUser.create = originals.staffCreate;
    prisma.staffUser.update = originals.staffUpdate;
    prisma.branch.findMany = originals.branchFindMany;
    prisma.branch.findFirst = originals.branchFindFirst;
    prisma.accountActivationToken.updateMany = originals.tokenUpdateMany;
    prisma.accountActivationToken.create = originals.tokenCreate;
    prisma.accountAuditEvent.create = originals.auditCreate;
    prisma.$transaction = originals.transaction;
  }
});
