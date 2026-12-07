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
  attribution,
  type Coverage,
  coverage,
  MEDIA_LICENSE_NOTE,
} from "./attribution.js";
import { all, ftsQuery, one, scalarText } from "./queries.js";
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
  return all(
    store.db,
    `SELECT v.cuisine_slug AS slug, v.cuisine_name AS name, v.is_primary AS is_primary
     FROM v_dish_cuisine v WHERE v.dish_slug = ?
     ORDER BY v.is_primary DESC, v.cuisine_name`,
    [slug],
  ).map((r) => text(r.name) ?? text(r.slug) ?? "");
}

/** The families of a dish, from the view. */
function familiesOf(store: OpenDataStore, slug: string): string[] {
  return all(
    store.db,
    `SELECT v.family_slug AS slug, v.family_name AS name, v.is_primary AS is_primary
     FROM v_dish_family v WHERE v.dish_slug = ?
     ORDER BY v.is_primary DESC, v.family_name`,
    [slug],
  ).map((r) => text(r.name) ?? text(r.slug) ?? "");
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
    `SELECT d.slug AS slug, d.canonical_name AS canonical_name,
            d.short_description AS short_description,
            bm25(dish_fts) AS rank
     FROM dish_fts
     JOIN dishes d ON d.slug = dish_fts.slug
     WHERE dish_fts MATCH ?
     ORDER BY rank
     LIMIT ?`,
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

    if (cuisine && !cuisines.some((c) => c.toLowerCase() === cuisine)) {
      continue;
    }
    if (family && !families.some((f) => f.toLowerCase() === family)) {
      continue;
    }
    if (category) {
      const cats = all(
        store.db,
        `SELECT c.slug AS slug, c.name AS name
         FROM dish_categories dc
         JOIN dishes d ON d.id = dc.dish_id
         JOIN categories c ON c.id = dc.category_id
         WHERE d.slug = ?`,
        [slug],
      ).map((r) => (text(r.slug) ?? "").toLowerCase());
      if (!cats.includes(category)) continue;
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
  const core = one(
    store.db,
    `SELECT d.id AS id, d.slug AS slug, d.canonical_name AS canonical_name,
            d.short_description AS short_description,
            d.long_description AS long_description,
            d.content_type AS content_type,
            d.origin_geo_id AS origin_geo_id,
            d.origin_date_earliest AS origin_date_earliest,
            d.origin_date_latest AS origin_date_latest
     FROM dishes d WHERE d.slug = ?`,
    [slug],
  );
  if (!core) return null;

  const names = all(
    store.db,
    `SELECT n.language AS language, n.script AS script, n.name AS name,
            n.kind AS kind, n.is_primary AS is_primary, n.source AS source
     FROM dish_names n JOIN dishes d ON d.id = n.dish_id
     WHERE d.slug = ?
     ORDER BY n.is_primary DESC, n.language`,
    [slug],
  ).map((r) => ({
    language: text(r.language),
    script: text(r.script),
    name: text(r.name),
    kind: text(r.kind),
    isPrimary: bool(r.is_primary),
    source: text(r.source),
  }));

  const cuisines = all(
    store.db,
    `SELECT v.cuisine_slug AS slug, v.cuisine_name AS name, v.is_primary AS is_primary
     FROM v_dish_cuisine v WHERE v.dish_slug = ?
     ORDER BY v.is_primary DESC, v.cuisine_name`,
    [slug],
  ).map((r) => ({
    slug: text(r.slug),
    name: text(r.name),
    isPrimary: bool(r.is_primary),
  }));

  const families = all(
    store.db,
    `SELECT v.family_slug AS slug, v.family_name AS name, v.is_primary AS is_primary
     FROM v_dish_family v WHERE v.dish_slug = ?
     ORDER BY v.is_primary DESC, v.family_name`,
    [slug],
  ).map((r) => ({
    slug: text(r.slug),
    name: text(r.name),
    isPrimary: bool(r.is_primary),
  }));

  const categories = all(
    store.db,
    `SELECT c.slug AS slug, c.name AS name, c.kind AS kind, dc.is_primary AS is_primary
     FROM dish_categories dc
     JOIN dishes d ON d.id = dc.dish_id
     JOIN categories c ON c.id = dc.category_id
     WHERE d.slug = ?
     ORDER BY dc.is_primary DESC, c.name`,
    [slug],
  ).map((r) => ({
    slug: text(r.slug),
    name: text(r.name),
    kind: text(r.kind),
    isPrimary: bool(r.is_primary),
  }));

  const ingredientCategories = all(
    store.db,
    `SELECT ic.slug AS slug, ic.name AS name
     FROM dish_ingredient_categories dic
     JOIN dishes d ON d.id = dic.dish_id
     JOIN ingredient_categories ic ON ic.id = dic.ingredient_category_id
     WHERE d.slug = ?
     ORDER BY ic.name`,
    [slug],
  ).map((r) => ({ slug: text(r.slug), name: text(r.name) }));

  const placeAssociations = all(
    store.db,
    `SELECT pa.relationship_type AS relationship_type, pa.entity_kind AS entity_kind,
            pa.entity_id AS entity_id, pa.explanation AS explanation,
            pa.qualifiers AS qualifiers, pa.evidence_status AS evidence_status,
            pa.dispute_state AS dispute_state, pa.review_state AS review_state,
            pa.publication_state AS publication_state
     FROM dish_place_associations pa
     JOIN dishes d ON d.id = pa.dish_id
     WHERE d.slug = ?
     ORDER BY pa.relationship_type`,
    [slug],
  ).map((r) => ({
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

  const ingredients = all(
    store.db,
    `SELECT i.canonical_name AS name, i.slug AS ingredient_slug, i.category AS category,
            i.status AS status, di.quantity AS quantity, di.unit AS unit,
            di.is_optional AS is_optional, di.preparation_note AS preparation_note
     FROM dish_ingredients di
     JOIN dishes d ON d.id = di.dish_id
     JOIN ingredients i ON i.id = di.ingredient_id
     WHERE d.slug = ?
     ORDER BY di.position, i.canonical_name`,
    [slug],
  ).map((r) => ({
    name: text(r.name),
    slug: text(r.ingredient_slug),
    category: text(r.category),
    status: text(r.status),
    quantity: num(r.quantity),
    unit: text(r.unit),
    optional: bool(r.is_optional),
    preparationNote: text(r.preparation_note),
  }));

  const anatomy = all(
    store.db,
    `SELECT a.number AS number, a.component_ref AS component_ref, a.x_pct AS x_pct,
            a.y_pct AS y_pct, a.label AS label, a.what_it_does AS what_it_does,
            a.review_state AS review_state
     FROM dish_anatomy_parts a
     JOIN dishes d ON d.id = a.dish_id
     WHERE d.slug = ?
     ORDER BY a.number`,
    [slug],
  ).map((r) => ({
    number: num(r.number),
    componentRef: text(r.component_ref),
    xPct: num(r.x_pct),
    yPct: num(r.y_pct),
    label: text(r.label),
    whatItDoes: text(r.what_it_does),
    reviewState: text(r.review_state),
  }));

  const cultureItems = all(
    store.db,
    `SELECT c.kind AS kind, c.place_label AS place_label, c.period_label AS period_label,
            c.label AS label, c.scope_note AS scope_note, c.evidence_kind AS evidence_kind,
            c.confidence AS confidence, c.source_id AS source_id,
            c.source_locator AS source_locator, c.source_language AS source_language,
            c.attributed_to AS attributed_to
     FROM dish_culture_items c
     JOIN dishes d ON d.id = c.dish_id
     WHERE d.slug = ?
     ORDER BY c.kind`,
    [slug],
  ).map((r) => ({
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

  const venues = all(
    store.db,
    `SELECT v.name AS name, v.name_gloss AS name_gloss, v.place_label AS place_label,
            v.role AS role, v.years_label AS years_label, v.status AS status,
            v.confidence AS confidence, v.source_id AS source_id,
            v.source_locator AS source_locator
     FROM dish_venues v
     JOIN dishes d ON d.id = v.dish_id
     WHERE d.slug = ?
     ORDER BY v.name`,
    [slug],
  ).map((r) => ({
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

  const beats = all(
    store.db,
    `SELECT b.id AS id, b.sequence AS sequence, b.place_name AS place_name,
            b.lat AS lat, b.lng AS lng, b.year_approx AS year_approx,
            b.label AS label, b.date_label AS date_label,
            b.date_precision AS date_precision, b.evidence_kind AS evidence_kind,
            b.confidence AS confidence, b.source_id AS source_id, b.locator AS locator,
            b.title AS title, b.authors AS authors, b.place_role AS place_role,
            b.scope_note AS scope_note
     FROM dish_journey_beats b
     JOIN dishes d ON d.id = b.dish_id
     WHERE d.slug = ?
     ORDER BY b.sequence`,
    [slug],
  ).map((r) => ({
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
  }));

  const movements = all(
    store.db,
    `SELECT m.id AS id, m.from_beat_id AS from_beat_id, m.to_beat_id AS to_beat_id,
            m.label AS label, m.confidence AS confidence, m.source_id AS source_id
     FROM dish_journey_movements m
     JOIN dishes d ON d.id = m.dish_id
     WHERE d.slug = ?
     ORDER BY m.id`,
    [slug],
  ).map((r) => ({
    id: text(r.id),
    fromBeatId: text(r.from_beat_id),
    toBeatId: text(r.to_beat_id),
    label: text(r.label),
    confidence: text(r.confidence),
    sourceId: text(r.source_id),
  }));

  // THE MEDIA, with each image's own licence.
  const media = all(
    store.db,
    `SELECT v.media_path AS media_path, v.license AS license,
            v.normalized_license AS normalized_license, v.credit AS credit,
            v.alt_text AS alt_text, v.width AS width, v.height AS height,
            v.mime_type AS mime_type
     FROM v_dish_media v WHERE v.dish_slug = ?`,
    [slug],
  );

  // The AI flag is not in the view, so it comes from the media table.
  const aiFlags = new Map<string, { ai: boolean; rights: string | null }>();
  for (const row of all(
    store.db,
    `SELECT m.media_path AS media_path, m.is_ai_illustration AS is_ai_illustration,
            m.rights_statement AS rights_statement
     FROM media_attachments ma
     JOIN dishes d ON d.id = ma.dish_id
     JOIN media m ON m.id = ma.media_id
     WHERE d.slug = ?`,
    [slug],
  )) {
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

  const lineage = all(
    store.db,
    `SELECT v.lineage_slug AS lineage_slug, v.lineage_name AS lineage_name,
            v.role AS role, v.explanation AS explanation,
            v.changed_elements AS changed_elements, v.confidence_level AS confidence_level
     FROM v_dish_lineage v WHERE v.dish_slug = ?
     ORDER BY v.lineage_name`,
    [slug],
  ).map((r) => ({
    lineageSlug: text(r.lineage_slug),
    lineageName: text(r.lineage_name),
    role: text(r.role),
    explanation: text(r.explanation),
    changedElements: stringArray(r.changed_elements),
    confidenceLevel: text(r.confidence_level),
  }));

  const dishId = scalarText(
    store.db,
    "SELECT d.id FROM dishes d WHERE d.slug = ?",
    [slug],
  );

  const relations = all(
    store.db,
    `SELECT r.from_dish_id AS from_dish_id, r.to_dish_id AS to_dish_id,
            r.relation_type AS relation_type, r.is_symmetric AS is_symmetric,
            r.strength AS strength, r.status AS status
     FROM dish_relations r
     WHERE r.from_dish_id = ? OR r.to_dish_id = ?`,
    [dishId, dishId],
  ).map((r) => {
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

  const beats = all(
    store.db,
    `SELECT b.id AS id, b.sequence AS sequence, b.place_name AS place_name,
            b.lat AS lat, b.lng AS lng, b.year_approx AS year_approx,
            b.label AS label, b.date_label AS date_label,
            b.date_precision AS date_precision, b.evidence_kind AS evidence_kind,
            b.confidence AS confidence, b.source_id AS source_id, b.locator AS locator
     FROM dish_journey_beats b
     JOIN dishes d ON d.id = b.dish_id
     WHERE d.slug = ?
     ORDER BY b.sequence`,
    [slug],
  ).map((r) => ({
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
  }));

  const movements = all(
    store.db,
    `SELECT m.id AS id, m.from_beat_id AS from_beat_id, m.to_beat_id AS to_beat_id,
            m.label AS label, m.confidence AS confidence, m.source_id AS source_id
     FROM dish_journey_movements m
     JOIN dishes d ON d.id = m.dish_id
     WHERE d.slug = ?
     ORDER BY m.id`,
    [slug],
  ).map((r) => ({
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
    all(
      store.db,
      `SELECT v.lineage_slug AS lineage_slug, v.lineage_name AS lineage_name,
              v.role AS role, v.explanation AS explanation,
              v.changed_elements AS changed_elements,
              v.confidence_level AS confidence_level
       FROM v_dish_lineage v WHERE v.dish_slug = ?`,
      [slug],
    ).map((r) => ({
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
  const relationRows = all(
    store.db,
    `SELECT r.from_dish_id AS from_dish_id, r.to_dish_id AS to_dish_id,
            r.relation_type AS relation_type, r.is_symmetric AS is_symmetric,
            r.strength AS strength, r.status AS status
     FROM dish_relations r
     WHERE (r.from_dish_id = ? AND r.to_dish_id = ?)
        OR (r.from_dish_id = ? AND r.to_dish_id = ?)`,
    [idA, idB, idB, idA],
  );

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
    all(
      store.db,
      `SELECT ic.slug AS slug, ic.name AS name
       FROM dish_ingredient_categories dic
       JOIN dishes d ON d.id = dic.dish_id
       JOIN ingredient_categories ic ON ic.id = dic.ingredient_category_id
       WHERE d.slug = ?
       ORDER BY ic.name`,
      [slug],
    ).map((r) => ({
      slug: text(r.slug),
      name: text(r.name) ?? text(r.slug) ?? "",
    }));

  const ingA = ingredientCategories(slugA);
  const ingB = ingredientCategories(slugB);
  const namesA = new Set(ingA.map((i) => i.slug));
  const namesB = new Set(ingB.map((i) => i.slug));

  const sharedIngredients = ingA.filter((i) => namesB.has(i.slug));
  const onlyA = ingA.filter((i) => !namesB.has(i.slug));
  const onlyB = ingB.filter((i) => !namesA.has(i.slug));

  const categoriesOf = (slug: string) =>
    all(
      store.db,
      `SELECT c.slug AS slug, c.name AS name
       FROM dish_categories dc
       JOIN dishes d ON d.id = dc.dish_id
       JOIN categories c ON c.id = dc.category_id
       WHERE d.slug = ?
       ORDER BY c.name`,
      [slug],
    ).map((r) => ({
      slug: text(r.slug),
      name: text(r.name) ?? text(r.slug) ?? "",
    }));

  const catA = categoriesOf(slugA);
  const catB = categoriesOf(slugB);
  const catNamesA = new Set(catA.map((c) => c.slug));
  const catNamesB = new Set(catB.map((c) => c.slug));

  // ---- the cuisines and families --------------------------------------
  const cuisinesA = cuisinesOf(store, slugA);
  const cuisinesB = cuisinesOf(store, slugB);
  const familiesA = familiesOf(store, slugA);
  const familiesB = familiesOf(store, slugB);

  // ---- the chronological span -----------------------------------------
  const span = (slug: string) => {
    const beats = all(
      store.db,
      `SELECT b.year_approx AS year_approx, b.date_label AS date_label
       FROM dish_journey_beats b
       JOIN dishes d ON d.id = b.dish_id
       WHERE d.slug = ?`,
      [slug],
    );
    const years = beats
      .map((b) => num(b.year_approx))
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
      chronologicalSpan: spanA,
    },
    b: {
      slug: slugB,
      canonicalName: nameB,
      cuisines: cuisinesB,
      families: familiesB,
      categories: catB,
      ingredientCategories: ingB,
      chronologicalSpan: spanB,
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
      shared: sharedIngredients,
      onlyA,
      onlyB,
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

  const viewRows = all(
    store.db,
    `SELECT v.statement_id AS statement_id, v.review_status AS review_status,
            v.claim_evidence_status AS claim_evidence_status, v.claim_text AS claim_text,
            v.source_id AS source_id, v.source_title AS source_title,
            v.source_authors AS source_authors, v.source_year AS source_year,
            v.source_publisher AS source_publisher, v.source_url AS source_url,
            v.source_doi AS source_doi, v.source_type AS source_type,
            v.stance AS stance, v.locator AS locator, v.excerpt AS excerpt
     FROM v_dish_sources v WHERE v.dish_slug = ?`,
    [slug],
  );

  const citations = all(
    store.db,
    `SELECT c.claim_text AS claim_text, c.location AS location,
            s.title AS source_title, s.authors AS source_authors, s.year AS source_year,
            s.publisher AS source_publisher, s.url AS source_url, s.doi AS source_doi,
            s.source_type AS source_type, s.reliability AS reliability,
            s.source_class AS source_class
     FROM citations c
     JOIN dishes d ON d.id = c.dish_id
     LEFT JOIN sources s ON s.id = c.source_id
     WHERE d.slug = ?`,
    [slug],
  ).map((r) => ({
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
  }));

  const beatSources = all(
    store.db,
    `SELECT b.sequence AS sequence, b.place_name AS place_name,
            b.date_label AS date_label, b.date_precision AS date_precision,
            b.year_approx AS year_approx, b.evidence_kind AS evidence_kind,
            b.locator AS locator, b.source_id AS source_id,
            s.title AS source_title, s.authors AS source_authors, s.year AS source_year,
            s.publisher AS source_publisher, s.url AS source_url, s.doi AS source_doi,
            s.source_type AS source_type, s.reliability AS reliability,
            s.source_class AS source_class
     FROM dish_journey_beats b
     JOIN dishes d ON d.id = b.dish_id
     LEFT JOIN sources s ON s.id = b.source_id
     WHERE d.slug = ?
     ORDER BY b.sequence`,
    [slug],
  ).map((r) => ({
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

    const review = (entry.reviewStatus ?? "").toLowerCase();
    const evidence = (entry.claimEvidenceStatus ?? "").toLowerCase();
    const isSettled =
      review === "" ||
      review === "verified" ||
      review === "accepted" ||
      review === "published" ||
      (evidence !== "research_pending" &&
        evidence !== "unverified" &&
        evidence !== "pending");

    if (isSettled) settled.push(entry);
    else unverified.push(entry);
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
    `SELECT i.canonical_name AS name, i.slug AS ingredient_slug, i.category AS category,
            i.status AS status, i.ubiquitous AS ubiquitous,
            i.origin_geo_id AS origin_geo_id, di.quantity AS quantity, di.unit AS unit,
            di.is_optional AS is_optional
     FROM dish_ingredients di
     JOIN dishes d ON d.id = di.dish_id
     JOIN ingredients i ON i.id = di.ingredient_id
     WHERE d.slug = ?
     ORDER BY di.position`,
    [slug],
  ).map((r) => ({
    name: text(r.name),
    slug: text(r.ingredient_slug),
    category: text(r.category),
    status: text(r.status),
    ubiquitous: bool(r.ubiquitous),
    originGeoId: text(r.origin_geo_id),
    quantity: num(r.quantity),
    unit: text(r.unit),
    optional: bool(r.is_optional),
  }));

  // The availability rows the engine would need, and their count.
  const availabilityTable = scalarText(
    store.db,
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'ingredient_availability'`,
  );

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
