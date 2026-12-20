# Crustos Selenium E2E Report

Pytest exit status: `1`

## Results

### [PASS] Login

### [PASS] Dashboard

### [FAIL] Products: create from the product form

- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261220T043851Z-63e3962d-selenium\e2e_selenium_test_scenarios.py_test_create_product_from_form.png

```text
driver = <selenium.webdriver.edge.webdriver.WebDriver (session="091dffeb09407166c84dfa8d6704169b")>
e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '6dcZ4G5YTUO2uMlOduNydtd3OXDt_Fyt'}, 'owner': {'username': 'e2e_o...UO2uMlOduNydtd3OXDt_Fyt'}, 'cashier': {'username': 'e2e_cashier', 'password': '6dcZ4G5YTUO2uMlOduNydtd3OXDt_Fyt'}, ...}

    @pytest.mark.scenario("Products: create from the product form")
    def test_create_product_from_form(driver, e2e_accounts):
        login_as(driver, e2e_accounts["admin"])
        navigate(driver, f"{BASE_URL}/inventory/products")
        name = f"E2E Selenium Loaf {uuid.uuid4().hex[:6]}"
        sku = f"E2E-SEL-{uuid.uuid4().hex[:8]}"
        click_button(driver, "Add Product")
        dialog = find_dialog(driver)
        inputs = dialog.find_elements(By.TAG_NAME, "input")
        fill(inputs[0], name)
        fill(inputs[1], sku)
        fill(inputs[3], "31.25")
        click_button(driver, "Save", within=dialog)
>       wait_dialog_closed(driver, timeout=20)

e2e_selenium\test_scenarios.py:111: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
e2e_selenium\helpers.py:146: in wait_dialog_closed
    wait_for(driver, conditions.invisibility_of_element_located((By.CSS_SELECTOR, '[role="dialog"]')), timeout)
e2e_selenium\helpers.py:39: in wait_for
    return WebDriverWait(driver, timeout, poll_frequency=0.2).until(predicate)
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

self = <selenium.webdriver.support.wait.WebDriverWait (session="091dffeb09407166c84dfa8d6704169b")>
method = <function invisibility_of_element_located.<locals>._predicate at 0x00000263F55D5C70>
message = ''

    def until(self, method: Callable[[D], Literal[False] | T], message: str = "") -> T:
        """Wait until the method returns a value that is not False.
    
        Calls the method provided with the driver as an argument until the
        return value does not evaluate to ``False``.
    
        Args:
            method: A callable object that takes a WebDriver instance as an
                argument.
            message: Optional message for TimeoutException.
    
        Returns:
            The result of the last call to `method`.
    
        Raises:
            TimeoutException: If 'method' does not return a truthy value within
                the WebDriverWait object's timeout.
    
        Example:
```

### [PASS] Products: edit price, search and persist

### [PASS] Inventory: receive, waste, idempotency and stock balance

### [PASS] POS: multi-item sale, totals, receipt and saved records

### [FAIL] Reports: date filter and shift sales totals

- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261220T043851Z-63e3962d-selenium\e2e_selenium_test_scenarios.py_test_shift_report_date_filter_and_sales_totals.png

```text
driver = <selenium.webdriver.edge.webdriver.WebDriver (session="091dffeb09407166c84dfa8d6704169b")>
e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '6dcZ4G5YTUO2uMlOduNydtd3OXDt_Fyt'}, 'owner': {'username': 'e2e_o...UO2uMlOduNydtd3OXDt_Fyt'}, 'cashier': {'username': 'e2e_cashier', 'password': '6dcZ4G5YTUO2uMlOduNydtd3OXDt_Fyt'}, ...}
fixtures = {'branchAlpha': {'id': 'cmxvcwb2k0000vrgojcs2jk3y', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxvcwb2q0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxvcwbbj000jvrgobc2xwl92', 'name': 'E2E Branch B Roll'}}, ...}

    @pytest.mark.scenario("Reports: date filter and shift sales totals")
    def test_shift_report_date_filter_and_sales_totals(driver, e2e_accounts, fixtures):
        login_as(driver, e2e_accounts["cashier"])
        selected_date = business_date(days_ago=3)
>       report_id = fill_shift_report(driver, date=selected_date, shift="morning", product=fixtures["products"]["pandesal"], beginning=5, ending=3, cash_sales="20.00", opening_cash="100.00", closing_cash="125.00", cashier_explanation="Synthetic cash overage used to verify reconciliation reporting.")
                    ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

e2e_selenium\test_scenarios.py:212: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

driver = <selenium.webdriver.edge.webdriver.WebDriver (session="091dffeb09407166c84dfa8d6704169b")>
date = '2026-12-17', shift = 'morning'
product = {'id': 'cmxvcwbb9000dvrgofjjw2cza', 'name': 'E2E Pandesal', 'price': '10.00'}
beginning = 5, ending = 3, cash_sales = '20.00', opening_cash = '100.00'
closing_cash = '125.00'
cashier_explanation = 'Synthetic cash overage used to verify reconciliation reporting.'

    def fill_shift_report(
        driver: Any,
        *,
        date: str,
        shift: str,
        product: dict[str, str],
        beginning: int,
        ending: int,
        cash_sales: str,
        opening_cash: str,
        closing_cash: str,
        cashier_explanation: str = "",
    ) -> str:
        navigate(driver, f"{BASE_URL}/shift-reports/new")
        fill(input_by_label(driver, "Business date"), date)
        shift_controls = driver.find_elements(By.CSS_SELECTOR, "select")
        shift_select = next((control for control in shift_controls if {"morning", "night"}.issubset({opt.get_attribute("value") for opt in Select(control).options})), None)
        if shift_select is None:
>           raise AssertionError("The shift type selector was not found.")
E           AssertionError: The shift type selector was not found.

e2e_selenium\helpers.py:230: AssertionError
```

### [FAIL] Shift Reports: morning, night, reconciliation and audit confirmation

- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261220T043851Z-63e3962d-selenium\e2e_selenium_test_scenarios.py_test_morning_and_night_shift_reports_are_confirmed_and_audited.png

```text
driver = <selenium.webdriver.edge.webdriver.WebDriver (session="091dffeb09407166c84dfa8d6704169b")>
e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '6dcZ4G5YTUO2uMlOduNydtd3OXDt_Fyt'}, 'owner': {'username': 'e2e_o...UO2uMlOduNydtd3OXDt_Fyt'}, 'cashier': {'username': 'e2e_cashier', 'password': '6dcZ4G5YTUO2uMlOduNydtd3OXDt_Fyt'}, ...}
fixtures = {'branchAlpha': {'id': 'cmxvcwb2k0000vrgojcs2jk3y', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxvcwb2q0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxvcwbbj000jvrgobc2xwl92', 'name': 'E2E Branch B Roll'}}, ...}

    @pytest.mark.scenario("Shift Reports: morning, night, reconciliation and audit confirmation")
    def test_morning_and_night_shift_reports_are_confirmed_and_audited(driver, e2e_accounts, fixtures):
        login_as(driver, e2e_accounts["cashier"])
        today = business_date()
        product = fixtures["products"]["pandesal"]
>       morning_id = fill_shift_report(driver, date=today, shift="morning", product=product, beginning=10, ending=8, cash_sales="20.00", opening_cash="100.00", closing_cash="120.00")
                     ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

e2e_selenium\test_scenarios.py:234: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

driver = <selenium.webdriver.edge.webdriver.WebDriver (session="091dffeb09407166c84dfa8d6704169b")>
date = '2026-12-20', shift = 'morning'
product = {'id': 'cmxvcwbb9000dvrgofjjw2cza', 'name': 'E2E Pandesal', 'price': '10.00'}
beginning = 10, ending = 8, cash_sales = '20.00', opening_cash = '100.00'
closing_cash = '120.00', cashier_explanation = ''

    def fill_shift_report(
        driver: Any,
        *,
        date: str,
        shift: str,
        product: dict[str, str],
        beginning: int,
        ending: int,
        cash_sales: str,
        opening_cash: str,
        closing_cash: str,
        cashier_explanation: str = "",
    ) -> str:
        navigate(driver, f"{BASE_URL}/shift-reports/new")
        fill(input_by_label(driver, "Business date"), date)
        shift_controls = driver.find_elements(By.CSS_SELECTOR, "select")
        shift_select = next((control for control in shift_controls if {"morning", "night"}.issubset({opt.get_attribute("value") for opt in Select(control).options})), None)
        if shift_select is None:
>           raise AssertionError("The shift type selector was not found.")
E           AssertionError: The shift type selector was not found.

e2e_selenium\helpers.py:230: AssertionError
```

### [FAIL] Shift Reports: negative inventory discrepancy requires explanation

- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261220T043851Z-63e3962d-selenium\e2e_selenium_test_scenarios.py_test_negative_shift_quantity_requires_explanation.png

```text
driver = <selenium.webdriver.edge.webdriver.WebDriver (session="091dffeb09407166c84dfa8d6704169b")>
e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '6dcZ4G5YTUO2uMlOduNydtd3OXDt_Fyt'}, 'owner': {'username': 'e2e_o...UO2uMlOduNydtd3OXDt_Fyt'}, 'cashier': {'username': 'e2e_cashier', 'password': '6dcZ4G5YTUO2uMlOduNydtd3OXDt_Fyt'}, ...}
fixtures = {'branchAlpha': {'id': 'cmxvcwb2k0000vrgojcs2jk3y', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxvcwb2q0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxvcwbbj000jvrgobc2xwl92', 'name': 'E2E Branch B Roll'}}, ...}

    @pytest.mark.scenario("Shift Reports: negative inventory discrepancy requires explanation")
    def test_negative_shift_quantity_requires_explanation(driver, e2e_accounts, fixtures):
        login_as(driver, e2e_accounts["cashier"])
        selected_date = business_date(days_ago=2)
        navigate(driver, f"{BASE_URL}/shift-reports/new")
        fill(input_by_label(driver, "Business date"), selected_date)
>       shift_select = next(control for control in driver.find_elements(By.TAG_NAME, "select") if {"morning", "night"}.issubset({option.get_attribute("value") for option in control.find_elements(By.TAG_NAME, "option")}))
                       ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
E       StopIteration

e2e_selenium\test_scenarios.py:258: StopIteration
```

### [FAIL] Shift Reports: branch owner self-confirmation is audited

- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261220T043851Z-63e3962d-selenium\e2e_selenium_test_scenarios.py_test_owner_self_confirmation_creates_audit_event.png

```text
driver = <selenium.webdriver.edge.webdriver.WebDriver (session="091dffeb09407166c84dfa8d6704169b")>
e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '6dcZ4G5YTUO2uMlOduNydtd3OXDt_Fyt'}, 'owner': {'username': 'e2e_o...UO2uMlOduNydtd3OXDt_Fyt'}, 'cashier': {'username': 'e2e_cashier', 'password': '6dcZ4G5YTUO2uMlOduNydtd3OXDt_Fyt'}, ...}
fixtures = {'branchAlpha': {'id': 'cmxvcwb2k0000vrgojcs2jk3y', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxvcwb2q0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxvcwbbj000jvrgobc2xwl92', 'name': 'E2E Branch B Roll'}}, ...}

    @pytest.mark.scenario("Shift Reports: branch owner self-confirmation is audited")
    def test_owner_self_confirmation_creates_audit_event(driver, e2e_accounts, fixtures):
        login_as(driver, e2e_accounts["owner"])
>       report_id = fill_shift_report(driver, date=business_date(days_ago=7), shift="morning", product=fixtures["products"]["pandesal"], beginning=2, ending=1, cash_sales="10.00", opening_cash="100.00", closing_cash="110.00")
                    ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

e2e_selenium\test_scenarios.py:284: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

driver = <selenium.webdriver.edge.webdriver.WebDriver (session="091dffeb09407166c84dfa8d6704169b")>
date = '2026-12-13', shift = 'morning'
product = {'id': 'cmxvcwbb9000dvrgofjjw2cza', 'name': 'E2E Pandesal', 'price': '10.00'}
beginning = 2, ending = 1, cash_sales = '10.00', opening_cash = '100.00'
closing_cash = '110.00', cashier_explanation = ''

    def fill_shift_report(
        driver: Any,
        *,
        date: str,
        shift: str,
        product: dict[str, str],
        beginning: int,
        ending: int,
        cash_sales: str,
        opening_cash: str,
        closing_cash: str,
        cashier_explanation: str = "",
    ) -> str:
        navigate(driver, f"{BASE_URL}/shift-reports/new")
        fill(input_by_label(driver, "Business date"), date)
        shift_controls = driver.find_elements(By.CSS_SELECTOR, "select")
        shift_select = next((control for control in shift_controls if {"morning", "night"}.issubset({opt.get_attribute("value") for opt in Select(control).options})), None)
        if shift_select is None:
>           raise AssertionError("The shift type selector was not found.")
E           AssertionError: The shift type selector was not found.

e2e_selenium\helpers.py:230: AssertionError
```

### [FAIL] Shift Reports: concurrent submissions do not create duplicate revisions

- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261220T043851Z-63e3962d-selenium\e2e_selenium_test_scenarios.py_test_concurrent_submit_requests_create_one_revision.png

```text
driver = <selenium.webdriver.edge.webdriver.WebDriver (session="091dffeb09407166c84dfa8d6704169b")>
e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '6dcZ4G5YTUO2uMlOduNydtd3OXDt_Fyt'}, 'owner': {'username': 'e2e_o...UO2uMlOduNydtd3OXDt_Fyt'}, 'cashier': {'username': 'e2e_cashier', 'password': '6dcZ4G5YTUO2uMlOduNydtd3OXDt_Fyt'}, ...}
fixtures = {'branchAlpha': {'id': 'cmxvcwb2k0000vrgojcs2jk3y', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxvcwb2q0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxvcwbbj000jvrgobc2xwl92', 'name': 'E2E Branch B Roll'}}, ...}

    @pytest.mark.scenario("Shift Reports: concurrent submissions do not create duplicate revisions")
    def test_concurrent_submit_requests_create_one_revision(driver, e2e_accounts, fixtures):
        login_as(driver, e2e_accounts["cashier"])
        selected_date = business_date(days_ago=5)
        status, created = api_request(driver, "POST", "shift-reports", payload={"businessDate": selected_date, "shiftType": "night", "idempotencyKey": str(uuid.uuid4()), "branchId": fixtures["branchAlpha"]["id"]})
        assert status == 201, created
        report_id = created["report"]["id"]
        status, saved = api_request(driver, "PUT", f"shift-reports/{report_id}/draft", payload={"version": 1, "cashSales": "0.00", "openingCash": "0.00", "countedClosingCash": "0.00", "productSales": []})
        assert status == 200, saved
        token = driver.execute_script("return localStorage.getItem('crustos_access_token')")
        def submit_once():
            request = urllib.request.Request(f"{API_BASE_URL}/shift-reports/{report_id}/submit", data=b"{}", headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"}, method="POST")
            try:
                with urllib.request.urlopen(request, timeout=20) as response:
                    return response.status, response.read().decode("utf-8")
            except urllib.error.HTTPError as error:
                return error.code, error.read().decode("utf-8")
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: submit_once(), range(2)))
        history = api_get(driver, f"shift-reports/{report_id}/history")
        submitted = [event for event in history["events"] if event["action"] == "submitted"]
        reports = api_get(driver, f"shift-reports?businessDate={selected_date}")
>       assert sorted(status for status, _ in results) == [200, 409], results
E       AssertionError: [(200, '{"id":"cmxvcyugj000mvrs0m072o48m","branchId":"cmxvcwb2k0000vrgojcs2jk3y","businessDate":"2026-12-15T00:00:00.0...lesReconciliationDifference":"0.00"}'), (500, '{"error":{"code":"INTERNAL_ERROR","message":"Internal server error"}}')]
E       assert [200, 500] == [200, 409]
E         
E         At index 1 diff: 500 != 409
E         Use -v to get more diff

e2e_selenium\test_scenarios.py:315: AssertionError
```

### [FAIL] Excel Import: preview, approve drafts and avoid duplicates

- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261220T043851Z-63e3962d-selenium\e2e_selenium_test_scenarios.py_test_import_preview_and_approve_drafts.png

```text
driver = <selenium.webdriver.edge.webdriver.WebDriver (session="091dffeb09407166c84dfa8d6704169b")>
e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': '6dcZ4G5YTUO2uMlOduNydtd3OXDt_Fyt'}, 'owner': {'username': 'e2e_o...UO2uMlOduNydtd3OXDt_Fyt'}, 'cashier': {'username': 'e2e_cashier', 'password': '6dcZ4G5YTUO2uMlOduNydtd3OXDt_Fyt'}, ...}
fixtures = {'branchAlpha': {'id': 'cmxvcwb2k0000vrgojcs2jk3y', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxvcwb2q0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxvcwbbj000jvrgobc2xwl92', 'name': 'E2E Branch B Roll'}}, ...}
tmp_path = WindowsPath('C:/Users/Kurt Paul/AppData/Local/Temp/pytest-of-Kurt Paul/pytest-8/test_import_preview_and_approv0')

    @pytest.mark.scenario("Excel Import: preview, approve drafts and avoid duplicates")
    def test_import_preview_and_approve_drafts(driver, e2e_accounts, fixtures, tmp_path):
        login_as(driver, e2e_accounts["admin"])
        path = make_workbook(tmp_path / "synthetic-shift-report.xlsx", {
            "business_date": "2024-01-02", "shift_type": "morning", "product_name": fixtures["products"]["pandesal"]["name"],
            "beginning_qty": 10, "produced_qty": 0, "pull_out_qty": 0, "delivery_return": 0,
            "ending_qty": 8, "quantity_sold": 2, "unit_price": 10, "total_amount": 20,
        })
        navigate(driver, f"{BASE_URL}/shift-reports?importMode=1&newImport=1")
        file_input = driver.find_element(By.CSS_SELECTOR, 'input[type="file"]')
        file_input.send_keys(str(path.resolve()))
        pause_after_action()
        click_button(driver, "Preview workbook")
>       click_button(driver, "Approve All as Draft Shift Reports", timeout=60)

e2e_selenium\test_scenarios.py:333: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
e2e_selenium\helpers.py:106: in click_button
    button = wait_for(driver, find_button, timeout=timeout)
             ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
e2e_selenium\helpers.py:39: in wait_for
    return WebDriverWait(driver, timeout, poll_frequency=0.2).until(predicate)
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
..\AppData\Local\Programs\Python\Python314\Lib\site-packages\selenium\webdriver\support\wait.py:112: in until
    value = method(self._driver)
            ^^^^^^^^^^^^^^^^^^^^
e2e_selenium\helpers.py:99: in find_button
    accessible = " ".join((button.get_attribute("aria-label") or button.text or "").split())
                           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
..\AppData\Local\Programs\Python\Python314\Lib\site-packages\selenium\webdriver\remote\webelement.py:216: in get_attribute
    attribute_value = self.parent.execute_script(
..\AppData\Local\Programs\Python\Python314\Lib\site-packages\selenium\webdriver\remote\webdriver.py:680: in execute_script
    return self.execute(command, {"script": script, "args": converted_args})["value"]
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
..\AppData\Local\Programs\Python\Python314\Lib\site-packages\selenium\webdriver\remote\webdriver.py:569: in execute
    self.error_handler.check_response(response)
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

self = <selenium.webdriver.remote.errorhandler.ErrorHandler object at 0x00000263F55F1BE0>
response = {'status': 404, 'value': '{"value":{"error":"stale element reference","message":"stale element reference: stale elemen...3c475d7a]\\n\\t(No symbol) [0x7ff63c4674c8]\\n\\t(No symbol) [0x7ffe2f03dda7]\\n\\t(No symbol) [0x7ffe2fbf9c6c]\\n"}}'}

    def check_response(self, response: dict[str, Any]) -> None:
        """Check that a JSON response from the WebDriver does not have an error.
    
        Args:
```

### [PASS] Excel Import: incomplete rows are surfaced for review
