# CRUSTOS V2 — Batch 1 Authentication Test Report

**Run date:** 2026-11-12 (Asia/Manila)  
**Scope:** Batch 1 only. No test branch was created and Batch 2 was not started.

## Test setup

The frontend and backend were not running at the start. The configured database was local PostgreSQL `crustos_v2` on port 5432. A read-only aggregate check found two active administrator accounts and one Biasong-named branch, but no marked QA accounts. That database was left untouched; the backend startup path also runs import recovery and retention work, so it was not started against the populated database.

Testing used a separate UTF-8 PostgreSQL cluster on `127.0.0.1:5433`, database `crustos_v2`. The backend's 13 existing Prisma migrations were applied there. The isolated database began with zero staff accounts, branches, or settings. One Vite server ran on port 5173 and one API server on port 5001. The API health endpoint reported `status=ok`, `database=ready`, and `demoData=false`.

The first disposable cluster initialized with Windows code page encoding `WIN1252`; the initial migration stopped on the peso sign (`0xe2 0x82 0xb1`). That cluster was stopped without deleting its files. A fresh UTF-8 cluster was then initialized and all migrations succeeded.

Playwright drove one headless `chromium` browser context using the installed Microsoft Edge 157 Chromium executable. No Playwright workers ran concurrently. The Super Admin password was generated for this test, used only in memory, and not written to this report or registry. The browser token was also kept in memory for the logout replay check and was not recorded.

## Results

| Test | Status | Exact result |
| --- | --- | --- |
| Frontend readiness | PASS | `GET /` and `/login` returned 200; the Crustos login UI rendered. |
| Backend readiness | PASS | `GET /api/health` returned 200 with `database=ready`. |
| Empty login fields | PASS | Clicking Sign In with both fields blank produced no browser API request because both inputs were required. Direct `POST /api/auth/login` with empty values returned 400 validation failure. |
| Wrong password | PASS | The marked test Super Admin username with a deliberately incorrect password returned 401 and displayed `Invalid username or password`. |
| Unknown username | PASS | `codex_sample_data_unknown_20261112_2315` returned 401 and displayed the same generic error. |
| Correct Super Admin login | PASS | `POST /api/auth/login` returned 200 and the `Super Administrator` role label appeared. The Dashboard route loaded but displayed `This account has no valid operational bakery assignment. Ask an administrator to configure the account.` Account ID: `cmwdp2ch40000vrl4bm66vo35`. |
| Refresh persistence | PASS | After reload, the user remained authenticated, local token presence was true, and `GET /api/auth/me` returned 200. The token value was not printed or stored. |
| Super Admin API and navigation permissions | PASS | `GET /api/staff`, `/api/branches`, `/api/dashboard/global`, and `/api/settings` returned 200. Branches and Settings navigation were visible. The account has no operational branch, so branch-specific dashboard content was unavailable. |
| User management navigation | PASS | Settings → Users & Access loaded; Staff Accounts and Add Staff were visible. |
| Staff creation without a branch | PASS (negative validation) | The form allowed Save with “No branch”; `POST /api/staff` returned 400 `BRANCH_REQUIRED`, `A branch assignment is required for this role`. No staff row or activation token was created. Successful creation remains BLOCKED because no branch may be created in Batch 1. |
| Branch Owner permissions | BLOCKED | There was no isolated Branch Owner account. The supported owner assignment flow requires a branch, and creating the test branch is explicitly deferred to Batch 2. |
| Staff permissions | BLOCKED | Staff roles require a branch. The no-branch create request was rejected, and the test branch was not created. |
| Logout UI | PASS | `POST /api/auth/logout` returned 200, the local token was removed, and the login form appeared. |
| Server-side session termination | FAIL | Replaying the pre-logout bearer token against `GET /api/auth/me` returned 200. The API does not invalidate an otherwise-valid JWT on logout. |
| Protected page while logged out | PASS | Navigating to `/settings` after logout displayed the login form and did not render the Settings heading. |
| Browser console | FAIL | One `Failed to load resource: ... 404 (Not Found)` message occurred on page load. A direct `GET /favicon.ico` returned 404; `index.html` has no favicon declaration and `public/` contains only `manifest.json`. This is the likely source. Negative-test 401/400 responses also surfaced as console messages; no uncaught page errors were observed. |
| Backend logs | PASS | Pino logged the health, authentication, management, and validation requests. The Authorization header appeared as `[Redacted]`; no password or token value was exposed in the captured log output. |
| PostgreSQL verification | PASS | Read-only verification on port 5433 found one active marked admin, zero branches, and zero activation token rows. No password hash or token columns were selected. |

## Reproduction steps

1. Start a fresh UTF-8 PostgreSQL cluster on port 5433 and create the isolated `crustos_v2` database. Apply the repository's existing migrations. The cluster data directory is recorded in the registry.
2. Create the marked Super Admin with the existing `backend/src/scripts/setup-admin.js` setup flow. The username and generated ID are in the registry. Do not use credentials from the populated 5432 database.
3. Run one frontend on `127.0.0.1:5173` and one backend on port 5001, with the backend pointed only at the isolated port 5433 database.
4. In Playwright Chromium, open `/`, submit blank fields, submit a wrong password for the test admin, submit an unknown marked username, then submit the correct generated admin credentials.
5. Reload the authenticated dashboard and confirm the session remains active. Open Settings → Users & Access.
6. Fill the Add Staff form with the registered marked display name, unique username, and valid `.example.invalid` email; leave Assigned Branch at “No branch” and click Save. Observe the 400 `BRANCH_REQUIRED` response and verify no row was added.
7. Click Sign out. Confirm the browser token is gone and the login form is shown. While keeping the old token only in memory, call `GET /api/auth/me` with it; the API returns 200. Navigate to `/settings` without a token and confirm Settings content is blocked.

## Errors and evidence

- `POST /api/auth/login` with empty values: HTTP 400 validation failure.
- Wrong password and unknown username: HTTP 401, `Invalid username or password`.
- The test Super Admin was intentionally unassigned because Batch 1 cannot create a branch. The dashboard showed its no-operational-bakery message; global admin APIs and role navigation still worked.
- Branchless `POST /api/staff`: HTTP 400, code `BRANCH_REQUIRED`, message `A branch assignment is required for this role`.
- Post-logout replay of the old test JWT: `GET /api/auth/me` returned HTTP 200. This is the session termination failure.
- Missing icon: direct `GET /favicon.ico` returned HTTP 404. The page console reported one 404 on initial load.
- Before the isolated API was started, the initial dummy invalid-login probe failed with `net::ERR_CONNECTION_REFUSED`; the later live authentication tests ran against the isolated API.

Screenshots:

- [Initial login page](QA_EVIDENCE/01-login-page.png)
- [Login while API was initially unavailable](QA_EVIDENCE/02-login-api-unavailable.png)
- [Isolated QA login page](QA_EVIDENCE/03-qa-login-page.png)
- [Wrong password response](QA_EVIDENCE/04-wrong-password.png)
- [Successful Super Admin dashboard](QA_EVIDENCE/05-admin-dashboard.png)
- [Branchless staff account rejection](QA_EVIDENCE/06-staff-create-rejected-no-branch.png)
- [Logged-out login page](QA_EVIDENCE/07-logged-out.png) (the transient toast from the preceding rejected account attempt was still visible)

Supporting evidence: [sanitized Playwright results](QA_EVIDENCE/playwright-results.json), [service and database checks](QA_EVIDENCE/service-checks.txt), and [database row verification](QA_EVIDENCE/database-verification.txt).

## Data safety and stop point

The populated 5432 database was queried read-only for aggregate safety checks only. All login and UI tests used the isolated 5433 database. The registry records the only created account ID and all attempted usernames/emails; it contains no password, password hash, or token. No Biasong data was modified or deleted. The isolated database has no branch. After evidence capture, the frontend, backend, and temporary QA PostgreSQL process were stopped; both QA data directories remain on disk. No account or file cleanup was run. Batch 1 stops here.
