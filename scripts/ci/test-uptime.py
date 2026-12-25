#!/usr/bin/env python3
"""The uptime check must see a real outage, and only alert on a change."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
GOOD = {
    "/": (200, "Gustale"),
    "/dishes/ramen": (200, "Ramen"),
    "/ready": (200, '{"status":"ready"}'),
    "/api/dishes/map?limit=1": (200, '{"dishes":[{"slug":"x"}]}'),
}
failures = 0
answers: dict[str, list[tuple[int, str]]] = {}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        queue = answers.get(self.path) or [(404, "")]
        code, body = queue.pop(0) if len(queue) > 1 else queue[0]
        self.send_response(200 if code == 299 else code)
        self.end_headers()
        try:
            for char in body if code == 299 else [body]:
                self.wfile.write(char.encode())
                if code == 299:  # drip: each byte resets a socket timeout
                    self.wfile.flush()
                    time.sleep(0.5)
        except OSError:
            pass  # the checker gave up, as it should

    def log_message(self, *args: object) -> None:
        pass


class Elsewhere(BaseHTTPRequestHandler):
    """A stand-in for Globalping: `elsewhere` holds what its probes saw."""

    def reply(self, body: object) -> None:
        self.send_response(202 if self.command == "POST" else 200)
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())

    def do_POST(self) -> None:
        self.rfile.read(int(self.headers["Content-Length"]))
        self.reply({"id": "m1", "probesCount": 3})

    def do_GET(self) -> None:
        results = [
            {"result": {"status": "finished", "statusCode": c} if c else {"status": "failed"}} for c in elsewhere
        ]
        self.reply({"status": "finished", "results": results})

    def log_message(self, *args: object) -> None:
        pass


elsewhere: list[int] = [200, 200, 200]


def report(name: str, good: bool, detail: str) -> None:
    global failures
    print(f"  {'ok  ' if good else 'FAIL'} {name}{'' if good else ': ' + detail}")
    failures += not good


server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}"
globalping = ThreadingHTTPServer(("127.0.0.1", 0), Elsewhere)
threading.Thread(target=globalping.serve_forever, daemon=True).start()
second = f"http://127.0.0.1:{globalping.server_port}"
GONE = "https://127.0.0.1:1"


def check(name: str, code: int, site: str = base, api: str = base, ask: str = second, says: str = "", **change: list[tuple[int, str]]) -> None:
    answers.clear()
    answers.update({k: [v] for k, v in GOOD.items()})
    answers.update(change.get("replace", {}))  # type: ignore[arg-type]
    run = subprocess.run(
        [sys.executable, str(HERE / "uptime-check.py")],
        env={**os.environ, "UPTIME_SITE": site, "UPTIME_API": api, "UPTIME_GLOBALPING": ask, "UPTIME_TRIES": "3", "UPTIME_WAIT": "0", "UPTIME_LIMIT": "2",
             "no_proxy": "127.0.0.1", "GITHUB_OUTPUT": "/dev/null"},
        capture_output=True, text=True,
    )
    report(name, run.returncode == code and says in run.stdout, f"exit {run.returncode}\n{run.stdout}{run.stderr}")


check("everything answers", 0)
check("an empty home page is an outage", 1, replace={"/": [(200, "")]})
check("a 502 on the site is an outage", 1, replace={"/dishes/ramen": [(502, "")]})
check("an API without its database is an outage", 1, replace={"/ready": [(503, '{"status":"not_ready"}')]})
check("an API that returns no dishes is an outage", 1, replace={"/api/dishes/map?limit=1": [(200, '{"dishes":[]}')]})
check("a site that is gone while the API answers is an outage", 1, site=GONE)
gone = {"site": GONE, "api": GONE}
check("unreachable from here, fine elsewhere: not an outage", 0, says="Not an outage", **gone)
elsewhere[:] = [0, 0, 0]
check("unreachable from everywhere is an outage", 1, says="0 of 3", **gone)
elsewhere[:] = [502, 502, 200]
check("an error seen elsewhere is an outage", 1, **gone)
elsewhere[:] = [200, 200, 0]
check("one odd probe elsewhere decides nothing", 0, **gone)
check("no second opinion available: alarm anyway", 1, ask="http://127.0.0.1:1", says="no opinion", **gone)
started = time.monotonic()
drip = [(299, "x" * 200)]
check("a server that answers too slowly is an outage", 1, replace={"/": drip, "/ready": drip, "/dishes/ramen": drip})
took = time.monotonic() - started
report("and it is found in time to tell someone", took < 12, f"took {took:.0f} s")
check("one bad answer during a deploy is not", 0, replace={"/ready": [(502, ""), GOOD["/ready"]]})


def notify(name: str, before: str, now: str, want: str, **extra: str) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        sent = Path(tmp) / "sent"
        fakes = {
            "gh": "exit 1" if before == "unreadable" else f"echo {before}",
            "curl": f'printf "%s\\n" "$@" >> {sent}',
        }
        for tool, body in fakes.items():
            (Path(tmp) / tool).write_text(f"#!/bin/sh\n{body}\n")
            (Path(tmp) / tool).chmod(0o755)
        env = {"PATH": f"{tmp}:{os.environ['PATH']}", "GITHUB_REPOSITORY": "o/r", "NOW": now, "RUN_URL": "u",
               "SUMMARY": "home page: HTTP 502", "TELEGRAM_BOT_TOKEN": "t", "TELEGRAM_CHAT_ID": "c", **extra}
        run = subprocess.run(["bash", str(HERE / "uptime-notify.sh")], env=env, capture_output=True, text=True)
        text = sent.read_text() if sent.exists() else ""
        good = run.returncode == 0 and ((want in text) if want else not text)
        report(name, good, f"exit {run.returncode}, sent {text!r}\n{run.stderr}")


notify("up, then down: one alarm", "success", "failure", "DOWN\nhome page: HTTP 502")
notify("still down: silence", "failure", "failure", "")
notify("down, then up: all clear", "failure", "success", "back up")
notify("still up: silence", "success", "success", "")
notify("history unreadable while down: alarm anyway", "unreadable", "failure", "DOWN")
notify("a test message can be asked for", "success", "success", "test message", TEST_ALERT="true")
notify("no Telegram secrets: no crash", "success", "failure", "", TELEGRAM_BOT_TOKEN="")

print("FAILED" if failures else "ALL UPTIME TESTS PASSED")
sys.exit(1 if failures else 0)
