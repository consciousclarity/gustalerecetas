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
#
# ── HORIZON 0, CUTS A + B + E ──
# Only the two PULL REQUEST jobs are listed. The axe gate, the API
# image and the web image are push-only: on a pull request they are
# correctly SKIPPED, and a skipped push-only job does not fail the
# gate (see the block further down, which proves both halves).
for name in ("Lint + typecheck", "Tests (vitest + postgis)"):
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
#
# ── HORIZON 0, CUTS A + B + E ──
# The axe gate, the API image and the web image do NOT run on a pull
# request any more: they run on the push to main. Their ABSENCE from
# a pull request's run is therefore CORRECT, and the gate must not
# fail a pull request for it. That is why only the two pull-request
# jobs are listed here.
for absent in ("Lint + typecheck", "Tests (vitest + postgis)"):
    failed = judge_jobs([j for j in ALL_GREEN if j["name"] != absent])
    check(
        f"an absent {absent!r} fails the gate",
        len(failed) == 1 and absent in failed[0],
    )

# ── HORIZON 0: the push-only jobs are EXEMPT from being absent. ───
# These three jobs do not run on a pull request, so a pull request's
# run does not contain them. The gate must accept that.
PUSH_ONLY = (
    "Accessibility gate (axe)",
    "Docker build (gustale-api)",
    "Docker build (gustale-web-geo)",
)

without_push_only = [j for j in ALL_GREEN if j["name"] not in PUSH_ONLY]
failed = judge_jobs(without_push_only)
check(
    "a pull request run WITHOUT the push-only jobs passes the gate",
    failed == [],
)

# ── HORIZON 0: exempt from being ABSENT is NOT exempt from FAILING. ──
# If a push-only job DID run on a pull request (because someone edited
# the workflow to bring it back) and it failed, the gate must still
# fail. This is the safety property that makes the exemption safe.
for name in PUSH_ONLY:
    failed = judge_jobs(with_conclusion(name, "failure"))
    check(
        f"a FAILED {name!r} still fails the gate",
        len(failed) == 1 and name in failed[0],
    )
    failed = judge_jobs(with_conclusion(name, "cancelled"))
    check(
        f"a CANCELLED {name!r} still fails the gate",
        len(failed) == 1 and name in failed[0],
    )

# ── HORIZON 0: a push-only job that is SKIPPED is correct. ────────
#
# GitHub reports a job whose `if:` was false with the conclusion
# `skipped`, and it lists the job. So on a pull request the three
# push-only jobs normally appear as `skipped`, not as absent.
#
# The FIRST GitHub Actions run of this pipeline proved it: the cuts
# worked exactly as designed -- the three jobs were skipped, lint and
# the tests passed -- and the CI gate still FAILED, because it read
# `skipped` as a failure.
#
# So `skipped` must be correct for a push-only job. `failed` and
# `cancelled` must not.
for name in PUSH_ONLY:
    failed = judge_jobs(with_conclusion(name, "skipped"))
    check(
        f"a SKIPPED {name!r} does NOT fail the gate"
        " (it is correct on a pull request)",
        failed == [],
    )

# The whole shape GitHub actually reports: the three push-only jobs
# present with `skipped`, and the two pull-request jobs green.
REAL_PR_SHAPE = [
    {"name": "Detect changed paths", "conclusion": "success"},
    {"name": "Lint + typecheck", "conclusion": "success"},
    {"name": "Tests (vitest + postgis)", "conclusion": "success"},
    {"name": "CI gate", "conclusion": "success"},
    {"name": "Docker build (gustale-api)", "conclusion": "skipped"},
    {"name": "Docker build (gustale-web-geo)", "conclusion": "skipped"},
    {"name": "Accessibility gate (axe)", "conclusion": "skipped"},
    {"name": "Deploy to Hostinger", "conclusion": "skipped"},
]
check(
    "the REAL shape of a pull request run passes the gate",
    judge_jobs(REAL_PR_SHAPE) == [],
)

# And the same shape with one push-only job FAILING must not pass.
REAL_PR_SHAPE_BAD = [
    j if j["name"] != "Accessibility gate (axe)"
    else {"name": "Accessibility gate (axe)", "conclusion": "failure"}
    for j in REAL_PR_SHAPE
]
failed = judge_jobs(REAL_PR_SHAPE_BAD)
check(
    "the REAL shape with a FAILED axe gate does NOT pass the gate",
    len(failed) == 1 and "Accessibility gate (axe)" in failed[0],
)

# ── HORIZON 0: a second web variant is also exempt when absent. ────
# The web build is a matrix. Cut B moved the whole matrix off the pull
# request, so NO web variant is present there -- and a web variant
# that IS present and failing is still a failure.
failed = judge_jobs([j for j in ALL_GREEN
                     if not j["name"].startswith("Docker build (gustale-web-")])
check("an absent web build does NOT fail the gate", failed == [])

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
    ["packages/mcp/src/tools.ts"],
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
print("=== HORIZON 0: the gate and ci.yml must AGREE on the push-only jobs ===")
#
# This is the drift guard for cuts A, B and E.
#
# The gate exempts three jobs from being absent on a pull request. The
# workflow is what actually makes them absent. If the two disagree --
# if someone re-enables the axe gate on pull requests but the gate
# still treats its absence as correct -- then a FAILING axe gate would
# be silently ignored by the merge gate.
#
# So this section reads the workflow's own `if:` conditions and proves
# they say what the gate assumes.
#
# The check is deliberately TIGHT: it requires the job's condition to
# mention `github.event_name == 'push'` (or the double-quoted form).
# A job that says nothing about the event runs on pull requests too,
# and the gate's exemption would be a hole.

def job_condition(job_name: str) -> str:
    """The `if:` condition of the ci.yml job with the given `name:`.

    The match is on the job's own `name:` KEY, not on the name appearing
    anywhere in the block: the section comments above each job repeat
    the job's name, so a loose match would find the wrong block.
    """
    for m in re.finditer(r"^  ([a-z0-9_-]+):\n(.*?)(?=^  [a-z0-9_-]+:\n|\Z)",
                         yml, re.MULTILINE | re.DOTALL):
        body = m.group(2)
        # The job's own `name:` line: it is the first `name:` that is
        # NOT inside a comment and is at the job's indentation level.
        nm = re.search(r"^    name:[ \t]*(.+?)[ \t]*$", body, re.MULTILINE)
        if not nm:
            continue
        if nm.group(1).strip() != job_name:
            continue
        cm = re.search(r"^    if:[ \t]*(.+?)[ \t]*$", body, re.MULTILINE)
        if cm:
            return cm.group(1)
        # A multi-line `if: >` block: take the following indented lines.
        mif = re.search(r"^    if:[ \t]*>[ \t]*\n((?:^ {6,}.*\n?)+)", body,
                        re.MULTILINE)
        if mif:
            return " ".join(line.strip() for line in mif.group(1).splitlines())
        return ""
    return ""

# The exact job names, and the workflow job key they live under.
PUSH_ONLY_JOB_KEYS = (
    ("a11y", "Accessibility gate (axe)"),
    ("build", "Docker build (gustale-api)"),
)

for job_key, job_name in PUSH_ONLY_JOB_KEYS:
    cond = job_condition(job_name)
    check(
        f"ci.yml's {job_name!r} has an `if:` condition",
        cond != "",
    )
    check(
        f"ci.yml's {job_name!r} runs only on a push (the gate assumes this)",
        "github.event_name == 'push'" in cond
        or 'github.event_name == "push"' in cond,
    )
    check(
        f"ci.yml's {job_name!r} does NOT run on a pull request",
        "github.event_name == 'pull_request'" not in cond,
    )

# The web build's name carries a `${{ }}` expression, so it is matched
# by its job key instead.
web_cond = job_condition("Docker build (gustale-web-${{ matrix.image }})")
check("ci.yml's web build has an `if:` condition", web_cond != "")
check(
    "ci.yml's web build runs only on a push (the gate assumes this)",
    "github.event_name == 'push'" in web_cond
    or 'github.event_name == "push"' in web_cond,
)

# The gate's own lists must cover exactly the workflow's push-only jobs.
# If someone adds a fourth push-only job to ci.yml and forgets the
# gate, the gate would fail every pull request that lacks it.
check(
    "the gate exempts the axe gate and the API image from being absent",
    set(_mod.CI_PUSH_ONLY_JOBS) == {"Accessibility gate (axe)",
                                    "Docker build (gustale-api)"},
)
check(
    "the gate exempts the web build matrix from being absent",
    _mod.CI_PUSH_ONLY_JOB_PREFIXES == ("Docker build (gustale-web-",),
)

# ── The deploy must still get the API image. ──────────────────────
# The deploy pulls `gustale-api:${DEPLOY_SHA}` from the registry and
# refuses to swap any container if that image is missing. So the API
# build MUST run on a push, and the deploy MUST still need it.
deploy_block = re.search(r"^  deploy:\n(.*?)(?=^  [a-z0-9_-]+:\n|\Z)",
                          yml, re.MULTILINE | re.DOTALL)
check("ci.yml has a `deploy` job", deploy_block is not None)
if deploy_block:
    dbody = deploy_block.group(1)
    dneeds = re.search(r"needs:\s*\[([^\]]*)\]", dbody)
    dlist = dneeds.group(1) if dneeds else ""
    check(
        "the deploy still needs the API build (it pulls the image by SHA)",
        "build" in dlist,
    )
    check(
        "the deploy does NOT need the web build (it builds the web image on the VPS)",
        "build-web" not in dlist,
    )

# ── The API image is built on EVERY push. ──────────────────────────
# If the push to main could skip the API build, the deploy would look
# for `gustale-api:<sha>` and find nothing.
api_cond = job_condition("Docker build (gustale-api)")
check(
    "the API image is built on every push to main",
    "github.event_name == 'push'" in api_cond
    or 'github.event_name == "push"' in api_cond,
)

print()
print("=== HORIZON 0, CUT D: the draft gate ===")
#
# The draft gate is what makes cut D's savings real. A draft pull
# request must NOT run the work jobs, and the workflow must trigger on
# `ready_for_review` so that the FINAL commit is the one that gets
# judged.

# The pull_request trigger must include ready_for_review, or a PR that
# was opened as a draft and later marked ready would never run CI.
pr_block = re.search(r"^  pull_request:\n(.*?)(?=^  [a-z0-9_-]+:\n|\Z)",
                      yml, re.MULTILINE | re.DOTALL)
check("ci.yml has a `pull_request` trigger", pr_block is not None)
if pr_block:
    pr_body = pr_block.group(1)
    check(
        "the pull_request trigger includes `ready_for_review`",
        "ready_for_review" in pr_body,
    )
    # NOTE: only the `types:` LIST is checked for this -- the string
    # appears in the comment above the trigger, and a comment is not a
    # trigger. The list check below is the real one.
    # The `types:` list must be EXPLICIT. GitHub's default for
    # pull_request is [opened, synchronize, reopened] -- which does NOT
    # include ready_for_review. So the types MUST be spelled out.
    types_m = re.search(r"^\s+types:\s*\[([^\]]*)\]", pr_body, re.MULTILINE)
    check(
        "the pull_request trigger has an EXPLICIT `types:` list",
        types_m is not None,
    )
    if types_m:
        types = [t.strip() for t in types_m.group(1).split(",") if t.strip()]
        check(
            f"the types list includes ready_for_review (types={types})",
            "ready_for_review" in types,
        )
        check(
            f"the types list includes synchronize (types={types})",
            "synchronize" in types,
        )
        check(
            f"the types list does NOT include converted_to_draft (types={types})",
            "converted_to_draft" not in types,
        )

# The work jobs must be gated on the draft flag.
for job_name in ("Lint + typecheck", "Tests (vitest + postgis)"):
    cond = job_condition(job_name)
    check(
        f"ci.yml's {job_name!r} is gated on the draft flag",
        "!github.event.pull_request.draft" in cond,
    )

# The `changes` job must NOT be gated on the draft flag: it is the
# job that decides what is worth running, and the CI gate reads its
# verdict. It costs about a minute.
changes_cond = job_condition("Detect changed paths")
check(
    "ci.yml's `changes` job is NOT gated on the draft flag"
    " (it must always run: the gate reads its verdict)",
    "!github.event.pull_request.draft" not in changes_cond,
)

# The gate must have a rule for drafts, or a draft PR would fail.
check(
    "the gate has an `is_draft` helper",
    hasattr(_mod, "is_draft"),
)
check(
    "the gate's module docstring mentions rule 3",
    "THREE RULES" in (_mod.__doc__ or ""),
)

# And the concurrency group must still cancel superseded RUNS: that is
# the other half of cut D (the minutes of the run that was in flight
# when the new commit landed).
#
# BUT NOT A DEPLOY.
#
# `cancel-in-progress: true` used to be the literal, and on 2026-12-05
# it cancelled a DEPLOY mid-flight: PR #408's push run was killed by
# PR #410's push run joining the same group, and the annotation said
#
#     Canceling since a higher priority waiting request for
#     ci-push-refs/heads/main exists
#
# The VPS was left half-swapped and the deploy was lost.
#
# So `cancel-in-progress` is now an EXPRESSION: true for a pull
# request (a superseded PR run is worthless -- that is where cut D's
# minutes are saved), and FALSE for a push (a push is a deploy in
# flight, and a newer push must QUEUE behind it rather than kill it).
#
# The assertion is therefore about the PULL REQUEST case. A literal
# `true` is a FAILURE now, not a pass: it is the bug.
conc = re.search(r"^concurrency:\n(.*?)(?=^\S|\Z)", yml, re.MULTILINE | re.DOTALL)
check("ci.yml has a `concurrency` block", conc is not None)
if conc:
    cbody = conc.group(1)
    cancel = re.search(r"cancel-in-progress:\s*(.+)", cbody)
    check(
        "the concurrency group has a `cancel-in-progress`",
        cancel is not None,
    )
    value = cancel.group(1).strip() if cancel else ""
    check(
        "the concurrency group still cancels superseded PULL REQUEST runs",
        "pull_request" in value,
    )
    check(
        "the concurrency group does NOT cancel a PUSH (a deploy in flight)",
        value != "true"
        and not re.search(r"event_name\s*==\s*'push'", value),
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
                r"^always\(\)\s*&&\s*(?:"
                r"github\.event_name\s*==\s*['\"]pull_request['\"]"
                r"|\(\s*github\.event_name\s*==\s*['\"]pull_request['\"]\s*\|\|\s*github\.event_name\s*==\s*['\"]merge_group['\"]\s*\)"
                r")\s*$",
                gate_if,
            )
            is not None,
        )
        # A push must NOT satisfy the condition.
        check(
            "a push event does NOT satisfy the gate's condition",
            "push" not in gate_if.replace("pull_request", ""),
        )
        check(
            "ci.yml declares a `merge_group` trigger for GitHub Merge Queue",
            re.search(r"^  merge_group:\s*$", yml, re.MULTILINE) is not None,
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
print("=== a11y gate: runs on web/a11y PRs, skips drafts, caches Chromium ===")
a11y_cond = job_condition("Accessibility gate (axe)")
check(
    "ci.yml's axe gate runs on web/a11y PRs via needs_a11y",
    "needs.changes.outputs.needs_a11y == 'true'" in a11y_cond,
)
check(
    "ci.yml's axe gate skips draft PRs",
    "!github.event.pull_request.draft" in a11y_cond,
)
a11y_block = re.search(
    r"^  a11y:\n(.*?)(?=^  [a-z0-9_-]+:\n|\Z)", yml, re.MULTILINE | re.DOTALL
)
check("ci.yml has an `a11y` job block", a11y_block is not None)
if a11y_block:
    abody = a11y_block.group(1)
    check(
        "the axe job caches ~/.cache/ms-playwright",
        "~/.cache/ms-playwright" in abody and "actions/cache@" in abody,
    )
    check(
        "the axe job strips Microsoft's third-party apt repo before apt-get",
        "/etc/apt/sources.list.d/microsoft*.list" in abody,
    )
    check(
        "the axe job installs OS deps only on a Playwright cache hit",
        "playwright install-deps chromium" in abody,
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
