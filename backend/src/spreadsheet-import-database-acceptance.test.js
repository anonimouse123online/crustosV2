import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import * as XLSX from 'xlsx';
import { prisma } from './db.js';

const databaseUrl = process.env.CRUSTOS_ACCEPTANCE_DATABASE_URL || process.env.DATABASE_URL || '';
let databaseName = '';
let databaseHost = '';
try {
  const parsed = new URL(databaseUrl);
  databaseName = parsed.pathname.slice(1).split('?')[0];
  databaseHost = parsed.hostname;
} catch {}
const isolatedAcceptanceDb = process.env.CRUSTOS_RUN_DATABASE_ACCEPTANCE === 'true'
  && /^crustos_v2_acceptance_test_[a-f0-9]{12}$/.test(databaseName)
  && databaseHost === 'localhost';

async function request(baseUrl, path, { method = 'GET', token, body, raw, headers = {} } = {}) {
  const requestHeaders = { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) };
  if (body !== undefined) requestHeaders['content-type'] = 'application/json';
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: requestHeaders,
    ...(raw !== undefined ? { body: raw } : body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

const countSourceRows = payload => payload.rows.filter(row => row.importOutcome?.disposition === 'pending_review').length;

test('isolated PostgreSQL acceptance: post-import corrections, concurrency, and approval gates', {
  skip: isolatedAcceptanceDb ? false : 'Requires CRUSTOS_RUN_DATABASE_ACCEPTANCE=true and a localhost crustos_v2_acceptance_test_<12 hex> DATABASE_URL.',
}, async () => {
  const [identity] = await prisma.$queryRaw`SELECT current_database() AS database, inet_server_addr()::text AS server`;
  assert.equal(identity.database, databaseName);
  assert.match(identity.server, /^(127\.0\.0\.1|::1)\//);

  const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
  process.env.JWT_SECRET = `import-correction-acceptance-${randomUUID()}-${randomUUID()}`;
  process.env.LOG_LEVEL = 'silent';
  const passwordHash = await bcrypt.hash(`Synthetic-${randomUUID()}!`, 4);
  const branchA = await prisma.branch.create({ data: { name: `Correction Bakery ${suffix}`, code: `CR-${suffix}` } });
  const branchB = await prisma.branch.create({ data: { name: `Foreign Bakery ${suffix}`, code: `FR-${suffix}` } });
  const adminA = await prisma.staffUser.create({ data: { fullName: 'Correction Admin A', username: `corr-a-${suffix}`, passwordHash, role: 'admin', branchId: branchA.id } });
  const adminB = await prisma.staffUser.create({ data: { fullName: 'Correction Admin B', username: `corr-b-${suffix}`, passwordHash, role: 'admin', branchId: branchB.id } });
  const managerA = await prisma.staffUser.create({ data: { fullName: 'Correction Manager A', username: `corr-m-${suffix}`, passwordHash, role: 'manager', branchId: branchA.id } });
  const ownerA = await prisma.staffUser.create({ data: { fullName: 'Correction Owner A', username: `corr-o-${suffix}`, passwordHash, role: 'owner', branchId: branchA.id } });
  await prisma.branch.update({ where: { id: branchA.id }, data: { ownerId: ownerA.id } });
  const [bread, scone, bun, roll] = await Promise.all([
    prisma.product.create({ data: { name: `Bread ${suffix}`, unit: 'piece', sellingPrice: '5.00', branchId: branchA.id } }),
    prisma.product.create({ data: { name: `Scone ${suffix}`, unit: 'piece', sellingPrice: '5.00', branchId: branchA.id } }),
    prisma.product.create({ data: { name: `Bun ${suffix}`, unit: 'piece', sellingPrice: '5.00', branchId: branchA.id } }),
    prisma.product.create({ data: { name: `Roll ${suffix}`, unit: 'piece', sellingPrice: '5.00', branchId: branchA.id } }),
  ]);
  const tokens = Object.fromEntries(await Promise.all([
    ['adminA', adminA], ['adminB', adminB], ['managerA', managerA], ['ownerA', ownerA],
  ].map(async ([key, user]) => [key, jwt.sign({ sub: user.id }, process.env.JWT_SECRET)])));

  const { app } = await import('./app.js');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  let triggerName = '';
  let functionName = '';
  let importJobId = '';

  try {
    const before = {
      products: await prisma.product.count({ where: { branchId: branchA.id } }),
      sales: await prisma.saleTransaction.count({ where: { branchId: branchA.id } }),
      inventoryMovements: await prisma.inventoryTransaction.count({ where: { branchId: branchA.id } }),
      forecasts: await prisma.forecast.count({ where: { branchId: branchA.id } }),
      productionOrders: await prisma.productionOrder.count({ where: { branchId: branchA.id } }),
      purchaseOrders: await prisma.purchaseOrder.count({ where: { branchId: branchA.id } }),
      approvedReports: await prisma.shiftReport.count({ where: { branchId: branchA.id, status: 'approved' } }),
    };

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ['breakdown_date', 'branch_name', 'shift', 'product_name', 'beg_qty', 'produced_qty', 'pull_out_qty', 'Delivery_return', 'balance_qty', 'unit_price', 'total_qty_sold', 'total_amount'],
      [46232, branchA.name, 'Morning', bread.name, 5, 0, 0, 0, 4, 5, 1, 5],
      [46232, branchA.name, 'Morning', 'Mystery Roll', null, 2, 1, 0, 4, 5, 2, null],
      [46232, branchA.name, 'Morning', 'Mystery Bun', 5, 2, 1, 0, 4, 5, 2, null],
      [46232, branchA.name, 'Morning', 'Mystery Cookie', 5, 2, 1, 0, 4, 5, null, null],
    ]), '7-29-26-AM');
    const workbookBytes = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    const fileName = `synthetic-correction-acceptance-${suffix}.xlsx`;
    const preview = await request(baseUrl, '/spreadsheet-import/preview', {
      method: 'POST', token: tokens.adminA, raw: workbookBytes,
      headers: {
        'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'x-file-name': encodeURIComponent(fileName), 'x-branch-context': branchA.id, 'x-groq-analysis-consent': 'false',
      },
    });
    assert.equal(preview.status, 200, JSON.stringify(preview.data).slice(0, 1200));
    importJobId = preview.data.importJob.id;
    assert.equal(preview.data.importJob.status, 'review_ready');
    const previewJob = await prisma.spreadsheetImportJob.findUnique({ where: { id: importJobId } });
    assert.equal(previewJob.sourceFileName, fileName);
    assert.equal(previewJob.sourceData.length, workbookBytes.length);
    assert.equal(previewJob.sourceRowCount, 4);
    assert.equal(previewJob.payload.rows.length, 4);
    assert.equal(new Set(previewJob.payload.rows.map(row => row.sourceRowId)).size, 4);
    assert.equal(previewJob.payload.reviewSummary.draftEligibleRowCount, 1);
    assert.equal(previewJob.payload.reviewSummary.pendingReviewRowCount, 3);

    const foreignPreview = await request(baseUrl, '/spreadsheet-import/preview', {
      method: 'POST', token: tokens.adminB, raw: workbookBytes,
      headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'x-file-name': encodeURIComponent(fileName), 'x-branch-context': branchA.id },
    });
    assert.equal(foreignPreview.status, 403);
    const confirmation = { mode: 'historical_import', historicalImportAccepted: true, confirmed: true };
    const managerConfirmation = await request(baseUrl, `/spreadsheet-import/${importJobId}/confirm`, { method: 'POST', token: tokens.managerA, body: confirmation });
    assert.equal(managerConfirmation.status, 403);
    const confirmed = await request(baseUrl, `/spreadsheet-import/${importJobId}/confirm`, { method: 'POST', token: tokens.adminA, headers: { 'x-branch-context': branchA.id }, body: confirmation });
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.data));
    assert.equal(confirmed.data.status, 'confirmed');
    assert.equal(confirmed.data.draftEligibleRowCount, 1);
    assert.equal(confirmed.data.pendingReviewRowCount, 3);
    assert.equal(confirmed.data.historicalImportAcceptance.mode, 'historical_import_review_later');
    assert.equal(confirmed.data.historicalImportAcceptance.acceptedUnresolvedForLaterReview, true);
    assert.equal(confirmed.data.productsCreated, 0);
    assert.equal(confirmed.data.posSalesCreated, 0);
    assert.equal(confirmed.data.currentInventoryChanged, false);
    assert.equal(confirmed.data.distributionReport.inventoryMovementsCreated, 0);
    assert.equal(confirmed.data.distributionReport.forecastEligibleReportsCreated, 0);
    const reportId = confirmed.data.reportsCreated[0].reportId;
    assert.equal(await prisma.shiftReport.count({ where: { importJobId, status: 'draft' } }), 1);
    assert.equal(await prisma.shiftReportProductSale.count({ where: { reportId } }), 1);
    const payloadAfterConfirmation = (await prisma.spreadsheetImportJob.findUnique({ where: { id: importJobId } })).payload;
    assert.equal(payloadAfterConfirmation.historicalImportAcceptance.accepted, true);
    assert.equal(payloadAfterConfirmation.importAcknowledgement, undefined);
    assert.equal(payloadAfterConfirmation.investigation.findings.filter(finding => finding.acknowledgment?.acknowledgedAt).length, 0, 'import acceptance does not acknowledge or resolve individual findings');
    assert.equal(payloadAfterConfirmation.rows[1].beginningQty, null, 'blank source quantities remain unknown');
    assert.equal(payloadAfterConfirmation.rows[1].totalAmount, null, 'blank source amounts remain unknown');
    assert.equal(payloadAfterConfirmation.rows[1].sourceCells.beginningQty, 'E3');
    assert.equal(payloadAfterConfirmation.rows[1].sourceCells.totalAmount, 'L3');

    const retry = await request(baseUrl, `/spreadsheet-import/${importJobId}/confirm`, { method: 'POST', token: tokens.adminA, body: confirmation });
    assert.equal(retry.status, 200);
    assert.equal(retry.data.idempotent, true);
    assert.equal(await prisma.shiftReport.count({ where: { importJobId } }), 1);
    const foreignRead = await request(baseUrl, `/spreadsheet-import/${importJobId}`, { token: tokens.adminB });
    assert.equal(foreignRead.status, 200);
    assert.equal(foreignRead.data.readOnly, true);
    const foreignConfirm = await request(baseUrl, `/spreadsheet-import/${importJobId}/confirm`, { method: 'POST', token: tokens.adminB, body: confirmation });
    assert.equal(foreignConfirm.status, 403);
    const foreignCorrection = await request(baseUrl, `/spreadsheet-import/${importJobId}/rows/1`, { method: 'PATCH', token: tokens.adminB, body: { beginningQty: 5 } });
    assert.equal(foreignCorrection.status, 403);

    const reportSubmitWhilePending = await request(baseUrl, `/shift-reports/${reportId}/submit`, { method: 'POST', token: tokens.adminA, body: {} });
    assert.equal(reportSubmitWhilePending.status, 409);
    assert.equal(reportSubmitWhilePending.data.error.code, 'IMPORT_VALIDATION_BLOCKED');
    await prisma.shiftReport.update({ where: { id: reportId }, data: { status: 'submitted' } });
    const approvalWhilePending = await request(baseUrl, `/shift-reports/${reportId}/confirm`, { method: 'POST', token: tokens.adminA, body: { acknowledged: true } });
    assert.equal(approvalWhilePending.status, 409);
    assert.equal(approvalWhilePending.data.error.code, 'IMPORT_VALIDATION_BLOCKED');
    await prisma.shiftReport.update({ where: { id: reportId }, data: { status: 'draft' } });

    async function dashboardJob() {
      const dashboard = await request(baseUrl, `/branches/${branchA.id}/dashboard`, { token: tokens.adminA, headers: { 'x-branch-context': branchA.id } });
      assert.equal(dashboard.status, 200);
      assert.equal(dashboard.data.investigationIssues, undefined, 'financial dashboard does not return historical findings');
      const summary = await request(baseUrl, `/branches/${branchA.id}/investigations/summary`, { token: tokens.adminA, headers: { 'x-branch-context': branchA.id } });
      assert.equal(summary.status, 200);
      const issues = [];
      for (let offset = 0; ; offset += 20) {
        const page = await request(baseUrl, `/branches/${branchA.id}/investigations?offset=${offset}&limit=20`, { token: tokens.adminA, headers: { 'x-branch-context': branchA.id } });
        assert.equal(page.status, 200);
        assert.ok(page.data.issues.length <= 20, 'server limits each page to at most 20 items');
        issues.push(...page.data.issues.filter(issue => issue.jobId === importJobId));
        if (!page.data.hasMore) break;
      }
      return { issues, summary: summary.data };
    }
    const pendingDashboardResult = await dashboardJob();
    const pendingDashboard = pendingDashboardResult.issues;
    const allDashboardSourceIds = issues => new Set(issues.flatMap(issue => [
      issue.source?.sourceRowId, issue.source?.source_row_id,
      ...(issue.source?.sourceRowIds || []), ...(issue.source?.supportingRows || []).map(row => row.sourceRowId),
    ].filter(Boolean)));
    const pendingJobBefore = await prisma.spreadsheetImportJob.findUnique({ where: { id: importJobId } });
    const pendingIdsBefore = pendingJobBefore.payload.rows
      .filter(row => row.importOutcome?.disposition === 'pending_review').map(row => row.sourceRowId);
    assert.equal(pendingDashboardResult.summary.blockingRecords, pendingJobBefore.payload.reviewSummary.blockingRecordCount);
    const visibleBefore = allDashboardSourceIds(pendingDashboard);
    assert.equal(pendingDashboardResult.summary.blockingRecords, 3);
    assert.equal(pendingDashboardResult.summary.totalUnresolved, 0);
    assert.ok(pendingDashboard.some(issue => issue.pendingReviewRowCount === 3));
    assert.ok(pendingIdsBefore.every(id => visibleBefore.has(id)), 'dashboard exposes all pending source row identities');

    const correctionOne = await request(baseUrl, `/spreadsheet-import/${importJobId}/rows/1`, {
      method: 'PATCH', token: tokens.adminA, headers: { 'x-branch-context': branchA.id },
      body: { productId: scone.id, beginningQty: 5, totalAmount: 10 },
    });
    assert.equal(correctionOne.status, 200, JSON.stringify(correctionOne.data).slice(0, 600));
    assert.equal(correctionOne.data.reviewSummary.pendingReviewRowCount, 2);
    assert.equal(correctionOne.data.row.importOutcome.disposition, 'draft_linked');
    assert.equal(correctionOne.data.row.originalValues.beginningQty, null);
    assert.equal(correctionOne.data.row.originalValues.totalAmount, null);
    assert.equal(correctionOne.data.row.sourceCells.beginningQty, 'E3');
    assert.equal(correctionOne.data.row.sourceCells.totalAmount, 'L3');
    assert.equal(correctionOne.data.row.corrections.beginningQty.original, null);
    assert.equal(correctionOne.data.row.corrections.beginningQty.corrected, 5);
    assert.equal(correctionOne.data.row.corrections.totalAmount.original, null);
    assert.equal(correctionOne.data.row.corrections.totalAmount.corrected, 10);
    assert.equal(correctionOne.data.row.corrections.productId.reviewerId, adminA.id);
    assert.equal(correctionOne.data.row.corrections.productId.reviewerName, adminA.fullName);
    assert.ok(Number.isFinite(Date.parse(correctionOne.data.row.corrections.productId.reviewedAt)));
    assert.equal((await prisma.shiftReportProductSale.findMany({ where: { reportId }, select: { productId: true } })).length, 2);
    const firstCorrectionAuditEvents = await prisma.accountAuditEvent.findMany({ where: { branchId: branchA.id, action: 'spreadsheet_import.row_corrected' }, orderBy: { createdAt: 'desc' }, take: 10 });
    const auditAfterFirstCorrection = firstCorrectionAuditEvents.find(event => event.details?.jobId === importJobId);
    assert.ok(auditAfterFirstCorrection);
    const dashboardAfterOne = (await dashboardJob()).issues;
    assert.ok(dashboardAfterOne.some(issue => issue.pendingReviewRowCount === 2));
    const pendingIdsAfterOne = (await prisma.spreadsheetImportJob.findUnique({ where: { id: importJobId } })).payload.rows
      .filter(row => row.importOutcome?.disposition === 'pending_review').map(row => row.sourceRowId);
    assert.ok(pendingIdsAfterOne.every(id => allDashboardSourceIds(dashboardAfterOne).has(id)));

    function correctionRaceSql(name) {
      return `CREATE OR REPLACE FUNCTION public.${name}() RETURNS trigger LANGUAGE plpgsql AS $acceptance$ BEGIN IF OLD.id = '${importJobId}' THEN PERFORM pg_sleep(1.2); END IF; RETURN NEW; END $acceptance$`;
    }
    functionName = `crustos_acceptance_delay_${suffix}`;
    triggerName = `crustos_acceptance_delay_trigger_${suffix}`;
    await prisma.$executeRawUnsafe(correctionRaceSql(functionName));
    await prisma.$executeRawUnsafe(`CREATE TRIGGER ${triggerName} BEFORE UPDATE OF payload ON public.spreadsheet_import_jobs FOR EACH ROW EXECUTE FUNCTION public.${functionName}()`);
    const raceBody = { productId: bun.id, totalAmount: 10 };
    const raceResponses = await Promise.all([
      request(baseUrl, `/spreadsheet-import/${importJobId}/rows/2`, { method: 'PATCH', token: tokens.adminA, body: raceBody }),
      request(baseUrl, `/spreadsheet-import/${importJobId}/rows/2`, { method: 'PATCH', token: tokens.adminA, body: raceBody }),
    ]);
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerName} ON public.spreadsheet_import_jobs`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.${functionName}()`);
    triggerName = ''; functionName = '';
    assert.deepEqual(raceResponses.map(response => response.status).sort(), [200, 409]);
    const raceConflict = raceResponses.find(response => response.status === 409);
    assert.equal(raceConflict.data.error.code, 'IMPORT_ROW_VERSION_CONFLICT');
    const pendingAfterRace = await prisma.spreadsheetImportJob.findUnique({ where: { id: importJobId } });
    assert.equal(countSourceRows(pendingAfterRace.payload), 1);
    assert.equal(pendingAfterRace.payload.rows[2].importOutcome.disposition, 'draft_linked');
    const raceAuditEvents = await prisma.accountAuditEvent.findMany({ where: { branchId: branchA.id, action: 'spreadsheet_import.row_corrected' }, select: { details: true } });
    const auditCountAfterRace = raceAuditEvents.filter(event => event.details?.jobId === importJobId).length;
    assert.equal(auditCountAfterRace, 2, 'the losing concurrent correction is not audited or persisted');

    const repeatedCorrection = await request(baseUrl, `/spreadsheet-import/${importJobId}/rows/2`, { method: 'PATCH', token: tokens.adminA, body: raceBody });
    assert.equal(repeatedCorrection.status, 200);
    assert.equal(repeatedCorrection.data.reviewSummary.pendingReviewRowCount, 1);
    assert.equal(await prisma.shiftReportProductSale.count({ where: { reportId } }), 3, 'repeated correction upserts the same report/product line');
    const correctionThree = await request(baseUrl, `/spreadsheet-import/${importJobId}/rows/3`, {
      method: 'PATCH', token: tokens.adminA, body: { productId: roll.id, quantitySold: 2, totalAmount: 10 },
    });
    assert.equal(correctionThree.status, 200, JSON.stringify(correctionThree.data).slice(0, 600));
    assert.equal(correctionThree.data.reviewSummary.pendingReviewRowCount, 0);
    assert.equal(correctionThree.data.row.originalValues.quantitySold, null);
    assert.equal(correctionThree.data.row.corrections.quantitySold.corrected, 2);
    assert.equal(correctionThree.data.row.originalValues.totalAmount, null);
    assert.equal(correctionThree.data.row.corrections.totalAmount.corrected, 10);

    const correctedJob = await prisma.spreadsheetImportJob.findUnique({ where: { id: importJobId } });
    assert.equal(correctedJob.payload.rows.length, 4);
    assert.equal(countSourceRows(correctedJob.payload), 0);
    assert.equal(correctedJob.payload.rows.filter(row => row.importOutcome?.disposition === 'draft_linked').length, 4);
    assert.equal(correctedJob.payload.reviewSummary.pendingReviewRowCount, 0);
    assert.equal(await prisma.shiftReportProductSale.count({ where: { reportId } }), 4);
    const dashboardAfterAll = await dashboardJob();
    assert.equal(dashboardAfterAll.issues.some(issue => issue.pendingReviewRowCount > 0), false);

    const draftResponse = await request(baseUrl, `/shift-reports/${reportId}`, { token: tokens.adminA });
    assert.equal(draftResponse.status, 200);
    const saveDraft = await request(baseUrl, `/shift-reports/${reportId}/draft`, {
      method: 'PUT', token: tokens.adminA,
      body: { version: draftResponse.data.version, cashSales: '35.00', openingCash: '0.00', countedClosingCash: '35.00' },
    });
    assert.equal(saveDraft.status, 200, JSON.stringify(saveDraft.data).slice(0, 600));
    const submitted = await request(baseUrl, `/shift-reports/${reportId}/submit`, { method: 'POST', token: tokens.adminA, body: {} });
    assert.equal(submitted.status, 200, JSON.stringify(submitted.data).slice(0, 600));
    assert.equal(submitted.data.status, 'submitted');
    assert.equal(await prisma.shiftReport.count({ where: { importJobId, status: 'approved' } }), 0, 'correction completion does not automatically approve');
    const approved = await request(baseUrl, `/shift-reports/${reportId}/confirm`, { method: 'POST', token: tokens.ownerA, body: { acknowledged: true } });
    assert.equal(approved.status, 200, JSON.stringify(approved.data).slice(0, 800));
    assert.equal(approved.data.status, 'approved');
    assert.equal(approved.data.selfConfirmed, false);
    assert.equal(approved.data.reviewerId, ownerA.id);

    const after = {
      products: await prisma.product.count({ where: { branchId: branchA.id } }),
      sales: await prisma.saleTransaction.count({ where: { branchId: branchA.id } }),
      inventoryMovements: await prisma.inventoryTransaction.count({ where: { branchId: branchA.id } }),
      forecasts: await prisma.forecast.count({ where: { branchId: branchA.id } }),
      productionOrders: await prisma.productionOrder.count({ where: { branchId: branchA.id } }),
      purchaseOrders: await prisma.purchaseOrder.count({ where: { branchId: branchA.id } }),
      approvedReports: await prisma.shiftReport.count({ where: { branchId: branchA.id, status: 'approved' } }),
    };
    assert.equal(after.products, before.products);
    assert.equal(after.sales, before.sales);
    assert.equal(after.inventoryMovements, before.inventoryMovements);
    assert.equal(after.forecasts, before.forecasts);
    assert.equal(after.productionOrders, before.productionOrders);
    assert.equal(after.purchaseOrders, before.purchaseOrders);
    assert.equal(after.approvedReports, before.approvedReports + 1, 'only the explicit owner approval adds an approved report');
    const [databaseEvidenceRaw] = await prisma.$queryRaw`SELECT current_database() AS database, j.id AS job_id, j.source_row_count AS source_row_count, jsonb_array_length(j.payload->'rows') AS retained_rows, octet_length(j.source_data) AS workbook_bytes, (SELECT count(*) FROM jsonb_array_elements(j.payload->'rows') r WHERE r->'importOutcome'->>'disposition'='pending_review') AS pending_rows, (SELECT count(*) FROM shift_reports sr WHERE sr.import_job_id=j.id) AS imported_reports, (SELECT count(*) FROM shift_report_product_sales sl JOIN shift_reports sr ON sr.id=sl.report_id WHERE sr.import_job_id=j.id) AS linked_report_lines FROM spreadsheet_import_jobs j WHERE j.id=${importJobId}`;
    const databaseEvidence = Object.fromEntries(Object.entries(databaseEvidenceRaw).map(([key, value]) => [key, typeof value === 'bigint' ? Number(value) : value]));
    assert.equal(databaseEvidence.source_row_count, 4);
    assert.equal(databaseEvidence.retained_rows, 4);
    assert.equal(databaseEvidence.pending_rows, 0);
    assert.equal(databaseEvidence.imported_reports, 1);
    assert.equal(databaseEvidence.linked_report_lines, 4);
    console.log(JSON.stringify({ acceptance: 'PASS', databaseEvidence, pendingProgress: [3, 2, 1, 0], concurrentCorrectionStatuses: raceResponses.map(response => response.status), approval: { status: approved.data.status, reviewerId: approved.data.reviewerId, selfConfirmed: approved.data.selfConfirmed }, nonPostingCounts: after }));
  } finally {
    if (triggerName) await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerName} ON public.spreadsheet_import_jobs`).catch(() => {});
    if (functionName) await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.${functionName}()`).catch(() => {});
    await new Promise(resolve => server.close(resolve));
    await prisma.$disconnect();
  }
});
