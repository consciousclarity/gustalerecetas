import {
  categories,
  db,
  dishCategories,
  dishes,
  dishRelationsPublic,
  geoEntities,
} from "@gustale/db";
import { and, asc, desc, eq, or, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { httpError } from "../errors.js";
import { slugParamSchema } from "../lib/dish-helpers.js";

export function registerDishRelationsRoute(app: FastifyInstance): void {
  // ─── Related dishes (the food-genealogy network) ─────────────────────
  // GET /api/dishes/:slug/relations
  //
  // Returns the curated relations for a dish, grouped by relation_type
  // and ordered by strength descending. Each entry includes the related
  // dish's slug + name + cuisine slug + country name so the UI can render
  // a card without a second request.
  //
  // Anonymous-readable. Only published dishes appear on the other end of
  // the edge (drafts/archived are filtered out so we don't leak WIP).
  app.get("/api/dishes/:slug/relations", async (request, _reply) => {
    const { slug } = slugParamSchema.parse(request.params);

    // 1) Resolve the source dish → id.
    //    PUBLISHED ONLY, like every other public route of a dish. A draft
    //    answers 404, so a prepared page cannot be found through its
    //    connections.
    const src = await db
      .select({ id: dishes.id })
      .from(dishes)
      .where(and(eq(dishes.slug, slug), eq(dishes.status, "published")))
      .limit(1);
    if (src.length === 0 || !src[0]) {
      throw httpError(404, "not_found", "Dish not found");
    }
    const sourceId = src[0].id;

    // 2) Pull all outgoing relations + the related dish summary + its
    //    cuisine (primary category) + country (origin geo).
    //
    // We LEFT JOIN categories and geo_entities to surface the related
    // dish's cuisine/region in one round trip. Filtering on
    // `dishes.status = 'published'` keeps unpublished siblings out.
    // GUS-224 Option B: `dish_relations` now holds ONE directed row per
    // relation. The inverse is derived for SYMMETRIC types only, and
    // quarantined rows are excluded from the public view. Reading through
    // `dish_relations_public` gives both behaviours in one place.
    //
    //   dish_relations_public = dish_relations_symmetric WHERE status='active'
    //   dish_relations_symmetric emits the inverse for symmetric types only
    //
    // A directional type (ancestor, diaspora) therefore appears exactly once,
    // in its true direction - never mirrored.
    const rows = await db
      // DISTINCT ON the source row: the view emits a symmetric relation
      // twice (the row and its inverse) and both match the WHERE clause
      // below. De-duplicating on the source row id keeps each relation
      // once, in its true direction.
      .select({
        relationId: sql<string>`${dishRelationsPublic.sourceRowId}`,
        relationType: sql<string>`${dishRelationsPublic.relationType}`,
        reason: dishRelationsPublic.reason,
        strength: dishRelationsPublic.strength,
        toDishId: sql<string>`CASE WHEN ${dishRelationsPublic.fromDishId} = ${sourceId}
                                    THEN ${dishRelationsPublic.toDishId}
                                    ELSE ${dishRelationsPublic.fromDishId} END`,
        toDishSlug: dishes.slug,
        toDishName: dishes.canonicalName,
        toDishShortDescription: dishes.shortDescription,
        toDishOriginName: geoEntities.name,
        toDishOriginIso: geoEntities.isoCode,
        toCuisineSlug: categories.slug,
        toCuisineName: categories.name,
      })
      .from(dishRelationsPublic)
      // `toDishId` in the view is the OTHER end of the relation relative
      // to the requested dish: the view's `to_dish_id` when the relation
      // points away from the source, and its `from_dish_id` when it points
      // at the source. `relatedDishId` is resolved with the same CASE.
      .innerJoin(
        dishes,
        eq(
          dishes.id,
          sql`CASE WHEN ${dishRelationsPublic.fromDishId} = ${sourceId}
                   THEN ${dishRelationsPublic.toDishId}
                   ELSE ${dishRelationsPublic.fromDishId} END`,
        ),
      )
      .leftJoin(geoEntities, eq(dishes.originGeoId, geoEntities.id))
      // Only the primary cuisine category — secondary dish-types would
      // muddy the "what cuisine is this?" answer the UI needs.
      .leftJoin(
        dishCategories,
        and(
          eq(dishCategories.dishId, dishes.id),
          eq(dishCategories.isPrimary, true),
        ),
      )
      .leftJoin(categories, eq(dishCategories.categoryId, categories.id))
      // The relation may point AT this dish (the descendant side of an
      // 'ancestor' relation) or FROM it. The old storage kept both
      // directions as separate rows, so querying only `from_dish_id`
      // worked. Under Option B there is ONE directed row per relation, so
      // the query must consider both ends.
      //
      // The view emits the inverse ONLY for symmetric types, so a
      // directional relation appears exactly once — in its true
      // direction. For a SYMMETRIC type the view emits both the row and
      // its inverse, and both match this query, so the result is
      // de-duplicated by `source_row_id` (DISTINCT ON). The relation is
      // reported once, with `relatedDishId` = the other end.
      .where(
        and(
          or(
            eq(dishRelationsPublic.fromDishId, sourceId),
            eq(dishRelationsPublic.toDishId, sourceId),
          ),
          eq(dishes.status, "published"),
        ),
      )
      .orderBy(desc(dishRelationsPublic.strength), asc(dishes.canonicalName));

    // 3) Group by relation_type for the UI. Within each group, sort
    //    is already correct (by strength desc, then name asc).
    type RelatedRow = {
      slug: string;
      name: string;
      shortDescription: string | null;
      cuisineSlug: string | null;
      cuisineName: string | null;
      countryName: string | null;
      isoCode: string | null;
      relationId: string;
      relationType: string;
      reason: string | null;
      strength: number;
    };

    // De-duplicate by source relation row. The view emits a SYMMETRIC
    // relation twice (the row and its inverse) and both match the WHERE
    // clause above, so the same relation can arrive twice. A DIRECTIONAL
    // relation arrives once - its inverse is deliberately not emitted.
    //
    // The relation set per dish is tiny (<= ~12 rows), so an in-memory
    // de-duplication is simpler and clearer than a DISTINCT ON subquery.
    const seenRelations = new Set<string>();
    const grouped: Record<string, RelatedRow[]> = {};
    for (const r of rows) {
      if (seenRelations.has(r.relationId)) continue;
      seenRelations.add(r.relationId);
      const bucket = grouped[r.relationType] ?? [];
      bucket.push({
        slug: r.toDishSlug,
        name: r.toDishName,
        shortDescription: r.toDishShortDescription,
        cuisineSlug: r.toCuisineSlug,
        cuisineName: r.toCuisineName,
        countryName: r.toDishOriginName,
        isoCode: r.toDishOriginIso,
        relationId: r.relationId,
        relationType: r.relationType,
        reason: r.reason,
        strength: r.strength,
      });
      grouped[r.relationType] = bucket;
    }

    return {
      sourceSlug: slug,
      totalRelations: rows.length,
      relationsByType: grouped,
    };
  });
}
