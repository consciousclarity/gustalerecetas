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
if FAILED:
    print(f"FAILED: {FAILED} of {PASSED + FAILED}")
    sys.exit(1)
print(f"ALL PASS ({PASSED} checks)")
