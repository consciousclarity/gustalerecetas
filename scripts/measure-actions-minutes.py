#!/usr/bin/env python3
"""Measure the GitHub Actions cost of a window of runs.

Every number in `docs/ACTIONS-MINUTES-2026-11-28.md` comes from this
script. Nothing is estimated: the run list comes from the Actions API
and the per-job wall-clock comes from each run's job records.

Wall-clock per job is `started_at` -> `completed_at`, which is what
GitHub bills (Linux runners, per-minute rounding aside). A job with no
`completed_at` was still running at measurement time and contributes
nothing yet -- it is reported separately as `unfinished`.

Usage:
    python3 scripts/measure-actions-minutes.py [--days 7] [--end 2026-11-28]
"""

from __future__ import annotations

import argparse
import collections
import datetime
import json
import subprocess
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "hermes"))
import gh_app_auth as G  # noqa: E402

API = "https://api.github.com"
REPO = "consciousclarity/gustalerecetas"

# The installation token, minted once and reused for every call.
_TOKEN: str | None = None


def api(path: str) -> dict:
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
    seconds = (completed - started).total_seconds()
    return max(0.0, seconds) / 60.0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--end", default="2026-11-28T00:00:00Z")
    parser.add_argument("--out", default="")
    args = parser.parse_args()

    end = parse_ts(args.end)
    start = end - datetime.timedelta(days=args.days)
    start_s = start.strftime("%Y-%m-%dT%H:%M:%SZ")
    end_s = end.strftime("%Y-%m-%dT%H:%M:%SZ")

    print(f"WINDOW {start_s} -> {end_s}")

    # Collect every run in the window, paging by the `page` parameter.
    runs: list[dict] = []
    page = 1
    while True:
        payload = api(
            f"/repos/{REPO}/actions/runs?per_page=100&page={page}&created={start_s}..{end_s}"
        )
        batch = payload.get("workflow_runs", [])
        runs.extend(batch)
        total = payload.get("total_count", 0)
        if len(batch) < 100 or len(runs) >= total:
            break
        page += 1
        if page > 20:
            break

    print(f"runs in window: {len(runs)}")

    per_workflow = collections.defaultdict(lambda: {
        "runs": 0, "minutes": 0.0, "jobs": 0, "unfinished": 0,
    })
    per_job_name = collections.defaultdict(lambda: {"count": 0, "minutes": 0.0})
    zero_job_runs = []
    total_minutes = 0.0

    for run in runs:
        wf = run.get("name") or "(unnamed)"
        entry = per_workflow[wf]
        entry["runs"] += 1

        jobs_payload = api(f"/repos/{REPO}/actions/runs/{run['id']}/jobs?per_page=100")
        jobs = jobs_payload.get("jobs", [])
        if not jobs:
            zero_job_runs.append({
                "id": run["id"], "name": wf, "created_at": run.get("created_at"),
                "conclusion": run.get("conclusion"),
            })

        run_minutes = 0.0
        for job in jobs:
            entry["jobs"] += 1
            started = parse_ts(job.get("started_at"))
            completed = parse_ts(job.get("completed_at"))
            if started and not completed:
                entry["unfinished"] += 1
            minutes = job_minutes(job)
            run_minutes += minutes
            name = job.get("name", "?")
            per_job_name[name]["count"] += 1
            per_job_name[name]["minutes"] += minutes

        entry["minutes"] += run_minutes
        total_minutes += run_minutes

    print()
    print(f"{'WORKFLOW':22s} {'RUNS':>6s} {'JOBS':>6s} {'MINUTES':>10s} {'PER RUN':>9s}")
    for wf in sorted(per_workflow, key=lambda w: -per_workflow[w]["minutes"]):
        e = per_workflow[wf]
        per_run = e["minutes"] / e["runs"] if e["runs"] else 0
        print(f"{wf:22s} {e['runs']:6d} {e['jobs']:6d} {e['minutes']:10.1f} {per_run:9.2f}")

    print()
    print(f"TOTAL job wall-clock: {total_minutes:.1f} minutes ({total_minutes/60:.1f} hours)")

    print()
    print("BY JOB:")
    for name, e in sorted(per_job_name.items(), key=lambda kv: -kv[1]["minutes"]):
        print(f"  {name[:44]:46s} {e['count']:5d} runs  {e['minutes']:9.1f} min")

    print()
    print(f"ZERO-JOB runs (invalid workflow): {len(zero_job_runs)}")
    for r in zero_job_runs:
        print(f"  id={r['id']}  {r['name']}  {r['conclusion']}  {r['created_at']}")

    if args.out:
        with open(args.out, "w", encoding="utf-8") as fh:
            json.dump({
                "window": {"start": start_s, "end": end_s},
                "runs": len(runs),
                "total_minutes": total_minutes,
                "per_workflow": {k: dict(v) for k, v in per_workflow.items()},
                "per_job": {k: dict(v) for k, v in per_job_name.items()},
                "zero_job_runs": zero_job_runs,
            }, fh, indent=2, sort_keys=True)
        print(f"wrote {args.out}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
