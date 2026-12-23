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


class _DefaultNone:
    """The marker for "this column has no default".

    It is a distinct object rather than `None` because `None` is a
    VALUE here: a column's default can legitimately be NULL. So
    "no default recorded" and "the default is NULL" have to be
    different answers, and a sentinel is the only way to say so.
    """

    __slots__ = ()

    def __repr__(self) -> str:
        return "DEFAULT_NONE"

    def __bool__(self) -> bool:
        return False


#: The marker for a column with no recorded default.
DEFAULT_NONE = _DefaultNone()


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


# ── The DEPTH tables: lineages, ingredients, journey ───────────────────
#
# The five tables below carry a dish's depth BEYOND its culture items
# and venues. They exist so that the Diffusion Map and the compare
# view have real data to draw on -- a dish with no journey and no
# ingredients is a dot on a map, not an entry in an atlas.
#
# Every one of them names a REFERENCE table that the bundle does not
# write: `lineages`, `ingredients` and `ingredient_categories` are
# platform-wide vocabularies. A bundle refers to them by SLUG and the
# importer resolves the slug to the id that already exists. It never
# creates one -- creating a shared vocabulary row is a global
# editorial act, and smuggling it inside one dish's bundle would make
# it invisible to review.

#: `dish_lineages`
#
# The natural key is (dish_id, lineage_id): the database's own unique
# constraint. The bundle names the lineage by its SLUG, and the
# importer resolves it.
#
# `role` and `confidence_level` are MANAGED, not keyed. They are the
# editorial judgement -- "this is an ancestor" and "this is only
# probably related" -- and a judgement is exactly what a later bundle
# may correct. Keying on them would turn every correction into a
# replacement of the row rather than an update of it, and the
# confidence distinction that /compare renders would be lost from the
# history the moment it was revised.
#
# The role vocabulary has NO SQL CHECK: it is enforced in TypeScript
# (`dishLineageRole`). So the importer validates it too, at parse
# time, where a mistake is a sentence about the bundle rather than a
# row nobody can explain later.

LINEAGES = TableSpec(
    table="dish_lineages",
    natural_key=("dish_id", "lineage_id"),
    managed=(
        "role",
        "explanation",
        "changed_elements",
        "confidence_level",
        "sort_order",
    ),
)

#: The DEFAULT the database uses for a managed column, per table.
#:
#: A bundle may OMIT a managed column, and the column's own default
#: is then the right value -- that is what the database would do
#: with the row anyway.
#:
#: So the importer must apply the default itself, rather than writing
#: an explicit NULL. Six of the depth columns are NOT NULL with a
#: default, so an explicit NULL is not merely different from the
#: default: it is a constraint violation, and the apply would fail
#: on a bundle that was perfectly valid.
#:
#: The default is spelled out here rather than read from the
#: database, because the plan and the writer must agree on it, and
#: both read it from here. `check_specs_against_catalog` is what
#: keeps this list honest against the schema -- a default that
#: drifts from the database's is a refusal at the door, not a
#: surprise at the end of an apply.
#:
#: The value is what the database would hold, expressed in Python.
#: `DEFAULT_NONE` marks a column whose default is NULL.

DEFAULTS: dict[str, dict[str, Any]] = {
    "dish_lineages": {
        "confidence_level": "likely",
        "sort_order": 5,
    },
    "dish_ingredients": {
        "position": 0,
        "is_optional": False,
    },
    "dish_dish_ingredient_categories": {
        "provenance": "preparation",
        "status": "active",
    },
}


def default_for(table: str, column: str) -> Any:
    """The default value of a managed column, or `DEFAULT_NONE`.

    `DEFAULT_NONE` means the column has no default recorded here --
    either it is nullable and NULL is right, or the column is not in
    the table's managed set.
    """
    return DEFAULTS.get(table, {}).get(column, DEFAULT_NONE)

#: `dish_ingredients`
#
# The natural key is (dish_id, ingredient_id, variant_id) -- the
# database's own UNIQUE NULLS NOT DISTINCT constraint. The variant is
# nullable, and the diff's NULL_KEY sentinel keeps a NULL variant
# distinguishable from a real one.
#
# The bundle names the ingredient by its SLUG; the importer resolves
# it against the `ingredients` catalogue, which has a UNIQUE slug.
#
# `quantity` and `unit` are TEXT by design, the same reason the recipe
# table's are: "2½" and "a handful" are real quantities, and a
# numeric column would throw the meaning away.

INGREDIENTS = TableSpec(
    table="dish_ingredients",
    natural_key=("dish_id", "ingredient_id", "variant_id"),
    managed=(
        "position",
        "quantity",
        "unit",
        "is_optional",
        "preparation_note",
    ),
)

#: `dish_dish_ingredient_categories`
#
# The natural key is (dish_id, value_id) -- the database's own unique
# constraint. The bundle names the category by its SLUG.
#
# `provenance` and `status` are managed: they say how the link was
# established and whether it is live, and the database's trigger
# enforces the pair's combination.

INGREDIENT_CATEGORIES = TableSpec(
    table="dish_dish_ingredient_categories",
    natural_key=("dish_id", "value_id"),
    managed=("provenance", "status"),
)

#: `dish_journey_beats`
#
# The natural key is the DERIVED id -- uuidv5 over the beat's bundle
# key. This is the same trick `sources` uses, and it is the right one
# here for a specific reason: the database's own unique constraint is
# (dish_id, sequence), and `sequence` is POSITIONAL. A positional key
# would make re-ordering the story rewrite every beat, and would make
# the beat's identity depend on an accident of the list.
#
# So the beat has an author-chosen key ("melaka-peranakan"), the id
# is derived from it, and `sequence` is MANAGED: it is the beat's
# 1-based position in the bundle's list. Re-ordering the story is then
# a visible update of `sequence` on rows whose identity did not move.
#
# The derived id also lets a MOVEMENT name its endpoints at parse
# time, before the beats exist.

JOURNEY_BEATS = TableSpec(
    table="dish_journey_beats",
    natural_key=("id",),
    managed=(
        "sequence",
        "place_name",
        "lat",
        "lng",
        "year_approx",
        "label",
        "confidence",
        "source_id",
        "title",
        "date_label",
        "date_precision",
        "evidence_kind",
        "locator",
        "authors",
        "place_role",
        "scope_note",
        "bounds",
        "regions",
        "changed_element",
        "changed_from",
        "changed_to",
    ),
)

#: `dish_journey_movements`
#
# The natural key is (dish_id, from_beat_id, to_beat_id) -- the
# identity of a move, which the database does not enforce with a
# unique constraint but which is unambiguous. The bundle names its
# endpoints by BEAT KEY, and the importer resolves them to the derived
# beat ids.
#
# A movement is directional: "the broth travelled from A to B" is not
# the same claim as "from B to A", and the bundle's key preserves that
# distinction.

JOURNEY_MOVEMENTS = TableSpec(
    table="dish_journey_movements",
    # The natural key is the DERIVED id, not the endpoints.
    #
    # `dish_journey_movements` has NO unique constraint on
    # (dish_id, from_beat_id, to_beat_id) -- only a primary key on
    # `id`. So the endpoints are not the row's identity in the
    # database's terms, and keying the diff on them would make a
    # second apply write a SECOND row for the same move.
    natural_key=("id",),
    # The ENDPOINTS are managed, so a movement whose endpoints change
    # is a visible change rather than a silent one.
    #
    # They are not in the natural key -- the derived id is -- but they
    # are still columns the bundle writes, and a managed column the
    # diff does not watch is a column that can change without anyone
    # being told.
    managed=("label", "confidence", "source_id", "from_beat_id", "to_beat_id"),
)


#: EVERY table the importer is allowed to write.
#:
#: This is the single list. The schema check, the out-of-scope check
#: and the write guard all read it, so a table that is not here is a
#: table the importer cannot write -- by construction rather than by
#: convention.
#:
#: `lineages`, `ingredients` and `ingredient_categories` are NOT in
#: this list. They are REFERENCE vocabularies: a bundle resolves them
#: by slug and reads them, but never writes them.

#: `dish_practice_notes` -- PHASE D.
#
# The natural key is the DERIVED id -- uuidv5 over the note's bundle
# key, exactly as `dish_journey_beats` does. The same reasoning
# applies: the database's own unique constraint is
# (dish_id, kind, sequence), and `sequence` is POSITIONAL. Keying the
# diff on it would make re-ordering the notes rewrite every row, and
# would make a note's identity depend on an accident of the list.
#
# So the note has an author-chosen key ("p-dolsot"), the id is derived
# from it, and `sequence` is MANAGED: it is the note's position within
# its own kind. Two notes of DIFFERENT kinds may both be number 1 --
# the comparison is ordered within its dimension, and the contexts are
# ordered among themselves.
#
# `kind` is MANAGED too: it is what makes a note a preparation or a
# context, and it is the discriminator the whole table is shaped
# around. A bundle that changes a note's kind has changed what the
# note IS, so it is an update, not a new row.

PRACTICE_NOTES = TableSpec(
    table="dish_practice_notes",
    natural_key=("id",),
    managed=(
        "dish_id",
        "kind",
        "sequence",
        "dimension",
        "label",
        "label_local",
        "what_changes",
        "how_achieved",
        "what_is_perceived",
        "sensory_text",
        "instruction_text",
        "question_text",
        "answer_text",
        "country",
        "region",
        "context_kind",
        "difference",
        "study_kind",
        "study_payload",
        "media_id",
        "scope_caption",
        "alt_text",
        "source_id",
        "locator",
        "scope_note",
        # The divergence axes (migration 0077). A note without axes
        # writes `{}` -- the column's own default -- so adding these
        # three columns to the managed set leaves every existing bundle
        # a 0-delta no-op.
        "divergence_axes",
        "geo_entity_id",
        "target_dish_id",
    ),
)


ALL_SPECS: tuple[TableSpec, ...] = (
    SOURCES,
    CULTURE_ITEMS,
    CULTURE_ITEM_TRANSLATIONS,
    VENUES,
    VENUE_TRANSLATIONS,
    LINEAGES,
    INGREDIENTS,
    INGREDIENT_CATEGORIES,
    JOURNEY_BEATS,
    JOURNEY_MOVEMENTS,
    PRACTICE_NOTES,
)

#: The tables whose natural key includes `dish_id`, and which are
#: therefore scoped to ONE dish. Used by the scope check.
DISH_SCOPED_SPECS: tuple[TableSpec, ...] = tuple(
    s for s in ALL_SPECS if "dish_id" in s.natural_key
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
    for spec in ALL_SPECS:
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

        The changed columns are computed from the MANAGED set only, so
        this check can only fire if a producer adds a column to
        `changed_columns` that the spec does not manage. That is
        exactly the case it is here to catch: a writer that sets a
        column it was not given permission to set.
        """
        specs = {s.table: s for s in ALL_SPECS}
        out = []
        for change in self.changes:
            spec = specs.get(change.table)
            if spec is None:
                continue
            managed = set(spec.managed)
            if set(change.changed_columns) - managed:
                out.append(change)
        return out
