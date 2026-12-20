# CRUSTOS V2 — QA Test Progress

**Last updated:** 2026-11-13 (Asia/Manila)

## Batch status

| Batch | Scope | Status | Report |
| --- | --- | --- | --- |
| 1 | Authentication | Complete; one logout/JWT finding remains open; favicon 404 remains open and was not retested in Batch 2. | [QA_BATCH_01_AUTHENTICATION.md](QA_BATCH_01_AUTHENTICATION.md) |
| 2 | Live branches, dashboards and user access | Complete; 42 PASS, 4 FAIL, 0 BLOCKED. Database verified and all services stopped. | [QA_BATCH_02_BRANCHES_DASHBOARD.md](QA_BATCH_02_BRANCHES_DASHBOARD.md) |
| 3 | POS / inventory workflows | Not started. | — |
| 4+ | Later dedicated workflows | Not started. | — |

## Batch 2 environment

- QA-only database: "crustos_v2" on "127.0.0.1:5433", UTF8, system identifier "7707302179892393896".
- Frontend and API used ports 5173 and 5001; backend connection was verified against 5433. The original database on 5432 was not used for writes.
- The Batch 1 administrator was reused through the supported password-reset and activation routes. Test passwords, password hashes and tokens are not recorded.
- The marked primary branch, two additional QA branches, role accounts, and recovery-admin accounts are retained and listed in "QA_TEST_DATA_REGISTRY.json".
- Batch 2 identified backend 500s for invalid/cross-branch staff assignments, malformed Global Dashboard reporting-schedule alerts, and branch empty-state/duplicate-code messaging issues. Details and reproduction steps are in the Batch 2 report.

## Open items

1. Review whether logout must invalidate an already-issued JWT; Batch 1 replay returned HTTP 200 from "GET /api/auth/me" after logout.
2. The favicon 404 remains open from Batch 1; it was not retested or fixed in Batch 2.
3. Review the four Batch 2 failures listed in "QA_BATCH_02_BRANCHES_DASHBOARD.md".

Batch 2 is the current stop point. Batch 3 has not started.
