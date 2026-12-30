/**
 * Lineage endpoints — dish ancestry, migration, transformation, influence.
 *
 * A lineage is the story of how a dish idea travels across regions,
 * generations, and cultures. Distinct from /families (form) and from
 * cuisine (region). Lineages are graph-shaped: chains, clusters,
 * cousins, fusions. Each lineage supports an explicit `confidenceLevel`
 * to keep us honest about what we know vs. what we infer.
 *
 * - GET  /api/lineages           list all lineages with summary stats
 *   Query params (all optional):
 *     - search          free-text on name / short description
 *     - origin          filter by an origin region (case-insensitive substring)
 *     - technique       filter by a technique (case-insensitive substring)
 *     - historicalForce filter by one of the historicalForce enum values
 *     - confidence      filter by confidence level
 *
 * - GET  /api/lineages/:slug     one lineage + all its dishes, grouped by role
 *
 * Response shape (list):
 *   {
 *     lineages: LineageSummary[],
 *     totalLineages: number,
 *     totalDishes: number,        // distinct dish count across all lineages
 *     totalRelations: number,     // sum of dish-lineage edges
 *     uncertainOrParallelCount: number,
 *     regions: string[],          // unique origin+related regions across all
 *     techniques: string[],
 *     historicalForces: string[],
 *     confidenceLevels: string[],
 *   }
 */

import {
  categories,
  db,
  dishCategories,
  dishes,
  dishJourneyBeats,
  dishLineages,
  geoEntities,
  lineages,
  sources,
} from "@gustale/db";
import { and, eq, ilike, inArray, or, type SQL, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { visibleBeatFilter } from "../lib/legacy-chapter-filter.js";

const listQuerySchema = z.object({
  search: z.string().max(200).optional(),
  origin: z.string().max(100).optional(),
  technique: z.string().max(100).optional(),
  historicalForce: z.string().max(50).optional(),
  confidence: z
    .enum([
      "documented",
      "likely",
      "probable",
      "possible",
      "uncertain",
      "parallel_evolution",
    ])
    .optional(),
});

// ─── Shared response helpers ────────────────────────────────────────────

type LineageRow = typeof lineages.$inferSelect;

/**
 * WP-C4 / D21-5 — "Influenced" only where a source exists, else
 * "Resembles".
 *
 * The blueprint's editorial rule (section 6, "Influence") is explicit:
 *
 *   "Influence needs a source that states the transmission. Without one
 *    the link is Resembles, or stays in the thread's 'tentative' list."
 *
 * And "Resemblance" says: "Visual or structural similarity creates a
 * Resembles link only. It can never set direction or appear as an
 * arrow."
 *
 * And "Parallel invention": "Recorded as Resembles with reason
 * 'parallel development' and shown under 'Looks alike, not related'".
 *
 * So the DECISION has two inputs.
 *
 * CONFIDENCE says whether the transmission is established:
 *
 *   - `documented` / `likely` -> the edge claims a DIRECTION. It is
 *     Influenced.
 *   - `possible` / `uncertain` / `parallel_evolution` -> no direction.
 *
 * ROLE says what KIND of edge it is:
 *
 *   - The roles in the "Regional adaptations" and "Anchor forms"
 *     groups (ancestor, descendant, regional_variant, adaptation,
 *     fusion, diaspora_adaptation, migration, diaspora,
 *     trade_route_spread, colonial_spread) all ASSERT a direction. A
 *     direction without a source is not a Resembles link — it is a
 *     TENTATIVE one, and the blueprint says it "stays in the thread's
 *     'tentative' list".
 *   - The roles in the "Cousins & parallel forms" group (cousin,
 *     technique_relative, ingredient_relative, parallel_evolution)
 *     ASSERT SIMILARITY. They are Resembles links, with the edge's own
 *     explanation as the required one-line reason.
 *
 * So:
 *
 *   - direction asserted AND confidence documented/likely -> INFLUENCED
 *   - similarity asserted (cousin-ish role)                -> RESEMBLES
 *   - direction asserted but the confidence is weak         -> TENTATIVE
 *
 * A RESEMBLES link needs "a stated reason" (section 5, the relationship
 * kinds table). The edge's `explanation` is that reason; when it is
 * missing, a parallel-evolution edge still gets the blueprint's own
 * "parallel development" wording.
 */
export type ThreadRelationKind = "influenced" | "resembles" | "tentative";

/** The roles that assert SIMILARITY (no arrow, ever). */
const SIMILARITY_ROLES = new Set([
  "cousin",
  "technique_relative",
  "ingredient_relative",
  "parallel_evolution",
]);

/**
 * The roles that assert a DIRECTION (an arrow).
 *
 * Only a role in this list can ever become an Influenced link. An
 * unrecognised role is never promoted to Influenced on the strength of
 * a confidence value alone: the confidence says the evidence is good,
 * the role says WHAT is being claimed, and without a known role there
 * is no claim to draw an arrow on.
 */
const DIRECTIONAL_ROLES = new Set([
  "ancestor",
  "descendant",
  "regional_variant",
  "adaptation",
  "fusion",
  "diaspora_adaptation",
  "migration",
  "diaspora",
  "trade_route_spread",
  "colonial_spread",
  "possible_influence",
]);

export interface ThreadRelation {
  readonly kind: ThreadRelationKind;
  /** The public wording of the link, e.g. "Influenced" / "Resembles". */
  readonly label: string;
  /** The one-line reason a Resembles link requires. */
  readonly reason: string | null;
}

export function threadRelationFor(
  confidenceLevel: string | null | undefined,
  explanation: string | null | undefined,
  role?: string | null,
): ThreadRelation {
  const confidence = (confidenceLevel ?? "").toLowerCase();
  const reason = explanation?.trim() ? explanation.trim() : null;
  const roleKey = (role ?? "").toLowerCase();

  // A similarity role is a Resembles link whatever its confidence. A
  // cousin is a cousin; the blueprint's own group title is "Cousins &
  // parallel forms" and the note says "The 'similar shape, unclear
  // historical link' cluster".
  if (SIMILARITY_ROLES.has(roleKey)) {
    return {
      kind: "resembles",
      label: "Resembles",
      reason:
        reason ??
        (confidence === "parallel_evolution" ? "parallel development" : null),
    };
  }

  // A directional role with established confidence: the transmission
  // is documented. It is Influenced.
  if (
    DIRECTIONAL_ROLES.has(roleKey) &&
    (confidence === "documented" || confidence === "likely")
  ) {
    return { kind: "influenced", label: "Influenced", reason };
  }

  // A directional role whose confidence is weak, or a role we do not
  // recognise: it stays in the thread's tentative list. It never
  // becomes a direction arrow, and it is not dressed up as a
  // Resembles link either — the blueprint keeps those two apart.
  return {
    kind: "tentative",
    label: "Possibly related",
    reason,
  };
}

function rowToSummary(
  row: LineageRow,
  dishCount: number,
  relationCount: number,
) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    shortDescription: row.shortDescription,
    conceptSummary: row.conceptSummary,
    originSummary: row.originSummary,
    originRegions: row.originRegions as string[],
    relatedRegions: row.relatedRegions as string[],
    historicalForces: row.historicalForces as string[],
    primaryTechnique: row.primaryTechnique,
    techniques: row.techniques as string[],
    baseIngredients: row.baseIngredients as string[],
    courseGroups: row.courseGroups as string[],
    relatedFamilies: row.relatedFamilies as string[],
    representativeDishes: row.representativeDishes as string[],
    confidenceLevel: row.confidenceLevel,
    uncertaintyNote: row.uncertaintyNote,
    culturalPracticeNote: row.culturalPracticeNote,
    sourceNotes: row.sourceNotes,
    displayOrder: row.displayOrder,
    dishCount,
    relationCount,
  };
}

export function registerLineageRoutes(app: FastifyInstance): void {
  // ─── List ──────────────────────────────────────────────────────────────
  app.get("/api/lineages", async (request) => {
    const q = listQuerySchema.parse(request.query);

    // We compute per-lineage counts in a single query (LEFT JOIN + GROUP BY)
    // rather than N+1 small queries.
    const countsSubquery = db
      .select({
        lineageId: dishLineages.lineageId,
        // Raw SQL fields referenced from outside the subquery (lines below)
        // MUST carry an explicit .as() alias, or drizzle throws at query-build
        // time ("...doesn't have an alias declared"). This is what 500'd
        // /api/lineages in prod after PR #15.
        dishCount: sql<number>`COUNT(DISTINCT ${dishLineages.dishId})::int`.as(
          "dishCount",
        ),
        relationCount: sql<number>`COUNT(*)::int`.as("relationCount"),
      })
      .from(dishLineages)
      // ONLY PUBLISHED DISHES COUNT, here and in every figure below. The
      // route's page lists published dishes, and the two must agree.
      .innerJoin(dishes, eq(dishes.id, dishLineages.dishId))
      .where(eq(dishes.status, "published"))
      .groupBy(dishLineages.lineageId)
      .as("counts");

    const filters: SQL[] = [];
    if (q.search) {
      const needle = `%${q.search.toLowerCase()}%`;
      filters.push(
        or(
          ilike(sql`LOWER(${lineages.name})`, needle),
          ilike(sql`LOWER(${lineages.shortDescription})`, needle),
          ilike(sql`LOWER(${lineages.conceptSummary})`, needle),
        )!,
      );
    }
    if (q.origin) {
      // originRegions is a jsonb array — match via EXISTS with jsonb_array_elements_text.
      filters.push(
        sql`EXISTS (
          SELECT 1 FROM jsonb_array_elements_text(${lineages.originRegions}) elem
          WHERE LOWER(elem) LIKE ${`%${q.origin.toLowerCase()}%`}
        )`,
      );
    }
    if (q.technique) {
      filters.push(
        sql`EXISTS (
          SELECT 1 FROM jsonb_array_elements_text(${lineages.techniques}) elem
          WHERE LOWER(elem) LIKE ${`%${q.technique.toLowerCase()}%`}
        )`,
      );
    }
    if (q.historicalForce) {
      filters.push(
        sql`EXISTS (
          SELECT 1 FROM jsonb_array_elements_text(${lineages.historicalForces}) elem
          WHERE LOWER(elem) = ${q.historicalForce.toLowerCase()}
        )`,
      );
    }
    if (q.confidence) {
      filters.push(eq(lineages.confidenceLevel, q.confidence));
    }

    const rows = await db
      .select({
        lineage: lineages,
        dishCount: sql<number>`COALESCE(${countsSubquery.dishCount}, 0)`,
        relationCount: sql<number>`COALESCE(${countsSubquery.relationCount}, 0)`,
      })
      .from(lineages)
      .leftJoin(countsSubquery, eq(countsSubquery.lineageId, lineages.id))
      .where(filters.length > 0 ? and(...filters) : undefined)
      .orderBy(lineages.displayOrder, lineages.name);

    // WP-C4: "Hide the two threads with no dishes."
    //
    // A thread with no published dish is an editorial group with
    // nothing in it — the blueprint's own inventory (line 115) records
    // "14 lineages, two of them with no dishes". The rows STAY in the
    // database; they are hidden from the public list and from the
    // build, so a reader never lands on an empty page.
    //
    // The filter counts only PUBLISHED dishes: an edge to a draft or
    // an unpublished dish is not something a reader can reach, so it
    // does not make a thread real.
    const publishedDishCounts = await db
      .select({
        lineageId: dishLineages.lineageId,
        n: sql<number>`COUNT(DISTINCT ${dishLineages.dishId})::int`,
      })
      .from(dishLineages)
      .innerJoin(dishes, eq(dishes.id, dishLineages.dishId))
      .where(eq(dishes.status, "published"))
      .groupBy(dishLineages.lineageId);
    const publishedByLineage = new Map(
      publishedDishCounts.map((r) => [r.lineageId, r.n]),
    );

    const visible = rows.filter(
      (r) => (publishedByLineage.get(r.lineage.id) ?? 0) > 0,
    );

    const summaries = visible.map((r) =>
      rowToSummary(r.lineage, r.dishCount, r.relationCount),
    );

    // ─── Aggregate stats for the hero ─────────────────────────────────
    const totalDishes = await db
      .select({ c: sql<number>`COUNT(DISTINCT ${dishLineages.dishId})::int` })
      .from(dishLineages)
      .innerJoin(dishes, eq(dishes.id, dishLineages.dishId))
      .where(eq(dishes.status, "published"));
    const totalRelations = await db
      .select({ c: sql<number>`COUNT(*)::int` })
      .from(dishLineages)
      .innerJoin(dishes, eq(dishes.id, dishLineages.dishId))
      .where(eq(dishes.status, "published"));
    const uncertainOrParallelCount = await db
      .select({ c: sql<number>`COUNT(*)::int` })
      .from(dishLineages)
      .innerJoin(dishes, eq(dishes.id, dishLineages.dishId))
      .where(
        and(
          eq(dishes.status, "published"),
          inArray(dishLineages.confidenceLevel, [
            "uncertain",
            "parallel_evolution",
            "possible",
          ]),
        ),
      );

    // Collect unique values across all lineages for filter chips.
    const allRegions = new Set<string>();
    const allTechniques = new Set<string>();
    const allForces = new Set<string>();
    const allConfidence = new Set<string>();
    for (const r of rows) {
      const s = r.lineage;
      for (const x of s.originRegions as string[]) allRegions.add(x);
      for (const x of s.relatedRegions as string[]) allRegions.add(x);
      for (const x of s.techniques as string[]) allTechniques.add(x);
      for (const x of s.historicalForces as string[]) allForces.add(x);
      allConfidence.add(s.confidenceLevel);
    }

    return {
      lineages: summaries,
      totalLineages: summaries.length,
      totalDishes: totalDishes[0]?.c ?? 0,
      totalRelations: totalRelations[0]?.c ?? 0,
      uncertainOrParallelCount: uncertainOrParallelCount[0]?.c ?? 0,
      regions: [...allRegions].sort(),
      techniques: [...allTechniques].sort(),
      historicalForces: [...allForces].sort(),
      confidenceLevels: [...allConfidence].sort(),
    };
  });

  // ─── Detail ────────────────────────────────────────────────────────────
  app.get<{ Params: { slug: string } }>(
    "/api/lineages/:slug",
    async (request, reply) => {
      const { slug } = request.params;

      const lineageRows = await db
        .select()
        .from(lineages)
        .where(eq(lineages.slug, slug))
        .limit(1);
      if (lineageRows.length === 0) {
        return reply.status(404).send({ error: "lineage not found", slug });
      }
      const lineage = lineageRows[0]!;

      // Fetch all dish-lineage edges for this lineage, joined to the dish
      // and (optionally) the dish's primary cuisine region.
      const edges = await db
        .select({
          edge: dishLineages,
          dish: {
            id: dishes.id,
            slug: dishes.slug,
            canonicalName: dishes.canonicalName,
            shortDescription: dishes.shortDescription,
            originGeoId: dishes.originGeoId,
            originName: geoEntities.name,
            // THE DISH'S OWN POINT.
            //
            // The thread's steps are PLACES, and a place on a map
            // needs a point. `dishes.origin_location` is the dish's
            // own geometry -- the point the dish is recorded at.
            //
            // It is NOT `geo_entities.centroid`: that column is NULL
            // for every one of the 3,892 places in the live database,
            // while 40 of the 50 dishes in a thread carry an
            // `origin_location`. So the step's point comes from the
            // dish, and the place NAME comes from the geo entity.
            //
            // A null point means the dish is recorded WITHOUT a
            // coordinate. That is a fact about the record, not an
            // error, and the page says so rather than guessing a
            // point for it.
            lat: sql<
              number | null
            >`ST_Y(${dishes.originLocation}::geometry)::float8`,
            lng: sql<
              number | null
            >`ST_X(${dishes.originLocation}::geometry)::float8`,
          },
        })
        .from(dishLineages)
        .innerJoin(dishes, eq(dishes.id, dishLineages.dishId))
        .leftJoin(geoEntities, eq(geoEntities.id, dishes.originGeoId))
        // ONLY PUBLISHED DISHES ARE STEPS. This route is public. Without
        // the status it gave out the name and the text of drafts, and the
        // route pages linked seven of them (jiaozi, momo, dolma, hummus...)
        // to pages that do not exist.
        .where(
          and(
            eq(dishLineages.lineageId, lineage.id),
            eq(dishes.status, "published"),
          ),
        )
        .orderBy(sql`${dishLineages.sortOrder} DESC`, dishes.canonicalName);

      // Group edges by role so the UI can render "Early forms" /
      // "Regional adaptations" / "Cousins & parallel" sections.
      const ROLE_GROUPS: Array<{
        title: string;
        roles: string[];
        note: string;
      }> = [
        {
          title: "Anchor forms",
          roles: ["ancestor", "descendant"],
          note: "The clearest historical anchors in this lineage.",
        },
        {
          title: "Regional adaptations",
          roles: ["regional_variant", "adaptation"],
          note: "Local variants of the core idea — same family, different kitchen.",
        },
        {
          title: "Cousins & parallel forms",
          roles: ["cousin", "technique_relative", "ingredient_relative"],
          note: 'Same logic, possibly separate origin. The "similar shape, unclear historical link" cluster.',
        },
        {
          title: "Diaspora & migration",
          roles: ["diaspora_adaptation", "migration", "diaspora"],
          note: "Forms shaped by displacement, refugee communities, and migration.",
        },
        {
          title: "Trade routes & colonial spread",
          roles: ["trade_route_spread", "colonial_spread", "fusion"],
          note: "Forms shaped by trade and colonial contact.",
        },
        {
          title: "Tentative connections",
          roles: ["possible_influence", "parallel_evolution", "uncertain"],
          note: "Plausible but unproven — kept here so we don't flatten uncertainty.",
        },
      ];

      const grouped = ROLE_GROUPS.map((g) => ({
        title: g.title,
        note: g.note,
        dishes: edges
          .filter((e) => g.roles.includes(e.edge.role))
          .map((e) => ({
            id: e.dish.id,
            slug: e.dish.slug,
            canonicalName: e.dish.canonicalName,
            shortDescription: e.dish.shortDescription,
            originName: e.dish.originName,
            role: e.edge.role,
            explanation: e.edge.explanation,
            changedElements: e.edge.changedElements as string[],
            confidenceLevel: e.edge.confidenceLevel,
            sortOrder: e.edge.sortOrder,
            // WP-C4: the public wording of this link. "Influenced" only
            // where a source exists, else "Resembles".
            relation: threadRelationFor(
              e.edge.confidenceLevel,
              e.edge.explanation,
              e.edge.role,
            ),
          })),
      })).filter((g) => g.dishes.length > 0);

      const distinctDishCount = new Set(edges.map((e) => e.dish.id)).size;

      // ─── THE STEPS, AND THE LINES BETWEEN THEM ──────────────────────
      //
      // THE THREAD'S STORY IS A LIST OF PLACES, ONE PER DISH.
      //
      // The steps are the thread's DISHES, ordered by the editorial
      // `sortOrder` the edges already carry -- not the claims. A claim
      // is a dated, sourced CHAPTER, and a dish can have six of them
      // (six claims are all about Laksa) or none at all. The story
      // walks the PLACES, and the claims hang off the place they
      // happened in.
      //
      // ONE STEP PER DISH, IN THE EDGES' ORDER.
      const steps = edges.map((e, index) => {
        const relation = threadRelationFor(
          e.edge.confidenceLevel,
          e.edge.explanation,
          e.edge.role,
        );
        return {
          /** 1-based, and the number the reader sees on the map. */
          number: index + 1,
          id: e.dish.id,
          slug: e.dish.slug,
          canonicalName: e.dish.canonicalName,
          shortDescription: e.dish.shortDescription,
          /** The place's NAME. Not proof that a point exists. */
          originName: e.dish.originName,
          lat: e.dish.lat,
          lng: e.dish.lng,
          /**
           * WHERE THE POINT IS, OR WHY IT IS NOT THERE.
           *
           * `located` -- the dish carries a coordinate.
           * `named_only` -- the record names a place but carries no
           *   coordinate for it, so the step is a place in words and
           *   NOT a point on the map.
           * `unknown` -- the record carries neither.
           */
          locationStatus:
            e.dish.lat !== null && e.dish.lng !== null
              ? ("located" as const)
              : e.dish.originName
                ? ("named_only" as const)
                : ("unknown" as const),
          role: e.edge.role,
          explanation: e.edge.explanation,
          changedElements: e.edge.changedElements as string[],
          confidenceLevel: e.edge.confidenceLevel,
          relation,
        };
      });

      // ─── THE LINES: A RECORDED MOVEMENT BETWEEN TWO STEPS ──────────
      //
      // A LINE MEANS A RECORDED MOVEMENT. It is the most loaded mark
      // on the page, and the thread's own note says why: "a
      // resemblance never becomes an arrow."
      //
      // So what counts?
      //
      // NOT the thread's own membership edge. A dish's `relation.kind`
      // ("Influenced" / "Resembles" / "Possibly related") is a
      // dish-to-THREAD relation, and it says nothing about whether a
      // movement ran BETWEEN THIS STEP AND THE NEXT ONE.
      //
      // NOT the role names ("migration", "trade route spread"). A
      // role is a claim about how a dish relates to the THREAD.
      //
      // NOT proximity, and NOT adjacency. Two steps next to each
      // other on the page are not thereby connected.
      //
      // WHAT COUNTS IS A SOURCED RELATION BETWEEN THE TWO DISHES.
      // `dish_relations` is the table that records a relation between
      // two dishes, and it carries the two things a line needs:
      //
      //   - `direction_known`: without it the line has no arrow, so
      //     it is drawn as a plain line between two points.
      //   - a source: the relation table has no source column, so
      //     the source is looked for where the evidence lives, on
      //     the two dishes (a claim with a citation, or a journey
      //     chapter that names a source) -- the same expression the
      //     atlas's connections route uses, so the two agree.
      //
      // A pair with NO sourced relation is `no_recorded_movement`.
      // That is not a claim that nothing happened between them; it
      // is the honest statement that WE HAVE NO RECORDED MOVEMENT,
      // and the page says exactly that.
      const stepDishIds = new Set(steps.map((step) => step.id));
      // THE STEP DISHES, AS A PARAMETERISED UUID ARRAY.
      //
      // The ids come from the database, so they cannot carry SQL --
      // but a value that is STRINGIFIED INTO SQL is a value that has
      // to be trusted to be safe, and this one does not have to be.
      // Drizzle sends it as a bound parameter.
      //
      // And an empty array must still be an array: `ARRAY[]::uuid[]`
      // matches nothing, which is the right answer for a thread with
      // no steps, and `NULL` would not type-check.
      const stepDishIdArray = sql`ARRAY[${sql.join(
        [...stepDishIds].map((id) => sql`${id}::uuid`),
        sql`, `,
      )}]::uuid[]`;
      const movementRows = (await db.execute(sql`
        SELECT
          dr.id,
          dr.from_dish_id,
          dr.to_dish_id,
          rt.slug AS relationship,
          rt.name AS relationship_name,
          dr.reason,
          dr.strength,
          dr.direction_known,
          (
            EXISTS (
              SELECT 1
                FROM statements s
                JOIN claim_citations cc ON cc.statement_id = s.id
               WHERE s.subject_type = 'dish'
                 AND s.subject_id IN (dr.from_dish_id, dr.to_dish_id)
            )
            OR EXISTS (
              SELECT 1
                FROM dish_journey_beats b
               WHERE b.source_id IS NOT NULL
                 AND b.dish_id IN (dr.from_dish_id, dr.to_dish_id)
            )
          ) AS has_source
        FROM public.dish_relations dr
        JOIN relation_types rt ON rt.id = dr.relation_type_id
        JOIN dishes from_dish ON from_dish.id = dr.from_dish_id
        JOIN dishes to_dish ON to_dish.id = dr.to_dish_id
        WHERE dr.status = 'active'
          AND from_dish.status = 'published'
          AND to_dish.status = 'published'
          AND (dr.from_dish_id = ANY(${stepDishIdArray}) OR dr.to_dish_id = ANY(${stepDishIdArray}))
      `)) as unknown as Array<{
        id: string;
        from_dish_id: string;
        to_dish_id: string;
        relationship: string;
        relationship_name: string;
        reason: string | null;
        strength: number;
        direction_known: boolean;
        has_source: boolean;
      }>;

      // The relations BETWEEN the thread's own dishes. A relation
      // between a dish of this thread and a dish of another thread
      // is not a line on THIS page.
      const betweenSteps = movementRows.filter(
        (row) =>
          stepDishIds.has(row.from_dish_id) &&
          stepDishIds.has(row.to_dish_id) &&
          row.has_source,
      );

      // ─── THE LINES: EVERY RECORDED MOVEMENT BETWEEN TWO STEPS ───────
      //
      // THE PAGE ANSWERS, FOR EVERY PAIR OF STEPS, WHETHER A RECORDED
      // MOVEMENT LINKS THEM.
      //
      // The answer is computed HERE, on the server, and it is part of
      // the payload -- so the page can say it in the HTML, with
      // JavaScript off, and the map can draw the line from the same
      // answer. One answer, two readers: the text and the mark.
      //
      // EVERY pair is listed, not only the neighbours, because a
      // recorded movement between two dishes of the thread IS a
      // recorded movement, whether or not those two dishes happen to
      // sit next to each other in the story's order. The order is the
      // EDITORIAL order; the movement is a fact about the record, and
      // the two are not the same thing.
      //
      // The neighbours get their own entry, always, so that the page
      // can say for each step the reader walks past whether anything
      // is recorded between them and the next one. That entry is
      // `no_recorded_movement` when the record says nothing -- and
      // "the record says nothing" is not the same as "nothing
      // happened".
      const stepById = new Map(steps.map((step) => [step.id, step]));
      const connections: Array<{
        fromNumber: number;
        toNumber: number;
        status: "recorded" | "no_recorded_movement";
        adjacent: boolean;
        movement: {
          id: string;
          relationship: string;
          relationshipName: string;
          reason: string | null;
          strength: number;
          directed: boolean;
          direction: "forward" | "backward";
        } | null;
      }> = [];

      const seenPairs = new Set<string>();
      for (const row of betweenSteps) {
        const from = stepById.get(row.from_dish_id);
        const to = stepById.get(row.to_dish_id);
        if (!from || !to) continue;
        const pairKey = [from.number, to.number]
          .sort((a, b) => a - b)
          .join("-");
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        // The direction of the LINE.
        //
        // `direction_known` says whether the relation's direction is
        // established. When it is not, the line is drawn WITHOUT an
        // arrow: the two places are connected, and the page does not
        // claim which way.
        const forward = from.number < to.number;
        connections.push({
          fromNumber: from.number,
          toNumber: to.number,
          status: "recorded",
          adjacent: Math.abs(from.number - to.number) === 1,
          movement: {
            id: row.id,
            relationship: row.relationship,
            relationshipName: row.relationship_name,
            reason: row.reason,
            strength: row.strength,
            directed: row.direction_known === true,
            direction: forward ? ("forward" as const) : ("backward" as const),
          },
        });
      }

      // The NEIGHBOURS, always. A neighbour pair with a recorded
      // movement already has its entry above; a neighbour pair
      // without one gets the entry that says so.
      for (let index = 0; index < steps.length - 1; index += 1) {
        const step = steps[index]!;
        const next = steps[index + 1]!;
        const already = connections.find(
          (c) =>
            (c.fromNumber === step.number && c.toNumber === next.number) ||
            (c.fromNumber === next.number && c.toNumber === step.number),
        );
        if (already) {
          already.adjacent = true;
          continue;
        }
        connections.push({
          fromNumber: step.number,
          toNumber: next.number,
          status: "no_recorded_movement",
          adjacent: true,
          movement: null,
        });
      }

      connections.sort((a, b) => a.fromNumber - b.fromNumber);

      // ─── The claims ──────────────────────────────────────────────────
      //
      // Journey 4 is "Claim to evidence": thread page -> claim ->
      // evidence label and source -> source page -> other dishes and
      // places that source supports.
      //
      // The live `statements` table cannot serve this: all 1,354 rows
      // are `research_pending` / `provisional` and NONE have
      // `subject_type = 'lineage'`. There is no published claim about a
      // thread to link to.
      //
      // What DOES exist is the journey beats: numbered chapters with a
      // title, a place, a date, a confidence, and sometimes a source.
      // A beat is a claim about how a dish moved, and the dishes in this
      // thread are exactly the dishes those beats belong to.
      //
      // So a thread's claims ARE its dishes' journey beats, and each
      // beat carries its own evidence label and its own source. A beat
      // WITHOUT a source is still a claim: the page says "No source
      // attached yet" and its label drops a level (Documented -> Likely,
      // Likely -> Unverified; see beatEvidenceLabel in the web app).
      // The empty state ("No dated history yet") is for a thread with
      // no beats at all.
      const claimRows = await db
        .select({
          beat: dishJourneyBeats,
          dish: {
            slug: dishes.slug,
            canonicalName: dishes.canonicalName,
          },
          source: {
            // The id is what makes the source page reachable: the
            // claim links to /sources/<id>, which is the LAST LEG of
            // Journey 4 ("source page, other dishes and places that
            // source supports").
            id: sources.id,
            title: sources.title,
            url: sources.url,
            sourceType: sources.sourceType,
            reliability: sources.reliability,
            citationText: sources.citationText,
          },
        })
        .from(dishJourneyBeats)
        .innerJoin(dishes, eq(dishes.id, dishJourneyBeats.dishId))
        .innerJoin(dishLineages, eq(dishLineages.dishId, dishes.id))
        .leftJoin(sources, eq(sources.id, dishJourneyBeats.sourceId))
        .where(
          and(
            eq(dishLineages.lineageId, lineage.id),
            eq(dishes.status, "published"),
            // The legacy-chapter filter (GUS-243), the SAME rule the
            // dish page uses. A thread page and a dish page must never
            // disagree about which claims exist.
            visibleBeatFilter(),
          ),
        )
        .orderBy(dishes.canonicalName, dishJourneyBeats.sequence);

      // Deduplicate: a dish may carry the same beat through more than
      // one edge to this lineage.
      const seenBeat = new Set<string>();
      const claims = claimRows
        .filter((r) => {
          if (seenBeat.has(r.beat.id)) return false;
          seenBeat.add(r.beat.id);
          return true;
        })
        .map((r) => ({
          id: r.beat.id,
          sequence: r.beat.sequence,
          title: r.beat.title ?? r.beat.label,
          label: r.beat.label,
          dateLabel: r.beat.dateLabel,
          yearApprox: r.beat.yearApprox,
          placeName: r.beat.placeName,
          lat: r.beat.lat,
          lng: r.beat.lng,
          confidence: r.beat.confidence,
          evidenceKind: r.beat.evidenceKind,
          locator: r.beat.locator,
          authors: r.beat.authors,
          scopeNote: r.beat.scopeNote,
          regions: r.beat.regions as string[],
          dish: r.dish,
          // The source is what makes the claim a claim. Without one the
          // reader sees the empty state, not a bare assertion.
          source: r.source?.title
            ? {
                // The id makes the source page reachable — Journey 4's
                // last leg. A source shown without a page behind it
                // is a dead end.
                id: r.source.id,
                title: r.source.title,
                url: r.source.url,
                sourceType: r.source.sourceType,
                reliability: r.source.reliability,
                citationText: r.source.citationText,
              }
            : null,
        }));

      return {
        lineage: rowToSummary(lineage, distinctDishCount, edges.length),
        longDescription: lineage.longDescription,
        groupedDishes: grouped,
        claims,
        // THE STORY.
        //
        // `steps` is the path the reader walks: one place per dish, in
        // the editorial order, each with its point (or the reason it
        // has none). `connections` says, for every neighbouring pair,
        // whether a RECORDED MOVEMENT links them.
        //
        // They travel together because they are one answer: the text
        // says it, and the map draws it, from the same numbers.
        steps,
        connections,
      };
    },
  );
}
