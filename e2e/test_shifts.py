import json
import uuid
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal

import pytest
from playwright.sync_api import expect

from .config import API_BASE_URL
from .helpers import BASE_URL, api_get, api_request, create_shift_report, login_as, manila_business_date, remove_empty_shift_product_rows, response_json, switch_account


def confirm_report(page, report_id, owner_account, diagnostics):
    switch_account(page, owner_account)
    page.goto(f"{BASE_URL}/shift-reports/{report_id}")
    page.get_by_role("button", name="Confirm Report").first.click()
    page.get_by_label("I reviewed the report and the reconciliation information shown above.").check()
    page.get_by_role("button", name="Confirm Report").last.click()
    expect(page.get_by_text("Confirmed", exact=False).first).to_be_visible(timeout=15_000)
    diagnostics.step(f"Independently confirm report {report_id} as the branch owner.")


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
    morning_lines = by_id[morning["id"]].get("productSales", by_id[morning["id"]].get("product_sales", []))
    night_lines = by_id[night["id"]].get("productSales", by_id[night["id"]].get("product_sales", []))
    diagnostics.check("Morning product sales", Decimal("20.00"), Decimal(str(morning_lines[0].get("lineTotal", morning_lines[0].get("line_total")))))
    diagnostics.check("Night product sales", Decimal("30.00"), Decimal(str(night_lines[0].get("lineTotal", night_lines[0].get("line_total")))))
    summary = api_get(page, f"shift-reports/summary?businessDate={business_date}")
    summary_sales = summary.get("productSalesSummary", summary.get("product_sales_summary", {}))
    diagnostics.check("Morning product sales summary", "20.00", str(summary_sales.get("morningSales", summary_sales.get("morning_sales"))))
    diagnostics.check("Night product sales summary", "30.00", str(summary_sales.get("nightSales", summary_sales.get("night_sales"))))
    diagnostics.check("Combined date-filtered sales summary", "50.00", str(summary_sales.get("totalSales", summary_sales.get("total_sales"))))

    diagnostics.step("Read the reports' audit history and verify independent confirmation events.")
    for report in (morning, night):
        history = api_get(page, f"shift-reports/{report['id']}/history")
        actions = [event["action"] for event in history["events"]]
        assert "approved" in actions, f"No independent approval audit event for {report['id']}: {actions}"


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
    report = next(row for row in reports if row.get("shiftType", row.get("shift_type")) == "morning")
    lines = report.get("productSales", report.get("product_sales", []))
    diagnostics.check("Negative quantity persisted with a discrepancy explanation", -2, int(lines[0].get("quantitySold", lines[0].get("quantity_sold"))))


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
        raise AssertionError(diagnostics.actual)
    diagnostics.check("Report self-confirmed state", True, saved_self_confirmed)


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
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                return response.status, response.read().decode("utf-8")
        except urllib.error.HTTPError as error:
            return error.code, error.read().decode("utf-8")

    diagnostics.step("Send two simultaneous submissions for the same draft report.")
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _index: submit_once(), range(2)))
    statuses = sorted(status for status, _body in results)
    history = api_get(page, f"shift-reports/{report_id}/history")
    submitted_events = [event for event in history["events"] if event["action"] == "submitted"]
    reports = api_get(page, f"shift-reports?businessDate={business_date}")
    report_count = sum(1 for row in reports if row.get("id") == report_id)
    if statuses != [200, 409] or len(submitted_events) != 1 or report_count != 1:
        diagnostics.expected = "Concurrent submission resolves to HTTP 200 and HTTP 409, with one report and one submitted audit event."
        diagnostics.actual = (
            f"HTTP responses={[(status, body) for status, body in results]!r}; "
            f"submitted audit events={len(submitted_events)}; saved report count={report_count}"
        )
        raise AssertionError(diagnostics.actual)
