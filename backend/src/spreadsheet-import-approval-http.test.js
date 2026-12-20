import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { prisma } from './db.js';

test('imported draft approval is blocked while its source shift still has blocking rows', async () => {
  const originals = {
    secret: process.env.JWT_SECRET,
    staffFindUnique: prisma.staffUser.findUnique,
    branchFindMany: prisma.branch.findMany,
    reportFindUnique: prisma.shiftReport.findUnique,
    queryRaw: prisma.$queryRaw,
    transaction: prisma.$transaction,
  };
  const branch = { id: 'approval-guard-branch', name: 'Approval Guard Bakery', status: 'active' };
  const reviewer = { id: 'approval-reviewer', username: 'approval-reviewer', fullName: 'Approval Reviewer', role: 'admin', branchId: branch.id, status: 'active', branch, ownedBranch: null };
  const report = { id: 'guarded-draft', branchId: branch.id, reporterId: 'import-owner', reviewerId: null, status: 'under_review', importJobId: 'guarded-job', businessDate: new Date('2026-08-02T00:00:00.000Z'), shiftType: 'morning', version: 1, revision: 1, productSales: [], expenses: [], cashMovements: [], salesAdjustments: [] };
  const payload = { rows: [{
    sourceRowId: 'guarded-row', sourceSheet: 'Shift A', sourceRow: 2, businessDate: '2026-08-02', shiftType: 'morning',
    productName: 'Missing Amount Bread', productMatch: 'existing', productId: 'guard-product',
    beginningQty: 0, producedQty: 1, pullOutQty: 0, deliveryReturnQty: 0, endingQty: 0, quantitySold: 1,
    unitPrice: 5, totalAmount: null, amountMatches: false, movementMatches: true, validationIssues: [{ code: 'MISSING_SOURCE_QUANTITY', field: 'totalAmount' }],
    importOutcome: { disposition: 'pending_review', reasons: ['A required financial value is missing.'] },
  }], warnings: [] };
  let transactions = 0;
  let server;
  try {
    process.env.JWT_SECRET = 'spreadsheet-approval-guard-secret-at-least-32-chars';
    prisma.staffUser.findUnique = async () => reviewer;
    prisma.branch.findMany = async () => [branch];
    prisma.shiftReport.findUnique = async () => report;
    prisma.$queryRaw = async strings => strings.join(' ').includes('FROM spreadsheet_import_jobs') ? [{ payload }] : [];
    prisma.$transaction = async work => { transactions += 1; return work(prisma); };
    const { app } = await import('./app.js');
    server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    const token = jwt.sign({ sub: reviewer.id }, process.env.JWT_SECRET);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/shift-reports/${report.id}/approve`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'x-branch-context': branch.id, 'content-type': 'application/json' },
      body: '{}',
    });
    const result = await response.json();
    assert.equal(response.status, 409);
    assert.equal(result.error.code, 'IMPORT_VALIDATION_BLOCKED');
    assert.equal(transactions, 0, 'approval never starts its state-change transaction while source rows are unresolved');
    assert.equal(report.status, 'under_review');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    process.env.JWT_SECRET = originals.secret;
    prisma.staffUser.findUnique = originals.staffFindUnique;
    prisma.branch.findMany = originals.branchFindMany;
    prisma.shiftReport.findUnique = originals.reportFindUnique;
    prisma.$queryRaw = originals.queryRaw;
    prisma.$transaction = originals.transaction;
  }
});
