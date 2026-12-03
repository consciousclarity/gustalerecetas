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

import {
  citations,
  db,
  dishAnatomyParts,
  dishCultureItems,
  dishCultureItemTranslations,
  dishes,
  dishIngredients,
  dishJourneyBeats,
  dishJourneyMovements,
  dishLineages,
  dishNames,
  dishRelations,
  dishVenues,
  dishVenueTranslations,
  geoEntities,
  ingredients,
  lineages,
  media,
  relationTypes,
  sources,
} from "@gustale/db";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { httpError } from "../errors.js";
import { publishedRenditionCandidates } from "../lib/archival-scan.js";
import { depthEvidenceLabel } from "../lib/depth-tier.js";
import { mediaPublicUrl } from "./media.js";

// ─── The request ────────────────────────────────────────────────────────

const compareQuerySchema = z.object({
  a: z.string().trim().min(1, "a is required").max(120),
  b: z.string().trim().min(1, "b is required").max(120),
});

// ─── The verdict's vocabulary ──────────────────────────────────────────
//
// These are the roles that assert DESCENT — one dish came out of the
// other, or out of the same tradition with a documented route. A shared
// lineage concept with one of these roles is DOCUMENTED LINEAGE.
//
// A role that asserts a RELATIONSHIP WITHOUT DESCENT is a parallel /
// convergent reading. `cousin` is the clearest case: two branches of
// one family, neither the ancestor of the other.
const DESCENT_ROLES = new Set([
  "ancestor",
  "descendant",
  "regional_variant",
  "adaptation",
  "fusion",
  "diaspora_adaptation",
  "trade_route_spread",
  "colonial_spread",
]);

const PARALLEL_ROLES = new Set([
  "cousin",
  "parallel_evolution",
  "technique_relative",
  "ingredient_relative",
  "possible_influence",
]);

/**
 * A relation type that is a CLASSIFICATION rather than a link between
 * two dishes. `family` says "these are both soups"; it does not say
 * "these two dishes are related". The payload keeps these apart from
 * the lineage verdict so the UI never renders a family classification
 * as a relationship claim.
 */
const CLASSIFICATION_RELATIONS = new Set(["family"]);

// ─── The response shapes ───────────────────────────────────────────────

export interface CompareCitation {
  title: string | null;
  publisher: string | null;
  year: number | null;
  url: string | null;
  evidence: string | null;
}

export interface CompareCover {
  url: string;
  altText: string | null;
  credit: string | null;
  license: string | null;
}

export interface CompareSummary {
  slug: string;
  name: string;
  nativeName: string | null;
  shortDescription: string | null;
  family: string | null;
  originLocation: string | null;
  originDateEarliest: number | null;
  originDateLatest: number | null;
  //
  // A place is shown by its NAME and its KIND. There is no slug: the
  // geo vocabulary carries no reader-facing URL segment for a place,
  // and inventing one would point at a page that does not exist.
  places: Array<{ name: string; isoCode: string | null; kind: string | null }>;
  cover: CompareCover | null;
  depthAvailable: boolean;
}

export interface CompareCultureItem {
  id: string;
  kind: string | null;
  placeLabel: string | null;
  periodLabel: string | null;
  label: string;
  scopeNote: string | null;
  confidence: string | null;
  citation: CompareCitation | null;
  evidence: string | null;
}

export interface CompareVenue {
  id: string;
  name: string;
  nameGloss: string | null;
  placeLabel: string | null;
  role: string | null;
  yearsLabel: string | null;
  status: string | null;
  statusCheckedAt: string | null;
  confidence: string | null;
  citation: CompareCitation | null;
  evidence: string | null;
}

export interface CompareJourneyBeat {
  id: string;
  sequence: number;
  placeName: string;
  label: string;
  title: string | null;
  dateLabel: string | null;
  yearApprox: number | null;
  scopeNote: string | null;
  confidence: string | null;
  citation: CompareCitation | null;
  evidence: string | null;
}

export interface CompareJourneyMovement {
  id: string;
  label: string;
  confidence: string | null;
  citation: CompareCitation | null;
  evidence: string | null;
}

export interface CompareAnatomyPart {
  id: string;
  number: number;
  label: string | null;
  whatItDoes: string | null;
  xPct: number;
  yPct: number;
}

export interface CompareSourceStats {
  total: number;
  byEvidence: Record<string, number>;
}

export interface CompareDepth {
  culture: CompareCultureItem[];
  venues: CompareVenue[];
  journey: { beats: CompareJourneyBeat[]; movements: CompareJourneyMovement[] };
  anatomy: CompareAnatomyPart[];
  sourceStats: CompareSourceStats;
}

/** A vocabulary item that the diff moves between the three buckets. */
export interface CompareVocabularyItem {
  id: string;
  slug: string;
  name: string;
  note: string | null;
}

export interface CompareDiff {
  shared: CompareVocabularyItem[];
  uniqueToA: CompareVocabularyItem[];
  uniqueToB: CompareVocabularyItem[];
}

export interface CompareLineageEntry {
  lineageSlug: string;
  lineageName: string;
  lineageShortDescription: string | null;
  /** The role A asserts about this lineage. */
  roleA: string | null;
  confidenceA: string | null;
  changedElementsA: string[];
  explanationA: string | null;
  /** The role B asserts about the same lineage. */
  roleB: string | null;
  confidenceB: string | null;
  changedElementsB: string[];
  explanationB: string | null;
  /**
   * The `dish_lineages` row carries no source id, so the CITATION for a
   * lineage claim comes from the culture/venue rows that cite the same
   * source — the editorial claim and its evidence travel together
   * through the bundle, and the source is what backs the row. When no
   * source can be tied to the lineage row, this is null and the UI shows
   * the claim WITHOUT a badge rather than inventing a tier.
   *
   * THE CITATION IS PER SIDE, NOT PER ENTRY.
   * ----------------------------------------
   * Each side asserts its OWN claim about the shared concept, so each
   * side needs its OWN evidence. A single citation on the entry would
   * have to mean "the source behind whichever side happened to have
   * one" — and then it would be printed under the other side's claim
   * too, as if that source supported a claim it says nothing about.
   *
   * So A's claim carries A's citation and B's carries B's. When a side
   * has no source of its own, its citation is null and that side shows
   * the claim without a badge. A missing citation must never become a
   * borrowed one.
   */
  citationA: CompareCitation | null;
  evidenceA: string | null;
  citationB: CompareCitation | null;
  evidenceB: string | null;
}

export interface CompareRelationEntry {
  relationType: string;
  relationName: string | null;
  reason: string | null;
  isSymmetric: boolean;
  strength: number;
  classification: boolean;
  /**
   * Which dish the relation STARTS FROM, in the payload's A/B terms.
   *
   * "A influenced B" and "B influenced A" are different facts, and a
   * payload that does not say which is which leaves the reader unable
   * to tell them apart. The schema allows both directions of a
   * relation type, so both rows can come back for one pair -- and
   * without a direction they would be two identical-looking rows
   * that the UI could not even key apart.
   *
   * For a symmetric relation this is always "a", because there is no
   * direction to report.
   */
  direction: "a" | "b";
  /**
   * A stable identity for this relation, so the UI can key it.
   *
   * It carries the direction, so the two directions of one relation
   * type get DIFFERENT keys, and it carries the type, so the same
   * fact is not rendered twice under two names.
   */
  id: string;
}

export interface CompareVerdict {
  /**
   * The discriminator. One of:
   *   "documented_lineage" — a shared lineage with a DESCENT role.
   *   "parallel"          — a shared lineage with a parallel role.
   *   "shared_concept"    — a shared lineage, but no descent asserted.
   *   "family_only"       — related only by a family/technique relation.
   *   "unconnected"       — no lineage and no relation.
   */
  kind:
    | "documented_lineage"
    | "parallel"
    | "shared_concept"
    | "family_only"
    | "unconnected";
  /** A one-line, reader-facing statement of what the relationship is. */
  summary: string;
  documentedLineage: CompareLineageEntry[];
  parallel: CompareLineageEntry[];
  sharedConcept: CompareLineageEntry[];
  relations: CompareRelationEntry[];
}

export interface CompareResponse {
  a: CompareSummary;
  b: CompareSummary;
  verdict: CompareVerdict;
  ingredients: { a: CompareDiff; b: CompareDiff };
  categories: { a: CompareDiff; b: CompareDiff };
  depth: { a: CompareDepth; b: CompareDepth };
  overlap: {
    ingredients: string[];
    categories: string[];
    culture: Array<{ label: string; sourceId: string | null }>;
    journey: Array<{ label: string; dateLabel: string | null }>;
  };
}

// ─── Helpers ───────────────────────────────────────────────────────────

function readerCitation(src: {
  title: string | null;
  publisher: string | null;
  year: number | null;
  url: string | null;
  sourceClass: string | null;
}): CompareCitation {
  return {
    title: src.title,
    publisher: src.publisher,
    year: src.year,
    url: src.url,
    evidence: depthEvidenceLabel({ sourceClass: src.sourceClass }),
  };
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

/**
 * Split a vocabulary set into the three diff buckets.
 *
 * The set difference is by ID, so two entries with the same NAME but
 * different ids are still different entries — which is right: the
 * vocabulary is the authority, not the label.
 */
/**
 * Split two dishes' vocabulary into shared and unique buckets.
 *
 * WHY THE SIDES ARE NAMED, NOT POSITIONAL
 * ---------------------------------------
 * The buckets are labelled by which DISH owns the item, not by which
 * argument came first. That distinction is not cosmetic: the payload
 * exposes `a` and `b`, and the page prints "Only in <dish>" using
 * `b`'s bucket for B's column and `a`'s bucket for A's column. If the
 * buckets were positional, computing B's diff by passing B first
 * would put B's own ingredients in `uniqueToA` -- and the page would
 * print A's ingredients under the heading "Only in B", with the
 * counts still adding up perfectly.
 *
 * So `diffVocabulary` always takes (A's items, B's items) and always
 * returns items in the dish they belong to, whoever called it.
 */
function diffVocabulary(
  aItems: CompareVocabularyItem[],
  bItems: CompareVocabularyItem[],
): CompareDiff {
  const bIds = new Set(bItems.map((i) => i.id));
  const aIds = new Set(aItems.map((i) => i.id));

  const shared = aItems
    .filter((i) => bIds.has(i.id))
    .sort((x, y) => x.name.localeCompare(y.name));
  const uniqueToA = aItems
    .filter((i) => !bIds.has(i.id))
    .sort((x, y) => x.name.localeCompare(y.name));
  const uniqueToB = bItems
    .filter((i) => !aIds.has(i.id))
    .sort((x, y) => x.name.localeCompare(y.name));

  return { shared, uniqueToA, uniqueToB };
}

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
        originLocation: dishes.originLocation,
        originDateEarliest: dishes.originDateEarliest,
        originDateLatest: dishes.originDateLatest,
        status: dishes.status,
      })
      .from(dishes)
      .where(inArray(dishes.slug, [slugA, slugB]));

    const bySlug = new Map(dishRows.map((d) => [d.slug, d]));
    const dishA = bySlug.get(slugA);
    const dishB = bySlug.get(slugB);

    // A draft is not a dish a reader may see, so it is "not found"
    // here for the same reason the depth route treats it as not found.
    if (!dishA || dishA.status !== "published") {
      throw httpError(404, "not_found", "Dish not found");
    }
    if (!dishB || dishB.status !== "published") {
      throw httpError(404, "not_found", "Dish not found");
    }

    const dishIds = [dishA.id, dishB.id];

    // ── Names ─────────────────────────────────────────────────────────
    // The native name is a NAME ROW, not a column on the dish, and a
    // dish has several. The endonym is the row whose `kind` is
    // 'endonym' — the dish's own name in its own script.
    const nameRows = await db
      .select({
        dishId: dishNames.dishId,
        name: dishNames.name,
        script: dishNames.script,
        kind: dishNames.kind,
        isPrimary: dishNames.isPrimary,
      })
      .from(dishNames)
      .where(inArray(dishNames.dishId, dishIds))
      .orderBy(asc(dishNames.isPrimary));

    const nativeNameByDish = new Map<string, string | null>();
    // The DISPLAY name — the name the reader sees in the heading. It is
    // the primary name row for the requested locale, falling back to
    // the dish's canonical name. The rule is the dish route's rule
    // (`primaryName?.name ?? canonicalName`), so a dish's name reads
    // identically on its own page and in a comparison.
    const displayNameByDish = new Map<string, string>();
    for (const row of nameRows) {
      if (!displayNameByDish.has(row.dishId)) {
        displayNameByDish.set(row.dishId, row.name);
      }
    }
    // The PRIMARY name wins over the first one seen — but only for the
    // dish it belongs to, so the preference is resolved per dish and
    // not across the pair.
    for (const row of nameRows) {
      if (row.isPrimary) {
        displayNameByDish.set(row.dishId, row.name);
      }
    }
    for (const row of nameRows) {
      if (nativeNameByDish.has(row.dishId)) continue;
      // An endonym is the dish's own name. If the row is Latin-script
      // anyway (many endonyms are romanised), it is not the native
      // spelling, so the field stays null rather than duplicating
      // `name`.
      const script = (row.script ?? "").toLowerCase();
      const isLatin =
        script === "" ||
        script === "latin" ||
        script === "latn" ||
        row.kind !== "endonym" ||
        /^[a-z0-9 .,'’\-()&/]+$/i.test(row.name);
      if (!isLatin) {
        nativeNameByDish.set(row.dishId, row.name);
      }
    }

    // ── Family ────────────────────────────────────────────────────────
    // The family is a VOCABULARY dimension, joined through the generic
    // `dish_dish_families` table, which mirrors the ingredient-category
    // join. There is no exported drizzle table for it, so it is read
    // with raw SQL — exactly as `dishes.ts` reads it for its family
    // filter.
    //
    // NOTE THE SEPARATOR IN `sql.join(..., sql`, `)`. It is not
    // decoration. `sql.join` with no separator CONCATENATES the
    // fragments, and a fragment that ends in a cast makes the result
    // read as one type name: `$1::uuid$2::uuid`, which Postgres
    // rejects with `type "uuid$2" does not exist`. The error names a
    // type, so it reads like a schema problem rather than a
    // concatenation problem. The same applies to the place, media and
    // ingredient-category joins below.
    //
    // THE SELECTED `dish_id` IS THE DISH, NOT THE FAMILY.
    // -------------------------------------------------
    // `dish_dish_families.value_id` points at the FAMILY row. The
    // query used to select it under the name `dish_id`, and the
    // summary map was then keyed by that column -- so every entry was
    // filed under the family's id instead of the dish's, and
    // `familyByDish.get(dishId)` found nothing for any real dish.
    //
    // The result was a silent absence: a dish with an active family
    // link was reported as having no family at all, which reads as
    // "the Atlas has no family for this dish" when the truth is that
    // the link is there. The join itself was always right
    // (`fam.id = f.value_id`); only the column that came back was
    // mislabelled.
    const familyRows = (await db.execute(sql`
      SELECT f.dish_id AS dish_id, fam.slug, fam.name
        FROM dish_dish_families f
        JOIN dish_families fam ON fam.id = f.value_id
       WHERE f.dish_id IN (${sql.join(
         dishIds.map((id) => sql`${id}::uuid`),
         sql`, `,
       )})
         AND f.status = 'active'
       ORDER BY fam.name
    `)) as unknown as Array<{
      dish_id: string;
      slug: string;
      name: string;
    }>;

    const familyByDish = new Map<string, string | null>();
    for (const row of familyRows) {
      // The primary family wins; the rest are alternative
      // classifications of the same dish.
      if (!familyByDish.has(row.dish_id)) {
        familyByDish.set(row.dish_id, row.name);
      }
    }

    // ── Places ────────────────────────────────────────────────────────
    // `dish_place_associations` points at a geo entity through
    // `entity_id` and says what KIND of association it is through
    // `relationship_type`. Only the place's own name and the kind of
    // association are reader-facing; the provenance and the evidence
    // axes stay behind the API.
    //
    // `geo_entities` has NO `slug` column -- a geo entity is identified
    // by `iso_code` where it has one, and its `entity_type` says what
    // KIND of place it is. A place's slug would be a reader-facing URL
    // segment, and the geo vocabulary does not carry one, so the place
    // is identified here by its NAME and its KIND, which is what the
    // reader is shown.
    const placeRows = (await db.execute(sql`
      SELECT p.dish_id, g.name, g.iso_code, g.entity_type,
             p.relationship_type, p.entity_kind
        FROM dish_place_associations p
        JOIN geo_entities g ON g.id = p.entity_id
       WHERE p.dish_id IN (${sql.join(
         dishIds.map((id) => sql`${id}::uuid`),
         sql`, `,
       )})
         AND p.publication_state = 'published'
       ORDER BY g.name
    `)) as unknown as Array<{
      dish_id: string;
      name: string;
      iso_code: string | null;
      entity_type: string | null;
      relationship_type: string | null;
      entity_kind: string | null;
    }>;

    const placesByDish = new Map<
      string,
      Array<{ name: string; isoCode: string | null; kind: string | null }>
    >();
    for (const row of placeRows) {
      const list = placesByDish.get(row.dish_id) ?? [];
      list.push({
        name: row.name,
        isoCode: row.iso_code,
        kind: row.relationship_type,
      });
      placesByDish.set(row.dish_id, list);
    }

    // ── Cover media ───────────────────────────────────────────────────
    //
    // THE COVER URL MUST BE A PUBLIC RENDITION.
    // ----------------------------------------
    // The master JPG (`unattached/<uuid>.jpg`) is PRIVATE and is not
    // proxied at `/media/*`, so a URL built from it is a broken image.
    //
    // The query used to select the raw `storage_key` and build the URL
    // straight from it, so a dish whose first cover row pointed at a
    // private master produced a link that 404s in the browser. It also
    // ordered only by dish id and took the first row, so a private
    // master could win over a public rendition attached to the same
    // dish.
    //
    // The media route already knows how to answer "what is the public
    // URL for this row": take the largest PUBLISHED rendition, and
    // fall back to the storage key only when it is already in the
    // public namespace. That helper lives in `routes/media.ts` as
    // `pickPublicUrl`, and it is kept local there to avoid a circular
    // import -- so the same rule is applied here, over the same
    // shared candidate list, rather than a second guess at it.
    const coverRows = (await db.execute(sql`
      SELECT ma.target_id AS dish_id, m.storage_key, m.variants,
             m.alt_text, m.credit, m.license
        FROM media_attachments ma
        JOIN media m ON m.id = ma.media_id
       WHERE ma.target_type = 'dish'
         AND ma.role = 'cover'
         AND ma.target_id IN (${sql.join(
           dishIds.map((id) => sql`${id}::uuid`),
           sql`, `,
         )})
       ORDER BY ma.target_id
    `)) as unknown as Array<{
      dish_id: string;
      storage_key: string;
      variants: Record<string, string> | null;
      alt_text: string | null;
      credit: string | null;
      license: string | null;
    }>;

    const coverByDish = new Map<string, CompareCover>();
    for (const row of coverRows) {
      if (coverByDish.has(row.dish_id)) continue;

      const candidates = publishedRenditionCandidates({
        variants: row.variants,
      });
      const url =
        candidates.length > 0
          ? mediaPublicUrl(candidates[0]!.key)
          : row.storage_key.startsWith("dishes/")
            ? mediaPublicUrl(row.storage_key)
            : null;

      // A dish with a cover that has NO public rendition gets no
      // cover. An absent cover is honest; a link to a private object
      // is a broken image.
      if (!url) continue;

      coverByDish.set(row.dish_id, {
        url,
        altText: row.alt_text,
        credit: row.credit,
        license: row.license,
      });
    }

    // ── Culture ───────────────────────────────────────────────────────
    const cultureRows = await db
      .select({
        id: dishCultureItems.id,
        dishId: dishCultureItems.dishId,
        kind: dishCultureItems.kind,
        placeLabel: dishCultureItems.placeLabel,
        periodLabel: dishCultureItems.periodLabel,
        label: dishCultureItems.label,
        scopeNote: dishCultureItems.scopeNote,
        confidence: dishCultureItems.confidence,
        sourceId: dishCultureItems.sourceId,
        sourceTitle: sources.title,
        sourcePublisher: sources.publisher,
        sourceYear: sources.year,
        sourceUrl: sources.url,
        sourceClass: sources.sourceClass,
      })
      .from(dishCultureItems)
      .innerJoin(sources, eq(dishCultureItems.sourceId, sources.id))
      .where(inArray(dishCultureItems.dishId, dishIds))
      .orderBy(asc(dishCultureItems.createdAt));

    // The English translation wins over the base row's text — the same
    // rule the depth route uses.
    const cultureTranslations = await db
      .select({
        cultureItemId: dishCultureItemTranslations.cultureItemId,
        label: dishCultureItemTranslations.label,
        scopeNote: dishCultureItemTranslations.scopeNote,
      })
      .from(dishCultureItemTranslations)
      .innerJoin(
        dishCultureItems,
        eq(dishCultureItemTranslations.cultureItemId, dishCultureItems.id),
      )
      .where(
        and(
          inArray(dishCultureItems.dishId, dishIds),
          eq(dishCultureItemTranslations.locale, "en"),
        ),
      );
    const cultureTranslationById = new Map(
      cultureTranslations.map((t) => [t.cultureItemId, t]),
    );

    const cultureByDish = new Map<string, CompareCultureItem[]>();
    const cultureSourceByDish = new Map<string, Set<string>>();
    for (const row of cultureRows) {
      const tr = cultureTranslationById.get(row.id);
      const item: CompareCultureItem = {
        id: row.id,
        kind: row.kind,
        placeLabel: row.placeLabel,
        periodLabel: row.periodLabel,
        label: tr?.label ?? row.label,
        scopeNote: tr?.scopeNote ?? row.scopeNote,
        confidence: row.confidence,
        citation: readerCitation({
          title: row.sourceTitle,
          publisher: row.sourcePublisher,
          year: row.sourceYear,
          url: row.sourceUrl,
          sourceClass: row.sourceClass,
        }),
        evidence: depthEvidenceLabel({ sourceClass: row.sourceClass }),
      };
      const list = cultureByDish.get(row.dishId) ?? [];
      list.push(item);
      cultureByDish.set(row.dishId, list);
      const sourceSet =
        cultureSourceByDish.get(row.dishId) ?? new Set<string>();
      sourceSet.add(row.sourceId);
      cultureSourceByDish.set(row.dishId, sourceSet);
    }

    // ── Venues ────────────────────────────────────────────────────────
    //
    // THE STORED `confidence` COLUMN IS NOT SELECTED, AND THAT IS
    // DELIBERATE.
    //
    // `dish_venues.confidence` was added by migration gus-246, and that
    // migration EARLY-RETURNS when the database does not carry the
    // dish `chongqing-hot-pot` -- which is the case for the CI-shaped
    // fixture database. So a CI-shaped database has the depth tables
    // but NOT this column, and a `.select({ confidence:
    // dishVenues.confidence })` is a PARSE-TIME reference to a column
    // that does not exist there: the query fails at parse time, not at
    // row time, and the route answers 500 for every comparison.
    //
    // It would be a false memory of the schema to read a column that
    // only some databases have.
    //
    // And it would be a false answer. The house rule (see
    // `apps/api/src/lib/depth-tier.ts`) is that the badge the reader
    // sees is COMPUTED from the source's class -- S1/S2 is Documented,
    // S3-S5 is Likely, S6/S7 is Unverified -- not read from a stored
    // column. The stored column is the editor's word; the computed
    // tier is the reader's checkable fact, and the computed tier is
    // what this route already reports as `evidence`.
    //
    // So the venue's `confidence` IS its computed evidence tier, and
    // the stored column is not consulted at all. One definition, one
    // vocabulary, and no schema dependency that only some databases
    // satisfy.
    const venueRows = await db
      .select({
        id: dishVenues.id,
        dishId: dishVenues.dishId,
        name: dishVenues.name,
        nameGloss: dishVenues.nameGloss,
        placeLabel: dishVenues.placeLabel,
        role: dishVenues.role,
        yearsLabel: dishVenues.yearsLabel,
        status: dishVenues.status,
        statusCheckedAt: dishVenues.statusCheckedAt,
        sourceId: dishVenues.sourceId,
        sourceTitle: sources.title,
        sourcePublisher: sources.publisher,
        sourceYear: sources.year,
        sourceUrl: sources.url,
        sourceClass: sources.sourceClass,
      })
      .from(dishVenues)
      .innerJoin(sources, eq(dishVenues.sourceId, sources.id))
      .where(inArray(dishVenues.dishId, dishIds))
      .orderBy(asc(dishVenues.createdAt));

    const venueTranslations = await db
      .select({
        venueId: dishVenueTranslations.venueId,
        name: dishVenueTranslations.name,
      })
      .from(dishVenueTranslations)
      .innerJoin(dishVenues, eq(dishVenueTranslations.venueId, dishVenues.id))
      .where(
        and(
          inArray(dishVenues.dishId, dishIds),
          eq(dishVenueTranslations.locale, "en"),
        ),
      );
    const venueTranslationById = new Map(
      venueTranslations.map((t) => [t.venueId, t]),
    );

    const venuesByDish = new Map<string, CompareVenue[]>();
    for (const row of venueRows) {
      const tr = venueTranslationById.get(row.id);
      const venue: CompareVenue = {
        id: row.id,
        name: tr?.name ?? row.name,
        nameGloss: row.nameGloss,
        placeLabel: row.placeLabel,
        role: row.role,
        yearsLabel: row.yearsLabel,
        status: row.status,
        statusCheckedAt:
          row.statusCheckedAt instanceof Date
            ? row.statusCheckedAt.toISOString()
            : (row.statusCheckedAt ?? null),
        // The venue's confidence IS its computed evidence tier -- see
        // the note above the venue SELECT for why the stored column is
        // neither selected nor consulted.
        confidence: depthEvidenceLabel({ sourceClass: row.sourceClass }),
        citation: readerCitation({
          title: row.sourceTitle,
          publisher: row.sourcePublisher,
          year: row.sourceYear,
          url: row.sourceUrl,
          sourceClass: row.sourceClass,
        }),
        evidence: depthEvidenceLabel({ sourceClass: row.sourceClass }),
      };
      const list = venuesByDish.get(row.dishId) ?? [];
      list.push(venue);
      venuesByDish.set(row.dishId, list);
    }

    // ── Journey ───────────────────────────────────────────────────────
    //
    // A journey beat IS a chapter: it has a sequence, a place, a date
    // label and a label that explains the chapter. The date AS
    // DISPLAYED is `date_label` ("1810", "c. 1810", "1930s") — the
    // source's own precision — and `year_approx` stays the machine
    // anchor. The reader gets the displayed one.
    const beatRows = await db
      .select({
        id: dishJourneyBeats.id,
        dishId: dishJourneyBeats.dishId,
        sequence: dishJourneyBeats.sequence,
        placeName: dishJourneyBeats.placeName,
        label: dishJourneyBeats.label,
        title: dishJourneyBeats.title,
        dateLabel: dishJourneyBeats.dateLabel,
        yearApprox: dishJourneyBeats.yearApprox,
        scopeNote: dishJourneyBeats.scopeNote,
        confidence: dishJourneyBeats.confidence,
        sourceId: dishJourneyBeats.sourceId,
        sourceTitle: sources.title,
        sourcePublisher: sources.publisher,
        sourceYear: sources.year,
        sourceUrl: sources.url,
        sourceClass: sources.sourceClass,
      })
      .from(dishJourneyBeats)
      .leftJoin(sources, eq(dishJourneyBeats.sourceId, sources.id))
      .where(inArray(dishJourneyBeats.dishId, dishIds))
      .orderBy(asc(dishJourneyBeats.sequence), asc(dishJourneyBeats.id));

    // A movement is a TRAVEL between two beats of the same dish: it
    // names the route, not a place. `from_beat_id` and `to_beat_id`
    // point at the two chapters it connects.
    const movementRows = await db
      .select({
        id: dishJourneyMovements.id,
        dishId: dishJourneyMovements.dishId,
        label: dishJourneyMovements.label,
        confidence: dishJourneyMovements.confidence,
        sourceId: dishJourneyMovements.sourceId,
        sourceTitle: sources.title,
        sourcePublisher: sources.publisher,
        sourceYear: sources.year,
        sourceUrl: sources.url,
        sourceClass: sources.sourceClass,
      })
      .from(dishJourneyMovements)
      .leftJoin(sources, eq(dishJourneyMovements.sourceId, sources.id))
      .where(inArray(dishJourneyMovements.dishId, dishIds))
      .orderBy(asc(dishJourneyMovements.id));

    const beatsByDish = new Map<string, CompareJourneyBeat[]>();
    for (const row of beatRows) {
      const beat: CompareJourneyBeat = {
        id: row.id,
        sequence: row.sequence,
        placeName: row.placeName,
        label: row.label,
        title: row.title,
        dateLabel: row.dateLabel,
        yearApprox: row.yearApprox,
        scopeNote: row.scopeNote,
        confidence: row.confidence,
        citation: row.sourceId
          ? readerCitation({
              title: row.sourceTitle,
              publisher: row.sourcePublisher,
              year: row.sourceYear,
              url: row.sourceUrl,
              sourceClass: row.sourceClass,
            })
          : null,
        evidence: row.sourceId
          ? depthEvidenceLabel({ sourceClass: row.sourceClass })
          : null,
      };
      const list = beatsByDish.get(row.dishId) ?? [];
      list.push(beat);
      beatsByDish.set(row.dishId, list);
    }

    const movementsByDish = new Map<string, CompareJourneyMovement[]>();
    for (const row of movementRows) {
      const movement: CompareJourneyMovement = {
        id: row.id,
        label: row.label,
        confidence: row.confidence,
        citation: row.sourceId
          ? readerCitation({
              title: row.sourceTitle,
              publisher: row.sourcePublisher,
              year: row.sourceYear,
              url: row.sourceUrl,
              sourceClass: row.sourceClass,
            })
          : null,
        evidence: row.sourceId
          ? depthEvidenceLabel({ sourceClass: row.sourceClass })
          : null,
      };
      const list = movementsByDish.get(row.dishId) ?? [];
      list.push(movement);
      movementsByDish.set(row.dishId, list);
    }

    // ── Anatomy ───────────────────────────────────────────────────────
    //
    // The anatomy's own words live in columns a migration added, and a
    // database that has not had that migration applied has them NULL.
    // The depth route asks information_schema first for exactly this
    // reason — a query that names a missing column takes the whole
    // route down. This route does the same.
    const anatomyHasWords = await db
      .execute(sql`
      SELECT COUNT(*)::int AS n FROM information_schema.columns
       WHERE table_name = 'dish_anatomy_parts'
         AND column_name IN ('label', 'what_it_does')
    `)
      .then((r) => {
        const rows = r as unknown as Array<{ n: number }>;
        return (rows[0]?.n ?? 0) === 2;
      });

    //
    // THE WORD COLUMNS ARE SELECTED ONLY WHEN THEY EXIST.
    //
    // The probe above decides whether to ASK for them; it is not
    // enough to null the values out afterwards. Naming a column that
    // the database does not have is a PARSE-TIME failure: Postgres
    // rejects the statement before it reads a single row, so the whole
    // route answers 500 -- including the culture, the ingredients, the
    // lineage, everything that IS ready. This is the same trap the
    // depth route documents, and the same remedy: the select spreads
    // the word columns in only when the probe found them.
    const anatomyRows = await db
      .select({
        id: dishAnatomyParts.id,
        dishId: dishAnatomyParts.dishId,
        number: dishAnatomyParts.number,
        componentRef: dishAnatomyParts.componentRef,
        ...(anatomyHasWords ? { label: dishAnatomyParts.label } : {}),
        ...(anatomyHasWords ? { whatItDoes: dishAnatomyParts.whatItDoes } : {}),
        xPct: dishAnatomyParts.xPct,
        yPct: dishAnatomyParts.yPct,
      })
      .from(dishAnatomyParts)
      .where(inArray(dishAnatomyParts.dishId, dishIds))
      .orderBy(asc(dishAnatomyParts.number));

    const anatomyByDish = new Map<string, CompareAnatomyPart[]>();
    for (const row of anatomyRows) {
      const part: CompareAnatomyPart = {
        id: row.id,
        number: row.number,
        // The word columns are not in the select at all on a database
        // that does not have them, so the read has to be guarded too.
        label: anatomyHasWords
          ? ((row as { label?: string | null }).label ?? null)
          : null,
        whatItDoes: anatomyHasWords
          ? ((row as { whatItDoes?: string | null }).whatItDoes ?? null)
          : null,
        xPct: Number(row.xPct),
        yPct: Number(row.yPct),
      };
      const list = anatomyByDish.get(row.dishId) ?? [];
      list.push(part);
      anatomyByDish.set(row.dishId, list);
    }

    // ── Ingredients ───────────────────────────────────────────────────
    const ingredientRows = await db
      .select({
        dishId: dishIngredients.dishId,
        id: ingredients.id,
        slug: ingredients.slug,
        // The ingredient's display name is its CANONICAL name; the
        // human-readable names live in the ingredient's translation
        // rows, which the dish page reads separately.
        name: ingredients.canonicalName,
        preparationNote: dishIngredients.preparationNote,
      })
      .from(dishIngredients)
      .innerJoin(ingredients, eq(dishIngredients.ingredientId, ingredients.id))
      .where(inArray(dishIngredients.dishId, dishIds))
      .orderBy(asc(ingredients.canonicalName));

    const ingredientsByDish = new Map<string, CompareVocabularyItem[]>();
    for (const row of ingredientRows) {
      const item: CompareVocabularyItem = {
        id: row.id,
        slug: row.slug,
        name: row.name,
        note: row.preparationNote,
      };
      const list = ingredientsByDish.get(row.dishId) ?? [];
      // A dish may list the same ingredient in several variant forms
      // (the natural key is dish + ingredient + variant). The diff is
      // about the INGREDIENT, so the variants collapse to one entry.
      if (!list.some((i) => i.id === item.id)) {
        list.push(item);
      }
      ingredientsByDish.set(row.dishId, list);
    }

    // ── Ingredient categories ─────────────────────────────────────────
    //
    // `dish_dish_ingredient_categories` has NO exported drizzle table:
    // the join is a generic `value_id` table shared by every
    // vocabulary dimension. So it is read with raw SQL, exactly as
    // `dishes.ts` and `atlas.ts` already read it.
    const categoryRows = (await db.execute(sql`
      SELECT j.dish_id, c.id, c.slug, c.name
        FROM dish_dish_ingredient_categories j
        JOIN ingredient_categories c ON c.id = j.value_id
       WHERE j.dish_id IN (${sql.join(
         dishIds.map((id) => sql`${id}::uuid`),
         sql`, `,
       )})
         AND j.status = 'active'
       ORDER BY c.name
    `)) as unknown as Array<{
      dish_id: string;
      id: string;
      slug: string;
      name: string;
    }>;

    const categoriesByDish = new Map<string, CompareVocabularyItem[]>();
    for (const row of categoryRows) {
      const item: CompareVocabularyItem = {
        id: row.id,
        slug: row.slug,
        name: row.name,
        note: null,
      };
      const list = categoriesByDish.get(row.dish_id) ?? [];
      if (!list.some((i) => i.id === item.id)) {
        list.push(item);
      }
      categoriesByDish.set(row.dish_id, list);
    }

    // ── Lineages ──────────────────────────────────────────────────────
    const lineageRows = await db
      .select({
        dishId: dishLineages.dishId,
        lineageId: dishLineages.lineageId,
        lineageSlug: lineages.slug,
        lineageName: lineages.name,
        lineageShortDescription: lineages.shortDescription,
        role: dishLineages.role,
        confidenceLevel: dishLineages.confidenceLevel,
        changedElements: dishLineages.changedElements,
        explanation: dishLineages.explanation,
      })
      .from(dishLineages)
      .innerJoin(lineages, eq(dishLineages.lineageId, lineages.id))
      .where(inArray(dishLineages.dishId, dishIds))
      .orderBy(asc(lineages.name));

    const lineageByDish = new Map<string, typeof lineageRows>();
    for (const row of lineageRows) {
      const list = lineageByDish.get(row.dishId) ?? [];
      list.push(row);
      lineageByDish.set(row.dishId, list);
    }

    // A lineage row has no source id, so its CITATION comes from the
    // source that backs the culture/venue rows of the same dish. The
    // editorial claim and its evidence travel together through a
    // bundle, so the source that supports the dish's claims is the
    // source that supports the lineage row. When there is no such
    // source, the claim is returned WITHOUT a badge rather than with a
    // borrowed one.
    const sourceIdByDish = new Map<string, string | null>();
    for (const [dishId, sourceIds] of cultureSourceByDish) {
      const first = [...sourceIds][0] ?? null;
      sourceIdByDish.set(dishId, first);
    }

    const citationRowsForLineages = [...sourceIdByDish.values()].filter(
      (id): id is string => !!id,
    );
    const lineageSourceRows = citationRowsForLineages.length
      ? await db
          .select({
            id: sources.id,
            title: sources.title,
            publisher: sources.publisher,
            year: sources.year,
            url: sources.url,
            sourceClass: sources.sourceClass,
          })
          .from(sources)
          .where(inArray(sources.id, citationRowsForLineages))
      : [];
    const lineageSourceById = new Map(lineageSourceRows.map((s) => [s.id, s]));

    const lineageByConcept = new Map<string, CompareLineageEntry>();

    const conceptsA = lineageByDish.get(dishA.id) ?? [];
    const conceptsB = lineageByDish.get(dishB.id) ?? [];
    const conceptsBById = new Map(conceptsB.map((l) => [l.lineageId, l]));

    // The citation is built PER SIDE, from that side's own sources.
    // Building one citation for the entry and printing it under both
    // claims would mean showing A's source as evidence for a claim
    // only B made.
    const citationFor = (
      dishId: string,
    ): {
      citation: CompareCitation | null;
      evidence: string | null;
    } => {
      const sourceId = sourceIdByDish.get(dishId) ?? null;
      const src = sourceId ? lineageSourceById.get(sourceId) : undefined;
      return {
        citation: src
          ? readerCitation({
              title: src.title,
              publisher: src.publisher,
              year: src.year,
              url: src.url,
              sourceClass: src.sourceClass,
            })
          : null,
        evidence: src
          ? depthEvidenceLabel({ sourceClass: src.sourceClass })
          : null,
      };
    };

    const citationA = citationFor(dishA.id);
    const citationB = citationFor(dishB.id);

    for (const la of conceptsA) {
      const lb = conceptsBById.get(la.lineageId);

      // A concept that ONLY one side has is not a comparison. It
      // says nothing about how the two dishes relate, and letting it
      // into the verdict buckets would let a dish's private ancestry
      // decide the verdict for a pair it has no claim about -- and
      // then swapping the two dishes could change the answer.
      //
      // So an entry exists only when BOTH sides are on the concept.
      if (!lb) continue;

      lineageByConcept.set(la.lineageId, {
        lineageSlug: la.lineageSlug,
        lineageName: la.lineageName,
        lineageShortDescription: la.lineageShortDescription,
        roleA: la.role,
        confidenceA: la.confidenceLevel,
        changedElementsA: asStringArray(la.changedElements),
        explanationA: la.explanation,
        roleB: lb.role,
        confidenceB: lb.confidenceLevel,
        changedElementsB: asStringArray(lb.changedElements),
        explanationB: lb.explanation,
        citationA: citationA.citation,
        evidenceA: citationA.evidence,
        citationB: citationB.citation,
        evidenceB: citationB.evidence,
      });
    }

    // ── Relations ─────────────────────────────────────────────────────
    const relationRows = await db
      .select({
        fromDishId: dishRelations.fromDishId,
        toDishId: dishRelations.toDishId,
        relationType: dishRelations.relationType,
        relationName: relationTypes.name,
        reason: dishRelations.reason,
        isSymmetric: dishRelations.isSymmetric,
        strength: dishRelations.strength,
        status: dishRelations.status,
      })
      .from(dishRelations)
      .leftJoin(
        relationTypes,
        eq(dishRelations.relationTypeId, relationTypes.id),
      )
      .where(
        and(
          inArray(dishRelations.fromDishId, dishIds),
          inArray(dishRelations.toDishId, dishIds),
        ),
      );

    const relations: CompareRelationEntry[] = [];
    for (const row of relationRows) {
      // A relation between A and B in either direction counts, and the
      // payload is always A→B oriented.
      const isAB =
        (row.fromDishId === dishA.id && row.toDishId === dishB.id) ||
        (row.fromDishId === dishB.id && row.toDishId === dishA.id);
      if (!isAB) continue;
      // A quarantined relation is excluded from the public view
      // everywhere else in the app, so it is excluded here too.
      if (row.status === "quarantined") continue;

      // The direction is reported, not flattened.
      //
      // The schema allows a relation of a type in either direction
      // between the same pair, so "A influenced B" and "B influenced A"
      // can both come back. The payload used to drop the endpoints, so
      // the two arrived as two identical-looking rows -- and the UI
      // keyed on the relation type, so React saw a duplicate key and
      // the reader could not tell which dish influenced which.
      //
      // The direction is "a" when the row starts at A. For a
      // SYMMETRIC relation there is no direction to report, and both
      // orientations would be the same fact, so it is always "a" and
      // the row is emitted once.
      const direction: "a" | "b" =
        row.isSymmetric || row.fromDishId === dishA.id ? "a" : "b";

      relations.push({
        relationType: row.relationType,
        relationName: row.relationName,
        reason: row.reason,
        isSymmetric: row.isSymmetric,
        strength: row.strength,
        classification: CLASSIFICATION_RELATIONS.has(row.relationType),
        direction,
        // The id carries the direction, so the two directions of one
        // relation type get DIFFERENT keys, and it carries the type,
        // so one fact is not rendered twice under two names.
        id: `${row.relationType}:${direction}`,
      });
    }

    // A symmetric relation is ONE fact, so it is emitted once however
    // many rows happen to describe it.
    const seenRelationIds = new Set<string>();
    const dedupedRelations = relations.filter((rel) => {
      if (rel.isSymmetric) {
        if (seenRelationIds.has(rel.id)) return false;
        seenRelationIds.add(rel.id);
      }
      return true;
    });

    relations.length = 0;
    relations.push(...dedupedRelations);
    relations.sort(
      (x, y) =>
        x.relationType.localeCompare(y.relationType) ||
        x.direction.localeCompare(y.direction),
    );

    // ── The verdict ───────────────────────────────────────────────────
    //
    // The buckets are decided by the ROLES the two dishes assert on a
    // shared lineage concept, in this order:
    //
    //   1. either side asserts a DESCENT role → documented lineage
    //   2. either side asserts a PARALLEL role → parallel
    //   3. the concept is shared but only weakly → shared concept
    //
    // The order matters: a concept where A says `descendant` and B
    // says `cousin` is DOCUMENTED LINEAGE (the descent is attested),
    // even though B's own view of it is parallel.
    const documentedLineage: CompareLineageEntry[] = [];
    const parallel: CompareLineageEntry[] = [];
    const sharedConcept: CompareLineageEntry[] = [];

    for (const entry of lineageByConcept.values()) {
      const roles = [entry.roleA, entry.roleB].filter((r): r is string => !!r);
      const hasDescent = roles.some((r) => DESCENT_ROLES.has(r));
      const hasParallel = roles.some((r) => PARALLEL_ROLES.has(r));

      if (hasDescent) {
        documentedLineage.push(entry);
      } else if (hasParallel) {
        parallel.push(entry);
      } else {
        sharedConcept.push(entry);
      }
    }

    const sortByName = (
      x: CompareLineageEntry,
      y: CompareLineageEntry,
    ): number => x.lineageName.localeCompare(y.lineageName);
    documentedLineage.sort(sortByName);
    parallel.sort(sortByName);
    sharedConcept.sort(sortByName);

    let verdictKind: CompareVerdict["kind"];
    let verdictSummary: string;

    if (documentedLineage.length > 0) {
      verdictKind = "documented_lineage";
      const names = documentedLineage.map((e) => e.lineageName).join(", ");
      verdictSummary = `These two dishes are documented as sharing the ${names} ${
        documentedLineage.length === 1 ? "line" : "lines"
      }.`;
    } else if (parallel.length > 0) {
      verdictKind = "parallel";
      const names = parallel.map((e) => e.lineageName).join(", ");
      verdictSummary = `These two dishes sit in the same ${names} tradition without a documented descent between them.`;
    } else if (sharedConcept.length > 0) {
      verdictKind = "shared_concept";
      const names = sharedConcept.map((e) => e.lineageName).join(", ");
      verdictSummary = `These two dishes share the ${names} ${
        sharedConcept.length === 1 ? "lineage" : "lineages"
      }, but no descent is claimed between them.`;
    } else if (relations.length > 0) {
      const nonClassification = relations.filter((r) => !r.classification);
      if (nonClassification.length > 0) {
        verdictKind = "family_only";
        const names = nonClassification
          .map((r) => r.relationName ?? r.relationType)
          .join(", ");
        verdictSummary = `These two dishes are linked by ${names} — a likeness, not a shared history.`;
      } else {
        verdictKind = "family_only";
        verdictSummary =
          "These two dishes are classified in the same family, which is a grouping rather than a link between them.";
      }
    } else {
      verdictKind = "unconnected";
      verdictSummary =
        "Nothing in the Atlas connects these two dishes yet. They may still share ingredients — that is a comparison of parts, not of history.";
    }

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
      originLocation: dish.originLocation,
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

    const sourceStatsFor = (
      culture: CompareCultureItem[],
      venues: CompareVenue[],
    ): CompareSourceStats => {
      const byEvidence: Record<string, number> = {};
      const seen = new Set<string>();
      for (const item of [...culture, ...venues]) {
        const tier = item.evidence ?? "unverified";
        byEvidence[tier] = (byEvidence[tier] ?? 0) + 1;
        if (item.citation?.title) seen.add(item.citation.title);
      }
      return { total: seen.size, byEvidence };
    };

    const depthFor = (
      culture: CompareCultureItem[],
      venues: CompareVenue[],
      beats: CompareJourneyBeat[],
      movements: CompareJourneyMovement[],
      anatomy: CompareAnatomyPart[],
    ): CompareDepth => ({
      culture,
      venues,
      journey: { beats, movements },
      anatomy,
      sourceStats: sourceStatsFor(culture, venues),
    });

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
      verdict: {
        kind: verdictKind,
        summary: verdictSummary,
        documentedLineage,
        parallel,
        sharedConcept,
        relations,
      },
      ingredients: { a: ingredientDiffA, b: ingredientDiffB },
      categories: { a: categoryDiffA, b: categoryDiffB },
      depth: {
        a: depthFor(
          cultureA,
          venuesA,
          beatsA,
          movementsA,
          anatomyByDish.get(dishA.id) ?? [],
        ),
        b: depthFor(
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
