#!/usr/bin/env python3
"""Decide whether a pull request's CI result counts as "CI ran and passed".

WHY THIS EXISTS
---------------
The repo has exactly ONE required status check, `CI gate`. It is a single
check that the owner marks required, so that a pull request cannot show
as "clean" when its CI never ran.

That matters because of a real failure mode: `ci.yml` has
`paths-ignore` for `**/*.md` and `.hermes/**`, so a DOCS-ONLY pull
request produces NO `CI` workflow run at all. GitHub reports a missing
required check as a PR that is still waiting -- but it does not
distinguish "waiting for CI" from "CI will never run". A PR whose CI was
never scheduled looks exactly like a PR whose CI is still going, and a
reviewer who reads the branch protection screen can conclude the PR is
green when no CI has run at all.

Worse: a required check that has no corresponding run is a check that
GitHub reports as "Expected -- Waiting for status to be reported". If
anything in the repo ever reports a check run by that name without
doing the work, the gate is satisfied by an empty shell.

SO: ONE GATE, ONE RULE
-----------------------
The gate passes if EITHER:

  1. Every CI job in the pull request's latest `CI` run PASSED
     (`needs.*.result == 'success'`), OR

  2. The pull request touches NOTHING that CI builds -- so CI was
     correctly skipped and there is nothing to wait for.

The gate deliberately does NOT require the individual jobs
(`Lint + typecheck`, `Tests (vitest + postgis)`, ...). A docs-only pull
request SKIPS those jobs: GitHub reports a skipped job as SUCCESS, but
the job never ran. Making the individual jobs required would make a
docs-only PR wait forever for a check that will never be reported, which
is exactly the trap this gate is meant to avoid.

THE TWO RULES ARE NOT SYMMETRIC, AND THAT IS DELIBERATE
--------------------------------------------------------
Rule 1 says "CI ran and everything passed". Rule 2 says "CI correctly
did not need to run".

Rule 2 must be narrow. If it were "the PR touched no code", then a PR
that breaks the build by touching one line of TypeScript would still be
gated by rule 1 -- good -- but a PR that touches a `.md` file AND a
source file must NOT get rule 2, because CI DID run for it and rule 1
applies. Rule 2 applies only when the pull request touches nothing that
any CI job would build or test.

WHAT COUNTS AS "CI BUILDS"
--------------------------
The paths that make CI do real work, taken from `ci.yml` itself:

    apps/api/**        the API image and the API's typecheck/tests
    apps/web/**        the web image and the web's typecheck/build
    packages/db/**     the database package: typecheck, migrations, seed
    packages/ui/**     the shared UI package
    packages/sourcing/**  the sourcing package
    scripts/**         every script CI runs, including the gates
    db/**              migrations and schema
    pnpm-lock.yaml     the dependency tree
    pnpm-workspace.yaml    the workspace definition
    package.json       the root manifest: engines, scripts, deps
    .github/workflows/**   the workflows themselves

Everything else -- markdown, `docs/`, `.hermes/` -- is NOT built by CI.
A pull request touching only those files correctly skips the pipeline,
and rule 2 lets it through.

EXIT CODES
----------
    0  the gate passes
    1  the gate fails
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time

# Paths that CI builds, tests, or gates on. A pull request touching
# only files OUTSIDE these is a docs-only pull request: CI correctly
# skipped it, and there is nothing to wait for.
#
# Kept in sync with ci.yml by scripts/test-ci-gate-paths.sh.
CI_BUILT_PATHS = (
    "apps/api/",
    "apps/web/",
    "packages/db/",
    "packages/ui/",
    "packages/sourcing/",
    "scripts/",
    "db/",
    ".github/workflows/",
)

# Single files that CI reads. A change to any of these can change what
# CI builds even when no directory changed.
CI_BUILT_FILES = (
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "package.json",
    "tsconfig.json",
    "vitest.config.ts",
    "playwright.config.ts",
    "Dockerfile",
    "apps/api/Dockerfile",
    "apps/web/Dockerfile",
)


def touches_ci_built(files: list[str]) -> tuple[bool, list[str]]:
    """Return (touches, matched_paths) for the given changed files."""
    matched: list[str] = []
    for name in files:
        if name in CI_BUILT_FILES:
            matched.append(name)
            continue
        for prefix in CI_BUILT_PATHS:
            # `prefix` ends with '/', so `apps/api/src/auth.ts` matches
            # directly. A bare directory (`apps/api`, with no trailing
            # slash) must match too, so the comparison also tries the
            # prefix without its trailing slash.
            if name.startswith(prefix) or name == prefix.rstrip("/"):
                matched.append(name)
                break
    return bool(matched), matched


def gh(*args: str) -> str:
    """Run `gh` and return stdout. Raises on failure."""
    result = subprocess.run(
        ["gh", *args], capture_output=True, text=True, check=False
    )
    if result.returncode != 0:
        raise RuntimeError(
            f"gh {' '.join(args)} failed ({result.returncode}): {result.stderr.strip()}"
        )
    return result.stdout


def check_run_for_pr(pr_number: int) -> dict | None:
    """Return the latest `CI gate` check run on the PR's head, or None.

    NOTE: the gate's own check run is this job. When the gate runs, its
    check run does not exist yet, so this normally returns None. It is
    kept for the case where a RE-RUN of the gate (or a second gate
    workflow) is evaluated.
    """
    try:
        raw = gh(
            "pr", "view", str(pr_number),
            "--json", "headRefOid,statusCheckRollup",
        )
    except RuntimeError as exc:
        print(f"ERROR: {exc}")
        return None

    data = json.loads(raw)
    rollup = data.get("statusCheckRollup") or []
    for entry in rollup:
        # `gh pr view --json statusCheckRollup` gives a list of check
        # runs (and/or statuses). We want the one named "CI gate".
        if entry.get("name") != "CI gate":
            continue
        # A completed check run carries `__typename: CheckRun` and a
        # `conclusion`. A status carries `state`.
        if "conclusion" in entry:
            return {
                "kind": "check_run",
                "conclusion": entry.get("conclusion"),
                "status": entry.get("status"),
                "headRefOid": data.get("headRefOid"),
                "detailsUrl": entry.get("detailsUrl"),
            }
        return {
            "kind": "status",
            "conclusion": entry.get("state"),
            "status": entry.get("status"),
            "headRefOid": data.get("headRefOid"),
            "detailsUrl": entry.get("detailsUrl"),
        }
    return None


def head_sha_of(pr_number: int) -> str:
    try:
        raw = gh("pr", "view", str(pr_number), "--json", "headRefOid")
        return json.loads(raw).get("headRefOid", "")
    except RuntimeError:
        return ""


def ci_run_for_head(head_sha: str) -> dict | None:
    """The `CI` workflow run for this exact head SHA, or None.

    Matched on the SHA, not the branch: a branch can have several runs
    (one per push), and only the run for the PR's CURRENT head counts.
    A run for an earlier commit on the same branch is not the PR's CI.
    """
    if not head_sha:
        return None
    try:
        raw = gh(
            "run", "list", "--workflow", "CI",
            "--json", "databaseId,headSha,conclusion,status,name,event,createdAt",
            "--limit", "60",
        )
    except RuntimeError as exc:
        print(f"ERROR: {exc}")
        return None

    runs = json.loads(raw or "[]")
    matching = [r for r in runs if r.get("headSha") == head_sha]
    if not matching:
        return None
    # The newest matching run.
    matching.sort(key=lambda r: r.get("createdAt", ""), reverse=True)
    return matching[0]


def jobs_of(run_id: int) -> list[dict]:
    """The jobs of a workflow run."""
    try:
        raw = gh("run", "view", str(run_id), "--json", "jobs")
    except RuntimeError as exc:
        print(f"ERROR: {exc}")
        return []
    try:
        return json.loads(raw).get("jobs", [])
    except json.JSONDecodeError:
        return []


def wait_for_ci_to_finish(head_sha: str, deadline_seconds: int = 600) -> dict | None:
    """The CI run for this head SHA, WAITING for it to finish if needed.

    WHY THIS WAITS
    --------------
    The gate and `ci.yml` start at the same time, on the same event.
    Without this wait, the gate routinely reads a CI run whose jobs are
    still `in_progress` -- their `conclusion` is null -- and would call
    that a FAILURE. That is a false failure: the PR is not broken, the
    gate simply looked too early. A required check that reports red for
    a PR whose CI then goes green trains the owner to distrust the gate,
    which is worse than having no gate.

    So the gate waits for the CI run to reach a terminal state, and then
    judges it. It does not guess, and it does not skip the wait.

    The wait is BOUNDED. A CI run that is still going when the deadline
    passes is reported as a failure with the reason stated plainly --
    "CI was still running" -- because a check that never concludes is
    exactly the "waiting forever" state this gate exists to prevent.

    The deadline must be shorter than the workflow job's own
    `timeout-minutes`, so the gate concludes before the runner is
    killed. `ci-gate.yml` gives the job 10 minutes; the default wait
    here is 600s, and the workflow passes an explicit smaller value so
    the gate always reports its verdict.
    """
    run = ci_run_for_head(head_sha)
    if run is None:
        return None

    deadline = time.monotonic() + deadline_seconds
    # The first sighting, so the report can say what it waited for.
    announced = False

    while True:
        status = run.get("status")
        if status != "in_progress" and status != "queued" and status != "waiting" \
                and status != "requested" and status != "pending":
            return run

        if not announced:
            print()
            print(f"    CI run {run.get('databaseId')} is still {status}.")
            print("    Waiting for it to finish before judging it.")
            print("    (A CI run that is still going is not a failing CI.)")
            announced = True

        if time.monotonic() >= deadline:
            return run

        time.sleep(20)
        refreshed = ci_run_for_head(head_sha)
        if refreshed is None:
            # The run disappeared from the list (rare). Keep what we have.
            return run
        run = refreshed


def _branch(pr_number: int) -> str:
    try:
        raw = gh("pr", "view", str(pr_number), "--json", "headRefName")
        return json.loads(raw).get("headRefName", "")
    except RuntimeError:
        return ""


def changed_files(pr_number: int) -> list[str]:
    """The files the PR changed, via the GitHub API."""
    try:
        raw = gh(
            "api", "--paginate",
            f"repos/{{owner}}/{{repo}}/pulls/{pr_number}/files?per_page=100",
        )
    except RuntimeError as exc:
        print(f"ERROR: {exc}")
        return []
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        return []
    if not isinstance(payload, list):
        return []
    return [entry.get("filename", "") for entry in payload]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pr_number", type=int, help="the pull request number")
    parser.add_argument(
        "--event",
        default=os.environ.get("GITHUB_EVENT_NAME", ""),
        help="the workflow's event name (used only for the report)",
    )
    parser.add_argument(
        "--wait-seconds",
        type=int,
        default=int(os.environ.get("CI_GATE_WAIT_SECONDS", "480")),
        help=(
            "how long to wait for the CI run to finish before judging it. "
            "Must be shorter than the workflow job's timeout-minutes, so "
            "the gate concludes before the runner is killed."
        ),
    )
    args = parser.parse_args()

    pr_number = args.pr_number

    print(f"=== CI gate for PR #{pr_number} ===")
    print(f"    event: {args.event or '(unset)'}")

    files = changed_files(pr_number)
    if not files:
        print("ERROR: could not read the pull request's changed files.")
        print("       The gate cannot decide 'CI correctly did not run'")
        print("       without knowing what the PR touched, so it FAILS.")
        return 1

    touches, matched = touches_ci_built(files)
    print(f"    changed files: {len(files)}")
    print(f"    touches something CI builds: {touches}")
    if matched:
        for name in matched[:10]:
            print(f"       - {name}")
        if len(matched) > 10:
            print(f"       ... and {len(matched) - 10} more")

    # ── RULE 2: the PR touches nothing CI builds ─────────────────────
    # CI was correctly skipped. There is nothing to wait for.
    if not touches:
        print()
        print("PASS (rule 2): the pull request touches nothing CI builds,")
        print("     so CI correctly skipped it and there is nothing to wait for.")
        print("     The individual CI jobs were not required and are not waited on.")
        return 0

    # ── RULE 1: CI ran, and every job in it passed ───────────────────
    print()
    print("The PR touches code CI builds, so CI must have run and passed.")

    head_sha = head_sha_of(pr_number)
    print(f"    head sha: {head_sha or '(unknown)'}")

    run = wait_for_ci_to_finish(head_sha, deadline_seconds=args.wait_seconds)
    if run is None:
        print()
        print("FAIL: there is NO `CI` workflow run for this pull request's head commit.")
        print("      The PR touches code CI builds, so a CI result is required.")
        print("      If CI is still starting, wait for it. If CI never started,")
        print("      the workflow did not trigger for this PR -- that is a bug,")
        print("      not a green PR.")
        return 1

    run_id = run.get("databaseId")
    print(f"    CI run: {run_id}  status={run.get('status')} conclusion={run.get('conclusion')}")

    # The wait is bounded. If the run is still going, the gate must still
    # conclude -- a required check that never concludes is the "waiting
    # forever" state this gate exists to prevent.
    if run.get("status") in ("in_progress", "queued", "waiting", "requested", "pending"):
        print()
        print(f"FAIL: CI run {run_id} was STILL RUNNING when the gate's wait expired.")
        print("      The PR touches code CI builds, so every CI job must pass.")
        print("      The gate waited for the CI run and it had not finished.")
        print("      This is reported as a failure rather than left pending on")
        print("      purpose: a required check that never concludes is the very")
        print("      state this gate exists to prevent.")
        return 1

    jobs = jobs_of(run_id)
    if not jobs:
        print()
        print(f"FAIL: CI run {run_id} reports NO JOBS.")
        print("      A run with no jobs is the signature of an INVALID workflow:")
        print("      GitHub rejects a workflow whose value carries a `${{ }}`")
        print("      expression and is over 21,000 characters, and the run is")
        print("      created with zero jobs. That is not a passing CI.")
        return 1

    print("    jobs:")
    failed = []
    for job in jobs:
        conclusion = job.get("conclusion")
        name = job.get("name", "")
        print(f"       {conclusion or job.get('status'):9s} {name}")
        # A job that did not succeed. `skipped` is NOT a failure: the
        # Deploy job is skipped on every pull request by design, and
        # GitHub reports a skipped job as SUCCESS anyway.
        if conclusion not in ("success", "skipped", "neutral"):
            failed.append(f"{name} ({conclusion or job.get('status')})")

    if failed:
        print()
        print(f"FAIL: {len(failed)} job(s) in CI run {run_id} did not pass:")
        for name in failed:
            print(f"        {name}")
        print("      The PR touches code CI builds, so every CI job must pass.")
        return 1

    print()
    print(f"PASS (rule 1): every job in CI run {run_id} passed.")
    print("     The PR touches code CI builds, and CI ran on this exact head commit")
    print("     with no failures.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
