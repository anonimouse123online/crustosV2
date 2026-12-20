import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBranchInvestigationIssues, assertInvestigationJobReadAccess, assertInvestigationJobWriteAccess, getBranchInvestigationPage, getBranchInvestigationSummary } from './branch-investigations.js';

const findings = Array.from({ length: 9 }, (_, index) => ({
  id: `finding-${index + 1}`,
  productName: `Product ${index + 1}`,
  severity: ['high', 'high', 'high', 'high', 'medium', 'medium', 'medium', 'low', 'low'][index],
  status: index === 0 ? 'Explained' : 'Open',
  businessDate: '2026-07-29',
  shiftType: 'morning',
  category: 'stock_discrepancy',
  explanation: 'Recorded ending stock differs from calculated stock.',
}));

test('confirmed import findings remain unresolved after acknowledgment and leave only on resolution', () => {
  const job = { jobId: 'job-1', sourceFileName: 'confirmed.xlsx', findings };
  let result = buildBranchInvestigationIssues([job]);
  assert.equal(result.summary.totalUnresolved, 9);
  assert.equal(result.summary.highSeverity, 4);
  assert.equal(result.summary.mediumSeverity, 3);
  assert.equal(result.summary.lowSeverity, 2);
  assert.equal(result.summary.acknowledgedUnresolved, 0, 'legacy Explained status is not treated as acknowledgment');
  const bulkAcknowledged = findings.map(finding => ({ ...finding, acknowledgment: { acknowledgedAt: '2026-11-10T00:00:00.000Z', acknowledgedById: 'reviewer-1' } }));
  result = buildBranchInvestigationIssues([{ ...job, findings: bulkAcknowledged }]);
  assert.equal(result.summary.totalUnresolved, 9);
  assert.equal(result.summary.acknowledgedUnresolved, 9);
  result = buildBranchInvestigationIssues([{ ...job, findings: bulkAcknowledged.map((finding, i) => i === 0 ? { ...finding, status: 'Resolved' } : finding) }]);
  assert.equal(result.summary.totalUnresolved, 8);
});

test('large acknowledged import remains on the branch dashboard with all unresolved severity counts', () => {
  const findings = Array.from({ length: 681 }, (_, index) => ({
    id: `august-finding-${index + 1}`,
    severity: index < 56 ? 'high' : index < 591 ? 'medium' : 'low',
    status: 'Open',
    acknowledgment: { acknowledgedAt: '2026-11-10T00:00:00.000Z', acknowledgedById: 'reviewer-1' },
  }));
  const result = buildBranchInvestigationIssues([{ jobId: 'august-job', sourceFileName: 'AUGUST-2026.xlsx', findings }]);
  assert.deepEqual(result.summary, { totalUnresolved: 681, highSeverity: 56, mediumSeverity: 535, lowSeverity: 90, acknowledgedUnresolved: 681, blockingRecords: 0, reviewReadyJobs: 0, confirmedJobs: 0 });
});

test('branch aggregation combines multiple confirmed import jobs without merging finding identity', () => {
  const first = { jobId: 'july-job', sourceFileName: 'JULY-2026.xlsx', findings: [{ id: 'finding-1', severity: 'high', status: 'Open' }] };
  const second = { jobId: 'august-confirmed-job', sourceFileName: 'AUGUST-2026.xlsx', findings: [{ id: 'finding-1', severity: 'low', status: 'Open' }] };
  const result = buildBranchInvestigationIssues([first, second]);
  assert.equal(result.summary.totalUnresolved, 2);
  assert.deepEqual(result.issues.map(issue => issue.jobId).sort(), ['august-confirmed-job', 'july-job']);
});

test('read access supports authorized oversight while write access remains operational-branch only', () => {
  const job = { branchId: 'branch-b' };
  assert.equal(assertInvestigationJobReadAccess({ role: 'admin', operationalBranchId: 'branch-a', authorizedBranchIds: ['branch-a', 'branch-b'] }, job).readOnly, true);
  assert.throws(() => assertInvestigationJobWriteAccess({ role: 'admin', operationalBranchId: 'branch-a', authorizedBranchIds: ['branch-a', 'branch-b'] }, job), error => error.status === 403);
  assert.equal(assertInvestigationJobReadAccess({ role: 'manager', operationalBranchId: 'branch-b', authorizedBranchIds: ['branch-b'] }, job).readOnly, false);
  assert.doesNotThrow(() => assertInvestigationJobWriteAccess({ role: 'manager', operationalBranchId: 'branch-b', authorizedBranchIds: ['branch-b'] }, job));
  assert.doesNotThrow(() => assertInvestigationJobWriteAccess({ role: 'owner', operationalBranchId: 'branch-b', authorizedBranchIds: ['branch-b'] }, job));
  assert.throws(() => assertInvestigationJobReadAccess({ role: 'manager', operationalBranchId: 'branch-a', authorizedBranchIds: ['branch-a'] }, job), error => error.status === 403);
  assert.throws(() => assertInvestigationJobWriteAccess({ role: 'admin', operationalBranchId: 'branch-a', authorizedBranchIds: ['branch-a','branch-b'] }, job), error => error.code === 'BRANCH_FORBIDDEN');
  assert.throws(() => assertInvestigationJobWriteAccess({ role: 'admin', operationalBranchId: null, authorizedBranchIds: ['branch-a','branch-b'] }, { branchId: 'branch-a' }), error => error.code === 'OPERATIONAL_BRANCH_REQUIRED');
});

test('dashboard aggregates review-ready and confirmed jobs with exact finding and draft references', () => {
  const result = buildBranchInvestigationIssues([
    {
      jobId: 'review-job', status: 'review_ready', sourceFileName: 'first-period.xlsx',
      businessDateRange: { from: '2026-07-01', to: '2026-07-31' },
      findings: [{ id: 'source-finding', severity: 'high', status: 'Under Review', source: { sheet: 'Shift A', row: 8, sourceRowId: 'row-8' } }],
      reviewSummary: { sourceRowCount: 4, includedRowCount: 4, excludedRowCount: 0, includedShiftCount: 2, excludedShiftCount: 0, mixedExclusionShiftCount: 0, blockingRecordCount: 1, advisoryWarningCount: 0, unresolvedFindingCount: 1, acknowledgedFindingCount: 0 },
      relatedDraftReports: [{ report_id: 'draft-1', business_date: '2026-07-01', shift_type: 'morning' }],
    },
    {
      jobId: 'confirmed-job', status: 'confirmed', sourceFileName: 'second-period.csv',
      findings: [{ id: 'confirmed-finding', severity: 'low', status: 'Open' }],
      reviewSummary: { sourceRowCount: 2, includedRowCount: 2, excludedRowCount: 0, includedShiftCount: 1, excludedShiftCount: 0, mixedExclusionShiftCount: 0, blockingRecordCount: 0, advisoryWarningCount: 0, unresolvedFindingCount: 1, acknowledgedFindingCount: 0 },
    },
  ]);
  assert.equal(result.summary.totalUnresolved, 2);
  assert.equal(result.summary.blockingRecords, 1);
  assert.equal(result.summary.reviewReadyJobs, 1);
  assert.equal(result.summary.confirmedJobs, 1);
  const issue = result.issues.find(item => item.findingId === 'source-finding');
  assert.equal(issue.importSourceFileName, 'first-period.xlsx');
  assert.equal(issue.source.sourceRowId, 'row-8');
  assert.equal(issue.relatedDraftReports[0].report_id, 'draft-1');
});

test('dashboard exposes pending source rows by stable row identity without duplicating linked findings', () => {
  const result = buildBranchInvestigationIssues([{
    jobId: 'pending-job', status: 'confirmed', sourceFileName: 'period.xlsx', sourceRowCount: 3,
    reviewSummary: { sourceRowCount: 3, pendingReviewRowCount: 2, draftEligibleRowCount: 1, expectedDraftReports: 1, blockingRecordCount: 2, unresolvedFindingCount: 1, acknowledgedFindingCount: 0 },
    findings: [{ id: 'linked-finding', status: 'Open', severity: 'high', sourceRowId: 'pending-1', source: { sourceRowId: 'pending-1', sheet: 'Shift A', row: 4 } }],
    pendingRows: [
      { sourceRowId: 'pending-1', sourceSheet: 'Shift A', sourceRow: 4, productName: 'Bread', reasons: ['Sales amount is missing.'] },
      { sourceRowId: 'pending-2', sourceSheet: 'Shift A', sourceRow: 5, productName: 'Roll', reasons: ['Product mapping is unverified.'] },
    ],
  }]);
  const sourceIssues = result.issues.filter(issue => issue.findingId === null && issue.source?.sourceRowId);
  assert.equal(sourceIssues.length, 1, 'a pending row already represented by a finding is not duplicated');
  assert.equal(sourceIssues[0].source.sourceRowId, 'pending-2');
  assert.equal(sourceIssues[0].source.sheet, 'Shift A');
  assert.equal(sourceIssues[0].source.row, 5);
  assert.equal(sourceIssues[0].category, 'pending_review');
  assert.equal(result.summary.totalUnresolved, 1, 'pending rows do not inflate the unresolved finding count');
});

test('branch dashboard investigation counters aggregate unresolved statuses and acknowledge jobs', async () => {
  const db = { $queryRaw: async () => [
    { jobId: 'review-job', status: 'review_ready', reviewSummary: { blockingRecordCount: 2 }, unresolvedCount: 3, highCount: 2, mediumCount: 1, lowCount: 0, acknowledgedCount: 1, unacknowledgedCount: 2, pendingSourceRows: 0 },
    { jobId: 'confirmed-job', status: 'confirmed', reviewSummary: { blockingRecordCount: 0 }, unresolvedCount: 0, highCount: 0, mediumCount: 0, lowCount: 0, acknowledgedCount: 0, unacknowledgedCount: 0, pendingSourceRows: 0 },
  ] };
  const summary = await getBranchInvestigationSummary(db, 'branch-1');
  assert.deepEqual(summary, {
    totalUnresolved: 3, highSeverity: 2, mediumSeverity: 1, lowSeverity: 0,
    acknowledgedUnresolved: 1, blockingRecords: 2, reviewReadyJobs: 1,
    confirmedJobs: 1, unacknowledgedJobIds: ['review-job'],
  });
});

test('branch investigation page enforces a server-side maximum of 20 results', async () => {
  let params;
  const db = { $queryRaw: async (strings, ...values) => {
    params = values;
    return [{ total: 37, issues: [{ jobId: 'job-1' }] }];
  } };
  const page = await getBranchInvestigationPage(db, 'branch-1', { offset: 20, limit: 200 });
  assert.equal(params[0], 'branch-1');
  assert.equal(params.includes(20), true, 'requested limit is clamped to 20');
  assert.deepEqual(page, { issues: [{ jobId: 'job-1' }], total: 37, offset: 20, limit: 20, hasMore: true });
});
