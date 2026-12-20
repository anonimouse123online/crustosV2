# CRUSTOS V2 Cleanup Final Report

**Completed:** 2026-11-08 (Asia/Manila)  
**Approved scope:** `CLEANUP_DELETION_MANIFEST.json`, 616 rows  
**Real bakery data imported:** No

## Cleanup result

All 616 manifest rows were deleted in one serializable PostgreSQL transaction. The transaction checked the expected IDs, per-table counts, branch identities, administrators, audit history, and backup hash before deleting; deletion counts were checked before commit. A failure would roll the transaction back. No tables, schema, migrations, routes, or authentication records were removed beyond the manifest.

The three removed branches were:

| Branch | Code | ID |
|---|---|---|
| Crustos Demo — Main Bakery | `CRUSTOS-DEMO-V1-MAIN` | `cmvtkzxfy0000vrqokvrnibow` |
| Crustos Demo — Downtown Outlet | `CRUSTOS-DEMO-V1-DOWNTOWN` | `cmvtkzxg70001vrqoka5n8sse` |
| kurt sample | `123` | `cmvwbfe0g0001vrgkrbxyanmm` |

Biasong remains the only bakery branch: ID `cmvwbzd7c0001vr1guyujnxuo`, code `11`. It is the configured default branch. The company display name is `Panaderia`.

Preserved administrator accounts:

| Username | ID | Role | Branch assignment |
|---|---|---|---|
| kurt | `cmvtjtru80000vroonhnmqsr3` | Super Administrator | Unassigned (global administrator) |
| kurt1 | `cmvtkahyc0000vrhc8xzei8jr` | Administrator | Biasong (`cmvwbzd7c0001vr1guyujnxuo`) |

All four audit events remain unchanged. Two retain scalar references to the deleted `kurt sample` branch ID; the backup preserves the prior branch mapping. One essential application settings row remains.

## Deleted row counts

The approved manifest was the deletion source of truth. Counts below are table rows; shared/unassigned catalog records are included because the user confirmed the database contained sample/test operational data only.

| Table | Deleted | Branch scope |
|---|---:|---|
| Branches | 3 | Two Crustos demo branches; `kurt sample` |
| Staff users | 1 | `kurt12345`, assigned to `kurt sample` |
| Products | 16 | 15 shared; 1 `kurt sample` |
| Ingredients | 19 | Shared |
| Suppliers | 6 | Shared |
| Recipes | 15 | Shared |
| Recipe ingredients | 95 | Shared |
| Inventory transactions | 27 | Crustos Demo — Main Bakery |
| Inventory checks | 18 | Crustos Demo — Main Bakery |
| Inventory breakdowns | 30 | 15 Main Bakery; 15 Downtown Outlet |
| Production orders | 15 | 8 Main Bakery; 4 Downtown Outlet; 3 `kurt sample` |
| Purchase orders | 9 | 7 Main Bakery; 2 `kurt sample` |
| Purchase order items | 36 | 34 Main Bakery; 2 `kurt sample` |
| Sale transactions | 97 | 72 Main Bakery; 25 Downtown Outlet |
| Sale items | 194 | 145 Main Bakery; 49 Downtown Outlet |
| Shift reports | 4 | Biasong |
| Shift expenses | 4 | Biasong |
| Shift report product sales | 4 | Biasong |
| Shift report images | 1 | Biasong |
| Shift report revisions | 6 | Biasong |
| Shift report events | 16 | Biasong |
| **Total** | **616** | |

The manifest has zero deletions for branch inventory balances, forecasts, shift cash movements, sales adjustments, users, activation tokens, and other unlisted tables.

## Final database counts

Counts were queried from PostgreSQL after cleanup and again after the spreadsheet preview request. No preview writes occurred.

| Module / table group | Remaining | Branch breakdown |
|---|---:|---|
| Branches | 1 | Biasong 1 |
| Staff users | 2 | Biasong 1; global/unassigned admin 1 |
| Products | 0 | Biasong 0 |
| Ingredients | 0 | Biasong 0 |
| Suppliers | 0 | Biasong 0 |
| Recipes and recipe ingredients | 0 | Biasong 0 |
| Shift reports, report lines, expenses, images, revisions, events | 0 | Biasong 0 |
| POS sales and sale items | 0 | Biasong 0 |
| Inventory balances, transactions, checks, breakdowns | 0 | Biasong 0 |
| Production orders and components | 0 | Biasong 0 |
| Purchase orders and items | 0 | Biasong 0 |
| Forecasts | 0 | Biasong 0 |
| Account activation tokens | 0 | — |
| Account audit events | 4 | Preserved |
| Essential app settings | 1 | Preserved |
| Prisma migrations | 11 | Preserved schema history plus additive spreadsheet import jobs migration |

## Backup and verification

- Backup: `backups/crustos-v2-pre-cleanup-20261108-091849.dump` (831,917 bytes)
- SHA-256: `df799f694620988bc2c411d60df1bbbb363927fff41f60b81e92fa3cc7b12308`
- Restore verification: the complete archive restored with `--exit-on-error --single-transaction` into an isolated temporary PostgreSQL cluster; restored branch, shift report, sales, audit, and migration counts matched the source backup. The temporary cluster was stopped and removed.
- API health: database ready; `demoData=false`.
- Authentication/authorization smoke: preserved `kurt1` authenticated and resolved to Biasong; access to a deleted branch was denied (403); branch dashboard showed Biasong only.
- Module smoke: products, ingredients, suppliers, recipes, purchasing, production, sales, inventory, forecasts, and Shift Reports returned empty collections.
- Startup seeding: demo data is not seeded by application startup. The demo seed remains an explicit `db:seed-demo` command only.

## Validation

- Backend tests: **79 passed, 0 failed, 2 skipped**. The skips are the disposable PostgreSQL acceptance suite and opt-in live Groq contract.
- Frontend tests: **49 passed, 0 failed**.
- Production build: succeeded. Vite reported the existing advisory that a minified JavaScript chunk exceeds 500 kB.
- Spreadsheet worker upload/review/row correction smoke passed with a temporary generated one-row fixture; it was removed, and import confirmation smoke created one draft/report/product and then removed all fixture records. No July bakery rows were imported.

## Spreadsheet import implementation

The Shift Reports page now accepts XLSX, XLS, and CSV workbooks. Large uploads are stored as persistent PostgreSQL import jobs and parsed in bounded-concurrency worker threads. Jobs retain source bytes, parsed values, mapping/provider metadata, row source locations, and corrections. The UI polls persisted progress, supports row search/sort/pagination and edits, and requires an explicit Confirm Import action. Confirmation creates products only with visible initial-price approval and imports historical product lines into draft Shift Reports through a serializable transaction; payment totals remain absent, and current inventory/POS transactions are unchanged. See [IMPORTER_GUIDE.md](/C:/Users/Kurt%20Paul/crustosv.2/IMPORTER_GUIDE.md) for use, limitations, and database migration notes.

The original July workbook was parsed locally without persistence: 6 sheets, 182 product rows, six shifts from July 29 through July 31, 2026, ₱19,451 line sales, 43 product candidates, seven delivery/return reviews, and one price variance. It contains no individual POS/payment methods, supplier/purchase orders, or production orders. Payment totals are absent, so reports remain drafts. The source covers three days rather than a full month.

Groq uses the backend-only `GROQ_API_KEY`, `GROQ_TEXT_MODEL`, strict structured output, bounded structural samples, and deterministic source values. Unit/contract tests mock the provider. **A real Groq key is not configured**, so a live Groq request and the live July AI acceptance case were not run; UI status truthfully shows manual/deterministic fallback until configured. The [SheetJS Node.js installation guide](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/) and [Groq supported models](https://console.groq.com/docs/models) document the selected tooling/model IDs.

Final PostgreSQL check after synthetic smoke fixtures were removed: products and all operational tables remain at zero; Biasong, both administrators, all four audit events, and the essential settings row remain. No real bakery data was inserted.
