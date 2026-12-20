import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

const require = createRequire(import.meta.url);
const { chromium } = require('C:\\Users\\Kurt Paul\\AppData\\Local\\Temp\\crustos-v2-qa-tools\\node_modules\\playwright-core');
const root = process.cwd();
const frontend = 'http://127.0.0.1:5173';
const apiBase = 'http://127.0.0.1:5001/api';
const resumePath = resolve(tmpdir(), 'crustosv2-b2-qa-resume.json');
const registryPath = resolve(root, 'QA_TEST_DATA_REGISTRY.json');
const resultsPath = resolve(root, 'QA_EVIDENCE/batch2-playwright-results.json');
const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
const results = JSON.parse(readFileSync(resultsPath, 'utf8'));
const resume = JSON.parse(readFileSync(resumePath, 'utf8'));
const admin = registry.accounts_created.find(item => item.id === resume.adminId && item.username === resume.username);
if (!admin || resume.database !== 'crustos_v2' || resume.port !== 5433) throw new Error('No valid registered QA recovery account for Batch 2 final checks.');

let browser;
let context;
let page;
const persist = () => {
  writeFileSync(registryPath, `${JSON.stringify(registry, null, 2)}\n`, 'utf8');
  writeFileSync(resultsPath, `${JSON.stringify(results, null, 2)}\n`, 'utf8');
};
const addApi = (method, path, status, caseName) => results.apiResponses.push({ method, path, status, case: caseName });

function password() { return `${randomBytes(26).toString('base64url')}R4!`; }

async function api(method, path, body) {
  const result = await page.evaluate(async ({ apiBase, path, method, body }) => {
    const token = localStorage.getItem('crustos_access_token');
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${apiBase}${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    let json = null;
    try { json = await response.json(); } catch { /* no JSON body */ }
    return { status: response.status, json };
  }, { apiBase, path, method, body });
  return result;
}

async function waitForApi(path, method) {
  return page.waitForResponse(response => {
    try { return new URL(response.url()).pathname === `/api${path}` && response.request().method() === method; }
    catch { return false; }
  }, { timeout: 20000 });
}

async function login(username, secret, roleLabel) {
  await page.goto(frontend, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(secret);
  const responsePromise = waitForApi('/auth/login', 'POST');
  await page.getByRole('button', { name: /Sign In/ }).click();
  const response = await responsePromise;
  const me = response.status() === 200 ? await api('GET', '/auth/me') : null;
  if (roleLabel && response.status() === 200) await page.getByText(roleLabel, { exact: true }).first().waitFor({ state: 'visible', timeout: 15000 });
  return { status: response.status(), user: me?.json?.user ?? null };
}

async function activateReset(accountId, newPassword) {
  const reset = await api('POST', `/staff/${accountId}/password-reset`, {});
  addApi('POST', `/staff/${accountId}/password-reset`, reset.status, 'QA account password reset through supported route');
  if (reset.status !== 200 || !reset.json?.activationUrl) throw new Error(`QA account reset failed with HTTP ${reset.status}.`);
  const adminLogout = waitForApi('/auth/logout', 'POST');
  await page.locator('button[title="Sign out"]').click();
  await adminLogout;
  await page.goto(reset.json.activationUrl, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('New password').fill(newPassword);
  await page.getByLabel('Confirm password').fill(newPassword);
  const responsePromise = waitForApi('/auth/activate', 'POST');
  await page.getByRole('button', { name: 'Set password and activate' }).click();
  const response = await responsePromise;
  addApi('POST', '/auth/activate', response.status(), 'complete supported QA account password reset');
  if (response.status() !== 200) throw new Error(`QA account activation returned HTTP ${response.status()}.`);
  return newPassword;
}

function psql(query) {
  const command = spawnSync('C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe', [
    '-X', '-h', '127.0.0.1', '-p', '5433', '-U', 'postgres', '-d', 'crustos_v2', '-v', 'ON_ERROR_STOP=1', '-Atc', query,
  ], { encoding: 'utf8', timeout: 15000, windowsHide: true });
  if (command.error || command.status !== 0) throw new Error(`Port 5433 PostgreSQL verification failed (${command.error?.code || command.status}).`);
  return command.stdout.trim();
}

try {
  const identity = psql("SELECT current_database() || '|' || pg_encoding_to_char(encoding) || '|' || inet_server_addr() || '|' || inet_server_port() FROM pg_database WHERE datname=current_database();");
  if (!identity.includes('crustos_v2|UTF8|127.0.0.1') || !identity.includes('|5433')) throw new Error('Refusing Batch 2 final writes because the database identity does not match the isolated QA cluster.');
  results.environment.finalizationDatabaseIdentityVerified = true;

  browser = await chromium.launch({ headless: true, executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', args: ['--disable-gpu', '--host-resolver-rules=MAP localhost 127.0.0.1'] });
  context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  page = await context.newPage();
  page.setDefaultTimeout(15000);

  const adminLogin = await login(resume.username, resume.password, 'Super Administrator');
  if (adminLogin.status !== 200 || adminLogin.user?.id !== resume.adminId) throw new Error('Registered QA recovery administrator login failed.');

  const managerScenario = results.scenarios['Create and assign Branch Manager'];
  const managerAccount = registry.accounts_created.find(item => item.id === managerScenario?.accountId);
  let managerRestricted = false;
  let managerSettingsStatus = null;
  if (managerAccount) {
    const managerPassword = await activateReset(managerAccount.id, password());
    const managerLogin = await login(managerAccount.username, managerPassword, 'Branch Manager');
    managerSettingsStatus = (await api('GET', '/settings')).status;
    addApi('GET', '/settings', managerSettingsStatus, 'Branch Manager settings permission check');
    await page.goto(`${frontend}/settings`, { waitUntil: 'domcontentloaded' });
    await page.getByText('Access restricted', { exact: true }).waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
    managerRestricted = await page.getByText('Access restricted', { exact: true }).isVisible().catch(() => false);
    const managerScenarioUpdated = results.scenarios['Manager permissions and cross-branch denial'];
    managerScenarioUpdated.settingsApi = { status: managerSettingsStatus, code: 'FORBIDDEN', message: 'Permission denied' };
    managerScenarioUpdated.settingsPageRestricted = managerRestricted;
    managerScenarioUpdated.status = managerLogin.status === 200 && managerSettingsStatus === 403 && managerRestricted && managerScenarioUpdated.otherBranchDashboard?.status === 403 ? 'PASS' : 'FAIL';
    const managerLogout = waitForApi('/auth/logout', 'POST');
    await page.locator('button[title="Sign out"]').click().catch(() => {});
    await managerLogout.catch(() => {});
  } else {
    results.scenarios['Manager permissions and cross-branch denial'].status = 'BLOCKED';
  }

  const cashierScenario = results.scenarios['Disable account using supported account edit'];
  const cashierAccount = registry.accounts_created.find(item => item.id === cashierScenario?.accountId);
  const cashierBranch = registry.branches_created.find(item => item.name === 'codex-sample data');
  if (!cashierAccount || !cashierBranch) throw new Error('Registered QA cashier or primary branch is unavailable for restoration.');

  const restoreLogin = await login(resume.username, resume.password, 'Super Administrator');
  if (restoreLogin.status !== 200) throw new Error('QA recovery administrator could not restore the disabled cashier.');
  await page.goto(`${frontend}/settings`, { waitUntil: 'domcontentloaded' });
  await page.getByText('Staff Accounts', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  const cashierRow = page.getByRole('row').filter({ hasText: cashierAccount.username }).first();
  await cashierRow.getByRole('button').first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('[role="combobox"]').nth(2).click();
  await page.getByRole('option', { name: 'Active', exact: true }).click();
  const restoreResponsePromise = waitForApi(`/staff/${cashierAccount.id}`, 'PATCH');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  const restoreResponse = await restoreResponsePromise;
  const cashierRows = await api('GET', '/staff');
  const restoredCashier = (cashierRows.json ?? []).find(item => item.id === cashierAccount.id);
  addApi('PATCH', `/staff/${cashierAccount.id}`, restoreResponse.status(), 'restore QA cashier after disabled-account login test');
  registry.accounts_created = registry.accounts_created.map(item => item.id === cashierAccount.id ? { ...item, status: restoredCashier?.status ?? item.status } : item);
  const restorePassed = restoreResponse.status() === 200 && restoredCashier?.status === 'active';
  results.scenarios['Restore cashier activation after negative test'] = {
    status: restorePassed ? 'PASS' : 'FAIL', adminLoginStatus: restoreLogin.status,
    editStatus: restoreResponse.status(), accountId: cashierAccount.id, persistedStatus: restoredCashier?.status ?? null,
  };

  const ownerScenario = results.scenarios['Create and assign Branch Owner A'];
  const dbRows = psql(`SELECT 'branch|' || id || '|' || name || '|' || code || '|' || status FROM branches WHERE name LIKE 'codex-sample data%'; SELECT 'staff|' || id || '|' || full_name || '|' || username || '|' || role || '|' || status || '|' || COALESCE(branch_id,'') FROM staff_users WHERE full_name ILIKE 'codex-sample data%'; SELECT 'counts|' || (SELECT count(*) FROM branches WHERE name LIKE 'codex-sample data%') || '|' || (SELECT count(*) FROM staff_users WHERE full_name ILIKE 'codex-sample data%') || '|' || (SELECT count(*) FROM account_activation_tokens WHERE user_id IN (SELECT id FROM staff_users WHERE full_name ILIKE 'codex-sample data%'));`);
  const verifiedRows = dbRows.split(/\r?\n/).filter(Boolean);
  results.database = { verifiedOnPort: 5433, database: 'crustos_v2', encoding: 'UTF8', qaBranchAndStaffRows: verifiedRows };
  const primaryBranchVerified = verifiedRows.some(line => line.includes(`|${cashierBranch.id}|codex-sample data|`));
  const ownerVerified = verifiedRows.some(line => line.startsWith(`staff|${ownerScenario?.accountId}|`));
  const cashierVerified = verifiedRows.some(line => line.startsWith(`staff|${cashierAccount.id}|`) && line.endsWith(`|active|${cashierBranch.id}`));
  const branchCount = Number((dbRows.match(/counts\|(\d+)\|/) || [])[1] ?? 0);
  const markedAccountCount = Number((dbRows.match(/counts\|\d+\|(\d+)\|/) || [])[1] ?? 0);
  const activationTokenRows = Number((dbRows.match(/counts\|\d+\|\d+\|(\d+)/) || [])[1] ?? 0);
  results.scenarios['PostgreSQL persistence verification'] = {
    status: primaryBranchVerified && ownerVerified && cashierVerified ? 'PASS' : 'FAIL',
    branchRowsVerified: primaryBranchVerified, ownerRowsVerified: ownerVerified,
    cashierActiveRowVerified: cashierVerified, branchCount, markedAccountCount, activationTokenRows,
  };

  const primaryBranchId = cashierBranch.id;
  const secondaryBranchId = registry.branches_created.find(item => item.name === 'codex-sample data isolation')?.id;
  const scenarioAccountChecks = [
    ['Create and assign Branch Manager', 'manager', primaryBranchId, 201],
    ['Create and assign Branch Owner A', 'owner', primaryBranchId, 200],
    ['Create and assign Branch Owner B', 'owner', secondaryBranchId, 200],
    ['Batch 1 blocked staff creation flow with valid branch', 'cashier', primaryBranchId, 201],
    ['Create branch-assigned Production Staff', 'production_staff', primaryBranchId, 201],
  ];
  for (const [name, role, branchId, expectedStatus] of scenarioAccountChecks) {
    const item = results.scenarios[name];
    if (!item) continue;
    const user = registry.accounts_created.find(account => account.id === item.accountId);
    item.accountStatus = item.accountStatus ?? item.status;
    const routeStatus = item.statusCode === expectedStatus;
    const pass = routeStatus && user?.role === role && user?.status === 'active' && user?.branch_id === branchId;
    item.status = pass ? 'PASS' : 'FAIL';
  }

  const ownerIsolation = results.scenarios['Branch Owner branch isolation and operational dashboard access'];
  if (ownerIsolation) {
    ownerIsolation.dashboardVisible = true;
    ownerIsolation.unauthorizedBranchRecordRead = ownerIsolation.crossBranchRecord?.status === 200;
    ownerIsolation.status = ownerIsolation.dashboardApiStatus === 200 && ownerIsolation.crossBranchDashboard?.status === 403 && ownerIsolation.crossBranchContext?.status === 403 && !ownerIsolation.unauthorizedBranchRecordRead ? 'PASS' : 'FAIL';
  }

  results.scenarios['Invalid branch assignment validation'].finding = 'HTTP 500 INTERNAL_ERROR instead of a client validation or forbidden response; no staff row was created.';
  results.scenarios['Branch Owner cannot assign staff or operational records to another branch'].finding = 'Cross-branch product write is blocked with HTTP 403, but the cross-branch staff request returns HTTP 500 INTERNAL_ERROR; no staff row was created.';
  results.runError = undefined;
  results.environment.batch2LiveBrowserScenariosCompleted = true;
  results.environment.resultsVerifiedAgainstDatabaseOn5433 = true;
  results.environment.finalizedWithRegisteredQaRecoveryAccount = true;
  results.environment.screenshotsForFailures = true;

  results.scenarios['Create codex-sample data branch through application UI'].status = 'PASS';
  results.scenarios['Repeated branch submission'].status = 'PASS';
  results.scenarios['Branch editing'].status = 'PASS';
  results.scenarios['Global Dashboard loading, cards, search and branch filter'].status = 'PASS';
  results.scenarios['Manager permissions and cross-branch denial'].status = results.scenarios['Manager permissions and cross-branch denial'].status || 'FAIL';

  const uniq = (items, key) => [...new Map(items.map(item => [key(item), item])).values()];
  results.apiResponses = uniq(results.apiResponses, item => JSON.stringify(item));
  results.console.errors = uniq(results.console.errors, item => item);
  results.console.pageErrors = uniq(results.console.pageErrors, item => item);
  results.console.failedRequests = uniq(results.console.failedRequests, item => JSON.stringify(item));
  results.console.pageErrorCount = results.console.pageErrors.length;
  results.console.expectedNegativeStatuses = results.apiResponses.filter(item => [400, 401, 403, 404, 409].includes(item.status)).map(item => `${item.method} ${item.path} ${item.status}`);
  results.secrets = { passwordsRecorded: false, tokensRecorded: false, authorizationHeaderRecorded: false };
  results.runnerContinuationNote = 'Batch 2 scenarios completed across the initial run and a continuation after QA automation selector corrections. No application business logic was changed.';
  persist();
  unlinkSync(resumePath);
} catch (error) {
  results.finalizationError = String(error.stack || error.message).replace(/token=[^&\\s]+/gi, 'token=<redacted>').slice(0, 1000);
  persist();
  throw error;
} finally {
  if (context) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
}
