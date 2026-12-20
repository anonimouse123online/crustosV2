import re

import pytest
from playwright.sync_api import expect

from .helpers import BASE_URL, api_get, login_as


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
    pandesal_row.get_by_role("button").nth(1).click()
    expect(page.get_by_text("₱37.50", exact=True)).to_be_visible()
    expect(page.get_by_text("₱4.50", exact=True)).to_be_visible()
    expect(page.get_by_text("₱42.00", exact=True)).to_be_visible()
    page.get_by_placeholder("Amount tendered").fill("50")
    page.get_by_role("button", name=re.compile("Complete Sale")).click()
    expect(page.get_by_role("heading", name="Receipt")).to_be_visible(timeout=15_000)
    expect(page.get_by_role("dialog")).to_contain_text("E2E Pandesal x3")
    expect(page.get_by_role("dialog")).to_contain_text("E2E Ensaymada x1")
    expect(page.get_by_role("dialog")).to_contain_text("₱42.00")
    expect(page.get_by_role("dialog")).to_contain_text("₱8.00")

    diagnostics.step("Read the persisted sales and product inventory ledger through authenticated APIs.")
    sales = api_get(page, "sales")
    assert isinstance(sales, list)
    sale = next(
        (item for item in sales if float(item.get("total_amount", item.get("totalAmount", 0))) == 42.0),
        None,
    )
    assert sale is not None, f"Completed sale total ₱42.00 was not returned by /sales: {sales}"
    items = sale.get("items", [])
    quantities = {
        item.get("product_id", item.get("productId")): item.get("quantity")
        for item in items
    }
    diagnostics.check("Pandesal quantity stored on completed sale", 3, int(quantities.get(pandesal["id"])))
    diagnostics.check("Ensaymada quantity stored on completed sale", 1, int(quantities.get(ensaymada["id"])))
    inventory_ledger = api_get(page, "inventory-transactions")
    sale_entries = [
        row for row in inventory_ledger
        if row.get("transaction_type", row.get("transactionType")) == "sale"
        and row.get("product_id", row.get("productId")) in (pandesal["id"], ensaymada["id"])
    ]
    assert len(sale_entries) >= 2, f"Expected sale ledger entries for both products: {sale_entries}"
