/**
 * GET /api/atlas/places — the atlas's PLACES, in one request.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 *
 * The atlas page is a page of PLACES. It needs, for each place:
 *
 *   - its name and its kind (a country, a region, a city),
 *   - where it is (its centroid),
 *   - what rests on it (the evidence state of its associations),
 *   - what food it carries (the families of its associated dishes),
 *   - and how much of it there is (its dish count).
 *
 * `/api/places` returns a place's name, type and counts. It does NOT
 * return the centroid, the evidence, or the families.
 *
 * `/api/places/:slug` returns all three — but ONE PLACE PER REQUEST.
 * An atlas page of thirty-seven places would be thirty-seven requests,
 * and the page would be slow in a way that no reader would understand.
 * That is the N+1 the owner ruled out for Step 2 and it is ruled out
 * here by the same rule: the page makes ONE request.
 *
 * So this endpoint is the BULK read: every place the atlas shows, in
 * one payload, with everything the page draws.
 *
 * THE PUBLICATION RULE
 * --------------------
 *
 * The associations come through
 * `public.visible_place_associations_for_place(entity_id)` — the SAME
 * function `/api/places` uses, which calls the SAME boolean
 * (`public.association_is_visible`) that the dish-side read uses. So
 * a place that appears here is a place the rest of the API would
 * serve, and the two cannot drift.
 *
 * THE EVIDENCE, AGGREGATED
 * -----------------------
 *
 * A place can carry many associations, and each has its own evidence
 * state. The page needs ONE answer per place — "is this place
 * documented?" — so the states are ranked and the best one wins:
 *
 *   evidenced        the best: a source states it.
 *   provisional      sources agree, or the record is close to it.
 *   research_pending the research is under way.
 *   unevidenced      nothing rests on it yet.
 *
 * The ranking is a CASE expression over the four states the schema
 * allows (`packages/db/src/schema/index.ts`: `unevidenced`,
 * `research_pending`, `provisional`, `evidenced`), so the best state
 * is a fact about the associations and not a number the API invented.
 *
 * THE PLACE'S ID
 * --------------
 *
 * The payload's `id` is the place's DERIVED SLUG -- the same
 * `slugifyPlace` the place's own route uses -- and not the row's
 * UUID. The slug is what a URL carries and what the mock and the
 * place route already produce, so the page's rows are identified the
 * same way everywhere.
 *
 * A PLACE WITH NO GEOMETRY
 * -----------------------
 *
 * `geo_entities.centroid` is NULL for some places. Those places are
 * STILL RETURNED — the list is the record, and a place with no
 * coordinates is still a place with a name — but their `lat`/`lng` are
 * null, and the map draws only what has coordinates. The same split
 * the dish page makes ("the map shows what has coordinates, the list
 * shows what has a name").
 */

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { probeDivergenceCapabilities } from "../lib/dish-divergence.js";
import { probeSpectrumCapabilities } from "../lib/dish-spectrum.js";
import { slugifyPlace } from "./places.js";

export function registerAtlasPlacesRoute(app: FastifyInstance): void {
  /**
   * GET /api/atlas/places
   *
   * Every place the atlas draws, in one payload.
   */
  app.get("/api/atlas/places", async (_request, _reply) => {
    const [spectrumCaps, divCaps] = await Promise.all([
      probeSpectrumCapabilities(),
      probeDivergenceCapabilities(),
    ]);

    const flavorsSelect = spectrumCaps.hasSensoryProfiles
      ? sql`coalesce(
          (
            SELECT array_agg(DISTINCT ft ORDER BY ft)
              FROM dish_sensory_profiles dsp
              CROSS JOIN LATERAL unnest(dsp.flavor_tags) AS ft
             WHERE dsp.dish_id IN (
               SELECT a2.dish_id
                 FROM public.visible_place_associations_for_place(g.id) a2
                 JOIN dishes d2 ON d2.id = a2.dish_id AND d2.status = 'published'
             )
          ),
          ARRAY[]::text[]
        ) AS flavors`
      : sql`ARRAY[]::text[] AS flavors`;

    const heatLevelsSelect = spectrumCaps.hasSensoryProfiles
      ? sql`coalesce(
          (
            SELECT array_agg(DISTINCT dsp.heat_level ORDER BY dsp.heat_level)
              FROM dish_sensory_profiles dsp
             WHERE dsp.heat_level IS NOT NULL
               AND dsp.dish_id IN (
                 SELECT a2.dish_id
                   FROM public.visible_place_associations_for_place(g.id) a2
                   JOIN dishes d2 ON d2.id = a2.dish_id AND d2.status = 'published'
               )
          ),
          ARRAY[]::text[]
        ) AS heat_levels`
      : sql`ARRAY[]::text[] AS heat_levels`;

    const divergenceTiersSelect = divCaps.hasDishDivergenceColumns
      ? sql`coalesce(
          array_agg(DISTINCT d.divergence_tier ORDER BY d.divergence_tier)
            FILTER (WHERE d.divergence_tier IS NOT NULL),
          ARRAY[]::smallint[]
        ) AS divergence_tiers`
      : sql`ARRAY[]::smallint[] AS divergence_tiers`;

    const rows = await db.execute(sql`
      SELECT
        g.id,
        g.name,
        g.local_name,
        g.iso_code,
        g.entity_type,
        g.centroid IS NOT NULL AS has_geometry,
        ST_Y(g.centroid::geometry)::float8 AS lat,
        ST_X(g.centroid::geometry)::float8 AS lng,
        count(DISTINCT a.dish_id)::int AS dishes,
        count(DISTINCT a.relationship_type)::int AS relationship_types,
        -- THE BEST EVIDENCE AMONG THE PLACE'S ASSOCIATIONS.
        --
        -- The CASE ranks the four states the schema allows, best
        -- first, and max() over the rank returns the best one's
        -- state. The rank is 4/3/2/1, and max picks the largest,
        -- so evidenced (4) beats provisional (3) and so on.
        --
        -- The states are the SCHEMA's, not a free list: the schema's
        -- evidenceStatus is unevidenced / research_pending /
        -- provisional / evidenced, and an unknown state would fall
        -- to the ELSE branch -- unevidenced, which is the honest
        -- answer for a state nobody has checked.
        max(
          CASE a.evidence_status
            WHEN 'evidenced' THEN 4
            WHEN 'provisional' THEN 3
            WHEN 'research_pending' THEN 2
            ELSE 1
          END
        )::int AS evidence_rank,
        -- THE FAMILIES OF THE PLACE'S DISHES.
        --
        -- array_agg(DISTINCT ...) over the families of the
        -- associated dishes. They are the food the place carries, and
        -- the atlas's family filter needs them per place.
        --
        -- The family rows come from dish_dish_families with
        -- status = 'active', the same rule the atlas's per-dish
        -- read uses, so the two agree on what a dish's families are.
        coalesce(
          (
            SELECT array_agg(DISTINCT f.slug)
              FROM dish_dish_families x
              JOIN dish_families f ON f.id = x.value_id
             WHERE x.status = 'active'
               AND x.dish_id IN (
                 SELECT a2.dish_id
                   FROM public.visible_place_associations_for_place(g.id) a2
                   JOIN dishes d2 ON d2.id = a2.dish_id AND d2.status = 'published'
               )
          ),
          ARRAY[]::text[]
        ) AS families,
        ${flavorsSelect},
        ${heatLevelsSelect},
        ${divergenceTiersSelect}
      FROM geo_entities g
      CROSS JOIN LATERAL public.visible_place_associations_for_place(g.id) a
      JOIN dishes d ON d.id = a.dish_id AND d.status = 'published'
      WHERE g.status = 'active'
      GROUP BY g.id, g.name, g.local_name, g.iso_code, g.entity_type, g.centroid
      ORDER BY g.name COLLATE "C"
    `);

    const places = (
      rows as unknown as {
        id: string;
        name: string;
        local_name: string | null;
        iso_code: string | null;
        entity_type: string;
        has_geometry: boolean;
        lat: number | null;
        lng: number | null;
        dishes: number;
        relationship_types: number;
        evidence_rank: number;
        families: string[] | null;
        flavors: string[] | null;
        heat_levels: string[] | null;
        divergence_tiers: number[] | null;
      }[]
    ).map((row) => ({
      // The place's SLUG, not its UUID.
      //
      // The page's rows are identified by this, and the same
      // identifier has to come out of the mock, the API and the
      // place's own route -- so it is the DERIVED slug
      // `/api/places/:slug` uses, not the row's UUID. A UUID would
      // work for the page but would not match what the mock and the
      // place route produce, and three shapes of the same identifier
      // is exactly the drift this endpoint is meant to prevent.
      id: slugifyPlace(row.name),
      name: row.name,
      localName: row.local_name,
      isoCode: row.iso_code,
      entityType: row.entity_type,
      lat: row.lat,
      lng: row.lng,
      dishes: row.dishes,
      relationshipTypes: row.relationship_types,
      evidence: EVIDENCE_BY_RANK[row.evidence_rank] ?? "unevidenced",
      families: row.families ?? [],
      flavors: row.flavors ?? [],
      heatLevels: row.heat_levels ?? [],
      divergenceTiers: (row.divergence_tiers ?? []).map(Number),
    }));

    return { places, count: places.length };
  });
}

/**
 * THE EVIDENCE STATE EACH RANK STANDS FOR.
 *
 * The ranks are the CASE's, and this is their inverse — so the page
 * cannot read a state the query did not produce.
 */
const EVIDENCE_BY_RANK: Record<number, string> = {
  4: "evidenced",
  3: "provisional",
  2: "research_pending",
  1: "unevidenced",
};
