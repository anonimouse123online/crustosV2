# Crustos V2

Independent bakery ERP built with React, Vite, and an Express REST API backed by PostgreSQL and Prisma. The frontend preserves the existing pages and visual design and calls only the local API.

## Local setup

Requirements: Node.js 20+ and PostgreSQL. Create a dedicated development database named `crustos_v2`; do not use production credentials or data.

1. Start the local PostgreSQL service. On this Windows setup: `Start-Service postgresql-x64-18` (run PowerShell elevated if required).
2. Create the database if it does not exist: `& 'C:\Program Files\PostgreSQL\18\bin\createdb.exe' -U YOUR_LOCAL_USER crustos_v2`.
3. In `backend/`, copy `.env.example` to `.env`; set the local `DATABASE_URL`, a random `JWT_SECRET` of at least 32 characters, `PORT=5001`, and `FRONTEND_ORIGIN=http://localhost:5173`.
4. In `backend/`, run `npm install`, `npm run db:generate`, `npm run db:migrate`, and `npm run db:setup-admin` to create an administrator interactively.
5. In the repository root, copy `.env.example` to `.env` and set `VITE_API_BASE_URL=http://localhost:5001/api`.
6. In the repository root, run `npm install` and `npm run dev`.
7. In a second terminal, run `npm run backend:dev`. Check `http://localhost:5001/api/health`.

## Client demonstration dataset

After confirming this is the local development database and signing in with an existing administrator account, run `npm run db:seed-demo` from `backend/` to insert the fictional Crustos Demo Bakery dataset. The seeder is local-database-only, refuses to mix with unmarked business records, preserves staff accounts, and is idempotent. Its sample prices, supplier names, and transactions are fictional. It does not create login accounts or send data to third parties.

To remove only the marked demo dataset later, run `npm run db:remove-demo` from `backend/` with `CONFIRM_REMOVE_CRUSTOS_DEMO=YES` set for that command. Removal aborts if unmarked business records exist or a staff account references a demo branch. Existing administrator accounts are preserved.

The top bar shows a small “Demo Data” badge when the database setting identifies the demonstration dataset. Optional Groq Vision sales extraction and Groq text planning suggestions are available only when their backend models are configured. Staff request each AI operation explicitly; manual entry and the deterministic forecast remain available without Groq.

The PostgreSQL service may require an administrator password when creating the database. Supply your own local credential; no password or account is included in this repository. `GET /api/health` returns a separate database readiness status.

## Frontend and API

The React app uses server-verified JWT login and REST resources for branches, products, ingredients, suppliers, recipes, production orders, purchase orders, sales, inventory, staff, and settings. Protected requests use the JWT returned by `POST /api/auth/login`; logout clears the local token. API errors are surfaced to the existing page feedback.

Set `VITE_API_BASE_URL` for a non-default API origin. The default is `http://localhost:5001/api`.

## Current limitations

- Sales images are stored with their shift report until staff remove them or the report is otherwise retained/removed under the database policy. Requesting extraction sends the selected image to Groq; the UI discloses this before the action. Do not upload images that should not be shared with the configured provider.
- AI planning suggestions are review-only and reference supplied history, forecast, recipe, and inventory context. They never update inventory or create purchase/production orders. The deterministic forecast is independent and remains visible if AI is disabled, unavailable, or rejected.
- Groq credentials and model configuration belong only in the backend environment. Never put provider credentials in `VITE_*` variables.
- Shift Report XLSX import is available as a review-only preview. It groups daily product movement sheets into proposed Products, Shift Reports, and Inventory Breakdown records; it does not write to the database. When configured, the backend sends sheet names, headers, and up to three sample rows per sheet to Groq for interpretation. Configure `groq_api` and `GROQ_TEXT_MODEL` only in `backend/.env`; never put provider credentials in a `VITE_*` variable.
- The July workbook contains shift totals rather than POS transaction/payment details, so the preview does not fabricate POS transactions, cash totals, purchasing, or production orders. Staff must review and complete payment totals before imported Shift Reports could be submitted. XLSX BOM import remains unavailable.
- The source application does not define branch-level product stock. Product inventory movements remain ledger-only; ingredient stock changes on receipts and supported inventory movements.
- Former OAuth/MCP consent pages and hosted import functions were removed because the independent application has no replacement integration.

## Checks

From the repository root: `npm test` runs frontend regression tests and `npm run build` builds the app. From `backend/`: `npm test` runs backend regression tests, including mocked AI contracts. The isolated PostgreSQL acceptance test is skipped unless `CRUSTOS_RUN_DATABASE_ACCEPTANCE=true` and a dedicated localhost `crustos_v2_acceptance_test_<12 hex>` database URL are configured. Database generation and migrations are documented separately above.
