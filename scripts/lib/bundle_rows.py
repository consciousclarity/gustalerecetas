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

So the row is built HERE, once, and both call it. The 0-delta rule
lives here too: a note that declares no divergence axes writes `{}`,
which is the column's own default, so an existing bundle stays a
no-op after the axes were added to the managed columns.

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
    return {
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
        # The divergence axes (migration 0077). The column is NOT NULL
        # with a `{}` default and the reader treats `{}` as "not a
        # form", so a note without axes writes what the database
        # already holds.
        "divergence_axes": json.dumps(note.divergence_axes or {}),
        "geo_entity_id": note.geo_entity_id,
        "target_dish_id": note.target_dish_id,
    }
