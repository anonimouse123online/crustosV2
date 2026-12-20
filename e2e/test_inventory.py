import re
import uuid

import pytest
from playwright.sync_api import expect

from .helpers import BASE_URL, api_get, api_request, login_as, response_json


def ingredient_quantity(snapshot, ingredient_id):
    items = snapshot.get("items", snapshot.get("ingredients", [])) if isinstance(snapshot, dict) else snapshot
    record = next((item for item in items if item.get("id") == ingredient_id), None)
    assert record is not None, f"Ingredient {ingredient_id} was not present in branch inventory: {snapshot}"
    for key in ("quantity", "currentStock", "current_stock"):
        if key in record:
            return float(record[key])
    raise AssertionError(f"No stock quantity field was returned for {record}")


@pytest.mark.scenario("Inventory: receive, waste, idempotency and stock balance")
def test_inventory_transactions_update_branch_stock(page, e2e_accounts, fixtures, diagnostics):
    login_as(page, e2e_accounts["admin"], diagnostics)
    branch_id = fixtures["branchAlpha"]["id"]
    ingredient = fixtures["ingredient"]
    page.goto(f"{BASE_URL}/inventory/transactions")
    diagnostics.step("Record a 10 kg purchase receipt using the inventory transaction form.")
    page.get_by_role("button", name="Record Transaction").click()
    dialog = page.get_by_role("dialog")
    combos = dialog.get_by_role("combobox")
    combos.nth(1).click()
    page.get_by_role("option", name=re.compile("purchase receipt", re.I)).click()
    combos.nth(2).click()
    page.get_by_role("option", name=ingredient["name"]).click()
    dialog.locator('input[type="number"]').fill("10")
    dialog.get_by_role("button", name="Save").click()
    expect(dialog).not_to_be_visible(timeout=10_000)

    diagnostics.step("Record 3 kg of waste and verify the remaining balance after a refresh.")
    page.get_by_role("button", name="Record Transaction").click()
    dialog = page.get_by_role("dialog")
    combos = dialog.get_by_role("combobox")
    combos.nth(1).click()
    page.get_by_role("option", name=re.compile("waste", re.I)).click()
    combos.nth(2).click()
    page.get_by_role("option", name=ingredient["name"]).click()
    dialog.locator('input[type="number"]').fill("3")
    dialog.get_by_role("button", name="Save").click()
    expect(dialog).not_to_be_visible(timeout=10_000)
    page.reload()
    snapshot = api_get(page, f"branches/{branch_id}/inventory")
    observed = ingredient_quantity(snapshot, ingredient["id"])
    diagnostics.check("Ingredient stock after +10 kg receipt and -3 kg waste", 27.0, observed)
    expect(page.get_by_role("cell", name=ingredient["name"]).first).to_be_visible()

    diagnostics.step("Retry an inventory transaction with the same idempotency key and verify it posts once.")
    key = str(uuid.uuid4())
    payload = {
        "itemType": "ingredient",
        "itemId": ingredient["id"],
        "transactionType": "purchase_receipt",
        "quantity": 1,
        "branchId": branch_id,
        "unit": "kg",
        "idempotencyKey": key,
    }
    first = api_request(page, "POST", "inventory-transactions", payload=payload)
    second = api_request(page, "POST", "inventory-transactions", payload=payload)
    assert first.status == 201, response_json(first)
    assert second.status == 201, response_json(second)
    diagnostics.check("Idempotent transaction response id", response_json(first)["id"], response_json(second)["id"])
    snapshot = api_get(page, f"branches/{branch_id}/inventory")
    diagnostics.check("Stock after one idempotent +1 kg receipt", 28.0, ingredient_quantity(snapshot, ingredient["id"]))
