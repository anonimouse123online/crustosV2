# Crustos E2E Report

Pytest exit status: `1`

## Results

### [FAIL] Branches: Super Admin switch and branch access controls

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_branches.py_test_admin_switches_branch_and_cashier_cannot_access_other_branch.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page and sign in as e2e_superadmin.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuhs47u0000vrewwx3dvugd', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuhs4820001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxuhs4gg000hvrewo2nxjfzh', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC6138C0>
  
      @pytest.mark.scenario("Branches: Super Admin switch and branch access controls")
      def test_admin_switches_branch_and_cashier_cannot_access_other_branch(page, e2e_accounts, fixtures, diagnostics):
  >       login_as(page, e2e_accounts["admin"], diagnostics)
  
  e2e\test_branches.py:29: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC6138C0>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  E       - paragraph: The page "login" could not be found in this application.
  ```

### [FAIL] Security: expired token returns to login

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_branches.py_test_expired_token_is_rejected.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page and sign in as e2e_superadmin.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC91DA90>
  
      @pytest.mark.scenario("Security: expired token returns to login")
      def test_expired_token_is_rejected(page, e2e_accounts, diagnostics):
  >       login_as(page, e2e_accounts["admin"], diagnostics)
  
  e2e\test_branches.py:63: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC91DA90>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  E       - paragraph: The page "login" could not be found in this application.
  E       - paragraph: Admin Note
  ```

### [FAIL] Security: invalid product selling prices are rejected

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_branches.py_test_negative_product_price_is_rejected.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page and sign in as e2e_superadmin.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuhs47u0000vrewwx3dvugd', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuhs4820001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxuhs4gg000hvrewo2nxjfzh', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DECB42210>
  
      @pytest.mark.scenario("Security: invalid product selling prices are rejected")
      def test_negative_product_price_is_rejected(page, e2e_accounts, fixtures, diagnostics):
  >       login_as(page, e2e_accounts["admin"], diagnostics)
  
  e2e\test_branches.py:73: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DECB42210>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  E       - paragraph: The page "login" could not be found in this application.
  ```

### [FAIL] Dashboard

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_dashboard.py_test_admin_opens_dashboard.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page and sign in as e2e_superadmin.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuhs47u0000vrewwx3dvugd', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuhs4820001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxuhs4gg000hvrewo2nxjfzh', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC6BE650>
  
      @pytest.mark.scenario("Dashboard")
      def test_admin_opens_dashboard(page, e2e_accounts, fixtures, diagnostics):
  >       login_as(page, e2e_accounts["admin"], diagnostics)
  
  e2e\test_dashboard.py:9: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC6BE650>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  E       - paragraph: The page "login" could not be found in this application.
  ```

### [FAIL] Excel Import: preview, approve drafts and avoid duplicates

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_import.py_test_import_preview_and_approve_drafts.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page and sign in as e2e_superadmin.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuhs47u0000vrewwx3dvugd', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuhs4820001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxuhs4gg000hvrewo2nxjfzh', 'name': 'E2E Branch B Roll'}}, ...}
  tmp_path = WindowsPath('C:/Users/Kurt Paul/AppData/Local/Temp/pytest-of-Kurt Paul/pytest-0/test_import_preview_and_approv0')
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC872520>
  
      @pytest.mark.scenario("Excel Import: preview, approve drafts and avoid duplicates")
      def test_import_preview_and_approve_drafts(page, e2e_accounts, fixtures, tmp_path, diagnostics):
  >       login_as(page, e2e_accounts["admin"], diagnostics)
  
  e2e\test_import.py:24: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC872520>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  ```

### [FAIL] Excel Import: incomplete rows are surfaced for review

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_import.py_test_incomplete_workbook_shows_validation_warning.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page and sign in as e2e_superadmin.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuhs47u0000vrewwx3dvugd', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuhs4820001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxuhs4gg000hvrewo2nxjfzh', 'name': 'E2E Branch B Roll'}}, ...}
  tmp_path = WindowsPath('C:/Users/Kurt Paul/AppData/Local/Temp/pytest-of-Kurt Paul/pytest-0/test_incomplete_workbook_shows0')
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC80F1D0>
  
      @pytest.mark.scenario("Excel Import: incomplete rows are surfaced for review")
      def test_incomplete_workbook_shows_validation_warning(page, e2e_accounts, fixtures, tmp_path, diagnostics):
  >       login_as(page, e2e_accounts["admin"], diagnostics)
  
  e2e\test_import.py:55: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC80F1D0>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  ```

### [FAIL] Inventory: receive, waste, idempotency and stock balance

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_inventory.py_test_inventory_transactions_update_branch_stock.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page and sign in as e2e_superadmin.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuhs47u0000vrewwx3dvugd', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuhs4820001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxuhs4gg000hvrewo2nxjfzh', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC6D67A0>
  
      @pytest.mark.scenario("Inventory: receive, waste, idempotency and stock balance")
      def test_inventory_transactions_update_branch_stock(page, e2e_accounts, fixtures, diagnostics):
  >       login_as(page, e2e_accounts["admin"], diagnostics)
  
  e2e\test_inventory.py:22: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC6D67A0>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  E       - paragraph: The page "login" could not be found in this application.
  ```

### [FAIL] Login

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_login.py_test_login_opens_dashboard.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page.
  2. Open the login page and sign in as e2e_superadmin.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DECDFC5A0>
  
      @pytest.mark.scenario("Login")
      def test_login_opens_dashboard(page, e2e_accounts, diagnostics):
          diagnostics.step("Open the login page.")
  >       login_as(page, e2e_accounts["admin"], diagnostics)
  
  e2e\test_login.py:10: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DECDFC5A0>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  E       - paragraph: The page "login" could not be found in this application.
  ```

### [FAIL] POS: multi-item sale, totals, receipt and saved records

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_pos.py_test_complete_sale_and_verify_ledger.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page and sign in as e2e_superadmin.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuhs47u0000vrewwx3dvugd', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuhs4820001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxuhs4gg000hvrewo2nxjfzh', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DECBBCB50>
  
      @pytest.mark.scenario("POS: multi-item sale, totals, receipt and saved records")
      def test_complete_sale_and_verify_ledger(page, e2e_accounts, fixtures, diagnostics):
  >       login_as(page, e2e_accounts["admin"], diagnostics)
  
  e2e\test_pos.py:11: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DECBBCB50>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  E       - paragraph: The page "login" could not be found in this application.
  ```

### [FAIL] Products: create, edit, search and persist

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_products.py_test_create_edit_search_product.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page and sign in as e2e_superadmin.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC6D3A50>
  
      @pytest.mark.scenario("Products: create, edit, search and persist")
      def test_create_edit_search_product(page, e2e_accounts, diagnostics):
  >       login_as(page, e2e_accounts["admin"], diagnostics)
  
  e2e\test_products.py:12: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC6D3A50>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  E       - paragraph: The page "login" could not be found in this application.
  E       - paragraph: Admin Note
  ```

### [FAIL] Reports: date filter and shift sales totals

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_reports.py_test_shift_report_date_filter_and_sales_totals.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page and sign in as e2e_cashier.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuhs47u0000vrewwx3dvugd', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuhs4820001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxuhs4gg000hvrewo2nxjfzh', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC976990>
  
      @pytest.mark.scenario("Reports: date filter and shift sales totals")
      def test_shift_report_date_filter_and_sales_totals(page, e2e_accounts, fixtures, diagnostics):
  >       login_as(page, e2e_accounts["cashier"], diagnostics)
  
  e2e\test_reports.py:9: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC976990>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  E       - paragraph: The page "login" could not be found in this application.
  ```

### [FAIL] Shift Reports: morning, night, reconciliation and audit confirmation

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_shifts.py_test_morning_and_night_shift_reports_are_confirmed_and_audited.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page and sign in as e2e_cashier.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuhs47u0000vrewwx3dvugd', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuhs4820001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxuhs4gg000hvrewo2nxjfzh', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC977890>
  
      @pytest.mark.scenario("Shift Reports: morning, night, reconciliation and audit confirmation")
      def test_morning_and_night_shift_reports_are_confirmed_and_audited(page, e2e_accounts, fixtures, diagnostics):
  >       login_as(page, e2e_accounts["cashier"], diagnostics)
  
  e2e\test_shifts.py:26: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC977890>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  E       - paragraph: The page "login" could not be found in this application.
  ```

### [FAIL] Shift Reports: negative inventory discrepancy requires explanation

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_shifts.py_test_negative_shift_quantity_requires_explanation.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page and sign in as e2e_cashier.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuhs47u0000vrewwx3dvugd', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuhs4820001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxuhs4gg000hvrewo2nxjfzh', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC8B0D70>
  
      @pytest.mark.scenario("Shift Reports: negative inventory discrepancy requires explanation")
      def test_negative_shift_quantity_requires_explanation(page, e2e_accounts, fixtures, diagnostics):
  >       login_as(page, e2e_accounts["cashier"], diagnostics)
  
  e2e\test_shifts.py:62: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC8B0D70>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  E       - paragraph: The page "login" could not be found in this application.
  ```

### [FAIL] Shift Reports: branch owner self-confirmation is audited

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_shifts.py_test_owner_self_confirmation_creates_audit_event.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page and sign in as e2e_owner.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuhs47u0000vrewwx3dvugd', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuhs4820001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxuhs4gg000hvrewo2nxjfzh', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC93B930>
  
      @pytest.mark.scenario("Shift Reports: branch owner self-confirmation is audited")
      def test_owner_self_confirmation_creates_audit_event(page, e2e_accounts, fixtures, diagnostics):
  >       login_as(page, e2e_accounts["owner"], diagnostics)
  
  e2e\test_shifts.py:90: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_owner', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DEC93B930>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  E       - paragraph: The page "login" could not be found in this application.
  ```

### [FAIL] Shift Reports: concurrent submissions do not create duplicate revisions

- Expected: See failed assertion in the error details.
- Actual: See browser and API telemetry plus assertion traceback.
- Screenshot: C:\Users\Kurt Paul\crustosv.2\e2e\artifacts\run-20261219T140742Z-a982c353\e2e_test_shifts.py_test_concurrent_submit_requests_create_one_revision.png
- Possible cause: The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace.
- Steps to reproduce:
  1. Open the login page and sign in as e2e_cashier.
- Error:
  ```text
  page = <Page url='http://127.0.0.1:62098/login'>
  e2e_accounts = {'admin': {'username': 'e2e_superadmin', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, 'owner': {'username': 'e2e_o...Z46evViXEl35FxcnH3jV243'}, 'cashier': {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}, ...}
  fixtures = {'branchAlpha': {'id': 'cmxuhs47u0000vrewwx3dvugd', 'name': 'E2E Alpha Bakery'}, 'branchBeta': {'id': 'cmxuhs4820001vr...2E Ensaymada', 'price': '7.50'}, 'betaProduct': {'id': 'cmxuhs4gg000hvrewo2nxjfzh', 'name': 'E2E Branch B Roll'}}, ...}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DED008A10>
  
      @pytest.mark.scenario("Shift Reports: concurrent submissions do not create duplicate revisions")
      def test_concurrent_submit_requests_create_one_revision(page, e2e_accounts, fixtures, diagnostics):
  >       login_as(page, e2e_accounts["cashier"], diagnostics)
  
  e2e\test_shifts.py:111: 
  _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
  
  page = <Page url='http://127.0.0.1:62098/login'>
  account = {'username': 'e2e_cashier', 'password': 'Wjt7Ccn5QZ46evViXEl35FxcnH3jV243'}
  diagnostics = <e2e.config.ScenarioDiagnostics object at 0x0000012DED008A10>
  
      def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
          if diagnostics:
              diagnostics.step(f"Open the login page and sign in as {account['username']}.")
          page.goto(f"{BASE_URL}/login")
          page.get_by_placeholder("Enter username").fill(account["username"])
          page.get_by_placeholder("Enter password").fill(account["password"])
          page.get_by_role("button", name="Sign In").click()
  >       expect(page).not_to_have_url(f"{BASE_URL}/login", timeout=15_000)
  E       AssertionError: Page URL expected not to be 'http://127.0.0.1:62098/login'
  E       Actual value: http://127.0.0.1:62098/login 
  E       Call log:
  E         - Expect "not_to_have_url" with timeout 15000ms
  E           33 × locator resolved to <html lang="en">…</html>
  E              - unexpected value "http://127.0.0.1:62098/login"
  E       
  E       Aria snapshot:
  E       - heading "404" [level=1]
  E       - heading "Page Not Found" [level=2]
  E       - paragraph: The page "login" could not be found in this application.
  ```
