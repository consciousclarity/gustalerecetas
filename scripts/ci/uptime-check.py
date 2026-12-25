#!/usr/bin/env python3
"""Is gustale.com up, seen from outside the server?

The health watchdog (scripts/hermes/ops-health-check.sh) runs ON the
host, so it says nothing when the host itself is gone. This runs from
GitHub (.github/workflows/uptime.yml). Read-only: GET requests only.

    python3 scripts/ci/uptime-check.py

Exit 0 when everything answers, 1 when something is down. Each check is
tried again before it counts, because a deploy swaps containers with a
gap of a few seconds and one lost packet is not an outage.

A SECOND OPINION. Some GitHub machines cannot reach this server at all:
the packets are dropped on the way (.github/workflows/deploy-retry.yml
has the history). So when NOTHING here can connect, that says as much
about this machine as about the site, and Globalping is asked to try
from three continents. An answer with an error in it needs no second
opinion: that came from the server.
"""

from __future__ import annotations

import json
import os
import socket
import ssl
import sys
import threading
import time
import urllib.error
import urllib.request

SITE = os.environ.get("UPTIME_SITE", "https://gustale.com")
API = os.environ.get("UPTIME_API", "https://api.gustale.com")
TRIES = int(os.environ.get("UPTIME_TRIES", "4"))
WAIT = float(os.environ.get("UPTIME_WAIT", "30"))
# A socket timeout restarts with every byte, so a server that drips its
# answer never trips it. This is the limit for one check, start to end.
LIMIT = float(os.environ.get("UPTIME_LIMIT", "40"))
CERT_DAYS = 14
GLOBALPING = os.environ.get("UPTIME_GLOBALPING", "https://api.globalping.io")
GLOBALPING_WAIT = float(os.environ.get("UPTIME_GLOBALPING_WAIT", "40"))


class NoConnection(Exception):
    """Nothing was received from the server, not even an error."""


def get(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": "gustale-uptime-check"})
    try:
        response = urllib.request.urlopen(request, timeout=20)
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"HTTP {exc.code}") from exc
    except (urllib.error.URLError, TimeoutError) as exc:
        reason = getattr(exc, "reason", exc)
        if isinstance(reason, ssl.SSLError) and "timed out" not in str(reason):
            raise RuntimeError(f"TLS: {reason}") from exc
        raise NoConnection(f"no connection: {reason}") from exc
    with response:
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
    try:
        raw = socket.create_connection((host, 443), timeout=20)
    except OSError as exc:
        raise NoConnection(f"no connection: {exc}") from exc
    with raw:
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


def ask_elsewhere(url: str) -> bool | None:
    """Does `url` answer 200 from other places? None: could not find out."""
    host, _, path = url.removeprefix("https://").partition("/")
    body = {
        "type": "http",
        "target": host,
        "limit": 3,
        "locations": [{"continent": "AS"}, {"continent": "EU"}, {"continent": "NA"}],
        "measurementOptions": {"protocol": "HTTPS", "request": {"path": f"/{path}", "method": "GET"}},
    }
    headers = {"Content-Type": "application/json", "User-Agent": "gustale-uptime-check"}
    try:
        create = urllib.request.Request(f"{GLOBALPING}/v1/measurements", json.dumps(body).encode(), headers)
        with urllib.request.urlopen(create, timeout=15) as response:
            measurement = json.load(response)["id"]
        deadline = time.monotonic() + GLOBALPING_WAIT
        while True:
            read = urllib.request.Request(f"{GLOBALPING}/v1/measurements/{measurement}", headers=headers)
            with urllib.request.urlopen(read, timeout=15) as response:
                answer = json.load(response)
            if answer["status"] != "in-progress" or time.monotonic() > deadline:
                break
            time.sleep(min(2, GLOBALPING_WAIT))
        seen = [r["result"] for r in answer["results"]]
        good = sum(r["status"] == "finished" and r.get("statusCode") == 200 for r in seen)
        bad = sum(r["status"] != "in-progress" for r in seen) - good
        print(f"  from elsewhere, {host}/{path}: {good} of {len(seen)} probes got a 200")
    except Exception as exc:  # the second opinion is optional
        print(f"  from elsewhere, {host}/{path}: no opinion ({exc})")
        return None
    # Two of three, either way. One odd probe decides nothing.
    return True if good >= 2 else False if bad >= 2 else None


def run_all(checks: list) -> dict[str, Exception | None]:
    """Run the checks side by side. None is good; an exception is why not."""
    results: dict[str, Exception | None] = {}

    def one(name: str, check) -> None:  # noqa: ANN001
        try:
            check()
            results[name] = None
        except Exception as exc:  # any failure to answer is the finding
            results[name] = exc

    # Daemon threads: one that hangs cannot keep the process alive.
    threads = [threading.Thread(target=one, args=c, daemon=True) for c in checks]
    for thread in threads:
        thread.start()
    deadline = time.monotonic() + LIMIT
    for thread in threads:
        thread.join(max(0.0, deadline - time.monotonic()))
    done = dict(results)
    late = RuntimeError(f"no complete answer in {LIMIT:.0f} s")
    return {name: done.get(name, late) for name, _ in checks}


def main() -> int:
    pending = list(CHECKS)
    errors: dict[str, Exception] = {}
    for attempt in range(1, TRIES + 1):
        for name, why in run_all(pending).items():
            if why is None:
                errors.pop(name, None)
                print(f"  ok    {name}")
            else:
                errors[name] = why
                print(f"  down  {name}: {why} (try {attempt}/{TRIES})")
        pending = [c for c in pending if c[0] in errors]
        if not pending:
            break
        if attempt < TRIES:
            time.sleep(WAIT)

    summary = "\n".join(f"{name}: {why or type(why).__name__}" for name, why in errors.items())
    if len(errors) == len(CHECKS) and all(isinstance(e, NoConnection) for e in errors.values()):
        opinions = [ask_elsewhere(f"{SITE}/"), ask_elsewhere(f"{API}/ready")]
        if all(opinions):
            print("::notice::This GitHub machine cannot reach the server, but it answers from elsewhere. Not an outage.")
            print("UP: seen from elsewhere")
            return 0
        if False in opinions:
            summary = "Nobody can reach it, from here or from other continents."
        else:
            summary = "This GitHub machine cannot reach it, and no second opinion was available. It may be a false alarm."
    if path := os.environ.get("GITHUB_OUTPUT"):
        with open(path, "a", encoding="utf-8") as out:
            out.write(f"summary<<UPTIME_EOF\n{summary}\nUPTIME_EOF\n")
    print(f"DOWN: {len(errors)} of {len(CHECKS)} checks" if errors else "UP: every check passed")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
