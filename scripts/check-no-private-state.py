#!/usr/bin/env python3
"""Fail if private project state is tracked in this PUBLIC repository.

Agent state, session handoffs and working notes live in the private
consciousclarity/gustale-state repo (branch `state`), under .hermes/.

.gitignore stops a plain `git add`; it does not stop `git add -f`, and
it did not stop the handoffs that were saved under docs/. This check
catches both. Source captures have their own guard
(check-no-public-captures.py, Rule 13).

Usage: check-no-private-state.py [--self-test]
"""

import re
import subprocess
import sys

PRIVATE = [
    (re.compile(r"(^|/)\.hermes/"), "agent state"),
    (re.compile(r"^project-data/"), "project notes"),
    (re.compile(r"(^|/)(SHARED_STATE|TASKS|KANBAN|MEMORY)\.md$"), "agent state"),
    (re.compile(r"(^|/)BACKLOG\.ya?ml$"), "agent state"),
    (re.compile(r"(^|/)(RESUME-[^/]*|[^/]*-RESUME)\.md$"), "session handoff"),
    (re.compile(r"(^|/)([^/]*[-_])?handoff([-_][^/]*)?\.md$", re.I), "session handoff"),
    (re.compile(r"^-$"), "stray output file"),
]


def reason(path):
    return next((why for rx, why in PRIVATE if rx.search(path)), None)


def self_test():
    bad = [
        ".hermes/TASKS.md",
        "project-data/x.md",
        "docs/RESUME-2026-11-21.md",
        "docs/RECIPES-TASK-RESUME.md",
        "docs/session-handoff.md",
        "docs/archive/2026-06-20-HANDOFF-terracotta-pass.md",
        "docs/BACKLOG.yaml",
        "-",
    ]
    good = [
        "docs/RULES.md",
        "docs/tasks/WP-02B-FAMILY.md",
        "scripts/hermes/gh-app.sh",
        "tools/hermes-skills/gustale-design/SKILL.md",
        "scripts/build_kanban.py",
        "docs/improvement-pack/ROADMAP.md",
    ]
    wrong = [p for p in bad if not reason(p)] + [p for p in good if reason(p)]
    if wrong:
        print(f"FAIL: self-test, wrong verdict for: {wrong}")
        return 1
    print(f"OK: self-test, {len(bad)} refused and {len(good)} allowed.")
    return 0


def main():
    if "--self-test" in sys.argv[1:]:
        return self_test()
    tracked = subprocess.run(
        ["git", "ls-files", "-z"], check=True, capture_output=True, text=True
    ).stdout.split("\0")
    tracked = [p for p in tracked if p]
    if not tracked:
        print("FAIL: git listed no files, so nothing was checked.")
        return 1
    hits = [(p, reason(p)) for p in tracked if reason(p)]
    if hits:
        print(f"FAIL: {len(hits)} private file(s) tracked in this public repo:")
        for path, why in hits[:20]:
            print(f"  {path}  ({why})")
        print("Move them to consciousclarity/gustale-state (PR to `state`),")
        print("then `git rm --cached` them here.")
        return 1
    print(f"OK: no private state among {len(tracked)} tracked files.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
