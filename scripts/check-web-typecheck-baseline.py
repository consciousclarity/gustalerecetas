#!/usr/bin/env python3
"""Fail if the web frontend's type errors grew beyond the recorded baseline.

WHAT THIS IS
------------
`apps/web` is the only workspace package with NO `typecheck` script, so
the Astro frontend's TypeScript was never checked by CI. The CI job
named "Lint + typecheck" runs:

    pnpm --filter @gustale/db run typecheck
    pnpm --filter @gustale/api run typecheck

...and `apps/web` is not in that list. `packages/ui` and
`packages/sourcing` have the script but are not run by CI either.

So `astro check` was never run anywhere in the pipeline. When it IS
run, it reports 106 errors on `main` -- a real backlog, not a
regression.

THE PROBLEM THIS SOLVES
-----------------------
Turning on `astro check` as a hard gate would turn `main` red on the
next push, for 106 errors that predate this script. The alternative --
leaving the web package unchecked -- keeps the hole open.

So this script makes the hole CLOSABLE WITHOUT TURNING MAIN RED: it
compares the current error set against a recorded baseline and fails
only when the set GROWS. The 106 existing errors stay visible in the
baseline file; each one must be deleted from the baseline deliberately,
by fixing it and regenerating.

THE COMPARISON
--------------
The baseline is keyed on (file, error code, message) with a COUNT, not
a set and not a total.

  * NOT a total count: a total hides regressions. If one error is
    fixed and two new ones appear, the total is +1 and a count
    comparison would call that a regression only by luck. Comparing
    per-key counts is exact.

  * NOT a set: a set collapses 30 identical "'mapInstance' is possibly
    'null'" errors in one file into one entry. A 31st identical error
    would then pass unnoticed. The count per key catches that.

  * LINE AND COLUMN ARE NOT IN THE KEY. Any edit to a file shifts its
    line numbers, and a key that included the line number would report
    every edited file as having entirely new errors. The message text
    names the identifiers, so it is specific enough without positions.

FIXING AN ERROR IS A PASS
-------------------------
A current count BELOW the baseline is not a failure. The baseline is
a ceiling, not a quota. The script says the baseline can shrink, and
regenerating it is how a fix is recorded.

WHAT IT DOES NOT DO
-------------------
It does not fix anything, and it does not hide anything: the baseline
is a committed JSON file listing every known error, so the backlog is
in the repository, reviewable in a diff.

EXIT CODES
----------
    0  the error set did not grow
    1  the error set grew -- NEW errors, or more of a known error
    2  the check could not be run -- astro missing, its output
       unparseable, or the baseline missing/ corrupt

Exit 2 is the fail-closed direction: an unreadable result is NOT a
pass. A script that cannot tell "no errors" from "could not check"
would turn the gate into a no-op exactly when it matters.

USAGE
-----
    python3 scripts/check-web-typecheck-baseline.py            # compare
    python3 scripts/check-web-typecheck-baseline.py --write-baseline
    python3 scripts/check-web-typecheck-baseline.py --json
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = REPO_ROOT / "apps" / "web"
BASELINE_PATH = REPO_ROOT / "scripts" / "web_typecheck_baseline.json"

# A diagnostic line, e.g.
#   src/components/WorldMap.tsx:315:22 - error ts(18047): 'x' is possibly 'null'.
# The file path is relative to the package root (apps/web).
DIAG_RE = re.compile(
    r"^(?P<file>[^\s:][^:]*?):(?P<line>\d+):(?P<col>\d+) - "
    r"(?P<kind>error|warning|hint) (?P<code>ts\(\d+\)): (?P<message>.*)$"
)

RESULT_RE = re.compile(r"^-\s+(\d+)\s+(errors?|warnings?|hints?)\s*$", re.M)


def strip_ansi(text: str) -> str:
    """Remove the ANSI colour codes astro check writes to a TTY."""
    return re.sub(r"\x1b\[[0-9;]*m", "", text)


def normalise_message(message: str) -> str:
    """Make a diagnostic message comparable across machines.

    TWO THINGS ARE NORMALISED.

    1. WHITESPACE. A re-wrapped message is still the same message, so
       runs of whitespace collapse to one space.

    2. ABSOLUTE PATHS. This is not cosmetic -- it was a real bug.

       TypeScript puts the RESOLVED MODULE PATH into some messages:

           Property 'default' does not exist on type 'typeof
           import("/home/runner/work/gustale/gustale/node_modules/.pnpm/
           maplibre-gl@6.19.0_.../node_modules/maplibre-gl/dist/maplibre-gl")'.

       The path contains the checkout directory, so the SAME error
       produces a DIFFERENT message on a developer's machine and on
       the CI runner. Keyed on the raw message, the comparator saw
       four errors "fixed" and four "new" on every CI run -- the
       total stayed at 106 and nothing had actually changed.

       So the path is rewritten to a root-independent form: everything
       up to and including `node_modules/` becomes `<node_modules>/`.
       What is left is the part that identifies the package and the
       file inside it, which is the part that matters:

           <node_modules>/.pnpm/maplibre-gl@6.19.0_.../node_modules/maplibre-gl/dist/maplibre-gl

       The REPO ROOT is stripped too, for the same reason: a message
       that quotes a source file by absolute path would otherwise differ
       between machines.

       Paths that are NOT under node_modules and NOT under the repo
       root are left alone -- they are unlikely to move, and rewriting
       them would hide a genuine difference.
    """
    message = " ".join(message.split())

    # The repo root, wherever the checkout happens to live.
    root = str(REPO_ROOT)
    if root and root != "/":
        message = message.replace(root + "/", "")

    # Everything up to and including the FIRST `node_modules/` segment.
    #
    # The FIRST one is the right anchor. A pnpm path contains two:
    #
    #   <root>/node_modules/.pnpm/maplibre-gl@6.19.0_.../node_modules/maplibre-gl/dist/maplibre-gl
    #            ^^^^^^^^^^^^ stripped
    #
    # and what survives is the part that identifies the package and the
    # file inside it:
    #
    #   <node_modules>/.pnpm/maplibre-gl@6.19.0_.../node_modules/maplibre-gl/dist/maplibre-gl
    #
    # The `[^"]*?` is non-greedy so it stops at the first `node_modules/`
    # inside the quoted path.
    message = re.sub(r'"[^"]*?node_modules/', '"<node_modules>/', message)

    return message


def run_astro_check() -> tuple[str, int]:
    """Run `astro check` in apps/web and return (output, exit code).

    The binary is resolved from the package's own node_modules, so the
    check runs against the versions the lockfile pins rather than
    whatever is on PATH.
    """
    binary = WEB_DIR / "node_modules" / ".bin" / "astro"
    if not binary.exists():
        binary = WEB_DIR / "node_modules" / ".bin" / "astro.cmd"
    if not binary.exists():
        return "", 127

    env = dict(os.environ)
    # Astro writes colour codes to a TTY. Piping is not a TTY, but a
    # CI runner may still set one of these, so strip explicitly.
    env["NO_COLOR"] = "1"
    env["FORCE_COLOR"] = "0"

    proc = subprocess.run(
        [str(binary), "check"],
        cwd=str(WEB_DIR),
        capture_output=True,
        text=True,
        env=env,
        timeout=900,
    )
    return (proc.stdout or "") + (proc.stderr or ""), proc.returncode


def parse_diagnostics(output: str) -> tuple[Counter, dict[str, int]]:
    """Parse astro check's output.

    Returns (errors, summary). `errors` is a Counter keyed on
    (file, code, message). `summary` holds the counts astro printed.
    """
    clean = strip_ansi(output)
    errors: Counter = Counter()
    for line in clean.splitlines():
        m = DIAG_RE.match(line.strip())
        if not m:
            continue
        if m.group("kind") != "error":
            # Warnings and hints do not affect astro's exit code
            # (`--minimumFailingSeverity` defaults to `error`), and the
            # baseline is about the errors. Skipping them also keeps
            # the baseline stable when an unused-variable warning
            # appears or disappears.
            continue
        key = (m.group("file"), m.group("code"), normalise_message(m.group("message")))
        errors[key] += 1

    summary = {}
    for count, kind in RESULT_RE.findall(clean):
        summary[kind.rstrip("s") if kind.endswith("s") else kind] = int(count)
    return errors, summary


def baseline_entries() -> dict:
    """Load the baseline file, failing closed if it is missing."""
    if not BASELINE_PATH.exists():
        print(
            f"ERROR: the baseline file {BASELINE_PATH.relative_to(REPO_ROOT)} does not exist.",
            file=sys.stderr,
        )
        print(
            "       Create it with: python3 scripts/check-web-typecheck-baseline.py --write-baseline",
            file=sys.stderr,
        )
        raise SystemExit(2)
    try:
        with BASELINE_PATH.open(encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, json.JSONDecodeError) as exc:
        print(f"ERROR: the baseline file could not be read: {exc}", file=sys.stderr)
        raise SystemExit(2)

    if not isinstance(data.get("errors"), list):
        print("ERROR: the baseline file has no 'errors' list.", file=sys.stderr)
        raise SystemExit(2)
    return data


def baseline_counter(data: dict) -> Counter:
    counter: Counter = Counter()
    for entry in data["errors"]:
        counter[(entry["file"], entry["code"], entry["message"])] = int(entry.get("count", 1))
    return counter


def write_baseline(errors: Counter, summary: dict) -> None:
    entries = [
        {"file": f, "code": c, "message": m, "count": n}
        for (f, c, m), n in sorted(errors.items())
    ]
    data = {
        "generated": "python3 scripts/check-web-typecheck-baseline.py --write-baseline",
        "tool": {
            "astro-check": "@astrojs/check (apps/web devDependency)",
            "typescript": "the version apps/web pins",
            "node": "22",
        },
        "total": sum(errors.values()),
        "distinct": len(entries),
        "summary": summary,
        "errors": entries,
    }
    BASELINE_PATH.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(
        f"wrote {BASELINE_PATH.relative_to(REPO_ROOT)}: "
        f"{sum(errors.values())} errors in {len(entries)} distinct entries"
    )


def describe(key: tuple) -> str:
    f, code, message = key
    return f"{f}  {code}  {message}"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--write-baseline",
        action="store_true",
        help="record the current errors as the baseline and exit",
    )
    parser.add_argument("--json", action="store_true", help="emit the result as JSON")
    args = parser.parse_args()

    output, rc = run_astro_check()
    if rc == 127:
        print(
            "ERROR: `astro check` could not be run -- apps/web/node_modules is missing.",
            file=sys.stderr,
        )
        print("       Run: pnpm install --frozen-lockfile", file=sys.stderr)
        return 2

    errors, summary = parse_diagnostics(output)

    # FAIL CLOSED. astro's own exit code and its own summary must
    # agree with what the parser found. If they do not, the parser has
    # drifted (or astro printed something new) and the result is
    # unknown -- which is NOT the same as "no new errors".
    reported = summary.get("error")
    if reported is None:
        print(
            "ERROR: astro check's output carried no 'Result (N files):' summary, "
            "so the diagnostics could not be parsed reliably.",
            file=sys.stderr,
        )
        if args.json:
            print(json.dumps({"status": "unknown", "reason": "no summary line"}))
        return 2

    if reported != sum(errors.values()):
        print(
            f"ERROR: astro check reported {reported} errors but the parser found "
            f"{sum(errors.values())}. The output format has changed; the comparison "
            f"cannot be trusted.",
            file=sys.stderr,
        )
        if args.json:
            print(json.dumps({"status": "unknown", "reported": reported,
                              "parsed": sum(errors.values())}))
        return 2

    if rc not in (0, 1):
        print(f"ERROR: `astro check` exited {rc}.", file=sys.stderr)
        if args.json:
            print(json.dumps({"status": "unknown", "exit_code": rc}))
        return 2

    if args.write_baseline:
        write_baseline(errors, summary)
        return 0

    data = baseline_entries()
    baseline = baseline_counter(data)

    # NEW means: an error key that is not in the baseline at all.
    new_keys = [k for k in errors if k not in baseline]
    # GROWN means: a key that IS in the baseline but occurs more often
    # than the baseline records.
    grown = [(k, errors[k] - baseline[k]) for k in errors if k in baseline and errors[k] > baseline[k]]

    fixed = sum(baseline[k] for k in baseline if k not in errors) + sum(
        baseline[k] - errors[k] for k in errors if k in baseline and errors[k] < baseline[k]
    )

    result = {
        "status": "ok" if not (new_keys or grown) else "grew",
        "current_total": sum(errors.values()),
        "baseline_total": data.get("total"),
        "new": len(new_keys),
        "grown": sum(n for _, n in grown),
        "fixed": fixed,
    }

    if args.json:
        print(json.dumps(result))
    else:
        print(f"web typecheck: {sum(errors.values())} errors "
              f"(baseline {data.get('total')})")
        if fixed:
            print(f"  {fixed} error(s) FIXED since the baseline -- regenerate it with --write-baseline")
        if new_keys:
            print(f"  ERROR: {len(new_keys)} NEW error(s) that the baseline does not record:")
            for k in sorted(new_keys)[:40]:
                print(f"    + {describe(k)}")
            if len(new_keys) > 40:
                print(f"    ... and {len(new_keys) - 40} more")
        if grown:
            print(f"  ERROR: {sum(n for _, n in grown)} error(s) occurred MORE often than the baseline records:")
            for k, n in sorted(grown)[:40]:
                print(f"    + {n}x {describe(k)}")
        if not new_keys and not grown:
            print("  OK: the error set did not grow.")

    return 1 if (new_keys or grown) else 0


if __name__ == "__main__":
    sys.exit(main())
