#!/usr/bin/env python3
"""THE ALLOWLIST — the single source of truth for what Open Data v1 exports.

WHY THIS FILE EXISTS
--------------------
An open-data export is a publication decision, not a query. The question
"what may leave the building?" has exactly one answer, and that answer
must be written down somewhere a reviewer can read, in one place, without
reading the exporter's SQL.

So this file IS the answer. The exporter imports it. The test suite
asserts against it. It is the only place where a column name, a filter or
a table name appears.

THE RULE
--------
    Only PUBLISHED dishes, and only the columns a reader of the site
    already sees.

Three separate filters do the work:

  1. Every table that hangs off a dish is filtered by the dish being
     `status = 'published'`. An archived dish is not a draft, but it is
     not published either, and the site does not serve it.

  2. `dish_place_associations` exports ONLY `evidence_status =
     'evidenced'`. The 2,713 `legacy_unreviewed` rows are, in migration
     0050's own words, "discovery data" — a place association nobody
     has reviewed. Publishing them would assert unreviewed geography as
     fact, which is the one thing this whole export must not do.

  3. `media` exports only rows whose `storage_key` is in the PUBLIC
     namespace (`dishes/…`) and which are attached to a published dish
     as a cover, or referenced by an exported anatomy part. A private
     bucket key never enters this file, so it can never enter the
     export. There is no `illustration-master` prefix on live today, so
     the exclusion is a guarantee rather than a description.

WHAT IS DELIBERATELY ABSENT
---------------------------
The forbidden list below is not decorative. `scripts/test-export-open-
data.py` asserts that no exported table is in it, that no exported column
matches an actor/credential pattern, and that the private bucket names
appear nowhere in the generated artefacts.

The categories that matter, and one real example each:

  * Identity and session — `users`, `user`, `account`, `session`,
    `sessions`, `passkey`, `verification`. A publication is a
    permanent copy; a session table is not something to copy.

  * Credentials — `publish_credential`, `service_accounts`,
    `recipe_auto_publish_token`. These hold secrets.

  * Actor columns — `created_by`, `last_edited_by`, `uploaded_by`,
    `verified_by`, `published_by`, `reviewed_by`, `added_by`. These
    contain user identifiers. The site's own readers never see them.
    `citations.added_by` is the sharpest example: it is a UUID of a
    human account, and it is in a table whose whole purpose is public
    attribution.

  * Editorial internals — `edit_history`, `editorial_review_queue`,
    `statement_review_queue`, `statement_status_log`,
    `association_review_log`, `content_permissions`, `pool_a_review_samples`.
    These are how the team runs its own workflow, not how a dish is
    described.

  * Draft surfaces — every `recipe_*` table, and `anatomy_illustration_jobs`
    (which holds model prompts and error text), and the whole
    contributor draft-copilot surface.

  * Private object storage — the private bucket names, and any
    `storage_key` outside `dishes/`.

THE `to_jsonb` TRICK
--------------------
Every column is selected as `to_jsonb(<alias>)->>'<column>'`, never as
`<alias>.<column>`.

That is not a style preference. `to_jsonb(t)->>'c'` returns NULL when the
column `c` does not exist, while `t.c` is a parse error. And the tables
really do differ between environments: `dish_anatomy_parts.label` and
`.what_it_does` were added on live by gus-247 and are NOT in the
CI-shaped manifest. A plain `t.label` would make this exporter fail on
CI and a `to_jsonb` read makes it return NULL there and the value here.
The same expression then feeds the fingerprint, so the fingerprint means
the same thing on both shapes.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

# ── The shapes ──────────────────────────────────────────────────────────────

TEXT = "text"
INT = "int"
FLOAT = "float"
BOOL = "bool"
TS = "ts"
JSON = "json"


@dataclass(frozen=True)
class Column:
    """One exported column.

    `src` is the column in the source table. `alias` is the source table
    when the column comes from a JOIN rather than the table's own alias.
    `kind` is how the value is typed in Parquet and SQLite.

    A DERIVED column is not read from the database: it is computed from
    another exported column, in Python, after the fetch. `derived_from`
    names the column it is computed from. A derived column is written to
    the artefacts like any other, and it is deliberately NOT part of the
    SELECT or of the fingerprint — the fingerprint covers the source
    column, and a derived column is a pure function of it, so hashing
    the source is hashing the derived value too.
    """

    name: str
    src: str
    kind: str = TEXT
    alias: str | None = None
    derived: bool = False
    derived_from: str | None = None


@dataclass(frozen=True)
class TableSpec:
    """One exported table.

    `from_clause` is the FROM and any JOINs. `alias` is the alias of the
    table this spec is about. `where` is the filter that makes the export
    public — it must reference published dishes. `order` makes the
    fingerprint and the output deterministic.
    """

    name: str
    from_clause: str
    alias: str
    columns: tuple[Column, ...]
    where: str
    order: str = ""
    # A short note on what this table is, emitted into dataset.json.
    note: str = ""


# ── Filters ─────────────────────────────────────────────────────────────────

PUBLISHED = "d.status = 'published'"

#: A dish is published. Used as `EXISTS (SELECT 1 FROM dishes d ...)`.
PUB_DISH = (
    "EXISTS (SELECT 1 FROM dishes d WHERE d.id = {alias}.dish_id "
    "AND d.status = 'published')"
)

#: The same, for a table whose dish is reached through a beat. The beat
#: column differs between tables (`beat_id` on the quotes, `from_beat_id`
#: on the continuations), so it is named explicitly.
PUB_BEAT = (
    "EXISTS (SELECT 1 FROM dish_journey_beats b JOIN dishes d "
    "ON d.id = b.dish_id WHERE b.id = {alias}.{beat_col} "
    "AND d.status = 'published')"
)

#: The same, for a table whose dish is reached through a statement.
PUB_STATEMENT = (
    "EXISTS (SELECT 1 FROM statements s JOIN dishes d "
    "ON d.id = s.subject_id WHERE s.id = {alias}.statement_id "
    "AND s.subject_type = 'dish' AND d.status = 'published')"
)

#: A vocabulary table (cuisines, families, …) is exported only when a
#: published dish reaches it.
PUB_VIA = (
    "EXISTS (SELECT 1 FROM {link} l JOIN dishes d ON d.id = l.dish_id "
    "WHERE l.{value_col} = {alias}.id AND d.status = 'published')"
)


def _c(name: str, src: str, kind: str = TEXT, alias: str | None = None) -> Column:
    return Column(name=name, src=src, kind=kind, alias=alias)


def _derived(name: str, source: str, kind: str = TEXT) -> Column:
    """A column computed from another exported column, not read from SQL."""
    return Column(
        name=name, src=source, kind=kind, derived=True, derived_from=source
    )


# ── The tables ──────────────────────────────────────────────────────────────

TABLES: tuple[TableSpec, ...] = (
    # ── The dishes themselves ───────────────────────────────────────────────
    TableSpec(
        name="dishes",
        from_clause="dishes d",
        alias="d",
        columns=(
            _c("id", "id"),
            _c("slug", "slug"),
            _c("canonical_name", "canonical_name"),
            _c("short_description", "short_description"),
            _c("long_description", "long_description"),
            _c("content_type", "content_type"),
            _c("origin_geo_id", "origin_geo_id"),
            _c("origin_date_earliest", "origin_date_earliest", INT),
            _c("origin_date_latest", "origin_date_latest", INT),
            _c("created_at", "created_at", TS),
            _c("updated_at", "updated_at", TS),
        ),
        where=PUBLISHED,
        order="d.slug",
        note="Every published dish, dish and drink.",
    ),
    TableSpec(
        name="dish_names",
        from_clause="dish_names n",
        alias="n",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("language", "language"),
            _c("script", "script"),
            _c("name", "name"),
            _c("kind", "kind"),
            _c("is_primary", "is_primary", BOOL),
            _c("source", "source"),
        ),
        where=PUB_DISH.format(alias="n"),
        order="n.dish_id, n.name",
        note="Names in every language: endonyms, exonyms and transliterations.",
    ),
    # ── Media ───────────────────────────────────────────────────────────────
    TableSpec(
        name="media",
        from_clause="media m",
        alias="m",
        columns=(
            _c("id", "id"),
            _c("storage_key", "storage_key"),
            _c("mime_type", "mime_type"),
            _c("byte_size", "byte_size", INT),
            _c("width", "width", INT),
            _c("height", "height", INT),
            _c("alt_text", "alt_text"),
            _c("credit", "credit"),
            _c("license", "license"),
            _c("rights_statement", "rights_statement"),
            _c("source_url", "source_url"),
            _c("holding_institution", "holding_institution"),
            _c("rights_credit", "rights_credit"),
            _c("rights_transformations", "rights_transformations"),
            _c("rights_share_alike", "rights_share_alike"),
            _c("asset_version", "asset_version"),
            _c("scope_caption", "scope_caption"),
            _c("is_ai_illustration", "is_ai_illustration", BOOL),
            _c("uploaded_at", "uploaded_at", TS),
            _c("variants", "variants", JSON),
            _derived("media_path", "storage_key"),
            _derived("normalized_license", "license"),
        ),
        where=(
            "m.storage_key LIKE 'dishes/%' AND ("
            " EXISTS (SELECT 1 FROM media_attachments ma JOIN dishes d "
            "   ON d.id = ma.target_id WHERE ma.media_id = m.id "
            "   AND ma.target_type = 'dish' AND ma.role = 'cover' "
            "   AND d.status = 'published')"
            " OR EXISTS (SELECT 1 FROM dish_anatomy_parts ap JOIN dishes d "
            "   ON d.id = ap.dish_id WHERE ap.media_id = m.id "
            "   AND d.status = 'published')"
            " OR EXISTS (SELECT 1 FROM dish_practice_notes pn JOIN dishes d "
            "   ON d.id = pn.dish_id WHERE pn.media_id = m.id "
            "   AND d.status = 'published')"
            ")"
        ),
        order="m.storage_key",
        note="Published cover images and drawings, with each item's own licence.",
    ),
    TableSpec(
        name="media_attachments",
        from_clause="media_attachments ma",
        alias="ma",
        columns=(
            _c("id", "id"),
            _c("media_id", "media_id"),
            _c("dish_id", "target_id"),
            _c("role", "role"),
            _c("position", "position", INT),
            _c("attached_at", "attached_at", TS),
        ),
        where=(
            "ma.target_type = 'dish' AND ma.role = 'cover' AND "
            "EXISTS (SELECT 1 FROM dishes d WHERE d.id = ma.target_id "
            "AND d.status = 'published')"
        ),
        order="ma.target_id",
        note="Which image is the cover of which dish.",
    ),
    # ── Depth ───────────────────────────────────────────────────────────────
    TableSpec(
        name="dish_lineages",
        from_clause="dish_lineages l",
        alias="l",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("lineage_id", "lineage_id"),
            _c("role", "role"),
            _c("explanation", "explanation"),
            _c("changed_elements", "changed_elements", JSON),
            _c("confidence_level", "confidence_level"),
            _c("sort_order", "sort_order", INT),
        ),
        where=PUB_DISH.format(alias="l"),
        order="l.dish_id, l.sort_order",
        note="How a dish descends from what came before it.",
    ),
    TableSpec(
        name="lineages",
        from_clause="lineages li",
        alias="li",
        columns=(
            _c("id", "id"),
            _c("slug", "slug"),
            _c("name", "name"),
            _c("short_description", "short_description"),
            _c("long_description", "long_description"),
            _c("concept_summary", "concept_summary"),
            _c("origin_summary", "origin_summary"),
            _c("primary_technique", "primary_technique"),
            _c("confidence_level", "confidence_level"),
            _c("uncertainty_note", "uncertainty_note"),
            _c("cultural_practice_note", "cultural_practice_note"),
            _c("display_order", "display_order", INT),
        ),
        where=PUB_VIA.format(
            link="dish_lineages", value_col="lineage_id", alias="li"
        ),
        order="li.slug",
        note="The lineages referenced by published dishes.",
    ),
    TableSpec(
        name="dish_journey_beats",
        from_clause="dish_journey_beats b",
        alias="b",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("sequence", "sequence", INT),
            _c("place_name", "place_name"),
            _c("lat", "lat", FLOAT),
            _c("lng", "lng", FLOAT),
            _c("year_approx", "year_approx", INT),
            _c("label", "label"),
            _c("confidence", "confidence"),
            _c("source_id", "source_id"),
            _c("title", "title"),
            _c("date_label", "date_label"),
            _c("date_precision", "date_precision"),
            _c("evidence_kind", "evidence_kind"),
            _c("locator", "locator"),
            _c("authors", "authors"),
            _c("place_role", "place_role"),
            _c("scope_note", "scope_note"),
            _c("bounds", "bounds", JSON),
            _c("regions", "regions", JSON),
            _c("changed_element", "changed_element"),
            _c("changed_from", "changed_from"),
            _c("changed_to", "changed_to"),
        ),
        where=PUB_DISH.format(alias="b"),
        order="b.dish_id, b.sequence",
        note="The journey: dated places a dish passed through.",
    ),
    TableSpec(
        name="dish_journey_movements",
        from_clause="dish_journey_movements m",
        alias="m",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("from_beat_id", "from_beat_id"),
            _c("to_beat_id", "to_beat_id"),
            _c("label", "label"),
            _c("confidence", "confidence"),
            _c("source_id", "source_id"),
        ),
        where=PUB_DISH.format(alias="m"),
        order="m.dish_id, m.id",
        note="The movement from one journey beat to the next.",
    ),
    TableSpec(
        name="dish_journey_name_forms",
        from_clause="dish_journey_name_forms n",
        alias="n",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("beat_id", "beat_id"),
            _c("name", "name"),
            _c("language", "language"),
            _c("script", "script"),
            _c("date_label", "date_label"),
            _c("date_precision", "date_precision"),
            _c("source_id", "source_id"),
            _c("locator", "locator"),
            _c("note", "note"),
        ),
        where=PUB_DISH.format(alias="n"),
        order="n.dish_id, n.name",
        note="The names a dish carried at each point in its journey.",
    ),
    TableSpec(
        name="dish_journey_stories",
        from_clause="dish_journey_stories s",
        alias="s",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("claim", "claim"),
            _c("attributed_to", "attributed_to"),
            _c("attribution_kind", "attribution_kind"),
            _c("status", "status"),
            _c("source_id", "source_id"),
            _c("locator", "locator"),
            _c("beat_id", "beat_id"),
        ),
        where=PUB_DISH.format(alias="s"),
        order="s.dish_id, s.id",
        note="The stories attached to a dish's journey.",
    ),
    TableSpec(
        name="dish_journey_quotes",
        from_clause="dish_journey_quotes q",
        alias="q",
        columns=(
            _c("id", "id"),
            _c("beat_id", "beat_id"),
            _c("source_id", "source_id"),
            _c("quote_text", "quote_text"),
            _c("word_count", "word_count", INT),
            _c("language", "language"),
            _c("gloss", "gloss"),
            _c("title", "title"),
            _c("year", "year", INT),
            _c("page", "page"),
            _c("rights_statement", "rights_statement"),
            _c("verified_against_image", "verified_against_image", BOOL),
        ),
        where=PUB_BEAT.format(alias="q", beat_col="beat_id"),
        order="q.beat_id, q.id",
        note="Quoted passages from the sources behind a journey.",
    ),
    TableSpec(
        name="dish_journey_gaps",
        from_clause="dish_journey_gaps g",
        alias="g",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("gap", "gap"),
            _c("looked_where", "looked_where"),
            _c("looked_when", "looked_when"),
            _c("status", "status"),
        ),
        where=PUB_DISH.format(alias="g"),
        order="g.dish_id, g.id",
        note="The gaps in the record — what we looked for and did not find.",
    ),
    TableSpec(
        name="dish_journey_continues",
        from_clause="dish_journey_continues c",
        alias="c",
        columns=(
            _c("id", "id"),
            _c("from_beat_id", "from_beat_id"),
            _c("to_dish_id", "to_dish_id"),
            _c("to_beat_id", "to_beat_id"),
            _c("label", "label"),
            _c("source_id", "source_id"),
            _c("locator", "locator"),
            _c("confidence", "confidence"),
        ),
        where=PUB_BEAT.format(alias="c", beat_col="from_beat_id"),
        order="c.from_beat_id, c.id",
        note="Where a journey beat leads on to another dish.",
    ),
    TableSpec(
        name="dish_anatomy_parts",
        from_clause="dish_anatomy_parts ap",
        alias="ap",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("media_id", "media_id"),
            _c("number", "number", INT),
            _c("component_ref", "component_ref"),
            _c("x_pct", "x_pct", FLOAT),
            _c("y_pct", "y_pct", FLOAT),
            _c("citation_id", "citation_id"),
            _c("label", "label"),
            _c("label_zh", "label_zh"),
            _c("what_it_does", "what_it_does"),
            _c("asset_version", "asset_version"),
            _c("review_state", "review_state"),
        ),
        where=PUB_DISH.format(alias="ap"),
        order="ap.dish_id, ap.number",
        note="The numbered parts of a dish's anatomy drawing.",
    ),
    TableSpec(
        name="dish_venues",
        from_clause="dish_venues v",
        alias="v",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("name", "name"),
            _c("name_gloss", "name_gloss"),
            _c("place_label", "place_label"),
            _c("role", "role"),
            _c("years_label", "years_label"),
            _c("source_id", "source_id"),
            _c("source_locator", "source_locator"),
            _c("status", "status"),
            _c("confidence", "confidence"),
        ),
        where=PUB_DISH.format(alias="v"),
        order="v.dish_id, v.id",
        note="Venues where the dish is eaten, and where it came from.",
    ),
    TableSpec(
        name="dish_culture_items",
        from_clause="dish_culture_items ci",
        alias="ci",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("kind", "kind"),
            _c("place_label", "place_label"),
            _c("period_label", "period_label"),
            _c("label", "label"),
            _c("scope_note", "scope_note"),
            _c("evidence_kind", "evidence_kind"),
            _c("confidence", "confidence"),
            _c("source_id", "source_id"),
            _c("source_locator", "source_locator"),
            _c("source_language", "source_language"),
            _c("attributed_to", "attributed_to"),
        ),
        where=PUB_DISH.format(alias="ci"),
        order="ci.dish_id, ci.id",
        note="The making, the meaning and the place of a dish.",
    ),
    TableSpec(
        name="dish_practice_notes",
        from_clause="dish_practice_notes pn",
        alias="pn",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("kind", "kind"),
            _c("sequence", "sequence", INT),
            _c("dimension", "dimension"),
            _c("label", "label"),
            _c("label_local", "label_local"),
            _c("what_changes", "what_changes"),
            _c("how_achieved", "how_achieved"),
            _c("what_is_perceived", "what_is_perceived"),
            _c("sensory_text", "sensory_text"),
            _c("instruction_text", "instruction_text"),
            _c("question_text", "question_text"),
            _c("answer_text", "answer_text"),
            _c("country", "country"),
            _c("region", "region"),
            _c("context_kind", "context_kind"),
            _c("difference", "difference"),
            _c("study_kind", "study_kind"),
            _c("study_payload", "study_payload", JSON),
            _c("media_id", "media_id"),
            _c("scope_caption", "scope_caption"),
            _c("alt_text", "alt_text"),
            _c("source_id", "source_id"),
            _c("locator", "locator"),
            _c("scope_note", "scope_note"),
        ),
        where=PUB_DISH.format(alias="pn"),
        order="pn.dish_id, pn.sequence, pn.id",
        note="Practice notes: how the dish is actually made at the table.",
    ),
    TableSpec(
        name="dish_sensory_profiles",
        from_clause="dish_sensory_profiles sp",
        alias="sp",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("flavor_tags", "flavor_tags", JSON),
            _c("heat_level", "heat_level"),
            _c("texture_tags", "texture_tags", JSON),
            _c("evidence_status", "evidence_status"),
            _c("disputed", "disputed", BOOL),
            _c("source_id", "source_id"),
            _c("locator", "locator"),
            _c("scope_note", "scope_note"),
        ),
        where=PUB_DISH.format(alias="sp"),
        order="sp.dish_id, sp.id",
        note="Structured flavor tags, heat level and texture descriptors per dish.",
    ),
    TableSpec(
        name="dish_serving_profiles",
        from_clause="dish_serving_profiles sv",
        alias="sv",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("serving_temp", "serving_temp"),
            _c("serving_format", "serving_format"),
            _c("meal_timings", "meal_timings", JSON),
            _c("seasonality", "seasonality"),
            _c("prep_time_min", "prep_time_min", INT),
            _c("prep_time_max", "prep_time_max", INT),
            _c("cook_time_min", "cook_time_min", INT),
            _c("cook_time_max", "cook_time_max", INT),
            _c("evidence_status", "evidence_status"),
            _c("disputed", "disputed", BOOL),
            _c("source_id", "source_id"),
            _c("locator", "locator"),
            _c("scope_note", "scope_note"),
        ),
        where=PUB_DISH.format(alias="sv"),
        order="sv.dish_id, sv.id",
        note="Structured serving temperature, format, meal timing, seasonality and time range.",
    ),
    TableSpec(
        name="dish_accompaniments",
        from_clause="dish_accompaniments da",
        alias="da",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("paired_dish_id", "paired_dish_id"),
            _c("paired_ingredient_id", "paired_ingredient_id"),
            _c("label", "label"),
            _c("label_local", "label_local"),
            _c("role", "role"),
            _c("frequency", "frequency"),
            _c("region_note", "region_note"),
            _c("explanation", "explanation"),
            _c("sequence", "sequence", INT),
            _c("evidence_status", "evidence_status"),
            _c("disputed", "disputed", BOOL),
            _c("source_id", "source_id"),
            _c("locator", "locator"),
            _c("scope_note", "scope_note"),
        ),
        where=PUB_DISH.format(alias="da"),
        order="da.dish_id, da.role, da.sequence, da.id",
        note="Typical side dishes, condiments, carriers, beverages and garnishes served with a dish.",
    ),
    TableSpec(
        name="ingredient_components",
        from_clause="ingredient_components ic",
        alias="ic",
        columns=(
            _c("id", "id"),
            _c("parent_ingredient_id", "parent_ingredient_id"),
            _c("component_ingredient_id", "component_ingredient_id"),
            _c("is_optional", "is_optional", BOOL),
            _c("position", "position", INT),
            _c("note", "note"),
            _c("evidence_status", "evidence_status"),
            _c("disputed", "disputed", BOOL),
            _c("source_id", "source_id"),
            _c("locator", "locator"),
            _c("scope_note", "scope_note"),
        ),
        where=(
            "EXISTS (SELECT 1 FROM ingredients p WHERE p.id = ic.parent_ingredient_id "
            "AND p.status = 'published') "
            "AND EXISTS (SELECT 1 FROM ingredients c WHERE c.id = ic.component_ingredient_id "
            "AND c.status = 'published')"
        ),
        order="ic.parent_ingredient_id, ic.position, ic.id",
        note="Component breakdown of compound ingredients (pastes, sauces, broths).",
    ),
    # ── Places and relations ────────────────────────────────────────────────
    TableSpec(
        name="dish_place_associations",
        from_clause="dish_place_associations pa",
        alias="pa",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("relationship_type", "relationship_type"),
            _c("entity_kind", "entity_kind"),
            _c("entity_id", "entity_id"),
            _c("explanation", "explanation"),
            _c("qualifiers", "qualifiers", JSON),
            _c("evidence_status", "evidence_status"),
            _c("dispute_state", "dispute_state"),
            _c("review_state", "review_state"),
            _c("publication_state", "publication_state"),
        ),
        where=(
            "pa.evidence_status = 'evidenced' AND pa.publication_state = 'published' "
            "AND EXISTS (SELECT 1 FROM dishes d WHERE d.id = pa.dish_id "
            "AND d.status = 'published')"
        ),
        order="pa.dish_id, pa.id",
        note=(
            "Only EVIDENCED place associations. The 2,713 unreviewed "
            "rows are excluded and the exclusion is stated in dataset.json."
        ),
    ),
    TableSpec(
        name="dish_relations",
        from_clause="dish_relations_public r",
        alias="r",
        columns=(
            _c("from_dish_id", "from_dish_id"),
            _c("to_dish_id", "to_dish_id"),
            _c("relation_type", "relation_type"),
            _c("is_symmetric", "is_symmetric", BOOL),
            _c("strength", "strength", INT),
            _c("status", "status"),
        ),
        where=(
            "r.status = 'active' AND "
            "EXISTS (SELECT 1 FROM dishes d WHERE d.id = r.from_dish_id "
            "AND d.status = 'published') AND "
            "EXISTS (SELECT 1 FROM dishes d WHERE d.id = r.to_dish_id "
            "AND d.status = 'published')"
        ),
        order="r.from_dish_id, r.relation_type, r.to_dish_id",
        note="Active relations between published dishes.",
    ),
    TableSpec(
        name="relation_types",
        from_clause="relation_types rt",
        alias="rt",
        columns=(
            _c("id", "id"),
            _c("slug", "slug"),
            _c("name", "name"),
            _c("is_symmetric", "is_symmetric", BOOL),
            _c("description", "description"),
            _c("wikidata_id", "wikidata_id"),
        ),
        where=(
            "EXISTS (SELECT 1 FROM dish_relations_public r "
            "JOIN dishes d ON d.id = r.from_dish_id "
            "WHERE r.relation_type_id = rt.id AND d.status = 'published')"
        ),
        order="rt.slug",
        note="The vocabulary of relation types.",
    ),
    # ── Taxonomy ────────────────────────────────────────────────────────────
    TableSpec(
        name="dish_cuisines",
        from_clause="dish_dish_cuisines dc",
        alias="dc",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("cuisine_id", "value_id"),
            _c("is_primary", "is_primary", BOOL),
            _c("status", "status"),
        ),
        where=PUB_DISH.format(alias="dc"),
        order="dc.dish_id, dc.id",
        note="Which cuisines a dish belongs to.",
    ),
    TableSpec(
        name="cuisines",
        from_clause="dish_cuisines c",
        alias="c",
        columns=(
            _c("id", "id"),
            _c("slug", "slug"),
            _c("name", "name"),
            _c("description", "description"),
            _c("country_code", "country_code"),
            _c("wikidata_id", "wikidata_id"),
        ),
        where=PUB_VIA.format(
            link="dish_dish_cuisines", value_col="value_id", alias="c"
        ),
        order="c.slug",
        note="The cuisine vocabulary.",
    ),
    TableSpec(
        name="dish_families",
        from_clause="dish_dish_families df",
        alias="df",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("family_id", "value_id"),
            _c("is_primary", "is_primary", BOOL),
            _c("status", "status"),
        ),
        where=PUB_DISH.format(alias="df"),
        order="df.dish_id, df.id",
        note="Which dish families a dish belongs to.",
    ),
    TableSpec(
        name="families",
        from_clause="dish_families f",
        alias="f",
        columns=(
            _c("id", "id"),
            _c("slug", "slug"),
            _c("name", "name"),
            _c("description", "description"),
            _c("parent_id", "parent_id"),
            _c("wikidata_id", "wikidata_id"),
            _c("family_class", "family_class"),
            _c("listed", "listed", BOOL),
        ),
        where=PUB_VIA.format(
            link="dish_dish_families", value_col="value_id", alias="f"
        ),
        order="f.slug",
        note="The dish-family vocabulary.",
    ),
    TableSpec(
        name="dish_traditions",
        from_clause="dish_dish_traditions dt",
        alias="dt",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("tradition_id", "value_id"),
            _c("status", "status"),
        ),
        where=PUB_DISH.format(alias="dt"),
        order="dt.dish_id, dt.id",
        note="Which traditions a dish belongs to.",
    ),
    TableSpec(
        name="traditions",
        from_clause="dish_traditions t",
        alias="t",
        columns=(
            _c("id", "id"),
            _c("slug", "slug"),
            _c("name", "name"),
            _c("description", "description"),
            _c("definition", "definition"),
            _c("source", "source"),
            _c("wikidata_id", "wikidata_id"),
        ),
        where=PUB_VIA.format(
            link="dish_dish_traditions", value_col="value_id", alias="t"
        ),
        order="t.slug",
        note="The tradition vocabulary.",
    ),
    TableSpec(
        name="dish_techniques",
        from_clause="dish_dish_techniques dt",
        alias="dt",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("technique_id", "value_id"),
            _c("status", "status"),
        ),
        where=PUB_DISH.format(alias="dt"),
        order="dt.dish_id, dt.id",
        note="Which techniques a dish uses.",
    ),
    TableSpec(
        name="techniques",
        from_clause="dish_techniques t",
        alias="t",
        columns=(
            _c("id", "id"),
            _c("slug", "slug"),
            _c("name", "name"),
            _c("description", "description"),
            _c("foodon_id", "foodon_id"),
            _c("wikidata_id", "wikidata_id"),
        ),
        where=PUB_VIA.format(
            link="dish_dish_techniques", value_col="value_id", alias="t"
        ),
        order="t.slug",
        note="The technique vocabulary.",
    ),
    TableSpec(
        name="dish_ingredient_categories",
        from_clause="dish_dish_ingredient_categories di",
        alias="di",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("ingredient_category_id", "value_id"),
            _c("status", "status"),
        ),
        where=PUB_DISH.format(alias="di"),
        order="di.dish_id, di.id",
        note="Which ingredient categories a dish uses.",
    ),
    TableSpec(
        name="ingredient_categories",
        from_clause="ingredient_categories ic",
        alias="ic",
        columns=(
            _c("id", "id"),
            _c("slug", "slug"),
            _c("name", "name"),
            _c("parent_id", "parent_id"),
            _c("description", "description"),
            _c("foodon_id", "foodon_id"),
            _c("wikidata_id", "wikidata_id"),
        ),
        where=PUB_VIA.format(
            link="dish_dish_ingredient_categories",
            value_col="value_id",
            alias="ic",
        ),
        order="ic.slug",
        note="The ingredient-category vocabulary.",
    ),
    TableSpec(
        name="dish_categories",
        from_clause="dish_categories dc",
        alias="dc",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("category_id", "category_id"),
            _c("is_primary", "is_primary", BOOL),
        ),
        where=PUB_DISH.format(alias="dc"),
        order="dc.dish_id, dc.id",
        note="Which categories a dish belongs to.",
    ),
    TableSpec(
        name="categories",
        from_clause="categories c",
        alias="c",
        columns=(
            _c("id", "id"),
            _c("parent_id", "parent_id"),
            _c("name", "name"),
            _c("slug", "slug"),
            _c("description", "description"),
            _c("icon", "icon"),
            _c("display_order", "display_order", INT),
            _c("kind", "kind"),
        ),
        where=PUB_VIA.format(
            link="dish_categories", value_col="category_id", alias="c"
        ),
        order="c.slug",
        note="The category vocabulary.",
    ),
    TableSpec(
        name="dish_preparations",
        from_clause="dish_preparations dp",
        alias="dp",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("method_id", "method_id"),
            _c("steps", "steps"),
            _c("duration_minutes", "duration_minutes", INT),
            _c("difficulty", "difficulty", INT),
            _c("sequence_order", "sequence_order", INT),
        ),
        where=PUB_DISH.format(alias="dp"),
        order="dp.dish_id, dp.sequence_order, dp.id",
        note="How a dish is prepared.",
    ),
    TableSpec(
        name="preparation_methods",
        from_clause="preparation_methods pm",
        alias="pm",
        columns=(
            _c("id", "id"),
            _c("name", "name"),
            _c("slug", "slug"),
            _c("category", "category"),
            _c("description", "description"),
            _c("equipment", "equipment", JSON),
            _c("temperature_min_c", "temperature_min_c"),
            _c("temperature_max_c", "temperature_max_c"),
            _c("energy_footprint", "energy_footprint"),
        ),
        where=PUB_VIA.format(
            link="dish_preparations", value_col="method_id", alias="pm"
        ),
        order="pm.slug",
        note="The preparation-method vocabulary.",
    ),
    TableSpec(
        name="dish_ingredients",
        from_clause="dish_ingredients di",
        alias="di",
        columns=(
            _c("id", "id"),
            _c("dish_id", "dish_id"),
            _c("ingredient_id", "ingredient_id"),
            _c("variant_id", "variant_id"),
            _c("position", "position", INT),
            _c("quantity", "quantity"),
            _c("unit", "unit"),
            _c("is_optional", "is_optional", BOOL),
            _c("preparation_note", "preparation_note"),
        ),
        where=PUB_DISH.format(alias="di"),
        order="di.dish_id, di.position, di.id",
        note="The ingredients of a dish.",
    ),
    TableSpec(
        name="ingredients",
        from_clause="ingredients i",
        alias="i",
        columns=(
            _c("id", "id"),
            _c("canonical_name", "canonical_name"),
            _c("slug", "slug"),
            _c("scientific_name", "scientific_name"),
            _c("category", "category"),
            _c("short_description", "short_description"),
            _c("long_description", "long_description"),
            _c("domestication_date_earliest", "domestication_date_earliest", INT),
            _c("domestication_date_latest", "domestication_date_latest", INT),
            _c("origin_geo_id", "origin_geo_id"),
            _c("status", "status"),
            _c("ubiquitous", "ubiquitous", BOOL),
        ),
        where=PUB_VIA.format(
            link="dish_ingredients", value_col="ingredient_id", alias="i"
        ),
        order="i.slug",
        note="The ingredient vocabulary.",
    ),
    # ── Sources and claims ──────────────────────────────────────────────────
    TableSpec(
        name="sources",
        from_clause="sources s",
        alias="s",
        columns=(
            _c("id", "id"),
            _c("source_type", "source_type"),
            _c("title", "title"),
            _c("authors", "authors", JSON),
            _c("year", "year", INT),
            _c("publisher", "publisher"),
            _c("isbn", "isbn"),
            _c("doi", "doi"),
            _c("url", "url"),
            _c("archive_name", "archive_name"),
            _c("archive_catalog_id", "archive_catalog_id"),
            _c("citation_text", "citation_text"),
            _c("language", "language"),
            _c("reliability", "reliability"),
            _c("source_class", "source_class"),
        ),
        where=(
            "EXISTS (SELECT 1 FROM citations c JOIN dishes d ON d.id = c.target_id "
            "WHERE c.source_id = s.id AND c.target_type = 'dish' "
            "AND d.status = 'published') "
            # A citation can point at an ANATOMY PART rather than a dish.
            # The `citations` table exports those too, so a source
            # reachable ONLY through one of them must be exported as
            # well -- otherwise the export contains a claim citing a
            # source the reader cannot look up.
            "OR EXISTS (SELECT 1 FROM citations c "
            "JOIN dish_anatomy_parts ap ON ap.id = c.target_id "
            "JOIN dishes d ON d.id = ap.dish_id WHERE c.source_id = s.id "
            "AND c.target_type = 'dish_anatomy_part' "
            "AND d.status = 'published') "
            "OR EXISTS (SELECT 1 FROM claim_citations cc "
            "JOIN statements st ON st.id = cc.statement_id "
            "JOIN dishes d ON d.id = st.subject_id "
            "WHERE cc.source_id = s.id AND st.subject_type = 'dish' "
            "AND d.status = 'published') "
            "OR EXISTS (SELECT 1 FROM dish_culture_items ci "
            "JOIN dishes d ON d.id = ci.dish_id WHERE ci.source_id = s.id "
            "AND d.status = 'published') "
            "OR EXISTS (SELECT 1 FROM dish_venues v "
            "JOIN dishes d ON d.id = v.dish_id WHERE v.source_id = s.id "
            "AND d.status = 'published') "
            "OR EXISTS (SELECT 1 FROM dish_journey_beats b "
            "JOIN dishes d ON d.id = b.dish_id WHERE b.source_id = s.id "
            "AND d.status = 'published') "
            # The journey's other tables. Each of these carries its own
            # `source_id`, and a source referenced ONLY from one of them
            # would otherwise be exported with a dangling reference --
            # the claim would cite a source the reader cannot look up.
            "OR EXISTS (SELECT 1 FROM dish_journey_movements jm "
            "JOIN dishes d ON d.id = jm.dish_id WHERE jm.source_id = s.id "
            "AND d.status = 'published') "
            "OR EXISTS (SELECT 1 FROM dish_journey_stories js "
            "JOIN dishes d ON d.id = js.dish_id WHERE js.source_id = s.id "
            "AND d.status = 'published') "
            "OR EXISTS (SELECT 1 FROM dish_journey_name_forms jn "
            "JOIN dishes d ON d.id = jn.dish_id WHERE jn.source_id = s.id "
            "AND d.status = 'published') "
            "OR EXISTS (SELECT 1 FROM dish_journey_quotes jq "
            "JOIN dish_journey_beats jb ON jb.id = jq.beat_id "
            "JOIN dishes d ON d.id = jb.dish_id WHERE jq.source_id = s.id "
            "AND d.status = 'published') "
            "OR EXISTS (SELECT 1 FROM dish_journey_continues jc "
            "JOIN dish_journey_beats jb ON jb.id = jc.from_beat_id "
            "JOIN dishes d ON d.id = jb.dish_id WHERE jc.source_id = s.id "
            "AND d.status = 'published') "
            "OR EXISTS (SELECT 1 FROM dish_practice_notes pn "
            "JOIN dishes d ON d.id = pn.dish_id WHERE pn.source_id = s.id "
            "AND d.status = 'published')"
        ),
        order="s.title",
        note="The sources behind the exported claims.",
    ),
    TableSpec(
        name="citations",
        from_clause="citations c",
        alias="c",
        columns=(
            _c("id", "id"),
            _c("source_id", "source_id"),
            _c("target_type", "target_type"),
            _c("dish_id", "target_id"),
            _c("claim_text", "claim_text"),
            _c("location", "location"),
            _c("added_at", "added_at", TS),
        ),
        where=(
            "(c.target_type = 'dish' AND EXISTS (SELECT 1 FROM dishes d "
            "WHERE d.id = c.target_id AND d.status = 'published')) "
            "OR (c.target_type = 'dish_anatomy_part' AND EXISTS ("
            "SELECT 1 FROM dish_anatomy_parts ap JOIN dishes d "
            "ON d.id = ap.dish_id WHERE ap.id = c.target_id "
            "AND d.status = 'published'))"
        ),
        order="c.target_id, c.id",
        note="A claim, the source it rests on, and where in that source.",
    ),
    TableSpec(
        name="claim_citations",
        from_clause="claim_citations cc",
        alias="cc",
        columns=(
            _c("id", "id"),
            _c("statement_id", "statement_id"),
            _c("source_id", "source_id"),
            _c("stance", "stance"),
            _c("locator", "locator"),
            _c("excerpt", "excerpt"),
            _c("retrieved_at", "retrieved_at", TS),
            _c("excerpt_validated", "excerpt_validated", BOOL),
            _c("created_at", "created_at", TS),
        ),
        where=PUB_STATEMENT.format(alias="cc"),
        order="cc.statement_id, cc.id",
        note="Which source backs which claim, and how firmly.",
    ),
    TableSpec(
        name="statements",
        from_clause="statements st",
        alias="st",
        columns=(
            _c("id", "id"),
            _c("subject_type", "subject_type"),
            _c("dish_id", "subject_id"),
            _c("predicate_id", "predicate_id"),
            _c("value_type", "value_type"),
            _c("value_ref", "value_ref"),
            _c("value_literal", "value_literal"),
            _c("value_literal_type", "value_literal_type"),
            _c("qualifiers", "qualifiers", JSON),
            _c("claim_class", "claim_class"),
            _c("review_status", "status"),
            _c("independence", "independence"),
            _c("evidence_status", "evidence_status"),
            _c("dispute_state", "dispute_state"),
            _c("research_outcome", "research_outcome"),
        ),
        where=(
            "st.subject_type = 'dish' AND EXISTS (SELECT 1 FROM dishes d "
            "WHERE d.id = st.subject_id AND d.status = 'published')"
        ),
        order="st.subject_id, st.id",
        note=(
            "The claims. `review_status` is exported EXPLICITLY so a "
            "consumer can see that a claim is still `research_pending` "
            "rather than settled."
        ),
    ),
    TableSpec(
        name="predicates",
        from_clause="predicates pr",
        alias="pr",
        columns=(
            _c("id", "id"),
            _c("slug", "slug"),
            _c("name", "name"),
            _c("value_kind", "value_kind"),
            _c("value_type", "value_type"),
            _c("description", "description"),
        ),
        where=(
            "EXISTS (SELECT 1 FROM statements st JOIN dishes d "
            "ON d.id = st.subject_id WHERE st.predicate_id = pr.id "
            "AND st.subject_type = 'dish' AND d.status = 'published')"
        ),
        order="pr.slug",
        note="The vocabulary of claim predicates.",
    ),
    # ── Geography ───────────────────────────────────────────────────────────
    TableSpec(
        name="geo_entities",
        from_clause="geo_entities g",
        alias="g",
        columns=(
            _c("id", "id"),
            _c("iso_code", "iso_code"),
            _c("name", "name"),
            _c("local_name", "local_name"),
            _c("entity_type", "entity_type"),
            _c("parent_id", "parent_id"),
            _c("population", "population", INT),
            _c("area_km2", "area_km2"),
            _c("wikidata_id", "wikidata_id"),
            _c("status", "status"),
            _c("name_source", "name_source"),
            _c("subdivision_type", "subdivision_type"),
            _c("iso_version", "iso_version"),
            _c("dissolved", "dissolved"),
            _c("same_as_entity_id", "same_as_entity_id"),
        ),
        where=(
            "EXISTS (SELECT 1 FROM dishes d WHERE d.origin_geo_id = g.id "
            "AND d.status = 'published') "
            "OR EXISTS (SELECT 1 FROM dish_place_associations pa "
            "JOIN dishes d ON d.id = pa.dish_id WHERE pa.entity_id = g.id "
            "AND pa.entity_kind = 'place' AND pa.evidence_status = 'evidenced' "
            "AND d.status = 'published')"
        ),
        order="g.name",
        note="The places the exported dishes come from.",
    ),
)

TABLES_BY_NAME: dict[str, TableSpec] = {t.name: t for t in TABLES}

# ── The forbidden ───────────────────────────────────────────────────────────

#: Tables that must never appear in an export. Each is a category the
#: export has no business carrying, and the reason is not decoration.
FORBIDDEN_TABLES: dict[str, str] = {
    # Identity and session.
    "users": "PII — user accounts.",
    "user": "PII — user accounts.",
    "account": "PII — provider accounts.",
    "session": "PII — live sessions.",
    "sessions": "PII — live sessions.",
    "passkey": "credentials.",
    "verification": "credentials — one-time codes.",
    "user_id": "PII.",
    # Secrets.
    "publish_credential": "credentials.",
    "service_accounts": "credentials.",
    "recipe_auto_publish_token": "credentials.",
    # Editorial internals.
    "edit_history": "internal audit trail.",
    "editorial_review_queue": "internal workflow.",
    "statement_review_queue": "internal workflow.",
    "statement_status_log": "internal workflow.",
    "association_review_log": "internal workflow.",
    "content_permissions": "internal workflow.",
    "pool_a_review_samples": "internal workflow.",
    "source_candidates": "internal workflow.",
    "expert_credentials": "PII — people.",
    "comments": "user content.",
    "watch_list": "user content.",
    "rate_limit": "operational.",
    # Draft surfaces.
    "recipe_claims": "draft surface.",
    "recipe_confidence": "draft surface.",
    "recipe_ingredient_substitutes": "draft surface.",
    "recipe_ingredients": "draft surface.",
    "recipe_publish_log": "draft surface.",
    "recipe_publishable": "draft surface.",
    "recipe_published": "draft surface.",
    "recipe_sentences": "draft surface.",
    "recipe_settings": "draft surface.",
    "recipe_translations": "draft surface.",
    "recipes": "draft surface.",
    "anatomy_illustration_jobs": "internal — model prompts and error text.",
    "dish_place_associations_admin": "internal.",
    "description_sentence_translations": "draft surface.",
    "description_sentences": "draft surface.",
    "dish_translations_archived": "internal archive.",
}

#: Column names that must never appear in an export. These are actor
#: identifiers, credentials, or internal bookkeeping.
FORBIDDEN_COLUMNS: dict[str, str] = {
    "created_by": "actor identifier.",
    "last_edited_by": "actor identifier.",
    "uploaded_by": "actor identifier.",
    "verified_by": "actor identifier.",
    "published_by": "actor identifier.",
    "reviewed_by": "actor identifier.",
    "added_by": "actor identifier.",
    "created_at_by": "actor identifier.",
    "quarantine_note": "internal editorial note.",
    "source_notes": "internal editorial note.",
    "legacy_value": "internal — the unreviewed original of an excluded row.",
    "provenance": "internal — the import marker, not the content.",
    "reason": "internal editorial note.",
    "prompt": "internal — model prompt.",
    "prompt_revision": "internal — model prompt.",
    "brief": "internal — model brief.",
    "error_message": "internal.",
    "error_code": "internal.",
    "password": "credential.",
    "password_hash": "credential.",
    "token": "credential.",
    "secret": "credential.",
    "api_key": "credential.",
    "access_key": "credential.",
    "secret_key": "credential.",
    "email": "PII.",
    "user_id": "PII.",
    "session_id": "PII.",
    "ip_address": "PII.",
}

#: Object-storage names that must never appear in an export.
FORBIDDEN_BUCKETS: tuple[str, ...] = (
    "gustale-media",
    "gustale-media-private",
    "illustration-master",
    "scribe-media",
    "scribe-public",
    "bali-business-media",
    "bali-business-public",
    "bali-day-media",
    "bali-day-public",
    "shared-postgres",
)

#: The only object-storage namespace that may appear in an export.
PUBLIC_MEDIA_PREFIX = "dishes/"

#: Content licence for the exported data. The media keep their OWN
#: licences, which are almost never this one — see the manifest.
CONTENT_LICENSE = "CC-BY-SA-4.0"

#: The code licence of the exporter itself.
CODE_LICENSE = "AGPL-3.0"

#: The single domain. Rule 12: `gustale.com` only.
PUBLIC_BASE_URL = "https://gustale.com"

#: The path the artefacts are served under.
OPEN_DATA_PATH = "/open-data/v1"

#: The schema version of the ARTEFACT CONTRACT. Bump this when a
#: consumer would need to change to keep reading the export.
SCHEMA_VERSION = "1.0.0"


def exported_column_names() -> set[str]:
    """Every column name the export carries."""
    names: set[str] = set()
    for table in TABLES:
        for column in table.columns:
            names.add(column.name)
    return names


# ── The source tables ───────────────────────────────────────────────────────

#: A table name in a SQL clause. The exporter's SQL is generated here, so
#: the shape is known: a lowercase identifier after FROM or JOIN.
_SOURCE_TABLE_RE = re.compile(r"\b(?:FROM|JOIN)\s+([a-z_][a-z0-9_]*)", re.IGNORECASE)

#: The two ledgers the fingerprint reads. They are not part of any
#: table's FROM clause, so they are named here.
LEDGER_TABLES: tuple[str, ...] = ("gus_migrations_applied", "gus_bundles_applied")


def source_tables() -> list[str]:
    """Every SOURCE table the export's SQL reads.

    This is the least-privilege grant list: the tables the export
    actually touches, and nothing else. It is derived from the SQL the
    exporter generates, so it cannot drift from the queries.

    It is deliberately NOT "every table in the schema". Granting
    `SELECT ON ALL TABLES` would hand the export role the ability to
    read `users`, `session`, `passkey`, `publish_credential` and every
    other private table -- a read-only role that can read the password
    table is not least-privilege, it is a smaller blast radius.
    """
    names: set[str] = set()
    for table in TABLES:
        for clause in (f"FROM {table.from_clause}", table.where):
            for match in _SOURCE_TABLE_RE.findall(clause):
                names.add(match)
    names.update(LEDGER_TABLES)
    return sorted(names)


def grant_statements(role: str) -> list[str]:
    """The GRANT statements that give `role` exactly read access.

    Generated from :func:`source_tables`, so the grant list is the
    export's own dependency list and cannot drift from it.
    """
    tables = ", ".join(f"public.{name}" for name in source_tables())
    return [
        f"CREATE ROLE {role} LOGIN;",
        f"GRANT CONNECT ON DATABASE gustale TO {role};",
        f"GRANT USAGE ON SCHEMA public TO {role};",
        f"GRANT SELECT ON TABLE {tables} TO {role};",
    ]
