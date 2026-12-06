"""
Writing the rows.

THE WRITE PATTERN

Every row is written the same way, and the pattern is chosen so that
the SAME code produces the same database twice:

  * an INSERT for a row whose natural key is not in the database;
  * an UPDATE for a row whose natural key IS in the database, setting
    only the MANAGED columns.

The update is deliberately narrow. It sets the managed columns and
nothing else. It does not touch `created_at`, it does not touch
`id`, and it does not touch the natural key -- those columns are how
the row was FOUND, and rewriting the key would make the update a
different row.

So the natural key columns are excluded from the SET list, and the
managed columns are the SET list. That is the whole of it.

WHY NOT DELETE-AND-REINSERT

Because it would destroy the row's identity. The `id` is a uuid that
other rows may point at -- a translation points at its culture item
-- and re-inserting would mint a new one, orphaning the
translations. And it would lose `created_at`, which is when the
claim was first recorded.

So an edit is an UPDATE, and the diff says which columns changed.
"""

from __future__ import annotations

import json
from typing import Any

from bundle_diff import (
    CULTURE_ITEMS,
    DEFAULT_NONE,
    SOURCES,
    VENUES,
    Diff,
    TableSpec,
    default_for,
)


def _q(value: Any) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return repr(value)
    if isinstance(value, (list, tuple, dict)):
        # A JSONB column. Python's `repr` of a list is not JSON, and
        # the `::jsonb` cast would fail on it -- so the JSON TEXT is
        # produced here and quoted like any other string.
        import json as _json

        text = _json.dumps(list(value) if isinstance(value, tuple) else value)
        return "'" + text.replace("'", "''") + "'"
    return "'" + str(value).replace("'", "''") + "'"


def _dish_id_of(conn: Any, bundle: Any) -> str:
    """The id of the bundle's dish.

    The lookup is by SLUG, so it is the same id on every database that
    holds the dish -- and it is resolved fresh each time it is needed,
    because a lookup that is resolved once and threaded through the
    writers is a lookup that can be stale.
    """
    dish = conn.query(
        "SELECT id::text AS id FROM public.dishes WHERE slug = %s", [bundle.dish_slug]
    )
    if not dish:
        raise RuntimeError(f"the dish {bundle.dish_slug!r} does not exist.")
    return dish[0]["id"]


def _sql_type(value: Any, column_type: str) -> str:
    """The literal, cast to the column's type.

    The cast matters: a `uuid` column given the string 'abc' would
    fail at the cast rather than at the constraint, and a `timestamptz`
    column given a bare string is fine either way -- but a cast makes
    the intent explicit and turns a bad value into an error at the
    right place.
    """
    literal = _q(value)
    if column_type in ("uuid",):
        return f"{literal}::uuid"
    if column_type in ("integer", "bigint", "smallint"):
        return f"{literal}::bigint"
    if column_type in ("boolean",):
        return f"{literal}::boolean"
    if column_type in ("jsonb",):
        return f"{literal}::jsonb"
    if column_type in ("timestamptz", "timestamp with time zone"):
        return f"{literal}::timestamptz"
    if column_type in ("numeric", "decimal"):
        return f"{literal}::numeric"
    return literal


def write_rows(bundle: Any, conn: Any, diff: Diff) -> None:
    """Write every changed row.

    The order is the dependency order: sources, then culture items,
    then venues, then the translations. A translation points at its
    parent, so the parent has to exist first.

    The depth blocks come after the translations, and the journey
    beats come BEFORE the journey movements: a movement points at two
    beats, so both beats have to exist first.
    """
    from bundle_plan import _column_types

    dish = conn.query("SELECT id::text AS id FROM public.dishes WHERE slug = %s", [bundle.dish_slug])
    if not dish:
        raise RuntimeError(f"the dish {bundle.dish_slug!r} does not exist.")
    dish_id = dish[0]["id"]

    _write_sources(bundle, conn, diff, _column_types(conn, "sources"))
    _write_culture_items(bundle, conn, diff, dish_id, _column_types(conn, "dish_culture_items"))
    _write_venues(bundle, conn, diff, dish_id, _column_types(conn, "dish_venues"))
    _write_culture_item_translations(bundle, conn, diff)
    _write_venue_translations(bundle, conn, diff)

    # ── the depth blocks ────────────────────────────────────────────
    # A dish may carry an "unset" marker for a dimension: the row in
    # `dish_dimension_unset` says "no value recorded and no source
    # yet". The database's trigger refuses a value for a dimension
    # that is still marked unset, and refuses an unset marker for a
    # dimension that already has a value -- so the marker and the
    # value cannot both exist.
    #
    # A bundle that supplies a value is supplying the SOURCE the marker
    # says is missing, so the marker goes, in the SAME transaction,
    # BEFORE the value is written. 379 published dishes carry such a
    # marker, so this is the normal case, not an edge case.
    _clear_unset_dimensions(bundle, conn, dish_id)

    _write_lineages(bundle, conn, diff, dish_id, _column_types(conn, "dish_lineages"))
    _write_ingredients(bundle, conn, diff, dish_id, _column_types(conn, "dish_ingredients"))
    _write_ingredient_categories(
        bundle, conn, diff, dish_id,
        _column_types(conn, "dish_dish_ingredient_categories"),
    )
    _write_journey_beats(
        bundle, conn, diff, dish_id, _column_types(conn, "dish_journey_beats")
    )
    # The movements come last: they point at the beats.
    _write_journey_movements(
        bundle, conn, diff, dish_id, _column_types(conn, "dish_journey_movements")
    )
    # PHASE D. The practice notes -- the dish's preparations, its
    # sensory portrait, its at-the-table instructions, its questions,
    # its present-day contexts and its optional study.
    #
    # It is guarded by the same `if bundle.practice_notes:` the diff
    # used, so a bundle with no practice note writes nothing at all --
    # which is what keeps every existing bundle 0-delta idempotent.
    if bundle.practice_notes:
        _write_practice_notes(
            bundle, conn, diff, dish_id,
            _column_types(conn, "dish_practice_notes"),
        )


def _changes_for(diff: Diff, table: str, action: str) -> list:
    return [c for c in diff.changes if c.table == table and c.action == action]


#: The dimension name a bundle block sets, and the table that holds the
#: value. The trigger's own mapping uses the same names.
_DIMENSION_TABLES = {
    "ingredient_category": "dish_dish_ingredient_categories",
}


def _clear_unset_dimensions(bundle: Any, conn: Any, dish_id: str) -> None:
    """Remove the "unset" markers for the dimensions this bundle fills.

    The marker says "no value recorded and no source yet". This bundle
    is the source, so the marker is no longer true -- and the database
    refuses to hold both.

    Only the dimensions the bundle ACTUALLY carries a value for are
    cleared. A marker for a dimension the bundle says nothing about
    stays, because "we know nothing about this dish's technique" is
    still true.
    """
    dimensions: set[str] = set()
    if bundle.ingredient_categories:
        dimensions.add("ingredient_category")

    if not dimensions:
        return

    for dimension in sorted(dimensions):
        rows = conn.query(
            "SELECT id::text AS id FROM public.dish_dimension_unset "
            "WHERE dish_id = %s AND dimension = %s",
            [dish_id, dimension],
        )
        for row in rows:
            conn.execute(
                "DELETE FROM public.dish_dimension_unset WHERE id = %s::uuid",
                [row["id"]],
            )


def _write_sources(bundle: Any, conn: Any, diff: Diff, types: dict[str, str]) -> None:
    """The bundle's sources.

    A source's id is DERIVED, so an insert is safe to retry: the id
    is the same every time, and a second insert would collide with
    the row the first one made. So the insert is
    `ON CONFLICT (id) DO NOTHING` -- and then the UPDATE path brings
    the row to the wanted state.
    """
    for change in _changes_for(diff, "sources", "insert"):
        src = bundle.source_by_key(_key_for_source(change))
        if src is None:
            continue
        cols = {
            "id": src.id,
            "source_type": src.source_type,
            "title": src.title,
            "url": src.url,
            "year": src.year,
            "language": src.language,
            "citation_text": src.citation_text,
        }
        if src.source_class is not None:
            cols["source_class"] = src.source_class
        names = list(cols)
        values = ", ".join(_sql_type(cols[n], types.get(n, "text")) for n in names)
        conn.execute(
            f"""
            INSERT INTO public.sources ({', '.join(names)})
            VALUES ({values})
            ON CONFLICT (id) DO NOTHING
            """,
            [],
        )

    for change in _changes_for(diff, "sources", "update"):
        src = bundle.source_by_key(_key_for_source(change))
        if src is None:
            continue
        # NOTE: `source_class` is deliberately absent. A bundle may
        # give a source its tier when it creates the source, but it
        # may not change a tier that is already in the database --
        # otherwise a bundle could promote its own evidence by
        # re-tiering a source it already cites.
        wanted = {
            "source_type": src.source_type,
            "title": src.title,
            "url": src.url,
            "year": src.year,
            "language": src.language,
            "citation_text": src.citation_text,
        }
        sets = ", ".join(f"{n} = {_sql_type(v, types.get(n, 'text'))}" for n, v in wanted.items())
        conn.execute(
            f"UPDATE public.sources SET {sets} WHERE id = '{src.id}'::uuid",
            [],
        )


def _key_for_source(change: Any) -> str:
    """The source's bundle key, from the change's id.

    The diff keyed a source by its id, and the bundle keys it by its
    bare key. The id is derived from the key, so the key is
    recovered by inverting the derivation over the bundle's sources.
    """
    return change.bundle_key


def _write_culture_items(
    bundle: Any, conn: Any, diff: Diff, dish_id: str, types: dict[str, str]
) -> None:
    """The bundle's culture items."""
    by_key = {item.key: item for item in bundle.culture_items}

    for change in _changes_for(diff, "dish_culture_items", "insert"):
        item = by_key.get(change.bundle_key)
        if item is None:
            continue
        src = bundle.source_by_key(item.source)
        cols = {
            "dish_id": dish_id,
            "kind": item.kind,
            "place_label": item.place_label,
            "period_label": item.period_label,
            "source_id": src.id if src else item.source,
            "source_locator": item.locator,
            "label": item.label,
            "scope_note": item.scope_note,
            "evidence_kind": item.evidence_kind,
            "confidence": item.confidence,
            "source_language": item.source_language,
            "attributed_to": item.attributed_to,
        }
        # The id is DERIVED from the item's canonical key, so the row
        # this apply creates is the SAME row the pilot created -- the
        # same uuid, not merely the same content. Without it the
        # database would mint a random uuid4 and the bundle would
        # produce a different set of rows than the pilot's.
        if item.derived_id:
            cols = {"id": item.derived_id, **cols}
        names = list(cols)
        values = ", ".join(_sql_type(cols[n], types.get(n, "text")) for n in names)
        conn.execute(
            f"INSERT INTO public.dish_culture_items ({', '.join(names)}) VALUES ({values}) "
            "ON CONFLICT (id) DO NOTHING",
            [],
        )

    for change in _changes_for(diff, "dish_culture_items", "update"):
        item = by_key.get(change.bundle_key)
        if item is None:
            continue
        src = bundle.source_by_key(item.source)
        managed = {
            "label": item.label,
            "scope_note": item.scope_note,
            "evidence_kind": item.evidence_kind,
            "confidence": item.confidence,
            "source_language": item.source_language,
            "attributed_to": item.attributed_to,
        }
        sets = ", ".join(f"{n} = {_sql_type(v, types.get(n, 'text'))}" for n, v in managed.items())
        where = _where_for_item(item, dish_id, src)
        conn.execute(f"UPDATE public.dish_culture_items SET {sets} WHERE {where}", [])


def _where_for_item(item: Any, dish_id: str, src: Any) -> str:
    """The WHERE that finds a culture item by its natural key."""
    return (
        f"dish_id = '{dish_id}'::uuid AND kind = {_q(item.kind)} "
        f"AND place_label IS NOT DISTINCT FROM {_q(item.place_label)} "
        f"AND period_label IS NOT DISTINCT FROM {_q(item.period_label)} "
        f"AND source_id = '{(src.id if src else item.source)}'::uuid "
        f"AND source_locator = {_q(item.locator)}"
    )


def _write_venues(
    bundle: Any, conn: Any, diff: Diff, dish_id: str, types: dict[str, str]
) -> None:
    """The bundle's venues."""
    by_key = {v.key: v for v in bundle.venues}

    for change in _changes_for(diff, "dish_venues", "insert"):
        venue = by_key.get(change.bundle_key)
        if venue is None:
            continue
        src = bundle.source_by_key(venue.source)
        status_src = bundle.source_by_key(venue.status_source) if venue.status_source else None
        cols = {
            "dish_id": dish_id,
            "name": venue.name,
            "place_label": venue.place_label,
            "role": venue.role,
            "source_id": src.id if src else venue.source,
            "source_locator": venue.locator,
            "name_gloss": venue.name_gloss,
            "years_label": venue.years_label,
            "status": venue.status,
            "status_source_id": status_src.id if status_src else None,
            "status_checked_at": venue.status_checked_at_iso,
        }
        # The id is DERIVED from the venue's canonical key, so the row
        # this apply creates is the SAME row the pilot created. See
        # _write_culture_items.
        if venue.derived_id:
            cols = {"id": venue.derived_id, **cols}
        names = list(cols)
        values = ", ".join(_sql_type(cols[n], types.get(n, "text")) for n in names)
        conn.execute(
            f"INSERT INTO public.dish_venues ({', '.join(names)}) VALUES ({values}) "
            "ON CONFLICT (id) DO NOTHING",
            [],
        )

    for change in _changes_for(diff, "dish_venues", "update"):
        venue = by_key.get(change.bundle_key)
        if venue is None:
            continue
        src = bundle.source_by_key(venue.source)
        status_src = bundle.source_by_key(venue.status_source) if venue.status_source else None
        managed = {
            "name_gloss": venue.name_gloss,
            "years_label": venue.years_label,
            "status": venue.status,
            "status_source_id": status_src.id if status_src else None,
            "status_checked_at": venue.status_checked_at_iso,
        }
        sets = ", ".join(f"{n} = {_sql_type(v, types.get(n, 'text'))}" for n, v in managed.items())
        where = _where_for_venue(venue, dish_id, src)
        conn.execute(f"UPDATE public.dish_venues SET {sets} WHERE {where}", [])


def _where_for_venue(venue: Any, dish_id: str, src: Any) -> str:
    return (
        f"dish_id = '{dish_id}'::uuid AND name = {_q(venue.name)} "
        f"AND place_label = {_q(venue.place_label)} AND role = {_q(venue.role)} "
        f"AND source_id = '{(src.id if src else venue.source)}'::uuid "
        f"AND source_locator = {_q(venue.locator)}"
    )


def _write_culture_item_translations(bundle: Any, conn: Any, diff: Diff) -> None:
    """The culture items' translations.

    The parent's id is resolved HERE, not at diff time, because the
    parent may have been INSERTED by this very apply and had no id
    before it. The parent is found by its natural key -- the
    identity the database uses -- so the resolution works whether the
    parent was there already or was just written.
    """
    by_key = {item.key: item for item in bundle.culture_items}
    for change in diff.changes:
        if change.table != "dish_culture_item_translations":
            continue
        item = by_key.get(change.bundle_key)
        if item is None:
            continue
        locale = change.key.get("locale")
        tr = next((t for t in item.translations if t.locale == locale), None)
        if tr is None:
            continue
        parent = _find_culture_item(conn, item, _dish_id_of(conn, bundle))
        if parent is None:
            continue
        exists = conn.query(
            "SELECT 1 FROM public.dish_culture_item_translations "
            "WHERE culture_item_id = %s AND locale = %s",
            [parent, tr.locale],
        )
        if exists:
            conn.execute(
                "UPDATE public.dish_culture_item_translations SET label = %s, scope_note = %s "
                "WHERE culture_item_id = %s AND locale = %s",
                [tr.label, tr.scope_note, parent, tr.locale],
            )
        else:
            conn.execute(
                "INSERT INTO public.dish_culture_item_translations "
                "(culture_item_id, locale, label, scope_note) VALUES (%s, %s, %s, %s)",
                [parent, tr.locale, tr.label, tr.scope_note],
            )


def _write_venue_translations(bundle: Any, conn: Any, diff: Diff) -> None:
    """The venues' translations.

    As with the culture items: the parent's id is resolved after the
    parents are written, by the parent's natural key.
    """
    by_key = {venue.key: venue for venue in bundle.venues}
    for change in diff.changes:
        if change.table != "dish_venue_translations":
            continue
        venue = by_key.get(change.bundle_key)
        if venue is None:
            continue
        locale = change.key.get("locale")
        tr = next((t for t in venue.translations if t.locale == locale), None)
        if tr is None:
            continue
        parent = _find_venue(conn, venue, _dish_id_of(conn, bundle))
        if parent is None:
            continue
        exists = conn.query(
            "SELECT 1 FROM public.dish_venue_translations WHERE venue_id = %s AND locale = %s",
            [parent, tr.locale],
        )
        if exists:
            conn.execute(
                "UPDATE public.dish_venue_translations SET name = %s, name_gloss = %s "
                "WHERE venue_id = %s AND locale = %s",
                [tr.label, tr.name_gloss, parent, tr.locale],
            )
        else:
            conn.execute(
                "INSERT INTO public.dish_venue_translations (venue_id, locale, name, name_gloss) "
                "VALUES (%s, %s, %s, %s)",
                [parent, tr.locale, tr.label, tr.name_gloss],
            )


def _find_culture_item(conn: Any, item: Any, dish_id: str) -> str | None:
    """The id of the culture item with this natural key.

    The `dish_id` is PART of the filter, and it must be: the natural
    key is (dish_id, kind, place_label, period_label, source_id,
    source_locator), and a lookup that leaves out the dish can match
    a DIFFERENT dish's row that happens to share the same kind and
    locator. The translation would then be written against another
    dish's culture item -- a silent corruption that no constraint
    would catch, because the id it points at is a perfectly valid
    culture item id.

    The same applies to the venue lookup below.
    """
    src = None
    for row in conn.query(
        "SELECT id::text AS id, source_id::text AS source_id FROM public.dish_culture_items "
        "WHERE dish_id = %s AND kind = %s AND source_locator = %s "
        "AND place_label IS NOT DISTINCT FROM %s "
        "AND period_label IS NOT DISTINCT FROM %s LIMIT 1",
        [dish_id, item.kind, item.locator, item.place_label, item.period_label],
    ):
        src = row["id"]
    return src


def _find_venue(conn: Any, venue: Any, dish_id: str) -> str | None:
    """The id of the venue with this natural key.

    The `dish_id` is part of the filter for the same reason it is in
    `_find_culture_item`.
    """
    for row in conn.query(
        "SELECT id::text AS id FROM public.dish_venues "
        "WHERE dish_id = %s AND name = %s AND place_label = %s AND role = %s "
        "AND source_locator = %s LIMIT 1",
        [dish_id, venue.name, venue.place_label, venue.role, venue.locator],
    ):
        return row["id"]
    return None


# ── the depth blocks ───────────────────────────────────────────────────
#
# The five writers below follow the SAME pattern as the ones above: an
# INSERT for a row whose natural key is not in the database, and an
# UPDATE for a row whose natural key IS -- setting only the managed
# columns, and finding the row by its natural key rather than by id.
#
# They differ in one respect: each one names a REFERENCE row by SLUG,
# and the slug is resolved to the id HERE. The resolution happens in
# the writer, after the plan, because the plan and the writer may
# run against different states of the vocabulary -- and the writer is
# the last moment before the row is written, so it is the last moment
# the slug can still be refused.


def _with_default(table: str, column: str, value: Any) -> Any:
    """The value to write for a managed column the bundle may omit.

    The same rule the plan applies, and for the same reason: an
    omitted column means the database's own DEFAULT, and six of the
    depth columns are NOT NULL with a default, so an explicit NULL
    would be a constraint violation.

    The plan and the writer MUST agree on the value, or the diff
    would plan one row and the apply would write another.
    """
    if value is not None:
        return value
    default = default_for(table, column)
    if default is DEFAULT_NONE:
        return None
    return default


def _write_lineages(
    bundle: Any, conn: Any, diff: Diff, dish_id: str, types: dict[str, str]
) -> None:
    """The bundle's lineage links."""
    from bundle_plan import resolve_vocabulary_slugs

    by_key = {ln.key: ln for ln in bundle.lineages}
    if not by_key:
        return

    lineage_ids = resolve_vocabulary_slugs(
        conn, "lineages", sorted({ln.lineage for ln in by_key.values()})
    )

    for change in _changes_for(diff, "dish_lineages", "insert"):
        ln = by_key.get(change.bundle_key)
        if ln is None:
            continue
        cols = {
            "dish_id": dish_id,
            "lineage_id": lineage_ids[ln.lineage],
            "role": ln.role,
            "explanation": ln.explanation,
            "changed_elements": list(ln.changed_elements),
            "confidence_level": _with_default(
                "dish_lineages", "confidence_level", ln.confidence_level
            ),
            "sort_order": _with_default(
                "dish_lineages", "sort_order", ln.sort_order
            ),
        }
        _insert_row(conn, "dish_lineages", cols, types, conflict="(dish_id, lineage_id)")

    for change in _changes_for(diff, "dish_lineages", "update"):
        ln = by_key.get(change.bundle_key)
        if ln is None:
            continue
        managed = {
            "role": ln.role,
            "explanation": ln.explanation,
            "changed_elements": list(ln.changed_elements),
            "confidence_level": _with_default(
                "dish_lineages", "confidence_level", ln.confidence_level
            ),
            "sort_order": _with_default(
                "dish_lineages", "sort_order", ln.sort_order
            ),
        }
        _update_row(
            conn,
            "dish_lineages",
            managed,
            types,
            where=(
                f"dish_id = '{dish_id}'::uuid "
                f"AND lineage_id = '{lineage_ids[ln.lineage]}'::uuid"
            ),
        )


def _write_ingredients(
    bundle: Any, conn: Any, diff: Diff, dish_id: str, types: dict[str, str]
) -> None:
    """The bundle's ingredient links."""
    from bundle_plan import resolve_vocabulary_slugs

    by_key = {i.key: i for i in bundle.ingredients}
    if not by_key:
        return

    ingredient_ids = resolve_vocabulary_slugs(
        conn, "ingredients", sorted({i.ingredient for i in by_key.values()})
    )

    for change in _changes_for(diff, "dish_ingredients", "insert"):
        ing = by_key.get(change.bundle_key)
        if ing is None:
            continue
        cols = {
            "dish_id": dish_id,
            "ingredient_id": ingredient_ids[ing.ingredient],
            "variant_id": None,
            "position": _with_default(
                "dish_ingredients", "position", ing.position
            ),
            "quantity": ing.quantity,
            "unit": ing.unit,
            "is_optional": _with_default(
                "dish_ingredients", "is_optional", ing.is_optional
            ),
            "preparation_note": ing.preparation_note,
        }
        _insert_row(
            conn,
            "dish_ingredients",
            cols,
            types,
            conflict="(dish_id, ingredient_id, variant_id)",
        )

    for change in _changes_for(diff, "dish_ingredients", "update"):
        ing = by_key.get(change.bundle_key)
        if ing is None:
            continue
        managed = {
            "position": _with_default(
                "dish_ingredients", "position", ing.position
            ),
            "quantity": ing.quantity,
            "unit": ing.unit,
            "is_optional": _with_default(
                "dish_ingredients", "is_optional", ing.is_optional
            ),
            "preparation_note": ing.preparation_note,
        }
        _update_row(
            conn,
            "dish_ingredients",
            managed,
            types,
            where=(
                f"dish_id = '{dish_id}'::uuid "
                f"AND ingredient_id = '{ingredient_ids[ing.ingredient]}'::uuid "
                f"AND variant_id IS NULL"
            ),
        )


def _write_ingredient_categories(
    bundle: Any, conn: Any, diff: Diff, dish_id: str, types: dict[str, str]
) -> None:
    """The bundle's ingredient category links."""
    from bundle_plan import resolve_vocabulary_slugs

    by_key = {c.key: c for c in bundle.ingredient_categories}
    if not by_key:
        return

    category_ids = resolve_vocabulary_slugs(
        conn,
        "ingredient_categories",
        sorted({c.category for c in by_key.values()}),
    )

    for change in _changes_for(diff, "dish_dish_ingredient_categories", "insert"):
        cat = by_key.get(change.bundle_key)
        if cat is None:
            continue
        cols = {
            "dish_id": dish_id,
            "value_id": category_ids[cat.category],
            "provenance": _with_default(
                "dish_dish_ingredient_categories", "provenance", cat.provenance
            ),
            "status": _with_default(
                "dish_dish_ingredient_categories", "status", cat.status
            ),
        }
        _insert_row(
            conn, "dish_dish_ingredient_categories", cols, types,
            conflict="(dish_id, value_id)",
        )

    for change in _changes_for(diff, "dish_dish_ingredient_categories", "update"):
        cat = by_key.get(change.bundle_key)
        if cat is None:
            continue
        managed = {
            "provenance": _with_default(
                "dish_dish_ingredient_categories", "provenance", cat.provenance
            ),
            "status": _with_default(
                "dish_dish_ingredient_categories", "status", cat.status
            ),
        }
        _update_row(
            conn,
            "dish_dish_ingredient_categories",
            managed,
            types,
            where=(
                f"dish_id = '{dish_id}'::uuid "
                f"AND value_id = '{category_ids[cat.category]}'::uuid"
            ),
        )


def _write_journey_beats(
    bundle: Any, conn: Any, diff: Diff, dish_id: str, types: dict[str, str]
) -> None:
    """The bundle's journey beats.

    The beat's id is DERIVED from its key, so the insert is safe to
    retry and a second apply is a no-op rather than a duplicate.

    `sequence` is the beat's POSITION, and the database's unique
    constraint is (dish_id, sequence). Re-ordering the story would
    therefore make two beats want the same sequence -- and the
    constraint would refuse the write. So the beats are written in
    TWO PHASES: first every beat is moved OUT of the way (to a
    negative sequence, which the `sequence >= 1` CHECK would refuse --
    so instead the sequence is left alone for beats whose sequence is
    unchanged), and only then are the new sequences set.

    The simpler and safer way to say that is: a beat whose sequence
    CHANGES is written with its sequence moved to a free slot first.
    But there is no free slot that is guaranteed free.

    So the implementation uses the one approach the constraint
    permits: the beats are written in ASCENDING order of their NEW
    sequence, and a beat that moves DOWN is written after the beat
    that used to hold its slot. In practice this means: a beat whose
    sequence increases is written first, and a beat whose sequence
    decreases is written last. The common case -- appending a beat at
    the end -- moves nothing at all.
    """
    by_key = {b.key: b for b in bundle.journey_beats}
    if not by_key:
        return

    def _beat_row(beat: Any, sequence: int) -> dict[str, Any]:
        src = bundle.source_by_key(beat.source)
        return {
            "id": bundle.beat_id(beat.key),
            "dish_id": dish_id,
            "sequence": sequence,
            "place_name": beat.place_name,
            "lat": beat.lat,
            "lng": beat.lng,
            "year_approx": beat.year_approx,
            "label": beat.label,
            "confidence": beat.confidence,
            "source_id": src.id if src else beat.source,
            "title": beat.title,
            "date_label": beat.date_label,
            "date_precision": beat.date_precision,
            "evidence_kind": beat.evidence_kind,
            "locator": beat.locator,
            "authors": beat.authors,
            "place_role": beat.place_role,
            "scope_note": beat.scope_note,
            "bounds": list(beat.bounds),
            "regions": list(beat.regions),
            "changed_element": beat.changed_element,
            "changed_from": beat.changed_from,
            "changed_to": beat.changed_to,
        }

    # ── phase one: free the slots ──────────────────────────────────
    #
    # Every beat that changes its sequence is first moved to a
    # sequence number no other row holds. The slot is chosen from a
    # range ABOVE the current maximum, so it cannot collide with a
    # beat that has not been moved yet, and it is always >= 1 so the
    # CHECK holds.
    #
    # The moves are then applied in DESCENDING order of the new
    # sequence, so a beat is never moved into a slot another beat is
    # still holding.
    moved: list[tuple[Any, int, int]] = []
    for change in _changes_for(diff, "dish_journey_beats", "update"):
        beat = by_key.get(change.bundle_key)
        if beat is None:
            continue
        if "sequence" not in change.changed_columns:
            continue
        current = _current_sequence(conn, bundle.beat_id(beat.key))
        if current is None:
            continue
        moved.append((beat, current, change.changed_columns["sequence"]))

    if moved:
        max_seq = _max_sequence(conn, dish_id)
        # The temporary slots must clear BOTH the current range and
        # the FINAL range.
        #
        # The final range is the bundle's own order: a beat's sequence
        # is its position in the bundle's list. So the highest final
        # sequence is the number of beats the bundle declares -- which
        # can be HIGHER than the current maximum, because the bundle
        # may add beats.
        #
        # Starting the temporary range at `current_max + 1` alone is
        # not enough: with the current [A=1, B=2] and the bundle's
        # [B=1, A=2, C=3], the moved beats would take slots 3 and 4 --
        # and slot 3 is where C has to go. The insert would fail
        # against UNIQUE(dish_id, sequence), and the whole apply
        # would be refused for a reason that has nothing to do with
        # the content.
        final_max = max(
            (_sequence_of(beat, bundle) for beat, _c, _n in moved),
            default=0,
        )
        # The INSERTED beats count too: they take slots in the final
        # range, and they are written while the temporary slots are
        # still occupied.
        final_max = max(final_max, len(bundle.journey_beats))
        free = max(max_seq, final_max) + 1
        # Move every beat that must move to a slot above the current
        # maximum, in descending order of its current slot, so a beat
        # is never moved into a slot that is still held.
        for beat, current, _new in sorted(moved, key=lambda t: -t[1]):
            conn.execute(
                "UPDATE public.dish_journey_beats SET sequence = %s WHERE id = %s",
                [free, bundle.beat_id(beat.key)],
            )
            free += 1

    # ── phase two: write the beats ─────────────────────────────────
    inserts = _changes_for(diff, "dish_journey_beats", "insert")
    updates = _changes_for(diff, "dish_journey_beats", "update")

    for change in inserts:
        beat = by_key.get(change.bundle_key)
        if beat is None:
            continue
        sequence = _sequence_of(beat, bundle)
        cols = _beat_row(beat, sequence)
        _insert_row(conn, "dish_journey_beats", cols, types, conflict="(id)")

    # The updates are applied in ASCENDING order of the new sequence.
    # A beat that moves UP takes a slot that is free only after the
    # beat that used to hold it has moved; a beat that moves DOWN
    # takes a slot freed by a beat that moved up. Applying them in
    # ascending order of the new sequence means the slot a beat wants
    # is always free by the time it is written.
    ordered_updates = []
    for change in updates:
        beat = by_key.get(change.bundle_key)
        if beat is None:
            continue
        ordered_updates.append((_sequence_of(beat, bundle), change, beat))
    for sequence, change, beat in sorted(ordered_updates, key=lambda t: t[0]):
        src = bundle.source_by_key(beat.source)
        managed = {
            "sequence": sequence,
            "place_name": beat.place_name,
            "lat": beat.lat,
            "lng": beat.lng,
            "year_approx": beat.year_approx,
            "label": beat.label,
            "confidence": beat.confidence,
            "source_id": src.id if src else beat.source,
            "title": beat.title,
            "date_label": beat.date_label,
            "date_precision": beat.date_precision,
            "evidence_kind": beat.evidence_kind,
            "locator": beat.locator,
            "authors": beat.authors,
            "place_role": beat.place_role,
            "scope_note": beat.scope_note,
            "bounds": list(beat.bounds),
            "regions": list(beat.regions),
            "changed_element": beat.changed_element,
            "changed_from": beat.changed_from,
            "changed_to": beat.changed_to,
        }
        _update_row(
            conn,
            "dish_journey_beats",
            managed,
            types,
            where=f"id = '{bundle.beat_id(beat.key)}'::uuid",
        )


def _write_practice_notes(
    bundle: Any, conn: Any, diff: Diff, dish_id: str, types: dict[str, str]
) -> None:
    """PHASE D -- the bundle's practice notes.

    The note's id is DERIVED from its key, so the insert is safe to
    retry and a second apply is a no-op rather than a duplicate.

    `sequence` is the note's POSITION WITHIN ITS OWN KIND, and the
    database's unique constraint is (dish_id, kind, sequence). So two
    notes of DIFFERENT kinds may both be number 1 -- the comparison is
    ordered within its dimension, and the contexts are ordered among
    themselves -- and the constraint is per KIND.

    That makes the re-ordering problem slightly different from the
    journey beats': there, the constraint is (dish_id, sequence) and
    every beat shares one sequence space. Here, each kind has its own.

    So the notes are written in TWO PHASES, exactly like the beats:
    first every note that changes its sequence is moved OUT of the
    way, to a slot above the current maximum FOR ITS KIND, and only
    then are the new sequences set. The moves are applied in
    DESCENDING order of the current slot, so a note is never moved
    into a slot another note is still holding.
    """
    by_key = {n.key: n for n in bundle.practice_notes}
    if not by_key:
        return

    def _note_row(note: Any) -> dict[str, Any]:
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
        }

    # ── phase one: free the slots ──────────────────────────────────
    #
    # Every note that changes its sequence is first moved to a
    # sequence number no other row of ITS KIND holds. The slot is
    # chosen from a range ABOVE the current maximum for that kind, so
    # it cannot collide with a note that has not been moved yet, and
    # it is always >= 1 so the CHECK holds.
    moved: list[tuple[Any, int, str, int]] = []
    for change in _changes_for(diff, "dish_practice_notes", "update"):
        note = by_key.get(change.bundle_key)
        if note is None:
            continue
        if "sequence" not in change.changed_columns:
            continue
        current = _current_note_sequence(
            conn, note, dish_id, bundle.dish_slug
        )
        if current is None:
            continue
        moved.append((note, current, note.kind, note.sequence))

    # The free slot for each kind starts above that kind's maximum.
    free_by_kind: dict[str, int] = {}
    for note, current, kind, _new in moved:
        if kind not in free_by_kind:
            free_by_kind[kind] = _max_note_sequence(conn, dish_id, kind) + 1

    # The moves are applied in DESCENDING order of the current slot, so
    # a note is never moved into a slot another note is still holding.
    for note, current, kind, _new in sorted(moved, key=lambda t: (-t[1], t[2])):
        conn.execute(
            "UPDATE public.dish_practice_notes SET sequence = %s WHERE id = %s",
            [free_by_kind[kind], note.derived_id(bundle.dish_slug)],
        )
        free_by_kind[kind] += 1

    # ── phase two: write the notes ─────────────────────────────────
    inserts = _changes_for(diff, "dish_practice_notes", "insert")
    updates = _changes_for(diff, "dish_practice_notes", "update")

    for change in inserts:
        note = by_key.get(change.bundle_key)
        if note is None:
            continue
        cols = _note_row(note)
        _insert_row(conn, "dish_practice_notes", cols, types, conflict="(id)")

    # The updates are applied in ASCENDING order of the new sequence, so
    # the slot a note wants is always free by the time it is written.
    ordered_updates = []
    for change in updates:
        note = by_key.get(change.bundle_key)
        if note is None:
            continue
        ordered_updates.append((note.sequence, change, note))
    for _sequence, change, note in sorted(ordered_updates, key=lambda t: t[0]):
        managed = _note_row(note)
        managed.pop("id", None)
        managed.pop("dish_id", None)
        _update_row(
            conn,
            "dish_practice_notes",
            managed,
            types,
            where=f"id = '{note.derived_id(bundle.dish_slug)}'::uuid",
        )


def _current_note_sequence(
    conn: Any, note: Any, dish_id: str, dish_slug: str
) -> int | None:
    """The note's CURRENT sequence in the database, if it is there."""
    rows = conn.query(
        "SELECT sequence FROM public.dish_practice_notes "
        "WHERE id = %s AND dish_id = %s",
        [note.derived_id(dish_slug), dish_id],
    )
    return int(rows[0]["sequence"]) if rows else None


def _max_note_sequence(conn: Any, dish_id: str, kind: str) -> int:
    """The highest sequence a note of THIS KIND currently holds."""
    rows = conn.query(
        "SELECT COALESCE(MAX(sequence), 0) AS m FROM public.dish_practice_notes "
        "WHERE dish_id = %s AND kind = %s",
        [dish_id, kind],
    )
    return int(rows[0]["m"]) if rows else 0


def _sequence_of(beat: Any, bundle: Any) -> int:
    """The beat's 1-based position in the bundle's list."""
    for i, b in enumerate(bundle.journey_beats, start=1):
        if b.key == beat.key:
            return i
    raise RuntimeError(f"the journey beat {beat.key!r} is not in the bundle.")


def _current_sequence(conn: Any, beat_id: str) -> int | None:
    rows = conn.query(
        "SELECT sequence FROM public.dish_journey_beats WHERE id = %s",
        [beat_id],
    )
    return rows[0]["sequence"] if rows else None


def _max_sequence(conn: Any, dish_id: str) -> int:
    rows = conn.query(
        "SELECT COALESCE(MAX(sequence), 0) AS m FROM public.dish_journey_beats "
        "WHERE dish_id = %s",
        [dish_id],
    )
    return int(rows[0]["m"]) if rows else 0


def _write_journey_movements(
    bundle: Any, conn: Any, diff: Diff, dish_id: str, types: dict[str, str]
) -> None:
    """The bundle's journey movements.

    The endpoints are the DERIVED ids of the beats, so the movement
    can be written in the same transaction as the beats -- and the
    derived id is the same on every machine, which is what makes the
    second apply a no-op.
    """
    by_key = {m.key: m for m in bundle.journey_movements}
    if not by_key:
        return

    for change in _changes_for(diff, "dish_journey_movements", "insert"):
        mv = by_key.get(change.bundle_key)
        if mv is None:
            continue
        src = bundle.source_by_key(mv.source)
        cols = {
            "id": bundle.movement_id(mv.key),
            "dish_id": dish_id,
            "from_beat_id": bundle.beat_id(mv.from_beat),
            "to_beat_id": bundle.beat_id(mv.to_beat),
            "label": mv.label,
            "confidence": mv.confidence,
            "source_id": src.id if src else mv.source,
        }
        _insert_row(
            conn,
            "dish_journey_movements",
            cols,
            types,
            # The conflict is on the DERIVED id, because
            # `dish_journey_movements` has NO unique constraint on
            # (dish_id, from_beat_id, to_beat_id) -- only a primary
            # key on `id`. A conflict clause naming a constraint that
            # does not exist is an error, and a conflict clause on a
            # derived id is both correct and retry-safe.
            conflict="(id)",
        )

    for change in _changes_for(diff, "dish_journey_movements", "update"):
        mv = by_key.get(change.bundle_key)
        if mv is None:
            continue
        src = bundle.source_by_key(mv.source)
        managed = {
            "label": mv.label,
            "confidence": mv.confidence,
            "source_id": src.id if src else mv.source,
            # The ENDPOINTS are written too, because they are managed
            # columns: a movement whose endpoints changed is a
            # change, and a change that is not written is a change
            # the apply silently drops.
            "from_beat_id": bundle.beat_id(mv.from_beat),
            "to_beat_id": bundle.beat_id(mv.to_beat),
        }
        _update_row(
            conn,
            "dish_journey_movements",
            managed,
            types,
            where=f"id = '{bundle.movement_id(mv.key)}'::uuid",
        )


# ── the shared row writers ─────────────────────────────────────────────
#
# The five depth writers above all do the same two things -- insert a
# row, or update a row by its natural key -- and they do them the same
# way the culture-item and venue writers do. These two helpers hold
# that ONE pattern, so there is one place where "the SET list is the
# managed columns and nothing else" is true, rather than five.


def _insert_row(
    conn: Any,
    table: str,
    cols: dict[str, Any],
    types: dict[str, str],
    *,
    conflict: str,
) -> None:
    """INSERT a row, ignoring a conflict on its natural key.

    The conflict clause is the table's OWN natural key, so a retry of
    the same apply is a no-op rather than a duplicate row. The
    conflict is ignored and not raised: the diff already decided
    whether the row should exist, and the row is written again
    immediately afterwards by the UPDATE path if its managed columns
    need to change.
    """
    names = list(cols)
    values = ", ".join(_sql_type(cols[n], types.get(n, "text")) for n in names)
    conn.execute(
        f"""
        INSERT INTO public.{table} ({', '.join(names)})
        VALUES ({values})
        ON CONFLICT {conflict} DO NOTHING
        """,
        [],
    )


def _update_row(
    conn: Any,
    table: str,
    managed: dict[str, Any],
    types: dict[str, str],
    *,
    where: str,
) -> None:
    """UPDATE a row's MANAGED columns, found by its natural key.

    Only the managed columns are set. `created_at` is not touched, the
    `id` is not touched, and the natural key is not touched -- those
    are how the row was found, and rewriting them would make the
    update a different row.
    """
    sets = ", ".join(
        f"{n} = {_sql_type(v, types.get(n, 'text'))}" for n, v in managed.items()
    )
    conn.execute(f"UPDATE public.{table} SET {sets} WHERE {where}", [])
