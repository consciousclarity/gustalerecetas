/**
 * GET /api/dishes/:slug/nearby — "Find it near you".
 *
 * Places near a point where a reader may find a dish, from
 * OpenStreetMap: places whose NAME carries one of the dish's names,
 * and places whose CUISINE tag is the dish or its family. See
 * `lib/nearby/terms.ts` for what each kind of match does and does not
 * claim.
 *
 * Query:
 *   lat, lng   a point (rounded to ~1 km here, whatever the client sent)
 *   q          a typed place, geocoded when lat/lng are absent
 *   terms      comma-separated names to search for. Only the dish's own
 *              names are accepted; anything else is ignored, so the
 *              route cannot be used as a general-purpose map search.
 *   radius     metres, 500–15000, default 5000. When fewer than three
 *              places turn up, the lookup widens once to 15 km.
 *
 * PRIVACY
 * -------
 * The route's own request log is off (`logLevel: "warn"`), because
 * Fastify's default request line carries the full URL, and with it the
 * point and the typed place. Coordinates are rounded on arrival (see
 * `lib/nearby/geo.ts`). Nothing about a lookup is stored except the
 * in-memory cache of answers, keyed by the rounded point.
 */

import { db, dishes, dishNames } from "@gustale/db";
import { and, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { env } from "../env.js";
import { TtlCache, WindowLimiter } from "../lib/nearby/cache.js";
import {
  isValidPoint,
  type LatLng,
  ROUNDING_SLACK_M,
  roundPoint,
} from "../lib/nearby/geo.js";
import { LocalPlaces } from "../lib/nearby/localData.js";
import { type GeocodeResult, geocode } from "../lib/nearby/nominatim.js";
import {
  buildOverpassQuery,
  classifyCandidates,
  fetchOverpassWithFallback,
  type NearbyVenue,
  parseVenues,
  resetOverpassHealth,
  UpstreamError,
} from "../lib/nearby/overpass.js";
import {
  cuisinesForDish,
  isSearchableLabel,
  labelKey,
  type NearbyTerm,
  namesPattern,
  normalizeLabel,
} from "../lib/nearby/terms.js";

// Overpass's cost grows with the area searched, so the first look is a
// 5 km circle and the widened one 15 km (nine times the area).
export const DEFAULT_RADIUS_M = 5_000;
export const MAX_RADIUS_M = 15_000;
/** The longest a reader waits for the whole lookup, widening included. */
export const REQUEST_BUDGET_MS = 30_000;
/** Widening is skipped when less than this is left of the budget. */
export const WIDEN_MIN_REMAINING_MS = 12_000;
/** Fewer than this many places and the lookup widens to {@link MAX_RADIUS_M}. */
export const WIDEN_BELOW = 3;
/** The most places one answer carries; the page shows the closest eight. */
export const MAX_VENUES = 20;
/** The most names one dish offers as search terms. */
export const MAX_TERMS = 8;

const querySchema = z
  .object({
    lat: z.coerce.number().optional(),
    lng: z.coerce.number().optional(),
    q: z.string().trim().min(2).max(120).optional(),
    terms: z.string().max(600).optional(),
    radius: z.coerce.number().int().min(500).max(MAX_RADIUS_M).optional(),
  })
  .refine(
    (v) =>
      (v.lat !== undefined &&
        v.lng !== undefined &&
        isValidPoint(v.lat, v.lng)) ||
      v.q !== undefined,
    { message: "Give a point (lat and lng) or a place (q)." },
  );

const paramsSchema = z.object({ slug: z.string().min(1).max(200) });

/** The shape of a successful answer. */
export interface NearbyResponse {
  center: LatLng & { label: string | null; source: "point" | "place" };
  radiusMeters: number;
  widened: boolean;
  terms: NearbyTerm[];
  activeTerms: string[];
  venues: NearbyVenue[];
  attribution: string;
  /** Where the places came from: the local copy, Overpass, or the cache. */
  source: "local" | "overpass" | "cache";
}

// Answers are cached for an hour: restaurants open and close, but not
// by the minute, and a second reader in the same square kilometre
// should not cost OpenStreetMap a second query.
const venueCache = new TtlCache<NearbyVenue[]>(2000, 60 * 60 * 1000);
// A place's coordinates do not move. "Not found" is cached too, for
// less long, in case it was a typo the geocoder later learns.
const geocodeCache = new TtlCache<GeocodeResult | null>(
  2000,
  7 * 24 * 3600 * 1000,
);
// Twenty upstream lookups per address per ten minutes. A reader trying
// a few places and toggling a few names stays well inside it.
const newLimiter = () => new WindowLimiter(20, 10 * 60 * 1000);
let limiter = newLimiter();

/** The Overpass servers to ask, in order. */
function overpassEndpoints(): string[] {
  const list = env.NEARBY_OVERPASS_URLS;
  const first = env.NEARBY_OVERPASS_URL;
  return first ? [first, ...list.filter((u) => u !== first)] : list;
}

let local: LocalPlaces | null = null;
/** The local copy of OSM's eating places, created on first use. */
function localPlaces(): LocalPlaces {
  if (!local) local = new LocalPlaces(env.NEARBY_DATA_DIR);
  return local;
}

/** For tests: forget cached answers and limits. */
export function resetNearbyState(): void {
  venueCache.clear();
  geocodeCache.clear();
  limiter = newLimiter();
  resetOverpassHealth();
  local = null;
}

/**
 * The names a reader may search a dish by: the primary name first,
 * then its own-script names, then the rest, de-duplicated by spelling,
 * keeping only names specific enough to search a map for.
 */
export function selectTerms(
  canonicalName: string,
  rows: readonly { name: string; script: string | null; isPrimary: boolean }[],
): NearbyTerm[] {
  const seen = new Set<string>();
  const out: NearbyTerm[] = [];
  const push = (label: string, kind: NearbyTerm["kind"]) => {
    const clean = normalizeLabel(label);
    const key = labelKey(clean);
    if (!clean || seen.has(key) || !isSearchableLabel(clean)) return;
    seen.add(key);
    out.push({ label: clean, kind });
  };
  push(canonicalName, "primary");
  const ordered = [...rows].sort((a, b) => {
    const rank = (r: (typeof rows)[number]) =>
      r.isPrimary ? 0 : r.script && r.script.toLowerCase() !== "latn" ? 1 : 2;
    return rank(a) - rank(b);
  });
  for (const row of ordered) push(row.name, "alias");
  return out.slice(0, MAX_TERMS);
}

/** The requested names that are the dish's own; all of them when none are. */
export function pickActiveTerms(
  offered: readonly NearbyTerm[],
  requested: string | undefined,
): string[] {
  const byKey = new Map(offered.map((t) => [labelKey(t.label), t.label]));
  const picked = (requested ?? "")
    .split(",")
    .map((t) => byKey.get(labelKey(t)))
    .filter((t): t is string => t !== undefined);
  const unique = [...new Set(picked)];
  return unique.length > 0 ? unique : offered.map((t) => t.label);
}

export function registerDishNearbyRoute(app: FastifyInstance): void {
  app.get(
    "/api/dishes/:slug/nearby",
    { logLevel: "warn" },
    async (request, reply) => {
      const params = paramsSchema.safeParse(request.params);
      const parsed = querySchema.safeParse(request.query);
      if (!params.success || !parsed.success) {
        return reply.code(400).send({
          error: "validation_error",
          message: "Give a point (lat and lng) or a place (q).",
          code: 400,
          traceId: request.id,
        });
      }
      const { slug } = params.data;
      const query = parsed.data;

      const [dish] = await db
        .select({ id: dishes.id, canonicalName: dishes.canonicalName })
        .from(dishes)
        .where(and(eq(dishes.slug, slug), eq(dishes.status, "published")))
        .limit(1);
      if (!dish) {
        return reply.code(404).send({
          error: "not_found",
          message: "No published dish with that slug.",
          code: 404,
          traceId: request.id,
        });
      }

      const nameRows = await db
        .select({
          name: dishNames.name,
          script: dishNames.script,
          isPrimary: dishNames.isPrimary,
        })
        .from(dishNames)
        .where(eq(dishNames.dishId, dish.id));

      const terms = selectTerms(dish.canonicalName, nameRows);
      const activeTerms = pickActiveTerms(terms, query.terms);
      const { exact, cuisine } = cuisinesForDish(
        slug,
        terms.map((t) => t.label),
      );
      const namePattern = namesPattern(activeTerms);

      reply.header("cache-control", "private, max-age=300");
      const upstream = {
        userAgent: env.NEARBY_USER_AGENT,
      };

      // --- Where to search around -------------------------------------
      let center: NearbyResponse["center"];
      if (
        query.lat !== undefined &&
        query.lng !== undefined &&
        isValidPoint(query.lat, query.lng)
      ) {
        center = {
          ...roundPoint({ lat: query.lat, lng: query.lng }),
          label: null,
          source: "point",
        };
      } else {
        const place = normalizeLabel(query.q ?? "");
        const key = labelKey(place);
        let found: GeocodeResult | null | undefined = geocodeCache.get(key);
        if (found === undefined) {
          const turn = limiter.take(request.ip);
          if (!turn.ok)
            return tooMany(reply, request.id, turn.retryAfterSeconds);
          try {
            found = await geocode(place, {
              ...upstream,
              endpoint: env.NEARBY_NOMINATIM_URL,
              language: request.headers["accept-language"]?.split(",")[0],
            });
          } catch (err) {
            return upstreamFailed(reply, request.id, err);
          }
          geocodeCache.set(key, found, found ? undefined : 24 * 3600 * 1000);
        }
        if (!found) {
          return reply.code(404).send({
            error: "place_not_found",
            message: "That place could not be found on the map.",
            code: 404,
            traceId: request.id,
          });
        }
        center = { ...roundPoint(found), label: found.label, source: "place" };
      }

      // --- What is there ------------------------------------------------
      const venueQueryFor = (radiusMeters: number) => ({
        center: { lat: center.lat, lng: center.lng },
        // Searched a little wider than asked, so a place just inside the
        // reader's radius is not lost to the rounding of their position.
        radiusMeters: radiusMeters + ROUNDING_SLACK_M,
        namePattern,
        exactCuisines: exact,
        regionalCuisines: cuisine,
      });
      const cacheKeyFor = (radiusMeters: number) =>
        [
          slug,
          center.lat.toFixed(2),
          center.lng.toFixed(2),
          radiusMeters,
          [...activeTerms].map(labelKey).sort().join("|"),
        ].join("~");

      // A cached answer is free; only a lookup that reaches OpenStreetMap
      // counts against the reader's limit.
      const lookup = async (
        radiusMeters: number,
        budgetMs: number,
      ): Promise<NearbyVenue[] | { retryAfterSeconds: number }> => {
        const key = cacheKeyFor(radiusMeters);
        const cached = venueCache.get(key);
        if (cached) return cached;
        const venueQuery = venueQueryFor(radiusMeters);

        // The local copy first: milliseconds, no upstream, no limit.
        const local = await localPlaces().candidatesNear(
          venueQuery.center,
          venueQuery.radiusMeters,
        );
        if (local) {
          source = "local";
          const found = classifyCandidates(local, venueQuery);
          venueCache.set(key, found);
          return found;
        }

        source = "overpass";
        const ql = buildOverpassQuery(venueQuery);
        if (!ql) return [];
        const turn = limiter.take(request.ip);
        if (!turn.ok) return { retryAfterSeconds: turn.retryAfterSeconds };
        const elements = await fetchOverpassWithFallback(ql, {
          ...upstream,
          endpoints: overpassEndpoints(),
          budgetMs,
        });
        const found = parseVenues(elements, venueQuery);
        venueCache.set(key, found);
        return found;
      };

      const radius = query.radius ?? DEFAULT_RADIUS_M;
      const startedAt = Date.now();
      let source: "local" | "overpass" | "cache" = "cache";
      let venues: NearbyVenue[];
      let widened = false;
      let usedRadius = radius;
      try {
        const first = await lookup(radius, REQUEST_BUDGET_MS - 5_000);
        if (!Array.isArray(first)) {
          return tooMany(reply, request.id, first.retryAfterSeconds);
        }
        venues = first;
      } catch (err) {
        return upstreamFailed(reply, request.id, err);
      }

      // Widening is a second chance, not a requirement. It is skipped
      // when the first lookup used most of the budget, and if it fails
      // or is over the limit, the reader still gets the first answer.
      const remaining = REQUEST_BUDGET_MS - (Date.now() - startedAt);
      if (
        venues.length < WIDEN_BELOW &&
        radius < MAX_RADIUS_M &&
        remaining >= WIDEN_MIN_REMAINING_MS
      ) {
        try {
          const second = await lookup(MAX_RADIUS_M, remaining);
          if (Array.isArray(second)) {
            venues = second;
            widened = true;
            usedRadius = MAX_RADIUS_M;
          }
        } catch {
          // Keep the first answer.
        }
      }

      const body: NearbyResponse = {
        center,
        radiusMeters: usedRadius,
        widened,
        terms,
        activeTerms,
        venues: venues.slice(0, MAX_VENUES),
        attribution: "Places © OpenStreetMap contributors (ODbL)",
        source,
      };
      return reply.send(body);
    },
  );
}

function tooMany(
  reply: FastifyReply,
  traceId: string,
  retryAfterSeconds: number,
) {
  return reply.code(429).header("retry-after", String(retryAfterSeconds)).send({
    error: "rate_limited",
    message: "Too many lookups from here. Try again in a few minutes.",
    code: 429,
    traceId,
  });
}

function upstreamFailed(reply: FastifyReply, traceId: string, err: unknown) {
  const timeout = err instanceof UpstreamError && err.reason === "timeout";
  reply.log.warn(
    { reason: err instanceof UpstreamError ? err.reason : "unknown" },
    "nearby lookup: upstream failed",
  );
  return reply.code(timeout ? 504 : 502).send({
    error: timeout ? "upstream_timeout" : "upstream_unavailable",
    message: "The map's place service did not answer. Try again shortly.",
    code: timeout ? 504 : 502,
    traceId,
  });
}
