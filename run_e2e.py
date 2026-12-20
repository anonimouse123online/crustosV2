"""Start an isolated Crustos stack and run the Python browser suite."""

from __future__ import annotations

import argparse
import json
import os
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DB_NAME = "crustos_v2"  # The existing backend launcher deliberately permits this local name only.


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def npm_argv(args: list[str]) -> list[str]:
    if os.name == "nt":
        command = subprocess.list2cmdline(["npm.cmd", *args[1:]])
        return [os.environ.get("COMSPEC", "cmd.exe"), "/d", "/s", "/c", command]
    return ["npm", *args]


def run_checked(args: list[str], *, cwd: Path, env: dict[str, str], label: str) -> None:
    command = npm_argv(args) if args and args[0] == "npm" else args
    print(f"[setup] {label}...", flush=True)
    try:
        result = subprocess.run(command, cwd=cwd, env=env, text=True, encoding="utf-8", errors="replace", capture_output=True, timeout=180)
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError(f"{label} timed out after 180 seconds.") from exc
    if result.returncode:
        tail = "\n".join((result.stdout + "\n" + result.stderr).splitlines()[-35:])
        raise RuntimeError(f"{label} failed with exit code {result.returncode}.\n{tail}")
    print(f"[setup] {label} complete.", flush=True)


def find_postgres_bin() -> Path:
    configured = os.environ.get("CRUSTOS_E2E_PG_BIN")
    candidates: list[Path] = []
    if configured:
        candidates.append(Path(configured))
    for version in ("18", "17", "16", "15"):
        candidates.append(Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "PostgreSQL" / version / "bin")
    found = shutil.which("initdb") or shutil.which("initdb.exe")
    if found:
        candidates.append(Path(found).parent)
    for candidate in candidates:
        if (candidate / ("initdb.exe" if os.name == "nt" else "initdb")).is_file() and (
            candidate / ("pg_ctl.exe" if os.name == "nt" else "pg_ctl")
        ).is_file():
            return candidate.resolve()
    raise RuntimeError(
        "PostgreSQL server tools (initdb and pg_ctl) were not found. Install PostgreSQL 15+ "
        "or set CRUSTOS_E2E_PG_BIN to its bin directory. The runner will not use the installed/running app database."
    )


def ensure_python_dependencies() -> None:
    try:
        import pytest  # noqa: F401
        from playwright.sync_api import sync_playwright
    except ImportError as exc:
        raise RuntimeError(
            "Python E2E dependencies are missing. Run `python -m pip install -r requirements-e2e.txt`, "
            "then `python -m playwright install chromium`."
        ) from exc
    try:
        print("[setup] Checking Playwright Chromium...", flush=True)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            browser.close()
        print("[setup] Playwright Chromium ready.", flush=True)
    except Exception as exc:
        raise RuntimeError(
            "Playwright Chromium is not ready. Run `python -m playwright install chromium` "
            f"and retry. Browser check: {exc}"
        ) from exc


def wait_http(url: str, process: subprocess.Popen[str], *, label: str, timeout: float = 90) -> None:
    deadline = time.monotonic() + timeout
    last_error = "no response yet"
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError(f"{label} exited early with code {process.returncode}; see its log in the run artifacts.")
        try:
            with urllib.request.urlopen(url, timeout=2) as response:
                body = response.read().decode("utf-8", errors="replace")
                if response.status < 500 and ("/api/health" not in url or '"database":"ready"' in body):
                    return
                last_error = f"HTTP {response.status}: {body[:160]}"
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_error = str(exc)
        time.sleep(0.25)
    raise RuntimeError(f"{label} did not become ready within {timeout:g}s ({last_error}).")


def stop_process_tree(process: subprocess.Popen[str] | None) -> None:
    if process is None or process.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(
            ["taskkill", "/PID", str(process.pid), "/T", "/F"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
    else:
        import signal

        try:
            os.killpg(process.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
    try:
        process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=5)


def start_logged_process(
    args: list[str], *, cwd: Path, env: dict[str, str], log_path: Path, label: str
) -> tuple[subprocess.Popen[str], object]:
    command = npm_argv(args) if args and args[0] == "npm" else args
    log = log_path.open("w", encoding="utf-8", errors="replace")
    options: dict[str, object] = {}
    if os.name == "nt":
        options["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        options["start_new_session"] = True
    try:
        process = subprocess.Popen(
            command,
            cwd=cwd,
            env=env,
            stdout=log,
            stderr=subprocess.STDOUT,
            text=True,
            **options,
        )
    except Exception:
        log.close()
        raise RuntimeError(f"Could not start {label}; see {log_path}.")
    return process, log


def main() -> int:
    parser = argparse.ArgumentParser(description="Run Crustos E2E tests against a disposable local stack.")
    parser.add_argument("--headed", action="store_true", help="Show Chromium while tests run.")
    parser.add_argument("--artifacts-dir", type=Path, help="Override the default per-run report directory.")
    args = parser.parse_args()

    try:
        ensure_python_dependencies()
        pg_bin = find_postgres_bin()
    except RuntimeError as exc:
        print(f"E2E setup error: {exc}", file=sys.stderr)
        return 2

    run_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ-") + uuid.uuid4().hex[:8]
    artifacts = args.artifacts_dir.resolve() if args.artifacts_dir else ROOT / "e2e" / "artifacts" / f"run-{run_id}"
    artifacts.mkdir(parents=True, exist_ok=True)
    pg_process_started = False
    backend: subprocess.Popen[str] | None = None
    frontend: subprocess.Popen[str] | None = None
    logs: list[object] = []
    temp_cluster = tempfile.TemporaryDirectory(prefix="crustos-e2e-pg-")
    data_dir = Path(temp_cluster.name) / "data"
    pg_ctl = pg_bin / ("pg_ctl.exe" if os.name == "nt" else "pg_ctl")
    initdb = pg_bin / ("initdb.exe" if os.name == "nt" else "initdb")
    createdb = pg_bin / ("createdb.exe" if os.name == "nt" else "createdb")
    db_port = free_port()
    backend_port = free_port()
    frontend_port = free_port()
    backend_url = f"http://127.0.0.1:{backend_port}"
    frontend_url = f"http://127.0.0.1:{frontend_port}"
    password = secrets.token_urlsafe(24)
    accounts = {
        "admin": {"username": "e2e_superadmin", "password": password},
        "owner": {"username": "e2e_owner", "password": password},
        "manager": {"username": "e2e_manager", "password": password},
        "cashier": {"username": "e2e_cashier", "password": password},
        "production_staff": {"username": "e2e_production", "password": password},
    }
    jwt_secret = secrets.token_urlsafe(64)
    env = os.environ.copy()
    env.update(
        {
            "DATABASE_URL": f"postgresql://postgres@127.0.0.1:{db_port}/{DB_NAME}?schema=public",
            "JWT_SECRET": jwt_secret,
            "JWT_EXPIRES_IN": "2h",
            "HOST": "127.0.0.1",
            "PORT": str(backend_port),
            "FRONTEND_ORIGIN": frontend_url,
            "VITE_API_BASE_URL": f"{backend_url}/api",
            "E2E_BASE_URL": frontend_url,
            "E2E_API_BASE_URL": f"{backend_url}/api",
            "E2E_HEADED": "1" if args.headed else "0",
            "E2E_RUN_ID": run_id,
            "E2E_TEST_ACCOUNTS_JSON": json.dumps(accounts),
            "E2E_JWT_SECRET": jwt_secret,
            "E2E_ARTIFACTS_DIR": str(artifacts),
            "GROQ_API_KEY": "",
        }
    )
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
    npm_logs: dict[str, str] = {}
    exit_code = 2
    print(f"Crustos E2E run {run_id}")
    print(f"Artifacts: {artifacts}")
    try:
        print("[setup] Creating a fresh disposable PostgreSQL cluster...", flush=True)
        initdb_args = [str(initdb), "-D", str(data_dir), "-U", "postgres", "-A", "trust", "--encoding=UTF8", "--no-locale"]
        run_checked(initdb_args, cwd=ROOT, env=env, label="Disposable PostgreSQL initialization")
        pg_log = Path(temp_cluster.name) / "postgres.log"
        print("[setup] Starting disposable PostgreSQL...", flush=True)
        # On Windows, the daemonized postgres process inherits captured pipes.
        # Avoid capture_output here so pg_ctl can return once the server is ready.
        subprocess.run(
            [str(pg_ctl), "-D", str(data_dir), "-l", str(pg_log), "-o", f"-h 127.0.0.1 -p {db_port} -c listen_addresses=127.0.0.1", "-w", "-t", "30", "start"],
            cwd=ROOT,
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=45,
            check=True,
        )
        pg_process_started = True
        print(f"[setup] PostgreSQL cluster ready on 127.0.0.1:{db_port}.", flush=True)
        run_checked([str(createdb), "-h", "127.0.0.1", "-p", str(db_port), "-U", "postgres", DB_NAME], cwd=ROOT, env=env, label="Disposable test database creation")

        run_checked(["npm", "--prefix", "backend", "run", "db:generate"], cwd=ROOT, env=env, label="Prisma client generation")
        run_checked(["npm", "--prefix", "backend", "run", "db:deploy"], cwd=ROOT, env=env, label="Test database migrations")
        print("[setup] Seeding synthetic test accounts and bakery data...", flush=True)
        seed = subprocess.run(["node", str(ROOT / "e2e" / "seed.mjs")], cwd=ROOT, env=env, text=True, encoding="utf-8", errors="replace", capture_output=True, timeout=120)
        if seed.returncode:
            raise RuntimeError("Synthetic test data seeding failed.\n" + "\n".join((seed.stderr or seed.stdout).splitlines()[-35:]))
        (artifacts / "seed-summary.json").write_text(seed.stdout, encoding="utf-8")
        env["E2E_FIXTURES_JSON"] = seed.stdout.strip()

        backend, log = start_logged_process(["npm", "run", "backend:dev"], cwd=ROOT, env=env, log_path=artifacts / "backend.log", label="Crustos backend")
        logs.append(log)
        wait_http(f"{backend_url}/api/health", backend, label="Crustos backend")
        frontend, log = start_logged_process(
            ["npm", "run", "dev", "--", "--host", "127.0.0.1", "--port", str(frontend_port), "--strictPort"],
            cwd=ROOT,
            env=env,
            log_path=artifacts / "frontend.log",
            label="Crustos frontend",
        )
        logs.append(log)
        wait_http(frontend_url, frontend, label="Crustos frontend")

        junit_path = artifacts / "junit.xml"
        pytest_args = [sys.executable, "-m", "pytest", "-q", "e2e", f"--junitxml={junit_path}"]
        result = subprocess.run(pytest_args, cwd=ROOT, env=env)
        exit_code = result.returncode
    except Exception as exc:
        print(f"E2E setup/run error: {exc}", file=sys.stderr, flush=True)
        exit_code = 2
    finally:
        stop_process_tree(frontend)
        stop_process_tree(backend)
        cluster_running = pg_process_started
        if not cluster_running and data_dir.is_dir():
            status = subprocess.run(
                [str(pg_ctl), "status", "-D", str(data_dir)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=10,
                check=False,
            )
            cluster_running = status.returncode == 0
        if cluster_running:
            subprocess.run(
                [str(pg_ctl), "-D", str(data_dir), "-m", "immediate", "-w", "-t", "30", "stop"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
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
