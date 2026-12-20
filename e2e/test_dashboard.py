import pytest
from playwright.sync_api import expect

from .helpers import BASE_URL, login_as


@pytest.mark.scenario("Dashboard")
def test_admin_opens_dashboard(page, e2e_accounts, fixtures, diagnostics):
    login_as(page, e2e_accounts["admin"], diagnostics)
    diagnostics.step("Open the executive dashboard from the application navigation.")
    page.get_by_role("link", name="Global Dashboard").click()
    expect(page.get_by_role("heading", name="Executive Dashboard")).to_be_visible()
    expect(page.get_by_label("Filter dashboard by branch")).to_be_visible()
    expect(page.get_by_role("heading", name=fixtures["branchAlpha"]["name"], exact=True)).to_be_visible()
    diagnostics.check("Dashboard route", f"{BASE_URL}/global", page.url)
