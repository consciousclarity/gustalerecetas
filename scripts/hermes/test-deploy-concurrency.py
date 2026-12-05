#!/usr/bin/env python3
"""
A PUSH TO MAIN MUST NEVER CANCEL A RUNNING DEPLOY.

WHY THIS TEST EXISTS
--------------------
On 2026-12-05 the main push run 47498663228 (PR #408, 3820a18) was
CANCELLED mid-deploy by a newer push -- PR #410 (9d594a05), thirteen
minutes later. The annotation on the cancelled job said exactly why:

    Canceling since a higher priority waiting request for
    ci-push-refs/heads/main exists

The workflow's TOP-LEVEL concurrency group was
`ci-${{ github.event_name }}-${{ github.event.pull_request.number || github.ref }}`
with `cancel-in-progress: true`. For a push to main that group is
`ci-push-refs/heads/main`, so the newer push joined it and cancelled
the running one -- INCLUDING the deploy job.

The deploy job HAD its own group:

    concurrency:
      group: deploy-hostinger
      cancel-in-progress: false

and that did NOT protect it. A job-level group is a FLOOR under the
job -- it stops a second deploy job from starting -- but a
WORKFLOW-level group cancels the whole RUN, and the run contains the
deploy job. The job-level group never got the chance to matter.

The consequence was a half-swapped VPS: the API container was already
on the new SHA while the web container was not, and the "Real verify"
step then reported it as a bad image:

    gustale-web-geo is serving ...:live-data-0819563-geo
      -- expected a live-data-3820a18-* image
    Deploy did not report DEPLOY_EXIT_CODE=0

which reads like a broken build and is actually an interrupted one.

THE FIX
-------
`cancel-in-progress` is an EXPRESSION. It is now:

    cancel-in-progress: ${{ github.event_name == 'pull_request' }}

A PR run is superseded and worthless, so it is cancelled -- that is
where the CI minutes are saved. A PUSH to main is a deploy in flight,
so it is NEVER cancelled: a newer push queues behind the running one.

WHAT THIS PROVES
----------------
1. The workflow-level `cancel-in-progress` is NOT the literal `true`.
   It must be an expression that evaluates false for a push.
2. That expression must be false for a PUSH and true for a
   PULL_REQUEST -- the two cases have opposite requirements.
3. The deploy job still has its own group, with
   `cancel-in-progress: false`.
4. The CI gate's own rules are untouched: a PR run still cancels.

Usage:
   python3 scripts/hermes/test-deploy-concurrency.py

Exit codes:
   0  the fix holds
   1  it does not
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
WORKFLOW = REPO / ".github" / "workflows" / "ci.yml"

failures: list[str] = []


def check(label: str, ok: bool, detail: str = "") -> None:
    if ok:
        print(f"  ok   {label}")
    else:
        print(f"  FAIL {label}" + (f" -- {detail}" if detail else ""))
        failures.append(label)


def main() -> int:
    if not WORKFLOW.exists():
        print(f"  FAIL {WORKFLOW} does not exist")
        return 1

    text = WORKFLOW.read_text(encoding="utf-8")

    # ── 1. THE WORKFLOW-LEVEL CONCURRENCY IS AN EXPRESSION ───────────────
    #
    # The top-level `concurrency:` block is the one at column 0. The
    # deploy job's block is indented, so this finds only the top one.
    top = re.search(r"^concurrency:\n((?:[ \t]+.*\n|\n)*)", text, re.M)
    if not top:
        print("  FAIL the workflow has no top-level concurrency block")
        return 1

    block = top.group(1)
    print(f"  the workflow-level concurrency block:\n    {block.strip()}\n")

    cancel = re.search(r"cancel-in-progress:\s*(.+)", block)
    if not cancel:
        print("  FAIL the top-level concurrency has no cancel-in-progress")
        return 1

    value = cancel.group(1).strip()

    check(
        "the workflow-level cancel-in-progress is NOT the literal `true`",
        value != "true",
        f"it is still `true`, so a newer push cancels a running deploy",
    )

    check(
        "the workflow-level cancel-in-progress is an EXPRESSION",
        "${{" in value,
        f"it is `{value}` -- a literal, so it cannot distinguish a push "
        f"from a pull request",
    )

    # ── 2. THE EXPRESSION HAS THE RIGHT TWO CASES ─────────────────────────
    #
    # A push must NOT cancel. A pull request MUST cancel -- that is
    # where the CI minutes are saved, and dropping it would silently
    # make every superseded PR run cost a full CI run.
    is_push = re.search(r"github\.event_name\s*==\s*'push'", value)
    is_pr = re.search(r"github\.event_name\s*==\s*'pull_request'", value)

    check(
        "the expression names the pull_request case",
        is_pr is not None,
        f"`{value}` does not mention the pull_request event, so a "
        f"superseded PR run would cost a full CI run",
    )

    # The push must be the FALSE branch.
    #
    # Two shapes are acceptable, and only these two:
    #
    #   `${{ github.event_name == 'pull_request' }}`
    #       -- TRUE for a PR, and therefore FALSE for a push.
    #
    #   `${{ github.event_name != 'push' }}`
    #       -- FALSE for a push, explicitly.
    #
    # What is NOT acceptable is an expression that is TRUE for a push,
    # whether by naming the push case or by defaulting to true.
    cancels_a_push = False
    if is_pr:
        # Shape 1: the PR is named positively. A push is then false.
        cancels_a_push = False
    elif re.search(r"github\.event_name\s*!=\s*'push'", value):
        # Shape 2: the push is named negatively.
        cancels_a_push = False
    elif is_push:
        # The push is named POSITIVELY -- that is the wrong way round.
        cancels_a_push = True
    else:
        cancels_a_push = True

    check(
        "the expression does NOT cancel a push",
        not cancels_a_push,
        f"`{value}` cancels a push, so a newer push kills a running deploy",
    )

    # ── 3. THE DEPLOY JOB KEEPS ITS OWN GROUP ────────────────────────────
    #
    # The job-level group is a floor under the deploy job: it stops a
    # second deploy JOB from starting. It did not stop the failure on
    # 2026-12-05 -- the workflow-level group did that -- but it is
    # still worth having for the case where two runs are both past the
    # build.
    deploy_block = re.search(r"^  deploy:\n((?:(?:[ \t]+.*)?\n)*?)^\s{2}\S", text, re.M)
    if not deploy_block:
        print("  FAIL the deploy job was not found in the workflow")
        return 1

    dblock = deploy_block.group(1)
    dconc = re.search(r"concurrency:\n((?:[ \t]+.*\n)+)", dblock)
    check(
        "the deploy job has its own concurrency group",
        dconc is not None,
        "the deploy job has no concurrency block",
    )

    if dconc:
        dgroup = dconc.group(1)
        check(
            "the deploy job's group is `deploy-hostinger`",
            "deploy-hostinger" in dgroup,
            f"the group is `{dgroup.strip()}`",
        )
        check(
            "the deploy job's cancel-in-progress is false",
            re.search(r"cancel-in-progress:\s*false", dgroup) is not None,
            f"the deploy job's block is `{dgroup.strip()}`",
        )

    # ── 4. THE FIX IS DOCUMENTED WHERE IT LIVES ──────────────────────────
    #
    # A comment that says the opposite of what the code does is worse
    # than no comment: the next person reads it and believes it. That
    # is exactly what happened with the job-level group -- the comment
    # claimed it protected the deploy, and it did not.
    check(
        "the concurrency block explains WHY a push is not cancelled",
        "cancel a running deploy" in text.lower()
        or "never cancel" in text.lower(),
        "there is no explanation of the push case next to the setting",
    )
    check(
        "the workflow does not still claim the job-level group protects the deploy",
        "the deploy gets its OWN concurrency group, with" not in text,
        "the old claim is still in the file -- it is what misled the "
        "original author",
    )

    print()
    if failures:
        print(f"  {len(failures)} check(s) FAILED")
        return 1
    print("  A PUSH TO MAIN CANNOT CANCEL A RUNNING DEPLOY")
    return 0


if __name__ == "__main__":
    sys.exit(main())
