# CRUSTOS V2 database cleanup preview

**Status: preview only. No database records have been deleted or updated.**

Database inspected: local PostgreSQL database `crustos_v2`, schema `public`.

## Verified backup

- File: `backups/crustos-v2-pre-cleanup-20261108-091849.dump`
- Format: PostgreSQL custom archive
- Size: 831,917 bytes
- SHA-256: `DF799F694620988BC2C411D60DF1BBBB363927FFF41F60B81E92FA3CC7B12308`
- Verification: `pg_restore --list` succeeded (226 archive entries, 31 table-data entries). I then restored the complete archive with `--exit-on-error --single-transaction` into a separate, temporary UTF-8 PostgreSQL cluster. Restored counts matched the source: 4 branches, 4 shift reports, 97 sales, 4 account-audit events, and 10 migrations. The temporary cluster was stopped and removed; the live database was not modified.

## Branch disposition

| Branch | Code | ID | Preview disposition |
|---|---|---|---|
| Crustos Demo — Main Bakery | `CRUSTOS-DEMO-V1-MAIN` | `cmvtkzxfy0000vrqokvrnibow` | Demo branch; delete after approval |
| Crustos Demo — Downtown Outlet | `CRUSTOS-DEMO-V1-DOWNTOWN` | `cmvtkzxg70001vrqoka5n8sse` | Demo branch; delete after approval |
| kurt sample | `123` | `cmvwbfe0g0001vrgkrbxyanmm` | Test branch; delete after approval |
| Biasong | `11` | `cmvwbzd7c0001vr1guyujnxuo` | Preserve as the real branch |

## Business record deletion counts

All current operational records are included because the owner stated this database has no real production data. Rows are grouped by their owning branch; shared catalog rows with no branch assignment are shown as shared. Empty tables are omitted. The table mapping follows the Prisma schema and foreign-key relationships.

| Table / records | Crustos Demo — Main | Crustos Demo — Downtown | kurt sample | Biasong | Shared / unassigned | Total |
|---|---:|---:|---:|---:|---:|---:|
| `products` | 0 | 0 | 1 | 0 | 15 | 16 |
| `ingredients` | 0 | 0 | 0 | 0 | 19 | 19 |
| `suppliers` | 0 | 0 | 0 | 0 | 6 | 6 |
| `recipes` | 0 | 0 | 0 | 0 | 15 | 15 |
| `recipe_ingredients` | 0 | 0 | 0 | 0 | 95 | 95 |
| `inventory_transactions` | 27 | 0 | 0 | 0 | 0 | 27 |
| `inventory_checks` | 18 | 0 | 0 | 0 | 0 | 18 |
| `inventory_breakdowns` | 15 | 15 | 0 | 0 | 0 | 30 |
| `production_orders` | 8 | 4 | 3 | 0 | 0 | 15 |
| `purchase_orders` | 7 | 0 | 2 | 0 | 0 | 9 |
| `purchase_order_items` | 34 | 0 | 2 | 0 | 0 | 36 |
| `sale_transactions` | 72 | 25 | 0 | 0 | 0 | 97 |
| `sale_items` | 145 | 49 | 0 | 0 | 0 | 194 |
| `shift_reports` | 0 | 0 | 0 | 4 | 0 | 4 |
| `shift_expenses` | 0 | 0 | 0 | 4 | 0 | 4 |
| `shift_report_product_sales` | 0 | 0 | 0 | 4 | 0 | 4 |
| `shift_report_images` | 0 | 0 | 0 | 1 | 0 | 1 |
| `shift_report_revisions` | 0 | 0 | 0 | 6 | 0 | 6 |
| `shift_report_events` | 0 | 0 | 0 | 16 | 0 | 16 |
| **Operational record total** | **326** | **93** | **8** | **35** | **150** | **612** |

The four operational tables not shown above are already empty: `branch_inventory_balances`, `production_order_ingredients`, `shift_cash_movements`, and `shift_sales_adjustments`. `forecasts` is also empty.

## Related rows and accounts

- Preserve all 4 `account_audit_events` unchanged, including the two events that reference `kurt sample`. The table has no branch foreign key; after branch removal those two immutable records retain the original branch ID, and the verified pre-cleanup backup retains the branch-to-ID mapping.
- Delete the sample branch owner account `kurt12345` (`kurt123`, role `owner`, staff ID `cmvwdc3wm0001vr5wz3x4lhpj`), which is assigned to `kurt sample` and is also that branch's owner. No activation tokens exist.
- Preserve the unassigned `kurt` admin (`cmvtjtru80000vroonhnmqsr3`) and the Biasong `kurt1` admin (`cmvtkahyc0000vrhc8xzei8jr`).
- Preserve the `app_settings` row (`cmvtkzxku007qvrqobigmn9zi`), but clear its demo branding and point its default branch to Biasong: company name `Panaderia`, default branch `Biasong` (`cmvwbzd7c0001vr1guyujnxuo`). No other application settings will be changed.
- Preserve database structure, migrations, API, frontend, auth/RBAC, and the Biasong branch configuration.

Revised proposed deletion total: **616 rows** (612 operational records, 1 sample staff account, and 3 demo/test branches). This corrects the earlier 618-row preview by preserving both audit events for `kurt sample`; all 4 audit records are retained unchanged. The one app-setting row is proposed for update and retention.

## Record-level sample evidence and unresolved item

- All 16 products carry a demo/test marker: 15 shared products have the `CRUSTOS-DEMO-V1` SKU prefix and fictional-demo description; the remaining product is `Pandesal - Demo Test` (`DEV-KS-PANDESAL-001`, `[DEMO-SEED]`). Eighteen of 19 ingredients carry the demo SKU prefix. The remaining unreferenced ingredient is `dd` (`22`, ID `cmvwhy2vo0000vrisbxcfdaby`), zero stock, with no recipe, purchase, inventory, or balance references; its name/SKU are test-like but it has no explicit marker.
- Sales, purchase orders, and production orders on the two formal demo branches carry `CRUSTOS-DEMO-V1` identifiers/notes. All 6 master records on `kurt sample` (one product, two purchase orders, three production orders; plus 2 purchase-order line items) are marked `DEV-KS` / `[DEMO-SEED]`.
- Twenty-three inventory purchase-receipt movements have no demo marker of their own, but each references one of the explicitly marked demo purchase orders on the Main Bakery branch. The other four inventory transactions, all inventory checks, and all inventory breakdowns carry demo markers.
- The 35 Biasong shift-report rows do **not** have a demo marker. They belong to four reports entered by `kurt1` for November 6–7, 2026; two are submitted and two approved, with reported totals of PHP 216, PHP 200, PHP 200, and PHP 200:
  - `cmw4b5b0d0001vr5ghhfnsk2i` — Nov 6 morning, submitted, PHP 216, blank note.
  - `cmw4cju2r000hvr5g4pupbd9d` — Nov 6 night, submitted, PHP 200, blank note.
  - `cmw4fd0k5000vvr5g3a1t51o2` — Nov 7 morning, approved, PHP 200, note `sss`.
  - `cmw5na7bg000bvrrco4nfdhqs` — Nov 7 night, approved, PHP 200, note `sfddsf`.

  These four parent reports account for all 35 proposed Biasong deletions (including expenses, product sales, one image, revisions, and events). They appear test-like, and the owner stated the database contains no real production data, but database contents alone cannot prove those rows are sample data. This is the principal confirmation risk in the full wipe.

## Validation results

- Frontend: **49 passed, 0 failed**.
- Backend: **65 passed, 0 failed, 1 skipped**. The skipped test is the database-backed acceptance test, which requires a disposable acceptance database. Unit tests covering branch assignment, cross-branch denial, and branch-scoped reporting passed.
- Demo seeding is not called during application startup. It is only available through the explicit `db:seed-demo` command.

## Seeding and import readiness

The application startup path does not invoke the demo seeder. Demo insertion is available only through the explicit `db:seed-demo` command; therefore, no startup seeding change is needed. CSV import controls exist for supported bulk endpoints. XLSX BOM import is currently unavailable, and no import is being run as part of this cleanup preview.

## Approval gate

No cleanup has been run. After you approve this preview, the cleanup can be executed in a transaction against the listed records, followed by the requested backend/frontend tests and branch-isolation checks.
