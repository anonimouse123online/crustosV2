from __future__ import annotations

import json
import re
from datetime import date, timedelta
from typing import Any
from urllib.parse import quote

from playwright.sync_api import Page, expect

from .config import API_BASE_URL, BASE_URL, ScenarioDiagnostics
from .rate_limit import record_rate_limit


_SESSION_TOKENS: dict[str, str] = {}


def _open_authenticated_session(page: Page, account: dict[str, str]) -> None:
    """Restore a cached synthetic session, or sign in through the UI once per role."""
    username = account["username"]
    page.goto(BASE_URL)
    cached_token = _SESSION_TOKENS.get(username)
    if cached_token:
        page.evaluate("token => localStorage.setItem('crustos_access_token', token)", cached_token)
        page.reload()
    else:
        expect(page.get_by_placeholder("Enter username")).to_be_visible(timeout=15_000)
        page.get_by_placeholder("Enter username").fill(username)
        page.get_by_placeholder("Enter password").fill(account["password"])
        page.get_by_role("button", name="Sign In").click()
        page.wait_for_function("() => Boolean(localStorage.getItem('crustos_access_token'))", timeout=15_000)
        token = page.evaluate("localStorage.getItem('crustos_access_token')")
        if token:
            _SESSION_TOKENS[username] = token
    expect(page.get_by_placeholder("Enter username")).to_have_count(0, timeout=15_000)


def login_as(page: Page, account: dict[str, str], diagnostics: ScenarioDiagnostics | None = None) -> None:
    if diagnostics:
        diagnostics.step(f"Open Crustos as synthetic user {account['username']}.")
    # Crustos renders Login as the unauthenticated state at the requested route;
    # /login is not a registered route in the current React Router setup.
    _open_authenticated_session(page, account)


def switch_account(page: Page, account: dict[str, str]) -> None:
    page.evaluate("localStorage.removeItem('crustos_access_token')")
    _open_authenticated_session(page, account)


def bearer_headers(page: Page, token_override: str | None = None) -> dict[str, str]:
    token = token_override or page.evaluate("localStorage.getItem('crustos_access_token')")
    return {"Authorization": f"Bearer {token}"} if token else {}


def api_request(
    page: Page,
    method: str,
    path: str,
    *,
    payload: Any | None = None,
    token_override: str | None = None,
    headers: dict[str, str] | None = None,
):
    url = f"{API_BASE_URL}/{path.lstrip('/')}"
    request_headers = bearer_headers(page, token_override)
    request_headers.update(headers or {})
    response = page.request.fetch(url, method=method.upper(), headers=request_headers, data=payload, timeout=30_000)
    record_rate_limit(response.headers)
    return response


def response_json(response: Any) -> Any:
    try:
        return response.json()
    except Exception:
        return response.text()


def api_get(page: Page, path: str, *, expected_status: int = 200) -> Any:
    response = api_request(page, "GET", path)
    body = response_json(response)
    assert response.status == expected_status, f"GET {path}: expected HTTP {expected_status}, got {response.status}: {body}"
    return body


def encoded_query(**values: str) -> str:
    return "&".join(f"{quote(key)}={quote(value)}" for key, value in values.items())


def money_text(value: float) -> str:
    return f"₱{value:,.2f}"


def manila_business_date(page: Page, *, days_ago: int = 0) -> str:
    today = page.evaluate(
        "new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Manila', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date())"
    )
    return (date.fromisoformat(today) - timedelta(days=days_ago)).isoformat()


def remove_empty_shift_product_rows(page: Page) -> None:
    rows = page.locator('select[aria-label^="Product "]')
    for index in range(rows.count() - 1, -1, -1):
        product_select = page.get_by_label(f"Product {index + 1}")
        if not product_select.input_value():
            product_row = product_select.locator("xpath=../..")
            product_row.get_by_role("button", name=re.compile("^Remove")).click()


def create_shift_report(
    page: Page,
    *,
    business_date: str,
    shift: str,
    product_id: str,
    product_name: str,
    beginning: int,
    ending: int,
    cash_sales: str,
    opening_cash: str,
    closing_cash: str,
    cashier_explanation: str = "",
    diagnostics: ScenarioDiagnostics | None = None,
) -> dict[str, Any]:
    if diagnostics:
        diagnostics.step(f"Open a new {shift} shift report for {business_date}.")
    page.goto(f"{BASE_URL}/shift-reports/new")
    page.get_by_label("Business date").fill(business_date)
    page.locator("select").first.select_option(shift)
    if page.get_by_label("Product 1").count() == 0:
        page.get_by_role("button", name=re.compile("Add product", re.I)).click()
    product_select = page.get_by_label("Product 1")
    expect(product_select.locator("option", has_text=product_name)).to_have_count(1, timeout=10_000)
    if product_select.input_value() != product_id:
        product_select.select_option(product_id)
    page.get_by_label("Beginning 1").fill(str(beginning))
    page.get_by_label("Produced 1").fill("0")
    page.get_by_label("Pull-outs 1").fill("0")
    page.get_by_label("Delivery out 1").fill("0")
    page.get_by_label("Returns in 1").fill("0")
    page.get_by_label("Ending balance 1").fill(str(ending))
    page.get_by_label("Unit price 1").fill("10.00")
    page.locator("#cashSales").fill(cash_sales)
    page.locator("#openingCash").fill(opening_cash)
    page.locator("#countedClosingCash").fill(closing_cash)
    if cashier_explanation:
        page.locator("#cashierExplanation").fill(cashier_explanation)
    opening_explanation = page.get_by_label("Opening stock explanation 1")
    if opening_explanation.count():
        opening_explanation.fill("Synthetic E2E opening stock count.")
    remove_empty_shift_product_rows(page)
    if diagnostics:
        diagnostics.step("Enter inventory counts and cash reconciliation values, then submit the shift report.")
    with page.expect_response(
        lambda response: response.request.method == "POST"
        and response.url.rstrip("/").endswith("/submit"),
        timeout=20_000,
    ) as response_info:
        page.get_by_role("button", name="Submit Shift Report").click()
    response = response_info.value
    assert response.status in (200, 201), f"Shift report submit returned HTTP {response.status}: {response.text()}"
    report = response_json(response)
    assert isinstance(report, dict) and report.get("id"), f"Shift report creation did not return an id: {report}"
    return report
