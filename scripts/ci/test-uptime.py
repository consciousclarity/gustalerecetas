#!/usr/bin/env python3
"""The uptime check must see a real outage, and only alert on a change."""

from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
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
        self.send_response(code)
        self.end_headers()
        self.wfile.write(body.encode())

    def log_message(self, *args: object) -> None:
        pass


def report(name: str, good: bool, detail: str) -> None:
    global failures
    print(f"  {'ok  ' if good else 'FAIL'} {name}{'' if good else ': ' + detail}")
    failures += not good


server = HTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}"


def check(name: str, code: int, site: str = base, **change: list[tuple[int, str]]) -> None:
    answers.clear()
    answers.update({k: [v] for k, v in GOOD.items()})
    answers.update(change.get("replace", {}))  # type: ignore[arg-type]
    run = subprocess.run(
        [sys.executable, str(HERE / "uptime-check.py")],
        env={**os.environ, "UPTIME_SITE": site, "UPTIME_API": base, "UPTIME_TRIES": "3", "UPTIME_WAIT": "0",
             "no_proxy": "127.0.0.1", "GITHUB_OUTPUT": "/dev/null"},
        capture_output=True, text=True,
    )
    report(name, run.returncode == code, f"exit {run.returncode}\n{run.stdout}{run.stderr}")


check("everything answers", 0)
check("an empty home page is an outage", 1, replace={"/": [(200, "")]})
check("a 502 on the site is an outage", 1, replace={"/dishes/ramen": [(502, "")]})
check("an API without its database is an outage", 1, replace={"/ready": [(503, '{"status":"not_ready"}')]})
check("an API that returns no dishes is an outage", 1, replace={"/api/dishes/map?limit=1": [(200, '{"dishes":[]}')]})
check("a server that is gone is an outage", 1, site="http://127.0.0.1:1")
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
