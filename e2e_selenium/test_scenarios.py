from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as conditions

from .helpers import (
    API_BASE_URL,
    BASE_URL,
    api_get,
    api_request,
    business_date,
    click,
    click_button,
    click_link,
    confirm_report,
    fill,
    fill_shift_report,
    find_dialog,
    input_by_id,
    input_by_label,
    login_as,
    navigate,
    pause_after_action,
    refresh,
    select_custom,
    select_native,
    visible_text,
    wait_dialog_closed,
    wait_for,
)


def body_text(driver) -> str:
    return driver.find_element(By.TAG_NAME, "body").text


def wait_body_text(driver, text: str, timeout: float = 15) -> None:
    wait_for(driver, lambda current: text in body_text(current), timeout=timeout)


def table_row(driver, text: str):
    return wait_for(driver, conditions.visibility_of_element_located((By.XPATH, f"//tr[contains(normalize-space(.), {json.dumps(text)})]")))


def make_workbook(path: Path, values: dict[str, str | int | float | None]) -> Path:
    headers = [
        "business_date", "shift_type", "product_name", "beginning_qty", "produced_qty", "pull_out_qty",
        "delivery_return", "ending_qty", "quantity_sold", "unit_price", "total_amount",
    ]
    columns = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    def cell(ref: str, value: str | int | float) -> str:
        if isinstance(value, (int, float)):
            return f'<c r="{ref}"><v>{value}</v></c>'
        safe = str(value).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        return f'<c r="{ref}" t="inlineStr"><is><t>{safe}</t></is></c>'
    header_cells = "".join(cell(f"{columns[index]}1", header) for index, header in enumerate(headers))
    data_cells = "".join(cell(f"{columns[index]}2", values[header]) for index, header in enumerate(headers) if values.get(header) is not None)
    sheet = f'<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1">{header_cells}</row><row r="2">{data_cells}</row></sheetData></worksheet>'
    workbook = '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Shift Reports" sheetId="1" r:id="rId1"/></sheets></workbook>'
    with ZipFile(path, "w", ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
        archive.writestr("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        archive.writestr("xl/_rels/workbook.xml.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
        archive.writestr("xl/workbook.xml", workbook)
        archive.writestr("xl/worksheets/sheet1.xml", sheet)
    return path


@pytest.mark.scenario("Login")
def test_login_opens_dashboard(driver, e2e_accounts):
    navigate(driver, BASE_URL)
    assert driver.find_element(By.CSS_SELECTOR, 'input[placeholder="Enter username"]').is_displayed()
    login_as(driver, e2e_accounts["admin"])
    wait_for(driver, conditions.visibility_of_element_located((By.XPATH, "//h1[normalize-space(.)='Branch Dashboard']")))
    assert not driver.find_elements(By.CSS_SELECTOR, 'input[placeholder="Enter username"]')


@pytest.mark.scenario("Dashboard")
def test_admin_opens_dashboard(driver, e2e_accounts, fixtures):
    login_as(driver, e2e_accounts["admin"])
    navigate(driver, f"{BASE_URL}/global")
    wait_for(driver, conditions.visibility_of_element_located((By.XPATH, "//h1[normalize-space(.)='Executive Dashboard']")))
    assert driver.find_element(By.CSS_SELECTOR, 'select[aria-label="Filter dashboard by branch"]').is_displayed()
    wait_body_text(driver, fixtures["branchAlpha"]["name"])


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
    wait_dialog_closed(driver, timeout=20)
    row = table_row(driver, name)
    assert "31.25" in row.text, row.text


@pytest.mark.scenario("Products: edit price, search and persist")
def test_edit_search_and_persist_product_price(driver, e2e_accounts, fixtures):
    login_as(driver, e2e_accounts["admin"])
    navigate(driver, f"{BASE_URL}/inventory/products")
    product = fixtures["products"]["editable"]
    row = table_row(driver, product["name"])
    click(row.find_element(By.CSS_SELECTOR, f'button[aria-label="Edit {product["name"]}"]'))
    dialog = find_dialog(driver)
    fill(dialog.find_elements(By.TAG_NAME, "input")[3], "19.25")
    click_button(driver, "Save", within=dialog)
    wait_dialog_closed(driver, timeout=20)
    search = driver.find_element(By.CSS_SELECTOR, 'input[placeholder="Search products..."]')
    fill(search, product["name"])
    assert "19.25" in table_row(driver, product["name"]).text
    refresh(driver)
    search = wait_for(driver, conditions.visibility_of_element_located((By.CSS_SELECTOR, 'input[placeholder="Search products..."]')))
    fill(search, product["name"])
    assert "19.25" in table_row(driver, product["name"]).text
    saved = next(item for item in api_get(driver, "products") if item["id"] == product["id"])
    assert Decimal(str(saved.get("selling_price", saved.get("sellingPrice")))) == Decimal("19.25")


@pytest.mark.scenario("Inventory: receive, waste, idempotency and stock balance")
def test_inventory_transactions_update_branch_stock(driver, e2e_accounts, fixtures):
    login_as(driver, e2e_accounts["admin"])
    branch_id = fixtures["branchAlpha"]["id"]
    ingredient = fixtures["ingredient"]
    navigate(driver, f"{BASE_URL}/inventory/transactions")
    for transaction, quantity in [("purchase receipt", "10"), ("waste", "3")]:
        click_button(driver, "Record Transaction")
        dialog = find_dialog(driver)
        combos = dialog.find_elements(By.CSS_SELECTOR, '[role="combobox"]')
        select_custom(driver, combos[1], transaction)
        combos = dialog.find_elements(By.CSS_SELECTOR, '[role="combobox"]')
        select_custom(driver, combos[2], ingredient["name"])
        fill(dialog.find_element(By.CSS_SELECTOR, 'input[type="number"]'), quantity)
        click_button(driver, "Save", within=dialog)
        wait_dialog_closed(driver)
    refresh(driver)
    snapshot = api_get(driver, f"branches/{branch_id}/inventory")
    items = snapshot.get("items", snapshot.get("ingredients", [])) if isinstance(snapshot, dict) else snapshot
    record = next(item for item in items if item["id"] == ingredient["id"])
    observed = float(record.get("quantity", record.get("currentStock", record.get("current_stock"))))
    assert observed == 27.0, f"Expected 27 kg after receipt and waste, found {observed}."
    wait_body_text(driver, ingredient["name"])
    key = str(uuid.uuid4())
    payload = {"itemType": "ingredient", "itemId": ingredient["id"], "transactionType": "purchase_receipt", "quantity": 1, "branchId": branch_id, "unit": "kg", "idempotencyKey": key}
    first_status, first = api_request(driver, "POST", "inventory-transactions", payload=payload)
    second_status, second = api_request(driver, "POST", "inventory-transactions", payload=payload)
    assert first_status == second_status == 201, (first, second)
    assert first["id"] == second["id"]
    snapshot = api_get(driver, f"branches/{branch_id}/inventory")
    items = snapshot.get("items", snapshot.get("ingredients", [])) if isinstance(snapshot, dict) else snapshot
    record = next(item for item in items if item["id"] == ingredient["id"])
    assert float(record.get("quantity", record.get("currentStock", record.get("current_stock")))) == 28.0


@pytest.mark.scenario("POS: multi-item sale, totals, receipt and saved records")
def test_complete_sale_and_verify_ledger(driver, e2e_accounts, fixtures):
    login_as(driver, e2e_accounts["admin"])
    navigate(driver, f"{BASE_URL}/pos")
    pandesal = fixtures["products"]["pandesal"]
    ensaymada = fixtures["products"]["ensaymada"]
    search = wait_for(driver, conditions.visibility_of_element_located((By.CSS_SELECTOR, 'input[placeholder="Search products..."]')))
    for product in (pandesal, ensaymada):
        fill(search, product["name"])
        click_button(driver, product["name"], exact=False)
    fill(search, "")
    cart_row = wait_for(driver, conditions.visibility_of_element_located((By.XPATH, f"//p[normalize-space(.)={json.dumps(pandesal['name'])}]/ancestor::div[contains(@class,'p-2')][1]")))
    buttons = cart_row.find_elements(By.TAG_NAME, "button")
    click(buttons[1])
    cart_row = driver.find_element(By.XPATH, f"//p[normalize-space(.)={json.dumps(pandesal['name'])}]/ancestor::div[contains(@class,'p-2')][1]")
    click(cart_row.find_elements(By.TAG_NAME, "button")[1])
    wait_body_text(driver, "42.00")
    fill(driver.find_element(By.CSS_SELECTOR, 'input[placeholder="Amount tendered"]'), "50")
    click_button(driver, "Complete Sale", exact=False)
    wait_for(driver, conditions.visibility_of_element_located((By.XPATH, "//h2[normalize-space(.)='Receipt']")), timeout=20)
    dialog = find_dialog(driver)
    assert "E2E Pandesal x3" in dialog.text
    assert "E2E Ensaymada x1" in dialog.text
    assert "42.00" in dialog.text and "8.00" in dialog.text
    sales = api_get(driver, "sales")
    sale = next((item for item in sales if float(item.get("total_amount", item.get("totalAmount", 0))) == 42.0), None)
    assert sale is not None, f"Sale total 42.00 was not returned by /sales: {sales}"
    quantities = {item.get("product_id", item.get("productId")): int(item["quantity"]) for item in sale.get("items", [])}
    assert quantities[pandesal["id"]] == 3
    assert quantities[ensaymada["id"]] == 1
    ledger = api_get(driver, "inventory-transactions")
    sales_entries = [row for row in ledger if row.get("transaction_type", row.get("transactionType")) == "sale" and row.get("product_id", row.get("productId")) in (pandesal["id"], ensaymada["id"])]
    assert len(sales_entries) >= 2, sales_entries


@pytest.mark.scenario("Reports: date filter and shift sales totals")
def test_shift_report_date_filter_and_sales_totals(driver, e2e_accounts, fixtures):
    login_as(driver, e2e_accounts["cashier"])
    selected_date = business_date(days_ago=3)
    report_id = fill_shift_report(driver, date=selected_date, shift="morning", product=fixtures["products"]["pandesal"], beginning=5, ending=3, cash_sales="20.00", opening_cash="100.00", closing_cash="125.00", cashier_explanation="Synthetic cash overage used to verify reconciliation reporting.")
    reports = api_get(driver, f"shift-reports?businessDate={selected_date}")
    saved = next(row for row in reports if row.get("id") == report_id)
    assert Decimal(str(saved.get("cashSales", saved.get("cash_sales")))) == Decimal("20.00")
    assert Decimal(str(saved.get("cashVariance", saved.get("cash_variance")))) == Decimal("5.00")
    login_as(driver, e2e_accounts["owner"])
    summary = api_get(driver, f"shift-reports/summary?businessDate={selected_date}")
    product_summary = summary.get("productSalesSummary", summary.get("product_sales_summary", {}))
    assert str(product_summary.get("totalSales", product_summary.get("total_sales"))) == "20.00"
    navigate(driver, f"{BASE_URL}/shift-reports")
    fill(input_by_label(driver, "Business date filter"), selected_date)
    row = table_row(driver, selected_date)
    assert "morning" in row.text.lower() and "20.00" in row.text
    fill(input_by_label(driver, "Business date filter"), "2000-01-01")
    wait_body_text(driver, "No shift reports match these filters.")


@pytest.mark.scenario("Shift Reports: morning, night, reconciliation and audit confirmation")
def test_morning_and_night_shift_reports_are_confirmed_and_audited(driver, e2e_accounts, fixtures):
    login_as(driver, e2e_accounts["cashier"])
    today = business_date()
    product = fixtures["products"]["pandesal"]
    morning_id = fill_shift_report(driver, date=today, shift="morning", product=product, beginning=10, ending=8, cash_sales="20.00", opening_cash="100.00", closing_cash="120.00")
    confirm_report(driver, morning_id)
    login_as(driver, e2e_accounts["cashier"])
    night_id = fill_shift_report(driver, date=today, shift="night", product=product, beginning=8, ending=5, cash_sales="30.00", opening_cash="120.00", closing_cash="150.00")
    confirm_report(driver, night_id)
    reports = api_get(driver, f"shift-reports?businessDate={today}")
    by_id = {row["id"]: row for row in reports}
    assert by_id[morning_id]["status"] == by_id[night_id]["status"] == "approved"
    summary = api_get(driver, f"shift-reports/summary?businessDate={today}")
    product_summary = summary.get("productSalesSummary", summary.get("product_sales_summary", {}))
    assert str(product_summary.get("morningSales", product_summary.get("morning_sales"))) == "20.00"
    assert str(product_summary.get("nightSales", product_summary.get("night_sales"))) == "30.00"
    assert str(product_summary.get("totalSales", product_summary.get("total_sales"))) == "50.00"
    for report_id in (morning_id, night_id):
        history = api_get(driver, f"shift-reports/{report_id}/history")
        assert "approved" in [event["action"] for event in history["events"]]


@pytest.mark.scenario("Shift Reports: negative inventory discrepancy requires explanation")
def test_negative_shift_quantity_requires_explanation(driver, e2e_accounts, fixtures):
    login_as(driver, e2e_accounts["cashier"])
    selected_date = business_date(days_ago=2)
    navigate(driver, f"{BASE_URL}/shift-reports/new")
    fill(input_by_label(driver, "Business date"), selected_date)
    shift_select = next(control for control in driver.find_elements(By.TAG_NAME, "select") if {"morning", "night"}.issubset({option.get_attribute("value") for option in control.find_elements(By.TAG_NAME, "option")}))
    select_native(shift_select, "morning")
    product_select = wait_for(driver, conditions.visibility_of_element_located((By.CSS_SELECTOR, 'select[aria-label="Product 1"]')))
    wait_for(driver, lambda current: any(option.get_attribute("value") == fixtures["products"]["pandesal"]["id"] for option in product_select.find_elements(By.TAG_NAME, "option")), timeout=20)
    select_native(product_select, fixtures["products"]["pandesal"]["id"])
    fill(input_by_label(driver, "Beginning 1"), "1")
    fill(input_by_label(driver, "Ending balance 1"), "3")
    fill(input_by_label(driver, "Unit price 1"), "0.00")
    fill(input_by_label(driver, "Opening stock explanation 1"), "Synthetic opening count.")
    fill(input_by_id(driver, "cashSales"), "0.00")
    fill(input_by_id(driver, "openingCash"), "0.00")
    fill(input_by_id(driver, "countedClosingCash"), "0.00")
    click_button(driver, "Submit Shift Report")
    fill(input_by_label(driver, "Inventory discrepancy explanation 1"), "Counted 2 extra items from the prior shift.")
    wait_body_text(driver, "Calculated quantity sold is -2")
    click_button(driver, "Submit Shift Report")
    wait_for(driver, lambda current: "/shift-reports/" in current.current_url and not current.current_url.rstrip("/").endswith("/new"), timeout=25)
    reports = api_get(driver, f"shift-reports?businessDate={selected_date}")
    report = next(row for row in reports if row.get("shiftType", row.get("shift_type")) == "morning")
    lines = report.get("productSales", report.get("product_sales", []))
    assert int(lines[0].get("quantitySold", lines[0].get("quantity_sold"))) == -2


@pytest.mark.scenario("Shift Reports: branch owner self-confirmation is audited")
def test_owner_self_confirmation_creates_audit_event(driver, e2e_accounts, fixtures):
    login_as(driver, e2e_accounts["owner"])
    report_id = fill_shift_report(driver, date=business_date(days_ago=7), shift="morning", product=fixtures["products"]["pandesal"], beginning=2, ending=1, cash_sales="10.00", opening_cash="100.00", closing_cash="110.00")
    confirm_report(driver, report_id)
    saved = api_get(driver, f"shift-reports/{report_id}")
    history = api_get(driver, f"shift-reports/{report_id}/history")
    confirmations = [event for event in history["events"] if event["action"] == "self_confirmed"]
    assert confirmations and confirmations[0].get("selfConfirmed") is True, history
    assert saved.get("selfConfirmed", saved.get("self_confirmed")) is True, saved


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
    assert sorted(status for status, _ in results) == [200, 409], results
    assert len(submitted) == 1
    assert sum(row.get("id") == report_id for row in reports) == 1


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
    click_button(driver, "Approve All as Draft Shift Reports", index=1)
    wait_body_text(driver, "draft", timeout=35)
    reports = api_get(driver, "shift-reports?businessDate=2024-01-02")
    imported = [row for row in reports if row.get("importJobId", row.get("import_job_id"))]
    assert len(imported) == 1, reports
    assert imported[0]["status"] == "draft"


@pytest.mark.scenario("Excel Import: incomplete rows are surfaced for review")
def test_incomplete_workbook_shows_validation_warning(driver, e2e_accounts, fixtures, tmp_path):
    login_as(driver, e2e_accounts["admin"])
    path = make_workbook(tmp_path / "synthetic-incomplete-shift.xlsx", {
        "business_date": "2024-01-03", "shift_type": "morning", "product_name": fixtures["products"]["pandesal"]["name"],
        "beginning_qty": 10, "produced_qty": 0, "pull_out_qty": 0, "delivery_return": 0,
        "ending_qty": 8, "quantity_sold": 2, "unit_price": 10, "total_amount": None,
    })
    navigate(driver, f"{BASE_URL}/shift-reports?importMode=1&newImport=1")
    driver.find_element(By.CSS_SELECTOR, 'input[type="file"]').send_keys(str(path.resolve()))
    pause_after_action()
    click_button(driver, "Preview workbook")
    visible_text(driver, "Approve All as Draft Shift Reports", timeout=60)
    row = wait_for(driver, conditions.visibility_of_element_located((By.XPATH, f"//tr[contains(normalize-space(.), {json.dumps(fixtures['products']['pandesal']['name'])})]")), timeout=15)
    assert "Missing or invalid source values" in row.text
    strict_options = wait_for(driver, conditions.element_to_be_clickable((By.XPATH, "//summary[normalize-space(.)='Strict import options']")))
    click(strict_options)
    strict = wait_for(driver, conditions.presence_of_element_located((By.XPATH, "//button[contains(normalize-space(.), 'Confirm Strict Import as Draft Shift Reports')]")))
    assert not strict.is_enabled()
