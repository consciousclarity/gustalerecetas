#!/usr/bin/env python3
"""Decide whether a pull request's CI result counts as "CI ran and passed".

WHY THIS EXISTS
---------------
The repo has exactly ONE required status check, `CI gate`. It is a single
check that the owner marks required, so that a pull request cannot show
as "clean" when its CI never ran.

That matters because of a real failure mode: a DOCS-ONLY pull request
has nothing to build, so the heavy jobs are skipped. GitHub reports a
missing required check as a PR that is still waiting -- but it does not
distinguish "waiting for CI" from "CI will never run". A PR whose CI was
never scheduled looks exactly like a PR whose CI is still going, and a
reviewer who reads the branch protection screen can conclude the PR is
green when no CI has run at all.

Worse: a required check that has no corresponding run is a check that
GitHub reports as "Expected -- Waiting for status to be reported". If
anything in the repo ever reports a check run by that name without
doing the work, the gate is satisfied by an empty shell.

SO: ONE GATE, THREE RULES
-------------------------
The gate passes if ANY of:

  1. Every CI job that RAN on the pull request's head commit PASSED,
     and no work job was SKIPPED; OR

  2. The pull request touches NOTHING that CI builds -- so CI was
     correctly skipped and there is nothing to wait for; OR

  3. The pull request is a DRAFT -- so it is WIP, it cannot be merged,
     and the work jobs are deliberately not run on it (HORIZON 0, cut
     D). When it is marked ready for review, CI runs on the final
     commit and rule 1 judges that run.

Rule 3 was added by HORIZON 0 (cut D). The draft gate in `ci.yml`
means a draft pull request has no lint and no test job, so rules 1
and 2 alone would fail every draft -- which would make the draft
gate unusable and push authors back into running full CI on every
commit. Rule 3 is safe because a draft cannot be merged.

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
    packages/mcp/**     the read-only MCP server: typecheck and tests
    scripts/**         every script CI runs, including the gates
    db/**              migrations and schema
    pnpm-lock.yaml     the dependency tree
    pnpm-workspace.yaml    the workspace definition
    package.json       the root manifest: engines, scripts, deps
    .github/workflows/**   the workflows themselves

Everything else -- markdown, `docs/`, `.hermes/` -- is NOT built by CI.
A pull request touching only those files correctly skips the pipeline,
and rule 2 lets it through.

NO POLLING
----------
This gate used to be a SEPARATE workflow that polled the Actions API for
up to eight minutes, waiting for the CI run to finish. That was the wrong
shape:

  * PR CI routinely takes seven to nine minutes, so the wait expired
    DURING a normal run and the gate reported a FAILURE for a PR whose
    CI then went green. A required check that reports red for a healthy
    PR trains the owner to distrust it, which is worse than no gate.
  * Every one of those waits billed CI minutes.
  * It could only ever be as good as its deadline.

The gate is now the LAST JOB inside `ci.yml`. GitHub guarantees a job
starts only after every job it `needs` has finished, so by the time this
runs, every other job in the run has a terminal conclusion. There is
nothing to wait for, so there is nothing to poll: the gate reads the
finished run ONCE.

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

# Paths that CI builds, tests, or gates on. A pull request touching
# only files OUTSIDE these is a docs-only pull request: CI correctly
# skipped it, and there is nothing to wait for.
#
# Kept in sync with ci.yml by scripts/test-ci-gate-paths.py.
CI_BUILT_PATHS = (
    "apps/api/",
    "apps/web/",
    "packages/db/",
    "packages/ui/",
    "packages/sourcing/",
    "packages/mcp/",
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

# The jobs of `ci.yml` that do the real work. The gate judges THESE.
#
# `changes` is not in the list: it is the job that DECIDES whether the
# others should run, so it always runs and it always succeeds. The gate
# is not in the list either -- it is this job.
#
# `deploy` is not in the list: it only runs on a push to main, and by
# the time it runs the gate has already concluded.
CI_WORK_JOBS = (
    "Lint + typecheck",
    "Tests (vitest + postgis)",
)

# ── HORIZON 0: the jobs that do NOT run on a pull request ──
#
# Cuts A, B and E moved three jobs off the pull request and onto the
# push to main:
#
#   "Accessibility gate (axe)"   cut A -- it builds the whole site and
#                                scans it with a browser. 149.8 min.
#   "Docker build (gustale-api)" cut E -- the deploy pulls this image
#                                by SHA from the registry, so the PUSH
#                                must build it. 125.9 min.
#   "Docker build (gustale-web-*)" cut B -- the deploy builds the web
#                                image on the VPS itself, so the CI web
#                                build was a duplicate preview.
#                                182.0 min.
#
# They are still judged on a PUSH (the merge gate), but on a PULL
# REQUEST their absence is CORRECT and must not fail the gate.
#
# This is the SAME reasoning rule 2 already uses: a job that was
# correctly skipped is not a failure. The difference is that rule 2
# covers "the whole pipeline was skipped because the PR touched
# nothing"; this covers "these THREE jobs are skipped on every PR by
# design".
#
# The list is EXACT job names and EXACT prefixes. A job whose name
# merely CONTAINS one of these strings is not excused.
CI_PUSH_ONLY_JOBS = (
    "Accessibility gate (axe)",
    "Docker build (gustale-api)",
)

CI_PUSH_ONLY_JOB_PREFIXES = (
    "Docker build (gustale-web-",
)

# Job names that are matched by PREFIX rather than exactly.
#
# ── HORIZON 0, CUT B: this list is now EMPTY ──
#
# It used to hold the web build matrix prefix:
#
#     "Docker build (gustale-web-"
#
# The web build is a matrix job: `name: Docker build
# (gustale-web-${{ matrix.image }})`. GitHub RENDERS the matrix value,
# so the job on the wire is called `Docker build (gustale-web-geo)` --
# and adding a second domain would add a second job name. Matching the
# prefix means the gate judges every web variant without having to be
# edited when the matrix grows.
#
# Cut B moved the web build off the pull request entirely (it runs on
# the push to main), so the prefix no longer needs to be matched here
# at all -- there is no web job in a pull request's run to match.
# The prefix matcher MOVED to CI_PUSH_ONLY_JOB_PREFIXES, where an
# absent web job is correct but a FAILING one is still a failure.
#
# The list is kept (rather than deleted) so the shape of the gate stays
# obvious: if a future job needs prefix matching on a pull request, it
# goes here; if it is a push-only job, it goes in the other list.
CI_WORK_JOB_PREFIXES: tuple[str, ...] = ()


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


def head_sha_of(pr_number: int) -> str:
    try:
        raw = gh("pr", "view", str(pr_number), "--json", "headRefOid")
        return json.loads(raw).get("headRefOid", "")
    except RuntimeError:
        return ""


def is_draft(pr_number: int) -> bool | None:
    """Whether the pull request is a DRAFT, or None if it cannot be read.

    ── HORIZON 0, CUT D ──
    A draft pull request is WIP by definition: the author has said so.
    Cut D's draft gate means the work jobs (lint, tests) do not run on
    a draft, so there is no CI result to judge -- and that is CORRECT,
    not a hole.

    A draft pull request also cannot be merged: GitHub's own merge
    button is disabled for it. So a failing (or absent) gate on a
    draft blocks nothing that was ever mergeable.

    `None` means "could not tell". That is NOT the same as "is a
    draft": the gate must not excuse a pull request it could not
    read, because that would turn an API failure into a free pass.
    """
    try:
        raw = gh("pr", "view", str(pr_number), "--json", "isDraft")
    except RuntimeError:
        return None
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        return None
    value = payload.get("isDraft")
    return value if isinstance(value, bool) else None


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


def judge_jobs(jobs: list[dict]) -> list[str]:
    """The work jobs that did not pass. An empty list means the run passed.

    A PURE function of the run's job list, so it can be tested without
    GitHub. `scripts/test-ci-gate-paths.py` calls it with fabricated job
    lists to prove that a FAILED job, a SKIPPED job, a CANCELLED job
    and an ABSENT job each fail the gate -- and that a failed DEPLOY
    job does not, because the deploy job is skipped on every pull
    request and is not one of the jobs the gate judges.

    ── HORIZON 0 ──
    The three jobs in CI_PUSH_ONLY_JOBS / CI_PUSH_ONLY_JOB_PREFIXES do
    not run on a pull request at all: they run on the push to main,
    which is the merge gate. Their ABSENCE from a pull request's run
    is correct, so it is not a failure.

    But their PRESENCE is still judged: if such a job DID run on a
    pull request (because the workflow was edited to bring it back)
    and it FAILED, the gate must still fail. A job that is excused
    from being absent is NOT excused from failing.
    """
    by_name: dict[str, dict] = {job.get("name", ""): job for job in jobs}

    failed: list[str] = []
    for name in CI_WORK_JOBS:
        job = by_name.get(name)
        if job is None:
            # The job is not in the run at all. For a code PR that is a
            # hole in the pipeline, not a pass.
            failed.append(f"{name} (absent from the run)")
            continue
        conclusion = job.get("conclusion")
        # A work job that was SKIPPED on a code PR did NOT pass -- it did
        # not run at all. `skipped` is GitHub's own word for that, and a
        # required check that accepts "this did not run" as a pass is the
        # empty shell this gate exists to prevent.
        #
        # The deploy job is skipped on every pull request by design and is
        # not in CI_WORK_JOBS, so it does not trip this.
        if conclusion not in ("success", "neutral"):
            failed.append(f"{name} ({conclusion or job.get('status')})")

    # ── HORIZON 0: the push-only jobs ────────────────────────────────
    #
    # These three jobs do not run on a pull request, so a pull
    # request's run does not contain them -- or contains them with the
    # conclusion `skipped`.
    #
    # BOTH shapes are correct and neither is a failure:
    #
    #   * ABSENT: GitHub did not list the job at all. This happens
    #     when the job's own `if:` never matched, so the runner never
    #     created it.
    #   * SKIPPED: GitHub listed the job and marked it `skipped`. This
    #     is what GitHub reports for a job whose `if:` was false at
    #     run time.
    #
    # (The first GitHub Actions run of this pipeline reported them
    # SKIPPED, which is how this distinction was found -- the gate
    # failed a pull request whose cuts were working exactly as
    # designed.)
    #
    # A push-only job that FAILED or was CANCELLED is still a failure:
    # it ran, and it did not pass.
    for name in CI_PUSH_ONLY_JOBS:
        job = by_name.get(name)
        if job is None:
            # Correctly absent: this job does not run on a pull request.
            continue
        conclusion = job.get("conclusion")
        if conclusion == "skipped":
            # Correctly skipped: the job's own condition excluded it.
            continue
        if conclusion not in ("success", "neutral"):
            failed.append(f"{name} ({conclusion or job.get('status')})")

    # The prefix-matched jobs (the web build matrix).
    for prefix in CI_WORK_JOB_PREFIXES:
        matching = [n for n in by_name if n.startswith(prefix)]
        if not matching:
            failed.append(f"{prefix}...) (absent from the run)")
            continue
        for name in matching:
            conclusion = by_name[name].get("conclusion")
            if conclusion not in ("success", "neutral"):
                failed.append(f"{name} ({conclusion or by_name[name].get('status')})")

    # ── HORIZON 0: the push-only PREFIX jobs (the web build matrix) ──
    #
    # The web build does not run on a pull request either, so it is
    # absent or skipped there -- both correct. If it IS present and
    # it FAILED, that is still a failure.
    for prefix in CI_PUSH_ONLY_JOB_PREFIXES:
        for name in [n for n in by_name if n.startswith(prefix)]:
            conclusion = by_name[name].get("conclusion")
            if conclusion == "skipped":
                # Correctly skipped on a pull request.
                continue
            if conclusion not in ("success", "neutral"):
                failed.append(f"{name} ({conclusion or by_name[name].get('status')})")

    return failed


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pr_number", type=int, help="the pull request number")
    parser.add_argument(
        "--event",
        default=os.environ.get("GITHUB_EVENT_NAME", ""),
        help="the workflow's event name (used only for the report)",
    )
    args = parser.parse_args()

    pr_number = args.pr_number

    print(f"=== CI gate for PR #{pr_number} ===")
    print(f"    event: {args.event or '(unset)'}")

    # The gate judges a PULL REQUEST. It reads the PR's changed files
    # and the PR's head commit. A push has neither: the PR number is
    # 0, and asking GitHub for pull request #0 is a 404 that this
    # script would turn into a FAILURE -- which is exactly what
    # happened on every merge to main.
    #
    # The workflow now excludes the gate from pushes, so this branch
    # is a GUARD: if the job is ever wired to run on a push again, it
    # says WHY it is refusing instead of reporting a misleading
    # "could not read the changed files" error.
    if pr_number <= 0:
        print()
        print("REFUSING: this gate judges a PULL REQUEST, and there is none.")
        print(f"  event: {args.event or '(unset)'}")
        print("  A push to main has no pull request: the PR number is 0.")
        print("  The gate must not run on a push -- the pipeline's own job")
        print("  results, and the deploy job, are the verdict there.")
        return 2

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

    # ── RULE 3: the pull request is a DRAFT ───────────────────────────
    #
    # HORIZON 0, CUT D. A draft pull request is WIP by definition, and
    # the draft gate means the work jobs (lint, tests) do not run on
    # it, so there is no CI result to judge.
    #
    # That is not a hole, for two reasons:
    #
    #   1. A draft cannot be merged. GitHub's merge button is disabled
    #      for it, and the branch protection rule counts it as
    #      unmergeable. So a failing gate on a draft blocks nothing
    #      that was ever mergeable.
    #   2. When the author marks the draft ready, the `ready_for_review`
    #      event fires, the work jobs run on the final commit, and this
    #      gate judges THAT run. The draft's verdict is irrelevant by
    #      the time the PR is mergeable.
    #
    # If the draft state cannot be READ, this rule does NOT apply: an
    # unreadable pull request must not become a free pass.
    draft = is_draft(pr_number)
    if draft is True:
        print()
        print("PASS (rule 3): the pull request is a DRAFT.")
        print("     A draft is WIP: it cannot be merged, and the work jobs")
        print("     are deliberately not run on it (cut D). When it is marked")
        print("     ready for review, CI runs on the final commit and this")
        print("     gate judges that run.")
        return 0

    # ── RULE 1: CI ran, and every job in it passed ───────────────────
    print()
    print("The PR touches code CI builds, so CI must have run and passed.")

    head_sha = head_sha_of(pr_number)
    print(f"    head sha: {head_sha or '(unknown)'}")

    run = ci_run_for_head(head_sha)
    if run is None:
        print()
        print("FAIL: there is NO `CI` workflow run for this pull request's head commit.")
        print("      The PR touches code CI builds, so a CI result is required.")
        print("      If CI never started, the workflow did not trigger for this PR")
        print("      -- that is a bug, not a green PR.")
        return 1

    run_id = run.get("databaseId")
    print(f"    CI run: {run_id}  status={run.get('status')} conclusion={run.get('conclusion')}")

    if not isinstance(run_id, int):
        # `databaseId` is always an integer in the API's response. If it
        # is not, the payload is not what we think it is, and guessing a
        # run id would judge the WRONG run.
        print()
        print("FAIL: the CI run has no database id, so its jobs cannot be read.")
        print("      Refusing to judge a run I cannot identify.")
        return 1

    # The gate is a JOB of this run, and GitHub does not start a job
    # until every job it `needs` has concluded. So by the time this
    # runs, every work job has a terminal conclusion -- there is
    # nothing to wait for, and nothing is polled.
    #
    # The run's own status being "in_progress" here is EXPECTED: the
    # gate job itself is still running, and that is what keeps the run
    # in_progress. What matters is the CONCLUSION of the jobs.
    #
    # A run that has not STARTED is a different thing entirely: the gate
    # cannot be running inside a run that has not started, so that means
    # something is wrong with the workflow.
    if run.get("status") in ("queued", "waiting", "requested", "pending"):
        print()
        print(f"FAIL: CI run {run_id} has not started (status={run.get('status')}).")
        print("      The gate is a job OF that run, so it cannot be running")
        print("      while the run is still queued. Something is wrong with")
        print("      the workflow, and the gate will not judge a run whose")
        print("      jobs it cannot see.")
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
    by_name: dict[str, dict] = {}
    for job in jobs:
        conclusion = job.get("conclusion")
        status = job.get("status")
        name = job.get("name", "")
        by_name[name] = job
        print(f"       {(conclusion or status or '?'):9s} {name}")

    failed = judge_jobs(jobs)

    if failed:
        print()
        print(f"FAIL: {len(failed)} job(s) in CI run {run_id} did not pass:")
        for name in failed:
            print(f"        {name}")
        print("      The PR touches code CI builds, so every CI job must run")
        print("      and pass. A job that was SKIPPED did not pass -- it did")
        print("      not run at all.")
        return 1

    print()
    print(f"PASS (rule 1): every job in CI run {run_id} ran and passed.")
    print("     The PR touches code CI builds, and CI ran on this exact head commit")
    print("     with no failures and no skipped work job.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
