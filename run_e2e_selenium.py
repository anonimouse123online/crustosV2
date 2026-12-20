"""Start Crustos on an isolated test database and run visible Selenium tests."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path

from run_e2e import (
    DB_NAME,
    ROOT,
    find_postgres_bin,
    free_port,
    run_checked,
    start_logged_process,
    stop_process_tree,
    wait_http,
)


def find_browser_binary(browser: str) -> Path:
    override = os.environ.get("E2E_CHROME_BINARY" if browser == "chrome" else "E2E_EDGE_BINARY")
    candidates = [Path(override)] if override else []
    if browser == "chrome":
        candidates.extend([
            Path(os.environ.get("LOCALAPPDATA", "")) / "Google/Chrome/Application/chrome.exe",
            Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "Google/Chrome/Application/chrome.exe",
            Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Google/Chrome/Application/chrome.exe",
        ])
        names = ("chrome", "google-chrome", "chromium")
    else:
        candidates.extend([
            Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe",
            Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "Microsoft/Edge/Application/msedge.exe",
            Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft/Edge/Application/msedge.exe",
        ])
        names = ("msedge", "microsoft-edge")
    for name in names:
        located = shutil.which(name)
        if located:
            candidates.append(Path(located))
    for candidate in candidates:
        if str(candidate) and candidate.is_file():
            return candidate.resolve()
    display_name = "Google Chrome" if browser == "chrome" else "Microsoft Edge"
    raise RuntimeError(
        f"{display_name} was not found on this laptop. Install it or set "
        f"E2E_{'CHROME' if browser == 'chrome' else 'EDGE'}_BINARY to the browser executable."
    )


def ensure_python_dependencies() -> None:
    try:
        import pytest  # noqa: F401
        from selenium import webdriver  # noqa: F401
    except ImportError as error:
        raise RuntimeError(
            "Python E2E dependencies are missing. Run `python -m pip install -r requirements-e2e.txt`."
        ) from error


def configured_database_backup() -> Path:
    value = os.environ.get("CRUSTOS_E2E_DATABASE_BACKUP")
    backup = Path(value) if value else ROOT / "backups" / "crustos-v2-pre-cleanup-20261108-091849.dump"
    if not backup.is_absolute():
        backup = ROOT / backup
    backup = backup.resolve()
    if not backup.is_file():
        raise RuntimeError(
            "The disposable test database backup was not found. Set CRUSTOS_E2E_DATABASE_BACKUP "
            "to an existing PostgreSQL custom-format backup."
        )
    return backup


def main() -> int:
    parser = argparse.ArgumentParser(description="Run Crustos E2E tests in a visible local Selenium browser.")
    parser.add_argument("--browser", choices=("chrome", "edge"), default="chrome", help="Visible browser to automate. Default is Chrome.")
    parser.add_argument("--slow-mo", type=int, default=0, metavar="MS", help="Pause after each browser action by this many milliseconds.")
    parser.add_argument("--artifacts-dir", type=Path, help="Override the default per-run report directory.")
    args = parser.parse_args()
    if args.slow_mo < 0:
        parser.error("--slow-mo must be zero or greater.")

    if not os.environ.get("E2E_USERNAME") or not os.environ.get("E2E_PASSWORD"):
        print(
            "Selenium E2E setup error: Set E2E_USERNAME and E2E_PASSWORD in this terminal environment. "
            "The runner does not create users or use embedded credentials.",
            file=sys.stderr,
        )
        return 2

    try:
        ensure_python_dependencies()
        browser_binary = find_browser_binary(args.browser)
        pg_bin = find_postgres_bin()
        database_backup = configured_database_backup()
    except RuntimeError as error:
        print(f"Selenium E2E setup error: {error}", file=sys.stderr)
        return 2

    run_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ-") + uuid.uuid4().hex[:8]
    artifacts = args.artifacts_dir.resolve() if args.artifacts_dir else ROOT / "e2e" / "artifacts" / f"run-{run_id}-selenium"
    artifacts.mkdir(parents=True, exist_ok=True)
    temp_cluster = tempfile.TemporaryDirectory(prefix="crustos-selenium-e2e-pg-", ignore_cleanup_errors=True)
    data_dir = Path(temp_cluster.name) / "data"
    pg_ctl = pg_bin / ("pg_ctl.exe" if os.name == "nt" else "pg_ctl")
    initdb = pg_bin / ("initdb.exe" if os.name == "nt" else "initdb")
    createdb = pg_bin / ("createdb.exe" if os.name == "nt" else "createdb")
    pg_restore = pg_bin / ("pg_restore.exe" if os.name == "nt" else "pg_restore")
    db_port = free_port()
    backend_port = free_port()
    frontend_port = free_port()
    backend_url = f"http://127.0.0.1:{backend_port}"
    frontend_url = f"http://127.0.0.1:{frontend_port}"
    jwt_secret = __import__("secrets").token_urlsafe(64)
    env = os.environ.copy()
    env.update({
        "DATABASE_URL": f"postgresql://postgres@127.0.0.1:{db_port}/{DB_NAME}?schema=public",
        "JWT_SECRET": jwt_secret,
        "JWT_EXPIRES_IN": "2h",
        "HOST": "127.0.0.1",
        "PORT": str(backend_port),
        "FRONTEND_ORIGIN": frontend_url,
        "VITE_API_BASE_URL": f"{backend_url}/api",
        "E2E_BASE_URL": frontend_url,
        "E2E_API_BASE_URL": f"{backend_url}/api",
        "E2E_BROWSER": args.browser,
        "E2E_BROWSER_BINARY": str(browser_binary),
        "E2E_SELENIUM_SLOW_MO_MS": str(args.slow_mo),
        "E2E_RUN_ID": run_id,
        "E2E_ARTIFACTS_DIR": str(artifacts),
        "GROQ_API_KEY": "",
    })
    service_env = env.copy()
    service_env.pop("E2E_USERNAME", None)
    service_env.pop("E2E_PASSWORD", None)
    if os.name == "nt":
        prisma_engines = ROOT / "backend" / "node_modules" / "@prisma" / "engines"
        generated_client = ROOT / "backend" / "node_modules" / ".prisma" / "client"
        schema_engine = prisma_engines / "schema-engine-windows.exe"
        query_binary = prisma_engines / "query-engine-windows.exe"
        query_library = generated_client / "query_engine-windows.dll.node"
        if schema_engine.is_file():
            env["PRISMA_SCHEMA_ENGINE_BINARY"] = str(schema_engine)
        if query_binary.is_file():
            env["PRISMA_CLI_QUERY_ENGINE_TYPE"] = "binary"
            env["PRISMA_QUERY_ENGINE_BINARY"] = str(query_binary)
        if query_library.is_file():
            env["PRISMA_QUERY_ENGINE_LIBRARY"] = str(query_library)

    pg_started = False
    backend: subprocess.Popen[str] | None = None
    frontend: subprocess.Popen[str] | None = None
    logs: list[object] = []
    exit_code = 2
    print(f"Crustos Selenium E2E run {run_id}")
    print(f"Browser: {args.browser} at {browser_binary}")
    print(f"Window: visible and maximized. Slow motion: {args.slow_mo} ms.")
    print(f"Artifacts: {artifacts}")
    try:
        print("[setup] Creating a fresh disposable PostgreSQL cluster...", flush=True)
        run_checked([str(initdb), "-D", str(data_dir), "-U", "postgres", "-A", "trust", "--encoding=UTF8", "--no-locale"], cwd=ROOT, env=env, label="Disposable PostgreSQL initialization")
        pg_log = Path(temp_cluster.name) / "postgres.log"
        subprocess.run(
            [str(pg_ctl), "-D", str(data_dir), "-l", str(pg_log), "-o", f"-h 127.0.0.1 -p {db_port} -c listen_addresses=127.0.0.1", "-w", "-t", "30", "start"],
            cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=45, check=True,
        )
        pg_started = True
        run_checked([str(createdb), "-h", "127.0.0.1", "-p", str(db_port), "-U", "postgres", DB_NAME], cwd=ROOT, env=env, label="Disposable test database creation")
        run_checked(
            [str(pg_restore), "--no-owner", "--no-privileges", "--exit-on-error", "-h", "127.0.0.1", "-p", str(db_port), "-U", "postgres", "-d", DB_NAME, str(database_backup)],
            cwd=ROOT, env=env, label="Restoring the existing-account database snapshot into the disposable cluster",
        )
        generated_client = ROOT / "backend" / "node_modules" / ".prisma" / "client"
        if (generated_client / "index.js").is_file() and (generated_client / "index.d.ts").is_file():
            print("[setup] Reusing the installed Prisma client; the test run has no schema changes.", flush=True)
        else:
            run_checked(["npm", "--prefix", "backend", "run", "db:generate"], cwd=ROOT, env=env, label="Prisma client generation")
        run_checked(["npm", "--prefix", "backend", "run", "db:deploy"], cwd=ROOT, env=env, label="Test database migrations")
        print("[setup] Reading the existing account's branch and test fixtures...", flush=True)
        fixture = subprocess.run(["node", str(ROOT / "e2e" / "selenium-fixtures.mjs")], cwd=ROOT, env=env, text=True, encoding="utf-8", errors="replace", capture_output=True, timeout=120)
        if fixture.returncode:
            details = "\n".join((fixture.stderr or fixture.stdout).splitlines()[-35:])
            raise RuntimeError("Could not load the configured existing account and branch from the disposable database.\n" + details)
        fixture_data = json.loads(fixture.stdout)
        (artifacts / "fixture-summary.json").write_text(json.dumps({key: fixture_data[key] for key in ("user", "branch", "products", "ingredient")}, indent=2), encoding="utf-8")
        env["E2E_FIXTURES_JSON"] = json.dumps(fixture_data)

        backend, log = start_logged_process(["npm", "run", "backend:dev"], cwd=ROOT, env=service_env, log_path=artifacts / "backend.log", label="Crustos backend")
        logs.append(log)
        wait_http(f"{backend_url}/api/health", backend, label="Crustos backend")
        frontend, log = start_logged_process(["npm", "run", "dev", "--", "--host", "127.0.0.1", "--port", str(frontend_port), "--strictPort"], cwd=ROOT, env=service_env, log_path=artifacts / "frontend.log", label="Crustos frontend")
        logs.append(log)
        wait_http(frontend_url, frontend, label="Crustos frontend")
        print("[run] Starting the visible Selenium browser. Keep this window open while the scenarios run.", flush=True)
        result = subprocess.run(
            [sys.executable, "-m", "pytest", "-q", "e2e_selenium", f"--junitxml={artifacts / 'junit.xml'}"],
            cwd=ROOT, env=env,
        )
        exit_code = result.returncode
    except Exception as error:
        print(f"Selenium E2E setup/run error: {error}", file=sys.stderr, flush=True)
        exit_code = 2
    finally:
        stop_process_tree(frontend)
        stop_process_tree(backend)
        cluster_running = pg_started
        if not cluster_running and data_dir.is_dir():
            status = subprocess.run([str(pg_ctl), "status", "-D", str(data_dir)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10, check=False)
            cluster_running = status.returncode == 0
        if cluster_running:
            subprocess.run([str(pg_ctl), "-D", str(data_dir), "-m", "immediate", "-w", "-t", "30", "stop"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
        for handle in logs:
            try:
                handle.close()  # type: ignore[attr-defined]
            except Exception:
                pass
        temp_cluster.cleanup()
        print(f"Processes started by this runner have been stopped. Exit code: {exit_code}", flush=True)
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
