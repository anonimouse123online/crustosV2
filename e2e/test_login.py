import pytest
from playwright.sync_api import expect

from .helpers import login_as


@pytest.mark.scenario("Login")
def test_login_opens_dashboard(page, e2e_accounts, diagnostics):
    diagnostics.step("Open Crustos and verify its unauthenticated login screen.")
    page.goto("/")
    expect(page.get_by_placeholder("Enter username")).to_be_visible()
    login_as(page, e2e_accounts["admin"], diagnostics)
    expect(page.get_by_role("heading", name="Branch Dashboard")).to_be_visible(timeout=15_000)
    diagnostics.check("Login form closes after successful authentication", 0, page.get_by_placeholder("Enter username").count())
