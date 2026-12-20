# Crustos E2E Report

Pytest exit status: `1`

## Results

### [PASS] Branches: Super Admin switch and branch access controls


### [PASS] Security: expired token returns to login


### [FAIL] Security: invalid product selling prices are rejected

- Expected: Negative selling price receives HTTP 400-499 and is not persisted.
- Actual: HTTP 201: {'id': 'cmxuiudgz0001vrgkffshqaom', 'name': 'E2E Invalid Price 1797691062', 'sku': 'E2E-INVALID-1797691062', 'category': 'bread', 'productType': 'finished_good', 'sellingPrice': '-0.01', 'costPrice': '0', 'unit': 'pcs', 'imageUrl': None, 'shelfLifeDays': None, 'reorderPoint': '0', 'safetyStock': '0', 'status': 'active', 'barcode': None, 'description': None, 'branchId': 'cmxuiu5610000vrhwjk7ghsp0', 'createdAt': '2026-12-19T14:37:42.707Z', 'updatedAt': '2026-12-19T14:37:42.707Z'}
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T143718Z-7cb0f9ab\e2e_test_branches.py_test_negative_product_price_is_rejected.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Send a structurally valid synthetic product request with a negative selling price.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62910/inventory/products'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuiu5610000vrhwjk7ghsp0', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuiu5670001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuiu5ei000jvrhwn8d58fzo', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001BF0FC81BD0>
  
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
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T143718Z-7cb0f9ab\e2e_test_products.py_test_create_product_from_form.png
- Possible cause: A backend API request returned a server error; inspect the request and backend.log.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_superadmin.
  2. Create a synthetic bakery product using the visible product form and its default optional fields.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62910/inventory/products'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001BF0F68FE50>
  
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
- Actual: AssertionError: Locator expected to contain text 'Morning'
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T143718Z-7cb0f9ab\e2e_test_reports.py_test_shift_report_date_filter_and_sales_totals.png
- Possible cause: The expected UI state or control did not appear before Playwright's assertion timeout.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_cashier.
  2. Open a new morning shift report for 2026-12-16.
  3. Enter inventory counts and cash reconciliation values, then submit the shift report.
  4. Filter the reports page to the report's business date and verify the new report appears.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62910/shift-reports'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuiu5610000vrhwjk7ghsp0', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuiu5670001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuiu5ei000jvrhwn8d58fzo', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001BF10099C70>
  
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
          diagnostics.check("Submitted shift cash sales", Decimal("20.00"), Decimal(str(selected.get("cashSales", selected.get("cash_sales")))))
          diagnostics.check("Cash reconciliation variance", Decimal("5.00"), Decimal(str(selected.get("cashVariance", selected.get("cash_variance")))))
          switch_account(page, e2e_accounts["owner"])
          summary = api_get(page, f"shift-reports/summary?businessDate={business_date}")
          summary_sales = summary.get("productSalesSummary", summary.get("product_sales_summary", {}))
          diagnostics.check("Date-filtered recorded product sales", "20.00", str(summary_sales.get("totalSales", summary_sales.get("total_sales"))))
      
          diagnostics.step("Filter the reports page to the report's business date and verify the new report appears.")
  ```

### [FAIL] Shift Reports: morning, night, reconciliation and audit confirmation

- Expected: The scenario completes without a browser assertion, setup, or API failure.
- Actual: Failed: Browser/API errors were recorded:
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T143718Z-7cb0f9ab\e2e_test_shifts.py_test_morning_and_night_shift_reports_are_confirmed_and_audited.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_cashier.
  2. Open a new morning shift report for 2026-12-19.
  3. Enter inventory counts and cash reconciliation values, then submit the shift report.
  4. Independently confirm report cmxuiuy1h001cvrgk2a8d7u0b as the branch owner.
  5. Open a new night shift report for 2026-12-19.
  6. Enter inventory counts and cash reconciliation values, then submit the shift report.
  7. Independently confirm report cmxuiuzp2001vvrgkvih1tcvu as the branch owner.
  8. Read the reports' audit history and verify independent confirmation events.
- Error:
  ```text
  browser = <Browser type=<BrowserType name=chromium executable_path=C:\Users\Kurt Paul\AppData\Local\ms-playwright\chromium-1260\chrome-win64\chrome.exe> version=161.0.8219.4>
  request = <SubRequest 'page' for <Function test_morning_and_night_shift_reports_are_confirmed_and_audited>>
  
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
              lambda message: telemetry.append(f"Console error: {message.text}")
              if message.type == "error" and not message.text.startswith("Failed to load resource: the server responded with a status of")
              else None,
          )
          page.on(
              "requestfailed",
              lambda failed: telemetry.append(f"API request failed: {failed.method} {failed.url} ({failed.failure})")
              if "/api/" in failed.url and failed.failure != "net::ERR_ABORTED"
              else None,
          )
          page.on(
              "response",
              lambda response: telemetry.append(f"API returned HTTP {response.status}: {response.request.method} {response.url}")
              if "/api/" in response.url and response.status >= 500
              else telemetry.append(f"Page/resource returned HTTP {response.status}: {response.url}")
              if "/api/" not in response.url and response.status >= 400
              else None,
          )
          request.node._e2e_telemetry = telemetry  # type: ignore[attr-defined]
  ```

### [FAIL] Shift Reports: negative inventory discrepancy requires explanation

- Expected: The scenario completes without a browser assertion, setup, or API failure.
- Actual: Failed: Browser/API errors were recorded:
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T143718Z-7cb0f9ab\e2e_test_shifts.py_test_negative_shift_quantity_requires_explanation.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_cashier.
  2. Attempt to submit an explained cash reconciliation with a negative calculated product quantity.
- Error:
  ```text
  browser = <Browser type=<BrowserType name=chromium executable_path=C:\Users\Kurt Paul\AppData\Local\ms-playwright\chromium-1260\chrome-win64\chrome.exe> version=161.0.8219.4>
  request = <SubRequest 'page' for <Function test_negative_shift_quantity_requires_explanation>>
  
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
              lambda message: telemetry.append(f"Console error: {message.text}")
              if message.type == "error" and not message.text.startswith("Failed to load resource: the server responded with a status of")
              else None,
          )
          page.on(
              "requestfailed",
              lambda failed: telemetry.append(f"API request failed: {failed.method} {failed.url} ({failed.failure})")
              if "/api/" in failed.url and failed.failure != "net::ERR_ABORTED"
              else None,
          )
          page.on(
              "response",
              lambda response: telemetry.append(f"API returned HTTP {response.status}: {response.request.method} {response.url}")
              if "/api/" in response.url and response.status >= 500
              else telemetry.append(f"Page/resource returned HTTP {response.status}: {response.url}")
              if "/api/" not in response.url and response.status >= 400
              else None,
          )
          request.node._e2e_telemetry = telemetry  # type: ignore[attr-defined]
  ```

### [FAIL] Shift Reports: branch owner self-confirmation is audited

- Expected: The report is self-confirmed and history contains a self_confirmed audit event.
- Actual: selfConfirmed=False; history actions=['draft_created', 'opening_stock_entered', 'draft_updated', 'submitted', 'self_confirmed']
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T143718Z-7cb0f9ab\e2e_test_shifts.py_test_owner_self_confirmation_creates_audit_event.png
- Possible cause: The expected UI state or control did not appear before Playwright's assertion timeout.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_owner.
  2. Open a new morning shift report for 2026-12-12.
  3. Enter inventory counts and cash reconciliation values, then submit the shift report.
  4. Confirm the owner's own submitted report and verify the self-confirmation audit event.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62910/shift-reports/cmxuiv35n002pvrgkda8031sf'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuiu5610000vrhwjk7ghsp0', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuiu5670001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuiu5ei000jvrhwn8d58fzo', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001BF100BF040>
  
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
          if not saved_report.get("selfConfirmed", saved_report.get("self_confirmed")) or "self_confirmed" not in actions:
              diagnostics.expected = "The report is self-confirmed and history contains a self_confirmed audit event."
              diagnostics.actual = f"selfConfirmed={saved_report.get('selfConfirmed', saved_report.get('self_confirmed'))!r}; history actions={actions!r}"
  >           raise AssertionError(diagnostics.actual)
  E           AssertionError: selfConfirmed=False; history actions=['draft_created', 'opening_stock_entered', 'draft_updated', 'submitted', 'self_confirmed']
  
  e2e\test_shifts.py:117: AssertionError
  ```

### [FAIL] Shift Reports: concurrent submissions do not create duplicate revisions

- Expected: The scenario completes without a browser assertion, setup, or API failure.
- Actual: playwright._impl._errors.TimeoutError: Page.wait_for_function: Timeout 15000ms exceeded.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T143718Z-7cb0f9ab\e2e_test_shifts.py_test_concurrent_submit_requests_create_one_revision.png
- Possible cause: The expected UI state or control did not appear before Playwright's assertion timeout.
- Steps to reproduce:
  1. Open Crustos and sign in as e2e_cashier.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62910/'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '[REDACTED]'}, 'owner': {'username': 'e2e_owner', 'password': '[R...name': 'e2e_manager', 'password': '[REDACTED]'}, 'cashier': {'username': 'e2e_cashier', 'password': '[REDACTED]'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuiu5610000vrhwjk7ghsp0', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuiu5670001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxuiu5ei000jvrhwn8d58fzo', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x000001BF103401D0>
  
      @pytest.mark.scenario("Shift Reports: concurrent submissions do not create duplicate revisions")
      def test_concurrent_submit_requests_create_one_revision(page, e2e_accounts, fixtures, diagnostics):
  >       login_as(page, e2e_accounts["cashier"], diagnostics)
  
  e2e\test_shifts.py:125: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  e2e\helpers.py:24: in login_as
      page.wait_for_function("() => Boolean(localStorage.getItem('crustos_access_token'))", timeout=15_000)
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\sync_api\_generated.py:21502: in wait_for_function
      self._sync(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\page.py:1611: in wait_for_function
      return await self._main_frame.wait_for_function(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\frame.py:1197: in wait_for_function
      result = await self._channel.waitForFunction(
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\channel_owner.py:410: in _mapped
      return mapper(await awaitable)
                    ^^^^^^^^^^^^^^^
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\channel_owner.py:394: in finish
      raise e from None
  ..\AppData\Local\Programs\Python\Python314\Lib\site-packages\playwright\_impl\channel_owner.py:353: in finish
      result = await zone.run_async(lambda: awaitable)
               ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  self = <playwright._impl.utils.zones.Zone object at 0x000001BF1030D360>
  func = <function ChannelOwner._wrap_api_call.<locals>.finish.<locals>.<lambda> at 0x000001BF11C22350>
  
      async def run_async(self, func: Callable[[], Awaitable[R]]) -> R:
          # Python: run() of an async function. The coroutine runs when it is awaited,
          # so the zone must be current while it is awaited, not while it is created.
  ```
