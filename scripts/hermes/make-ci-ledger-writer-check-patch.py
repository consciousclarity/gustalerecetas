#!/usr/bin/env python3
"""Build the CI patch for the ledger-writer check.

The GitHub App has no 'workflows' scope, so a change to
.github/workflows/ci.yml cannot be pushed by the agent. It ships as a
PATCH FILE that the owner applies, exactly as PR #189's
docs/ci-migrations-0050-0051.patch did.

The patch is generated (not hand-written) so it always matches the
workflow as it is at generation time, and so it can be regenerated
after the workflow moves.

Usage:
    python3 scripts/hermes/make-ci-ledger-writer-check-patch.py
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent.parent
WORKFLOW = REPO / ".github" / "workflows" / "ci.yml"
OUT = REPO / "docs" / "ci-ledger-writer-check.patch"

ANCHOR = """      - name: Every migration must be wrapped in a transaction
        run: |
          python3 scripts/test-check-migrations-are-transactional.py
          python3 scripts/check-migrations-are-transactional.py
"""

STEP = """
      # From 0070 on, a migration must NOT write the ledger.
      #
      # `public.gus_migrations_applied` is the GUS chain's index of
      # what has actually been applied to production. A migration that
      # writes its OWN row cannot do it correctly: a file cannot
      # contain its own sha256. So the row it writes carries a NULL
      # checksum, and somebody has to patch the checksum in afterwards,
      # out of band.
      #
      # That is exactly what happened. 0070 writes its own row with a
      # NULL sha256. 0067 writes its own row under the name the file
      # had BEFORE it was renumbered, so the ledger claimed one
      # migration twice and collided with the real 0065 -- and 0069
      # exists ONLY to repair the row 0067 wrote for itself.
      #
      # The convention the owner decided on 2026-11-24:
      #
      #     THE APPLY PROCEDURE WRITES THE LEDGER ROW.
      #     THE MIGRATION NEVER DOES.
      #
      # After a successful apply the procedure inserts exactly one row
      # carrying the sha256 of the file AS APPLIED, then runs
      # scripts/check-live-ledger.py --live.
      #
      # The test comes FIRST, and it is the point: the checker must be
      # able to FAIL. A gate that cannot fail is not a gate.
      - name: From 0070 on, a migration must not write the ledger
        run: |
          python3 scripts/test-check-migrations-do-not-write-the-ledger.py
          python3 scripts/check-migrations-do-not-write-the-ledger.py
"""

HEADER = """From 0000000000000000000000000000000000000000 Mon Sep 17 00:00:00 2001
From: Hermes Agent <hermes-agent@users.noreply.github.com>
Date: {date}
Subject: [PATCH] ci: from 0070 on, a migration must not write the ledger

The CI step that runs the ledger-writer check.

THIS COMMIT NEEDS A HUMAN. The GitHub App has no 'workflows' scope and
cannot push it. Apply it with:

    git apply docs/ci-ledger-writer-check.patch

The check:

  * fails the build if any migration from 0070 on INSERTs into (or
    UPDATEs or DELETEs from) public.gus_migrations_applied;
  * allows a migration to READ the table -- a proof that counts the
    ledger row is a read, not a write;
  * has a test that proves it can FAIL, and the test comes FIRST in
    the step, for the same reason the transactional check's does. One
    of the test's cases is a VERBATIM copy of the statement that
    shipped in 0070, so it proves the check catches the real thing.

The pre-0070 migrations that write the ledger are named explicitly,
each with its reason, in
scripts/check-migrations-do-not-write-the-ledger.py. They are applied
and frozen (Rule 11), so they are not rewritten. The list is frozen: it
only ever shrinks.
"""


def main() -> int:
    text = WORKFLOW.read_text(encoding="utf-8")
    if ANCHOR not in text:
        print("FAIL: the anchor step was not found in the workflow.", file=sys.stderr)
        print("The workflow has moved; regenerate this patch against it.", file=sys.stderr)
        return 1
    if "check-migrations-do-not-write-the-ledger.py" in text:
        print("FAIL: the workflow already runs the ledger-writer check.", file=sys.stderr)
        return 1

    new_text = text.replace(ANCHOR, ANCHOR + STEP, 1)

    # Write the patched workflow to a temp file and let `git diff` make
    # the patch, so the hunks are real and `git apply` will accept it.
    import tempfile

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp) / "ci.yml"
        tmp_path.write_text(new_text, encoding="utf-8")
        result = subprocess.run(
            [
                "git",
                "diff",
                "--no-index",
                "--src-prefix=a/",
                "--dst-prefix=b/",
                "--",
                str(WORKFLOW.relative_to(REPO)),
                str(tmp_path),
            ],
            cwd=REPO,
            capture_output=True,
            text=True,
        )
        diff = result.stdout

    # `git diff --no-index` names the temp file on the b/ side. Rewrite
    # it to the real path so `git apply` works from the repo root.
    diff = re.sub(r"b/tmp/[^ \t\n]+/ci\.yml", "b/.github/workflows/ci.yml", diff)
    diff = diff.replace(
        "diff --git a/.github/workflows/ci.yml b/tmp/",
        "diff --git a/.github/workflows/ci.yml b/.github/workflows/ci.yml",
    )

    from datetime import datetime

    header = HEADER.format(date=datetime.now().strftime("%a %d %b %Y %H:%M:%S %z"))
    OUT.write_text(header + "\n" + diff, encoding="utf-8")

    print(f"wrote {OUT.relative_to(REPO)} ({OUT.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
