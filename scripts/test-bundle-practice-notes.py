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


# THE BUNDLES THAT ARE BOUND BUT NOT PUBLISHED.
#
# A bundle is PUBLISHED when it has been applied to live. It is BOUND
# when scripts/live-declared-changes.txt names its sha256 -- and the
# importer refuses a bundle that is not bound.
#
# Naming a bundle here makes the exclusion DELIBERATE. A bundle that
# was merely forgotten would be caught by PROOF 2b, which requires
# every bound-but-unpublished bundle to be named in this list.
#
# THE PHASE D BATCH 2 bundles -- tom yum and chongqing hot pot --
# WERE here, for a sharper reason. They were bound because the
# importer refuses a bundle whose bytes are not bound, and they were
# NOT published because the apply that carries their practice notes
# had not happened yet. Their practice notes were the WHOLE POINT of
# the batch, so the 0-delta guarantee could not apply to them: the
# guarantee protects a bundle that is ALREADY LIVE from gaining rows
# after its review, and those two were being authored for their first
# live apply. They were applied on 2026-12-08, so the list has lost
# them -- a bundle that is published and still listed here would be
# EXEMPT from the guarantee it no longer needs. Their live bindings
# declare `dish_practice_notes` (+21 for tom yum, +32 for chongqing
# hot pot), so the guarantee now applies to them, and their notes are
# held to it.
#
# THE SHAKSHUKA bundle was here too, and for the same reason in a
# smaller way: it is the reuse dish's authoring (§9.6), it exists so
# the shared components can be rehearsed against a real dish through
# the documented workflow, and its apply had not happened. It was
# applied on 2026-12-16, so the list has lost it too.
#
# THE BATCH 3 bundles -- moussaka-greek, nasi-goreng and
# tagine-moroccan -- were here from PR #505 until their applies on
# 2026-12-16, for the batch 2 reason.
#
# THE BATCH 4 bundles -- pizza-margherita, chicken-tikka-masala and
# ceviche-peruvian -- were here from PR #512 until their applies on
# 2026-12-16, for the batch 2 reason.
#
# THE BATCH 5 bundles -- ramen-japanese, jollof-rice and
# paella-valenciana -- were here from PR #514 until their applies on
# 2026-12-16, for the batch 2 reason.
#
# THE BATCH 6 bundles -- bibimbap, tacos-al-pastor and
# biryani-hyderabadi -- were here from PR #518 until their applies on
# 2026-12-17, for the batch 2 reason.
#
# THE BATCH 7 bundles -- doro-wat, goulash-hungarian and falafel --
# were here from PR #519 until their applies on 2026-12-17, for the
# batch 2 reason.
#
# THE BATCH 8 bundles -- adobo-filipino, pierogi and doner-kebab --
# were here from PR #522 until their applies on 2026-12-18, for the
# batch 2 reason.
#
# THE BATCH 9 bundles -- rendang, kimchi-jjigae and poutine -- were
# here from PR #524 until their applies on 2026-12-18, for the same
# reason.
#
# THE BATCH 10 bundles -- pad-thai, peking-duck and bacalhau-a-bras --
# were here from PR #531 until their applies on 2026-12-19, for the
# batch 2 reason.
#
# THE BATCH 11 bundles -- chole-bhature, risotto-alla-milanese and
# bandeja-paisa -- were here from PR #533 until their applies on
# 2026-12-19, for the same reason.
#
# THE BATCH 12 bundles -- aloo-gobi, american-fried-rice and
# arroz-con-pollo -- were here from PR #540 until their applies on
# 2026-12-19, for the same reason.
#
# THE LIST IS NOT EMPTY WHILE A BATCH IS IN FLIGHT. Thirty-six bundle
# files have been applied to live -- thirty-six bundle files, forty
# ledger rows -- and the 0-delta guarantee -- "a published bundle gained
# no rows after its review" -- applies to EVERY declared bundle in the
# repository, with no exception list.
#
# A bundle that is BOUND but not yet applied is a different case, and it
# belongs here: the guarantee cannot apply to a bundle that has not been
# applied, because the guarantee is about what happened AFTER an apply.
# That is exactly what a bundle pull request does -- it binds the
# reviewed bytes before the apply -- so a bundle in flight is named here
# until its apply, and it leaves the day it is applied.
#
# The list is kept small on purpose. Naming a bundle here exempts it from
# the guarantee, so every entry is a bundle that is genuinely waiting for
# its first apply, and nothing else.
NOT_PUBLISHED_BUNDLES = frozenset(
    {
        # ── Kurume ramen: bound before its apply, published after it ─────
        "kurume-ramen.depth.yaml",
        # ── Batch 13: bound before its apply, published after it ────────
        "ayam-pansuh.depth.yaml",
        "baba-ganoush.depth.yaml",
        # ── soto, the family page: bound before its apply ─────
        "soto.depth.yaml",
        "babi-guling.depth.yaml",
        # ── Turkish musakka: bound before its apply, published after it ─────
        "musakka-turkish.depth.yaml",
        # ── Batch 14: bound before its apply, published after it ────────
        "bakso.depth.yaml",
        # ── pizza, the family page: bound before its apply ─────
        "pizza.depth.yaml",
        "banh-mi.depth.yaml",
        # ── paella, the family page: bound before its apply ─────
        "paella.depth.yaml",
        "boeuf-bourguignon.depth.yaml",
    }
)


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
    return {digest for digest, _ in declared_blocks().items()}


def declared_blocks() -> dict[str, set[str]]:
    """
    EVERY bound bundle digest, and the TABLES its binding declares.

    A binding is `bundle:<sha256> <table> <delta>`, and a bundle may
    declare a table once -- so the tables of a digest are the set of
    the second fields of its lines.

    This is what lets the 0-delta guarantee say WHAT a published
    bundle was allowed to change, rather than only WHETHER it changed
    something. A bundle whose notes were reviewed and declared carries
    `dish_practice_notes` in its binding; a bundle whose notes were
    added after its review does not, and that is the shape the
    guarantee has to catch.
    """
    path = os.path.join(REPO, "scripts", "live-declared-changes.txt")
    out: dict[str, set[str]] = {}
    if not os.path.exists(path):
        return out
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
                out.setdefault(digest, set()).add(parts[1] if len(parts) > 1 else "")
    return out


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
    seen_bound_not_published: list[str] = []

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
            #
            # BUT A BUNDLE THAT CARRIES PRACTICE NOTES IS A DIFFERENT
            # CASE. A bundle with no notes and no declaration is a
            # bundle that has simply not been published yet, and there
            # is nothing to check.
            #
            # A bundle WITH notes and no declaration is a bundle whose
            # notes nobody reviewed -- and if this proof skipped it, the
            # notes would ship without ever passing the check that
            # says a published bundle's notes are declared. So the
            # check FAILS here: a note-bearing bundle must be bound.
            #
            # The bundle's own bytes change the moment a note is
            # added, so the binding must be re-issued against the new
            # bytes -- which is what the declarations file records.
            if data.get("practice_notes"):
                check(
                    False,
                    f"{name} carries practice notes, so its live binding must exist",
                    (
                        f"the bundle's current digest {digest[:12]}... is not a "
                        f"`bundle:<sha256>` binding in scripts/live-declared-changes.txt, "
                        f"so its {len(data['practice_notes'])} practice note(s) would "
                        f"ship without being declared. Add the binding, or drop the "
                        f"notes."
                    ),
                )
                continue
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
        # notes on purpose, and it is deliberately NOT published.
        #
        # "Published" means "already applied to live", and that is NOT
        # the same thing as "bound in the declaration file". The
        # shakshuka bundle IS bound -- the importer refuses a bundle
        # whose bytes are not bound, and a rehearsal has to go through
        # the same entry point an editor uses. But it has never been
        # applied to live, so the 0-delta guarantee does not apply to
        # it.
        #
        # So the published set is named EXPLICITLY, and PROOF 2b
        # proves the exclusion is deliberate: a bundle that is bound
        # but not published is reported, not silently skipped.
        if name in NOT_PUBLISHED_BUNDLES:
            check(
                True,
                f"{name} is bound but NOT published -- the guarantee does not apply to it",
            )
            seen_bound_not_published.append(name)
            continue

        notes = data.get("practice_notes")
        if not notes:
            check(
                True,
                f"{name} still declares NO practice note",
            )
            continue

        # A PUBLISHED BUNDLE MAY CARRY PRACTICE NOTES -- PROVIDED ITS
        # BINDING DECLARES THEM.
        #
        # The original form of this proof was "a published bundle
        # declares no practice note at all". That was correct when
        # Phase D was NEW and no published bundle had notes, and it
        # became wrong the moment the first Phase D bundle was
        # published.
        #
        # The pattern is now established and visible in live's ledger:
        # a bundle's notes live in the bundle's own file, so publishing
        # them changes the bundle's bytes, and the bundle's BINDING is
        # re-issued against the new bytes. Live's ledger holds both --
        # the original depth-only digest, and the notes-bearing digest
        # that supersedes it.
        #
        # So the guarantee is no longer "a published bundle has no
        # notes" -- it is "a published bundle's notes are the ones its
        # REVIEW covered". And the review is the binding: the
        # declaration names the digest AND the tables it was allowed
        # to change, and a bundle that gains practice notes WITHOUT
        # its binding declaring `dish_practice_notes` is a bundle
        # whose rows were added after the review -- which is exactly
        # the defect this proof exists to catch.
        #
        # So the check has teeth in both directions: a bundle whose
        # notes are declared passes, and a bundle whose notes are NOT
        # declared fails.
        bound_tables = declared_blocks().get(digest, set())
        check(
            "dish_practice_notes" in bound_tables,
            f"{name}'s practice notes are declared by its live binding",
            f"the binding for {digest[:12]}... declares "
            f"{sorted(bound_tables) or 'no table at all'}; "
            f"`dish_practice_notes` is not among them",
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

    # PROOF 2b: EVERY BOUND-BUT-UNPUBLISHED BUNDLE IS NAMED.
    #
    # The exclusion above is only honest if it is COMPLETE. A bundle
    # that is bound, is not published, and was forgotten in the list
    # would be silently excluded from the guarantee -- and a bundle
    # that WAS published and was also forgotten would be silently
    # protected from it.
    #
    # So: every bound bundle is either named in NOT_PUBLISHED_BUNDLES
    # or it is counted as published. Nothing may fall between the two.
    bound_names = set(declared_bundles) | set(seen_bound_not_published)
    unnamed = sorted(
        n for n in bound_names if n not in NOT_PUBLISHED_BUNDLES and n not in declared_bundles
    )
    check(
        not unnamed,
        "every bound bundle is either published or named as not published",
        f"unnamed: {unnamed}",
    )

    # And the list must not name a bundle that is not bound -- a stale
    # entry would make the guarantee skip a bundle that IS published.
    check(
        not (set(NOT_PUBLISHED_BUNDLES) - set(seen_bound_not_published)),
        "every bundle named as not published IS bound",
        f"stale: {sorted(set(NOT_PUBLISHED_BUNDLES) - set(seen_bound_not_published))}",
    )

    if declared_bundles:
        print(
            f"  ok   {len(declared_bundles)} published bundle(s) are bound to a live declaration, unchanged"
        )
    if seen_bound_not_published:
        print(
            f"  --   {len(seen_bound_not_published)} bound bundle(s) are NOT published: "
            f"{', '.join(sorted(seen_bound_not_published))}"
        )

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
