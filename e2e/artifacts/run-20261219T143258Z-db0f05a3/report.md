# Crustos E2E Report

Pytest exit status: `1`

## Results

### [FAIL] Branches: Super Admin switch and branch access controls

- Expected: The scenario completes without a browser assertion, setup, or API failure.
- Actual: AssertionError: Locator expected to be visible
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T143258Z-db0f05a3\e2e_test_branches.py_test_admin_switches_branch_and_cashier_cannot_access_other_branch.png
- Possible cause: The expected UI state or control did not appear before Playwright's assertion timeout.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Switch the Super Admin executive dashboard from all branches to the synthetic Beta branch.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:49904/global'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuiomah0000vricllexbfxs', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuiomaq0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuiomj8000jvric9yjel2zl', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001CE0EED1E80>
  
      @pytest.mark.scenario("Branches: Super Admin switch and branch access controls")
      def test_admin_switches_branch_and_cashier_cannot_access_other_branch(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["admin"], diagnostics)
          page.goto(f"{BASE_URL}/global")
          branch_filter = page.get_by_label("Filter dashboard by branch")
          branch_metric = page.get_by_role("main").get_by_text("Branches", exact=True).last.locator("xpath=..")
          all_branch_count = re.search(r"^\s*(\d+)", branch_metric.inner_text()).group(1)
          diagnostics.step("Switch the Super Admin executive dashboard from all branches to the synthetic Beta branch.")
          branch_filter.select_option(fixtures["branchBeta"]["id"])
  >       expect(page.get_by_role("heading", name="Branch Alerts")).to_be_visible()
  E       AssertionError: Locator expected to be visible
  E       Actual value: None
  E       Error: element(s) not found 
  E       Call log:
  E         - Expect "to_be_visible" get_by_role("heading", name="Branch Alerts") with timeout 5000ms
  E         - waiting for get_by_role("heading", name="Branch Alerts")
  E       
  E       Aria snapshot:
  E       - complementary:
  E         - img
  E         - text: Panaderia
  E         - paragraph: ERP System
  E         - navigation:
  E           - link "Dashboard":
  E             - /url: /
  E             - img
  E             - text: Dashboard
  E           - link "Global Dashboard":
  E             - /url: /global
  E             - img
  ```

### [PASS] Security: expired token returns to login


### [FAIL] Security: invalid product selling prices are rejected

- Expected: Negative selling price receives HTTP 400-499 and is not persisted.
- Actual: HTTP 201: {'id': 'cmxuioz3s0001vrycngflxptf', 'name': 'E2E Invalid Price 1797690810', 'sku': 'E2E-INVALID-1797690810', 'category': 'bread', 'productType': 'finished_good', 'sellingPrice': '-0.01', 'costPrice': '0', 'unit': 'pcs', 'imageUrl': None, 'shelfLifeDays': None, 'reorderPoint': '0', 'safetyStock': '0', 'status': 'active', 'barcode': None, 'description': None, 'branchId': 'cmxuiomah0000vricllexbfxs', 'createdAt': '2026-12-19T14:33:30.807Z', 'updatedAt': '2026-12-19T14:33:30.807Z'}
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T143258Z-db0f05a3\e2e_test_branches.py_test_negative_product_price_is_rejected.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Send a structurally valid synthetic product request with a negative selling price.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:49904/inventory/products'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuiomah0000vricllexbfxs', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuiomaq0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuiomj8000jvric9yjel2zl', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001CE0F3382D0>
  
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


### [PASS] Login


### [PASS] POS: multi-item sale, totals, receipt and saved records


### [FAIL] Products: create from the product form

- Expected: Product form saves a valid product with HTTP 201.
- Actual: HTTP 500: {"error":{"code":"INTERNAL_ERROR","message":"Internal server error"}}
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T143258Z-db0f05a3\e2e_test_products.py_test_create_product_from_form.png
- Possible cause: A backend API request returned a server error; inspect the request and backend.log.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Create a synthetic bakery product using the visible product form and its default optional fields.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:49904/inventory/products'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001CE0EE92D50>
  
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

### [PASS] Products: edit price, search and persist


### [FAIL] Reports: date filter and shift sales totals

- Expected: Submitted shift cash sales: '20.00'
- Actual: Submitted shift cash sales: 'None'
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T143258Z-db0f05a3\e2e_test_reports.py_test_shift_report_date_filter_and_sales_totals.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_cashier.
  2. Open a new morning shift report for 2026-12-16.
  3. Enter inventory counts and cash reconciliation values, then submit the shift report.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:49904/shift-reports/cmxuipdy0000zvryc9rs864h9'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuiomah0000vricllexbfxs', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuiomaq0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuiomj8000jvric9yjel2zl', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001CE0F3323F0>
  
      @pytest.mark.scenario("Reports: date filter and shift sales totals")
      def test_shift_report_date_filter_and_sales_totals(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["cashier"], diagnostics)
          business_date = manila_business_date(page, days_ago=3)
          product = fixtures["products"]["pandesal"]
          report = create_shift_report(
              page,
              business_date=business_date,
              shift="morning",
              product_id=product["id"],
              product_name=product["name"],
              beginning=5,
              ending=3,
              cash_sales="20.00",
              opening_cash="100.00",
              closing_cash="125.00",
              cashier_explanation="Synthetic cash overage used to verify reconciliation reporting.",
              diagnostics=diagnostics,
          )
          reports = api_get(page, f"shift-reports?businessDate={business_date}")
          selected = next((row for row in reports if row.get("id") == report["id"]), None)
          assert selected is not None, f"Submitted shift report {report['id']} is missing from the saved reports list."
  >       diagnostics.check("Submitted shift cash sales", "20.00", str(selected.get("cash_sales")))
  
  e2e\test_reports.py:29: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  self = <e2e.config.ScenarioDiagnostics object at 0x000001CE0F3323F0>
  description = 'Submitted shift cash sales', expected = '20.00', actual = 'None'
  
  ```

### [FAIL] Shift Reports: morning, night, reconciliation and audit confirmation

- Expected: The scenario completes without a browser assertion, setup, or API failure.
- Actual: e2e\test_shifts.py:46: KeyError
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T143258Z-db0f05a3\e2e_test_shifts.py_test_morning_and_night_shift_reports_are_confirmed_and_audited.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_cashier.
  2. Open a new morning shift report for 2026-12-19.
  3. Enter inventory counts and cash reconciliation values, then submit the shift report.
  4. Independently confirm report cmxuipf3w001cvrycfhttgix4 as the branch owner.
  5. Open a new night shift report for 2026-12-19.
  6. Enter inventory counts and cash reconciliation values, then submit the shift report.
  7. Independently confirm report cmxuipgpz001vvrycjagjn8tc as the branch owner.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:49904/shift-reports/cmxuipgpz001vvrycjagjn8tc'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuiomah0000vricllexbfxs', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuiomaq0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuiomj8000jvric9yjel2zl', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001CE103B3AF0>
  
      @pytest.mark.scenario("Shift Reports: morning, night, reconciliation and audit confirmation")
      def test_morning_and_night_shift_reports_are_confirmed_and_audited(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["cashier"], diagnostics)
          business_date = manila_business_date(page)
          product = fixtures["products"]["pandesal"]
          morning = create_shift_report(
              page, business_date=business_date, shift="morning", product_id=product["id"], product_name=product["name"],
              beginning=10, ending=8, cash_sales="20.00", opening_cash="100.00", closing_cash="120.00", diagnostics=diagnostics,
          )
          confirm_report(page, morning["id"], e2e_accounts["owner"], diagnostics)
      
          switch_account(page, e2e_accounts["cashier"])
          night = create_shift_report(
              page, business_date=business_date, shift="night", product_id=product["id"], product_name=product["name"],
              beginning=8, ending=5, cash_sales="30.00", opening_cash="120.00", closing_cash="150.00", diagnostics=diagnostics,
          )
          confirm_report(page, night["id"], e2e_accounts["owner"], diagnostics)
      
          reports = api_get(page, f"shift-reports?businessDate={business_date}")
          by_id = {row["id"]: row for row in reports}
          diagnostics.check("Morning report status", "approved", by_id[morning["id"]]["status"])
          diagnostics.check("Night report status", "approved", by_id[night["id"]]["status"])
  >       diagnostics.check("Morning product sales", "20.00", str(by_id[morning["id"]]["product_sales"][0]["line_total"]))
                                                                  ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  E       KeyError: 'product_sales'
  
  e2e\test_shifts.py:46: KeyError
  ```

### [FAIL] Shift Reports: negative inventory discrepancy requires explanation

- Expected: The scenario completes without a browser assertion, setup, or API failure.
- Actual: e2e\test_shifts.py:86: KeyError
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T143258Z-db0f05a3\e2e_test_shifts.py_test_negative_shift_quantity_requires_explanation.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_cashier.
  2. Attempt to submit an explained cash reconciliation with a negative calculated product quantity.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:49904/shift-reports/cmxuipiot002cvryck0h8uokb'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuiomah0000vricllexbfxs', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuiomaq0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuiomj8000jvric9yjel2zl', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001CE11593D90>
  
      @pytest.mark.scenario("Shift Reports: negative inventory discrepancy requires explanation")
      def test_negative_shift_quantity_requires_explanation(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["cashier"], diagnostics)
          business_date = manila_business_date(page, days_ago=2)
          page.goto(f"{BASE_URL}/shift-reports/new")
          page.get_by_label("Business date").fill(business_date)
          if page.get_by_label("Product 1").count() == 0:
              page.get_by_role("button", name="Add product").click()
          product_select = page.get_by_label("Product 1")
          product_select.select_option(fixtures["products"]["pandesal"]["id"])
          page.get_by_label("Beginning 1").fill("1")
          page.get_by_label("Ending balance 1").fill("3")
          page.get_by_label("Unit price 1").fill("0.00")
          page.get_by_label("Opening stock explanation 1").fill("Synthetic opening count.")
          page.locator("#cashSales").fill("0.00")
          page.locator("#openingCash").fill("0.00")
          page.locator("#countedClosingCash").fill("0.00")
          remove_empty_shift_product_rows(page)
          diagnostics.step("Attempt to submit an explained cash reconciliation with a negative calculated product quantity.")
          page.get_by_role("button", name="Submit Shift Report").click()
          expect(page.get_by_label("Inventory discrepancy explanation 1")).to_be_visible()
          expect(page.locator("section[role='alert']")).to_contain_text("Calculated quantity sold is -2")
          page.get_by_label("Inventory discrepancy explanation 1").fill("Counted 2 extra items from the prior shift.")
          with page.expect_response(lambda response: response.request.method == "POST" and response.url.rstrip("/").endswith("/submit") and response.status in (200, 201)):
              page.get_by_role("button", name="Submit Shift Report").click()
          reports = api_get(page, f"shift-reports?businessDate={business_date}")
  >       report = next(row for row in reports if row["shift_type"] == "morning")
                   ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  
  e2e\test_shifts.py:86: 
  ```

### [FAIL] Shift Reports: branch owner self-confirmation is audited

- Expected: Self-confirmation audit event exists: True
- Actual: Self-confirmation audit event exists: False
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T143258Z-db0f05a3\e2e_test_shifts.py_test_owner_self_confirmation_creates_audit_event.png
- Possible cause: The expected UI state or control did not appear before Playwright's assertion timeout.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_owner.
  2. Open a new morning shift report for 2026-12-12.
  3. Enter inventory counts and cash reconciliation values, then submit the shift report.
  4. Confirm the owner's own submitted report and verify the self-confirmation audit event.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:49904/shift-reports/cmxuipjwh002pvryc53hkg48o'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuiomah0000vricllexbfxs', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuiomaq0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuiomj8000jvric9yjel2zl', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001CE119E02C0>
  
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
          history = api_get(page, f"shift-reports/{report['id']}/history")
          confirmations = [event for event in history["events"] if event["action"] == "self_confirmed"]
          actions = [event["action"] for event in history["events"]]
  >       diagnostics.check("Self-confirmation audit event exists", True, "self_confirmed" in actions)
  
  e2e\test_shifts.py:108: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  self = <e2e.config.ScenarioDiagnostics object at 0x000001CE119E02C0>
  description = 'Self-confirmation audit event exists', expected = True
  actual = False
  
      def check(self, description: str, expected: Any, actual: Any) -> None:
          if actual == expected:
              self.expected = None
  ```

### [PASS] Shift Reports: concurrent submissions do not create duplicate revisions

