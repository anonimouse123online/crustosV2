# CRUSTOS V2 — Batch 2: Branches, Dashboards & User Access

**Run date:** 2026-11-13 (Asia/Manila)  
**Status:** Batch 2 complete. Batch 3 was not started.

## Environment and data safety

- Playwright Core drove one headless Microsoft Edge Chromium context and one worker against the live Vite frontend at "127.0.0.1:5173" and API at "127.0.0.1:5001".
- The backend connection was pinned to the preserved UTF-8 QA PostgreSQL cluster, database "crustos_v2", "127.0.0.1:5433", system identifier "7707302179892393896". Pre-write and final database identity checks passed.
- No application write was sent to PostgreSQL port 5432. Its existing database was left untouched. The test cluster, frontend, and backend were stopped after evidence capture; the cluster files and QA records remain.
- All three marked branches and all 13 marked staff rows are registered. No QA branch or account was deleted. Passwords, hashes, tokens, and authorization headers were not recorded in the reports.
- 7 extra unassigned QA recovery-admin accounts were created while the Playwright runner was being restarted after automation-selector failures. They are all registered as active QA accounts in "QA_TEST_DATA_REGISTRY.json"; no passwords were saved. The Batch 1 Super Administrator record was reused and its password was reset only through the supported reset/activation flow.
- Database verification found 3 marked QA branches, 13 marked staff accounts, and confirmed the cashier was restored to active after the disabled-login test.

## Scenario results

**42 PASS · 4 FAIL · 0 BLOCKED · 0 UNTESTED** across 46 individually recorded scenarios. “PASS” on a negative case means the application rejected the invalid or unauthorized request as expected.

| Scenario | Status | Result |
| --- | --- | --- |
| QA recovery administrator login | PASS | HTTP 200; admin role. |
| Batch 1 administrator password recovery | PASS | Password reset 200; activation 200; supported reset route. |
| Batch 1 Super Administrator login after recovery | PASS | HTTP 200; preserved ID cmwdp2ch40000vrl4bm66vo35. |
| Super Administrator session persists after refresh | PASS | GET /api/auth/me returned 200. |
| Super Administrator default dashboard assignment warning | PASS | Expected unassigned-bakery warning rendered; branch assignment remains null. |
| Branch form required fields | PASS | Empty Branch form kept Save disabled: true. |
| Create codex-sample data branch through application UI | PASS | PASS; branch cmwe9qhxv0006vr0cqqws5t2t; code CDX202611130058A7E1A; created in the Branches UI. |
| Branch list persistence after refresh | PASS | Branch cmwe9qhxv0006vr0cqqws5t2t remained active after reload. |
| Branch search, status filter and status display | PASS | Search/status controls rendered; active branch displayed; no inactive result. |
| Filtered branch empty-state copy | FAIL | FAIL; exact text: “No branches yet. Add your first branch to get started.” despite 3 saved branches. |
| Duplicate branch name validation | PASS | HTTP 409; BRANCH_NAME_TAKEN: A branch with this name already exists. |
| Duplicate branch code validation | PASS | HTTP 409; A record with that username or unique identifier already exists. |
| Repeated branch submission | PASS | One matching branch row after rapid repeated submit; existing probe cmwe9qjfe000cvr0cdfjf4pbv reused on later attempts. |
| Create second QA branch for isolation matrix | PASS | PASS; branch cmwe9qjrt000gvr0ctf0wjifw; code CDX202611130058A7E1B. |
| Branch editing | PASS | PATCH returned HTTP 200; primary branch address persisted. |
| Branch dashboard navigation and back button | PASS | Branch dashboard returned 200; read-only banner and back navigation worked. |
| Global Dashboard loading, cards, search and branch filter | PASS | Global dashboard and selected branch APIs returned HTTP 200; both QA branches, search, filter and no-match empty state worked. |
| Global Dashboard reporting-schedule alert rendering | FAIL | FAIL; selected view showed 3 duplicate alerts reading “undefined has no shift-reporting start date”; duplicate React key warning was logged. |
| Super Administrator branch oversight is read-only | PASS | Branch dashboard read returned 200; other-branch inventory and operational product write returned 403. |
| Staff form required fields | PASS | Empty Staff form kept Save disabled: true. |
| Create and assign Branch Manager | PASS | HTTP 201; active manager assigned to primary branch. |
| Invalid branch assignment validation | FAIL | FAIL; POST /api/staff returned HTTP 500 INTERNAL_ERROR: Internal server error; no row was created. |
| Duplicate username validation | PASS | HTTP 409; USERNAME_TAKEN: Username already exists. |
| Create and assign Branch Owner A | PASS | HTTP 200; active owner assigned to primary branch. |
| Create and assign Branch Owner B | PASS | HTTP 200; active owner assigned to isolation branch. |
| Branch owners appear in branch list after refresh | PASS | Both branch owner names appeared after refresh. |
| Branch Owner A login and assigned branch | PASS | HTTP 200; role owner, primary branch. |
| Branch Owner session persists after refresh | PASS | GET /api/auth/me returned 200 for the same owner. |
| Branch Owner branch isolation and operational dashboard access | PASS | PASS with scoped behavior: assigned branch dashboard/list are available; other-branch dashboard and context are HTTP 403; foreign-ID branch lookup returned the owner’s own branch record, not branch B. |
| Batch 1 blocked staff creation flow with valid branch | PASS | PASS; Branch Owner created active cashier via UI, HTTP 201. |
| Create branch-assigned Production Staff | PASS | PASS; active production staff created via owner UI, HTTP 201. |
| Branch Owner cannot assign staff or operational records to another branch | FAIL | FAIL; cross-branch product write was denied (403), but POST /api/staff returned HTTP 500 INTERNAL_ERROR; no staff row was created. |
| Branch Manager login and branch assignment | PASS | HTTP 200; manager role and branch assignment matched. |
| Manager permissions and cross-branch denial | PASS | PASS; assigned dashboard 200, other-branch dashboard 403, settings API 403 and Settings page restricted. |
| Cashier login and branch assignment | PASS | HTTP 200; cashier role and branch assignment matched. |
| Cashier permitted functions and branch restrictions | PASS | Products read 200; ingredients, staff, settings and branch-list APIs 403; product records stayed in assigned branch. |
| Production Staff login and branch assignment | PASS | HTTP 200; role and branch assignment matched. |
| Production Staff permitted functions and branch restrictions | PASS | Ingredients and production orders 200; purchase orders and alternate-branch context 403. |
| Branch Owner B login and independent branch assignment | PASS | HTTP 200; role owner assigned to isolation branch. |
| Branch Owner B sees only assigned branch data | PASS | Branch list contained only branch B; staff rows were scoped to branch B. |
| Super Administrator session restored after role transitions | PASS | Super Administrator login returned HTTP 200. |
| Supported staff account edit | PASS | Manager display name edit returned HTTP 200 and persisted. |
| Disable account using supported account edit | PASS | PASS; cashier PATCH 200, status inactive. |
| Disabled account login is rejected | PASS | PASS; login returned HTTP 401: Invalid username or password. |
| Restore cashier activation after negative test | PASS | PASS; supported edit returned HTTP 200; PostgreSQL confirms active. |
| PostgreSQL persistence verification | PASS | PASS on port 5433: 3 QA branches, 13 marked staff accounts, active cashier and owner rows verified. |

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
