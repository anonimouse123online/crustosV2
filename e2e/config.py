from __future__ import annotations

import os
from typing import Any


BASE_URL = os.environ.get("E2E_BASE_URL", "http://127.0.0.1:5173").rstrip("/")
API_BASE_URL = os.environ.get("E2E_API_BASE_URL", "http://127.0.0.1:5001/api").rstrip("/")


class ScenarioDiagnostics:
    def __init__(self) -> None:
        self.steps: list[str] = []
        self.expected: str | None = None
        self.actual: str | None = None

    def step(self, description: str) -> None:
        self.steps.append(description)

    def check(self, description: str, expected: Any, actual: Any) -> None:
        if actual == expected:
            self.expected = None
            self.actual = None
            return
        self.expected = f"{description}: {expected!r}"
        self.actual = f"{description}: {actual!r}"
        raise AssertionError(f"{description}\nExpected: {expected!r}\nActual: {actual!r}")
