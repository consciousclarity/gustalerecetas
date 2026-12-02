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
    """
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return repr(value)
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
