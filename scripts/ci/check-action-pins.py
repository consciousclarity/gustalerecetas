#!/usr/bin/env python3
"""Every third-party GitHub Action is pinned to a commit.

A tag such as `@v1` can be moved to other code at any time, and the next
deploy runs it with the server's SSH key. A commit cannot be moved.
GitHub's own actions (`actions/*`, `github/*`) are left on tags: they
come from the company that already runs the job.

Dependabot updates the commit and the version comment together.

    python3 scripts/ci/check-action-pins.py [workflow files]
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
USES = re.compile(r"^\s*(?:-\s+)?uses:\s*['\"]?([^\s'\"#]+)['\"]?\s*(#.*)?$")
VERIFY = "bash scripts/ci/verify-ssh-clients.sh"


def client_versions() -> dict[str, str]:
    text = (REPO / "scripts/ci/verify-ssh-clients.sh").read_text(encoding="utf-8")
    found = dict(re.findall(r'^(SSH|SCP)_VERSION="([^"]+)"', text, re.M))
    return {"appleboy/ssh-action": found["SSH"], "appleboy/scp-action": found["SCP"]}


def problems(path: Path) -> list[str]:
    lines = path.read_text(encoding="utf-8").splitlines()
    versions, found, verified = client_versions(), [], False
    for number, line in enumerate(lines, 1):
        where = f"{path.name}:{number}"
        if re.match(r"^ {2,4}[\w-]+:\s*$", line):
            verified = False  # a new job starts on a fresh machine
        if VERIFY in line and not line.lstrip().startswith("#"):
            verified = True
        match = USES.match(line)
        if not match:
            continue
        ref, comment = match.group(1), match.group(2) or ""
        action, _, pin = ref.partition("@")
        if ref.startswith("./") or action.split("/")[0] in ("actions", "github"):
            continue
        if not re.fullmatch(r"[0-9a-f]{40}", pin):
            found.append(f"{where}: {ref} is not pinned to a commit")
        elif not re.match(r"#\s*v\d", comment):
            found.append(f"{where}: {action} has no `# vX.Y.Z` comment, so nobody can tell what it is")
        if action in versions:
            block = "\n".join(lines[number : number + 12])
            if not re.search(rf"^\s+version: ['\"]?{re.escape(versions[action])}['\"]?$", block, re.M):
                found.append(f"{where}: {action} must set `version: {versions[action]}` (verify-ssh-clients.sh)")
            before = "\n".join(lines[max(0, number - 8) : number]).rsplit("- name:", 1)[-1]
            if "always()" in before and "steps.ssh_client.outcome == 'success'" not in before:
                found.append(f"{where}: runs after a failed SSH program check; add `steps.ssh_client.outcome == 'success'`")
            if not verified:
                found.append(f"{where}: {action} runs before `{VERIFY}` in this job")
    return found


def main() -> int:
    files = [Path(a) for a in sys.argv[1:]] or sorted((REPO / ".github/workflows").glob("*.y*ml"))
    bad = [p for f in files for p in problems(f)]
    for line in bad:
        print(f"  {line}")
    print("FAIL" if bad else f"OK: third-party actions are pinned in {len(files)} workflow(s)")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
