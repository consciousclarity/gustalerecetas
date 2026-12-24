"""
The bundle parser and validator.

WHAT THIS IS

A DISH DEPTH BUNDLE is a declarative YAML file carrying one dish's
whole depth record: its sources, its culture items, its venues and
their translations. `scripts/gustale-import` applies it.

This module is the FIRST half of the importer: it turns bytes into a
validated bundle, or refuses. It does NOT touch the database.

WHY THE PARSING IS THIS STRICT

Three traps, each of which produces a bundle that LOOKS fine and
applies WRONG:

1. DUPLICATE KEYS. PyYAML's `safe_load` keeps the LAST of a repeated
   key and says nothing. So a file with two `label:` lines parses
   into one label, and the first one -- the one a human wrote first --
   vanishes without a trace. So the loader here rejects a duplicate
   key outright.

2. YAML 1.1 COERCIONS. `no` becomes False, `yes` becomes True, and a
   bare `2015-01-01` becomes a `datetime`. A `year: 2015` is fine; a
   `year: no` would become False and a `date_label: 1934` would become
   a datetime object. The loader here turns OFF the implicit
   resolvers that do this, so every value arrives as the string the
   author wrote unless it is a real number.

3. THE HASH AND THE PARSE MUST SEE THE SAME BYTES. The bundle's
   sha256 is what the ledger records and what the `bundle:<sha256>`
   declaration binds. If the file were read twice -- once for the
   hash and once for the content -- a file that changed in between
   would hash one thing and apply another. So the bytes are read ONCE
   and both the hash and the parse come from that same buffer.

THE SCHEMA

The schema lives in `packages/db/src/schemas/depth-bundle.ts`, in
TypeScript, so the TypeScript side (a CI validator, a research
writer) and this side read ONE definition. This module therefore
does NOT have its own copy of the field list. What it does have is
the set of checks that a schema cannot express, because they need
the DATABASE:

  * a source's declared `id` must equal the uuidv5 of its `key`
  * every `source` referenced by a claim must be declared
  * every `locator` must be non-blank (the schema checks that too)
  * the `n` of an anatomy part must be contiguous from 1
"""

from __future__ import annotations

import datetime
import hashlib
import re
from dataclasses import dataclass, field
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import yaml

from lib.bundle_reader_text import find_reader_leaks

# The UUIDv5 namespace for SOURCE ids. It is FIXED and must never be
# regenerated: every source row's id is derived from it, so changing
# it would orphan every source row in the database.
#
# It is duplicated here from packages/db/src/schemas/depth-bundle.ts
# because the two run in different languages. `scripts/test-bundle-
# declarations.py` asserts that the two agree, so a change to one
# without the other fails CI.
SOURCE_UUID_NAMESPACE = "6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607"

# The source tiers that may CARRY a claim on their own. S6 is
# Wikipedia and S7 is unverified: both may corroborate, neither may
# stand alone.
USABLE_SOURCE_CLASSES = ("S1", "S2", "S3", "S4", "S5")

#: A source key: lower-case letters, digits and dashes.
_KEY_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")

#: A bundle key: the bundle's identity across edits.
_BUNDLE_KEY_RE = re.compile(r"^[a-z0-9][a-z0-9._-]*$")

#: A slug.
_SLUG_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")


class BundleError(ValueError):
    """A bundle that must be REFUSED. The message says why, in words."""


@dataclass(frozen=True)
class BundleSource:
    """One source the bundle declares."""

    key: str
    id: str
    source_type: str
    title: str
    url: str | None = None
    year: int | None = None
    language: str = "zh"
    citation_text: str | None = None
    source_class: str | None = None


@dataclass(frozen=True)
class BundleTranslation:
    locale: str
    label: str
    scope_note: str | None = None
    #: The venue's English gloss. Only a VENUE's translation has one
    #: -- `dish_venue_translations` carries `name_gloss` beside
    #: `name`, while a culture item's translation carries only
    #: `scope_note`. It is `None` for a culture item.
    name_gloss: str | None = None


@dataclass(frozen=True)
class BundleCultureItem:
    key: str
    kind: str
    label: str
    source: str
    locator: str
    place_label: str | None = None
    period_label: str | None = None
    scope_note: str | None = None
    evidence_kind: str | None = None
    confidence: str | None = None
    source_language: str | None = None
    attributed_to: str | None = None
    canonical_key: str | None = None
    translations: tuple[BundleTranslation, ...] = ()

    @property
    def derived_id(self) -> str | None:
        """The row's id, derived from its canonical key.

        The canonical key is the row's identity in the pilot's own
        vocabulary -- 'culture:0', 'culture:1' and so on. The id is
        uuid5 over that key, so the row that a bundle creates is the
        SAME row the pilot created: a bundle applied to an empty
        database and a bundle applied to the pilot's database end up
        with identical ids.

        A bundle with no canonical key has no derived id, and the
        database generates one.
        """
        if not self.canonical_key:
            return None
        return uuid5(SOURCE_UUID_NAMESPACE, self.canonical_key)


@dataclass(frozen=True)
class BundleVenue:
    key: str
    name: str
    place_label: str
    role: str
    source: str
    locator: str
    name_gloss: str | None = None
    years_label: str | None = None
    status: str | None = None
    confidence: str | None = None
    status_source: str | None = None
    status_checked_at: str | None = None
    status_checked_at_iso: str | None = None
    canonical_key: str | None = None
    translations: tuple[BundleTranslation, ...] = ()

    @property
    def derived_id(self) -> str | None:
        """The venue's id, derived from its canonical key.

        See BundleCultureItem.derived_id.
        """
        if not self.canonical_key:
            return None
        return uuid5(SOURCE_UUID_NAMESPACE, self.canonical_key)


#: The LINEAGE ROLE vocabulary.
#:
#: `dish_lineages.role` has NO SQL CHECK constraint -- the database
#: accepts any text. So this list, which mirrors the TypeScript
#: `dishLineageRole`, is the only enforcement, and the importer checks
#: against it here, where a mistake is a sentence about the bundle
#: rather than a row nobody can explain later.
LINEAGE_ROLES = (
    "ancestor",
    "descendant",
    "cousin",
    "regional_variant",
    "adaptation",
    "fusion",
    "diaspora_adaptation",
    "trade_route_spread",
    "colonial_spread",
    "technique_relative",
    "ingredient_relative",
    "possible_influence",
    "parallel_evolution",
    "uncertain",
)

#: The confidence vocabulary, for lineages and for the journey tables.
#:
#: The journey tables enforce it in SQL; `dish_lineages.confidence_level`
#: does not. One list, checked in one place.
CONFIDENCE_LEVELS = ("documented", "likely", "possible", "parallel")

#: PHASE D -- the kinds of practice note.
#:
#: The database's `dish_practice_notes_kind_check` constrains the same
#: seven values, so an import can never write a kind the reader path
#: cannot render.
PRACTICE_NOTE_KINDS = (
    "preparation",
    "sensory",
    "at_the_table",
    "question",
    "present_day",
    "study",
    "component_link",
)

#: PHASE D -- the comparison dimensions.
#:
#: These are not invented: they are the axes the eight reference guides
#: actually use. Dolsot is a VESSEL; Jeonju/Jinju/Tongyeong bibimbap are
#: REGIONAL STYLES; shoyu/shio/miso/tonkotsu are COOKING TECHNIQUES;
#: hidang/pesan/bungkus are ORDERING METHODS; the lentil moussaka is a
#: MODERN ADAPTATION; pídàn is a COMPONENT DISH; pepper and congee are
#: RELATED USES of the century egg.
PRACTICE_DIMENSIONS = (
    "regional_style",
    "cooking_technique",
    "vessel",
    "ordering_method",
    "modern_adaptation",
    "component_dish",
    "related_use",
)

#: PHASE D -- how far a present-day context is from the local tradition.
PRACTICE_CONTEXT_KINDS = (
    "local_tradition",
    "adoption",
    "documented_reception",
    "individual_interpretation",
)

#: PHASE D -- the optional interactive studies.
PRACTICE_STUDY_KINDS = (
    "before_after_preservation",
    "first_bite_chooser",
    "ordering_guide",
)

#: `dish_journey_beats.date_precision`
JOURNEY_DATE_PRECISIONS = (
    "exact", "circa", "range", "century", "decade", "bce", "ce", "unknown",
)

#: `dish_journey_beats.evidence_kind`
JOURNEY_EVIDENCE_KINDS = (
    "primary_record",
    "scholarly_interpretation",
    "reported_account",
    "reference_work",
    "archival_record",
    "comparison",
)

#: `dish_journey_beats.place_role`
JOURNEY_PLACE_ROLES = (
    "attestation",
    "preparation_context",
    "adaptation",
    "reception",
    "circulation",
    "regional_identity",
)

#: `dish_journey_beats.changed_element`
#:
#: This is the axis the Diffusion Map filters on: a beat that records a
#: change to the `ingredient` is a claim that the INGREDIENT travelled,
#: with a place, a date and a source -- not a claim that the dish
#: contains that ingredient.
JOURNEY_CHANGED_ELEMENTS = (
    "ingredient",
    "spice_profile",
    "cooking_method",
    "shape",
    "filling",
    "dough",
    "grain",
    "preservation_method",
    "serving_context",
    "religious_rule",
    "local_availability",
    "cooking_fat",
    "wrapper",
    "fermentation_time",
)

#: `dish_dish_ingredient_categories.provenance`
PROVENANCES = ("preparation", "description-derived", "article-derived")

#: `dish_dish_ingredient_categories.status`
CATEGORY_STATUSES = ("active", "provisional")

#: The reader-grade ceilings.
#:
#: A dish page is an encyclopedia entry, not a research record. Past
#: these counts the page stops being readable and becomes a
#: bibliography: a reader who wants to know what tom yum IS should not
#: have to scroll past thirty culture items to find out.
#:
#: The counts are checked HERE, at parse time, so the refusal happens
#: before anything is applied -- and names the number, rather than
#: letting the page ship and failing later.
#:
#: A bundle that legitimately needs more raises these deliberately, in
#: review. They are not meant to be widened silently by whoever is
#: building the next dish.
MAX_CULTURE_ITEMS = 12
MAX_VENUES = 6


@dataclass(frozen=True)
class BundleLineage:
    """The dish's relation to a shared food lineage.

    The lineage is named by its SLUG. The importer resolves it against
    the `lineages` vocabulary and refuses the bundle if the slug is not
    there -- creating a shared vocabulary row is a global editorial act
    and does not belong inside one dish's bundle.
    """

    key: str
    lineage: str
    role: str
    confidence_level: str | None = None
    changed_elements: tuple[str, ...] = ()
    explanation: str | None = None
    sort_order: int | None = None


@dataclass(frozen=True)
class BundleIngredient:
    """The dish and one ingredient from the catalogue.

    The ingredient is named by its SLUG, for the same reason a lineage
    is: the slug is the vocabulary's identity.
    """

    key: str
    ingredient: str
    position: int | None = None
    quantity: str | None = None
    unit: str | None = None
    is_optional: bool | None = None
    preparation_note: str | None = None


@dataclass(frozen=True)
class BundleIngredientCategory:
    """The dish and one leaf ingredient category."""

    key: str
    category: str
    provenance: str | None = None
    status: str | None = None


@dataclass(frozen=True)
class BundleJourneyBeat:
    """One attested moment in the dish's story.

    The row's id is DERIVED from `key`, the same way a source's id is
    derived from its source key. That is what makes the beat's
    identity stable while its POSITION (the sequence) is data: the
    database's own unique constraint is (dish_id, sequence), and
    `sequence` is positional, so keying on it would make re-ordering
    the story rewrite every beat.
    """

    key: str
    place_name: str
    label: str
    confidence: str
    source: str
    locator: str
    lat: float | None = None
    lng: float | None = None
    year_approx: int | None = None
    title: str | None = None
    authors: str | None = None
    date_precision: str | None = None
    date_label: str | None = None
    evidence_kind: str | None = None
    place_role: str | None = None
    scope_note: str | None = None
    changed_element: str | None = None
    changed_from: str | None = None
    changed_to: str | None = None
    bounds: tuple[float, ...] = ()
    regions: tuple[str, ...] = ()

    def derived_id(self, dish_slug: str) -> str:
        """The row's id, derived from the beat's key.

        The derivation includes the dish slug, so two dishes may
        carry beats with the same key without colliding -- and the
        beat's id is the same on every machine, which is what makes
        a second apply a no-op rather than a duplicate.

        The dish slug is a PARAMETER rather than a field because the
        beat does not know its dish: the bundle does, and the bundle
        is what resolves the beat.
        """
        return uuid5(
            SOURCE_UUID_NAMESPACE, f"journey-beat:{dish_slug}:{self.key}"
        )


@dataclass(frozen=True)
class BundleJourneyMovement:
    """The move from one beat to the next.

    The endpoints are named by BEAT KEY, not by beat id, so a movement
    can be written in the same file as the beats it joins.
    """

    key: str
    from_beat: str
    to_beat: str
    label: str
    confidence: str
    source: str
    source_language: str | None = None

    def derived_id(self, dish_slug: str) -> str:
        """The row's id, derived from the movement's key.

        `dish_journey_movements` has NO unique constraint on
        (dish_id, from_beat_id, to_beat_id) -- only a primary key on
        `id`. So the row's identity cannot be the database's: it has
        to be the movement's KEY, derived the same way a beat's is.

        Without this, the insert's conflict clause names a
        constraint that does not exist and the apply fails; and
        without a stable id, a second apply would write a SECOND row
        for the same move, because the diff -- which keys on
        (dish_id, from_beat_id, to_beat_id) -- would see no difference
        in the endpoints and no row to update.

        The derivation includes the dish slug, so two dishes may
        carry movements with the same key without colliding.
        """
        return uuid5(
            SOURCE_UUID_NAMESPACE, f"journey-movement:{dish_slug}:{self.key}"
        )


@dataclass(frozen=True)
class BundlePracticeNote:
    """PHASE D -- one note about how the dish is prepared, eaten or read.

    ONE KIND, MANY SHAPES.

    The content is heterogeneous but has one shape: a named thing, what
    it changes, how the cook achieves it, what the diner perceives, and
    where it is evidenced. That is true of a regional style, of a
    vessel, of an ordering method and of a present-day context alike --
    so it is one note type with a `kind` discriminator, the same
    pattern `BundleJourneyBeat` uses for the journey's vocabularies.

    THE COMPARISON'S HONESTY RULE.

    A `preparation` note MUST name the dimension it differs on and MUST
    say what changes. The blueprint's rule is that "a comparison earns
    its place if at least two documented examples differ on a named
    dimension" -- and a note that names no dimension cannot be compared
    with anything, and a note that does not say what changes says
    nothing at all. Both are refused here, at AUTHORING time, so the
    reader is never handed a comparison that compares nothing.
    """

    key: str
    kind: str
    label: str
    sequence: int = 1
    dimension: str | None = None
    label_local: str | None = None
    what_changes: str | None = None
    how_achieved: str | None = None
    what_is_perceived: str | None = None
    sensory_text: str | None = None
    instruction_text: str | None = None
    question_text: str | None = None
    answer_text: str | None = None
    country: str | None = None
    region: str | None = None
    context_kind: str | None = None
    difference: str | None = None
    study_kind: str | None = None
    study_payload: dict[str, Any] = field(default_factory=dict)
    media_key: str | None = None
    scope_caption: str | None = None
    alt_text: str | None = None
    source: str | None = None
    locator: str | None = None
    scope_note: str | None = None
    #: THE DIVERGENCE AXES (migration 0077) -- what this form changes.
    #: Only a `preparation` note on the `regional_style` dimension is
    #: read as a form by the page, so the parser refuses axes anywhere
    #: else: they would be written and never shown.
    #: None means the bundle does not mention them, and the importer then
    #: leaves the row's own axes alone. `{}` is a statement: not a form.
    divergence_axes: dict[str, Any] | None = None
    #: The place this form belongs to, as a `geo_entities.id`.
    geo_entity_id: str | None = None
    #: The dish this form is also, as a `dishes.id`.
    target_dish_id: str | None = None
    #: The row's CANONICAL key, when the note means a row that already
    #: exists under an id this bundle could not otherwise derive.
    #:
    #: The default derivation includes the DISH SLUG, so a dish whose slug
    #: was retired cannot reproduce its own rows: the ids change, the diff
    #: plans deletes, and the importer refuses deletes. A note may therefore
    #: name the key the row was created under -- `practice-note:<slug>:<key>`
    #: -- and the id is derived from THAT, exactly as a culture item's or a
    #: venue's id is derived from its canonical key.
    canonical_key: str | None = None

    def derived_id(self, dish_slug: str) -> str:
        """The row's id, derived from the note's key.

        The derivation includes the dish slug, so two dishes may carry
        notes with the same key without colliding -- and the note's id
        is the same on every machine, which is what makes a second
        apply a no-op rather than a duplicate.

        The slug is a PARAMETER rather than a field because the note
        does not know its dish: the bundle does, and the bundle is what
        resolves the note.

        A note that carries a `canonical_key` derives its id from THAT
        instead, so a bundle can reproduce a row whose id was derived
        under a slug this dish no longer has.
        """
        if self.canonical_key:
            return uuid5(SOURCE_UUID_NAMESPACE, self.canonical_key)
        return uuid5(
            SOURCE_UUID_NAMESPACE, f"practice-note:{dish_slug}:{self.key}"
        )


@dataclass(frozen=True)
class DepthBundle:
    """A validated bundle."""

    bundle_key: str
    dish_slug: str
    dish_name: str | None
    sources: tuple[BundleSource, ...]
    culture_items: tuple[BundleCultureItem, ...]
    venues: tuple[BundleVenue, ...]
    lineages: tuple[BundleLineage, ...]
    ingredients: tuple[BundleIngredient, ...]
    ingredient_categories: tuple[BundleIngredientCategory, ...]
    journey_beats: tuple[BundleJourneyBeat, ...]
    journey_movements: tuple[BundleJourneyMovement, ...]
    practice_notes: tuple[BundlePracticeNote, ...]
    sha256: str
    path: str

    def source_by_key(self, key: str) -> BundleSource | None:
        for s in self.sources:
            if s.key == key:
                return s
        return None

    def beat_by_key(self, key: str) -> BundleJourneyBeat | None:
        for b in self.journey_beats:
            if b.key == key:
                return b
        return None

    def beat_id(self, key: str) -> str:
        """The DERIVED id of the beat with this key.

        The derivation needs the dish, so it cannot live on the beat
        itself -- the beat does not know which dish it belongs to.
        Here the bundle knows both, and the id is a function of the
        bundle's own inputs.
        """
        beat = self.beat_by_key(key)
        if beat is None:
            raise BundleError(
                f"the journey beat {key!r} is not declared by this bundle."
            )
        return beat.derived_id(self.dish_slug)

    def movement_by_key(self, key: str) -> BundleJourneyMovement | None:
        """The movement with this key, if the bundle declares one."""
        for m in self.journey_movements:
            if m.key == key:
                return m
        return None

    def movement_id(self, key: str) -> str:
        """The DERIVED id of the movement with this key.

        The derivation needs the dish, so it cannot live on the
        movement itself -- the movement does not know which dish it
        belongs to. Here the bundle knows both, and the id is a
        function of the bundle's own inputs.
        """
        movement = self.movement_by_key(key)
        if movement is None:
            raise BundleError(
                f"the journey movement {key!r} is not declared by this bundle."
            )
        return movement.derived_id(self.dish_slug)


def _construct_mapping_strict(loader: Any, node: Any) -> dict[str, Any]:
    """Construct a YAML mapping, REFUSING a duplicate key.

    PyYAML's default constructor keeps the LAST of a repeated key and
    says nothing. That is the trap: two `label:` lines, the first one
    gone, and a bundle that applies the wrong text without any error.

    So the keys are read off the node FIRST -- where a repeated key is
    still visible -- and the mapping is only built once they are known
    to be distinct.
    """
    seen: set[str] = set()
    for key_node, _value_node in node.value:
        key = loader.construct_object(key_node, deep=True)
        if not isinstance(key, str):
            # A non-string key is not something this format uses; it is
            # reported by the schema's own checks.
            continue
        if key in seen:
            raise BundleError(
                f"the key {key!r} appears more than once. A repeated key "
                f"silently keeps only the last value, so this bundle would "
                f"apply something other than what it looks like."
            )
        seen.add(key)
    mapping = yaml.SafeLoader.construct_mapping(loader, node, deep=True)
    return {str(k): v for k, v in mapping.items()}


def _load_yaml(raw: bytes) -> Any:
    """Parse YAML bytes with the traps closed."""

    class _StrictLoader(yaml.SafeLoader):
        """A SafeLoader that refuses duplicate keys."""

    _StrictLoader.add_constructor(
        yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG,  # type: ignore[arg-type]
        _construct_mapping_strict,
    )

    # THE YAML 1.1 COERCIONS, AND WHAT ACTUALLY HAPPENS HERE.
    #
    # YAML 1.1 would turn `no` into False, `yes` into True and a bare
    # date into a `datetime`. PyYAML 6 implements the YAML 1.2 CORE
    # schema, so it does NONE of that: `no` stays the string "no",
    # `yes` stays "yes", and `2015-01-01` stays a string. Only
    # `true`/`false`/`null` and the numeric forms resolve.
    #
    # That is a property of THIS PyYAML, not of the YAML format, and a
    # different PyYAML on another machine could behave differently. So
    # the timestamp resolver is removed anyway: it costs nothing, and
    # it means a bundle means the same thing whatever YAML library
    # reads it. The bool resolver is left alone, because PyYAML 6
    # already resolves only `true`/`false`, and `no`/`yes`/`on`/`off`
    # are legitimate label text in a bundle ("the answer is no").
    for first_char, resolvers in list(yaml.resolver.Resolver.yaml_implicit_resolvers.items()):
        kept = [
            (tag, regexp)
            for tag, regexp in resolvers
            if tag != "tag:yaml.org,2002:timestamp"
        ]
        yaml.resolver.Resolver.yaml_implicit_resolvers[first_char] = kept

    text = raw.decode("utf-8")
    try:
        return yaml.load(text, Loader=_StrictLoader)
    except BundleError:
        raise
    except yaml.YAMLError as exc:
        raise BundleError(f"the bundle is not valid YAML: {exc}") from exc


def uuid5(namespace: str, name: str) -> str:
    """The uuidv5 of `name` in `namespace`.

    RFC 4122 v5 is `sha1(namespace_bytes || name_bytes)` with the
    version and variant bits set. There is NO separator byte: the
    `0x00` separator belongs to v3, and adding one produces a
    different -- but still well-formed -- uuid, which would be
    silently wrong.
    """
    import uuid

    return str(uuid.uuid5(uuid.UUID(namespace), name))


def _require(mapping: dict[str, Any], key: str, where: str) -> Any:
    if key not in mapping:
        raise BundleError(f"{where} is missing {key!r}.")
    return mapping[key]


def _text(value: Any, where: str, *, field_name: str) -> str:
    if not isinstance(value, str):
        raise BundleError(f"{where} {field_name!r} must be a string.")
    return value


def _optional_text(value: Any, where: str, *, field_name: str) -> str | None:
    if value is None:
        return None
    return _text(value, where, field_name=field_name)


def _optional_uuid(value: Any, where: str, *, field_name: str) -> str | None:
    """A UUID, or None.

    `geo_entity_id` and `target_dish_id` are `uuid` columns, so a value
    that is not a UUID would fail at apply time, inside the transaction,
    where the same mistake looks like a database failure. It is refused
    HERE, with a sentence about the bundle.
    """
    if value is None:
        return None
    text = _text(value, where, field_name=field_name)
    import uuid as _uuid

    try:
        _uuid.UUID(text)
    except (ValueError, AttributeError, TypeError) as exc:
        raise BundleError(
            f"{where} {field_name!r} is {text!r}, which is not a UUID. It is "
            f"written into a `uuid` column, so it must look like "
            f"4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44."
        ) from exc
    return text


def _optional_canonical_key(value: Any, where: str) -> str | None:
    """A practice note's canonical key, or None.

    The shape is `practice-note:<dish-slug>:<note-key>` -- the string the
    row's id was derived from when it was created. Anything else would
    derive an id no row can have, so the shape is checked HERE rather
    than silently producing a note that matches nothing.
    """
    if value is None:
        return None
    text = _text(value, where, field_name="canonical_key")
    if not re.fullmatch(r"practice-note:[a-z0-9-]+:[a-z0-9-]+", text):
        raise BundleError(
            f"{where} 'canonical_key' is {text!r}. It must read "
            f"'practice-note:<dish-slug>:<note-key>', the string the row's id "
            f"was derived from, e.g. "
            f"'practice-note:ramen-japanese:p-ramen-sapporo-miso-and-tonkotsu'."
        )
    return text


#: The DIVERGENCE AXES keys (migration 0077).
#:
#: The database column is `dish_practice_notes.divergence_axes` (jsonb,
#: NOT NULL, default `{}`) and the reader selects a form ONLY when the
#: axes are not empty, so a key outside this list would be written and
#: never read. The list mirrors `DishDivergenceAxes` in
#: apps/web/src/types/dish.ts and `divergenceAxesSchema` in
#: packages/db/src/schemas/depth-bundle.ts.
DIVERGENCE_AXIS_KEYS = (
    "geographic_granularity",
    "cooking_method",
    "structure_assembly",
    "base_thickener",
    "fat_sweetener_acid",
    "protein_grain_nut",
    "orthographic_variants",
)


def _divergence_axes(value: Any, where: str) -> dict[str, Any] | None:
    """The note's divergence axes, as a mapping the database can store.

    None is kept as None: a bundle that says nothing about the axes must
    not clear the ones a migration wrote. An explicit `{}` clears them.
    """
    if value is None:
        return None
    if not isinstance(value, dict):
        raise BundleError(f"{where} 'divergence_axes' must be a mapping.")
    unknown = sorted(set(value) - set(DIVERGENCE_AXIS_KEYS))
    if unknown:
        raise BundleError(
            f"{where} 'divergence_axes' has unknown key(s) "
            f"{', '.join(repr(k) for k in unknown)}. The reader reads only "
            f"{', '.join(DIVERGENCE_AXIS_KEYS)}, so an unknown key would be "
            f"written and never shown."
        )
    out: dict[str, Any] = {}
    for key, item in value.items():
        if key == "orthographic_variants":
            if not isinstance(item, list) or not all(
                isinstance(x, str) and x.strip() for x in item
            ):
                raise BundleError(
                    f"{where} 'divergence_axes.orthographic_variants' must be "
                    f"a list of non-blank strings."
                )
            out[key] = list(item)
            continue
        if not isinstance(item, str) or not item.strip():
            raise BundleError(
                f"{where} 'divergence_axes.{key}' must be a non-blank string."
            )
        out[key] = item
    return out


def _iso_or_none(value: Any, where: str) -> str | None:
    """An ISO-8601 timestamp, or None.

    The database column is a `timestamptz`, so the value has to be a
    shape Postgres accepts. A bundle that carries a malformed
    timestamp is refused HERE, with a sentence about the bundle,
    instead of at apply time where the same mistake looks like a
    database failure.
    """
    if value is None:
        return None
    text = _text(value, where, field_name="status_checked_at")
    candidate = text.strip().replace("Z", "+00:00")
    try:
        datetime.datetime.fromisoformat(candidate)
    except ValueError as exc:
        raise BundleError(
            f"{where} 'status_checked_at' is {text!r}, which is not an "
            f"ISO-8601 timestamp. It is written into a `timestamptz` "
            f"column, so it must look like 2024-01-31T09:00:00+00:00."
        ) from exc
    return text


def _non_empty(value: Any, where: str, *, field_name: str) -> str:
    text = _text(value, where, field_name=field_name)
    if not text.strip():
        raise BundleError(f"{where} {field_name!r} may not be blank.")
    return text


def _reject_unknown(mapping: dict[str, Any], allowed: set[str], where: str) -> None:
    """Refuse a key the schema does not define.

    A typo must be a refusal. An ignored key is a bundle that applies
    cleanly and writes something other than what it says.
    """
    unknown = sorted(set(mapping) - allowed)
    if unknown:
        raise BundleError(
            f"{where} has unknown key(s) {', '.join(repr(k) for k in unknown)}. "
            f"A bundle may only carry the keys it declares."
        )


def _parse_translations(
    raw: Any, where: str, *, label_field: str
) -> tuple[BundleTranslation, ...]:
    if raw is None:
        return ()
    if not isinstance(raw, list):
        raise BundleError(f"{where} 'translations' must be a list.")
    out: list[BundleTranslation] = []
    seen: set[str] = set()
    for i, item in enumerate(raw):
        w = f"{where} translations[{i}]"
        if not isinstance(item, dict):
            raise BundleError(f"{w} must be a mapping.")
        _reject_unknown(item, {"locale", label_field, "scope_note", "name_gloss"}, w)
        locale = _non_empty(_require(item, "locale", w), w, field_name="locale")
        if locale in seen:
            raise BundleError(
                f"{w} has locale {locale!r} twice. The locale is part of the "
                f"row's natural key, so two of them have no identity."
            )
        seen.add(locale)
        label = _non_empty(_require(item, label_field, w), w, field_name=label_field)
        out.append(
            BundleTranslation(
                locale=locale,
                label=label,
                scope_note=_optional_text(item.get("scope_note"), w, field_name="scope_note"),
                name_gloss=_optional_text(item.get("name_gloss"), w, field_name="name_gloss"),
            )
        )
    return tuple(out)


#: `dish_culture_items.kind` -- the CLOSED vocabulary the DATABASE
#: enforces with a CHECK constraint. A bundle may not add to it.
CULTURE_ITEM_KINDS: tuple[str, ...] = (
    "occasion", "serving", "eating", "making", "meaning", "naming",
    "community_account",
)

#: `dish_venues.role` -- the CLOSED vocabulary the DATABASE enforces.
VENUE_ROLES: tuple[str, ...] = (
    "credited_with", "early_recorded", "long_standing",
)

#: `dish_lineages.role` -- the vocabulary the CORPUS uses.
#: The column has NO CHECK constraint, so the database would accept
#: any text. The platform also RECOGNISES five wider values
#: (`diaspora_adaptation`, `trade_route_spread`, `colonial_spread`,
#: `ingredient_relative`, `possible_influence`), but those live in the
#: SEED vocabulary, where they describe a lineage's spread rather
#: than a dish's relation to it -- and no corpus row uses them.
#: A bundle's `role` says how the dish relates to the lineage, so it
#: is held to the nine the corpus actually contains.
LINEAGE_ROLES: tuple[str, ...] = (
    "ancestor", "descendant", "cousin", "regional_variant", "adaptation",
    "fusion", "technique_relative", "parallel_evolution", "uncertain",
)


def _enum(value: Any, where: str, *, field_name: str, allowed: tuple[str, ...]) -> str:
    """A value from a closed vocabulary.

    These vocabularies have NO SQL CHECK constraint -- the database
    accepts any text. So the importer is the only place a mistake is
    caught, and it is caught here, where the message can name the
    field and list the values that would have worked.
    """
    text = _non_empty(value, where, field_name=field_name)
    if text not in allowed:
        raise BundleError(
            f"{where} {field_name!r} is {text!r}, which is not one of: "
            f"{', '.join(repr(a) for a in allowed)}."
        )
    return text


def _optional_enum(
    value: Any, where: str, *, field_name: str, allowed: tuple[str, ...]
) -> str | None:
    if value is None:
        return None
    return _enum(value, where, field_name=field_name, allowed=allowed)


def _int(value: Any, where: str, *, field_name: str) -> int:
    """A whole number.

    `bool` is a subclass of `int` in Python, so `isinstance(True, int)`
    is True. A YAML `true` in an integer field would therefore sail
    through and become the number 1 -- so booleans are refused
    explicitly.
    """
    if isinstance(value, bool) or not isinstance(value, int):
        raise BundleError(f"{where} {field_name!r} must be a whole number.")
    return value


def _optional_int(value: Any, where: str, *, field_name: str) -> int | None:
    if value is None:
        return None
    return _int(value, where, field_name=field_name)


def _number(value: Any, where: str, *, field_name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise BundleError(f"{where} {field_name!r} must be a number.")
    return float(value)


def _optional_number(value: Any, where: str, *, field_name: str) -> float | None:
    if value is None:
        return None
    return _number(value, where, field_name=field_name)


def _bool(value: Any, where: str, *, field_name: str) -> bool:
    if not isinstance(value, bool):
        raise BundleError(f"{where} {field_name!r} must be true or false.")
    return value


def _optional_bool(value: Any, where: str, *, field_name: str) -> bool | None:
    if value is None:
        return None
    return _bool(value, where, field_name=field_name)


def _string_list(value: Any, where: str, *, field_name: str) -> tuple[str, ...]:
    """A list of short strings.

    It becomes a JSONB array in the database, so the shape matters:
    a list of strings, not a list of anything.
    """
    if value is None:
        return ()
    if not isinstance(value, list):
        raise BundleError(f"{where} {field_name!r} must be a list.")
    out: list[str] = []
    for i, item in enumerate(value):
        w = f"{where} {field_name!r}[{i}]"
        out.append(_non_empty(item, w, field_name=field_name))
    return tuple(out)


def _number_list(value: Any, where: str, *, field_name: str) -> tuple[float, ...]:
    """A list of numbers -- the bounding box."""
    if value is None:
        return ()
    if not isinstance(value, list):
        raise BundleError(f"{where} {field_name!r} must be a list.")
    out: list[float] = []
    for i, item in enumerate(value):
        w = f"{where} {field_name!r}[{i}]"
        out.append(_number(item, w, field_name=field_name))
    return tuple(out)


def _parse_lineages(raw: Any) -> tuple[BundleLineage, ...]:
    if raw is None:
        return ()
    if not isinstance(raw, list):
        raise BundleError("'lineages' must be a list.")
    out: list[BundleLineage] = []
    seen: set[str] = set()
    for i, item in enumerate(raw):
        w = f"lineage link {i}"
        if not isinstance(item, dict):
            raise BundleError(f"{w} must be a mapping.")
        _reject_unknown(
            item,
            {"key", "lineage", "role", "confidence_level", "changed_elements",
             "explanation", "sort_order"},
            w,
        )
        key = _non_empty(_require(item, "key", w), w, field_name="key")
        if not _KEY_RE.match(key):
            raise BundleError(f"{w} has the key {key!r}, which is not usable.")
        if key in seen:
            raise BundleError(f"two lineage links have the key {key!r}.")
        seen.add(key)

        lineage = _non_empty(_require(item, "lineage", w), w, field_name="lineage")
        if not _KEY_RE.match(lineage):
            raise BundleError(
                f"{w} has the lineage {lineage!r}, which is not a usable slug."
            )

        out.append(
            BundleLineage(
                key=key,
                lineage=lineage,
                role=_enum(
                    _require(item, "role", w), w, field_name="role",
                    allowed=LINEAGE_ROLES,
                ),
                confidence_level=_optional_enum(
                    item.get("confidence_level"), w, field_name="confidence_level",
                    allowed=CONFIDENCE_LEVELS,
                ),
                changed_elements=_string_list(
                    item.get("changed_elements"), w, field_name="changed_elements"
                ),
                explanation=_optional_text(
                    item.get("explanation"), w, field_name="explanation"
                ),
                sort_order=_optional_int(item.get("sort_order"), w, field_name="sort_order"),
            )
        )
    return tuple(out)


def _parse_ingredients(raw: Any) -> tuple[BundleIngredient, ...]:
    if raw is None:
        return ()
    if not isinstance(raw, list):
        raise BundleError("'ingredients' must be a list.")
    out: list[BundleIngredient] = []
    seen: set[str] = set()
    for i, item in enumerate(raw):
        w = f"ingredient link {i}"
        if not isinstance(item, dict):
            raise BundleError(f"{w} must be a mapping.")
        _reject_unknown(
            item,
            {"key", "ingredient", "position", "quantity", "unit", "is_optional",
             "preparation_note"},
            w,
        )
        key = _non_empty(_require(item, "key", w), w, field_name="key")
        if not _KEY_RE.match(key):
            raise BundleError(f"{w} has the key {key!r}, which is not usable.")
        if key in seen:
            raise BundleError(f"two ingredient links have the key {key!r}.")
        seen.add(key)

        ingredient = _non_empty(_require(item, "ingredient", w), w, field_name="ingredient")
        if not _KEY_RE.match(ingredient):
            raise BundleError(
                f"{w} has the ingredient {ingredient!r}, which is not a usable slug."
            )

        out.append(
            BundleIngredient(
                key=key,
                ingredient=ingredient,
                position=_optional_int(item.get("position"), w, field_name="position"),
                quantity=_optional_text(item.get("quantity"), w, field_name="quantity"),
                unit=_optional_text(item.get("unit"), w, field_name="unit"),
                is_optional=_optional_bool(item.get("is_optional"), w, field_name="is_optional"),
                preparation_note=_optional_text(
                    item.get("preparation_note"), w, field_name="preparation_note"
                ),
            )
        )
    return tuple(out)


def _parse_ingredient_categories(raw: Any) -> tuple[BundleIngredientCategory, ...]:
    if raw is None:
        return ()
    if not isinstance(raw, list):
        raise BundleError("'ingredient_categories' must be a list.")
    out: list[BundleIngredientCategory] = []
    seen: set[str] = set()
    for i, item in enumerate(raw):
        w = f"ingredient category link {i}"
        if not isinstance(item, dict):
            raise BundleError(f"{w} must be a mapping.")
        _reject_unknown(item, {"key", "category", "provenance", "status"}, w)
        key = _non_empty(_require(item, "key", w), w, field_name="key")
        if not _KEY_RE.match(key):
            raise BundleError(f"{w} has the key {key!r}, which is not usable.")
        if key in seen:
            raise BundleError(f"two ingredient category links have the key {key!r}.")
        seen.add(key)

        category = _non_empty(_require(item, "category", w), w, field_name="category")
        if not _KEY_RE.match(category):
            raise BundleError(
                f"{w} has the category {category!r}, which is not a usable slug."
            )

        provenance = _optional_enum(
            item.get("provenance"), w, field_name="provenance",
            allowed=PROVENANCES,
        )
        status = _optional_enum(
            item.get("status"), w, field_name="status",
            allowed=CATEGORY_STATUSES,
        )

        # The database enforces this pairing with a BEFORE INSERT OR
        # UPDATE trigger: `article-derived` requires `provisional`. The
        # rule is checked HERE as well, because a trigger error at
        # apply time reads like a database defect and names no field
        # of the bundle -- whereas this message names the link and
        # the field.
        if provenance == "article-derived" and status != "provisional":
            raise BundleError(
                f"{w} has the provenance 'article-derived', which requires "
                f"the status 'provisional' -- the database enforces that "
                f"pairing, and a bundle that breaks it would be refused at "
                f"apply time. It carries the status {status!r}."
            )

        out.append(
            BundleIngredientCategory(
                key=key,
                category=category,
                provenance=provenance,
                status=status,
            )
        )
    return tuple(out)


def _parse_journey_beats(raw: Any) -> tuple[BundleJourneyBeat, ...]:
    if raw is None:
        return ()
    if not isinstance(raw, list):
        raise BundleError("'journey_beats' must be a list.")
    out: list[BundleJourneyBeat] = []
    seen: set[str] = set()
    for i, item in enumerate(raw):
        w = f"journey beat {i}"
        if not isinstance(item, dict):
            raise BundleError(f"{w} must be a mapping.")
        _reject_unknown(
            item,
            # `dish_journey_beats` has no `source_language` column: its
            # columns are the coordinates, the dates, the text of the
            # claim, its evidence and its place role. So a bundle may
            # not carry one: it would look like evidence and be
            # dropped on the floor, which is worse than refusing it.
            #
            # The SOURCE carries the language instead -- a source says
            # what language it is in, and a beat says which source it
            # cites.
            {"key", "place_name", "lat", "lng", "year_approx", "label", "title",
             "confidence", "source", "locator", "authors",
             "date_precision", "date_label", "evidence_kind", "place_role",
             "scope_note", "changed_element", "changed_from", "changed_to",
             "bounds", "regions"},
            w,
        )
        key = _non_empty(_require(item, "key", w), w, field_name="key")
        if not _KEY_RE.match(key):
            raise BundleError(f"{w} has the key {key!r}, which is not usable.")
        if key in seen:
            raise BundleError(f"two journey beats have the key {key!r}.")
        seen.add(key)

        # The database's CHECK is on the PAIR: both coordinates or
        # neither. A beat with only a latitude cannot be drawn, and
        # the database would happily take it.
        lat = _optional_number(item.get("lat"), w, field_name="lat")
        lng = _optional_number(item.get("lng"), w, field_name="lng")
        if (lat is None) != (lng is None):
            raise BundleError(
                f"{w} carries {'lat' if lat is not None else 'lng'} but not both. "
                f"A journey beat must have both coordinates or neither, because "
                f"a single coordinate cannot be placed on a map."
            )

        # The same rule for the changed pair.
        changed_from = _optional_text(item.get("changed_from"), w, field_name="changed_from")
        changed_to = _optional_text(item.get("changed_to"), w, field_name="changed_to")
        if (changed_from is None) != (changed_to is None):
            raise BundleError(
                f"{w} sets changed_from without changed_to, or the other way "
                f"round. The database requires both or neither."
            )

        out.append(
            BundleJourneyBeat(
                key=key,
                place_name=_non_empty(
                    _require(item, "place_name", w), w, field_name="place_name"
                ),
                label=_non_empty(_require(item, "label", w), w, field_name="label"),
                confidence=_enum(
                    _require(item, "confidence", w), w, field_name="confidence",
                    allowed=CONFIDENCE_LEVELS,
                ),
                source=_non_empty(_require(item, "source", w), w, field_name="source"),
                locator=_non_empty(_require(item, "locator", w), w, field_name="locator"),
                lat=lat,
                lng=lng,
                year_approx=_optional_int(item.get("year_approx"), w, field_name="year_approx"),
                title=_optional_text(item.get("title"), w, field_name="title"),
                authors=_optional_text(item.get("authors"), w, field_name="authors"),
                date_precision=_optional_enum(
                    item.get("date_precision"), w, field_name="date_precision",
                    allowed=JOURNEY_DATE_PRECISIONS,
                ),
                date_label=_optional_text(item.get("date_label"), w, field_name="date_label"),
                evidence_kind=_optional_enum(
                    item.get("evidence_kind"), w, field_name="evidence_kind",
                    allowed=JOURNEY_EVIDENCE_KINDS,
                ),
                place_role=_optional_enum(
                    item.get("place_role"), w, field_name="place_role",
                    allowed=JOURNEY_PLACE_ROLES,
                ),
                scope_note=_optional_text(item.get("scope_note"), w, field_name="scope_note"),
                changed_element=_optional_enum(
                    item.get("changed_element"), w, field_name="changed_element",
                    allowed=JOURNEY_CHANGED_ELEMENTS,
                ),
                changed_from=changed_from,
                changed_to=changed_to,
                bounds=_number_list(item.get("bounds"), w, field_name="bounds"),
                regions=_string_list(item.get("regions"), w, field_name="regions"),
            )
        )
    return tuple(out)


def _parse_journey_movements(raw: Any) -> tuple[BundleJourneyMovement, ...]:
    if raw is None:
        return ()
    if not isinstance(raw, list):
        raise BundleError("'journey_movements' must be a list.")
    out: list[BundleJourneyMovement] = []
    seen: set[str] = set()
    pairs: set[tuple[str, str]] = set()
    for i, item in enumerate(raw):
        w = f"journey movement {i}"
        if not isinstance(item, dict):
            raise BundleError(f"{w} must be a mapping.")
        _reject_unknown(
            item,
            # `dish_journey_movements` has no `source_language` column,
            # and no `locator` either -- its columns are `id`,
            # `dish_id`, the two endpoints, `label`, `confidence` and
            # `source_id`. So a bundle may not carry a `locator` for a
            # movement: it would look like evidence and be dropped on
            # the floor, which is worse than refusing it.
            #
            # The SOURCE carries the locator instead: a movement cites
            # a source, and the source says where the claim is.
            {"key", "from", "to", "label", "confidence", "source"},
            w,
        )
        key = _non_empty(_require(item, "key", w), w, field_name="key")
        if not _KEY_RE.match(key):
            raise BundleError(f"{w} has the key {key!r}, which is not usable.")
        if key in seen:
            raise BundleError(f"two journey movements have the key {key!r}.")
        seen.add(key)

        from_beat = _non_empty(_require(item, "from", w), w, field_name="from")
        to_beat = _non_empty(_require(item, "to", w), w, field_name="to")
        if from_beat == to_beat:
            raise BundleError(
                f"{w} goes from {from_beat!r} to {to_beat!r}. A movement is a "
                f"move between two different beats; the database refuses "
                f"from_beat_id = to_beat_id."
            )
        pair = (from_beat, to_beat)
        if pair in pairs:
            raise BundleError(
                f"{w} has the same from/to pair as another movement. The pair "
                f"is part of the row's natural key, so two of them have no "
                f"identity."
            )
        pairs.add(pair)

        out.append(
            BundleJourneyMovement(
                key=key,
                from_beat=from_beat,
                to_beat=to_beat,
                label=_non_empty(_require(item, "label", w), w, field_name="label"),
                confidence=_enum(
                    _require(item, "confidence", w), w, field_name="confidence",
                    allowed=CONFIDENCE_LEVELS,
                ),
                source=_non_empty(_require(item, "source", w), w, field_name="source"),
            )
        )
    return tuple(out)


def _parse_practice_notes(raw: Any) -> tuple[BundlePracticeNote, ...]:
    """PHASE D -- the bundle's practice notes.

    The section is OPTIONAL and defaults to empty. That is what keeps
    every existing bundle 0-delta idempotent: a bundle that declares no
    practice note produces no diff for the table, because the diff is
    computed from the bundle's own keys.
    """
    if raw is None:
        return ()
    if not isinstance(raw, list):
        raise BundleError("'practice_notes' must be a list.")
    out: list[BundlePracticeNote] = []
    seen: set[str] = set()
    places: set[tuple[str, int]] = set()
    for i, item in enumerate(raw):
        w = f"practice note {i}"
        if not isinstance(item, dict):
            raise BundleError(f"{w} must be a mapping.")
        _reject_unknown(
            item,
            {
                "key", "kind", "sequence", "dimension", "label", "label_local",
                "what_changes", "how_achieved", "what_is_perceived",
                "sensory_text", "instruction_text", "question_text",
                "answer_text", "country", "region", "context_kind",
                "difference", "study_kind", "study_payload", "media_key",
                "scope_caption", "alt_text", "source", "locator", "scope_note",
                "divergence_axes", "geo_entity_id", "target_dish_id",
                "canonical_key",
            },
            w,
        )
        key = _non_empty(_require(item, "key", w), w, field_name="key")
        if not _KEY_RE.match(key):
            raise BundleError(f"{w} has the key {key!r}, which is not usable.")
        if key in seen:
            raise BundleError(f"two practice notes have the key {key!r}.")
        seen.add(key)

        kind = _enum(
            _require(item, "kind", w), w, field_name="kind",
            allowed=PRACTICE_NOTE_KINDS,
        )
        label = _non_empty(_require(item, "label", w), w, field_name="label")

        sequence = 1
        if "sequence" in item and item["sequence"] is not None:
            sequence = _int(item["sequence"], w, field_name="sequence")
            if sequence < 1:
                raise BundleError(
                    f"{w} has the sequence {sequence}. A note's place in the "
                    f"order is a position, and positions start at 1."
                )

        dimension = _optional_enum(
            item.get("dimension"), w, field_name="dimension",
            allowed=PRACTICE_DIMENSIONS,
        )

        # The (kind, dimension, sequence) triple is the note's PLACE in
        # its group, and the database's unique constraint is
        # (dish_id, kind, dimension, sequence). Two notes claiming the
        # same place have no defined order, so the bundle refuses to
        # declare them.
        #
        # THE DIMENSION IS PART OF THE PLACE because the comparison
        # orders the notes WITHIN a dimension. A dish may hold a vessel
        # number 1 AND a regional-style number 1 at the same time --
        # bibimbap does exactly that -- so a place of (kind, sequence)
        # would refuse two notes that are perfectly distinct, and the
        # comparison would be impossible to author.
        place = (kind, dimension, sequence)
        if place in places:
            raise BundleError(
                f"{w} claims the same place in the {kind!r} group as another "
                f"note. Two notes cannot both be number {sequence} of the "
                f"{kind!r} group on the same dimension -- their order would "
                f"be undefined."
            )
        places.add(place)

        context_kind = _optional_enum(
            item.get("context_kind"), w, field_name="context_kind",
            allowed=PRACTICE_CONTEXT_KINDS,
        )
        study_kind = _optional_enum(
            item.get("study_kind"), w, field_name="study_kind",
            allowed=PRACTICE_STUDY_KINDS,
        )

        # THE COMPARISON'S HONESTY RULE.
        if kind == "preparation":
            if dimension is None:
                raise BundleError(
                    f"{w} is a preparation with no dimension. A comparison with "
                    f"no axis is a list of facts pretending to be a comparison "
                    f"-- say what it differs on."
                )
            if item.get("what_changes") is None:
                raise BundleError(
                    f"{w} is a preparation that does not say what changes. That "
                    f"is the whole point of the module."
                )
        # A PRESENT-DAY CONTEXT HAS A KIND AND A PLACE.
        if kind == "present_day":
            if context_kind is None:
                raise BundleError(
                    f"{w} is a present-day context that does not say how far it "
                    f"is from the local tradition."
                )
            if item.get("country") is None and item.get("region") is None:
                raise BundleError(
                    f"{w} is a present-day context with no place. A context with "
                    f"no place is a generalisation."
                )
        # A STUDY HAS A KIND.
        if kind == "study" and study_kind is None:
            raise BundleError(f"{w} is a study that does not name its kind.")
        # A QUESTION IS A QUESTION.
        if kind == "question" and item.get("question_text") is None:
            raise BundleError(f"{w} is a question that carries no question.")
        # A SENSORY NOTE SAYS SOMETHING.
        if kind == "sensory" and item.get("sensory_text") is None:
            raise BundleError(f"{w} is a sensory note that carries no portrait.")
        # AN AT-THE-TABLE NOTE INSTRUCTS.
        if kind == "at_the_table" and item.get("instruction_text") is None:
            raise BundleError(
                f"{w} is an at-the-table note that carries no instruction."
            )

        payload = item.get("study_payload")
        if payload is None:
            payload = {}
        if not isinstance(payload, dict):
            raise BundleError(f"{w} has a study payload that is not a mapping.")

        # THE AXES ARE ONLY READ ON A REGIONAL-STYLE PREPARATION.
        #
        # `readDishDivergence` selects a form with
        #   kind = 'preparation' AND dimension = 'regional_style'
        #   AND divergence_axes <> '{}'::jsonb
        # so axes on any other note would be written and never shown. A
        # silent no-op is worse than a refusal.
        axes = _divergence_axes(item.get("divergence_axes"), w)
        if axes and not (kind == "preparation" and dimension == "regional_style"):
            raise BundleError(
                f"{w} carries divergence_axes, but it is a {kind!r} note on the "
                f"{dimension!r} dimension. The page's forms table reads axes "
                f"only from a preparation note on the regional_style "
                f"dimension, so these would be written and never shown."
            )

        out.append(
            BundlePracticeNote(
                key=key,
                kind=kind,
                label=label,
                sequence=sequence,
                dimension=dimension,
                label_local=_optional_text(
                    item.get("label_local"), w, field_name="label_local"
                ),
                what_changes=_optional_text(
                    item.get("what_changes"), w, field_name="what_changes"
                ),
                how_achieved=_optional_text(
                    item.get("how_achieved"), w, field_name="how_achieved"
                ),
                what_is_perceived=_optional_text(
                    item.get("what_is_perceived"), w, field_name="what_is_perceived"
                ),
                sensory_text=_optional_text(
                    item.get("sensory_text"), w, field_name="sensory_text"
                ),
                instruction_text=_optional_text(
                    item.get("instruction_text"), w, field_name="instruction_text"
                ),
                question_text=_optional_text(
                    item.get("question_text"), w, field_name="question_text"
                ),
                answer_text=_optional_text(
                    item.get("answer_text"), w, field_name="answer_text"
                ),
                country=_optional_text(
                    item.get("country"), w, field_name="country"
                ),
                region=_optional_text(item.get("region"), w, field_name="region"),
                context_kind=context_kind,
                difference=_optional_text(
                    item.get("difference"), w, field_name="difference"
                ),
                study_kind=study_kind,
                study_payload=payload,
                media_key=_optional_text(
                    item.get("media_key"), w, field_name="media_key"
                ),
                scope_caption=_optional_text(
                    item.get("scope_caption"), w, field_name="scope_caption"
                ),
                alt_text=_optional_text(item.get("alt_text"), w, field_name="alt_text"),
                source=_optional_text(item.get("source"), w, field_name="source"),
                locator=_optional_text(item.get("locator"), w, field_name="locator"),
                scope_note=_optional_text(
                    item.get("scope_note"), w, field_name="scope_note"
                ),
                divergence_axes=axes,
                geo_entity_id=_optional_uuid(
                    item.get("geo_entity_id"), w, field_name="geo_entity_id"
                ),
                target_dish_id=_optional_uuid(
                    item.get("target_dish_id"), w, field_name="target_dish_id"
                ),
                canonical_key=_optional_canonical_key(
                    item.get("canonical_key"), w
                ),
            )
        )
    return tuple(out)


def parse_bundle(raw: bytes, path: str = "<bundle>") -> DepthBundle:
    """Parse and validate bundle BYTES.

    The bytes are the unit: the sha256 is computed from the same
    buffer that is parsed, so the recorded hash and the applied
    content cannot diverge.
    """
    sha256 = hashlib.sha256(raw).hexdigest()
    doc = _load_yaml(raw)

    if not isinstance(doc, dict):
        raise BundleError("a bundle must be a mapping at the top level.")

    _reject_unknown(
        doc,
        {"format_version", "bundle_key", "dish", "sources", "culture_items",
         "venues", "lineages", "ingredients", "ingredient_categories",
         "journey_beats", "journey_movements", "practice_notes"},
        "the bundle",
    )

    version = _require(doc, "format_version", "the bundle")
    if version != 1:
        raise BundleError(
            f"the bundle declares format_version {version!r}; this importer "
            f"understands version 1."
        )

    bundle_key = _non_empty(_require(doc, "bundle_key", "the bundle"), "the bundle", field_name="bundle_key")
    if not _BUNDLE_KEY_RE.match(bundle_key):
        raise BundleError(
            f"the bundle_key {bundle_key!r} is not usable: it must be "
            f"lower-case letters, digits, dots, dashes and underscores."
        )

    dish_raw = _require(doc, "dish", "the bundle")
    if not isinstance(dish_raw, dict):
        raise BundleError("'dish' must be a mapping.")
    _reject_unknown(dish_raw, {"slug", "name"}, "'dish'")
    dish_slug = _non_empty(_require(dish_raw, "slug", "'dish'"), "'dish'", field_name="slug")
    if not _SLUG_RE.match(dish_slug):
        raise BundleError(f"the dish slug {dish_slug!r} is not a usable slug.")
    dish_name = _optional_text(dish_raw.get("name"), "'dish'", field_name="name")

    # ── sources ──────────────────────────────────────────────────────
    sources_raw = doc.get("sources") or []
    if not isinstance(sources_raw, list):
        raise BundleError("'sources' must be a list.")
    sources: list[BundleSource] = []
    seen_source_keys: set[str] = set()
    for i, item in enumerate(sources_raw):
        w = f"source {i}"
        if not isinstance(item, dict):
            raise BundleError(f"{w} must be a mapping.")
        _reject_unknown(
            item,
            {"key", "id", "source_type", "title", "url", "year", "language",
             "citation_text", "source_class"},
            w,
        )
        key = _non_empty(_require(item, "key", w), w, field_name="key")
        if not _KEY_RE.match(key):
            raise BundleError(f"{w} has the key {key!r}, which is not usable.")
        if key in seen_source_keys:
            raise BundleError(f"two sources have the key {key!r}.")
        seen_source_keys.add(key)

        declared_id = _text(_require(item, "id", w), w, field_name="id")
        derived_id = uuid5(SOURCE_UUID_NAMESPACE, key)
        if declared_id != derived_id:
            raise BundleError(
                f"{w} declares the id {declared_id} for the key {key!r}, but "
                f"the derived id is {derived_id}. The id is DERIVED from the "
                f"key, so a hand-edited id would point one source at another "
                f"source's row."
            )

        year = item.get("year")
        if year is not None and not isinstance(year, int):
            raise BundleError(f"{w} has a 'year' that is not a whole number.")

        source_class = item.get("source_class")
        if source_class is not None and source_class not in (
            "S1", "S2", "S3", "S4", "S5", "S6", "S7"
        ):
            raise BundleError(f"{w} has the source_class {source_class!r}, which is not a tier.")

        sources.append(
            BundleSource(
                key=key,
                id=derived_id,
                source_type=_non_empty(_require(item, "source_type", w), w, field_name="source_type"),
                title=_non_empty(_require(item, "title", w), w, field_name="title"),
                url=_optional_text(item.get("url"), w, field_name="url"),
                year=year,
                language=_text(item.get("language") or "zh", w, field_name="language"),
                citation_text=_optional_text(item.get("citation_text"), w, field_name="citation_text"),
                source_class=source_class,
            )
        )

    # ── culture items ────────────────────────────────────────────────
    items_raw = doc.get("culture_items") or []
    if not isinstance(items_raw, list):
        raise BundleError("'culture_items' must be a list.")
    culture_items: list[BundleCultureItem] = []
    seen_item_keys: set[str] = set()
    for i, item in enumerate(items_raw):
        w = f"culture item {i}"
        if not isinstance(item, dict):
            raise BundleError(f"{w} must be a mapping.")
        _reject_unknown(
            item,
            {"key", "kind", "place_label", "period_label", "label", "scope_note",
             "evidence_kind", "confidence", "source", "locator", "source_language",
             "attributed_to", "canonical_key", "translations"},
            w,
        )
        key = _non_empty(_require(item, "key", w), w, field_name="key")
        if not _KEY_RE.match(key):
            raise BundleError(f"{w} has the key {key!r}, which is not usable.")
        if key in seen_item_keys:
            raise BundleError(f"two culture items have the key {key!r}.")
        seen_item_keys.add(key)

        culture_items.append(
            BundleCultureItem(
                key=key,
                kind=_enum(
                    _require(item, "kind", w), w, field_name="kind",
                    allowed=CULTURE_ITEM_KINDS,
                ),
                label=_non_empty(_require(item, "label", w), w, field_name="label"),
                source=_non_empty(_require(item, "source", w), w, field_name="source"),
                locator=_non_empty(_require(item, "locator", w), w, field_name="locator"),
                place_label=_optional_text(item.get("place_label"), w, field_name="place_label"),
                period_label=_optional_text(item.get("period_label"), w, field_name="period_label"),
                scope_note=_optional_text(item.get("scope_note"), w, field_name="scope_note"),
                evidence_kind=_optional_text(item.get("evidence_kind"), w, field_name="evidence_kind"),
                confidence=_optional_text(item.get("confidence"), w, field_name="confidence"),
                source_language=_optional_text(item.get("source_language"), w, field_name="source_language"),
                attributed_to=_optional_text(item.get("attributed_to"), w, field_name="attributed_to"),
                canonical_key=_optional_text(item.get("canonical_key"), w, field_name="canonical_key"),
                translations=_parse_translations(
                    item.get("translations"), w, label_field="label"
                ),
            )
        )

    # ── venues ───────────────────────────────────────────────────────
    venues_raw = doc.get("venues") or []
    if not isinstance(venues_raw, list):
        raise BundleError("'venues' must be a list.")
    venues: list[BundleVenue] = []
    seen_venue_keys: set[str] = set()
    for i, item in enumerate(venues_raw):
        w = f"venue {i}"
        if not isinstance(item, dict):
            raise BundleError(f"{w} must be a mapping.")
        _reject_unknown(
            item,
            {"key", "name", "name_gloss", "place_label", "role", "years_label",
             "status", "confidence", "source", "locator", "status_source",
             "status_checked_at", "canonical_key", "translations"},
            w,
        )
        key = _non_empty(_require(item, "key", w), w, field_name="key")
        if not _KEY_RE.match(key):
            raise BundleError(f"{w} has the key {key!r}, which is not usable.")
        if key in seen_venue_keys:
            raise BundleError(f"two venues have the key {key!r}.")
        seen_venue_keys.add(key)

        venues.append(
            BundleVenue(
                key=key,
                name=_non_empty(_require(item, "name", w), w, field_name="name"),
                place_label=_non_empty(_require(item, "place_label", w), w, field_name="place_label"),
                role=_enum(
                    _require(item, "role", w), w, field_name="role",
                    allowed=VENUE_ROLES,
                ),
                source=_non_empty(_require(item, "source", w), w, field_name="source"),
                locator=_non_empty(_require(item, "locator", w), w, field_name="locator"),
                name_gloss=_optional_text(item.get("name_gloss"), w, field_name="name_gloss"),
                years_label=_optional_text(item.get("years_label"), w, field_name="years_label"),
                status=_optional_text(item.get("status"), w, field_name="status"),
                confidence=_optional_text(item.get("confidence"), w, field_name="confidence"),
                status_source=_optional_text(item.get("status_source"), w, field_name="status_source"),
                status_checked_at=_optional_text(
                    item.get("status_checked_at"), w, field_name="status_checked_at"
                ),
                # `status_checked_at` is a `timestamptz` in the database.
                # It is carried as an ISO-8601 STRING and checked for
                # shape here, so a malformed timestamp is refused with
                # a sentence about the bundle rather than as a
                # Postgres error at apply time -- where the bundle's
                # own mistake would look like a database failure.
                status_checked_at_iso=_iso_or_none(
                    item.get("status_checked_at"), w
                ),
                canonical_key=_optional_text(item.get("canonical_key"), w, field_name="canonical_key"),
                translations=_parse_translations(
                    item.get("translations"), w, label_field="name"
                ),
            )
        )

    # ── the depth blocks ─────────────────────────────────────────────
    #
    # These carry the dish's depth BEYOND its culture items and
    # venues: its place in a shared food lineage, what it is made of,
    # how it travelled. They exist so the Diffusion Map and the
    # compare view have real data to draw on.
    #
    # Each names a REFERENCE row by SLUG -- a lineage, an ingredient,
    # an ingredient category -- and the importer resolves the slug
    # against the platform's own vocabulary. A bundle never creates a
    # vocabulary row: that is a global editorial act, and hiding it
    # inside one dish's bundle would make it invisible to review.

    lineages = _parse_lineages(doc.get("lineages"))
    ingredients = _parse_ingredients(doc.get("ingredients"))
    ingredient_categories = _parse_ingredient_categories(doc.get("ingredient_categories"))
    journey_beats = _parse_journey_beats(doc.get("journey_beats"))
    journey_movements = _parse_journey_movements(doc.get("journey_movements"))
    practice_notes = _parse_practice_notes(doc.get("practice_notes"))

    if not culture_items and not venues and not lineages and not ingredients \
            and not ingredient_categories and not journey_beats and not journey_movements \
            and not practice_notes:
        raise BundleError(
            "the bundle declares no culture item, no venue, no lineage, no "
            "ingredient, no ingredient category, no journey beat and no "
            "journey movement, so it has nothing to apply."
        )

    # ── the reader-grade ceilings ─────────────────────────────────────
    # Checked here, before the bundle applies anything, so the refusal
    # is a sentence about the bundle rather than a page that shipped
    # unreadable. The message names the count and the ceiling, because
    # the fix is to CURATE, not to retry.
    if len(culture_items) > MAX_CULTURE_ITEMS:
        raise BundleError(
            f"the bundle declares {len(culture_items)} culture items, which is "
            f"more than the reader-grade ceiling of {MAX_CULTURE_ITEMS}. A dish "
            "page is an encyclopedia entry, not a research record: pick the "
            "items that carry the most signal and keep the rest in the "
            "research pool, where the reader can still find them."
        )
    if len(venues) > MAX_VENUES:
        raise BundleError(
            f"the bundle declares {len(venues)} venues, which is more than the "
            f"reader-grade ceiling of {MAX_VENUES}. Keep the venues a reader "
            "could actually find and that are distinct of this dish; keep the "
            "rest in the research pool."
        )

    # ── the cross-references ─────────────────────────────────────────
    source_keys = {s.key for s in sources}
    for item in culture_items:
        if item.source not in source_keys:
            raise BundleError(
                f"the culture item {item.key!r} cites the source {item.source!r}, "
                f"which the bundle does not declare. A claim may only cite a "
                f"source the bundle declares or one that already exists on the "
                f"database."
            )
    for venue in venues:
        if venue.source not in source_keys:
            raise BundleError(
                f"the venue {venue.key!r} cites the source {venue.source!r}, "
                f"which the bundle does not declare."
            )
        if venue.status_source is not None and venue.status_source not in source_keys:
            raise BundleError(
                f"the venue {venue.key!r} names the status source "
                f"{venue.status_source!r}, which the bundle does not declare."
            )

    # A journey beat and a movement are CLAIMS, so they are held to the
    # same source rule as a culture item: a claim may only cite a
    # source the bundle declares or one that already exists on the
    # database.
    for beat in journey_beats:
        if beat.source not in source_keys:
            raise BundleError(
                f"the journey beat {beat.key!r} cites the source "
                f"{beat.source!r}, which the bundle does not declare."
            )
    for movement in journey_movements:
        if movement.source not in source_keys:
            raise BundleError(
                f"the journey movement {movement.key!r} cites the source "
                f"{movement.source!r}, which the bundle does not declare."
            )

    # A movement names its endpoints by BEAT KEY, so the bundle must
    # declare those beats. A movement that points at a beat nobody
    # wrote is a claim with no anchor.
    beat_keys = {b.key for b in journey_beats}
    for movement in journey_movements:
        for endpoint, name in ((movement.from_beat, "from"), (movement.to_beat, "to")):
            if endpoint not in beat_keys:
                raise BundleError(
                    f"the journey movement {movement.key!r} names the {name} "
                    f"beat {endpoint!r}, which the bundle does not declare. "
                    f"A movement joins two beats of this dish's story."
                )

    # ── the reader-facing text ──────────────────────────────────────
    # A reader-facing field must not carry research furniture: a
    # research key, an internal identifier, a file extension, or a note
    # about how the row was derived. `scope_note` is returned by the
    # API and rendered by the depth reader, so a leak here reaches the
    # live page. The check runs at PARSE time, so a leaking bundle is
    # refused before the importer plans anything.
    reader_findings = find_reader_leaks(
        SimpleNamespace(
            sha256=sha256,
            culture_items=culture_items,
            venues=venues,
            lineages=lineages,
            ingredients=ingredients,
            ingredient_categories=ingredient_categories,
            journey_beats=journey_beats,
            practice_notes=practice_notes,
            journey_movements=journey_movements,
        )
    )
    if reader_findings:
        raise BundleError(
            "reader-facing text carries research furniture, which must never "
            "reach the page:\n"
            + "\n".join(f"  - {f}" for f in reader_findings)
        )

    return DepthBundle(
        bundle_key=bundle_key,
        dish_slug=dish_slug,
        dish_name=dish_name,
        sources=tuple(sources),
        culture_items=tuple(culture_items),
        venues=tuple(venues),
        lineages=lineages,
        ingredients=ingredients,
        ingredient_categories=ingredient_categories,
        journey_beats=journey_beats,
        journey_movements=journey_movements,
        practice_notes=practice_notes,
        sha256=sha256,
        path=path,
    )


def load_bundle(path: str | Path) -> DepthBundle:
    """Read a bundle file and parse it."""
    p = Path(path)
    try:
        raw = p.read_bytes()
    except OSError as exc:
        raise BundleError(f"the bundle file could not be read: {exc}") from exc
    return parse_bundle(raw, path=str(p))
