/**
 * The six tools and the one resource.
 *
 * EVERY TOOL IS EVIDENCE-HONEST
 * -----------------------------
 * Gustale's own rules, applied here:
 *
 *   - A claim without its source is not a Gustale tool, it is a
 *     plausible-sounding one. So `get_sources_for_dish` keeps the
 *     review status, the evidence status and the stance, and never
 *     presents a `research_pending` claim as settled.
 *   - A missing section is reported as missing. Empty arrays come
 *     with a coverage note, never with a fabricated value.
 *   - Two dishes that share an ingredient are NOT in a documented
 *     descent. `compare_dishes` separates the documented lineage from
 *     the parallel from the unconnected, and never infers descent
 *     from shared ingredients.
 *   - An image's licence is whatever the image's licence says. An
 *     AI-generated illustration is not CC-BY-SA and is never
 *     presented as one.
 */

import {
  type Attribution,
  attribution,
  type Coverage,
  coverage,
  MEDIA_LICENSE_NOTE,
} from "./attribution.js";
import { all, ftsQuery, hasTable, one, SQL, scalarText } from "./queries.js";
import type { OpenDataStore } from "./store.js";

/** The default number of search results. */
export const DEFAULT_LIMIT = 10;
/** The most results a search may return. */
export const MAX_LIMIT = 50;

/** A search result. */
export interface SearchHit {
  readonly slug: string;
  readonly canonicalName: string;
  readonly shortDescription: string | null;
  readonly cuisines: readonly string[];
  readonly families: readonly string[];
  readonly url: string;
}

/**
 * The roles that assert DESCENT -- one dish came out of the other, or
 * out of the same tradition with a documented route.
 *
 * These are the site's own lists (apps/api/src/routes/compare.ts), so
 * the MCP server and the site reach the same verdict on the same
 * data.
 */
export const DESCENT_ROLES: ReadonlySet<string> = new Set([
  "ancestor",
  "descendant",
  "regional_variant",
  "adaptation",
  "fusion",
  "diaspora_adaptation",
  "trade_route_spread",
  "colonial_spread",
]);

/** The roles that assert a RELATIONSHIP WITHOUT DESCENT. */
export const PARALLEL_ROLES: ReadonlySet<string> = new Set([
  "cousin",
  "parallel_evolution",
  "technique_relative",
  "ingredient_relative",
  "possible_influence",
]);

/** A relation type that is a CLASSIFICATION rather than a link. */
const CLASSIFICATION_RELATION_TYPES: ReadonlySet<string> = new Set([
  "family",
  "technique",
]);

function text(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

function num(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function bool(value: unknown): boolean {
  return value === 1 || value === true || value === "1";
}

/**
 * An ingredient's quantity, as the export publishes it.
 *
 * THE QUANTITY IS TEXT, AND THAT IS THE POINT.
 *
 * The export stores a quantity in one text column, and the values in
 * it are the cook's words:
 *
 *     "to taste"              "a coconut's worth"
 *     "a few torn leaves"     "500"
 *
 * Reading that column as a NUMBER erases every one of the words and
 * leaves only the digits -- so "to taste" became null, and the
 * reader was told the ingredient had no quantity at all, when the
 * cook had said exactly how much.
 *
 * So the quantity is reported as TEXT, always. A client that wants a
 * number can parse "500"; a client that wants the cook's words gets
 * them. What it must not do is lose them.
 *
 * The numeric value is ALSO reported, when the text really is a
 * number, so a client does not have to parse it to know that 500 is
 * bigger than 4.
 */
/**
 * A beat's YEAR, read from the year column or from its date label.
 *
 * THE YEAR IS USUALLY IN THE LABEL, NOT IN THE COLUMN.
 *
 * The export's `year_approx` is NULL for the published beats -- the
 * year lives in the human-readable label ("1926", "late 19th
 * century"). So a span read from the column alone reports the dish
 * as UNDATED, and the reader is shown a blank where the history was.
 *
 * This is the same rule the site's own diffusion map uses, so the
 * MCP server and the site agree on what is dated and what is not.
 *
 * The LABEL is not trusted blindly: only a plausible YEAR is taken
 * from it. A label of "19th century" has no year in it, and a label
 * of "since 1926" is read as 1926. A label that carries no year at
 * all leaves the beat UNDATED -- and a beat is counted as dated only
 * when a year was actually found for it.
 */
function beatYear(yearApprox: unknown, dateLabel: unknown): number | null {
  const fromColumn = num(yearApprox);
  if (fromColumn !== null) return fromColumn;

  const label = text(dateLabel);
  if (!label) return null;

  // The years in the label, oldest first so the FIRST one is the
  // earliest -- "1900-1910" is 1900.
  const matches = label.match(/\b(1[0-9]{3}|20[0-9]{2})\b/g);
  if (!matches || matches.length === 0) return null;

  const years = matches.map((m) => Number(m)).filter((y) => Number.isFinite(y));
  if (years.length === 0) return null;
  return Math.min(...years);
}

function quantity(value: unknown): {
  text: string | null;
  numeric: number | null;
} {
  if (value === null || value === undefined) {
    return { text: null, numeric: null };
  }
  const asText = String(value).trim();
  if (asText === "") {
    return { text: null, numeric: null };
  }
  const asNumber = Number(asText);
  return {
    text: asText,
    numeric: Number.isFinite(asNumber) ? asNumber : null,
  };
}

/**
 * The review statuses that mean a claim has been SETTLED.
 *
 * A claim is only settled when its review status is one of these.
 */
const SETTLED_REVIEW_STATUSES: ReadonlySet<string> = new Set([
  "verified",
  "accepted",
  "approved",
  "published",
  "settled",
]);

/**
 * The evidence statuses that mean a claim is NOT settled.
 *
 * These are the ones the export uses for work that is still open. A
 * claim carrying any of them is NOT settled, whatever its review
 * status says.
 */
const UNSETTLED_EVIDENCE_STATUSES: ReadonlySet<string> = new Set([
  "research_pending",
  "provisional",
  "unverified",
  "pending",
  "disputed",
  "rejected",
]);

/**
 * Is this claim SETTLED -- established, and safe to present as fact?
 *
 * IT FAILS CLOSED. Both conditions must hold:
 *
 *   1. the review status is EXPLICITLY one of the settled statuses;
 *   2. the evidence status is not one of the unsettled ones.
 *
 * WHY NOT "NOT UNSETTLED"
 * -----------------------
 * The obvious rule is the negative one: a claim is settled unless it
 * is marked as still being researched. That rule is wrong, and the
 * live export shows exactly how.
 *
 * EVERY one of the 1,317 claims in the published `v_dish_sources` has
 * `review_status = 'research_pending'` and
 * `claim_evidence_status = 'provisional'`. A negative rule that only
 * knew about `research_pending` would see `provisional`, decide it was
 * fine, and report all 1,317 claims as SETTLED -- which is the exact
 * opposite of the truth, on every claim, in the shipped data.
 *
 * So the rule is positive: only an explicitly settled review status
 * counts, and ANY unsettled evidence status vetoes it. A claim whose
 * status is blank, unknown, or a value this code has never seen is
 * NOT settled -- because a status this code does not recognise is not
 * a status this code can vouch for.
 */
export function isSettledClaim(
  reviewStatus: string | null | undefined,
  claimEvidenceStatus: string | null | undefined,
): boolean {
  const review = (reviewStatus ?? "").trim().toLowerCase();
  const evidence = (claimEvidenceStatus ?? "").trim().toLowerCase();

  if (!SETTLED_REVIEW_STATUSES.has(review)) {
    return false;
  }
  if (UNSETTLED_EVIDENCE_STATUSES.has(evidence)) {
    return false;
  }
  return true;
}

function stringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((v) => String(v));
  }
  if (typeof value === "string" && value.trim() !== "") {
    // The exported changed_elements is a JSON array in a text column.
    try {
      const parsed = JSON.parse(value) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.map((v) => String(v));
      }
    } catch {
      // Not JSON -- fall through and treat it as a plain string.
    }
    return [value];
  }
  return [];
}

/** The cuisines of a dish, from the view. */
function cuisinesOf(store: OpenDataStore, slug: string): string[] {
  return all(store.db, SQL.get_dish_cuisines.sql, [slug]).map(
    (r) => text(r.name) ?? text(r.slug) ?? "",
  );
}

/** The families of a dish, from the view. */
function familiesOf(store: OpenDataStore, slug: string): string[] {
  return all(store.db, SQL.get_dish_families.sql, [slug]).map(
    (r) => text(r.name) ?? text(r.slug) ?? "",
  );
}

/**
 * Whether a dish has a cuisine that matches, by slug or by name.
 *
 * The comparison is case-insensitive, and the slug is compared with
 * its dashes as dashes -- "noodle-soup" and "Noodle Soup" are the
 * same thing to a reader, and the export stores the first.
 */
function matchesCuisine(
  store: OpenDataStore,
  slug: string,
  wanted: string,
): boolean {
  const rows = all(store.db, SQL.search_dishes_cuisine_slugs.sql, [slug]);
  return rows.some((r) => {
    const rowSlug = text(r.slug);
    const rowName = text(r.name);
    return (
      (rowSlug !== null && rowSlug.toLowerCase() === wanted) ||
      (rowName !== null && rowName.toLowerCase() === wanted)
    );
  });
}

/** Whether a dish has a family that matches, by slug or by name. */
function matchesFamily(
  store: OpenDataStore,
  slug: string,
  wanted: string,
): boolean {
  const rows = all(store.db, SQL.search_dishes_family_slugs.sql, [slug]);
  return rows.some((r) => {
    const rowSlug = text(r.slug);
    const rowName = text(r.name);
    return (
      (rowSlug !== null && rowSlug.toLowerCase() === wanted) ||
      (rowName !== null && rowName.toLowerCase() === wanted)
    );
  });
}

/** Whether a dish has a category that matches, by slug or by name. */
function matchesCategory(
  store: OpenDataStore,
  slug: string,
  wanted: string,
): boolean {
  const rows = all(store.db, SQL.search_dishes_categories.sql, [slug]);
  return rows.some((r) => {
    const rowSlug = text(r.slug);
    const rowName = text(r.name);
    return (
      (rowSlug !== null && rowSlug.toLowerCase() === wanted) ||
      (rowName !== null && rowName.toLowerCase() === wanted)
    );
  });
}

/**
 * search_dishes
 *
 * The FTS5 index is `unicode61 remove_diacritics 2`, so "pho" finds
 * "Phở" -- the tokenizer strips the diacritics and folds them.
 */
export function searchDishes(
  store: OpenDataStore,
  args: {
    query: string;
    cuisine?: string | undefined;
    family?: string | undefined;
    category?: string | undefined;
    limit?: number | undefined;
  },
): {
  results: SearchHit[];
  query: string;
  coverage: Coverage;
  /**
   * The attribution -- the source, the build and the licences.
   *
   * It is on EVERY return path, including the empty one. A search
   * that found nothing still returns data from Gustale, and the
   * caller is still owed the licence.
   */
  attribution: Attribution;
} {
  const limit = Math.min(
    Math.max(1, Math.floor(args.limit ?? DEFAULT_LIMIT)),
    MAX_LIMIT,
  );
  const match = ftsQuery(args.query);

  if (match === "") {
    return {
      results: [],
      query: args.query,
      coverage: coverage(
        { results: 0 },
        "The query had no searchable term in it. Punctuation and operators are not search terms.",
      ),
      attribution: attribution(store.buildId),
    };
  }

  // The filters are applied AFTER the FTS search, by slug, so the
  // rank order of the search is preserved and the limit applies to
  // the filtered set.
  const rows = all(
    store.db,
    // THE JOIN IS ON THE SLUG. `dishes.id` is a UUID and
    // `dish_fts.rowid` is an INTEGER, so joining those matches
    // nothing -- the search returned zero results for every query,
    // including "pho", while the FTS index itself was fine.
    SQL.search_dishes.sql,
    [match, limit * 10],
  );

  const cuisine = args.cuisine?.trim().toLowerCase();
  const family = args.family?.trim().toLowerCase();
  const category = args.category?.trim().toLowerCase();

  const results: SearchHit[] = [];
  for (const row of rows) {
    const slug = text(row.slug);
    if (!slug) continue;

    const cuisines = cuisinesOf(store, slug);
    const families = familiesOf(store, slug);

    // THE FILTER MATCHES THE SLUG OR THE NAME.
    //
    // The tool's own description promises "by its slug or name", and
    // the promise was not kept: the filter compared against the
    // cuisine's NAME only, so `cuisine: "noodle-soup"` -- a slug --
    // matched nothing at all, and a reader was told the export held
    // no such dish.
    //
    // The slug is how the export names things and the name is how a
    // reader asks for them. Both are honoured.
    if (cuisine && !matchesCuisine(store, slug, cuisine)) {
      continue;
    }
    if (family && !matchesFamily(store, slug, family)) {
      continue;
    }
    if (category && !matchesCategory(store, slug, category)) {
      continue;
    }

    results.push({
      slug,
      canonicalName: text(row.canonical_name) ?? slug,
      shortDescription: text(row.short_description),
      cuisines,
      families,
      url: `https://gustale.com/dishes/${slug}/`,
    });

    if (results.length >= limit) break;
  }

  return {
    results,
    query: args.query,
    coverage: coverage(
      { results: results.length },
      results.length === 0
        ? "Nothing in the published export matched. The export holds the dishes that have been published, so an unpublished dish is not findable here."
        : "Ranked by BM25 through the FTS5 index, which searches the canonical name, the short and long descriptions and every name the dish goes by -- including endonyms, so 'shakshouka' finds 'shakshuka'.",
    ),
    attribution: attribution(store.buildId),
  };
}

/**
 * get_dish
 *
 * The full structured record.
 */
export function getDish(
  store: OpenDataStore,
  args: { slug: string },
): Record<string, unknown> | null {
  const slug = args.slug.trim();
  const core = one(store.db, SQL.get_dish_core.sql, [slug]);
  if (!core) return null;

  const names = all(store.db, SQL.get_dish_names.sql, [slug]).map((r) => ({
    language: text(r.language),
    script: text(r.script),
    name: text(r.name),
    kind: text(r.kind),
    isPrimary: bool(r.is_primary),
    source: text(r.source),
  }));

  const cuisines = all(store.db, SQL.get_dish_cuisines.sql, [slug]).map(
    (r) => ({
      slug: text(r.slug),
      name: text(r.name),
      isPrimary: bool(r.is_primary),
    }),
  );

  const families = all(store.db, SQL.get_dish_families.sql, [slug]).map(
    (r) => ({
      slug: text(r.slug),
      name: text(r.name),
      isPrimary: bool(r.is_primary),
    }),
  );

  const categories = all(store.db, SQL.get_dish_categories.sql, [slug]).map(
    (r) => ({
      slug: text(r.slug),
      name: text(r.name),
      kind: text(r.kind),
      isPrimary: bool(r.is_primary),
    }),
  );

  const ingredientCategories = all(
    store.db,
    SQL.get_dish_ingredient_categories.sql,
    [slug],
  ).map((r) => ({ slug: text(r.slug), name: text(r.name) }));

  const placeAssociations = all(store.db, SQL.get_dish_place_associations.sql, [
    slug,
  ]).map((r) => ({
    relationshipType: text(r.relationship_type),
    entityKind: text(r.entity_kind),
    entityId: text(r.entity_id),
    explanation: text(r.explanation),
    qualifiers: stringArray(r.qualifiers),
    evidenceStatus: text(r.evidence_status),
    disputeState: text(r.dispute_state),
    reviewState: text(r.review_state),
    publicationState: text(r.publication_state),
  }));

  const ingredients = all(store.db, SQL.get_dish_ingredients.sql, [slug]).map(
    (r) => ({
      name: text(r.name),
      slug: text(r.ingredient_slug),
      category: text(r.category),
      status: text(r.status),
      quantity: quantity(r.quantity),
      unit: text(r.unit),
      optional: bool(r.is_optional),
      preparationNote: text(r.preparation_note),
    }),
  );

  // The practice notes: how the dish is actually made at the table.
  //
  // The live table is EMPTY, so this comes back empty for every
  // published dish today. It is still queried, so that a client can
  // tell "there are no practice notes" from "practice notes were not
  // looked at".
  const practiceNotes = all(store.db, SQL.get_dish_practice_notes.sql, [
    slug,
  ]).map((r) => ({
    id: text(r.id),
    kind: text(r.kind),
    sequence: num(r.sequence),
    dimension: text(r.dimension),
    label: text(r.label),
    labelLocal: text(r.label_local),
    whatChanges: text(r.what_changes),
    howAchieved: text(r.how_achieved),
    whatIsPerceived: text(r.what_is_perceived),
    sensoryText: text(r.sensory_text),
    instructionText: text(r.instruction_text),
    questionText: text(r.question_text),
    answerText: text(r.answer_text),
    country: text(r.country),
    region: text(r.region),
    contextKind: text(r.context_kind),
    difference: text(r.difference),
    studyKind: text(r.study_kind),
    studyPayload: stringArray(r.study_payload),
    mediaId: text(r.media_id),
    scopeCaption: text(r.scope_caption),
    altText: text(r.alt_text),
    sourceId: text(r.source_id),
    locator: text(r.locator),
    scopeNote: text(r.scope_note),
  }));

  const anatomy = all(store.db, SQL.get_dish_anatomy_parts.sql, [slug]).map(
    (r) => ({
      number: num(r.number),
      componentRef: text(r.component_ref),
      xPct: num(r.x_pct),
      yPct: num(r.y_pct),
      label: text(r.label),
      whatItDoes: text(r.what_it_does),
      reviewState: text(r.review_state),
    }),
  );

  const cultureItems = all(store.db, SQL.get_dish_culture_items.sql, [
    slug,
  ]).map((r) => ({
    kind: text(r.kind),
    placeLabel: text(r.place_label),
    periodLabel: text(r.period_label),
    label: text(r.label),
    scopeNote: text(r.scope_note),
    evidenceKind: text(r.evidence_kind),
    confidence: text(r.confidence),
    sourceId: text(r.source_id),
    sourceLocator: text(r.source_locator),
    sourceLanguage: text(r.source_language),
    attributedTo: text(r.attributed_to),
  }));

  const venues = all(store.db, SQL.get_dish_venues.sql, [slug]).map((r) => ({
    name: text(r.name),
    nameGloss: text(r.name_gloss),
    placeLabel: text(r.place_label),
    role: text(r.role),
    yearsLabel: text(r.years_label),
    status: text(r.status),
    confidence: text(r.confidence),
    sourceId: text(r.source_id),
    sourceLocator: text(r.source_locator),
  }));

  const beats = all(store.db, SQL.get_dish_journey_beats.sql, [slug]).map(
    (r) => ({
      id: text(r.id),
      sequence: num(r.sequence),
      placeName: text(r.place_name),
      lat: num(r.lat),
      lng: num(r.lng),
      yearApprox: num(r.year_approx),
      label: text(r.label),
      dateLabel: text(r.date_label),
      datePrecision: text(r.date_precision),
      evidenceKind: text(r.evidence_kind),
      confidence: text(r.confidence),
      sourceId: text(r.source_id),
      locator: text(r.locator),
      title: text(r.title),
      authors: text(r.authors),
      placeRole: text(r.place_role),
      scopeNote: text(r.scope_note),
    }),
  );

  const movements = all(store.db, SQL.get_dish_journey_movements.sql, [
    slug,
  ]).map((r) => ({
    id: text(r.id),
    fromBeatId: text(r.from_beat_id),
    toBeatId: text(r.to_beat_id),
    label: text(r.label),
    confidence: text(r.confidence),
    sourceId: text(r.source_id),
  }));

  // THE MEDIA, with each image's own licence.
  const media = all(store.db, SQL.get_dish_media.sql, [slug]);

  // The AI flag is not in the view, so it comes from the media table.
  const aiFlags = new Map<string, { ai: boolean; rights: string | null }>();
  for (const row of all(store.db, SQL.get_dish_media_ai_statements.sql, [
    slug,
  ])) {
    aiFlags.set(text(row.media_path) ?? "", {
      ai: bool(row.is_ai_illustration),
      rights: text(row.rights_statement),
    });
  }

  const images = media.map((r) => {
    const path = text(r.media_path) ?? "";
    const flag = aiFlags.get(path);
    return {
      mediaPath: path,
      // The licence is VERBATIM from the export. It is never
      // normalised into "CC-BY-SA" for an image that is not.
      license: text(r.license),
      normalizedLicense: text(r.normalized_license),
      credit: text(r.credit),
      altText: text(r.alt_text),
      width: num(r.width),
      height: num(r.height),
      mimeType: text(r.mime_type),
      isAiIllustration: flag?.ai ?? null,
      rightsStatement: flag?.rights ?? null,
    };
  });

  const sensoryRow = hasTable(store.db, "dish_sensory_profiles")
    ? one(store.db, SQL.get_dish_sensory_profile.sql, [slug])
    : null;
  const sensoryProfile = sensoryRow
    ? {
        flavorTags: stringArray(sensoryRow.flavor_tags),
        heatLevel: text(sensoryRow.heat_level),
        textureTags: stringArray(sensoryRow.texture_tags),
        evidenceStatus: text(sensoryRow.evidence_status),
        disputed: bool(sensoryRow.disputed),
        sourceId: text(sensoryRow.source_id),
        locator: text(sensoryRow.locator),
        scopeNote: text(sensoryRow.scope_note),
      }
    : null;

  const servingRow = hasTable(store.db, "dish_serving_profiles")
    ? one(store.db, SQL.get_dish_serving_profile.sql, [slug])
    : null;
  const servingProfile = servingRow
    ? {
        servingTemp: text(servingRow.serving_temp),
        servingFormat: text(servingRow.serving_format),
        mealTimings: stringArray(servingRow.meal_timings),
        seasonality: text(servingRow.seasonality),
        prepTimeMin: num(servingRow.prep_time_min),
        prepTimeMax: num(servingRow.prep_time_max),
        cookTimeMin: num(servingRow.cook_time_min),
        cookTimeMax: num(servingRow.cook_time_max),
        evidenceStatus: text(servingRow.evidence_status),
        disputed: bool(servingRow.disputed),
        sourceId: text(servingRow.source_id),
        locator: text(servingRow.locator),
        scopeNote: text(servingRow.scope_note),
      }
    : null;

  const accompaniments = hasTable(store.db, "dish_accompaniments")
    ? all(store.db, SQL.get_dish_accompaniments.sql, [slug]).map((r) => ({
        id: text(r.id),
        label: text(r.label),
        labelLocal: text(r.label_local),
        role: text(r.role),
        frequency: text(r.frequency),
        regionNote: text(r.region_note),
        explanation: text(r.explanation),
        sequence: num(r.sequence),
        pairedDishId: text(r.paired_dish_id),
        pairedIngredientId: text(r.paired_ingredient_id),
        evidenceStatus: text(r.evidence_status),
        disputed: bool(r.disputed),
        sourceId: text(r.source_id),
        locator: text(r.locator),
        scopeNote: text(r.scope_note),
      }))
    : [];

  const counts: Record<string, number> = {
    names: names.length,
    cuisines: cuisines.length,
    families: families.length,
    categories: categories.length,
    ingredientCategories: ingredientCategories.length,
    placeAssociations: placeAssociations.length,
    ingredients: ingredients.length,
    anatomyParts: anatomy.length,
    cultureItems: cultureItems.length,
    venues: venues.length,
    practiceNotes: practiceNotes.length,
    sensoryProfile: sensoryProfile ? 1 : 0,
    servingProfile: servingProfile ? 1 : 0,
    accompaniments: accompaniments.length,
    journeyBeats: beats.length,
    journeyMovements: movements.length,
    media: images.length,
  };

  return {
    slug: text(core.slug),
    canonicalName: text(core.canonical_name),
    shortDescription: text(core.short_description),
    longDescription: text(core.long_description),
    contentType: text(core.content_type),
    originGeoId: text(core.origin_geo_id),
    originDateEarliest: text(core.origin_date_earliest),
    originDateLatest: text(core.origin_date_latest),
    names,
    cuisines,
    families,
    categories,
    ingredientCategories,
    placeAssociations,
    ingredients,
    anatomyParts: anatomy,
    cultureItems,
    venues,
    practiceNotes,
    sensoryProfile,
    servingProfile,
    accompaniments,
    journeyBeats: beats,
    journeyMovements: movements,
    media: images,
    coverage: coverage(
      counts,
      "Sections with no rows are NOT evidenced in the published export -- they are not absent from the dish, they are absent from what has been published. The empty ones are named so the gap is visible.",
    ),
    mediaLicenseNote: MEDIA_LICENSE_NOTE,
    attribution: attribution(store.buildId, slug),
  };
}

/**
 * get_lineage
 *
 * The lineage, the relations in BOTH directions, the beats and the
 * movements.
 */
export function getLineage(
  store: OpenDataStore,
  args: { slug: string },
): Record<string, unknown> | null {
  const slug = args.slug.trim();

  const dish = scalarText(
    store.db,
    "SELECT d.canonical_name FROM dishes d WHERE d.slug = ?",
    [slug],
  );
  if (!dish) return null;

  const lineage = all(store.db, SQL.get_lineage_entries.sql, [slug]).map(
    (r) => ({
      lineageSlug: text(r.lineage_slug),
      lineageName: text(r.lineage_name),
      role: text(r.role),
      explanation: text(r.explanation),
      changedElements: stringArray(r.changed_elements),
      confidenceLevel: text(r.confidence_level),
    }),
  );

  const dishId = scalarText(
    store.db,
    "SELECT d.id FROM dishes d WHERE d.slug = ?",
    [slug],
  );

  // THE RELATIONS IN BOTH DIRECTIONS.
  //
  // The old code ran the COMPARISON's relation query with the dish's
  // own id twice. That query asks for a PAIR -- "the relation from
  // A to B, or the relation from B to A" -- and a dish is not its
  // own other side, so it matched NOTHING. The lineage reported no
  // relations at all, for a dish that has one.
  const relations = all(store.db, SQL.get_lineage_relations_both.sql, [
    dishId,
    dishId,
  ]).map((r) => {
    const from = text(r.from_dish_id);
    const to = text(r.to_dish_id);
    const otherId = from === dishId ? to : from;
    const direction: "outbound" | "inbound" =
      from === dishId ? "outbound" : "inbound";
    return {
      otherDishId: otherId,
      otherDishSlug: all(
        store.db,
        "SELECT d.slug FROM dishes d WHERE d.id = ?",
        [otherId],
      )[0]?.slug as string | undefined,
      relationType: text(r.relation_type),
      isSymmetric: bool(r.is_symmetric),
      strength: num(r.strength),
      status: text(r.status),
      direction,
    };
  });

  const beats = all(store.db, SQL.get_lineage_journey_beats.sql, [slug]).map(
    (r) => ({
      id: text(r.id),
      sequence: num(r.sequence),
      placeName: text(r.place_name),
      lat: num(r.lat),
      lng: num(r.lng),
      yearApprox: num(r.year_approx),
      label: text(r.label),
      dateLabel: text(r.date_label),
      datePrecision: text(r.date_precision),
      evidenceKind: text(r.evidence_kind),
      confidence: text(r.confidence),
      sourceId: text(r.source_id),
      locator: text(r.locator),
    }),
  );

  const movements = all(store.db, SQL.get_dish_journey_movements.sql, [
    slug,
  ]).map((r) => ({
    id: text(r.id),
    fromBeatId: text(r.from_beat_id),
    toBeatId: text(r.to_beat_id),
    label: text(r.label),
    confidence: text(r.confidence),
    sourceId: text(r.source_id),
  }));

  const undatedBeats = beats.filter(
    (b) => b.yearApprox === null && b.dateLabel === null,
  ).length;

  return {
    slug,
    canonicalName: dish,
    lineage,
    relations,
    journeyBeats: beats,
    journeyMovements: movements,
    coverage: coverage(
      {
        lineage: lineage.length,
        relations: relations.length,
        journeyBeats: beats.length,
        journeyMovements: movements.length,
      },
      undatedBeats > 0
        ? `${undatedBeats} beat(s) carry no date at all -- neither a year nor a date label. They are listed as undated rather than being given a year.`
        : "Every beat carries a date or a date label.",
    ),
    attribution: attribution(store.buildId, slug),
  };
}

/**
 * compare_dishes
 *
 * The site's contract, mirrored: a VERDICT that separates the
 * documented lineage from the parallel from the unconnected.
 *
 * TWO DISHES THAT SHARE AN INGREDIENT ARE NOT IN A DOCUMENTED
 * DESCENT, and this tool never says they are.
 */
export function compareDishes(
  store: OpenDataStore,
  args: { slugA: string; slugB: string },
): Record<string, unknown> {
  const slugA = args.slugA.trim();
  const slugB = args.slugB.trim();

  if (slugA === slugB) {
    return {
      error: "same_dish",
      message: `Both slugs are "${slugA}". A comparison needs two different dishes.`,
      attribution: attribution(store.buildId, slugA),
    };
  }

  const idA = scalarText(
    store.db,
    "SELECT d.id FROM dishes d WHERE d.slug = ?",
    [slugA],
  );
  const idB = scalarText(
    store.db,
    "SELECT d.id FROM dishes d WHERE d.slug = ?",
    [slugB],
  );

  if (!idA || !idB) {
    const missing = !idA ? slugA : slugB;
    return {
      error: "unknown_dish",
      message: `No dish with the slug "${missing}" is in the published export.`,
      attribution: attribution(store.buildId),
    };
  }

  const nameA = scalarText(
    store.db,
    "SELECT d.canonical_name FROM dishes d WHERE d.id = ?",
    [idA],
  );
  const nameB = scalarText(
    store.db,
    "SELECT d.canonical_name FROM dishes d WHERE d.id = ?",
    [idB],
  );

  // ---- the lineage, per side ------------------------------------------
  const lineageRows = (slug: string) =>
    all(store.db, SQL.get_lineage_entries.sql, [slug]).map((r) => ({
      lineageSlug: text(r.lineage_slug),
      lineageName: text(r.lineage_name),
      role: text(r.role),
      explanation: text(r.explanation),
      changedElements: stringArray(r.changed_elements),
      confidenceLevel: text(r.confidence_level),
    }));

  const lineageA = lineageRows(slugA);
  const lineageB = lineageRows(slugB);

  const bySlug = new Map(lineageA.map((l) => [l.lineageSlug, l]));
  const bySlugB = new Map(lineageB.map((l) => [l.lineageSlug, l]));
  const sharedSlugs = [...bySlug.keys()].filter((s) => bySlugB.has(s));

  const documentedLineage: unknown[] = [];
  const parallel: unknown[] = [];
  const sharedConcept: unknown[] = [];

  for (const lineageSlug of sharedSlugs) {
    const a = bySlug.get(lineageSlug);
    const b = bySlugB.get(lineageSlug);
    if (!a || !b) continue;

    const roles = [a.role, b.role].filter((r): r is string => !!r);
    const hasDescent = roles.some((r) => DESCENT_ROLES.has(r));
    const hasParallel = roles.some((r) => PARALLEL_ROLES.has(r));

    const entry = {
      lineageSlug: a.lineageSlug,
      lineageName: a.lineageName,
      roleA: a.role,
      roleB: b.role,
      confidenceA: a.confidenceLevel,
      confidenceB: b.confidenceLevel,
      changedElementsA: a.changedElements,
      changedElementsB: b.changedElements,
      explanationA: a.explanation,
      explanationB: b.explanation,
    };

    if (hasDescent) documentedLineage.push(entry);
    else if (hasParallel) parallel.push(entry);
    else sharedConcept.push(entry);
  }

  // ---- the relations ---------------------------------------------------
  const relationRows = all(store.db, SQL.compare_relations.sql, [
    idA,
    idB,
    idB,
    idA,
  ]);

  const relations = relationRows.map((r) => {
    const from = text(r.from_dish_id);
    const type = text(r.relation_type) ?? "";
    const symmetric = bool(r.is_symmetric);
    const direction: "a" | "b" = symmetric ? "a" : from === idA ? "a" : "b";
    return {
      relationType: type,
      relationName:
        scalarText(
          store.db,
          "SELECT rt.name FROM relation_types rt WHERE rt.slug = ?",
          [type],
        ) ?? null,
      isSymmetric: symmetric,
      strength: num(r.strength),
      status: text(r.status),
      classification: CLASSIFICATION_RELATION_TYPES.has(type),
      direction,
      id: `${type}:${direction}`,
    };
  });

  // ---- the ingredients, owner-labelled --------------------------------
  const ingredientCategories = (slug: string) =>
    all(store.db, SQL.compare_ingredient_categories_for_dish.sql, [slug]).map(
      (r) => ({
        slug: text(r.slug),
        name: text(r.name) ?? text(r.slug) ?? "",
      }),
    );

  const ingA = ingredientCategories(slugA);
  const ingB = ingredientCategories(slugB);
  const namesA = new Set(ingA.map((i) => i.slug));
  const namesB = new Set(ingB.map((i) => i.slug));

  const categoriesOf = (slug: string) =>
    all(store.db, SQL.compare_categories_for_dish.sql, [slug]).map((r) => ({
      slug: text(r.slug),
      name: text(r.name) ?? text(r.slug) ?? "",
    }));

  const catA = categoriesOf(slugA);
  const catB = categoriesOf(slugB);
  const catNamesA = new Set(catA.map((c) => c.slug));
  const catNamesB = new Set(catB.map((c) => c.slug));

  // ---- the INGREDIENTS, and not only the categories -------------------
  //
  // The categories are a summary -- "meat", "noodle" -- and the
  // ingredients are the thing itself -- "beef", "rice noodles".
  //
  // A comparison that reported only the categories would tell a
  // reader that two dishes share "meat" and never say they share
  // beef. And it would report a dish of beef and a dish of pork as
  // DIFFERENT, when the whole question was whether they are the
  // same.
  //
  // So the ingredients are compared too, by their canonical name, and
  // the categories stay where they are -- alongside, not instead.
  const ingredientsOf = (slug: string) =>
    all(store.db, SQL.compare_ingredients.sql, [slug]).map((r) => ({
      name: text(r.name) ?? text(r.slug) ?? "",
      slug: text(r.slug),
      category: text(r.category),
    }));

  const ingredientsA = ingredientsOf(slugA);
  const ingredientsB = ingredientsOf(slugB);

  const ingredientNamesA = new Set(
    ingredientsA.map((i) => i.name.toLowerCase()),
  );
  const ingredientNamesB = new Set(
    ingredientsB.map((i) => i.name.toLowerCase()),
  );

  const ingredientComparison = {
    shared: ingredientsA.filter((i) =>
      ingredientNamesB.has(i.name.toLowerCase()),
    ),
    onlyA: ingredientsA.filter(
      (i) => !ingredientNamesB.has(i.name.toLowerCase()),
    ),
    onlyB: ingredientsB.filter(
      (i) => !ingredientNamesA.has(i.name.toLowerCase()),
    ),
  };

  // ---- the evidence on each side --------------------------------------
  //
  // A comparison of two dishes says nothing about how WELL EVIDENCED
  // each side is. The citation count is the honest answer: it is a
  // count, not a quality score, and it is labelled as such.
  const citationCount = (slug: string) =>
    num(scalarText(store.db, SQL.compare_citation_counts.sql, [slug])) ?? 0;

  // ---- the cuisines and families --------------------------------------
  const cuisinesA = cuisinesOf(store, slugA);
  const cuisinesB = cuisinesOf(store, slugB);
  const familiesA = familiesOf(store, slugA);
  const familiesB = familiesOf(store, slugB);

  // ---- the chronological span -----------------------------------------
  const span = (slug: string) => {
    const beats = all(store.db, SQL.compare_span_beat_years.sql, [slug]);
    const years = beats
      .map((b) => beatYear(b.year_approx, b.date_label))
      .filter((y): y is number => y !== null);
    return {
      earliest: years.length > 0 ? Math.min(...years) : null,
      latest: years.length > 0 ? Math.max(...years) : null,
      datedBeats: years.length,
      undatedBeats: beats.length - years.length,
    };
  };

  const spanA = span(slugA);
  const spanB = span(slugB);

  // ---- the verdict -----------------------------------------------------
  let kind: string;
  let summary: string;

  if (documentedLineage.length > 0) {
    kind = "documented_lineage";
    const names = documentedLineage
      .map((e) => (e as { lineageName: string }).lineageName)
      .join(", ");
    summary = `These two dishes are documented as sharing the ${names} ${
      documentedLineage.length === 1 ? "line" : "lines"
    }.`;
  } else if (parallel.length > 0) {
    kind = "parallel";
    const names = parallel
      .map((e) => (e as { lineageName: string }).lineageName)
      .join(", ");
    summary = `These two dishes sit in the same ${names} tradition without a documented descent between them.`;
  } else if (sharedConcept.length > 0) {
    kind = "shared_concept";
    summary =
      "These two dishes are attached to the same concept, but no descent is asserted between them.";
  } else if (relations.some((r) => !r.classification)) {
    kind = "family_only";
    summary =
      "These two dishes are related by a documented relation, but not by a shared lineage.";
  } else {
    kind = "unconnected";
    summary =
      "Nothing in the published export documents a relationship between these two dishes.";
  }

  return {
    a: {
      slug: slugA,
      canonicalName: nameA,
      cuisines: cuisinesA,
      families: familiesA,
      categories: catA,
      ingredientCategories: ingA,
      ingredients: ingredientsA,
      chronologicalSpan: spanA,
      evidence: {
        citationCount: citationCount(slugA),
        note: "The number of CITATIONS in the published export for this dish. It is a count, not a quality score -- it says how much is cited, not how good the citing is.",
      },
    },
    b: {
      slug: slugB,
      canonicalName: nameB,
      cuisines: cuisinesB,
      families: familiesB,
      categories: catB,
      ingredientCategories: ingB,
      ingredients: ingredientsB,
      chronologicalSpan: spanB,
      evidence: {
        citationCount: citationCount(slugB),
        note: "The number of CITATIONS in the published export for this dish. It is a count, not a quality score -- it says how much is cited, not how good the citing is.",
      },
    },
    verdict: {
      kind,
      summary,
      documentedLineage,
      parallel,
      sharedConcept,
      relations,
    },
    ingredients: {
      // THE REAL INGREDIENTS.
      //
      // These are the ingredient rows -- beef, rice noodles -- and not
      // the categories. The categories are reported separately, under
      // `ingredientCategories`, because they are a summary of the
      // ingredients and not a substitute for them.
      shared: ingredientComparison.shared,
      onlyA: ingredientComparison.onlyA,
      onlyB: ingredientComparison.onlyB,
      note: "The INGREDIENT rows themselves, compared by canonical name. The ingredient CATEGORIES are reported separately -- they are a summary, not a substitute: two dishes can share the category 'meat' and share no meat at all.",
    },
    ingredientCategories: {
      // THE INGREDIENT CATEGORIES -- and not the dish categories.
      //
      // The two are different things: "soups" says what KIND of dish
      // this is, and "meat" says what KIND of ingredient it uses. The
      // old code copied the dish categories into this key, so the
      // comparison reported "soups" where it should have reported
      // "meat" -- and the summary of the ingredients was really a
      // summary of the dish.
      shared: ingA.filter((c) => namesB.has(c.slug)),
      onlyA: ingA.filter((c) => !namesB.has(c.slug)),
      onlyB: ingB.filter((c) => !namesA.has(c.slug)),
    },
    categories: {
      shared: catA.filter((c) => catNamesB.has(c.slug)),
      onlyA: catA.filter((c) => !catNamesB.has(c.slug)),
      onlyB: catB.filter((c) => !catNamesA.has(c.slug)),
    },
    shared: {
      cuisines: cuisinesA.filter((c) => cuisinesB.includes(c)),
      families: familiesA.filter((f) => familiesB.includes(f)),
    },
    nonInferenceNote:
      "Shared INGREDIENTS are not evidence of descent. The verdict is decided by the documented lineage roles and by the documented relations -- never by what the two dishes have in common. Two dishes that share an ingredient and nothing else are reported as `unconnected`.",
    compareUrl: `https://gustale.com/compare?a=${encodeURIComponent(slugA)}&b=${encodeURIComponent(slugB)}`,
    attribution: attribution(store.buildId),
  };
}

/**
 * get_sources_for_dish
 *
 * The review status is the point of this tool: a claim that is still
 * `research_pending` must not be presented as settled.
 */
export function getSourcesForDish(
  store: OpenDataStore,
  args: { slug: string; includeUnverified?: boolean | undefined },
): Record<string, unknown> | null {
  const slug = args.slug.trim();
  const includeUnverified = args.includeUnverified ?? false;

  const dish = scalarText(
    store.db,
    "SELECT d.canonical_name FROM dishes d WHERE d.slug = ?",
    [slug],
  );
  if (!dish) return null;

  const viewRows = all(store.db, SQL.get_sources_view.sql, [slug]);

  const citations = all(store.db, SQL.get_sources_citations.sql, [slug]).map(
    (r) => ({
      claimText: text(r.claim_text),
      location: text(r.location),
      source: {
        title: text(r.source_title),
        authors: text(r.source_authors),
        year: num(r.source_year),
        publisher: text(r.source_publisher),
        url: text(r.source_url),
        doi: text(r.source_doi),
        type: text(r.source_type),
        reliability: text(r.reliability),
        sourceClass: text(r.source_class),
      },
    }),
  );

  const beatSources = all(store.db, SQL.get_sources_beat_sources.sql, [
    slug,
  ]).map((r) => ({
    sequence: num(r.sequence),
    placeName: text(r.place_name),
    dateLabel: text(r.date_label),
    datePrecision: text(r.date_precision),
    yearApprox: num(r.year_approx),
    evidenceKind: text(r.evidence_kind),
    locator: text(r.locator),
    source: {
      id: text(r.source_id),
      title: text(r.source_title),
      authors: text(r.source_authors),
      year: num(r.source_year),
      publisher: text(r.source_publisher),
      url: text(r.source_url),
      doi: text(r.source_doi),
      type: text(r.source_type),
      reliability: text(r.reliability),
      sourceClass: text(r.source_class),
    },
  }));

  // THE SEPARATION. A claim whose review status is not settled is
  // kept apart from the settled ones, so a client cannot present it
  // as fact.
  const settled: unknown[] = [];
  const unverified: unknown[] = [];

  for (const row of viewRows) {
    const entry = {
      statementId: text(row.statement_id),
      reviewStatus: text(row.review_status),
      claimEvidenceStatus: text(row.claim_evidence_status),
      claimText: text(row.claim_text),
      stance: text(row.stance),
      locator: text(row.locator),
      excerpt: text(row.excerpt),
      source: {
        id: text(row.source_id),
        title: text(row.source_title),
        authors: text(row.source_authors),
        year: num(row.source_year),
        publisher: text(row.source_publisher),
        url: text(row.source_url),
        doi: text(row.source_doi),
        type: text(row.source_type),
      },
    };

    if (isSettledClaim(entry.reviewStatus, entry.claimEvidenceStatus)) {
      settled.push(entry);
    } else {
      unverified.push(entry);
    }
  }

  return {
    slug,
    canonicalName: dish,
    claims: includeUnverified ? [...settled, ...unverified] : settled,
    settledClaims: settled,
    unverifiedClaims: unverified,
    citations,
    journeyBeatSources: beatSources,
    coverage: coverage(
      {
        settledClaims: settled.length,
        unverifiedClaims: unverified.length,
        citations: citations.length,
        journeyBeatSources: beatSources.length,
      },
      unverified.length > 0
        ? `${unverified.length} claim(s) are NOT settled. They are listed separately and must not be presented as established. Pass includeUnverified to see them in the main list.`
        : "Every claim in the published export for this dish is settled.",
    ),
    attribution: attribution(store.buildId, slug),
  };
}

/**
 * get_sourcing_difficulty
 *
 * THE HONEST ANSWER, WHICH IS NOT A SCORE.
 *
 * The site's own `@gustale/sourcing` engine rates a dish by comparing
 * its ingredient lines against a table of REGIONAL AVAILABILITY and
 * PRICE BANDS -- `ingredient_availability` rows, with a review date
 * and a staleness rule.
 *
 * THAT TABLE IS NOT IN OPEN DATA v1. The export's allowlist does not
 * include it (it is a draft surface), so the published artefacts
 * carry no availability rows, no price bands and no substitutes.
 *
 * So this tool CANNOT produce a rating from the published data, and it
 * does not: it returns the ingredient profile -- which IS published --
 * plus an explicit note that the availability inputs are missing.
 *
 * A fabricated "6/10" would be worse than no answer: it would look
 * like a measurement, and a client would repeat it.
 */
export function getSourcingDifficulty(
  store: OpenDataStore,
  args: {
    slug: string;
    region?: string | undefined;
    countryCode?: string | undefined;
  },
): Record<string, unknown> | null {
  const slug = args.slug.trim();
  const region = args.region?.trim() || null;
  const countryCode = args.countryCode?.trim().toUpperCase() || null;

  const dish = scalarText(
    store.db,
    "SELECT d.canonical_name FROM dishes d WHERE d.slug = ?",
    [slug],
  );
  if (!dish) return null;

  const ingredients = all(
    store.db,
    SQL.get_sourcing_difficulty_ingredient_rows.sql,
    [slug],
  ).map((r) => ({
    name: text(r.name),
    slug: text(r.ingredient_slug),
    category: text(r.category),
    status: text(r.status),
    ubiquitous: bool(r.ubiquitous),
    originGeoId: text(r.origin_geo_id),
    quantity: quantity(r.quantity),
    unit: text(r.unit),
    optional: bool(r.is_optional),
  }));

  // The availability rows the engine would need, and their count.
  const availabilityTable = scalarText(store.db, SQL.table_exists.sql);

  const categories = new Set(
    ingredients.map((i) => i.category).filter((c): c is string => !!c),
  );

  return {
    slug,
    canonicalName: dish,
    region,
    countryCode,
    rating: null,
    ratingReason:
      "No rating is returned. The site's sourcing engine needs the REGIONAL AVAILABILITY and PRICE BAND tables, and Open Data v1 does not publish them: a rating computed without them would be a guess wearing a number's clothes.",
    ingredientProfile: {
      ingredients,
      ingredientCount: ingredients.length,
      categories: [...categories].sort(),
      optionalCount: ingredients.filter((i) => i.optional).length,
    },
    coverageNote:
      availabilityTable === null
        ? "Open Data v1 publishes the dish's INGREDIENTS but not their availability, price band or substitutes in a given region or country. The ingredient profile below is complete as published; the availability judgement that would turn it into a rating is not in the export."
        : "The availability table is present in this database.",
    coverage: coverage(
      {
        ingredients: ingredients.length,
        availabilityRows: 0,
        substitutes: 0,
      },
      "The availability, price-band and substitute inputs are NOT in Open Data v1, so the regional rating cannot be computed from the published artefacts.",
    ),
    attribution: attribution(store.buildId, slug),
  };
}

/**
 * The MCP resource: the manifest.
 *
 * It exposes the build id, the fingerprint, the licence and the
 * counts, so a client can tell what it is holding and what it may do
 * with it.
 */
export function datasetManifest(store: OpenDataStore): Record<string, unknown> {
  const manifest = store.manifest;
  const attributionBlock = attribution(store.buildId);
  return {
    // THE ATTRIBUTION IS AT THE TOP LEVEL as well as nested, because
    // this resource is the first thing a client reads. A client that
    // takes the licence from here must not have to go looking for it
    // in a nested object.
    source: attributionBlock.source,
    url: attributionBlock.url,
    contentLicense: attributionBlock.contentLicense,
    codeLicense: attributionBlock.codeLicense,
    buildId: manifest?.buildId ?? store.buildId ?? null,
    sourceFingerprint: manifest?.sourceFingerprint ?? null,
    schemaVersion: manifest?.schemaVersion ?? null,
    generatedAt: manifest?.generatedAt ?? null,
    generator: manifest?.generator ?? null,
    license: manifest?.license ?? {
      content: "CC-BY-SA-4.0",
      code: "AGPL-3.0",
    },
    mediaLicenses: manifest?.mediaLicenses ?? null,
    licenseNotice: manifest?.licenseNotice ?? null,
    counts: manifest?.counts ?? null,
    coverage: manifest?.coverage ?? null,
    privacyNotes: manifest?.privacyNotes ?? null,
    exclusions: manifest?.exclusions ?? null,
    origin: store.origin,
    baseUrl: store.baseUrl ?? null,
    mediaLicenseNote: MEDIA_LICENSE_NOTE,
    attribution: attributionBlock,
  };
}
