# Spreadsheet Import Operations

## Current design

The Shift Reports page accepts XLSX, legacy XLS, and CSV files up to the configured byte, sheet, and row caps. Multi-sheet workbooks are supported. The UI uploads original bytes and presents persisted job stages: Uploading, Queued, Parsing Excel, Groq AI Analysis (when configured), Validating, and Review Ready. Large jobs run in a worker thread with concurrency set to one by default; queued and processing jobs are recovered after a backend restart.

Excel values are parsed deterministically. Formula cells use cached calculated values, while formula text, number formats, exact cell addresses, sheet/row provenance, and original values are retained with the import job. Merged-cell values are expanded for row interpretation. Groq receives capped structural samples and representative cell samples, never the raw workbook. Its strict JSON maps are checked against observed sheet/header/column references. Groq cannot set values, choose the target bakery, or write business records.

The review grid loads no more than 250 rows per API page and initially displays 25. It supports product search, sorting, edits, totals recalculation, source row references, and delivery/return decisions. Corrections are recorded separately from original values. The final import preview identifies created draft Shift Reports and products; the source workbook/job remains linked through its import job ID and checksum.

Confirm Import is separate from Shift Report submission/approval. It revalidates the job, branch, values, amount reconciliation, duplicate product lines, and delivery/return review. It writes products in bulk and report lines in batches of 500 inside a serializable transaction. It creates only products and draft Shift Reports represented by the source, creates no POS transactions, payment/expense/supplier/procurement/recipe/production-order records, inventory movements, or forecasts, and leaves current stock unchanged. Shift Report lines retain historical opening, production, pull-out, ending, sales quantities, unit prices, and totals. Unavailable payments stay absent; report payment totals remain zero until normal staff review.

Product catalog rows are created only with the visible price approval checkbox. Existing product prices are never updated. If Groq did not return a successful provider response, the user must explicitly approve the deterministic/manual fallback. New Shift Reports still use the normal separate review lifecycle.

## Configure Groq

Set these values in the backend `.env`; do not put secrets in Vite/frontend environment files:

```dotenv
GROQ_API_KEY=your-server-side-key
GROQ_TEXT_MODEL=openai/gpt-oss-20b
GROQ_VISION_MODEL=qwen/qwen3.8-27b
GROQ_TIMEOUT_MS=15000
```

The prior `groq_api` variable remains a backwards-compatible fallback; `GROQ_API_KEY` takes precedence. The text model is checked against Groq model discovery before use. The supported text model provides strict structured output; the vision model supports image input. Embedded image and handwritten-note OCR is not currently enabled by this import workflow; keep such content for manual review. The workflow does not claim OCR was performed.

To exercise a real but minimal provider request, use a configured test key and set `GROQ_LIVE_TEST=1` before running `npm test`. The opt-in test sends only a short connectivity prompt and never prints the key. It was not run during this implementation because the backend had no configured Groq key.

## Limits and benchmark

Defaults: 50 MiB per upload, 250 worksheets, 50,000 data rows, Groq timeout 15 seconds, one concurrent background job. These can be adjusted with `IMPORT_MAX_FILE_BYTES`, `IMPORT_MAX_SHEETS`, `IMPORT_MAX_ROWS`, `GROQ_TIMEOUT_MS`, and `IMPORT_JOB_CONCURRENCY`; worker concurrency is capped at two, while one is recommended due to memory use.

Measured locally using generated XLSX workbooks, deterministic parsing plus distribution planning only; no database writes or Groq calls:

| Rows | File size | Parse | Plan | Total | Peak RSS |
|---:|---:|---:|---:|---:|---:|
| 1,000 | 0.43 MB | 0.30 s | 0.00 s | 0.30 s | 83 MiB |
| 10,000 | 4.32 MB | 1.41 s | 0.06 s | 1.46 s | 188 MiB |
| 50,000 | 22.21 MB | 6.85 s | 0.12 s | 6.97 s | 441 MiB |

SheetJS Community Edition reads XLS/XLSX workbooks in memory; this is not streaming XML parsing. The hard row/file limits and isolated single-worker processing bound the tested case, but memory-heavy files above 50,000 rows need splitting or a future streaming parser. Confirm Import uses bounded insert batches within one transaction; very large jobs may approach the configured database transaction timeout.

## Database migration

Migration `20261108110000_spreadsheet_import_jobs` adds the `spreadsheet_import_jobs` table with branch and creator foreign keys, source checksum uniqueness, uploaded workbook bytes, parsed review data, AI metadata, status/progress, and indexes for branch job history. It does not alter existing operational tables. Apply with `cd backend && npm run db:deploy` (or `npx prisma migrate deploy`).

## Current limitations

- No approved cross-workbook layout cache is implemented yet; each newly uploaded workbook job with Groq configured gets a live analysis request. Re-uploading the identical file returns its existing job and avoids a duplicate import.
- Manual fallback is available for deterministic recognized layouts; an unfamiliar workbook that cannot be parsed without AI currently fails to Review Ready if Groq is unavailable. A full visual manual column-mapping editor remains follow-up work.
- The source file, parsed rows, mapping metadata, and corrections are retained in PostgreSQL; a configurable archival/purge retention workflow is not implemented.
- Images are retained in the original file, not extracted/OCR'd into individual report rows.
- Cross-module distribution is deliberately limited to Product Catalog and Shift Report product lines because this source does not evidence payment, POS transaction, expenses, supplier procurement, ingredients/recipes, supplier, or production-order facts. Historical production and stock counts remain represented on Shift Report lines and do not post current movements.
- Live Groq response, provider usage cost, and the JULY-2026(3).xlsx AI acceptance result remain unverified without a configured API key. The July workbook was not imported.
