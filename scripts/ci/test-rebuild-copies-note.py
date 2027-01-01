#!/usr/bin/env python3
"""A deploy says when the server's rebuild copies are old.

Runs the two real steps out of ci.yml: the check on the server (with a
stand-in drift script) and the Telegram message (with a fake curl).
"""
import os
import pathlib
import re
import subprocess
import sys
import tempfile

import yaml

REPO = pathlib.Path(__file__).resolve().parents[2]
NOTE = "rebuild scripts are older than the repo"

steps = yaml.safe_load((REPO / ".github/workflows/ci.yml").read_text(encoding="utf-8"))["jobs"]["deploy"]["steps"]
check = next(s for s in steps if s.get("id") == "rebuild_copies")
notify = next(s for s in steps if s.get("name", "").startswith("Notify Telegram"))
failed = 0


def ok(name: str, good: bool, detail: str = "") -> None:
    global failed
    print(f"  {'ok  ' if good else 'FAIL'} {name}{'' if good else ' -- ' + detail}")
    failed += not good


def ask_server(tmp: pathlib.Path, rc: int | None) -> str:
    """The check step's output. rc=None: the drift script is missing."""
    script = tmp / "scripts/hermes/check-rebuild-script-drift.sh"
    script.parent.mkdir(parents=True, exist_ok=True)
    script.unlink(missing_ok=True)
    if rc is not None:
        script.write_text(f"echo report\nexit {rc}\n")
    run = subprocess.run(["bash", "-c", check["with"]["script"]], text=True, capture_output=True,
                         env={**os.environ, "DEPLOY_BUILD_DIR": str(tmp)})
    ok(f"the check itself never fails (drift script: {rc})", run.returncode == 0, run.stderr)
    return run.stdout


def message(tmp: pathlib.Path, stdout: str) -> str:
    """The text the notify step hands to Telegram."""
    values = {"job.status": "success", "secrets.TELEGRAM_BOT_TOKEN": "t", "secrets.TELEGRAM_CHAT_ID": "c"}
    body = re.sub(r"\$\{\{\s*(.*?)\s*\}\}", lambda m: values.get(m[1], "x"), notify["run"])
    curl = tmp / "bin/curl"
    curl.parent.mkdir(exist_ok=True)
    curl.write_text('#!/bin/sh\nfor a in "$@"; do echo "$a"; done > "$CURL_OUT"\n')
    curl.chmod(0o755)
    out = tmp / "sent"
    run = subprocess.run(["bash", "-e", "-c", body], text=True, capture_output=True,
                         env={**os.environ, "PATH": f"{curl.parent}:{os.environ['PATH']}", "CURL_OUT": str(out),
                              "GITHUB_SHA": "0123456789", "REBUILD_COPIES": stdout})
    ok("the message is sent", run.returncode == 0 and out.exists(), run.stderr)
    return out.read_text()


with tempfile.TemporaryDirectory() as d:
    tmp = pathlib.Path(d)
    old = message(tmp, ask_server(tmp, 1))
    ok("old copies: the message says so", NOTE in old and "`install-rebuild-timer.sh`" in old, old)
    ok("old copies: still a good deploy", "Deploy OK" in old, old)
    for rc, name in ((0, "current copies"), (2, "a file is missing"), (None, "the drift script is missing")):
        ok(f"{name}: no note", NOTE not in message(tmp, ask_server(tmp, rc)))
    ok("the check was skipped: no note", NOTE not in message(tmp, ""))
    ok("the script's own text is not an answer", NOTE not in message(tmp, check["with"]["script"]))

ok("the check cannot fail the deploy", check.get("continue-on-error") is True)
ok("the check runs only after a good deploy", "if" not in check)
sys.exit(1 if failed else 0)
