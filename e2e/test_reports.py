from decimal import Decimal
import re

import pytest
from playwright.sync_api import expect

from .helpers import BASE_URL, api_get, create_shift_report, login_as, manila_business_date, switch_account


@pytest.mark.scenario("Reports: date filter and shift sales totals")
def test_shift_report_date_filter_and_sales_totals(page, e2e_accounts, fixtures, diagnostics):
    login_as(page, e2e_accounts["cashier"], diagnostics)
    business_date = manila_business_date(page, days_ago=3)
    product = fixtures["products"]["pandesal"]
    report = create_shift_report(
        page,
        business_date=business_date,
        shift="morning",
        product_id=product["id"],
        product_name=product["name"],
        beginning=5,
        ending=3,
        cash_sales="20.00",
        opening_cash="100.00",
        closing_cash="125.00",
        cashier_explanation="Synthetic cash overage used to verify reconciliation reporting.",
        diagnostics=diagnostics,
    )
    reports = api_get(page, f"shift-reports?businessDate={business_date}")
    selected = next((row for row in reports if row.get("id") == report["id"]), None)
    assert selected is not None, f"Submitted shift report {report['id']} is missing from the saved reports list."
    diagnostics.check("Submitted shift cash sales", Decimal("20.00"), Decimal(str(selected.get("cashSales", selected.get("cash_sales")))))
    diagnostics.check("Cash reconciliation variance", Decimal("5.00"), Decimal(str(selected.get("cashVariance", selected.get("cash_variance")))))
    switch_account(page, e2e_accounts["owner"])
    summary = api_get(page, f"shift-reports/summary?businessDate={business_date}")
    summary_sales = summary.get("productSalesSummary", summary.get("product_sales_summary", {}))
    diagnostics.check("Date-filtered recorded product sales", "20.00", str(summary_sales.get("totalSales", summary_sales.get("total_sales"))))

    diagnostics.step("Filter the reports page to the report's business date and verify the new report appears.")
    page.goto(f"{BASE_URL}/shift-reports")
    page.get_by_label("Business date filter").fill(business_date)
    report_row = page.get_by_role("row").filter(has_text=business_date)
    expect(report_row).to_contain_text(re.compile("morning", re.IGNORECASE))
    expect(report_row).to_contain_text("₱20.00")
    page.get_by_label("Business date filter").fill("2000-01-01")
    expect(page.get_by_text("No shift reports match these filters.")).to_be_visible(timeout=10_000)
