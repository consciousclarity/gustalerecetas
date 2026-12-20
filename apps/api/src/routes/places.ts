/**
 * GET /api/places/:slug — the dishes associated with a PLACE, grouped
 * by relationship type.
 *
 * WHY THIS EXISTS
 *
 * The brief's §5 (D3) makes a place a first-class thing: a dish is
 * associated with places and communities, the association carries a
 * relationship type, and a reader browsing a place must see the
 * dishes that are associated with it — grouped by WHAT KIND of
 * association, not as one undifferentiated list.
 *
 * The P4 acceptance criterion says:
 *
 *   > The place page heads "Dishes associated with this place" and
 *   > groups by relationship type; a shared dish appears under every
 *   > relevant published association and counts once per result set.
 *
 * So the shape is:
 *
 *   {
 *     place: { slug, name, localName, isoCode, entityType, ... },
 *     groups: [
 *       { relationship: "historical_emergence", label: "...",
 *         dishes: [ { slug, canonicalName, ... } ] },
 *       ...
 *     ],
 *     counts: { dishes: N, groups: M }
 *   }
 *
 * A dish that is associated with the place under TWO relationship
 * types appears under BOTH — that is what "appears under every relevant
 * published association" means — and it counts ONCE in `counts.dishes`,
 * because the count is of DISTINCT dishes.
 *
 * THE PUBLICATION RULE
 *
 * Only PUBLISHED associations are served, and only for dishes that are
 * themselves published. The rule is the SAME predicate the atlas route
 * uses (ADR-004 D8.2), so a dish cannot be visible on the place page
 * and invisible on its own page.
 *
 * THE SLUG
 *
 * `geo_entities` has no slug column, so the slug is derived from the
 * place's NAME: lower-cased, with the accents folded and the
 * punctuation reduced to single hyphens. "Côte d'Ivoire" becomes
 * "cote-d-ivoire". The ISO code is accepted as an alternative, because
 * "CI" is what a reader types.
 *
 * The slug is DERIVED, not stored, so a place whose name changes
 * changes its URL — which is a real cost, and the reason this is
 * derived rather than invented: it needs no migration and no
 * backfill, and the ISO code remains a stable alternative.
 */

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { httpError } from "../errors.js";
import { slugParamSchema } from "../schemas/common.js";

// The relationship types, in presentation order, with the labels the
// place page uses.
//
// The ORDER is presentation metadata and never implies that one
// association is better evidenced than another — the evidence badge on
// each dish says that.
// The canonical order of the relationship types.
//
// It is PRESENTATION metadata: a reader scanning the groups needs a
// consistent order, and it never implies that one association is
// better evidenced than another. The evidence badge says that.
const RELATIONSHIP_ORDER = [
  "historical_emergence",
  "established_tradition",
  "regional_adaptation",
  "later_introduction",
  "earliest_documentation",
  "legacy_unreviewed",
];

const RELATIONSHIP_LABELS: Record<string, string> = {
  historical_emergence: "Historical emergence",
  established_tradition: "Established tradition",
  regional_adaptation: "Regional adaptation",
  later_introduction: "Later introduction",
  earliest_documentation: "Earliest documentation",
  // WP-B2. The blueprint's public vocabulary is FOUR labels, and this
  // group is not one of the six relationship types — it is the set of
  // rows carried over from the legacy places & traditions list, which
  // no source supports. "Unverified" is the word the blueprint uses
  // for exactly that state, so the group heading says it and the badge
  // on each row says it too. "Unreviewed legacy association" said
  // "legacy" twice over and never told the reader how sure it is.
  legacy_unreviewed: "Unverified associations",
};

/**
 * The slug of a place name.
 *
 * The accents are folded with the SQL side's unaccent(), which is not
 * available on every PostgreSQL build, so the folding is done here in
 * TypeScript instead — the slug is then the same whatever the database
 * has installed.
 */
export function slugifyPlace(name: string): string {
  return (
    name
      .normalize("NFD")
      // Strip the combining marks the normalisation produced.
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/['’]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
  );
}

export function registerPlaceRoutes(app: FastifyInstance): void {
  /**
   * GET /api/places
   *
   * The places that have PUBLISHED associations.
   *
   * The place page's static paths come from here. A place with no
   * published association has nothing to show — the page would be a
   * heading and an empty list — so it does not get a page.
   *
   * This is NOT the same list as the legacy "countries" directory, which
   * is built from the dishes' origin fields. That directory lists
   * 180-odd places, most of which have no association at all. This
   * lists the places a reader can actually browse associations for.
   */
  app.get("/api/places", async (request) => {
    const rows = await db.execute(sql`
      SELECT
        g.name,
        g.local_name,
        g.iso_code,
        g.entity_type,
        count(DISTINCT a.dish_id)::int AS dishes,
        count(DISTINCT a.relationship_type)::int AS relationship_types
      FROM geo_entities g
      CROSS JOIN LATERAL public.visible_place_associations_for_place(g.id) a
      JOIN dishes d ON d.id = a.dish_id AND d.status = 'published'
      WHERE g.status = 'active'
      GROUP BY g.id, g.name, g.local_name, g.iso_code, g.entity_type
      ORDER BY g.name
    `);

    const places = (
      rows as unknown as {
        name: string;
        local_name: string | null;
        iso_code: string | null;
        entity_type: string;
        dishes: number;
        relationship_types: number;
      }[]
    ).map((row) => ({
      slug: slugifyPlace(row.name),
      name: row.name,
      localName: row.local_name,
      isoCode: row.iso_code,
      entityType: row.entity_type,
      dishes: row.dishes,
      relationshipTypes: row.relationship_types,
    }));

    return { places, count: places.length };
  });

  /**
   * GET /api/places/:slug
   *
   * The place, and the dishes associated with it, grouped by
   * relationship type.
   */
  app.get("/api/places/:slug", async (request) => {
    const { slug } = slugParamSchema.parse(request.params);

    // Resolve the place by its derived slug OR by its ISO code.
    //
    // Both are needed: the slug is what a URL carries, and the ISO
    // code is what a reader types.
    // Resolve the place.
    //
    // The slug is DERIVED from the name, and the derivation is done in
    // TypeScript — because the database's `unaccent()` is only present
    // when the extension is installed, and the slug must be the same
    // everywhere.
    //
    // So the query asks for the candidates (the ISO code match, and
    // every active place whose slugified name could match) and the
    // TypeScript compares. The candidate set is small: the ISO match
    // is exact, and the name match is a LIKE on the slug's first
    // characters.
    const placeRows = await db.execute(sql`
      SELECT
        g.id,
        g.name,
        g.local_name,
        g.iso_code,
        g.entity_type,
        g.subdivision_type,
        g.dissolved,
        g.centroid IS NOT NULL AS has_geometry,
        ST_Y(g.centroid::geometry)::float8 AS lat,
        ST_X(g.centroid::geometry)::float8 AS lng
      FROM geo_entities g
      WHERE g.status = 'active'
        AND (
          lower(g.iso_code) = lower(${slug})
          OR lower(g.name) = ${slug}
          OR lower(g.name) LIKE ${`${slug.replace(/-/g, " ")}%`}
          OR lower(g.name) LIKE ${`${slug}%`}
        )
      LIMIT 25
    `);

    const candidates = placeRows as unknown as {
      id: string;
      name: string;
      local_name: string | null;
      iso_code: string | null;
      entity_type: string;
      subdivision_type: string | null;
      dissolved: string | null;
      has_geometry: boolean;
      lat: number | null;
      lng: number | null;
    }[];

    // The EXACT slug match wins. The ISO code is an alternative, so
    // "CI" finds Côte d'Ivoire.
    const place =
      candidates.find((c) => slugifyPlace(c.name) === slug) ??
      candidates.find((c) => c.iso_code?.toLowerCase() === slug.toLowerCase());

    if (!place) {
      throw httpError(404, "not_found", "Place not found");
    }

    // The dishes associated with the place, with the relationship that
    // associates them.
    //
    // The dish must be PUBLISHED and the association must be VISIBLE.
    //
    // The predicate is the one definition (ADR-004 D8.2), so the place
    // page and the dish page cannot disagree about which associations
    // exist.
    const associationRows = await db.execute(sql`
      SELECT
        a.relationship_type,
        d.slug,
        d.canonical_name,
        d.short_description,
        d.view_count,
        a.evidence_status,
        a.dispute_state,
        a.research_outcome
      FROM public.visible_place_associations_for_place(${place.id}) a
      JOIN dishes d ON d.id = a.dish_id
      ORDER BY a.relationship_type, d.canonical_name
    `);

    const associations = associationRows as unknown as {
      relationship_type: string;
      slug: string;
      canonical_name: string;
      short_description: string | null;
      view_count: number;
      evidence_status: string;
      dispute_state: string | null;
      research_outcome: string | null;
    }[];

    // Group by relationship type, in the presentation order.
    const groups: {
      relationship: string;
      label: string;
      dishes: {
        slug: string;
        canonicalName: string;
        shortDescription: string | null;
        viewCount: number;
        evidence: {
          status: string;
          dispute: string | null;
          research: string | null;
        };
      }[];
    }[] = [];

    const ordered = [
      ...RELATIONSHIP_ORDER,
      ...associations
        .map((a) => a.relationship_type)
        .filter((r) => !RELATIONSHIP_ORDER.includes(r)),
    ].filter((r, i, all) => all.indexOf(r) === i);

    for (const relationship of ordered) {
      const dishes = associations
        .filter((a) => a.relationship_type === relationship)
        .map((a) => ({
          slug: a.slug,
          canonicalName: a.canonical_name,
          shortDescription: a.short_description,
          viewCount: a.view_count,
          evidence: {
            status: a.evidence_status,
            dispute: a.dispute_state,
            research: a.research_outcome,
          },
        }));
      if (dishes.length === 0) continue;
      groups.push({
        relationship,
        label: RELATIONSHIP_LABELS[relationship] ?? relationship,
        dishes,
      });
    }

    // The count is of DISTINCT dishes. A dish associated under two
    // relationship types appears in both groups but counts once.
    const distinctDishes = new Set(associations.map((a) => a.slug)).size;

    // THE THREADS THROUGH THIS PLACE.
    //
    // A thread (the blueprint's word for what the data calls a lineage)
    // passes through a place when a dish associated with that place
    // belongs to the thread. The count is of DISTINCT threads, not of
    // dishes: three stuffed-leaf dishes from three different places are
    // three dishes on the map but ONE thread, and a reader asking "how
    // much food history passes through here?" wants the answer "one
    // thread", not "three dishes".
    //
    // The link is `dish_lineages` — the dish→thread table — joined to
    // the place's own associations. `lineages` is a curated taxonomy
    // table with no status column: every thread in it is published by
    // definition. Only the DISH's status matters, and it is applied
    // here.
    const threadRows = await db.execute(sql`
      SELECT
        l.slug,
        l.name,
        count(DISTINCT a.dish_id)::int AS dishes
      FROM public.visible_place_associations_for_place(${place.id}) a
      JOIN dishes d ON d.id = a.dish_id AND d.status = 'published'
      JOIN dish_lineages dl ON dl.dish_id = d.id
      JOIN lineages l ON l.id = dl.lineage_id
      GROUP BY l.slug, l.name
      ORDER BY count(DISTINCT a.dish_id) DESC, l.name
    `);

    const threads = (
      threadRows as unknown as {
        slug: string;
        name: string;
        dishes: number;
      }[]
    ).map((row) => ({
      slug: row.slug,
      name: row.name,
      dishes: row.dishes,
    }));

    // ── The historic venues here ───────────────────────────────────────
    //
    // A venue belongs to a place through the DISH: the venue is a row
    // on a dish, and the dish is associated with the place. So the
    // venue list is the venues of the place's ASSOCIATED dishes -- not
    // a text match on the venue's own `place_label`.
    //
    // The text match was tried and rejected: `dish_venues.place_label`
    // holds a street address ("12 quai du Port, 13002 Marseille"), and
    // only 4 of the 23 published venues have a label that begins with
    // a `geo_entities` name. So a label match would show FOUR venues
    // and silently hide nineteen, and the page would claim a place
    // carries no venues when it carries nine.
    //
    // The association is the record's own link, so it is the one used.
    // The dish's name rides with the venue, because a venue with no
    // dish attached to it is a claim about a business with nothing
    // behind it on this page.
    const venueRows = await db.execute(sql`
      SELECT
        v.name,
        v.place_label,
        v.role,
        v.years_label,
        d.slug AS dish_slug,
        d.canonical_name AS dish_name
      FROM public.visible_place_associations_for_place(${place.id}) a
      JOIN dishes d ON d.id = a.dish_id AND d.status = 'published'
      JOIN dish_venues v ON v.dish_id = d.id
      ORDER BY v.name, d.canonical_name
    `);

    const venues = (
      venueRows as unknown as {
        name: string;
        place_label: string | null;
        role: string | null;
        years_label: string | null;
        dish_slug: string | null;
        dish_name: string | null;
      }[]
    ).map((row) => ({
      name: row.name,
      place: row.place_label,
      years: row.years_label,
      role: row.role,
      dishSlug: row.dish_slug,
      dishName: row.dish_name,
    }));

    return {
      place: {
        slug: slugifyPlace(place.name),
        name: place.name,
        localName: place.local_name,
        isoCode: place.iso_code,
        entityType: place.entity_type,
        subdivisionType: place.subdivision_type,
        // A historical state carries the date it ended. `dissolved` is
        // NULL for a place still in existence, and the page says
        // "still in existence" -- it must not print a date it does
        // not have.
        dissolved: place.dissolved,
        lat: place.has_geometry ? place.lat : null,
        lng: place.has_geometry ? place.lng : null,
      },
      groups,
      venues,
      threads,
      counts: {
        dishes: distinctDishes,
        groups: groups.length,
        threads: threads.length,
      },
    };
  });
}
