import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from './db.js';

test('attendance is explicitly clocked, self-owned, and scoped for owners and Super Administrators', async () => {
  const originalJwtSecret = process.env.JWT_SECRET;
  const password = 'CashierAttendancePassword123!';
  const passwordHash = await bcrypt.hash(password, 4);
  const branchA = { id: 'attendance-branch-a', name: 'Attendance Bakery A', status: 'active', ownerId: 'attendance-owner-a' };
  const branchB = { id: 'attendance-branch-b', name: 'Attendance Bakery B', status: 'active', ownerId: 'attendance-owner-b' };
  const branches = [branchA, branchB];
  const staff = new Map([
    ['attendance-admin', { id: 'attendance-admin', username: 'attendance-admin', fullName: 'Attendance Admin', role: 'admin', branchId: null, status: 'active', passwordHash, branch: null, ownedBranch: null }],
    ['attendance-owner-a', { id: 'attendance-owner-a', username: 'attendance-owner-a', fullName: 'Owner A', role: 'owner', branchId: branchA.id, status: 'active', passwordHash, branch: branchA, ownedBranch: branchA }],
    ['attendance-owner-b', { id: 'attendance-owner-b', username: 'attendance-owner-b', fullName: 'Owner B', role: 'owner', branchId: branchB.id, status: 'active', passwordHash, branch: branchB, ownedBranch: branchB }],
    ['attendance-cashier-a', { id: 'attendance-cashier-a', username: 'attendance-cashier-a', fullName: 'Cashier A', role: 'cashier', branchId: branchA.id, status: 'active', passwordHash, branch: branchA, ownedBranch: null }],
    ['attendance-cashier-b', { id: 'attendance-cashier-b', username: 'attendance-cashier-b', fullName: 'Cashier B', role: 'cashier', branchId: branchB.id, status: 'active', passwordHash, branch: branchB, ownedBranch: null }],
  ]);
  const records = [];
  const createCalls = [];
  const updateCalls = [];
  const originals = [
    [prisma.staffUser, 'findUnique', prisma.staffUser.findUnique],
    [prisma.branch, 'findMany', prisma.branch.findMany],
    [prisma.branch, 'findUnique', prisma.branch.findUnique],
    [prisma.branch, 'findFirst', prisma.branch.findFirst],
    [prisma.attendanceRecord, 'findFirst', prisma.attendanceRecord.findFirst],
    [prisma.attendanceRecord, 'findMany', prisma.attendanceRecord.findMany],
    [prisma.attendanceRecord, 'create', prisma.attendanceRecord.create],
    [prisma.attendanceRecord, 'update', prisma.attendanceRecord.update],
  ];
  const originalTransaction = prisma.$transaction;
  const matchesWhere = (record, where = {}) => {
    if (where.staffId && record.staffId !== where.staffId) return false;
    if (where.branchId && record.branchId !== where.branchId) return false;
    if (where.clockOutAt === null && record.clockOutAt !== null) return false;
    if (where.clockInAt && (record.clockInAt < where.clockInAt.gte || record.clockInAt >= where.clockInAt.lt)) return false;
    return true;
  };
  const expand = record => ({
    ...record,
    staff: staff.get(record.staffId),
    branch: branches.find(branch => branch.id === record.branchId),
  });

  try {
    process.env.JWT_SECRET = 'attendance-http-test-secret-with-more-than-32-characters';
    prisma.staffUser.findUnique = async ({ where }) => {
      if (where.id) return staff.get(where.id) || null;
      if (where.username) return [...staff.values()].find(user => user.username === where.username) || null;
      return null;
    };
    prisma.branch.findMany = async ({ where = {} }) => {
      let result = branches.filter(branch => branch.status === where.status);
      if (where.id) result = result.filter(branch => branch.id === where.id);
      if (where.OR) {
        result = result.filter(branch => where.OR.some(condition => {
          if (condition.ownerId) return branch.ownerId === condition.ownerId;
          if (condition.id) return branch.id === condition.id && condition.OR.some(item => item.ownerId === null || item.ownerId === branch.ownerId);
          return false;
        }));
      }
      return result;
    };
    prisma.branch.findUnique = async ({ where }) => branches.find(branch => branch.id === where.id) || null;
    prisma.branch.findFirst = async ({ where }) => {
      const branch = branches.find(item => item.id === where.id);
      if (!branch || !where.OR.some(condition => condition.ownerId === branch.ownerId || (condition.id === branch.id && condition.OR.some(item => item.ownerId === null || item.ownerId === branch.ownerId)))) return null;
      return { id: branch.id };
    };
    prisma.attendanceRecord.findFirst = async ({ where }) => {
      const found = records.filter(record => matchesWhere(record, where)).sort((a, b) => b.clockInAt - a.clockInAt)[0];
      return found ? expand(found) : null;
    };
    prisma.attendanceRecord.findMany = async ({ where }) => records.filter(record => matchesWhere(record, where)).sort((a, b) => b.clockInAt - a.clockInAt).map(expand);
    prisma.attendanceRecord.create = async ({ data }) => {
      createCalls.push(structuredClone(data));
      const record = { id: `attendance-record-${records.length + 1}`, ...data, clockOutAt: null, createdAt: new Date(), updatedAt: new Date() };
      records.push(record);
      return expand(record);
    };
    prisma.attendanceRecord.update = async ({ where, data }) => {
      updateCalls.push({ where, data });
      const record = records.find(item => item.id === where.id);
      Object.assign(record, data, { updatedAt: new Date() });
      return expand(record);
    };
    prisma.$transaction = async (work, options) => {
      assert.equal(options?.isolationLevel, 'Serializable');
      return work(prisma);
    };

    const { app } = await import('./app.js');
    const server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
    const attendanceDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const tokens = Object.fromEntries([...staff.keys()].map(id => [id, jwt.sign({ sub: id }, process.env.JWT_SECRET)]));
    const request = (path, { method = 'GET', token, body } = {}) => fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

    try {
      const login = await request('/auth/login', { method: 'POST', body: { username: 'attendance-cashier-a', password } });
      assert.equal(login.status, 200);
      assert.equal(records.length, 0, 'login alone must not create attendance');

      const beforeClockIn = Date.now();
      const clockIn = await request('/attendance/me/clock-in', { method: 'POST', token: tokens['attendance-cashier-a'], body: {} });
      const clockInBody = await clockIn.json();
      assert.equal(clockIn.status, 201);
      assert.equal(clockInBody.staffId, 'attendance-cashier-a');
      assert.equal(clockInBody.branchId, branchA.id);
      assert.ok(Date.parse(clockInBody.clockInAt) >= beforeClockIn, 'clock-in time is generated by the server');
      assert.equal(createCalls.length, 1);

      const spoofedClockIn = await request('/attendance/me/clock-in', {
        method: 'POST', token: tokens['attendance-cashier-a'], body: { staffId: 'attendance-cashier-b', branchId: branchB.id },
      });
      assert.equal(spoofedClockIn.status, 400, 'cashier-supplied staff and branch identifiers are rejected');
      assert.equal(createCalls.length, 1);

      const duplicateClockIn = await request('/attendance/me/clock-in', { method: 'POST', token: tokens['attendance-cashier-a'], body: {} });
      const duplicateBody = await duplicateClockIn.json();
      assert.equal(duplicateClockIn.status, 409);
      assert.equal(duplicateBody.error.code, 'ATTENDANCE_ALREADY_CLOCKED_IN');
      assert.equal(createCalls.length, 1);

      const beforeClockOut = Date.now();
      const clockOut = await request('/attendance/me/clock-out', { method: 'POST', token: tokens['attendance-cashier-a'], body: {} });
      const clockOutBody = await clockOut.json();
      assert.equal(clockOut.status, 200);
      assert.ok(Date.parse(clockOutBody.clockOutAt) >= beforeClockOut, 'clock-out time is generated by the server');
      assert.deepEqual(updateCalls[0].data, { clockOutAt: new Date(clockOutBody.clockOutAt) });

      const invalidClockOut = await request('/attendance/me/clock-out', { method: 'POST', token: tokens['attendance-cashier-a'], body: {} });
      const invalidClockOutBody = await invalidClockOut.json();
      assert.equal(invalidClockOut.status, 409);
      assert.equal(invalidClockOutBody.error.code, 'ATTENDANCE_NOT_CLOCKED_IN');

      const ownerRecords = await request(`/attendance/staff?date=${attendanceDate}`, { token: tokens['attendance-owner-a'] });
      assert.equal(ownerRecords.status, 200);
      const ownerBody = await ownerRecords.json();
      assert.equal(ownerBody.branchId, branchA.id);
      assert.deepEqual(ownerBody.records.map(record => record.staffId), ['attendance-cashier-a']);

      const ownerForeignBranch = await request(`/attendance/staff?branchId=${branchB.id}`, { token: tokens['attendance-owner-a'] });
      assert.equal(ownerForeignBranch.status, 403);

      const cashierCannotMonitor = await request('/attendance/staff', { token: tokens['attendance-cashier-a'] });
      assert.equal(cashierCannotMonitor.status, 403);
      const ownerCannotClock = await request('/attendance/me/clock-in', { method: 'POST', token: tokens['attendance-owner-a'], body: {} });
      assert.equal(ownerCannotClock.status, 403);
      const adminCannotClockForCashier = await request('/attendance/me/clock-in', { method: 'POST', token: tokens['attendance-admin'], body: {} });
      assert.equal(adminCannotClockForCashier.status, 403);

      const secondCashierLogin = await request('/auth/login', { method: 'POST', body: { username: 'attendance-cashier-b', password } });
      assert.equal(secondCashierLogin.status, 200);
      assert.equal(records.length, 1, 'another login also does not create attendance');
      const secondClockIn = await request('/attendance/me/clock-in', { method: 'POST', token: tokens['attendance-cashier-b'], body: {} });
      assert.equal(secondClockIn.status, 201);
      const adminRecords = await request('/attendance/staff', { token: tokens['attendance-admin'] });
      assert.equal(adminRecords.status, 200);
      const adminBody = await adminRecords.json();
      assert.equal(adminBody.records.length, 2, 'Super Administrator sees records across branches');
      const adminBranchRecords = await request(`/attendance/staff?branchId=${branchB.id}`, { token: tokens['attendance-admin'] });
      const adminBranchBody = await adminBranchRecords.json();
      assert.equal(adminBranchRecords.status, 200);
      assert.deepEqual(adminBranchBody.records.map(record => record.staffId), ['attendance-cashier-b']);
    } finally {
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  } finally {
    for (const [model, method, original] of originals) model[method] = original;
    prisma.$transaction = originalTransaction;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  }
});
