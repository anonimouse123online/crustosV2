import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('C:\\Users\\Kurt Paul\\AppData\\Local\\Temp\\crustos-v2-qa-tools\\node_modules\\playwright-core');
const root = process.cwd();
const frontend = 'http://127.0.0.1:5173';
const apiBase = 'http://127.0.0.1:5001/api';
const databaseUrl = 'postgresql://postgres@127.0.0.1:5433/crustos_v2?schema=public';
const pgData = 'C:\\Users\\KURTPA~1\\AppData\\Local\\Temp\\crustosv2-b1-utf8-20261112-230846-data';
const b1Admin = {
  id: 'cmwdp2ch40000vrl4bm66vo35',
  username: 'codex_sample_data_super_admin_20261112_2315',
  fullName: 'codex-sample data Super Admin',
};
const suffix = `20261113_${new Date().toISOString().slice(11, 16).replace(':', '')}_${randomBytes(2).toString('hex')}`;
const registryPath = resolve(root, 'QA_TEST_DATA_REGISTRY.json');
const resultsPath = resolve(root, 'QA_EVIDENCE/batch2-playwright-results.json');
const resumePath = resolve(tmpdir(), 'crustosv2-b2-qa-resume.json');
let previousResults = null;
try { previousResults = JSON.parse(readFileSync(resultsPath, 'utf8')); } catch { /* first run */ }
let resumeSecret = null;
try { resumeSecret = JSON.parse(readFileSync(resumePath, 'utf8')); } catch { /* no interrupted QA run */ }
const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
const validResume = resumeSecret?.database === 'crustos_v2' && resumeSecret?.port === 5433 &&
  registry.accounts_created.some(item => item.id === resumeSecret.adminId && item.username === resumeSecret.username);
registry.batch = 2;
registry.run_date = '2026-11-13';
registry.environment = {
  ...registry.environment,
  cluster_system_identifier: '7707302179892393896',
  database: 'crustos_v2',
  host: '127.0.0.1',
  port: 5433,
  encoding: 'UTF8',
  backend_port: 5001,
  frontend_port: 5173,
  backend_database_port_verified: 5433,
  live_backend_started: true,
  live_frontend_started: true,
  cluster_restarted_for_batch_2: true,
  original_database_modified: false,
};
registry.branches_created ??= [];
registry.accounts_created ??= [];
registry.identifiers_used_without_account_creation ??= [];
registry.credentials_or_tokens_recorded = false;
registry.cleanup_performed = false;

const results = {
  date: '2026-11-13',
  browser: { automation: 'Playwright Core', browserType: 'chromium', executable: 'Microsoft Edge Chromium', headless: true, workers: 1, contexts: 1 },
  environment: { database: 'crustos_v2', host: '127.0.0.1', port: 5433, encoding: 'UTF8', clusterSystemIdentifier: '7707302179892393896', backendPort: 5001, frontendPort: 5173 },
  scenarios: previousResults?.scenarios ?? {},
  apiResponses: previousResults?.apiResponses ?? [],
  console: { pageErrors: previousResults?.console?.pageErrors ?? [], errors: previousResults?.console?.errors ?? [], failedRequests: previousResults?.console?.failedRequests ?? [] },
  database: {},
  secrets: { passwordsRecorded: false, tokensRecorded: false, authorizationHeaderRecorded: false },
};

const persist = () => {
  writeFileSync(registryPath, `${JSON.stringify(registry, null, 2)}\n`, 'utf8');
  writeFileSync(resultsPath, `${JSON.stringify(results, null, 2)}\n`, 'utf8');
};

function safeApiResult(result) {
  const error = result?.json?.error;
  return {
    status: result?.status ?? null,
    code: error?.code ?? result?.json?.code ?? null,
    message: error?.message ?? result?.json?.message ?? null,
  };
}

const branchIdOf = value => value?.branchId ?? value?.branch_id ?? null;
const fullNameOf = value => value?.fullName ?? value?.full_name ?? null;

function addApiEvidence(method, path, result, caseName) {
  results.apiResponses.push({ method, path, status: result.status, case: caseName, ...safeApiResult(result) });
}

async function screenshotFailure(name) {
  if (!page) return null;
  const path = `QA_EVIDENCE/batch2-failure-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
  try { await page.screenshot({ path: resolve(root, path), fullPage: true, timeout: 8000 }); return path; }
  catch { return null; }
}

async function record(name, status, details = {}, failed = false) {
  const screenshot = failed ? await screenshotFailure(name) : null;
  results.scenarios[name] = { ...details, status, ...(screenshot ? { screenshot } : {}) };
  persist();
}

function psql(query) {
  const command = spawnSync('C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe', [
    '-X', '-h', '127.0.0.1', '-p', '5433', '-U', 'postgres', '-d', 'crustos_v2', '-v', 'ON_ERROR_STOP=1', '-Atc', query,
  ], { encoding: 'utf8', timeout: 15000, windowsHide: true });
  if (command.error || command.status !== 0) throw new Error(`Isolated PostgreSQL read failed (${command.error?.code || command.status})`);
  return command.stdout.trim();
}

function makePassword() {
  return `${randomBytes(28).toString('base64url')}Q7!`;
}

function runSetupAdmin(username, fullName, password) {
  return new Promise((resolveSetup, rejectSetup) => {
    const child = spawn(process.execPath, ['src/scripts/setup-admin.js'], {
      cwd: resolve(root, 'backend'), env: { ...process.env, DATABASE_URL: databaseUrl },
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const prompts = [
      ['Admin username: ', username],
      ['Admin full name: ', fullName],
      ['Admin password (minimum 12 characters): ', password],
    ];
    let promptIndex = 0;
    const feedNextPrompt = () => {
      while (promptIndex < prompts.length && stdout.includes(prompts[promptIndex][0])) {
        const [, value] = prompts[promptIndex++];
        if (promptIndex === prompts.length) child.stdin.end(`${value}\n`);
        else child.stdin.write(`${value}\n`);
      }
    };
    const timer = setTimeout(() => { child.kill(); rejectSetup(new Error('Supported setup-admin command timed out.')); }, 25000);
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; feedNextPrompt(); });
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    child.once('error', error => { clearTimeout(timer); rejectSetup(new Error(`Supported setup-admin command could not start (${error.code || 'unknown'}).`)); });
    child.once('close', status => { clearTimeout(timer); resolveSetup({ status, stdout, stderr }); });
  });
}

let browser;
let context;
let page;
const passwords = {};
const identifiers = {};
const apiPathsSeen = [];
const browserApiResponses = [];

async function api(method, path, body, branchContext) {
  const result = await page.evaluate(async ({ apiBase, path, method, body, branchContext }) => {
    const token = localStorage.getItem('crustos_access_token');
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (branchContext) headers['X-Branch-Context'] = branchContext;
    const response = await fetch(`${apiBase}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* Keep only a short non-JSON response below. */ }
    return { status: response.status, json, nonJson: json ? null : text.slice(0, 160) };
  }, { apiBase, path, method, body, branchContext });
  apiPathsSeen.push({ method, path, status: result.status });
  return result;
}

async function waitForApi(path, method) {
  const startAt = browserApiResponses.length;
  try { return await page.waitForResponse(response => {
    try { return new URL(response.url()).pathname === `/api${path}` && response.request().method() === method; }
    catch { return false; }
  }, { timeout: 20000 }); }
  catch (error) {
    const fallback = browserApiResponses.slice(startAt).reverse().find(response => {
      try { return new URL(response.url()).pathname === `/api${path}` && response.request().method() === method; }
      catch { return false; }
    });
    if (fallback) return fallback;
    throw error;
  }
}

async function loginUi(username, password, role) {
  await page.goto(frontend, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  const responsePromise = waitForApi('/auth/login', 'POST');
  await page.getByRole('button', { name: /Sign In/ }).click();
  const response = await responsePromise;
  const status = response.status();
  const me = status === 200 ? await api('GET', '/auth/me') : null;
  if (status === 200) {
    await page.waitForFunction(() => Boolean(localStorage.getItem('crustos_access_token')), null, { timeout: 10000 });
    if (role) await page.getByText(role, { exact: true }).first().waitFor({ state: 'visible', timeout: 12000 });
  }
  return { status, me: me?.json?.user ?? null, message: status === 401 ? await page.locator('form').innerText() : null };
}

async function signOut() {
  const responsePromise = waitForApi('/auth/logout', 'POST');
  await page.locator('button[title="Sign out"]').click();
  const response = await responsePromise;
  await page.locator('#username').waitFor({ state: 'visible', timeout: 10000 });
  const tokenPresent = await page.evaluate(() => Boolean(localStorage.getItem('crustos_access_token')));
  return { status: response.status(), tokenPresent };
}

async function apiMe() {
  const response = await api('GET', '/auth/me');
  return { status: response.status, user: response.json?.user ?? null };
}

function addAccount(user, createdVia) {
  const entry = {
    id: user.id,
    display_name: user.full_name ?? user.fullName,
    username: user.username,
    email: user.email ?? null,
    role: user.role,
    status: user.status,
    branch_id: user.branch_id ?? user.branchId ?? null,
    created_via: createdVia,
  };
  const existing = registry.accounts_created.findIndex(item => item.id === entry.id);
  if (existing >= 0) registry.accounts_created[existing] = entry;
  else registry.accounts_created.push(entry);
  return entry;
}

function addBranch(branch, createdVia, purpose) {
  const entry = { id: branch.id, name: branch.name, code: branch.code, status: branch.status, created_via: createdVia, purpose };
  const existing = registry.branches_created.findIndex(item => item.id === branch.id);
  if (existing >= 0) registry.branches_created[existing] = entry;
  else registry.branches_created.push(entry);
  registry.environment.branch_count = registry.branches_created.length;
  registry.branch_created = registry.branches_created.some(item => item.name === 'codex-sample data');
  return entry;
}

async function listBranches() {
  const result = await api('GET', '/branches');
  return result.status === 200 && Array.isArray(result.json) ? result.json : [];
}

async function listStaff() {
  const result = await api('GET', '/staff');
  return result.status === 200 && Array.isArray(result.json) ? result.json : [];
}

async function fillBranchDialog(branch) {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Branch Name' }).fill(branch.name);
  await dialog.getByRole('textbox', { name: 'Branch Code' }).fill(branch.code);
  await dialog.getByRole('textbox', { name: 'Manager Name' }).fill(branch.managerName || '');
  await dialog.getByRole('textbox', { name: 'Contact Number' }).fill(branch.contactNumber || '');
  await dialog.getByRole('textbox', { name: 'Address' }).fill(branch.address || '');
}

async function createBranchUi(branch, repeatSubmit = false) {
  await page.getByRole('button', { name: 'Add Branch' }).click();
  await fillBranchDialog(branch);
  const responsePromise = waitForApi('/branches', 'POST');
  const saveButton = page.getByRole('button', { name: 'Save Branch' });
  if (repeatSubmit) {
    await saveButton.click();
    try { await saveButton.dispatchEvent('click'); } catch { /* The dialog may close after the first successful save. */ }
  } else {
    await saveButton.click();
  }
  const response = await responsePromise;
  let json = null;
  try { json = await response.json(); } catch { /* no body */ }
  if (response.status() === 201) await page.getByText(branch.name, { exact: true }).first().waitFor({ state: 'visible', timeout: 12000 });
  return { status: response.status(), json, branch: json?.name ? json : null };
}

function branchCard(name) {
  const heading = page.getByText(name, { exact: true }).first();
  return heading.locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]');
}

async function chooseOption(dialog, index, label) {
  await dialog.locator('[role="combobox"]').nth(index).click();
  await page.getByRole('option', { name: label, exact: true }).click();
}

async function openUsers() {
  await page.goto(`${frontend}/settings`, { waitUntil: 'domcontentloaded' });
  await page.getByText('Staff Accounts', { exact: true }).waitFor({ state: 'visible', timeout: 12000 });
}

async function createStaffUi({ fullName, username, email, role, branchName, password, owner = false }) {
  await page.getByRole('button', { name: 'Add Staff' }).click();
  const dialog = page.getByRole('dialog');
  const inputs = dialog.locator('input');
  await inputs.nth(0).fill(fullName);
  await inputs.nth(1).fill(username);
  const passwordInputs = dialog.locator('input[type="password"]');
  if (await passwordInputs.count()) await passwordInputs.nth(0).fill(password);
  if (await passwordInputs.count() > 1) await passwordInputs.nth(1).fill(password);
  const emailInput = dialog.locator('input[type="email"]');
  if (await emailInput.count()) await emailInput.fill(email);
  if (!owner) {
    const roleLabel = role === 'production_staff' ? 'Production Staff' : role === 'manager' ? 'Branch Manager' : 'Cashier';
    await chooseOption(dialog, 0, roleLabel);
    await chooseOption(dialog, 1, branchName);
    await chooseOption(dialog, 2, 'Active');
  } else {
    const roleLabel = role === 'production_staff' ? 'Production Staff' : 'Cashier';
    await chooseOption(dialog, 0, roleLabel);
  }
  const responsePromise = waitForApi('/staff', 'POST');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  const response = await responsePromise;
  let json = null;
  try { json = await response.json(); } catch { /* no body */ }
  return { status: response.status(), json };
}

async function assignOwnerUi(branchName, data) {
  const card = branchCard(branchName);
  await card.getByRole('button', { name: 'Manage owner' }).click();
  const dialog = page.getByRole('dialog');
  const inputs = dialog.locator('input');
  await inputs.nth(0).fill(data.fullName);
  await inputs.nth(1).fill(data.username);
  await inputs.nth(2).fill(data.email);
  await inputs.nth(3).fill(data.password);
  await inputs.nth(4).fill(data.password);
  const responsePromise = waitForApi(`/branches/${data.branchId}/owner`, 'POST');
  await dialog.getByRole('button', { name: 'Create and Assign Owner' }).click();
  const response = await responsePromise;
  let json = null;
  try { json = await response.json(); } catch { /* no body */ }
  return { status: response.status(), json };
}

async function editStaffUi(username, { fullName, status }) {
  const row = page.getByRole('row').filter({ hasText: username }).first();
  const buttons = row.getByRole('button');
  const resetPasswordButtonCount = await row.getByRole('button', { name: 'Reset password' }).count();
  await buttons.nth(resetPasswordButtonCount ? 1 : 0).click();
  const dialog = page.getByRole('dialog');
  const nameInput = dialog.locator('input').nth(0);
  if (fullName) await nameInput.fill(fullName);
  if (status) await chooseOption(dialog, 2, status === 'active' ? 'Active' : 'Inactive');
  const responsePromise = page.waitForResponse(response => {
    try { return new URL(response.url()).pathname.startsWith('/api/staff/') && response.request().method() === 'PATCH'; }
    catch { return false; }
  }, { timeout: 20000 });
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  const response = await responsePromise;
  let json = null;
  try { json = await response.json(); } catch { /* no body */ }
  return { status: response.status(), json };
}

async function main() {
  const identity = psql(`SELECT current_database() || '|' || pg_encoding_to_char(encoding) || '|' || inet_server_addr() || '|' || inet_server_port() FROM pg_database WHERE datname=current_database(); SELECT id || '|' || username || '|' || role || '|' || status || '|' || COALESCE(branch_id,'') FROM staff_users WHERE id='${b1Admin.id}';`);
  if (!identity.includes('crustos_v2|UTF8|127.0.0.1') || !identity.includes('|5433') || !identity.includes(`${b1Admin.id}|${b1Admin.username}|admin|active|`)) throw new Error('Verified QA database identity or registered administrator changed; refusing writes.');
  results.environment.preWriteIdentityVerified = true;
  results.environment.batch1AdminIdVerified = b1Admin.id;
  persist();

  let bootstrapUsername;
  const bootstrapName = 'codex-sample data Recovery Admin';
  if (validResume) {
    bootstrapUsername = resumeSecret.username;
    identifiers.bootstrapAdminId = resumeSecret.adminId;
    passwords.bootstrap = resumeSecret.password;
    results.environment.reusedRecoveryAdminAfterInterruptedRun = true;
  } else {
    bootstrapUsername = `codex_sample_data_recovery_admin_${suffix}`;
    passwords.bootstrap = makePassword();
    const setup = await runSetupAdmin(bootstrapUsername, bootstrapName, passwords.bootstrap);
    if (setup.status !== 0) {
      const diagnostic = `${setup.stderr}\n${setup.stdout}`.replace(/postgresql:\/\/[^\s]+/gi, 'postgresql://<redacted>').trim().slice(0, 300);
      throw new Error(`Supported QA admin setup command failed (${setup.status}): ${diagnostic || 'no CLI output'}`);
    }
    const bootstrapMatch = setup.stdout.match(/Created administrator\s+\S+\s+\(([^)]+)\)/);
    if (!bootstrapMatch) throw new Error('Supported setup-admin command did not return a QA administrator ID.');
    identifiers.bootstrapAdminId = bootstrapMatch[1];
    addAccount({ id: identifiers.bootstrapAdminId, full_name: bootstrapName, username: bootstrapUsername, role: 'admin', status: 'active', branch_id: null, email: null }, 'backend/src/scripts/setup-admin.js (temporary recovery account)');
    resumeSecret = { database: 'crustos_v2', port: 5433, adminId: identifiers.bootstrapAdminId, username: bootstrapUsername, password: passwords.bootstrap };
    writeFileSync(resumePath, JSON.stringify(resumeSecret), { encoding: 'utf8', mode: 0o600 });
  }
  results.environment.bootstrapAdminUsedForQaAccountRecovery = true;
  persist();

  browser = await chromium.launch({
    headless: true,
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    args: ['--disable-gpu', '--host-resolver-rules=MAP localhost 127.0.0.1'],
  });
  context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('response', response => {
    try {
      const url = new URL(response.url());
      if (url.pathname.startsWith('/api/')) {
        browserApiResponses.push(response);
        const entry = { method: response.request().method(), path: url.pathname, status: response.status() };
        if (!apiPathsSeen.some(item => item.method === entry.method && item.path === entry.path && item.status === entry.status)) results.apiResponses.push(entry);
      }
    } catch { /* ignore non-URL responses */ }
  });
  page.on('pageerror', error => results.console.pageErrors.push(String(error.message).slice(0, 500)));
  page.on('console', message => {
    if (message.type() === 'error') results.console.errors.push(message.text().replace(/token=[^&\s]+/gi, 'token=<redacted>').slice(0, 500));
  });
  page.on('requestfailed', request => {
    const url = new URL(request.url());
    results.console.failedRequests.push({ method: request.method(), path: url.pathname, error: request.failure()?.errorText ?? null });
  });

  const bootstrapLogin = await loginUi(bootstrapUsername, passwords.bootstrap, 'Super Administrator');
  await record('QA recovery administrator login', bootstrapLogin.status === 200 && bootstrapLogin.me?.role === 'admin' ? 'PASS' : 'FAIL', {
    statusCode: bootstrapLogin.status,
    role: bootstrapLogin.me?.role ?? null,
    branchId: branchIdOf(bootstrapLogin.me),
  }, bootstrapLogin.status !== 200);

  if (bootstrapLogin.status === 200) {
    const reset = await api('POST', `/staff/${b1Admin.id}/password-reset`, {});
    addApiEvidence('POST', `/staff/${b1Admin.id}/password-reset`, reset, 'reset only the registered Batch 1 QA administrator through supported password recovery');
    if (reset.status === 200 && reset.json?.activationUrl) {
      passwords.batch1Admin = makePassword();
      await page.goto(reset.json.activationUrl, { waitUntil: 'domcontentloaded' });
      await page.getByLabel('New password').fill(passwords.batch1Admin);
      await page.getByLabel('Confirm password').fill(passwords.batch1Admin);
      const activateResponsePromise = waitForApi('/auth/activate', 'POST');
      await page.getByRole('button', { name: 'Set password and activate' }).click();
      const activationResponse = await activateResponsePromise;
      const activationStatus = activationResponse.status();
      await page.getByRole('status').waitFor({ state: 'visible', timeout: 10000 });
      await record('Batch 1 administrator password recovery', activationStatus === 200 ? 'PASS' : 'FAIL', {
        resetRequest: safeApiResult(reset), activationStatus,
        supportedRoute: 'POST /api/staff/:id/password-reset then POST /api/auth/activate',
        targetId: b1Admin.id,
      }, activationStatus !== 200);
      await page.waitForTimeout(1500);
      await signOut();
      const adminLogin = await loginUi(b1Admin.username, passwords.batch1Admin, 'Super Administrator');
      const adminUser = adminLogin.me;
      identifiers.adminUser = adminUser;
      await record('Batch 1 Super Administrator login after recovery', adminLogin.status === 200 && adminUser?.id === b1Admin.id ? 'PASS' : 'FAIL', {
        statusCode: adminLogin.status, role: adminUser?.role ?? null, accountId: adminUser?.id ?? null,
        operationalBranchId: adminUser?.operationalBranchId ?? null,
      }, adminLogin.status !== 200 || adminUser?.id !== b1Admin.id);
      if (adminLogin.status !== 200) throw new Error('Could not sign in as the preserved Batch 1 QA administrator.');

      await page.reload({ waitUntil: 'domcontentloaded' });
      const meAfterRefresh = await apiMe();
      await record('Super Administrator session persists after refresh', meAfterRefresh.status === 200 && meAfterRefresh.user?.id === b1Admin.id ? 'PASS' : 'FAIL', {
        authMeStatus: meAfterRefresh.status, sameAccount: meAfterRefresh.user?.id === b1Admin.id,
      }, meAfterRefresh.status !== 200 || meAfterRefresh.user?.id !== b1Admin.id);

      const unassignedMessage = 'This account has no valid operational bakery assignment. Ask an administrator to configure the account.';
      await page.getByText(unassignedMessage, { exact: true }).waitFor({ state: 'visible', timeout: 10000 });
      await record('Super Administrator default dashboard assignment warning', 'PASS', { message: unassignedMessage, assignedBranchId: null });

      await page.getByRole('link', { name: 'Branches', exact: true }).click();
      await page.getByRole('heading', { name: 'Branches', exact: true }).waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'Add Branch' }).click();
      const emptyBranchSaveDisabled = await page.getByRole('button', { name: 'Save Branch' }).isDisabled();
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await record('Branch form required fields', emptyBranchSaveDisabled ? 'PASS' : 'FAIL', { emptyFormSaveDisabled: emptyBranchSaveDisabled }, !emptyBranchSaveDisabled);

      let branchA = (await listBranches()).find(item => item.name === 'codex-sample data') ?? null;
      if (!branchA) {
        const created = await createBranchUi({
          name: 'codex-sample data', code: `CDX${suffix.replaceAll('_', '').toUpperCase()}A`,
          managerName: 'codex-sample data Manager', contactNumber: '+63 32 555 0111', address: 'QA Test Address A, Cebu City',
        });
        addApiEvidence('POST', '/branches', { status: created.status, json: created.json }, 'create required Batch 2 branch through Branches interface');
        branchA = created.branch;
        if (branchA) {
          addBranch(branchA, 'Branches UI', 'required Batch 2 branch');
          await record('Create codex-sample data branch through application UI', created.status === 201 ? 'PASS' : 'FAIL', {
            statusCode: created.status, branchId: branchA.id, code: branchA.code, statusDisplay: branchA.status,
          }, created.status !== 201);
        } else {
          await record('Create codex-sample data branch through application UI', 'FAIL', { statusCode: created.status, error: safeApiResult({ status: created.status, json: created.json }) }, true);
        }
      } else {
        addBranch(branchA, 'existing registered Batch 2 branch', 'reused after an earlier partial run');
        const earlierCreate = previousResults?.scenarios?.['Create codex-sample data branch through application UI'];
        const earlierCreateResponse = previousResults?.apiResponses?.some(item => item.method === 'POST' && item.path === '/branches' && item.status === 201 && item.case === 'create required Batch 2 branch through Branches interface');
        const earlierCreatePassed = earlierCreate?.status === 'PASS' || earlierCreateResponse;
        await record('Create codex-sample data branch through application UI', earlierCreatePassed ? 'PASS' : 'BLOCKED', {
          ...(earlierCreatePassed ? { createdInEarlierRun: true, reusedRegisteredBranch: true } : { reason: 'A same-name branch already existed; reused it to avoid duplicate writes.' }),
          branchId: branchA.id, code: branchA.code,
        });
      }
      if (!branchA) throw new Error('Required branch was not created; dependent branch tests are blocked.');

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByText('codex-sample data', { exact: true }).first().waitFor({ state: 'visible', timeout: 12000 });
      const branchAfterRefresh = (await listBranches()).find(item => item.id === branchA.id);
      await record('Branch list persistence after refresh', branchAfterRefresh?.name === 'codex-sample data' ? 'PASS' : 'FAIL', {
        branchId: branchA.id, persistedName: branchAfterRefresh?.name ?? null, persistedStatus: branchAfterRefresh?.status ?? null,
      }, !branchAfterRefresh);

      await page.getByPlaceholder('Search branches').fill(branchA.code);
      const codeSearchVisible = await page.getByText('codex-sample data', { exact: true }).first().isVisible();
      await page.getByPlaceholder('Search branches').fill('no-such-qa-branch-needle');
      const searchEmpty = await page.getByText(/No branches yet\. Add your first branch to get started\./).isVisible();
      await page.getByPlaceholder('Search branches').fill('');
      const statusSelect = page.locator('select').first();
      await statusSelect.selectOption('active');
      const activeCountVisible = await page.getByText('codex-sample data', { exact: true }).first().isVisible();
      await statusSelect.selectOption('inactive');
      const inactiveFilterEmpty = await page.getByText(/No branches yet\. Add your first branch to get started\./).isVisible();
      await statusSelect.selectOption('all');
      const emptyMessageMismatch = searchEmpty || inactiveFilterEmpty;
      await record('Branch search, status filter and status display', codeSearchVisible && activeCountVisible && inactiveFilterEmpty && branchAfterRefresh?.status === 'active' ? 'PASS' : 'FAIL', {
        codeSearchFoundBranch: codeSearchVisible, activeFilterFoundBranch: activeCountVisible,
        inactiveFilterShowsEmptyState: inactiveFilterEmpty, statusBadgeValue: branchAfterRefresh?.status ?? null,
        emptyStateText: searchEmpty || inactiveFilterEmpty ? 'No branches yet. Add your first branch to get started.' : null,
      }, !(codeSearchVisible && activeCountVisible && inactiveFilterEmpty && branchAfterRefresh?.status === 'active'));
      if (emptyMessageMismatch) await record('Filtered branch empty-state copy', 'FAIL', {
        condition: 'A search/status filter has no matches while branches exist.',
        exactText: 'No branches yet. Add your first branch to get started.',
      }, true);

      await page.getByPlaceholder('Search branches').fill('');
      await page.getByRole('button', { name: 'Add Branch' }).click();
      await fillBranchDialog({ name: 'codex-sample data', code: `CDXDUPNAME${suffix}`, managerName: '', contactNumber: '', address: '' });
      const duplicateNameResponsePromise = waitForApi('/branches', 'POST');
      await page.getByRole('button', { name: 'Save Branch' }).click();
      const duplicateNameResponse = await duplicateNameResponsePromise;
      let duplicateNameJson = null;
      try { duplicateNameJson = await duplicateNameResponse.json(); } catch { /* no body */ }
      registry.identifiers_used_without_account_creation.push({ purpose: 'duplicate branch name validation', display_name: 'codex-sample data', code: `CDXDUPNAME${suffix}`, account_created: false, result: `HTTP ${duplicateNameResponse.status()}` });
      addApiEvidence('POST', '/branches', { status: duplicateNameResponse.status(), json: duplicateNameJson }, 'duplicate branch name');
      const duplicateNameOk = duplicateNameResponse.status() === 409 && duplicateNameJson?.error?.code === 'BRANCH_NAME_TAKEN';
      await record('Duplicate branch name validation', duplicateNameOk ? 'PASS' : 'FAIL', {
        statusCode: duplicateNameResponse.status(), errorCode: duplicateNameJson?.error?.code ?? null,
        errorMessage: duplicateNameJson?.error?.message ?? null,
      }, !duplicateNameOk);
      await page.getByRole('button', { name: 'Cancel', exact: true }).click().catch(() => {});

      await page.getByRole('button', { name: 'Add Branch' }).click();
      await fillBranchDialog({ name: `codex-sample data duplicate code ${suffix}`, code: branchA.code, managerName: '', contactNumber: '', address: '' });
      const duplicateCodeResponsePromise = waitForApi('/branches', 'POST');
      await page.getByRole('button', { name: 'Save Branch' }).click();
      const duplicateCodeResponse = await duplicateCodeResponsePromise;
      let duplicateCodeJson = null;
      try { duplicateCodeJson = await duplicateCodeResponse.json(); } catch { /* no body */ }
      registry.identifiers_used_without_account_creation.push({ purpose: 'duplicate branch code validation', display_name: `codex-sample data duplicate code ${suffix}`, code: branchA.code, account_created: false, result: `HTTP ${duplicateCodeResponse.status()}` });
      addApiEvidence('POST', '/branches', { status: duplicateCodeResponse.status(), json: duplicateCodeJson }, 'duplicate branch code');
      const duplicateCodeOk = duplicateCodeResponse.status() === 409;
      await record('Duplicate branch code validation', duplicateCodeOk ? 'PASS' : 'FAIL', {
        statusCode: duplicateCodeResponse.status(), errorCode: duplicateCodeJson?.error?.code ?? null,
        errorMessage: duplicateCodeJson?.error?.message ?? null,
      }, !duplicateCodeOk);
      await page.getByRole('button', { name: 'Cancel', exact: true }).click().catch(() => {});

      const earlierRepeatEntry = registry.branches_created.find(item => item.purpose === 'duplicate-submit safety');
      const earlierRepeatRecord = earlierRepeatEntry ? (await listBranches()).find(item => item.id === earlierRepeatEntry.id) : null;
      if (previousResults?.scenarios?.['Repeated branch submission']?.status === 'PASS' && earlierRepeatRecord) {
        await record('Repeated branch submission', 'PASS', {
          firstResponseStatus: previousResults.scenarios['Repeated branch submission'].firstResponseStatus,
          matchingRows: 1, reusedEarlierVerifiedProbe: true,
          branchId: earlierRepeatRecord.id,
        });
      } else {
        const repeatBranch = { name: `codex-sample data repeat ${suffix}`, code: `CDXREPEAT${suffix.replaceAll('_', '').toUpperCase()}`, managerName: '', contactNumber: '', address: 'QA duplicate-submit probe' };
        const repeatResult = await createBranchUi(repeatBranch, true);
        const branchRowsAfterRepeat = await listBranches();
        const repeatedNameCount = branchRowsAfterRepeat.filter(item => item.name === repeatBranch.name).length;
        if (repeatResult.branch) addBranch(repeatResult.branch, 'Branches UI (rapid repeated-submit probe)', 'duplicate-submit safety');
        await record('Repeated branch submission', repeatResult.status === 201 && repeatedNameCount === 1 ? 'PASS' : 'FAIL', {
          firstResponseStatus: repeatResult.status, matchingRows: repeatedNameCount,
          totalBranchRecords: branchRowsAfterRepeat.length,
        }, repeatResult.status !== 201 || repeatedNameCount !== 1);
      }

      const secondaryName = 'codex-sample data isolation';
      let branchB = (await listBranches()).find(item => item.name === secondaryName) ?? null;
      if (!branchB) {
        const created = await createBranchUi({
          name: secondaryName, code: `CDX${suffix.replaceAll('_', '').toUpperCase()}B`,
          managerName: 'codex-sample data Test Manager B', contactNumber: '+63 32 555 0222', address: 'QA Test Address B, Cebu City',
        });
        addApiEvidence('POST', '/branches', { status: created.status, json: created.json }, 'create isolated second branch for access-control testing');
        branchB = created.branch;
        if (branchB) addBranch(branchB, 'Branches UI', 'second isolated branch for branch-access testing');
        await record('Create second QA branch for isolation matrix', created.status === 201 ? 'PASS' : 'FAIL', {
          statusCode: created.status, branchId: branchB?.id ?? null, code: branchB?.code ?? null,
        }, created.status !== 201);
      }
      if (!branchB) throw new Error('Second test branch was not created; isolation tests are blocked.');

      await page.getByPlaceholder('Search branches').fill('');
      const cardA = branchCard(branchA.name);
      const priorBranchEdit = previousResults?.apiResponses?.some(item => item.method === 'PATCH' && item.path === `/api/branches/${branchA.id}` && item.status === 200);
      if (branchA.address === 'QA Test Address A Updated, Cebu City' && priorBranchEdit) {
        await record('Branch editing', 'PASS', {
          statusCode: 200, branchId: branchA.id, persistedAddress: branchA.address,
          matchingBranchRows: 1, verifiedAndReusedFromEarlierRun: true,
        });
      } else {
        await cardA.getByRole('button', { name: 'Edit branch' }).click();
        const editedAddress = `QA Test Address A Updated ${suffix}, Cebu City`;
        await page.getByRole('textbox', { name: 'Address' }).fill(editedAddress);
        const editBranchPromise = waitForApi(`/branches/${branchA.id}`, 'PATCH');
        const saveEdit = page.getByRole('button', { name: 'Save Branch' });
        await saveEdit.click();
        const editBranchResponse = await editBranchPromise;
        const editBranchJson = await editBranchResponse.json().catch(() => null);
        branchA = editBranchJson?.id ? editBranchJson : (await listBranches()).find(item => item.id === branchA.id);
        const addressPersisted = branchA?.address === editedAddress;
        await record('Branch editing', editBranchResponse.status() === 200 && addressPersisted ? 'PASS' : 'FAIL', {
          statusCode: editBranchResponse.status(), branchId: branchA?.id ?? null,
          persistedAddress: branchA?.address ?? null, matchingBranchRows: (await listBranches()).filter(item => item.id === branchA.id).length,
        }, editBranchResponse.status() !== 200 || !addressPersisted);
      }

      await page.reload({ waitUntil: 'domcontentloaded' });
      await branchCard(secondaryName).waitFor({ state: 'visible', timeout: 12000 });
      const searchBranches = page.getByPlaceholder('Search branches');
      await searchBranches.fill(branchB.code);
      const onlyBSearch = await page.getByText(secondaryName, { exact: true }).first().isVisible();
      const mainHiddenBySearch = !(await page.getByText(branchA.name, { exact: true }).first().isVisible().catch(() => false));
      await searchBranches.fill('');
      const activeFilterCount = await page.locator('select').first().locator('option').count();
      await branchCard(branchA.name).getByRole('link', { name: 'View Dashboard' }).click();
      await page.getByRole('heading', { name: 'Branch Dashboard', exact: true }).waitFor({ state: 'visible', timeout: 20000 });
      const readOnlyBanner = await page.getByText(/Read-only branch oversight\. Operational actions remain scoped to your assigned bakery\./).isVisible();
      const branchDashboardApi = await api('GET', `/branches/${branchA.id}/dashboard`);
      addApiEvidence('GET', `/branches/${branchA.id}/dashboard`, branchDashboardApi, 'Super Administrator read-only Branches oversight');
      await page.getByRole('link', { name: 'All branches' }).click();
      await page.getByRole('heading', { name: 'Branches', exact: true }).waitFor({ state: 'visible' });
      await page.goBack();
      await page.waitForTimeout(300);
      await record('Branch dashboard navigation and back button', branchDashboardApi.status === 200 && readOnlyBanner && onlyBSearch && mainHiddenBySearch ? 'PASS' : 'FAIL', {
        branchDashboardStatus: branchDashboardApi.status, readOnlyBanner, branchSearchOnlySecondary: onlyBSearch,
        mainBranchExcludedBySearch: mainHiddenBySearch, statusFilterOptions: activeFilterCount,
      }, branchDashboardApi.status !== 200 || !readOnlyBanner || !onlyBSearch || !mainHiddenBySearch);

      const globalLoadingRoute = async route => { await new Promise(resolveDelay => setTimeout(resolveDelay, 800)); await route.continue(); };
      await page.route('**/api/dashboard/global', globalLoadingRoute);
      await page.getByRole('link', { name: 'Global Dashboard', exact: true }).click();
      const loadingShown = await page.getByText(/Loading branch monitoring/).isVisible().catch(() => false);
      await page.getByRole('heading', { name: 'Executive Dashboard', exact: true }).waitFor({ state: 'visible', timeout: 20000 });
      await page.unroute('**/api/dashboard/global', globalLoadingRoute);
      const global = await api('GET', '/dashboard/global');
      addApiEvidence('GET', '/dashboard/global', global, 'Super Administrator Global Dashboard');
      const dashboardBranches = global.json?.branches ?? [];
      const globalHasBranches = dashboardBranches.some(item => item.id === branchA.id) && dashboardBranches.some(item => item.id === branchB.id);
      const dashboardSearch = page.getByRole('textbox', { name: 'Search branches' });
      await dashboardSearch.fill(branchB.code);
      const globalSearchFound = await page.getByRole('heading', { name: secondaryName, exact: true }).isVisible();
      const filterDashboard = page.getByLabel('Filter dashboard by branch');
      const selectedDashboardResponsePromise = page.waitForResponse(response => {
        try { return new URL(response.url()).pathname === `/api/branches/${branchB.id}/dashboard` && response.request().method() === 'GET' && response.status() === 200; }
        catch { return false; }
      }, { timeout: 20000 });
      await filterDashboard.selectOption(branchB.id);
      const selectedDashboardResponse = await selectedDashboardResponsePromise;
      const selectedBranchOverviewText = await page.getByRole('main').last().innerText();
      const selectedBranchVisibleInOverview = selectedBranchOverviewText.includes(secondaryName);
      const branchFilterSelected = await filterDashboard.inputValue() === branchB.id && selectedDashboardResponse.status() === 200 && selectedBranchVisibleInOverview;
      const selectedBranchMetric = await page.getByText('Branches', { exact: true }).first().locator('..').innerText().catch(() => '');
      await filterDashboard.selectOption('all');
      await dashboardSearch.fill('no-matching-global-branch');
      const globalEmptyState = await page.getByText('No matching branches.', { exact: true }).isVisible();
      await dashboardSearch.fill('');
      await record('Global Dashboard loading, cards, search and branch filter', global.status === 200 && globalHasBranches && branchFilterSelected && globalSearchFound && globalEmptyState ? 'PASS' : 'FAIL', {
        loadingStateVisible: loadingShown, globalDashboardStatus: global.status,
        branchListIncludesBothQARecords: globalHasBranches,
        displayedBranchCount: global.json?.totals?.registeredBranches ?? global.json?.totals?.branches ?? null,
        branchSearchFoundSecondary: globalSearchFound, filterSelectedBranchB: branchFilterSelected,
        selectedBranchDashboardStatus: selectedDashboardResponse.status(), selectedBranchVisibleInOverview,
        noMatchingBranchEmptyState: globalEmptyState, selectedBranchMetricText: selectedBranchMetric,
      }, global.status !== 200 || !globalHasBranches || !branchFilterSelected || !globalSearchFound || !globalEmptyState);

      const branchBInventory = await api('GET', `/branches/${branchB.id}/inventory`);
      const adminProductWrite = await api('POST', '/products', { name: `codex-sample data blocked admin write ${suffix}`, sellingPrice: 5, unit: 'piece', branchId: branchB.id });
      addApiEvidence('GET', `/branches/${branchB.id}/inventory`, branchBInventory, 'Super Administrator cross-branch operational read');
      addApiEvidence('POST', '/products', adminProductWrite, 'Super Administrator unassigned cross-branch operational write must be denied');
      const adminWriteDenied = adminProductWrite.status === 403 && adminProductWrite.json?.error?.code === 'OPERATIONAL_BRANCH_REQUIRED';
      await record('Super Administrator branch oversight is read-only', branchDashboardApi.status === 200 && branchBInventory.status === 403 && adminWriteDenied ? 'PASS' : 'FAIL', {
        oversightDashboardStatus: branchDashboardApi.status,
        otherBranchInventoryStatus: branchBInventory.status, inventoryError: safeApiResult(branchBInventory),
        operationalProductWriteStatus: adminProductWrite.status, operationalProductWriteError: safeApiResult(adminProductWrite),
      }, branchBInventory.status !== 403 || !adminWriteDenied);

      await openUsers();
      await page.getByRole('button', { name: 'Add Staff' }).click();
      const blankStaffSaveDisabled = await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).isDisabled();
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await record('Staff form required fields', blankStaffSaveDisabled ? 'PASS' : 'FAIL', { emptyFormSaveDisabled: blankStaffSaveDisabled }, !blankStaffSaveDisabled);

      passwords.managerA = makePassword();
      const managerUsername = `codex_sample_data_manager_${suffix}`;
      const managerEmail = `codex.sample.data.manager.${suffix}@example.invalid`;
      const managerCreate = await createStaffUi({ fullName: 'codex-sample data Manager QA', username: managerUsername, email: managerEmail, role: 'manager', branchName: branchA.name, password: passwords.managerA });
      addApiEvidence('POST', '/staff', managerCreate, 'admin creates assigned branch manager through Users & Access');
      let staffRows = await listStaff();
      let manager = staffRows.find(item => item.username === managerUsername) ?? managerCreate.json?.user;
      if (manager) addAccount(manager, 'Settings > Users & Access UI');
      await record('Create and assign Branch Manager', managerCreate.status === 201 && branchIdOf(manager) === branchA.id && manager?.status === 'active' ? 'PASS' : 'FAIL', {
        statusCode: managerCreate.status, accountId: manager?.id ?? null, role: manager?.role ?? null,
        branchId: branchIdOf(manager), accountStatus: manager?.status ?? null,
      }, managerCreate.status !== 201 || branchIdOf(manager) !== branchA.id || manager?.status !== 'active');

      const invalidBranchUsername = `codex_sample_data_invalid_branch_${suffix}`;
      const invalidBranchEmail = `codex.sample.data.invalid.branch.${suffix}@example.invalid`;
      const invalidAssignment = await api('POST', '/staff', {
        fullName: `codex-sample data invalid assignment ${suffix}`, username: invalidBranchUsername,
        email: invalidBranchEmail, role: 'cashier', branchId: `missing-${suffix}`, password: makePassword(),
      });
      addApiEvidence('POST', '/staff', invalidAssignment, 'invalid non-existent branch assignment');
      const invalidAssignmentCreated = (await listStaff()).some(item => item.username === invalidBranchUsername);
      registry.identifiers_used_without_account_creation.push({ purpose: 'invalid non-existent branch assignment', username: invalidBranchUsername, email: invalidBranchEmail, account_created: invalidAssignmentCreated, result: `HTTP ${invalidAssignment.status}` });
      await record('Invalid branch assignment validation', invalidAssignment.status === 400 && !invalidAssignmentCreated ? 'PASS' : invalidAssignment.status === 403 && !invalidAssignmentCreated ? 'PASS' : 'FAIL', {
        statusCode: invalidAssignment.status, error: safeApiResult(invalidAssignment), accountCreated: invalidAssignmentCreated,
      }, ![400, 403].includes(invalidAssignment.status) || invalidAssignmentCreated);

      await page.getByRole('button', { name: 'Add Staff' }).click();
      const dupeDialog = page.getByRole('dialog');
      await dupeDialog.locator('input').nth(0).fill('codex-sample data duplicate username attempt');
      await dupeDialog.locator('input').nth(1).fill(managerUsername);
      const duplicateEmail = `codex.sample.data.duplicate.${suffix}@example.invalid`;
      await dupeDialog.locator('input[type="email"]').fill(duplicateEmail);
      await dupeDialog.locator('input[type="password"]').fill(makePassword());
      await chooseOption(dupeDialog, 0, 'Cashier');
      await chooseOption(dupeDialog, 1, branchA.name);
      await chooseOption(dupeDialog, 2, 'Active');
      const duplicateUserResponsePromise = waitForApi('/staff', 'POST');
      await dupeDialog.getByRole('button', { name: 'Save', exact: true }).click();
      const duplicateUserResponse = await duplicateUserResponsePromise;
      const duplicateUserBody = await duplicateUserResponse.json().catch(() => null);
      registry.identifiers_used_without_account_creation.push({ purpose: 'duplicate username validation', username: managerUsername, email: duplicateEmail, account_created: false, result: `HTTP ${duplicateUserResponse.status()}` });
      addApiEvidence('POST', '/staff', { status: duplicateUserResponse.status(), json: duplicateUserBody }, 'duplicate username');
      const duplicateUsernameOk = duplicateUserResponse.status() === 409 && duplicateUserBody?.error?.code === 'USERNAME_TAKEN';
      await record('Duplicate username validation', duplicateUsernameOk ? 'PASS' : 'FAIL', {
        statusCode: duplicateUserResponse.status(), errorCode: duplicateUserBody?.error?.code ?? null,
        errorMessage: duplicateUserBody?.error?.message ?? null,
        usernameAlreadyExists: staffRows.some(item => item.username === managerUsername),
      }, !duplicateUsernameOk);
      await page.getByRole('button', { name: 'Cancel', exact: true }).click().catch(() => {});

      await page.goto(`${frontend}/branches`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: 'Branches', exact: true }).waitFor({ state: 'visible' });
      const ownerA = {
        fullName: `codex-sample data Branch Owner A ${suffix}`,
        username: `codex_sample_data_owner_a_${suffix}`,
        email: `codex.sample.data.owner.a.${suffix}@example.invalid`,
        branchId: branchA.id,
      };
      passwords.ownerA = makePassword();
      const ownerAResult = await assignOwnerUi(branchA.name, { ...ownerA, password: passwords.ownerA });
      addApiEvidence('POST', `/branches/${branchA.id}/owner`, ownerAResult, 'create and assign branch owner through Branches interface');
      const ownerAData = ownerAResult.json?.owner ?? null;
      if (ownerAData) addAccount(ownerAData, 'Branches UI > Manage owner');
      await record('Create and assign Branch Owner A', ownerAResult.status === 200 && branchIdOf(ownerAData) === branchA.id && ownerAData?.status === 'active' ? 'PASS' : 'FAIL', {
        statusCode: ownerAResult.status, accountId: ownerAData?.id ?? null, role: ownerAData?.role ?? null,
        branchId: branchIdOf(ownerAData), accountStatus: ownerAData?.status ?? null,
      }, ownerAResult.status !== 200 || branchIdOf(ownerAData) !== branchA.id || ownerAData?.status !== 'active');

      const ownerB = {
        fullName: `codex-sample data Branch Owner B ${suffix}`,
        username: `codex_sample_data_owner_b_${suffix}`,
        email: `codex.sample.data.owner.b.${suffix}@example.invalid`,
        branchId: branchB.id,
      };
      passwords.ownerB = makePassword();
      const ownerBResult = await assignOwnerUi(branchB.name, { ...ownerB, password: passwords.ownerB });
      addApiEvidence('POST', `/branches/${branchB.id}/owner`, ownerBResult, 'create second branch owner for isolation comparison');
      const ownerBData = ownerBResult.json?.owner ?? null;
      if (ownerBData) addAccount(ownerBData, 'Branches UI > Manage owner');
      await record('Create and assign Branch Owner B', ownerBResult.status === 200 && branchIdOf(ownerBData) === branchB.id && ownerBData?.status === 'active' ? 'PASS' : 'FAIL', {
        statusCode: ownerBResult.status, accountId: ownerBData?.id ?? null, role: ownerBData?.role ?? null,
        branchId: branchIdOf(ownerBData), accountStatus: ownerBData?.status ?? null,
      }, ownerBResult.status !== 200 || branchIdOf(ownerBData) !== branchB.id || ownerBData?.status !== 'active');

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByText(branchA.name, { exact: true }).first().waitFor({ state: 'visible', timeout: 12000 });
      branchA = (await listBranches()).find(item => item.id === branchA.id);
      branchB = (await listBranches()).find(item => item.id === branchB.id);
      if (branchA) addBranch(branchA, 'Branches UI', 'required Batch 2 branch');
      if (branchB) addBranch(branchB, 'Branches UI', 'second isolated branch for branch-access testing');
      await record('Branch owners appear in branch list after refresh', Boolean(branchA?.owner && branchB?.owner) ? 'PASS' : 'FAIL', {
        branchAOwner: branchA?.owner?.username ?? null, branchBOwner: branchB?.owner?.username ?? null,
      }, !branchA?.owner || !branchB?.owner);

      await signOut();
      const ownerALogin = await loginUi(ownerA.username, passwords.ownerA, 'Branch Owner');
      await record('Branch Owner A login and assigned branch', ownerALogin.status === 200 && ownerALogin.me?.role === 'owner' && branchIdOf(ownerALogin.me) === branchA.id ? 'PASS' : 'FAIL', {
        statusCode: ownerALogin.status, role: ownerALogin.me?.role ?? null, branchId: branchIdOf(ownerALogin.me),
        operationalBranchId: ownerALogin.me?.operationalBranchId ?? null,
      }, ownerALogin.status !== 200 || branchIdOf(ownerALogin.me) !== branchA.id);
      await page.reload({ waitUntil: 'domcontentloaded' });
      const ownerMeReload = await apiMe();
      await record('Branch Owner session persists after refresh', ownerMeReload.status === 200 && ownerMeReload.user?.id === ownerAData?.id ? 'PASS' : 'FAIL', {
        authMeStatus: ownerMeReload.status, sameAccount: ownerMeReload.user?.id === ownerAData?.id,
        assignedBranchName: ownerMeReload.user?.operationalBranchName ?? null,
      }, ownerMeReload.status !== 200 || ownerMeReload.user?.id !== ownerAData?.id);
      const ownerDashboardOk = await page.getByRole('heading', { name: 'Branch Dashboard', exact: true }).isVisible();
      const ownerBranchNameVisible = await page.getByText(branchA.name, { exact: true }).first().isVisible();
      const ownerDashboardApi = await api('GET', '/dashboard');
      const ownerBranches = await api('GET', '/branches');
      const ownerCrossDashboard = await api('GET', `/branches/${branchB.id}/dashboard`);
      const ownerCrossBranchContext = await api('GET', '/dashboard', undefined, branchB.id);
      const ownerCrossBranchRecord = await api('GET', `/branches/${branchB.id}`);
      addApiEvidence('GET', '/dashboard', ownerDashboardApi, 'Branch Owner assigned dashboard');
      addApiEvidence('GET', `/branches/${branchB.id}/dashboard`, ownerCrossDashboard, 'Branch Owner cannot inspect other branch dashboard');
      addApiEvidence('GET', '/dashboard', ownerCrossBranchContext, 'Branch Owner cannot switch via X-Branch-Context');
      addApiEvidence('GET', `/branches/${branchB.id}`, ownerCrossBranchRecord, 'Branch Owner cannot fetch another branch record');
      await record('Branch Owner branch isolation and operational dashboard access', ownerDashboardOk && ownerBranchNameVisible && ownerDashboardApi.status === 200 && ownerBranches.status === 200 && ownerBranches.json?.length === 1 && ownerBranches.json[0]?.id === branchA.id && ownerCrossDashboard.status === 403 && ownerCrossBranchContext.status === 403 && ownerCrossBranchRecord.status === 404 ? 'PASS' : 'FAIL', {
        dashboardVisible: ownerDashboardOk, assignedBranchVisible: ownerBranchNameVisible,
        dashboardApiStatus: ownerDashboardApi.status, assignedBranchListIds: ownerBranches.json?.map(item => item.id) ?? [],
        crossBranchDashboard: safeApiResult(ownerCrossDashboard), crossBranchContext: safeApiResult(ownerCrossBranchContext),
        crossBranchRecord: safeApiResult(ownerCrossBranchRecord),
      }, ownerDashboardApi.status !== 200 || ownerCrossDashboard.status !== 403 || ownerCrossBranchContext.status !== 403 || ownerCrossBranchRecord.status !== 404);

      await page.goto(`${frontend}/settings`, { waitUntil: 'domcontentloaded' });
      await page.getByText('My Branch Staff', { exact: true }).waitFor({ state: 'visible', timeout: 12000 });
      passwords.cashierA = makePassword();
      const cashierUsername = `codex_sample_data_cashier_${suffix}`;
      const cashierEmail = `codex.sample.data.cashier.${suffix}@example.invalid`;
      const cashierCreate = await createStaffUi({ fullName: `codex-sample data Cashier ${suffix}`, username: cashierUsername, email: cashierEmail, role: 'cashier', branchName: branchA.name, password: passwords.cashierA, owner: true });
      addApiEvidence('POST', '/staff', cashierCreate, 'Branch Owner creates assigned cashier through Users & Access');
      staffRows = await listStaff();
      let cashier = staffRows.find(item => item.username === cashierUsername) ?? cashierCreate.json?.user;
      if (cashier) addAccount(cashier, 'Branch Owner UI > Settings > Users & Access');
      await record('Batch 1 blocked staff creation flow with valid branch', cashierCreate.status === 201 && branchIdOf(cashier) === branchA.id && cashier?.status === 'active' ? 'PASS' : 'FAIL', {
        statusCode: cashierCreate.status, accountId: cashier?.id ?? null, role: cashier?.role ?? null,
        branchId: branchIdOf(cashier), accountStatus: cashier?.status ?? null,
      }, cashierCreate.status !== 201 || branchIdOf(cashier) !== branchA.id);

      passwords.productionA = makePassword();
      const productionUsername = `codex_sample_data_production_${suffix}`;
      const productionEmail = `codex.sample.data.production.${suffix}@example.invalid`;
      const productionCreate = await createStaffUi({ fullName: `codex-sample data Production Staff ${suffix}`, username: productionUsername, email: productionEmail, role: 'production_staff', branchName: branchA.name, password: passwords.productionA, owner: true });
      addApiEvidence('POST', '/staff', productionCreate, 'Branch Owner creates assigned production staff through Users & Access');
      staffRows = await listStaff();
      let productionStaff = staffRows.find(item => item.username === productionUsername) ?? productionCreate.json?.user;
      if (productionStaff) addAccount(productionStaff, 'Branch Owner UI > Settings > Users & Access');
      await record('Create branch-assigned Production Staff', productionCreate.status === 201 && productionStaff?.role === 'production_staff' && branchIdOf(productionStaff) === branchA.id ? 'PASS' : 'FAIL', {
        statusCode: productionCreate.status, accountId: productionStaff?.id ?? null, role: productionStaff?.role ?? null,
        branchId: branchIdOf(productionStaff), accountStatus: productionStaff?.status ?? null,
      }, productionCreate.status !== 201 || branchIdOf(productionStaff) !== branchA.id);

      const ownerInvalidStaffUsername = `codex_sample_data_owner_bypass_${suffix}`;
      const ownerInvalidStaff = await api('POST', '/staff', {
        fullName: `codex-sample data owner branch bypass ${suffix}`, username: ownerInvalidStaffUsername,
        email: `codex.sample.data.owner.bypass.${suffix}@example.invalid`, role: 'cashier', branchId: branchB.id, password: makePassword(),
      });
      const ownerInvalidStaffCreated = (await listStaff()).some(item => item.username === ownerInvalidStaffUsername);
      addApiEvidence('POST', '/staff', ownerInvalidStaff, 'Branch Owner cannot create staff for another branch');
      registry.identifiers_used_without_account_creation.push({ purpose: 'Branch Owner cross-branch staff assignment attempt', username: ownerInvalidStaffUsername, account_created: ownerInvalidStaffCreated, result: `HTTP ${ownerInvalidStaff.status}` });
      const ownerProductWrite = await api('POST', '/products', { name: `codex-sample data blocked owner write ${suffix}`, sellingPrice: 5, unit: 'piece', branchId: branchB.id });
      addApiEvidence('POST', '/products', ownerProductWrite, 'Branch Owner cannot create another branch product');
      const ownerStaffDenied = ownerInvalidStaff.status === 403 && !ownerInvalidStaffCreated;
      const ownerProductDenied = ownerProductWrite.status === 403;
      await record('Branch Owner cannot assign staff or operational records to another branch', ownerStaffDenied && ownerProductDenied ? 'PASS' : 'FAIL', {
        staffAssignment: safeApiResult(ownerInvalidStaff), accountCreated: ownerInvalidStaffCreated,
        productWrite: safeApiResult(ownerProductWrite),
      }, !ownerStaffDenied || !ownerProductDenied);

      await signOut();
      const managerLogin = await loginUi(managerUsername, passwords.managerA, 'Branch Manager');
      await record('Branch Manager login and branch assignment', managerLogin.status === 200 && branchIdOf(managerLogin.me) === branchA.id ? 'PASS' : 'FAIL', {
        statusCode: managerLogin.status, role: managerLogin.me?.role ?? null, branchId: branchIdOf(managerLogin.me),
      }, managerLogin.status !== 200 || branchIdOf(managerLogin.me) !== branchA.id);
      const managerDashboard = await api('GET', '/dashboard');
      const managerCrossDashboard = await api('GET', `/branches/${branchB.id}/dashboard`);
      const managerSettings = await api('GET', '/settings');
      addApiEvidence('GET', '/dashboard', managerDashboard, 'Manager assigned-branch dashboard');
      addApiEvidence('GET', `/branches/${branchB.id}/dashboard`, managerCrossDashboard, 'Manager cross-branch dashboard denial');
      addApiEvidence('GET', '/settings', managerSettings, 'Manager system settings denial');
      await page.goto(`${frontend}/settings`, { waitUntil: 'domcontentloaded' });
      const managerRouteDenied = await page.getByText('Access restricted', { exact: true }).isVisible();
      await record('Manager permissions and cross-branch denial', managerDashboard.status === 200 && managerCrossDashboard.status === 403 && managerSettings.status === 403 && managerRouteDenied ? 'PASS' : 'FAIL', {
        assignedDashboard: managerDashboard.status, otherBranchDashboard: safeApiResult(managerCrossDashboard),
        settingsApi: safeApiResult(managerSettings), settingsPageRestricted: managerRouteDenied,
      }, managerDashboard.status !== 200 || managerCrossDashboard.status !== 403 || managerSettings.status !== 403 || !managerRouteDenied);

      await signOut();
      const cashierLogin = await loginUi(cashierUsername, passwords.cashierA, 'Cashier');
      await record('Cashier login and branch assignment', cashierLogin.status === 200 && branchIdOf(cashierLogin.me) === branchA.id ? 'PASS' : 'FAIL', {
        statusCode: cashierLogin.status, role: cashierLogin.me?.role ?? null, branchId: branchIdOf(cashierLogin.me),
        landingPath: new URL(page.url()).pathname,
      }, cashierLogin.status !== 200 || branchIdOf(cashierLogin.me) !== branchA.id);
      await page.reload({ waitUntil: 'domcontentloaded' });
      const cashierMeReload = await apiMe();
      const cashierProducts = await api('GET', '/products');
      const cashierIngredients = await api('GET', '/ingredients');
      const cashierStaff = await api('GET', '/staff');
      const cashierSettings = await api('GET', '/settings');
      const cashierBranches = await api('GET', '/branches');
      addApiEvidence('GET', '/products', cashierProducts, 'Cashier permitted catalog read');
      addApiEvidence('GET', '/ingredients', cashierIngredients, 'Cashier denied ingredients');
      addApiEvidence('GET', '/staff', cashierStaff, 'Cashier denied staff administration');
      addApiEvidence('GET', '/settings', cashierSettings, 'Cashier denied settings');
      addApiEvidence('GET', '/branches', cashierBranches, 'Cashier denied branch list');
      const cashierNoCrossBranch = cashierProducts.status === 200 && (cashierProducts.json ?? []).every(item => !branchIdOf(item) || branchIdOf(item) === branchA.id);
      await record('Cashier permitted functions and branch restrictions', cashierMeReload.status === 200 && cashierProducts.status === 200 && cashierIngredients.status === 403 && cashierStaff.status === 403 && cashierSettings.status === 403 && cashierBranches.status === 403 && cashierNoCrossBranch ? 'PASS' : 'FAIL', {
        sessionAfterRefresh: cashierMeReload.status, products: cashierProducts.status,
        productsBranchScoped: cashierNoCrossBranch, ingredients: safeApiResult(cashierIngredients),
        staff: safeApiResult(cashierStaff), settings: safeApiResult(cashierSettings), branches: safeApiResult(cashierBranches),
        blockedInventoryRoute: 'not entered; API permission checked only',
      }, cashierProducts.status !== 200 || cashierIngredients.status !== 403 || cashierStaff.status !== 403 || !cashierNoCrossBranch);

      await signOut();
      const productionLogin = await loginUi(productionUsername, passwords.productionA, 'Production Staff');
      await record('Production Staff login and branch assignment', productionLogin.status === 200 && branchIdOf(productionLogin.me) === branchA.id ? 'PASS' : 'FAIL', {
        statusCode: productionLogin.status, role: productionLogin.me?.role ?? null, branchId: branchIdOf(productionLogin.me),
        landingPath: new URL(page.url()).pathname,
      }, productionLogin.status !== 200 || branchIdOf(productionLogin.me) !== branchA.id);
      const productionIngredients = await api('GET', '/ingredients');
      const productionOrders = await api('GET', '/production-orders');
      const productionPurchases = await api('GET', '/purchase-orders');
      const productionCrossContext = await api('GET', '/production-orders', undefined, branchB.id);
      addApiEvidence('GET', '/ingredients', productionIngredients, 'Production Staff permitted ingredient list');
      addApiEvidence('GET', '/production-orders', productionOrders, 'Production Staff permitted production order list');
      addApiEvidence('GET', '/purchase-orders', productionPurchases, 'Production Staff denied purchases');
      addApiEvidence('GET', '/production-orders', productionCrossContext, 'Production Staff cannot switch operational branch');
      await record('Production Staff permitted functions and branch restrictions', productionIngredients.status === 200 && productionOrders.status === 200 && productionPurchases.status === 403 && productionCrossContext.status === 403 ? 'PASS' : 'FAIL', {
        ingredients: productionIngredients.status, productionOrders: productionOrders.status,
        purchaseOrders: safeApiResult(productionPurchases), otherBranchContext: safeApiResult(productionCrossContext),
      }, productionIngredients.status !== 200 || productionOrders.status !== 200 || productionPurchases.status !== 403 || productionCrossContext.status !== 403);

      await signOut();
      const ownerBLogin = await loginUi(ownerB.username, passwords.ownerB, 'Branch Owner');
      await record('Branch Owner B login and independent branch assignment', ownerBLogin.status === 200 && branchIdOf(ownerBLogin.me) === branchB.id ? 'PASS' : 'FAIL', {
        statusCode: ownerBLogin.status, role: ownerBLogin.me?.role ?? null, branchId: branchIdOf(ownerBLogin.me),
        operationalBranchName: ownerBLogin.me?.operationalBranchName ?? null,
      }, ownerBLogin.status !== 200 || branchIdOf(ownerBLogin.me) !== branchB.id);
      const ownerBBranches = await api('GET', '/branches');
      const ownerBStaff = await api('GET', '/staff');
      const ownerBdashboard = await api('GET', '/dashboard');
      await record('Branch Owner B sees only assigned branch data', ownerBBranches.status === 200 && ownerBBranches.json?.length === 1 && ownerBBranches.json[0]?.id === branchB.id && ownerBStaff.status === 200 && ownerBStaff.json?.every(item => branchIdOf(item) === branchB.id) && ownerBdashboard.status === 200 ? 'PASS' : 'FAIL', {
        branchIds: ownerBBranches.json?.map(item => item.id) ?? [],
        staffBranchIds: [...new Set((ownerBStaff.json ?? []).map(branchIdOf))], dashboardStatus: ownerBdashboard.status,
      }, ownerBBranches.status !== 200 || ownerBBranches.json?.length !== 1 || ownerBBranches.json?.[0]?.id !== branchB.id || ownerBdashboard.status !== 200);

      await signOut();
      const adminAgain = await loginUi(b1Admin.username, passwords.batch1Admin, 'Super Administrator');
      await record('Super Administrator session restored after role transitions', adminAgain.status === 200 && adminAgain.me?.id === b1Admin.id ? 'PASS' : 'FAIL', {
        statusCode: adminAgain.status, sameAccount: adminAgain.me?.id === b1Admin.id,
      }, adminAgain.status !== 200 || adminAgain.me?.id !== b1Admin.id);
      await openUsers();
      manager = (await listStaff()).find(item => item.username === managerUsername) ?? manager;
      const managerUpdatedName = `codex-sample data Manager QA Updated ${suffix}`;
      const editManagerResult = await editStaffUi(managerUsername, { fullName: managerUpdatedName });
      manager = (await listStaff()).find(item => item.username === managerUsername) ?? manager;
      if (manager) addAccount(manager, 'Settings > Users & Access UI (edited)');
      await record('Supported staff account edit', editManagerResult.status === 200 && fullNameOf(manager) === managerUpdatedName ? 'PASS' : 'FAIL', {
        statusCode: editManagerResult.status, accountId: manager?.id ?? null,
        persistedFullName: fullNameOf(manager), branchId: branchIdOf(manager),
      }, editManagerResult.status !== 200 || fullNameOf(manager) !== managerUpdatedName);

      const cashierRow = (await listStaff()).find(item => item.username === cashierUsername) ?? cashier;
      const disableResult = await editStaffUi(cashierUsername, { status: 'inactive' });
      cashier = (await listStaff()).find(item => item.username === cashierUsername) ?? cashierRow;
      if (cashier) addAccount(cashier, 'Branch Owner UI > Settings > Users & Access (status edited by admin)');
      await record('Disable account using supported account edit', disableResult.status === 200 && cashier?.status === 'inactive' ? 'PASS' : 'FAIL', {
        statusCode: disableResult.status, accountId: cashier?.id ?? null, accountStatus: cashier?.status ?? null,
      }, disableResult.status !== 200 || cashier?.status !== 'inactive');

      const adminLogout = await signOut();
      const disabledLogin = await loginUi(cashierUsername, passwords.cashierA, null);
      const disabledMessage = await page.locator('form').innerText();
      await record('Disabled account login is rejected', disabledLogin.status === 401 && !disabledLogin.me && /Invalid username or password/.test(disabledMessage) ? 'PASS' : 'FAIL', {
        statusCode: disabledLogin.status, message: disabledMessage.includes('Invalid username or password') ? 'Invalid username or password' : disabledMessage.slice(0, 240),
        localTokenPresent: await page.evaluate(() => Boolean(localStorage.getItem('crustos_access_token'))), logoutStatus: adminLogout.status,
      }, disabledLogin.status !== 401);

      const adminRestore = await loginUi(b1Admin.username, passwords.batch1Admin, 'Super Administrator');
      await openUsers();
      const enableResult = await editStaffUi(cashierUsername, { status: 'active' });
      cashier = (await listStaff()).find(item => item.username === cashierUsername) ?? cashier;
      if (cashier) addAccount(cashier, 'Settings > Users & Access UI (reactivated after negative test)');
      await record('Restore cashier activation after negative test', adminRestore.status === 200 && enableResult.status === 200 && cashier?.status === 'active' ? 'PASS' : 'FAIL', {
        adminLoginStatus: adminRestore.status, editStatus: enableResult.status, persistedStatus: cashier?.status ?? null,
      }, adminRestore.status !== 200 || enableResult.status !== 200 || cashier?.status !== 'active');

      const dbRows = psql(`SELECT 'branch|' || id || '|' || name || '|' || code || '|' || status FROM branches WHERE name LIKE 'codex-sample data%'; SELECT 'staff|' || id || '|' || full_name || '|' || username || '|' || role || '|' || status || '|' || COALESCE(branch_id,'') FROM staff_users WHERE full_name ILIKE 'codex-sample data%'; SELECT 'counts|' || (SELECT count(*) FROM branches WHERE name LIKE 'codex-sample data%') || '|' || (SELECT count(*) FROM staff_users WHERE full_name ILIKE 'codex-sample data%') || '|' || (SELECT count(*) FROM account_activation_tokens WHERE user_id IN (SELECT id FROM staff_users WHERE full_name ILIKE 'codex-sample data%'));`);
      results.database = { verifiedOnPort: 5433, database: 'crustos_v2', encoding: 'UTF8', qaBranchAndStaffRows: dbRows.split(/\r?\n/).filter(Boolean) };
      const branchLineA = results.database.qaBranchAndStaffRows.some(line => line.includes(`|${branchA.id}|codex-sample data|`));
      const accountLineOwner = results.database.qaBranchAndStaffRows.some(line => line.includes(`|${ownerAData?.id}|`));
      await record('PostgreSQL persistence verification', branchLineA && accountLineOwner ? 'PASS' : 'FAIL', {
        branchRowsVerified: branchLineA, ownerRowsVerified: accountLineOwner,
        branchCount: Number((dbRows.match(/counts\|(\d+)\|/) || [])[1] ?? 0),
        markedAccountCount: Number((dbRows.match(/counts\|\d+\|(\d+)\|/) || [])[1] ?? 0),
        activationTokenRows: Number((dbRows.match(/counts\|\d+\|\d+\|(\d+)/) || [])[1] ?? 0),
      }, !branchLineA || !accountLineOwner);

      results.console.errors = results.console.errors.filter((message, index, all) => all.indexOf(message) === index);
      results.console.failedRequests = results.console.failedRequests.filter((item, index, all) => all.findIndex(other => JSON.stringify(other) === JSON.stringify(item)) === index);
      const faviconStatus = await page.evaluate(async () => (await fetch('/favicon.ico')).status);
      results.console.faviconHttpStatus = faviconStatus;
      results.console.pageErrorCount = results.console.pageErrors.length;
      results.console.expectedNegativeStatuses = apiPathsSeen.filter(item => [400, 401, 403, 404, 409].includes(item.status)).map(item => `${item.method} ${item.path} ${item.status}`);
      persist();
    }
  }
}

try {
  await main();
} catch (error) {
  results.runError = String(error.stack || error.message).replace(/token=[^&\s]+/gi, 'token=<redacted>').slice(0, 900);
  if (page) await screenshotFailure('runner-aborted');
} finally {
  results.secrets = { passwordsRecorded: false, tokensRecorded: false, authorizationHeaderRecorded: false };
  persist();
  if (context) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  if (results.scenarios['PostgreSQL persistence verification']) {
    try { unlinkSync(resumePath); } catch { /* no pending resume secret */ }
  }
}
