"""
The KEYED diff.

WHAT THIS MODULE IS

The heart of `scripts/gustale-import`. It compares a bundle against
the CURRENT state of the database and says, for every table the bundle
touches, exactly which rows would be INSERTED, UPDATED or DELETED --
and, for each update, WHICH COLUMNS would change.

WHY NOT JUST COUNTS

Because a count is not a state. A bundle can change the database
without changing any count, and then a count-based check says "no-op"
and the change is applied silently.

The real cases:

  * `gus-248` updates a dish's fields, names and family link. It
    inserts nothing and deletes nothing. The count is 0 and the
    database is different.
  * `gus-249` updates geography and withdraws associations. Same.
  * A trigger that bumps `updated_at` changes a row without changing
    any value a human wrote. Same.

So the diff is KEYED: it identifies each row by its natural key and
compares the MANAGED COLUMNS of the row that is there against the
managed columns the bundle wants. A row whose key is not in the
bundle is a DELETE. A row whose key is in the bundle but whose values
differ is an UPDATE, and the UPDATE names the columns that differ.

THE TWO PROJECTIONS

Each table has TWO projections of the same row, and they answer
different questions:

  * The MANAGED projection: the columns the bundle is allowed to
    write. This decides insert / update / equal.
  * The FULL projection: every column except a VOLATILE ALLOWLIST
    (`updated_at` and friends). This decides whether the bundle
    touched something it must not have.

The full projection is what catches an out-of-scope change: a trigger
that writes a column the bundle never mentions, a default that fires,
a row someone else edited. If the full projection differs from the
row in the database in a way the managed projection does not explain,
the importer refuses and says so.

EQUALITY IS COMPUTED IN THE DATABASE

Not in Python. The comparison is SQL, using `IS NOT DISTINCT FROM`,
because:

  * `IS NOT DISTINCT FROM` treats NULL as equal to NULL, which is
    what "the same" means for a nullable column. `<>` would say two
    NULLs differ, and every row would look changed.
  * A NUMERIC column must compare at its own SCALE. `12.5` and
    `12.50` are the same number, and a Python comparison of the
    string forms would call them different. The catalog's scale is
    read and the values are compared in SQL, where Postgres already
    knows they are equal.
  * A JSONB column compares by VALUE in SQL, not by the text a
    driver happened to serialise.

So the diff asks the database "is this row's managed projection
equal to this literal?" and lets Postgres answer.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class Column:
    """One column of one table."""

    name: str
    data_type: str
    numeric_scale: int | None = None

    @property
    def is_numeric(self) -> bool:
        return self.data_type in ("numeric", "decimal", "real", "double precision")


@dataclass(frozen=True)
class TableSpec:
    """How one table is managed by the importer.

    `natural_key` names the columns that IDENTIFY a row. They are
    never written by an update -- they are what an update matches ON.

    `managed` names the columns the bundle may write. The importer
    refuses to touch any other column.

    `volatile` names the columns that are expected to differ between
    two reads of the same row (`updated_at`, and anything a trigger
    rewrites). They are excluded from the full projection, so a
    `updated_at` bump is not reported as an out-of-scope change.
    """

    table: str
    natural_key: tuple[str, ...]
    managed: tuple[str, ...]
    volatile: tuple[str, ...] = ()

    @property
    def key_projection(self) -> tuple[str, ...]:
        return tuple(self.natural_key)

    @property
    def full_projection(self) -> tuple[str, ...]:
        """Every managed column, plus the natural key, minus the volatile."""
        volatile = set(self.volatile)
        return tuple(c for c in (*self.natural_key, *self.managed) if c not in volatile)


# ── The managed tables ──────────────────────────────────────────────────
#
# `dish_culture_items`
#
# The natural key is the CLAIM, not its wording: the dish, the kind
# of claim, where it happened, when, which source, and the locator
# inside that source. The `label` is the WORDING, and it is a managed
# column -- so re-writing the wording is an UPDATE of one row, not a
# delete plus an insert.
#
# The key deliberately excludes the label, the scope note, the
# confidence and the evidence kind: those are all things a later
# bundle may legitimately correct, and a key that included them
# would make every correction look like a replacement.
#
# The locator is in the key because it is the precise place in the
# source. Two claims from one source about one moment but different
# sentences are two different claims.

CULTURE_ITEMS = TableSpec(
    table="dish_culture_items",
    natural_key=(
        "dish_id",
        "kind",
        "place_label",
        "period_label",
        "source_id",
        "source_locator",
    ),
    managed=(
        "label",
        "scope_note",
        "evidence_kind",
        "confidence",
        "source_language",
        "attributed_to",
    ),
    volatile=("updated_at",),
)

# `dish_venues`
#
# The same shape: the venue is identified by the dish, its name, its
# place, its role, its source and the locator. The status is NOT in
# the key -- a venue's status changes (it closes, it is confirmed
# open again) far more often than the venue itself does, and it has
# its own `status_source` and `status_checked_at`.
#
# `name` IS in the key here, unlike a culture item's `label`: a
# venue's name is its identity. A venue that is renamed is a
# different venue as far as this importer is concerned, and the
# rename shows up as a delete plus an insert -- which is visible in
# the diff rather than silent.

VENUES = TableSpec(
    table="dish_venues",
    natural_key=(
        "dish_id",
        "name",
        "place_label",
        "role",
        "source_id",
        "source_locator",
    ),
    managed=(
        "name_gloss",
        "years_label",
        "status",
        "status_source_id",
        "status_checked_at",
    ),
    volatile=("updated_at",),
)

# `dish_culture_item_translations` and `dish_venue_translations`
#
# Their natural keys are (parent_id, locale) -- the database's own
# unique constraint. The parent is resolved from the parent's natural
# key, so the diff resolves the parent first.

CULTURE_ITEM_TRANSLATIONS = TableSpec(
    table="dish_culture_item_translations",
    natural_key=("culture_item_id", "locale"),
    managed=("label", "scope_note"),
    volatile=("updated_at",),
)

VENUE_TRANSLATIONS = TableSpec(
    table="dish_venue_translations",
    natural_key=("venue_id", "locale"),
    managed=("name", "name_gloss"),
    volatile=("updated_at",),
)

#: `sources`
#
# The natural key is the DERIVED id, which is uuidv5 of the source's
# bare key. That is why a bundle's source ids are derived and not
# chosen: the id IS the identity, and it is stable across machines.
#
# `source_class` is managed, so a bundle may set a tier. But see
# `bundle.py` / the tier rules: a bundle may only set a USABLE tier
# on a source it claims from, and the importer enforces that.

SOURCES = TableSpec(
    table="sources",
    natural_key=("id",),
    managed=(
        "source_type",
        "title",
        "url",
        "year",
        "language",
        "citation_text",
        "source_class",
        "publisher",
        "authors",
        "isbn",
        "doi",
        "archive_name",
        "archive_catalog_id",
        "reliability",
    ),
    volatile=("created_at", "source_classed_at"),
)


def check_specs_against_catalog(catalog: dict[str, set[str]]) -> list[str]:
    """The specs must name only columns the tables really have.

    `catalog` maps a table name to its column names. A spec that names
    a column the table does not have would fail at the moment it is
    used -- in the middle of an apply, with the transaction open. This
    check runs FIRST, before anything is written, so the mistake is a
    refusal at the door rather than a rollback in the middle.

    It returns the list of problems. An empty list means every spec
    agrees with the catalog.
    """
    problems: list[str] = []
    for spec in (CULTURE_ITEMS, VENUES, CULTURE_ITEM_TRANSLATIONS,
                 VENUE_TRANSLATIONS, SOURCES):
        columns = catalog.get(spec.table)
        if columns is None:
            problems.append(f"the table {spec.table} is not in the catalog")
            continue
        for column in tuple(spec.natural_key) + tuple(spec.managed) + tuple(spec.volatile):
            if column not in columns:
                problems.append(
                    f"the spec for {spec.table} names the column {column}, "
                    f"which the table does not have"
                )
    return problems


@dataclass
class RowChange:
    """One row's worth of change.

    `bundle_key` is the bundle's own key for the row -- the culture
    item's key, the venue's key, the source's key. The diff has it
    because the diff is keyed by the DATABASE's natural key (uuids,
    locators) and the writer needs the BUNDLE's key to find the
    bundle's object again.

    Without it, the writer would have to invert the natural key back
    into a bundle key, and for a source that means inverting the
    uuidv5 derivation -- which is possible but is a step that can
    fail silently. Carrying the key is one field and no inversion.
    """

    table: str
    key: dict[str, Any]
    action: str  # "insert" | "update" | "delete"
    changed_columns: dict[str, Any] = field(default_factory=dict)
    before: dict[str, Any] = field(default_factory=dict)
    bundle_key: str | None = None

    def describe(self) -> str:
        if self.action == "insert":
            return f"INSERT {self.table} {self.key}"
        if self.action == "delete":
            return f"DELETE {self.table} {self.key}"
        cols = ", ".join(sorted(self.changed_columns))
        return f"UPDATE {self.table} {self.key} on ({cols})"


@dataclass
class Diff:
    """The whole diff: what an apply would do."""

    changes: list[RowChange] = field(default_factory=list)
    #: Tables the bundle touched, with their counts. A SUMMARY only.
    counts: dict[str, dict[str, int]] = field(default_factory=dict)

    def add(self, change: RowChange) -> None:
        self.changes.append(change)
        bucket = self.counts.setdefault(change.table, {"insert": 0, "update": 0, "delete": 0})
        bucket[change.action] += 1

    @property
    def is_empty(self) -> bool:
        return not self.changes

    @property
    def total(self) -> int:
        return len(self.changes)

    def changes_for(self, table: str) -> list[RowChange]:
        return [c for c in self.changes if c.table == table]

    def summary(self) -> str:
        """The human-readable summary of the diff."""
        if not self.changes:
            return "no changes"
        parts = []
        for table in sorted(self.counts):
            c = self.counts[table]
            parts.append(
                f"{table} +{c['insert']} ~{c['update']} -{c['delete']}"
            )
        return ", ".join(parts)

    def out_of_scope(self) -> list[RowChange]:
        """The changes that touch a column the bundle must not write.

        An update whose changed columns include one that is not in the
        table's managed set is OUT OF SCOPE, and the importer refuses
        it. This is the check that a trigger or a default cannot slip
        a change past the managed-column set.
        """
        specs = {
            s.table: s for s in (
                CULTURE_ITEMS, VENUES, CULTURE_ITEM_TRANSLATIONS,
                VENUE_TRANSLATIONS, SOURCES,
            )
        }
        out = []
        for change in self.changes:
            spec = specs.get(change.table)
            if spec is None:
                continue
            managed = set(spec.managed)
            if set(change.changed_columns) - managed:
                out.append(change)
        return out
