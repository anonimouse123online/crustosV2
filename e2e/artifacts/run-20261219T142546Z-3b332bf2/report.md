# Crustos E2E Report

Pytest exit status: `1`

## Results

### [FAIL] Branches: Super Admin switch and branch access controls

- Expected: The scenario completes without a browser assertion, setup, or API failure.
- Actual: e2e\test_branches.py:33: NameError
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T142546Z-3b332bf2\e2e_test_branches.py_test_admin_switches_branch_and_cashier_cannot_access_other_branch.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62428/global'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuifbtn0000vr8cyvv7xknj', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuifbtu0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuifc2z000jvr8cwgmand70', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001E50D3B1E80>
  
      @pytest.mark.scenario("Branches: Super Admin switch and branch access controls")
      def test_admin_switches_branch_and_cashier_cannot_access_other_branch(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["admin"], diagnostics)
          page.goto(f"{BASE_URL}/global")
          branch_filter = page.get_by_label("Filter dashboard by branch")
          branch_metric = page.get_by_role("main").get_by_text("Branches", exact=True).last.locator("xpath=..")
  >       all_branch_count = re.search(r"^\s*(\d+)", branch_metric.inner_text()).group(1)
                             ^^
  E       NameError: name 're' is not defined. Did you forget to import 're'?
  
  e2e\test_branches.py:33: NameError
  ```

### [PASS] Security: expired token returns to login


### [FAIL] Security: invalid product selling prices are rejected

- Expected: Negative selling price receives a client validation response: True
- Actual: Negative selling price receives a client validation response: False
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T142546Z-3b332bf2\e2e_test_branches.py_test_negative_product_price_is_rejected.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Send a structurally valid synthetic product request with a negative selling price.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62428/inventory/products'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuifbtn0000vr8cyvv7xknj', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuifbtu0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuifc2z000jvr8cwgmand70', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001E50D733890>
  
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


### [FAIL] Excel Import: preview, approve drafts and avoid duplicates

- Expected: The scenario completes without a browser assertion, setup, or API failure.
- Actual: AssertionError: Expected one imported draft report, got 0: [{'id': 'cmxuifrfe0003vrwcfiavnfdg', 'branchId': 'cmxuifbtn0000vr8cyvv7xknj', 'businessDate': '2024-01-02T00:00:00.000Z', 'shiftType': 'morning', 'status': 'draft', 'idempotencyKey': 'spreadsheet:68ce77d4e6ffef39ce90e5fc84704cb7:2024-01-02:morning', 'reporterId': 'cmxuifbvl0003vr8ceb4fy92t', 'importJobId': '68ce77d4e6ffef39ce90e5fc84704cb7', 'reviewerId': None, 'shiftStartedAt': None, 'shiftEndedAt': None, 'cashSales': '0', 'gcashSales':
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T142546Z-3b332bf2\e2e_test_import.py_test_import_preview_and_approve_drafts.png
- Possible cause: The expected UI state or control did not appear before Playwright's assertion timeout.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Open the real shift-report import workflow and preview a synthetic XLSX workbook.
  3. Confirm the historical workbook review, then save eligible rows as unapproved draft reports.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62428/shift-reports?importJobId=68ce77d4e6ffef39ce90e5fc84704cb7'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuifbtn0000vr8cyvv7xknj', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuifbtu0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuifc2z000jvr8cwgmand70', 'name': 'E2E Branch B Roll'}}, ...}
  tmp_path = WindowsPath('C:/Users/Kurt Paul/AppData/Local/Temp/pytest-of-Kurt Paul/pytest-2/test_import_preview_and_approv0')
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001E50D562060>
  
      @pytest.mark.scenario("Excel Import: preview, approve drafts and avoid duplicates")
      def test_import_preview_and_approve_drafts(page, e2e_accounts, fixtures, tmp_path, diagnostics):
          login_as(page, e2e_accounts["admin"], diagnostics)
          path = create_shift_workbook(
              tmp_path / "synthetic-shift-report.xlsx",
              headers=HEADERS,
              row={
                  "business_date": "2024-01-02", "shift_type": "morning", "product_name": fixtures["products"]["pandesal"]["name"],
                  "beginning_qty": 10, "produced_qty": 0, "pull_out_qty": 0, "delivery_return": 0,
                  "ending_qty": 8, "quantity_sold": 2, "unit_price": 10, "total_amount": 20,
              },
          )
          diagnostics.step("Open the real shift-report import workflow and preview a synthetic XLSX workbook.")
          page.goto(f"{BASE_URL}/shift-reports?importMode=1&newImport=1")
          preview_workbook(page, path)
          expect(
              page.get_by_role("listitem").filter(has_text=fixtures["products"]["pandesal"]["name"])
          ).to_be_visible()
          approve_buttons = page.get_by_role("button", name="Approve All as Draft Shift Reports")
          page.on("dialog", lambda dialog: dialog.accept())
          approve_buttons.first.click()
          expect(page.get_by_text("Confirmed spreadsheet import", exact=False)).to_be_visible(timeout=30_000)
          diagnostics.step("Confirm the historical workbook review, then save eligible rows as unapproved draft reports.")
          page.get_by_role("button", name="Approve All as Draft Shift Reports").last.click()
          expect(page.get_by_text(re.compile("saved|draft", re.I)).last).to_be_visible(timeout=30_000)
      
          # The saved report list verifies the imported draft without trusting transient UI state.
          reports = api_get(page, "shift-reports?businessDate=2024-01-02")
          imported = [row for row in reports if row.get("import_job_id")]
  ```

### [PASS] Excel Import: incomplete rows are surfaced for review


### [PASS] Inventory: receive, waste, idempotency and stock balance


### [PASS] Login


### [FAIL] POS: multi-item sale, totals, receipt and saved records

- Expected: Pandesal quantity stored on completed sale: 3
- Actual: Pandesal quantity stored on completed sale: '3'
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T142546Z-3b332bf2\e2e_test_pos.py_test_complete_sale_and_verify_ledger.png
- Possible cause: The expected UI state or control did not appear before Playwright's assertion timeout.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Add two catalog products to one sale.
  3. Increase the Pandesal quantity to three and check the tax-inclusive total.
  4. Read the persisted sales and product inventory ledger through authenticated APIs.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62428/pos'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuifbtn0000vr8cyvv7xknj', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuifbtu0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuifc2z000jvr8cwgmand70', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001E50D377A50>
  
      @pytest.mark.scenario("POS: multi-item sale, totals, receipt and saved records")
      def test_complete_sale_and_verify_ledger(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["admin"], diagnostics)
          page.goto(f"{BASE_URL}/pos")
          pandesal = fixtures["products"]["pandesal"]
          ensaymada = fixtures["products"]["ensaymada"]
          diagnostics.step("Add two catalog products to one sale.")
          product_search = page.get_by_placeholder("Search products...")
          product_search.fill(pandesal["name"])
          page.get_by_role("button", name=re.compile(re.escape(pandesal["name"]))).click()
          product_search.fill(ensaymada["name"])
          page.get_by_role("button", name=re.compile(re.escape(ensaymada["name"]))).click()
          diagnostics.step("Increase the Pandesal quantity to three and check the tax-inclusive total.")
          product_search.fill("")
          pandesal_row = page.get_by_text(pandesal["name"], exact=True).last.locator("xpath=../..")
          pandesal_row.get_by_role("button").nth(1).click()
          pandesal_row.get_by_role("button").nth(1).click()
          expect(page.get_by_text("₱37.50", exact=True)).to_be_visible()
          expect(page.get_by_text("₱4.50", exact=True)).to_be_visible()
          expect(page.get_by_text("₱42.00", exact=True)).to_be_visible()
          page.get_by_placeholder("Amount tendered").fill("50")
          page.get_by_role("button", name=re.compile("Complete Sale")).click()
          expect(page.get_by_role("heading", name="Receipt")).to_be_visible(timeout=15_000)
          expect(page.get_by_role("dialog")).to_contain_text("E2E Pandesal x3")
          expect(page.get_by_role("dialog")).to_contain_text("E2E Ensaymada x1")
          expect(page.get_by_role("dialog")).to_contain_text("₱42.00")
          expect(page.get_by_role("dialog")).to_contain_text("₱8.00")
      
          diagnostics.step("Read the persisted sales and product inventory ledger through authenticated APIs.")
          sales = api_get(page, "sales")
  ```

### [FAIL] Products: create from the product form

- Expected: Product form saves a valid product with HTTP 201.
- Actual: HTTP 500: {"error":{"code":"INTERNAL_ERROR","message":"Internal server error"}}
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T142546Z-3b332bf2\e2e_test_products.py_test_create_product_from_form.png
- Possible cause: A backend API request returned a server error; inspect the request and backend.log.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Create a synthetic bakery product using the visible product form and its default optional fields.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62428/inventory/products'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001E50D5FC450>
  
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

- Expected: The scenario completes without a browser assertion, setup, or API failure.
- Actual: playwright._impl._errors.Error: Locator.fill: Error: strict mode violation: get_by_label("Cashier explanation") resolved to 2 elements:
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T142546Z-3b332bf2\e2e_test_reports.py_test_shift_report_date_filter_and_sales_totals.png
- Possible cause: The test locator matched multiple accessible elements; inspect the actual control and refine its scope.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_cashier.
  2. Open a new morning shift report for 2026-12-16.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62428/shift-reports/new'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuifbtn0000vr8cyvv7xknj', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuifbtu0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuifc2z000jvr8cwgmand70', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001E50D6058B0>
  
      @pytest.mark.scenario("Reports: date filter and shift sales totals")
      def test_shift_report_date_filter_and_sales_totals(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["cashier"], diagnostics)
          business_date = manila_business_date(page, days_ago=3)
          product = fixtures["products"]["pandesal"]
  >       report = create_shift_report(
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
  
  e2e\test_reports.py:12: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  e2e\helpers.py:125: in create_shift_report
      page.get_by_label("Cashier explanation").fill(cashier_explanation)
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\sync_api\_generated.py:11846: in fill
      self._sync(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\locator.py:354: in fill
      return await self._frame.fill(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\frame.py:724: in fill
      return await self._channel.fill(
  ```

### [FAIL] Shift Reports: morning, night, reconciliation and audit confirmation

- Expected: The scenario completes without a browser assertion, setup, or API failure.
- Actual: playwright._impl._errors.TimeoutError: Page.expect_response: Timeout 20000ms exceeded while waiting for event "response"
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T142546Z-3b332bf2\e2e_test_shifts.py_test_morning_and_night_shift_reports_are_confirmed_and_audited.png
- Possible cause: The expected UI state or control did not appear before Playwright's assertion timeout.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_cashier.
  2. Open a new morning shift report for 2026-12-19.
  3. Enter inventory counts and cash reconciliation values, then submit the shift report.
  4. Independently confirm report cmxuig4fq000zvrwcldcq1bdg as the branch owner.
  5. Open a new night shift report for 2026-12-19.
  6. Enter inventory counts and cash reconciliation values, then submit the shift report.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62428/shift-reports/new'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuifbtn0000vr8cyvv7xknj', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuifbtu0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuifc2z000jvr8cwgmand70', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001E50D98F930>
  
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
  >       night = create_shift_report(
              page, business_date=business_date, shift="night", product_id=product["id"], product_name=product["name"],
              beginning=8, ending=5, cash_sales="30.00", opening_cash="120.00", closing_cash="150.00", diagnostics=diagnostics,
          )
  
  e2e\test_shifts.py:36: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  e2e\helpers.py:131: in create_shift_report
      with page.expect_response(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\_sync_base.py:89: in __exit__
      self._event.value
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\_sync_base.py:54: in value
      raise exception
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\channel_owner.py:394: in finish
      raise e from None
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\channel_owner.py:353: in finish
      result = await zone.run_async(lambda: awaitable)
               ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  ```

### [FAIL] Shift Reports: negative inventory discrepancy requires explanation

- Expected: The scenario completes without a browser assertion, setup, or API failure.
- Actual: AssertionError: Locator expected to contain text 'negative sales quantity'
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T142546Z-3b332bf2\e2e_test_shifts.py_test_negative_shift_quantity_requires_explanation.png
- Possible cause: The test locator matched multiple accessible elements; inspect the actual control and refine its scope.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_cashier.
  2. Attempt to submit an explained cash reconciliation with a negative calculated product quantity.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62428/shift-reports/new'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuifbtn0000vr8cyvv7xknj', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuifbtu0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuifc2z000jvr8cwgmand70', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001E511D40830>
  
      @pytest.mark.scenario("Shift Reports: negative inventory discrepancy requires explanation")
      def test_negative_shift_quantity_requires_explanation(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["cashier"], diagnostics)
          business_date = manila_business_date(page, days_ago=2)
          page.goto(f"{BASE_URL}/shift-reports/new")
          page.get_by_label("Business date").fill(business_date)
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
          diagnostics.step("Attempt to submit an explained cash reconciliation with a negative calculated product quantity.")
          page.get_by_role("button", name="Submit Shift Report").click()
          expect(page.get_by_label("Inventory discrepancy explanation 1")).to_be_visible()
  >       expect(page.get_by_role("alert")).to_contain_text("negative sales quantity")
  E       AssertionError: Locator expected to contain text 'negative sales quantity'
  E       Actual value: None
  E       Error: strict mode violation: get_by_role("alert") resolved to 2 elements:
  E           1) <section role="alert" aria-live="assertive" class="rounded-lg border border-destructive/50 bg-destructive/5 p-4 text-sm">…</section> aka get_by_text("Review these fields before you continueCalculated quantity sold is -2. Check")
  E           2) <p role="alert" class="mb-3 text-sm text-destructive">Complete each product’s stock counts, document ma…</p> aka get_by_text("Complete each product’s stock")
  E        
  E       Call log:
  E         - Expect "to_contain_text" get_by_role("alert") with timeout 5000ms
  E         - waiting for get_by_role("alert")
  
  ```

### [FAIL] Shift Reports: branch owner self-confirmation is audited

- Expected: Self-confirmation audit event count: 1
- Actual: Self-confirmation audit event count: 0
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T142546Z-3b332bf2\e2e_test_shifts.py_test_owner_self_confirmation_creates_audit_event.png
- Possible cause: The expected UI state or control did not appear before Playwright's assertion timeout.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_owner.
  2. Open a new morning shift report for 2026-12-12.
  3. Enter inventory counts and cash reconciliation values, then submit the shift report.
  4. Confirm the owner's own submitted report and verify the self-confirmation audit event.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62428/shift-reports/cmxuigonf001ivrwc4bubkc91'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuifbtn0000vr8cyvv7xknj', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuifbtu0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuifc2z000jvr8cwgmand70', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001E511C75980>
  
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
  >       diagnostics.check("Self-confirmation audit event count", 1, len(confirmations))
  
  e2e\test_shifts.py:105: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  self = <e2e.config.ScenarioDiagnostics object at 0x000001E511C75980>
  description = 'Self-confirmation audit event count', expected = 1, actual = 0
  
      def check(self, description: str, expected: Any, actual: Any) -> None:
          if actual == expected:
              self.expected = None
              self.actual = None
              return
  ```

### [PASS] Shift Reports: concurrent submissions do not create duplicate revisions

