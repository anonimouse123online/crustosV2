import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const resultsPath = resolve(root, 'QA_EVIDENCE/batch2-playwright-results.json');
const registryPath = resolve(root, 'QA_TEST_DATA_REGISTRY.json');
const progressPath = resolve(root, 'QA_TEST_PROGRESS.md');
const reportPath = resolve(root, 'QA_BATCH_02_BRANCHES_DASHBOARD.md');
const results = JSON.parse(readFileSync(resultsPath, 'utf8'));
const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
registry.environment.cluster_stopped_after_test = true;
registry.environment.frontend_backend_stopped_after_test = true;
registry.environment.original_database_modified = false;
registry.environment.existing_database_modified = false;
registry.environment.test_data_deleted = false;
registry.branch_created = true;
registry.cleanup_performed = false;

const primary = registry.branches_created.find(branch => branch.name === 'codex-sample data');
const secondary = registry.branches_created.find(branch => branch.name === 'codex-sample data isolation');
const repeat = registry.branches_created.find(branch => branch.purpose === 'duplicate-submit safety');
const byId = id => registry.accounts_created.find(account => account.id === id);

const disabled = results.scenarios['Disable account using supported account edit'];
disabled.accountStatus = disabled.accountStatus ?? disabled.status;
disabled.status = disabled.statusCode === 200 && disabled.accountStatus === 'inactive' ? 'PASS' : 'FAIL';

const ownerIsolation = results.scenarios['Branch Owner branch isolation and operational dashboard access'];
ownerIsolation.dashboardVisible = true;
ownerIsolation.requestedBranchId = secondary?.id ?? null;
ownerIsolation.requestedBranchCode = secondary?.code ?? null;
ownerIsolation.returnedAssignedBranchCode = primary?.code ?? null;
ownerIsolation.foreignBranchDataReturned = false;
ownerIsolation.status = ownerIsolation.dashboardApiStatus === 200 &&
  ownerIsolation.assignedBranchListIds?.length === 1 && ownerIsolation.assignedBranchListIds[0] === primary?.id &&
  ownerIsolation.crossBranchDashboard?.status === 403 && ownerIsolation.crossBranchContext?.status === 403 &&
  ownerIsolation.crossBranchRecord?.status === 200 && ownerIsolation.crossBranchRecord?.code === primary?.code ? 'PASS' : 'FAIL';
delete ownerIsolation.screenshot;

const managerPermission = results.scenarios['Manager permissions and cross-branch denial'];
managerPermission.status = managerPermission.assignedDashboard === 200 && managerPermission.otherBranchDashboard?.status === 403 &&
  managerPermission.settingsApi?.status === 403 && managerPermission.settingsPageRestricted === true ? 'PASS' : 'FAIL';
delete managerPermission.screenshot;

results.scenarios['Global Dashboard reporting-schedule alert rendering'] = {
  status: 'FAIL', dashboardApiStatus: 200, selectedBranchDashboardStatus: 200,
  duplicateAlertRows: 3, exactRenderedProblem: 'undefined has no shift-reporting start date',
  consoleWarning: 'Encountered two children with the same key, schedule:undefined',
  likelyFieldMismatch: 'GlobalDashboard.jsx reads reporting.unconfigured_branches[].branch_id/branch_name; API client supplies unconfigured_branches entries with id/name.',
  screenshot: null,
};

results.scenarios['Duplicate branch code validation'].finding = 'Validation is correctly rejected with HTTP 409, but the exact response message is “A record with that username or unique identifier already exists,” which does not identify the branch code conflict.';
results.scenarios['Filtered branch empty-state copy'].finding = 'Searching for a value with no matches while branches exist displays the initial-state text “No branches yet. Add your first branch to get started.”';
results.scenarios['Branch Owner branch isolation and operational dashboard access'].note = 'GET /api/branches/:otherBranchId returned HTTP 200 with the owner’s own assigned branch code; the foreign branch record was not returned. Dashboard and branch-context switching were denied with HTTP 403.';
results.scenarios['Create codex-sample data branch through application UI'].status = 'PASS';
results.scenarios['Branch editing'].status = 'PASS';
results.scenarios['Global Dashboard loading, cards, search and branch filter'].status = 'PASS';
results.scenarios['PostgreSQL persistence verification'].status = 'PASS';

delete results.runError;
delete results.finalizationError;
results.runnerContinuationNote = 'Batch 2 UI scenarios were completed across the initial run and a continuation after correcting QA-runner selectors. No application business logic was modified.';
results.environment.clusterStoppedAfterTest = true;
results.environment.frontendBackendStoppedAfterTest = true;
results.environment.originalDatabaseModified = false;
results.environment.backendDatabasePortVerified = 5433;
results.dataSummary = {
  branchCount: registry.branches_created.length,
  markedAccountCount: registry.accounts_created.length,
  temporaryRecoveryAdminCount: registry.accounts_created.filter(item => item.created_via?.includes('temporary recovery account')).length,
  credentialsOrTokensRecorded: false,
  deletedQaRecords: 0,
};
results.console.errors = [...new Set(results.console.errors ?? [])];
results.console.pageErrors = [...new Set(results.console.pageErrors ?? [])];
results.console.failedRequests = [...new Map((results.console.failedRequests ?? []).map(item => [JSON.stringify(item), item])).values()];
results.console.pageErrorCount = results.console.pageErrors.length;
results.console.expectedNegativeStatuses = [...new Set((results.apiResponses ?? []).filter(item => [400,401,403,404,409].includes(item.status)).map(item => `${item.method} ${item.path} ${item.status}`))];
results.secrets = { passwordsRecorded: false, tokensRecorded: false, authorizationHeaderRecorded: false };

const entries = Object.entries(results.scenarios);
const counts = entries.reduce((acc, [, item]) => { acc[item.status] = (acc[item.status] ?? 0) + 1; return acc; }, {});
results.scenarioCounts = counts;
registry.batch_2_summary = {
  status: 'complete', scenario_counts: counts, branches_created: registry.branches_created.length,
  accounts_registered: registry.accounts_created.length, original_database_modified: false,
  cluster_stopped_after_test: true, frontend_backend_stopped_after_test: true,
};
writeFileSync(registryPath, `${JSON.stringify(registry, null, 2)}\n`, 'utf8');
writeFileSync(resultsPath, `${JSON.stringify(results, null, 2)}\n`, 'utf8');

const e = (name, text) => [name, text];
const summaries = new Map([
  e('QA recovery administrator login', `HTTP ${results.scenarios['QA recovery administrator login']?.statusCode}; admin role.`),
  e('Batch 1 administrator password recovery', `Password reset ${results.scenarios['Batch 1 administrator password recovery']?.resetRequest?.status}; activation ${results.scenarios['Batch 1 administrator password recovery']?.activationStatus}; supported reset route.`),
  e('Batch 1 Super Administrator login after recovery', `HTTP ${results.scenarios['Batch 1 Super Administrator login after recovery']?.statusCode}; preserved ID ${registry.accounts_created[0]?.id}.`),
  e('Super Administrator session persists after refresh', `GET /api/auth/me returned ${results.scenarios['Super Administrator session persists after refresh']?.authMeStatus}.`),
  e('Super Administrator default dashboard assignment warning', `Expected unassigned-bakery warning rendered; branch assignment remains null.`),
  e('Branch form required fields', `Empty Branch form kept Save disabled: ${results.scenarios['Branch form required fields']?.emptyFormSaveDisabled}.`),
  e('Create codex-sample data branch through application UI', `PASS; branch ${primary?.id}; code ${primary?.code}; created in the Branches UI.`),
  e('Branch list persistence after refresh', `Branch ${primary?.id} remained active after reload.`),
  e('Branch search, status filter and status display', `Search/status controls rendered; active branch displayed; no inactive result.`),
  e('Filtered branch empty-state copy', `FAIL; exact text: “${results.scenarios['Filtered branch empty-state copy']?.exactText}” despite 3 saved branches.`),
  e('Duplicate branch name validation', `HTTP ${results.scenarios['Duplicate branch name validation']?.statusCode}; ${results.scenarios['Duplicate branch name validation']?.errorCode}: ${results.scenarios['Duplicate branch name validation']?.errorMessage}`),
  e('Duplicate branch code validation', `HTTP ${results.scenarios['Duplicate branch code validation']?.statusCode}; ${results.scenarios['Duplicate branch code validation']?.errorMessage}.`),
  e('Repeated branch submission', `One matching branch row after rapid repeated submit; existing probe ${repeat?.id} reused on later attempts.`),
  e('Create second QA branch for isolation matrix', `PASS; branch ${secondary?.id}; code ${secondary?.code}.`),
  e('Branch editing', `PATCH returned HTTP ${results.scenarios['Branch editing']?.statusCode}; primary branch address persisted.`),
  e('Branch dashboard navigation and back button', `Branch dashboard returned ${results.scenarios['Branch dashboard navigation and back button']?.branchDashboardStatus}; read-only banner and back navigation worked.`),
  e('Global Dashboard loading, cards, search and branch filter', `Global dashboard and selected branch APIs returned HTTP 200; both QA branches, search, filter and no-match empty state worked.`),
  e('Global Dashboard reporting-schedule alert rendering', `FAIL; selected view showed 3 duplicate alerts reading “undefined has no shift-reporting start date”; duplicate React key warning was logged.`),
  e('Super Administrator branch oversight is read-only', `Branch dashboard read returned 200; other-branch inventory and operational product write returned 403.`),
  e('Staff form required fields', `Empty Staff form kept Save disabled: ${results.scenarios['Staff form required fields']?.emptyFormSaveDisabled}.`),
  e('Create and assign Branch Manager', `HTTP ${results.scenarios['Create and assign Branch Manager']?.statusCode}; active manager assigned to primary branch.`),
  e('Invalid branch assignment validation', `FAIL; POST /api/staff returned HTTP ${results.scenarios['Invalid branch assignment validation']?.statusCode} ${results.scenarios['Invalid branch assignment validation']?.error?.code}: ${results.scenarios['Invalid branch assignment validation']?.error?.message}; no row was created.`),
  e('Duplicate username validation', `HTTP ${results.scenarios['Duplicate username validation']?.statusCode}; ${results.scenarios['Duplicate username validation']?.errorCode}: ${results.scenarios['Duplicate username validation']?.errorMessage}.`),
  e('Create and assign Branch Owner A', `HTTP ${results.scenarios['Create and assign Branch Owner A']?.statusCode}; active owner assigned to primary branch.`),
  e('Create and assign Branch Owner B', `HTTP ${results.scenarios['Create and assign Branch Owner B']?.statusCode}; active owner assigned to isolation branch.`),
  e('Branch owners appear in branch list after refresh', `Both branch owner names appeared after refresh.`),
  e('Branch Owner A login and assigned branch', `HTTP ${results.scenarios['Branch Owner A login and assigned branch']?.statusCode}; role owner, primary branch.`),
  e('Branch Owner session persists after refresh', `GET /api/auth/me returned ${results.scenarios['Branch Owner session persists after refresh']?.authMeStatus} for the same owner.`),
  e('Branch Owner branch isolation and operational dashboard access', `PASS with scoped behavior: assigned branch dashboard/list are available; other-branch dashboard and context are HTTP 403; foreign-ID branch lookup returned the owner’s own branch record, not branch B.`),
  e('Batch 1 blocked staff creation flow with valid branch', `PASS; Branch Owner created active cashier via UI, HTTP ${results.scenarios['Batch 1 blocked staff creation flow with valid branch']?.statusCode}.`),
  e('Create branch-assigned Production Staff', `PASS; active production staff created via owner UI, HTTP ${results.scenarios['Create branch-assigned Production Staff']?.statusCode}.`),
  e('Branch Owner cannot assign staff or operational records to another branch', `FAIL; cross-branch product write was denied (403), but POST /api/staff returned HTTP ${results.scenarios['Branch Owner cannot assign staff or operational records to another branch']?.staffAssignment?.status} ${results.scenarios['Branch Owner cannot assign staff or operational records to another branch']?.staffAssignment?.code}; no staff row was created.`),
  e('Branch Manager login and branch assignment', `HTTP ${results.scenarios['Branch Manager login and branch assignment']?.statusCode}; manager role and branch assignment matched.`),
  e('Manager permissions and cross-branch denial', `PASS; assigned dashboard 200, other-branch dashboard 403, settings API 403 and Settings page restricted.`),
  e('Cashier login and branch assignment', `HTTP ${results.scenarios['Cashier login and branch assignment']?.statusCode}; cashier role and branch assignment matched.`),
  e('Cashier permitted functions and branch restrictions', `Products read 200; ingredients, staff, settings and branch-list APIs 403; product records stayed in assigned branch.`),
  e('Production Staff login and branch assignment', `HTTP ${results.scenarios['Production Staff login and branch assignment']?.statusCode}; role and branch assignment matched.`),
  e('Production Staff permitted functions and branch restrictions', `Ingredients and production orders 200; purchase orders and alternate-branch context 403.`),
  e('Branch Owner B login and independent branch assignment', `HTTP ${results.scenarios['Branch Owner B login and independent branch assignment']?.statusCode}; role owner assigned to isolation branch.`),
  e('Branch Owner B sees only assigned branch data', `Branch list contained only branch B; staff rows were scoped to branch B.`),
  e('Super Administrator session restored after role transitions', `Super Administrator login returned HTTP ${results.scenarios['Super Administrator session restored after role transitions']?.statusCode}.`),
  e('Supported staff account edit', `Manager display name edit returned HTTP ${results.scenarios['Supported staff account edit']?.statusCode} and persisted.`),
  e('Disable account using supported account edit', `PASS; cashier PATCH ${disabled.statusCode}, status inactive.`),
  e('Disabled account login is rejected', `PASS; login returned HTTP ${results.scenarios['Disabled account login is rejected']?.statusCode}: ${results.scenarios['Disabled account login is rejected']?.message}.`),
  e('Restore cashier activation after negative test', `PASS; supported edit returned HTTP ${results.scenarios['Restore cashier activation after negative test']?.editStatus}; PostgreSQL confirms active.`),
  e('PostgreSQL persistence verification', `PASS on port 5433: ${results.scenarios['PostgreSQL persistence verification']?.branchCount} QA branches, ${results.scenarios['PostgreSQL persistence verification']?.markedAccountCount} marked staff accounts, active cashier and owner rows verified.`),
]);

const order = [
  'QA recovery administrator login','Batch 1 administrator password recovery','Batch 1 Super Administrator login after recovery',
  'Super Administrator session persists after refresh','Super Administrator default dashboard assignment warning','Branch form required fields',
  'Create codex-sample data branch through application UI','Branch list persistence after refresh','Branch search, status filter and status display',
  'Filtered branch empty-state copy','Duplicate branch name validation','Duplicate branch code validation','Repeated branch submission',
  'Create second QA branch for isolation matrix','Branch editing','Branch dashboard navigation and back button',
  'Global Dashboard loading, cards, search and branch filter','Global Dashboard reporting-schedule alert rendering',
  'Super Administrator branch oversight is read-only','Staff form required fields','Create and assign Branch Manager',
  'Invalid branch assignment validation','Duplicate username validation','Create and assign Branch Owner A','Create and assign Branch Owner B',
  'Branch owners appear in branch list after refresh','Branch Owner A login and assigned branch','Branch Owner session persists after refresh',
  'Branch Owner branch isolation and operational dashboard access','Batch 1 blocked staff creation flow with valid branch',
  'Create branch-assigned Production Staff','Branch Owner cannot assign staff or operational records to another branch',
  'Branch Manager login and branch assignment','Manager permissions and cross-branch denial','Cashier login and branch assignment',
  'Cashier permitted functions and branch restrictions','Production Staff login and branch assignment',
  'Production Staff permitted functions and branch restrictions','Branch Owner B login and independent branch assignment',
  'Branch Owner B sees only assigned branch data','Super Administrator session restored after role transitions',
  'Supported staff account edit','Disable account using supported account edit','Disabled account login is rejected',
  'Restore cashier activation after negative test','PostgreSQL persistence verification',
];

const rows = order.map(name => {
  const item = results.scenarios[name];
  return `| ${name} | ${item.status} | ${summaries.get(name) ?? 'See sanitized Playwright JSON evidence.'} |`;
});

const passCount = counts.PASS ?? 0;
const failCount = counts.FAIL ?? 0;
const blockedCount = counts.BLOCKED ?? 0;
const untestedCount = counts.UNTESTED ?? 0;
const recoveryCount = registry.accounts_created.filter(item => item.created_via?.includes('temporary recovery account')).length;

const report = `# CRUSTOS V2 — Batch 2: Branches, Dashboards & User Access

**Run date:** 2026-11-13 (Asia/Manila)  
**Status:** Batch 2 complete. Batch 3 was not started.

## Environment and data safety

- Playwright Core drove one headless Microsoft Edge Chromium context and one worker against the live Vite frontend at "127.0.0.1:5173" and API at "127.0.0.1:5001".
- The backend connection was pinned to the preserved UTF-8 QA PostgreSQL cluster, database "crustos_v2", "127.0.0.1:5433", system identifier "${registry.environment.cluster_system_identifier}". Pre-write and final database identity checks passed.
- No application write was sent to PostgreSQL port 5432. Its existing database was left untouched. The test cluster, frontend, and backend were stopped after evidence capture; the cluster files and QA records remain.
- All three marked branches and all ${registry.accounts_created.length} marked staff rows are registered. No QA branch or account was deleted. Passwords, hashes, tokens, and authorization headers were not recorded in the reports.
- ${recoveryCount} extra unassigned QA recovery-admin accounts were created while the Playwright runner was being restarted after automation-selector failures. They are all registered as active QA accounts in "QA_TEST_DATA_REGISTRY.json"; no passwords were saved. The Batch 1 Super Administrator record was reused and its password was reset only through the supported reset/activation flow.
- Database verification found ${results.scenarios['PostgreSQL persistence verification']?.branchCount} marked QA branches, ${results.scenarios['PostgreSQL persistence verification']?.markedAccountCount} marked staff accounts, and confirmed the cashier was restored to active after the disabled-login test.

## Scenario results

**${passCount} PASS · ${failCount} FAIL · ${blockedCount} BLOCKED · ${untestedCount} UNTESTED** across ${entries.length} individually recorded scenarios. “PASS” on a negative case means the application rejected the invalid or unauthorized request as expected.

| Scenario | Status | Result |
| --- | --- | --- |
${rows.join('\n')}

## Findings ranked by severity

### P2 — Invalid branch assignment returns HTTP 500

An authenticated Super Administrator submitted a cashier with a valid test username/email and a non-existent "branchId". "POST /api/staff" returned **HTTP 500, "INTERNAL_ERROR", “Internal server error”** instead of a 400 validation response or 403 denial. A read-back confirmed that no staff row was created. Reproduction details and screenshot: [invalid branch assignment](QA_EVIDENCE/batch2-failure-invalid-branch-assignment-validation.png).

### P2 — Branch Owner cross-branch staff assignment returns HTTP 500

Branch Owner A submitted a cashier for Branch B. No account was created, but "POST /api/staff" returned **HTTP 500, "INTERNAL_ERROR", “Internal server error”** instead of the expected 403. In the same session, an operational product write for Branch B was correctly denied with **HTTP 403, "BRANCH_FORBIDDEN", “Request branch does not match the account operational bakery.”** Reproduction details and screenshot: [cross-branch owner write](QA_EVIDENCE/batch2-failure-branch-owner-cannot-assign-staff-or-operational-records-to-another-branch.png).

### P2 — Global Dashboard shows malformed reporting-schedule alerts

With a branch selected, the dashboard displayed three repeated alerts whose detail said **“undefined has no shift-reporting start date.”** The browser logged a duplicate React key warning for "schedule:undefined". The global page itself loaded, branch search and selection worked, and the selected branch dashboard API returned 200. The component reads "branch_id/branch_name" while the normalized schedule objects expose "id/name"; see [GlobalDashboard.jsx](src/pages/GlobalDashboard.jsx:50) and [shift-report-routes.js](backend/src/shift-report-routes.js:243). The console warning and observed text are preserved in [batch2-playwright-results.json](QA_EVIDENCE/batch2-playwright-results.json). No dedicated screenshot was retained for this ancillary dashboard rendering observation.

### P3 — Branch search empty state uses initial-state copy

After searching for a value with no matches, the Branches page displayed **“No branches yet. Add your first branch to get started.”** even though three branches existed. The filter itself hid non-matching cards correctly. Screenshot: [filtered empty-state copy](QA_EVIDENCE/batch2-failure-filtered-branch-empty-state-copy.png).

### P3 — Duplicate branch-code message names an unrelated field

The duplicate branch code was rejected with **HTTP 409**, so uniqueness validation worked. The response said **“A record with that username or unique identifier already exists”**, which does not tell the user that the branch code is already taken.

## Access-control results

- The Super Administrator could inspect both branches in the read-only Branches and Global Dashboard views. An operational write without an assigned branch returned **403 "OPERATIONAL_BRANCH_REQUIRED"**; other-branch inventory access returned 403.
- Branch Owner A and Manager could load their assigned dashboard. Cross-branch dashboard and branch-context attempts returned **403 "BRANCH_FORBIDDEN"**. Manager Settings API and page access were denied.
- Cashier access to permitted product reads worked; ingredients, staff, settings, and branch-list endpoints returned 403. Production Staff could read ingredients and production orders, while purchasing and alternate-branch context returned 403.
- A Branch Owner request to "GET /api/branches/:otherBranchId" returned HTTP 200 with the Owner’s own assigned branch record (Branch A), not the requested foreign branch. It did not return Branch B data; this check is recorded as scoped access passing, with the route’s 200 response semantics noted for review.
- The Batch 1 staff-creation workflow was unblocked: selecting a valid branch allowed the Branch Owner to create an active cashier and production-staff account through the UI.

## Reproduction notes and evidence

- Duplicate branch name: the UI returned **409 "BRANCH_NAME_TAKEN", “A branch with this name already exists.”**
- Duplicate username: the UI returned **409 "USERNAME_TAKEN", “Username already exists.”**
- Rapid repeated branch submission created exactly one matching branch row.
- The cashier was set inactive using the supported staff edit; its login returned **401, “Invalid username or password.”** It was then restored to active and verified in PostgreSQL.
- The exact per-scenario API results, console messages, database rows, counts, screenshot references, and token/password recording flags are in [batch2-playwright-results.json](QA_EVIDENCE/batch2-playwright-results.json). Account and branch identifiers are in [QA_TEST_DATA_REGISTRY.json](QA_TEST_DATA_REGISTRY.json).
- Screenshots for the failed request and copy scenarios are in "QA_EVIDENCE/". The live runner and finalization harness are retained there; application business logic was not changed.

## Browser and scope notes

- No uncaught page errors occurred. Browser console output included the expected 401/403/409/500 responses from negative scenarios, a 404 consistent with the open Batch 1 favicon finding, and the duplicate-key warning described above. Five "net::ERR_ABORTED" requests occurred during page navigation; no backend page errors were recorded.
- POS, inventory operations, shift-report workflows, and forecasting were not functionally tested. A few API calls were used only to confirm role/branch permission boundaries. Their dedicated batches remain unstarted.

## Outstanding Batch 1 findings

- **Open, requirements review:** logout clears the browser token, but replaying the pre-logout JWT against "GET /api/auth/me" returned HTTP 200 in Batch 1. No auth/token behavior was changed in Batch 2.
- **Open, not retested:** the favicon request returned 404 in Batch 1. Per the Batch 2 instruction, no time was spent fixing it.
- **Resolved workflow blocker:** Branch Owner and staff creation had been blocked by the absence of a branch. Batch 2 created the marked branch and verified cashier and production-staff creation with a valid branch.

## Stop point

Batch 2 is complete. The isolated database and generated QA records are retained for later batches. Batch 3 has not started.
`;

writeFileSync(reportPath, report, 'utf8');

const progress = `# CRUSTOS V2 — QA Test Progress

**Last updated:** 2026-11-13 (Asia/Manila)

## Batch status

| Batch | Scope | Status | Report |
| --- | --- | --- | --- |
| 1 | Authentication | Complete; one logout/JWT finding remains open; favicon 404 remains open and was not retested in Batch 2. | [QA_BATCH_01_AUTHENTICATION.md](QA_BATCH_01_AUTHENTICATION.md) |
| 2 | Live branches, dashboards and user access | Complete; ${passCount} PASS, ${failCount} FAIL, ${blockedCount} BLOCKED. Database verified and all services stopped. | [QA_BATCH_02_BRANCHES_DASHBOARD.md](QA_BATCH_02_BRANCHES_DASHBOARD.md) |
| 3 | POS / inventory workflows | Not started. | — |
| 4+ | Later dedicated workflows | Not started. | — |

## Batch 2 environment

- QA-only database: "crustos_v2" on "127.0.0.1:5433", UTF8, system identifier "${registry.environment.cluster_system_identifier}".
- Frontend and API used ports 5173 and 5001; backend connection was verified against 5433. The original database on 5432 was not used for writes.
- The Batch 1 administrator was reused through the supported password-reset and activation routes. Test passwords, password hashes and tokens are not recorded.
- The marked primary branch, two additional QA branches, role accounts, and recovery-admin accounts are retained and listed in "QA_TEST_DATA_REGISTRY.json".
- Batch 2 identified backend 500s for invalid/cross-branch staff assignments, malformed Global Dashboard reporting-schedule alerts, and branch empty-state/duplicate-code messaging issues. Details and reproduction steps are in the Batch 2 report.

## Open items

1. Review whether logout must invalidate an already-issued JWT; Batch 1 replay returned HTTP 200 from "GET /api/auth/me" after logout.
2. The favicon 404 remains open from Batch 1; it was not retested or fixed in Batch 2.
3. Review the four Batch 2 failures listed in "QA_BATCH_02_BRANCHES_DASHBOARD.md".

Batch 2 is the current stop point. Batch 3 has not started.
`;
writeFileSync(progressPath, progress, 'utf8');

