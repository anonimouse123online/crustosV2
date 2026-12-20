import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../db.js';
import { createSale, createSaleInTransaction } from './business.js';

const product = { id: 'product-a', name: 'Pandesal', branchId: null, sellingPrice: 10, costPrice: 2, unit: 'piece' };
const input = { branchId: 'branch-a', idempotencyKey: 'key-a', items: [{ productId: product.id, quantity: 2 }], paymentMethod: 'cash' };
const cashier = { sub: 'cashier-a', role: 'cashier', branchId: 'branch-a', fullName: 'Cashier A' };

function makeTx() {
  const sales = new Map();
  const movements = new Map();
  let saleCreates = 0;
  let movementCreates = 0;
  const tx = {
    sales,
    movements,
    get saleCreates() { return saleCreates; },
    get movementCreates() { return movementCreates; },
    appSetting: { findFirst: async () => ({ taxRate: 0, defaultBranchId: 'branch-a' }) },
    product: {
      findMany: async ({ where }) => where.id.in.includes(product.id) ? [product] : [],
      findUnique: async ({ where }) => where.id === product.id ? product : null,
    },
    saleTransaction: {
      findUnique: async ({ where }) => sales.get(where.idempotencyKey) || null,
      create: async ({ data }) => {
        if (sales.has(data.idempotencyKey)) throw Object.assign(new Error('unique conflict'), { code: 'P2002' });
        saleCreates += 1;
        const sale = { id: `sale-${saleCreates}`, ...data, items: data.items.create, branch: { id: data.branchId } };
        sales.set(data.idempotencyKey, sale);
        return sale;
      },
    },
    inventoryTransaction: {
      findUnique: async ({ where }) => movements.get(where.idempotencyKey) || null,
      create: async ({ data }) => {
        if (movements.has(data.idempotencyKey)) throw Object.assign(new Error('unique conflict'), { code: 'P2002' });
        movementCreates += 1;
        movements.set(data.idempotencyKey, data);
        return data;
      },
    },
  };
  return tx;
}

test('authorized staff create a sale and same-key retry returns it without repeating inventory movement', async () => {
  const tx = makeTx();
  const first = await createSaleInTransaction(tx, input, cashier);
  const retry = await createSaleInTransaction(tx, input, cashier);
  assert.equal(retry.id, first.id);
  assert.equal(tx.saleCreates, 1);
  assert.equal(tx.movementCreates, 1);
  assert.equal(Number(first.totalAmount), 20);
});

test('cross-branch retry is denied before the existing sale lookup and exposes no sale data', async () => {
  const tx = makeTx();
  await createSaleInTransaction(tx, input, cashier);
  const outsider = { ...cashier, sub: 'cashier-b', branchId: 'branch-b' };
  let lookups = 0;
  const originalFind = tx.saleTransaction.findUnique;
  tx.saleTransaction.findUnique = async args => { lookups += 1; return originalFind(args); };
  await assert.rejects(createSaleInTransaction(tx, { ...input, branchId: 'branch-a' }, outsider), error => {
    assert.equal(error.code, 'BRANCH_FORBIDDEN');
    assert.equal(Object.hasOwn(error, 'sale'), false);
    return true;
  });
  assert.equal(lookups, 0);
  assert.equal(tx.saleCreates, 1);
});

test('staff authorized for their branch cannot replay a key whose sale belongs to another branch', async () => {
  const tx = makeTx();
  await createSaleInTransaction(tx, input, cashier);
  const branchBStaff = { ...cashier, sub: 'cashier-b', branchId: 'branch-b' };
  await assert.rejects(createSaleInTransaction(tx, { ...input, branchId: 'branch-b' }, branchBStaff), error => {
    assert.equal(error.code, 'IDEMPOTENCY_CONFLICT');
    assert.equal(error.message.includes('sale-a'), false);
    assert.equal(error.message.includes('branch-a'), false);
    return true;
  });
  assert.equal(tx.saleCreates, 1);
  assert.equal(tx.movementCreates, 1);
});

test('a key reused for another branch or a different sale payload conflicts without creating a sale', async () => {
  const tx = makeTx();
  await createSaleInTransaction(tx, input, cashier);
  await assert.rejects(createSaleInTransaction(tx, { ...input, branchId: 'branch-b' }, { ...cashier, role: 'admin' }), { code: 'BRANCH_FORBIDDEN' });
  await assert.rejects(createSaleInTransaction(tx, { ...input, items: [{ productId: product.id, quantity: 3 }] }, cashier), { code: 'IDEMPOTENCY_CONFLICT' });
  assert.equal(tx.saleCreates, 1);
  assert.equal(tx.movementCreates, 1);
});

test('admin and branch owner can replay a matching sale within branch context', async () => {
  const tx = makeTx();
  const admin = { sub: 'admin', role: 'admin', branchId: 'branch-a', fullName: 'Admin' };
  const first = await createSaleInTransaction(tx, input, admin);
  const retry = await createSaleInTransaction(tx, input, admin);
  assert.equal(retry.id, first.id);
  const ownerSale = await createSaleInTransaction(tx, { ...input, idempotencyKey: 'owner-key' }, { ...cashier, sub: 'owner-a', role: 'owner' });
  assert.equal(ownerSale.branchId, 'branch-a');
  await assert.rejects(createSaleInTransaction(tx, input, null), { code: 'UNAUTHENTICATED' });
});

test('unassigned admin POS cannot use a client branch ID as an operational assignment', async () => {
  const tx = makeTx();
  await assert.rejects(createSaleInTransaction(tx, input, { sub: 'admin', role: 'admin', branchId: null }), { code: 'OPERATIONAL_BRANCH_REQUIRED' });
  assert.equal(tx.saleCreates, 0);
  assert.equal(tx.movementCreates, 0);
});

test('concurrent same-key requests converge on one sale and one inventory movement', async t => {
  const tx = makeTx();
  const originalTransaction = prisma.$transaction;
  prisma.$transaction = callback => callback(tx);
  t.after(() => { prisma.$transaction = originalTransaction; });

  const results = await Promise.all([createSale(input, cashier), createSale(input, cashier)]);
  assert.equal(results[0].id, results[1].id);
  assert.equal(tx.saleCreates, 1);
  assert.equal(tx.movementCreates, 1);
});
