#!/usr/bin/env python3
"""Tests for the CI gate's decision logic.

The gate decides whether a pull request may show as "CI passed". It has
two rules:

  Rule 1: every CI job in the PR's latest CI run passed.
  Rule 2: the PR touches nothing CI builds, so CI correctly skipped it.

These tests cover the DECISION, not the GitHub API calls. The decision
is a pure function of (files changed, CI conclusion), so it can be
tested directly.

The failure this gate exists to prevent: a PR whose CI NEVER RAN showing
as clean. Every test below is written to catch a version of the gate
that lets that happen.
"""

from __future__ import annotations

import importlib.util
import os
import sys

# The script is named `check-ci-gate.py` (hyphen), so it cannot be
# imported by name. Load it by path.
_SCRIPT = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "scripts", "check-ci-gate.py"
)
_spec = importlib.util.spec_from_file_location("check_ci_gate", _SCRIPT)
if _spec is None or _spec.loader is None:
    raise SystemExit(f"could not load {_SCRIPT}")
_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_mod)
touches_ci_built = _mod.touches_ci_built
wait_for_ci_to_finish = _mod.wait_for_ci_to_finish

PASSED = 0
FAILED = 0


def check(label: str, condition: bool) -> None:
    global PASSED, FAILED
    if condition:
        PASSED += 1
        print(f"  ok   {label}")
    else:
        FAILED += 1
        print(f"  FAIL {label}")


print("=== rule 2: what counts as 'touches nothing CI builds' ===")

docs_cases = [
    ["README.md"],
    ["docs/OPERATIONS-RUNBOOK.md"],
    [".hermes/REPORTS/2026-11-28-baseline.md"],
    ["docs/a.md", "docs/b.md", "CLAUDE.md"],
    ["LICENSE"],
    ["docs/nested/deep/file.md"],
    [".gitignore"],
]
for files in docs_cases:
    touches, _ = touches_ci_built(files)
    check(f"docs-only {files} -> touches={False}", touches is False)

code_cases = [
    ["apps/api/src/auth.ts"],
    ["apps/web/src/pages/index.astro"],
    ["packages/db/src/schema.ts"],
    ["packages/ui/src/Button.tsx"],
    ["packages/sourcing/src/parse.ts"],
    ["scripts/check-live-approval.sh"],
    ["db/migrations/0073_x.sql"],
    [".github/workflows/ci.yml"],
    ["pnpm-lock.yaml"],
    ["pnpm-workspace.yaml"],
    ["package.json"],
]
for files in code_cases:
    touches, _ = touches_ci_built(files)
    check(f"code {files} -> touches=True", touches is True)

print()
print("=== the mixed case: docs AND code must NOT get rule 2 ===")
touches, matched = touches_ci_built(["docs/notes.md", "apps/api/src/auth.ts"])
check("docs + code -> touches=True", touches is True)
check("docs + code -> the code path is what matched", matched == ["apps/api/src/auth.ts"])

print()
print("=== a docs file whose NAME contains a built path must not match ===")
# `apps/api/README.md` IS inside apps/api, so it must match.
touches, _ = touches_ci_built(["apps/api/README.md"])
check("apps/api/README.md -> touches=True (it is inside a built path)", touches is True)
# `scripts/README.md` is inside scripts/.
touches, _ = touches_ci_built(["scripts/README.md"])
check("scripts/README.md -> touches=True (it is inside a built path)", touches is True)
# `docs/apps/api/notes.md` is NOT inside apps/api.
touches, _ = touches_ci_built(["docs/apps/api/notes.md"])
check("docs/apps/api/notes.md -> touches=False (prefix must match the path, not a substring)", touches is False)

print()
print("=== empty and odd inputs ===")
touches, _ = touches_ci_built([])
check("no files -> touches=False", touches is False)
touches, _ = touches_ci_built([""])
check("empty filename -> touches=False", touches is False)
touches, _ = touches_ci_built(["apps/api"])
check("bare directory 'apps/api' -> touches=True", touches is True)

print()
print("=== the wait: the gate must not judge a CI run that is still running ===")
# The gate and ci.yml start on the same event. If the gate reads the CI
# run while its jobs are still in progress, every job's conclusion is
# null and the gate would call a perfectly good PR a failure.

_real_ci_run_for_head = _mod.ci_run_for_head


def _install_fake_run(script):
    """Make ci_run_for_head return the given statuses in sequence."""
    state = {"calls": 0}

    def fake(head_sha):
        index = min(state["calls"], len(script) - 1)
        state["calls"] += 1
        return {
            "databaseId": 999,
            "status": script[index][0],
            "conclusion": script[index][1],
            "headSha": head_sha,
            "createdAt": "2026-11-29T00:00:00Z",
        }

    _mod.ci_run_for_head = fake
    return state


def _restore():
    _mod.ci_run_for_head = _real_ci_run_for_head


# A run that finishes while the gate waits: the gate must return the
# FINAL state, not the in-progress state it first saw.
state = _install_fake_run([
    ("in_progress", None),
    ("in_progress", None),
    ("completed", "success"),
])
_mod.time.sleep = lambda _s: None  # do not actually sleep
result = wait_for_ci_to_finish("sha", deadline_seconds=60)
_restore()
check("a CI run that finishes during the wait -> the final state is returned",
      result is not None and result.get("status") == "completed"
      and result.get("conclusion") == "success")
check("the wait polled more than once", state["calls"] >= 2)

# A run that is ALREADY finished: the gate must not wait at all.
state = _install_fake_run([("completed", "success")])
_mod.time.sleep = lambda _s: None
result = wait_for_ci_to_finish("sha", deadline_seconds=60)
_restore()
check("an already-finished CI run -> returned immediately, polled once",
      result is not None and result.get("status") == "completed" and state["calls"] == 1)

# A run that NEVER finishes: the wait is bounded, so the gate still
# concludes rather than hanging forever.
state = _install_fake_run([("in_progress", None)])
_mod.time.sleep = lambda _s: None
result = wait_for_ci_to_finish("sha", deadline_seconds=0)
_restore()
check("a CI run that never finishes -> the wait is bounded and returns",
      result is not None and result.get("status") == "in_progress")

# No CI run at all: the gate must say so, not wait for one.
state = _install_fake_run([])
_mod.ci_run_for_head = lambda head_sha: None
result = wait_for_ci_to_finish("sha", deadline_seconds=60)
_restore()
check("no CI run at all -> returns None immediately", result is None)

print()
if FAILED:
    print(f"FAILED: {FAILED} of {PASSED + FAILED}")
    sys.exit(1)
print(f"ALL PASS ({PASSED} checks)")
