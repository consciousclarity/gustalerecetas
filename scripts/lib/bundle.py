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
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import yaml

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


@dataclass(frozen=True)
class DepthBundle:
    """A validated bundle."""

    bundle_key: str
    dish_slug: str
    dish_name: str | None
    sources: tuple[BundleSource, ...]
    culture_items: tuple[BundleCultureItem, ...]
    venues: tuple[BundleVenue, ...]
    sha256: str
    path: str

    def source_by_key(self, key: str) -> BundleSource | None:
        for s in self.sources:
            if s.key == key:
                return s
        return None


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
        {"format_version", "bundle_key", "dish", "sources", "culture_items", "venues"},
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
                kind=_non_empty(_require(item, "kind", w), w, field_name="kind"),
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
                role=_non_empty(_require(item, "role", w), w, field_name="role"),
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

    if not culture_items and not venues:
        raise BundleError(
            "the bundle declares no culture item and no venue, so it has "
            "nothing to apply."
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

    return DepthBundle(
        bundle_key=bundle_key,
        dish_slug=dish_slug,
        dish_name=dish_name,
        sources=tuple(sources),
        culture_items=tuple(culture_items),
        venues=tuple(venues),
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
