import test from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../errors.js';
import { createDailyChecks, normalizedBusinessDate } from './daily-checks.js';

function makeDb() {
  const rows = [];
  const items = [
    { id: 'flour', name: 'Flour', unit: 'kg', status: 'active', branchId: null },
    { id: 'sugar', name: 'Sugar', unit: 'kg', status: 'active', branchId: 'B' },
  ];
  const tx = {
    rows,
    ingredient: { findMany: async ({ where }) => items.filter(item => where.id.in.includes(item.id) && item.status === 'active' && where.OR.some(scope => scope.branchId === null ? item.branchId === null : item.branchId === scope.branchId)) },
    inventoryCheck: {
      findMany: async ({ where }) => rows.filter(row => where.idempotencyKey
        ? where.idempotencyKey.in.includes(row.idempotencyKey)
        : row.branchId === where.branchId && row.itemType === where.itemType && where.itemId.in.includes(row.itemId) && row.businessDate.getTime() === where.businessDate.getTime()),
      create: async ({ data }) => {
        if (rows.some(row => row.idempotencyKey === data.idempotencyKey || (row.branchId === data.branchId && row.itemType === data.itemType && row.itemId === data.itemId && row.businessDate.getTime() === data.businessDate.getTime()))) throw new AppError(409, 'Unique key conflict', 'DAILY_CHECK_EXISTS');
        rows.push(data);
        return data;
      },
    },
  };
  return tx;
}

const owner = { sub: 'owner-A', role: 'owner', branchId: 'A' };
const admin = { sub: 'admin', role: 'admin', branchId: null };
const assertOwner = async () => {};
const row = (overrides = {}) => ({ branchId: 'A', checkDate: '2026-10-31', idempotencyKey: '730b5511-39d5-4f44-a3f7-598258c79f75', itemType: 'ingredient', itemId: 'flour', itemNameSnapshot: 'Flour', unit: 'kg', beginningQty: 8, endingQty: 6, ...overrides });

test('daily check submission retries return the original rows without inserting duplicates', async () => {
  const db = makeDb();
  const first = await createDailyChecks(db, owner, [row()], assertOwner);
  const retry = await createDailyChecks(db, owner, [row()], assertOwner);
  assert.equal(first.duplicate, false);
  assert.equal(retry.duplicate, true);
  assert.equal(db.rows.length, 1);
  assert.equal(db.rows[0].variance, -2);
  assert.equal(db.rows[0].recordedBy, owner.sub);
});

test('daily checks are unique per branch, ingredient and UTC business date', async () => {
  const db = makeDb();
  await createDailyChecks(db, owner, [row()], assertOwner);
  await createDailyChecks(db, owner, [row({ checkDate: '2026-11-01', idempotencyKey: '9ea70542-6959-4f77-9550-a70b41e94299' })], assertOwner);
  await assert.rejects(createDailyChecks(db, admin, [row({ branchId: 'B', itemId: 'sugar', idempotencyKey: '54dc7fe0-96b0-4020-84c0-a1d26edf18e1' })], assertOwner), { code: 'OPERATIONAL_BRANCH_REQUIRED' });
  await createDailyChecks(db, { ...admin, branchId: 'B', operationalBranchId: 'B' }, [row({ branchId: 'B', itemId: 'sugar', idempotencyKey: '54dc7fe0-96b0-4020-84c0-a1d26edf18e1' })], assertOwner);
  assert.equal(db.rows.length, 3);
  assert.equal(normalizedBusinessDate('2026-10-31').toISOString(), '2026-10-31T00:00:00.000Z');
});

test('daily checks reject negative counts, wrong units and cross-branch submissions', async () => {
  const db = makeDb();
  await assert.rejects(createDailyChecks(db, owner, [row({ endingQty: -1 })], assertOwner), { code: 'INVALID_DAILY_CHECK' });
  await assert.rejects(createDailyChecks(db, owner, [row({ unit: 'g' })], assertOwner), { code: 'INVENTORY_UNIT_MISMATCH' });
  await assert.rejects(createDailyChecks(db, owner, [row({ branchId: 'B', itemId: 'sugar' })], assertOwner), { code: 'BRANCH_FORBIDDEN' });
  assert.equal(db.rows.length, 0);
});

test('concurrent writes for the same business key leave one record', async () => {
  const db = makeDb();
  const results = await Promise.allSettled([
    createDailyChecks(db, owner, [row()], assertOwner),
    createDailyChecks(db, owner, [row({ idempotencyKey: '54dc7fe0-96b0-4020-84c0-a1d26edf18e1' })], assertOwner),
  ]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter(result => result.status === 'rejected').length, 1);
  assert.equal(db.rows.length, 1);
});
