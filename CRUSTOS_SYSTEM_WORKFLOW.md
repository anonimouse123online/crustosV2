# Crustos V2 — System Workflow Diagnostic

**Inspection date:** 6 December 2026  
**Purpose:** Explain the current system in bakery-operational terms.  
**Scope:** Read-only review of the current working-tree application, API, data model, setup notes, importer guide, and checked-in QA notes. No application code was changed, and no browser write workflow was run for this diagnostic.

## 1. System overview

### Purpose

Crustos V2 is a bakery operations system for managing branches, staff, products, ingredient stock, point-of-sale transactions, production plans, purchasing, shift sales and cash reports, forecasts, and business summaries. The interface brands itself as “Panaderia ERP” in several places.

There are two separate ways to record sales:

1. **Point of Sale (POS)** records individual customer transactions and displays a receipt.
2. **Shift Reports** record a shift’s product counts, payment totals, expenses, cash count, and review status.

A POS transaction does not fill in a Shift Report, and Shift Report product counts do not create POS transactions. Staff enter the shift’s totals into the Shift Report separately.

### How it is organized

The browser app sends requests to a REST API. The API checks the signed-in user and bakery access before saving records in a PostgreSQL database. A user’s branch assignment determines the bakery used for most day-to-day work. Staff do not choose a different branch on each transaction.

Products can be shared or branch-scoped, but there is **no maintained branch finished-product stock balance**. Ingredient stock is tracked separately through branch balances and an inventory movement ledger.

### User roles and responsibilities

The application has five account roles.

| Role shown in the app | Responsibilities | Main limits |
|---|---|---|
| **Super Administrator** | Create and manage branches; assign a Branch Owner; create staff accounts; set company-wide defaults; view the Global Dashboard; perform operational work for the admin account’s assigned bakery. | A global overview does not grant write access to every branch. Branch operations require an assigned operational bakery. |
| **Branch Owner** | Run the assigned bakery; manage cashiers and production staff; maintain branch products and ingredients; manage inventory, purchasing, production orders, POS, reports, and planning; review and confirm shift reports. | Cannot create branches or managers. The owner’s Settings view supports user management; branch-specific configuration is limited. |
| **Branch Manager** | Run assigned-branch operations: POS, products, ingredients, inventory, production orders, purchase orders, forecasts, analytics, and personal shift reports. | Cannot open Settings, Branches, Global Dashboard, or the report review queue. Recipes are view-only. |
| **Cashier** | Record sales in POS; prepare and submit the cashier’s shift report; view their own reports and history. | No normal menu access to inventory, product management, production, purchasing, forecasting, analytics, settings, or report review. |
| **Production Staff** | View and update production-order status; read recipes and ingredient information; prepare their own shift report when assigned. | No POS access or report-review permission. Recipes are view-only. A button still links to the restricted AI Suggestions page. |

All five roles are allowed to create and submit Shift Reports. The application does not restrict that task to cashiers.

### Pages and modules

| Page or module | Who can open it | What it does and how it connects |
|---|---|---|
| **Login** | Signed-out users | Accepts username and password. On success, loads the role and bakery assignment and sends the user to a role-based landing page. |
| **Activate Account** | Invite recipients with a valid activation link | Lets a pending user set a password of at least 12 characters and activate the account. |
| **Dashboard** | All signed-in users | Admin, owner, and manager see their assigned bakery dashboard. Cashiers are sent to POS; production staff are sent to Production Orders. An admin/owner/manager without a valid operational assignment sees a warning. |
| **Global Dashboard** | Admin | Summarizes branches, stock warnings, production, purchase orders, and shift-report status across branches. Links to branch dashboards for oversight. |
| **Branch Dashboard** | Admin through Branches; owner/manager for their assigned branch | Shows branch metrics, staff, ingredient status, production and purchases, shift-report sales, reporting completeness, charts, and spreadsheet-import investigations. Approved financials are distinguished from provisional or unapproved information. |
| **Branches** | Admin | Add, edit, search, filter, and deactivate branches; assign an owner; open a branch dashboard. A branch includes a name, code, address, contact, manager-name field, and commissary flag. |
| **Settings** | Admin and owner | Admin can update company details, currency, receipt text, tax rate, default branch, and stock defaults, and manage users. Owners can manage users for their assigned bakery. |
| **Point of Sale** | Admin, owner, manager, cashier | Build a cart from active products, choose discount and payment method, enter cash tendered when relevant, complete the sale, and view an on-screen receipt. Saves a sale transaction, sale lines, and a product “sale” movement in the inventory ledger. |
| **Inventory — Stock Overview** | Admin, owner, manager | Shows verified ingredient balances and low/out-of-stock warnings; links to ingredient management. |
| **Inventory — Ingredients** | Admin, owner, manager; read access for production staff | Maintain ingredient definitions and verify opening stock and branch reorder/safety levels. Ingredient balances are branch-specific. |
| **Inventory — Products** | Admin, owner, manager | Maintain the product catalog used by POS, Shift Reports, production, and forecasts. Includes import/export controls. |
| **Inventory — Transactions** | Admin, owner, manager | Read and record ingredient or product movements such as receipts, production, adjustments, transfers, waste, or sales. Ingredient movements update branch stock; product movements are ledger records only. |
| **Inventory — Daily Check** | Admin, owner, manager | Record ingredient beginning and ending counts by date. Shows physical change; does not reconcile that change against the movement ledger or alter live stock. |
| **Inventory — Breakdown** | Admin, owner, manager | Maintain or import/export a separate product/date/AM-PM sheet. Its calculation is beginning plus produced minus pull-out equals balance. It is not the Shift Report carryover record. |
| **Production Orders** | Admin, owner, manager, production staff | Create and track planned product, quantity, date, and order status. Draft orders can be started; in-progress orders can be completed. |
| **Recipes & BOM** | Admin, owner, manager, production staff | Read recipe batch size, yield, instructions, and ingredient-per-batch details. Only admins can manage recipes in the interface. XLSX BOM import is unavailable. |
| **Production Planning Suggestions** (shown as “AI Suggestions” in the menu/button) | Admin, owner, manager | Shows deterministic recommendations derived from approved shift-report history and verified stock. A reviewed quantity can create a draft production order. This page does not call AI, schedule work, or deduct ingredients. |
| **Purchase Orders** | Admin, owner, manager | Create a draft order with supplier, delivery details, ingredient lines, quantity, and unit price; submit it; mark it received. Receiving updates ingredient balances and records receipt movements. The system does not send the order to the supplier. |
| **Suppliers** | Route allows admin, owner, manager | Lists supplier information. The page shows add/edit/delete controls to admins and managers, but the API allows supplier writes only for admins. Manager controls therefore fail; owners cannot write suppliers. |
| **MRP Engine** | Admin, owner, manager | Estimates ingredient needs from forecast demand, recipes, verified stock, safety stock, incoming purchase orders, and supplier data. Can create a draft PO; does not send an order. |
| **Demand Forecasting** | Admin, owner, manager | Runs a 7-, 14-, or 30-day demand forecast by product and shift from approved Shift Report history. POS sales are excluded. Optional AI planning is a separate, explicit request and requires backend configuration. |
| **Analytics** | Admin, owner, manager | Summarizes legacy POS sales, production status and weekly plan-versus-actual information, waste where actual completion quantities exist, and purchase-order status. POS data is distinguished from Shift Report data. |
| **Shift Reports** | All roles | Shows a role-scoped list/monitor, report status and totals, and a **New Shift Report** action. Admins and owners also have the review queue and spreadsheet import. |
| **Shift Report form** | All roles | Captures product movement and sales, payment totals, refunds/discounts/adjustments, expenses, cash movements, closing count, explanations, notes, and an optional sales image. Supports draft save and submit. |
| **Shift Report detail/history** | All roles, subject to record access | Shows report details, calculations, revision snapshots, and audit events. Admins/owners can review submitted reports. |
| **Spreadsheet Import** | Admin and owner | Uploads a workbook, displays detected rows/products and findings for review, then offers a separate confirmation action. Current importer code can create products and draft Shift Reports; normal report submission and approval follow later. |
| **Notifications bell** | All signed-in users | A bell button appears in the header, but there is no working notification panel/action. |

### How the modules connect

- Branch and staff setup determine who can see and operate on a bakery’s records.
- Products supply product choices and current selling prices for POS, Shift Reports, production, and forecasts.
- Ingredients and verified stock feed inventory warnings, MRP, and production planning. Purchase receipts and supported movements change live ingredient stock.
- Recipes connect products to ingredient quantities for planning and MRP. Completing a production order does not automatically consume ingredients.
- POS saves transaction-level sales and a product sale movement. It does not decrement finished-product stock or populate a Shift Report.
- Shift Reports are the main source for confirmed branch shift sales, product movement counts, cash reconciliation, report completeness, and forecasting history.
- Production Orders and Purchase Orders track their own statuses. A purchase receipt changes ingredient stock; production completion currently does not.
- Forecasting uses approved Shift Reports, not POS transactions. MRP and production suggestions use forecasts and stock information as planning inputs.
- Dashboards and Analytics combine these records while distinguishing POS totals, unapproved shift figures, and approved shift-report totals.

## 2. Step-by-step user workflows

### Common sign-in and sign-out

1. Open the app. A signed-out user sees **Login**.
2. Enter the account **username** and **password**, then select **Sign In**.
3. The API checks that the account is active and returns a signed, expiring login token. The browser stores it locally so a refresh can restore the signed-in session.
4. The app applies the role and bakery access. The user lands on Dashboard, POS, or Production Orders.
5. Use the sidebar to open permitted pages. A user without a valid operational bakery can sign in but cannot complete most branch operations.
6. Select the top-right **Sign out** icon to clear the browser token and return to Login.

Pending invitees open the one-time **Activate Account** link, enter and confirm a password of at least 12 characters, and select **Set password and activate**. The account creator sees the link in the app and must deliver it; automatic email delivery is not implemented in the observed flow.

### Super Administrator

1. Sign in. With an assigned bakery, the landing page is that bakery’s Dashboard. Without one, the page warns that an operational assignment is required for branch operations.
2. Open **Branches** and select **Add Branch**. Enter branch name and code; optionally enter address, contact number, manager name, and whether it is a commissary. Save. The branch is available for user assignment and oversight.
3. On the branch card, select **Manage/Assign Owner**. Enter the owner’s name, username, and optional email. In normal provisioning, the system creates a pending account and displays a one-time activation link. In development password-provisioning mode, a password can be set immediately.
4. Open **Settings → Company** and enter company/receipt details, currency, tax rate, and receipt footer. Select **Save Changes**.
5. Open **Settings → Branch & Stock Defaults** and enter the default branch and stock thresholds/default reorder and safety stock settings. Save changes.
6. Open **Settings → Users & Access → Add Staff**. Enter name, username, email if available, role, and branch. Create the account; use the displayed activation link if it is pending. Use the user list for edits, inactivation, activation resend, or password reset.
7. Open **Global Dashboard** to inspect cross-branch summaries. Search/select a branch and use **View Dashboard** for its operational summary. This is oversight; it does not grant write access to another branch.
8. For the admin’s assigned branch, use POS, Inventory, Production, Purchasing, Forecasting, Analytics, and Shift Reports as an operational user.
9. To confirm reports, open **Shift Reports → Review queue**, inspect the report, acknowledge it, add an explanation if there are material warnings, then confirm/approve.
10. Finish by reviewing the Dashboard and report statuses. There is no separate administrator day-close action.

### Branch Owner

1. If pending, open the activation link and set a password. Sign in; the assigned bakery Dashboard opens.
2. Open **Settings → Users & Access → Add Staff**. Add cashiers and production staff for the branch. Enter name, username, email if available, and role. Use the displayed activation link for pending accounts. The owner cannot add a manager account.
3. Open **Inventory → Products → Add Product**. Enter name, SKU/barcode if used, selling price, cost price, category, product type, unit, shelf life, and status. Save. Active products become available in POS and Shift Report product rows.
4. Open **Inventory → Ingredients → Add Ingredient**. Enter name, SKU, category, unit, cost/unit, reorder and safety stock, max/min order quantities, lead time, supplier, and status. Save.
5. If ingredient stock is not verified, select **Set up stock**. Enter physical quantities, reorder point, and minimum/safety level. Select **Review counts**, check the entries, then select **Confirm opening stock**. This establishes branch balances and an opening inventory movement.
6. For physical checks, open **Inventory → Daily Check**. Choose a date, review/enter beginning quantities, enter ending quantities, and select **Save Daily Check**. This preserves counts but does not adjust live stock.
7. To post an inventory movement, open **Inventory → Transactions → Record Transaction**. Choose item type, movement type, item, positive quantity, date, and notes; select **Save**. Ingredient balance changes according to the movement. Product movement remains ledger-only.
8. Open **Production → Production Orders → New Order**. Enter product, planned quantity/unit, planned date, notes, and draft status; save. Use the start action on a draft and mark an in-progress order completed when work ends. This changes order status only, not ingredient or product stock.
9. Open **Purchasing → New PO**. Select supplier, order/delivery dates, and ingredient lines with quantity and unit price. Save draft; submit when ready. When goods arrive, select **Mark Received**. The receipt updates ingredient balances. No supplier message is sent.
10. Open **Shift Reports → Review queue**. Select a submitted report and inspect product quantities, payment reconciliation, cash variance, notes, and attachments. Select **Begin review** then **Approve report**, or use **Confirm Report** if available. Acknowledge the review; if material warnings exist, enter an explanation. Correction or rejection requires a reason.
11. Open **Demand Forecasting**, select a horizon, and choose **Run Forecast**. Forecasts use approved report history. Optional AI planning requires a separate explicit request and backend configuration; it is advisory. Review MRP or production/purchase drafts before using them.
12. Review Dashboard or Analytics for confirmed sales, expenses, report completeness, stock warnings, production, and purchasing. Continue the next shift/day from those records.

### Branch Manager

1. Sign in and land on the assigned bakery Dashboard.
2. Review shift-report status, sales, ingredient warnings, production orders, and purchases. Use Dashboard date-range controls for the required period.
3. Maintain products or ingredients under **Inventory** as permitted. If opening ingredient stock is unverified, use **Ingredients → Set up stock**.
4. Record ingredient movements under **Inventory → Transactions** and physical counts under **Daily Check**. Remember, a daily check is not a stock adjustment.
5. Use **Production Orders** to create, update, start, and complete planned orders. Completion only changes the order status.
6. If responsible for a shift, create and submit a personal report through **Shift Reports → New Shift Report**. Managers can view their reports but cannot approve or confirm reports.
7. Use **Purchase Orders** to draft, submit, and receive ingredient orders. Supplier add/edit controls are visible to managers but are rejected by API permission checks.
8. Use **Forecasting** to run a 7/14/30-day forecast and optionally request AI recommendations. Use **Analytics** to inspect POS, production, and purchase summaries.
9. The manager finishes by submitting the report and checking operational records. A Branch Owner or Super Administrator confirms the report.

### Cashier

1. Sign in. The app opens **Point of Sale**.
2. Search/filter products. Select product cards to add them to the cart; use plus/minus controls to change quantity or remove an item.
3. Select a discount if applicable: none, senior, PWD, or promotional. For a promotional discount, enter a percent. POS calculates subtotal, discount, tax, and total using the company tax setting.
4. Select cash, GCash, Maya, card, or bank transfer. For cash, enter **Amount tendered**. Checkout is blocked if tender is less than the total. Review change.
5. Select **Complete Sale**. The server recalculates using current catalog prices and saves the transaction and item lines. An on-screen receipt shows the transaction number, items, discount, tax, total, and cash tender/change if relevant.
6. At shift close, open **Shift Reports → New Shift Report**. The bakery is assigned automatically. Enter the business date, morning/night shift, and optional start/end times. POS totals do not transfer automatically.
7. Add product rows and enter beginning, produced, pull-outs, delivery out, returns in, and ending balance. The form calculates quantity sold and line total. If there is no prior shift report, explain manually entered beginning stock.
8. Enter gross payment totals by payment method. Enter refunds, discounts, and described additions/deductions separately. Do not subtract discounts from payments and also record them as discounts.
9. Add expenses with category, description, amount, payment method/source, and notes. Mark whether cash came from the shift drawer. Enter other cash inflows/removals separately.
10. Enter opening cash and the physical **counted closing cash**. Review expected cash and variance. Enter a cashier explanation of at least three characters for any nonzero variance. Correct or explain negative product quantities.
11. Optionally attach a JPG, PNG, or WebP sales image up to 10 MB. AI extraction is optional and works only if configured; review extracted values before applying them.
12. Select **Save Draft** to continue later or **Submit Shift Report** to send it for review. Submission requires a cash count and required explanations. The report becomes Submitted, not final.
13. Open the report detail to review status/history. If the owner requests correction, edit the report and select **Resubmit for Review**.

### Production Staff

1. Sign in. The app opens **Production Orders**.
2. Review orders by product, planned quantity/date, and status. If responsible for entering an order, select **New Order**, enter product, planned quantity, unit, date, and notes, then save.
3. Use Start on a draft to mark it in progress. Use Complete when finished. The action changes order status; it does not capture actual output, waste, or ingredient use.
4. Open **Recipes & BOM** to expand and review batch size, yield, and ingredient quantities. Production staff cannot edit recipes.
5. If ingredient information is needed, open the Ingredients page directly at its permitted page route. Production staff can read that page, although Inventory is not shown in their sidebar. They do not have inventory transaction or Daily Check pages.
6. If assigned to complete the shift report, use **Shift Reports → New Shift Report**, enter product movements and shift totals, explain exceptions, and save/submit. Production staff cannot review or confirm reports.
7. The Production Orders page shows an **AI Suggestions** button, but the destination is restricted to admin, owner, and manager.

## 3. Daily bakery operations and correct order

### A. Set up the bakery once

1. An admin creates the branch and assigns an owner.
2. The owner/admin provisions user accounts and assigns their branch.
3. The owner/manager creates active products and ingredients. Product prices provide defaults for POS and Shift Report rows; ingredient units and thresholds support stock and purchasing.
4. The owner/manager verifies opening ingredient stock and branch reorder/safety levels. Missing/unverified balances are not treated as trusted zero stock.
5. Configure the reporting start date and enabled morning/night shifts before relying on Dashboard completeness. These schedule fields exist in branch data and the admin API, but the Branches screen has no schedule controls.

### B. Open and close the morning shift

1. Count finished products and enter each beginning quantity in the morning Shift Report. The form uses the previous calendar day’s night report ending quantities when available. Otherwise enter the physical count and explain it.
2. Track production, pull-outs, delivery out, returns in, and remaining stock through the shift.
3. Use POS for customer transactions if the bakery uses it.
4. At shift close, count remaining products and cash. Enter product movements, gross payments, refunds/discounts, expenses, cash movements, opening float, closing cash, and required explanations in the report.
5. Save draft or submit. Submission sends the report for review.

### C. Handover and close the night shift

1. Use the same business date for the night shift that began that evening. Beginning product quantities are prefilled from the same-date morning report when present.
2. Record night production, pull-outs, deliveries, returns, ending stock, POS transactions, payments, expenses, and cash movements.
3. Count closing products and cash, complete the night report, and submit it.
4. The next calendar day’s morning report looks back to the previous date’s night report. Cash opening float is entered manually for each shift; it does not carry automatically.

### D. Review and report

1. Admin/owner opens the Review Queue and checks product quantities, payment totals, cash variance, explanations, notes, and warnings.
2. The reviewer acknowledges the report and approves it. Material warnings require a reviewer explanation. The system records events and snapshots.
3. If correction is requested, the reporter edits and resubmits. If an approved report needs amendment, the approved record remains in history and the amendment request is recorded.
4. Dashboard sales remain provisional while the report is unconfirmed. Approved reports feed confirmed sales, reporting completeness, and forecasting.
5. A missing report is distinct from an approved report with zero sales. There is no single end-of-day close action; approval of all expected shifts is the nearest equivalent.

### Operation status

| Operation | Current behavior |
|---|---|
| Branch management | Implemented for admins: create/edit/search/filter/deactivate branches and assign owner. Day-to-day records are tied to an assigned bakery. |
| Product management | Implemented for admin/owner/manager. Active products support POS, reports, production planning, and forecasts. |
| Beginning inventory | Ingredient opening balances are verified from Ingredients → Set up stock. Product opening counts are separate per-shift report fields. |
| Morning/night shifts | Both supported. One report per branch, business date, and shift. Business date uses Manila logic; night date is its start date. |
| Sales recording | POS stores customer-level sales; Shift Report stores shift-level payments and item counts. No automatic transfer exists. |
| Remaining inventory | Shift Report ending balances capture remaining finished products. Ingredient balances use a separate inventory system. |
| Shift carryover | Product ending balances carry to the next shift when a previous report exists. The lookup does not require previous approval. Cash float is not carried. |
| Sales/inventory reconciliation | Shift Report compares gross payments to itemized product value and calculates product quantity from stock movements. It does not reconcile POS transactions automatically. |
| Discrepancy detection | Negative quantity sold, payment/product mismatch, missing cash count, and nonzero cash variance are flagged or require explanations. Any payment mismatch is flagged; there is no threshold. |
| Shift submission | Draft, submit, review, correction, rejection, and approval are implemented. Submitted is not confirmed. |
| Report confirmation | Admin/owner only. Acknowledgment and an explanation for material warnings are required. Self-confirmation is allowed and recorded; an independent reviewer cannot approve their own report. |
| Dashboard/reporting | Branch and global summaries are implemented. Confirmed totals depend on approved reports; schedule configuration affects completeness. |
| End-of-day | Partial. No single day lock/close, automatic cash carryover, or combined shift close is implemented. |
| History | Shift report revisions/events and approved snapshots are retained. Checks, movements, POS records, orders, and import jobs have history. Generic operations do not hard-delete most historical records. |

## 4. Fictional full-day scenario

The following example uses **Demo Oven Bakery** on **6 December 2026**. Figures are fictional, but calculations follow the current rules.

Assumptions:

- Pandesal sells for **₱3.00** each; Ensaymada sells for **₱25.00** each.
- Company tax is the default **12%**.
- No discounts or refunds.
- Morning opening balances are physical counts entered manually, with an explanation because no earlier shift report exists in this example.
- POS transactions are recorded separately, then totals are manually entered in Shift Reports.
- Liza is the morning cashier, Jun is the night cashier, and Maria is the owner who reviews both.

### Opening and morning

At opening, Liza counts the products. During the shift, staff bake, pull some products out, send some for delivery, and count what remains.

| Product | Beginning | Produced | Pull-outs | Delivery out | Returns in | Ending | Available | Calculated sold | Price | Product total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Pandesal | 12 | 18 | 1 | 2 | 0 | 5 | 12 + 18 − 1 − 2 = 27 | 27 − 5 = 22 | ₱3.00 | ₱66.00 |
| Ensaymada | 6 | 5 | 1 | 0 | 1 | 2 | 6 + 5 + 1 − 1 = 11 | 11 − 2 = 9 | ₱25.00 | ₱225.00 |
| **Morning total** |  |  |  |  |  |  |  | **31** |  | **₱291.00** |

Morning product-line value is **₱291.00**. Liza records a POS sale for 22 Pandesal and 9 Ensaymada:

- Product subtotal: ₱291.00
- 12% tax: ₱34.92
- Cash payment: **₱325.92**
- If the customer tenders ₱330.00, POS shows **₱4.08 change**.

POS saves its own transaction record. It does not copy the transaction into the Shift Report. Liza enters **Cash sales = ₱325.92** in the report and enters zero for other payments, refunds, discounts, and adjustments.

The report calculates:

- Net reported sales: ₱325.92 − ₱0 refunds − ₱0 discounts = **₱325.92**.
- Product-line total: **₱291.00**.
- Reconciliation difference: ₱325.92 gross payments − ₱291.00 product lines = **₱34.92**.
- The difference happens to equal tax in this example, but there is no separate tax field in the report. It is flagged as a mismatch and must be acknowledged/explained by the reviewer.

Liza starts with an opening cash float of ₱100.00 and records ₱20.00 of supplies expense paid in cash from the drawer. At close she counts ₱400.92.

- Expected cash: ₱100.00 opening + ₱325.92 cash sales − ₱20.00 drawer expense = **₱405.92**.
- Counted cash: **₱400.92**.
- Variance: ₱400.92 − ₱405.92 = **−₱5.00**, a shortage.

Liza enters a cashier explanation of at least three characters, such as “Counted after change payout.” A counted closing balance and any required explanation are needed before submission. Submission saves a Submitted report and its history.

### Owner review

Maria opens **Shift Reports → Review queue**, opens Liza’s report, and checks quantities, payment/product difference, expense, and shortage. The report has material warnings, so Maria acknowledges it and provides a reviewer explanation such as: “POS amount includes VAT; product lines show pre-tax item value. ₱5 shortage checked against cash count.” Maria approves it. The list shows Confirmed; the data status is approved.

Approval does not alter the entered counts or cash. It marks the report reviewed and allows approved values into confirmed reporting and later forecasts.

### Night shift

Jun opens a night report for **6 December 2026**. Beginning product quantities are prefilled from the morning’s ending stock: 5 Pandesal and 2 Ensaymada.

| Product | Beginning | Produced | Pull-outs | Delivery out | Returns in | Ending | Available | Calculated sold | Price | Product total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Pandesal | 5 | 15 | 1 | 1 | 2 | 4 | 5 + 15 + 2 − 1 − 1 = 20 | 20 − 4 = 16 | ₱3.00 | ₱48.00 |
| Ensaymada | 2 | 4 | 0 | 0 | 0 | 1 | 2 + 4 = 6 | 6 − 1 = 5 | ₱25.00 | ₱125.00 |
| **Night total** |  |  |  |  |  |  |  | **21** |  | **₱173.00** |

Jun separately records a POS GCash sale of 16 Pandesal and 5 Ensaymada:

- Product subtotal: ₱173.00
- 12% tax: ₱20.76
- GCash payment: **₱193.76**

Jun enters GCash sales of ₱193.76 in the Shift Report; no cash sales, expenses, refunds, discounts, or cash movements. Opening cash float is ₱80.00 and counted closing cash is ₱80.00.

- Net reported sales: **₱193.76**.
- Product-line total: **₱173.00**.
- Reconciliation difference: ₱193.76 − ₱173.00 = **₱20.76**.
- Expected and counted cash are both **₱80.00**; cash variance is **₱0.00**.

The night report still has a payment/product warning. Jun submits it. Maria acknowledges and explains the VAT/product-value difference, then approves it. The night ending quantities of 4 Pandesal and 1 Ensaymada can carry into the next morning.

### Full-day result

| Measure | Morning | Night | Day total |
|---|---:|---:|---:|
| Product quantity sold | 31 | 21 | **52** |
| Product-line value before tax | ₱291.00 | ₱173.00 | **₱464.00** |
| Gross payments entered | ₱325.92 | ₱193.76 | **₱519.68** |
| Net reported sales | ₱325.92 | ₱193.76 | **₱519.68** |
| Payment/product difference | ₱34.92 | ₱20.76 | **₱55.68** |
| Recorded expenses | ₱20.00 | ₱0.00 | **₱20.00** |
| Cash variance | −₱5.00 | ₱0.00 | **−₱5.00** |

Approved Shift Report financial sales are **₱519.68**, the sum of the two reports’ entered gross payments less refunds and discounts. The product movement calculation shows **52 units** and **₱464.00** at product prices. The **₱55.68** difference equals the included tax in this example, but the system does not identify it as tax. The owner explains it during confirmation.

Approved report sales minus recorded expenses equals ₱519.68 − ₱20.00 = **₱499.68**. This is not profit: ingredient costs, labor, overhead, and other accounting costs have not been deducted.

If the branch schedule expects both shifts from 6 December and both are approved, the dashboard can mark the day complete. If the schedule is missing or one shift is unapproved, reports can show figures while completeness remains false or unavailable. A zero-sales shift must be recorded; a missing report is not treated as zero.

## 5. Business rules and calculations

### Product movement and sales

For a counted product row:

**Available quantity = beginning + produced + returns in − pull-outs − delivery out**

**Quantity sold = available quantity − ending balance**

**Product line total = quantity sold × unit price**

Counts must be nonnegative whole numbers. Negative calculated sales are retained as an exception rather than forced to zero and require a discrepancy explanation before submission.

### Payments and reported sales

Gross payments are Cash + GCash + Maya + Card + Bank Transfer + Other Non-Cash.

**Net reported sales = gross payments − refunds − discounts + additions − deductions**

Net reported sales cannot be negative. Discounts must be entered separately and must not already be removed from payment totals. Cash refunds paid cannot exceed total refunds.

### Sales reconciliation

**Sales reconciliation difference = gross payment methods − product line totals**

This comparison uses gross payments and product line value. It does not reduce one side by refunds or discounts. A nonzero difference is shown to the reviewer and requires an explanation at confirmation. No tolerance threshold is configured.

### Cash reconciliation

**Expected closing cash = opening cash + cash sales + cash inflows − cash refunds paid − cash expenses paid from the shift drawer − cash outflows**

**Cash variance = counted closing cash − expected closing cash**

- Negative variance is a shortage; positive variance is an overage; zero is balanced.
- A counted closing amount is required to submit.
- Nonzero variance requires a cashier explanation of at least three characters and a reviewer explanation at confirmation.
- Only cash expenses paid from the shift drawer reduce drawer cash. Other expense sources remain in total expenses but do not reduce cash in the drawer.
- Cash movements are separate from expenses to avoid double deductions.

### Shifts, carryover, and approval

- One report is allowed per branch, business date, and morning/night shift.
- Business dates use Asia/Manila logic. The night shift date is the date that shift starts.
- Morning opening stock may come from the previous date’s night report. Night opening stock may come from the same date’s morning report.
- Carryover checks previous report ending quantities but does not require that report to have been approved.
- Opening cash float is entered separately for each shift; it does not automatically carry forward.
- Statuses include draft, submitted, under review, correction requested, rejected, and approved.
- Only admin and owner can approve/confirm. An independent reviewer cannot approve their own report. An admin/owner reporter can self-confirm, which is recorded.
- Submitted and approved snapshots and status events are retained.

### Inventory and purchasing

- Stock warnings use verified ingredient balances. Quantity at or below reorder point is low stock; zero is out of stock. Unverified/incomplete balances are not trusted as zero.
- Opening-stock setup writes verified balances, thresholds, and an opening movement.
- Supported ingredient receipts and inventory movements update branch ingredient stock.
- A Daily Check records counts and their difference but does not update live stock or reconcile against every movement.
- Product movements are ledger entries only because there is no branch product-balance model used by POS or reports.
- Receiving a purchase order records a receipt and updates ingredient stock. A PO draft or submission does not contact the supplier.
- MRP and production suggestions are planning aids. They do not automatically place orders or schedule production.

## 6. Proposed browser demonstration sequence for later automation

This is a **proposed sequence only**. It has not been automated or run. Use an isolated demo database and disposable fictional accounts; do not use live bakery records.

### Preconditions

- Start the frontend and API against a dedicated demo database with the required schema.
- Have active accounts for Super Administrator, Branch Owner, Branch Manager, Cashier, and Production Staff. Assign operational roles to Demo Oven Bakery.
- Configure the branch shift-reporting start date and morning/night enabled values through the existing admin configuration/API before the demo. The Branches screen has no schedule control.
- Create active Pandesal and Ensaymada products, ingredient records, and verified opening ingredient stock.
- Set company tax to 12%.
- Start with no prior Shift Report and use manual opening stock for morning. The night report then demonstrates carryover from morning.
- Pause for the owner review before submitting the night report so the morning-to-night dependency is visible.

The waits below are starting values for later browser automation. Wait for the visible state or save confirmation as well as the suggested time; do not rely on time alone.

| Step | User role | Page/module | Action | Sample input | Expected visible result | Wait |
|---:|---|---|---|---|---|---|
| 1 | Super Administrator | Login | Enter credentials and select **Sign In**. | Demo admin account. | Admin session opens. Dashboard appears or shows an assignment warning if no operational branch is set. | 1–2 sec |
| 2 | Super Administrator | Branches | Select **Add Branch**, complete fields, and save. | Demo Oven Bakery; code DEMO-01; address 12 Baker Street; contact 0917-000-0101; commissary off. | Active branch card appears. | 1–3 sec |
| 3 | Super Administrator | Branches | Select the branch’s owner-management action and save owner details. Copy the activation link. | Maria Santos; username maria.demo; maria@example.test. | Owner is assigned and a one-time link is displayed. | 1–3 sec |
| 4 | Branch Owner | Activate Account | Open activation link, set and confirm password, select **Set password and activate**. | Demo password with at least 12 characters. | Account activates; owner can sign in. | 1–2 sec |
| 5 | Branch Owner | Settings → Users & Access | Select **Add Staff** and create manager, cashier, and production-staff accounts. | Ana Manager; Liza Cashier; Jun Production Staff; assigned to Demo Oven Bakery. | Staff rows appear as active or pending; activation links appear for pending users. | 1–3 sec each |
| 6 | Branch Owner | Inventory → Products | Select **Add Product** and save Pandesal, then Ensaymada. | Pandesal: ₱3.00, pcs, active. Ensaymada: ₱25.00, pcs, active. | Both active product rows and prices appear. | 1–3 sec each |
| 7 | Branch Owner | Inventory → Ingredients | Add ingredients and save each record. | Bread Flour: 25 kg sack, reorder 10, safety 5. Sugar: 1 kg, reorder 8, safety 4. | Ingredient records appear in the catalog. | 1–3 sec each |
| 8 | Branch Owner | Ingredients | Select **Set up stock**, enter counts and thresholds, choose **Review counts**, then **Confirm opening stock**. | Flour 40 kg; sugar 12 kg. | Opening balances are verified; setup indicator updates. | 2–4 sec |
| 9 | Branch Manager | Dashboard | Sign in and review the assigned branch dashboard. | Ana’s manager account. | Bakery summary, stock status, production, and report sections load. | 1–3 sec |
| 10 | Production Staff | Production Orders | Select **New Order**, enter a Pandesal plan, and save. | 40 pcs; date 2026-12-06; note “Morning bake”. | Draft production order appears. | 1–3 sec |
| 11 | Production Staff | Production Orders | Start the draft, then complete it. | No actual quantity or ingredient usage is entered. | Status changes to in progress then completed; stock does not change from completion. | 1–2 sec each |
| 12 | Cashier | POS | Add 22 Pandesal and 9 Ensaymada, select cash, enter tender, choose **Complete Sale**. | Tender ₱330.00. | Subtotal ₱291.00, tax ₱34.92, total ₱325.92, change ₱4.08; receipt appears. | 1–3 sec |
| 13 | Cashier | Shift Reports | Open **New Shift Report** and select morning date/shift. | Date 2026-12-06; morning. | Assigned bakery appears; product rows can be added. | 1–2 sec |
| 14 | Cashier | Shift Report form | Add two product rows and enter morning counts. | Pan: 12 beginning, 18 produced, 1 pull-out, 2 delivery out, 0 return, 5 ending. Ensaymada: 6, 5, 1, 0, 1, 2. Opening explanation: “Opening physical count.” | Sold quantities show 22 and 9; product total shows ₱291.00. | 1–2 sec |
| 15 | Cashier | Shift Report form | Enter payment, expense, and cash figures; submit. | Cash ₱325.92; supplies expense ₱20 from cash drawer; opening ₱100; close count ₱400.92; explanation “Counted after change payout.” | Payment/product difference ₱34.92 and cash shortage ₱5 appear; status becomes Submitted. | 2–4 sec |
| 16 | Branch Owner | Review queue | Open the report, inspect, acknowledge, explain, and confirm/approve. | “Payment includes VAT; product value is pre-tax. ₱5 shortage checked.” | Status becomes approved/Confirmed; confirmation history is visible. | 2–4 sec |
| 17 | Cashier or night reporter | POS | Record the night transaction. | 16 Pandesal and 5 Ensaymada, GCash. | Subtotal ₱173.00, tax ₱20.76, total ₱193.76; receipt appears. | 1–3 sec |
| 18 | Cashier or night reporter | Shift Reports | Select **New Shift Report** for the same date and night shift. | Date 2026-12-06; night. | Beginning counts show 5 Pandesal and 2 Ensaymada from morning. | 1–2 sec |
| 19 | Cashier or night reporter | Shift Report form | Enter night product movements and ending counts. | Pan: 5 beginning, 15 produced, 1 pull-out, 1 delivery out, 2 returns, 4 ending. Ensaymada: 2, 4, 0, 0, 0, 1. | Sold quantities show 16 and 5; product total is ₱173.00. | 1–2 sec |
| 20 | Cashier or night reporter | Shift Report form | Enter GCash and cash values; submit. | GCash ₱193.76; opening and closing cash ₱80.00. | Payment/product difference ₱20.76; cash variance ₱0; status is Submitted. | 2–4 sec |
| 21 | Branch Owner | Review queue | Review, acknowledge, explain the payment/product difference, and approve. | “Payment includes VAT; product value is pre-tax.” | Night report is approved/Confirmed; both shift records are available. | 2–4 sec |
| 22 | Branch Manager | Dashboard | Refresh or reopen the branch dashboard after both approvals. | Date range includes 2026-12-06. | Approved sales and reporting status refresh. Completeness depends on schedule and expected shifts. | 2–4 sec |
| 23 | Branch Manager | Inventory → Daily Check | Choose date, enter ending ingredient counts, select **Save Daily Check**. | Flour beginning 40 kg, ending 37 kg. | Daily check shows physical change −3 kg; live stock is not adjusted. | 2–4 sec |
| 24 | Branch Owner | Demand Forecasting | Choose a horizon and select **Run Forecast** after approvals. | 7 days. | Forecast rows, history, warnings, and trend appear where sufficient data exists. | 3–8 sec |
| 25 | Branch Owner | Shift Reports / report detail | Filter for the business date and open each report’s history. | Date 2026-12-06. | Approval status, reviewer, explanation, revision, and events are visible. | 1–3 sec |

## 7. Workflow dependencies

| To do this | Required first |
|---|---|
| Sign in as operational staff | Active account, valid password, and valid bakery assignment. |
| Add branch staff | Existing branch, valid role assignment, and authorized creator. |
| Use POS | Active product, assigned operational branch, and company settings. |
| Record product movement in Shift Report | Active product and either a prior report or a manual opening-stock explanation. |
| Carry product stock between shifts | Prior shift report with product ending balances. Approval is not required by the carryover lookup. |
| See verified ingredient balance | Active ingredient and verified opening balance or supported stock movement. |
| Use MRP/planning suggestions | Product/ingredient catalog, approved Shift Report history, and verified stock for stock-aware recommendations; recipes improve ingredient estimates. |
| Receive a purchase order | Supplier, ingredients, saved PO in an eligible state, and assigned branch. |
| See confirmed shift sales | Submitted report approved by admin/owner. |
| See reporting completeness | Configured reporting start date/enabled shifts and approval of every expected shift. |
| Use historical demand in forecasts | Approved Shift Report product sales. POS sales are excluded from the forecast baseline. |
| Import historical spreadsheet data | Admin/owner access, supported file, review/resolution of findings, and explicit confirmation. Imported reports still need normal submission and approval to become confirmed history. |

## 8. Missing, incomplete, or inconsistent workflows

These are implementation gaps found in the current code and checked-in notes, not assumptions about what the business wants.

### Missing connections or controls

1. **No product stock balance.** POS sales create a ledger entry but do not decrement a finished-product balance. Shift Reports and Inventory Breakdown are not connected to a shared product stock ledger.
2. **POS and Shift Reports do not synchronize.** Staff manually re-enter shift totals. Tax/discounts can make POS payment total differ from product-line value, and the Shift Report has no separate tax field.
3. **Daily checks do not reconcile inventory.** They preserve physical counts but do not compare with purchases, waste, transfers, production, or adjustments and do not change live stock.
4. **Production completion only changes status.** There is no actual output, waste, or material-consumption completion form. Completing an order does not post product or ingredient movements.
5. **No single end-of-day close.** There is no day lock, deposit workflow, automatic next-shift cash float, or one action that closes both shifts.
6. **Shift schedule has no screen control.** Branch start date and enabled shifts exist in data/API, but the current Branches UI does not expose them. Missing-shift detection cannot work as intended without that schedule.
7. **Supplier permissions conflict with the page.** Managers see supplier add/edit/delete controls, but API writes are admin-only. Owners cannot write supplier records either.
8. **Production Staff button mismatch.** The Production Orders page shows an AI Suggestions button to production staff, although its destination only permits admin, owner, and manager.
9. **Notifications are not implemented.** The header bell has no working notification panel/action.
10. **No supplier dispatch integration.** Submitting a PO does not send it to a supplier. MRP and draft orders remain internal records.
11. **Product count exceptions have no investigation workflow.** A negative quantity needs an explanation, but there is no finished-product discrepancy case or reconciliation against a product stock ledger.

### Documentation and historical QA notes

- The root README describes spreadsheet import as review-only preview with no database writes. The current importer UI/API and importer guide have a separate **Confirm Import** action that writes products and draft Shift Reports. It does not write POS transactions, payment totals, expenses, purchasing, production, current inventory movements, or forecasts. Imported reports still need normal review. This is a documentation inconsistency; import was not run during this diagnostic.
- Checked-in QA progress notes say the last recorded QA stop point was November 2026 and that POS/inventory workflow tests had not started. A November 15 full browser audit is marked partial: accessible read-only paths were exercised, while role coverage and guarded write workflows remained unverified.
- Checked-in November QA notes record that the browser clears its token at logout but an already-issued JWT still succeeded when replayed against the API at that time. This is a historical QA result and was not retested here.
- November QA notes also record malformed reporting-schedule alert text on Global Dashboard and branch-management validation/message issues. These are historical observations, not a live retest.
- README/demo setup notes say the demo seeder does not create login accounts. A browser demonstration therefore needs provisioned demo accounts; no fixed demo credentials are documented.

## 9. Practical summary

The current operating sequence is **branch and staff setup → products and ingredients → verified ingredient opening stock → POS transactions and manually prepared Shift Reports → owner/admin review → branch reports and forecasts**.

For reporting to work as intended, staff need to submit both expected shifts, owners/admins need to review them, and branch reporting schedules need to be configured. The application preserves report history and flags count, cash, and payment differences, but it does not yet join customer sales, finished-product stock, production consumption, and ingredient movement into one automatic daily reconciliation.

The browser sequence above is a later demonstration plan only. Run it on a disposable demo database after account, branch, catalog, and schedule prerequisites are prepared.
