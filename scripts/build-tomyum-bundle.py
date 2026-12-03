#!/usr/bin/env python3
"""Regenerate docs/bundles/tom-yum.depth.yaml from the staged research.

The bundle is the shipped artefact; the staged JSON under
.work/research/tom-yum/ and .work/research/tom-yum-venues/ is the
working record. Editing the bundle by hand lets the two drift -- which
is how the Blue Elephant chronology came to be wrong in the bundle but
right in the staged data. This script is the single way the bundle is
produced, so the two cannot disagree.

Run from the repository root:

    python3 scripts/build-tomyum-bundle.py

It writes the bundle, then prints the sha256 that
scripts/live-declared-changes.txt must bind to. Any edit to the bundle
changes that sha and invalidates the binding, so re-stamp the
declaration and re-measure the per-table deltas afterwards.
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import sys
import uuid

import yaml

REPO = pathlib.Path(__file__).resolve().parent.parent

#: Where the staged research lives.
#:
#: The tracked copy under `docs/research-pilot-phase5/tomyum-staging/`
#: is the one that makes the bundle reproducible: a fresh checkout can
#: regenerate the bundle from it, byte for byte. The `.work/` tree is
#: the working record where research is edited, and it wins when it
#: is present -- so an edit in progress does not need to be committed
#: before the bundle can be rebuilt.
#:
#: The tracked copy is refreshed from `.work/` whenever the staged
#: research changes; `scripts/sync-tomyum-staging.py` does that copy
#: and refuses to leave the two out of step.
STAGING = REPO / "docs/research-pilot-phase5/tomyum-staging"
WORK = REPO / ".work/research"


def _staged(name: str, work_sub: str) -> pathlib.Path:
    """The tracked copy of a staged file, or the working copy if newer."""
    tracked = STAGING / name
    working = WORK / work_sub / name
    if working.exists() and (not tracked.exists() or working.stat().st_mtime > tracked.stat().st_mtime):
        return working
    return tracked


CULTURE = _staged("culture_items.json", "tom-yum")
CULTURE_SOURCES = _staged("sources.json", "tom-yum")
CULTURE_CURATION = _staged("culture_curation.json", "tom-yum")
VENUES = _staged("venues.json", "tom-yum-venues")
VENUE_SOURCES = _staged("venue_sources.json", "tom-yum-venues")
VENUE_CURATION = _staged("venue_curation.json", "tom-yum-venues")
GRAPH = _staged("graph.json", "tom-yum")
OUT = REPO / "docs/bundles/tom-yum.depth.yaml"

#: The reader-grade ceilings. A dish page is an encyclopedia entry, not
#: a research record: past these counts the page stops being readable
#: and starts being a bibliography. The validator enforces the same
#: numbers, so a later dish cannot quietly ship 30 culture items.
MAX_CULTURE_ITEMS = 12
MAX_VENUES = 6

# The namespace the bundle's source ids are derived under. Source ids are
# uuid5(NAMESPACE, key) and must never be hand-edited: an id that does
# not derive from its key is an id the importer will not recognise.
SOURCE_UUID_NAMESPACE = uuid.UUID("6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607")

# The keys the bundle's own parser accepts, per kind. A staged row
# carrying a key outside these sets is a refusal, not something to drop
# silently -- the bundle may only carry the keys it declares.
#
# These are the sets scripts/lib/bundle.py passes to _reject_unknown for
# each kind. They are copied here rather than imported so the generator
# runs without importing the parser, but they must be kept in step with
# it: a key added to the parser and not here is a key this script will
# refuse, and a key removed from the parser and not here is a key this
# script would let through.
CULTURE_KEYS = {
    "key", "kind", "place_label", "period_label", "label", "scope_note",
    "evidence_kind", "confidence", "source", "locator", "source_language",
    "attributed_to", "canonical_key", "translations",
}
VENUE_KEYS = {
    "key", "name", "name_gloss", "place_label", "role", "years_label",
    "status", "confidence", "source", "locator", "status_source",
    "status_checked_at", "canonical_key", "translations",
}
SOURCE_KEYS = {
    "key", "id", "source_type", "title", "url", "year", "language",
    "citation_text", "source_class",
}
# The graph sections' allowed key sets, copied from scripts/lib/bundle.py
# for the same reason as the sets above.
LINEAGE_KEYS = {
    "key", "lineage", "role", "confidence_level", "changed_elements",
    "explanation", "sort_order",
}
INGREDIENT_KEYS = {
    "key", "ingredient", "position", "quantity", "unit", "is_optional",
    "preparation_note",
}
CATEGORY_KEYS = {"key", "category", "provenance", "status"}
JOURNEY_BEAT_KEYS = {
    "key", "place_name", "label", "confidence", "source", "locator", "lat",
    "lng", "year_approx", "title", "authors", "date_precision", "date_label",
    "evidence_kind", "place_role", "scope_note", "changed_element",
    "changed_from", "changed_to", "bounds", "regions",
}
JOURNEY_MOVEMENT_KEYS = {"key", "from", "to", "label", "confidence", "source"}

HEADER = """# Tom Yum — depth bundle.
# Thai-first: the primary research layer is Thai-language and Thai-publisher
# material. English material is used only where the Thai sources do not
# cover the claim. Every locator resolves as verbatim text in the capture
# of the source it names.
#
# GENERATED FILE: edit the staged research under .work/research/ and run
# scripts/build-tomyum-bundle.py. Do not edit this file by hand -- the
# staged data and this file must not be allowed to disagree.
"""


def load(path: pathlib.Path) -> list[dict]:
    with path.open(encoding="utf-8") as fh:
        data: list[dict] = json.load(fh)
        return data


def load_obj(path: pathlib.Path) -> dict:
    """Load a JSON object (the curation files, the graph file)."""
    with path.open(encoding="utf-8") as fh:
        data: dict = json.load(fh)
        return data


def check_keys(rows: list[dict], allowed: set[str], kind: str) -> None:
    for row in rows:
        extra = set(row) - allowed
        if extra:
            raise SystemExit(
                f"{kind} {row.get('key')!r} carries unknown key(s) "
                f"{sorted(extra)}. A bundle may only carry the keys it declares."
            )


def source_id(key: str) -> str:
    """Derive a source id. Never hand-edited: uuid5 under a fixed namespace."""
    return str(uuid.uuid5(SOURCE_UUID_NAMESPACE, key))


def main() -> int:
    culture = load(CULTURE)
    culture_sources = load(CULTURE_SOURCES)
    venues = load(VENUES)
    venue_sources = load(VENUE_SOURCES)
    graph = load_obj(GRAPH)

    # ── the curation ─────────────────────────────────────────────────
    # The staged pools are the research record; the bundle ships the
    # curated subset. The curation file names WHICH rows ship and says
    # why each one was kept, so a reviewer can check the editorial
    # judgement rather than guess at it.
    culture_curation = load_obj(CULTURE_CURATION)
    venue_curation = load_obj(VENUE_CURATION)

    keep_culture = {i["key"] for i in culture_curation["items"]}
    drop_culture = set(culture_curation["dropped_keys"])
    by_key = {c["key"]: c for c in culture}
    if keep_culture & drop_culture:
        raise SystemExit(f"a culture item is both kept and dropped: {sorted(keep_culture & drop_culture)}")
    unaccounted = set(by_key) - keep_culture - drop_culture
    if unaccounted:
        raise SystemExit(
            f"culture item(s) neither kept nor dropped: {sorted(unaccounted)}. "
            "Every staged item must be accounted for, so the curation cannot "
            "silently lose one."
        )
    missing = keep_culture - set(by_key)
    if missing:
        raise SystemExit(f"the curation keeps culture item(s) that do not exist: {sorted(missing)}")
    # The ORDER of the shipped rows is the order of the staged pool, not
    # the order of a set.
    #
    # A set of keys has no order, and Python's hash randomization means
    # the order of a set of strings differs between processes. Iterating
    # one gave a different bundle -- and therefore a different sha256 --
    # on every run, which broke the declaration's binding for no reason
    # and made the bundle impossible to reproduce. The staged pool's
    # order is the editor's order, and it is the order that ships.
    culture = [by_key[k] for k in by_key if k in keep_culture]

    keep_venues = {i["key"] for i in venue_curation["items"]}
    drop_venues = set(venue_curation["dropped_keys"])
    v_by_key = {v["key"]: v for v in venues}
    if keep_venues & drop_venues:
        raise SystemExit(f"a venue is both kept and dropped: {sorted(keep_venues & drop_venues)}")
    v_unaccounted = set(v_by_key) - keep_venues - drop_venues
    if v_unaccounted:
        raise SystemExit(
            f"venue(s) neither kept nor dropped: {sorted(v_unaccounted)}. "
            "Every staged venue must be accounted for."
        )
    v_missing = keep_venues - set(v_by_key)
    if v_missing:
        raise SystemExit(f"the curation keeps venue(s) that do not exist: {sorted(v_missing)}")
    venues = [v_by_key[k] for k in v_by_key if k in keep_venues]

    if len(culture) > MAX_CULTURE_ITEMS:
        raise SystemExit(
            f"{len(culture)} culture items exceeds the reader-grade ceiling of "
            f"{MAX_CULTURE_ITEMS}. Curate further, or raise the ceiling "
            f"deliberately -- do not let the page become a bibliography."
        )
    if len(venues) > MAX_VENUES:
        raise SystemExit(
            f"{len(venues)} venues exceeds the reader-grade ceiling of "
            f"{MAX_VENUES}. Curate further, or raise the ceiling deliberately."
        )

    check_keys(culture, CULTURE_KEYS, "culture item")
    check_keys(venues, VENUE_KEYS, "venue")
    check_keys(culture_sources, SOURCE_KEYS, "culture source")
    check_keys(venue_sources, SOURCE_KEYS, "venue source")
    check_keys(graph["lineages"], LINEAGE_KEYS, "lineage link")
    check_keys(graph["ingredients"], INGREDIENT_KEYS, "ingredient link")
    check_keys(graph["ingredient_categories"], CATEGORY_KEYS, "ingredient category link")
    check_keys(graph["journey_beats"], JOURNEY_BEAT_KEYS, "journey beat")
    check_keys(graph["journey_movements"], JOURNEY_MOVEMENT_KEYS, "journey movement")

    # Every source the bundle ships must be cited by a shipped row, and
    # every row must cite a source the bundle ships. A source nobody
    # cites is research furniture; a row citing an absent source is a
    # dangling reference the reader cannot follow.
    #
    # The graph rows cite too: a journey beat names the source that
    # dates and places it, and a movement names the source that says
    # so.
    cited = (
        {r["source"] for r in culture}
        | {r["source"] for r in venues}
        | {r["source"] for r in graph["journey_beats"]}
        | {r["source"] for r in graph["journey_movements"]}
    )
    # Curation drops rows, and a dropped row's source is cited by
    # nothing else. The bundle ships only the sources its curated rows
    # still cite: the dropped sources stay in the research pool, where
    # the reader can find them if they want the long version.
    culture_sources = [s for s in culture_sources if s["key"] in cited]
    venue_sources = [s for s in venue_sources if s["key"] in cited]
    shipped = [s["key"] for s in culture_sources] + [s["key"] for s in venue_sources]
    dangling = cited - set(shipped)
    if dangling:
        raise SystemExit(f"row(s) cite a source the bundle does not ship: {sorted(dangling)}")
    uncited = set(shipped) - cited
    if uncited:
        raise SystemExit(f"source(s) shipped but cited by no row: {sorted(uncited)}")

    # A journey movement points at two beats. If a beat is curated away
    # the movement would dangle, so the check is here rather than at
    # apply time.
    beat_keys = {b["key"] for b in graph["journey_beats"]}
    for m in graph["journey_movements"]:
        for end in (m["from"], m["to"]):
            if end not in beat_keys:
                raise SystemExit(
                    f"journey movement {m['key']!r} points at beat {end!r}, "
                    "which the bundle does not ship."
                )

    bundle = {
        "format_version": 1,
        "bundle_key": "tom-yum.depth",
        "dish": {"slug": "tom-yum", "name": "Tom Yum"},
        "sources": culture_sources + venue_sources,
        "culture_items": culture,
        "venues": venues,
        "lineages": graph["lineages"],
        "ingredients": graph["ingredients"],
        "ingredient_categories": graph["ingredient_categories"],
        "journey_beats": graph["journey_beats"],
        "journey_movements": graph["journey_movements"],
    }

    # Every source id must be the one its key derives to.
    for s in bundle["sources"]:
        expected = source_id(s["key"])
        if s.get("id") != expected:
            raise SystemExit(
                f"source {s['key']!r} has id {s.get('id')!r} but derives to {expected!r}. "
                "Source ids are uuid5(SOURCE_UUID_NAMESPACE, key) and are never hand-edited."
            )

    class _Dumper(yaml.SafeDumper):
        pass

    # The locator is the one field that must always be quoted. A
    # locator may open with a curly quote ("ต้มยำกุ้ง" ...) or a bullet
    # (► กุ้ง ...), and PyYAML's plain style leaves both unquoted -- a
    # value that starts with "►" is read back by the locator gate as a
    # different string than the one the capture holds. Everything else
    # is left to PyYAML, which quotes a value only when the plain form
    # would be ambiguous (a colon, a leading quote). Forcing a style
    # on the other fields would churn the diff for no gain.
    QUOTED_FIELDS = {"locator"}

    def _str_presenter(dumper, data):
        return dumper.represent_scalar("tag:yaml.org,2002:str", data)

    class _FieldDumper(yaml.SafeDumper):
        pass

    def _represent_mapping(dumper, data):
        # Build the mapping node by hand so each value node can carry
        # its own style.
        pairs = []
        for k, v in data.items():
            knode = dumper.represent_data(k)
            vnode = dumper.represent_data(v)
            if isinstance(v, str) and k in QUOTED_FIELDS:
                vnode.style = '"'
            pairs.append((knode, vnode))
        return yaml.nodes.MappingNode(
            "tag:yaml.org,2002:map", pairs, flow_style=False
        )

    _FieldDumper.add_representer(str, _str_presenter)
    _FieldDumper.add_representer(dict, _represent_mapping)

    body = yaml.dump(
        bundle,
        Dumper=_FieldDumper,
        allow_unicode=True,
        sort_keys=False,
        default_flow_style=False,
        width=100000,
    )
    OUT.write_text(HEADER + body, encoding="utf-8")

    digest = hashlib.sha256(OUT.read_bytes()).hexdigest()
    print(f"wrote {OUT.relative_to(REPO)}")
    print(f"  sources: {len(bundle['sources'])} | culture items: {len(culture)} | venues: {len(venues)}")
    print(
        f"  graph: {len(bundle['lineages'])} lineage(s) | "
        f"{len(bundle['ingredients'])} ingredient(s) | "
        f"{len(bundle['ingredient_categories'])} categor(ies) | "
        f"{len(bundle['journey_beats'])} beat(s) | "
        f"{len(bundle['journey_movements'])} movement(s)"
    )
    print(f"  sha256: {digest}")
    print(f"  bind this in scripts/live-declared-changes.txt as: bundle:{digest}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
