#!/usr/bin/env python3
"""Fail the build if a workflow VALUE that contains a `${{ }}` expression is too long.

WHAT THIS IS
------------
GitHub rejects a workflow whose any single VALUE contains a `${{ }}`
expression and is longer than 21,000 characters. The rejection is silent
about the cause: the workflow file is accepted by the API, the push
succeeds, the PR looks fine -- and then the Actions run is created with
ZERO JOBS and concludes `failure`.

That is exactly what happened to `ci.yml` on 2026-11-28. The deploy
step's `script:` was 21,359 characters and interpolated four expressions
inline. The commit before it was 20,190 characters and ran green. The
difference between "green" and "no jobs at all" was 1,169 characters.

`actionlint` does NOT catch this. It validates syntax and expressions; it
does not model GitHub's size limits on workflow values.

WHAT IT CHECKS
--------------
Every string value in every `.github/workflows/*.yml`:

  * it contains at least one `${{ }}` expression, AND
  * it is longer than the limit.

The limit used here is 20,000 characters, which is BELOW GitHub's
21,000. The gap is deliberate: the limit is not documented anywhere
stable, and a value sitting at 20,500 would pass today and fail after
one more comment is added. The check must fail while the value can still
be fixed.

WHY THE FIX IS "MOVE THE EXPRESSIONS OUT"
-----------------------------------------
A value with no expression in it has no size limit. A value WITH an
expression has the 21,000 limit. So the fix is not to shorten the
script -- it is to move every `${{ }}` out of the long value and into
the job's `env:`, where the value is short, and pass it to the script
through the step's `envs:` allow-list. The script then reads a plain
shell variable and contains no expression at all.

WHAT IT DOES NOT DO
--------------------
It does not fail a long value that contains NO expression. A 30,000
character script with no `${{ }}` in it is accepted by GitHub and must
not be blocked by this guard.

EXIT CODES
----------
    0  every expression-bearing value is within the limit
    1  at least one expression-bearing value is over the limit
"""

from __future__ import annotations

import os
import sys

# GitHub's own limit is 21,000. We check at 20,000 so a value that
# passes today cannot fail after one more line is added.
MAX_EXPRESSION_VALUE = 20_000

# The limit only applies to values that carry an expression.
EXPRESSION_MARKER = "${{"

WORKFLOW_DIR = os.path.join(".github", "workflows")


def collect_expression_values(node, path: str, found: list[tuple[str, str]]) -> None:
    """Walk a parsed workflow and collect (path, value) for expression-bearing strings."""
    if isinstance(node, dict):
        for key, child in node.items():
            collect_expression_values(child, f"{path}.{key}", found)
    elif isinstance(node, list):
        for index, child in enumerate(node):
            collect_expression_values(child, f"{path}[{index}]", found)
    elif isinstance(node, str):
        if EXPRESSION_MARKER in node:
            found.append((path, node))


def parse_workflow(path: str):
    """Parse one workflow file. Returns the parsed doc, or raises."""
    import yaml  # imported here so the failure message names the real problem

    with open(path, "r", encoding="utf-8") as handle:
        return yaml.safe_load(handle)


def main() -> int:
    if not os.path.isdir(WORKFLOW_DIR):
        print(f"ERROR: no {WORKFLOW_DIR} directory -- run this from the repo root")
        return 1

    workflows = sorted(
        os.path.join(WORKFLOW_DIR, name)
        for name in os.listdir(WORKFLOW_DIR)
        if name.endswith((".yml", ".yaml"))
    )
    if not workflows:
        print(f"ERROR: no workflow files in {WORKFLOW_DIR}")
        return 1

    violations: list[tuple[str, str, int]] = []

    for workflow in workflows:
        try:
            document = parse_workflow(workflow)
        except Exception as exc:  # noqa: BLE001 -- report and keep going
            print(f"ERROR: could not parse {workflow}: {exc}")
            return 1
        if document is None:
            continue

        found: list[tuple[str, str]] = []
        collect_expression_values(document, workflow, found)
        for path, value in found:
            length = len(value)
            if length > MAX_EXPRESSION_VALUE:
                violations.append((path, value, length))

    if violations:
        print("FAIL: a workflow value carrying a `${{ }}` expression is too long.")
        print("")
        print(f"GitHub rejects any workflow VALUE longer than 21,000 characters")
        print(f"when it contains an expression. This guard fails at")
        print(f"{MAX_EXPRESSION_VALUE:,} characters, below that, so a value that")
        print("passes today cannot fail after one more line is added.")
        print("")
        for path, _value, length in violations:
            print(f"  {length:,} characters  {path}")
        print("")
        print("THE FIX: move every `${{ }}` OUT of that value and into the job's")
        print("`env:` as a short variable, then pass it to the script through the")
        print("step's `envs:` allow-list. The script reads a plain shell variable")
        print("and carries no expression, so it has no size limit at all.")
        print("")
        print("A value with NO expression is not affected by this limit.")
        return 1

    print(
        f"OK: no expression-bearing workflow value is over {MAX_EXPRESSION_VALUE:,} characters."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
