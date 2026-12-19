#!/usr/bin/env python3
"""
PHASE D -- THE PRACTICE NOTES IN THE BUNDLE READER.

The bundle's new section carries a dish's preparations, its sensory
portrait, its "at the table" instructions, its kitchen questions, its
present-day contexts and its optional interactive study.

THREE THINGS ARE PROVED HERE.

1. THE SECTION IS OPTIONAL. A bundle with no practice note still
   parses, and still parses to an EMPTY tuple. That is what keeps every
   existing bundle 0-delta idempotent.

2. THE COMPARISON'S HONESTY RULE IS ENFORCED AT AUTHORING TIME. The
   blueprint's own rule is that "a comparison earns its place if at
   least two documented examples differ on a named dimension". So a
   preparation note with no dimension, or with no statement of what
   changes, is REFUSED -- so the reader is never handed a comparison
   that compares nothing. The same goes for a present-day context with
   no place, a study with no kind, and a question with no question.

3. THE ID IS DERIVED. The note's id is a uuid5 of the dish slug and the
   note's key, so a second apply is a no-op rather than a duplicate, and
   two dishes may carry notes with the same key without colliding.

This test needs no database. It is the bundle READER's own rules.
"""

from __future__ import annotations

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "lib"))

from lib import bundle  # noqa: E402

_failures: list[str] = []
_checks = 0

#: The derived id of the source key `s01`, which the bundle reader
#: requires -- a hand-edited id would point one source at another's
#: row.
SRC_ID = bundle.uuid5(bundle.SOURCE_UUID_NAMESPACE, "s01")

BASE = f"""format_version: 1
bundle_key: dish.test
dish:
  slug: test
  name: Test
sources:
  - key: s01
    id: {SRC_ID}
    source_type: web
    title: A source
culture_items:
  - key: ci-01
    kind: serving
    label: A culture item.
    source: s01
    locator: a locator
"""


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


def parse(notes_yaml: str) -> bundle.DepthBundle:
    return bundle.parse_bundle((BASE + notes_yaml).encode("utf-8"))


def refuses(notes_yaml: str, label: str) -> None:
    """The bundle reader must REFUSE this, and say why."""
    try:
        parse(notes_yaml)
    except bundle.BundleError as exc:
        check(True, f"REFUSES {label}")
        print(f"       {exc}")
        return
    check(False, f"REFUSES {label}", "the bundle reader accepted it")


def accepts(notes_yaml: str, label: str) -> bundle.DepthBundle | None:
    try:
        return parse(notes_yaml)
    except bundle.BundleError as exc:
        check(False, f"ACCEPTS {label}", str(exc))
        return None
    check(True, f"ACCEPTS {label}")


def main() -> int:
    print("PHASE D -- the practice notes in the bundle reader")
    print("")

    # ── 1. THE SECTION IS OPTIONAL ───────────────────────────────────────
    print("  -- the section is optional")
    b = accepts("", "a bundle with no practice note at all")
    if b is not None:
        check(
            b.practice_notes == (),
            "the absent section parses to an EMPTY tuple",
            f"got {b.practice_notes!r}",
        )

    # ── 2. THE HONESTY RULE ──────────────────────────────────────────────
    print("")
    print("  -- the comparison's honesty rule")

    refuses(
        """practice_notes:
  - key: p-1
    kind: preparation
    label: A form
    what_changes: Something changes.
""",
        "a preparation with NO DIMENSION -- a comparison with no axis is a list of facts",
    )

    refuses(
        """practice_notes:
  - key: p-1
    kind: preparation
    dimension: vessel
    label: A form
""",
        "a preparation that does NOT SAY WHAT CHANGES",
    )

    refuses(
        """practice_notes:
  - key: c-1
    kind: present_day
    context_kind: adoption
    label: Somewhere
""",
        "a present-day context with NO PLACE -- a context with no place is a generalisation",
    )

    refuses(
        """practice_notes:
  - key: c-1
    kind: present_day
    country: Somewhere
    label: Somewhere
""",
        "a present-day context that does not say how far it is from the tradition",
    )

    refuses(
        """practice_notes:
  - key: s-1
    kind: study
    label: A study
""",
        "a study with NO KIND",
    )

    refuses(
        """practice_notes:
  - key: q-1
    kind: question
    label: A question
""",
        "a question with NO QUESTION",
    )

    refuses(
        """practice_notes:
  - key: n-1
    kind: sensory
    label: A portrait
""",
        "a sensory note with NO PORTRAIT",
    )

    refuses(
        """practice_notes:
  - key: n-1
    kind: at_the_table
    label: An instruction
""",
        "an at-the-table note with NO INSTRUCTION",
    )

    refuses(
        """practice_notes:
  - key: p-1
    kind: invention
    label: A form
""",
        "a kind outside the database's vocabulary",
    )

    refuses(
        """practice_notes:
  - key: p-1
    kind: preparation
    dimension: invention
    label: A form
    what_changes: Something.
""",
        "a dimension outside the database's vocabulary",
    )

    refuses(
        """practice_notes:
  - key: p-1
    kind: preparation
    dimension: vessel
    label: A form
    what_changes: Something.
  - key: p-2
    kind: preparation
    dimension: vessel
    label: Another form
    what_changes: Something else.
""",
        "two notes claiming the SAME PLACE in the same group",
    )

    refuses(
        """practice_notes:
  - key: p-1
    kind: preparation
    dimension: vessel
    label: A form
    what_changes: Something.
  - key: p-1
    kind: preparation
    dimension: vessel
    label: A duplicate key
    what_changes: Something else.
""",
        "two notes with the SAME KEY",
    )

    # ── 3. A GOOD NOTE IS ACCEPTED, AND ITS ID IS DERIVED ────────────────
    print("")
    print("  -- a good note is accepted, and its id is derived")
    good = accepts(
        """practice_notes:
  - key: p-dolsot
    kind: preparation
    dimension: vessel
    sequence: 1
    label: Dolsot bibimbap
    label_local: 돌솥비빔밥
    what_changes: The rice is served in a heated stone bowl.
    how_achieved: The bowl is heated over a flame.
    what_is_perceived: The rice crusts at the bottom.
  - key: q-oil
    kind: question
    sequence: 1
    label: Is the oil sesame?
    question_text: Is the oil sesame or perilla?
    answer_text: Sesame, in the Jeonju style.
""",
        "a bundle with two well-formed notes",
    )
    if good is not None:
        check(
            len(good.practice_notes) == 2,
            "both notes are read",
            f"got {len(good.practice_notes)}",
        )
        note = good.practice_notes[0]
        check(
            note.label_local == "돌솥비빔밥",
            "the local name survives the parse",
            f"got {note.label_local!r}",
        )

        # The id is DERIVED, so it is the same on every machine and a
        # second apply is a no-op rather than a duplicate.
        id_a = note.derived_id("bibimbap")
        id_b = good.practice_notes[0].derived_id("bibimbap")
        check(id_a == id_b, "the derived id is STABLE for one dish")
        id_other = note.derived_id("another-dish")
        check(
            id_a != id_other,
            "the derived id DIFFERS between dishes -- two dishes may carry the same key",
        )

    # ── 4. READER-FACING TEXT IS SCANNED FOR RESEARCH FURNITURE ──────────
    print("")
    print("  -- reader-facing text is scanned for research furniture")

    refuses(
        """practice_notes:
  - key: p-leak-key
    kind: preparation
    dimension: vessel
    sequence: 1
    label: Clay pot
    what_changes: According to s01, the clay pot holds heat longer.
""",
        "a practice note whose what_changes leaks a research key (s01)",
    )

    refuses(
        """practice_notes:
  - key: p-leak-meta
    kind: sensory
    sequence: 1
    label: Broth aroma
    sensory_text: Rich and toasted, though the source does not say how long it simmers.
""",
        "a practice note whose sensory_text leaks research meta-commentary",
    )

    refuses(
        """practice_notes:
  - key: p-leak-scope
    kind: at_the_table
    sequence: 1
    label: Stir before eating
    instruction_text: Stir the yolk into the hot rice before eating.
    scope_note: Noted in gus-250 as a table habit.
""",
        "a practice note whose scope_note leaks an internal identifier (gus-250)",
    )

    refuses(
        """practice_notes:
  - key: p-leak-study
    kind: study
    sequence: 1
    label: Salt balance
    study_kind: before_after_preservation
    study_payload:
      before: Unsalted stock.
      after: Salted stock, as s01 reports.
""",
        "a practice note whose study_payload leaks a research key (s01)",
    )

    accepts(
        """practice_notes:
  - key: p-clean-locator
    kind: preparation
    dimension: vessel
    sequence: 1
    label: Stone bowl
    what_changes: Acidity reached 1.51% by the fourth week at 4 °C against 4.07% at 15 °C.
    source: s01
    locator: s01 paragraph 2, gus-250 capture.txt
""",
        "a practice note with decimal numbers and research keys only in locator/source",
    )

    refuses(
        """practice_notes:
  - key: p-leak-file
    kind: preparation
    dimension: vessel
    sequence: 1
    label: Clay pot
    what_changes: Details are in capture.txt and 0075.sql.
""",
        "a practice note whose what_changes leaks a file extension",
    )

    print("")
    if _failures:
        print(f"THE BUNDLE'S PRACTICE NOTES ARE WRONG -- {len(_failures)} failure(s)")
        for f in _failures:
            print(f"  - {f}")
        return 1

    print(f"THE BUNDLE'S PRACTICE NOTES ARE RIGHT ({_checks} checks passed)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
