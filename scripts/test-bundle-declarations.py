#!/usr/bin/env python3
"""The BUNDLE binding kind, and the proof that it cannot cross lanes.

This section is appended to `scripts/test-live-declared-changes.py`'s
neighbourhood by the gate-extension PR. It is written as a standalone
runnable file as well, so it can be run on its own:

    python3 scripts/test-bundle-declarations.py

WHAT THIS PROVES
----------------
A bundle is DATA. A migration is SQL. They are authorized by two
DIFFERENT kinds of binding, in the SAME declaration file:

    <64 hex>          <table> <delta>   # a SQL migration
    bundle:<64 hex>   <table> <delta>   # a data bundle

The whole point of the change is that neither kind can satisfy the
other. Every check below is an attempt to make one kind authorize the
other's work, and every check must show that the attempt FAILS.

The most dangerous case is the one where the two digests are
BYTE-FOR-BYTE IDENTICAL. If the two kinds could be confused there,
they could be confused in an attack too. So the central test uses the
same digest for both.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts" / "lib"))
import live_declared_changes as ldc  # noqa: E402

passes = 0
failures: list[str] = []


def check(ok: bool, msg: str) -> None:
    global passes
    if ok:
        passes += 1
        print(f"  OK    {msg}")
    else:
        failures.append(msg)
        print(f"  FAIL  {msg}")


def parse_raises(text: str, fn=ldc.parse_all_declarations) -> bool:
    try:
        fn(text)
    except ldc.DeclarationError:
        return True
    return False


# ---------------------------------------------------------------------------
print("=== A. the two kinds are DISJOINT grammars ===")

SHA = "a" * 64
BUNDLE_SHA = "b" * 64

# The prefix is in the KEY field, and a sha256 is 64 characters drawn
# from [0-9a-f]. The prefix contains a colon, which is not in that
# alphabet. So no migration's digest can ever be read as a bundle's.
check(
    ldc._BUNDLE_SHA_RE.match("bundle:" + SHA) is not None,
    "a bundle digest is 'bundle:' plus 64 hex characters",
)
check(
    ldc._SHA_RE.match("bundle:" + SHA) is None,
    "a bundle digest is NOT a bare sha256 -- the grammars cannot overlap",
)
check(
    ldc._BUNDLE_SHA_RE.match(SHA) is None,
    "a bare sha256 is NOT a bundle digest -- the grammars cannot overlap",
)
check(
    ldc._SHA_RE.match("bundle:" + SHA) is None and ldc._BUNDLE_SHA_RE.match(SHA) is None,
    "there is no string that is BOTH kinds -- the separation is total",
)

# ---------------------------------------------------------------------------
print("")
print("=== B. a bundle declaration cannot authorize a MIGRATION ===")

# The critical case: the SAME digest appears as both kinds.
both = f"{SHA} sources +21\nbundle:{SHA} sources +99\n"
all_decls = ldc.parse_all_declarations(both)

check(
    ldc.declarations_for(all_decls, SHA) == {"sources": 21},
    "with the SAME digest as both kinds, the SQL lookup sees only the SQL delta (+21)",
)
check(
    {t: d.delta for t, d in ldc.bundle_declarations_for(all_decls, SHA).items()} == {"sources": 99},
    "with the SAME digest as both kinds, the bundle lookup sees only the bundle delta (+99)",
)

# And the reverse file order, to prove the order does not matter.
both_reversed = f"bundle:{SHA} sources +99\n{SHA} sources +21\n"
all_decls_reversed = ldc.parse_all_declarations(both_reversed)
check(
    ldc.declarations_for(all_decls_reversed, SHA) == {"sources": 21},
    "the same, with the bundle line FIRST -- file order does not matter",
)
check(
    {t: d.delta for t, d in ldc.bundle_declarations_for(all_decls_reversed, SHA).items()} == {"sources": 99},
    "the same, with the bundle line FIRST -- file order does not matter",
)

# A bundle-only file: the SQL gate must see NOTHING.
bundle_only = ldc.parse_all_declarations(f"bundle:{SHA} sources +21\n")
check(
    ldc.declarations_for(bundle_only, SHA) == {},
    "a bundle-only declaration file authorizes NO migration -- the SQL gate sees nothing",
)
check(
    {t: d.delta for t, d in ldc.bundle_declarations_for(bundle_only, SHA).items()} == {"sources": 21},
    "a bundle-only declaration file authorizes the bundle",
)

# The SQL-only parser must REFUSE a bundle line outright. This is the
# property that stops one bundle line from poisoning the SQL gate for
# every other migration.
check(
    parse_raises(f"bundle:{SHA} sources +21\n", ldc.parse_declarations),
    "the SQL-only parser REFUSES a bundle line -- it is not a migration declaration",
)
check(
    not parse_raises(f"{SHA} sources +21\n", ldc.parse_declarations),
    "the SQL-only parser still accepts a SQL line",
)

# ---------------------------------------------------------------------------
print("")
print("=== C. a SQL declaration cannot authorize a BUNDLE ===")

sql_only = ldc.parse_all_declarations(f"{SHA} sources +21\n")
check(
    ldc.bundle_declarations_for(sql_only, SHA) == {},
    "a SQL-only declaration file authorizes NO bundle -- the bundle lookup sees nothing",
)
check(
    ldc.declarations_for(sql_only, SHA) == {"sources": 21},
    "a SQL-only declaration file still authorizes the SQL migration",
)

# ---------------------------------------------------------------------------
print("")
print("=== D. the TYPES are separate, so no attribute can cross over ===")

check(
    not issubclass(ldc.BundleDeclaration, ldc.Declaration),
    "BundleDeclaration does NOT inherit from Declaration",
)
check(
    ldc.Declaration.__dataclass_fields__.keys() == {"sha256", "table", "delta"},
    "the SQL Declaration's fields are unchanged",
)
check(
    "bundle_sha256" in ldc.BundleDeclaration.__dataclass_fields__,
    "the bundle digest attribute is named bundle_sha256",
)
check(
    "bundle_sha256" not in ldc.Declaration.__dataclass_fields__,
    "the SQL Declaration has no bundle_sha256 attribute at all",
)

# A leftover `.sha256` access on a bundle object must NOT silently
# return a usable digest for a SQL lookup. The property exists for
# convenience, so the LOOKUPS -- not the attribute -- are the
# guarantee. This check documents that the lookups filter on the type.
bundle_obj = next(d for d in all_decls if isinstance(d, ldc.BundleDeclaration))
sql_obj = next(d for d in all_decls if isinstance(d, ldc.Declaration))
check(
    bundle_obj.sha256 == SHA,
    "the bundle object's bare digest is readable, for comparison only",
)
check(
    not isinstance(bundle_obj, ldc.Declaration),
    "the bundle object is not a Declaration, so the SQL lookup skips it",
)
check(
    not isinstance(sql_obj, ldc.BundleDeclaration),
    "the SQL object is not a BundleDeclaration, so the bundle lookup skips it",
)

# ---------------------------------------------------------------------------
print("")
print("=== E. a malformed BUNDLE line is REFUSED, never skipped ===")

BAD_BUNDLE_LINES = [
    (f"bundle:{SHA} sources 21\n", "a bundle delta with no sign"),
    (f"bundle:{SHA} sources +1.5\n", "a bundle delta that is a fraction"),
    (f"bundle:{SHA} sources +x\n", "a bundle delta that is not a number"),
    (f"bundle:{SHA} sources +1..+25\n", "a bundle delta that is a range"),
    (f"bundle:{SHA} sources +1 +2\n", "a bundle delta that is a pair"),
    (f"bundle:{SHA} sources\n", "a bundle line with too few fields"),
    (f"bundle:{SHA} sources +1 extra\n", "a bundle line with too many fields"),
    (f"bundle:{SHA} public.sources +1\n", "a bundle table name with a schema"),
    (f"bundle:{SHA} Sources +1\n", "an uppercase bundle table name"),
    (f"bundle:{SHA} sources; DROP TABLE dishes +1\n", "a bundle table name with a semicolon"),
    (f"bundle:{SHA[:63]} sources +1\n", "a short bundle digest"),
    (f"bundle:{SHA}a sources +1\n", "a long bundle digest"),
    (f"bundle:{'Z' * 64} sources +1\n", "an uppercase bundle digest"),
    (f"bundle:{SHA.upper()} sources +1\n", "an uppercase bundle digest"),
    (f"bundle: {SHA} sources +1\n", "a bundle digest with a space after the prefix"),
    (f"bundle:bundle:{SHA} sources +1\n", "a doubled bundle prefix"),
    (f"bundle:{SHA} \n", "a bundle line with an empty table"),
    (f"bundle:{SHA} sources +99999999999999999999999999\n", "an oversized bundle delta"),
]
for text, label in BAD_BUNDLE_LINES:
    check(
        parse_raises(text),
        f"a bundle line with {label} is CAUGHT",
    )

# An unknown prefix must be refused, not treated as a bundle.
check(
    parse_raises(f"sql:{SHA} sources +1\n"),
    "an unknown prefix is CAUGHT",
)
check(
    parse_raises(f"bundle:{SHA} sources +1\nbundle:{SHA} sources +2\n"),
    "the same bundle table declared twice is CAUGHT",
)
check(
    not parse_raises(f"bundle:{SHA} sources +1\nbundle:{BUNDLE_SHA} sources +2\n"),
    "the same table for TWO DIFFERENT bundles is ALLOWED",
)
check(
    not parse_raises(f"bundle:{SHA} sources +1\nbundle:{SHA} dish_names +2\n"),
    "two tables for one bundle is ALLOWED",
)
check(
    not parse_raises(f"{SHA} sources +1\nbundle:{SHA} sources +2\n"),
    "the same table and digest as both kinds is ALLOWED -- the types keep them apart",
)

# A malformed line POISONS the whole file, for both kinds. That is the
# fail-closed property: one bad line stops everything, rather than
# being skipped and leaving the gate with a partial view.
check(
    parse_raises(f"{SHA} sources +1\nbundle:{SHA} bad-table +1\n"),
    "a malformed bundle line poisons the whole file -- the SQL line before it is not honoured either",
)

# ---------------------------------------------------------------------------
print("")
print("=== F. the checked-in declaration file still parses EXACTLY as before ===")

declarations_file = REPO_ROOT / "scripts" / "live-declared-changes.txt"
if declarations_file.exists():
    text = declarations_file.read_text(encoding="utf-8")

    # The checked-in file now holds BUNDLE lines, because the importer
    # has shipped and the canonical Chongqing bundle is bound. So the
    # SQL-only parser must REFUSE the file -- a bundle line cannot
    # authorize a migration -- and that refusal must name the line.
    sql_refused = False
    sql_refusal = ""
    try:
        ldc.parse_declarations(text)
    except ldc.DeclarationError as exc:
        sql_refused = True
        sql_refusal = str(exc)
    check(
        sql_refused,
        "the SQL-only parser REFUSES the checked-in file, because it now "
        "holds a bundle line",
    )
    check(
        "bundle" in sql_refusal.lower(),
        "the refusal names the bundle line that caused it",
    )

    # The whole-file parser must give the SAME SQL declarations, in the
    # same order, with the same values -- the bundle lines must not
    # disturb the SQL ones.
    all_decls = ldc.parse_all_declarations(text)

    # The SQL declarations are the ones the file holds WITHOUT the
    # bundle lines, so they are read from the file with the bundle
    # lines removed.
    sql_only_text = "\n".join(
        line for line in text.splitlines() if not line.startswith("bundle:")
    )
    sql_decls = ldc.parse_declarations(sql_only_text)
    check(
        len(sql_decls) > 0,
        "the file's SQL declarations still parse as SQL declarations",
    )

    sql_from_all = [d for d in all_decls if isinstance(d, ldc.Declaration)]
    check(
        sql_from_all == sql_decls,
        "the whole-file parser gives exactly the same SQL declarations, in the same order",
    )
    check(
        all_decls[: len(sql_decls)] == sql_decls,
        "the SQL declarations come first, in file order",
    )

    # Every SQL declaration must still be found by its own digest.
    import hashlib

    for decl in sql_decls:
        found = ldc.declarations_for(all_decls, decl.sha256)
        check(
            found.get(decl.table) == decl.delta,
            f"the declaration for {decl.table} is still found by its own digest",
        )

    # The 0073 declaration must be present -- it is the one that lets
    # the bundle-ledger migration be applied to live.
    LEDGER_SHA = "2047743a409068781ada25fd872aa89fb19d3aa3e83379dc205f9044bc3c20e0"
    check(
        ldc.declarations_for(all_decls, LEDGER_SHA) == {"gus_bundles_applied": 0},
        "0073's declaration is present: gus_bundles_applied +0",
    )

    # The importer has shipped, so the file MAY hold bundle lines --
    # and the canonical bundle IS bound. The bundle declarations must
    # be found by their own digest, and the SQL declarations must not
    # be reachable through a bundle's digest.
    bundle_decls = [d for d in all_decls if isinstance(d, ldc.BundleDeclaration)]
    check(
        len(bundle_decls) > 0,
        "the checked-in file holds the canonical bundle's binding",
    )
    for decl in bundle_decls:
        check(
            len(decl.bundle_sha256) == 64,
            f"the bundle binding's digest is 64 characters: {decl.bundle_sha256[:12]}...",
        )
        found = ldc.bundle_declarations_for(all_decls, decl.bundle_sha256)
        check(
            found.get(decl.table) is not None
            and found[decl.table].delta == decl.delta,
            f"the bundle binding for {decl.table} is found by its own digest",
        )

    # A bundle's digest must NOT resolve to a SQL declaration: the two
    # kinds must not satisfy each other in the checked-in file either.
    check(
        not ldc.declarations_for(all_decls, bundle_decls[0].bundle_sha256),
        "a bundle's digest resolves to NO SQL declaration",
    )
else:  # pragma: no cover
    print("  SKIP  scripts/live-declared-changes.txt is missing")

# ---------------------------------------------------------------------------
print("")
print("=== G. the round trip: a bundle line written back out ===")

round_trip = ldc.parse_all_declarations(f"bundle:{SHA} sources +21\n")
check(
    round_trip[0].line() == f"bundle:{SHA} sources +21",
    "a bundle declaration serializes back with its prefix intact",
)
check(
    ldc.parse_all_declarations(round_trip[0].line()) == round_trip,
    "a bundle declaration survives the round trip unchanged",
)

sql_round_trip = ldc.parse_all_declarations(f"{SHA} sources +21\n")
check(
    sql_round_trip[0].line() == f"{SHA} sources +21",
    "a SQL declaration serializes back unchanged",
)

# ---------------------------------------------------------------------------
print("")
print("=== H. the EXPLICIT bundle form carries the three counts ===")

# The net form cannot say what a bundle does. A net of +1 is "+1
# insert" and also "+2 insert, -1 delete", and a net says NOTHING
# about an UPDATE -- which rewrites a row's content without changing
# any row count.
#
# The explicit form is 'bundle:<sha256> <table> <inserts> <deletes>
# <updates>'. The three counts are separate, so a binding can
# approve a rewrite, and can approve an insert and a delete that
# cancel out in the net.

explicit = ldc.parse_all_declarations(
    f"bundle:{BUNDLE_SHA} dish_culture_items +3 +1 +2\n"
)
decl = ldc.bundle_declarations_for(explicit, BUNDLE_SHA).get("dish_culture_items")
check(decl is not None, "the explicit bundle line is parsed")
check(decl is not None and decl.is_explicit, "the explicit line is marked explicit")
check(
    decl is not None and decl.inserts == 3,
    "the explicit line carries its insert count (3)",
)
check(
    decl is not None and decl.deletes == 1,
    "the explicit line carries its delete count (1)",
)
check(
    decl is not None and decl.updates == 2,
    "the explicit line carries its update count (2)",
)
check(
    decl is not None and decl.delta == 2,
    "the explicit line's net delta is still available: +3 - +1 = +2",
)

# The legacy form is NOT explicit, and carries no per-action counts.
legacy = ldc.parse_all_declarations(f"bundle:{BUNDLE_SHA} sources +21\n")
legacy_decl = ldc.bundle_declarations_for(legacy, BUNDLE_SHA).get("sources")
check(
    legacy_decl is not None and not legacy_decl.is_explicit,
    "the legacy net form is NOT explicit -- it says nothing about an update",
)
check(
    legacy_decl is not None and legacy_decl.inserts is None,
    "the legacy net form carries no insert count",
)

# A negative count is a parse error, not a silently-swapped pair.
check(
    parse_raises(f"bundle:{BUNDLE_SHA} dish_culture_items +3 -1 +2\n"),
    "a negative count is REFUSED -- a count is how many rows, never negative",
)
check(
    parse_raises(f"bundle:{BUNDLE_SHA} dish_culture_items +3 +1\n"),
    "a 4-field bundle line is REFUSED -- the explicit form is 5 fields",
)
check(
    parse_raises(f"bundle:{BUNDLE_SHA} dish_culture_items +3 +1 +2 +4\n"),
    "a 6-field bundle line is REFUSED -- the explicit form is 5 fields",
)

# The SQL gate must not see the explicit form either: the SQL-only
# parser refuses a bundle line, whatever its shape.
check(
    parse_raises(
        f"bundle:{BUNDLE_SHA} dish_culture_items +3 +1 +2\n",
        ldc.parse_declarations,
    ),
    "the SQL-only parser REFUSES the explicit bundle line too",
)

# The two kinds are still disjoint in the explicit form.
mixed = (
    f"{SHA} sources +21\n"
    f"bundle:{SHA} sources +3 +1 +2\n"
)
mixed_all = ldc.parse_all_declarations(mixed)
check(
    ldc.declarations_for(mixed_all, SHA) == {"sources": 21},
    "with the SAME digest as both kinds, the SQL lookup still sees only the SQL delta",
)
mixed_bundle = ldc.bundle_declarations_for(mixed_all, SHA).get("sources")
check(
    mixed_bundle is not None and mixed_bundle.is_explicit,
    "with the SAME digest as both kinds, the bundle lookup still sees only the bundle's counts",
)

# The explicit form survives the round trip.
explicit_line = decl.line() if decl is not None else ""
check(
    explicit_line == f"bundle:{BUNDLE_SHA} dish_culture_items +3 +1 +2",
    "an explicit bundle declaration serializes back with all three counts",
)
check(
    ldc.parse_all_declarations(explicit_line)[0].line() == explicit_line,
    "an explicit bundle declaration survives the round trip unchanged",
)

# ---------------------------------------------------------------------------
print("")
if failures:
    print(f"  FAIL  {len(failures)} check(s) failed")
    for f in failures:
        print(f"        - {f}")
    sys.exit(1)
print(f"  ALL PASS ({passes} checks)")
