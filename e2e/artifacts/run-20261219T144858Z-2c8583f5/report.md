# Crustos E2E Report

Pytest exit status: `1`

## Results

### [PASS] Branches: Super Admin switch and branch access controls


### [PASS] Security: expired token returns to login


### [FAIL] Security: invalid product selling prices are rejected

- Expected: Negative selling price receives HTTP 400-499 and is not persisted.
- Actual: HTTP 201: {'id': 'cmxuj9bek0001vreogq13tn5s', 'name': 'E2E Invalid Price 1797691759', 'sku': 'E2E-INVALID-1797691759', 'category': 'bread', 'productType': 'finished_good', 'sellingPrice': '-0.01', 'costPrice': '0', 'unit': 'pcs', 'imageUrl': None, 'shelfLifeDays': None, 'reorderPoint': '0', 'safetyStock': '0', 'status': 'active', 'barcode': None, 'description': None, 'branchId': 'cmxuj93yd0000vr44zz5gmb8a', 'createdAt': '2026-12-19T14:49:19.868Z', 'updatedAt': '2026-12-19T14:49:19.868Z'}
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T144858Z-2c8583f5\e2e_test_branches.py_test_negative_product_price_is_rejected.png
- Possible cause: The product creation route accepted a negative selling price; add server-side price validation.
- Steps to reproduce:
  1. Open Crustos as synthetic user e2e_superadmin.
  2. Send a structurally valid synthetic product request with a negative selling price.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:58220/inventory/products'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuj93yd0000vr44zz5gmb8a', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuj93yj0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuj946z000jvr44vpspi4f6', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x00000287248AA210>
  
      @pytest.mark.scenario("Security: invalid product selling prices are rejected")
      def test_negative_product_price_is_rejected(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["admin"], diagnostics)
          page.goto(f"{BASE_URL}/inventory/products")
          name = f"E2E Invalid Price {int(time.time())}"
          sku = f"E2E-INVALID-{int(time.time())}"
          diagnostics.step("Send a structurally valid synthetic product request with a negative selling price.")
          response = api_request(
              page,
              "POST",
              "products",
              payload={
                  "name": name,
                  "sku": sku,
                  "category": "bread",
                  "productType": "finished_good",
                  "sellingPrice": -0.01,
                  "costPrice": 0,
                  "unit": "pcs",
                  "shelfLifeDays": None,
                  "reorderPoint": 0,
                  "safetyStock": 0,
                  "status": "active",
                  "branchId": fixtures["branchAlpha"]["id"],
              },
          )
          created = response_json(response)
          if 200 <= response.status < 300 and isinstance(created, dict) and created.get("id"):
              cleanup = api_request(page, "DELETE", f"products/{created['id']}")
              assert cleanup.status in (200, 204), f"Synthetic invalid-price product cleanup failed: {cleanup.status}"
  ```

### [PASS] Dashboard


### [PASS] Excel Import: preview, approve drafts and avoid duplicates


### [PASS] Excel Import: incomplete rows are surfaced for review


### [PASS] Inventory: receive, waste, idempotency and stock balance

- Browser warnings:
  - Warning: Missing `Description` or `aria-describedby={undefined}` for {DialogContent}.
  - Warning: Missing `Description` or `aria-describedby={undefined}` for {DialogContent}.

### [PASS] Login


### [PASS] POS: multi-item sale, totals, receipt and saved records

- Browser warnings:
  - Warning: Missing `Description` or `aria-describedby={undefined}` for {DialogContent}.

### [FAIL] Products: create from the product form

- Expected: Product form saves a valid product with HTTP 201.
- Actual: HTTP 500: {"error":{"code":"INTERNAL_ERROR","message":"Internal server error"}}
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T144858Z-2c8583f5\e2e_test_products.py_test_create_product_from_form.png
- Possible cause: A backend API request returned a server error; inspect the request and backend.log.
- Steps to reproduce:
  1. Open Crustos as synthetic user e2e_superadmin.
  2. Create a synthetic bakery product using the visible product form and its default optional fields.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:58220/inventory/products'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000028724E56350>
  
      @pytest.mark.scenario("Products: create from the product form")
      def test_create_product_from_form(page, e2e_accounts, diagnostics):
          login_as(page, e2e_accounts["admin"], diagnostics)
          page.goto(f"{BASE_URL}/inventory/products")
          diagnostics.step("Create a synthetic bakery product using the visible product form and its default optional fields.")
          name = f"E2E Test Loaf {uuid.uuid4().hex[:6]}"
          sku = f"E2E-SKU-{uuid.uuid4().hex[:8]}"
          page.get_by_role("button", name="Add Product").click()
          dialog = page.get_by_role("dialog")
          inputs = dialog.locator("input")
          inputs.nth(0).fill(name)
          inputs.nth(1).fill(sku)
          inputs.nth(3).fill("31.25")
          with page.expect_response(
              lambda response: response.request.method == "POST" and response.url.endswith("/api/products"),
              timeout=15_000,
          ) as response_info:
              dialog.get_by_role("button", name="Save").click()
          response = response_info.value
          if response.status != 201:
              diagnostics.expected = "Product form saves a valid product with HTTP 201."
              diagnostics.actual = f"HTTP {response.status}: {response.text()}"
  >           raise AssertionError(diagnostics.actual)
  E           AssertionError: HTTP 500: {"error":{"code":"INTERNAL_ERROR","message":"Internal server error"}}
  
  e2e\test_products.py:31: AssertionError
  ```
- Browser warnings:
  - Warning: Missing `Description` or `aria-describedby={undefined}` for {DialogContent}.

### [PASS] Products: edit price, search and persist

- Browser warnings:
  - Warning: Missing `Description` or `aria-describedby={undefined}` for {DialogContent}.

### [PASS] Reports: date filter and shift sales totals

- Browser warnings:
  - React DOM nesting warning: Warning: validateDOMNesting(...): %s cannot appear as a descendant of <%s>.%s <div> p 

### [PASS] Shift Reports: morning, night, reconciliation and audit confirmation

- Browser warnings:
  - React DOM nesting warning: Warning: validateDOMNesting(...): %s cannot appear as a descendant of <%s>.%s <div> p 

### [PASS] Shift Reports: negative inventory discrepancy requires explanation

- Browser warnings:
  - React DOM nesting warning: Warning: validateDOMNesting(...): %s cannot appear as a descendant of <%s>.%s <div> p 

### [FAIL] Shift Reports: branch owner self-confirmation is audited

- Expected: Report detail selfConfirmed is true after the reporter self-confirms the report.
- Actual: Saved report selfConfirmed=False; history actions=['draft_created', 'opening_stock_entered', 'draft_updated', 'submitted', 'self_confirmed']; self-confirmation event flag=True
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T144858Z-2c8583f5\e2e_test_shifts.py_test_owner_self_confirmation_creates_audit_event.png
- Possible cause: The report detail serializer returned selfConfirmed=false even though its audit history recorded a self_confirmed action.
- Steps to reproduce:
  1. Open Crustos as synthetic user e2e_owner.
  2. Open a new morning shift report for 2026-12-12.
  3. Enter inventory counts and cash reconciliation values, then submit the shift report.
  4. Confirm the owner's own submitted report and verify the self-confirmation audit event.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:58220/shift-reports/cmxuj9r14002pvreos8mi90g9'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuj93yd0000vr44zz5gmb8a', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuj93yj0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuj946z000jvr44vpspi4f6', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000028724480D50>
  
      @pytest.mark.scenario("Shift Reports: branch owner self-confirmation is audited")
      def test_owner_self_confirmation_creates_audit_event(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["owner"], diagnostics)
          business_date = manila_business_date(page, days_ago=7)
          product = fixtures["products"]["pandesal"]
          report = create_shift_report(
              page, business_date=business_date, shift="morning", product_id=product["id"], product_name=product["name"],
              beginning=2, ending=1, cash_sales="10.00", opening_cash="100.00", closing_cash="110.00", diagnostics=diagnostics,
          )
          diagnostics.step("Confirm the owner's own submitted report and verify the self-confirmation audit event.")
          page.goto(f"{BASE_URL}/shift-reports/{report['id']}")
          page.get_by_role("button", name="Confirm Report").first.click()
          page.get_by_label("I reviewed the report and the reconciliation information shown above.").check()
          page.get_by_role("button", name="Confirm Report").last.click()
          expect(page.get_by_text("self-confirmed", exact=False).first).to_be_visible(timeout=15_000)
          saved_report = api_get(page, f"shift-reports/{report['id']}")
          history = api_get(page, f"shift-reports/{report['id']}/history")
          confirmations = [event for event in history["events"] if event["action"] == "self_confirmed"]
          actions = [event["action"] for event in history["events"]]
          diagnostics.check("Self-confirmation audit event exists", True, bool(confirmations))
          diagnostics.check("Self-confirmation audit flag", True, confirmations[0].get("selfConfirmed"))
          saved_self_confirmed = saved_report.get("selfConfirmed", saved_report.get("self_confirmed"))
          if saved_self_confirmed is not True:
              diagnostics.expected = "Report detail selfConfirmed is true after the reporter self-confirms the report."
              diagnostics.actual = (
                  f"Saved report selfConfirmed={saved_self_confirmed!r}; history actions={actions!r}; "
                  f"self-confirmation event flag={confirmations[0].get('selfConfirmed')!r}"
              )
  >           raise AssertionError(diagnostics.actual)
  E           AssertionError: Saved report selfConfirmed=False; history actions=['draft_created', 'opening_stock_entered', 'draft_updated', 'submitted', 'self_confirmed']; self-confirmation event flag=True
  ```
- Browser warnings:
  - React DOM nesting warning: Warning: validateDOMNesting(...): %s cannot appear as a descendant of <%s>.%s <div> p 
  - React DOM nesting warning: Warning: validateDOMNesting(...): %s cannot appear as a descendant of <%s>.%s <div> p 

### [FAIL] Shift Reports: concurrent submissions do not create duplicate revisions

- Expected: Concurrent submission resolves to HTTP 200 and HTTP 409, with one report and one submitted audit event.
- Actual: HTTP responses=[(500, '{"error":{"code":"INTERNAL_ERROR","message":"Internal server error"}}'), (200, '{"id":"cmxuj9s0r0036vreofof3h1xv","branchId":"cmxuj93yd0000vr44zz5gmb8a","businessDate":"2026-12-14T00:00:00.000Z","shiftType":"night","status":"submitted","idempotencyKey":"9f38c98a-40c6-47ca-a0e3-617a23f51990","reporterId":"cmxuj94530009vr44a0akxghi","importJobId":null,"reviewerId":null,"shiftStartedAt":null,"shiftEndedAt":null,"cashSales":"0","gcashSales":"0","mayaSales":"0","cardSales":"0","bankTransferSales":"0","otherNonCashSales":"0","refunds":"0","discounts":"0","cashRefundsPaid":"0","reportedSalesTotal":"0","openingCash":"0","countedClosingCash":"0","expectedClosingCash":"0","cashVariance":"0","cashierExplanation":null,"notes":null,"revision":1,"version":3,"submittedAt":"2026-12-19T14:49:41.466Z","approvedAt":null,"correctionRequestedAt":null,"rejectedAt":null,"createdAt":"2026-12-19T14:49:41.403Z","updatedAt":"2026-12-19T14:49:41.478Z","branch":{"id":"cmxuj93yd0000vr44zz5gmb8a","name":"E2E Alpha Bakery","code":"E2E-A-2C8583F5","status":"active"},"reporter":{"id":"cmxuj94530009vr44a0akxghi","fullName":"Synthetic cashier account","username":"e2e_cashier","role":"cashier"},"reviewer":null,"importJob":null,"expenses":[],"cashMovements":[],"salesAdjustments":[],"productSales":[],"salesImage":null,"confirmedBy":null,"confirmedAt":null,"selfConfirmed":false,"confirmationWarnings":[],"totalExpenses":"0.00","drawerCashExpenses":"0.00","varianceKind":"balanced","totalQuantitySold":0,"grossProductSales":"0.00","totalRecordedPayments":"0.00","salesReconciliationDifference":"0.00"}')]; submitted audit events=1; saved report count=1
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T144858Z-2c8583f5\e2e_test_shifts.py_test_concurrent_submit_requests_create_one_revision.png
- Possible cause: The expected UI state or control did not appear before Playwright's assertion timeout.
- Steps to reproduce:
  1. Open Crustos as synthetic user e2e_cashier.
  2. Send two simultaneous submissions for the same draft report.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:58220/pos'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuj93yd0000vr44zz5gmb8a', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuj93yj0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuj946z000jvr44vpspi4f6', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000028725A68710>
  
      @pytest.mark.scenario("Shift Reports: concurrent submissions do not create duplicate revisions")
      def test_concurrent_submit_requests_create_one_revision(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["cashier"], diagnostics)
          business_date = manila_business_date(page, days_ago=5)
          idempotency_key = str(uuid.uuid4())
          created_response = api_request(
              page,
              "POST",
              "shift-reports",
              payload={"businessDate": business_date, "shiftType": "night", "idempotencyKey": idempotency_key, "branchId": fixtures["branchAlpha"]["id"]},
          )
          assert created_response.status == 201, response_json(created_response)
          report_id = response_json(created_response)["report"]["id"]
          saved_response = api_request(
              page,
              "PUT",
              f"shift-reports/{report_id}/draft",
              payload={"version": 1, "cashSales": "0.00", "openingCash": "0.00", "countedClosingCash": "0.00", "productSales": []},
          )
          assert saved_response.status == 200, response_json(saved_response)
      
          token = page.evaluate("localStorage.getItem('crustos_access_token')")
      
          def submit_once():
              request = urllib.request.Request(
                  f"{API_BASE_URL}/shift-reports/{report_id}/submit",
                  data=b"{}",
                  headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                  method="POST",
              )
  ```
