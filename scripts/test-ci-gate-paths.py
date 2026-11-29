#!/usr/bin/env python3
"""Tests for the CI gate's decision logic.

The gate decides whether a pull request may show as "CI passed". It has
two rules:

  Rule 1: every CI job in the PR's CI run ran and passed.
  Rule 2: the PR touches nothing CI builds, so CI correctly skipped it.

These tests cover the DECISION, not the GitHub API calls. The decision
is a pure function of (files changed, CI conclusion), so it can be
tested directly.

The failure this gate exists to prevent: a PR whose CI NEVER RAN showing
as clean. Every test below is written to catch a version of the gate
that lets that happen.

THE TWO LISTS MUST AGREE
------------------------
The gate's "what does CI build" list lives in `scripts/check-ci-gate.py`.
The `changes` job in `ci.yml` carries its OWN copy of the same list, in
the shell `case` statement, because a job cannot import a Python module
before it has checked the repo out.

If those two lists drift, the pipeline stops agreeing with the gate:

  * a path the `changes` job thinks is docs-only, but the gate thinks
    CI builds -> the heavy jobs are SKIPPED and the gate then FAILS the
    PR for a job that was skipped;
  * a path the `changes` job thinks CI builds, but the gate thinks is
    docs-only -> the heavy jobs RUN and the gate PASSES a PR without
    looking at them.

Neither is a subtle failure: both produce a gate verdict that does not
describe what actually happened. So this file asserts the two lists are
IDENTICAL, and fails the build if they are not.
"""

from __future__ import annotations

import importlib.util
import os
import re
import sys

# The script is named `check-ci-gate.py` (hyphen), so it cannot be
# imported by name. Load it by path.
_HERE = os.path.dirname(os.path.abspath(__file__))
_SCRIPT = os.path.join(_HERE, "check-ci-gate.py")
_spec = importlib.util.spec_from_file_location("check_ci_gate", _SCRIPT)
if _spec is None or _spec.loader is None:
    raise SystemExit(f"could not load {_SCRIPT}")
_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_mod)
touches_ci_built = _mod.touches_ci_built
judge_jobs = _mod.judge_jobs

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


print("=== rule 1: the jobs the gate judges ===")

ALL_GREEN = [
    {"name": "Lint + typecheck", "conclusion": "success"},
    {"name": "Tests (vitest + postgis)", "conclusion": "success"},
    {"name": "Accessibility gate (axe)", "conclusion": "success"},
    {"name": "Docker build (gustale-api)", "conclusion": "success"},
    {"name": "Docker build (gustale-web-geo)", "conclusion": "success"},
    # The deploy job is skipped on every pull request by design, and it
    # is NOT one of the jobs the gate judges.
    {"name": "Deploy to Hostinger", "conclusion": "skipped"},
]


def with_conclusion(name: str, conclusion: str) -> list[dict]:
    return [
        dict(job, conclusion=conclusion) if job["name"] == name else dict(job)
        for job in ALL_GREEN
    ]


# ── The green case: nothing failed, so the gate passes. ─────────────
check(
    "an all-green run passes",
    judge_jobs(ALL_GREEN) == [],
)

# ── A FAILED job fails the gate. ───────────────────────────────────
for name in ("Lint + typecheck", "Tests (vitest + postgis)"):
    failed = judge_jobs(with_conclusion(name, "failure"))
    check(
        f"a failed {name!r} fails the gate",
        len(failed) == 1 and name in failed[0],
    )

# ── A SKIPPED job fails the gate. ──────────────────────────────────
# This is the case that matters most: on a code PR a skipped work job
# did not run at all, and a gate that accepts "did not run" as a pass
# is the empty shell this gate exists to prevent.
for name in ("Lint + typecheck", "Tests (vitest + postgis)",
             "Accessibility gate (axe)", "Docker build (gustale-api)",
             "Docker build (gustale-web-geo)"):
    failed = judge_jobs(with_conclusion(name, "skipped"))
    check(
        f"a SKIPPED {name!r} fails the gate",
        len(failed) == 1 and name in failed[0],
    )

# ── A CANCELLED job fails the gate. ────────────────────────────────
failed = judge_jobs(with_conclusion("Tests (vitest + postgis)", "cancelled"))
check("a CANCELLED job fails the gate", len(failed) == 1)

# ── An ABSENT job fails the gate. ──────────────────────────────────
# A job that is not in the run at all is a hole in the pipeline, not a
# pass.
for absent in ("Lint + typecheck", "Tests (vitest + postgis)",
                "Accessibility gate (axe)", "Docker build (gustale-api)"):
    failed = judge_jobs([j for j in ALL_GREEN if j["name"] != absent])
    check(
        f"an absent {absent!r} fails the gate",
        len(failed) == 1 and absent in failed[0],
    )

# ── An absent web build fails the gate. ───────────────────────────
failed = judge_jobs([j for j in ALL_GREEN
                     if not j["name"].startswith("Docker build (gustale-web-")])
check("an absent web build fails the gate", len(failed) == 1)

# ── A second web build variant is judged too. ─────────────────────
# The web build is a matrix. A second domain adds a second job, and the
# gate must judge it without being edited.
two_webs = ALL_GREEN + [
    {"name": "Docker build (gustale-web-recipes)", "conclusion": "success"},
]
check("a second web build variant passes when green", judge_jobs(two_webs) == [])

two_webs_bad = two_webs[:-1] + [
    {"name": "Docker build (gustale-web-recipes)", "conclusion": "failure"},
]
failed = judge_jobs(two_webs_bad)
check(
    "a failing second web build variant fails the gate",
    len(failed) == 1 and "gustale-web-recipes" in failed[0],
)

# ── The deploy job is NOT judged. ──────────────────────────────────
# It only runs on a push to main, so on a pull request it is skipped.
# Judging it would fail every pull request.
failed = judge_jobs(with_conclusion("Deploy to Hostinger", "failure"))
check("a failed deploy job does NOT fail the gate", failed == [])

# ── A run with NO jobs at all fails the gate. ─────────────────────
check("a run with no jobs fails the gate", len(judge_jobs([])) > 0)

print()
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
print("=== the two path lists must be IDENTICAL ===")
# The script's lists.
script_paths = set(_mod.CI_BUILT_PATHS)
script_files = set(_mod.CI_BUILT_FILES)

# The `changes` job's list, read out of ci.yml.
ci_yml = os.path.join(_HERE, "..", ".github", "workflows", "ci.yml")
with open(ci_yml, encoding="utf-8") as fh:
    yml = fh.read()

# The `case` arms of the classify step. The arms are glob patterns
# (`apps/api/*`), so the trailing `*` is stripped to compare against the
# script's directory prefixes (`apps/api/`).
arms = re.findall(
    r"^\s{14}(apps/api/\*\|apps/web/\*\|.*?)$", yml, re.MULTILINE
)
check("ci.yml contains the classify step's directory arm", len(arms) == 1)
if arms:
    # `apps/api/*` -> `apps/api/`. The glob's trailing `*` goes, and the
    # prefix's own trailing `/` is kept.
    yml_dirs = {a.rstrip(")").removesuffix("*") for a in arms[0].split("|")}
else:
    yml_dirs = set()

file_arms = re.findall(
    r"^\s{14}(pnpm-lock\.yaml\|.*?)$", yml, re.MULTILINE
)
check("ci.yml contains the classify step's file arm", len(file_arms) == 1)
if file_arms:
    yml_files = {a.rstrip(")") for a in file_arms[0].split("|")}
else:
    yml_files = set()

check(
    f"the directory lists match (script={sorted(script_paths)}, ci.yml={sorted(yml_dirs)})",
    script_paths == yml_dirs,
)
check(
    f"the file lists match (script={sorted(script_files)}, ci.yml={sorted(yml_files)})",
    script_files == yml_files,
)

# A drift in EITHER direction is a bug. Report both, with the exact
# difference, so the fix is obvious.
if script_paths != yml_dirs:
    print(f"       only in the script: {sorted(script_paths - yml_dirs)}")
    print(f"       only in ci.yml:    {sorted(yml_dirs - script_paths)}")
if script_files != yml_files:
    print(f"       only in the script: {sorted(script_files - yml_files)}")
    print(f"       only in ci.yml:    {sorted(yml_files - script_files)}")

print()
print("=== rule 1: the job names the gate judges must exist in ci.yml ===")
for job_name in _mod.CI_WORK_JOBS:
    check(
        f"ci.yml declares a job named {job_name!r}",
        f"name: {job_name}" in yml or f"name: {job_name} " in yml,
    )

# The matrix job's name carries a `${{ }}` expression, so the RENDERED
# name ("Docker build (gustale-web-geo)") is never a literal in the
# YAML. What must be there is the prefix, and the matrix that fills it
# in.
for prefix in _mod.CI_WORK_JOB_PREFIXES:
    base = prefix.rstrip("-(")
    check(
        f"ci.yml declares a job whose name starts {prefix!r}",
        f"name: Docker build (gustale-web-${{{{ matrix.image }}}})" in yml,
    )
    # The matrix must not be empty: a matrix with no entries produces no
    # job at all, and the gate would then see a job that is absent.
    matrix_block = re.search(
        r"matrix:\s*\n\s*include:\s*\n((?:\s*-\s*\w+:\s*\S+\s*\n)+)", yml
    )
    if matrix_block:
        entries = re.findall(r"-\s*(\w+):\s*(\S+)", matrix_block.group(1))
        check(
            f"the web build matrix has entries ({entries})",
            len(entries) >= 1,
        )
        # Every matrix entry must render to a name the gate's prefix
        # matches.
        for key, value in entries:
            if key == "image":
                rendered = f"Docker build (gustale-web-{value})"
                check(
                    f"matrix entry renders to {rendered!r}, which the gate's prefix matches",
                    rendered.startswith(prefix),
                )

print()
print("=== the gate is a job of ci.yml, and it is last ===")
gate_job = re.search(r"^  ci-gate:\n(.*?)(?=^  \S|\Z)", yml, re.MULTILINE | re.DOTALL)
check("ci.yml has a `ci-gate` job", gate_job is not None)
if gate_job:
    body = gate_job.group(1)
    needs_match = re.search(r"needs:\s*\[([^\]]*)\]", body)
    needs_list = needs_match.group(1) if needs_match else ""
    check("the gate job is named `CI gate`", "name: CI gate" in body)
    check("the gate job runs on `always()`", "if: always()" in body)
    check(
        "the gate job needs every work job",
        all(n in needs_list for n in ("lint", "test", "a11y", "build", "build-web")),
    )
    check(
        "the gate job does NOT need `deploy` (it is skipped on PRs)",
        "deploy" not in needs_list,
    )

# And the gate must be the LAST job in the file: GitHub starts a job
# only after every job it needs has concluded, so the gate has to come
# after the jobs it judges.
job_order = re.findall(r"^  ([a-z0-9_-]+):$", yml, re.MULTILINE)
check(
    f"the gate is the last job in ci.yml (order={job_order})",
    job_order and job_order[-1] == "ci-gate",
)

print()
print("=== the gate must NOT run on a push to main ===")
#
# This is a REAL bug that was found in production, not a hypothetical.
# The gate judged a PULL REQUEST: it reads the PR's changed files and
# the PR's head commit. The workflow passed
# `${{ github.event.pull_request.number || 0 }}`, so on a push the
# argument was 0, the script asked GitHub for pull request #0, got a
# 404, and FAILED. Every merge to main showed a red CI run even
# though the deploy had succeeded.
#
# Two layers are checked here, because either one alone is not enough:
# the workflow condition (the gate does not start) and the script
# guard (if it is ever wired to run on a push, it refuses loudly).

gate_if = ""
gate_block = re.search(
    r"^  ci-gate:$(.*?)(?=^  [a-z0-9_-]+:$|^\Z)",
    yml,
    re.MULTILINE | re.DOTALL,
)
check(
    "the ci-gate job block was found in ci.yml",
    gate_block is not None,
)
if gate_block:
    gate_text = gate_block.group(1)
    m = re.search(r"^\s+if:\s*(.+?)\s*$", gate_text, re.MULTILINE)
    check(
        "the ci-gate job has an `if:` condition",
        m is not None,
    )
    if m:
        gate_if = m.group(1)
        check(
            "the gate's condition mentions github.event_name",
            "github.event_name" in gate_if,
        )
        check(
            "the gate's condition restricts it to a pull_request",
            "'pull_request'" in gate_if or '"pull_request"' in gate_if,
        )
        check(
            "the gate's condition KEEPS `always()` "
            "(without it a failed work job skips the gate)",
            "always()" in gate_if,
        )
        # The exact shape matters: `always()` must come FIRST, because
        # GitHub evaluates the condition left to right and `always()`
        # is what stops a failed upstream job from skipping the gate.
        check(
            "the gate's condition is `always()` AND the event check "
            "(always() first, so a failed work job still runs the gate)",
            re.match(
                r"^always\(\)\s*&&\s*github\.event_name\s*==\s*['\"]pull_request['\"]\s*$",
                gate_if,
            )
            is not None,
        )
        # A push must NOT satisfy the condition. `pull_request` is
        # the only event the gate accepts.
        check(
            "a push event does NOT satisfy the gate's condition",
            "push" not in gate_if.replace("pull_request", ""),
        )

# The script must refuse a pull request number of 0 loudly, rather
# than reporting a misleading "could not read the changed files".
import subprocess

_refuse = subprocess.run(
    [sys.executable, os.path.join(_HERE, "check-ci-gate.py"), "0", "--event", "push"],
    capture_output=True,
    text=True,
)
check(
    "the gate refuses a push event with a non-zero exit code",
    _refuse.returncode != 0,
)
check(
    "the refusal says the gate judges a PULL REQUEST",
    "PULL REQUEST" in _refuse.stdout,
)
check(
    "the refusal does NOT report the misleading 404 error",
    "HTTP 404" not in _refuse.stdout
    and "could not read the pull request" not in _refuse.stdout,
)

print()
print("=== the separate polling workflow must be GONE ===")
check(
    "there is no .github/workflows/ci-gate.yml (it polled)",
    not os.path.exists(os.path.join(_HERE, "..", ".github", "workflows", "ci-gate.yml")),
)

print()
if FAILED:
    print(f"FAILED: {FAILED} of {PASSED + FAILED}")
    sys.exit(1)
print(f"ALL PASS ({PASSED} checks)")
