# CRUSTOS V2 Full System Browser QA Audit

**Overall status: PARTIAL — accessible read-only UI paths were exercised; role coverage, guarded write workflows, and sustained browser profiling remain unverified.**

Audit date: 2026-11-15 (local environment date)  
Method: Actual Microsoft Edge UI interaction with the running application. No source/configuration edits and no genuine bakery records were created or changed.

## Environment and access

- Frontend: `http://localhost:5173/` (Microsoft Edge).
- Frontend API target: `http://127.0.0.1:5002/api`; observed directly in DevTools Network.
- Backend ports 5001 and 5002 both returned healthy status; 5002 reported database ready and served the active frontend. Neither service was restarted or terminated.
- Existing login worked. The active role was Super Administrator with an assigned branch. Identifiers and names are omitted.
- Only one branch was available in the UI, so cross-branch comparison could not be exercised. The account list exposed only Super Administrator accounts; Branch Owner and regular branch-user permissions could not be tested.
- No designated disposable shift report, import workbook, inventory record, production draft, purchase order, or other write-test data was available. Mutating actions were left untouched.

## Test results

The 51 grouped checks below use one row per behavior group; a PASS means the visible behavior was exercised, not that every underlying business rule was independently audited.

| # | Feature/check | Result | Notes |
|---:|---|---|---|
| 1 | Frontend, active backend, health, login and database readiness | PASS | Frontend used port 5002; both backend health endpoints were healthy. |
| 2 | Branch Dashboard render | PASS | Financial cards/charts and investigation summary appeared. No business values are reproduced here. |
| 3 | Financial date filter and clearing filters | PASS | A one-day range applied; clearing restored the all-history view. |
| 4 | Daily, Weekly and Monthly chart controls | PASS | Each could be selected; chart content returned after a brief loading message. |
| 5 | Manual dashboard Refresh | PASS | Dashboard content returned. |
| 6 | Investigation summary | PASS | Status/severity summary was visible independently of the preview list. |
| 7 | Bounded dashboard investigation pagination | PASS | 20-item page size; Next advanced the preview. |
| 8 | Open Investigation Workflow and inspect finding details | PASS | Existing workflow and read-only detail view opened; no acknowledgment/status changes. |
| 9 | Shift Reporting Monitor page | PASS | Page and empty state loaded. |
| 10 | New Shift Report form opens | PASS | Default form rendered; no save or submit. |
| 11 | Review queue page | PASS | Page loaded with its current empty state. |
| 12 | Import file selection and workbook preview | BLOCKED | No synthetic workbook was available; no file was uploaded. |
| 13 | Imported finding list pagination | PASS | Existing workflow advanced to the next findings page. |
| 14 | Finding detail and affected-row view | PASS | Read-only detail opened. |
| 15 | Source-row search and restore | PASS | Safe no-match search returned empty; clearing and applying restored the paged source-row view. |
| 16 | Individual and bulk finding acknowledgment | BLOCKED | These change genuine historical review state; no disposable import was available. |
| 17 | POS product listing | PASS | Catalog loaded. |
| 18 | POS product search | PASS | A nonmatching query produced an empty state; clearing restored products. |
| 19 | POS category filtering | PASS | All/Bread/Cake controls were exercised; filtered states matched the visible unassigned category data. Other category contents were not independently validated. |
| 20 | POS product selection, quantity, totals and cart clear | PASS | Local cart changed and was returned to empty; no sale was completed. |
| 21 | Empty-cart checkout validation | PASS | Checkout was disabled for an empty cart; no transaction was submitted. |
| 22 | Shift report filter combinations | NOT TESTED | Current listing was empty; filters were not changed. |
| 23 | Morning/Night selection behavior | NOT TESTED | The form opened at its default shift; alternate shift behavior was not exercised. |
| 24 | Create/save/edit/submit a shift report | BLOCKED | No disposable report was available; genuine report creation/submission was avoided. |
| 25 | Approve/reject/correction workflows | BLOCKED | No disposable report was available; no review action was submitted. |
| 26 | Inventory Stock Overview | PASS | Page loaded. |
| 27 | Ingredients listing and search | PASS | Listing loaded; safe no-match search and reset worked. |
| 28 | Products listing and search | PASS | Listing loaded; safe no-match search and reset worked. |
| 29 | Inventory Transactions | PASS | Page loaded. |
| 30 | Daily Inventory Check view | PASS | Page loaded; save was not invoked. |
| 31 | Inventory Breakdown view | PASS | Page loaded; save was not invoked. |
| 32 | Production Orders | PASS | Page loaded. |
| 33 | Recipes & BOM | PASS | Empty state loaded. |
| 34 | AI Suggestions | PASS | Suggestions page loaded; draft-order controls were not invoked. |
| 35 | Create production draft/order | BLOCKED | No disposable production workflow was available. |
| 36 | Purchase Orders | PASS | Page loaded with its current empty state. |
| 37 | Suppliers | PASS | Page loaded with its current empty state. |
| 38 | MRP Engine | PASS | Page loaded with its current empty state. |
| 39 | Forecasting | PASS | Page loaded with its current empty state. |
| 40 | Analytics | PASS | Page and empty cards/states loaded. |
| 41 | Branch list, search and opening branch dashboard | PASS | Only one branch was available. |
| 42 | Own-branch dashboard navigation rule | PASS | Own-branch view did not show an “All branches” back button. |
| 43 | Super Administrator cross-branch oversight | BLOCKED | Only one branch was registered/visible. |
| 44 | Branch Owner and regular-user restrictions | BLOCKED | No account for either role was available; no accounts were created. |
| 45 | Settings tabs and visible account roles | PASS | Existing settings tabs and account list were viewed; no settings were saved. |
| 46 | Notifications bell | FAIL | Clicking the header bell twice produced no panel, notification list or empty state. See BUG-001. |
| 47 | Sidebar expansion/collapse | PASS | Sidebar was expanded for navigation and collapsed state was observed during navigation. |
| 48 | Browser Back/Forward | PASS | Back and Forward returned to the expected adjacent routes. |
| 49 | Repeated route navigation | PASS | Three cycles each through Shift Reports, Inventory, and Global Dashboard with return to Branch Dashboard: 18 route transitions. No freeze or stuck loading state observed. |
| 50 | Network requests and console inspection | PASS | Updated APIs responded; no failed API request or uncaught exception observed. One DOM nesting warning was recorded as BUG-002. |
| 51 | Sustained CPU/heap and other-tab responsiveness profile | BLOCKED | No CPU/heap profile or controlled other-tab responsiveness measurement was captured. |

POS-specific transaction history was not exposed in the visited POS view; the separate Inventory Transactions page was available and loaded. No screenshot files were exported: the active Computer Use interface exposed in-session screenshots but no supported save-to-evidence-folder operation.

## Browser and API performance observations

Measurements below came from the actual Edge DevTools Network panel. Durations are client-observed request timing, not isolated server or database duration. Most dashboard requests returned HTTP 304, so these observations do not reveal the uncached response body size.

| Request | Observed status and transfer | Observed duration |
|---|---|---:|
| Branch dashboard with monthly granularity | 304; 969 B transferred | about 412 ms initially; about 215 ms after manual refresh |
| Investigation summary | 304; 967 B transferred | about 319 ms initially; about 236 ms after refresh |
| Investigation page (`offset=0`, `limit=20`) | 304; 969 B transferred | about 343 ms initially; about 315 ms after refresh |
| Health | 200; 90 B resource / about 1.1 KB transferred | about 14–15 ms |

The app appeared responsive throughout the observed navigation. No freeze was reproduced. A single Edge tab memory indicator was approximately 177 MB; it is only a snapshot and not a before/after or leak measurement. CPU utilization, heap growth, long-task duration, JSON parse time, and other Edge tab responsiveness were not measured. No dashboard body-size benchmark was captured because the active responses were 304s.

DevTools showed two dashboard/summary/page request sets corresponding to dashboard navigation and the explicit Manual Refresh. No duplicate request within one navigation was identified. An apparent “Loading branch operations…” message after changing chart interval cleared in under roughly one second.

## Console and defects

- No failed API requests or uncaught JavaScript exception were seen during captured navigation.
- On `/shift-reports/new`, React emitted a DOM nesting warning: a `<div>` was rendered under a `<p>`. The stack referenced `src/components/ui/badge.jsx` and `src/pages/ShiftReportForm.jsx`. This was a warning, not an observed crash. See BUG-002.
- The notification bell no-op is recorded in BUG-001.

## Overall conclusion and limits

The requested read-only routes and navigation paths were exercised, and the bounded dashboard finding preview paginated successfully. Edge remained usable during the tested session, including 18 dashboard round trips, but this does **not** establish that the reported freeze is resolved: no controlled long-duration stress run, CPU/heap profile, or other-tab responsiveness test was performed. Write workflows were blocked to protect genuine records. Cross-branch and non-admin role behavior could not be verified with the available account/branch data.

Evidence files: [QA bug registry](QA_BUG_REGISTRY.md), [test progress](QA_TEST_PROGRESS.md). No source, configuration, database, financial, or bakery records were changed.
