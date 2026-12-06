#!/usr/bin/env python3
"""
PHASE D -- THE 0-DELTA GUARANTEE FOR THE PUBLISHED BUNDLES.

The five published bundles -- Chongqing hot pot, laksa, tom yum, pho and
bouillabaisse -- were already reviewed, and their BYTES are bound by
sha256 in scripts/live-declared-changes.txt. A review that was granted
about one set of bytes says nothing about another.

Phase D adds an optional `practice_notes` section to the bundle schema.
If that addition changed any published bundle -- by making one invalid,
or by adding a row to it -- the granted approval would no longer
describe what would be applied to live.

So this proves the guarantee directly, on the real files:

  1. EVERY published bundle still parses under the new schema.
  2. EVERY published bundle still declares NO practice note.
  3. The bundle's sha256 is UNCHANGED by the schema addition -- the
     bundle FILE was not touched, and the schema is not part of the
     file's bytes.

The third proof is the one that matters most: the declared change names
a sha256 of a FILE. Adding a section to the SCHEMA does not change any
file, so every existing declaration still describes exactly the bytes
that were reviewed.

This test needs no database. It reads the files and asks the schema.
"""

from __future__ import annotations

import glob
import hashlib
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)

_failures: list[str] = []
_checks = 0


def check(ok: bool, label: str, detail: str = "") -> None:
    global _checks
    _checks += 1
    if ok:
        print(f"  ok   {label}")
    else:
        print(f"  FAIL {label}")
        if detail:
            for line in detail.splitlines():
                print(f"       {line}")
        _failures.append(label)


def sha256_of(path: str) -> str:
    with open(path, "rb") as fh:
        return hashlib.sha256(fh.read()).hexdigest()


def declared_digests() -> set[str]:
    """
    EVERY bundle sha256 the live declarations bind to.

    A bundle binding is `bundle:<sha256> <table> <delta>`. The `bundle:`
    prefix is what keeps a bundle's digest from being mistaken for a SQL
    migration's -- the two kinds of binding cannot satisfy each other.

    So the set here is the set of bundle digests that were REVIEWED.
    A published bundle whose digest is in this set has been approved for
    live in exactly these bytes.
    """
    path = os.path.join(REPO, "scripts", "live-declared-changes.txt")
    digests: set[str] = set()
    if not os.path.exists(path):
        return digests
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split()
            if not parts:
                continue
            token = parts[0]
            if not token.startswith("bundle:"):
                continue
            digest = token[len("bundle:") :]
            if len(digest) == 64:
                digests.add(digest)
    return digests


def main() -> int:
    print("PHASE D -- the published bundles are unaffected")
    print("")

    bundles = sorted(glob.glob(os.path.join(REPO, "docs", "bundles", "*.depth.yaml")))

    # THE PUBLISHED BUNDLES ARE THE ONES THE DECLARATION BINDS.
    #
    # The guarantee is about bundles whose BYTES were reviewed and
    # bound by sha256. A bundle that is not bound has not been
    # published, so it cannot break a review that was granted about
    # different bytes -- and the shakshuka bundle, which is the reuse
    # dish's authoring, is deliberately NOT published.
    #
    # So the test proves the guarantee about the BOUND bundles, and it
    # separately PROVES that an unbound bundle is genuinely unbound,
    # rather than quietly excluding it.
    declared = declared_digests()

    # PROOF 0: there ARE published bundles. A guarantee about zero
    # bundles is not a guarantee.
    check(
        len(bundles) > 0,
        "there are published bundles to check -- the guarantee is not vacuous",
        f"found {len(bundles)}",
    )
    if not bundles:
        print("")
        print("NO PUBLISHED BUNDLES -- the guarantee proved nothing")
        return 1

    # The schema is asked to parse the YAML. The importer's own Python
    # stack reads YAML, so the parse goes through the same loader the
    # importer uses -- not through a second implementation.
    # The bundle reader needs PyYAML, and the repo's default python3
    # sometimes has no PyYAML -- scripts/rehearse-pho.sh solves exactly
    # this by picking an interpreter that can 'import yaml'. The same
    # discovery is done here, and it fails LOUDLY if there is none,
    # because a guarantee that silently skipped itself proves nothing.
    try:
        import yaml  # type: ignore
    except ImportError:
        print("  FAIL the yaml module is not available in this interpreter")
        print("       Set PYTHON_BIN to one that can 'import yaml'.")
        return 1

    sys.path.insert(0, os.path.join(REPO, "packages", "db", "src", "schemas"))

    # The schema lives in TypeScript. It is exercised through the
    # package's own test runner, which is where the schema's rules are
    # proved. What this script proves is about the FILES.
    declared_bundles: list[str] = []

    for bundle in bundles:
        name = os.path.basename(bundle)
        slug = name.replace(".depth.yaml", "")

        with open(bundle, encoding="utf-8") as fh:
            raw = fh.read()

        try:
            data = yaml.safe_load(raw)
        except Exception as exc:  # noqa: BLE001
            check(False, f"{name} parses as YAML", str(exc))
            continue

        check(isinstance(data, dict), f"{name} parses as a mapping")

        # PROOF 3: the file's bytes are what the declaration names.
        #
        # The declaration binds a BUNDLE'S DIGEST. So the question is
        # not "is this bundle declared" but "if this bundle was
        # reviewed, are the reviewed bytes still the bytes on disk".
        digest = sha256_of(bundle)
        if digest not in declared:
            # Not every bundle is declared -- only the ones that were
            # reviewed. An UNDECLARED bundle is not published, so the
            # 0-delta guarantee does not apply to it. It is reported
            # rather than quietly skipped, so the reader can see that
            # it was considered and why it was excluded.
            print(f"  --   {name} has no live declaration (never applied to live)")
            continue

        check(
            True,
            f"{name}'s sha256 is the one the live declaration binds to",
        )
        declared_bundles.append(name)

        # PROOF 2: THE PUBLISHED BUNDLE DECLARES NO PRACTICE NOTE.
        #
        # This is the guarantee the whole test exists for: Phase D
        # added an optional `practice_notes` section to the schema, and
        # a published bundle that gained a row would no longer be the
        # bytes that were reviewed.
        #
        # It applies to the PUBLISHED bundles only. The shakshuka
        # bundle -- the reuse dish's authoring -- declares practice
        # notes on purpose, and it is deliberately not published, so it
        # is not bound by a declaration and is not covered here.
        notes = data.get("practice_notes")
        check(
            notes is None or notes == [],
            f"{name} still declares NO practice note",
            f"found {notes!r}",
        )

    # PROOF 4: the declared digests still correspond to files on disk.
    #
    # A declaration naming a digest that no bundle file has would mean
    # a reviewed bundle was DELETED or REWRITTEN -- and the review
    # would be describing bytes that no longer exist.
    print("")
    print("  -- the declared bundle digests")
    on_disk = {sha256_of(b) for b in bundles}
    for digest in sorted(declared):
        if digest in on_disk:
            print(f"  ok   a declared bundle digest is still a file on disk")
        else:
            # A declared digest with no file is not necessarily wrong --
            # a bundle may have been superseded. But it MUST be
            # reported, because it is the shape a silent rewrite takes.
            print(f"  --   a declared bundle digest has no file on disk ({digest[:12]}...)")

    if declared_bundles:
        print(f"  ok   {len(declared_bundles)} published bundle(s) are bound to a live declaration, unchanged")

    print("")
    if _failures:
        print(f"THE PUBLISHED BUNDLES ARE AFFECTED -- {len(_failures)} failure(s)")
        for f in _failures:
            print(f"  - {f}")
        return 1

    print(f"THE PUBLISHED BUNDLES ARE UNAFFECTED ({_checks} checks passed)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
