#!/usr/bin/env python3
"""
The CI deploy must bind the API to the LOOPBACK, and the Live
approval gate must fail CLOSED.

WHAT THIS PROVES
----------------
Two things, both of which are security properties of the deploy and
the gate rather than of any application code.

1. THE API LISTENS ON THE LOOPBACK ONLY.

   The API container runs with `--network host`, which means it shares
   the HOST's network namespace. There is no container port to publish
   in that mode -- Docker DISCARDS the `-p` and prints "Published
   ports are discarded when using host network mode". So the `-p
   127.0.0.1:4000:4000` in the deploy is INERT for this container,
   and what the internet can reach is decided by the address the API
   PROCESS binds: HOST, which the image set to 0.0.0.0.

   That is how the API ended up reachable on the VPS's public address,
   straight past Caddy: Caddy answers 404 for /api/admin/*, but the
   raw socket on 4000 served the API directly, so the block covered one
   PATH to the API rather than the API.

   So the deploy must pass `HOST=127.0.0.1` explicitly. `-e` beats
   `--env-file`, so it holds even if the env file ever sets HOST.

   It is a behaviour, not a string: this file reads the WORKFLOW and
   checks what the deploy actually does.

2. THE LIVE-APPROVAL GATE FAILS CLOSED.

   The gate must not be able to pass a pull request whose head it
   could not resolve, and it must not accept an approval applied by
   an automation account. Those are asserted by the gate's own test
   suite (scripts/test-live-approval-gate.sh), which this file checks
   is wired into CI.

WHY A SEPARATE FILE FROM test-ci-deploy-web-port.py
---------------------------------------------------
That file proves the WEB port's publish. The API's bind is a
different mechanism entirely -- not a publish at all, but the address
the process binds -- and it was invisible to a test that only looked
at `-p`.

Run:  python3 scripts/hermes/test-ci-deploy-api-bind.py
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
CI_YML = REPO_ROOT / ".github" / "workflows" / "ci.yml"
LIVE_APPROVAL_YML = REPO_ROOT / ".github" / "workflows" / "live-approval.yml"

failures: list[str] = []
passes: list[str] = []


def ok(message: str) -> None:
    passes.append(message)
    print(f"   PASS  {message}")


def bad(message: str) -> None:
    failures.append(message)
    print(f"   FAIL  {message}")


def main() -> int:
    if not CI_YML.exists():
        print(f"   FAIL  {CI_YML} not found", file=sys.stderr)
        return 1

    text = CI_YML.read_text(encoding="utf-8")

    # ---- 1. the API's call site ------------------------------------
    api_calls = re.findall(r'deploy_container\s+"gustale-api"[^\n]*', text)
    if not api_calls:
        bad("no deploy_container call for gustale-api was found in ci.yml")
    else:
        api_line = api_calls[0]

        if "--network host" in api_line:
            ok("gustale-api still runs with --network host")
        else:
            bad(
                "gustale-api lost --network host: shared-postgres and "
                "shared-minio are bound to 127.0.0.1 on the host, and from "
                "inside a bridge container 127.0.0.1 is the CONTAINER's "
                "own loopback, not the host's"
            )

        # The env file is asserted WITHOUT naming its path: the point
        # is that the API still gets one, and a test that hardcodes an
        # internal path turns that path into something a public
        # repository should not carry.
        if re.search(r"--env-file\s+\S", api_line):
            ok("gustale-api still gets its env file")
        else:
            bad("gustale-api lost its --env-file")

        # THE BIND. In host-network mode the `-p` is discarded, so the
        # only thing that decides what the internet can reach is the
        # address the API process binds.
        if re.search(r"-e\s+HOST=127\.0\.0\.1", api_line):
            ok("gustale-api binds the host's loopback (HOST=127.0.0.1)")
        else:
            bad(
                "gustale-api does NOT pin HOST=127.0.0.1. With --network "
                "host Docker discards the -p publish, so the API binds "
                "whatever HOST says -- 0.0.0.0 from the image -- and the "
                "raw socket is reachable on the VPS's public address, past "
                "Caddy and past its /api/admin block"
            )

        if "HOST=0.0.0.0" in api_line:
            bad(
                "gustale-api is still told to bind 0.0.0.0, which is the "
                "whole exposure"
            )
        else:
            ok("gustale-api is not told to bind 0.0.0.0")

    # ---- 2. the gate's own tests are wired into CI ------------------
    #
    # The gate's tests run in the live-approval workflow, which runs on
    # pull_request_target -- from the BASE branch. That is the right
    # place for them: a PR cannot weaken the gate that judges it, and
    # the tests prove the BASE's gate still fails closed.
    #
    # They are ALSO run from ci.yml's `changes` job, against the PR's
    # own copy. That job cannot be skipped, and it is the job that
    # runs on a push to main, so a change that breaks the gate is
    # noticed at the moment it lands rather than on the next pull
    # request.
    if LIVE_APPROVAL_YML.exists():
        live_text = LIVE_APPROVAL_YML.read_text(encoding="utf-8")
        if "scripts/test-live-approval-gate.sh" in live_text:
            ok("the live-approval workflow runs the gate's own tests")
        else:
            bad(
                "the live-approval workflow does not run "
                "scripts/test-live-approval-gate.sh, so a gate that fails "
                "open would never be noticed"
            )
    else:
        bad(f"{LIVE_APPROVAL_YML} not found")

    if "scripts/test-live-approval-gate.sh" in text:
        ok("CI runs the gate's own tests")
    else:
        bad(
            "CI does not run scripts/test-live-approval-gate.sh, so a gate "
            "that fails open would never be noticed"
        )
    # ---- 3. the STAGING API binds the loopback too ------------------
    #
    # Same mechanism, same reason. Staging sits behind Caddy's
    # basic_auth, and the raw socket on its port served the API
    # directly -- so the auth was a lock on one door to a building
    # with another door open.
    staging = REPO_ROOT / "scripts" / "deploy-staging.sh"
    if not staging.exists():
        bad(f"{staging} not found")
    else:
        staging_text = staging.read_text(encoding="utf-8")
        if re.search(r"-e\s+HOST=127\.0\.0\.1", staging_text):
            ok("the staging API binds the host's loopback (HOST=127.0.0.1)")
        else:
            bad(
                "the staging API does NOT pin HOST=127.0.0.1. With "
                "--network host Docker discards the -p publish, so the "
                "staging API is reachable on the host's public address, "
                "which bypasses the basic_auth that protects the staging "
                "site"
            )

    print("")
    if not failures:
        print(f"ALL PASS ({len(passes)} assertions)")
        return 0
    print(f"FAILED ({len(failures)} of {len(passes) + len(failures)} assertions)")
    for f in failures:
        print(f"   - {f}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
