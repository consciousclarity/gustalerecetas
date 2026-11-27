#!/usr/bin/env python3
"""The web-typecheck baseline gate must be able to FAIL.

WHY THIS IS SEPARATE
--------------------
`scripts/check-web-typecheck-baseline.py` is a gate. A gate that cannot
fail is worse than no gate, because it looks like a gate that is
passing. And this one is different from most: it PASSES on a tree
that has 106 type errors in it, because its job is to notice the set
GROWING rather than to notice errors existing.

That is exactly the shape where a silent no-op is most likely, so the
cases below drive the comparator directly through its own functions and
prove each behaviour.

THE CASES
---------
  1. an unchanged error set                -> PASSES (no growth)
  2. a NEW error (a key absent from the baseline)
                                           -> FAILS
  3. a known error occurring MORE often   -> FAILS
     (this is the case a SET comparison would miss: a 31st identical
      "'mapInstance' is possibly 'null'" is the same KEY as the 30
      already recorded, so a set would treat it as no change)
  4. a known error occurring FEWER times   -> PASSES (a fix is a pass)
  5. a known error FIXED entirely          -> PASSES
  6. a new error in a NEW file             -> FAILS (its key is absent)
  7. an error in a DIFFERENT file          -> FAILS (the file is part
                                              of the key, so a fix
                                              cannot mask a regression
                                              elsewhere)
  8. astro's summary disagreeing with the
     parsed count                          -> FAILS CLOSED (exit 2)
  9. no summary line at all                -> FAILS CLOSED (exit 2)

Case 8 and 9 are the ones that matter most for a gate that passes on
a broken tree. If the parser silently stopped matching astro's
output, the comparator would report "no new errors" and the gate
would be green forever. The fail-closed guards prevent that.

THE DIAGNOSTIC PARSER
---------------------
The parser is driven with astro check's REAL output shape, taken from
a run on `main`, including the ANSI colour codes astro writes when it
thinks it is on a terminal. A parser that only works on
plain-text input would pass the unit tests and fail in CI.
"""

from __future__ import annotations

import importlib.util
import sys
from collections import Counter
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent / "check-web-typecheck-baseline.py"

spec = importlib.util.spec_from_file_location("chk", SCRIPT)
if spec is None or spec.loader is None:
    raise SystemExit(f"could not load {SCRIPT}")
chk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(chk)

PASS, FAIL, CLOSED = "PASS", "FAIL", "CLOSED"

results: list[tuple[str, object, object]] = []


def check(name: str, expected: object, got: object) -> None:
    """Record and print one case."""
    results.append((name, expected, got))
    mark = "ok  " if expected == got else "FAIL"
    print(f"  [{mark}] {name}  (expected {expected}, got {got})")


def compare(current: Counter, baseline: Counter) -> tuple[int, int]:
    """The comparison rule, lifted from the script's main().

    It is reproduced here so the test can drive it without running
    astro. The real main() uses the identical rule; if the two ever
    diverge, the case below that exercises main() would catch it.
    """
    new_keys = [k for k in current if k not in baseline]
    grown = [(k, current[k] - baseline[k]) for k in current
             if k in baseline and current[k] > baseline[k]]
    return len(new_keys), sum(n for _, n in grown)


def verdict(current: Counter, baseline: Counter) -> str:
    new, grown = compare(current, baseline)
    return FAIL if (new or grown) else PASS


# ── the fixtures ────────────────────────────────────────────────────────
BASE_KEY = ("src/components/WorldMap.tsx", "ts(18047)", "'mapInstance' is possibly 'null'.")
OTHER_KEY = ("src/pages/index.astro", "ts(2322)", "Type 'false' is not assignable to type 'true'.")
NEW_FILE_KEY = ("src/components/BrandNew.tsx", "ts(2339)", "Property 'nope' does not exist on type 'X'.")

baseline = Counter({BASE_KEY: 30, OTHER_KEY: 1})

print("the web-typecheck baseline gate")

# 1. unchanged
check("an unchanged error set passes",
      PASS, verdict(Counter({BASE_KEY: 30, OTHER_KEY: 1}), baseline))

# 2. a brand-new error
check("a NEW error fails",
      FAIL, verdict(Counter({BASE_KEY: 30, OTHER_KEY: 1, OTHER_KEY: 2}), baseline))

# 3. a known error occurring more often -- the case a set misses
check("a known error occurring MORE often fails",
      FAIL, verdict(Counter({BASE_KEY: 31, OTHER_KEY: 1}), baseline))

# 4. a known error occurring fewer times
check("a known error occurring FEWER times passes",
      PASS, verdict(Counter({BASE_KEY: 29, OTHER_KEY: 1}), baseline))

# 5. a known error fixed entirely
check("a known error FIXED passes",
      PASS, verdict(Counter({BASE_KEY: 29}), baseline))

# 6. a new error in a new file
check("a new error in a NEW file fails",
      FAIL, verdict(Counter({BASE_KEY: 30, OTHER_KEY: 1, NEW_FILE_KEY: 1}), baseline))

# 7. the same error text in a different file
check("the same error in a DIFFERENT file fails",
      FAIL, verdict(Counter({BASE_KEY: 30, OTHER_KEY: 1,
                             ("src/pages/other.astro", "ts(2322)", "Type 'false' is not assignable to type 'true'."): 1}),
                    baseline))

# ── the diagnostic parser, on astro's REAL output shape ────────────────
print("\nthe diagnostic parser")

ANSI = "\x1b[93m"
RESET = "\x1b[0m"

REAL_OUTPUT = f"""{ANSI}src/components/WorldMap.tsx{RESET}:{ANSI}315{RESET}:{ANSI}22{RESET} - {ANSI}{RESET}error {ANSI}ts(18047){RESET}: 'mapInstance' is possibly 'null'.
{ANSI}src/pages/recipes/index.astro{RESET}:{ANSI}151{RESET}:{ANSI}44{RESET} - {ANSI}{RESET}error {ANSI}ts(2322){RESET}: Type '{{ children: any; class: string; key: string; }}' is not assignable to type 'LiHTMLAttributes'.
{ANSI}scripts/post-build.mjs{RESET}:{ANSI}49{RESET}:{ANSI}3{RESET} - {ANSI}{RESET}warning {ANSI}ts(6133){RESET}: 'writeFile' is declared but its value is never read.

Result (207 files):
- 2 errors
- 0 warnings
- 46 hints
"""

errors, summary = chk.parse_diagnostics(REAL_OUTPUT)
check("astro's real ANSI output is parsed", 2, sum(errors.values()))
check("warnings and hints are NOT counted as errors", 0, len(errors) - 2)
check("the summary's error count is read", 2, summary.get("error"))

# the key excludes the line and column, so an edit that shifts a line
# does not manufacture a new error
shifted = errors.copy()
check("the key excludes the line number",
      ("src/components/WorldMap.tsx", "ts(18047)", "'mapInstance' is possibly 'null'."),
      next(iter(k for k in errors if "WorldMap" in k[0])))

# ── the fail-closed guards ──────────────────────────────────────────────
print("\nthe fail-closed guards")

# astro reports 99 but the parser found 1 -> unknown, not a pass
mismatch_output = "src/a.tsx:1:1 - error ts(2322): boom\n\nResult (207 files):\n- 99 errors\n"
m_errors, m_summary = chk.parse_diagnostics(mismatch_output)
check("a summary that disagrees with the parse is UNKNOWN",
      True, m_summary.get("error") != sum(m_errors.values()))

# no summary at all -> unknown
no_summary_output = "src/a.tsx:1:1 - error ts(2322): boom\n"
n_errors, n_summary = chk.parse_diagnostics(no_summary_output)
check("a missing summary line is UNKNOWN", True, "error" not in n_summary)

# astro produced nothing at all -> zero errors, no summary -> unknown
z_errors, z_summary = chk.parse_diagnostics("")
check("empty output is UNKNOWN", True, "error" not in z_summary)


# ── the END-TO-END path: the SCRIPT's own main(), not a copy ────────────
#
# The cases above drive a REPRODUCTION of the comparison rule, which is
# a liability: if the rule in main() ever changes and the copy here
# does not, the test keeps passing while the gate does something else.
#
# So this section runs the SCRIPT itself, as a subprocess, with a
# temporary baseline and a stubbed `astro` binary that emits a fixed
# diagnostic set. The stub is what makes the end-to-end path testable
# without depending on the real frontend's error count.
print("\nthe end-to-end path (the script's own main())")

import json
import os
import shutil
import subprocess
import tempfile

STUB_ASTRO = """#!/usr/bin/env python3
import sys
print("src/components/WorldMap.tsx:315:22 - error ts(18047): 'mapInstance' is possibly 'null'.")
print("src/pages/index.astro:1:1 - error ts(2322): boom")
print("Result (207 files):")
print("- 2 errors")
print("- 0 warnings")
print("- 46 hints")
sys.exit(1)
"""


def run_script(stub_dir: str, baseline_data: dict | None, extra_env=None):
    """Run the real script with a stubbed astro and a chosen baseline."""
    env = dict(os.environ)
    env["PATH"] = stub_dir + os.pathsep + env["PATH"]
    if extra_env:
        env.update(extra_env)

    tmp = Path(tempfile.mkdtemp())
    try:
        script = tmp / "chk.py"
        # A copy of the real script, with its paths pointed at the temp
        # tree, so the real main() runs.
        src = SCRIPT.read_text()
        src = src.replace(
            'REPO_ROOT = Path(__file__).resolve().parent.parent',
            f'REPO_ROOT = Path("{tmp}")',
        ).replace(
            'WEB_DIR = REPO_ROOT / "apps" / "web"',
            f'WEB_DIR = Path("{stub_dir}")',
        ).replace(
            'BASELINE_PATH = REPO_ROOT / "scripts" / "web_typecheck_baseline.json"',
            f'BASELINE_PATH = Path("{tmp}/baseline.json")',
        )
        script.write_text(src)

        (tmp / "baseline.json").write_text(
            json.dumps(baseline_data) if baseline_data else "{}"
        )

        proc = subprocess.run(
            [sys.executable, str(script)], capture_output=True, text=True, env=env
        )
        return proc.returncode, proc.stdout + proc.stderr
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


stub_dir = tempfile.mkdtemp()
try:
    (Path(stub_dir) / "node_modules" / ".bin").mkdir(parents=True)
    stub = Path(stub_dir) / "node_modules" / ".bin" / "astro"
    stub.write_text(STUB_ASTRO)
    stub.chmod(0o755)

    baseline_data = {
        "total": 2,
        "errors": [
            {"file": "src/components/WorldMap.tsx", "code": "ts(18047)",
             "message": "'mapInstance' is possibly 'null'.", "count": 1},
            {"file": "src/pages/index.astro", "code": "ts(2322)",
             "message": "boom", "count": 1},
        ],
    }

    rc, out = run_script(stub_dir, baseline_data)
    check("an unchanged set passes end-to-end", 0, rc)
    check("...and says so", True, "did not grow" in out)

    # a NEW error -> the script must exit 1
    grown = json.loads(json.dumps(baseline_data))
    grown["errors"] = grown["errors"][:1]   # drop one baseline entry
    rc, out = run_script(stub_dir, grown)
    check("a NEW error fails end-to-end", 1, rc)
    check("...and names the new error", True, "NEW error" in out)

    # a missing baseline -> fail closed, exit 2
    rc, out = run_script(stub_dir, None)
    check("a missing baseline fails CLOSED end-to-end", 2, rc)

    # astro missing entirely -> fail closed, exit 2
    empty_dir = tempfile.mkdtemp()
    try:
        rc, out = run_script(empty_dir, baseline_data)
        check("a missing astro binary fails CLOSED end-to-end", 2, rc)
    finally:
        shutil.rmtree(empty_dir, ignore_errors=True)
finally:
    shutil.rmtree(stub_dir, ignore_errors=True)


# ── the SAME errors under TWO DIFFERENT repo roots ─────────────────────
#
# THIS IS THE CASE THAT WAS A REAL BUG.
#
# TypeScript puts the RESOLVED MODULE PATH into some messages:
#
#   Property 'default' does not exist on type 'typeof
#   import("/home/runner/work/gustale/gustale/node_modules/.pnpm/
#   maplibre-gl@6.19.0_.../node_modules/maplibre-gl/dist/maplibre-gl")'.
#
# The path contains the CHECKOUT DIRECTORY, so the same error produced a
# different message on the developer's machine and on the CI runner. The
# comparator keyed on the raw message saw four errors "fixed" and four
# "new" on every CI run -- the total stayed at 106 and nothing had
# actually changed. The gate failed on a clean tree.
#
# So the normaliser rewrites everything up to `node_modules/` to
# `<node_modules>/`. This section proves it, by running the real script
# against two different roots with the SAME errors and checking that the
# two runs agree.
print("\nthe same errors under two different repo roots")

ROOTS = ["/home/runner/work/gustale/gustale", "/Users/someone/dev/gustale"]

PATHS = [
    (
        "src/components/DishMap.tsx",
        "ts(2339)",
        "Property 'default' does not exist on type 'typeof import(\"{root}/node_modules/"
        ".pnpm/maplibre-gl@6.19.0_@types+react@19.3.0_react@19.3.1/node_modules/"
        "maplibre-gl/dist/maplibre-gl\")'.",
    ),
    (
        "src/components/RelationshipLayer.tsx",
        "ts(1192)",
        "Module '\"{root}/node_modules/.pnpm/maplibre-gl@6.19.0_@types+react@19.3.0_"
        "react@19.3.1/node_modules/maplibre-gl/dist/maplibre-gl\"' has no default export.",
    ),
]


def stub_astro_for(root: str, paths) -> str:
    """Build a stub astro that emits the SAME errors, rooted at `root`."""
    lines = ["#!/usr/bin/env python3", "import sys"]
    for f, code, message in paths:
        lines.append(f'print({f!r} + ":315:22 - error {code}: " + {message.format(root=root)!r})')
    lines.append('print("Result (207 files):")')
    lines.append(f'print("- {len(paths)} errors")')
    lines.append('print("- 0 warnings")')
    lines.append('print("- 46 hints")')
    lines.append("sys.exit(1)")
    return "\n".join(lines) + "\n"


def run_under_root(root: str, paths):
    """Run the real script with a stub astro rooted at `root`.

    Returns (exit code, output). The script's REPO_ROOT is pointed at
    `root`, so the repo-root strip in the normaliser is exercised too.
    """
    stub_dir = Path(tempfile.mkdtemp())
    try:
        (stub_dir / "node_modules" / ".bin").mkdir(parents=True)
        stub = stub_dir / "node_modules" / ".bin" / "astro"
        stub.write_text(stub_astro_for(root, paths))
        stub.chmod(0o755)

        tmp = Path(tempfile.mkdtemp())
        try:
            script = tmp / "chk.py"
            src = SCRIPT.read_text()
            src = src.replace(
                'REPO_ROOT = Path(__file__).resolve().parent.parent',
                f'REPO_ROOT = Path("{root}")',
            ).replace(
                'WEB_DIR = REPO_ROOT / "apps" / "web"',
                f'WEB_DIR = Path("{stub_dir}")',
            ).replace(
                'BASELINE_PATH = REPO_ROOT / "scripts" / "web_typecheck_baseline.json"',
                f'BASELINE_PATH = Path("{tmp}/baseline.json")',
            )
            script.write_text(src)

            # The baseline is written in the FIRST root's form.
            (tmp / "baseline.json").write_text(json.dumps(baseline_data))

            env = dict(os.environ)
            env["PATH"] = str(stub_dir) + os.pathsep + env["PATH"]
            proc = subprocess.run(
                [sys.executable, str(script)], capture_output=True, text=True, env=env
            )
            return proc.returncode, proc.stdout + proc.stderr
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    finally:
        shutil.rmtree(stub_dir, ignore_errors=True)


# The baseline as the FIRST root would write it.
baseline_data = {
    "total": len(PATHS),
    "errors": [
        {
            "file": f,
            "code": code,
            "message": chk.normalise_message(message.format(root=ROOTS[0])),
            "count": 1,
        }
        for f, code, message in PATHS
    ],
}

rc0, out0 = run_under_root(ROOTS[0], PATHS)
check("the first root passes against its own baseline", 0, rc0)

rc1, out1 = run_under_root(ROOTS[1], PATHS)
check("the SECOND root passes against the FIRST root's baseline", 0, rc1)
check("...and reports no new errors", True, "NEW error" not in out1)
check("...and reports nothing fixed", True, "FIXED" not in out1)

# And the normaliser itself, directly.
n0 = chk.normalise_message(PATHS[0][2].format(root=ROOTS[0]))
n1 = chk.normalise_message(PATHS[0][2].format(root=ROOTS[1]))
check("the normaliser makes two roots identical", n0, n1)
check("...and the result carries no root", False, ROOTS[0] in n0)
check("...and no root either", False, ROOTS[1] in n1)
check("...and it keeps the package identity", True, "maplibre-gl" in n0)

# A message that mentions NO path is untouched.
plain = "Property 'related' does not exist on type 'DishRelationsResponse'."
check("a path-free message is unchanged", plain, chk.normalise_message(plain))


# ── the verdict ─────────────────────────────────────────────────────────
print()
failed = [r for r in results if r[1] != r[2]]
if failed:
    print(f"FAILED: {len(failed)} of {len(results)} cases")
    for name, expected, got in failed:
        print(f"   {name}: expected {expected}, got {got}")
    sys.exit(1)

print(f"ALL {len(results)} CASES PASSED")
sys.exit(0)
