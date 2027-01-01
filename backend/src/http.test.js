import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { allowRoles } from './middleware/auth.js';
import { prisma } from './db.js';
import { resetGroqModelCacheForTests } from './services/ai/groq-client.js';
import { resetForecastAssistantCacheForTests } from './services/ai/forecasting-assistant.js';

test('role middleware allows authorized roles and rejects others', async () => {
  const app = express();
  app.get('/manager', (req, _res, next) => { req.user = { role: 'manager' }; next(); }, allowRoles('admin','manager'), (_req,res) => res.sendStatus(204));
  app.get('/admin', (req, _res, next) => { req.user = { role: 'cashier' }; next(); }, allowRoles('admin'), (_req,res) => res.sendStatus(204));
  app.use((err, _req, res, _next) => res.status(err.status || 500).json({ code: err.code }));
  const server = app.listen(0);
  try {
    const address = server.address();
    const allowed = await fetch(`http://127.0.0.1:${address.port}/manager`);
    const denied = await fetch(`http://127.0.0.1:${address.port}/admin`);
    assert.equal(allowed.status, 204);
    assert.equal(denied.status, 403);
  } finally { server.close(); }
});

test('health endpoint reports database readiness independently', async () => {
  const originalQueryRaw = prisma.$queryRaw;
  prisma.$queryRaw = async () => { throw new Error('simulated database unavailable'); };
  const { app } = await import('./app.js');
  const server = app.listen(0);
  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.status, 'ok');
    assert.equal(body.database, 'unavailable');
  } finally { server.close(); prisma.$queryRaw = originalQueryRaw; }
});

test('Super Administrator name and username edits preserve other account data and login', async () => {
  const originalJwtSecret = process.env.JWT_SECRET;
  const password = 'ExistingAdminPassword123!';
  const passwordHash = await bcrypt.hash(password, 4);
  const admin = {
    id: 'username-edit-admin',
    username: 'admin-before-edit',
    fullName: 'Username Edit Admin',
    email: 'admin@example.test',
    role: 'admin',
    branchId: null,
    status: 'active',
    passwordHash,
    branch: null,
    ownedBranch: null,
  };
  const owner = { id: 'username-edit-owner', username: 'username-edit-owner', fullName: 'Branch Owner', role: 'owner', branchId: null, status: 'active', passwordHash: admin.passwordHash, branch: null, ownedBranch: null };
  const otherAdmin = { id: 'username-edit-other-admin', username: 'Already-Used', fullName: 'Other Admin', role: 'admin', branchId: null, status: 'active', passwordHash: admin.passwordHash, branch: null, ownedBranch: null };
  const accounts = [admin, owner, otherAdmin];
  const auditEvents = [];
  const updatePayloads = [];
  const originals = [
    [prisma.staffUser, 'findUnique', prisma.staffUser.findUnique],
    [prisma.branch, 'findMany', prisma.branch.findMany],
    [prisma.accountAuditEvent, 'create', prisma.accountAuditEvent.create],
  ];
  const originalTransaction = prisma.$transaction;
  const tx = {
    staffUser: {
      findUnique: async ({ where }) => accounts.find(account => account.id === where.id) || null,
      findFirst: async ({ where }) => {
        const found = accounts.find(account => account.id !== where.id.not && account.username.toLowerCase() === where.username.equals.toLowerCase());
        return found ? { id: found.id } : null;
      },
      update: async ({ where, data }) => {
        updatePayloads.push({ id: where.id, data });
        const account = accounts.find(item => item.id === where.id);
        Object.assign(account, data);
        return { ...account, branch: null };
      },
    },
    accountAuditEvent: { create: async ({ data }) => { auditEvents.push(data); return data; } },
  };

  try {
    process.env.JWT_SECRET = 'username-edit-http-test-secret-with-more-than-32-characters';
    prisma.staffUser.findUnique = async ({ where }) => {
      if (where.id) return accounts.find(account => account.id === where.id) || null;
      if (where.username) return accounts.find(account => account.username === where.username) || null;
      return null;
    };
    prisma.branch.findMany = async () => [];
    prisma.$transaction = async (work, options) => {
      if (options) assert.equal(options.isolationLevel, 'Serializable');
      return work(tx);
    };

    const { app } = await import('./app.js');
    const server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const adminToken = jwt.sign({ sub: admin.id }, process.env.JWT_SECRET);
    const ownerToken = jwt.sign({ sub: owner.id }, process.env.JWT_SECRET);
    const adminHeaders = { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' };

    try {
      const unauthenticatedName = await fetch(`${baseUrl}/api/staff/${admin.id}/admin-name`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ fullName: 'Unauthenticated Name Change' }),
      });
      const unauthenticatedNameBody = await unauthenticatedName.json();
      assert.equal(unauthenticatedName.status, 401);
      assert.equal(unauthenticatedNameBody.error.code, 'UNAUTHENTICATED');
      assert.equal(updatePayloads.length, 0);

      const nameUpdate = await fetch(`${baseUrl}/api/staff/${admin.id}/admin-name`, {
        method: 'PATCH', headers: adminHeaders, body: JSON.stringify({ fullName: '  Updated Admin Name  ' }),
      });
      const nameUpdateBody = await nameUpdate.json();
      assert.equal(nameUpdate.status, 200);
      assert.equal(nameUpdateBody.fullName, 'Updated Admin Name');
      assert.deepEqual(updatePayloads, [{ id: admin.id, data: { fullName: 'Updated Admin Name' } }]);
      assert.equal(admin.username, 'admin-before-edit');
      assert.equal(admin.passwordHash, passwordHash);
      assert.deepEqual(auditEvents[0].details, { fields: ['fullName'] });

      const blankName = await fetch(`${baseUrl}/api/staff/${admin.id}/admin-name`, {
        method: 'PATCH', headers: adminHeaders, body: JSON.stringify({ fullName: '   ' }),
      });
      const blankNameBody = await blankName.json();
      assert.equal(blankName.status, 400);
      assert.equal(blankNameBody.error.message, 'Staff name cannot be blank.');

      const refreshedNameSession = await fetch(`${baseUrl}/api/auth/me`, { headers: { authorization: `Bearer ${adminToken}` } });
      const refreshedNameSessionBody = await refreshedNameSession.json();
      assert.equal(refreshedNameSession.status, 200);
      assert.equal(refreshedNameSessionBody.user.fullName, 'Updated Admin Name');
      assert.equal(refreshedNameSessionBody.user.username, 'admin-before-edit');

      const updated = await fetch(`${baseUrl}/api/staff/${admin.id}/admin-username`, {
        method: 'PATCH', headers: adminHeaders, body: JSON.stringify({ username: 'admin-after-edit' }),
      });
      const updatedBody = await updated.json();
      assert.equal(updated.status, 200);
      assert.equal(updatedBody.username, 'admin-after-edit');
      assert.deepEqual(updatePayloads, [
        { id: admin.id, data: { fullName: 'Updated Admin Name' } },
        { id: admin.id, data: { username: 'admin-after-edit' } },
      ]);
      assert.equal(admin.passwordHash, passwordHash);
      assert.deepEqual(auditEvents[1].details, { fields: ['username'] });

      const refreshedSession = await fetch(`${baseUrl}/api/auth/me`, { headers: { authorization: `Bearer ${adminToken}` } });
      const refreshedSessionBody = await refreshedSession.json();
      assert.equal(refreshedSession.status, 200);
      assert.equal(refreshedSessionBody.user.username, 'admin-after-edit');
      assert.equal(refreshedSessionBody.user.fullName, 'Updated Admin Name');

      const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'admin-after-edit', password }),
      });
      const loginBody = await loginResponse.json();
      assert.equal(loginResponse.status, 200);
      assert.equal(loginBody.user.username, 'admin-after-edit');
      assert.ok(loginBody.token);

      const duplicate = await fetch(`${baseUrl}/api/staff/${admin.id}/admin-username`, {
        method: 'PATCH', headers: adminHeaders, body: JSON.stringify({ username: 'already-used' }),
      });
      const duplicateBody = await duplicate.json();
      assert.equal(duplicate.status, 409);
      assert.match(duplicateBody.error.message, /already in use/i);
      assert.equal(admin.username, 'admin-after-edit');

      const blank = await fetch(`${baseUrl}/api/staff/${admin.id}/admin-username`, {
        method: 'PATCH', headers: adminHeaders, body: JSON.stringify({ username: '   ' }),
      });
      const blankBody = await blank.json();
      assert.equal(blank.status, 400);
      assert.equal(blankBody.error.message, 'Username cannot be blank.');

      const denied = await fetch(`${baseUrl}/api/staff/${admin.id}/admin-username`, {
        method: 'PATCH',
        headers: { authorization: `Bearer ${ownerToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'owner-cannot-edit-admin' }),
      });
      assert.equal(denied.status, 403);
      const deniedName = await fetch(`${baseUrl}/api/staff/${admin.id}/admin-name`, {
        method: 'PATCH',
        headers: { authorization: `Bearer ${ownerToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ fullName: 'Owner Cannot Change Name' }),
      });
      assert.equal(deniedName.status, 403);
      assert.equal(updatePayloads.length, 2);
    } finally {
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  } finally {
    for (const [model, name, original] of originals) if (model && name) model[name] = original;
    prisma.$transaction = originalTransaction;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  }
});

test('shift report confirmation is registered at POST /api/shift-reports/:id/confirm', async () => {
  const { app } = await import('./app.js');
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const canonical = await fetch(`${baseUrl}/api/shift-reports/report-probe/confirm`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ acknowledged: true }),
    });
    const canonicalBody = await canonical.json();
    assert.equal(canonical.status, 401, 'the route is reached and authentication runs before report lookup');
    assert.equal(canonicalBody.error.code, 'UNAUTHENTICATED');

    const wrongMethod = await fetch(`${baseUrl}/api/shift-reports/report-probe/confirm`);
    assert.equal(wrongMethod.status, 404, 'confirmation is not registered as GET');

    const wrongPath = await fetch(`${baseUrl}/api/shift-reports/report-probe/confirmation`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ acknowledged: true }),
    });
    const wrongPathBody = await wrongPath.json();
    assert.equal(wrongPath.status, 404, 'the canonical endpoint has no duplicate alias');
    assert.equal(wrongPathBody.error.code, 'NOT_FOUND');
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test('AI planning recommendations require authentication and are only registered as an explicit POST', async () => {
  const { app } = await import('./app.js');
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const response = await fetch(`${baseUrl}/api/forecasting/ai-recommendations`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ horizonDays: 7 }) });
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, 'UNAUTHENTICATED');
    const wrongMethod = await fetch(`${baseUrl}/api/forecasting/ai-recommendations`);
    assert.equal(wrongMethod.status, 404);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test('sales image upload and extraction require authentication', async () => {
  const { app } = await import('./app.js');
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const upload = await fetch(`${baseUrl}/api/shift-reports/report-probe/sales-image`, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: Buffer.from('not an image') });
    assert.equal(upload.status, 401, 'authentication runs before image body handling');
    const extract = await fetch(`${baseUrl}/api/shift-reports/report-probe/sales-image/extract`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(extract.status, 401, 'authentication runs before report or image lookup');
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test('AI forecasting route is bakery-scoped, falls back deterministically, and performs no writes', async () => {
  const keys = ['JWT_SECRET', 'groq_api', 'GROQ_TEXT_MODEL', 'GROQ_VISION_MODEL'];
  const originalEnv = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  const branch = { id: 'forecast-bakery-a', name: 'Forecast Bakery A', status: 'active' };
  const staff = { id: 'forecast-admin-a', username: 'forecast-admin-a', fullName: 'Forecast Admin', role: 'admin', branchId: branch.id, status: 'active', branch, ownedBranch: null };
  const saved = [];
  const modelMethods = [
    [prisma.staffUser, 'findUnique', async () => staff],
    [prisma.branch, 'findMany', async () => [branch]],
    [prisma.branch, 'findFirst', async () => branch],
    [prisma.product, 'findMany', async () => []],
    [prisma.shiftReport, 'findMany', async () => []],
    [prisma.purchaseOrder, 'findMany', async () => []],
    [prisma.branchInventoryBalance, 'findMany', async () => []],
    [prisma.inventoryTransaction, 'findMany', async () => []],
  ];
  const writeMethods = [
    [prisma.shiftReport, 'create'], [prisma.shiftReport, 'update'], [prisma.shiftReport, 'updateMany'],
    [prisma.inventoryTransaction, 'create'], [prisma.inventoryTransaction, 'createMany'],
    [prisma.purchaseOrder, 'create'],
  ];
  const originalMethods = [...modelMethods.map(([model, name]) => [model, name, model[name]]), ...writeMethods.map(([model, name]) => [model, name, model[name]])];
  let groqCalls = 0;
  try {
    process.env.JWT_SECRET = 'forecast-route-test-secret-with-more-than-32-characters';
    process.env.groq_api = '';
    process.env.GROQ_TEXT_MODEL = '';
    process.env.GROQ_VISION_MODEL = '';
    for (const [model, name, implementation] of modelMethods) model[name] = implementation;
    for (const [model, name] of writeMethods) model[name] = async () => { saved.push(`${name}`); throw new Error('Forecasting must not write operational records.'); };
    resetGroqModelCacheForTests();
    resetForecastAssistantCacheForTests();

    const { app } = await import('./app.js');
    const server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const token = jwt.sign({ sub: staff.id }, process.env.JWT_SECRET);
    const realFetch = originalFetch;
    globalThis.fetch = async (url, options) => {
      if (String(url).startsWith('https://api.groq.com/')) {
        groqCalls += 1;
        const payload = String(url).endsWith('/models')
          ? { data: [{ id: 'mock-text-model' }] }
          : { choices: [{ message: { content: JSON.stringify({ recommendations: [] }) } }] };
        return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return realFetch(url, options);
    };

    const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    const denied = await fetch(`${baseUrl}/api/forecasting/ai-recommendations`, { method: 'POST', headers: { ...headers, 'x-branch-context': 'forecast-bakery-b' }, body: JSON.stringify({ horizonDays: 7 }) });
    assert.equal(denied.status, 403, 'viewed bakery context cannot switch the operational bakery');
    assert.equal(groqCalls, 0);

    const fallback = await fetch(`${baseUrl}/api/forecasting/ai-recommendations`, { method: 'POST', headers, body: JSON.stringify({ horizonDays: 7 }) });
    const fallbackBody = await fallback.json();
    assert.equal(fallback.status, 200);
    assert.equal(fallbackBody.source, 'deterministic');
    assert.equal(fallbackBody.aiAvailable, false);
    assert.equal(fallbackBody.branch.id, branch.id);
    assert.equal(fallback.headers.get('cache-control'), 'no-store');

    process.env.groq_api = 'mock-provider-key';
    process.env.GROQ_TEXT_MODEL = 'mock-text-model';
    globalThis.fetch = async (url, options) => {
      if (String(url).startsWith('https://api.groq.com/')) {
        groqCalls += 1;
        const payload = String(url).endsWith('/models')
          ? { data: [{ id: 'mock-text-model' }] }
          : { choices: [{ message: { content: JSON.stringify({ recommendations: [] }) } }] };
        return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return realFetch(url, options);
    };
    resetGroqModelCacheForTests();
    const assisted = await fetch(`${baseUrl}/api/forecasting/ai-recommendations`, { method: 'POST', headers, body: JSON.stringify({ horizonDays: 7 }) });
    const assistedBody = await assisted.json();
    assert.equal(assisted.status, 200);
    assert.equal(assistedBody.source, 'groq');
    assert.equal(assistedBody.aiAvailable, true);
    assert.equal(assistedBody.branch.id, branch.id);
    assert.deepEqual(assistedBody.recommendations, []);
    const callsAfterFirstRequest = groqCalls;
    const cached = await fetch(`${baseUrl}/api/forecasting/ai-recommendations`, { method: 'POST', headers, body: JSON.stringify({ horizonDays: 7 }) });
    assert.equal(cached.status, 200);
    assert.equal(groqCalls, callsAfterFirstRequest, 'identical bakery planning inputs reuse the cached provider result');
    assert.deepEqual(saved, [], 'recommendation requests do not write reports, inventory, or purchase orders');

    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  } finally {
    globalThis.fetch = originalFetch;
    for (const [model, name, implementation] of originalMethods) model[name] = implementation;
    for (const key of keys) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
    resetGroqModelCacheForTests();
    resetForecastAssistantCacheForTests();
  }
});

test('Super Admin branch rename trims names and rejects invalid, duplicate, and unauthorized updates', async t => {
  const originalSecret = process.env.JWT_SECRET;
  const branch = { id: 'branch-id-stays-the-same', name: 'ww', code: '11', status: 'active', address: null, contactNumber: null, managerName: null, isCommissary: false };
  const otherBranch = { id: 'other-branch', name: 'Other Bakery', code: '12', status: 'active' };
  const branches = [branch, otherBranch];
  const staff = new Map([
    ['rename-admin', { id: 'rename-admin', username: 'rename-admin', fullName: 'Rename Admin', role: 'admin', branchId: null, status: 'active', branch: null, ownedBranch: null }],
    ['rename-manager', { id: 'rename-manager', username: 'rename-manager', fullName: 'Rename Manager', role: 'manager', branchId: branch.id, status: 'active', branch, ownedBranch: null }],
    ['rename-owner', { id: 'rename-owner', username: 'rename-owner', fullName: 'Rename Owner', role: 'owner', branchId: branch.id, status: 'active', branch, ownedBranch: branch }],
  ]);
  const updateCalls = [];
  const originals = [
    [prisma.staffUser, 'findUnique', prisma.staffUser.findUnique],
    [prisma.branch, 'findMany', prisma.branch.findMany],
    [prisma.branch, 'findUnique', prisma.branch.findUnique],
    [prisma.branch, 'findFirst', prisma.branch.findFirst],
    [prisma.branch, 'update', prisma.branch.update],
    [prisma, '$transaction', prisma.$transaction],
  ];
  let server;
  try {
    process.env.JWT_SECRET = 'branch-rename-test-secret-with-more-than-32-characters';
    prisma.staffUser.findUnique = async ({ where }) => staff.get(where.id) || null;
    prisma.branch.findMany = async ({ where }) => branches.filter(item => item.status === where.status);
    prisma.branch.findUnique = async ({ where }) => branches.find(item => item.id === where.id) || null;
    prisma.branch.findFirst = async ({ where }) => {
      const candidate = branches.find(item => item.id !== where.id?.not && item.name.toLocaleLowerCase() === where.name.equals.toLocaleLowerCase());
      return candidate ? { id: candidate.id } : null;
    };
    prisma.branch.update = async ({ where, data }) => {
      updateCalls.push({ where, data: structuredClone(data) });
      Object.assign(branch, data);
      return { ...branch, owner: null };
    };
    prisma.$transaction = async work => work(prisma);

    const { app } = await import('./app.js');
    server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}/api/branches/${branch.id}`;
    const adminToken = jwt.sign({ sub: 'rename-admin' }, process.env.JWT_SECRET);
    const managerToken = jwt.sign({ sub: 'rename-manager' }, process.env.JWT_SECRET);
    const ownerToken = jwt.sign({ sub: 'rename-owner' }, process.env.JWT_SECRET);
    const patch = (token, name) => fetch(url, { method: 'PATCH', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ name }) });

    await t.test('Super Admin saves a trimmed name on the same branch record', async () => {
      const response = await patch(adminToken, ' Biasong ');
      const result = await response.json();
      assert.equal(response.status, 200);
      assert.equal(result.id, 'branch-id-stays-the-same');
      assert.equal(result.name, 'Biasong');
      assert.deepEqual(updateCalls[0], { where: { id: branch.id }, data: { name: 'Biasong' } });
    });

    await t.test('blank and duplicate names are rejected without updating the branch', async () => {
      const before = updateCalls.length;
      const blank = await patch(adminToken, '   ');
      assert.equal(blank.status, 400);
      assert.equal((await blank.json()).error.code, 'BRANCH_VALIDATION_ERROR');
      const duplicate = await patch(adminToken, ' other bakery ');
      assert.equal(duplicate.status, 409);
      assert.equal((await duplicate.json()).error.code, 'BRANCH_NAME_TAKEN');
      assert.equal(updateCalls.length, before);
      assert.equal(branch.name, 'Biasong');
    });

    await t.test('branch managers cannot rename a branch through the API', async () => {
      const before = updateCalls.length;
      const response = await patch(managerToken, 'Unauthorized Rename');
      assert.equal(response.status, 403);
      assert.equal((await response.json()).error.code, 'FORBIDDEN');
      assert.equal(updateCalls.length, before);
      assert.equal(branch.name, 'Biasong');
    });

    await t.test('branch owners retain their prior read-only branch-record permission', async () => {
      const before = updateCalls.length;
      const response = await patch(ownerToken, 'Owner Rename Attempt');
      assert.equal(response.status, 403);
      assert.equal((await response.json()).error.code, 'FORBIDDEN');
      assert.equal(updateCalls.length, before);
      assert.equal(branch.name, 'Biasong');
    });
  } finally {
    if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    for (const [model, name, implementation] of originals) model[name] = implementation;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});
