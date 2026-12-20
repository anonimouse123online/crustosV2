"""Coordinate serial tests with Crustos' API rate-limit response headers."""

from __future__ import annotations

import time
from collections.abc import Mapping


_RATE_LIMIT_RESET_AT = 0.0
_HEADROOM_THRESHOLD = 30


def record_rate_limit(headers: Mapping[str, str]) -> None:
    global _RATE_LIMIT_RESET_AT
    try:
        remaining = int(headers.get("x-ratelimit-remaining", ""))
        reset_at = float(headers.get("x-ratelimit-reset", ""))
    except (TypeError, ValueError):
        return
    if remaining <= _HEADROOM_THRESHOLD:
        _RATE_LIMIT_RESET_AT = max(_RATE_LIMIT_RESET_AT, reset_at)


def wait_for_headroom() -> None:
    """Wait only when the server says the current API window is nearly spent."""
    global _RATE_LIMIT_RESET_AT
    reset_at = _RATE_LIMIT_RESET_AT
    _RATE_LIMIT_RESET_AT = 0.0
    delay = reset_at - time.time() + 0.25
    if delay > 0:
        print(f"[setup] Waiting {delay:.1f}s for the API rate-limit window to reset...", flush=True)
        time.sleep(delay)
