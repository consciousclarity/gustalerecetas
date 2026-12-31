// Lightweight fetch wrapper for the gustale-api.
//
// In dev, requests go to the same origin and Astro's dev server proxy
// (configured in astro.config.mjs) forwards them to the API on :4000.
// In production, we use the same-origin /api/* path so the browser
// hits Caddy, which reverse-proxies to the API container. This means:
//   - No CORS: the cookie + fetch happen on the same origin.
//   - No domain-aware code: the site is a single domain now, and it
//     shares the gustale-web container and the same /api/* prefix.
//   - The build-time PUBLIC_API_BASE is only used during server-side
//     rendering (Astro getStaticPaths), where the container doesn't
//     know which host the user came in on — so it bakes in a single
//     canonical API host (api.gustale.com going forward).
//
// All dish routes are mounted under /api/* on the server
// (see apps/api/src/routes/dishes.ts: app.get('/api/dishes', ...)).
// The /api prefix is consistent with the better-auth routes mounted
// at /api/auth/* (see server.ts).

import type {
  CategoryListItem,
  DishDetailResponse,
  DishListResponse,
  FeaturedDishResponse,
  TagListItem,
} from "../types/dish";
import type {
  LineageDetailResponse,
  LineageListResponse,
} from "../types/lineage";
import type { SourceDetailResponse, SourceListResponse } from "../types/source";
import { postFinishedPlate, UploadApiError } from "./adminIllustrationUpload";
import type { DishDepthResponse } from "./dishDepth";
import type { JourneyStep } from "./ingredientJourney";

// Build-time API host — used only during SSR. In the browser we always
// use a relative /api path so same-origin proxying handles the routing.
const SSR_API_BASE = import.meta.env.PUBLIC_API_BASE ?? "http://localhost:4000";

// Client-side: empty string makes fetch() hit the same origin.
// On the server: PUBLIC_API_BASE (absolute URL) because there's no
// "current origin" to be relative to during SSR / SSG.
const API_BASE = import.meta.env.SSR ? SSR_API_BASE : "";

export class ApiError extends Error {
  /**
   * THE HTTP STATUS.
   *
   * It is declared as a FIELD and assigned in the constructor rather
   * than written as a TypeScript PARAMETER PROPERTY (`public status:
   * number`). The two are the same thing to a compiler, but Node's
   * `--experimental-strip-types` CANNOT handle a parameter property:
   * it erases types without transforming syntax, so a constructor
   * parameter that declares a field is a syntax error it cannot fix.
   *
   * That matters because the web suite runs under strip-only mode, so
   * this module could not be IMPORTED -- only its types could be --
   * and the client's own behaviour could never be tested.
   */
  status: number;
  /** The parsed response body. */
  body: unknown;

  constructor(status: number, body: unknown, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

/**
 * Retry configuration. We only retry:
 *
 * - network errors (TypeError from fetch, e.g. DNS, refused, offline)
 * - 5xx responses (server errors that may be transient)
 * - 429 (rate limited — honor Retry-After if present)
 *
 * We do NOT retry 4xx (except 429) — those are client mistakes that
 * retrying won't fix.
 *
 * Backoff: 200ms, 600ms, 1400ms (×1.5x per retry, plus ±25% jitter).
 * Three attempts total, ~2.2s worst case before giving up.
 */
const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 200;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffDelay(attempt: number): number {
  // attempt = 0 → BASE_DELAY_MS * 1
  // attempt = 1 → BASE_DELAY_MS * 3
  // attempt = 2 → BASE_DELAY_MS * 7
  const base = BASE_DELAY_MS * (1 + attempt * 2);
  const jitter = base * 0.25 * (Math.random() * 2 - 1);
  return Math.max(0, Math.round(base + jitter));
}

function shouldRetry(
  status: number | undefined,
  err: unknown,
  attempt: number,
): boolean {
  if (attempt >= MAX_RETRIES) return false;
  // Network error → retry
  if (err instanceof TypeError) return true;
  // 5xx and 429 → retry
  if (status !== undefined && RETRYABLE_STATUS.has(status)) return true;
  return false;
}

/**
 * fetch with exponential backoff for transient errors.
 *
 * - Retries up to MAX_RETRIES times on network errors and 5xx/429.
 * - Honors Retry-After header when present (seconds).
 * - Aborts immediately on 4xx (except 429) — those won't recover.
 * - Logs each retry to console.warn with attempt # + status so debugging
 *   in the browser is straightforward.
 */
async function fetchWithRetry(
  path: string,
  init: RequestInit,
): Promise<Response> {
  let lastError: unknown = null;
  let lastStatus: number | undefined;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        headers: {
          "Content-Type": "application/json",
          ...(init.headers ?? {}),
        },
        cache: "no-store",
        ...init,
      });

      if (res.ok) return res;
      lastStatus = res.status;

      if (!shouldRetry(res.status, null, attempt)) {
        return res;
      }

      // Honor Retry-After header if present (in seconds)
      const retryAfter = res.headers.get("Retry-After");
      const waitMs = retryAfter
        ? Math.max(0, parseInt(retryAfter, 10) * 1000)
        : backoffDelay(attempt);

      // eslint-disable-next-line no-console
      console.warn(
        `[api] ${init.method ?? "GET"} ${path} → ${res.status}, retrying in ${waitMs}ms (attempt ${attempt + 1}/${MAX_RETRIES})`,
      );
      await delay(waitMs);
      // Drain the body so the connection can be reused
      await res.text().catch(() => undefined);
    } catch (err) {
      lastError = err;
      if (!shouldRetry(undefined, err, attempt)) {
        throw err;
      }
      const waitMs = backoffDelay(attempt);
      // eslint-disable-next-line no-console
      console.warn(
        `[api] ${init.method ?? "GET"} ${path} → network error, retrying in ${waitMs}ms (attempt ${attempt + 1}/${MAX_RETRIES})`,
      );
      await delay(waitMs);
    }
  }

  // Exhausted retries. Return the last response (if we had one) or throw.
  if (lastStatus !== undefined) {
    // Re-issue a final request so we can surface the response status to the caller
    return fetch(`${API_BASE}${path}`, init);
  }
  throw lastError ?? new Error("fetchWithRetry: exhausted retries");
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetchWithRetry(path, {
    method: "GET",
    ...(init ?? {}),
  });

  if (!res.ok) {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = await res.text().catch(() => null);
    }
    const method = (init?.method ?? "GET").toUpperCase();
    const serverMessage =
      body &&
      typeof body === "object" &&
      "message" in body &&
      typeof (body as { message?: unknown }).message === "string"
        ? (body as { message: string }).message
        : null;
    throw new ApiError(
      res.status,
      body,
      serverMessage
        ? `${method} ${path} failed (${res.status}): ${serverMessage}`
        : `${method} ${path} failed (${res.status})`,
    );
  }

  return (await res.json()) as T;
}

// ─── Dish list (GET /api/dishes) ──────────────────────────────────────────

export interface ListDishesParams {
  limit?: number;
  offset?: number;
  search?: string;
  status?: "published" | "draft" | "archived";
  country?: string; // origin country
  cuisine?: string; // cuisine category (Korean cuisine, Italian cuisine…)
  type?: string; // dish-type category (Noodle soup, Stew, Pasta…)
  ingredient?: string;
  technique?: string;
  region?: string; // legacy alias for country
  category?: string; // legacy alias for cuisine
  period?: string; // historical era e.g. 1920-1950
  /**
   * A `dish_families` slug -- the canonical family dimension (123 in
   * use by published dishes).
   *
   * It used to read the legacy `categories` kind='family' vocabulary,
   * which has ONE published dish in it, so the filter returned nothing
   * for every value the site offered.
   */
  family?: string;
  /** A `dish_courses` slug — the canonical GUS-014 course dimension. */
  course?: string;
  /** Dish Data Spectrum (0076) sensory & serving discovery filters. */
  flavor?: string;
  heat?: string;
  texture?: string;
  serving_temp?: string;
  serving_format?: string;
  meal_timing?: string;
  /** The editorial dish/drink classification. */
  content_type?: "dish" | "drink";
  /**
   * THE SORT.
   *
   * `name_asc` (the API's default) and `updated_desc`. There is no
   * `popularity`: the design says "never popularity", so the API does
   * not offer it and the web does not ask for it.
   */
  sort?: "name_asc" | "updated_desc";
}

export function listDishes(
  params: ListDishesParams = {},
): Promise<DishListResponse> {
  const qs = new URLSearchParams();
  if (params.limit != null) qs.set("limit", String(params.limit));
  if (params.offset != null) qs.set("offset", String(params.offset));
  if (params.search) qs.set("q", params.search);
  if (params.status) qs.set("status", params.status);
  if (params.country) qs.set("country", params.country);
  if (params.cuisine) qs.set("cuisine", params.cuisine);
  if (params.type) qs.set("type", params.type);
  if (params.ingredient) qs.set("ingredient", params.ingredient);
  if (params.technique) qs.set("technique", params.technique);
  if (params.region) qs.set("region", params.region);
  if (params.category) qs.set("category", params.category);
  if (params.period) qs.set("period", params.period);
  if (params.family) qs.set("family", params.family);
  if (params.course) qs.set("course", params.course);
  if (params.flavor) qs.set("flavor", params.flavor);
  if (params.heat) qs.set("heat", params.heat);
  if (params.texture) qs.set("texture", params.texture);
  if (params.serving_temp) qs.set("serving_temp", params.serving_temp);
  if (params.serving_format) qs.set("serving_format", params.serving_format);
  if (params.meal_timing) qs.set("meal_timing", params.meal_timing);
  if (params.content_type) qs.set("content_type", params.content_type);
  if (params.sort) qs.set("sort", params.sort);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return request<DishListResponse>(`/api/dishes${suffix}`);
}

/**
 * The Startpage's featured row — twelve dishes chosen by a RULE.
 *
 * The rule is a photo, a definition, an origin and a family, applied
 * on the server so that anyone can check which dishes qualify and
 * why. A hand-picked list would go stale the moment a dish is
 * unpublished, and nobody could tell an omission from an accident.
 *
 * Drinks are excluded by the server: the Startpage carries no drinks
 * row until the drink catalogue is large enough to promise.
 */
export function getFeaturedDishes(limit = 12): Promise<FeaturedDishResponse> {
  return request<FeaturedDishResponse>(`/api/dishes/featured?limit=${limit}`);
}

/** API max for GET /api/dishes `limit` (zod .max(100)). */
const DISH_LIST_PAGE_LIMIT = 100;
const DISH_LIST_MAX_PAGES = 101;

/**
 * Page through GET /api/dishes until a short page is returned.
 * Needed once the catalog grows past the API's per-request cap of 100.
 */
export async function listAllDishes(
  params: Omit<ListDishesParams, "limit" | "offset"> = {},
): Promise<DishListResponse> {
  const dishes: DishListResponse["dishes"] = [];
  let offset = 0;
  // The FIRST page's reported total is the total for the whole
  // filtered set -- it does not change with the offset. Keeping it
  // means the caller gets the real count, not "however many we
  // happened to accumulate".
  let total: number | null = null;
  let hasMore: boolean | null = null;

  for (let page = 0; page < DISH_LIST_MAX_PAGES; page++) {
    const res = await listDishes({
      ...params,
      limit: DISH_LIST_PAGE_LIMIT,
      offset,
    });
    const batch = res.dishes ?? [];
    dishes.push(...batch);
    if (total === null && typeof res.total === "number") total = res.total;
    if (batch.length < DISH_LIST_PAGE_LIMIT) {
      // The last page. If the API told us whether more existed, keep
      // its answer; otherwise the short page IS the answer.
      hasMore = typeof res.hasMore === "boolean" ? res.hasMore : false;
      break;
    }
    offset += batch.length;
    if (offset >= 10000) break;
  }

  return { dishes, limit: DISH_LIST_PAGE_LIMIT, offset: 0, total, hasMore };
}

// ─── Dish detail (GET /api/dishes/:slug) ─────────────────────────────────

export interface GetDishDetailParams {
  language?: string;
}

export function getDishDetail(
  slug: string,
  params: GetDishDetailParams = {},
): Promise<DishDetailResponse> {
  const qs = new URLSearchParams();
  if (params.language) qs.set("language", params.language);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return request<DishDetailResponse>(
    `/api/dishes/${encodeURIComponent(slug)}${suffix}`,
  );
}

// ─── Dish journey (GET /api/dishes/:slug/journey) ────────────────────────

export interface DishJourneyBeatSource {
  id: string;
  title: string | null;
  url: string | null;
  citationText: string | null;
  year: number | null;
  reliability: string | null;
  /**
   * The source CLASS: S1 primary historical, S2 scholarly, S3
   * institutional, S4 practitioner, S5 specialist, S6 reference
   * (Wikipedia, Wikidata), S7 unverified.
   *
   * The web needs it for the G2 rule: a discovery-only reference work
   * is not a source, so a beat supported only by one is not published.
   */
  sourceClass?: string | null;
}

/**
 * How precisely the source dates the event. Kept apart from the
 * confidence enum: confidence answers "how sure are we", this answers
 * "how exactly does the source place this in time".
 */
export type DishJourneyDatePrecision =
  "exact" | "circa" | "range" | "century" | "decade" | "bce" | "ce" | "unknown";

/** The kind of record a chapter rests on. */
export type DishJourneyEvidenceKind =
  | "primary_record"
  | "scholarly_interpretation"
  | "reported_account"
  | "reference_work"
  | "archival_record"
  | "comparison";

/** The place's role in a chapter. Never a birthplace claim on its own. */
export type DishJourneyPlaceRole =
  | "attestation"
  | "preparation_context"
  | "adaptation"
  | "reception"
  | "circulation"
  | "regional_identity";

export interface DishJourneyBeat {
  id: string;
  sequence: number;
  placeName: string;
  lat: number | null;
  lng: number | null;
  yearApprox: number | null;
  label: string;
  confidence: "documented" | "likely" | "possible" | "parallel";
  source: DishJourneyBeatSource | null;
  // ── Editorial fields (GUS-238). Absent on rows written before it. ──
  title: string | null;
  dateLabel: string | null;
  datePrecision: DishJourneyDatePrecision | null;
  evidenceKind: DishJourneyEvidenceKind | null;
  locator: string | null;
  authors: string | null;
  placeRole: DishJourneyPlaceRole | null;
  scopeNote: string | null;
  bounds: number[];
  regions: string[];
}

/**
 * One claimed transmission between two chapters.
 *
 * A movement exists ONLY because a historical record supports it. There
 * is never a movement inferred from chapter order, map proximity, a
 * shared name, a shared ingredient or a lineage link.
 */
export interface DishJourneyMovement {
  id: string;
  fromBeatId: string;
  toBeatId: string;
  label: string;
  confidence: "documented" | "likely" | "possible" | "parallel";
  source: DishJourneyBeatSource | null;
}

/**
 * A lineage the dish belongs to, with the editorial relationship.
 *
 * `role` is the recorded claim (ancestor, descendant, regional_variant,
 * …). A membership role that is not directional means "a related dish in
 * this lineage" — never an ancestor or descendant arrow.
 */
export interface DishJourneyLineage {
  slug: string;
  name: string;
  shortDescription: string | null;
  longDescription: string | null;
  conceptSummary: string | null;
  originSummary: string | null;
  confidenceLevel:
    | "documented"
    | "likely"
    | "probable"
    | "possible"
    | "uncertain"
    | "parallel_evolution";
  uncertaintyNote: string | null;
  culturalPracticeNote: string | null;
  role:
    | "ancestor"
    | "descendant"
    | "cousin"
    | "regional_variant"
    | "adaptation"
    | "fusion"
    | "diaspora_adaptation"
    | "trade_route_spread"
    | "colonial_spread"
    | "technique_relative"
    | "ingredient_relative"
    | "possible_influence"
    | "parallel_evolution"
    | "uncertain";
  roleExplanation: string | null;
  changedElements: string[];
  sortOrder: number;
  /** Published dishes in this lineage, for the related-dish list. */
  relatedDishes: Array<{ slug: string; name: string; isCurrent: boolean }>;
}

export interface DishJourneyResponse {
  slug: string;
  /**
   * `history` — the dish has at least one journey chapter.
   * `gap`     — the dish has NO journey records. This says only that no
   *            records were RETURNED. It does NOT assert that the dish
   *            is unresearched: the project may not have written one up
   *            yet, or may not have looked at it. The wording on the
   *            page reflects that.
   * `unavailable` — the journey could not be retrieved. An OPERATIONAL
   *            failure, which is different in kind from `gap`, and is
   *            rendered with different words. A malformed response is
   *            also treated as unavailable, never as a gap.
   */
  status: "history" | "gap" | "unavailable";
  beats: DishJourneyBeat[];
  movements: DishJourneyMovement[];
  lineages: DishJourneyLineage[];
  /**
   * How many chapters exist but are NOT published (GUS-243).
   *
   * The legacy-chapter filter withholds a beat that has no located,
   * non-Wikipedia source: a claim nobody can check does not go on a
   * public page. This count is what lets the page say "N chapters are
   * still being researched" instead of implying the dish had no history
   * at all.
   *
   * Absent on responses from an API older than GUS-243. Absent means
   * zero withheld, not "unknown".
   */
  withheld?: number;
  /**
   * THE GAP LINE.
   *
   * §4.6: "**What the records don't show yet** (dashed box): the gap,
   * "Searched: ‹where› (‹when›).", "Add a source →"."
   *
   * `lookedWhere` is what makes the line honest rather than a shrug:
   * it says WHERE the records were searched, not merely that something
   * is missing.
   *
   * Absent when there is no open gap to show. Absent means "no gap is
   * recorded", not "the gap is unknown" -- the page shows the box only
   * when there is something in it.
   */
  gap?: {
    /** What the records do not show. */
    gap: string;
    /** Where the search was done. */
    lookedWhere: string;
    /** When the search was done. */
    lookedWhen: string | null;
    /** The "contribute a source" link. */
    contributionUrl: string | null;
  } | null;
}

/**
 * Validate the journey response's SHAPE.
 *
 * A response that does not have this shape is a broken response, not a
 * dish without a history. Returning it unchecked would make the page
 * render a RESEARCH GAP — an editorial statement about the dish —
 * out of a failed request, which is exactly the confusion the three
 * states exist to prevent.
 *
 * So a malformed response is rejected here, and the caller's catch
 * marks the journey UNAVAILABLE.
 */
function assertJourneyShape(
  body: unknown,
): asserts body is DishJourneyResponse {
  if (typeof body !== "object" || body === null) {
    throw new Error("journey response is not an object");
  }
  const b = body as Partial<DishJourneyResponse>;

  if (!Array.isArray(b.beats)) {
    throw new Error("journey response has no beats array");
  }
  if (!Array.isArray(b.lineages)) {
    throw new Error("journey response has no lineages array");
  }
  // `movements` and `status` were added with the GUS-238 payload. A
  // response without them is from an older API and cannot be trusted to
  // describe the current model, so it is treated as malformed.
  if (!Array.isArray(b.movements)) {
    throw new Error("journey response has no movements array");
  }
  if (b.status !== "history" && b.status !== "gap") {
    throw new Error(
      `journey response has an unusable status: ${String(b.status)}`,
    );
  }
  for (const beat of b.beats) {
    if (typeof beat !== "object" || beat === null) {
      throw new Error("journey response has a malformed beat");
    }
    if (typeof beat.id !== "string" || typeof beat.sequence !== "number") {
      throw new Error("journey response has a beat without an id/sequence");
    }
    if (typeof beat.label !== "string") {
      throw new Error("journey response has a beat without a label");
    }
  }
}

export async function getDishJourney(
  slug: string,
): Promise<DishJourneyResponse> {
  const body = await request<unknown>(
    `/api/dishes/${encodeURIComponent(slug)}/journey`,
  );
  assertJourneyShape(body);
  return body;
}

// ─── The depth reader (GET /api/dishes/:slug/depth) ───────────────────────

/**
 * Fetch the five depth sections for a dish.
 *
 * The API resolves the things the reader must not compute: the venue
 * split into "Eat it today" and "In its history", the evidence badge on
 * every row, and the citation's display fields. The web side renders
 * what it is given.
 *
 * A dish with no depth rows gets a response with empty sections rather
 * than a 404 -- the page decides whether to render anything, so a
 * missing depth section is not an error.
 */
export async function getDishDepth(slug: string): Promise<DishDepthResponse> {
  const body = await request<unknown>(
    `/api/dishes/${encodeURIComponent(slug)}/depth`,
  );
  return body as DishDepthResponse;
}

// ─── Health (GET /api/health) ─────────────────────────────────────────────

export function getHealth(): Promise<{ status: string }> {
  return request<{ status: string }>("/api/health");
}

// ─── Map view (GET /api/dishes/map) ───────────────────────────────────────

export interface MapDishRegion {
  name: string;
  localName: string | null;
  isoCode: string | null;
  entityType: string | null;
}

/**
 * The taxonomy a dish carries on the map.
 *
 * The values are SLUGS; the labels for those slugs are in the
 * `facets` map of the same response. A dish carries no repeated label
 * text — 121 dishes would otherwise repeat "Curry" thirty times.
 */
export interface MapDishFacets {
  /** The dish's family — e.g. "curry". */
  family: string[];
  /** The technique the dish is made with — e.g. "frying". */
  technique: string[];
  /** The course the dish belongs to — e.g. "main-course". */
  course: string[];
}

export interface MapDish {
  slug: string;
  canonicalName: string;
  shortDescription: string | null;
  viewCount: number;
  lat: number;
  lng: number;
  region: MapDishRegion;
  /** The taxonomy this dish carries. Present on the atlas's response. */
  facets?: MapDishFacets;
}

/** One dropdown option: the slug, and the label to show for it. */
export interface FacetOption {
  value: string;
  label: string;
}

/**
 * The facet vocabulary, one list per dropdown.
 */
export interface MapFacets {
  family: FacetOption[];
  technique: FacetOption[];
  course: FacetOption[];
}

export interface MapVariationPin {
  id: string;
  dishSlug: string;
  dishName: string;
  divergenceTier?: 1 | 2 | 3 | 4 | null;
  entityRole?: string;
  label: string;
  countryCode: string | null;
  adminRegion: string | null;
  lat: number;
  lng: number;
  notes: string | null;
}

export interface MapDishesResponse {
  dishes: MapDish[];
  /** Regional variation pins (migration 0077 / dish_locations). */
  variationPins?: MapVariationPin[];
  /** How many dishes are ON the map. */
  count: number;
  /**
   * How many dishes the site has in all, mapped or not.
   *
   * The atlas's heading says "121 of 1,474 dishes have map
   * coordinates so far" -- both numbers are needed for that sentence,
   * because "121 dishes" on its own reads as though the site has 121
   * dishes in all.
   */
  totalPublished?: number;
  /** How many distinct places the mapped dishes sit in. */
  places?: number;
  /** The dropdown vocabulary. Present on the atlas's response. */
  facets?: MapFacets;
}

export interface MapDishesParams {
  limit?: number;
}

/**
 * Fetch all published dishes with origin coordinates, in one request.
 * Returns a flat list (no pagination) — the standalone /map page plots
 * one dot per dish on a globe.
 */
export function getMapDishes(
  params: MapDishesParams = {},
): Promise<MapDishesResponse> {
  const qs = new URLSearchParams();
  if (params.limit != null) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return request<MapDishesResponse>(`/api/dishes/map${suffix}`);
}

// ─── The atlas's places ─────────────────────────────────────────────────

/**
 * A place, as the atlas page knows it.
 *
 * The shape of `GET /api/atlas/places` — ONE request for the whole
 * page. The per-place read (`/api/places/:slug`) returns the same
 * facts, but one place per request, and a page of thirty-seven places
 * would be thirty-seven requests.
 */
export interface AtlasPlaceSummary {
  id: string;
  name: string;
  localName: string | null;
  isoCode: string | null;
  entityType: string;
  lat: number | null;
  lng: number | null;
  dishes: number;
  relationshipTypes: number;
  evidence: string;
  families: string[];
  flavors?: string[];
  heatLevels?: string[];
  divergenceTiers?: number[];
}

/** The atlas's places, and how many there are. */
export interface AtlasPlacesResponse {
  places: AtlasPlaceSummary[];
  count: number;
}

/**
 * Every place the atlas shows, in ONE request.
 *
 * This is the bulk read the atlas page needs: each place with its
 * centroid, its evidence state and its families, so the page can
 * draw the map, filter the list and label the evidence without a
 * request per place.
 */
export function getAtlasPlaces(): Promise<AtlasPlacesResponse> {
  return request<AtlasPlacesResponse>("/api/atlas/places");
}

// ─── Related dishes (food-genealogy network) ────────────────────────────

export interface RelatedDish {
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
}

export interface DishRelationsResponse {
  sourceSlug: string;
  totalRelations: number;
  relationsByType: Record<string, RelatedDish[]>;
}

/**
 * Fetch the curated dish-relations graph for a dish, grouped by
 * relation_type and ordered by strength desc. Powers the "Related
 * Dishes" section on every dish page.
 */
export function getDishRelations(slug: string): Promise<DishRelationsResponse> {
  return request<DishRelationsResponse>(
    `/api/dishes/${encodeURIComponent(slug)}/relations`,
  );
}

// ─── Taxonomy (GET /api/categories, GET /api/tags) ────────────────────────
// Powers the classification pickers in EditDishForm / NewDishForm. Both
// lists are small (low hundreds at most) and fetched in full — no
// pagination needed.

export function getCategories(): Promise<{ categories: CategoryListItem[] }> {
  return request<{ categories: CategoryListItem[] }>("/api/categories");
}

export function getTags(): Promise<{ tags: TagListItem[] }> {
  return request<{ tags: TagListItem[] }>("/api/tags");
}

// ─── Ingredient detail (GET /api/ingredients/:slug) ───────────────────────

export interface IngredientListItem {
  slug: string;
  canonicalName: string;
  category: string | null;
  categoryName?: string | null;
  dishCount: number;
}

export interface IngredientListResponse {
  ingredients: IngredientListItem[];
}

/** Flat published ingredient list — powers /ingredients index. */
export function listIngredients(
  params: { limit?: number; offset?: number } = {},
): Promise<IngredientListResponse> {
  const qs = new URLSearchParams();
  if (params.limit != null) qs.set("limit", String(params.limit));
  if (params.offset != null) qs.set("offset", String(params.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return request<IngredientListResponse>(`/api/ingredients${suffix}`);
}

export interface IngredientComponentSummary {
  slug: string;
  name: string;
  isOptional: boolean;
  position: number;
  note: string | null;
}

/** Every published ingredient. The API gives out at most 200 at a time. */
export async function listAllIngredients(): Promise<IngredientListItem[]> {
  const all: IngredientListItem[] = [];
  for (;;) {
    const { ingredients } = await listIngredients({
      limit: 200,
      offset: all.length,
    });
    all.push(...ingredients);
    if (ingredients.length < 200) return all;
  }
}

/** The contract is `apps/api/src/lib/ingredient-page-schema.ts`. */
export interface IngredientPage {
  short: string;
  about: string[];
  names: { name: string; lang: string; language: string }[];
  forms: { name: string; text: string }[];
  kitchens: { name: string; text: string }[];
  notTheSameAs: { name: string; text: string }[];
  safety: string | null;
  journey: { lede: string; gap: string | null; steps: JourneyStep[] };
  sources: { title: string; url: string }[];
}

export interface IngredientDetailResponse {
  ingredient: {
    slug: string;
    canonicalName: string;
    scientificName: string | null;
    category: string | null;
    ingredientKind?:
      | "biological_taxon"
      | "prepared_component"
      | "mineral_or_additive"
      | null;
    allergens?: string[];
    functionalRoles?: string[];
    shortDescription: string | null;
    longDescription: string | null;
    /** The category's own name. `category` is its slug. */
    categoryName?: string | null;
  };
  /** The researched page, or null while there is none. */
  page?: IngredientPage | null;
  /** The drawing, or null while there is none. */
  image?: {
    publicUrl: string;
    variantsUrls: Record<string, string>;
    width: number | null;
    height: number | null;
    altText: string | null;
    credit: string | null;
    license: string | null;
  } | null;
  dishes: Array<{
    dishSlug: string;
    dishName: string;
    isOptional: boolean;
    position: number;
  }>;
  components?: IngredientComponentSummary[];
}

/**
 * Fetch a single ingredient (encyclopedia entry) plus the dishes that
 * use it. Powers the /ingredients/:slug page.
 */
export function getIngredient(slug: string): Promise<IngredientDetailResponse> {
  return request<IngredientDetailResponse>(
    `/api/ingredients/${encodeURIComponent(slug)}`,
  );
}

// ─── Media signed URL (GET /api/media/:id/signed-url) ─────────────────────

export interface MediaSignedUrlResponse {
  url: string;
  expiresInSeconds: number;
  mimeType: string;
  byteSize: number;
}

/**
 * Fetch a short-lived signed URL for a private media object.
 *
 * The URL expires in 15 minutes. Callers should fetch a fresh URL
 * each time the gallery component mounts; the URL is also passed to
 * <img src=...> which the browser fetches once per page render.
 *
 * For most use cases you don't need to call this directly — the
 * DishGallery component does the right thing on hydration.
 */
export function getMediaSignedUrl(
  mediaId: string,
): Promise<MediaSignedUrlResponse> {
  return request<MediaSignedUrlResponse>(
    `/api/media/${encodeURIComponent(mediaId)}/signed-url`,
  );
}

// ─── The atlas view (GET /api/dishes/:slug/atlas) ─────────────────────────
//
// The THREE CONCEPTS, separately and named (ADR-004):
//
//   placesAndTraditions    where and with whom
//   foodFamilies           what kind of food it is
//   historyAndConnections  how it moved and what it relates to
//
// The types here MIRROR the API's response. They are declared in the
// web app rather than imported from a shared package, because the API
// is the contract and the web app is a consumer of it — a change to
// either side should show up as a type error on the other.

export interface AtlasAssociation {
  id: string;
  /** One of the six relationship types. */
  relationship: string;
  /** 'place' is a geographic entity; 'community' is a people or a practice. */
  entityKind: "place" | "community";
  entityId: string;
  name: string | null;
  isoCode: string | null;
  /** 'country' | 'region' | … — for a place, so no client labels every entity a country. */
  placeEntityType: string | null;
  qualifiers: Record<string, unknown>;
  evidence: {
    status: string;
    dispute: string | null;
    research: string | null;
  };
  reviewState: string;
  /**
   * The documents a reviewed place rests on, the primary one first. Absent
   * on an older API.
   */
  sources?: {
    label: string;
    href: string | null;
    title: string;
    publisher: string | null;
    year: number | null;
    sourceId: string;
    sourceClass: string | null;
  }[];
  /**
   * The database's own notes about the row are NOT in this payload.
   *
   * `explanation`, `legacyValue` and `provenance` are migration notes
   * ("Migrated from the legacy origin_geo_id ... DISCOVERY DATA"), and
   * the legacy cuisine rows even carried the literal placeholders
   * "<cuisine>" and "<tradition>". They are sentences for whoever
   * maintains the table, not findings about the dish, so the API does
   * not ship them and the page cannot render them.
   */
}

export interface AtlasClaim {
  id: string;
  predicate: string;
  predicateName: string;
  valueType: string;
  value: {
    ref: string | null;
    literal: string | null;
    literalType: string | null;
    placeName: string | null;
    placeIsoCode: string | null;
    communityName: string | null;
  };
  claimClass: string;
  status: string;
  evidence: {
    status: string;
    dispute: string | null;
    research: string | null;
  };
  /** ADR-002 Q8: null means "not assessed", which is NOT "single". */
  independence: string | null;
  qualifiers: Record<string, unknown>;
}

export interface AtlasConnection {
  id: string;
  relationship: string;
  relationshipName: string;
  isSymmetric: boolean;
  /**
   * FALSE means the direction is not established. The client must render
   * NO ARROW and no directional sentence in that case.
   */
  directionKnown: boolean;
  /** 'source' = the predecessor/influence; 'target' = the derived one. */
  role: "source" | "target" | "either";
  other: { slug: string; name: string };
  reason: string | null;
  status: string;
}

export interface AtlasDate {
  id: string;
  kind: string;
  yearStart: number | null;
  yearEnd: number | null;
  precision: string | null;
  /** The human-readable expression, as written. */
  text: string;
  statementId: string | null;
  placeName: string | null;
}

export interface AtlasFoodFamilies {
  family: { name: string; slug: string; parent?: string }[];
  technique: { name: string; slug: string }[];
  course: { name: string; slug: string }[];
  ingredientCategory: { name: string; slug: string }[];
  context: { name: string; slug: string }[];
}

export interface AtlasResponse {
  dish: { id: string; slug: string; canonicalName: string };
  placesAndTraditions: AtlasAssociation[];
  foodFamilies: AtlasFoodFamilies;
  historyAndConnections: {
    claims: AtlasClaim[];
    connections: AtlasConnection[];
    dates: AtlasDate[];
  };
  legacy: {
    origin: {
      name: string;
      isoCode: string | null;
      entityType: string | null;
      /** "Associated with" — never "Origin". */
      label: string;
      /** True when the value is S6 discovery data, not a reviewed claim. */
      isDiscoveryData: boolean;
      warning: string;
    } | null;
  };
  counts: {
    dishes: number;
    places: number;
    communities: number;
    families: number;
    techniques: number;
    courses: number;
    contexts: number;
    connections: number;
    claims: number;
  };
  published: {
    associations: number;
    claims: number;
    connections: number;
  };
}

export function getDishAtlas(slug: string): Promise<AtlasResponse> {
  return request<AtlasResponse>(
    `/api/dishes/${encodeURIComponent(slug)}/atlas`,
  );
}

// ─── The defined counts (GET /api/atlas/counts) ──────────────────────────
//
// The catalogue's counts, each one with a DEFINITION. The definitions
// travel with the numbers so a client cannot render "178 origins"
// without also being able to say what an origin is (ADR-004 F7).

export interface AtlasCounts {
  counts: {
    dishes: number;
    places: number;
    communities: number;
    families: number;
    techniques: number;
    courses: number;
    contexts: number;
    connections: number;
    claims: number;
  };
  definitions: Record<string, string>;
}

export function getAtlasCounts(): Promise<AtlasCounts> {
  return request<AtlasCounts>("/api/atlas/counts");
}

// ─── The map's connections (GET /api/atlas/connections) ───────────────────
//
// The edges between dishes, with BOTH endpoints' coordinates, so the
// map draws a connection without a second lookup.

export interface MapConnectionEndpoint {
  slug: string;
  name: string;
  lat: number | null;
  lng: number | null;
}

export interface MapConnection {
  id: string;
  relationship: string;
  relationshipName: string;
  isSymmetric: boolean;
  /** FALSE means the direction is not established: no arrow may be drawn. */
  directionKnown: boolean;
  reason: string | null;
  strength: number;
  /**
   * Whether a source backs this connection.
   *
   * FALSE does not mean the connection is false. It means it is an
   * editor's assertion that has no published evidence behind it yet --
   * a normal state, and one the reader can filter on.
   */
  hasSource: boolean;
  from: MapConnectionEndpoint;
  to: MapConnectionEndpoint;
}

export interface MapConnectionsResponse {
  connections: MapConnection[];
  count: number;
  /** The count per relation type, so the legend can state the numbers. */
  byRelationship: Record<string, number>;
}

/**
 * The map's connections.
 *
 * `sourceOnly` asks the API for the connections a source backs. It is
 * a SERVER-side filter, so the count that comes back is the count of
 * what the reader will actually see -- the legend never has to
 * subtract anything itself.
 */
export function getAtlasConnections(
  options: { sourceOnly?: boolean } = {},
): Promise<MapConnectionsResponse> {
  const params = new URLSearchParams();
  if (options.sourceOnly) params.set("sourceOnly", "true");
  const qs = params.toString();
  return request<MapConnectionsResponse>(
    `/api/atlas/connections${qs ? `?${qs}` : ""}`,
  );
}

// ─── The place (GET /api/places/:slug) ──────────────────────────────────
//
// The dishes associated with a place, grouped by relationship type.
//
// A dish associated with the place under TWO relationship types appears
// under BOTH — that is what "appears under every relevant published
// association" means — and it counts ONCE in `counts.dishes`, because
// the count is of DISTINCT dishes.

export interface PlaceDish {
  slug: string;
  canonicalName: string;
  shortDescription: string | null;
  viewCount: number;
  evidence: {
    status: string;
    dispute: string | null;
    research: string | null;
  };
}

export interface PlaceGroup {
  relationship: string;
  label: string;
  dishes: PlaceDish[];
}

export interface PlaceThread {
  slug: string;
  name: string;
  /** How many of the place's dishes belong to this thread. */
  dishes: number;
}

/**
 * A historic venue of one of the place's dishes.
 *
 * The venue belongs to the place through the DISH: the venue is a row
 * on a dish, and the dish is associated with the place. So the dish's
 * name rides with the venue -- a venue with no dish behind it is a
 * claim about a business with nothing behind it on this page.
 */
export interface PlaceVenue {
  name: string;
  place: string | null;
  years: string | null;
  role: string | null;
  dishSlug: string | null;
  dishName: string | null;
}

export interface PlaceResponse {
  place: {
    slug: string;
    name: string;
    localName: string | null;
    isoCode: string | null;
    entityType: string;
    subdivisionType: string | null;
    /**
     * The date a historical state ended. NULL for a place still in
     * existence -- and the page says so rather than printing a date
     * it does not have.
     */
    dissolved: string | null;
    lat: number | null;
    lng: number | null;
  };
  groups: PlaceGroup[];
  /** The historic venues of the dishes associated with this place. */
  venues: PlaceVenue[];
  /** The threads (what the data calls lineages) passing through here. */
  threads: PlaceThread[];
  counts: {
    dishes: number;
    groups: number;
    threads: number;
  };
}

export function getPlace(slug: string): Promise<PlaceResponse> {
  return request<PlaceResponse>(`/api/places/${encodeURIComponent(slug)}`);
}

// ─── The places (GET /api/places) ─────────────────────────────────────────
//
// The places that have PUBLISHED associations. This is NOT the legacy
// "countries" directory — that one is built from the dishes' origin
// fields and lists places with no association at all.

export interface PlaceListItem {
  slug: string;
  name: string;
  localName: string | null;
  isoCode: string | null;
  entityType: string;
  dishes: number;
  relationshipTypes: number;
}

export interface PlaceListResponse {
  places: PlaceListItem[];
  count: number;
}

export function listPlaces(): Promise<PlaceListResponse> {
  return request<PlaceListResponse>("/api/places");
}

// ─── The family taxonomy (GET /api/taxonomy/family/:slug) ─────────────────
//
// The family's DIMENSION, its DEFINITION, its INCLUSION CRITERIA, and the
// note that classification does not imply ancestry.

export interface FamilyTaxonomy {
  family: {
    slug: string;
    name: string;
    dimension: string;
    dimensionLabel: string;
    dimensionExplanation: string | null;
    definition: string | null;
  };
  inclusion: {
    criteria: string | null;
    hasCriteria: boolean;
  };
  notAncestry: string;
  counts: { dishes: number };
  dishes: {
    slug: string;
    canonicalName: string;
    shortDescription: string | null;
  }[];
}

export function getFamilyTaxonomy(slug: string): Promise<FamilyTaxonomy> {
  return request<FamilyTaxonomy>(
    `/api/taxonomy/family/${encodeURIComponent(slug)}`,
  );
}

// ─── Admin endpoints (Phase 4 — Admin Dish Editor redo) ──────────────────
//
// These endpoints are gated by the API's `requireRole(request, 'admin')`
// (see apps/api/src/routes/admin-dishes.ts). The Astro middleware
// (apps/web/src/middleware.ts) also gates /admin/* at the page layer.
// On SSR, pass the request's cookie header through `init.headers` so the
// API can authenticate the caller.

export interface AdminLookupsResponse {
  categories: Array<{ id: string; name: string; slug: string; kind: string }>;
  preparationMethods: Array<{ id: string; name: string; slug: string }>;
  geoEntities: Array<{ id: string; name: string; country: string | null }>;
  ingredients: Array<{ id: string; canonicalName: string }>;
}

export function getAdminLookups(
  init?: RequestInit,
): Promise<AdminLookupsResponse> {
  return request<AdminLookupsResponse>("/api/admin/lookups", init);
}

// ─── Admin dashboard stats (GET /api/admin/stats) ─────────────────────────
// Aggregate counts for the control-center dashboard: dish status breakdown,
// taxonomy term counts, total media, and content-health gaps. One call.

export interface AdminStatsResponse {
  dishes: { total: number; published: number; draft: number; archived: number };
  taxonomy: {
    categories: number;
    families: number;
    lineages: number;
    regions: number;
    ingredients: number;
    tags: number;
  };
  media: { total: number };
  health: {
    missingDescription: number;
    missingPhoto: number;
    missingSources: number;
    missingOrigin: number;
  };
}

export function getAdminStats(init?: RequestInit): Promise<AdminStatsResponse> {
  return request<AdminStatsResponse>("/api/admin/stats", init);
}

// ─── Contributor dashboard (Slice 2 — read-only) ─────────────────────
// Endpoints that surface the caller's own contributions on /dashboard.
// Auth is `requireUser` server-side; the request body / query never
// accepts a userId — ownership is always derived from `request.user.id`.

export interface DashboardDraft {
  id: string;
  slug: string;
  canonicalName: string;
  shortDescription: string | null;
  status: "draft" | "published" | "archived";
  viewCount: number;
  editCount: number;
  updatedAt: string;
  createdAt: string;
}

export interface DashboardDraftsResponse {
  drafts: DashboardDraft[];
  limit: number;
  offset: number;
}

export function getDashboardDrafts(
  params: { limit?: number; offset?: number } = {},
  init?: RequestInit,
): Promise<DashboardDraftsResponse> {
  const search = new URLSearchParams();
  if (params.limit != null) search.set("limit", String(params.limit));
  if (params.offset != null) search.set("offset", String(params.offset));
  const qs = search.toString();
  return request<DashboardDraftsResponse>(
    `/api/dashboard/drafts${qs ? `?${qs}` : ""}`,
    init,
  );
}

export interface DashboardSubmission {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  comment: string | null;
  createdAt: string;
}

export interface DashboardSubmissionsResponse {
  submissions: DashboardSubmission[];
  limit: number;
  offset: number;
}

export function getDashboardSubmissions(
  params: { limit?: number; offset?: number } = {},
  init?: RequestInit,
): Promise<DashboardSubmissionsResponse> {
  const search = new URLSearchParams();
  if (params.limit != null) search.set("limit", String(params.limit));
  if (params.offset != null) search.set("offset", String(params.offset));
  const qs = search.toString();
  return request<DashboardSubmissionsResponse>(
    `/api/dashboard/submissions${qs ? `?${qs}` : ""}`,
    init,
  );
}

export interface AdminDishSummary {
  id: string;
  slug: string;
  canonicalName: string;
  shortDescription: string | null;
  status: "draft" | "published" | "archived";
  viewCount: number;
  updatedAt: string;
  originGeoId: string | null;
  originName: string | null;
}

export interface AdminDishListResponse {
  dishes: AdminDishSummary[];
  total: number;
}

export function listAdminDishes(
  params: { q?: string; status?: string; limit?: number; offset?: number } = {},
  init?: RequestInit,
): Promise<AdminDishListResponse> {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.status) search.set("status", params.status);
  if (params.limit) search.set("limit", String(params.limit));
  if (params.offset) search.set("offset", String(params.offset));
  const qs = search.toString();
  return request<AdminDishListResponse>(
    `/api/admin/dishes${qs ? `?${qs}` : ""}`,
    init,
  );
}

export interface AdminDishDetail {
  id: string;
  slug: string;
  canonicalName: string;
  shortDescription: string | null;
  longDescription: string | null;
  status: "draft" | "published" | "archived";
  originGeoId: string | null;
  originDateEarliest: number | null;
  originDateLatest: number | null;
  originPeriodLabel: string | null;
  viewCount: number;
  editCount: number;
  updatedAt: string;
  ingredients: Array<{
    ingredientId: string;
    ingredientName: string | null;
    quantity: string | null;
    unit: string | null;
    isOptional: boolean;
    preparationNote: string | null;
    position: number;
  }>;
  preparations: Array<{
    id: string;
    methodId: string;
    methodName: string | null;
    methodSlug: string | null;
    sequenceOrder: number;
  }>;
  categories: Array<{
    categoryId: string;
    categoryName: string | null;
    categorySlug: string | null;
  }>;
  relatedDishes: Array<{
    id: string;
    relationType: string;
    reason: string | null;
    strength: number;
    relatedDishId: string;
    relatedSlug: string | null;
    relatedName: string | null;
  }>;
}

export function getAdminDish(
  slug: string,
  init?: RequestInit,
): Promise<AdminDishDetail> {
  return request<AdminDishDetail>(
    `/api/admin/dishes/${encodeURIComponent(slug)}`,
    init,
  );
}

/** Publish a draft. Moderators and administrators only; the API records it. */
export function publishDish(
  slug: string,
  comment: string,
): Promise<{ dish: { id: string; slug: string; status: string } }> {
  return request(`/api/dishes/${encodeURIComponent(slug)}/publish`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ comment }),
    credentials: "include",
  });
}

// ─── Admin dish media (Phase 5 — admin editor expansion) ──────────────────
//
// Wraps the existing public media endpoints (POST /api/media/upload,
// POST /api/dishes/:slug/media, DELETE /api/dishes/:slug/media/:id)
// so the admin editor can manage photos without hand-rolling fetch calls.
//
// Auth: existing endpoints — POST /api/media/upload requires contributor+,
// POST/DELETE /api/dishes/:slug/media requires contributor+. The admin UI
// only shows these to admin-role users (gated by the Astro middleware).

export interface AdminDishMediaItem {
  id: string;
  mediaId: string;
  role: "cover" | "gallery";
  position: number;
  attachedAt: string;
  media: {
    id: string;
    storageKey: string;
    mimeType: string;
    byteSize: number;
    altText: string | null;
    credit: string | null;
    license: string | null;
    uploadedAt: string;
  };
  signedUrl?: string;
}

export interface AdminDishMediaResponse {
  media: AdminDishMediaItem[];
}

/**
 * List media attached to a dish. The public /api/dishes/:slug endpoint
 * already returns media[] (with positions + signed URLs already
 * pre-fetched by DishDetail). For the editor we use the same source.
 * The /api/dishes/:slug/media list endpoint doesn't exist — media is
 * returned as a sub-resource of the dish detail.
 */
export async function listAdminDishMedia(
  slug: string,
  init?: RequestInit,
): Promise<AdminDishMediaResponse> {
  // Fetch the public dish detail which includes media[]. Caller can then
  // call getMediaSignedUrl(mediaId) for each one to render the preview.
  // We don't bundle the signed URL fetch here because the dish detail
  // returns mediaIds + positions, not the full signed URL set.
  const result = await request<{ media: AdminDishMediaItem[] }>(
    `/api/dishes/${encodeURIComponent(slug)}`,
    init,
  );
  return { media: result.media };
}

/**
 * Upload a file via the existing /api/media/upload endpoint. Returns the
 * new media row (id, storageKey, mimeType, etc). Caller still needs to
 * attach the media to a dish via attachMediaToDish.
 */
export async function uploadMedia(
  file: File,
  meta?: { altText?: string; credit?: string; license?: string },
): Promise<AdminDishMediaItem["media"]> {
  const fd = new FormData();
  fd.append("file", file);
  if (meta?.altText) fd.append("altText", meta.altText);
  if (meta?.credit) fd.append("credit", meta.credit);
  if (meta?.license) fd.append("license", meta.license);
  const res = await fetch(`${API_BASE}/api/media/upload`, {
    method: "POST",
    credentials: "include",
    body: fd,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Upload failed (${res.status}): ${text || "unknown"}`);
  }
  const data = (await res.json()) as { media: AdminDishMediaItem["media"] };
  return data.media;
}

/**
 * Attach an existing media row to a dish. role='cover' sets it as the
 * hero image (replaces any existing cover atomically).
 */
export async function attachMediaToDish(
  slug: string,
  mediaId: string,
  role: "cover" | "gallery" = "gallery",
): Promise<AdminDishMediaItem> {
  return request<AdminDishMediaItem>(
    `/api/dishes/${encodeURIComponent(slug)}/media`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mediaId, role }),
      credentials: "include",
    },
  );
}

/**
 * Detach a media attachment from a dish. The media row itself is
 * preserved (can be re-attached or kept as an unattached asset).
 */
export async function detachMediaFromDish(
  slug: string,
  attachmentId: string,
): Promise<{ removed: boolean; attachmentId: string }> {
  return request<{ removed: boolean; attachmentId: string }>(
    `/api/dishes/${encodeURIComponent(slug)}/media/${encodeURIComponent(attachmentId)}`,
    { method: "DELETE", credentials: "include" },
  );
}

// ─── Admin dish sources (Phase 5 — admin editor expansion) ───────────────
//
// CRUD against the existing sources + citations tables via new
// /api/admin/dishes/:slug/sources endpoints. The admin endpoint also
// dedups sources by (title, url) — if a source with the same URL already
// exists, it's reused instead of duplicated.

export interface AdminDishSource {
  citationId: string;
  claimText: string | null;
  location: string | null;
  addedAt: string;
  source: {
    id: string;
    sourceType:
      | "book"
      | "article"
      | "web"
      | "video"
      | "audio"
      | "archive"
      | "personal_communication";
    title: string;
    authors: string[] | null;
    year: number | null;
    publisher: string | null;
    url: string | null;
    isbn: string | null;
    doi: string | null;
    citationText: string | null;
    language: string;
    reliability: "primary" | "secondary" | "tertiary" | "speculative" | null;
  };
}

export interface AdminDishSourcesResponse {
  sources: AdminDishSource[];
}

export interface CreateSourceInput {
  sourceType: AdminDishSource["source"]["sourceType"];
  title: string;
  authors?: string[];
  year?: number | null;
  publisher?: string | null;
  isbn?: string | null;
  doi?: string | null;
  url?: string | null;
  archiveName?: string | null;
  archiveCatalogId?: string | null;
  citationText?: string | null;
  language?: string;
  reliability?: "primary" | "secondary" | "tertiary" | "speculative" | null;
  claimText?: string | null;
  location?: string | null;
}

export async function listAdminDishSources(
  slug: string,
  init?: RequestInit,
): Promise<AdminDishSourcesResponse> {
  return request<AdminDishSourcesResponse>(
    `/api/admin/dishes/${encodeURIComponent(slug)}/sources`,
    init,
  );
}

export async function createAdminDishSource(
  slug: string,
  input: CreateSourceInput,
): Promise<{
  citation: {
    id: string;
    sourceId: string;
    claimText: string | null;
    location: string | null;
    addedAt: string;
  };
}> {
  return request<{
    citation: {
      id: string;
      sourceId: string;
      claimText: string | null;
      location: string | null;
      addedAt: string;
    };
  }>(`/api/admin/dishes/${encodeURIComponent(slug)}/sources`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
    credentials: "include",
  });
}

export async function updateAdminDishSource(
  slug: string,
  citationId: string,
  input: Partial<CreateSourceInput>,
): Promise<{ citationId: string; updated: boolean }> {
  return request<{ citationId: string; updated: boolean }>(
    `/api/admin/dishes/${encodeURIComponent(slug)}/sources/${encodeURIComponent(citationId)}`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      credentials: "include",
    },
  );
}

export async function deleteAdminDishSource(
  slug: string,
  citationId: string,
): Promise<{ removed: boolean; citationId: string }> {
  return request<{ removed: boolean; citationId: string }>(
    `/api/admin/dishes/${encodeURIComponent(slug)}/sources/${encodeURIComponent(citationId)}`,
    { method: "DELETE", credentials: "include" },
  );
}

// ─── Lineages (GET /api/lineages, GET /api/lineages/:slug) ──────────────

export interface ListLineagesParams {
  search?: string;
  origin?: string;
  technique?: string;
  historicalForce?: string;
  confidence?: string;
}

export function listLineages(
  params: ListLineagesParams = {},
): Promise<LineageListResponse> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.origin) qs.set("origin", params.origin);
  if (params.technique) qs.set("technique", params.technique);
  if (params.historicalForce) qs.set("historicalForce", params.historicalForce);
  if (params.confidence) qs.set("confidence", params.confidence);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return request<LineageListResponse>(`/api/lineages${suffix}`);
}

export function getLineage(slug: string): Promise<LineageDetailResponse> {
  return request<LineageDetailResponse>(
    `/api/lineages/${encodeURIComponent(slug)}`,
  );
}

// ─── Sources (GET /api/sources, GET /api/sources/:id) ─────────────────────
//
// WP-C4 (D21-5): the last leg of Journey 4. A claim names its source;
// the source page shows every other dish and place that source backs.

export function listSources(): Promise<SourceListResponse> {
  return request<SourceListResponse>("/api/sources");
}

export function getSource(id: string): Promise<SourceDetailResponse> {
  return request<SourceDetailResponse>(
    `/api/sources/${encodeURIComponent(id)}`,
  );
}

// ─── Global search ──────────────────────────────────────────────────────
// Powers the header <GlobalSearch> island. Mirrors apps/api/src/routes/search.ts
// response shape (SearchResponse, SearchGroup, SearchHit). Caching is done by
// the API (Cache-Control: public, max-age=60); the client doesn't need its own
// cache layer for the in-memory dedup that component already does.

/**
 * Why a result matched.
 *
 * The API says which field matched, so the UI can explain a result the
 * reader does not recognise: "matched because of its place" is an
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

export type SearchGroupType =
  "dish" | "family" | "lineage" | "ingredient" | "place";

export interface SearchGroup {
  type: SearchGroupType;
  total: number;
  results: SearchHit[];
}

export interface SearchResponse {
  query: string;
  took_ms: number;
  groups: SearchGroup[];
  /** Does a result FIT, or only look similar? Absent when unknown. */
  outcome?: "good" | "weak" | "none";
}

export interface GlobalSearchParams {
  q: string;
  type?: SearchGroupType;
  limit?: number;
}

export function globalSearch(
  params: GlobalSearchParams,
): Promise<SearchResponse> {
  const qs = new URLSearchParams();
  qs.set("q", params.q);
  if (params.type) qs.set("type", params.type);
  if (params.limit != null) qs.set("limit", String(params.limit));
  return request<SearchResponse>(`/api/search?${qs.toString()}`);
}

// ─── AI illustrations (Phase C) ───────────────────────────────────────────
//
// The admin illustration pipeline. Every one of these is an ADMIN route,
// so every one of them sends the session cookie.
//
// The brief is the editor's structured description of the preparation to
// illustrate. It is the SAME shape the API validates, and the API is the
// authority on it -- the editor never sends a prompt, only the brief, and
// the API builds the prompt itself. That is deliberate: the prompt is the
// editorial decision, and it is built in one place.

export interface IllustrationBrief {
  preparation: string;
  servingMoment: string;
  vessel: string;
  angle: string;
  visibleComponents: string[];
  exclusions: string[];
  scopeCaption: string;
  aspectRatio: "1:1" | "4:3" | "3:4" | "16:9";
}

export interface AdminIllustrationJob {
  id: string;
  dishId: string;
  preparationKey: string;
  briefRevisionHash: string;
  brief: unknown;
  status:
    | "pending"
    | "generating"
    | "succeeded"
    | "failed"
    | "rejected"
    | "superseded";
  provider: string;
  model: string;
  prompt: string;
  promptRevision: string;
  aspectRatio: string;
  assetMediaId: string | null;
  approvedMediaId: string | null;
  previewUrl?: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  attemptCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApprovedIllustration {
  mediaId: string;
  storageKey: string;
  variants: Record<string, string>;
  width: number | null;
  height: number | null;
  altText: string | null;
  scopeCaption: string | null;
  /**
   * HOW THE PICTURE WAS MADE.
   *
   * It is named `assetProvenance` and NOT `provenance`, and that is not
   * a style choice: `dishPublicContract.test.ts` forbids the bare word
   * `provenance` anywhere in this file, because the ATLAS association's
   * internal `provenance` must never reach the public client. The
   * guard is name-based and cannot tell the two meanings apart, so the
   * two things must not share a name.
   */
  assetProvenance: unknown;
  isAiIllustration: boolean;
}

export interface AdminIllustrationsResponse {
  jobs: AdminIllustrationJob[];
  approved: ApprovedIllustration | null;
  generationEnabled: boolean;
  autoAnnotateEnabled?: boolean;
}

export interface EditorAnnotation {
  id: string;
  number: number;
  xPct: string;
  yPct: string;
  label: string | null;
  labelZh: string | null;
  whatItDoes: string | null;
  componentRef: string;
  citationId: string | null;
  assetVersion: string | null;
  reviewState: "approved" | "needs_review" | null;
}

/** The illustration panel for a dish: the job stream and the approved asset. */
export async function getAdminIllustrations(
  slug: string,
): Promise<AdminIllustrationsResponse> {
  return request<AdminIllustrationsResponse>(
    `/api/admin/dishes/${encodeURIComponent(slug)}/illustrations`,
    { credentials: "include" },
  );
}

/**
 * Generate an illustration for a brief.
 *
 * It is IDEMPOTENT: a brief that has already been generated returns the
 * existing job and makes NO provider call. The response says which
 * happened, so the editor can tell the editor "this was already
 * generated" rather than silently doing nothing.
 */
export async function generateAdminIllustration(
  slug: string,
  preparationKey: string,
  brief: IllustrationBrief,
): Promise<{
  job: AdminIllustrationJob;
  deduplicated: boolean;
  generated: boolean;
}> {
  return request<{
    job: AdminIllustrationJob;
    deduplicated: boolean;
    generated: boolean;
  }>(`/api/admin/dishes/${encodeURIComponent(slug)}/illustrations/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ preparationKey, brief }),
    credentials: "include",
  });
}

/**
 * UPLOAD A FINISHED PLATE.
 *
 * A flagship Archival Monograph plate is drawn OUTSIDE MiniMax, so it
 * arrives at the admin as a finished file. This sends it into the SAME
 * pipeline a generated plate goes through -- the same job ledger, the
 * same review list, the same Approve/Reject gate.
 *
 * IT IS IDEMPOTENT, like the generate call: the same bytes for the
 * same (dish, preparation) return the existing job and store nothing
 * again. The response says which happened.
 *
 * TWO THINGS THIS FUNCTION MUST NOT DO, and both are easy to get
 * wrong:
 *
 *   1. IT MUST NOT SET `content-type`. A FormData body carries its own
 *      multipart boundary in the header, and a hand-written
 *      `content-type: multipart/form-data` with NO boundary makes the
 *      server see a body it cannot parse. The browser sets the header,
 *      with the boundary, and the ONLY reason to set it by hand is to
 *      break it.
 *
 *   2. IT MUST NOT USE THE `request()` HELPER. That helper always
 *      sends `method: "GET"` by default and is for JSON. This is a
 *      multipart POST, so it goes straight to `fetchWithRetry`.
 */
export async function uploadAdminIllustration(
  slug: string,
  formData: FormData,
): Promise<{
  job: AdminIllustrationJob;
  deduplicated: boolean;
  uploaded: boolean;
}> {
  //
  // THE CALL ITSELF LIVES IN `adminIllustrationUpload.ts`, and that
  // split is deliberate: this module reads `import.meta.env`, which
  // does not exist under plain Node, so a module that imported it
  // could never be tested by the web suite. The upload is the one
  // part of the client where the two subtle mistakes live -- setting
  // the content-type by hand, and retrying a streamed body -- so it
  // has to be the part that IS tested.
  try {
    const result = await postFinishedPlate(API_BASE, slug, formData);
    return {
      job: result.job as AdminIllustrationJob,
      deduplicated: result.deduplicated,
      uploaded: result.uploaded,
    };
  } catch (err) {
    if (err instanceof UploadApiError) {
      throw new ApiError(err.status, err.body, err.message);
    }
    throw err;
  }
}

/**
 * Approve a generated illustration.
 *
 * The scope caption is REQUIRED here, because an approved AI illustration
 * without one is a picture the reader cannot judge.
 */
export async function approveAdminIllustration(
  slug: string,
  jobId: string,
  scopeCaption: string,
  altText: string,
): Promise<{
  approved: boolean;
  jobId: string;
  mediaId: string;
  invalidatedPartCount: number;
}> {
  return request<{
    approved: boolean;
    jobId: string;
    mediaId: string;
    invalidatedPartCount: number;
  }>(
    `/api/admin/dishes/${encodeURIComponent(slug)}/illustrations/${encodeURIComponent(jobId)}/approve`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scopeCaption, altText }),
      credentials: "include",
    },
  );
}

/** Reject a generated illustration. */
export async function rejectAdminIllustration(
  slug: string,
  jobId: string,
  reason?: string,
): Promise<{ rejected: boolean; jobId: string }> {
  return request<{ rejected: boolean; jobId: string }>(
    `/api/admin/dishes/${encodeURIComponent(slug)}/illustrations/${encodeURIComponent(jobId)}/reject`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason: reason ?? null }),
      credentials: "include",
    },
  );
}

/** Restore the previous approved illustration. */
export async function rollbackAdminIllustration(slug: string): Promise<{
  rolledBack: boolean;
  mediaId: string | null;
  jobId: string | null;
}> {
  return request<{
    rolledBack: boolean;
    mediaId: string | null;
    jobId: string | null;
  }>(`/api/admin/dishes/${encodeURIComponent(slug)}/illustrations/rollback`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
    credentials: "include",
  });
}

/** Update the caption and alt text of an already-approved illustration. */
export async function updateAdminIllustrationText(
  slug: string,
  mediaId: string,
  scopeCaption: string,
  altText: string,
): Promise<{
  updated: boolean;
  mediaId: string;
  scopeCaption: string;
  altText: string;
}> {
  return request<{
    updated: boolean;
    mediaId: string;
    scopeCaption: string;
    altText: string;
  }>(
    `/api/admin/dishes/${encodeURIComponent(slug)}/illustrations/${encodeURIComponent(mediaId)}`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scopeCaption, altText }),
      credentials: "include",
    },
  );
}

/** The annotations on an image, with their review state. */
export async function getAdminIllustrationAnnotations(
  slug: string,
  mediaId: string,
): Promise<{ annotations: EditorAnnotation[] }> {
  return request<{ annotations: EditorAnnotation[] }>(
    `/api/admin/dishes/${encodeURIComponent(slug)}/illustrations/${encodeURIComponent(mediaId)}/annotations`,
    { credentials: "include" },
  );
}

/** Save the annotations on an image. */
export async function saveAdminIllustrationAnnotations(
  slug: string,
  mediaId: string,
  annotations: Array<{
    number: number;
    xPct: number;
    yPct: number;
    label: string | null;
    labelZh: string | null;
    whatItDoes: string | null;
    componentRef: string;
    citationId: string | null;
  }>,
): Promise<{ saved: number; parts: Array<{ id: string; number: number }> }> {
  return request<{
    saved: number;
    parts: Array<{ id: string; number: number }>;
  }>(
    `/api/admin/dishes/${encodeURIComponent(slug)}/illustrations/${encodeURIComponent(mediaId)}/annotations`,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ annotations }),
      credentials: "include",
    },
  );
}

/** Auto-place draft markers on an approved plate via Vision AI. */
export async function autoAnnotateAdminIllustration(
  slug: string,
  mediaId: string,
): Promise<{
  annotations: Array<{
    number: number;
    xPct: number;
    yPct: number;
    label: string | null;
    labelZh: string | null;
    whatItDoes: string | null;
    componentRef: string;
    citationId: string | null;
  }>;
  provider: string;
  model: string;
}> {
  return request<{
    annotations: Array<{
      number: number;
      xPct: number;
      yPct: number;
      label: string | null;
      labelZh: string | null;
      whatItDoes: string | null;
      componentRef: string;
      citationId: string | null;
    }>;
    provider: string;
    model: string;
  }>(
    `/api/admin/dishes/${encodeURIComponent(slug)}/illustrations/${encodeURIComponent(mediaId)}/auto-annotate`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
      credentials: "include",
    },
  );
}
