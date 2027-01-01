import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, resolveApiBaseUrl } from './client.js';

let originalFetch;
let originalLocalStorage;

before(async () => {
  originalFetch = globalThis.fetch;
  originalLocalStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: key => key === 'crustos_access_token' ? 'contract-test-token' : null,
    removeItem() {},
    setItem() {},
  };
});

after(async () => {
  globalThis.fetch = originalFetch;
  if (originalLocalStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = originalLocalStorage;
});

test('development keeps the localhost API default and loopback hosts', () => {
  assert.equal(resolveApiBaseUrl({ PROD: false }), 'http://localhost:5001/api');
  for (const url of [
    'http://localhost:5001/api',
    'http://127.0.0.1:5001/api',
    'http://[::1]:5001/api',
  ]) {
    assert.equal(resolveApiBaseUrl({ PROD: false, VITE_API_BASE_URL: url }), url);
  }
});

test('development still rejects API URLs hosted on another computer', () => {
  assert.throws(
    () => resolveApiBaseUrl({ PROD: false, VITE_API_BASE_URL: 'https://crustos-api-123.run.app/api' }),
    /Crustos V2 local mode only allows an API URL on this computer\./,
  );
});

test('production accepts and normalizes an HTTPS Cloud Run API URL', () => {
  assert.equal(
    resolveApiBaseUrl({ PROD: true, VITE_API_BASE_URL: 'https://crustos-api-123.run.app/api/' }),
    'https://crustos-api-123.run.app/api',
  );
});

test('production requires a configured valid HTTPS API URL', () => {
  assert.throws(
    () => resolveApiBaseUrl({ PROD: true }),
    /VITE_API_BASE_URL is required and must be an HTTPS API URL in production\./,
  );
  assert.throws(
    () => resolveApiBaseUrl({ PROD: true, VITE_API_BASE_URL: 'http://crustos-api-123.run.app/api' }),
    /VITE_API_BASE_URL must use HTTPS in production\./,
  );
  assert.throws(
    () => resolveApiBaseUrl({ PROD: true, VITE_API_BASE_URL: 'not a URL' }),
    /VITE_API_BASE_URL must be a valid absolute HTTP\(S\) API URL\./,
  );
});

test('shift report confirmation sends the canonical POST request to the mounted API path', async () => {
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url: String(url), options };
    return {
      ok: true,
      status: 200,
      json: async () => ({ id: 'report-123', status: 'approved', selfConfirmed: true }),
    };
  };

  const result = await api.shiftReports.confirm('report-123', {
    acknowledged: true,
    explanation: 'Cash difference reviewed and documented.',
  });

  const requestUrl = new URL(captured.url);
  assert.equal(requestUrl.pathname, '/api/shift-reports/report-123/confirm');
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.headers.Authorization, 'Bearer contract-test-token');
  assert.deepEqual(JSON.parse(captured.options.body), {
    acknowledged: true,
    explanation: 'Cash difference reviewed and documented.',
  });
  assert.equal(result.id, 'report-123');
  assert.equal(result.status, 'approved');
  assert.equal(result.self_confirmed, true);
});

test('confirmation API preserves backend route errors for diagnosis', async () => {
  globalThis.fetch = async () => ({
    ok: false,
    status: 404,
    json: async () => ({ error: { code: 'NOT_FOUND', message: 'Route not found' } }),
  });

  await assert.rejects(api.shiftReports.confirm('report-123', { acknowledged: true }), error => {
    assert.equal(error.status, 404);
    assert.equal(error.code, 'NOT_FOUND');
    assert.equal(error.message, 'Route not found');
    return true;
  });
});

test('AI planning request is an explicit authenticated POST and sends only the selected horizon', async () => {
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url: String(url), options };
    return { ok: true, status: 200, json: async () => ({ source: 'deterministic', aiAvailable: false, recommendations: [] }) };
  };
  await api.forecasting.aiRecommendations({ horizonDays: 14 });
  assert.equal(new URL(captured.url).pathname, '/api/forecasting/ai-recommendations');
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.headers.Authorization, 'Bearer contract-test-token');
  assert.deepEqual(JSON.parse(captured.options.body), { horizonDays: 14 });
});

test('Super Administrator username update uses the authenticated username-only endpoint', async () => {
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url: String(url), options };
    return { ok: true, status: 200, json: async () => ({ id: 'admin-1', username: 'new-admin-name' }) };
  };

  const result = await api.account.updateSuperAdminUsername('admin-1', 'new-admin-name');
  assert.equal(new URL(captured.url).pathname, '/api/staff/admin-1/admin-username');
  assert.equal(captured.options.method, 'PATCH');
  assert.equal(captured.options.headers.Authorization, 'Bearer contract-test-token');
  assert.deepEqual(JSON.parse(captured.options.body), { username: 'new-admin-name' });
  assert.equal(result.username, 'new-admin-name');
});

test('Super Administrator staff name update uses the authenticated name-only endpoint', async () => {
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url: String(url), options };
    return { ok: true, status: 200, json: async () => ({ id: 'admin-1', fullName: 'New Staff Name' }) };
  };

  const result = await api.account.updateSuperAdminName('admin-1', 'New Staff Name');
  assert.equal(new URL(captured.url).pathname, '/api/staff/admin-1/admin-name');
  assert.equal(captured.options.method, 'PATCH');
  assert.equal(captured.options.headers.Authorization, 'Bearer contract-test-token');
  assert.deepEqual(JSON.parse(captured.options.body), { fullName: 'New Staff Name' });
  assert.equal(result.full_name, 'New Staff Name');
});

test('attendance requests use authenticated self actions and filtered staff reads', async () => {
  const captured = [];
  globalThis.fetch = async (url, options) => {
    captured.push({ url: String(url), options });
    return { ok: true, status: 200, json: async () => ({ records: [] }) };
  };

  await api.attendance.mine();
  await api.attendance.clockIn();
  await api.attendance.clockOut();
  await api.attendance.staff({ date: '2027-01-01', branchId: 'branch-a' });

  assert.equal(new URL(captured[0].url).pathname, '/api/attendance/me');
  assert.equal(new URL(captured[1].url).pathname, '/api/attendance/me/clock-in');
  assert.equal(captured[1].options.method, 'POST');
  assert.equal(captured[1].options.headers.Authorization, 'Bearer contract-test-token');
  assert.deepEqual(JSON.parse(captured[1].options.body), {});
  assert.equal(new URL(captured[2].url).pathname, '/api/attendance/me/clock-out');
  assert.equal(captured[2].options.method, 'POST');
  assert.deepEqual(JSON.parse(captured[2].options.body), {});
  const staffUrl = new URL(captured[3].url);
  assert.equal(staffUrl.pathname, '/api/attendance/staff');
  assert.equal(staffUrl.searchParams.get('date'), '2027-01-01');
  assert.equal(staffUrl.searchParams.get('branchId'), 'branch-a');
});

test('investigation row action fetches the authorized exact source-row endpoint', async () => {
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url: String(url), options };
    return { ok: true, status: 200, json: async () => ({ targetSourceRowId: 'source:row:3', rows: [{ sourceRowId: 'source:row:3', sourceRow: 3 }] }) };
  };

  const result = await api.spreadsheetImport.findingRows('job-1', 'finding-1', 'source:row:3');
  assert.equal(new URL(captured.url).pathname, '/api/spreadsheet-import/job-1/findings/finding-1/rows/source%3Arow%3A3');
  assert.equal(captured.options.method, 'GET');
  assert.equal(captured.options.headers.Authorization, 'Bearer contract-test-token');
  assert.equal(result.rows[0].sourceRow, 3);
});

test('bulk product mapping sends recurring source-name selections to the authorized import route', async () => {
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url: String(url), options };
    return { ok: true, status: 200, json: async () => ({ matchedRows: 4, draftEligibleRowCount: 4, pendingReviewRowCount: 0 }) };
  };

  const result = await api.spreadsheetImport.mapProducts('job-1', {
    autoMatchUnambiguous: true,
    mappings: [{ sourceName: 'Cheese Roll', productId: 'product-1' }],
  });
  assert.equal(new URL(captured.url).pathname, '/api/spreadsheet-import/job-1/product-mappings');
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.headers.Authorization, 'Bearer contract-test-token');
  assert.deepEqual(JSON.parse(captured.options.body), {
    autoMatchUnambiguous: true,
    mappings: [{ sourceName: 'Cheese Roll', productId: 'product-1' }],
  });
  assert.equal(result.matchedRows, 4);
});
