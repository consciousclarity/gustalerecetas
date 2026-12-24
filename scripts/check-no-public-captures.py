#!/usr/bin/env python3
"""Fail if a source capture is tracked in this PUBLIC repository.

Rule 13 (owner, 2026-12-24): a capture is a full copy of someone else's
web page. This repo is public, so a tracked capture republishes that
page. Captures live in the private consciousclarity/gustale-state repo
under captures/; scripts/sync-captures.sh fills the gitignored local
folder from there.

The .gitignore rule stops `git add`; it does not stop `git add -f`.
This check is what catches the forced add.
"""

import re
import subprocess
import sys

CAPTURE = re.compile(r"(^|/)[^/]+-captures/")

tracked = subprocess.run(
    ["git", "ls-files", "-z"], check=True, capture_output=True, text=True
).stdout.split("\0")
hits = [p for p in tracked if p and CAPTURE.search(p)]

if hits:
    print(f"FAIL: {len(hits)} source capture(s) tracked in this public repo (Rule 13):")
    for p in hits[:20]:
        print(f"  {p}")
    if len(hits) > 20:
        print(f"  ... and {len(hits) - 20} more")
    print("Move them to consciousclarity/gustale-state under captures/ (PR to `state`),")
    print("then `git rm -r --cached` them here.")
    sys.exit(1)

print("OK: no source captures are tracked in this repo.")
