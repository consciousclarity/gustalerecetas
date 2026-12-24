#!/usr/bin/env python3
"""
THE DIVERGENCE AXES A BUNDLE MAY NOW WRITE (migration 0077).

A regional form is a `dish_practice_notes` row with
`kind = 'preparation'`, `dimension = 'regional_style'` and a non-empty
`divergence_axes`. The reader selects exactly that shape, so this test
proves the three things a form needs to reach the page's forms table:

  1. the bundle PARSES the axes, the place id and the target id, and
     the row the importer builds carries all three;
  2. a note that declares no axes does not write the three columns at
     all, so re-importing an older bundle cannot clear the axes a
     migration wrote; an explicit `{}` still clears them;
  3. a shape the reader would never select is REFUSED at parse time
     rather than written and silently never shown.

It needs no database: the row builder is a pure function of the bundle
and the note.
"""

from __future__ import annotations

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(REPO, "scripts"))
sys.path.insert(0, os.path.join(REPO, "scripts", "lib"))

import bundle  # noqa: E402
from bundle_diff import PRACTICE_NOTES  # noqa: E402
from bundle_rows import practice_note_row  # noqa: E402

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


SOURCE_ID = bundle.uuid5(bundle.SOURCE_UUID_NAMESPACE, "s01-form-source")

FORM_BUNDLE = f"""
format_version: 1
bundle_key: test.divergence-axes
dish:
  slug: ramen
sources:
  - key: s01-form-source
    id: {SOURCE_ID}
    source_type: web
    title: "A source that describes one form"
    source_class: S3
practice_notes:
  - key: p-form-kitakata
    kind: preparation
    sequence: 1
    dimension: regional_style
    label: "Kitakata"
    label_local: "喜多方ラーメン"
    what_changes: "Thick, flat, curly aged noodles in a clear pork and dried-sardine soup."
    country: "Japan"
    region: "Kitakata, Fukushima"
    source: s01-form-source
    locator: "the passage the claim comes from"
    divergence_axes:
      geographic_granularity: city
      base_thickener: "clear pork and dried-sardine soup"
      protein_grain_nut: "pork-belly chashu"
    geo_entity_id: 4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44
    target_dish_id: 66da6495-25f7-4f85-bc99-68f9b822a239
"""

PLAIN_BUNDLE = f"""
format_version: 1
bundle_key: test.no-axes
dish:
  slug: ramen
sources:
  - key: s01-form-source
    id: {SOURCE_ID}
    source_type: web
    title: "A source"
practice_notes:
  - key: p-plain
    kind: preparation
    sequence: 1
    dimension: cooking_technique
    label: "A technique"
    what_changes: "What changes."
    source: s01-form-source
    locator: "the passage"
"""


def parse(text: str):
    return bundle.parse_bundle(text.encode("utf-8"), "<test>")


def refuses(text: str) -> str | None:
    try:
        parse(text)
    except bundle.BundleError as exc:
        return str(exc)
    return None


def main() -> int:
    print("THE DIVERGENCE AXES a bundle may write")
    print("")

    # ── 1. a form with a place, a source and a locator ──────────────
    b = parse(FORM_BUNDLE)
    note = b.practice_notes[0]
    row = practice_note_row(b, note, "4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44")

    check(
        note.divergence_axes.get("base_thickener")
        == "clear pork and dried-sardine soup",
        "the axes survive the parse",
    )
    check(
        row["divergence_axes"]
        == json.dumps(
            {
                "geographic_granularity": "city",
                "base_thickener": "clear pork and dried-sardine soup",
                "protein_grain_nut": "pork-belly chashu",
            }
        ),
        "the row carries the axes as JSON",
        row["divergence_axes"],
    )
    check(
        row["geo_entity_id"] == "4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44",
        "the row carries the place id",
    )
    check(
        row["target_dish_id"] == "66da6495-25f7-4f85-bc99-68f9b822a239",
        "the row carries the target dish id",
    )
    check(
        row["source_id"] == SOURCE_ID and row["locator"] == "the passage the claim comes from",
        "the row still carries its source and locator",
    )
    check(
        row["id"] == note.derived_id("ramen"),
        "the row's id is derived from the note's key and the dish slug",
    )

    # THE READER'S OWN RULE. `readDishDivergence` selects a form with
    #   kind = 'preparation' AND dimension = 'regional_style'
    #   AND divergence_axes <> '{}'::jsonb
    # so the row this bundle writes is a form only if it satisfies all
    # three. The label the reader shows is computed from the source's
    # class (`depthEvidenceLabel`): S1/S2 -> Documented, S3-S5 ->
    # Likely, S6/S7 -> Unverified.
    source = b.source_by_key("s01-form-source")
    check(
        row["kind"] == "preparation"
        and row["dimension"] == "regional_style"
        and row["divergence_axes"] != "{}"
        and row["source_id"] is not None
        and bool(row["locator"]),
        "the row satisfies the reader's form predicate, with a source and a locator",
        f"kind={row['kind']} dimension={row['dimension']} axes={row['divergence_axes']}",
    )
    check(
        source is not None and source.source_class == "S3",
        "the form's source is declared S3, so the reader labels the form Likely",
        str(source.source_class if source else None),
    )

    # ── 2. a note without axes leaves them alone ─────────────────────
    plain = parse(PLAIN_BUNDLE)
    plain_row = practice_note_row(plain, plain.practice_notes[0], "dish-id")
    for column in ("divergence_axes", "geo_entity_id", "target_dish_id"):
        check(
            column not in plain_row,
            f"a note that does not declare {column} does not write it",
        )
    cleared = parse(PLAIN_BUNDLE + "    divergence_axes: {}\n")
    check(
        practice_note_row(cleared, cleared.practice_notes[0], "dish-id")[
            "divergence_axes"
        ]
        == "{}",
        "an explicit empty mapping clears the axes",
    )

    # ── 3. the managed set carries the three columns ────────────────
    for column in ("divergence_axes", "geo_entity_id", "target_dish_id"):
        check(
            column in PRACTICE_NOTES.managed,
            f"the importer may write {column}",
        )
        check(
            column in PRACTICE_NOTES.full_projection,
            f"{column} is in the full projection, so an out-of-scope change is caught",
        )

    # ── 4. shapes the reader would never select are refused ──────────
    unknown = refuses(FORM_BUNDLE.replace("geographic_granularity: city", "made_up_axis: city"))
    check(unknown is not None, "an unknown axis key is refused", str(unknown))

    wrong_shape = refuses(
        FORM_BUNDLE.replace("kind: preparation", "kind: sensory")
        .replace("    dimension: regional_style\n", "")
        .replace('what_changes: "Thick, flat, curly aged noodles in a clear pork and dried-sardine soup."', 'sensory_text: "A portrait."')
    )
    check(
        wrong_shape is not None,
        "axes on a note the forms table never reads are refused",
        str(wrong_shape),
    )

    bad_uuid = refuses(FORM_BUNDLE.replace("4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44", "kitakata"))
    check(bad_uuid is not None, "a place id that is not a UUID is refused", str(bad_uuid))

    blank_axis = refuses(
        FORM_BUNDLE.replace(
            'base_thickener: "clear pork and dried-sardine soup"',
            'base_thickener: "   "',
        )
    )
    check(blank_axis is not None, "a blank axis value is refused", str(blank_axis))

    # ── 5. the plan and the writer build the same row ────────────────
    for path in ("scripts/gustale-import", "scripts/lib/bundle_apply_rows.py"):
        with open(os.path.join(REPO, path), encoding="utf-8") as fh:
            text = fh.read()
        check(
            "practice_note_row" in text,
            f"{path} builds its note rows with the shared builder",
        )

    # ── 6. a note may name the key its row was created under ────────
    pinned = parse(
        FORM_BUNDLE.replace(
            '    target_dish_id: 66da6495-25f7-4f85-bc99-68f9b822a239\n',
            '    target_dish_id: 66da6495-25f7-4f85-bc99-68f9b822a239\n'
            '    canonical_key: practice-note:ramen-japanese:p-ramen-sapporo-miso-and-tonkotsu\n',
        )
    )
    pinned_note = pinned.practice_notes[0]
    check(
        pinned_note.derived_id("ramen") == "5ce4e5af-4911-52e8-987e-f7badadca40a",
        "a canonical key reproduces the id the row was created with",
        pinned_note.derived_id("ramen"),
    )
    check(
        parse(FORM_BUNDLE).practice_notes[0].derived_id("ramen")
        != pinned_note.derived_id("ramen"),
        "without a canonical key the same note derives a different id",
    )
    for bad in ("practice-note:ramen", "culture:12", "ramen-japanese:p-x"):
        refused = refuses(FORM_BUNDLE.replace(
            '    geo_entity_id: 4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44\n',
            f'    geo_entity_id: 4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44\n'
            f'    canonical_key: {bad}\n',
        ))
        check(refused is not None, f"a malformed canonical key is refused: {bad}", str(refused))

    print("")
    if _failures:
        print(f"FAILED: {len(_failures)} of {_checks} check(s)")
        for label in _failures:
            print(f"  - {label}")
        return 1
    print(f"PASSED: {_checks} check(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
