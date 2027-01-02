/**
 * Global search endpoint — single endpoint powering the header <GlobalSearch>
 * island across all entity types.
 *
 * - GET /api/search?q=&type=&limit=
 *   q        free-text query (min 2 chars, max 200; trimmed)
 *   type     optional, narrows to one group:
 *            'dish' | 'family' | 'lineage' | 'ingredient' | 'place'
 *   limit    optional, per-group cap (default 5, min 1, max 20)
 *
 * Response shape:
 *   {
 *     query: string,
 *     took_ms: number,
 *     groups: Array<{
 *       type: 'dish' | 'family' | 'lineage' | 'ingredient' | 'place',
 *       total: number,        // count of rows that matched (capped server-side at limit*4
 *                            //  so we can tell the UI "more results exist")
 *       results: Array<{
 *         slug: string,
 *         name: string,
 *         shortDescription: string | null,
 *         href: string,
 *         score: number      // higher = better match (prefix boosts; else similarity)
 *       }>,
 *     }>,
 *     outcome?: 'good' | 'weak' | 'none'
 *                  // does a result FIT the query, or does it only look
 *                  // similar? Absent when a group timed out, or when
 *                  // `type` narrowed the search.
 *   }
 *
 * - GET /api/search/wanted?days=&limit=
 *   The dishes readers look for most, for the research runs. Public, so
 *   it names our dishes and never a word a reader typed.
 *
 * - POST /api/search/demand   { q, kind: 'search' | 'request', locale? }
 *   Counts a finished search, or a reader's "Ask for this dish". See
 *   lib/search-demand.ts for what is stored and what never is.
 *
 * ── WHAT CHANGED, AND WHY ────────────────────────────────────────────────
 *
 * The endpoint worked, and it was quietly wrong in three ways. Each was
 * found by measuring against the live data rather than by reading the
 * code.
 *
 * 1. THE SCORE WAS ALWAYS ZERO.
 *
 *    Every searcher computed a real `score` in SQL — a prefix boost and
 *    a trigram similarity — and then threw it away, returning
 *    `score: 0` in the row mapping. Four copies of the same mistake.
 *
 *    The client sorts by score, so every result in every group was
 *    equally ranked: the order was whatever Postgres happened to
 *    return, and the prefix boost that was supposed to put "Ramen"
 *    above "Ramen bowl" did nothing.
 *
 * 2. THE SEARCH COULD NOT REACH A DISH BY ITS PLACE, FAMILY OR CUISINE.
 *
 *    It read `canonical_name` and `short_description` only. Every
 *    published dish carries a place (1474 of 1474), and 1445 carry a
 *    family — and none of that was searchable. Measured on live:
 *
 *        Japan      54 dishes carry it → the search found  5
 *        Turkey     60 dishes carry it → the search found  7
 *        Mexico     30 dishes carry it → the search found 11
 *        Thailand   18 dishes carry it → the search found  1
 *
 *    A reader searching "Japan" got five dishes whose NAME mentions
 *    Japan, and none of the other fifty. The dish search now reads the
 *    place, the family and the cuisine too, and each match says WHICH
 *    field matched — so the UI can say "because of its place" rather
 *    than leaving the reader to wonder.
 *
 * 3. TWO OF THE FOUR GROUPS WERE DEAD.
 *
 *    `food_regions` has 0 published rows, so the 'region' group always
 *    came back empty. `ingredients` has 5, so the 'ingredient' group
 *    was nearly always empty. They were not broken — they had nothing
 *    to search.
 *
 *    The 'place' group is now searched over `geo_entities`, which has
 *    the real places. It links to `/place/<slug>`, and — this matters —
 *    it only returns places that have a published page. Live currently
 *    has none, so the group is empty **on purpose** rather than
 *    returning hits that 404.
 *
 * ── WHY A GROUP MAY RETURN NOTHING ──────────────────────────────────────
 *
 * A group that has nothing to show returns nothing. It is NOT filled
 * with a plausible-looking result to avoid an empty section: a search
 * group showing "Places" with one arbitrary place under it teaches the
 * reader that the label is noise.
 *
 * Implementation notes:
 *   - pg_trgm must be installed on `gustale` DB. Migration 0007_pg_trgm.sql
 *     creates the extension; this endpoint assumes it's present.
 *   - Per-group similarity threshold: 0.15 for a name. The dishes also
 *     match on their place, family and cuisine, where the threshold is
 *     the same, but a PLACE name is matched with a prefix boost too —
 *     "japan" should find Japan.
 *   - Each group runs in parallel (Promise.all) with a per-group timeout; a
 *     thrown query returns an empty group (not a 500) so a single broken
 *     table doesn't fail the whole search.
 *   - `dishes`, `ingredients`, `food_regions` have a `status` column and
 *     filter to `status='published'`. The `lineages` table has no `status`
 *     column — every lineage is public content, so the lineage query
 *     omits the filter entirely (would 500 otherwise).
 *   - All queries are read-only. No auth required (public surface).
 *   - Cache-Control: public, max-age=60, stale-while-revalidate=300 —
 *     search results can be slightly stale; same query 60s apart hits
 *     the cache. This is the 95%+ bandwidth win for repeat queries.
 */

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { probeSpectrumCapabilities } from "../lib/dish-spectrum.js";
import { TtlCache, WindowLimiter } from "../lib/nearby/cache.js";
import {
  firstToday,
  forgetToday,
  isMissingTable,
  listDemand,
  listWantedDishes,
  normalizeLocale,
  normalizeTerm,
  purgeSearchDemand,
  recordDemand,
  resetSearchDemandState,
  type SearchOutcome,
  searchOutcome,
  type WantedList,
} from "../lib/search-demand.js";

// ─── Query schema ────────────────────────────────────────────────────────

const searchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(2, "query must be at least 2 characters")
    .max(200, "query must be at most 200 characters"),
  type: z.enum(["dish", "family", "lineage", "ingredient", "place"]).optional(),
  limit: z.coerce.number().int().min(1).max(20).default(5),
});

// ─── Row shapes returned to the client ──────────────────────────────────

/**
 * Why a result matched.
 *
 * A reader who searches "Japan" and sees a dish they do not recognise
 * needs to know WHY it is in the list. "Its origin is Japan" is an
 * answer; a bare link is not.
 */
export type SearchMatch =
  | "name"
  | "other-name"
  | "description"
  | "place"
  | "family"
  | "cuisine"
  | "flavor";

export interface SearchHit {
  slug: string;
  name: string;
  shortDescription: string | null;
  href: string;
  score: number;
  matchedOn?: SearchMatch;
}

export interface SearchGroup {
  type: "dish" | "family" | "lineage" | "ingredient" | "place";
  total: number;
  results: SearchHit[];
}

export interface SearchResponse {
  query: string;
  took_ms: number;
  groups: SearchGroup[];
  outcome?: SearchOutcome;
}

// ─── Per-type searchers ──────────────────────────────────────────────────

// Per-group timeout: a slow region lookup must not stall dishes.
const PER_GROUP_TIMEOUT_MS = 1500;

/**
 * The trigram floor.
 *
 * 0.15 for a name. It was tuned against a ~60-dish catalogue; the
 * catalogue is now 1474, so the floor is what keeps "china" from
 * matching every dish with a Chinese place. The place, family and
 * cuisine matches use the same floor for the same reason: a place name
 * is short and common, and "india" must not match every dish that
 * happens to be Indian-adjacent.
 */
const SIMILARITY_FLOOR = 0.15;

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(fallback);
      },
    );
  });
}

/**
 * Dishes: name, description, and — the part that was missing — the
 * dish's PLACE, FAMILY and CUISINE.
 *
 * The score is the best of the fields that matched, and `matched_on`
 * names the field that produced it. A name match outranks a family
 * match: a reader who types "curry" means the dish called curry
 * before they mean the dishes in the curry family.
 */
async function searchDishes(q: string, limit: number): Promise<SearchGroup> {
  const caps = await probeSpectrumCapabilities();
  const qNorm = q.trim().toLowerCase().replace(/\s+/g, "_");
  const flavorScoreSql = caps.hasSensoryProfiles
    ? sql`CASE WHEN EXISTS (SELECT 1 FROM unnest(COALESCE(sp.flavor_tags, ARRAY[]::text[])) ft WHERE ft = ${qNorm} OR ft LIKE ${qNorm + "%"}) THEN 0.75 ELSE 0 END`
    : sql`0`;
  const flavorMatchCaseSql = caps.hasSensoryProfiles
    ? sql`WHEN EXISTS (SELECT 1 FROM unnest(COALESCE(sp.flavor_tags, ARRAY[]::text[])) ft WHERE ft = ${qNorm} OR ft LIKE ${qNorm + "%"}) THEN 'flavor'`
    : sql``;
  const flavorJoinSql = caps.hasSensoryProfiles
    ? sql`LEFT JOIN dish_sensory_profiles sp ON sp.dish_id = d.id`
    : sql``;
  const flavorWhereSql = caps.hasSensoryProfiles
    ? sql`OR EXISTS (SELECT 1 FROM unnest(COALESCE(sp.flavor_tags, ARRAY[]::text[])) ft WHERE ft = ${qNorm} OR ft LIKE ${qNorm + "%"})`
    : sql``;

  const rows = (await db.execute(sql`
    SELECT
      d.slug,
      d.canonical_name AS name,
      d.short_description,
      GREATEST(
        -- the NAME — a dish called what you typed is what you meant
        CASE WHEN LOWER(d.canonical_name) LIKE LOWER(${q + "%"}) THEN 1.0 ELSE 0 END,
        similarity(LOWER(d.canonical_name), LOWER(${q})),
        -- the PLACE the dish comes from
        CASE WHEN LOWER(COALESCE(g.name, '')) LIKE LOWER(${q + "%"}) THEN 0.9 ELSE 0 END,
        similarity(LOWER(COALESCE(g.name, '')), LOWER(${q})) * 0.9,
        -- the FAMILY the dish belongs to
        CASE WHEN LOWER(COALESCE(df.name, '')) LIKE LOWER(${q + "%"}) THEN 0.8 ELSE 0 END,
        similarity(LOWER(COALESCE(df.name, '')), LOWER(${q})) * 0.8,
        -- the CUISINE the dish is of
        CASE WHEN LOWER(COALESCE(cu.name, '')) LIKE LOWER(${q + "%"}) THEN 0.8 ELSE 0 END,
        similarity(LOWER(COALESCE(cu.name, '')), LOWER(${q})) * 0.8,
        -- the FLAVOR PROFILE (0076 Dish Data Spectrum)
        ${flavorScoreSql},
        -- the DESCRIPTION — it merely mentions the term
        similarity(LOWER(COALESCE(d.short_description, '')), LOWER(${q})) * 0.6
      )::float8 AS score,
      -- WHY it matched, so the UI can say so.
      CASE
        WHEN LOWER(d.canonical_name) LIKE LOWER(${q + "%"}) THEN 'name'
        WHEN similarity(LOWER(d.canonical_name), LOWER(${q})) > ${SIMILARITY_FLOOR} THEN 'name'
        WHEN similarity(LOWER(COALESCE(d.short_description, '')), LOWER(${q})) > ${SIMILARITY_FLOOR} THEN 'description'
        WHEN LOWER(COALESCE(g.name, '')) LIKE LOWER(${q + "%"})
          OR similarity(LOWER(COALESCE(g.name, '')), LOWER(${q})) > ${SIMILARITY_FLOOR} THEN 'place'
        WHEN LOWER(COALESCE(df.name, '')) LIKE LOWER(${q + "%"})
          OR similarity(LOWER(COALESCE(df.name, '')), LOWER(${q})) > ${SIMILARITY_FLOOR} THEN 'family'
        WHEN LOWER(COALESCE(cu.name, '')) LIKE LOWER(${q + "%"})
          OR similarity(LOWER(COALESCE(cu.name, '')), LOWER(${q})) > ${SIMILARITY_FLOOR} THEN 'cuisine'
        ${flavorMatchCaseSql}
        ELSE 'name'
      END AS matched_on,
      COUNT(*) OVER ()::int AS total
    FROM dishes d
    LEFT JOIN geo_entities g ON g.id = d.origin_geo_id
    ${flavorJoinSql}
    LEFT JOIN LATERAL (
      -- NOTE: THIS IS NOT FILTERED ON f.listed, DELIBERATELY.
      --
      -- This lateral supplies the family NAME used for MATCHING and
      -- SCORING a query (see the CASE and the WHERE below). It is not
      -- returned to the reader -- the search result carries no family
      -- field -- and it is not a "family list": D21-6's rule is that a
      -- dish with no FORM family "appears in no family LIST", not that
      -- its name becomes unfindable.
      --
      -- Filtering this on f.listed was TRIED and REVERTED. It removed
      -- the ability to find a dish by its shape for 1,076 of the 1,474
      -- published dishes -- MEASURED ON THE LIVE-SHAPED COPY, 2026-11-22
      -- -- and most of those families are real shapes that are simply
      -- not PUBLISHED yet: "Dessert" (97 dishes), "Pastry" (38),
      -- "Meat Dish" (24), "Fish Dish" (20). Searching "dessert" and
      -- getting nothing would be a REGRESSION, not a fix.
      --
      -- The family FACET list, which IS a list a reader chooses from,
      -- is filtered on c.listed further down -- that is where D21-6's
      -- "appears in no family list" is honoured.
      SELECT f.name FROM dish_dish_families x
        JOIN dish_families f ON f.id = x.value_id
       WHERE x.dish_id = d.id AND x.status = 'active'
       ORDER BY f.name LIMIT 1
    ) df ON true
    LEFT JOIN LATERAL (
      SELECT cc.name FROM dish_categories dc
        JOIN categories cc ON cc.id = dc.category_id
       WHERE dc.dish_id = d.id AND cc.kind = 'cuisine'
       ORDER BY cc.name LIMIT 1
    ) cu ON true
    WHERE d.status = 'published'
      AND (
        LOWER(d.canonical_name) LIKE '%' || LOWER(${q}) || '%'
        OR similarity(LOWER(d.canonical_name), LOWER(${q})) > ${SIMILARITY_FLOOR}
        OR similarity(LOWER(COALESCE(d.short_description, '')), LOWER(${q})) > ${SIMILARITY_FLOOR}
        OR similarity(LOWER(COALESCE(g.name, '')), LOWER(${q})) > ${SIMILARITY_FLOOR}
        OR similarity(LOWER(COALESCE(df.name, '')), LOWER(${q})) > ${SIMILARITY_FLOOR}
        OR similarity(LOWER(COALESCE(cu.name, '')), LOWER(${q})) > ${SIMILARITY_FLOOR}
        ${flavorWhereSql}
      )
    ORDER BY score DESC NULLS LAST, d.view_count DESC, d.canonical_name
    LIMIT ${limit * 4}
  `)) as Array<{
    slug: string;
    name: string;
    short_description: string | null;
    score: number;
    matched_on: SearchMatch;
    total: string;
  }>;

  return {
    type: "dish",
    total: rows.length > 0 ? Number(rows[0]!.total) : 0,
    results: rows.slice(0, limit).map((r) => ({
      slug: r.slug,
      name: r.name,
      shortDescription: r.short_description ?? null,
      href: `/dishes/${r.slug}`,
      score: Number(r.score),
      matchedOn: r.matched_on,
    })),
  };
}

/**
 * A published dish that carries the query as ANOTHER of its names.
 *
 * `searchDishes` reads the canonical name only, so "phở bò" missed the
 * dish called "Phở". That was a gap in the results; since the page also
 * says "is not in the atlas yet", it would have become a false
 * statement. Whole names only: a part of a name is what the search
 * above is for.
 */
async function searchOtherNames(q: string): Promise<SearchHit[]> {
  const rows = (await db.execute(sql`
    SELECT DISTINCT d.slug, d.canonical_name AS name, d.short_description
      FROM dish_names n
      JOIN dishes d ON d.id = n.dish_id AND d.status = 'published'
     WHERE lower(n.name) = lower(${q})
     ORDER BY d.canonical_name
     LIMIT 3
  `)) as Array<{
    slug: string;
    name: string;
    short_description: string | null;
  }>;
  return rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    shortDescription: r.short_description ?? null,
    href: `/dishes/${r.slug}`,
    score: 1,
    matchedOn: "other-name",
  }));
}

async function searchLineages(q: string, limit: number): Promise<SearchGroup> {
  // The `lineages` table doesn't have a `status` column — every lineage
  // row is public content (all published together with the 0006_lineages
  // migration). Verified via information_schema.columns on prod.
  const rows = (await db.execute(sql`
    SELECT
      slug,
      name,
      short_description,
      GREATEST(
        CASE WHEN LOWER(name) LIKE LOWER(${q + "%"}) THEN 1.0 ELSE 0 END,
        similarity(LOWER(name), LOWER(${q})),
        similarity(LOWER(COALESCE(short_description, '')), LOWER(${q}))
      )::float8 AS score,
      COUNT(*) OVER ()::int AS total
    FROM lineages
    WHERE
      LOWER(name) LIKE '%' || LOWER(${q}) || '%'
      OR similarity(LOWER(name), LOWER(${q})) > ${SIMILARITY_FLOOR}
      OR similarity(LOWER(COALESCE(short_description, '')), LOWER(${q})) > ${SIMILARITY_FLOOR}
    ORDER BY score DESC NULLS LAST, name
    LIMIT ${limit * 4}
  `)) as Array<{
    slug: string;
    name: string;
    short_description: string | null;
    score: number;
    total: string;
  }>;

  return {
    type: "lineage",
    total: rows.length > 0 ? Number(rows[0]!.total) : 0,
    results: rows.slice(0, limit).map((r) => ({
      slug: r.slug,
      name: r.name,
      shortDescription: r.short_description ?? null,
      href: `/lineages/${r.slug}`,
      score: Number(r.score),
      matchedOn: "name",
    })),
  };
}

/**
 * Food families: the canonical dimension AND the legacy dish-type
 * categories, unioned.
 *
 * WHY BOTH
 * --------
 * The canonical `dish_families` (123 in use) is what the dish list now
 * DISPLAYS and what the taxonomy endpoint counts (WP-02b). It is not,
 * however, a SUPERSET of the legacy vocabulary -- and the gap is not
 * cosmetic. Measured on live, read-only:
 *
 *   legacy category   published dishes   canonical relations
 *   main-course                  97                0
 *   street-snack                 11                0
 *   turkish-cuisine               7                0
 *   filipino-cuisine              5                0
 *   stir-fry                      5                0
 *
 * Five legacy families cover 35 published dishes and have NO canonical
 * relation at all. Searching the canonical vocabulary ALONE drops
 * them: "main course" returns nothing in the family group, and
 * /family/main-course -- a page with 97 dishes on it -- becomes
 * unreachable from search. The same is true of the cuisine categories,
 * which were never food families to begin with but do have pages.
 *
 * So the group is the union of both, de-duplicated by slug. A slug that
 * is in both vocabularies is ONE hit, not two.
 *
 * This is a superset of what the search did before WP-02b -- the old
 * code searched ALL categories, because the category `kind` was
 * deliberately not filtered. Nothing that was findable becomes
 * unfindable.
 *
 * Every hit has a page: the family route builds its paths from the
 * canonical dimension and falls back to /api/categories, so both
 * vocabularies are covered.
 */
async function searchFamilies(q: string, limit: number): Promise<SearchGroup> {
  const rows = (await db.execute(sql`
    WITH candidates AS (
      -- The canonical food families.
      SELECT
        c.slug,
        c.name,
        c.description,
        EXISTS (
          SELECT 1 FROM dish_dish_families df
            JOIN dishes d ON d.id = df.dish_id
           WHERE df.value_id = c.id AND df.status = 'active'
             AND d.status = 'published'
        ) AS has_dishes
      FROM dish_families c
      -- ONLY THE LISTED FAMILIES (migration 0058).
      --
      -- Without this, the search offers "Dish", "Food", "Human Food"
      -- and the other placeholders, and the COURSE and CUISINE and
      -- CONTENT TYPE rows, as things a reader can search for. Those are
      -- not published families. The listed ones are the FORM families
      -- with a description -- the shapes a dish can have.
      --
      -- The unlisted families are still REACHABLE by URL, so nothing
      -- that was linked becomes unreachable; they are simply not
      -- offered as search results.
      WHERE c.listed

      UNION ALL

      -- The legacy dish-type categories, which still have pages and
      -- still name things the canonical vocabulary does not.
      SELECT
        c.slug,
        c.name,
        c.description,
        EXISTS (
          SELECT 1 FROM dish_categories dc
            JOIN dishes d ON d.id = dc.dish_id
           WHERE dc.category_id = c.id AND d.status = 'published'
        ) AS has_dishes
      FROM categories c
      WHERE c.kind = 'dish-type'
    ),
    scored AS (
      SELECT
        slug,
        name,
        description,
        has_dishes,
        GREATEST(
          CASE WHEN LOWER(name) LIKE LOWER(${q + "%"}) THEN 1.0 ELSE 0 END,
          similarity(LOWER(name), LOWER(${q})),
          similarity(LOWER(COALESCE(description, '')), LOWER(${q}))
        )::float8 AS score
      FROM candidates
      WHERE has_dishes
        AND (
          LOWER(name) LIKE '%' || LOWER(${q}) || '%'
          OR similarity(LOWER(name), LOWER(${q})) > ${SIMILARITY_FLOOR}
          OR similarity(LOWER(COALESCE(description, '')), LOWER(${q})) > ${SIMILARITY_FLOOR}
        )
    ),
    -- One hit per slug: a family in both vocabularies is one page.
    deduped AS (
      SELECT DISTINCT ON (slug)
        slug, name, description, score
      FROM scored
      ORDER BY slug, score DESC
    )
    SELECT
      slug,
      name,
      description,
      score,
      COUNT(*) OVER ()::int AS total
    FROM deduped
    ORDER BY score DESC NULLS LAST, name
    LIMIT ${limit * 4}
  `)) as Array<{
    slug: string;
    name: string;
    description: string | null;
    score: number;
    total: string;
  }>;

  return {
    type: "family",
    total: rows.length > 0 ? Number(rows[0]!.total) : 0,
    results: rows.slice(0, limit).map((r) => ({
      slug: r.slug,
      name: r.name,
      shortDescription: r.description ?? null,
      href: `/families/${r.slug}`,
      score: Number(r.score),
      matchedOn: "name",
    })),
  };
}

async function searchIngredients(
  q: string,
  limit: number,
): Promise<SearchGroup> {
  const rows = (await db.execute(sql`
    SELECT
      slug,
      canonical_name AS name,
      short_description,
      GREATEST(
        CASE WHEN LOWER(canonical_name) LIKE LOWER(${q + "%"}) THEN 1.0 ELSE 0 END,
        similarity(LOWER(canonical_name), LOWER(${q})),
        similarity(LOWER(COALESCE(short_description, '')), LOWER(${q}))
      )::float8 AS score,
      COUNT(*) OVER ()::int AS total
    FROM ingredients
    WHERE status = 'published'
      AND (
        LOWER(canonical_name) LIKE '%' || LOWER(${q}) || '%'
        OR similarity(LOWER(canonical_name), LOWER(${q})) > ${SIMILARITY_FLOOR}
        OR similarity(LOWER(COALESCE(short_description, '')), LOWER(${q})) > ${SIMILARITY_FLOOR}
      )
    ORDER BY score DESC NULLS LAST, canonical_name
    LIMIT ${limit * 4}
  `)) as Array<{
    slug: string;
    name: string;
    short_description: string | null;
    score: number;
    total: string;
  }>;

  return {
    type: "ingredient",
    total: rows.length > 0 ? Number(rows[0]!.total) : 0,
    results: rows.slice(0, limit).map((r) => ({
      slug: r.slug,
      name: r.name,
      shortDescription: r.short_description ?? null,
      href: `/ingredients/${r.slug}`,
      score: Number(r.score),
      matchedOn: "name",
    })),
  };
}

/**
 * Places — the `/place/<slug>` pages.
 *
 * A place page is SSG-built from the places that have PUBLISHED
 * associations. Live has none, so this group returns nothing — and it
 * returns nothing DELIBERATELY. A hit that links to a 404 is worse
 * than a missing group.
 *
 * The condition below is the same one the place page's `getStaticPaths`
 * uses: a place with published associations. When the associations are
 * published, this group fills in and the pages exist. Nothing here has
 * to change.
 */
async function searchPlaces(q: string, limit: number): Promise<SearchGroup> {
  // `geo_entities` has no slug column — the slug is DERIVED from the
  // name. The derivation below must match `slugifyPlace()` in
  // apps/api/src/routes/places.ts exactly, or the href 404s:
  //
  //   NFD-fold the accents, drop the combining marks, lower-case,
  //   drop apostrophes, everything else non-alphanumeric becomes a
  //   single hyphen, trim the hyphens.
  //
  // PostgreSQL's `unaccent` is not guaranteed to be installed (the
  // places route does the folding in TypeScript for the same reason),
  // so the accent folding is done with `translate()` over the Latin-1
  // range instead. A place whose name carries an accent outside that
  // range would get a slightly different slug — acceptable, because
  // such a place has no published association and so is not returned.
  const rows = (await db.execute(sql`
    SELECT
      trim(both '-' from
        regexp_replace(
          regexp_replace(
            lower(
              translate(g.name,
                'ÀÁÂÃÄÅàáâãäåÇçÈÉÊËèéêëÌÍÎÏìíîïÑñÒÓÔÕÖòóôõöÙÚÛÜùúûüÝÝýÿŠšŽž',
                'AAAAAAaaaaaaCcEEEEeeeeIIIIiiiiNnOOOOOoooooUUUUuuuuYyySsZz'
              )
            ),
            '[''’]', '', 'g'
          ),
          '[^a-z0-9]+', '-', 'g'
        )
      ) AS slug,
      g.name,
      GREATEST(
        CASE WHEN LOWER(g.name) LIKE LOWER(${q + "%"}) THEN 1.0 ELSE 0 END,
        similarity(LOWER(g.name), LOWER(${q}))
      )::float8 AS score,
      COUNT(*) OVER ()::int AS total
    FROM geo_entities g
    WHERE EXISTS (
      SELECT 1 FROM public.visible_place_associations_for_place(g.id) a
        JOIN dishes d ON d.id = a.dish_id AND d.status = 'published'
    )
      AND g.status = 'active'
      AND (
        LOWER(g.name) LIKE '%' || LOWER(${q}) || '%'
        OR similarity(LOWER(g.name), LOWER(${q})) > ${SIMILARITY_FLOOR}
      )
    ORDER BY score DESC NULLS LAST, g.name
    LIMIT ${limit * 4}
  `)) as Array<{
    slug: string;
    name: string;
    score: number;
    total: string;
  }>;

  return {
    type: "place",
    total: rows.length > 0 ? Number(rows[0]!.total) : 0,
    results: rows.slice(0, limit).map((r) => ({
      slug: r.slug,
      name: r.name,
      shortDescription: null,
      href: `/place/${r.slug}`,
      score: Number(r.score),
      matchedOn: "place",
    })),
  };
}

// ─── All the groups together ────────────────────────────────────────────

// The order the groups are SHOWN in. Dishes first, then the things a
// dish belongs to.
const GROUPS: ReadonlyArray<
  [SearchGroup["type"], (q: string, limit: number) => Promise<SearchGroup>]
> = [
  ["dish", searchDishes],
  ["family", searchFamilies],
  ["lineage", searchLineages],
  ["ingredient", searchIngredients],
  ["place", searchPlaces],
];

/**
 * Run all the groups in parallel; each capped at PER_GROUP_TIMEOUT_MS.
 *
 * A failure in one group returns an empty group instead of failing the
 * whole response. This is critical: a slow lineage query must not block
 * the user from seeing dish results.
 *
 * `complete` says whether every group really answered. An empty group
 * that timed out is not "we do not have it", so it must not be counted
 * as a gap.
 */
async function runSearch(
  q: string,
  limit: number,
  type?: SearchGroup["type"],
): Promise<{ groups: SearchGroup[]; complete: boolean }> {
  let complete = true;
  const groups = await Promise.all(
    GROUPS.filter(([t]) => type === undefined || t === type).map(
      async ([t, searcher]) => {
        const fallback: SearchGroup = { type: t, total: 0, results: [] };
        const group = await withTimeout(
          searcher(q, limit),
          PER_GROUP_TIMEOUT_MS,
          fallback,
        );
        if (group === fallback) complete = false;
        return group;
      },
    ),
  );

  // Nothing fits, so look at the dishes' other names before anybody is
  // told that the dish is missing.
  const dishGroup = groups.find((g) => g.type === "dish");
  if (dishGroup && complete && searchOutcome(q, groups) !== "good") {
    try {
      const others = await searchOtherNames(q);
      const slugs = new Set(others.map((hit) => hit.slug));
      const rest = dishGroup.results.filter((hit) => !slugs.has(hit.slug));
      dishGroup.total +=
        others.length - (dishGroup.results.length - rest.length);
      dishGroup.results = [...others, ...rest].slice(0, limit);
    } catch {
      complete = false;
    }
  }
  return { groups, complete };
}

// ─── Counting ───────────────────────────────────────────────────────────

const demandSchema = z.object({
  q: z.string().min(1).max(200),
  kind: z.enum(["search", "request"]),
  locale: z.string().max(20).optional(),
});

const demandListSchema = z.object({
  days: z.coerce.number().int().min(1).max(400).default(90),
  missing: z.enum(["0", "1"]).default("1"),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

// Four periods and not any number, so the cache below can hold them all.
const wantedListSchema = z.object({
  days: z.enum(["7", "30", "90", "365"]).default("90"),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

// Forty words per address per ten minutes. A reader looking for dinner
// stays far below it.
const newLimiter = () => new WindowLimiter(40, 10 * 60 * 1000);
let demandLimiter = newLimiter();

// The public list reads every dish name, so it is worked out at most
// every ten minutes for each period.
const wantedCache = new TtlCache<WantedList>(4, 10 * 60 * 1000);

/** For tests: forget limits and who counted what. */
export function resetSearchDemand(): void {
  demandLimiter = newLimiter();
  wantedCache.clear();
  resetSearchDemandState();
}

// A crawler that runs the page's JavaScript is not a reader.
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|monitor/i;

// ─── Route registration ─────────────────────────────────────────────────

export function registerSearchRoutes(app: FastifyInstance): void {
  app.get("/api/search", async (request, reply) => {
    const parsed = searchQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      reply.code(400);
      return {
        error: "invalid_query",
        message: parsed.error.issues[0]?.message ?? "invalid query",
        traceId: request.id,
      };
    }
    const { q, type, limit } = parsed.data;

    const start = Date.now();
    const { groups, complete } = await runSearch(q, limit, type);

    reply.header(
      "Cache-Control",
      "public, max-age=60, stale-while-revalidate=300",
    );
    return {
      query: q,
      took_ms: Date.now() - start,
      groups,
      ...(complete && type === undefined
        ? { outcome: searchOutcome(q, groups) }
        : {}),
    } satisfies SearchResponse;
  });

  /**
   * Count a finished search, or a reader's "Ask for this dish".
   *
   * The word travels in the BODY, not in the URL, so it does not end up
   * in an access log beside an address. The outcome is worked out here
   * and not taken from the browser.
   */
  app.post(
    "/api/search/demand",
    { logLevel: "warn", bodyLimit: 2048 },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const parsed = demandSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "validation_error",
          message: "Send q and kind.",
          code: 400,
          traceId: request.id,
        });
      }
      const { kind } = parsed.data;
      const term = normalizeTerm(parsed.data.q);
      if (!term || BOT.test(request.headers["user-agent"] ?? "bot")) {
        return reply.send({ counted: false });
      }
      const turn = demandLimiter.take(request.ip);
      if (!turn.ok) {
        reply.header("retry-after", String(turn.retryAfterSeconds));
        return reply.code(429).send({
          error: "too_many_requests",
          message: "Too many at once. Please try again in a few minutes.",
          code: 429,
          traceId: request.id,
        });
      }
      // Asking twice is not an error: the reader's wish IS counted.
      if (!firstToday(request.ip, kind, term)) {
        return reply.send({ counted: true });
      }
      try {
        const { groups, complete } = await runSearch(term, 5);
        if (!complete && kind === "search") {
          forgetToday(request.ip, kind, term);
          return reply.send({ counted: false });
        }
        const counted = await recordDemand({
          term,
          locale: normalizeLocale(parsed.data.locale),
          kind,
          outcome: searchOutcome(term, groups),
        });
        if (!counted) forgetToday(request.ip, kind, term);
        // Cleaning up must never cost the reader their answer.
        await purgeSearchDemand().catch((err) =>
          request.log.warn({ err }, "search demand: clean-up failed"),
        );
        return reply.send({ counted });
      } catch (err) {
        forgetToday(request.ip, kind, term);
        request.log.warn(
          { err: (err as Error).name, missingTable: isMissingTable(err) },
          "search demand: not saved",
        );
        return reply.code(503).send({
          error: "not_saved",
          message: "That could not be saved. Please try again later.",
          code: 503,
          traceId: request.id,
        });
      }
    },
  );

  // The most wanted dishes, for everyone: see listWantedDishes.
  app.get("/api/search/wanted", async (request, reply) => {
    const parsed = wantedListSchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "validation_error",
        message: "days is 7, 30, 90 or 365, and limit is 1 to 200.",
        code: 400,
        traceId: request.id,
      });
    }
    try {
      const { days, limit } = parsed.data;
      let list = wantedCache.get(days);
      if (!list) {
        list = await listWantedDishes(Number(days));
        wantedCache.set(days, list);
      }
      reply.header("Cache-Control", "public, max-age=600");
      return {
        ready: true,
        days: Number(days),
        dishes: list.dishes.slice(0, limit),
        wordsWithoutDish: list.wordsWithoutDish,
      };
    } catch (err) {
      if (!isMissingTable(err)) throw err;
      reply.header("Cache-Control", "no-store");
      return {
        ready: false,
        days: Number(parsed.data.days),
        dishes: [],
        wordsWithoutDish: 0,
      };
    }
  });

  // The most wanted words, for the admin.
  app.get("/api/admin/search-demand", async (request, reply) => {
    await app.requireRole(request, "admin");
    const params = demandListSchema.parse(request.query);
    reply.header("Cache-Control", "private, no-store");
    try {
      const rows = await listDemand({
        days: params.days,
        missingOnly: params.missing === "1",
        limit: params.limit,
      });
      return { ready: true, days: params.days, rows };
    } catch (err) {
      if (!isMissingTable(err)) throw err;
      return { ready: false, days: params.days, rows: [] };
    }
  });
}
