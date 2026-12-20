import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import bcrypt from 'bcryptjs';
import { prisma } from './db.js';
import { app } from './app.js';

const testDatabaseUrl = process.env.CRUSTOS_ACCEPTANCE_DATABASE_URL || process.env.DATABASE_URL || '';
const testDatabaseName = (() => { try { return new URL(testDatabaseUrl).pathname.slice(1).split('?')[0]; } catch { return ''; } })();
const isolatedAcceptanceDb = process.env.CRUSTOS_RUN_DATABASE_ACCEPTANCE === 'true'
  && /^crustos_v2_acceptance_test_[a-f0-9]{12}$/.test(testDatabaseName)
  && new URL(testDatabaseUrl).hostname === 'localhost';

function runPsql(sql) {
  const uri = new URL(testDatabaseUrl);
  const auth = uri.username ? decodeURIComponent(uri.username) : '';
  const password = uri.password ? decodeURIComponent(uri.password) : '';
  const result = spawnSync(process.env.PSQL_PATH || 'C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe', [
    '--no-psqlrc', '--host', uri.hostname, '--port', String(uri.port || 5432), '--username', auth,
    '--dbname', testDatabaseName, '--set', 'ON_ERROR_STOP=1', '--command', sql,
  ], { encoding: 'utf8', windowsHide: true, env: { ...process.env, PGPASSWORD: password } });
  if (result.error || result.status !== 0) throw new Error(`Test-database trigger setup failed: ${result.error?.message || result.stderr}`);
}

async function request(baseUrl, path, { method = 'GET', body, token, branchContext } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(branchContext ? { 'x-branch-context': branchContext } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  return { status: response.status, data };
}

const inventoryProductLine = (productId, beginningQty, unitPrice) => ({
  productId, kg: null, inventoryCounted: true, beginningQty, producedQty: 0,
  pullOutQty: 0, deliveryOutQty: 0, returnsInQty: 0, endingBalance: 0,
  unitPrice, openingStockSource: 'manual', openingStockExplanation: 'Opening count recorded by staff',
});

test('isolated PostgreSQL acceptance: POS tenant safety and product-level shift reports', { skip: isolatedAcceptanceDb ? false : 'Requires CRUSTOS_RUN_DATABASE_ACCEPTANCE=true and a localhost crustos_v2_acceptance_test_<12 hex> DATABASE_URL.' }, async t => {
  assert.notEqual(testDatabaseName, 'crustos_v2');
  assert.match(testDatabaseName, /^crustos_v2_acceptance_test_[a-f0-9]{12}$/);
  const dbIdentity = await prisma.$queryRawUnsafe('SELECT current_database() AS database, inet_server_addr()::text AS server');
  assert.equal(dbIdentity[0].database, testDatabaseName, 'Prisma must be connected to the disposable acceptance database');
  assert.match(dbIdentity[0].server, /^(127\.0\.0\.1|::1)\//);

  const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
  const password = `Acceptance-${randomUUID()}!`;
  const passwordHash = await bcrypt.hash(password, 4);
  const branchA = await prisma.branch.create({ data: { name: `Acceptance A ${suffix}`, code: `AT-A-${suffix}` } });
  const branchB = await prisma.branch.create({ data: { name: `Acceptance B ${suffix}`, code: `AT-B-${suffix}` } });
  const admin = await prisma.staffUser.create({ data: { fullName: 'Acceptance Admin', username: `accept-admin-${suffix}`, passwordHash, role: 'admin', branchId: branchA.id } });
  const unassignedAdmin = await prisma.staffUser.create({ data: { fullName: 'Unassigned Acceptance Admin', username: `accept-admin-empty-${suffix}`, passwordHash, role: 'admin' } });
  const cashierA = await prisma.staffUser.create({ data: { fullName: 'Acceptance Cashier A', username: `accept-a-${suffix}`, passwordHash, role: 'cashier', branchId: branchA.id } });
  const cashierB = await prisma.staffUser.create({ data: { fullName: 'Acceptance Cashier B', username: `accept-b-${suffix}`, passwordHash, role: 'cashier', branchId: branchB.id } });
  const ownerA = await prisma.staffUser.create({ data: { fullName: 'Acceptance Owner A', username: `accept-owner-${suffix}`, passwordHash, role: 'owner', branchId: branchA.id } });
  await prisma.branch.update({ where: { id: branchA.id }, data: { ownerId: ownerA.id } });
  const ownerB = await prisma.staffUser.create({ data: { fullName: 'Acceptance Owner B', username: `accept-owner-b-${suffix}`, passwordHash, role: 'owner', branchId: branchB.id } });
  await prisma.branch.update({ where: { id: branchB.id }, data: { ownerId: ownerB.id } });
  const productA = await prisma.product.create({ data: { name: 'Test pandesal', sellingPrice: '3.00', unit: 'piece', branchId: branchA.id } });
  const productShared = await prisma.product.create({ data: { name: 'Test ensaymada', sellingPrice: '9.00', unit: 'piece' } });
  const productB = await prisma.product.create({ data: { name: 'Branch B only', sellingPrice: '7.00', unit: 'piece', branchId: branchB.id } });

  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  const login = async username => {
    const result = await request(baseUrl, '/auth/login', { method: 'POST', body: { username, password } });
    assert.equal(result.status, 200);
    return result.data.token;
  };
  const adminToken = await login(admin.username);
  const unassignedAdminToken = await login(unassignedAdmin.username);
  const cashierAToken = await login(cashierA.username);
  const cashierBToken = await login(cashierB.username);
  const ownerAToken = await login(ownerA.username);
  const ownerBToken = await login(ownerB.username);
  const createdSales = [];
  const createdReportIds = [];

  try {
    await t.test('viewed branch context cannot satisfy an unassigned Super Admin operational bakery', async () => {
      const contextOnly = await request(baseUrl, `/shift-reports/opening-stock?businessDate=2026-09-25&shiftType=morning`, { token: unassignedAdminToken, branchContext: branchA.id });
      assert.equal(contextOnly.status, 403);
      assert.equal(contextOnly.data.error.code, 'OPERATIONAL_BRANCH_REQUIRED');
      assert.equal(await prisma.shiftReport.count({ where: { reporterId: unassignedAdmin.id } }), 0);
    });

    await t.test('Super Admin keeps global visibility and uses the account bakery for reports', async () => {
      const retiredSetup = await request(baseUrl, '/admin/operating-branch', { method: 'PUT', token: adminToken, body: { branchId: branchA.id } });
      assert.equal(retiredSetup.status, 404, 'self-service operating-branch setup is removed');
      const ownBranchSale = await request(baseUrl, '/sales', { method: 'POST', token: adminToken, body: {
        branchId: branchA.id, idempotencyKey: randomUUID(), items: [{ productId: productA.id, quantity: 1 }], paymentMethod: 'cash', amountTendered: 10,
      }, branchContext: branchA.id });
      assert.equal(ownBranchSale.status, 201);
      createdSales.push(ownBranchSale.data.id);
      const otherBranchSale = await request(baseUrl, '/sales', { method: 'POST', token: adminToken, body: {
        branchId: branchB.id, idempotencyKey: randomUUID(), items: [{ productId: productB.id, quantity: 1 }], paymentMethod: 'cash', amountTendered: 10,
      }, branchContext: branchB.id });
      assert.equal(otherBranchSale.status, 403, 'viewed branch context cannot authorize an operational sale');
      const viewedBranchDashboard = await request(baseUrl, `/branches/${branchB.id}/dashboard`, { token: adminToken, branchContext: branchB.id });
      assert.equal(viewedBranchDashboard.status, 200, 'Super Admin retains read-only oversight of other branches');
      const viewedInvestigationSummary = await request(baseUrl, `/branches/${branchB.id}/investigations/summary`, { token: adminToken, branchContext: branchB.id });
      assert.equal(viewedInvestigationSummary.status, 200, 'Super Admin can read summary counters during cross-branch oversight');
      const viewedInvestigationPage = await request(baseUrl, `/branches/${branchB.id}/investigations?limit=20`, { token: adminToken, branchContext: branchB.id });
      assert.equal(viewedInvestigationPage.status, 200);
      assert.ok(viewedInvestigationPage.data.issues.length <= 20, 'investigation API caps cross-branch read-only results');
      assert.equal((await request(baseUrl, `/branches/${branchA.id}/investigations/summary`, { token: adminToken, branchContext: branchA.id })).status, 200, 'Super Admin retains own-branch investigation access');
      assert.equal((await request(baseUrl, `/branches/${branchB.id}/inventory`, { token: adminToken })).status, 403, 'other branch operational inventory uses the dedicated read-only dashboard');
      assert.equal((await request(baseUrl, `/branches/${branchB.id}/dashboard`, { token: ownerAToken, branchContext: branchB.id })).status, 403, 'Branch Owner cannot switch to another bakery');
      assert.equal((await request(baseUrl, `/branches/${branchB.id}/investigations?limit=20`, { token: ownerAToken, branchContext: branchB.id })).status, 403, 'Branch Owner cannot read another bakery investigation page');
      const saleWhileViewingOther = await request(baseUrl, '/sales', { method: 'POST', token: adminToken, body: {
        branchId: branchA.id, idempotencyKey: randomUUID(), items: [{ productId: productA.id, quantity: 1 }], paymentMethod: 'cash', amountTendered: 10,
      }, branchContext: branchB.id });
      assert.equal(saleWhileViewingOther.status, 201, 'operational sales remain on the assigned branch during read-only inspection');
      assert.equal(saleWhileViewingOther.data.branchId, branchA.id);
      createdSales.push(saleWhileViewingOther.data.id);
      const productList = await request(baseUrl, '/products?status=active', { token: adminToken, branchContext: branchA.id });
      assert.equal(productList.status, 200);
      assert.equal(productList.data.some(product => product.id === productA.id), true);
      assert.equal(productList.data.some(product => product.id === productShared.id), true);
      assert.equal(productList.data.some(product => product.id === productB.id), false);
      const crossBranchProduct = await request(baseUrl, '/products', { method: 'POST', token: adminToken, branchContext: branchA.id, body: { name: 'Forbidden product edit', unit: 'piece', branchId: branchB.id } });
      assert.equal(crossBranchProduct.status, 403);
      const report = await request(baseUrl, '/shift-reports', { method: 'POST', token: adminToken, branchContext: branchB.id, body: { businessDate: '2026-09-20', shiftType: 'morning', idempotencyKey: randomUUID() } });
      assert.equal(report.status, 201);
      assert.equal(report.data.report.branchId, branchA.id, 'report branch is derived from persisted account assignment, not dashboard context');
      createdReportIds.push(report.data.report.id);
      const nightReport = await request(baseUrl, '/shift-reports', { method: 'POST', token: adminToken, body: { businessDate: '2026-09-20', shiftType: 'night', idempotencyKey: randomUUID() } });
      assert.equal(nightReport.status, 201);
      assert.equal(nightReport.data.report.branchId, branchA.id);
      createdReportIds.push(nightReport.data.report.id);
      const foreignReport = await request(baseUrl, '/shift-reports', { method: 'POST', token: cashierBToken, body: { businessDate: '2026-09-20', shiftType: 'morning', idempotencyKey: randomUUID() } });
      assert.equal(foreignReport.status, 201);
      const scopedList = await request(baseUrl, `/shift-reports?businessDate=2026-09-20&branchId=${branchB.id}`, { token: adminToken });
      assert.equal(scopedList.status, 200);
      assert.equal(scopedList.data.some(item => item.id === foreignReport.data.report.id), false, 'a client-supplied branch filter cannot expose another bakery report');
      assert.equal(scopedList.data.every(item => item.branchId === branchA.id), true);
      const scopedDetail = await request(baseUrl, `/shift-reports/${foreignReport.data.report.id}`, { token: adminToken });
      assert.equal(scopedDetail.status, 403, 'other-branch report details are reserved for read-only branch oversight');
      const foreignImageExtraction = await request(baseUrl, `/shift-reports/${foreignReport.data.report.id}/sales-image/extract`, { method: 'POST', token: adminToken, body: {} });
      assert.equal(foreignImageExtraction.status, 403, 'sales-image extraction cannot access a report outside the assigned bakery');
      const switchedAiPlanning = await request(baseUrl, '/forecasting/ai-recommendations', { method: 'POST', token: ownerAToken, branchContext: branchB.id, body: { horizonDays: 7 } });
      assert.equal(switchedAiPlanning.status, 403, 'AI planning cannot switch to a viewed bakery');
      const foreignDraft = foreignReport.data.report;
      const foreignSaved = await request(baseUrl, `/shift-reports/${foreignDraft.id}/draft`, { method: 'PUT', token: cashierBToken, body: { version: foreignDraft.version, countedClosingCash: '0.00', productSales: [] } });
      assert.equal(foreignSaved.status, 200);
      const foreignSubmitted = await request(baseUrl, `/shift-reports/${foreignDraft.id}/submit`, { method: 'POST', token: cashierBToken, body: {} });
      assert.equal(foreignSubmitted.status, 200);
      const independentConfirmation = await request(baseUrl, `/shift-reports/${foreignDraft.id}/confirm`, { method: 'POST', token: ownerBToken, body: { acknowledged: true } });
      assert.equal(independentConfirmation.status, 200);
      assert.equal(independentConfirmation.data.status, 'approved');
      assert.equal(independentConfirmation.data.selfConfirmed, false);
      const independentHistory = await request(baseUrl, `/shift-reports/${foreignDraft.id}/history`, { token: ownerBToken });
      assert.deepEqual(independentHistory.data.events.filter(event => ['review_started','approved'].includes(event.action)).map(event => event.action), ['review_started','approved']);
      assert.equal(independentHistory.data.events.find(event => event.action === 'approved').selfConfirmed, false);
      const crossBranchConfirmation = await request(baseUrl, `/shift-reports/${foreignReport.data.report.id}/confirm`, { method: 'POST', token: adminToken, body: { acknowledged: true } });
      assert.equal(crossBranchConfirmation.status, 403, 'Super Admin cannot confirm a report while it belongs to another operational branch');
      const ownerCrossBranchConfirmation = await request(baseUrl, `/shift-reports/${foreignReport.data.report.id}/confirm`, { method: 'POST', token: ownerAToken, body: { acknowledged: true } });
      assert.equal(ownerCrossBranchConfirmation.status, 403, 'Branch A Owner cannot confirm a Branch B report');
      const scopedSummary = await request(baseUrl, '/shift-reports/summary?businessDate=2026-09-20&branchId=' + branchB.id, { token: adminToken });
      assert.equal(scopedSummary.status, 200);
      assert.equal(scopedSummary.data.shifts.every(item => item.branchId === branchA.id), true);
      const scopedReviewQueue = await request(baseUrl, '/shift-reports/review-queue?branchId=' + branchB.id, { token: adminToken });
      assert.equal(scopedReviewQueue.status, 200);
      assert.equal(scopedReviewQueue.data.every(item => item.branchId === branchA.id), true);
      const spoofed = await request(baseUrl, '/shift-reports', { method: 'POST', token: adminToken, body: { branchId: branchB.id, businessDate: '2026-09-21', shiftType: 'morning', idempotencyKey: randomUUID() } });
      assert.equal(spoofed.status, 403);
    });

    await t.test('POS create, same-key retry, conflicting payload, branch denial, and role limits', async () => {
      const idempotencyKey = randomUUID();
      const saleInput = { branchId: branchA.id, idempotencyKey, items: [{ productId: productA.id, quantity: 2 }], paymentMethod: 'cash', amountTendered: 50 };
      const first = await request(baseUrl, '/sales', { method: 'POST', token: cashierAToken, body: saleInput });
      assert.equal(first.status, 201);
      createdSales.push(first.data.id);
      assert.equal(Number(first.data.subtotal), 6);
      assert.equal(Number(first.data.totalAmount), 6.72);

      const retry = await request(baseUrl, '/sales', { method: 'POST', token: cashierAToken, body: saleInput });
      assert.equal(retry.status, 201);
      assert.equal(retry.data.id, first.data.id);
      assert.equal(await prisma.saleTransaction.count({ where: { idempotencyKey } }), 1);
      assert.equal(await prisma.saleItem.count({ where: { saleTransactionId: first.data.id } }), 1);
      assert.equal(await prisma.inventoryTransaction.count({ where: { referenceId: first.data.id, referenceType: 'sale' } }), 1);

      const conflict = await request(baseUrl, '/sales', { method: 'POST', token: cashierAToken, body: { ...saleInput, items: [{ productId: productA.id, quantity: 3 }] } });
      assert.equal(conflict.status, 409);
      const crossBranch = await request(baseUrl, '/sales', { method: 'POST', token: cashierBToken, body: { ...saleInput, branchId: branchB.id } });
      assert.equal(crossBranch.status, 409);
      assert.equal(JSON.stringify(crossBranch.data).includes(first.data.id), false);
      const unauthorizedBranch = await request(baseUrl, '/sales', { method: 'POST', token: cashierBToken, body: { ...saleInput, idempotencyKey: randomUUID() } });
      assert.equal(unauthorizedBranch.status, 403);
      const ownerPos = await request(baseUrl, '/sales', { method: 'POST', token: ownerAToken, body: saleInput });
      assert.equal(ownerPos.status, 201, 'Branch Owner may operate POS for the assigned bakery');
      createdSales.push(ownerPos.data.id);
      const invalidAdminSaleKey = randomUUID();
      const invalidAdminSale = await request(baseUrl, '/sales', { method: 'POST', token: adminToken, branchContext: branchA.id, body: {
        branchId: branchA.id, idempotencyKey: invalidAdminSaleKey, items: [{ productId: productB.id, quantity: 1 }], paymentMethod: 'cash', amountTendered: 20,
      } });
      assert.equal(invalidAdminSale.status, 403, 'admin operating branch cannot sell products from another branch');
      assert.equal(await prisma.saleTransaction.count({ where: { idempotencyKey: invalidAdminSaleKey } }), 0);
      const unauthenticated = await request(baseUrl, '/sales', { method: 'POST', body: saleInput });
      assert.equal(unauthenticated.status, 401);
    });

    await t.test('concurrent same-key POS requests converge and database uniqueness is global', async () => {
      const idempotencyKey = randomUUID();
      const saleInput = { branchId: branchA.id, idempotencyKey, items: [{ productId: productA.id, quantity: 1 }], paymentMethod: 'cash', amountTendered: 10 };
      const results = await Promise.all([
        request(baseUrl, '/sales', { method: 'POST', token: cashierAToken, body: saleInput }),
        request(baseUrl, '/sales', { method: 'POST', token: cashierAToken, body: saleInput }),
      ]);
      assert.deepEqual(results.map(result => result.status), [201, 201]);
      assert.equal(results[0].data.id, results[1].data.id);
      createdSales.push(results[0].data.id);
      assert.equal(await prisma.saleTransaction.count({ where: { idempotencyKey } }), 1);
      assert.equal(await prisma.saleItem.count({ where: { saleTransactionId: results[0].data.id } }), 1);
      assert.equal(await prisma.inventoryTransaction.count({ where: { referenceId: results[0].data.id, referenceType: 'sale' } }), 1);
      await assert.rejects(prisma.saleTransaction.create({ data: {
        idempotencyKey, branchId: branchB.id, transactionNumber: `AT-DUP-${suffix}`, transactionDate: new Date(),
        subtotal: 0, taxAmount: 0, totalAmount: 0, paymentMethod: 'cash',
      } }), error => error.code === 'P2002');
    });

    await t.test('POS inventory failure rolls back sale, sale items, and ledger movement', async () => {
      const idempotencyKey = randomUUID();
      const saleInput = { branchId: branchA.id, idempotencyKey, items: [{ productId: productA.id, quantity: 1 }], paymentMethod: 'cash', amountTendered: 10 };
      runPsql(`CREATE OR REPLACE FUNCTION public.crustos_acceptance_reject_sale_movement() RETURNS trigger LANGUAGE plpgsql AS $acceptance$ BEGIN IF NEW.reference_type = 'sale' THEN RAISE EXCEPTION 'acceptance rollback test'; END IF; RETURN NEW; END $acceptance$; CREATE TRIGGER crustos_acceptance_reject_sale_movement BEFORE INSERT ON public.inventory_transactions FOR EACH ROW EXECUTE FUNCTION public.crustos_acceptance_reject_sale_movement();`);
      try {
        const failed = await request(baseUrl, '/sales', { method: 'POST', token: cashierAToken, body: saleInput });
        assert.equal(failed.status, 500);
        assert.equal(await prisma.saleTransaction.count({ where: { idempotencyKey } }), 0);
        assert.equal(await prisma.saleItem.count({ where: { saleTransaction: { idempotencyKey } } }), 0);
        assert.equal(await prisma.inventoryTransaction.count({ where: { idempotencyKey: { startsWith: idempotencyKey } } }), 0);
      } finally {
        runPsql('DROP TRIGGER IF EXISTS crustos_acceptance_reject_sale_movement ON public.inventory_transactions; DROP FUNCTION IF EXISTS public.crustos_acceptance_reject_sale_movement();');
      }
    });

    let reportId;
    let reportVersion;
    let reportDate = '2026-11-05';
    await t.test('staff create, save, reload, edit, remove, and reconcile morning product lines', async () => {
      const created = await request(baseUrl, '/shift-reports', { method: 'POST', token: cashierAToken, body: { businessDate: reportDate, shiftType: 'morning', idempotencyKey: randomUUID() } });
      assert.equal(created.status, 201);
      reportId = created.data.report.id;
      reportVersion = created.data.report.version;
      createdReportIds.push(reportId);
      const initialLines = [inventoryProductLine(productA.id, 2, '3.00'), inventoryProductLine(productShared.id, 1, '9.00')];
      const initialSave = await request(baseUrl, `/shift-reports/${reportId}/draft`, { method: 'PUT', token: cashierAToken, body: {
        version: reportVersion, cashSales: '10.00', gcashSales: '5.00', openingCash: '0.00', countedClosingCash: '10.00',
        expenses: [], cashMovements: [], salesAdjustments: [], productSales: initialLines,
      } });
      assert.equal(initialSave.status, 200);
      reportVersion = initialSave.data.version;
      const reloaded = await request(baseUrl, `/shift-reports/${reportId}`, { token: cashierAToken });
      assert.equal(reloaded.status, 200);
      assert.equal(reloaded.data.productSales.length, 2);
      assert.equal(reloaded.data.totalQuantitySold, 3);
      assert.equal(reloaded.data.grossProductSales, '15.00');
      assert.equal(reloaded.data.salesReconciliationDifference, '0.00');
      assert.equal(reloaded.data.productSales.find(line => line.productId === productA.id).quantitySold, 2, 'quantity sold derives from ending count and stock movements');
      const nightOpening = await request(baseUrl, `/shift-reports/opening-stock?businessDate=${reportDate}&shiftType=night`, { token: cashierAToken });
      assert.equal(nightOpening.status, 200);
      assert.equal(nightOpening.data.source, 'previous_shift');
      assert.equal(nightOpening.data.products.find(line => line.productId === productA.id).beginningQty, 0);
      const nightReportResponse = await request(baseUrl, '/shift-reports', { method: 'POST', token: cashierAToken, body: { businessDate: reportDate, shiftType: 'night', idempotencyKey: randomUUID() } });
      assert.equal(nightReportResponse.status, 201);
      const nightReport = nightReportResponse.data.report;
      createdReportIds.push(nightReport.id);
      const nightLine = { ...inventoryProductLine(productA.id, 8, '2.00'), endingBalance: 5 };
      const nightDraft = await request(baseUrl, `/shift-reports/${nightReport.id}/draft`, { method: 'PUT', token: cashierAToken, body: { version: nightReport.version, productSales: [nightLine] } });
      assert.equal(nightDraft.status, 200);
      const nextMorningOpening = await request(baseUrl, `/shift-reports/opening-stock?businessDate=2026-11-06&shiftType=morning`, { token: cashierAToken });
      assert.equal(nextMorningOpening.status, 200);
      assert.equal(nextMorningOpening.data.products.find(line => line.productId === productA.id).beginningQty, 5);
      const png = Buffer.from('iVBORw0KGgo=', 'base64');
      const imageResponse = await fetch(`${baseUrl}/shift-reports/${reportId}/sales-image`, { method: 'PUT', headers: { authorization: `Bearer ${cashierAToken}`, 'content-type': 'image/png', 'x-file-name': encodeURIComponent('shift receipt.png') }, body: png });
      assert.equal(imageResponse.status, 201, 'image uploads persist on the authenticated bakery report');
      const imageReload = await fetch(`${baseUrl}/shift-reports/${reportId}/sales-image`, { headers: { authorization: `Bearer ${cashierAToken}` } });
      assert.equal(imageReload.status, 200);
      assert.deepEqual(Buffer.from(await imageReload.arrayBuffer()), png);

      const editedLines = [inventoryProductLine(productA.id, 4, '3.25'), inventoryProductLine(productShared.id, 1, '5.00')];
      const edited = await request(baseUrl, `/shift-reports/${reportId}/draft`, { method: 'PUT', token: cashierAToken, body: {
        version: reportVersion, cashSales: '12.00', gcashSales: '6.00', countedClosingCash: '12.00', productSales: editedLines,
      } });
      assert.equal(edited.status, 200);
      reportVersion = edited.data.version;
      assert.equal(edited.data.grossProductSales, '18.00');
      assert.equal(edited.data.totalQuantitySold, 5);
      assert.equal(edited.data.salesReconciliationDifference, '0.00');

      const removed = await request(baseUrl, `/shift-reports/${reportId}/draft`, { method: 'PUT', token: cashierAToken, body: {
        version: reportVersion, productSales: [editedLines[0]],
      } });
      assert.equal(removed.status, 200);
      reportVersion = removed.data.version;
      assert.equal(removed.data.productSales.length, 1);
      assert.equal(removed.data.grossProductSales, '13.00');
      assert.equal(removed.data.salesReconciliationDifference, '5.00');
    });

    await t.test('Super Admin creates and self-confirms morning and night reports for its operating branch', async () => {
      for (const [shiftType, day] of [['morning', '22'], ['night', '23']]) {
        const created = await request(baseUrl, '/shift-reports', { method: 'POST', token: adminToken, body: {
          businessDate: `2026-09-${day}`, shiftType, idempotencyKey: randomUUID(),
        } });
        assert.equal(created.status, 201);
        const report = created.data.report;
        createdReportIds.push(report.id);
        assert.equal(report.branchId, branchA.id);
        assert.equal(report.reporterId, admin.id);
        const hasDiscrepancies = shiftType === 'morning';
        const saved = await request(baseUrl, `/shift-reports/${report.id}/draft`, { method: 'PUT', token: adminToken, body: {
          version: report.version, cashSales: hasDiscrepancies ? '10.00' : '0.00', countedClosingCash: '0.00',
          cashierExplanation: hasDiscrepancies ? 'The cash shortage was checked against the signed drawer note.' : null, productSales: [],
        } });
        assert.equal(saved.status, 200);
        const submitted = await request(baseUrl, `/shift-reports/${report.id}/submit`, { method: 'POST', token: adminToken, body: {} });
        assert.equal(submitted.status, 200);
        const selfReview = await request(baseUrl, `/shift-reports/${report.id}/start-review`, { method: 'POST', token: adminToken, body: {} });
        assert.equal(selfReview.status, 403);
        if (hasDiscrepancies) {
          assert.deepEqual(submitted.data.confirmationWarnings.map(item => item.code), ['cash_shortage','sales_reconciliation','product_quantities_missing']);
          const missingExplanation = await request(baseUrl, `/shift-reports/${report.id}/confirm`, { method: 'POST', token: adminToken, body: { acknowledged: true } });
          assert.equal(missingExplanation.status, 400);
          assert.equal(missingExplanation.data.error.code, 'CONFIRMATION_NOTE_REQUIRED');
        }
        const confirmed = await request(baseUrl, `/shift-reports/${report.id}/confirm`, { method: 'POST', token: adminToken, body: {
          acknowledged: true, ...(hasDiscrepancies ? { explanation: 'Cash count and missing product detail were reconciled to the paper log.' } : {}),
        } });
        assert.equal(confirmed.status, 200, JSON.stringify(confirmed.data));
        assert.equal(confirmed.data.status, 'approved');
        assert.equal(confirmed.data.selfConfirmed, true);
        assert.equal(confirmed.data.confirmedBy, admin.id);
        assert.ok(confirmed.data.confirmedAt);
        const duplicateConfirmation = await request(baseUrl, `/shift-reports/${report.id}/confirm`, { method: 'POST', token: adminToken, body: { acknowledged: true } });
        assert.equal(duplicateConfirmation.status, 409, 'repeat confirmation is rejected');
        const history = await request(baseUrl, `/shift-reports/${report.id}/history`, { token: adminToken });
        const confirmationEvent = history.data.events.find(event => event.action === 'self_confirmed');
        assert.equal(confirmationEvent.confirmedBy, admin.id);
        assert.ok(confirmationEvent.confirmedAt);
        assert.equal(confirmationEvent.selfConfirmed, true);
      }
    });

    await t.test('Branch Owner creates, submits and confirms its own report in the same account', async () => {
      const created = await request(baseUrl, '/shift-reports', { method: 'POST', token: ownerAToken, body: { businessDate: '2026-09-25', shiftType: 'night', idempotencyKey: randomUUID() } });
      assert.equal(created.status, 201);
      const report = created.data.report;
      createdReportIds.push(report.id);
      assert.equal(report.branchId, branchA.id);
      const saved = await request(baseUrl, `/shift-reports/${report.id}/draft`, { method: 'PUT', token: ownerAToken, body: { version: report.version, countedClosingCash: 0, productSales: [] } });
      assert.equal(saved.status, 200);
      const submitted = await request(baseUrl, `/shift-reports/${report.id}/submit`, { method: 'POST', token: ownerAToken, body: {} });
      assert.equal(submitted.status, 200);
      const confirmed = await request(baseUrl, `/shift-reports/${report.id}/confirm`, { method: 'POST', token: ownerAToken, body: { acknowledged: true } });
      assert.equal(confirmed.status, 200);
      assert.equal(confirmed.data.status, 'approved');
      assert.equal(confirmed.data.selfConfirmed, true);
      assert.equal(confirmed.data.confirmedBy, ownerA.id);
      assert.equal((await request(baseUrl, `/shift-reports/${report.id}/confirm`, { method: 'POST', token: cashierAToken, body: { acknowledged: true } })).status, 403, 'staff without confirmation permission is denied');
    });

    await t.test('Branch B Owner operates its bakery reports without seeing Branch A reports', async () => {
      const created = await request(baseUrl, '/shift-reports', { method: 'POST', token: ownerBToken, body: { businessDate: '2026-09-26', shiftType: 'morning', idempotencyKey: randomUUID() } });
      assert.equal(created.status, 201);
      const report = created.data.report;
      createdReportIds.push(report.id);
      assert.equal(report.branchId, branchB.id);
      const saved = await request(baseUrl, `/shift-reports/${report.id}/draft`, { method: 'PUT', token: ownerBToken, body: { version: report.version, countedClosingCash: 0, productSales: [] } });
      assert.equal(saved.status, 200);
      assert.equal((await request(baseUrl, `/shift-reports/${reportId}`, { token: ownerBToken })).status, 403, 'Branch B Owner cannot read Branch A report details');
      const submitted = await request(baseUrl, `/shift-reports/${report.id}/submit`, { method: 'POST', token: ownerBToken, body: {} });
      assert.equal(submitted.status, 200);
      const confirmed = await request(baseUrl, `/shift-reports/${report.id}/confirm`, { method: 'POST', token: ownerBToken, body: { acknowledged: true } });
      assert.equal(confirmed.status, 200);
      assert.equal(confirmed.data.branchId, branchB.id);
      assert.equal(confirmed.data.selfConfirmed, true);
    });

    await t.test('product line replacement failure rolls back deletion and report version update', async () => {
      const before = await prisma.shiftReport.findUnique({ where: { id: reportId }, include: { productSales: true } });
      runPsql('CREATE OR REPLACE FUNCTION public.crustos_acceptance_reject_product_line() RETURNS trigger LANGUAGE plpgsql AS $acceptance$ BEGIN RAISE EXCEPTION \'acceptance rollback test\'; END $acceptance$; CREATE TRIGGER crustos_acceptance_reject_product_line BEFORE INSERT ON public.shift_report_product_sales FOR EACH ROW EXECUTE FUNCTION public.crustos_acceptance_reject_product_line();');
      try {
        const failed = await request(baseUrl, `/shift-reports/${reportId}/draft`, { method: 'PUT', token: cashierAToken, body: {
          version: reportVersion, productSales: [inventoryProductLine(productA.id, 8, '3.00'), inventoryProductLine(productShared.id, 1, '5.00')],
        } });
        assert.equal(failed.status, 500);
        const after = await prisma.shiftReport.findUnique({ where: { id: reportId }, include: { productSales: true } });
        assert.equal(after.version, before.version);
        assert.deepEqual(after.productSales.map(line => [line.productId, line.quantitySold, line.unitPrice.toString()]), before.productSales.map(line => [line.productId, line.quantitySold, line.unitPrice.toString()]));
      } finally {
        runPsql('DROP TRIGGER IF EXISTS crustos_acceptance_reject_product_line ON public.shift_report_product_sales; DROP FUNCTION IF EXISTS public.crustos_acceptance_reject_product_line();');
      }
    });

    await t.test('report submission and approval preserve snapshots, expose totals in list/detail, and do not create POS effects', async () => {
      const salesBefore = await prisma.saleTransaction.count({ where: { branchId: branchA.id } });
      const movementsBefore = await prisma.inventoryTransaction.count({ where: { branchId: branchA.id, itemType: 'product' } });
      const finalLines = [inventoryProductLine(productA.id, 4, '3.25'), inventoryProductLine(productShared.id, 1, '5.00')];
      const finalDraft = await request(baseUrl, `/shift-reports/${reportId}/draft`, { method: 'PUT', token: cashierAToken, body: {
        version: reportVersion, productSales: finalLines, refunds: '1.00', discounts: '1.00', cashRefundsPaid: '1.00', countedClosingCash: '11.00',
      } });
      assert.equal(finalDraft.status, 200);
      reportVersion = finalDraft.data.version;
      const submitted = await request(baseUrl, `/shift-reports/${reportId}/submit`, { method: 'POST', token: cashierAToken, body: {} });
      assert.equal(submitted.status, 200, JSON.stringify(submitted.data));
      assert.equal(submitted.data.status, 'submitted');
      assert.equal(Number(submitted.data.reportedSalesTotal), 16, 'existing formula remains gross payments less refunds and discounts');
      const review = await request(baseUrl, `/shift-reports/${reportId}/start-review`, { method: 'POST', token: ownerAToken, body: {} });
      assert.equal(review.status, 200);
      const approved = await request(baseUrl, `/shift-reports/${reportId}/approve`, { method: 'POST', token: ownerAToken, body: {} });
      assert.equal(approved.status, 200);
      assert.equal(approved.data.status, 'approved');
      assert.equal(approved.data.selfConfirmed, false);
      const approvedHistory = await request(baseUrl, `/shift-reports/${reportId}/history`, { token: ownerAToken });
      const approvalEvent = approvedHistory.data.events.find(event => event.action === 'approved');
      assert.equal(approvalEvent.confirmedBy, ownerA.id);
      assert.ok(approvalEvent.confirmedAt);
      assert.equal(approvalEvent.selfConfirmed, false);

      const beforeCatalogChange = await prisma.shiftReportProductSale.findMany({ where: { reportId }, orderBy: { productId: 'asc' } });
      await prisma.product.update({ where: { id: productA.id }, data: { name: 'Renamed catalog item', sellingPrice: '99.99' } });
      const detail = await request(baseUrl, `/shift-reports/${reportId}`, { token: ownerAToken });
      assert.equal(detail.status, 200);
      assert.equal(detail.data.grossProductSales, '18.00');
      assert.equal(detail.data.totalQuantitySold, 5);
      const snapshotted = detail.data.productSales.find(line => line.productId === productA.id);
      assert.equal(snapshotted.productNameSnapshot, 'Test pandesal');
      assert.equal(String(snapshotted.unitPrice), '3.25');
      assert.equal(Number(beforeCatalogChange.find(line => line.productId === productA.id).lineTotal), 13);

      const list = await request(baseUrl, `/shift-reports?businessDate=${reportDate}`, { token: ownerAToken });
      assert.equal(list.status, 200);
      const listed = list.data.find(report => report.id === reportId);
      assert.equal(listed.grossProductSales, '18.00');
      assert.equal(listed.totalQuantitySold, 5);
      const summary = await request(baseUrl, `/shift-reports/summary?businessDate=${reportDate}`, { token: ownerAToken });
      assert.equal(summary.status, 200);
      assert.equal(summary.data.reports.find(report => report.id === reportId).grossProductSales, '18.00');

      const forbiddenEdit = await request(baseUrl, `/shift-reports/${reportId}/draft`, { method: 'PUT', token: cashierAToken, body: { version: reportVersion + 1, productSales: [] } });
      assert.equal(forbiddenEdit.status, 409);
      assert.equal(await prisma.saleTransaction.count({ where: { branchId: branchA.id } }), salesBefore);
      assert.equal(await prisma.inventoryTransaction.count({ where: { branchId: branchA.id, itemType: 'product' } }), movementsBefore);
    });

    await t.test('product branch, quantity, and price validation are enforced by the API', async () => {
      const productList = await request(baseUrl, '/products?status=active', { token: cashierAToken });
      assert.equal(productList.status, 200);
      assert.equal(productList.data.some(product => product.id === productA.id), true);
      assert.equal(productList.data.some(product => product.id === productShared.id), true);
      assert.equal(productList.data.some(product => product.id === productB.id), false);
      const created = await request(baseUrl, '/shift-reports', { method: 'POST', token: cashierAToken, body: { businessDate: '2026-11-06', shiftType: 'night', idempotencyKey: randomUUID() } });
      assert.equal(created.status, 201);
      const id = created.data.report.id;
      createdReportIds.push(id);
      const invalid = async productSales => request(baseUrl, `/shift-reports/${id}/draft`, { method: 'PUT', token: cashierAToken, body: { version: 1, productSales } });
      assert.equal((await invalid([{ productId: productB.id, quantitySold: 1, unitPrice: '7.00' }])).status, 403);
      assert.equal((await invalid([{ productId: productA.id, quantitySold: 0, unitPrice: '3.00' }])).status, 400);
      assert.equal((await invalid([{ productId: productA.id, quantitySold: 1, unitPrice: '-1.00' }])).status, 400);
      assert.equal((await invalid([{ productId: productA.id, quantitySold: 1.5, unitPrice: '3.00' }])).status, 400);
      assert.equal((await invalid([{ productId: productA.id, quantitySold: 1, unitPrice: '3.001' }])).status, 400);
      assert.equal(await prisma.shiftReportProductSale.count({ where: { reportId: id } }), 0);
      const negativeLine = { ...inventoryProductLine(productA.id, 0, '2.00'), endingBalance: 2 };
      const discrepancyDraft = await request(baseUrl, `/shift-reports/${id}/draft`, { method: 'PUT', token: cashierAToken, body: { version: 1, productSales: [negativeLine] } });
      assert.equal(discrepancyDraft.status, 200);
      assert.equal(discrepancyDraft.data.productSales[0].quantitySold, -2, 'negative quantities are retained instead of clamped');
      const blockedSubmit = await request(baseUrl, `/shift-reports/${id}/submit`, { method: 'POST', token: cashierAToken, body: {} });
      assert.equal(blockedSubmit.status, 400);
      assert.equal(blockedSubmit.data.error.code, 'PRODUCT_DISCREPANCY_EXPLANATION_REQUIRED');
    });
  } finally {
    await new Promise(resolve => server.close(resolve));
    await prisma.$disconnect();
  }
});
