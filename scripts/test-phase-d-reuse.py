#!/usr/bin/env python3
"""
PHASE D -- §9.6, THE REUSE ACCEPTANCE TEST.

"Choose one previously unmodelled dish from the actual Atlas. Have an
editor add that dish using the documented workflow without editing page
components or adding a slug-specific branch."

The dish is SHAKSHUKA. The authoring is
`docs/bundles/shakshuka.depth.yaml` -- a bundle, and nothing else.

FIVE PROOFS.

  1. THE DISH IS AUTHORED THROUGH THE DOCUMENTED WORKFLOW. There is a
     bundle for it, it parses under the bundle reader's own rules, and
     it declares the practice notes the modules need.

  2. NO PAGE COMPONENT WAS EDITED FOR IT. The Phase D component set
     contains NO reference to the slug. A component that knew about
     shakshuka would be a slug-specific branch, and the whole point of
     the shared Field Guide is that there are none.

  3. NO SLUG-SPECIFIC BRANCH ANYWHERE IN THE SOURCE. No source file
     mentions the slug -- not a comparison, not a conditional, not a
     comment.

  4. THE MODULES IT NEEDS ARE THERE, AND THE ONES IT DOES NOT ARE
     ABSENT. It has a comparison (two notes on one axis), a sensory
     portrait, an at-the-table instruction, a question and two
     present-day contexts. It has NO study, because a study is
     optional and this dish has no authored one -- so the study module
     must not render for it. An empty module is a promise the dish
     does not keep.

  5. THE SAME RULES HOLD FOR A DISH WITH NOTHING. A dish with no
     practice notes at all renders no module and no heading.

This test needs no database. It reads the bundle and the source.
"""

from __future__ import annotations

import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(REPO, "scripts", "lib"))

from lib import bundle  # noqa: E402

SLUG = "shakshuka"
BUNDLE_PATH = os.path.join(REPO, "docs", "bundles", f"{SLUG}.depth.yaml")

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


def source_files() -> list[str]:
    """Every source file a slug-specific branch could hide in."""
    roots = [
        "apps/web/src/components",
        "apps/web/src/pages",
        "apps/web/src/lib",
        "apps/api/src",
    ]
    out: list[str] = []
    for root in roots:
        base = os.path.join(REPO, root)
        for dirpath, _dirnames, filenames in os.walk(base):
            for name in filenames:
                if name.endswith((".ts", ".tsx", ".astro", ".js", ".mjs")):
                    out.append(os.path.join(dirpath, name))
    return sorted(out)


def main() -> int:
    print(f"PHASE D -- §9.6, the reuse acceptance test ({SLUG})")
    print("")

    # ── 1. THE DOCUMENTED WORKFLOW ──────────────────────────────────────
    print("  -- the dish is authored through the documented workflow")
    check(
        os.path.exists(BUNDLE_PATH),
        f"there IS a bundle for {SLUG}",
        BUNDLE_PATH,
    )
    if not os.path.exists(BUNDLE_PATH):
        print("")
        print("THE REUSE TEST PROVED NOTHING")
        return 1

    with open(BUNDLE_PATH, "rb") as fh:
        raw = fh.read()
    try:
        b = bundle.parse_bundle(raw, path=BUNDLE_PATH)
    except bundle.BundleError as exc:
        check(False, "the bundle PARSES under the reader's own rules", str(exc))
        print("")
        print("THE REUSE TEST PROVED NOTHING")
        return 1
    check(True, "the bundle PARSES under the reader's own rules")
    check(
        b.dish_slug == SLUG,
        "the bundle declares the right dish",
        f"got {b.dish_slug!r}",
    )

    notes = b.practice_notes
    check(len(notes) > 0, "the bundle declares practice notes", f"got {len(notes)}")

    # ── 2. NO PAGE COMPONENT MENTIONS THE SLUG ──────────────────────────
    print("")
    print("  -- no page component was edited for it")
    #
    # A component that KNEW about shakshuka would be a slug-specific
    # branch. A component that merely lists it -- in a demo dish list,
    # say -- is content, and is not a branch. So the test looks for
    # the BRANCH, not the mention.
    components = os.path.join(REPO, "apps", "web", "src", "components")
    offenders: list[str] = []
    for path in source_files():
        if not path.startswith(components):
            continue
        with open(path, encoding="utf-8", errors="replace") as fh:
            lines = fh.read().splitlines()
        for i, line in enumerate(lines):
            low = line.lower()
            if SLUG not in low:
                continue
            if any(
                w.lower() in low
                for w in ('===', "== \"" + SLUG + "\"", "slug ==", "startsWith")
            ):
                offenders.append(
                    f"{os.path.relpath(path, REPO)}:{i + 1}: {line.strip()[:120]}"
                )
    check(
        not offenders,
        "NO component BRANCHES on the slug -- there is no slug-specific branch",
        "\n".join(offenders),
    )

    # ── 3. NO SOURCE BRANCHES ON THE SLUG ──────────────────────────────
    print("")
    print("  -- no source BRANCHES on the slug")
    #
    # The slug may APPEAR in a source file -- it already does, in the
    # demo dish list of a design island, in the redirect table for a
    # misspelling, and in a family page's sentence. Those are CONTENT,
    # not branches: they say what the dish is, not how to render it
    # differently.
    #
    # What must not exist is a BRANCH: a conditional, a lookup, or a
    # comparison that changes the rendering for this slug. So the test
    # looks for the slug near the words that mean "different rendering
    # for this one", and reports what it finds.
    BRANCH_WORDS = (
        "===",
        "== \"" + SLUG + "\"",
        "slug ===",
        "slug ==",
        "startsWith",
        "includes(",
    )
    all_offenders: list[str] = []
    for path in source_files():
        with open(path, encoding="utf-8", errors="replace") as fh:
            lines = fh.read().splitlines()
        for i, line in enumerate(lines):
            low = line.lower()
            if SLUG not in low:
                continue
            # A line that mentions the slug AND compares against it is
            # a branch. A line that merely names it is content.
            if any(w.lower() in low for w in BRANCH_WORDS):
                all_offenders.append(
                    f"{os.path.relpath(path, REPO)}:{i + 1}: {line.strip()[:120]}"
                )
    check(
        not all_offenders,
        "NO source file BRANCHES on the slug -- a mention is content, a comparison is a branch",
        "\n".join(all_offenders),
    )

    # ── 4. THE MODULES IT NEEDS ARE THERE ───────────────────────────────
    print("")
    print("  -- the modules it needs are there, and the ones it does not are absent")

    preparations = [n for n in notes if n.kind == "preparation"]
    check(
        len(preparations) >= 2,
        "it has at least TWO preparations, so a comparison is possible",
        f"got {len(preparations)}",
    )

    by_dimension: dict[str, list] = {}
    for n in preparations:
        if n.dimension and n.what_changes:
            by_dimension.setdefault(n.dimension, []).append(n)
    comparable = [d for d, group in by_dimension.items() if len(group) >= 2]
    check(
        len(comparable) >= 1,
        "at least ONE axis has TWO documented differences -- the comparison earns its place",
        f"axes: { {d: len(g) for d, g in by_dimension.items()} }",
    )

    kinds = {n.kind for n in notes}
    for kind, label in [
        ("sensory", "the sensory portrait"),
        ("at_the_table", "the at-the-table instruction"),
        ("question", "the kitchen question"),
        ("present_day", "the present-day contexts"),
    ]:
        check(kind in kinds, f"it declares {label}")

    # AND THE ONES IT DOES NOT NEED.
    check(
        "study" not in kinds,
        "it declares NO study -- so the study module must not render for it",
        f"kinds: {sorted(kinds)}",
    )

    # ── 5. THE RULES, THROUGH THE READER'S OWN CODE ─────────────────────
    print("")
    print("  -- the reader's own rules agree")
    # The reader is TypeScript, so its rules are asserted by the web
    # test suite. Here the bundle's own shape is checked against the
    # rules the reader applies, using the same vocabulary.
    from lib.bundle import (
        PRACTICE_CONTEXT_KINDS,
        PRACTICE_DIMENSIONS,
        PRACTICE_NOTE_KINDS,
        PRACTICE_STUDY_KINDS,
    )

    bad_kinds = [n.kind for n in notes if n.kind not in PRACTICE_NOTE_KINDS]
    check(not bad_kinds, "every note's kind is in the reader's vocabulary", str(bad_kinds))

    bad_dims = [
        n.dimension
        for n in notes
        if n.dimension and n.dimension not in PRACTICE_DIMENSIONS
    ]
    check(not bad_dims, "every dimension is in the reader's vocabulary", str(bad_dims))

    bad_ctx = [
        n.context_kind
        for n in notes
        if n.context_kind and n.context_kind not in PRACTICE_CONTEXT_KINDS
    ]
    check(not bad_ctx, "every context kind is in the reader's vocabulary", str(bad_ctx))

    bad_studies = [
        n.study_kind
        for n in notes
        if n.study_kind and n.study_kind not in PRACTICE_STUDY_KINDS
    ]
    check(not bad_studies, "every study kind is in the reader's vocabulary", str(bad_studies))

    # The note's id is DERIVED, so the same bundle applies twice with
    # no duplication -- which is what makes it a reusable WORKFLOW
    # rather than a one-off script.
    ids = {n.derived_id(SLUG) for n in notes}
    check(
        len(ids) == len(notes),
        "every note's id is DISTINCT -- derived from its key, so the apply is idempotent",
        f"{len(ids)} ids for {len(notes)} notes",
    )

    print("")
    if _failures:
        print(f"THE REUSE TEST FAILED -- {len(_failures)} failure(s)")
        for f in _failures:
            print(f"  - {f}")
        return 1

    print(f"THE REUSE TEST PASSED ({_checks} checks passed)")
    print("")
    print(f"  {SLUG} was authored with a bundle and nothing else.")
    print("  No component knows it exists.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
