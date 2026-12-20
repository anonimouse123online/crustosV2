import base64
import hashlib
import hmac
import json
import os
import re
import time

import pytest
from playwright.sync_api import expect

from .helpers import BASE_URL, api_request, login_as, response_json


def expired_signed_token() -> str:
    def encode(value):
        raw = json.dumps(value, separators=(",", ":")).encode()
        return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()

    now = int(time.time())
    head = encode({"alg": "HS256", "typ": "JWT"})
    body = encode({"sub": "synthetic-expired-session", "username": "expired", "role": "admin", "branchId": None, "iat": now - 7200, "exp": now - 60})
    message = f"{head}.{body}".encode()
    signature = hmac.new(os.environ["E2E_JWT_SECRET"].encode(), message, hashlib.sha256).digest()
    return f"{head}.{body}.{base64.urlsafe_b64encode(signature).rstrip(b'=').decode()}"


@pytest.mark.scenario("Branches: Super Admin switch and branch access controls")
def test_admin_switches_branch_and_cashier_cannot_access_other_branch(page, e2e_accounts, fixtures, diagnostics):
    login_as(page, e2e_accounts["admin"], diagnostics)
    page.goto(f"{BASE_URL}/global")
    branch_filter = page.get_by_label("Filter dashboard by branch")
    branch_metric = page.get_by_role("main").get_by_text("Branches", exact=True).last.locator("xpath=..")
    all_branch_count = re.search(r"^\s*(\d+)", branch_metric.inner_text()).group(1)
    diagnostics.step("Switch the Super Admin executive dashboard from all branches to the synthetic Beta branch.")
    branch_filter.select_option(fixtures["branchBeta"]["id"])
    expect(branch_filter).to_have_value(fixtures["branchBeta"]["id"])
    expect(page.get_by_role("heading", name="Branch Overview")).to_have_count(0)
    selected_metric = page.get_by_role("main").get_by_text("Branches", exact=True).last.locator("xpath=..")
    selected_count = re.search(r"^\s*(\d+)", selected_metric.inner_text()).group(1)
    diagnostics.check("All-branch dashboard count", "2", all_branch_count)
    diagnostics.check("Selected branch dashboard count", "1", selected_count)

    diagnostics.step("Sign in as a cashier and request the other branch's inventory through the API.")
    from .helpers import switch_account

    switch_account(page, e2e_accounts["cashier"])
    denied = api_request(page, "GET", f"branches/{fixtures['branchBeta']['id']}/inventory")
    diagnostics.check("Cross-branch cashier inventory request status", 403, denied.status)
    staff = api_request(page, "GET", "staff")
    diagnostics.check("Cashier access to admin-only staff management", 403, staff.status)
    approval = api_request(page, "POST", "shift-reports/e2e-missing-report/confirm", payload={"acknowledged": True})
    diagnostics.check("Cashier approval attempt", 403, approval.status)
    invalid_sale = api_request(
        page,
        "POST",
        "sales",
        payload={"branchId": fixtures["branchAlpha"]["id"], "items": [{"productId": fixtures["products"]["pandesal"]["id"], "quantity": 0}], "paymentMethod": "cash"},
    )
    diagnostics.check("Zero-quantity sale request validation", 400, invalid_sale.status)


@pytest.mark.scenario("Security: expired token returns to login")
def test_expired_token_is_rejected(page, e2e_accounts, diagnostics):
    login_as(page, e2e_accounts["admin"], diagnostics)
    diagnostics.step("Replace the session token with a validly signed but expired synthetic JWT.")
    page.evaluate("token => localStorage.setItem('crustos_access_token', token)", expired_signed_token())
    page.goto(f"{BASE_URL}/global")
    expect(page.get_by_placeholder("Enter username")).to_be_visible(timeout=15_000)
    diagnostics.check("Expired session result", "login form", "login form" if page.get_by_placeholder("Enter username").is_visible() else page.url)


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
    diagnostics.expected = "Negative selling price receives HTTP 400-499 and is not persisted."
    diagnostics.actual = f"HTTP {response.status}: {created}"
    assert 400 <= response.status < 500, diagnostics.actual
