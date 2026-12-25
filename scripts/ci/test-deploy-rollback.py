#!/usr/bin/env python3
"""A failed deploy must put the old containers back.

Runs the REAL code against a fake `docker`: the EXIT trap and
`deploy_container` are cut out of ci.yml, and scripts/ci/deploy-rollback.sh
is sourced as the deploy does. Each scenario checks which image serves
under each name afterwards, and what exit code the deploy reports.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import yaml

REPO = Path(__file__).resolve().parents[2]
failures = 0

# state.json: {name: {"image", "running", "health"}}. An image whose name
# contains `sick` never gets healthy; `norun` makes `docker run` fail
# after creating the container, as a port clash does.
FAKE_DOCKER = r'''#!/usr/bin/env python3
import json, os, sys
P = os.environ["FAKE_STATE"]; S = json.load(open(P)); a = sys.argv[1:]
def save(): json.dump(S, open(P, "w"))
def need(n):
    if n not in S: sys.stderr.write("No such container: %s\n" % n); sys.exit(1)
def up(n):
    S[n]["running"] = True; S[n]["health"] = "unhealthy" if "sick" in S[n]["image"] else "healthy"
cmd = a[0]
with open(P + ".log", "a") as f: f.write(" ".join(a) + "\n")
if cmd == "inspect":
    n = a[-1]; need(n); c = S[n]; f = " ".join(a[1:-1])
    if ".State.Running" in f: print(str(c["running"]).lower())
    elif ".State.Status" in f: print(("running " if c["running"] else "exited ") + c["health"])
    elif ".Config.Image" in f: print(c["image"])
elif cmd == "stop":
    need(a[1])
    if os.environ.get("FAKE_KILL_ON_STOP") == a[1]: S[a[1]]["running"] = False; save(); sys.exit(1)
    S[a[1]]["running"] = False
elif cmd == "rm":
    n = a[-1]; need(n)
    if S[n]["running"] and "-f" not in a: sys.exit(1)
    del S[n]
elif cmd == "rename":
    need(a[1])
    if a[2] in S: sys.stderr.write("name in use\n"); sys.exit(1)
    S[a[2]] = S.pop(a[1])
elif cmd == "start": need(a[1]); up(a[1])
elif cmd == "run":
    n = a[a.index("--name") + 1]
    if n in S: sys.stderr.write("name in use\n"); sys.exit(125)
    S[n] = {"image": a[-1], "running": False, "health": "starting"}
    if "norun" in a[-1]: save(); sys.exit(125)
    up(n)
save()
'''


def deploy_script() -> str:
    doc = yaml.safe_load((REPO / ".github/workflows/ci.yml").read_text(encoding="utf-8"))
    steps = doc["jobs"]["deploy"]["steps"]
    return next(s["with"]["script"] for s in steps if s.get("name") == "Deploy via SSH")


def cut(script: str, pattern: str, what: str) -> str:
    found = re.findall(pattern, script, re.M | re.S)
    if len(found) != 1:
        sys.exit(f"FAIL: expected one {what} in the deploy script, found {len(found)}")
    return found[0]


SCRIPT = deploy_script()
TRAP = cut(SCRIPT, r"^_DEPLOY_DONE=0\ntrap '.*?' EXIT$", "EXIT trap")
FUNC = cut(SCRIPT, r"^deploy_container\(\) \{\n.*?^\}$", "deploy_container")

# The order of the real deploy: API, health, web build, web, health, commit.
BODY = """
deploy_container gustale-api "$NEW_API" 4000 4000 "--network host"
wait_healthy gustale-api 2 || exit 1
[ "${WEB_BUILD:-ok}" = ok ] || exit 1
deploy_container gustale-web-geo "$NEW_WEB" 4002 4001
wait_healthy gustale-web-geo 2 || true
wait_healthy gustale-web-geo 1 || exit 1
commit_swapped
[ "${PRUNE:-ok}" = ok ] || exit 1
[ "${CUT_SHORT:-no}" = no ] || exit 0
_DEPLOY_DONE=1
"""


def c(image: str, running: bool = True) -> dict:
    return {"image": image, "running": running, "health": "healthy"}


OLD = {"gustale-api": c("api:old"), "gustale-web-geo": c("web:old")}


def scenario(name: str, want: dict, code: int, start: dict | None = None, **env: str) -> None:
    global failures
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        (t / "docker").write_text(FAKE_DOCKER, encoding="utf-8")
        (t / "docker").chmod(0o755)
        (t / "state.json").write_text(json.dumps(OLD if start is None else start), encoding="utf-8")
        program = "\n".join(
            [
                "set -euo pipefail",
                f"DEPLOY_LOG={t}/deploy.log; _DEPLOY_EXIT=0",
                TRAP,
                FUNC,
                f". {REPO}/scripts/ci/deploy-rollback.sh",
                BODY,
            ]
        )
        run = subprocess.run(
            ["bash", "-c", program],
            env={
                **os.environ,
                "PATH": f"{t}:{os.environ['PATH']}",
                "FAKE_STATE": f"{t}/state.json",
                "ROLLBACK_POLL_SECONDS": "0",
                "NEW_API": "api:new",
                "NEW_WEB": "web:new",
                **env,
            },
            capture_output=True,
            text=True,
        )
        state = json.loads((t / "state.json").read_text())
        serving = {n: v["image"] for n, v in state.items() if v["running"]}
        log = (t / "deploy.log").read_text()
        problems = []
        if serving != want:
            problems.append(f"serving {serving}, wanted {want}")
        if run.returncode != code or f"DEPLOY_EXIT_CODE={code}" not in log:
            problems.append(f"exit {run.returncode}, log {log.strip()!r}, wanted {code}")
        if problems:
            failures += 1
            print(f"  FAIL {name}: {'; '.join(problems)}\n{run.stdout}{run.stderr}")
        else:
            print(f"  ok   {name}")


NEW = {"gustale-api": "api:new", "gustale-web-geo": "web:new"}
BACK = {"gustale-api": "api:old", "gustale-web-geo": "web:old"}

scenario("a good deploy serves the new images", NEW, 0)
scenario("an API that never gets healthy is rolled back", BACK, 1, NEW_API="api:sick")
scenario("an API that cannot start is rolled back", BACK, 125, NEW_API="api:norun")
scenario("a failed web build rolls the API back too", BACK, 1, WEB_BUILD="broken")
scenario("a web container that never gets healthy rolls both back", BACK, 1, NEW_WEB="web:sick")
scenario("a web container that cannot start rolls both back", BACK, 125, NEW_WEB="web:norun")
scenario("a stop that dies before the rename restarts the old one", BACK, 1, FAKE_KILL_ON_STOP="gustale-api")
scenario("an error after both are proven does not undo the deploy", NEW, 1, PRUNE="broken")
scenario("a script cut short is a failure even with exit 0", NEW, 1, CUT_SHORT="yes")
scenario("the first deploy ever has nothing to roll back", NEW, 0, start={})
scenario(
    "a stale NAME-previous is replaced",
    NEW,
    0,
    start={**OLD, "gustale-api-previous": c("api:ancient", running=False)},
)
scenario(
    "after a deploy killed halfway, the good -previous is the way back",
    BACK,
    1,
    start={
        "gustale-api": c("api:halfway", running=False),
        "gustale-api-previous": c("api:old", running=False),
        "gustale-web-geo": c("web:old"),
    },
    NEW_API="api:sick",
)

# The real script must use the helpers in the right places.
order = [
    '. "$BUILD_DIR/scripts/ci/deploy-rollback.sh"',
    'deploy_container "gustale-api"',
    "--- Running build-web-live.sh",
    'deploy_container "gustale-web-geo" "$WEB_GEO_IMAGE"',
    "commit_swapped",
    "docker image prune",
    "_DEPLOY_DONE=1",
]
at = [SCRIPT.rfind(x) for x in order]
if -1 in at or at != sorted(at):
    failures += 1
    print(f"  FAIL the deploy script calls the helpers out of order: {dict(zip(order, at))}")
else:
    print("  ok   the deploy script calls the helpers in order")

print("FAILED" if failures else "ALL DEPLOY ROLLBACK TESTS PASSED")
sys.exit(1 if failures else 0)
