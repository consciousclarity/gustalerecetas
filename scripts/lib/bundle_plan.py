"""
The database side of the diff: reading the current state, and asking
Postgres whether a row is the same.

THE ONE RULE HERE

EQUALITY IS DECIDED BY POSTGRES, NOT BY PYTHON.

The importer asks the database "is this row's managed projection equal
to these literals?" and lets Postgres answer with `IS NOT DISTINCT
FROM`. Three things follow, and all three are reasons a Python-side
comparison would be WRONG:

  * NULL. `IS NOT DISTINCT FROM` says NULL equals NULL, which is what
    "the same value" means for a nullable column. `<>` says two NULLs
    differ, so every row with a NULL would look changed and every
    apply would rewrite everything.

  * NUMERIC SCALE. A `numeric(4,1)` column holds `12.5`. A bundle
    that says `12.5` matches. But a driver that hands back the STRING
    "12.5" and a bundle that says "12.50" would compare unequal as
    strings, even though they are the same number. The catalog's
    scale is read, and the comparison happens in SQL, where Postgres
    already knows they are equal.

  * JSONB. A `jsonb` column compares by VALUE in SQL. Comparing the
    serialised text instead would call two equal jsonb values
    different whenever the key order differed.

So the diff's equality check is a SQL expression, built per table,
and executed by the database.

THE VOLATILE ALLOWLIST

`updated_at` is rewritten by a trigger on every update, so it differs
between two reads of the same row. It is excluded from the full
projection. If it were not, every row would report an out-of-scope
change on every read and the importer would never converge.

The allowlist is EXPLICIT, per table, and it is short. A column that
is not on it is expected to be stable, and a difference in it is
reported.
"""

from __future__ import annotations

import json
from typing import Any

from bundle_diff import (
    CULTURE_ITEM_TRANSLATIONS,
    CULTURE_ITEMS,
    SOURCES,
    VENUE_TRANSLATIONS,
    VENUES,
    Diff,
    RowChange,
    TableSpec,
)


class PlanError(RuntimeError):
    """Something about the target database made the plan impossible."""


def _q(value: Any) -> str:
    """A SQL literal for a value.

    `None` becomes NULL, a bool becomes TRUE/FALSE, a number becomes
    its number, and everything else becomes a quoted string with the
    quotes doubled. Nothing is ever interpolated into a string that
    is not quoted, so a value cannot become SQL.

    A LIST or a DICT becomes a JSON literal, because the columns they
    go into are `jsonb`. Without this branch, Python's `repr` of a
    list -- `['a', 'b']` -- would be quoted as a string, and the
    `::jsonb` cast would fail with a syntax error at apply time. The
    failure would read like a database problem, and it would happen
    on the FIRST bundle that carries a JSONB column -- which is this
    one.
    """
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return repr(value)
    if isinstance(value, (list, tuple, dict)):
        # `json.dumps` produces the JSON TEXT; it is quoted as a
        # string and cast by the `::jsonb` in the comparison. The
        # `'` doubling is still applied, so a JSON string containing
        # an apostrophe cannot break out of the literal.
        text = json.dumps(list(value) if isinstance(value, tuple) else value)
        return "'" + text.replace("'", "''") + "'"
    return "'" + str(value).replace("'", "''") + "'"


def _column_types(conn: Any, table: str) -> dict[str, str]:
    """The data type of every column of a table."""
    rows = conn.query(
        """
        SELECT column_name, data_type, numeric_scale
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = %s
        ORDER BY ordinal_position
        """,
        [table],
    )
    if not rows:
        raise PlanError(f"the table public.{table} does not exist on the target database.")
    return {r["column_name"]: r["data_type"] for r in rows}


def _numeric_scales(conn: Any, table: str) -> dict[str, int]:
    rows = conn.query(
        """
        SELECT column_name, numeric_scale
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = %s
          AND numeric_scale IS NOT NULL
        """,
        [table],
    )
    return {r["column_name"]: r["numeric_scale"] for r in rows}


def fetch_current(conn: Any, spec: TableSpec, where: dict[str, Any]) -> dict[tuple, dict]:
    """The rows of a table that a bundle's scope touches, keyed by natural key.

    `where` narrows the read to the bundle's scope -- the one dish,
    or the parent rows a bundle's translations belong to. Without that
    narrowing the read would pull the whole table, and the diff would
    propose deleting every row the bundle does not mention.
    """
    if not where:
        raise PlanError(f"a read of {spec.table} needs a scope.")

    conditions = []
    params: list[Any] = []
    for col, value in where.items():
        conditions.append(f"{col} = %s")
        params.append(value)

    projection = ", ".join(spec.full_projection)
    rows = conn.query(
        f"SELECT {projection} FROM public.{spec.table} WHERE {' AND '.join(conditions)}",
        params,
    )

    out: dict[tuple, dict] = {}
    for row in rows:
        key = tuple(_key_part(row.get(col)) for col in spec.natural_key)
        if key in out:
            # Two rows with one natural key. The database's own unique
            # constraint says that cannot happen -- and when it does,
            # the constraint was dropped, or the table is not the one
            # this spec describes. Either way, silently keeping the
            # LAST row would make the diff plan against a row that
            # may not be the one the operator is looking at.
            raise PlanError(
                f"the table public.{spec.table} has two rows with the same "
                f"natural key {dict(zip(spec.natural_key, key))}. The "
                f"database's unique constraint on that key should make this "
                f"impossible, so the table is not in the shape the importer "
                f"expects."
            )
        out[key] = {col: row.get(col) for col in spec.full_projection}
    return out


#: The sentinel a NULL becomes inside a natural key, so a NULL key
#: part can be a dict key and still be distinguishable from a real
#: value. It is a string that cannot collide with a real key part:
#: a real part is a uuid, a text label or a number, and this is
#: wrapped in a marker no real value carries.
NULL_KEY = "<gustale:null>"


def _key_part(value: Any) -> Any:
    """The key's value, with NULL normalised so it can be a dict key."""
    return NULL_KEY if value is None else value


def _key_tuple(spec: TableSpec, values: dict[str, Any]) -> tuple:
    return tuple(_key_part(values.get(col)) for col in spec.natural_key)


#: The REFERENCE vocabularies a bundle may name by slug.
#:
#: These are platform-wide tables: a lineage, an ingredient, an
#: ingredient category. A bundle refers to them by SLUG -- the
#: vocabulary's own identity, which a research agent can read and
#: check -- and the importer resolves the slug to the row's id.
#:
#: A bundle NEVER creates one of these rows. Creating a shared
#: vocabulary entry is a global editorial act, and hiding it inside
#: one dish's bundle would make it invisible to review: the bundle's
#: diff would show a row appearing in a table that no bundle is
#: supposed to write.
#:
#: The slug is looked up in a `slug` column, and the natural key is
#: the slug's uniqueness. `lineages.slug` and `ingredients.slug` are
#: UNIQUE in the catalogue; `ingredient_categories.slug` is the
#: vocabulary's own identity as well.
REFERENCE_VOCABULARIES: dict[str, str] = {
    "lineages": "lineage",
    "ingredients": "ingredient",
    "ingredient_categories": "ingredient category",
}


def resolve_vocabulary_slugs(
    conn: Any, table: str, slugs: list[str]
) -> dict[str, str]:
    """Resolve slugs to ids in a reference vocabulary.

    Every slug is resolved. A slug that is NOT in the vocabulary is a
    refusal, not a row that is quietly skipped: a bundle that names
    a lineage the platform does not have is a bundle whose claim
    cannot be written, and the operator needs to hear that before
    the apply, not after.

    The message names the vocabulary, the slug, and the slugs that
    ARE there -- so the fix is usually visible in the error itself.
    """
    label = REFERENCE_VOCABULARIES.get(table, table)
    if not slugs:
        return {}

    rows = conn.query(
        f"""
        SELECT slug, id
        FROM public.{table}
        WHERE slug = ANY(%s)
        """,
        [list(slugs)],
    )
    found = {r["slug"]: r["id"] for r in rows}

    missing = [s for s in slugs if s not in found]
    if missing:
        available = conn.query(
            f"SELECT slug FROM public.{table} ORDER BY slug",
            [],
        )
        names = [r["slug"] for r in available]
        close = _close_matches(missing, names)
        hint = ""
        if close:
            hint = (
                f" Did you mean {', '.join(repr(c) for c in close)}?"
            )
        raise PlanError(
            f"the {label} slug(s) {', '.join(repr(m) for m in missing)} are not "
            f"in the {table} vocabulary.{hint} The vocabulary holds: "
            f"{', '.join(names)}."
        )
    return found


def _close_matches(wanted: list[str], available: list[str]) -> list[str]:
    """The available slugs that are CLOSE to the wanted ones.

    A near-miss is almost always a typo or a singular/plural slip, and
    naming the near-miss turns a 15-minute search into a one-line
    fix.
    """
    import difflib

    out: list[str] = []
    for w in wanted:
        matches = difflib.get_close_matches(w, available, n=2, cutoff=0.7)
        out.extend(m for m in matches if m not in out)
    return out


def _equality_sql(
    spec: TableSpec,
    columns: list[str],
    literal_columns: dict[str, Any],
    types: dict[str, str],
    scales: dict[str, int],
) -> str:
    """The SQL expression that says whether two row projections are equal.

    The row's own columns are compared to the literals with `IS NOT
    DISTINCT FROM`, and a numeric column is cast to its catalog scale
    on BOTH sides, so `12.5` and `12.50` are the same number.
    """
    parts = []
    for col in columns:
        if col not in literal_columns:
            continue
        literal = _q(literal_columns[col])
        data_type = types.get(col, "text")
        scale = scales.get(col)
        if data_type in ("numeric", "decimal") and scale is not None:
            # Cast BOTH sides to the column's scale. This is what makes
            # 12.5 and 12.50 compare equal.
            parts.append(
                f"round(CAST({col} AS numeric({scale + 4}, {scale})), {scale}) "
                f"IS NOT DISTINCT FROM "
                f"round(CAST({literal} AS numeric({scale + 4}, {scale})), {scale})"
            )
        elif data_type in ("real", "double precision"):
            parts.append(f"{col}::double precision IS NOT DISTINCT FROM {literal}::double precision")
        elif data_type in ("jsonb",):
            parts.append(f"{col}::jsonb IS NOT DISTINCT FROM {literal}::jsonb")
        elif data_type in ("json",):
            parts.append(f"{col}::json IS NOT DISTINCT FROM {literal}::json")
        elif data_type == "boolean":
            parts.append(f"{col} IS NOT DISTINCT FROM {literal}::boolean")
        elif data_type in ("integer", "bigint", "smallint"):
            parts.append(f"{col} IS NOT DISTINCT FROM {literal}::bigint")
        elif data_type in ("date",):
            parts.append(f"{col} IS NOT DISTINCT FROM {literal}::date")
        elif data_type in ("timestamp with time zone", "timestamp without time zone"):
            parts.append(f"{col} IS NOT DISTINCT FROM {literal}::timestamptz")
        elif data_type in ("uuid",):
            parts.append(f"{col} IS NOT DISTINCT FROM {literal}::uuid")
        elif data_type in ("text", "character varying", "character", "citext"):
            parts.append(f"{col} IS NOT DISTINCT FROM {literal}::text")
        else:
            parts.append(f"{col} IS NOT DISTINCT FROM {literal}")
    if not parts:
        return "TRUE"
    return "(" + " AND ".join(parts) + ")"


def diff_table(
    conn: Any,
    spec: TableSpec,
    scope: dict[str, Any],
    wanted: list[dict[str, Any]],
    *,
    key_alias: dict[str, Any] | None = None,
    bundle_keys: dict[tuple, str] | None = None,
) -> Diff:
    """The keyed diff for one table.

    `wanted` is the list of rows the bundle wants, each a dict of
    column -> value, INCLUDING the natural key's columns.

    `key_alias` maps a natural-key column to a value that is not in
    the row -- used for a translation, whose parent id is resolved
    rather than stored.

    `bundle_keys` maps a wanted row's natural key to the bundle's own
    key for that row, so the change carries it and the writer can
    find the bundle's object again.
    """
    diff = Diff()
    types = _column_types(conn, spec.table)
    scales = _numeric_scales(conn, spec.table)

    current = fetch_current(conn, spec, scope)

    wanted_by_key: dict[tuple, dict[str, Any]] = {}
    for row in wanted:
        full = dict(row)
        if key_alias:
            full.update(key_alias)
        wanted_by_key[_key_tuple(spec, full)] = full

    # Every row the database has that the bundle does not want is a
    # DELETE. The scope narrowing above is what makes this correct:
    # only the rows in the bundle's own scope are considered.
    for key, row in current.items():
        if key not in wanted_by_key:
            diff.add(RowChange(table=spec.table, key=dict(zip(spec.natural_key, key)), action="delete", before=row))

    # Every row the bundle wants is an INSERT or an UPDATE.
    for key, wanted_row in wanted_by_key.items():
        key_display = {col: wanted_row.get(col) for col in spec.natural_key}
        bkey = (bundle_keys or {}).get(key)
        if key not in current:
            diff.add(
                RowChange(
                    table=spec.table, key=key_display, action="insert", bundle_key=bkey
                )
            )
            continue

        before = current[key]
        managed = [c for c in spec.managed if c in wanted_row]
        equal_sql = _equality_sql(spec, managed, wanted_row, types, scales)

        row = conn.query(
            f"""
            SELECT {', '.join(managed)} AS __row__,
                   ({equal_sql}) AS __equal
            FROM public.{spec.table}
            WHERE {' AND '.join(f'{c} IS NOT DISTINCT FROM ' + _q(wanted_row.get(c)) for c in spec.natural_key)}
            LIMIT 1
            """,
            [],
        )
        if row and row[0].get("__equal") is True:
            # The row is already what the bundle wants. This is the
            # case a COUNT-BASED check cannot see: the row exists, the
            # counts are the same, and nothing is going to change.
            continue

        # The row differs. Find WHICH columns differ, so the diff says
        # "on (label)" and not just "on (something)".
        changed: dict[str, Any] = {}
        for col in managed:
            col_sql = _equality_sql(spec, [col], wanted_row, types, scales)
            probe = conn.query(
                f"""
                SELECT ({col_sql}) AS __equal
                FROM public.{spec.table}
                WHERE {' AND '.join(f'{c} IS NOT DISTINCT FROM ' + _q(wanted_row.get(c)) for c in spec.natural_key)}
                LIMIT 1
                """,
                [],
            )
            if not probe or probe[0].get("__equal") is not True:
                changed[col] = wanted_row.get(col)

        diff.add(
            RowChange(
                table=spec.table,
                key=key_display,
                action="update",
                changed_columns=changed,
                before=before,
                bundle_key=bkey,
            )
        )

    return diff


def summarise(diff: Diff) -> str:
    """The row_deltas JSON the ledger records: a SUMMARY, never the test."""
    return json.dumps(diff.counts, sort_keys=True)
