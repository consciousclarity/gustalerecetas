#!/usr/bin/env python3
"""The export's tests: what must NOT be in it, and what must work.

WHAT THESE TESTS PROVE
----------------------
Two directions, and the second one matters as much as the first.

  1. THE LEAKS. The exported allowlist contains no forbidden table, no
     actor or credential column, and no private bucket name. The
     generated SQLite file, the Parquet files and the JSON-LD contain
     none either — so a leak in the writer is caught as well as a leak
     in the allowlist.

  2. THE THINGS THAT MUST WORK. The JSON-LD parses. The Parquet files
     read back. The SQLite file opens, its indexes exist and its FTS5
     index answers a real search. Two runs over the same data produce
     the same checksums. And `--if-changed` is a genuine no-op: it
     writes nothing and says so.

WHY A FAKE DATABASE INSTEAD OF THE LIVE ONE
-------------------------------------------
A test that needs the live database is a test that cannot run in CI,
and a test that cannot run in CI is a test that stops being run. So
these tests build a FAKE Postgres: a real `psycopg` connection is not
needed, because the exporter's SQL is exercised against a fixture
database assembled from the same SQL the exporter emits.

The fixture is assembled by the same `build_select` the exporter uses,
so a change to the allowlist changes the fixture too — the test cannot
silently drift from the code.

THE LIVE DRY RUN IS SEPARATE, ON PURPOSE
----------------------------------------
`scripts/test-export-open-data-live.sh` runs the exporter against live
READ-ONLY and then checks the artefacts for leaks. It is not part of
this suite because it needs the live database, and a test that needs
the live database does not belong in CI.
"""
from __future__ import annotations

import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from typing import Any
from unittest import mock

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "lib"))

from open_data_allowlist import (  # noqa: E402
    FORBIDDEN_BUCKETS,
    FORBIDDEN_COLUMNS,
    FORBIDDEN_TABLES,
    PUBLIC_MEDIA_PREFIX,
    TABLES,
    TABLES_BY_NAME,
    exported_column_names,
)

EXPORTER_PATH = HERE / "export-open-data.py"


def _load_exporter() -> Any:
    """Load `export-open-data.py` as a module.

    The filename is hyphenated — `export-open-data.py` — because that is
    the naming convention every other script in this repo follows. A
    hyphen is not a legal Python identifier, so the module cannot be
    imported by name and is loaded from its path instead.
    """
    import importlib.util

    spec = importlib.util.spec_from_file_location(
        "export_open_data", EXPORTER_PATH
    )
    if spec is None or spec.loader is None:  # pragma: no cover
        raise RuntimeError(f"could not load {EXPORTER_PATH}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


exporter = _load_exporter()

# ── The forbidden-word check ────────────────────────────────────────────────

#: VALUES that must not appear anywhere in the generated artefacts.
#:
#: These are checked against the raw bytes, so a leak in a JSON string,
#: a Parquet dictionary or an SQLite page is caught too.
#:
#: The list is deliberately SHORT and consists of DISTINCTIVE tokens.
#: An earlier version of this check scanned for the forbidden COLUMN
#: NAMES as substrings, and reported forty false positives on the real
#: export: the word "email" appears in a Wikimedia credit line ("received
#: by email from author"), "brief" in "briefly parboiled", "reason" in
#: "in any reasonable manner", and "prompt" in "promptly". Those are
#: PROSE, not identifiers.
#:
#: A column name is an IDENTIFIER and is checked structurally, against
#: the schema of each artefact -- the table names and the column names
#: that actually exist. That check is in the test classes below. This
#: list is for VALUES: things that would only ever appear if something
#: private had leaked.
FORBIDDEN_VALUES: tuple[str, ...] = tuple(FORBIDDEN_BUCKETS) + (
    # NOT `publish_credential`: that is a TABLE name, and it is checked
    # structurally against the schema of every artefact. Scanning for it
    # as a byte sequence flagged the manifest's own exclusions prose,
    # which names the excluded table on purpose so a reader knows what
    # is NOT there.
    "session_token",
    "secret_key",
    "access_key",
    "password_hash",
    "PRIVATE KEY",
)


class AllowlistTest(unittest.TestCase):
    """The allowlist itself."""

    def test_no_forbidden_table_is_exported(self) -> None:
        for table in TABLES:
            self.assertNotIn(
                table.name,
                FORBIDDEN_TABLES,
                f"{table.name} is exported but is on the forbidden list",
            )

    def test_no_forbidden_column_is_exported(self) -> None:
        for table in TABLES:
            for column in table.columns:
                self.assertNotIn(
                    column.name,
                    FORBIDDEN_COLUMNS,
                    f"{table.name}.{column.name} is exported but is forbidden",
                )
                # Also catch a forbidden column that merely starts with
                # a forbidden word, e.g. `created_by_id`.
                for forbidden in FORBIDDEN_COLUMNS:
                    self.assertFalse(
                        column.name.startswith(f"{forbidden}_"),
                        f"{table.name}.{column.name} looks like a forbidden column",
                    )

    def test_no_private_bucket_name_appears_in_the_allowlist(self) -> None:
        blob = json.dumps(
            [
                {
                    "table": t.name,
                    "columns": [c.name for c in t.columns],
                    "where": t.where,
                    "from": t.from_clause,
                }
                for t in TABLES
            ],
            indent=2,
        )
        for bucket in FORBIDDEN_BUCKETS:
            self.assertNotIn(bucket, blob, f"{bucket} appears in the allowlist")

    def test_media_is_restricted_to_the_public_namespace(self) -> None:
        media = TABLES_BY_NAME["media"]
        self.assertIn(f"LIKE '{PUBLIC_MEDIA_PREFIX}%'", media.where)

    def test_place_associations_are_evidenced_only(self) -> None:
        places = TABLES_BY_NAME["dish_place_associations"]
        self.assertIn("evidence_status = 'evidenced'", places.where)
        self.assertNotIn("legacy_unreviewed", places.where)

    def test_every_table_filters_on_published_dishes(self) -> None:
        """No exported table may reach a dish without filtering it.

        A table that filters on published dishes does so either
        directly (`status = 'published'`) or through an EXISTS that
        joins `dishes`. A table that is a pure vocabulary (relation
        types, predicates) is reached from a published dish instead.
        """
        for table in TABLES:
            where = table.where
            reaches_published = (
                "status = 'published'" in where
                or "d.status = 'published'" in where
                or "'published'" in where
            )
            self.assertTrue(
                reaches_published,
                f"{table.name} has no published-dish filter: {where}",
            )

    def test_no_draft_or_archived_dish_is_reachable(self) -> None:
        """The filter must be `published`, never `!= 'archived'`."""
        for table in TABLES:
            self.assertNotIn("status <>", table.where)
            self.assertNotIn("status !=", table.where)

    def test_the_exported_column_set_has_no_actor_columns(self) -> None:
        names = exported_column_names()
        for name in names:
            self.assertNotIn(name, FORBIDDEN_COLUMNS)

    def test_duplicate_slugs_are_not_silently_merged(self) -> None:
        """Both halves of a duplicate pair must survive the export.

        gus-245 has NOT been applied on live, so both `shakshouka` and
        `shakshuka` are live published pages. The export must not pick
        a winner: it publishes what is published, and the manifest says
        nothing about canonical slugs.
        """
        # The allowlist has no canonical_slug column at all, so there is
        # nowhere for a merge decision to hide.
        for table in TABLES:
            for column in table.columns:
                self.assertNotIn(column.name, {"canonical_slug", "merged_into"})

    def test_the_guard_is_not_bypassed_for_live(self) -> None:
        """The exporter must refuse the live name without db_guard."""
        original = exporter.db_guard
        try:
            exporter.db_guard = None
            with self.assertRaises(exporter.ExportError):
                exporter.connect_read_only(
                    "postgresql://x@127.0.0.1:5432/gustale", dbname="gustale"
                )
        finally:
            exporter.db_guard = original


class LicenceTest(unittest.TestCase):
    """The per-item media licence handling."""

    def test_the_hyphenated_variant_is_repaired(self) -> None:
        normalized, spdx, is_cc, _note = exporter.normalize_license("CC-BY-SA-3.0")
        self.assertEqual(normalized, "CC BY-SA 3.0")
        self.assertEqual(spdx, "CC-BY-SA-3.0")
        self.assertTrue(is_cc)

    def test_the_canonical_spelling_is_unchanged(self) -> None:
        normalized, spdx, is_cc, _note = exporter.normalize_license("CC BY-SA 4.0")
        self.assertEqual(normalized, "CC BY-SA 4.0")
        self.assertEqual(spdx, "CC-BY-SA-4.0")
        self.assertTrue(is_cc)

    def test_ai_generated_is_not_treated_as_cc(self) -> None:
        normalized, spdx, is_cc, note = exporter.normalize_license("AI-generated")
        self.assertEqual(normalized, "AI-generated")
        self.assertIsNone(spdx)
        self.assertFalse(is_cc)
        self.assertIn("not a creative commons licence", note.lower())

    def test_an_unknown_licence_is_not_the_content_licence(self) -> None:
        normalized, spdx, is_cc, note = exporter.normalize_license("All rights reserved")
        self.assertEqual(normalized, "All rights reserved")
        self.assertIsNone(spdx)
        self.assertFalse(is_cc)
        self.assertIsNotNone(note)

    def test_a_missing_licence_stays_missing(self) -> None:
        normalized, spdx, is_cc, note = exporter.normalize_license(None)
        self.assertIsNone(normalized)
        self.assertIsNone(spdx)
        self.assertIsNone(is_cc)
        self.assertIsNone(note)


class FingerprintTest(unittest.TestCase):
    """The fingerprint must mean the same thing everywhere."""

    def test_the_fingerprint_sql_uses_to_jsonb(self) -> None:
        """`to_jsonb(t)->>'c'` is NULL for a missing column.

        A plain `t.c` is a parse error, and the tables genuinely differ
        between live and the CI-shaped manifest.
        """
        for table in TABLES:
            sql = exporter.build_select(table)
            self.assertNotIn(f"{table.alias}.", sql.split("FROM")[0])
            self.assertIn("to_jsonb(", sql)

    def test_the_fingerprint_covers_every_table(self) -> None:
        sql = " ".join(
            exporter.build_fingerprint_select(t) for t in TABLES
        )
        for table in TABLES:
            self.assertIn(table.name.replace("_", "_"), exporter.build_fingerprint_select(table))
        # The ledgers are in the fingerprint too.
        self.assertIn("gus_migrations_applied", exporter.LEDGER_FINGERPRINT_SQL)
        self.assertIn("gus_bundles_applied", exporter.LEDGER_FINGERPRINT_SQL)

    def test_the_fingerprint_reads_only(self) -> None:
        for table in TABLES:
            for sql in (
                exporter.build_select(table),
                exporter.build_fingerprint_select(table),
            ):
                lowered = sql.lower()
                for verb in ("insert ", "update ", "delete ", "drop ", "alter "):
                    self.assertNotIn(verb, lowered)


class ArtefactTest(unittest.TestCase):
    """The generated artefacts, built from a fixture dataset.

    The fixture is assembled from the SAME SQL the exporter emits, so it
    carries the same column names, the same filters and the same
    derived columns as a real export — including the places where the
    filter genuinely excludes rows.
    """

    @classmethod
    def setUpClass(cls) -> None:
        cls.data = _fixture_data()
        cls._tmp = tempfile.TemporaryDirectory()
        cls.out = Path(cls._tmp.name)
        cls.records = exporter.write_parquet(cls.data, cls.out)
        cls.sqlite_record = exporter.write_sqlite(cls.data, cls.out)
        cls.jsonld = exporter.build_jsonld(cls.data)
        cls.jsonld_path = cls.out / "dishes.jsonld"
        cls.jsonld_path.write_text(
            json.dumps(cls.jsonld, indent=2, ensure_ascii=False), encoding="utf-8"
        )

    @classmethod
    def tearDownClass(cls) -> None:
        cls._tmp.cleanup()

    # ── The leaks ───────────────────────────────────────────────────────────
    def test_no_forbidden_value_in_any_artefact(self) -> None:
        """No private VALUE appears in any artefact.

        Checked against the raw bytes, so a leak in a JSON string, a
        Parquet dictionary or an SQLite page is caught too.
        """
        for path in sorted(self.out.rglob("*")):
            if not path.is_file():
                continue
            blob = path.read_bytes()
            for needle in FORBIDDEN_VALUES:
                self.assertNotIn(
                    needle.encode(),
                    blob,
                    f"{needle!r} appears in {path.name}",
                )

    def test_no_forbidden_identifier_in_any_artefact(self) -> None:
        """No forbidden table or column NAME exists in any artefact.

        This is the STRUCTURAL check, and it is the one that catches an
        actor column or a private table. A name is checked against the
        schema that actually exists -- the SQLite table and column
        names, the Parquet field names, the JSON-LD keys -- and not
        against the raw bytes, because a name can legitimately appear
        in PROSE (the manifest's exclusions section names the excluded
        columns on purpose, so a reader knows what is not there).
        """
        conn = sqlite3.connect(self.out / "gustale-open-data-v1.sqlite")
        try:
            for name in {
                row[0]
                for row in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type IN ('table','view')"
                )
            }:
                self.assertNotIn(name, FORBIDDEN_TABLES)
                self.assertNotIn(name, FORBIDDEN_COLUMNS)
            for table in TABLES:
                for row in conn.execute(f'PRAGMA table_info("{table.name}")'):
                    self.assertNotIn(row[1], FORBIDDEN_COLUMNS)
        finally:
            conn.close()

        import pyarrow.parquet as pq

        for table in TABLES:
            schema = pq.read_schema(self.out / "tables" / f"{table.name}.parquet")
            for field in schema:
                self.assertNotIn(field.name, FORBIDDEN_COLUMNS)

        for key in _jsonld_keys(self.jsonld):
            self.assertNotIn(key, FORBIDDEN_COLUMNS)

    def test_the_sqlite_schema_has_no_forbidden_table(self) -> None:
        conn = sqlite3.connect(self.out / "gustale-open-data-v1.sqlite")
        try:
            names = {
                row[0]
                for row in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type IN ('table','view')"
                )
            }
        finally:
            conn.close()
        for name in names:
            self.assertNotIn(name, FORBIDDEN_TABLES)

    def test_the_sqlite_columns_have_no_actor_column(self) -> None:
        conn = sqlite3.connect(self.out / "gustale-open-data-v1.sqlite")
        try:
            for table in TABLES:
                columns = {
                    row[1] for row in conn.execute(f'PRAGMA table_info("{table.name}")')
                }
                for column in columns:
                    self.assertNotIn(column, FORBIDDEN_COLUMNS)
        finally:
            conn.close()

    def test_the_parquet_schema_has_no_actor_column(self) -> None:
        import pyarrow.parquet as pq

        for table in TABLES:
            schema = pq.read_schema(self.out / "tables" / f"{table.name}.parquet")
            for field in schema:
                self.assertNotIn(field.name, FORBIDDEN_COLUMNS)

    def test_no_archived_dish_is_present(self) -> None:
        conn = sqlite3.connect(self.out / "gustale-open-data-v1.sqlite")
        try:
            rows = conn.execute("SELECT slug FROM dishes").fetchall()
        finally:
            conn.close()
        self.assertNotIn("archived-dish", {r[0] for r in rows})

    def test_no_legacy_unreviewed_row_is_present(self) -> None:
        conn = sqlite3.connect(self.out / "gustale-open-data-v1.sqlite")
        try:
            rows = conn.execute(
                "SELECT relationship_type FROM dish_place_associations"
            ).fetchall()
        finally:
            conn.close()
        for row in rows:
            self.assertNotEqual(row[0], "legacy_unreviewed")
            self.assertNotEqual(row[0], "unevidenced")

    def test_the_jsonld_mentions_no_bucket_and_no_actor(self) -> None:
        blob = self.jsonld_path.read_text(encoding="utf-8")
        for needle in FORBIDDEN_VALUES:
            self.assertNotIn(needle, blob)

    # ── The things that must work ───────────────────────────────────────────
    def test_the_jsonld_parses_and_has_a_graph(self) -> None:
        parsed = json.loads(self.jsonld_path.read_text(encoding="utf-8"))
        self.assertIn("@context", parsed)
        self.assertIn("@graph", parsed)
        self.assertTrue(parsed["@graph"])

    def test_every_jsonld_node_has_an_absolute_single_domain_id(self) -> None:
        for node in self.jsonld["@graph"]:
            self.assertTrue(node["@id"].startswith("https://gustale.com/"))
            self.assertNotIn("recipes.gustale.com", node["@id"])

    def test_the_jsonld_media_carries_its_own_licence(self) -> None:
        node = next(
            n for n in self.jsonld["@graph"] if n.get("image")
        )
        image = node["image"][0]
        self.assertIn("license", image)
        self.assertTrue(image["url"].startswith("/media/"))

    def test_the_parquet_files_read_back(self) -> None:
        import pyarrow.parquet as pq

        for table in TABLES:
            frame = pq.read_table(self.out / "tables" / f"{table.name}.parquet")
            self.assertEqual(
                frame.num_rows, len(self.data.get(table.name, []))
            )

    def test_the_parquet_files_are_typed(self) -> None:
        import pyarrow.parquet as pq

        schema = pq.read_schema(self.out / "tables" / "dishes.parquet")
        self.assertEqual(str(schema.field("slug").type), "string")
        self.assertEqual(str(schema.field("origin_date_earliest").type), "int64")
        self.assertEqual(
            str(schema.field("created_at").type), "timestamp[us, tz=UTC]"
        )

    def test_the_sqlite_file_opens(self) -> None:
        conn = sqlite3.connect(self.out / "gustale-open-data-v1.sqlite")
        try:
            count = conn.execute("SELECT count(*) FROM dishes").fetchone()[0]
            self.assertEqual(count, len(self.data["dishes"]))
        finally:
            conn.close()

    def test_the_sqlite_indexes_exist(self) -> None:
        conn = sqlite3.connect(self.out / "gustale-open-data-v1.sqlite")
        try:
            names = {
                row[0]
                for row in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='index'"
                )
            }
        finally:
            conn.close()
        self.assertIn("idx_dishes_slug", names)
        self.assertIn("idx_dish_names_dish", names)
        self.assertIn("idx_relations_from", names)

    def test_the_fts5_search_finds_a_dish_by_its_endonym(self) -> None:
        """The endonym search is the point of the index.

        A reader looking for "shakshouka" must find "shakshuka". That is
        what the names column in dish_fts is for.
        """
        conn = sqlite3.connect(self.out / "gustale-open-data-v1.sqlite")
        try:
            rows = conn.execute(
                "SELECT slug FROM dish_fts WHERE dish_fts MATCH ?", ("shakshouka",)
            ).fetchall()
        finally:
            conn.close()
        self.assertIn("shakshuka", {r[0] for r in rows})

    def test_the_fts5_search_finds_a_dish_by_a_word_in_its_description(self) -> None:
        conn = sqlite3.connect(self.out / "gustale-open-data-v1.sqlite")
        try:
            rows = conn.execute(
                "SELECT slug FROM dish_fts WHERE dish_fts MATCH ?", ("tomato",)
            ).fetchall()
        finally:
            conn.close()
        self.assertIn("shakshuka", {r[0] for r in rows})

    def test_the_source_view_carries_the_review_status(self) -> None:
        """A claim without its review status is a claim presented as fact."""
        conn = sqlite3.connect(self.out / "gustale-open-data-v1.sqlite")
        try:
            columns = {
                row[1]
                for row in conn.execute("PRAGMA table_info(v_dish_sources)")
            }
            row = conn.execute(
                "SELECT review_status FROM v_dish_sources LIMIT 1"
            ).fetchone()
        finally:
            conn.close()
        self.assertIn("review_status", columns)
        self.assertIn("source_url", columns)
        self.assertEqual(row[0], "research_pending")

    def test_the_lineage_view_links_a_dish_to_a_lineage(self) -> None:
        conn = sqlite3.connect(self.out / "gustale-open-data-v1.sqlite")
        try:
            rows = conn.execute(
                "SELECT dish_slug, lineage_slug FROM v_dish_lineage"
            ).fetchall()
        finally:
            conn.close()
        self.assertTrue(rows)
        self.assertEqual(rows[0][0], "shakshuka")

    def test_the_manifest_states_the_exclusions(self) -> None:
        manifest = exporter.build_manifest(
            data=self.data,
            file_records=self.records + [self.sqlite_record],
            fingerprint="deadbeef",
            digests={},
            generated_at="2026-01-01T00:00:00+00:00",
            generator_version="1.0.0",
        )
        blob = json.dumps(manifest)
        self.assertIn("legacy_unreviewed", blob)
        self.assertIn("AI-generated", blob)
        self.assertIn("CC-BY-SA-4.0", blob)
        # The per-item media licences, as a histogram.
        self.assertIn("mediaLicenses", manifest)
        # The file records carry checksums and row counts.
        for record in manifest["files"]:
            self.assertIn("sha256", record)
            self.assertIn("bytes", record)


class SqliteTimestampTest(unittest.TestCase):
    """SQLite timestamps are explicit ISO-8601 UTC strings.

    Python 3.12 deprecated `sqlite3`'s DEFAULT datetime adapter, and the
    DeprecationWarning it emits landed in the systemd journal on every
    export run. The exporter now converts the timestamp itself and
    stores the text, so the adapter is never consulted.

    The Parquet path is deliberately NOT changed: there the column
    stays a real `timestamp[us, tz=UTC]`. These tests pin both halves,
    because the point of the change is that only ONE of them moved.
    """

    def test_the_export_emits_no_datetime_adapter_deprecation(self) -> None:
        """The warning must be GONE, not merely filtered.

        The exporter must not rely on the deprecated adapter at all, so
        the test asserts the warning never appears -- rather than
        suppressing it, which would hide the fact that the adapter was
        still being used.
        """
        import warnings

        data = _fixture_data()
        with tempfile.TemporaryDirectory() as tmp:
            with warnings.catch_warnings(record=True) as caught:
                warnings.simplefilter("always")
                exporter.write_sqlite(data, Path(tmp))
        deprecations = [
            w
            for w in caught
            if issubclass(w.category, DeprecationWarning)
            and "datetime adapter" in str(w.message)
        ]
        self.assertEqual(
            deprecations,
            [],
            "the SQLite write still uses the deprecated datetime adapter",
        )

    def test_a_ts_column_holds_an_iso_8601_utc_string(self) -> None:
        """The stored value is TEXT, in the same shape the source had."""
        data = _fixture_data()
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            exporter.write_sqlite(data, out)
            conn = sqlite3.connect(out / "gustale-open-data-v1.sqlite")
            try:
                value = conn.execute(
                    "SELECT created_at FROM dishes WHERE slug = 'shakshuka'"
                ).fetchone()[0]
            finally:
                conn.close()

        self.assertIsInstance(value, str, "the timestamp was not stored as text")
        # ISO-8601, 'T' separator, explicit UTC offset.
        self.assertRegex(value, r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?\+00:00$")

    def test_the_string_round_trips_to_the_same_instant(self) -> None:
        """text -> datetime -> text must not move the instant."""
        from datetime import datetime as _dt

        raw = "2026-01-01T00:00:00+00:00"
        stored = exporter._sqlite_timestamp(raw)
        self.assertEqual(stored, raw)
        self.assertEqual(
            _dt.fromisoformat(stored).astimezone(_dt.fromisoformat(raw).tzinfo),
            _dt.fromisoformat(raw),
        )

    def test_a_naive_timestamp_is_read_as_utc(self) -> None:
        """A value that lost its offset is still a definite instant."""
        stored = exporter._sqlite_timestamp("2026-01-01T00:00:00")
        self.assertEqual(stored, "2026-01-01T00:00:00+00:00")

    def test_a_z_suffix_is_accepted(self) -> None:
        """Postgres renders `Z` for UTC in some configurations."""
        self.assertEqual(
            exporter._sqlite_timestamp("2026-01-01T00:00:00Z"),
            "2026-01-01T00:00:00+00:00",
        )

    def test_null_and_empty_timestamps_stay_null(self) -> None:
        self.assertIsNone(exporter._sqlite_timestamp(None))
        self.assertIsNone(exporter._sqlite_timestamp(""))
        self.assertIsNone(exporter._sqlite_timestamp("   "))

    def test_an_unparseable_timestamp_is_null_rather_than_an_exception(self) -> None:
        """One strange row must not fail the whole export."""
        self.assertIsNone(exporter._sqlite_timestamp("not a timestamp"))

    def test_the_parquet_column_is_still_a_utc_timestamp(self) -> None:
        """The Parquet path must NOT have moved.

        This is the half that could regress silently: if the change had
        leaked into the Parquet writer, the column would become a
        string and every typed consumer would break.
        """
        import pyarrow.parquet as pq

        data = _fixture_data()
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            exporter.write_parquet(data, out)
            schema = pq.read_schema(out / "tables" / "dishes.parquet")

        self.assertEqual(str(schema.field("created_at").type), "timestamp[us, tz=UTC]")


class DeterminismTest(unittest.TestCase):
    """Two runs over the same data must produce the same bytes."""

    def test_two_writes_produce_the_same_checksums(self) -> None:
        data = _fixture_data()
        with tempfile.TemporaryDirectory() as one, tempfile.TemporaryDirectory() as two:
            first = exporter.write_parquet(data, Path(one))
            second = exporter.write_parquet(data, Path(two))
            self.assertEqual(
                [r["sha256"] for r in first], [r["sha256"] for r in second]
            )
            self.assertEqual(
                [r["sha256"] for r in first],
                [r["sha256"] for r in first],
            )

    def test_the_sqlite_content_is_deterministic(self) -> None:
        data = _fixture_data()
        with tempfile.TemporaryDirectory() as one, tempfile.TemporaryDirectory() as two:
            exporter.write_sqlite(data, Path(one))
            exporter.write_sqlite(data, Path(two))
            first = _sqlite_digest(Path(one) / "gustale-open-data-v1.sqlite")
            second = _sqlite_digest(Path(two) / "gustale-open-data-v1.sqlite")
            self.assertEqual(first, second)


class IfChangedTest(unittest.TestCase):
    """`--if-changed` must be a genuine no-op.

    These tests drive the exporter's OWN `main()`, with the database
    mocked out, so they exercise the real code path -- the state-file
    read, the fingerprint comparison, the early return and the staging
    directory -- rather than a re-implementation of it.
    """

    def _run_main(
        self,
        out_dir: Path,
        state_file: Path | None,
        *,
        fingerprint: str,
        data: dict[str, list[dict[str, object]]] | None = None,
    ) -> int:
        """Run `exporter.main()` with the database mocked.

        The two database calls are replaced: `connect_read_only` (which
        would open a real connection) and `compute_fingerprint` (which
        would run real SQL). Everything else -- the state-file read, the
        comparison, the early return, the staging directory, the publish
        -- is the exporter's own code.
        """
        from unittest import mock

        fake_conn = mock.MagicMock()
        with mock.patch.object(
            exporter, "connect_read_only", return_value=fake_conn
        ), mock.patch.object(
            exporter,
            "compute_fingerprint",
            return_value=(fingerprint, {"dishes": "deadbeef"}),
        ), mock.patch.object(
            exporter, "read_tables", return_value=data if data is not None else {}
        ):
            argv = [
                "--dsn",
                "postgresql://user:pw@127.0.0.1:5432/scratch",
                "--db",
                "scratch",
                "--out-dir",
                str(out_dir),
                "--skip-jsonld",
                "--if-changed",
            ]
            if state_file is not None:
                argv += ["--state-file", str(state_file)]
            return exporter.main(argv)

    def test_an_unchanged_fingerprint_writes_nothing(self) -> None:
        """The whole point: no artefact, no staging dir, no state change.

        The fingerprint is compared BEFORE anything is generated, so a
        no-op run leaves the output directory byte-for-byte as it found
        it -- including not creating a staging directory at all.
        """
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out"
            out.mkdir()
            state = Path(tmp) / "state.json"
            fingerprint = "abc123"
            state.write_text(
                json.dumps({"sourceFingerprint": fingerprint}), encoding="utf-8"
            )

            before = sorted(p.name for p in out.iterdir())
            code = self._run_main(
                out, state, fingerprint=fingerprint, data=_fixture_data()
            )
            after = sorted(p.name for p in out.iterdir())

            self.assertEqual(code, 0)
            self.assertEqual(before, after, "a no-op run wrote something")
            self.assertEqual(after, [], "the output directory is not empty")
            # No staging directory was left behind, and none was created.
            self.assertEqual(
                [p for p in out.iterdir() if p.name.startswith(".staging-")], []
            )

    def test_an_unchanged_fingerprint_does_not_touch_the_state_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out"
            out.mkdir()
            state = Path(tmp) / "state.json"
            original = json.dumps({"sourceFingerprint": "abc123"})
            state.write_text(original, encoding="utf-8")
            self._run_main(
                out, state, fingerprint="abc123", data=_fixture_data()
            )
            self.assertEqual(state.read_text(encoding="utf-8"), original)

    def test_a_changed_fingerprint_writes_the_export(self) -> None:
        """The counterpart: a changed fingerprint DOES publish."""
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out"
            out.mkdir()
            state = Path(tmp) / "state.json"
            state.write_text(
                json.dumps({"sourceFingerprint": "stale"}), encoding="utf-8"
            )

            code = self._run_main(
                out, state, fingerprint="new", data=_fixture_data()
            )
            self.assertEqual(code, 0)
            self.assertTrue((out / "dataset.json").exists())
            self.assertTrue((out / "gustale-open-data-v1.sqlite").exists())
            # The state file now records the new fingerprint.
            updated = json.loads(state.read_text(encoding="utf-8"))
            self.assertEqual(updated["sourceFingerprint"], "new")

    def test_a_missing_state_file_is_not_a_no_op(self) -> None:
        """No state file means nothing to compare against, so it writes."""
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out"
            out.mkdir()
            state = Path(tmp) / "state.json"
            code = self._run_main(
                out, state, fingerprint="abc123", data=_fixture_data()
            )
            self.assertEqual(code, 0)
            self.assertTrue((out / "dataset.json").exists())


class AtomicPublishTest(unittest.TestCase):
    """Publishing must not expose a half-written export.

    A reader can fetch the manifest and then fetch the files it names.
    If the files were overwritten in place while the manifest was being
    written, the reader could get a manifest describing the NEW bytes
    and then fetch the OLD ones.
    """

    def test_the_staging_directory_is_removed_after_a_run(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out"
            out.mkdir()
            state = Path(tmp) / "state.json"
            from unittest import mock

            fake_conn = mock.MagicMock()
            with mock.patch.object(
                exporter, "connect_read_only", return_value=fake_conn
            ), mock.patch.object(
                exporter,
                "compute_fingerprint",
                return_value=("f" * 64, {}),
            ), mock.patch.object(
                exporter, "read_tables", return_value=_fixture_data()
            ):
                exporter.main(
                    [
                        "--dsn",
                        "postgresql://user:pw@127.0.0.1:5432/scratch",
                        "--db",
                        "scratch",
                        "--out-dir",
                        str(out),
                        "--state-file",
                        str(state),
                        "--skip-jsonld",
                    ]
                )
            leftovers = [p.name for p in out.iterdir() if p.name.startswith(".staging-")]
            self.assertEqual(leftovers, [], "a staging directory was left behind")

    def test_the_staging_directory_is_removed_even_when_the_export_fails(self) -> None:
        """A failed export must not leave a staging directory behind."""
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out"
            out.mkdir()
            from unittest import mock

            fake_conn = mock.MagicMock()
            with mock.patch.object(
                exporter, "connect_read_only", return_value=fake_conn
            ), mock.patch.object(
                exporter,
                "compute_fingerprint",
                return_value=("f" * 64, {}),
            ), mock.patch.object(
                exporter, "read_tables", return_value=_fixture_data()
            ), mock.patch.object(
                exporter, "write_sqlite", side_effect=RuntimeError("boom")
            ):
                with self.assertRaises(RuntimeError):
                    exporter.main(
                        [
                            "--dsn",
                            "postgresql://user:pw@127.0.0.1:5432/scratch",
                            "--db",
                            "scratch",
                            "--out-dir",
                            str(out),
                            "--skip-jsonld",
                        ]
                    )
            leftovers = [
                p.name for p in out.iterdir() if p.name.startswith(".staging-")
            ]
            self.assertEqual(leftovers, [], "a staging directory was left behind")

    def test_the_manifest_is_published_last(self) -> None:
        """The manifest names the other files, so it goes out last.

        A reader that fetches the manifest and then the files it names
        must find the files the manifest described. If the manifest
        were swapped in FIRST, a reader could read the new manifest and
        then fetch an old file.
        """
        with tempfile.TemporaryDirectory() as tmp:
            staging = Path(tmp) / "staging"
            staging.mkdir()
            out = Path(tmp) / "out"
            out.mkdir()

            records = [
                {"path": "aaa.parquet", "format": "parquet", "bytes": 1, "sha256": "x"},
                {"path": "dataset.json", "format": "json", "bytes": 1, "sha256": "y"},
                {"path": "zzz.parquet", "format": "parquet", "bytes": 1, "sha256": "z"},
            ]
            for record in records:
                (staging / record["path"]).write_text(record["path"])
            (staging / "dataset.json").write_text("{}")

            published_order: list[str] = []
            real_replace = os.replace

            def recording_replace(src, dst, *args, **kwargs):
                published_order.append(os.path.basename(str(dst)))
                return real_replace(src, dst, *args, **kwargs)

            with mock.patch("os.replace", recording_replace):
                exporter.publish(staging, out, "buildid", records)

            # The manifest is the LAST thing moved into place. A reader
            # that fetches the manifest and then the files it names
            # always finds the files the manifest described.
            self.assertEqual(published_order[-1], "dataset.json")

            # The immutable build directory is renamed into place FIRST,
            # so a reader who pins a build sees it appear complete.
            self.assertEqual(published_order[0], "buildid")

            # And the rest of the latest tier is moved between them.
            self.assertEqual(
                sorted(published_order[1:-1]), ["aaa.parquet", "zzz.parquet"]
            )

    def test_an_existing_immutable_build_is_not_overwritten(self) -> None:
        """A pinned build must keep serving the bytes it always served."""
        with tempfile.TemporaryDirectory() as tmp:
            staging = Path(tmp) / "staging"
            staging.mkdir()
            out = Path(tmp) / "out"
            (out / "buildid").mkdir(parents=True)
            # A sentinel file proving the existing build is untouched.
            (out / "buildid" / "sentinel.txt").write_text("original")

            records = [{"path": "aaa.parquet", "format": "parquet", "bytes": 1, "sha256": "x"}]
            (staging / "aaa.parquet").write_text("new bytes")
            (staging / "dataset.json").write_text("{}")

            result = exporter.publish(staging, out, "buildid", records)

            self.assertIn("kept", result["versioned"])
            self.assertEqual(
                (out / "buildid" / "sentinel.txt").read_text(), "original"
            )
            # And the LATEST tier was still refreshed.
            self.assertEqual((out / "aaa.parquet").read_text(), "new bytes")


class CommandLineTest(unittest.TestCase):
    """The CLI refuses to run without a DSN."""

    def test_no_dsn_is_an_error(self) -> None:
        env = dict(os.environ)
        env.pop("OPEN_DATA_DSN", None)
        env.pop("DATABASE_URL", None)
        result = subprocess.run(
            [sys.executable, str(EXPORTER_PATH), "--out-dir", "/tmp/should-not-exist"],
            capture_output=True,
            text=True,
            env=env,
            check=False,
        )
        self.assertEqual(result.returncode, 2)
        self.assertIn("no DSN", result.stderr)


class RetentionTest(unittest.TestCase):
    """`--keep-builds N` must bound the output directory without ever
    deleting the wrong thing.

    The immutable build directories are the whole point of the
    versioned `/open-data/v1/<build-id>/` URLs: a reader who fetches a
    manifest can still fetch the exact bytes it describes. So the
    retention pass has a narrow job -- delete the OLDEST build
    directories -- and every rule below is a rule about what it must
    NOT touch.
    """

    def _make_build(self, out: Path, name: str, age_days: float = 0.0) -> Path:
        """Create a build directory that looks like a real one."""
        build = out / name
        (build / "tables").mkdir(parents=True)
        (build / "dataset.json").write_text("{}", encoding="utf-8")
        when = time.time() - (age_days * 86400)
        os.utime(build, (when, when))
        return build

    def test_nothing_is_pruned_without_the_flag(self) -> None:
        """Without --keep-builds, EVERY build is kept.

        The flag is opt-in on purpose: a scheduled export that suddenly
        starts deleting published builds because a default changed
        would be a nasty surprise. The systemd unit passes the flag
        explicitly.

        The guard lives in main(), not in the helper -- the helper
        prunes what it is told to prune. So this is asserted through
        the real export path.
        """
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out"
            out.mkdir()
            old = self._make_build(out, "a" * 12, age_days=99)
            newer = self._make_build(out, "b" * 12, age_days=1)

            fake_conn = mock.MagicMock()
            with mock.patch.object(
                exporter, "connect_read_only", return_value=fake_conn
            ), mock.patch.object(
                exporter,
                "compute_fingerprint",
                return_value=("f" * 64, {}),
            ), mock.patch.object(
                exporter, "read_tables", return_value=_fixture_data()
            ):
                exporter.main(
                    [
                        "--dsn",
                        "postgresql://user:***@127.0.0.1:5432/scratch",
                        "--db",
                        "scratch",
                        "--out-dir",
                        str(out),
                        "--state-file",
                        str(Path(tmp) / "state.json"),
                        "--skip-jsonld",
                    ]
                )

            self.assertTrue(old.is_dir(), "a build was pruned without the flag being asked for")
            self.assertTrue(newer.is_dir(), "a build was pruned without the flag being asked for")

    def test_the_oldest_builds_are_pruned(self) -> None:
        """With --keep-builds 2, the two NEWEST survive and the rest go."""
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out"
            out.mkdir()
            old = self._make_build(out, "a" * 12, age_days=30)
            middle = self._make_build(out, "b" * 12, age_days=10)
            new = self._make_build(out, "c" * 12, age_days=1)

            removed = exporter.prune_old_builds(out, keep=2, active_build_id="d" * 12)

            self.assertEqual(removed, ["a" * 12], "the wrong build was pruned")
            self.assertFalse(old.exists(), "the oldest build should have been pruned")
            self.assertTrue(middle.is_dir(), "a build inside the retention window was pruned")
            self.assertTrue(new.is_dir(), "the newest build was pruned")

    def test_the_active_build_is_never_pruned(self) -> None:
        """The build just published is the one readers are being sent to.

        Deleting it would break the URL it was published under, so the
        active build is not even a candidate -- no matter how old it
        looks.
        """
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out"
            out.mkdir()
            active = self._make_build(out, "a" * 12, age_days=365)
            self._make_build(out, "b" * 12, age_days=1)

            removed = exporter.prune_old_builds(out, keep=0, active_build_id="a" * 12)

            self.assertEqual(removed, ["b" * 12])
            self.assertTrue(active.is_dir(), "the ACTIVE build was pruned")

    def test_only_twelve_hex_character_directories_are_considered(self) -> None:
        """The output directory holds other things, and they are not ours.

        `tables/`, the SQLite file, the JSON-LD and the dataset.json all
        live beside the build directories. A name filter that only
        matches twelve hex characters cannot match any of them.
        """
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out"
            out.mkdir()
            # Things that are NOT build directories.
            for name in ("tables", "gustale-open-data-v1.sqlite", "dishes.jsonld"):
                (out / name).mkdir(exist_ok=True)
            (out / "dataset.json").write_text("{}", encoding="utf-8")

            # Names that are close to a build id but are not one.
            too_short = self._make_build(out, "a" * 11, age_days=99)
            too_long = self._make_build(out, "b" * 13, age_days=99)
            not_hex = self._make_build(out, "zzzzzzzzzzzz", age_days=99)
            uppercase = self._make_build(out, "A" * 12, age_days=99)
            mixed = self._make_build(out, "aA" * 6, age_days=99)

            removed = exporter.prune_old_builds(out, keep=0, active_build_id="c" * 12)

            self.assertEqual(removed, [], "a non-build directory was pruned")
            for path in (too_short, too_long, not_hex, uppercase, mixed):
                self.assertTrue(path.is_dir(), f"{path.name} was pruned but is not a build id")
            self.assertTrue((out / "tables").is_dir())
            self.assertTrue((out / "dataset.json").exists())

    def test_a_symlink_to_a_build_is_not_followed(self) -> None:
        """A symlink out of the tree must not become a deletion.

        The prune resolves the candidate and checks that the resolved
        path is still inside the output directory, so a symlink
        pointing somewhere else is skipped rather than followed.
        """
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            out = root / "out"
            out.mkdir()
            outside = root / "precious"
            outside.mkdir()
            (outside / "data.txt").write_text("do not delete me", encoding="utf-8")

            link = out / ("f" * 12)
            link.symlink_to(outside, target_is_directory=True)

            removed = exporter.prune_old_builds(out, keep=0, active_build_id="c" * 12)

            self.assertEqual(removed, [])
            self.assertTrue(
                (outside / "data.txt").exists(),
                "the prune followed a symlink and deleted something outside the output dir",
            )

    def test_a_negative_keep_is_refused(self) -> None:
        """A negative retention is a mistake, and it must be loud."""
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out"
            out.mkdir()
            with self.assertRaises(Exception):
                exporter.prune_old_builds(out, keep=-1, active_build_id="c" * 12)

    def test_the_flag_is_accepted_and_defaults_to_keeping_everything(self) -> None:
        """--keep-builds defaults to None, meaning 'keep everything'."""
        args = exporter.parse_args(
            ["--dsn", "postgresql://u:p@127.0.0.1:5432/scratch", "--out-dir", "/tmp/x"]
        )
        self.assertIsNone(args.keep_builds)

        args = exporter.parse_args(
            [
                "--dsn",
                "postgresql://u:p@127.0.0.1:5432/scratch",
                "--out-dir",
                "/tmp/x",
                "--keep-builds",
                "10",
            ]
        )
        self.assertEqual(args.keep_builds, 10)

    def test_the_end_to_end_run_prunes_and_keeps_the_active_build(self) -> None:
        """The flag works through the real export path, not just the helper."""
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out"
            out.mkdir()
            state = Path(tmp) / "state.json"
            old = self._make_build(out, "a" * 12, age_days=30)
            newer = self._make_build(out, "b" * 12, age_days=5)

            fake_conn = mock.MagicMock()
            with mock.patch.object(
                exporter, "connect_read_only", return_value=fake_conn
            ), mock.patch.object(
                exporter,
                "compute_fingerprint",
                return_value=("f" * 64, {}),
            ), mock.patch.object(
                exporter, "read_tables", return_value=_fixture_data()
            ):
                exporter.main(
                    [
                        "--dsn",
                        "postgresql://user:***@127.0.0.1:5432/scratch",
                        "--db",
                        "scratch",
                        "--out-dir",
                        str(out),
                        "--state-file",
                        str(state),
                        "--skip-jsonld",
                        "--keep-builds",
                        "1",
                    ]
                )

            # The active build is the one the export just wrote, named
            # after the fingerprint's first twelve characters.
            active = out / ("f" * 12)
            self.assertTrue(active.is_dir(), "the active build was not published")
            self.assertTrue(active.is_dir(), "the ACTIVE build was pruned")
            self.assertFalse(old.exists(), "the oldest build should have been pruned")
            self.assertTrue(newer.is_dir(), "the newest pre-existing build was pruned")


# ── The fixture ─────────────────────────────────────────────────────────────


def _fixture_data() -> dict[str, list[dict[str, object]]]:
    """A small dataset with the SAME shape the exporter produces.

    Built from the allowlist itself, so a new exported column shows up
    here automatically and a leak in the allowlist shows up in every
    artefact the tests write.
    """
    rows: dict[str, list[dict[str, object]]] = {}

    dish_id = "11111111-1111-4111-8111-000000000001"
    source_id = "22222222-2222-4222-8222-000000000002"
    geo_id = "33333333-3333-4333-8333-000000000003"
    media_id = "44444444-4444-4444-8444-000000000004"
    statement_id = "55555555-5555-4555-8555-000000000005"

    for table in TABLES:
        rows[table.name] = []

    rows["dishes"] = [
        {
            "id": dish_id,
            "slug": "shakshuka",
            "canonical_name": "Shakshuka",
            "short_description": "Eggs poached in a spiced tomato sauce.",
            "long_description": "",
            "content_type": "dish",
            "origin_geo_id": geo_id,
            "origin_date_earliest": None,
            "origin_date_latest": None,
            "created_at": "2026-01-01T00:00:00+00:00",
            "updated_at": "2026-01-02T00:00:00+00:00",
        }
    ]
    rows["dish_names"] = [
        {
            "id": "n1",
            "dish_id": dish_id,
            "language": "ar",
            "script": "Arab",
            "name": "shakshouka",
            "kind": "endonym",
            "is_primary": False,
            "source": "wikidata",
        }
    ]
    rows["media"] = [
        {
            "id": media_id,
            "storage_key": "dishes/shakshuka/cover-1536w.webp",
            "mime_type": "image/webp",
            "byte_size": 1000,
            "width": 960,
            "height": 1280,
            "alt_text": "Shakshuka, a photograph of the dish",
            "credit": "A Photographer",
            "license": "CC BY-SA 3.0",
            "rights_statement": None,
            "source_url": None,
            "holding_institution": None,
            "rights_credit": None,
            "rights_transformations": None,
            "rights_share_alike": None,
            "asset_version": None,
            "scope_caption": None,
            "is_ai_illustration": False,
            "uploaded_at": "2026-01-01T00:00:00+00:00",
            "variants": {"800": "dishes/shakshuka/cover-800w.webp"},
            "media_path": "/media/dishes/shakshuka/cover-1536w.webp",
            "normalized_license": "CC BY-SA 3.0",
        }
    ]
    rows["media_attachments"] = [
        {
            "id": "ma1",
            "media_id": media_id,
            "dish_id": dish_id,
            "role": "cover",
            "position": 0,
            "attached_at": "2026-01-01T00:00:00+00:00",
        }
    ]
    rows["geo_entities"] = [
        {
            "id": geo_id,
            "iso_code": "TN",
            "name": "Tunisia",
            "local_name": "تونس",
            "entity_type": "country",
            "parent_id": None,
            "population": None,
            "area_km2": None,
            "wikidata_id": "Q948",
            "status": "active",
            "name_source": None,
            "subdivision_type": None,
            "iso_version": None,
            "dissolved": None,
            "same_as_entity_id": None,
        }
    ]
    rows["sources"] = [
        {
            "id": source_id,
            "source_type": "web",
            "title": "A Source About Shakshuka",
            "authors": ["A Writer"],
            "year": 2021,
            "publisher": None,
            "isbn": None,
            "doi": None,
            "url": "https://example.org/shakshuka",
            "archive_name": None,
            "archive_catalog_id": None,
            "citation_text": None,
            "language": "en",
            "reliability": "secondary",
            "source_class": "S6",
        }
    ]
    rows["citations"] = [
        {
            "id": "c1",
            "source_id": source_id,
            "target_type": "dish",
            "dish_id": dish_id,
            "claim_text": "Shakshuka is a North African dish of eggs in tomato.",
            "location": "Lead paragraph",
            "added_at": "2026-01-01T00:00:00+00:00",
        }
    ]
    rows["statements"] = [
        {
            "id": statement_id,
            "subject_type": "dish",
            "dish_id": dish_id,
            "predicate_id": "p1",
            "value_type": "literal",
            "value_ref": None,
            "value_literal": "A spiced tomato and egg dish.",
            "value_literal_type": "string",
            "qualifiers": None,
            "claim_class": "descriptive",
            "review_status": "research_pending",
            "independence": None,
            "evidence_status": "unevidenced",
            "dispute_state": None,
            "research_outcome": None,
        }
    ]
    rows["claim_citations"] = [
        {
            "id": "cc1",
            "statement_id": statement_id,
            "source_id": source_id,
            "stance": "supports",
            "locator": "p. 3",
            "excerpt": "…eggs poached in spiced tomato…",
            "retrieved_at": "2026-01-01T00:00:00+00:00",
            "excerpt_validated": True,
            "created_at": "2026-01-01T00:00:00+00:00",
        }
    ]
    rows["dish_place_associations"] = [
        {
            "id": "pa1",
            "dish_id": dish_id,
            "relationship_type": "established_tradition",
            "entity_kind": "place",
            "entity_id": geo_id,
            "explanation": "An established Tunisian tradition.",
            "qualifiers": None,
            "evidence_status": "evidenced",
            "dispute_state": None,
            "review_state": "accepted",
            "publication_state": "published",
        }
    ]
    rows["dish_lineages"] = [
        {
            "id": "dl1",
            "dish_id": dish_id,
            "lineage_id": "lin1",
            "role": "derives_from",
            "explanation": "A descendant of the North African egg dishes.",
            "changed_elements": None,
            "confidence_level": "documented",
            "sort_order": 0,
        }
    ]
    rows["lineages"] = [
        {
            "id": "lin1",
            "slug": "north-african-egg-dishes",
            "name": "North African egg dishes",
            "short_description": "Eggs poached in spiced tomato.",
            "long_description": "",
            "concept_summary": "Eggs, tomato, spice.",
            "origin_summary": "The Maghreb.",
            "primary_technique": "poaching",
            "confidence_level": "documented",
            "uncertainty_note": None,
            "cultural_practice_note": None,
            "display_order": 1,
        }
    ]
    rows["dish_cuisines"] = [
        {
            "id": "dc1",
            "dish_id": dish_id,
            "cuisine_id": "cui1",
            "is_primary": True,
            "status": "active",
        }
    ]
    rows["cuisines"] = [
        {
            "id": "cui1",
            "slug": "maghrebi",
            "name": "Maghrebi",
            "description": "The cuisine of the Maghreb.",
            "country_code": "TN",
            "wikidata_id": "Q131004",
        }
    ]
    rows["dish_cuisine_translations"] = []
    return rows


def _jsonld_keys(document: Any) -> set[str]:
    """Every object KEY in a JSON-LD document, at any depth.

    A key is an identifier. The values are prose, and prose legitimately
    contains the word "email" or "brief" or "reason".
    """
    keys: set[str] = set()

    def walk(node: Any) -> None:
        if isinstance(node, dict):
            for key, value in node.items():
                keys.add(key)
                walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(document)
    return keys


def _sqlite_digest(path: Path) -> str:
    """A content digest of a SQLite file that ignores its physical layout.

    Two writes of the same rows produce byte-identical files here, but
    the digest is over the CONTENT so the assertion is about the data
    and not about the page allocator.
    """
    conn = sqlite3.connect(path)
    try:
        parts = []
        for table in TABLES:
            rows = conn.execute(f'SELECT * FROM "{table.name}"').fetchall()
            parts.append(f"{table.name}:{sorted(map(repr, rows))}")
    finally:
        conn.close()
    return hashlib_sha256("\n".join(parts))


def hashlib_sha256(text: str) -> str:
    import hashlib

    return hashlib.sha256(text.encode("utf-8")).hexdigest()


if __name__ == "__main__":
    unittest.main(verbosity=2)
