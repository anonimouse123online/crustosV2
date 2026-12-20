import re

import pytest
from playwright.sync_api import expect

from .helpers import BASE_URL, api_get, login_as
from .workbook import create_shift_workbook


HEADERS = [
    "business_date", "shift_type", "product_name", "beginning_qty", "produced_qty", "pull_out_qty",
    "delivery_return", "ending_qty", "quantity_sold", "unit_price", "total_amount",
]


def preview_workbook(page, path):
    page.locator('input[type="file"]').set_input_files(str(path))
    page.get_by_role("button", name="Preview workbook").click()
    expect(page.get_by_role("button", name="Approve All as Draft Shift Reports").first).to_be_visible(timeout=60_000)


@pytest.mark.scenario("Excel Import: preview, approve drafts and avoid duplicates")
def test_import_preview_and_approve_drafts(page, e2e_accounts, fixtures, tmp_path, diagnostics):
    login_as(page, e2e_accounts["admin"], diagnostics)
    path = create_shift_workbook(
        tmp_path / "synthetic-shift-report.xlsx",
        headers=HEADERS,
        row={
            "business_date": "2024-01-02", "shift_type": "morning", "product_name": fixtures["products"]["pandesal"]["name"],
            "beginning_qty": 10, "produced_qty": 0, "pull_out_qty": 0, "delivery_return": 0,
            "ending_qty": 8, "quantity_sold": 2, "unit_price": 10, "total_amount": 20,
        },
    )
    diagnostics.step("Open the real shift-report import workflow and preview a synthetic XLSX workbook.")
    page.goto(f"{BASE_URL}/shift-reports?importMode=1&newImport=1")
    preview_workbook(page, path)
    expect(
        page.get_by_role("listitem").filter(has_text=fixtures["products"]["pandesal"]["name"])
    ).to_be_visible()
    approve_buttons = page.get_by_role("button", name="Approve All as Draft Shift Reports")
    page.on("dialog", lambda dialog: dialog.accept())
    approve_buttons.first.click()
    expect(page.get_by_text("Confirmed spreadsheet import", exact=False)).to_be_visible(timeout=30_000)
    diagnostics.step("Confirm the historical workbook review, then save eligible rows as unapproved draft reports.")
    page.get_by_role("button", name="Approve All as Draft Shift Reports").last.click()
    expect(page.get_by_text(re.compile("saved|draft", re.I)).last).to_be_visible(timeout=30_000)

    # The saved report list verifies the imported draft without trusting transient UI state.
    reports = api_get(page, "shift-reports?businessDate=2024-01-02")
    imported = [row for row in reports if row.get("importJobId", row.get("import_job_id"))]
    assert len(imported) == 1, f"Expected one imported draft report, got {len(imported)}: {reports}"
    diagnostics.check("Imported report status remains draft for normal review", "draft", imported[0]["status"])


@pytest.mark.scenario("Excel Import: incomplete rows are surfaced for review")
def test_incomplete_workbook_shows_validation_warning(page, e2e_accounts, fixtures, tmp_path, diagnostics):
    login_as(page, e2e_accounts["admin"], diagnostics)
    path = create_shift_workbook(
        tmp_path / "synthetic-incomplete-shift.xlsx",
        headers=HEADERS,
        row={
            "business_date": "2024-01-03", "shift_type": "morning", "product_name": fixtures["products"]["pandesal"]["name"],
            "beginning_qty": 10, "produced_qty": 0, "pull_out_qty": 0, "delivery_return": 0,
            "ending_qty": 8, "quantity_sold": 2, "unit_price": 10, "total_amount": None,
        },
    )
    diagnostics.step("Preview an incomplete synthetic workbook and verify the missing total amount is reported.")
    page.goto(f"{BASE_URL}/shift-reports?importMode=1&newImport=1")
    preview_workbook(page, path)
    incomplete_row = page.get_by_role("row").filter(has_text=fixtures["products"]["pandesal"]["name"])
    expect(incomplete_row).to_contain_text("Missing or invalid source values")
    page.get_by_text("Strict import options").click()
    expect(page.get_by_role("button", name="Confirm Strict Import as Draft Shift Reports")).to_be_disabled()
