import uuid

import pytest
from playwright.sync_api import expect

from .helpers import BASE_URL, api_get, login_as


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
        raise AssertionError(diagnostics.actual)
    expect(page.get_by_role("row").filter(has_text=name)).to_contain_text("₱31.25")


@pytest.mark.scenario("Products: edit price, search and persist")
def test_edit_search_and_persist_product_price(page, e2e_accounts, fixtures, diagnostics):
    login_as(page, e2e_accounts["admin"], diagnostics)
    page.goto(f"{BASE_URL}/inventory/products")
    product = fixtures["products"]["editable"]
    row = page.get_by_role("row").filter(has_text=product["name"])
    expect(row).to_be_visible(timeout=10_000)
    diagnostics.step("Change the price of a synthetic seeded product through the edit dialog.")
    row.get_by_role("button", name=f"Edit {product['name']}").click()
    dialog = page.get_by_role("dialog")
    dialog.locator("input").nth(3).fill("19.25")
    with page.expect_response(
        lambda response: response.request.method == "PATCH" and response.url.endswith(f"/api/products/{product['id']}"),
        timeout=15_000,
    ) as response_info:
        dialog.get_by_role("button", name="Save").click()
    assert response_info.value.status == 200, f"Product price update returned {response_info.value.status}: {response_info.value.text()}"

    diagnostics.step("Search for the edited product, refresh the browser, and verify the persisted price.")
    page.get_by_placeholder("Search products...").fill(product["name"])
    row = page.get_by_role("row").filter(has_text=product["name"])
    expect(row).to_contain_text("₱19.25")
    page.reload()
    page.get_by_placeholder("Search products...").fill(product["name"])
    row = page.get_by_role("row").filter(has_text=product["name"])
    expect(row).to_contain_text("₱19.25")
    saved = next(item for item in api_get(page, "products") if item["id"] == product["id"])
    diagnostics.check("Saved product price after refresh", 19.25, float(saved["sellingPrice"]))
