import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { prisma } from './db.js';

test('confirmed import records endpoint returns persisted IDs and rejects cross-branch job IDs', async () => {
  const originals = {
    secret: process.env.JWT_SECRET,
    staff: prisma.staffUser.findUnique,
    branches: prisma.branch.findMany,
    raw: prisma.$queryRaw,
    reports: prisma.shiftReport.findMany,
    lines: prisma.shiftReportProductSale.findMany,
    products: prisma.product.findMany,
    execute: prisma.$executeRaw,
    transaction: prisma.$transaction,
  };
  const home = { id: 'biasong-test', name: 'Biasong', status: 'active' };
  const other = { id: 'other-test', name: 'Other', status: 'active' };
  const jobs = new Map([
    ['job-home', { id: 'job-home', branchId: home.id, status: 'confirmed', sourceFileName: 'JULY-2026.xlsx', sourceHash: 'fixture-hash', sourceDataAvailable: false, sourceRowCount: 182, distribution: {}, aiMetadata: {}, errors: null, payload: { importResults: { productsCreated: 43, reportsCreated: Array.from({ length: 6 }, (_, i) => ({ reportId: `r${i}` })) } }, createdAt: new Date('2026-08-01T00:00:00Z') }],
    ['job-other', { id: 'job-other', branchId: other.id, status: 'confirmed', sourceFileName: 'OTHER.xlsx' }],
    ['job-preview', { id: 'job-preview', branchId: home.id, status: 'review_ready', sourceFileName: 'PREVIEW.xlsx' }],
  ]);
  let reportQueryCount = 0;
  try {
    process.env.JWT_SECRET = 'import-records-route-test-secret-at-least-32-chars';
    prisma.staffUser.findUnique = async () => ({ id: 'admin-test', username: 'admin', fullName: 'Admin', role: 'admin', branchId: home.id, status: 'active', branch: home, ownedBranch: null });
    prisma.branch.findMany = async () => [home, other];
    prisma.$queryRaw = async (strings, ...values) => {
      const sql = strings.join(' ');
      if (sql.includes('FROM spreadsheet_import_jobs WHERE id =')) return jobs.has(values[0]) ? [jobs.get(values[0])] : [];
      throw new Error(`Unexpected read query: ${sql}`);
    };
    prisma.shiftReport.findMany = async args => {
      reportQueryCount += 1;
      assert.deepEqual(args.where, { branchId: home.id, importJobId: 'job-home' });
      return [{ id: 'saved-report', businessDate: new Date('2026-07-29T00:00:00Z'), shiftType: 'morning', status: 'draft', reporterId: 'admin-test', importJob: { sourceFileName: 'JULY-2026.xlsx' }, _count: { productSales: 1 } }];
    };
    prisma.shiftReportProductSale.findMany = async args => {
      assert.deepEqual(args.where, { reportId: { in: ['saved-report'] } });
      return [{ productId: 'saved-product' }];
    };
    prisma.product.findMany = async args => {
      assert.deepEqual(args.where, { id: { in: ['saved-product'] }, OR: [{ branchId: home.id }, { branchId: null }] });
      return [{ id: 'saved-product', name: 'Pandesal', status: 'active', branchId: home.id }];
    };
    prisma.$executeRaw = async () => { throw new Error('Read-only route attempted a database write'); };
    prisma.$transaction = async () => { throw new Error('Read-only route attempted a transaction'); };

    const { app } = await import('./app.js');
    const server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    try {
      const base = `http://127.0.0.1:${server.address().port}/api/spreadsheet-import`;
      const token = jwt.sign({ sub: 'admin-test' }, process.env.JWT_SECRET);
      const get = id => fetch(`${base}/${id}/records`, { headers: { authorization: `Bearer ${token}` } });
      const reopenedResponse = await fetch(`${base}/job-home`, { headers: { authorization: `Bearer ${token}` } });
      const reopenedJob = await reopenedResponse.json();
      assert.equal(reopenedResponse.status, 200);
      assert.equal(reopenedJob.status, 'confirmed', 'reopening a saved job restores its confirmed status');
      assert.equal(reopenedJob.importResults.productsCreated, 43);
      const response = await fetch(`${base}/job-home/records?branchId=${other.id}`, { headers: { authorization: `Bearer ${token}` } });
      const records = await response.json();
      assert.equal(response.status, 200);
      assert.equal(records.jobId, 'job-home');
      assert.equal(records.branchId, home.id);
      assert.equal(records.sourceFileName, 'JULY-2026.xlsx');
      assert.deepEqual(records.products.map(item => item.id), ['saved-product']);
      assert.deepEqual(records.reports.map(item => item.id), ['saved-report']);
      assert.equal(records.reports[0].productLineCount, 1);

      const previewResponse = await get('job-preview');
      assert.equal(previewResponse.status, 409);
      const crossBranchResponse = await get('job-other');
      assert.equal(crossBranchResponse.status, 403);
      assert.equal(reportQueryCount, 1, 'non-confirmed and cross-branch jobs do not query operational records');
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  } finally {
    process.env.JWT_SECRET = originals.secret;
    prisma.staffUser.findUnique = originals.staff;
    prisma.branch.findMany = originals.branches;
    prisma.$queryRaw = originals.raw;
    prisma.shiftReport.findMany = originals.reports;
    prisma.shiftReportProductSale.findMany = originals.lines;
    prisma.product.findMany = originals.products;
    prisma.$executeRaw = originals.execute;
    prisma.$transaction = originals.transaction;
  }
});
