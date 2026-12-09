/**
 * The browser side of "Find it near you": building the request,
 * ranking what comes back by the reader's real distance, and the links
 * out to a full map.
 *
 * THE PRIVACY RULE (mirrors apps/api/src/lib/nearby/geo.ts)
 * ---------------------------------------------------------
 * When the reader shares their location, the EXACT point stays in this
 * tab. The request carries the point rounded to two decimals (about a
 * kilometre), and the distances on screen are measured here, from the
 * exact point, so they are still right.
 */

export const COORD_PRECISION = 2;
/** The page shows the closest this many places. */
export const SHOWN_VENUES = 8;

export interface LatLng {
  lat: number;
  lng: number;
}

export interface NearbyTerm {
  label: string;
  kind: "primary" | "alias";
}

export type MatchTier = "exact_match" | "cuisine_match";

export interface NearbyVenue {
  id: string;
  name: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  tier: MatchTier;
  matchedOn: { kind: "name" | "cuisine"; value: string };
  address: string | null;
  cuisine: string[];
  osmUrl: string;
}

export interface NearbyResponse {
  center: LatLng & { label: string | null; source: "point" | "place" };
  radiusMeters: number;
  widened: boolean;
  terms: NearbyTerm[];
  activeTerms: string[];
  venues: NearbyVenue[];
  attribution: string;
}

/** Where the reader asked from: a shared position, or a typed place. */
export type NearbyOrigin =
  | { kind: "point"; exact: LatLng }
  | { kind: "place"; text: string };

export function roundCoord(value: number): number {
  const factor = 10 ** COORD_PRECISION;
  return Math.round(value * factor) / factor;
}

const EARTH_RADIUS_M = 6_371_008.8;

export function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The request path. A shared position is rounded HERE, before it is
 * put in a URL; the exact point never appears in it.
 */
export function nearbyRequestPath(
  slug: string,
  origin: NearbyOrigin,
  activeTerms: readonly string[],
): string {
  const params = new URLSearchParams();
  if (origin.kind === "point") {
    params.set("lat", roundCoord(origin.exact.lat).toFixed(COORD_PRECISION));
    params.set("lng", roundCoord(origin.exact.lng).toFixed(COORD_PRECISION));
  } else {
    params.set("q", origin.text.trim());
  }
  if (activeTerms.length > 0) params.set("terms", activeTerms.join(","));
  return `/api/dishes/${encodeURIComponent(slug)}/nearby?${params.toString()}`;
}

/**
 * Rank places by distance from where the reader actually is.
 *
 * For a shared position that is the exact point this tab kept; for a
 * typed place it is the place the server found. Anything beyond the
 * radius from the exact point is dropped (the server searched a little
 * wider to cover the rounding).
 */
export function rankVenues(
  venues: readonly NearbyVenue[],
  from: LatLng,
  radiusMeters: number,
  limit = SHOWN_VENUES,
): NearbyVenue[] {
  return venues
    .map((v) => ({
      ...v,
      distanceMeters: Math.round(haversineMeters(from, v)),
    }))
    .filter((v) => v.distanceMeters <= radiusMeters)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, limit);
}

/** "350 m", "1.2 km", "14 km". */
export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  const km = meters / 1000;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

/** A cuisine tag as a reader would say it: "hot_pot" → "hot pot". */
export function cuisineLabel(value: string): string {
  return value.replace(/_/g, " ");
}

/**
 * Google Maps' documented search URL: the dish's name "near" the
 * place. For a shared position the place is the ROUNDED point, the same
 * precision the reader already sent to Gustale.
 */
export function mapsSearchUrl(term: string, near: string | null): string {
  // With no place, the map searches around wherever the reader's own
  // map app thinks they are.
  const query = near ? `${term} near ${near}` : term;
  const params = new URLSearchParams({ api: "1", query });
  return `https://www.google.com/maps/search/?${params.toString()}`;
}

/** The place to put after "near" in a map search. */
export function nearText(
  origin: NearbyOrigin | null,
  fallback: string | null,
): string | null {
  if (origin?.kind === "place") return origin.text.trim() || fallback;
  if (origin?.kind === "point") {
    return `${roundCoord(origin.exact.lat).toFixed(COORD_PRECISION)},${roundCoord(origin.exact.lng).toFixed(COORD_PRECISION)}`;
  }
  return fallback;
}

/** Google Maps' documented directions URL to a point. */
export function directionsUrl(venue: Pick<NearbyVenue, "lat" | "lng">): string {
  const params = new URLSearchParams({
    api: "1",
    destination: `${venue.lat},${venue.lng}`,
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * The names offered as filter pills: the primary name, then the
 * dish's other names, de-duplicated by spelling, at most `max`.
 * Variants are other dishes and are not offered.
 */
export function pillTerms(
  options: readonly { label: string; kind: string }[],
  max = 6,
): NearbyTerm[] {
  const seen = new Set<string>();
  const out: NearbyTerm[] = [];
  for (const o of options) {
    if (o.kind !== "primary" && o.kind !== "alias") continue;
    const label = o.label.normalize("NFC").trim().replace(/\s+/g, " ");
    const key = label.toLocaleLowerCase("und");
    if (!label || seen.has(key)) continue;
    seen.add(key);
    out.push({ label, kind: o.kind });
    if (out.length >= max) break;
  }
  return out;
}
