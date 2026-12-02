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

from typing import Any

from bundle_diff import CULTURE_ITEMS, SOURCES, VENUES, Diff, TableSpec


def _q(value: Any) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return repr(value)
    return "'" + str(value).replace("'", "''") + "'"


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
    """
    import json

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


def _changes_for(diff: Diff, table: str, action: str) -> list:
    return [c for c in diff.changes if c.table == table and c.action == action]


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
        parent = _find_culture_item(conn, item)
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
        parent = _find_venue(conn, venue)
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


def _find_culture_item(conn: Any, item: Any) -> str | None:
    """The id of the culture item with this natural key."""
    src = None
    for row in conn.query(
        "SELECT id::text AS id, source_id::text AS source_id FROM public.dish_culture_items "
        "WHERE kind = %s AND source_locator = %s AND place_label IS NOT DISTINCT FROM %s "
        "AND period_label IS NOT DISTINCT FROM %s LIMIT 1",
        [item.kind, item.locator, item.place_label, item.period_label],
    ):
        src = row["id"]
    return src


def _find_venue(conn: Any, venue: Any) -> str | None:
    """The id of the venue with this natural key."""
    for row in conn.query(
        "SELECT id::text AS id FROM public.dish_venues "
        "WHERE name = %s AND place_label = %s AND role = %s AND source_locator = %s LIMIT 1",
        [venue.name, venue.place_label, venue.role, venue.locator],
    ):
        return row["id"]
    return None
