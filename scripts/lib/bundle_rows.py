"""The ROW a practice note becomes.

WHY THIS MODULE EXISTS
----------------------

The plan (`scripts/gustale-import`) and the writer
(`scripts/lib/bundle_apply_rows.py`) each built the practice-note row
inline, from the same fields, in the same order. Two copies of one
answer is one answer too many: when they disagree the diff plans one
row and the apply writes another, and the importer's own contract --
"the plan and the writer MUST agree on the value" -- is unenforceable
by reading either file alone.

So the row is built HERE, once, and both call it.

WHAT A BUNDLE DOES NOT SAY, IT DOES NOT WRITE
---------------------------------------------

The three form columns are in the row only when the note declares them.
Migrations 0077 and 0078 wrote axes onto rows that older bundles own:
13 live forms on six dishes. If a bundle that never mentions axes wrote
the column's default, re-importing it would clear those axes and take
the form off the page. The diff compares, and the writer sets, only the
columns that are in the row; an insert gets the database's own default.

Nothing in this module touches the database. It is a pure function of
the bundle and the note, which is what makes it testable without one.
"""

from __future__ import annotations

import json
from typing import Any


def practice_note_row(bundle: Any, note: Any, dish_id: str) -> dict[str, Any]:
    """The `dish_practice_notes` row for one note of one bundle.

    `dish_id` is the RESOLVED dish, not the bundle's slug: the slug is
    what the note's id is derived from, and the id is what the row
    carries.
    """
    src = bundle.source_by_key(note.source) if note.source else None
    row = {
        "id": note.derived_id(bundle.dish_slug),
        "dish_id": dish_id,
        "kind": note.kind,
        "sequence": note.sequence,
        "dimension": note.dimension,
        "label": note.label,
        "label_local": note.label_local,
        "what_changes": note.what_changes,
        "how_achieved": note.how_achieved,
        "what_is_perceived": note.what_is_perceived,
        "sensory_text": note.sensory_text,
        "instruction_text": note.instruction_text,
        "question_text": note.question_text,
        "answer_text": note.answer_text,
        "country": note.country,
        "region": note.region,
        "context_kind": note.context_kind,
        "difference": note.difference,
        "study_kind": note.study_kind,
        "study_payload": json.dumps(note.study_payload or {}),
        "media_id": None,
        "scope_caption": note.scope_caption,
        "alt_text": note.alt_text,
        "source_id": src.id if src else note.source,
        "locator": note.locator,
        "scope_note": note.scope_note,
    }
    if note.divergence_axes is not None:
        row["divergence_axes"] = json.dumps(note.divergence_axes)
    if note.geo_entity_id is not None:
        row["geo_entity_id"] = note.geo_entity_id
    if note.target_dish_id is not None:
        row["target_dish_id"] = note.target_dish_id
    return row
