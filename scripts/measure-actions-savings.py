#!/usr/bin/env python3
"""Measure the proposed Actions savings, from real run/job records.

CUT 1 -- superseded runs on the same PR branch.
A PR branch can be pushed several times in a day. `ci.yml` sets
`cancel-in-progress: true`, but that only cancels a run that is STILL
RUNNING when the next push arrives. A run that already FINISHED is
never cancelled; its minutes are spent and its result is then
superseded by the later run.

This counts, for each branch, the CI runs that were followed by another
CI run on the same branch -- and how many minutes they cost.

CUT 2 -- Docker builds for PRs that changed no `apps/` or `packages/`
path.
Both Dockerfiles take the whole repo as build context, so a PR that
touches no application code produces a byte-identical image. This
counts the Docker build minutes spent on such PRs.

The run -> pull-request mapping uses the head BRANCH, resolved
against the repository's open and recently-closed pull requests.
The `/actions/runs/<id>/pull_requests` endpoint answers 404 for an
App installation token, so the branch is the mapping key.

Usage:
    python3 scripts/measure-actions-savings.py [--days 7] [--end 2026-11-28T00:00:00Z]
"""

from __future__ import annotations

import argparse
import collections
import datetime
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "hermes"))
import gh_app_auth as G  # noqa: E402

API = "https://api.github.com"
REPO = "consciousclarity/gustalerecetas"

# The paths whose change can alter an image. A PR touching none of
# these produces the same image as its base.
IMAGE_INPUT_PREFIXES = (
    "apps/",
    "packages/",
    "db/",
    "package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "tsconfig",
    "Dockerfile",
)

# The installation token, minted once and reused for every call.
_TOKEN: str | None = None


def api(path: str):
    # Mint the token ONCE. Minting per call makes the measurement take
    # tens of minutes instead of tens of seconds.
    global _TOKEN
    if _TOKEN is None:
        _TOKEN = G.installation_token(repos=["gustalerecetas"])
    out = subprocess.run(
        [
            "curl", "-sS",
            "-H", "Authorization: Bearer " + _TOKEN,
            "-H", "Accept: application/vnd.github+json",
            "-H", "X-GitHub-Api-Version: 2022-11-28",
            f"{API}{path}",
        ],
        capture_output=True, text=True, check=True,
    )
    try:
        return json.loads(out.stdout)
    except json.JSONDecodeError:
        return {}


def parse_ts(value: str | None) -> datetime.datetime | None:
    if not value:
        return None
    return datetime.datetime.fromisoformat(value.replace("Z", "+00:00"))


def job_minutes(job: dict) -> float:
    started = parse_ts(job.get("started_at"))
    completed = parse_ts(job.get("completed_at"))
    if not started or not completed:
        return 0.0
    return max(0.0, (completed - started).total_seconds()) / 60.0


def touches_image_inputs(files: list[str]) -> bool:
    for name in files:
        for prefix in IMAGE_INPUT_PREFIXES:
            if name == prefix.rstrip("/") or name.startswith(prefix):
                return True
    return False


def branch_pr_map() -> dict[str, int]:
    """head branch -> pull request number, for open and recent PRs.

    The `/actions/runs/<id>/pull_requests` endpoint answers 404 for an
    App installation token, so the branch name is the mapping key.
    """
    mapping: dict[str, int] = {}
    for state in ("open", "closed"):
        payload = api(f"/repos/{REPO}/pulls?state={state}&per_page=100&sort=updated&direction=desc")
        if not isinstance(payload, list):
            continue
        for pr in payload:
            branch = (pr.get("head") or {}).get("ref")
            number = pr.get("number")
            if branch and number:
                mapping.setdefault(branch, number)
    return mapping


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--end", default="2026-11-28T00:00:00Z")
    args = parser.parse_args()

    end = parse_ts(args.end)
    start = end - datetime.timedelta(days=args.days)
    start_s = start.strftime("%Y-%m-%dT%H:%M:%SZ")
    end_s = end.strftime("%Y-%m-%dT%H:%M:%SZ")

    runs: list[dict] = []
    page = 1
    while True:
        payload = api(
            f"/repos/{REPO}/actions/runs?per_page=100&page={page}&created={start_s}..{end_s}"
        )
        batch = payload.get("workflow_runs", [])
        runs.extend(batch)
        if len(batch) < 100 or len(runs) >= payload.get("total_count", 0):
            break
        page += 1
        if page > 20:
            break

    print(f"WINDOW {start_s} -> {end_s}")
    print(f"runs: {len(runs)}")

    branch_to_pr = branch_pr_map()
    print(f"branches mapped to a pull request: {len(branch_to_pr)}")

    # ── CUT 1: superseded runs on the same branch ───────────────────
    by_branch = collections.defaultdict(list)
    for run in runs:
        if run.get("name") == "CI" and run.get("event") == "pull_request":
            by_branch[run.get("head_branch")].append(run)

    superseded_minutes = 0.0
    superseded_runs = 0
    for branch, branch_runs in by_branch.items():
        if len(branch_runs) < 2:
            continue
        branch_runs.sort(key=lambda r: r.get("created_at", ""))
        # Every run except the LAST on that branch was superseded.
        for run in branch_runs[:-1]:
            jobs = api(f"/repos/{REPO}/actions/runs/{run['id']}/jobs?per_page=100").get("jobs", [])
            minutes = sum(job_minutes(j) for j in jobs)
            if minutes <= 0:
                continue
            superseded_minutes += minutes
            superseded_runs += 1

    print()
    print("=== CUT 1: CI runs superseded by a later push on the same branch ===")
    multi = [b for b, v in by_branch.items() if len(v) > 1]
    print(f"  branches with more than one PR CI run: {len(multi)}")
    print(f"  superseded runs: {superseded_runs}")
    print(f"  minutes spent on them: {superseded_minutes:.1f}")

    # ── CUT 2: Docker builds for PRs that changed no image input ────
    pr_files_cache: dict[int, list[str]] = {}
    docker_minutes = 0.0
    docker_runs_skippable = 0
    docker_runs_total = 0
    docker_runs_unmapped = 0
    docker_runs_touching = 0

    for run in runs:
        if run.get("name") != "CI" or run.get("event") != "pull_request":
            continue
        jobs = api(f"/repos/{REPO}/actions/runs/{run['id']}/jobs?per_page=100").get("jobs", [])
        docker_jobs = [j for j in jobs if (j.get("name") or "").startswith("Docker build")]
        if not docker_jobs:
            continue
        docker_runs_total += 1
        minutes = sum(job_minutes(j) for j in docker_jobs)
        if minutes <= 0:
            continue

        pr_number = branch_to_pr.get(run.get("head_branch"))
        if pr_number is None:
            docker_runs_unmapped += 1
            continue
        if pr_number not in pr_files_cache:
            files = api(f"/repos/{REPO}/pulls/{pr_number}/files?per_page=100")
            pr_files_cache[pr_number] = [
                f.get("filename", "") for f in files if isinstance(f, dict)
            ]
        if touches_image_inputs(pr_files_cache[pr_number]):
            docker_runs_touching += 1
        else:
            docker_minutes += minutes
            docker_runs_skippable += 1

    print()
    print("=== CUT 2: Docker builds for PRs that changed no apps/ or packages/ path ===")
    print(f"  PR CI runs with Docker build jobs: {docker_runs_total}")
    print(f"  unmapped to a pull request:        {docker_runs_unmapped}")
    print(f"  touched an image input:             {docker_runs_touching}")
    print(f"  skippable:                          {docker_runs_skippable}")
    print(f"  minutes spent on them:              {docker_minutes:.1f}")

    # ── CUT 3: the runner allocated to a skipped deploy ─────────────
    deploy_minutes = 0.0
    deploy_runs = 0
    deploy_skipped = 0
    for run in runs:
        if run.get("name") != "CI" or run.get("event") != "pull_request":
            continue
        jobs = api(f"/repos/{REPO}/actions/runs/{run['id']}/jobs?per_page=100").get("jobs", [])
        for job in jobs:
            if job.get("name") == "Deploy to Hostinger":
                minutes = job_minutes(job)
                if job.get("conclusion") == "skipped":
                    deploy_skipped += 1
                if minutes > 0:
                    deploy_minutes += minutes
                    deploy_runs += 1
                break

    print()
    print("=== CUT 3: runner time for the PR deploy job ===")
    print(f"  PR deploy jobs: {deploy_runs + deploy_skipped}")
    print(f"  of which skipped: {deploy_skipped}")
    print(f"  minutes actually spent: {deploy_minutes:.1f}")

    print()
    print("=== TOTAL POTENTIAL SAVING ===")
    total = superseded_minutes + docker_minutes + deploy_minutes
    print(f"  cut 1 (superseded runs):  {superseded_minutes:8.1f} min")
    print(f"  cut 2 (skip Docker):      {docker_minutes:8.1f} min")
    print(f"  cut 3 (no deploy runner): {deploy_minutes:8.1f} min")
    print(f"  TOTAL:                    {total:8.1f} min  ({total/60:.1f} hours)")

    return 0


if __name__ == "__main__":
    sys.exit(main())
