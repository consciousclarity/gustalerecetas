#!/usr/bin/env python3
"""The manifest validator must be able to FAIL.

WHY THIS IS SEPARATE
--------------------
`scripts/validate-migration-manifest.py` is a gate. A gate that cannot
fail is worse than no gate, because it looks like a gate that is passing.

So this file drives the validator with the cases that MUST be caught, and
proves it catches them. The cases are written to a TEMPORARY directory
and checked through the validator's own functions, so the repository is
never modified.

The cases:

  1. a migration file that is not in the manifest   -> CAUGHT
  2. a manifest entry with no file on disk          -> CAUGHT
  3. the same migration listed twice                -> CAUGHT
  4. a phase that is not one of the three           -> CAUGHT
  5. phases that interleave (chain before data)    -> CAUGHT
  6. a manifest whose order differs from the chain  -> CAUGHT
  7. a manifest that is not valid TOML-ish          -> CAUGHT
  8. an unknown table name                         -> CAUGHT
  9. a key set twice in one table                  -> CAUGHT
 10. a value that is not a quoted string           -> CAUGHT

Case 1 is the important one. It is the bug this whole change exists
for: `0064_reconcile_the_ledger.sql` was merged into main by PR #277 and
was in NONE of the three migration lists, so no CI database, no nightly
database and no local database ever ran it. Nothing caught that, because
the old check compared the three lists to EACH OTHER and all three were
missing the same file.

Case 10 guards against a false positive that would be as damaging as a
false negative: a manifest whose values were not quoted would parse as
something else, and the list would silently change.
"""

from __future__ import annotations

import importlib.util
import shutil
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent

spec = importlib.util.spec_from_file_location(
    "validate_migration_manifest", HERE / "validate-migration-manifest.py"
)
assert spec is not None
assert spec.loader is not None
validator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validator)


class Case:
    """One thing the manifest must be able to say is wrong."""

    def __init__(self, name: str, expect: str) -> None:
        self.name = name
        self.expect = expect


def _write(root: Path, rel: str, text: str) -> None:
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)


def build_repo(tmp: Path, manifest: str, migrations: dict[str, str]) -> Path:
    """A throwaway repository the validator can be pointed at."""
    _write(tmp, "db/migrations/MANIFEST.toml", manifest)
    for name, body in migrations.items():
        _write(tmp, f"db/migrations/{name}", body)
    return tmp


def problems_for(tmp: Path, manifest: str, migrations: dict[str, str]) -> list[str]:
    """The problems the validator reports for this repository."""
    repo = build_repo(tmp, manifest, migrations)
    entries = validator.parse_manifest(repo.joinpath("db/migrations/MANIFEST.toml").read_text())
    # The chain script is not copied into the throwaway repository, so the
    # order check has nothing to compare against and says nothing. That is
    # correct: the order check is about the REAL chain script.
    return validator.collect_problems(repo, entries, chain=None)


def parse_error(manifest: str) -> str:
    """The message the parser gives for a manifest it cannot read."""
    try:
        validator.parse_manifest(manifest)
    except validator.ManifestError as exc:
        return str(exc)
    return ""


def main() -> int:
    failures: list[str] = []
    checks = 0

    def check(name: str, ok: bool, detail: str = "") -> None:
        nonlocal checks
        checks += 1
        if not ok:
            failures.append(f"  {name}: {detail}")

    # ── 1. a migration file that is not in the manifest ──────────────────
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        problems = problems_for(
            tmp,
            manifest='[[migration]]\nfile = "db/migrations/a.sql"\nphase = "schema"\n',
            migrations={"a.sql": "-- a\n", "b.sql": "-- b\n"},
        )
        check(
            "a migration file that is not in the manifest is caught",
            any("b.sql" in p for p in problems),
            f"problems were {problems}",
        )

    # ── 2. a manifest entry with no file on disk ────────────────────────
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        problems = problems_for(
            tmp,
            manifest='[[migration]]\nfile = "db/migrations/missing.sql"\nphase = "schema"\n',
            migrations={},
        )
        check(
            "a manifest entry with no file on disk is caught",
            any("missing.sql" in p for p in problems),
            f"problems were {problems}",
        )

    # ── 3. the same migration listed twice ──────────────────────────────
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        problems = problems_for(
            tmp,
            manifest=(
                '[[migration]]\nfile = "db/migrations/a.sql"\nphase = "schema"\n'
                '[[migration]]\nfile = "db/migrations/a.sql"\nphase = "chain"\n'
            ),
            migrations={"a.sql": "-- a\n"},
        )
        check(
            "a migration listed twice is caught",
            any("twice" in p for p in problems),
            f"problems were {problems}",
        )

    # ── 4. a phase that is not one of the three ─────────────────────────
    msg = parse_error(
        '[[migration]]\nfile = "db/migrations/a.sql"\nphase = "whatever"\n'
    )
    check(
        "an unknown phase is caught",
        "phase" in msg and "whatever" in msg,
        f"the message was {msg!r}",
    )

    # ── 5. phases that interleave ───────────────────────────────────────
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        problems = problems_for(
            tmp,
            manifest=(
                '[[migration]]\nfile = "db/migrations/a.sql"\nphase = "schema"\n'
                '[[migration]]\nfile = "db/migrations/b.sql"\nphase = "chain"\n'
                '[[migration]]\nfile = "db/migrations/c.sql"\nphase = "data"\n'
            ),
            migrations={"a.sql": "-- a\n", "b.sql": "-- b\n", "c.sql": "-- c\n"},
        )
        check(
            "phases that interleave are caught",
            any("phase" in p.lower() for p in problems),
            f"problems were {problems}",
        )

    # ── 6. a manifest whose order differs from the chain ────────────────
    #
    # This one uses a throwaway chain script that applies two migrations
    # in the OPPOSITE order to the manifest, so the check has something
    # real to disagree about.
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        repo = build_repo(
            tmp,
            manifest=(
                '[[migration]]\nfile = "db/migrations/a.sql"\nphase = "chain"\n'
                '[[migration]]\nfile = "db/migrations/b.sql"\nphase = "chain"\n'
            ),
            migrations={"a.sql": "-- a\n", "b.sql": "-- b\n"},
        )
        _write(
            repo,
            "scripts/ci-migration-chain.sh",
            "MIGRATION_A=db/migrations/a.sql\n"
            "MIGRATION_B=db/migrations/b.sql\n"
            'run_pg -f - < "$MIGRATION_B"\n'
            'run_pg -f - < "$MIGRATION_A"\n',
        )
        entries = validator.parse_manifest(repo.joinpath("db/migrations/MANIFEST.toml").read_text())
        problems = validator.collect_problems(
            repo, entries, chain=repo / "scripts" / "ci-migration-chain.sh"
        )
        check(
            "a manifest whose order differs from the chain is caught",
            any("order" in p.lower() for p in problems),
            f"problems were {problems}",
        )

    # ── 7. a manifest that is not valid ─────────────────────────────────
    msg = parse_error("this is not a manifest\n")
    check("a manifest that is not valid is caught", bool(msg), f"the message was {msg!r}")

    # ── 8. an unknown table name ────────────────────────────────────────
    msg = parse_error('[[something_else]]\nfile = "db/migrations/a.sql"\nphase = "schema"\n')
    check(
        "an unknown table name is caught",
        "something_else" in msg,
        f"the message was {msg!r}",
    )

    # ── 9. a key set twice in one table ─────────────────────────────────
    msg = parse_error(
        '[[migration]]\nfile = "db/migrations/a.sql"\nfile = "db/migrations/b.sql"\nphase = "schema"\n'
    )
    check("a key set twice is caught", "twice" in msg, f"the message was {msg!r}")

    # ── 10. a value that is not a quoted string ─────────────────────────
    msg = parse_error("[[migration]]\nfile = db/migrations/a.sql\nphase = \"schema\"\n")
    check(
        "an unquoted value is caught",
        "quoted" in msg,
        f"the message was {msg!r}",
    )

    # ── the real repository's manifest must pass ────────────────────────
    entries = validator.parse_manifest(validator.MANIFEST.read_text())
    check(
        "the repository's own manifest parses",
        len(entries) > 0,
        "the manifest parsed to nothing",
    )
    on_disk = {
        f"db/migrations/{p.name}" for p in validator.MIGRATIONS_DIR.glob("*.sql")
    }
    missing = on_disk - {file for file, _ in entries}
    check(
        "every migration on disk is in the manifest",
        not missing,
        f"missing: {sorted(missing)}",
    )
    check(
        "the manifest's order matches the chain script's order",
        not validator.check_against_chain(entries),
        f"problems were {validator.check_against_chain(entries)}",
    )

    if failures:
        print(f"FAIL: {len(failures)} of {checks} manifest validator checks failed")
        for line in failures:
            print(line)
        return 1

    print(f"Manifest validator: {checks} checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
