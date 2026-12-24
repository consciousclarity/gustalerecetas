#!/usr/bin/env python3
"""Is gustale.com up, seen from outside the server?

The health watchdog (scripts/hermes/ops-health-check.sh) runs ON the
host, so it says nothing when the host itself is gone. This runs from
GitHub (.github/workflows/uptime.yml). Read-only: GET requests only.

    python3 scripts/ci/uptime-check.py

Exit 0 when everything answers, 1 when something is down. Each check is
tried again before it counts, because a deploy swaps containers with a
gap of a few seconds and one lost packet is not an outage.
"""

from __future__ import annotations

import json
import os
import socket
import ssl
import sys
import time
import urllib.request

SITE = os.environ.get("UPTIME_SITE", "https://gustale.com")
API = os.environ.get("UPTIME_API", "https://api.gustale.com")
TRIES = int(os.environ.get("UPTIME_TRIES", "4"))
WAIT = float(os.environ.get("UPTIME_WAIT", "30"))
CERT_DAYS = 14


def get(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": "gustale-uptime-check"})
    with urllib.request.urlopen(request, timeout=20) as response:
        if response.status != 200:
            raise RuntimeError(f"HTTP {response.status}")
        return response.read().decode("utf-8", errors="replace")


def page(url: str, marker: str) -> None:
    # A 200 with the wrong body is also an outage: an empty build, or
    # another site answering on this name.
    if marker not in get(url):
        raise RuntimeError(f"200, but the page does not contain {marker!r}")


def api_ready() -> None:
    # /ready runs a query; /health answers with the database gone.
    if json.loads(get(f"{API}/ready")).get("status") != "ready":
        raise RuntimeError("the API is not ready")


def api_dishes() -> None:
    if not json.loads(get(f"{API}/api/dishes/map?limit=1")).get("dishes"):
        raise RuntimeError("the API returned no dishes")


def certificate(url: str) -> None:
    if not url.startswith("https://"):
        return
    host = url.removeprefix("https://").split("/")[0]
    with socket.create_connection((host, 443), timeout=20) as raw:
        with ssl.create_default_context().wrap_socket(raw, server_hostname=host) as tls:
            expires = ssl.cert_time_to_seconds(tls.getpeercert()["notAfter"])
    days = (expires - time.time()) / 86400
    if days < CERT_DAYS:
        raise RuntimeError(f"the certificate expires in {days:.0f} days; it should have renewed")


CHECKS = [
    ("home page", lambda: page(f"{SITE}/", "Gustale")),
    ("a dish page", lambda: page(f"{SITE}/dishes/ramen", "Ramen")),
    ("API and database", api_ready),
    ("API returns dishes", api_dishes),
    ("site certificate", lambda: certificate(SITE)),
    ("API certificate", lambda: certificate(API)),
]


def main() -> int:
    pending = list(CHECKS)
    errors: dict[str, str] = {}
    for attempt in range(1, TRIES + 1):
        still = []
        for name, check in pending:
            try:
                check()
                errors.pop(name, None)
                print(f"  ok    {name}")
            except Exception as exc:  # any failure to answer is the finding
                errors[name] = str(exc) or type(exc).__name__
                still.append((name, check))
                print(f"  down  {name}: {errors[name]} (try {attempt}/{TRIES})")
        pending = still
        if not pending:
            break
        if attempt < TRIES:
            time.sleep(WAIT)

    summary = "\n".join(f"{name}: {why}" for name, why in errors.items())
    if path := os.environ.get("GITHUB_OUTPUT"):
        with open(path, "a", encoding="utf-8") as out:
            out.write(f"summary<<UPTIME_EOF\n{summary}\nUPTIME_EOF\n")
    print(f"DOWN: {len(errors)} of {len(CHECKS)} checks" if errors else "UP: every check passed")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
