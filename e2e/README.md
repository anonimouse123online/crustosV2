# Crustos E2E runner

`python run_e2e.py` starts a disposable PostgreSQL cluster, applies the existing Prisma migrations, seeds synthetic branches and accounts, starts the existing backend and Vite frontend, then runs the Python Playwright suite. `python run_e2e.py --headed` shows Chromium. The disposable database is named `crustos_v2` only because the current backend startup guard requires that local database name; it runs on a runner-selected port in a fresh temporary cluster and is removed when the run ends. The runner does not connect to or stop the machine's normal PostgreSQL service.

## Visible Selenium runner

`python run_e2e_selenium.py --browser chrome --slow-mo 700` runs the same isolated-stack setup in a visible, maximized Chrome window. Microsoft Edge is also supported with `--browser edge`. On Windows, the selected browser must be installed. Selenium Manager resolves its matching WebDriver. The default slow-motion delay is zero milliseconds.

The Selenium suite reuses the 13 non-security scenarios from the Playwright suite. It does not run the expired-token, cross-branch access-control, or negative-price security checks. Selenium reports are written as Markdown, JSON, and JUnit files alongside failure screenshots and service logs under `e2e/artifacts/run-<timestamp>-<id>-selenium/`. The original Playwright tests and `python run_e2e.py` remain available while the Selenium run is reviewed.

## Prerequisites

- Node/npm dependencies already installed for the Crustos repository (`node_modules` at the root and `backend/node_modules`).
- PostgreSQL 15+ server tools including `initdb`, `pg_ctl`, and `createdb`. On Windows, set `CRUSTOS_E2E_PG_BIN` to PostgreSQL's `bin` directory when it is not installed under `C:\Program Files\PostgreSQL\<version>\bin`.
- Python 3.10+ with packages from `requirements-e2e.txt` and the Playwright Chromium browser.

```sh
python -m pip install -r requirements-e2e.txt
python -m playwright install chromium
python run_e2e.py
python run_e2e.py --headed
```

The runner chooses isolated ports and overrides the test database URL, JWT secret, API origin, and Vite API base URL. It seeds an account for each current application role and suppresses `GROQ_API_KEY` for synthetic import tests. Do not set a database override; the runner intentionally creates the database itself and refuses to use an external URL.

Each run writes `report.md`, `report.json`, `junit.xml`, browser failure screenshots, and frontend/backend logs to `e2e/artifacts/run-<timestamp>-<id>/`. The seeded credentials are generated per run and are not printed or included in reports. Tests execute serially against one synthetic database, then all runner-started processes and the temporary database cluster are stopped.

The negative selling-price scenario is a regression check. Source inspection shows the product form does not set a nonnegative `min` and the generic product create route does not apply a price schema, so this test may report a real failure until the rule is implemented. If it is accepted during a run, the test removes that synthetic record before failing.

The suite uses actual browser actions for application workflows. The login scenario signs in through the UI; subsequent scenarios restore the short-lived token created for each synthetic role to avoid repeatedly submitting credentials and tripping the application's 300-requests-per-minute API limit. The runner paces scenarios only when Crustos' response headers report that the current rate-limit window is nearly exhausted. Authenticated API reads verify saved records and branch stock; negative permission and duplicate-prevention checks make synthetic API requests from the browser's request context.

## Findings from the current codebase

The E2E suite has exposed the following behaviors; they are left as test failures so they remain visible:

- The product form sends blank optional integer values and `POST /api/products` returns HTTP 500 (the backend log reports a Prisma integer-field validation error).
- The product API accepted a valid-shaped synthetic request with `sellingPrice: -0.01` and returned HTTP 201. The test deletes that synthetic product before reporting the failure.
- A branch owner's self-confirmation writes a `self_confirmed` history event, but the report detail response returned `selfConfirmed: false` in the observed run.
- Shift report pages emit React `validateDOMNesting` warnings for a `div` nested inside a `p`. These are recorded in the report as browser warnings; uncaught page errors and other console errors still fail the scenario.

The concurrent-submission scenario also observed a Prisma P2034 serialization conflict returned as HTTP 500 instead of the expected HTTP 409. It verifies that the transaction still leaves one report and one submitted audit event, even when the response status is wrong.
