/**
 * Small geographic helpers for the nearby lookup.
 *
 * THE PRIVACY RULE
 * ----------------
 * A reader's exact position never reaches this server. The browser
 * rounds it to {@link COORD_PRECISION} decimal places (about 1.1 km of
 * latitude) before it asks, and the server rounds again on arrival, so
 * a client that forgets cannot make the server hold a precise point —
 * not in a cache key, not in a log line, not in an upstream request.
 * The distances the reader sees are worked out in the browser, from
 * the position the browser kept.
 */

/** Decimal places a coordinate is rounded to before it is used. */
export const COORD_PRECISION = 2;

const EARTH_RADIUS_M = 6_371_008.8;

export interface LatLng {
  lat: number;
  lng: number;
}

/** Round a coordinate to {@link COORD_PRECISION} decimal places. */
export function roundCoord(value: number): number {
  const factor = 10 ** COORD_PRECISION;
  return Math.round(value * factor) / factor;
}

/** Round both halves of a point. */
export function roundPoint(point: LatLng): LatLng {
  return { lat: roundCoord(point.lat), lng: roundCoord(point.lng) };
}

/**
 * The worst-case distance between a point and its rounded form, in
 * metres. Half a step of latitude and half a step of longitude at the
 * equator, combined. The lookup widens its search by this much so a
 * place just inside the reader's radius is not lost to the rounding.
 */
export const ROUNDING_SLACK_M = Math.ceil(
  Math.hypot(0.5 * 10 ** -COORD_PRECISION, 0.5 * 10 ** -COORD_PRECISION) *
    ((Math.PI / 180) * EARTH_RADIUS_M),
);

/** Great-circle distance between two points, in metres. */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** True when a pair of numbers is a real point on the globe. */
export function isValidPoint(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}
