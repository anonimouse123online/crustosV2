from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

import pytest
from playwright.sync_api import Browser, Page, sync_playwright

from .config import API_BASE_URL, BASE_URL, ScenarioDiagnostics
from .rate_limit import record_rate_limit, wait_for_headroom


ARTIFACTS_DIR = Path(os.environ.get("E2E_ARTIFACTS_DIR", Path(__file__).parent / "artifacts"))
_RESULTS: list[dict[str, Any]] = []
_PHASE_REPORTS: dict[str, list[pytest.TestReport]] = {}
_CONSOLE_WARNINGS: dict[str, list[str]] = {}


class _RedactedAccount(dict[str, str]):
    def __repr__(self) -> str:
        return repr({"username": self.get("username"), "password": "[REDACTED]"})


def _failure_summary(error: str) -> str:
    lines = [line.strip() for line in error.splitlines() if line.strip()]
    for line in reversed(lines):
        candidate = re.sub(r"^E\s*", "", line)
        if "AssertionError:" in candidate or "TimeoutError:" in candidate or "_errors.Error:" in candidate:
            return candidate[:500]
        if candidate.startswith("Failed: Browser/API errors were recorded:"):
            return candidate[:500]
    return lines[-1][:500] if lines else "No exception detail was captured."


@pytest.fixture(scope="session")
def browser() -> Browser:
    with sync_playwright() as playwright:
        instance = playwright.chromium.launch(headless=os.environ.get("E2E_HEADED") != "1")
        yield instance
        instance.close()


@pytest.fixture
def page(browser: Browser, request: pytest.FixtureRequest) -> Page:
    context = browser.new_context(
        base_url=BASE_URL,
        viewport={"width": 1440, "height": 1000},
        locale="en-PH",
        timezone_id="Asia/Manila",
    )
    page = context.new_page()
    telemetry: list[str] = []
    console_warnings: list[str] = []

    def record_console(message: Any) -> None:
        if message.type == "warning":
            console_warnings.append(message.text)
        elif message.type == "error":
            if message.text.startswith("Warning: validateDOMNesting("):
                warning = f"React DOM nesting warning: {message.text}"
                if warning not in console_warnings:
                    console_warnings.append(warning)
            elif not message.text.startswith("Failed to load resource: the server responded with a status of"):
                telemetry.append(f"Console error: {message.text}")

    page.on("pageerror", lambda error: telemetry.append(f"Uncaught page error: {error}"))
    page.on("console", record_console)
    page.on(
        "requestfailed",
        lambda failed: telemetry.append(f"API request failed: {failed.method} {failed.url} ({failed.failure})")
        if "/api/" in failed.url and failed.failure != "net::ERR_ABORTED"
        else None,
    )
    page.on(
        "response",
        lambda response: telemetry.append(f"API returned HTTP {response.status}: {response.request.method} {response.url}")
        if "/api/" in response.url and response.status >= 500
        else telemetry.append(f"Page/resource returned HTTP {response.status}: {response.url}")
        if "/api/" not in response.url and response.status >= 400
        else None,
    )
    page.on("response", lambda response: record_rate_limit(response.headers))
    request.node._e2e_telemetry = telemetry  # type: ignore[attr-defined]
    request.node._e2e_console_warnings = console_warnings  # type: ignore[attr-defined]
    yield page
    call_report = getattr(request.node, "rep_call", None)
    try:
        if telemetry and not (call_report and call_report.failed):
            artifacts_dir = Path(os.environ.get("E2E_ARTIFACTS_DIR", Path(__file__).parent / "artifacts"))
            artifacts_dir.mkdir(parents=True, exist_ok=True)
            safe_name = re.sub(r"[^A-Za-z0-9_.-]+", "_", request.node.nodeid)
            screenshot = artifacts_dir / f"{safe_name}.png"
            try:
                page.screenshot(path=str(screenshot), full_page=True)
                request.node._e2e_screenshot = str(screenshot)  # type: ignore[attr-defined]
            except Exception:
                pass
            pytest.fail("Browser/API errors were recorded:\n" + "\n".join(telemetry))
    finally:
        context.close()


@pytest.fixture
def e2e_accounts() -> dict[str, dict[str, str]]:
    raw = os.environ.get("E2E_TEST_ACCOUNTS_JSON", "{}")
    try:
        accounts = json.loads(raw)
    except json.JSONDecodeError as exc:
        pytest.fail(f"E2E_TEST_ACCOUNTS_JSON is invalid: {exc}")
    if not accounts:
        pytest.fail("The runner did not supply synthetic E2E accounts.")
    return {role: _RedactedAccount(account) for role, account in accounts.items()}


@pytest.fixture
def fixtures() -> dict[str, Any]:
    try:
        return json.loads(os.environ["E2E_FIXTURES_JSON"])
    except (KeyError, json.JSONDecodeError) as exc:
        pytest.fail(f"Synthetic E2E fixtures are unavailable: {exc}")


@pytest.fixture
def diagnostics() -> ScenarioDiagnostics:
    return ScenarioDiagnostics()


@pytest.fixture(autouse=True)
def capture_page_exceptions(page: Page) -> None:
    # Instantiating the page fixture for every scenario attaches browser telemetry listeners.
    return None


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item: pytest.Item, call: pytest.CallInfo[Any]):
    outcome = yield
    report = outcome.get_result()
    marker = item.get_closest_marker("scenario")
    report._e2e_scenario = marker.args[0] if marker and marker.args else item.name  # type: ignore[attr-defined]
    setattr(item, f"rep_{report.when}", report)
    _CONSOLE_WARNINGS[item.nodeid] = list(getattr(item, "_e2e_console_warnings", []))
    if not report.failed:
        return

    artifacts_dir = Path(os.environ.get("E2E_ARTIFACTS_DIR", Path(__file__).parent / "artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)
    safe_name = re.sub(r"[^A-Za-z0-9_.-]+", "_", item.nodeid)
    screenshot = Path(getattr(item, "_e2e_screenshot", artifacts_dir / f"{safe_name}.png"))
    page = item.funcargs.get("page")
    telemetry = getattr(item, "_e2e_telemetry", [])
    console_warnings = getattr(item, "_e2e_console_warnings", [])
    if page is not None and not page.is_closed():
        try:
            page.screenshot(path=str(screenshot), full_page=True)
        except Exception as exc:  # Keep the original test failure if the browser has already crashed.
            telemetry.append(f"Screenshot capture failed: {exc}")
    diagnostic = item.funcargs.get("diagnostics")
    error = report.longreprtext
    expected = getattr(diagnostic, "expected", None) or "The scenario completes without a browser assertion, setup, or API failure."
    actual = getattr(diagnostic, "actual", None) or _failure_summary(error)
    if any("HTTP 5" in entry for entry in telemetry):
        cause = "A backend API request returned a server error; inspect the request and backend.log."
    elif "P2034" in error or "serialization" in error.lower() or "deadlock" in error.lower():
        cause = "The database reported a serialization conflict or deadlock that the API did not map to a retryable conflict response."
    elif "selfConfirmed=False" in error:
        cause = "The report detail serializer returned selfConfirmed=false even though its audit history recorded a self_confirmed action."
    elif "Concurrent submission resolves" in error and "HTTP 500" in error:
        cause = "The concurrent shift request hit a Prisma serializable-transaction write conflict (P2034) that surfaced as HTTP 500 instead of a retryable conflict."
    elif "HTTP 201" in error and "sellingPrice" in error and "-0.01" in error:
        cause = "The product creation route accepted a negative selling price; add server-side price validation."
    elif "HTTP 500" in error and "POST /api/products" in " ".join(telemetry):
        cause = "The product form submitted blank optional integer fields that reached Prisma as empty strings."
    elif any("page error" in entry.lower() for entry in telemetry):
        cause = "The browser recorded an uncaught JavaScript exception before the assertion failed."
    elif any("request failed" in entry.lower() for entry in telemetry):
        cause = "A browser API request failed at the network layer; inspect the failed URL and frontend/backend logs."
    elif "strict mode violation" in error.lower():
        cause = "The test locator matched multiple accessible elements; inspect the actual control and refine its scope."
    elif "timeout" in error.lower() or "element(s) not found" in error.lower():
        cause = "The expected UI state or control did not appear before Playwright's assertion timeout."
    else:
        cause = "The observed UI state did not match the scenario assertion; inspect the screenshot and stack trace."
    marker = item.get_closest_marker("scenario")
    _RESULTS.append(
        {
            "scenario": marker.args[0] if marker and marker.args else item.name,
            "test": item.nodeid,
            "status": "FAIL",
            "expected": expected,
            "actual": actual,
            "screenshot": str(screenshot) if screenshot.exists() else None,
            "error": error,
            "steps": getattr(diagnostic, "steps", []),
            "telemetry": telemetry,
            "browser_warnings": console_warnings,
            "possible_cause": cause,
            "phase": report.when,
        }
    )


@pytest.hookimpl(tryfirst=True)
def pytest_sessionstart(session: pytest.Session) -> None:
    _RESULTS.clear()
    _PHASE_REPORTS.clear()
    _CONSOLE_WARNINGS.clear()


def pytest_runtest_setup(item: pytest.Item) -> None:
    # The app exposes the window reset time in response headers; pace only when
    # the suite is close to consuming its configured 300-request window.
    wait_for_headroom()


def pytest_runtest_logreport(report: pytest.TestReport) -> None:
    _PHASE_REPORTS.setdefault(report.nodeid, []).append(report)
    if report.when != "teardown":
        return
    marker = report.nodeid
    scenario = getattr(report, "_e2e_scenario", report.nodeid.rsplit("::", 1)[-1])
    phases = _PHASE_REPORTS[report.nodeid]
    failure = next((phase for phase in phases if phase.failed), None)
    skipped = next((phase for phase in phases if phase.skipped), None)
    if failure:
        if not any(record.get("test") == report.nodeid and record.get("status") == "FAIL" for record in _RESULTS):
            _RESULTS.append({"scenario": scenario, "test": report.nodeid, "status": "FAIL", "expected": "Scenario completed without a setup or teardown error.", "actual": failure.longreprtext, "error": failure.longreprtext, "steps": [], "screenshot": None, "possible_cause": "Pytest setup or teardown failed before a normal scenario assertion completed.", "phase": failure.when})
        print(f"[FAIL] {scenario}", flush=True)
    elif skipped:
        _RESULTS.append({"scenario": scenario, "test": marker, "status": "SKIP", "error": skipped.longreprtext})
        print(f"[SKIP] {scenario}", flush=True)
    else:
        warnings = _CONSOLE_WARNINGS.get(report.nodeid, [])
        record: dict[str, Any] = {"scenario": scenario, "test": marker, "status": "PASS"}
        if warnings:
            record["browser_warnings"] = warnings
        _RESULTS.append(record)
        print(f"[PASS] {scenario}", flush=True)


def pytest_sessionfinish(session: pytest.Session, exitstatus: int) -> None:
    artifacts_dir = Path(os.environ.get("E2E_ARTIFACTS_DIR", Path(__file__).parent / "artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)
    (artifacts_dir / "report.json").write_text(json.dumps(_RESULTS, indent=2), encoding="utf-8")
    lines = ["# Crustos E2E Report", "", f"Pytest exit status: `{exitstatus}`", "", "## Results", ""]
    for record in _RESULTS:
        lines.append(f"### [{record['status']}] {record['scenario']}")
        lines.append("")
        if record["status"] != "PASS":
            lines.extend(
                [
                    f"- Expected: {record.get('expected', 'See error details.')}",
                    f"- Actual: {record.get('actual', 'See error details.')}",
                    f"- Screenshot: {record.get('screenshot') or 'Unavailable'}",
                    f"- Possible cause: {record.get('possible_cause', 'See captured error details.')}",
                    "- Steps to reproduce:",
                ]
            )
            lines.extend(f"  {index}. {step}" for index, step in enumerate(record.get("steps", []), start=1))
            if not record.get("steps"):
                lines.append("  1. Run `python run_e2e.py` and follow the recorded test name.")
            lines.append("- Error:")
            lines.append("  ```text")
            lines.extend(f"  {line}" for line in record.get("error", "No traceback captured.").splitlines()[:35])
            lines.append("  ```")
        if record.get("browser_warnings"):
            lines.append("- Browser warnings:")
            lines.extend(f"  - {warning.splitlines()[0]}" for warning in record["browser_warnings"])
        lines.append("")
    (artifacts_dir / "report.md").write_text("\n".join(lines), encoding="utf-8")
