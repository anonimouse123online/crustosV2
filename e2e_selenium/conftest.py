from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

import pytest
from selenium import webdriver
from selenium.webdriver.chrome.options import Options as ChromeOptions
from selenium.webdriver.edge.options import Options as EdgeOptions


ARTIFACTS_DIR = Path(os.environ.get("E2E_ARTIFACTS_DIR", Path(__file__).parent / "artifacts"))
_RESULTS: list[dict[str, Any]] = []
_PHASES: dict[str, list[pytest.TestReport]] = {}


@pytest.fixture(scope="session")
def driver() -> Any:
    browser = os.environ.get("E2E_BROWSER", "chrome").lower()
    binary = os.environ.get("E2E_BROWSER_BINARY")
    if browser == "chrome":
        options = ChromeOptions()
        if binary:
            options.binary_location = binary
        options.add_argument("--start-maximized")
        options.add_argument("--lang=en-PH")
        options.set_capability("unhandledPromptBehavior", "accept")
        instance = webdriver.Chrome(options=options)
    elif browser == "edge":
        options = EdgeOptions()
        if binary:
            options.binary_location = binary
        options.add_argument("--start-maximized")
        options.add_argument("--lang=en-PH")
        options.set_capability("unhandledPromptBehavior", "accept")
        instance = webdriver.Edge(options=options)
    else:
        raise RuntimeError(f"Unsupported Selenium browser {browser!r}.")
    instance.implicitly_wait(0)
    instance.set_page_load_timeout(60)
    instance.maximize_window()
    yield instance
    instance.quit()


@pytest.fixture
def e2e_accounts() -> dict[str, dict[str, str]]:
    try:
        accounts = json.loads(os.environ["E2E_TEST_ACCOUNTS_JSON"])
    except (KeyError, json.JSONDecodeError) as error:
        pytest.fail(f"The runner did not provide valid synthetic test accounts: {error}")
    return accounts


@pytest.fixture
def fixtures() -> dict[str, Any]:
    try:
        return json.loads(os.environ["E2E_FIXTURES_JSON"])
    except (KeyError, json.JSONDecodeError) as error:
        pytest.fail(f"The runner did not provide valid synthetic test fixtures: {error}")


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item: pytest.Item, call: pytest.CallInfo[Any]):
    outcome = yield
    report = outcome.get_result()
    marker = item.get_closest_marker("scenario")
    report._e2e_scenario = marker.args[0] if marker and marker.args else item.name  # type: ignore[attr-defined]
    if not report.failed:
        return
    browser = item.funcargs.get("driver")
    screenshot_path = None
    if browser is not None:
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        safe_name = re.sub(r"[^A-Za-z0-9_.-]+", "_", item.nodeid)
        destination = ARTIFACTS_DIR / f"{safe_name}.png"
        try:
            if browser.save_screenshot(str(destination)):
                screenshot_path = str(destination)
        except Exception:
            screenshot_path = None
    report._e2e_screenshot = screenshot_path  # type: ignore[attr-defined]


def pytest_runtest_logreport(report: pytest.TestReport) -> None:
    _PHASES.setdefault(report.nodeid, []).append(report)
    if report.when != "teardown":
        return
    phases = _PHASES.pop(report.nodeid)
    failure = next((phase for phase in phases if phase.failed), None)
    screenshot = next((getattr(phase, "_e2e_screenshot", None) for phase in phases if getattr(phase, "_e2e_screenshot", None)), None)
    _RESULTS.append({
        "scenario": getattr(report, "_e2e_scenario", report.nodeid.rsplit("::", 1)[-1]),
        "test": report.nodeid,
        "status": "FAIL" if failure else "PASS",
        "screenshot": screenshot,
        "error": failure.longreprtext if failure else None,
    })
    print(f"[{_RESULTS[-1]['status']}] {_RESULTS[-1]['scenario']}", flush=True)


def pytest_sessionstart(session: pytest.Session) -> None:
    _RESULTS.clear()
    _PHASES.clear()


def pytest_sessionfinish(session: pytest.Session, exitstatus: int) -> None:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    (ARTIFACTS_DIR / "report.json").write_text(json.dumps(_RESULTS, indent=2), encoding="utf-8")
    lines = ["# Crustos Selenium E2E Report", "", f"Pytest exit status: `{exitstatus}`", "", "## Results", ""]
    for result in _RESULTS:
        lines.extend([f"### [{result['status']}] {result['scenario']}", ""])
        if result["status"] == "FAIL":
            lines.append(f"- Screenshot: {result.get('screenshot') or 'Unavailable'}")
            lines.extend(["", "```text", *(result.get("error") or "No traceback captured.").splitlines()[:50], "```", ""])
    (ARTIFACTS_DIR / "report.md").write_text("\n".join(lines), encoding="utf-8")
