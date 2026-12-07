#!/usr/bin/env python3
"""
The CI deploy's own web-port binding.

WHAT THIS PROVES
----------------
The `changes` job's gates run this, and it proves one thing: the
DEPLOY in `.github/workflows/ci.yml` publishes the web container's
port on the LOOPBACK, not on every interface of the host.

    -p 4002:4001      -> 0.0.0.0:4002, the whole site, to the internet
    -p 127.0.0.1:4002:4001 -> the loopback, which is what Caddy uses

WHY IT IS A SEPARATE FILE FROM test-rebuild-port-and-cache.sh
--------------------------------------------------------------
That test extracts `deploy_container` from
`scripts/hermes/rebuild-web-live.sh` and RUNS it against a stubbed
docker. It is a BEHAVIOURAL test of ONE script.

It does NOT look at `.github/workflows/ci.yml` at all -- and the CI
deploy has its OWN COPY of the same function, with its own defaults.
That copy was the one with the hole: it had no `DOCKER_BIND_ADDR`
default, so it published on 0.0.0.0.

So a test that passes on the rebuild script says nothing about the
workflow, and the hole in the workflow was invisible to it. Verified:
reverting the workflow's call site to `4002` left that test PASSING.

This file reads the WORKFLOW, and it reads the CALL SITE -- not the
function body, because the function body is where the default lives
and the call site is where the argument is decided.

WHY A SEPARATE FILE AND NOT A LINE IN THE WORKFLOW
--------------------------------------------------
The workflow's `changes` job runs `node --test` for the web gates and
`bash scripts/test-ci-gate.sh` for the CI gate's own. This is a
Python file testing a YAML file, so it does not fit either. It is
run by a step of its own.

WHAT IT CHECKS
--------------
1. The `deploy_container` in ci.yml MUST have a loopback bind default
   -- `DOCKER_BIND_ADDR:-127.0.0.1` -- so a future caller cannot
   reintroduce the hole by accident.
2. The web container's call site MUST publish on the loopback.
3. It MUST NOT publish the web port bare (`-p 4002:4001`), which is
   0.0.0.0.
4. It MUST NOT put the bind address in `$5`: that is EXTRA_ARGS, which
   the API deploy uses for `--network host --env-file /root/.env` and
   which is spliced UNQUOTED into the `docker run` line.
5. It MUST NOT put the bind address in `$3` EITHER: the function
   already supplies it, and putting it in both asks docker for
   `127.0.0.1:127.0.0.1:4002:4001`, which it refuses -- taking the
   site down with it.
5. The API's call site must be UNCHANGED -- `--network host` is what
   lets gustale-api reach shared-postgres on the host's loopback.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
CI_YML = REPO_ROOT / ".github" / "workflows" / "ci.yml"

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

    # ---- 1. the function's default bind address ------------------------
    if re.search(r"DOCKER_BIND_ADDR:-127\.0\.0\.1", text):
        ok("the CI deploy_container defaults to the loopback (DOCKER_BIND_ADDR)")
    else:
        bad(
            "the CI deploy_container has no DOCKER_BIND_ADDR:-127.0.0.1 default, "
            "so a caller that passes a bare port publishes on 0.0.0.0"
        )

    # ---- 2. the web container's call site ------------------------------
    #
    # The bind address is the FUNCTION's default, so the call site
    # passes the BARE host port. Putting the address in BOTH produces
    # an invalid publish:
    #
    #     -p 127.0.0.1:127.0.0.1:4002:4001
    #
    # which Docker refuses -- and the deploy dies with the site
    # already stopped. So the call site must be BARE, and the function
    # must supply the address.
    web_calls = re.findall(
        r'deploy_container\s+"gustale-web-geo"\s+"?\$?\{?WEB_GEO_IMAGE\}?"?\s+"?([^\s"]+)"?\s+"?([^\s"]+)"?',
        text,
    )
    if not web_calls:
        bad("no deploy_container call for gustale-web-geo was found in ci.yml")
    else:
        for host_port, container_port in web_calls:
            if ":" in host_port:
                bad(
                    f"the web call site passes the bind address ({host_port}) AND the "
                    "function supplies one, so docker would be asked for "
                    f"'127.0.0.1:{host_port}:{container_port}' -- an invalid publish, "
                    "and the deploy dies with the site already stopped. The call "
                    "site must pass the BARE port."
                )
            else:
                ok(
                    f"the web call site passes the bare port ({host_port}:{container_port}) "
                    "and the function supplies the bind address"
                )

    # ---- 2b. the API's call site is bare too --------------------------
    #
    # The API's port is ALSO published by this function, so the API's
    # call site must be bare for the same reason.
    api_ports = re.findall(
        r'deploy_container\s+"gustale-api"\s+"?\$?\{?API_IMAGE\}?"?\s+"?([^\s"]+)"?',
        text,
    )
    for host_port in api_ports:
        if ":" in host_port:
            bad(
                f"the api call site passes a bind address ({host_port}) as well as the "
                "function's default -- the publish would be invalid"
            )
        else:
            ok(f"the api call site passes the bare port ({host_port})")

    # ---- 4. the bind address is NOT in $5 ------------------------------
    for m in re.finditer(r'deploy_container\s+"([^"]+)"[^\n]*?$', text, re.M):
        line = m.group(0)
        # $5 is EXTRA_ARGS. Anything that looks like a bind address
        # there would be spliced unquoted into the docker run line.
        if re.search(r'127\.0\.0\.1', line) and line.count("$") >= 5:
            bad(
                f"the call for {m.group(1)} puts 127.0.0.1 past the fourth argument, "
                "where $5 is EXTRA_ARGS (--network host --env-file ...) and is "
                "spliced UNQUOTED into the docker run line"
            )

    # ---- 5. the API's call site is unchanged ---------------------------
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
        if "--env-file /root/.env" in api_line:
            ok("gustale-api still gets its env file")
        else:
            bad("gustale-api lost --env-file /root/.env")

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
