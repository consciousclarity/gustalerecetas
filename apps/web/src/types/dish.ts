// Mirrors the gustale-api response shapes. Keep in sync with:
//   - apps/api/src/routes/dishes.ts
//   - packages/db/src/schema/index.ts
//
// The `/api/dishes/:slug` endpoint returns a rich payload (dish + origin +
// variants + ingredients + categories + preparations + sources + media).
// See the route handler for canonical names.

export type DishStatus = "draft" | "published" | "archived";

/**
 * The editorial dish/drink classification.
 *
 * It is an EXPLICIT field on the record, set by a human — it is NOT
 * derived from the family tag, and there is no sync trigger. The two
 * answer different questions: Pelamushi carries the `drink` family
 * tag but is a Georgian dessert porridge, so a derived field could
 * not express it correctly.
 */
export type DishContentType = "dish" | "drink";

/**
 * THE SOURCE CLASS — the tier of a citation.
 *
 * The `source_class` enum in the database has exactly these members,
 * in this order. The type is spelled out rather than left as
 * `string`, because a `string` here lets a typo through into the
 * page: `sourceTierWords` would fall back to "Not classified" and
 * the reader would be told a classified source has no tier.
 *
 * The field on a source is OPTIONAL because the API that serves it
 * is deployed separately from the web app that reads it. During the
 * window between the two, the field is simply absent -- which the
 * renderer already handles, and which is honest: a source with no
 * tier says so rather than being given one it does not have.
 */
export type SourceClass = "S1" | "S2" | "S3" | "S4" | "S5" | "S6" | "S7";

// ─── Taxonomy (GET /api/categories, GET /api/tags) ────────────────────────

export interface CategoryListItem {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  icon: string | null;
  /**
   * THE CATEGORY'S KIND — the four-value convention the `categories`
   * table records: `dish-type`, `cuisine`, `family` or `course-group`.
   *
   * The API projects it, so a client can tell a course from a
   * dish-type — which is what the dishes page's Course filter needs.
   */
  kind?: "dish-type" | "cuisine" | "family" | "course-group" | null;
}

export interface TagListItem {
  id: string;
  name: string;
  slug: string;
}

// ─── List view (GET /api/dishes) ──────────────────────────────────────────

export interface DishSummary {
  id: string;
  slug: string;
  canonicalName: string;
  shortDescription: string | null;
  status: DishStatus;
  /** The editorial dish/drink classification. */
  contentType: DishContentType;
  originGeoId: string | null;
  originName: string | null;
  viewCount: number;
  updatedAt: string; // ISO timestamp
  /** Primary dish-type category slug — used as 'family' for /families page grouping. */
  familySlug: string | null;
  /** Primary dish-type category display name. */
  familyName: string | null;
  /** Primary GUS-014 course slug (`dish_courses`), when assigned. */
  courseSlug?: string | null;
  /** Primary GUS-014 course display name (`dish_courses`), when assigned. */
  courseName?: string | null;
  /** Primary preparation method slug — used as 'lineage' for /lineages page grouping. */
  methodSlug: string | null;
  /** Primary preparation method display name. */
  methodName: string | null;
  /** Compact Dish Data Spectrum (0076) sensory summary for discovery filters. */
  sensory?: {
    flavorTags: string[];
    heatLevel: string | null;
    textureTags: string[];
  } | null;
  /** Compact Dish Data Spectrum (0076) serving summary for discovery filters. */
  serving?: {
    servingTemp: string | null;
    servingFormat: string | null;
    mealTimings: string[];
  } | null;
  /**
   * The dish's cover image, for the list thumbnail.
   *
   * null when the dish has no cover — the front-end then shows the
   * neutral placeholder rather than an empty box.
   */
  cover: DishCover | null;
  /**
   * THE PLACE'S EVIDENCE STATUS — how well evidenced the dish's own
   * place claim is.
   *
   * `evidenced` | `provisional` | `unevidenced`, or null when the
   * dish has no published place association for its origin.
   *
   * It is on the LIST payload so a card can decide whether to print
   * the place without a second request per dish — the design forbids
   * twenty-four detail requests for one page of cards. The rule is in
   * `lib/dishesBrowseModel.ts`: the place is printed only when it is
   * Documented or Likely, and omitted otherwise.
   */
  originEvidenceStatus: "unevidenced" | "provisional" | "evidenced" | null;
  /**
   * The origin country's ISO code — Greece is `GR`.
   *
   * The site's own `ownLanguageName` rule is keyed by it, so a client
   * can tell the dish's own language from its neighbours' without a
   * second request.
   */
  originIsoCode: string | null;
  /**
   * THE DISH'S OWN NAMES — the endonym in its own script, the exonym
   * English gives it, and the romanization.
   *
   * They are on the LIST payload so the browse page's search can match
   * them and its card can show the native one, without a detail
   * request per dish — the N+1 the design forbids.
   */
  names?: DishName[];
}

/**
 * A dish's cover image, as the API returns it for the list.
 *
 * `variantsUrls` is keyed by width ("800", "1536") so the front-end
 * can build a srcset. `publicUrl` is the largest variant and is the
 * fallback for a browser without srcset support.
 */
export interface DishCover {
  publicUrl: string;
  variantsUrls: Record<string, string>;
  width: number | null;
  height: number | null;
  altText: string | null;
}

/**
 * One dish in the Startpage's featured row.
 *
 * The row is chosen by a RULE — a photo, a definition, an origin and
 * a family — and the rule is applied on the server, so these four
 * facts are always present. That is why `cover`, `shortDescription`,
 * `originName` and `familyName` are not optional here: if the server
 * returns a dish, it met the rule.
 */
export interface FeaturedDish {
  id: string;
  slug: string;
  canonicalName: string;
  shortDescription: string;
  /** The editorial classification. Never "drink" in the featured row. */
  contentType: DishContentType | null;
  viewCount: number;
  originName: string;
  familySlug: string;
  familyName: string;
  cover: {
    publicUrl: string;
    variantsUrls: Record<string, string>;
    width: number | null;
    height: number | null;
    altText: string | null;
  } | null;
}

export interface FeaturedDishResponse {
  dishes: FeaturedDish[];
  count: number;
}

export interface DishListResponse {
  dishes: DishSummary[];
  limit: number;
  offset: number;
  /**
   * The number of dishes that MATCH the filters — not the number in
   * this page. The API computes it against the same WHERE clause the
   * list uses, so the two cannot disagree.
   *
   * `null` means "the API did not report a total" (an older API, or a
   * fixture). Callers must then fall back to counting the page.
   */
  total: number | null;
  /**
   * Whether more rows exist past this page. The API computes it from
   * `total`, so it cannot disagree with the count shown next to it.
   *
   * `null` means "unknown" — the caller falls back to the
   * short-page heuristic.
   */
  hasMore: boolean | null;
}

// ─── Detail view (GET /api/dishes/:slug) ──────────────────────────────────

export interface DishEditorRef {
  id: string;
  displayName: string;
  role: string;
}

export interface DishDetailCore {
  id: string;
  canonicalName: string;
  slug: string;
  shortDescription: string | null;
  longDescription: string | null;
  originGeoId: string | null;
  // PostGIS hex-encoded EWKB; not surfaced to the UI directly (lat/lng come
  // via `origin`).
  originLocation: string | null;
  originDateEarliest: number | null;
  originDateLatest: number | null;
  status: DishStatus;
  viewCount: number;
  editCount: number;
  contributorCount: number;
  createdAt: string;
  updatedAt: string;
  // The route handler maps these to { id, displayName, role } objects.
  createdBy: DishEditorRef | null;
  lastEditedBy: DishEditorRef | null;
  // Translation-resolved fields (preferred language → 'en' fallback).
  name: string;
  description: string | null;
  /**
   * The KIND of entry: "dish" or "drink".
   *
   * It is what the eyebrow's first slot shows ("Dish"), so the page
   * says what kind of thing the reader is looking at. D21-14 keeps
   * drinks out of the Atlas for now, but the value is on the payload
   * and a page must not have to guess it.
   */
  contentType?: string | null;
}

export interface DishOrigin {
  id: string;
  name: string;
  localName: string | null;
  isoCode: string | null;
  entityType: string;
  lat: number | null;
  lng: number | null;
}

export interface DishVariant {
  id: string;
  parentDishId: string;
  name: string;
  slug: string;
  description: string | null;
  regionGeoId: string | null;
  regionLocation: string | null;
  creatorName: string | null;
  creatorDate: number | null;
  status: DishStatus;
  createdAt: string;
  updatedAt: string;
}

export interface DishIngredient {
  ingredientId: string;
  position: number;
  quantity: string | null;
  unit: string | null;
  isOptional: boolean;
  /** Structural ingredient role (migration 0076). */
  role?: "core" | "supporting" | "optional" | "regional_variation";
  /** Regional scope when role is regional_variation or region-specific. */
  regionalScope?: string | null;
  preparationNote: string | null;
  name: string;
  slug: string;
  /**
   * The ingredient's taxonomy category ("savoury-sauces",
   * "solanacea", …).
   *
   * It is what tells a PREPARED COMPONENT from a raw ingredient, and
   * the "Prepared components" list is built from it.
   *
   * It is OPTIONAL because it was added to the payload after the
   * ingredient list already existed: a payload without it is not an
   * error, it is a dish whose ingredients carry no category, and such
   * a dish simply has no prepared components.
   */
  category?: string | null;
  /** Breakdown of a compound ingredient (paste, sauce, broth), when recorded. */
  components?: IngredientComponent[];
}

export interface SpectrumCitation {
  sourceId: string;
  label: string;
  href: string | null;
  title: string;
  publisher: string | null;
  year: number | null;
  sourceClass: SourceClass | null;
}

export type SpectrumEvidenceLabel =
  "documented" | "likely" | "disputed" | "unverified";

export interface IngredientComponent {
  ingredientId: string;
  slug: string;
  name: string;
  category: string | null;
  isOptional: boolean;
  position: number;
  note: string | null;
  evidence: SpectrumEvidenceLabel;
  scopeNote: string | null;
  citation: SpectrumCitation | null;
}

export interface DishSensoryProfile {
  flavorTags: string[];
  heatLevel: string | null;
  textureTags: string[];
  evidence: SpectrumEvidenceLabel;
  scopeNote: string | null;
  citation: SpectrumCitation | null;
}

export interface DishServingProfile {
  servingTemp: string | null;
  servingFormat: string | null;
  mealTimings: string[];
  seasonality: string | null;
  prepTimeMin: number | null;
  prepTimeMax: number | null;
  cookTimeMin: number | null;
  cookTimeMax: number | null;
  evidence: SpectrumEvidenceLabel;
  scopeNote: string | null;
  citation: SpectrumCitation | null;
}

export interface DishAccompaniment {
  id: string;
  label: string;
  labelLocal: string | null;
  role: string;
  frequency: string;
  regionNote: string | null;
  explanation: string | null;
  sequence: number;
  pairedDishSlug: string | null;
  pairedDishName: string | null;
  pairedIngredientSlug: string | null;
  pairedIngredientName: string | null;
  evidence: SpectrumEvidenceLabel;
  scopeNote: string | null;
  citation: SpectrumCitation | null;
}

export interface DishDivergenceAxes {
  geographic_granularity?: string;
  cooking_method?: string;
  structure_assembly?: string;
  base_thickener?: string;
  fat_sweetener_acid?: string;
  protein_grain_nut?: string;
  orthographic_variants?: string[];
}

export interface DishDivergenceVariant {
  id: string;
  label: string;
  labelLocal: string | null;
  country: string | null;
  region: string | null;
  whatChanges: string | null;
  howAchieved: string | null;
  whatIsPerceived: string | null;
  targetDishSlug: string | null;
  targetDishName: string | null;
  axes: DishDivergenceAxes;
  evidence: SpectrumEvidenceLabel;
}

export interface DishDivergenceHomonym {
  slug: string;
  name: string;
  shortDescription: string | null;
  sharedLabel: string | null;
  explanation: string | null;
  evidence: SpectrumEvidenceLabel;
}

export interface DishVariationPin {
  id: string;
  label: string;
  countryCode: string | null;
  adminRegion: string | null;
  lat: number;
  lng: number;
  notes: string | null;
}

export interface DishDivergencePayload {
  tier: 1 | 2 | 3 | 4 | null;
  entityRole: "CANONICAL" | "HUB" | "VARIANT" | "HOMONYM_HUB";
  modelingPattern:
    | "SINGLE_ENTITY_WITH_VARIANTS"
    | "UMBRELLA_PARENT_WITH_CHILD_ENTITIES"
    | "DISAMBIGUATION_HUB"
    | null;
  disambiguationSummary: string | null;
  evidence: SpectrumEvidenceLabel;
  parentHub: { slug: string; name: string } | null;
  variants: DishDivergenceVariant[];
  homonyms: DishDivergenceHomonym[];
  variationPins: DishVariationPin[];
}

export interface DishCategory {
  categoryId: string;
  name: string;
  slug: string;
  isPrimary: boolean;
}

export interface DishTag {
  tagId: string;
  name: string;
  slug: string;
}

export interface DishPreparation {
  id: string;
  methodId: string;
  methodSlug: string;
  methodName: string;
  steps: string | null;
  durationMinutes: number | null;
  difficulty: string | null;
  sequenceOrder: number;
}

export interface DishCitation {
  id: string;
  claimText: string | null;
  location: string | null;
  addedAt: string;
  sourceId: string;
  sourceType: string;
  /**
   * The source's CLASS -- the tier, S1..S7.
   *
   * S1 primary historical, S2 scholarly, S3 institutional,
   * S4 practitioner, S5 specialist, S6 reference (Wikipedia,
   * Wikidata, general publications), S7 unverified (blogs,
   * AI-generated, unattributed).
   *
   * Null for a source that has not been classified. The page shows
   * the tier in public words, so an unclassified source says so
   * rather than being given a tier it does not have.
   */
  sourceClass?: SourceClass | null;
  title: string | null;
  authors: string | null;
  year: number | null;
  publisher: string | null;
  url: string | null;
  citationText: string | null;
  language: string | null;
  reliability: string | null;
}

export interface DishMediaAttachment {
  attachmentId: string;
  role: string;
  position: number;
  attachedAt: string;
  mediaId: string;
  storageKey: string;
  mimeType: string;
  byteSize: number;
  width: number | null;
  height: number | null;
  altText: string | null;
  credit: string | null;
  license: string | null;
  /**
   * The rights provenance of an ARCHIVAL SCAN (migration 0070).
   *
   * All four are null for a cover photograph: a cover is not a scan. When a
   * scan is attached, `rightsStatement` is the licence URI and the public page
   * shows `rightsCredit` with a link to that URI — a licence link, not a bare
   * label, because the share-alike obligation of a CC BY-SA scan has to travel
   * with the image.
   */
  rightsStatement: string | null;
  sourceUrl: string | null;
  holdingInstitution: string | null;
  rightsCredit: string | null;
  /**
   * Same-origin public URL for this media (e.g. `/media/<storageKey>`).
   * Caddy serves this from MinIO's `gustale-public` bucket with a
   * 1-year immutable cache header. The dish page is built at
   * deploy time, so this URL is baked directly into the static
   * HTML's `<img src>` — no client-side signed-URL fetch.
   *
   * Always set on rows served by the API now; null only for legacy
   * rows that pre-date the `/media/*` proxy.
   */
  publicUrl: string | null;
  /**
   * Variant map keyed by nominal width (e.g. "800", "1536") →
   * same-origin public URL. Used to build the `<img srcset>` for
   * responsive delivery without an extra round-trip. Missing or
   * empty means the row has no pre-rendered derivatives and the
   * front-end should fall back to the original `publicUrl`.
   */
  variantsUrls: Record<string, string>;
  /**
   * Raw `variants` JSONB from the API: `{"<width>": "<storageKey>"}`.
   * Same shape as `variantsUrls` but with raw storage keys instead
   * of public URLs. Kept for debugging; the front-end uses
   * `variantsUrls` for `<img srcset>`.
   */
  variants: Record<string, string>;
  uploadedAt: string;
}

export interface DishDetailResponse {
  dish: DishDetailCore;
  origin: DishOrigin | null;
  variants: DishVariant[];
  ingredients: DishIngredient[];
  categories: DishCategory[];
  tags: DishTag[];
  preparations: DishPreparation[];
  sources: DishCitation[];
  media: DishMediaAttachment[];
  coverImage: DishMediaAttachment | null;
  availableLanguages: string[];

  // ADR-003 layer 1 — the vocabulary dimensions, with their labels
  // translated into the requested locale. The English label is the
  // dimension's own name, and is the fallback.
  dimensions: DishDimension[];
  // The dimensions that are explicitly unset, so the page can say
  // "no evidence" rather than showing nothing.
  unsetDimensions: DishUnsetDimension[];

  // Dish Data Spectrum (migration 0076) — optional for backward compat with
  // older API snapshots.
  sensoryProfile?: DishSensoryProfile | null;
  servingProfile?: DishServingProfile | null;
  accompaniments?: DishAccompaniment[];

  // Culinary Polysemy & Geographic Divergence (migration 0077)
  divergence?: DishDivergencePayload | null;

  // The Pool A publication badge. `unevidenced` is true when the dish
  // has statements and none of them is verified — it is published and
  // classified, but its claims are not yet evidenced.
  unevidenced: boolean;
  evidence: {
    statementCount: number;
    verifiedCount: number;
  };

  // ADR-003 layer 2 — the dish's names.
  names: DishName[];
  // The languages the dish has a name in, for the language switcher.
  availableNameLanguages: string[];

  // The locale actually served, and the one that was asked for. When
  // they differ, the page shows the English-fallback notice.
  locale: string;
  requestedLocale: string;
  // Locales whose main text is actually translated (always includes "en").
  translatedLocales?: string[];
}

/** A vocabulary dimension of a dish: family, cuisine, technique, etc. */
export interface DishDimension {
  vocabulary: string;
  valueId: string;
  slug: string;
  name: string;
  isPrimary: boolean;
}

/** A dimension that is explicitly unset, with the reason. */
export interface DishUnsetDimension {
  dimension: string;
  reason: string;
}

/** One of a dish's names, in one language. */
export interface DishName {
  language: string;
  /** The ISO 15924 script code: Latn, Cyrl, Arab, Hans, Hant, Jpan, Deva. */
  script: string | null;
  name: string;
  /** 'endonym' | 'exonym' | 'romanization' */
  kind: string;
  isPrimary: boolean;
  /** Optional regional scope for regional aliases (e.g. "North India"). */
  regionLabel?: string | null;
}
