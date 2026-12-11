/**
 * The OpenStreetMap side of the nearby lookup: one Overpass query that
 * finds eating places near a point whose NAME contains one of a dish's
 * names, or whose CUISINE tag is one of the dish's cuisine values.
 *
 * Overpass is a shared public service with a usage policy. The lookup
 * respects it by asking once per (dish, ~1 km cell, radius, names) and
 * caching the answer, by setting a timeout on both sides, and by
 * identifying itself with a User-Agent.
 */

import { haversineMeters, type LatLng } from "./geo.js";
import {
  cuisinePattern,
  EATING_AMENITIES,
  patternToRegExp,
  splitCuisineTag,
} from "./terms.js";

export const DEFAULT_OVERPASS_URL = "https://overpass-api.de/api/interpreter";

/** What a place matched on, stated so the reader can see it. */
export type MatchedOn =
  | { kind: "name"; value: string }
  | { kind: "cuisine"; value: string };

export type MatchTier = "exact_match" | "cuisine_match";

export interface NearbyVenue {
  /** "osm:node/123" — stable across requests. */
  id: string;
  name: string;
  lat: number;
  lng: number;
  /** Distance from the point the server searched around, in metres. */
  distanceMeters: number;
  tier: MatchTier;
  matchedOn: MatchedOn;
  /** Street and number, or the neighbourhood, when OSM has them. */
  address: string | null;
  /** The raw OSM cuisine values, for the reader. */
  cuisine: string[];
  /** The place on openstreetmap.org. */
  osmUrl: string;
}

export interface VenueQuery {
  center: LatLng;
  radiusMeters: number;
  /** Pattern for the place's name; see `namesPattern`. */
  namePattern: string | null;
  exactCuisines: readonly string[];
  regionalCuisines: readonly string[];
}

/**
 * The box around a circle, as Overpass's (south, west, north, east).
 * Longitude degrees shrink towards the poles, so the box is wider in
 * degrees there; it is clamped so it never wraps past a pole.
 */
export function boundingBox(
  center: LatLng,
  radiusMeters: number,
): [number, number, number, number] {
  const dLat = radiusMeters / 111_320;
  const cos = Math.max(0.01, Math.cos((center.lat * Math.PI) / 180));
  const dLng = Math.min(180, radiusMeters / (111_320 * cos));
  const r = (v: number) => Math.round(v * 1e5) / 1e5;
  return [
    r(Math.max(-90, center.lat - dLat)),
    r(center.lng - dLng),
    r(Math.min(90, center.lat + dLat)),
    r(center.lng + dLng),
  ];
}

/**
 * The Overpass QL for one lookup, or null when there is nothing to ask.
 *
 * WHY IT IS SHAPED THIS WAY
 * -------------------------
 * The first version filtered `["amenity"~"^(restaurant|…)$"]` around a
 * point. Measured live, that took 30–45 s: a regular expression on the
 * VALUE of `amenity` cannot use Overpass's tag index, so the server
 * scans far more than the circle. This version:
 *
 *   - sets a global `[bbox:…]`, so every statement starts from the
 *     spatial index;
 *   - asks for each amenity by its EXACT value (`[amenity=restaurant]`),
 *     which the tag index answers directly;
 *   - applies the name and cuisine patterns only as filters on that
 *     already-small set.
 *
 * The box is the circle's bounding box; `parseVenues` then drops what
 * lies in the corners, outside the circle.
 */
export function buildOverpassQuery(
  query: VenueQuery,
  timeoutSeconds = 20,
): string | null {
  const [south, west, north, east] = boundingBox(
    query.center,
    query.radiusMeters,
  );
  const cuisine = cuisinePattern([
    ...query.exactCuisines,
    ...query.regionalCuisines,
  ]);

  const statements: string[] = [];
  for (const amenity of EATING_AMENITIES) {
    if (query.namePattern) {
      statements.push(
        `nw[amenity=${amenity}]["name"~"${query.namePattern}",i];`,
      );
    }
    if (cuisine) {
      // Cuisine values are lower-case by OSM convention; no `,i` needed.
      statements.push(`nw[amenity=${amenity}]["cuisine"~"${cuisine}"];`);
    }
  }
  if (statements.length === 0) return null;

  return [
    `[out:json][timeout:${timeoutSeconds}][bbox:${south},${west},${north},${east}];`,
    `(${statements.join("")});`,
    "out center tags 150;",
  ].join("");
}

export interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export class UpstreamError extends Error {
  constructor(
    message: string,
    public readonly reason: "timeout" | "http" | "network" | "parse",
  ) {
    super(message);
    this.name = "UpstreamError";
  }
}

export interface FetchOptions {
  endpoint?: string;
  userAgent: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** Run an Overpass query and return its raw elements. */
export async function fetchOverpass(
  ql: string,
  options: FetchOptions,
): Promise<OverpassElement[]> {
  const doFetch = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? 22_000,
  );
  let res: Response;
  try {
    res = await doFetch(options.endpoint ?? DEFAULT_OVERPASS_URL, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "user-agent": options.userAgent,
        accept: "application/json",
      },
      body: new URLSearchParams({ data: ql }).toString(),
      signal: controller.signal,
    });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new UpstreamError("Overpass did not answer in time", "timeout");
    }
    throw new UpstreamError(`Overpass unreachable: ${String(err)}`, "network");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    throw new UpstreamError(`Overpass answered ${res.status}`, "http");
  }
  try {
    const body = (await res.json()) as { elements?: OverpassElement[] };
    return Array.isArray(body.elements) ? body.elements : [];
  } catch {
    throw new UpstreamError(
      "Overpass answered with something not JSON",
      "parse",
    );
  }
}

/**
 * How long a server that failed is skipped before it is tried first
 * again. It is still tried last in the meantime, so a lookup never
 * fails only because every server was once slow.
 */
export const ENDPOINT_COOLDOWN_MS = 5 * 60 * 1000;

const downUntil = new Map<string, number>();

/** For tests: forget which servers failed. */
export function resetOverpassHealth(): void {
  downUntil.clear();
}

/** The servers in the order to try them: healthy ones first, in list order. */
export function endpointOrder(
  endpoints: readonly string[],
  now = Date.now(),
): string[] {
  const healthy = endpoints.filter((e) => (downUntil.get(e) ?? 0) <= now);
  const cooling = endpoints.filter((e) => (downUntil.get(e) ?? 0) > now);
  return [...healthy, ...cooling];
}

/**
 * Ask several Overpass servers in turn.
 *
 * The public servers are shared and sometimes slow or unreachable from
 * a given network, and one of them failing should not break the
 * feature. Each server gets `perEndpointTimeoutMs`; the whole lookup
 * stops at `budgetMs`, so a reader waits at most that long. A server
 * that fails is moved to the back of the line for
 * {@link ENDPOINT_COOLDOWN_MS}.
 */
export async function fetchOverpassWithFallback(
  ql: string,
  options: Omit<FetchOptions, "endpoint" | "timeoutMs"> & {
    endpoints: readonly string[];
    perEndpointTimeoutMs?: number;
    budgetMs?: number;
    now?: () => number;
  },
): Promise<OverpassElement[]> {
  const now = options.now ?? Date.now;
  const perEndpoint = options.perEndpointTimeoutMs ?? 22_000;
  const deadline = now() + (options.budgetMs ?? 25_000);
  let lastError: UpstreamError = new UpstreamError(
    "No Overpass server configured",
    "network",
  );
  let sawTimeout = false;

  for (const endpoint of endpointOrder(options.endpoints, now())) {
    const remaining = deadline - now();
    if (remaining < 1_000) break;
    try {
      const elements = await fetchOverpass(ql, {
        ...options,
        endpoint,
        timeoutMs: Math.min(perEndpoint, remaining),
      });
      downUntil.delete(endpoint);
      return elements;
    } catch (err) {
      lastError =
        err instanceof UpstreamError
          ? err
          : new UpstreamError(String(err), "network");
      if (lastError.reason === "timeout") sawTimeout = true;
      downUntil.set(endpoint, now() + ENDPOINT_COOLDOWN_MS);
    }
  }
  if (sawTimeout && lastError.reason !== "timeout") {
    throw new UpstreamError("No Overpass server answered in time", "timeout");
  }
  throw lastError;
}

function addressOf(tags: Record<string, string>): string | null {
  const street = tags["addr:street"];
  const number = tags["addr:housenumber"];
  const place =
    tags["addr:suburb"] ?? tags["addr:neighbourhood"] ?? tags["addr:city"];
  if (street) return number ? `${street} ${number}` : street;
  return place ?? null;
}

/**
 * A place, as either source describes it: an Overpass element, or a row
 * of the local data file (lib/nearby/localData.ts).
 */
export interface Candidate {
  kind: "node" | "way" | "relation";
  id: number;
  lat: number;
  lng: number;
  name: string;
  /** Other names the place goes by: `name:en`, `alt_name`, `brand`, … */
  otherNames: readonly string[];
  cuisine: readonly string[];
  address: string | null;
}

/** Overpass elements as candidates; unnamed or unplaced ones are dropped. */
export function elementsToCandidates(
  elements: readonly OverpassElement[],
): Candidate[] {
  const out: Candidate[] = [];
  for (const el of elements) {
    const tags = el.tags ?? {};
    const name = tags.name?.trim();
    if (!name) continue;
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (lat === undefined || lng === undefined) continue;
    out.push({
      kind: el.type,
      id: el.id,
      lat,
      lng,
      name,
      otherNames: [],
      cuisine: splitCuisineTag(tags.cuisine),
      address: addressOf(tags),
    });
  }
  return out;
}

/**
 * Turn candidates into venues: classify each one, drop the ones that do
 * not actually match (a source's own filter and ours could disagree on
 * an edge case, and ours is the one the reader sees), measure the
 * distance, drop what is outside the radius, and de-duplicate a place
 * mapped twice (as a node and as a building) by name and proximity.
 *
 * A name match is looked for in the place's own name first, then in its
 * other names ("Lao Ma Tou Chongqing Hot Pot" as the `name:en` of
 * "老码头重庆火锅"). The reader always sees the place's own name.
 */
export function classifyCandidates(
  candidates: readonly Candidate[],
  query: VenueQuery,
): NearbyVenue[] {
  const nameRe = query.namePattern ? patternToRegExp(query.namePattern) : null;
  const exact = new Set(query.exactCuisines);
  const regional = new Set(query.regionalCuisines);
  const out: NearbyVenue[] = [];

  for (const c of candidates) {
    let nameHit: RegExpMatchArray | null = null;
    if (nameRe) {
      nameHit = c.name.match(nameRe);
      for (const other of c.otherNames) {
        if (nameHit) break;
        nameHit = other.match(nameRe);
      }
    }
    const exactCuisine = c.cuisine.find((v) => exact.has(v));
    const regionalCuisine = c.cuisine.find((v) => regional.has(v));

    let tier: MatchTier;
    let matchedOn: MatchedOn;
    if (nameHit) {
      tier = "exact_match";
      matchedOn = { kind: "name", value: nameHit[0] };
    } else if (exactCuisine) {
      tier = "exact_match";
      matchedOn = { kind: "cuisine", value: exactCuisine };
    } else if (regionalCuisine) {
      tier = "cuisine_match";
      matchedOn = { kind: "cuisine", value: regionalCuisine };
    } else {
      continue;
    }

    const distanceMeters = haversineMeters(query.center, c);
    if (distanceMeters > query.radiusMeters) continue;

    out.push({
      id: `osm:${c.kind}/${c.id}`,
      name: c.name,
      lat: c.lat,
      lng: c.lng,
      distanceMeters: Math.round(distanceMeters),
      tier,
      matchedOn,
      address: c.address,
      cuisine: [...c.cuisine],
      osmUrl: `https://www.openstreetmap.org/${c.kind}/${c.id}`,
    });
  }

  out.sort((a, b) => a.distanceMeters - b.distanceMeters);

  // A place mapped twice (a node and a building) under one name. Only
  // venues with the SAME name can be duplicates, so group by name first:
  // comparing every venue with every kept one took seconds where a
  // regional cuisine matches thousands of places (ramen → japanese in
  // Tokyo). Same result, in the same order.
  const kept: NearbyVenue[] = [];
  const keptByName = new Map<string, NearbyVenue[]>();
  for (const venue of out) {
    const name = venue.name.toLocaleLowerCase("und");
    const sameName = keptByName.get(name);
    if (sameName?.some((k) => haversineMeters(k, venue) < 60)) continue;
    kept.push(venue);
    if (sameName) sameName.push(venue);
    else keptByName.set(name, [venue]);
  }
  return kept;
}

/** Overpass elements straight to venues. */
export function parseVenues(
  elements: readonly OverpassElement[],
  query: VenueQuery,
): NearbyVenue[] {
  return classifyCandidates(elementsToCandidates(elements), query);
}
