from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from selenium.webdriver.common.by import By
from selenium.common.exceptions import StaleElementReferenceException
from selenium.webdriver.support import expected_conditions as conditions
from selenium.webdriver.support.ui import Select, WebDriverWait


BASE_URL = os.environ.get("E2E_BASE_URL", "http://127.0.0.1:5173").rstrip("/")
API_BASE_URL = os.environ.get("E2E_API_BASE_URL", "http://127.0.0.1:5001/api").rstrip("/")
SLOW_MO_SECONDS = max(0, int(os.environ.get("E2E_SELENIUM_SLOW_MO_MS", "0"))) / 1000
_SESSION_TOKENS: dict[str, str] = {}


def pause_after_action() -> None:
    if SLOW_MO_SECONDS:
        time.sleep(SLOW_MO_SECONDS)


def navigate(driver: Any, url: str) -> None:
    driver.get(url)
    pause_after_action()


def refresh(driver: Any) -> None:
    driver.refresh()
    pause_after_action()


def wait_for(driver: Any, predicate: Any, timeout: float = 15) -> Any:
    return WebDriverWait(driver, timeout, poll_frequency=0.2).until(predicate)


def visible_text(driver: Any, value: str, *, exact: bool = False, timeout: float = 10) -> Any:
    def find(current: Any) -> Any:
        matches = current.find_elements(By.XPATH, "//*[normalize-space(.) != '']")
        for element in matches:
            text = " ".join(element.text.split())
            if element.is_displayed() and ((text == value) if exact else value in text):
                return element
        return False

    return wait_for(driver, find, timeout)


def click(element: Any) -> None:
    wait_for(element.parent, conditions.element_to_be_clickable(element))
    element.click()
    pause_after_action()


def fill(element: Any, value: str) -> None:
    if element.get_attribute("readonly") is None and element.get_attribute("disabled") is None:
        if element.get_attribute("type") == "date":
            element.parent.execute_script(
                """
                const input = arguments[0];
                const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
                setValue.call(input, arguments[1]);
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
                """,
                element,
                str(value),
            )
            pause_after_action()
            actual = element.parent.execute_script("return arguments[0].value", element)
            if actual != str(value):
                raise AssertionError(f"Date field did not retain {value!r}. It contains {actual!r}.")
            return
        element.clear()
        pause_after_action()
        element.send_keys(str(value))
        pause_after_action()


def input_by_label(driver: Any, label: str, *, tag: str | None = None) -> Any:
    if tag:
        direct = driver.find_elements(By.CSS_SELECTOR, f'{tag}[aria-label="{label}"]')
    else:
        direct = driver.find_elements(By.CSS_SELECTOR, f'[aria-label="{label}"]')
    for element in direct:
        if element.is_displayed():
            return element
    candidates = driver.find_elements(By.XPATH, f"//label[contains(normalize-space(.), {json.dumps(label)})]")
    for candidate in candidates:
        controls = candidate.find_elements(By.XPATH, ".//input | .//select | .//textarea | .//*[@role='combobox']")
        if controls:
            return controls[0]
        field_id = candidate.get_attribute("for")
        if field_id:
            controls = driver.find_elements(By.ID, field_id)
            if controls:
                return controls[0]
    raise AssertionError(f"Could not find a visible form control labeled {label!r}.")


def input_by_id(driver: Any, field_id: str) -> Any:
    return wait_for(driver, conditions.visibility_of_element_located((By.ID, field_id)))


def click_button(driver: Any, name: str, *, exact: bool = True, index: int = 0, within: Any = None, timeout: float = 25) -> Any:
    def find_button(current: Any) -> Any:
        try:
            root = within or current
            buttons = root.find_elements(By.XPATH, ".//button | .//*[@role='button']" if within else "//button | //*[@role='button']")
            matches = []
            for button in buttons:
                accessible = " ".join((button.get_attribute("aria-label") or button.text or "").split())
                if button.is_displayed() and ((accessible == name) if exact else name.lower() in accessible.lower()):
                    matches.append(button)
            if len(matches) > index and matches[index].is_enabled():
                return matches[index]
            return False
        except StaleElementReferenceException:
            return False

    button = wait_for(driver, find_button, timeout=timeout)
    click(button)
    return button


def click_link(driver: Any, name: str, *, exact: bool = True) -> Any:
    links = driver.find_elements(By.XPATH, "//a")
    for link in links:
        text = " ".join((link.get_attribute("aria-label") or link.text).split())
        if link.is_displayed() and ((text == name) if exact else name.lower() in text.lower()):
            click(link)
            return link
    raise AssertionError(f"Could not find link {name!r}.")


def find_dialog(driver: Any) -> Any:
    return wait_for(driver, conditions.visibility_of_element_located((By.CSS_SELECTOR, '[role="dialog"]')))


def select_native(element: Any, value: str, *, by_text: bool = False) -> None:
    selector = Select(element)
    if by_text:
        selector.select_by_visible_text(value)
    else:
        selector.select_by_value(value)
    pause_after_action()


def select_custom(driver: Any, combobox: Any, option_text: str) -> None:
    click(combobox)
    def find_option(current: Any) -> Any:
        for option in current.find_elements(By.CSS_SELECTOR, '[role="option"]'):
            if option.is_displayed() and option_text.lower() in " ".join(option.text.split()).lower():
                return option
        return False
    option = wait_for(driver, find_option)
    click(option)


def wait_dialog_closed(driver: Any, timeout: float = 10) -> None:
    wait_for(driver, conditions.invisibility_of_element_located((By.CSS_SELECTOR, '[role="dialog"]')), timeout)


def api_request(
    driver: Any,
    method: str,
    path: str,
    *,
    payload: Any | None = None,
    token_override: str | None = None,
) -> tuple[int, Any]:
    token = token_override or driver.execute_script("return localStorage.getItem('crustos_access_token')")
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(f"{API_BASE_URL}/{path.lstrip('/')}", data=data, headers=headers, method=method.upper())
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read().decode("utf-8", errors="replace")
            status = response.status
    except urllib.error.HTTPError as error:
        raw = error.read().decode("utf-8", errors="replace")
        status = error.code
    try:
        body = json.loads(raw) if raw else None
    except json.JSONDecodeError:
        body = raw
    return status, body


def api_get(driver: Any, path: str, expected_status: int = 200) -> Any:
    status, body = api_request(driver, "GET", path)
    assert status == expected_status, f"GET {path} returned HTTP {status}: {body}"
    return body


def login_as(driver: Any, account: dict[str, str]) -> None:
    username = account["username"]
    navigate(driver, BASE_URL)
    cached = _SESSION_TOKENS.get(username)
    if cached:
        driver.execute_script("localStorage.setItem('crustos_access_token', arguments[0])", cached)
        pause_after_action()
        driver.refresh()
        pause_after_action()
    else:
        driver.execute_script("localStorage.removeItem('crustos_access_token')")
        pause_after_action()
        refresh(driver)
        username_input = wait_for(driver, conditions.visibility_of_element_located((By.CSS_SELECTOR, 'input[placeholder="Enter username"]')))
        fill(username_input, username)
        fill(driver.find_element(By.CSS_SELECTOR, 'input[placeholder="Enter password"]'), account["password"])
        click_button(driver, "Sign In", exact=False)
        token = wait_for(driver, lambda current: current.execute_script("return localStorage.getItem('crustos_access_token')"), timeout=20)
        _SESSION_TOKENS[username] = token
    wait_for(driver, lambda current: not current.find_elements(By.CSS_SELECTOR, 'input[placeholder="Enter username"]'), timeout=20)


def business_date(days_ago: int = 0) -> str:
    return (datetime.now(ZoneInfo("Asia/Manila")).date() - timedelta(days=days_ago)).isoformat()


def fill_shift_report(
    driver: Any,
    *,
    date: str,
    shift: str,
    product: dict[str, str],
    beginning: int,
    ending: int,
    cash_sales: str,
    opening_cash: str,
    closing_cash: str,
    cashier_explanation: str = "",
) -> str:
    navigate(driver, f"{BASE_URL}/shift-reports/new")
    fill(input_by_label(driver, "Business date"), date)
    shift_controls = driver.find_elements(By.CSS_SELECTOR, "select")
    shift_select = next((control for control in shift_controls if {"morning", "night"}.issubset({opt.get_attribute("value") for opt in Select(control).options})), None)
    if shift_select is None:
        raise AssertionError("The shift type selector was not found.")
    select_native(shift_select, shift)
    product_select = wait_for(driver, conditions.visibility_of_element_located((By.CSS_SELECTOR, 'select[aria-label="Product 1"]')))
    wait_for(driver, lambda current: any(option.get_attribute("value") == product["id"] for option in Select(product_select).options), timeout=20)
    select_native(product_select, product["id"])
    for label, value in [
        ("Beginning 1", beginning), ("Produced 1", 0), ("Pull-outs 1", 0),
        ("Delivery out 1", 0), ("Returns in 1", 0), ("Ending balance 1", ending), ("Unit price 1", "10.00"),
    ]:
        fill(input_by_label(driver, label), str(value))
    fill(input_by_id(driver, "cashSales"), cash_sales)
    fill(input_by_id(driver, "openingCash"), opening_cash)
    fill(input_by_id(driver, "countedClosingCash"), closing_cash)
    opening = driver.find_elements(By.CSS_SELECTOR, '[aria-label="Opening stock explanation 1"]')
    if opening:
        fill(opening[0], "Synthetic E2E opening stock count.")
    if cashier_explanation:
        fill(input_by_id(driver, "cashierExplanation"), cashier_explanation)
    click_button(driver, "Submit Shift Report")
    wait_for(driver, lambda current: "/shift-reports/" in current.current_url and not current.current_url.rstrip("/").endswith("/new"), timeout=25)
    return driver.current_url.rstrip("/").split("/")[-1]


def confirm_report(driver: Any, report_id: str) -> None:
    navigate(driver, f"{BASE_URL}/shift-reports/{report_id}")
    click_button(driver, "Confirm Report", index=0)
    checkbox = wait_for(driver, conditions.element_to_be_clickable((By.XPATH, "//label[contains(., 'I reviewed the report and the reconciliation information shown above.')]//input[@type='checkbox']")))
    click(checkbox)
    click_button(driver, "Confirm Report", index=1)
    wait_for(driver, lambda current: "Confirmed" in current.find_element(By.TAG_NAME, "body").text, timeout=20)
