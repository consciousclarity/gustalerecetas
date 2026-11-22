/**
 * GET /api/sources and GET /api/sources/:id
 *
 * WP-C4 (D21-5) — the LAST LEG of Journey 4.
 *
 * Journey 4 reads:
 *
 *   "Claim to evidence. Thread page, claim 4 'Curry reaches Japan
 *    through British contact', evidence label and source, SOURCE PAGE,
 *    other dishes and places that source supports."
 *
 * The thread page (WP-C4) renders the claim, its evidence label and
 * its source. The link from the source to the source's page was the
 * missing step, and without it the journey stops one click short of
 * the end: a reader can SEE that a claim has a source and cannot see
 * what that source supports.
 *
 * WHAT A SOURCE SUPPORTS
 * -----------------------
 *
 * A source supports a claim. A claim is a journey beat. So the dishes
 * a source supports are the dishes whose journey beats cite it, and
 * the PLACES are the places those beats happened in.
 *
 * The link is therefore:
 *
 *     sources
 *       <- dish_journey_beats.source_id
 *       <- dishes
 *       -> the place the beat happened in
 *
 * The place comes from `dish_journey_beats.place_name` (the beat's
 * own place) and, where a beat carries coordinates, from
 * `geo_entities`. A beat's place name is the place the claim is
 * ABOUT, which is the place the source supports the claim for.
 *
 * PUBLISHED DISHES ONLY
 * ---------------------
 *
 * The source page is a public page. A source that is cited by a
 * DRAFT dish must not expose that draft through the back door, so
 * the dish list is filtered to `status = 'published'` — exactly like
 * every other public list in this API.
 *
 * A SOURCE WITH NOTHING PUBLISHED
 * --------------------------------
 *
 * A source may be cited only by draft or unpublished material. That
 * is a real source that the public site has nothing to say about
 * yet. It returns 200 with an empty support list, not a 404: the
 * source EXISTS, and the empty list is the honest answer. The page
 * says "This source supports nothing published yet".
 */

import {
  db,
  dishes,
  dishJourneyBeats,
  geoEntities,
  sources,
} from "@gustale/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { slugifyPlace } from "./places.js";

/** The public shape of a source. */
function publicSource(row: typeof sources.$inferSelect) {
  return {
    id: row.id,
    title: row.title,
    sourceType: row.sourceType,
    authors: row.authors ?? [],
    year: row.year,
    publisher: row.publisher,
    url: row.url,
    archiveName: row.archiveName,
    archiveCatalogId: row.archiveCatalogId,
    doi: row.doi,
    isbn: row.isbn,
    citationText: row.citationText,
    language: row.language,
    reliability: row.reliability,
  };
}

/**
 * The dishes a source supports, with the claims that cite it.
 *
 * The claims come back with their place and their confidence, because
 * a source page that lists dishes without the claim it supports is
 * just a list.
 */
async function supportsForSource(sourceId: string) {
  const rows = await db
    .select({
      beatId: dishJourneyBeats.id,
      sequence: dishJourneyBeats.sequence,
      title: dishJourneyBeats.title,
      label: dishJourneyBeats.label,
      placeName: dishJourneyBeats.placeName,
      yearApprox: dishJourneyBeats.yearApprox,
      dateLabel: dishJourneyBeats.dateLabel,
      confidence: dishJourneyBeats.confidence,
      evidenceKind: dishJourneyBeats.evidenceKind,
      dishId: dishes.id,
      dishSlug: dishes.slug,
      dishName: dishes.canonicalName,
    })
    .from(dishJourneyBeats)
    .innerJoin(dishes, eq(dishes.id, dishJourneyBeats.dishId))
    .where(
      and(
        eq(dishJourneyBeats.sourceId, sourceId),
        eq(dishes.status, "published"),
      ),
    )
    .orderBy(dishes.canonicalName, dishJourneyBeats.sequence);

  // Group the claims by the dish they belong to.
  const byDish = new Map<
    string,
    { slug: string; name: string; claims: typeof rows }
  >();
  for (const r of rows) {
    const entry = byDish.get(r.dishId) ?? {
      slug: r.dishSlug,
      name: r.dishName,
      claims: [] as typeof rows,
    };
    entry.claims.push(r);
    byDish.set(r.dishId, entry);
  }

  const supportedDishes = [...byDish.entries()].map(([id, v]) => ({
    dishId: id,
    slug: v.slug,
    name: v.name,
    claims: v.claims.map((c) => ({
      beatId: c.beatId,
      sequence: c.sequence,
      title: c.title,
      label: c.label,
      placeName: c.placeName,
      yearApprox: c.yearApprox,
      dateLabel: c.dateLabel,
      confidence: c.confidence,
      evidenceKind: c.evidenceKind,
    })),
  }));

  // THE PLACES the source supports: the places the claims are about.
  //
  // Distinct on the place NAME, because the same place can be reached
  // through two dishes and through two beats, and a source page that
  // lists "Japan" three times is noise.
  const placeNames = new Map<string, number>();
  for (const r of rows) {
    placeNames.set(r.placeName, (placeNames.get(r.placeName) ?? 0) + 1);
  }

  // Where the place has a real geometry, the reader can go to the
  // place page. The geo entity is matched on the NAME, which is how
  // the atlas itself links a place to its dishes.
  //
  // `inArray` and not a hand-built `IN (...)`: a hand-built one with a
  // single value produces `IN $1` with the scalar, which is a SQL
  // error, not a one-element list. `inArray` handles the empty case
  // and the single case correctly.
  const geoRows = placeNames.size
    ? await db
        .select({
          id: geoEntities.id,
          name: geoEntities.name,
        })
        .from(geoEntities)
        .where(inArray(geoEntities.name, [...placeNames.keys()]))
    : [];

  const geoByName = new Map(geoRows.map((g) => [g.name, g]));

  const supportedPlaces = [...placeNames.entries()]
    .map(([name, claimCount]) => {
      const geo = geoByName.get(name);
      return {
        name,
        claimCount,
        // The slug is DERIVED from the name, exactly as the place
        // page derives it, so the link from a source to a place lands
        // on the place page and not on a 404.
        slug: geo ? slugifyPlace(name) : null,
        geoEntityId: geo?.id ?? null,
      };
    })
    .sort(
      (a, b) => b.claimCount - a.claimCount || a.name.localeCompare(b.name),
    );

  return { supportedDishes, supportedPlaces };
}

export async function registerSourceRoutes(app: FastifyInstance) {
  /**
   * GET /api/sources
   *
   * The index. It lists the sources that support at least one
   * PUBLISHED claim, because a source the public site cannot cite is
   * not part of the public story.
   */
  app.get("/api/sources", async () => {
    const rows = await db
      .select({
        source: sources,
        supportCount: sql<number>`count(DISTINCT ${dishJourneyBeats.dishId})::int`,
      })
      .from(sources)
      .innerJoin(dishJourneyBeats, eq(dishJourneyBeats.sourceId, sources.id))
      .innerJoin(dishes, eq(dishes.id, dishJourneyBeats.dishId))
      .where(eq(dishes.status, "published"))
      .groupBy(sources.id)
      .orderBy(sources.title);

    return {
      total: rows.length,
      sources: rows.map((r) => ({
        ...publicSource(r.source),
        supportCount: r.supportCount,
      })),
    };
  });

  /**
   * GET /api/sources/:id
   *
   * One source, and everything it supports.
   */
  app.get<{ Params: { id: string } }>(
    "/api/sources/:id",
    async (request, reply) => {
      const { id } = request.params;

      const row = await db
        .select()
        .from(sources)
        .where(eq(sources.id, id))
        .limit(1);

      const found = row[0];
      if (!found) {
        return reply.code(404).send({ error: "source not found" });
      }

      const { supportedDishes, supportedPlaces } = await supportsForSource(id);

      return {
        source: publicSource(found),
        // The source's own row is guaranteed: the 404 above returned
        // when it was not there.
        supportedDishes,
        supportedPlaces,
        totals: {
          dishes: supportedDishes.length,
          places: supportedPlaces.length,
          claims: supportedDishes.reduce((n, d) => n + d.claims.length, 0),
        },
      };
    },
  );
}
