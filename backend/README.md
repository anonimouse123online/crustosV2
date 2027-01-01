# Crustos V2 API

Independent Express/PostgreSQL service on port 5001. The React app calls this API through `VITE_API_BASE_URL`; the backend contains no third-party application SDK calls.

## Setup

1. Create a dedicated local PostgreSQL database named `crustos_v2`.
2. Copy `.env.example` to `.env`; configure `DATABASE_URL`, a random `JWT_SECRET` of at least 32 characters, `PORT=5001`, and `FRONTEND_ORIGIN=http://localhost:5173`.
3. Run `npm install`, `npm run db:generate`, `npm run db:migrate`, and `npm run db:setup-admin`.
4. Run `npm run dev` and check `GET http://localhost:5001/api/health`.

## Routes

Protected routes require `Authorization: Bearer <token>`.

- Authentication: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- CRUD: `/api/branches`, `/api/products`, `/api/ingredients`, `/api/suppliers`, `/api/recipes`, `/api/purchase-orders`, `/api/staff`, `/api/inventory-checks`, `/api/inventory-breakdowns`, `/api/forecasts`
- Reads: `/api/sales`, `/api/inventory-transactions`; `POST /api/sales`; `POST /api/inventory-transactions`
- Bulk: `POST /api/:resource/bulk`; breakdowns also support `PATCH/DELETE /api/inventory-breakdowns/bulk` and `PUT /api/inventory-breakdowns/replace`
- Business operations: `POST /api/sales`, `POST /api/inventory-transactions`, `POST /api/purchase-orders/:id/receive`, `POST /api/planning/purchase-orders/draft`, `GET /api/dashboard`, `GET/PUT /api/settings`
- AI status: `GET /api/ai/status`
- Staff-requested, read-only AI planning suggestions: `POST /api/forecasting/ai-recommendations` with `{ "horizonDays": 7 | 14 | 30 }`. The server uses only the account's operational bakery. Suggestions cite supplied evidence and never write operational records. Without a configured Groq text model, the endpoint reports unavailable while the deterministic forecast remains available.
- Shift report image extraction: authenticated `PUT/GET/DELETE /api/shift-reports/:id/sales-image` and `POST /api/shift-reports/:id/sales-image/extract`. Images are limited to 10 MB and JPEG, PNG, or WebP. Extraction is explicitly requested, sends the attached image to Groq, and returns untrusted values for staff review; it does not save or submit the report.

RBAC is enforced by route and branch ownership checks. Staff use bcrypt password hashes and expiring signed JWTs. Sales and receipts use database transactions; receipts are idempotent. The admin setup command prompts for credentials and never seeds a fixed account.

The schema normalizes recipe ingredients, purchase lines, sale items, and legacy production ingredient snapshots. Production Orders are no longer exposed as an operational feature; historical Production Order tables and records remain intact. Purchase Order receipts update ingredient balances and write inventory transactions. Product stock is not defined in the source schema, so product movements are ledger-only pending a branch-level stock model.

XLSX BOM import is not implemented; the UI reports that limitation without sending the file. AI planning recommendations run only on an explicit staff request and are memoized for five minutes by bakery, model, and supplied facts. Groq API credentials and model configuration are backend-only (`groq_api`, `GROQ_VISION_MODEL`, and `GROQ_TEXT_MODEL`); never expose them through frontend `VITE_*` variables. Uploaded report images remain in the database until removed or covered by an approved retention policy. Branch-specific inventory semantics, reversals, and tax/discount compliance remain requirements to resolve before production use.
