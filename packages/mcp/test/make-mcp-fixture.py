#!/usr/bin/env python3
"""
The MCP server's fixture: a real Open Data v1 SQLite, built by the
REAL exporter's `write_sqlite`.

WHY IT IS BUILT BY THE EXPORTER
--------------------------------
The schema-parity guard has to know that every table, view and column
`packages/mcp` names actually EXISTS in the published export. It
cannot assert that against a hand-written schema, because a
hand-written schema is what the MCP server would be written against
-- so the test would agree with the code by construction and prove
nothing.

So the fixture is produced by `scripts/export-open-data.py`'s own
`write_sqlite`, from a dataset assembled from the SAME allowlist the
exporter uses. If the allowlist changes, the fixture changes with it.

WHAT THE FIXTURE COVERS
-----------------------
A deterministic multi-dish dataset that has, on purpose:

  - a dish whose canonical name carries DIACRITICS ("Phở"), so the
    FTS5 diacritic folding can be tested;
  - an ENDONYM ("shakshouka" -> "shakshuka"), so the search can be
    tested on a name that is not the canonical one;
  - a claim whose review status is `research_pending`, so the
    separation of the settled claims from the unsettled ones can be
    tested;
  - a beat with NO date and a beat whose label states a year but whose
    anchor is null -- the straddling and undated cases;
  - a CC-BY-SA image AND an AI-generated illustration with its own
    licence, so the media licence fidelity can be tested;
  - a dish with EMPTY sections -- no practice notes, no venue, no
    anatomy -- so the coverage summary can be tested.

It writes the SQLite file and prints its path.
"""
from __future__ import annotations

import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO_ROOT / "scripts"))
sys.path.insert(0, str(REPO_ROOT / "scripts" / "lib"))

# The exporter's filename has a HYPHEN in it, so it cannot be imported
# by name -- it is loaded from its path.
import importlib.util


def _load_exporter():
    path = REPO_ROOT / "scripts" / "export-open-data.py"
    spec = importlib.util.spec_from_file_location("export_open_data", path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"could not load the exporter from {path}")
    module = importlib.util.module_from_spec(spec)
    sys.modules["export_open_data"] = module
    spec.loader.exec_module(module)
    return module


exporter = _load_exporter()
from open_data_allowlist import TABLES  # noqa: E402


def _fixture_data() -> dict[str, list[dict[str, object]]]:
    rows: dict[str, list[dict[str, object]]] = {}
    for table in TABLES:
        rows[table.name] = []

    def u8(n: int) -> str:
        return f"{n:08d}-0000-4000-8000-000000000000"

    dish_pho = u8(1)
    dish_shak = u8(2)
    dish_laksa = u8(3)
    dish_empty = u8(4)

    source_ok = u8(10)
    source_pending = u8(11)
    source_s6 = u8(12)
    media_cc = u8(20)
    media_ai = u8(21)

    statement_ok = u8(30)
    statement_pending = u8(31)
    statement_provisional = u8(32)
    statement_laksa_ok = u8(33)
    lineage_id = u8(40)
    cuisine_id = u8(50)
    family_id = u8(60)
    category_id = u8(70)
    ingredient_id = u8(80)
    ingredient_coconut = u8(81)
    ingredient_noodle = u8(82)
    ingredient_egg = u8(83)
    ingredient_tomato = u8(84)
    ingredient_category_id = u8(90)

    # ── the dishes ───────────────────────────────────────────────────
    rows["dishes"] = [
        {
            "id": dish_pho,
            "slug": "pho-vietnamese",
            "canonical_name": "Phở",
            "short_description": "A Vietnamese noodle soup of beef broth.",
            "long_description": "",
            "content_type": "dish",
            "origin_geo_id": None,
            "origin_date_earliest": None,
            "origin_date_latest": None,
            "created_at": "2026-01-01T00:00:00+00:00",
            "updated_at": "2026-01-02T00:00:00+00:00",
        },
        {
            "id": dish_shak,
            "slug": "shakshuka",
            "canonical_name": "Shakshuka",
            "short_description": "Eggs poached in a spiced tomato sauce.",
            "long_description": "",
            "content_type": "dish",
            "origin_geo_id": None,
            "origin_date_earliest": None,
            "origin_date_latest": None,
            "created_at": "2026-01-01T00:00:00+00:00",
            "updated_at": "2026-01-02T00:00:00+00:00",
        },
        {
            "id": dish_laksa,
            "slug": "laksa",
            "canonical_name": "Laksa",
            "short_description": "A spicy coconut noodle soup.",
            "long_description": "",
            "content_type": "dish",
            "origin_geo_id": None,
            "origin_date_earliest": None,
            "origin_date_latest": None,
            "created_at": "2026-01-01T00:00:00+00:00",
            "updated_at": "2026-01-02T00:00:00+00:00",
        },
        {
            "id": dish_empty,
            "slug": "empty-sections",
            "canonical_name": "Empty Sections",
            "short_description": "A dish with no ingredients and no journey.",
            "long_description": "",
            "content_type": "dish",
            "origin_geo_id": None,
            "origin_date_earliest": None,
            "origin_date_latest": None,
            "created_at": "2026-01-01T00:00:00+00:00",
            "updated_at": "2026-01-02T00:00:00+00:00",
        },
    ]

    # ── the names, including an ENDONYM ──────────────────────────────
    rows["dish_names"] = [
        {
            "id": "n1",
            "dish_id": dish_shak,
            "language": "ar",
            "script": "Arab",
            "name": "shakshouka",
            "kind": "endonym",
            "is_primary": False,
            "source": "wikidata",
        },
        {
            "id": "n2",
            "dish_id": dish_pho,
            "language": "vi",
            "script": "Latin",
            "name": "phở",
            "kind": "endonym",
            "is_primary": True,
            "source": "wikidata",
        },
        {
            "id": "n3",
            "dish_id": dish_laksa,
            "language": "ms",
            "script": "Latin",
            "name": "laksa",
            "kind": "endonym",
            "is_primary": True,
            "source": "wikidata",
        },
    ]

    # ── the media: one CC image, one AI ILLUSTRATION ──────────────────
    rows["media"] = [
        {
            "id": media_cc,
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
            "variants": None,
            "media_path": "dishes/shakshuka/cover-1536w.webp",
            "normalized_license": "CC-BY-SA-3.0",
        },
        {
            "id": media_ai,
            "storage_key": "dishes/pho-vietnamese/illustration-1536w.webp",
            "mime_type": "image/webp",
            "byte_size": 1000,
            "width": 960,
            "height": 1280,
            "alt_text": "An illustration of pho",
            "credit": "Gustale illustration pipeline",
            "license": "CC-BY-SA-4.0 (illustration, AI-generated)",
            "rights_statement": "AI-generated illustration. Not a photograph.",
            "source_url": None,
            "holding_institution": None,
            "rights_credit": None,
            "rights_transformations": None,
            "rights_share_alike": None,
            "asset_version": None,
            "scope_caption": None,
            "is_ai_illustration": True,
            "uploaded_at": "2026-01-01T00:00:00+00:00",
            "variants": None,
            "media_path": "dishes/pho-vietnamese/illustration-1536w.webp",
            "normalized_license": "CC-BY-SA-4.0",
        },
    ]

    rows["media_attachments"] = [
        {
            "id": "ma1",
            "media_id": media_cc,
            "dish_id": dish_shak,
            "role": "cover",
            "position": 1,
            "attached_at": "2026-01-01T00:00:00+00:00",
        },
        {
            "id": "ma2",
            "media_id": media_ai,
            "dish_id": dish_pho,
            "role": "cover",
            "position": 1,
            "attached_at": "2026-01-01T00:00:00+00:00",
        },
    ]

    # ── the sources ──────────────────────────────────────────────────
    rows["sources"] = [
        {
            "id": source_ok,
            "source_type": "book",
            "title": "The Book of Noodles",
            "authors": "A. Noodle",
            "year": 2019,
            "publisher": "A Press",
            "isbn": None,
            "doi": None,
            "url": "https://example.org/book",
            "archive_name": None,
            "archive_catalog_id": None,
            "citation_text": "Noodle, A. (2019). The Book of Noodles.",
            "language": "en",
            "reliability": "high",
            "source_class": "S1",
        },
        {
            "id": source_pending,
            "source_type": "web",
            "title": "A Blog Post",
            "authors": "B. Blogger",
            "year": 2024,
            "publisher": None,
            "isbn": None,
            "doi": None,
            "url": "https://example.org/post",
            "archive_name": None,
            "archive_catalog_id": None,
            "citation_text": "Blogger, B. (2024). A post.",
            "language": "en",
            "reliability": "low",
            "source_class": "S6",
        },
        {
            # AN S6 SOURCE, USED BY A BEAT THAT MUST BE HIDDEN.
            "id": source_s6,
            "source_type": "web",
            "title": "A Weak Web Source",
            "authors": "C. Commenter",
            "year": 2021,
            "publisher": None,
            "isbn": None,
            "doi": None,
            "url": "https://example.org/weak",
            "archive_name": None,
            "archive_catalog_id": None,
            "citation_text": "Commenter, C. (2021). A weak source.",
            "language": "en",
            "reliability": "low",
            "source_class": "S6",
        },
    ]

    # ── the statements: one settled, one PENDING ──────────────────────
    rows["statements"] = [
        {
            "id": statement_ok,
            "subject_type": "dish",
            "dish_id": dish_pho,
            "predicate_id": 1,
            "value_type": "literal",
            "value_ref": None,
            "value_literal": "Phở is a Vietnamese noodle soup.",
            "value_literal_type": "text",
            "qualifiers": None,
            "claim_class": "descriptive",
            "review_status": "verified",
            "independence": None,
            "evidence_status": "supported",
            # (the settled claim's evidence status is 'supported')
            "dispute_state": None,
            "research_outcome": None,
        },
        {
            "id": statement_pending,
            "subject_type": "dish",
            "dish_id": dish_pho,
            "predicate_id": 1,
            "value_type": "literal",
            "value_ref": None,
            "value_literal": "Phở may have been introduced by French colonists.",
            "value_literal_type": "text",
            "qualifiers": None,
            "claim_class": "historical",
            "review_status": "research_pending",
            "independence": None,
            "evidence_status": "research_pending",
            "dispute_state": None,
            "research_outcome": None,
        },
        {
            # THE LIVE SHAPE. Every claim in the published export has
            # review_status='research_pending' and
            # claim_evidence_status='provisional'. A rule that only
            # knew about 'research_pending' would report all 1,317 of
            # them as settled.
            "id": statement_provisional,
            "subject_type": "dish",
            "dish_id": dish_laksa,
            "predicate_id": 1,
            "value_type": "literal",
            "value_ref": None,
            "value_literal": "Laksa shares a lineage with the noodle soups.",
            "value_literal_type": "text",
            "qualifiers": None,
            "claim_class": "historical",
            "review_status": "research_pending",
            "independence": None,
            "evidence_status": "provisional",
            "dispute_state": None,
            "research_outcome": None,
        },
        {
            # A SETTLED claim on a second dish, so the tool has a
            # settled claim to find as well as a pending one.
            "id": statement_laksa_ok,
            "subject_type": "dish",
            "dish_id": dish_laksa,
            "predicate_id": 1,
            "value_type": "literal",
            "value_ref": None,
            "value_literal": "Laksa is a coconut noodle soup.",
            "value_literal_type": "text",
            "qualifiers": None,
            "claim_class": "descriptive",
            "review_status": "verified",
            "independence": None,
            "evidence_status": "supported",
            "dispute_state": None,
            "research_outcome": None,
        },
    ]

    rows["claim_citations"] = [
        {
            "id": "cc1",
            "statement_id": statement_ok,
            "source_id": source_ok,
            "stance": "supports",
            "locator": "p. 42",
            "excerpt": "Phở is a Vietnamese noodle soup.",
            "retrieved_at": "2026-01-01T00:00:00+00:00",
            "excerpt_validated": True,
            "created_at": "2026-01-01T00:00:00+00:00",
        },
        {
            "id": "cc2",
            "statement_id": statement_pending,
            "source_id": source_pending,
            "stance": "mentions",
            "locator": "section 3",
            "excerpt": "Some say the French brought it.",
            "retrieved_at": "2026-01-01T00:00:00+00:00",
            "excerpt_validated": False,
            "created_at": "2026-01-01T00:00:00+00:00",
        },
    ]

    # ── the cuisines, families, categories ────────────────────────────
    rows["cuisines"] = [
        {
            "id": cuisine_id,
            "slug": "vietnamese",
            "name": "Vietnamese",
            "description": "",
            "country_code": "VN",
            "wikidata_id": None,
        }
    ]
    rows["dish_cuisines"] = [
        {
            "id": "dc1",
            "dish_id": dish_pho,
            "cuisine_id": cuisine_id,
            "is_primary": True,
            "status": "published",
        }
    ]
    rows["families"] = [
        {
            "id": family_id,
            "slug": "noodle-soup",
            "name": "Noodle Soup",
            "description": "",
            "parent_id": None,
            "wikidata_id": None,
            "family_class": "preparation",
            "listed": True,
        }
    ]
    rows["dish_families"] = [
        {
            "id": "df1",
            "dish_id": dish_pho,
            "family_id": family_id,
            "is_primary": True,
            "status": "published",
        }
    ]
    rows["categories"] = [
        {
            "id": category_id,
            "parent_id": None,
            "name": "Soups",
            "slug": "soups",
            "description": "",
            "icon": None,
            "display_order": 1,
            "kind": "dish",
        }
    ]
    rows["dish_categories"] = [
        {"id": "dcat1", "dish_id": dish_pho, "category_id": category_id, "is_primary": True}
    ]

    # ── the ingredients ──────────────────────────────────────────────
    rows["ingredients"] = [
        {
            "id": ingredient_id,
            "canonical_name": "Beef",
            "slug": "beef",
            "scientific_name": None,
            "category": "meat",
            "short_description": "",
            "long_description": "",
            "domestication_date_earliest": None,
            "domestication_date_latest": None,
            "origin_geo_id": None,
            "status": "published",
            "ubiquitous": True,
        }
    ]
    # The ingredient rows.
    #
    # The QUANTITIES ARE TEXT, and the text is the cook's words:
    # "a coconut's worth", "to taste", "a few torn leaves". The live
    # export stores exactly this -- a quantity is a string column, and
    # the values in it are phrases.
    #
    # A reader that parses the quantity as a number erases every one
    # of those phrases and reports the ingredient as having no
    # quantity at all, which is a different and wrong claim.
    rows["ingredients"] = [
        {
            "id": ingredient_id,
            "slug": "beef",
            "canonical_name": "Beef",
            "category": "meat",
            "short_description": "",
            "origin_geo_id": None,
            "domestication_date_earliest": None,
            "domestication_date_latest": None,
            "status": "published",
            "ubiquitous": True,
        },
        {
            "id": ingredient_coconut,
            "slug": "coconut",
            "canonical_name": "Coconut",
            "category": "fruit",
            "short_description": "",
            "origin_geo_id": None,
            "domestication_date_earliest": None,
            "domestication_date_latest": None,
            "status": "published",
            "ubiquitous": True,
        },
        {
            "id": ingredient_noodle,
            "slug": "rice-noodle",
            "canonical_name": "Rice noodles",
            "category": "noodle",
            "short_description": "",
            "origin_geo_id": None,
            "domestication_date_earliest": None,
            "domestication_date_latest": None,
            "status": "published",
            "ubiquitous": True,
        },
        {
            "id": ingredient_egg,
            "slug": "egg",
            "canonical_name": "Egg",
            "category": "egg",
            "short_description": "",
            "origin_geo_id": None,
            "domestication_date_earliest": None,
            "domestication_date_latest": None,
            "status": "published",
            "ubiquitous": True,
        },
        {
            "id": ingredient_tomato,
            "slug": "tomato",
            "canonical_name": "Tomato",
            "category": "vegetable",
            "short_description": "",
            "origin_geo_id": None,
            "domestication_date_earliest": None,
            "domestication_date_latest": None,
            "status": "published",
            "ubiquitous": True,
        },
    ]
    rows["dish_ingredients"] = [
        {
            "id": "di1",
            "dish_id": dish_pho,
            "ingredient_id": ingredient_id,
            "variant_id": None,
            "position": 1,
            "quantity": 200,
            "unit": "g",
            "is_optional": False,
            "preparation_note": "Sliced across the top.",
        },
        {
            "id": "di2",
            "dish_id": dish_pho,
            "ingredient_id": ingredient_coconut,
            "variant_id": None,
            "position": 2,
            "quantity": "a coconut's worth",
            "unit": None,
            "is_optional": False,
            "preparation_note": None,
        },
        {
            "id": "di3",
            "dish_id": dish_pho,
            "ingredient_id": ingredient_noodle,
            "variant_id": None,
            "position": 3,
            "quantity": "a few torn leaves",
            "unit": None,
            "is_optional": True,
            "preparation_note": "The leaves go in at the end.",
        },
        {
            "id": "di4",
            "dish_id": dish_laksa,
            "ingredient_id": ingredient_coconut,
            "variant_id": None,
            "position": 1,
            "quantity": "a coconut's worth",
            "unit": None,
            "is_optional": False,
            "preparation_note": None,
        },
        {
            "id": "di5",
            "dish_id": dish_laksa,
            "ingredient_id": ingredient_noodle,
            "variant_id": None,
            "position": 2,
            "quantity": "to taste",
            "unit": None,
            "is_optional": True,
            "preparation_note": None,
        },
        {
            "id": "di6",
            "dish_id": dish_shak,
            "ingredient_id": ingredient_egg,
            "variant_id": None,
            "position": 1,
            "quantity": 4,
            "unit": None,
            "is_optional": False,
            "preparation_note": None,
        },
        {
            "id": "di7",
            "dish_id": dish_shak,
            "ingredient_id": ingredient_tomato,
            "variant_id": None,
            "position": 2,
            "quantity": "to taste",
            "unit": None,
            "is_optional": False,
            "preparation_note": None,
        },
    ]
    rows["ingredient_categories"] = [
        {
            "id": ingredient_category_id,
            "slug": "meat",
            "name": "Meat",
            "parent_id": None,
            "description": "",
            "foodon_id": None,
            "wikidata_id": None,
        },
        {
            "id": u8(91),
            "slug": "noodle",
            "name": "Noodle",
            "parent_id": None,
            "description": "",
            "foodon_id": None,
            "wikidata_id": None,
        },
        {
            "id": u8(92),
            "slug": "coconut",
            "name": "Coconut",
            "parent_id": None,
            "description": "",
            "foodon_id": None,
            "wikidata_id": None,
        },
    ]
    rows["dish_ingredient_categories"] = [
        {
            "id": "dic1",
            "dish_id": dish_pho,
            "ingredient_category_id": ingredient_category_id,
            "status": "published",
        },
        # Laksa shares "noodle" with pho, and has "coconut" of its own.
        {
            "id": "dic2",
            "dish_id": dish_laksa,
            "ingredient_category_id": u8(91),
            "status": "published",
        },
        {
            "id": "dic3",
            "dish_id": dish_laksa,
            "ingredient_category_id": u8(92),
            "status": "published",
        },
    ]

    # ── the lineage: pho DESCENDS from the noodle line, laksa is a
    #    PARALLEL branch of it ─────────────────────────────────────────
    rows["lineages"] = [
        {
            "id": lineage_id,
            "slug": "noodle-soup-line",
            "name": "Noodle Soup Line",
            "short_description": "A lineage of brothy noodle soups.",
            "long_description": "",
            "concept_summary": "",
            "origin_summary": "",
            "primary_technique": None,
            "confidence_level": "high",
            "uncertainty_note": None,
            "cultural_practice_note": None,
            "display_order": 1,
        }
    ]
    rows["dish_lineages"] = [
        {
            "id": "dl1",
            "dish_id": dish_pho,
            "lineage_id": lineage_id,
            "role": "descendant",
            "explanation": "Phở descends from the northern broth tradition.",
            "changed_elements": ["broth", "noodles"],
            "confidence_level": "high",
            "sort_order": 1,
        },
        {
            "id": "dl2",
            "dish_id": dish_laksa,
            "lineage_id": lineage_id,
            "role": "cousin",
            "explanation": "Laksa is a parallel branch of the same line.",
            "changed_elements": ["coconut milk"],
            "confidence_level": "medium",
            "sort_order": 1,
        },
    ]

    # ── the relations ────────────────────────────────────────────────
    rows["relation_types"] = [
        {
            "id": "rt1",
            "slug": "family",
            "name": "Family",
            "is_symmetric": True,
            "description": "",
            "wikidata_id": None,
        }
    ]
    rows["dish_relations"] = [
        {
            "from_dish_id": dish_pho,
            "to_dish_id": dish_laksa,
            "relation_type": "family",
            "is_symmetric": True,
            "strength": 3,
            "status": "published",
        }
    ]

    # ── the journey beats: one DATED by a label, one UNDATED ─────────
    rows["dish_journey_beats"] = [
        {
            "id": "b1",
            "dish_id": dish_pho,
            "sequence": 1,
            "place_name": "Hanoi",
            "lat": 21.03,
            "lng": 105.85,
            "year_approx": None,
            "label": "Late 19th century",
            "title": None,
            "date_label": "1926",
            "date_precision": "exact",
            "evidence_kind": "attested",
            "locator": "p. 12",
            "authors": None,
            "confidence": "medium",
            "source_id": source_ok,
            "place_role": "origin",
            "scope_note": None,
            "bounds": None,
            "regions": None,
            "changed_element": None,
            "changed_from": None,
            "changed_to": None,
        },
        {
            "id": "b2",
            "dish_id": dish_pho,
            "sequence": 2,
            "place_name": "Saigon",
            "lat": 10.82,
            "lng": 106.63,
            "year_approx": None,
            "label": "Tang name, Ming to Republic records",
            "title": None,
            "date_label": "Tang name, Ming to Republic records",
            "date_precision": "range",
            "evidence_kind": "attested",
            "locator": None,
            "authors": None,
            "confidence": "low",
            "source_id": None,
            "place_role": None,
            "scope_note": None,
            "bounds": None,
            "regions": None,
            "changed_element": None,
            "changed_from": None,
            "changed_to": None,
        },
        {
            # A HIDDEN BEAT: no source at all.
            "id": "b3",
            "dish_id": dish_pho,
            "sequence": 3,
            "place_name": "Somewhere unlocated",
            "lat": None,
            "lng": None,
            "year_approx": None,
            "label": "A legend with no source",
            "title": None,
            "date_label": None,
            "date_precision": None,
            "evidence_kind": "legendary",
            "locator": None,
            "authors": None,
            "confidence": "low",
            "source_id": None,
            "place_role": None,
            "scope_note": None,
            "bounds": None,
            "regions": None,
            "changed_element": None,
            "changed_from": None,
            "changed_to": None,
        },
        {
            # A HIDDEN BEAT: a source, but no locator.
            "id": "b4",
            "dish_id": dish_pho,
            "sequence": 4,
            "place_name": "Elsewhere",
            "lat": None,
            "lng": None,
            "year_approx": None,
            "label": "A beat with no locator",
            "title": None,
            "date_label": None,
            "date_precision": None,
            "evidence_kind": "attested",
            "locator": None,
            "authors": None,
            "confidence": "low",
            "source_id": source_ok,
            "place_role": None,
            "scope_note": None,
            "bounds": None,
            "regions": None,
            "changed_element": None,
            "changed_from": None,
            "changed_to": None,
        },
        {
            # A HIDDEN BEAT: a source of class S6.
            "id": "b5",
            "dish_id": dish_pho,
            "sequence": 5,
            "place_name": "A weak source",
            "lat": None,
            "lng": None,
            "year_approx": None,
            "label": "A beat from an S6 source",
            "title": None,
            "date_label": None,
            "date_precision": None,
            "evidence_kind": "attested",
            "locator": "section 1",
            "authors": None,
            "confidence": "low",
            "source_id": source_s6,
            "place_role": None,
            "scope_note": None,
            "bounds": None,
            "regions": None,
            "changed_element": None,
            "changed_from": None,
            "changed_to": None,
        },
    ]
    rows["dish_journey_movements"] = [
        {
            "id": "m1",
            "dish_id": dish_pho,
            "from_beat_id": "b1",
            "to_beat_id": "b2",
            "label": "Spread south",
            "confidence": "medium",
            "source_id": source_ok,
        },
        {
            # A MOVEMENT TO A HIDDEN BEAT. It goes too: a movement
            # whose destination is not shown is not shown.
            "id": "m2",
            "dish_id": dish_pho,
            "from_beat_id": "b2",
            "to_beat_id": "b3",
            "label": "Into the legend",
            "confidence": "low",
            "source_id": source_ok,
        },
    ]

    # ── the practice notes ───────────────────────────────────────────
    #
    # The live table is EMPTY (0 rows). The server still queries it,
    # so a client can tell "there are no practice notes" from
    # "practice notes were not looked at". The fixture carries one,
    # so the query is exercised against a real row.
    rows["dish_practice_notes"] = [
        {
            "id": "pn1",
            "dish_id": dish_pho,
            "kind": "technique",
            "sequence": 1,
            "dimension": "broth",
            "label": "The broth",
            "label_local": None,
            "what_changes": "The broth is clarified overnight.",
            "how_achieved": "The bones are simmered and skimmed.",
            "what_is_perceived": None,
            "sensory_text": "Clear and aromatic.",
            "instruction_text": "Simmer the bones for six hours.",
            "question_text": None,
            "answer_text": None,
            "country": None,
            "region": None,
            "context_kind": None,
            "difference": None,
            "study_kind": None,
            "study_payload": None,
            "media_id": None,
            "scope_caption": None,
            "alt_text": None,
            "source_id": source_ok,
            "locator": "p. 44",
            "scope_note": None,
        },
    ]

    # ── dish data spectrum (migration 0076) ──────────────────────────
    rows["dish_sensory_profiles"] = [
        {
            "id": "sp1",
            "dish_id": dish_pho,
            "flavor_tags": '["savory","umami","aromatic","herbaceous"]',
            "heat_level": "mild",
            "texture_tags": '["brothy","silky","tender"]',
            "evidence_status": "documented",
            "disputed": 0,
            "source_id": source_ok,
            "locator": "p. 45",
            "scope_note": "Northern Hanoi broth profile.",
        },
    ]
    rows["dish_serving_profiles"] = [
        {
            "id": "sv1",
            "dish_id": dish_pho,
            "serving_temp": "hot",
            "serving_format": "individual_bowl",
            "meal_timings": '["breakfast","lunch","everyday"]',
            "seasonality": "year_round",
            "prep_time_min": 20,
            "prep_time_max": 40,
            "cook_time_min": 240,
            "cook_time_max": 480,
            "evidence_status": "documented",
            "disputed": 0,
            "source_id": source_ok,
            "locator": "p. 46",
            "scope_note": None,
        },
    ]
    rows["dish_accompaniments"] = [
        {
            "id": "da1",
            "dish_id": dish_pho,
            "paired_dish_id": None,
            "paired_ingredient_id": None,
            "label": "Fresh lime wedges",
            "label_local": "chanh",
            "role": "condiment",
            "frequency": "essential",
            "region_note": None,
            "explanation": "Squeezed into the hot broth at the table.",
            "sequence": 1,
            "evidence_status": "documented",
            "disputed": 0,
            "source_id": source_ok,
            "locator": "p. 47",
            "scope_note": None,
        },
    ]
    rows["ingredient_components"] = []

    # ── the place associations ───────────────────────────────────────
    rows["dish_place_associations"] = [
        {
            "id": "pa1",
            "dish_id": dish_pho,
            "relationship_type": "origin",
            "entity_kind": "geo_entity",
            "entity_id": u8(70),
            "explanation": "Phở is held to originate in northern Vietnam.",
            "qualifiers": None,
            "evidence_status": "supported",
            "dispute_state": None,
            "review_state": "verified",
            "publication_state": "published",
        }
    ]

    return rows


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: make-mcp-fixture.py <output-directory>", file=sys.stderr)
        return 2

    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)

    data = _fixture_data()
    record = exporter.write_sqlite(data, out_dir)
    path = out_dir / "gustale-open-data-v1.sqlite"
    if not path.exists():
        print(f"  the fixture was not written: {path}", file=sys.stderr)
        return 1

    # The manifest, too.
    #
    # The real export publishes dataset.json ALONGSIDE the SQLite
    # file, so the fixture does as well -- otherwise the local mode
    # would have no manifest and the build id would be null, and the
    # attribution the manifest carries would never be exercised.
    import hashlib
    import json

    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    manifest = {
        "schemaVersion": "1.0.0",
        "generatedAt": "2026-01-01T00:00:00+00:00",
        "generator": {"name": "gustale-open-data-export", "version": "1.0.0"},
        "sourceFingerprint": "fixture",
        "license": {"content": "CC-BY-SA-4.0", "code": "AGPL-3.0"},
        "licenseNotice": (
            "Content is CC-BY-SA-4.0. Media licences are per item: check "
            "each image's own licence and credit."
        ),
        "counts": {"dishes": len(data["dishes"]), "sources": len(data["sources"])},
        "files": [
            {
                "path": "gustale-open-data-v1.sqlite",
                "format": "sqlite",
                "bytes": path.stat().st_size,
                "sha256": digest,
                "rowCount": None,
                "latestPath": "/open-data/v1/gustale-open-data-v1.sqlite",
            }
        ],
        "buildId": "fixture-build",
    }
    (out_dir / "dataset.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )

    print(str(path))
    print(f"  the bytes: {record['bytes']}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
