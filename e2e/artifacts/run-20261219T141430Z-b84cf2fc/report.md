# Crustos E2E Report

Pytest exit status: `1`

## Results

### [FAIL] Branches: Super Admin switch and branch access controls

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T141430Z-b84cf2fc\e2e_test_branches.py_test_admin_switches_branch_and_cashier_cannot_access_other_branch.png
- Possible cause: A browser API request failed at the network layer; inspect the failed URL and frontend/backend logs.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:56767/global'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxui0ufd0000vrb8n5yn1lyu', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxui0ufk0001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxui0uo3000hvrb8ecr1p10z', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000021A9F799E80>
  
      @pytest.mark.scenario("Branches: Super Admin switch and branch access controls")
      def test_admin_switches_branch_and_cashier_cannot_access_other_branch(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["admin"], diagnostics)
          page.goto(f"{BASE_URL}/global")
          branch_filter = page.get_by_label("Filter dashboard by branch")
          module = page.get_by_role("heading", name="Module Overview").locator("xpath=..").locator("xpath=..")
  >       all_branch_count = module.get_by_text("Branches", exact=True).locator("xpath=..").inner_text()
                             ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  
  e2e\test_branches.py:33: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\sync_api\_generated.py:12631: in inner_text
      self._sync(self._impl_obj.inner_text(timeout=to_milliseconds(timeout)))
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\locator.py:658: in inner_text
      return await self._frame.inner_text(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\frame.py:891: in inner_text
      await self._channel.innerText(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\channel_owner.py:410: in _mapped
      return mapper(await awaitable)
                    ^^^^^^^^^^^^^^^
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\channel_owner.py:394: in finish
      raise e from None
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\channel_owner.py:353: in finish
      result = await zone.run_async(lambda: awaitable)
               ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  self = <playwright._impl.utils.zones.Zone object at 0x0000021A9FADAC90>
  func = <function ChannelOwner._wrap_api_call.<locals>.finish.<locals>.<lambda> at 0x0000021A9F7FBC10>
  
  ```

### [FAIL] Security: expired token returns to login

- Expected: Expired session result: 'login form'
- Actual: Expired session result: 'login form'
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T141430Z-b84cf2fc\e2e_test_branches.py_test_expired_token_is_rejected.png
- Possible cause: A browser API request failed at the network layer; inspect the failed URL and frontend/backend logs.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Replace the session token with a validly signed but expired synthetic JWT.
- Error:
  ```text
  browser = <Browser type=<BrowserType name=chromium executable_path=C:\Users\Kurt Paul\AppData\Local\ms-playwright\chromium-1260\chrome-win64\chrome.exe> version=161.0.8219.4>
  request = <SubRequest 'page' for <Function test_expired_token_is_rejected>>
  
      @pytest.fixture
      def page(browser: Browser, request: pytest.FixtureRequest) -> Page:
          context = browser.new_context(
              base_url=BASE_URL,
              viewport={"width": 1440, "height": 1000},
              locale="en-PH",
              timezone_id="Asia/Manila",
          )
          page = context.new_page()
          telemetry: list[str] = []
          page.on("pageerror", lambda error: telemetry.append(f"Uncaught page error: {error}"))
          page.on(
              "console",
              lambda message: telemetry.append(f"Console error: {message.text}") if message.type == "error" else None,
          )
          page.on(
              "requestfailed",
              lambda failed: telemetry.append(f"API request failed: {failed.method} {failed.url} ({failed.failure})")
              if "/api/" in failed.url
              else None,
          )
          page.on(
              "response",
              lambda response: telemetry.append(f"API returned HTTP {response.status}: {response.request.method} {response.url}")
              if "/api/" in response.url and response.status >= 500
              else None,
          )
          request.node._e2e_telemetry = telemetry  # type: ignore[attr-defined]
          yield page
          call_report = getattr(request.node, "rep_call", None)
          try:
              if telemetry and not (call_report and call_report.failed):
  ```

### [FAIL] Security: invalid product selling prices are rejected

- Expected: Negative selling price is rejected by the product form/API: True
- Actual: Negative selling price is rejected by the product form/API: False
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T141430Z-b84cf2fc\e2e_test_branches.py_test_negative_product_price_is_rejected.png
- Possible cause: A backend API request returned a server error; inspect the request and backend.log.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Submit a synthetic product with a negative selling price through the product form.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:56767/inventory/products'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxui0ufd0000vrb8n5yn1lyu', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxui0ufk0001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxui0uo3000hvrb8ecr1p10z', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000021A9FEF0A50>
  
      @pytest.mark.scenario("Security: invalid product selling prices are rejected")
      def test_negative_product_price_is_rejected(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["admin"], diagnostics)
          page.goto(f"{BASE_URL}/inventory/products")
          name = f"E2E Invalid Price {int(time.time())}"
          sku = f"E2E-INVALID-{int(time.time())}"
          diagnostics.step("Submit a synthetic product with a negative selling price through the product form.")
          page.get_by_role("button", name="Add Product").click()
          dialog = page.get_by_role("dialog")
          inputs = dialog.locator("input")
          inputs.nth(0).fill(name)
          inputs.nth(1).fill(sku)
          inputs.nth(3).fill("-0.01")
          with page.expect_response(lambda response: response.request.method == "POST" and response.url.endswith("/api/products"), timeout=15_000) as response_info:
              dialog.get_by_role("button", name="Save").click()
          response = response_info.value
          created = None
          if 200 <= response.status < 300:
              created = response.json()
              if created.get("id"):
                  cleanup = api_request(page, "DELETE", f"products/{created['id']}")
                  assert cleanup.status in (200, 204), f"Synthetic invalid-price product cleanup failed: {cleanup.status}"
  >       diagnostics.check("Negative selling price is rejected by the product form/API", True, 400 <= response.status < 500)
  
  e2e\test_branches.py:93: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  self = <e2e.config.ScenarioDiagnostics object at 0x0000021A9FEF0A50>
  description = 'Negative selling price is rejected by the product form/API'
  expected = True, actual = False
  ```

### [FAIL] Dashboard

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T141430Z-b84cf2fc\e2e_test_dashboard.py_test_admin_opens_dashboard.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Open the executive dashboard from the application navigation.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:56767/global'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxui0ufd0000vrb8n5yn1lyu', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxui0ufk0001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxui0uo3000hvrb8ecr1p10z', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000021A9F78A190>
  
      @pytest.mark.scenario("Dashboard")
      def test_admin_opens_dashboard(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["admin"], diagnostics)
          diagnostics.step("Open the executive dashboard from the application navigation.")
          page.get_by_role("link", name="Global Dashboard").click()
          expect(page.get_by_role("heading", name="Executive Dashboard")).to_be_visible()
          expect(page.get_by_label("Filter dashboard by branch")).to_be_visible()
  >       expect(page.get_by_text(fixtures["branchAlpha"]["name"], exact=True)).to_be_visible()
  E       AssertionError: Locator expected to be visible
  E       Actual value: None
  E       Error: strict mode violation: get_by_text("E2E Alpha Bakery", exact=True) resolved to 3 elements:
  E           1) <span class="hidden max-w-[150px] truncate text-xs text-muted-foreground lg:inline">E2E Alpha Bakery</span> aka get_by_role("banner").get_by_text("E2E Alpha Bakery")
  E           2) <option value="cmxui0ufd0000vrb8n5yn1lyu">E2E Alpha Bakery</option> aka get_by_label("Filter dashboard by branch")
  E           3) <h2 class="font-semibold">E2E Alpha Bakery</h2> aka get_by_role("heading", name="E2E Alpha Bakery")
  E        
  E       Call log:
  E         - Expect "to_be_visible" get_by_text("E2E Alpha Bakery", exact=True) with timeout 5000ms
  E         - waiting for get_by_text("E2E Alpha Bakery", exact=True)
  
  e2e\test_dashboard.py:14: AssertionError
  ```

### [FAIL] Excel Import: preview, approve drafts and avoid duplicates

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T141430Z-b84cf2fc\e2e_test_import.py_test_import_preview_and_approve_drafts.png
- Possible cause: A browser API request failed at the network layer; inspect the failed URL and frontend/backend logs.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Open the real shift-report import workflow and preview a synthetic XLSX workbook.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:56767/shift-reports?importJobId=2c813a796121a6931493c1f63957142e'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxui0ufd0000vrb8n5yn1lyu', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxui0ufk0001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxui0uo3000hvrb8ecr1p10z', 'name': 'E2E Branch B Roll'}}, ...}
  tmp_path = WindowsPath('C:/Users/Kurt Paul/AppData/Local/Temp/pytest-of-Kurt Paul/pytest-1/test_import_preview_and_approv0')
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000021A9FA2EEA0>
  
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
  >       expect(page.get_by_text(fixtures["products"]["pandesal"]["name"], exact=False)).to_be_visible()
  E       AssertionError: Locator expected to be visible
  E       Actual value: None
  E       Error: strict mode violation: get_by_text("E2E Pandesal") resolved to 2 elements:
  E           1) <li>E2E Pandesal - 1 source rows - this bakery</li> aka get_by_text("E2E Pandesal - 1 source rows")
  E           2) <option value="cmxui0unw000dvrb8ofcsu5g5">E2E Pandesal · this bakery</option> aka get_by_label("Catalog product mapping for")
  E        
  E       Call log:
  E         - Expect "to_be_visible" get_by_text("E2E Pandesal") with timeout 5000ms
  E         - waiting for get_by_text("E2E Pandesal")
  
  e2e\test_import.py:37: AssertionError
  ```

### [FAIL] Excel Import: incomplete rows are surfaced for review

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T141430Z-b84cf2fc\e2e_test_import.py_test_incomplete_workbook_shows_validation_warning.png
- Possible cause: A browser API request failed at the network layer; inspect the failed URL and frontend/backend logs.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Preview an incomplete synthetic workbook and verify the missing total amount is reported.
- Error:
  ```text
  browser = <Browser type=<BrowserType name=chromium executable_path=C:\Users\Kurt Paul\AppData\Local\ms-playwright\chromium-1260\chrome-win64\chrome.exe> version=161.0.8219.4>
  request = <SubRequest 'page' for <Function test_incomplete_workbook_shows_validation_warning>>
  
      @pytest.fixture
      def page(browser: Browser, request: pytest.FixtureRequest) -> Page:
          context = browser.new_context(
              base_url=BASE_URL,
              viewport={"width": 1440, "height": 1000},
              locale="en-PH",
              timezone_id="Asia/Manila",
          )
          page = context.new_page()
          telemetry: list[str] = []
          page.on("pageerror", lambda error: telemetry.append(f"Uncaught page error: {error}"))
          page.on(
              "console",
              lambda message: telemetry.append(f"Console error: {message.text}") if message.type == "error" else None,
          )
          page.on(
              "requestfailed",
              lambda failed: telemetry.append(f"API request failed: {failed.method} {failed.url} ({failed.failure})")
              if "/api/" in failed.url
              else None,
          )
          page.on(
              "response",
              lambda response: telemetry.append(f"API returned HTTP {response.status}: {response.request.method} {response.url}")
              if "/api/" in response.url and response.status >= 500
              else None,
          )
          request.node._e2e_telemetry = telemetry  # type: ignore[attr-defined]
          yield page
          call_report = getattr(request.node, "rep_call", None)
          try:
              if telemetry and not (call_report and call_report.failed):
  ```

### [FAIL] Inventory: receive, waste, idempotency and stock balance

- Expected: Ingredient stock after +10 kg receipt and -3 kg waste: 27.0
- Actual: Ingredient stock after +10 kg receipt and -3 kg waste: 27.0
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T141430Z-b84cf2fc\e2e_test_inventory.py_test_inventory_transactions_update_branch_stock.png
- Possible cause: A browser API request failed at the network layer; inspect the failed URL and frontend/backend logs.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Record a 10 kg purchase receipt using the inventory transaction form.
  3. Record 3 kg of waste and verify the remaining balance after a refresh.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:56767/inventory/transactions'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxui0ufd0000vrb8n5yn1lyu', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxui0ufk0001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxui0uo3000hvrb8ecr1p10z', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000021A9F756140>
  
      @pytest.mark.scenario("Inventory: receive, waste, idempotency and stock balance")
      def test_inventory_transactions_update_branch_stock(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["admin"], diagnostics)
          branch_id = fixtures["branchAlpha"]["id"]
          ingredient = fixtures["ingredient"]
          page.goto(f"{BASE_URL}/inventory/transactions")
          diagnostics.step("Record a 10 kg purchase receipt using the inventory transaction form.")
          page.get_by_role("button", name="Record Transaction").click()
          dialog = page.get_by_role("dialog")
          combos = dialog.get_by_role("combobox")
          combos.nth(1).click()
          page.get_by_role("option", name=re.compile("purchase receipt", re.I)).click()
          combos.nth(2).click()
          page.get_by_role("option", name=ingredient["name"]).click()
          dialog.locator('input[type="number"]').fill("10")
          dialog.get_by_role("button", name="Save").click()
          expect(dialog).not_to_be_visible(timeout=10_000)
      
          diagnostics.step("Record 3 kg of waste and verify the remaining balance after a refresh.")
          page.get_by_role("button", name="Record Transaction").click()
          dialog = page.get_by_role("dialog")
          combos = dialog.get_by_role("combobox")
          combos.nth(1).click()
          page.get_by_role("option", name=re.compile("waste", re.I)).click()
          combos.nth(2).click()
          page.get_by_role("option", name=ingredient["name"]).click()
          dialog.locator('input[type="number"]').fill("3")
          dialog.get_by_role("button", name="Save").click()
          expect(dialog).not_to_be_visible(timeout=10_000)
          page.reload()
  ```

### [PASS] Login


### [FAIL] POS: multi-item sale, totals, receipt and saved records

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T141430Z-b84cf2fc\e2e_test_pos.py_test_complete_sale_and_verify_ledger.png
- Possible cause: A browser API request failed at the network layer; inspect the failed URL and frontend/backend logs.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Add two catalog products to one sale.
  3. Increase the Pandesal quantity to three and check the tax-inclusive total.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:56767/pos'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxui0ufd0000vrb8n5yn1lyu', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxui0ufk0001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxui0uo3000hvrb8ecr1p10z', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000021A9F74B950>
  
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
  >       expect(page.get_by_text("₱37.50", exact=True)).to_be_visible()
  E       AssertionError: Locator expected to be visible
  E       Actual value: None
  E       Error: element(s) not found 
  E       Call log:
  E         - Expect "to_be_visible" get_by_text("₱37.50", exact=True) with timeout 5000ms
  E         - waiting for get_by_text("₱37.50", exact=True)
  E       
  E       Aria snapshot:
  E       - complementary:
  E         - img
  E         - text: Panaderia
  E         - paragraph: ERP System
  E         - navigation:
  ```

### [FAIL] Products: create, edit, search and persist

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T141430Z-b84cf2fc\e2e_test_products.py_test_create_edit_search_product.png
- Possible cause: A backend API request returned a server error; inspect the request and backend.log.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Add a synthetic product through the Products page.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:56767/inventory/products'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000021A9FBECD50>
  
      @pytest.mark.scenario("Products: create, edit, search and persist")
      def test_create_edit_search_product(page, e2e_accounts, diagnostics):
          login_as(page, e2e_accounts["admin"], diagnostics)
          page.goto(f"{BASE_URL}/inventory/products")
          diagnostics.step("Add a synthetic product through the Products page.")
          name = f"E2E Test Loaf {uuid.uuid4().hex[:6]}"
          sku = f"E2E-SKU-{uuid.uuid4().hex[:8]}"
          page.get_by_role("button", name="Add Product").click()
          dialog = page.get_by_role("dialog")
          inputs = dialog.locator("input")
          inputs.nth(0).fill(name)
          inputs.nth(1).fill(sku)
          inputs.nth(3).fill("31.25")
          dialog.get_by_role("button", name="Save").click()
  >       expect(page.get_by_text(name, exact=True)).to_be_visible(timeout=10_000)
  E       AssertionError: Locator expected to be visible
  E       Actual value: None
  E       Error: element(s) not found 
  E       Call log:
  E         - Expect "to_be_visible" get_by_text("E2E Test Loaf f55f3b", exact=True) with timeout 10000ms
  E         - waiting for get_by_text("E2E Test Loaf f55f3b", exact=True)
  E       
  E       Aria snapshot:
  E       - dialog "New Product":
  E         - heading "New Product" [level=2]
  E         - text: Name
  E         - textbox: E2E Test Loaf f55f3b
  E         - text: SKU
  E         - textbox: E2E-SKU-9f22ea57
  E         - text: Barcode
  E         - textbox
  ```

### [FAIL] Reports: date filter and shift sales totals

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T141430Z-b84cf2fc\e2e_test_reports.py_test_shift_report_date_filter_and_sales_totals.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_cashier.
  2. Open a new morning shift report for 2026-12-16.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:56767/shift-reports/new'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxui0ufd0000vrb8n5yn1lyu', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxui0ufk0001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxui0uo3000hvrb8ecr1p10z', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000021AA1320F50>
  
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
  e2e\helpers.py:122: in create_shift_report
      page.get_by_label("Opening cash / confirmed starting float").fill(opening_cash)
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\sync_api\_generated.py:11846: in fill
      self._sync(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\locator.py:354: in fill
      return await self._frame.fill(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\frame.py:724: in fill
      return await self._channel.fill(
  ```

### [FAIL] Shift Reports: morning, night, reconciliation and audit confirmation

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T141430Z-b84cf2fc\e2e_test_shifts.py_test_morning_and_night_shift_reports_are_confirmed_and_audited.png
- Possible cause: A browser API request failed at the network layer; inspect the failed URL and frontend/backend logs.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_cashier.
  2. Open a new morning shift report for 2026-12-19.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:56767/shift-reports/new'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxui0ufd0000vrb8n5yn1lyu', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxui0ufk0001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxui0uo3000hvrb8ecr1p10z', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000021AA1322B70>
  
      @pytest.mark.scenario("Shift Reports: morning, night, reconciliation and audit confirmation")
      def test_morning_and_night_shift_reports_are_confirmed_and_audited(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["cashier"], diagnostics)
          business_date = manila_business_date(page)
          product = fixtures["products"]["pandesal"]
  >       morning = create_shift_report(
              page, business_date=business_date, shift="morning", product_id=product["id"], product_name=product["name"],
              beginning=10, ending=8, cash_sales="20.00", opening_cash="100.00", closing_cash="120.00", diagnostics=diagnostics,
          )
  
  e2e\test_shifts.py:29: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  e2e\helpers.py:122: in create_shift_report
      page.get_by_label("Opening cash / confirmed starting float").fill(opening_cash)
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\sync_api\_generated.py:11846: in fill
      self._sync(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\locator.py:354: in fill
      return await self._frame.fill(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\frame.py:724: in fill
      return await self._channel.fill(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\channel_owner.py:394: in finish
      raise e from None
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\channel_owner.py:353: in finish
      result = await zone.run_async(lambda: awaitable)
               ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  self = <playwright._impl.utils.zones.Zone object at 0x0000021AA3BCA850>
  func = <function ChannelOwner._wrap_api_call.<locals>.finish.<locals>.<lambda> at 0x0000021AA14ECCA0>
  
  ```

### [FAIL] Shift Reports: negative inventory discrepancy requires explanation

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T141430Z-b84cf2fc\e2e_test_shifts.py_test_negative_shift_quantity_requires_explanation.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_cashier.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:56767/shift-reports/new'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxui0ufd0000vrb8n5yn1lyu', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxui0ufk0001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxui0uo3000hvrb8ecr1p10z', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000021AA3BCE7B0>
  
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
          page.get_by_label("Cash sales before returns/discounts").fill("0.00")
  >       page.get_by_label("Opening cash / confirmed starting float").fill("0.00")
  
  e2e\test_shifts.py:74: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\sync_api\_generated.py:11846: in fill
      self._sync(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\locator.py:354: in fill
      return await self._frame.fill(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\frame.py:724: in fill
      return await self._channel.fill(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\channel_owner.py:394: in finish
      raise e from None
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\channel_owner.py:353: in finish
      result = await zone.run_async(lambda: awaitable)
               ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  ```

### [FAIL] Shift Reports: branch owner self-confirmation is audited

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T141430Z-b84cf2fc\e2e_test_shifts.py_test_owner_self_confirmation_creates_audit_event.png
- Possible cause: A browser API request failed at the network layer; inspect the failed URL and frontend/backend logs.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_owner.
  2. Open a new morning shift report for 2026-12-12.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:56767/shift-reports/new'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxui0ufd0000vrb8n5yn1lyu', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxui0ufk0001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxui0uo3000hvrb8ecr1p10z', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000021AA2B5B3F0>
  
      @pytest.mark.scenario("Shift Reports: branch owner self-confirmation is audited")
      def test_owner_self_confirmation_creates_audit_event(page, e2e_accounts, fixtures, diagnostics):
          login_as(page, e2e_accounts["owner"], diagnostics)
          business_date = manila_business_date(page, days_ago=7)
          product = fixtures["products"]["pandesal"]
  >       report = create_shift_report(
              page, business_date=business_date, shift="morning", product_id=product["id"], product_name=product["name"],
              beginning=2, ending=1, cash_sales="10.00", opening_cash="100.00", closing_cash="110.00", diagnostics=diagnostics,
          )
  
  e2e\test_shifts.py:93: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  e2e\helpers.py:122: in create_shift_report
      page.get_by_label("Opening cash / confirmed starting float").fill(opening_cash)
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\sync_api\_generated.py:11846: in fill
      self._sync(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\locator.py:354: in fill
      return await self._frame.fill(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\frame.py:724: in fill
      return await self._channel.fill(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\channel_owner.py:394: in finish
      raise e from None
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\channel_owner.py:353: in finish
      result = await zone.run_async(lambda: awaitable)
               ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  self = <playwright._impl.utils.zones.Zone object at 0x0000021AA299ED00>
  func = <function ChannelOwner._wrap_api_call.<locals>.finish.<locals>.<lambda> at 0x0000021AA2AC26C0>
  
  ```

### [FAIL] Shift Reports: concurrent submissions do not create duplicate revisions

- Expected: Concurrent submit HTTP statuses: [200, 409]
- Actual: Concurrent submit HTTP statuses: [200, 500]
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T141430Z-b84cf2fc\e2e_test_shifts.py_test_concurrent_submit_requests_create_one_revision.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_cashier.
  2. Send two simultaneous submissions for the same draft report.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:56767/pos'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxui0ufd0000vrb8n5yn1lyu', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxui0ufk0001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxui0uo3000hvrb8ecr1p10z', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000021AA3248BB0>
  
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
