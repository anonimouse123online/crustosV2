# Crustos Selenium E2E Report

Pytest exit status: `1`

## Results

### [PASS] Login

### [PASS] Dashboard

### [FAIL] Products: create from the product form

- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261220T044926Z-263b3169-selenium\e2e_selenium_test_scenarios.py_test_create_product_from_form.png

```text
driver = <selenium.webdriver.edge.webdriver.WebDriver (session="eafccd86ec7767b19e30cc06aec3d2a7")>
e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Cuc_I2AewABMqydCYxLVR9nPCUW7Sb-O'}, 'owner': {'username': 'e2e_o...ABMqydCYxLVR9nPCUW7Sb-O'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Cuc_I2AewABMqydCYxLVR9nPCUW7Sb-O'}, ...}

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
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ 
e2e_selenium\helpers.py:167: in wait_dialog_closed
    wait_for(driver, conditions.invisibility_of_element_located((By.CSS_SELECTOR, '[role="dialog"]')), timeout)
e2e_selenium\helpers.py:40: in wait_for
    return WebDriverWait(driver, timeout, poll_frequency=0.2).until(predicate)
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ 

self = <selenium.webdriver.support.wait.WebDriverWait (session="eafccd86ec7767b19e30cc06aec3d2a7")>
method = <function invisibility_of_element_located.<locals>._predicate at 0x0000027A3C979E80>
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

- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261220T044926Z-263b3169-selenium\e2e_selenium_test_scenarios.py_test_shift_report_date_filter_and_sales_totals.png

```text
driver = <selenium.webdriver.edge.webdriver.WebDriver (session="eafccd86ec7767b19e30cc06aec3d2a7")>
e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Cuc_I2AewABMqydCYxLVR9nPCUW7Sb-O'}, 'owner': {'username': 'e2e_o...ABMqydCYxLVR9nPCUW7Sb-O'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Cuc_I2AewABMqydCYxLVR9nPCUW7Sb-O'}, ...}
fixtures = {'branchAlpha': {'id': 'cmxvd9yda0000vrrcnulpnfc0', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxvd9ydk0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxvd9yq6000jvrrc67exty38', 'name': 'E2E Branch B Roll'}}, ...}

    @pytest.mark.scenario("Reports: date filter and shift sales totals")
    def test_shift_report_date_filter_and_sales_totals(driver, e2e_accounts, fixtures):
        login_as(driver, e2e_accounts["cashier"])
        selected_date = business_date(days_ago=3)
>       report_id = fill_shift_report(driver, date=selected_date, shift="morning", product=fixtures["products"]["pandesal"], beginning=5, ending=3, cash_sales="20.00", opening_cash="100.00", closing_cash="125.00", cashier_explanation="Synthetic cash overage used to verify reconciliation reporting.")
                    ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

e2e_selenium\test_scenarios.py:212: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ 
e2e_selenium\helpers.py:253: in fill_shift_report
    product_select = wait_for(driver, conditions.visibility_of_element_located((By.CSS_SELECTOR, 'select[aria-label="Product 1"]')))
                     ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
e2e_selenium\helpers.py:40: in wait_for
    return WebDriverWait(driver, timeout, poll_frequency=0.2).until(predicate)
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ 

self = <selenium.webdriver.support.wait.WebDriverWait (session="eafccd86ec7767b19e30cc06aec3d2a7")>
method = <function visibility_of_element_located.<locals>._predicate at 0x0000027A3C9B5FE0>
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
            >>> from selenium.webdriver.common.by import By
            >>> from selenium.webdriver.support.wait import WebDriverWait
            >>> from selenium.webdriver.support import expected_conditions as EC
            >>>
            >>> # Wait until an element is visible on the page
            >>> wait = WebDriverWait(driver, 10)
```

### [FAIL] Shift Reports: morning, night, reconciliation and audit confirmation

- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261220T044926Z-263b3169-selenium\e2e_selenium_test_scenarios.py_test_morning_and_night_shift_reports_are_confirmed_and_audited.png

```text
driver = <selenium.webdriver.edge.webdriver.WebDriver (session="eafccd86ec7767b19e30cc06aec3d2a7")>
e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Cuc_I2AewABMqydCYxLVR9nPCUW7Sb-O'}, 'owner': {'username': 'e2e_o...ABMqydCYxLVR9nPCUW7Sb-O'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Cuc_I2AewABMqydCYxLVR9nPCUW7Sb-O'}, ...}
fixtures = {'branchAlpha': {'id': 'cmxvd9yda0000vrrcnulpnfc0', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxvd9ydk0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxvd9yq6000jvrrc67exty38', 'name': 'E2E Branch B Roll'}}, ...}

    @pytest.mark.scenario("Shift Reports: morning, night, reconciliation and audit confirmation")
    def test_morning_and_night_shift_reports_are_confirmed_and_audited(driver, e2e_accounts, fixtures):
        login_as(driver, e2e_accounts["cashier"])
        today = business_date()
        product = fixtures["products"]["pandesal"]
>       morning_id = fill_shift_report(driver, date=today, shift="morning", product=product, beginning=10, ending=8, cash_sales="20.00", opening_cash="100.00", closing_cash="120.00")
                     ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

e2e_selenium\test_scenarios.py:234: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ 
e2e_selenium\helpers.py:253: in fill_shift_report
    product_select = wait_for(driver, conditions.visibility_of_element_located((By.CSS_SELECTOR, 'select[aria-label="Product 1"]')))
                     ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
e2e_selenium\helpers.py:40: in wait_for
    return WebDriverWait(driver, timeout, poll_frequency=0.2).until(predicate)
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ 

self = <selenium.webdriver.support.wait.WebDriverWait (session="eafccd86ec7767b19e30cc06aec3d2a7")>
method = <function visibility_of_element_located.<locals>._predicate at 0x0000027A3C9B5F30>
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
            >>> from selenium.webdriver.common.by import By
            >>> from selenium.webdriver.support.wait import WebDriverWait
            >>> from selenium.webdriver.support import expected_conditions as EC
            >>>
            >>> # Wait until an element is visible on the page
```

### [FAIL] Shift Reports: negative inventory discrepancy requires explanation

- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261220T044926Z-263b3169-selenium\e2e_selenium_test_scenarios.py_test_negative_shift_quantity_requires_explanation.png

```text
driver = <selenium.webdriver.edge.webdriver.WebDriver (session="eafccd86ec7767b19e30cc06aec3d2a7")>
e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Cuc_I2AewABMqydCYxLVR9nPCUW7Sb-O'}, 'owner': {'username': 'e2e_o...ABMqydCYxLVR9nPCUW7Sb-O'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Cuc_I2AewABMqydCYxLVR9nPCUW7Sb-O'}, ...}
fixtures = {'branchAlpha': {'id': 'cmxvd9yda0000vrrcnulpnfc0', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxvd9ydk0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxvd9yq6000jvrrc67exty38', 'name': 'E2E Branch B Roll'}}, ...}

    @pytest.mark.scenario("Shift Reports: negative inventory discrepancy requires explanation")
    def test_negative_shift_quantity_requires_explanation(driver, e2e_accounts, fixtures):
        login_as(driver, e2e_accounts["cashier"])
        selected_date = business_date(days_ago=2)
        navigate(driver, f"{BASE_URL}/shift-reports/new")
        fill(input_by_label(driver, "Business date"), selected_date)
        shift_select = next(control for control in driver.find_elements(By.TAG_NAME, "select") if {"morning", "night"}.issubset({option.get_attribute("value") for option in control.find_elements(By.TAG_NAME, "option")}))
        select_native(shift_select, "morning")
>       product_select = wait_for(driver, conditions.visibility_of_element_located((By.CSS_SELECTOR, 'select[aria-label="Product 1"]')))
                         ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

e2e_selenium\test_scenarios.py:260: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ 
e2e_selenium\helpers.py:40: in wait_for
    return WebDriverWait(driver, timeout, poll_frequency=0.2).until(predicate)
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ 

self = <selenium.webdriver.support.wait.WebDriverWait (session="eafccd86ec7767b19e30cc06aec3d2a7")>
method = <function visibility_of_element_located.<locals>._predicate at 0x0000027A3C9B68D0>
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
            >>> from selenium.webdriver.common.by import By
            >>> from selenium.webdriver.support.wait import WebDriverWait
            >>> from selenium.webdriver.support import expected_conditions as EC
            >>>
            >>> # Wait until an element is visible on the page
```

### [FAIL] Shift Reports: branch owner self-confirmation is audited

- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261220T044926Z-263b3169-selenium\e2e_selenium_test_scenarios.py_test_owner_self_confirmation_creates_audit_event.png

```text
driver = <selenium.webdriver.edge.webdriver.WebDriver (session="eafccd86ec7767b19e30cc06aec3d2a7")>
e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Cuc_I2AewABMqydCYxLVR9nPCUW7Sb-O'}, 'owner': {'username': 'e2e_o...ABMqydCYxLVR9nPCUW7Sb-O'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Cuc_I2AewABMqydCYxLVR9nPCUW7Sb-O'}, ...}
fixtures = {'branchAlpha': {'id': 'cmxvd9yda0000vrrcnulpnfc0', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxvd9ydk0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxvd9yq6000jvrrc67exty38', 'name': 'E2E Branch B Roll'}}, ...}

    @pytest.mark.scenario("Shift Reports: branch owner self-confirmation is audited")
    def test_owner_self_confirmation_creates_audit_event(driver, e2e_accounts, fixtures):
        login_as(driver, e2e_accounts["owner"])
>       report_id = fill_shift_report(driver, date=business_date(days_ago=7), shift="morning", product=fixtures["products"]["pandesal"], beginning=2, ending=1, cash_sales="10.00", opening_cash="100.00", closing_cash="110.00")
                    ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

e2e_selenium\test_scenarios.py:284: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ 
e2e_selenium\helpers.py:253: in fill_shift_report
    product_select = wait_for(driver, conditions.visibility_of_element_located((By.CSS_SELECTOR, 'select[aria-label="Product 1"]')))
                     ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
e2e_selenium\helpers.py:40: in wait_for
    return WebDriverWait(driver, timeout, poll_frequency=0.2).until(predicate)
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ 

self = <selenium.webdriver.support.wait.WebDriverWait (session="eafccd86ec7767b19e30cc06aec3d2a7")>
method = <function visibility_of_element_located.<locals>._predicate at 0x0000027A3C9B6F00>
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
            >>> from selenium.webdriver.common.by import By
            >>> from selenium.webdriver.support.wait import WebDriverWait
            >>> from selenium.webdriver.support import expected_conditions as EC
            >>>
            >>> # Wait until an element is visible on the page
            >>> wait = WebDriverWait(driver, 10)
            >>> element = wait.until(EC.visibility_of_element_located((By.ID, "exampleId")))
```

### [FAIL] Shift Reports: concurrent submissions do not create duplicate revisions

- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261220T044926Z-263b3169-selenium\e2e_selenium_test_scenarios.py_test_concurrent_submit_requests_create_one_revision.png

```text
driver = <selenium.webdriver.edge.webdriver.WebDriver (session="eafccd86ec7767b19e30cc06aec3d2a7")>
e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Cuc_I2AewABMqydCYxLVR9nPCUW7Sb-O'}, 'owner': {'username': 'e2e_o...ABMqydCYxLVR9nPCUW7Sb-O'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Cuc_I2AewABMqydCYxLVR9nPCUW7Sb-O'}, ...}
fixtures = {'branchAlpha': {'id': 'cmxvd9yda0000vrrcnulpnfc0', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxvd9ydk0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxvd9yq6000jvrrc67exty38', 'name': 'E2E Branch B Roll'}}, ...}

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
E       AssertionError: [(200, '{"id":"cmxvddv8j000mvrfcccz2djba","branchId":"cmxvd9yda0000vrrcnulpnfc0","businessDate":"2026-12-15T00:00:00.0...lesReconciliationDifference":"0.00"}'), (500, '{"error":{"code":"INTERNAL_ERROR","message":"Internal server error"}}')]
E       assert [200, 500] == [200, 409]
E         
E         At index 1 diff: [0m[94m500[39;49;00m[90m[39;49;00m != [0m[94m409[39;49;00m[90m[39;49;00m
E         Use -v to get more diff

e2e_selenium\test_scenarios.py:315: AssertionError
```

### [FAIL] Excel Import: preview, approve drafts and avoid duplicates

- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261220T044926Z-263b3169-selenium\e2e_selenium_test_scenarios.py_test_import_preview_and_approve_drafts.png

```text
driver = <selenium.webdriver.edge.webdriver.WebDriver (session="eafccd86ec7767b19e30cc06aec3d2a7")>
e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Cuc_I2AewABMqydCYxLVR9nPCUW7Sb-O'}, 'owner': {'username': 'e2e_o...ABMqydCYxLVR9nPCUW7Sb-O'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Cuc_I2AewABMqydCYxLVR9nPCUW7Sb-O'}, ...}
fixtures = {'branchAlpha': {'id': 'cmxvd9yda0000vrrcnulpnfc0', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxvd9ydk0001vr...itable Loaf', 'price': '18.00'}, 'betaProduct': {'id': 'cmxvd9yq6000jvrrc67exty38', 'name': 'E2E Branch B Roll'}}, ...}
tmp_path = WindowsPath('C:/Users/Kurt Paul/AppData/Local/Temp/pytest-of-Kurt Paul/pytest-9/test_import_preview_and_approv0')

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
        click_button(driver, "Approve All as Draft Shift Reports", timeout=60)
        wait_body_text(driver, "Confirmed spreadsheet import", timeout=35)
>       click_button(driver, "Approve All as Draft Shift Reports", index=1)

e2e_selenium\test_scenarios.py:335: 
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ 
e2e_selenium\helpers.py:127: in click_button
    button = wait_for(driver, find_button, timeout=timeout)
             ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
e2e_selenium\helpers.py:40: in wait_for
    return WebDriverWait(driver, timeout, poll_frequency=0.2).until(predicate)
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ 

self = <selenium.webdriver.support.wait.WebDriverWait (session="eafccd86ec7767b19e30cc06aec3d2a7")>
method = <function click_button.<locals>.find_button at 0x0000027A3C9B7CC0>, message = ''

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
```

### [PASS] Excel Import: incomplete rows are surfaced for review
