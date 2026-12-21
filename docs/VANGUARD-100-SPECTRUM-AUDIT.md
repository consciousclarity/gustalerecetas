# Vanguard 100 — Dish Data Spectrum Audit

**Measured against:** `origin/main` (`8a15654f`) + migration `0076_dish_spectrum.sql`  
**Canonical Vanguard 100 list:** `db/migrations/gus-257-vanguard-100-catalogue.sql`

---

## 1. Schema & API Gaps Identified (Closed in PR 1)

| Layer | Existing Coverage Before `0076` | Gap Identified | Resolution |
|---|---|---|---|
| **Identity & Regional Naming** | `dishes`, `dish_names`, `dish_name_relations`, GUS-014 SQL dimension tables | GUS-014 dimension tables (`dish_families`, `dish_courses`, etc.) lacked Drizzle typings; `GET /api/dishes/:slug` omitted `dish_courses` from its `dimensions` `UNION ALL`; `dish_names` had no `region_label` / `region_geo_id` columns. | Typed all 7 dimension tables + join tables in `packages/db/src/schema/taxonomy.ts` & `dishes.ts`; added `'course'` to `dishes-detail.ts`; added `region_label` & `region_geo_id` to `dish_names`. |
| **Flavor & Sensory Profile** | `dish_practice_notes` (`kind='sensory'`, prose only) | No structured flavor tags, heat level, or texture descriptors with evidence provenance. | Added `public.dish_sensory_profiles` with CHECK-constrained vocabularies + `source_id` / `locator` / computed evidence tier. |
| **Pairings & Accompaniments ("Served With")** | `dish_practice_notes` (`at_the_table`, `component_link` prose only) | No relational table linking dishes to sides, condiments, carriers, beverages, or garnishes with FK links to published dishes/ingredients. | Added `public.dish_accompaniments` with `role`, `frequency`, `paired_dish_id`, `paired_ingredient_id`, and computed evidence tier. |
| **Ingredients & Structure** | `dish_ingredients` (`is_optional`), 435 FoodOn `ingredient_categories`, `dish_anatomy_parts` | No explicit `role` (`core`, `supporting`, `optional`, `regional_variation`) or `regional_scope` on `dish_ingredients`; no compound ingredient breakdown table. | Added `role` + `regional_scope` on `dish_ingredients` and `public.ingredient_components` table; exposed via `/api/dishes/:slug` and `/api/ingredients/:slug`. |
| **Serving Context & Practical Metadata** | `dish_contexts`, `dish_culture_items`, `dish_preparations.duration_minutes` | No structured serving temperature, format, meal timing, seasonality, or dish-level prep/cook time range; `dishFacts.ts` looked up `"serving"` instead of `"context"`/`"course"`. | Added `public.dish_serving_profiles`; updated `dishFacts.ts` & `DishDetail.tsx` in PR 3. |
| **Geography, Lineage & Venues** | `dish_place_associations`, `lineages`, `dish_lineages`, `dish_relations`, `dish_venues`, `DishNearby` | Already well-modeled and rendered on `/dishes/[slug]`. | Preserved intact. |

---

## 2. Vanguard 100 Coverage Audit

| Metric | Count (of 100) | Notes |
|---|---|---|
| Present in `packages/db/src/seed-data/dishes.ts` | **81** | 19 Vanguard slugs exist only in live DB / Pool A migrations (`american-fried-rice`, `ayam-pansuh`, `bir-pletok`, `bouillabaisse`, `buttermilk-koldskal`, `chongqing-hot-pot`, `es-doger`, `es-goyobod`, `festival-food`, `fried-rice`, `java-rice`, `javanese-fried-rice`, `knife-cut-noodles`, `onion-ring`, `pizza-quattro-formaggi`, `pizza-quattro-stagioni`, `sogan-dolma`, `stuffed-leaves`, `yin-yang-fried-rice`). |
| Verified Phase D depth bundles (`docs/bundles/*.depth.yaml`) | **39** | All 39 carry S1–S5 sources with verbatim locators; **61** remain in the Phase D research queue. |
| `gus-014` `dish_dish_families` assigned | **66** | 34 Vanguard dishes still need verified `FORM` family classification (handled via editorial family review). |
| `gus-014` `dish_dish_courses` assigned | **80** | Previously invisible in `/api/dishes/:slug`; now returned as `vocabulary: "course"`. |
| `gus-014` `dish_dish_techniques` assigned | **80** | 20 remaining. |
| `gus-014` `dish_dish_contexts` assigned | **6** | 94 remaining — now supplemented by structured `dish_serving_profiles`. |
| Spectrum seed dataset (`packages/db/src/seed-data/spectrum.ts`) | **100** | **7** `documented` (S1/S2 bundle sources), **32** `likely` (S3–S5 bundle sources), **61** `unverified` (editorial seed baseline, `source: null`); all serving time ranges honestly marked `unverified`. |

---

## 3. Evidence Honesty Guarantee

Every row in `VANGUARD_100_SPECTRUM` is checked by `packages/db/src/seed-data/spectrum.test.ts` and the API reader (`apps/api/src/lib/dish-spectrum.ts`):
- `Documented` is **only** produced when backed by an `S1` or `S2` source with a non-empty verbatim locator.
- `Likely` is **only** produced when backed by an `S3`, `S4`, or `S5` source with a non-empty verbatim locator.
- All unsourced seed estimates and prep/cook ranges carry `evidenceStatus: "unverified"` and `source: null`, and the API recomputes the label from `sources.source_class` so no unsourced claim can ever render as `Documented`.
