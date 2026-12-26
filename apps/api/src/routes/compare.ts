/**
 * THE COMPARISON ROUTE — two dishes, side by side.
 *
 * WHY THIS ROUTE EXISTS
 * ---------------------
 * The atlas shows one dish at a time. But the interesting question a
 * reader has about a dish is rarely "tell me about this dish" — it is
 * "how is THIS different from THAT?" Two soups from the same family,
 * two cousins of one broth, two dishes that share a rempah base but
 * diverge everywhere else.
 *
 * The answer to that question is not a field on either dish. It is a
 * RELATIONSHIP, and a relationship has two ends. So this is a route
 * with two parameters and a payload that describes both ends plus the
 * relationship between them.
 *
 * WHY IT IS STANDALONE
 * --------------------
 * The response is SELF-CONTAINED: everything the UI needs for both
 * dishes is in one payload. That is deliberate. A per-dish route
 * (`/api/dishes/:slug/compare?to=`) would make the client fetch two
 * documents and join them, which means the comparison logic ends up
 * split between the server (what is a shared ingredient?) and the
 * client (how is a shared ingredient rendered?). One payload, one
 * place for the logic.
 *
 * It also means the route can become an SSR route later with a
 * ONE-FILE switch: the shape is already what a page needs, and the
 * page's data loader can call this same function. No reshaping.
 *
 * THE VERDICT — FOUR KINDS OF "RELATED", NOT ONE
 * ---------------------------------------------
 * This is the part that has to be right, because "related" is the
 * word that flattens a distinction the editorial model works hard to
 * keep.
 *
 * The schema carries FOUR different relationships, and they mean
 * genuinely different things:
 *
 *   1. DOCUMENTED LINEAGE — the two dishes share a lineage CONCEPT
 *      (`dish_lineages` → `lineages`), and at least one of them is
 *      attached to it with a role that asserts DESCENT (`ancestor`,
 *      `descendant`, `regional_variant`, `adaptation`, `fusion`,
 *      `diaspora_adaptation`, `trade_route_spread`, `colonial_spread`).
 *      A shared concept alone is not enough — see (3).
 *
 *   2. PARALLEL / CONVERGENT EVOLUTION — the two dishes share a lineage
 *      concept, but the roles are `cousin`, `parallel_evolution`,
 *      `technique_relative`, `ingredient_relative` or
 *      `possible_influence`. This says: these dishes are RELATED but
 *      the data does NOT claim one descends from the other. Tom Yum's
 *      link to `curry-spiced-stew` is exactly this — a parallel hot
 *      sour broth tradition, not a descent claim. Rendering it as
 *      "descendant" would be a lie; rendering it as "merely similar"
 *      would throw away the connection the editor recorded.
 *
 *   3. SHARED LINEAGE CONCEPT, NO DESCENT CLAIM — the two dishes
 *      share a lineage concept and BOTH are attached to it only with
 *      weak roles (`uncertain`) or with weak confidence. The concept is
 *      shared; the descent is NOT asserted. This is a genuinely
 *      different statement from (1) and from (2), and the payload keeps
 *      it separate rather than rounding it up to "related".
 *
 *   4. SHARED FAMILY / UNCONNECTED — `dish_relations` + its vocabulary.
 *      A `family` relation is a CLASSIFICATION ("both are soups"), not
 *      a link between two dishes. A `resembles`/`similar_technique`
 *      relation is a LIKENESS, not a shared history. And when there is
 *      no lineage and no relation at all, the dishes are UNCONNECTED in
 *      the editorial sense — they may still share ingredients, but
 *      nothing in the database claims a relationship.
 *
 * The verdict therefore reports a `kind` discriminator, and the UI is
 * expected to render each kind differently. That is the whole point of
 * the section.
 *
 * WHAT THE READER NEVER SEES
 * --------------------------
 * The same contract as the depth route: no source keys, no internal
 * ids, no file paths, no meta-commentary about the research apparatus.
 * `source_locator` and `sources.citation_text` are NOT returned — they
 * are the research's own pointers into a capture, and the reader has no
 * way to resolve them. `scripts/lib/bundle_reader_text.py` is the
 * authoritative guard on that contract.
 */

import { db, dishes, geoEntities } from "@gustale/db";
import { eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { httpError } from "../errors.js";
import {
  loadCompareAnatomy,
  loadCompareCulture,
  loadCompareJourney,
  loadCompareLineages,
  loadCompareRelations,
  loadCompareVenues,
} from "../lib/compare-depth-queries.js";
import {
  loadCompareCovers,
  loadCompareFamilies,
  loadCompareIngredientsAndCategories,
  loadCompareNames,
  loadComparePlaces,
} from "../lib/compare-profile-queries.js";
import {
  buildCompareDepth,
  type CompareResponse,
  type CompareSummary,
  computeCompareVerdict,
  diffVocabulary,
} from "../lib/compare-types.js";
import { readCompareDivergence } from "../lib/dish-divergence.js";

export type {
  CompareAnatomyPart,
  CompareCitation,
  CompareCover,
  CompareCultureItem,
  CompareDepth,
  CompareDiff,
  CompareJourneyBeat,
  CompareJourneyMovement,
  CompareLineageEntry,
  CompareRelationEntry,
  CompareResponse,
  CompareSourceStats,
  CompareSummary,
  CompareVenue,
  CompareVerdict,
  CompareVocabularyItem,
} from "../lib/compare-types.js";

// ─── The request ────────────────────────────────────────────────────────

const compareQuerySchema = z.object({
  a: z.string().trim().min(1, "a is required").max(120),
  b: z.string().trim().min(1, "b is required").max(120),
});

// ─── The route ─────────────────────────────────────────────────────────

export function registerCompareRoutes(app: FastifyInstance): void {
  // GET /api/compare?a=<slug>&b=<slug>
  //
  // Unknown slug → 404. Same slug → 400. A shallow dish → 200 with
  // empty depth arrays, because a dish without depth is still a dish
  // a reader may want to compare.
  app.get("/api/compare", async (request) => {
    const { a: slugA, b: slugB } = compareQuerySchema.parse(request.query);

    // A dish compared with ITSELF is not a comparison. Returning a
    // diff of a thing against itself would show every ingredient as
    // "shared" and every other as "unique to A" and "unique to B" at
    // once — which is worse than saying no. The two sides are also
    // labelled A and B throughout the payload, so identical slugs
    // would silently mislabel the same dish as two.
    if (slugA === slugB) {
      throw httpError(400, "same_dish", "Pick two different dishes to compare");
    }

    // ── The two dishes ────────────────────────────────────────────────
    const dishRows = await db
      .select({
        id: dishes.id,
        slug: dishes.slug,
        // The dish's NAME lives in `dish_names` — a dish has an
        // endonym, a romanisation and a common name, and the route
        // reads them below. `canonical_name` is the fallback for a dish
        // that has no name row yet.
        canonicalName: dishes.canonicalName,
        shortDescription: dishes.shortDescription,
        originName: geoEntities.name,
        originDateEarliest: dishes.originDateEarliest,
        originDateLatest: dishes.originDateLatest,
        status: dishes.status,
      })
      .from(dishes)
      .leftJoin(geoEntities, eq(dishes.originGeoId, geoEntities.id))
      .where(inArray(dishes.slug, [slugA, slugB]));

    const bySlug = new Map(dishRows.map((d) => [d.slug, d]));
    const dishA = bySlug.get(slugA);
    const dishB = bySlug.get(slugB);

    // A draft is not a dish a reader may see, so it is "not found"
    // here for the same reason the depth route treats it as not found.
    if (dishA?.status !== "published") {
      throw httpError(404, "not_found", "Dish not found");
    }
    if (dishB?.status !== "published") {
      throw httpError(404, "not_found", "Dish not found");
    }

    const dishIds = [dishA.id, dishB.id];

    const { nativeNameByDish, displayNameByDish } =
      await loadCompareNames(dishIds);
    const familyByDish = await loadCompareFamilies(dishIds);
    const placesByDish = await loadComparePlaces(dishIds);
    const coverByDish = await loadCompareCovers(dishIds);
    const {
      cultureRows,
      cultureTranslationById,
      cultureByDish,
      cultureSourceByDish,
    } = await loadCompareCulture(dishIds);
    const venuesByDish = await loadCompareVenues(dishIds);
    const { beatsByDish, movementsByDish } = await loadCompareJourney(dishIds);
    const anatomyByDish = await loadCompareAnatomy(dishIds);
    const { ingredientsByDish, categoriesByDish } =
      await loadCompareIngredientsAndCategories(dishIds);
    const lineageByConcept = await loadCompareLineages(
      dishIds,
      dishA.id,
      dishB.id,
      cultureSourceByDish,
    );
    const relations = await loadCompareRelations(dishIds, dishA.id, dishB.id);
    const verdict = computeCompareVerdict(lineageByConcept, relations);
    const divergence = await readCompareDivergence(dishA.id, dishB.id);

    // ── The summaries ─────────────────────────────────────────────────
    const summaryFor = (
      dish: typeof dishA,
      depthItems: number,
    ): CompareSummary => ({
      slug: dish.slug,
      name: displayNameByDish.get(dish.id) ?? dish.canonicalName,
      nativeName: nativeNameByDish.get(dish.id) ?? null,
      shortDescription: dish.shortDescription,
      family: familyByDish.get(dish.id) ?? null,
      originLocation: dish.originName ?? null,
      originDateEarliest: dish.originDateEarliest,
      originDateLatest: dish.originDateLatest,
      places: placesByDish.get(dish.id) ?? [],
      cover: coverByDish.get(dish.id) ?? null,
      depthAvailable: depthItems > 0,
    });

    const cultureA = cultureByDish.get(dishA.id) ?? [];
    const cultureB = cultureByDish.get(dishB.id) ?? [];
    const venuesA = venuesByDish.get(dishA.id) ?? [];
    const venuesB = venuesByDish.get(dishB.id) ?? [];
    const beatsA = beatsByDish.get(dishA.id) ?? [];
    const beatsB = beatsByDish.get(dishB.id) ?? [];
    const movementsA = movementsByDish.get(dishA.id) ?? [];
    const movementsB = movementsByDish.get(dishB.id) ?? [];

    // ── The diffs ─────────────────────────────────────────────────────
    const ingredientItemsA = ingredientsByDish.get(dishA.id) ?? [];
    const ingredientItemsB = ingredientsByDish.get(dishB.id) ?? [];
    const categoryItemsA = categoriesByDish.get(dishA.id) ?? [];
    const categoryItemsB = categoriesByDish.get(dishB.id) ?? [];

    // The buckets are named by OWNER, not by argument position, so B's
    // diff is computed with A first. Swapping the arguments would put
    // B's own ingredients in `uniqueToA` and the page would print
    // them under the heading "Only in A".
    const ingredientDiffA = diffVocabulary(ingredientItemsA, ingredientItemsB);
    const ingredientDiffB = diffVocabulary(ingredientItemsA, ingredientItemsB);
    const categoryDiffA = diffVocabulary(categoryItemsA, categoryItemsB);
    const categoryDiffB = diffVocabulary(categoryItemsA, categoryItemsB);

    // ── The overlaps ──────────────────────────────────────────────────
    //
    // Culture overlaps are matched on the SOURCE, because two culture
    // rows about the same source are the same claim about the same
    // evidence. Journey overlaps are matched on the DATE LABEL, because
    // a beat is a claim about a moment and two dishes can both have a
    // beat about the same period without sharing a source.
    const cultureOverlap: CompareResponse["overlap"]["culture"] = [];
    const sourceIdsB = cultureSourceByDish.get(dishB.id) ?? new Set<string>();
    for (const row of cultureRows) {
      if (row.dishId !== dishA.id) continue;
      if (!sourceIdsB.has(row.sourceId)) continue;
      const tr = cultureTranslationById.get(row.id);
      cultureOverlap.push({
        label: tr?.label ?? row.label,
        sourceId: row.sourceId,
      });
    }

    const journeyOverlap: CompareResponse["overlap"]["journey"] = [];
    const dateLabelsB = new Set(
      beatsB.map((b) => (b.dateLabel ?? "").toLowerCase()).filter(Boolean),
    );
    for (const beat of beatsA) {
      const key = (beat.dateLabel ?? "").toLowerCase();
      if (key && dateLabelsB.has(key)) {
        journeyOverlap.push({ label: beat.label, dateLabel: beat.dateLabel });
      }
    }

    const response: CompareResponse = {
      a: summaryFor(dishA, cultureA.length + venuesA.length + beatsA.length),
      b: summaryFor(dishB, cultureB.length + venuesB.length + beatsB.length),
      verdict,
      divergence,
      ingredients: { a: ingredientDiffA, b: ingredientDiffB },
      categories: { a: categoryDiffA, b: categoryDiffB },
      depth: {
        a: buildCompareDepth(
          cultureA,
          venuesA,
          beatsA,
          movementsA,
          anatomyByDish.get(dishA.id) ?? [],
        ),
        b: buildCompareDepth(
          cultureB,
          venuesB,
          beatsB,
          movementsB,
          anatomyByDish.get(dishB.id) ?? [],
        ),
      },
      overlap: {
        ingredients: ingredientDiffA.shared.map((i) => i.slug),
        categories: categoryDiffA.shared.map((i) => i.slug),
        culture: cultureOverlap,
        journey: journeyOverlap,
      },
    };

    return response;
  });
}
