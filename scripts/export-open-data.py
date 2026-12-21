#!/usr/bin/env python3
"""The Open Data v1 exporter: read live, write static artefacts.

WHAT IT PRODUCES
----------------
Under `--out-dir`:

    dataset.json              the manifest (the MCP's entry point)
    dishes.jsonld             JSON-LD 1.1 @graph of every published dish
    tables/*.parquet          one typed Parquet file per exported table
    schemas.json              the Parquet schema of every table
    gustale-open-data-v1.sqlite  one file, indexed, with FTS5 search

THE READ-ONLY PROMISE IS ENFORCED, NOT PROMISED
------------------------------------------------
Three independent mechanisms, because a promise is not a control:

  1. The session is opened with `default_transaction_read_only=on`, so
     the SERVER refuses every write. `SHOW default_transaction_read_only`
     is checked after the connection opens, and the exporter refuses to
     continue if it is not `on`. That check is not a formality: it is
     the difference between "the exporter does not write" and "the
     exporter cannot write".

  2. Every statement is a SELECT. There is no code path in this module
     that can emit a DML or DDL keyword, and the test suite asserts it.

  3. The export reads through `db_guard.resolve_target(...)`, so a live
     read still needs the live-approval signals. A read cannot destroy
     anything, but it is still a deliberate act, and the guard is what
     makes it one.

THE FINGERPRINT
---------------
`source_fingerprint` is a SHA-256 over the CONTENT of every exported
table, computed in Postgres, plus the two ledgers.

Why in Postgres and not in Python: because the fingerprint has to mean
the same thing on a CI-shaped database and on live. It is computed as
the md5 of the concatenated, NULL-coalesced `to_jsonb(t)->>'col'`
values of every row of every table — the same expression the data
itself is selected with — so a column that exists on live and not on CI
contributes the same empty string in both places instead of an error.

Why the ledgers: because a migration that changes the DATA (not the
row count) must move the fingerprint. `gus-251` rewrote a journey
beat's scope note and the row count stayed at 72 — a count-only
version would have served the old note forever. The ledger rows carry
the sha256 of the file that was applied, so they move whenever
anything structural moves.

`--if-changed` compares the new fingerprint against the state file and
exits 0 without writing anything when they match. That is what makes a
publish-time run cheap: a timer that fires every thirty minutes writes
a new export only when the content actually changed.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import sqlite3
import sys
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Sequence

HERE = Path(__file__).resolve().parent
# `scripts/` for the sibling modules, `scripts/lib/` for the allowlist
# and the guard.
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "lib"))

from open_data_allowlist import (  # noqa: E402
    CODE_LICENSE,
    CONTENT_LICENSE,
    FORBIDDEN_BUCKETS,
    FORBIDDEN_COLUMNS,
    FORBIDDEN_TABLES,
    OPEN_DATA_PATH,
    PUBLIC_BASE_URL,
    PUBLIC_MEDIA_PREFIX,
    SCHEMA_VERSION,
    TABLES,
    TABLES_BY_NAME,
    Column,
    TableSpec,
    exported_column_names,
    grant_statements,
)

try:  # pragma: no cover - import guard
    import db_guard
except ImportError:  # pragma: no cover
    db_guard = None  # type: ignore[assignment]

# ── The read-only session ───────────────────────────────────────────────────

READ_ONLY_OPTIONS = (
    "-c default_transaction_read_only=on -c statement_timeout=120000"
)


class ExportError(RuntimeError):
    """The export could not be completed. The message says why."""


def _require_pg() -> Any:
    try:
        import psycopg  # type: ignore
    except ImportError as exc:  # pragma: no cover
        raise ExportError(
            "psycopg is required. Install it into a dedicated virtualenv: "
            "uv venv /home/hermes/.hermes/cache/scratch/open-data-venv "
            "--python 3.12 && "
            "uv pip install --python /home/hermes/.hermes/cache/scratch/"
            "open-data-venv/bin/python 'psycopg[binary]' pyarrow"
        ) from exc
    return psycopg


def connect_read_only(dsn: str, *, dbname: str | None) -> Any:
    """Open a read-only session and PROVE it is read-only.

    The proof is a `SHOW default_transaction_read_only` after the
    connection opens. If the server did not take the option, the
    exporter refuses to run — a misconfigured connection must not turn
    into a write against live.
    """
    psycopg = _require_pg()

    if db_guard is not None:
        # The guard is the project's own decision about what may touch
        # live. A live read needs the live-approval signals; a scratch
        # database needs nothing.
        resolved = db_guard.resolve_target(
            dbname or _dbname_from_dsn(dsn),
            purpose="the Open Data v1 read-only export",
            write=False,
        )
        if not resolved:
            raise ExportError("the guard did not resolve a database name.")
    elif (dbname or _dbname_from_dsn(dsn)) == "gustale":
        # The database name was not passed AND the DSN does not name
        # one, so the check falls back to the DSN. Without that
        # fallback a DSN of `postgresql://…@host/gustale` with no
        # `--db` would slip past this branch entirely -- and this
        # branch is the last line of defence when db_guard is not
        # importable. It must not be a hole.
        raise ExportError(
            "refusing to touch the live database name without db_guard: "
            "scripts/lib/db_guard.py is the project's own gate for live "
            "access, and an export must not bypass it."
        )

    conn = psycopg.connect(dsn, options=READ_ONLY_OPTIONS)
    with conn.cursor() as cur:
        cur.execute("SHOW default_transaction_read_only")
        setting = cur.fetchone()
        mode = str(setting[0]).strip().lower() if setting else ""
        if mode != "on":
            conn.close()
            raise ExportError(
                "the session is NOT read-only: "
                f"default_transaction_read_only = {mode!r}. "
                "The exporter refuses to run against a writable session."
            )
    return conn


def _dbname_from_dsn(dsn: str) -> str | None:
    if "://" in dsn:
        rest = dsn.split("://", 1)[1].split("?", 1)[0].split("#", 1)[0]
        if "@" in rest:
            rest = rest.rsplit("@", 1)[1]
        if "/" in rest:
            return rest.rsplit("/", 1)[1] or None
        return None
    for token in dsn.split():
        if token.startswith("dbname="):
            return token.split("=", 1)[1].strip("'\"")
    return None


# ── SQL building ───────────────────────────────────────────────────────────


def _column_expr(spec: TableSpec, column_name: str, src: str) -> str:
    """The SELECT expression for one column.

    `to_jsonb(t)->>'c'` returns NULL for a column that does not exist,
    which is what lets this exporter run unchanged against the CI-shaped
    database and against live, where `dish_anatomy_parts` has two extra
    columns.
    """
    alias = spec.alias
    for column in spec.columns:
        if column.name == column_name:
            if column.alias:
                alias = column.alias
            break
    return f"to_jsonb({alias})->>'{src}'"


def _read_columns(spec: TableSpec) -> list[Column]:
    """The columns that are READ from the database.

    A derived column is computed in Python from another column, so it
    has no SQL expression and is not part of the SELECT.
    """
    return [c for c in spec.columns if not c.derived]


def build_select(spec: TableSpec) -> str:
    """The SELECT that reads one table's exported rows."""
    parts = []
    for column in _read_columns(spec):
        expr = _column_expr(spec, column.name, column.src)
        parts.append(f"{expr} AS \"{column.name}\"")
    sql = (
        f"SELECT {', '.join(parts)}\n"
        f"FROM {spec.from_clause}\n"
        f"WHERE {spec.where}"
    )
    if spec.order:
        sql += f"\nORDER BY {spec.order}"
    return sql


def build_fingerprint_select(spec: TableSpec) -> str:
    """The SELECT that computes one table's content digest.

    Same expression as the data read, concatenated per row and digested
    per row, then digested again over the row digests. The per-row
    digest means the order of the concatenation cannot change the
    result, and the outer digest means the table's fingerprint is one
    value however many rows it has.
    """
    parts = []
    for column in _read_columns(spec):
        expr = _column_expr(spec, column.name, column.src)
        parts.append(f"coalesce({expr}, '')")
    joined = " || '␟' || ".join(parts)
    return (
        "SELECT md5(coalesce(string_agg(md5(row_digest), '' ORDER BY row_digest), '')) "
        "FROM ("
        f"SELECT {joined} AS row_digest FROM {spec.from_clause} WHERE {spec.where}"
        ") r"
    )


LEDGER_FINGERPRINT_SQL = (
    "SELECT md5(coalesce(string_agg(line, '' ORDER BY line), '')) FROM ("
    "SELECT 'M|' || coalesce(name,'') || '|' || coalesce(applied_at::text,'') || '|' || "
    "coalesce(sha256,'') AS line FROM gus_migrations_applied"
    " UNION ALL "
    "SELECT 'B|' || coalesce(bundle_key,'') || '|' || coalesce(dish_slug,'') || '|' || "
    "coalesce(applied_at::text,'') || '|' || coalesce(bundle_sha256,'') AS line "
    "FROM gus_bundles_applied"
    ") l"
)


# ── Licence normalisation ───────────────────────────────────────────────────

#: The media licence strings seen on live, mapped to (normalised form,
#: SPDX id, is a Creative Commons licence?, note).
#:
#: The raw string is ALWAYS exported as `license`. The normalised form
#: is an ADDITION, and it repairs exactly one thing: a hyphenated
#: variant that is the same licence written differently.
#:
#: "AI-generated" is not a licence. It is flagged as not-CC, with a note
#: saying so, because an image with no licence behind it must not be
#: presented as though it were CC BY-SA 4.0 like the prose around it.
LICENCE_MAP: dict[str, tuple[str, str | None, bool, str | None]] = {
    "CC BY-SA 4.0": ("CC BY-SA 4.0", "CC-BY-SA-4.0", True, None),
    "CC-BY-SA-4.0": ("CC BY-SA 4.0", "CC-BY-SA-4.0", True, None),
    "CC BY-SA 3.0": ("CC BY-SA 3.0", "CC-BY-SA-3.0", True, None),
    # The one repair: the same licence, written with hyphens.
    "CC-BY-SA-3.0": ("CC BY-SA 3.0", "CC-BY-SA-3.0", True, None),
    "CC BY-SA 2.5": ("CC BY-SA 2.5", "CC-BY-SA-2.5", True, None),
    "CC BY-SA 2.0": ("CC BY-SA 2.0", "CC-BY-SA-2.0", True, None),
    "CC BY 4.0": ("CC BY 4.0", "CC-BY-4.0", True, None),
    "CC BY 3.0": ("CC BY 3.0", "CC-BY-3.0", True, None),
    "CC BY 2.5": ("CC BY 2.5", "CC-BY-2.5", True, None),
    "CC BY 2.0": ("CC BY 2.0", "CC-BY-2.0", True, None),
    "CC0": ("CC0", "CC0-1.0", True, None),
    "Public domain": ("Public domain", None, False, "No known rights reserved."),
    "AI-generated": (
        "AI-generated",
        None,
        False,
        "Generated by a model. Not a Creative Commons licence, and the "
        "content licence of this dataset does not extend to it.",
    ),
}

#: An email address in a credit line. Used to COUNT them, so the fact is
#: visible in the manifest rather than discovered later.
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")

LICENCE_NOTICE = (
    "The DATA in this export — the prose, the structure, the claims and "
    "their citations — is licensed {content}. That licence covers the "
    "words and the facts, NOT the images. Every image carries its own "
    "licence in the `license` column of the `media` table, exactly as it "
    "is recorded on the site, and those licences differ from the "
    "content licence and from each other: some are CC0, some are "
    "Creative Commons Attribution (not ShareAlike), some are older "
    "versions, and some are AI-generated and carry no Creative Commons "
    "licence at all. The `normalized_license` column is a convenience "
    "normalisation of the same licence and adds no rights; the `license` "
    "column is the authoritative value. Reuse an image under the licence "
    "in its own row, and read the `credit` column. The EXPORTER is "
    "licensed {code}."
)


def normalize_license(raw: str | None) -> tuple[str | None, str | None, bool | None, str | None]:
    """(normalized, spdx, is_cc, note) for a raw licence string."""
    if raw is None:
        return None, None, None, None
    key = raw.strip()
    if key in LICENCE_MAP:
        return LICENCE_MAP[key]
    # An unknown licence is NOT quietly treated as the content licence.
    return key, None, None, "Unrecognised licence string; treated as all rights reserved."


# ── Row reading ────────────────────────────────────────────────────────────


OPTIONAL_PG_TABLES = frozenset({
    "dish_sensory_profiles",
    "dish_serving_profiles",
    "dish_accompaniments",
    "ingredient_components",
})


def _pg_table_exists(cur: Any, spec: TableSpec) -> bool:
    base_table = spec.from_clause.split()[0]
    if base_table not in OPTIONAL_PG_TABLES:
        return True
    cur.execute("SELECT to_regclass(%s) IS NOT NULL", (f"public.{base_table}",))
    row = cur.fetchone()
    return bool(row and row[0])


def read_tables(conn: Any) -> dict[str, list[dict[str, Any]]]:
    """Read every exported table. Read-only: every statement is a SELECT."""
    data: dict[str, list[dict[str, Any]]] = {}
    with conn.cursor() as cur:
        for spec in TABLES:
            if not _pg_table_exists(cur, spec):
                data[spec.name] = []
                continue
            cur.execute(build_select(spec))
            names = [d.name for d in cur.description]
            rows = []
            for record in cur.fetchall():
                row = dict(zip(names, record))
                _apply_derived(spec, row)
                rows.append(row)
            data[spec.name] = rows
    return data


def _apply_derived(spec: TableSpec, row: dict[str, Any]) -> None:
    """Compute the columns that are not read from the database.

    A derived column is a pure function of an exported column, so it is
    computed here rather than in SQL: the SQL would need a
    `CASE`-per-licence-string and would put the licence vocabulary in
    two places.
    """
    for column in spec.columns:
        if not column.derived:
            continue
        raw = row.get(column.derived_from or column.src)
        if column.name == "media_path":
            row[column.name] = f"/media/{raw}" if raw else None
        elif column.name == "normalized_license":
            normalized, _spdx, _is_cc, _note = normalize_license(raw)
            row[column.name] = normalized
        else:  # pragma: no cover - defensive
            raise ExportError(f"unknown derived column {column.name!r}")


def compute_fingerprint(conn: Any) -> tuple[str, dict[str, str]]:
    """The content fingerprint of the export, and the per-table digests."""
    parts: list[str] = []
    digests: dict[str, str] = {}
    with conn.cursor() as cur:
        for spec in TABLES:
            if not _pg_table_exists(cur, spec):
                digests[spec.name] = ""
                parts.append(f"{spec.name}=")
                continue
            cur.execute(build_fingerprint_select(spec))
            row = cur.fetchone()
            digest = str(row[0]) if row and row[0] is not None else ""
            digests[spec.name] = digest
            parts.append(f"{spec.name}={digest}")
        cur.execute(LEDGER_FINGERPRINT_SQL)
        row = cur.fetchone()
        ledger = str(row[0]) if row and row[0] is not None else ""
        digests["_ledgers"] = ledger
        parts.append(f"ledgers={ledger}")
    combined = hashlib.sha256("\n".join(parts).encode("utf-8")).hexdigest()
    return combined, digests


# ── Writers ─────────────────────────────────────────────────────────────────


def _arrow_type(kind: str) -> Any:
    import pyarrow as pa

    return {
        "text": pa.string(),
        "int": pa.int64(),
        "float": pa.float64(),
        "bool": pa.bool_(),
        "ts": pa.timestamp("us", tz="UTC"),
        "json": pa.string(),
    }[kind]


def _sqlite_type(kind: str) -> str:
    return {
        "text": "TEXT",
        "int": "INTEGER",
        "float": "REAL",
        "bool": "INTEGER",
        "ts": "TEXT",
        "json": "TEXT",
    }[kind]


def _sqlite_timestamp(value: Any) -> str | None:
    """Render a timestamp as an explicit ISO-8601 UTC string for SQLite.

    WHY THIS EXISTS
    ---------------
    Python 3.12 deprecated `sqlite3`'s DEFAULT datetime adapter. When a
    `datetime` object is handed to `executemany`, the stdlib used to
    convert it with `isoformat(sep=" ")`, and it now warns:

        DeprecationWarning: The default datetime adapter is deprecated
        as of Python 3.12; see the sqlite3 documentation for suggested
        replacement recipes.

    That warning landed in the systemd journal on every export run. It
    is noise, but silencing it by registering a replacement adapter
    would be the wrong fix: the adapter is global to the `sqlite3`
    module, so it changes behaviour for every other caller in the
    process, and it still leaves the stored value at the mercy of
    whatever the adapter decides.

    So the exporter does not rely on an adapter at all. It converts the
    timestamp ITSELF, once, and stores the resulting TEXT. The value
    written is explicit and inspectable:

        2026-12-07T09:50:18.200599+00:00

    The column is declared TEXT (see `_sqlite_type`), so this is the
    honest type for it -- SQLite has no native timestamp type, and a
    consumer that reads this file wants the same ISO-8601 string the
    JSON-LD and the Parquet carry.

    The format is also IDENTICAL to what the source database holds: the
    exporter reads timestamps as text already (`to_jsonb(t)->>'col'`),
    so the round trip is text -> datetime -> text and the text comes
    back in the same shape it went in.

    THE PARQUET PATH IS UNCHANGED. There the timestamp stays a real
    `datetime` and pyarrow types the column `timestamp[us, tz=UTC]`.
    Only the SQLite snapshot stores the string form.
    """
    if value is None:
        return None
    if isinstance(value, datetime):
        moment = value
    else:
        text = str(value).strip()
        if not text:
            return None
        try:
            moment = datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            return None
    # A naive datetime is treated as UTC: the source column is
    # `timestamptz`, and a value that reached here without an offset
    # lost it somewhere upstream. Assuming UTC is the honest reading,
    # and it is what the JSON-LD writer does with the same value.
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc).isoformat()


def _coerce(value: Any, kind: str) -> Any:
    """Coerce a Postgres value into the type the schema declares.

    The values arrive as text (the query selects `to_jsonb(t)->>'c'`),
    so the typed schema is applied here rather than by Postgres. A value
    that cannot be coerced becomes NULL rather than an exception: an
    export that refuses to finish because one row has a strange number
    in it is worse than an export with an honest empty cell.
    """
    if value is None:
        return None
    try:
        if kind == "int":
            return int(value)
        if kind == "float":
            return float(value)
        if kind == "bool":
            if isinstance(value, bool):
                return value
            return str(value).strip().lower() in {"t", "true", "1", "yes"}
        if kind == "ts":
            text = str(value).strip()
            if not text:
                return None
            try:
                return datetime.fromisoformat(text.replace("Z", "+00:00"))
            except ValueError:
                return None
        if kind == "json":
            if isinstance(value, (dict, list)):
                return json.dumps(value, sort_keys=True, ensure_ascii=False)
            return value
    except (TypeError, ValueError):
        return None
    return value


def write_parquet(data: dict[str, list[dict[str, Any]]], out_dir: Path) -> list[dict[str, Any]]:
    """One typed Parquet file per table. Returns the file records."""
    import pyarrow as pa
    import pyarrow.parquet as pq

    tables_dir = out_dir / "tables"
    tables_dir.mkdir(parents=True, exist_ok=True)
    records: list[dict[str, Any]] = []
    schemas: dict[str, Any] = {}

    for spec in TABLES:
        rows = data.get(spec.name, [])
        fields = [pa.field(c.name, _arrow_type(c.kind)) for c in spec.columns]
        schema = pa.schema(fields)
        schemas[spec.name] = {
            "fields": [{"name": f.name, "type": str(f.type)} for f in schema],
            "rowCount": len(rows),
        }
        columns = {
            c.name: [
                _coerce(row.get(c.name), c.kind) for row in rows
            ]
            for c in spec.columns
        }
        table = pa.table(columns, schema=schema)
        path = tables_dir / f"{spec.name}.parquet"
        pq.write_table(table, path, compression="zstd")
        records.append(
            {
                "path": f"tables/{spec.name}.parquet",
                "format": "parquet",
                "bytes": path.stat().st_size,
                "sha256": sha256_file(path),
                "rowCount": len(rows),
            }
        )

    schema_path = out_dir / "schemas.json"
    schema_path.write_text(
        json.dumps(schemas, indent=2, sort_keys=True, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    records.append(
        {
            "path": "schemas.json",
            "format": "json",
            "bytes": schema_path.stat().st_size,
            "sha256": sha256_file(schema_path),
            "rowCount": None,
        }
    )
    return records


def write_sqlite(data: dict[str, list[dict[str, Any]]], out_dir: Path) -> dict[str, Any]:
    """The single-file SQLite snapshot, indexed, with FTS5 search.

    This is the file the MCP server reads. It is shaped for five
    tools — search_dishes, get_dish, get_lineage, compare_dishes and
    get_sources_for_dish — and for NO database credentials: it is a
    file, and reading it is reading a file.
    """
    path = out_dir / "gustale-open-data-v1.sqlite"
    if path.exists():
        # The file is written into a STAGING directory, so this is not
        # the live copy and nothing is serving it. But the unlink is
        # still the right thing: a SQLite file that already exists is
        # opened and appended to, and a leftover file would carry rows
        # from a previous export into this one.
        path.unlink()
    conn = sqlite3.connect(path)
    conn.execute("PRAGMA journal_mode = OFF")
    conn.execute("PRAGMA synchronous = OFF")

    for spec in TABLES:
        columns = ", ".join(
            f'"{c.name}" {_sqlite_type(c.kind)}' for c in spec.columns
        )
        conn.execute(f'CREATE TABLE "{spec.name}" ({columns})')
        rows = data.get(spec.name, [])
        if rows:
            placeholders = ", ".join("?" for _ in spec.columns)
            names = ", ".join(f'"{c.name}"' for c in spec.columns)
            # A `ts` column is stored as an explicit ISO-8601 UTC
            # string, not as a `datetime` object. Passing the object
            # would make sqlite3 use its DEFAULT datetime adapter,
            # which Python 3.12 deprecated -- and the warning appeared
            # in the systemd journal on every export run. The Parquet
            # writer still uses real datetimes; only the SQLite
            # snapshot uses the string form. See `_sqlite_timestamp`.
            conn.executemany(
                f'INSERT INTO "{spec.name}" ({names}) VALUES ({placeholders})',
                [
                    tuple(
                        _sqlite_timestamp(row.get(c.name))
                        if c.kind == "ts"
                        else _coerce(row.get(c.name), c.kind)
                        for c in spec.columns
                    )
                    for row in rows
                ],
            )

    _create_indexes(conn)
    _create_views(conn)
    _create_fts(conn, data)
    conn.commit()
    conn.close()

    return {
        "path": "gustale-open-data-v1.sqlite",
        "format": "sqlite",
        "bytes": path.stat().st_size,
        "sha256": sha256_file(path),
        "rowCount": None,
    }


def _create_indexes(conn: sqlite3.Connection) -> None:
    """The indexes the five MCP tools actually need."""
    statements = [
        "CREATE UNIQUE INDEX idx_dishes_slug ON dishes(slug)",
        "CREATE INDEX idx_dishes_geo ON dishes(origin_geo_id)",
        "CREATE INDEX idx_dish_names_dish ON dish_names(dish_id)",
        "CREATE INDEX idx_dish_names_name ON dish_names(name)",
        "CREATE INDEX idx_dish_lineages_dish ON dish_lineages(dish_id)",
        "CREATE INDEX idx_dish_lineages_lineage ON dish_lineages(lineage_id)",
        "CREATE INDEX idx_journey_beats_dish ON dish_journey_beats(dish_id, sequence)",
        "CREATE INDEX idx_journey_beats_source ON dish_journey_beats(source_id)",
        "CREATE INDEX idx_culture_items_dish ON dish_culture_items(dish_id)",
        "CREATE INDEX idx_venues_dish ON dish_venues(dish_id)",
        "CREATE INDEX idx_practice_notes_dish ON dish_practice_notes(dish_id, sequence)",
        "CREATE INDEX idx_sensory_profiles_dish ON dish_sensory_profiles(dish_id)",
        "CREATE INDEX idx_serving_profiles_dish ON dish_serving_profiles(dish_id)",
        "CREATE INDEX idx_accompaniments_dish ON dish_accompaniments(dish_id, role, sequence)",
        "CREATE INDEX idx_ingredient_components_parent ON ingredient_components(parent_ingredient_id, position)",
        "CREATE INDEX idx_anatomy_parts_dish ON dish_anatomy_parts(dish_id, number)",
        "CREATE INDEX idx_relations_from ON dish_relations(from_dish_id)",
        "CREATE INDEX idx_relations_to ON dish_relations(to_dish_id)",
        "CREATE INDEX idx_media_attachments_dish ON media_attachments(dish_id)",
        "CREATE INDEX idx_citations_dish ON citations(dish_id)",
        "CREATE INDEX idx_citations_source ON citations(source_id)",
        "CREATE INDEX idx_claim_citations_statement ON claim_citations(statement_id)",
        "CREATE INDEX idx_claim_citations_source ON claim_citations(source_id)",
        "CREATE INDEX idx_statements_dish ON statements(dish_id)",
        "CREATE INDEX idx_sources_id ON sources(id)",
        "CREATE INDEX idx_place_assoc_dish ON dish_place_associations(dish_id)",
        "CREATE INDEX idx_dish_cuisines_dish ON dish_cuisines(dish_id)",
        "CREATE INDEX idx_dish_families_dish ON dish_families(dish_id)",
        "CREATE INDEX idx_dish_categories_dish ON dish_categories(dish_id)",
        "CREATE INDEX idx_dish_ingredients_dish ON dish_ingredients(dish_id)",
    ]
    for statement in statements:
        conn.execute(statement)


def _create_views(conn: sqlite3.Connection) -> None:
    """Views that make the five MCP tools one query each.

    `get_sources_for_dish` in particular is the view that matters: a
    claim without its source is not a Gustale tool, it is a
    plausible-sounding one. The view joins the claim to its source and
    carries the review status, so a consumer cannot accidentally present
    a `research_pending` claim as settled.
    """
    conn.execute(
        """
        CREATE VIEW v_dish_sources AS
        SELECT
            d.slug                AS dish_slug,
            st.id                 AS statement_id,
            st.review_status      AS review_status,
            st.evidence_status    AS claim_evidence_status,
            st.value_literal      AS claim_text,
            s.id                  AS source_id,
            s.title               AS source_title,
            s.authors             AS source_authors,
            s.year                AS source_year,
            s.publisher           AS source_publisher,
            s.url                 AS source_url,
            s.doi                 AS source_doi,
            s.source_type         AS source_type,
            cc.stance             AS stance,
            cc.locator            AS locator,
            cc.excerpt            AS excerpt
        FROM statements st
        JOIN dishes d ON d.id = st.dish_id
        LEFT JOIN claim_citations cc ON cc.statement_id = st.id
        LEFT JOIN sources s ON s.id = cc.source_id
        """
    )
    conn.execute(
        """
        CREATE VIEW v_dish_lineage AS
        SELECT
            d.slug        AS dish_slug,
            l.id          AS dish_lineage_id,
            li.slug       AS lineage_slug,
            li.name       AS lineage_name,
            l.role        AS role,
            l.explanation AS explanation,
            l.changed_elements AS changed_elements,
            l.confidence_level AS confidence_level
        FROM dish_lineages l
        JOIN dishes d ON d.id = l.dish_id
        LEFT JOIN lineages li ON li.id = l.lineage_id
        """
    )
    conn.execute(
        """
        CREATE VIEW v_dish_cuisine AS
        SELECT
            d.slug  AS dish_slug,
            c.slug  AS cuisine_slug,
            c.name  AS cuisine_name,
            dc.is_primary AS is_primary
        FROM dish_cuisines dc
        JOIN dishes d ON d.id = dc.dish_id
        LEFT JOIN cuisines c ON c.id = dc.cuisine_id
        """
    )
    conn.execute(
        """
        CREATE VIEW v_dish_family AS
        SELECT
            d.slug  AS dish_slug,
            f.slug  AS family_slug,
            f.name  AS family_name,
            df.is_primary AS is_primary
        FROM dish_families df
        JOIN dishes d ON d.id = df.dish_id
        LEFT JOIN families f ON f.id = df.family_id
        """
    )
    conn.execute(
        """
        CREATE VIEW v_dish_media AS
        SELECT
            d.slug   AS dish_slug,
            m.media_path AS media_path,
            m.license AS license,
            m.normalized_license AS normalized_license,
            m.credit  AS credit,
            m.alt_text AS alt_text,
            m.width   AS width,
            m.height  AS height,
            m.mime_type AS mime_type
        FROM media_attachments ma
        JOIN dishes d ON d.id = ma.dish_id
        JOIN media m ON m.id = ma.media_id
        """
    )


def _create_fts(conn: sqlite3.Connection, data: dict[str, list[dict[str, Any]]]) -> None:
    """The FTS5 index that makes `search_dishes` a real query.

    It searches the canonical name, the short description, the long
    description and EVERY name the dish goes by — including the
    endonyms, which is how a reader looking for "shakshouka" finds
    "shakshuka".
    """
    conn.execute(
        """
        CREATE VIRTUAL TABLE dish_fts USING fts5(
            slug,
            canonical_name,
            short_description,
            long_description,
            names,
            tokenize = 'unicode61 remove_diacritics 2'
        )
        """
    )
    names_by_dish: dict[str, list[str]] = {}
    for row in data.get("dish_names", []):
        names_by_dish.setdefault(row.get("dish_id") or "", []).append(
            row.get("name") or ""
        )
    rows = []
    for dish in data.get("dishes", []):
        rows.append(
            (
                dish.get("slug") or "",
                dish.get("canonical_name") or "",
                dish.get("short_description") or "",
                dish.get("long_description") or "",
                " ".join(names_by_dish.get(dish.get("id") or "", [])),
            )
        )
    conn.executemany(
        "INSERT INTO dish_fts (slug, canonical_name, short_description, "
        "long_description, names) VALUES (?, ?, ?, ?, ?)",
        rows,
    )


# ── JSON-LD ────────────────────────────────────────────────────────────────

JSONLD_CONTEXT = {
    "@vocab": f"{PUBLIC_BASE_URL}/schema/open-data/v1#",
    "schema": "https://schema.org/",
    "dct": "http://purl.org/dc/terms/",
    "name": "schema:name",
    "alternateName": "schema:alternateName",
    "description": "schema:description",
    "url": "schema:url",
    "sameAs": "schema:sameAs",
    "identifier": "schema:identifier",
    "dateModified": "schema:dateModified",
    "dateCreated": "schema:dateCreated",
    "inLanguage": "schema:inLanguage",
    "image": "schema:image",
    "license": "schema:license",
    "creditText": "schema:creditText",
    "isPartOf": "schema:isPartOf",
    "about": "schema:about",
    "hasPart": "schema:hasPart",
    "isRelatedTo": "schema:isRelatedTo",
    "relationType": "schema:relationType",
    "citation": "schema:citation",
    "keywords": "schema:keywords",
    "contentType": "schema:contentType",
    "geo": {"@id": "schema:geo", "@type": "schema:GeoCoordinates"},
    "latitude": "schema:latitude",
    "longitude": "schema:longitude",
    "Dish": "schema:Dish",
    "Place": "schema:Place",
    "Event": "schema:Event",
    "Person": "schema:Person",
    "CreativeWork": "schema:CreativeWork",
    "ImageObject": "schema:ImageObject",
    "DefinedTerm": "schema:DefinedTerm",
    "PropertyValue": "schema:PropertyValue",
    "reviewStatus": "gustale:reviewStatus",
    "evidenceStatus": "gustale:evidenceStatus",
    "confidence": "gustale:confidence",
    "scopeNote": "gustale:scopeNote",
    "placeLabel": "gustale:placeLabel",
    "dateLabel": "gustale:dateLabel",
    "datePrecision": "gustale:datePrecision",
    "evidenceKind": "gustale:evidenceKind",
    "locator": "gustale:locator",
    "sequence": "gustale:sequence",
    "yearApprox": "gustale:yearApprox",
    "changedElement": "gustale:changedElement",
    "role": "gustale:role",
    "explanation": "gustale:explanation",
    "contentLicense": "gustale:contentLicense",
    "codeLicense": "gustale:codeLicense",
    "sourceFingerprint": "gustale:sourceFingerprint",
    "generator": "gustale:generator",
    "generatedAt": "gustale:generatedAt",
    "schemaVersion": "gustale:schemaVersion",
    "files": "gustale:files",
    "counts": "gustale:counts",
    "coverage": "gustale:coverage",
    "mediaLicenses": "gustale:mediaLicenses",
    "licenseNotice": "gustale:licenseNotice",
    "exclusions": "gustale:exclusions",
}


def build_jsonld(data: dict[str, list[dict[str, Any]]]) -> dict[str, Any]:
    """The JSON-LD @graph of every published dish.

    One node per dish, with `sameAs` links to its place and to its
    sources — the shape HORIZON-1-SCOPING §2.3 describes. The `@id` is
    absolute and on the single domain (Rule 12): `https://gustale.com/
    dishes/<slug>`.
    """
    dishes = {d["id"]: d for d in data.get("dishes", [])}
    names_by_dish: dict[str, list[dict[str, Any]]] = {}
    for row in data.get("dish_names", []):
        names_by_dish.setdefault(row["dish_id"], []).append(row)
    media_by_dish: dict[str, list[dict[str, Any]]] = {}
    for row in data.get("media_attachments", []):
        media_by_dish.setdefault(row["dish_id"], []).append(row)
    media_by_id = {m["id"]: m for m in data.get("media", [])}
    geo_by_id = {g["id"]: g for g in data.get("geo_entities", [])}
    sources_by_id = {s["id"]: s for s in data.get("sources", [])}

    graph: list[dict[str, Any]] = []
    for dish in data.get("dishes", []):
        node: dict[str, Any] = {
            "@id": f"{PUBLIC_BASE_URL}/dishes/{dish['slug']}",
            "@type": "Dish",
            "name": dish.get("canonical_name"),
            "url": f"{PUBLIC_BASE_URL}/dishes/{dish['slug']}",
            "identifier": dish.get("id"),
            "contentType": dish.get("content_type"),
            "dateCreated": dish.get("created_at"),
            "dateModified": dish.get("updated_at"),
        }
        if dish.get("short_description"):
            node["description"] = dish["short_description"]

        dish_names = names_by_dish.get(dish["id"], [])
        if dish_names:
            node["alternateName"] = [
                n["name"] for n in dish_names if n.get("name")
            ]
            node["inLanguage"] = sorted(
                {n["language"] for n in dish_names if n.get("language")}
            )

        # The cover image, with its OWN licence.
        images = []
        for attachment in media_by_dish.get(dish["id"], []):
            media = media_by_id.get(attachment["media_id"])
            if not media:
                continue
            images.append(
                {
                    "@type": "ImageObject",
                    "url": media.get("media_path"),
                    "contentUrl": media.get("media_path"),
                    "license": media.get("license"),
                    "normalizedLicense": media.get("normalized_license"),
                    "creditText": media.get("credit"),
                    "caption": media.get("alt_text"),
                }
            )
        if images:
            node["image"] = images

        # The place the dish comes from, as a linked node.
        origin_geo = geo_by_id.get(dish.get("origin_geo_id") or "")
        if origin_geo:
            node["about"] = {
                "@id": f"{PUBLIC_BASE_URL}/places/{origin_geo.get('slug') or origin_geo['id']}",
                "@type": "Place",
                "name": origin_geo.get("name"),
                "identifier": origin_geo.get("id"),
            }

        # The claims, with their sources and their review status.
        citations = []
        for claim in data.get("citations", []):
            if claim.get("dish_id") != dish["id"]:
                continue
            source = sources_by_id.get(claim.get("source_id") or "")
            entry: dict[str, Any] = {
                "citation": claim.get("claim_text"),
                "locator": claim.get("location"),
            }
            if source:
                entry["sameAs"] = source.get("url")
                entry["name"] = source.get("title")
            citations.append(entry)
        if citations:
            node["citation"] = citations

        relations = []
        for relation in data.get("dish_relations", []):
            if relation.get("from_dish_id") != dish["id"]:
                continue
            other = dishes.get(relation.get("to_dish_id") or "")
            if not other:
                continue
            relations.append(
                {
                    "@id": f"{PUBLIC_BASE_URL}/dishes/{other['slug']}",
                    "relationType": relation.get("relation_type"),
                    "isRelatedTo": f"{PUBLIC_BASE_URL}/dishes/{other['slug']}",
                }
            )
        if relations:
            node["isRelatedTo"] = relations

        graph.append(node)

    return {
        "@context": JSONLD_CONTEXT,
        "@id": f"{PUBLIC_BASE_URL}{OPEN_DATA_PATH}/dishes.jsonld",
        "@graph": graph,
    }


# ── The manifest ───────────────────────────────────────────────────────────


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build_manifest(
    *,
    data: dict[str, list[dict[str, Any]]],
    file_records: list[dict[str, Any]],
    fingerprint: str,
    digests: dict[str, str],
    generated_at: str,
    generator_version: str,
) -> dict[str, Any]:
    """The `dataset.json` manifest.

    It is the MCP server's entry point and the human's table of
    contents. It carries the SHA-256 of every file, the row counts, the
    schema version, the licences, and — the part that is easy to leave
    out and expensive to get wrong — the statement of what is NOT in
    the export.
    """
    media_rows = data.get("media", [])
    licences: dict[str, int] = {}
    for row in media_rows:
        key = row.get("license") or "(none recorded)"
        licences[key] = licences.get(key, 0) + 1

    dishes = data.get("dishes", [])
    published = len(dishes)
    with_cover = sum(
        1
        for row in data.get("media_attachments", [])
        if row.get("dish_id")
    )
    # The DEPTH tables, and only the depth tables.
    #
    # The earlier version of this metric counted the TAXONOMY tables --
    # dish_cuisines, dish_families, dish_techniques and the rest -- and
    # so reported that ALL 1,438 dishes had "depth". That was true of
    # the taxonomy and false of the depth: a cuisine is a label, and a
    # journey beat is a dated place the dish passed through. The
    # metric is now the honest one, and it is much smaller.
    depth_tables = (
        "dish_culture_items",
        "dish_venues",
        "dish_journey_beats",
        "dish_anatomy_parts",
        "dish_practice_notes",
    )
    coverage: dict[str, Any] = {
        "dishes": published,
        "dishesWithCover": with_cover,
        "dishesWithAnyDepth": sum(
            1
            for dish in dishes
            if any(
                data.get(t)
                and any(r.get("dish_id") == dish["id"] for r in data[t])
                for t in depth_tables
            )
        ),
        "dishesWithLineage": len(
            {r.get("dish_id") for r in data.get("dish_lineages", []) if r.get("dish_id")}
        ),
        "dishesWithJourney": len(
            {
                r.get("dish_id")
                for r in data.get("dish_journey_beats", [])
                if r.get("dish_id")
            }
        ),
        "dishesWithSources": len(
            {r.get("dish_id") for r in data.get("citations", []) if r.get("dish_id")}
        ),
    }
    # The depth tables the metric is computed over, named so a reader
    # knows what "depth" means here.
    coverage["depthTables"] = list(depth_tables)

    exclusions = [
        {
            "what": "unpublished dishes",
            "why": "Only dishes with status = 'published' are exported. "
            "Drafts and archived dishes are not served by the site and "
            "are not served here.",
        },
        {
            "what": "legacy_unreviewed place associations",
            "why": "2,713 place associations on live are "
            "relationship_type = 'legacy_unreviewed' with "
            "evidence_status = 'unevidenced'. They are discovery data, "
            "not reviewed claims, so publishing them would assert "
            "unreviewed geography as fact. Only "
            "evidence_status = 'evidenced' rows are exported.",
        },
        {
            "what": "editorial workflow and audit tables",
            "why": "edit_history, the review queues, the statement status "
            "log and the association review log are how the team runs "
            "its own workflow. They are not how a dish is described.",
        },
        {
            "what": "actor identifiers and credentials",
            "why": "No created_by, uploaded_by, verified_by, published_by, "
            "reviewed_by or added_by column is exported. No user, session, "
            "account, passkey, verification, publish_credential or token "
            "table is exported.",
        },
        {
            "what": "private object storage",
            "why": "Only media in the public 'dishes/' namespace is "
            "exported, and only the site-relative path is published. No "
            "bucket name, no credential and no private key is exported.",
        },
        {
            "what": "AI-generated images",
            "why": "Ten covers carry license = 'AI-generated'. They ARE "
            "exported, with that licence recorded verbatim, because "
            "hiding them would misdescribe the catalogue — but they are "
            "flagged as not Creative Commons licensed, because the "
            "dataset's content licence does not extend to them.",
        },
        {
            "what": "third-party email addresses inside media credit lines",
            "why": "A few Wikimedia Commons credit lines quote the "
            "uploader's email address. The credit is reproduced verbatim, "
            "because the credit IS the attribution and a Creative Commons "
            "attribution must be complete; the same string is already "
            "published by the live API for the same image, so the export "
            "does not disclose anything the site does not already serve. "
            "The count is in privacyNotes so it is visible rather than "
            "buried.",
        },
    ]

    # The privacy facts, counted rather than asserted.
    email_credits = sum(
        1
        for row in media_rows
        if row.get("credit")
        and _EMAIL_RE.search(str(row["credit"]))
    )
    privacy_notes = {
        "mediaCreditsContainingAnEmailAddress": email_credits,
        "mediaCreditsContainingAnEmailAddressNote": (
            "The credit text is the Wikimedia Commons attribution and is "
            "reproduced verbatim. These addresses are already served by "
            "the live API for the same images."
        ),
        "aiGeneratedMedia": sum(
            1 for row in media_rows if row.get("license") == "AI-generated"
        ),
        "actorColumnsExported": 0,
        "privateObjectKeysExported": 0,
    }

    counts: dict[str, Any] = {
        name: len(rows) for name, rows in sorted(data.items())
    }
    counts["_table_digests"] = digests

    return {
        "schemaVersion": SCHEMA_VERSION,
        "generatedAt": generated_at,
        "generator": {
            "name": "gustale-open-data-export",
            "version": generator_version,
            "url": f"{PUBLIC_BASE_URL}/open-data/v1",
        },
        "sourceFingerprint": fingerprint,
        "license": {
            "content": CONTENT_LICENSE,
            "code": CODE_LICENSE,
            "media": "per-item — see mediaLicenses",
        },
        "mediaLicenses": licences,
        "licenseNotice": LICENCE_NOTICE.format(
            content=CONTENT_LICENSE, code=CODE_LICENSE
        ),
        "counts": counts,
        "coverage": coverage,
        "privacyNotes": privacy_notes,
        "files": file_records,
        "exclusions": exclusions,
    }


# ── The CLI ─────────────────────────────────────────────────────────────────


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Export the public Open Data v1 dataset from Postgres.",
    )
    parser.add_argument(
        "--dsn",
        default=os.environ.get("OPEN_DATA_DSN") or os.environ.get("DATABASE_URL"),
        help="Postgres DSN. Defaults to $OPEN_DATA_DSN, then $DATABASE_URL.",
    )
    parser.add_argument(
        "--out-dir",
        required=False,
        help="Where to write the artefacts. Not required with --print-grants.",
    )
    parser.add_argument(
        "--db",
        default=None,
        help="Database name (used by the guard to decide live vs scratch).",
    )
    parser.add_argument(
        "--state-file",
        default=None,
        help="Where to record the last exported fingerprint.",
    )
    parser.add_argument(
        "--if-changed",
        action="store_true",
        help="Exit 0 without writing when the content fingerprint is unchanged.",
    )
    parser.add_argument(
        "--build-id",
        default=None,
        help="The immutable build id used in the versioned URL paths.",
    )
    parser.add_argument(
        "--generated-at",
        default=None,
        help="Override the manifest timestamp (for reproducible builds).",
    )
    parser.add_argument(
        "--generator-version",
        default="1.0.0",
        help="The exporter's own version, recorded in the manifest.",
    )
    parser.add_argument(
        "--skip-jsonld",
        action="store_true",
        help="Do not write dishes.jsonld (used by the fast unit tests).",
    )
    parser.add_argument(
        "--print-grants",
        metavar="ROLE",
        default=None,
        help=(
            "Print the least-privilege GRANT statements for ROLE and exit. "
            "The list is generated from the allowlist, so it cannot drift "
            "from the queries the exporter actually runs."
        ),
    )
    parser.add_argument(
        "--keep-builds",
        type=int,
        default=None,
        metavar="N",
        help=(
            "Keep only the N most recent immutable build directories, and "
            "prune the rest. Without this flag, every build is kept and "
            "the directory grows without bound. The ACTIVE build is never "
            "pruned, and only directories whose name is exactly 12 hex "
            "characters are ever considered."
        ),
    )
    return parser.parse_args(argv)


def publish(
    staging: Path,
    out_dir: Path,
    build_id: str,
    files: list[dict[str, Any]],
) -> dict[str, str]:
    """Move a staged export into place, atomically.

    Three steps, in this order, and the order is the whole point.

    1. THE IMMUTABLE BUILD. The staged build directory is renamed into
       `<out-dir>/<build-id>/`. A rename inside one filesystem is
       atomic: the directory appears complete or not at all. If that
       build-id already exists — the same content was exported before —
       it is left exactly as it is. It is immutable by contract, so
       overwriting it would break a pinned URL that a consumer is
       still reading.

    2. THE LATEST ARTEFACTS. Each file is swapped in with
       `os.replace()`, which is an atomic rename over the old file. A
       reader fetching one file sees either the old bytes or the new
       bytes, never a half-written file.

    3. THE MANIFEST, LAST. `dataset.json` names the other files and
       carries their checksums. Publishing it last means a reader who
       reads the manifest and then fetches what it names always finds
       the files the manifest described.

    The staging directory is left for the caller to remove.
    """
    versioned_dir = out_dir / build_id

    # 1. The immutable build.
    if versioned_dir.exists():
        versioned = "kept (this build already exists)"
    else:
        staged_build = staging / build_id
        staged_build.mkdir(parents=True, exist_ok=True)
        for record in files:
            source = staging / record["path"]
            target = staged_build / record["path"]
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
        shutil.copy2(staging / "dataset.json", staged_build / "dataset.json")
        # The rename is the atomic step.
        os.replace(staged_build, versioned_dir)
        versioned = "published"

    # 2. The latest artefacts, dataset.json last.
    #
    # The manifest is EXCLUDED from this loop and moved by the explicit
    # step below, so it is swapped exactly once and exactly last. (The
    # manifest does not list itself in `files`, but excluding it here
    # makes that a property of the function rather than a property of
    # its caller.)
    ordered = sorted(
        (record for record in files if record["path"] != "dataset.json"),
        key=lambda record: record["path"],
    )
    for record in ordered:
        source = staging / record["path"]
        target = out_dir / record["path"]
        target.parent.mkdir(parents=True, exist_ok=True)
        os.replace(source, target)
    manifest_target = out_dir / "dataset.json"
    os.replace(staging / "dataset.json", manifest_target)

    return {"versioned": versioned}


def prune_old_builds(
    out_dir: Path,
    keep: int,
    active_build_id: str,
) -> list[str]:
    """Delete the oldest immutable build directories, keeping `keep` of them.

    THE RULES, AND WHY EACH ONE IS A RULE
    --------------------------------------

    * ONLY DIRECTORIES WHOSE NAME IS EXACTLY 12 HEX CHARACTERS. The
      build-id is the first 12 hex characters of the content
      fingerprint, so that is exactly what a build directory is named.
      The output directory also holds `tables/`, the `dataset.json`,
      the SQLite file and the JSON-LD -- none of which may be touched,
      and a name filter that only matches 12 hex characters cannot
      match them.

    * NEVER THE ACTIVE BUILD. The build the export just published is
      the one a reader is being pointed at, and deleting it would break
      the URL it was just published under.

    * ONLY DIRECTORIES, AND ONLY INSIDE THE OUTPUT DIRECTORY. The
      check is on the resolved path, so a symlink pointing elsewhere is
      not followed into something that gets deleted.

    * NEWEST FIRST. The build-id is derived from the content
      fingerprint, so its mtime is when the build was published, which
      is the order a reader would expect.

    The list of what was deleted is returned so the caller can log it.
    """
    deleted: list[str] = []
    if keep < 0:
        raise ExportError(f"--keep-builds cannot be negative: {keep}")

    # A build directory is EXACTLY twelve hex characters and nothing
    # else. Anything else in the output directory is not ours to delete.
    pattern = re.compile(r"^[0-9a-f]{12}$")

    candidates: list[tuple[float, Path]] = []
    for entry in out_dir.iterdir():
        if not entry.is_dir() or entry.is_symlink():
            continue
        if not pattern.match(entry.name):
            continue
        if entry.name == active_build_id:
            # The active build is never a candidate.
            continue
        candidates.append((entry.stat().st_mtime, entry))

    # Newest first, so the tail is the oldest.
    candidates.sort(key=lambda item: item[0], reverse=True)

    for _mtime, path in candidates[keep:]:
        try:
            resolved = path.resolve()
            # The resolved path must still be inside the output
            # directory. A symlink pointing out of the tree is not
            # followed into something that gets deleted.
            if resolved.parent != out_dir.resolve():
                continue
            shutil.rmtree(path)
            deleted.append(path.name)
        except OSError:
            # A build that cannot be removed is not a reason to fail the
            # export. The bytes are still there and still correct.
            continue
    return deleted


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)

    # --print-grants prints the SQL and exits. It needs no DSN and no
    # database: the grant list is derived from the allowlist, which is
    # code.
    if args.print_grants:
        role = args.print_grants
        print(
            "-- Least-privilege read access for the Open Data v1 export.\n"
            "-- Generated by scripts/export-open-data.py --print-grants,\n"
            "-- from scripts/lib/open_data_allowlist.py. Do not edit by\n"
            "-- hand: regenerate it, or the grants will drift from the\n"
            "-- queries.\n"
            "--\n"
            "-- These are exactly the tables the export READS. No user,\n"
            "-- session, credential, review-queue or private object\n"
            "-- table is in this list, and the role cannot see a row of\n"
            "-- any of them.\n"
        )
        for statement in grant_statements(role):
            print(statement)
        return 0

    if not args.dsn:
        print(
            "no DSN: pass --dsn, or set $OPEN_DATA_DSN / $DATABASE_URL",
            file=sys.stderr,
        )
        return 2
    if not args.out_dir:
        print("no --out-dir: nowhere to write the artefacts", file=sys.stderr)
        return 2

    out_dir = Path(args.out_dir).expanduser().resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    conn = connect_read_only(args.dsn, dbname=args.db)
    try:
        fingerprint, digests = compute_fingerprint(conn)

        state_path = Path(args.state_file).expanduser() if args.state_file else None
        if args.if_changed and state_path and state_path.exists():
            try:
                previous = json.loads(state_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                previous = {}
            if previous.get("sourceFingerprint") == fingerprint:
                # Nothing has changed, so nothing is written -- and no
                # staging directory is created at all. A no-op run must
                # leave the output directory exactly as it found it.
                print(f"unchanged: {fingerprint}")
                return 0

        data = read_tables(conn)
    finally:
        conn.close()

    generated_at = args.generated_at or datetime.now(timezone.utc).isoformat()
    build_id = args.build_id or fingerprint[:12]

    # THE STAGING DIRECTORY.
    #
    # Everything is generated here first, and nothing is served from
    # here. It lives INSIDE --out-dir so that the publish step is a
    # rename within one filesystem, which is what makes it atomic: a
    # rename across filesystems is a copy, and a copy is a window in
    # which a reader can see a half-written file.
    staging = out_dir / f".staging-{os.getpid()}"
    if staging.exists():
        shutil.rmtree(staging, ignore_errors=True)
    staging.mkdir(parents=True)

    try:
        file_records = write_parquet(data, staging)
        sqlite_record = write_sqlite(data, staging)
        file_records.append(sqlite_record)

        if not args.skip_jsonld:
            jsonld_path = staging / "dishes.jsonld"
            jsonld_path.write_text(
                json.dumps(build_jsonld(data), indent=2, ensure_ascii=False) + "\n",
                encoding="utf-8",
            )
            file_records.append(
                {
                    "path": "dishes.jsonld",
                    "format": "jsonld",
                    "bytes": jsonld_path.stat().st_size,
                    "sha256": sha256_file(jsonld_path),
                    "nodeCount": len(data.get("dishes", [])),
                }
            )

        manifest = build_manifest(
            data=data,
            file_records=file_records,
            fingerprint=fingerprint,
            digests=digests,
            generated_at=generated_at,
            generator_version=args.generator_version,
        )
        # The immutable URL paths, so a consumer can pin a build.
        for record in manifest["files"]:
            record["immutablePath"] = f"{OPEN_DATA_PATH}/{build_id}/{record['path']}"
            record["latestPath"] = f"{OPEN_DATA_PATH}/{record['path']}"
        manifest["buildId"] = build_id

        manifest_path = staging / "dataset.json"
        manifest_path.write_text(
            json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )

        # ── PUBLISH ─────────────────────────────────────────────────────────
        #
        # Everything above was written into a STAGING directory that
        # nobody is serving. This is where the artefacts go live, and
        # the order matters:
        #
        #   1. The immutable build directory is moved into place with a
        #      single rename. A rename within one filesystem is atomic,
        #      so the build directory appears COMPLETE or not at all. A
        #      reader who pins a build never sees a half-written one.
        #
        #   2. Each latest artefact is swapped in with os.replace(),
        #      which is an atomic rename. A reader fetching one file
        #      never sees a partially written one.
        #
        #   3. dataset.json is swapped LAST. The manifest is what a
        #      reader fetches first, and it carries the checksums of
        #      everything else. Publishing it last means a reader who
        #      reads the manifest and then the files it names always
        #      finds the files it described -- the manifest never
        #      describes bytes that are not there yet.
        #
        # The order in the earlier version was the opposite: the files
        # were overwritten in place and the manifest last, so a reader
        # during a refresh could read a manifest describing the NEW
        # files and then fetch the OLD ones, or fetch a file while it
        # was being rewritten.
        published = publish(staging, out_dir, build_id, manifest["files"])
    finally:
        # The staging directory goes away whether the publish worked or
        # not. A failed export must not leave a .staging-* directory
        # behind for the next run to trip over.
        shutil.rmtree(staging, ignore_errors=True)

    if state_path:
        state_path.parent.mkdir(parents=True, exist_ok=True)
        state_path.write_text(
            json.dumps(
                {
                    "sourceFingerprint": fingerprint,
                    "buildId": build_id,
                    "generatedAt": generated_at,
                },
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )

    # The retention pass runs LAST, after the new build is published and
    # the state file is written. Pruning before the publish would be
    # pruning the build that is about to become the active one.
    if args.keep_builds is not None:
        removed = prune_old_builds(out_dir, args.keep_builds, build_id)
        print(
            f"pruned {len(removed)} old build(s), keeping {args.keep_builds} "
            f"plus the active {build_id}"
        )
        for name in removed:
            print(f"  removed {name}")

    print(f"exported {manifest['counts'].get('dishes', 0)} dishes")
    print(f"fingerprint {fingerprint}")
    print(f"build {build_id} ({published['versioned']})")
    print(f"out {out_dir}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except ExportError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
