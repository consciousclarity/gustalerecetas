/**
 * WHERE A PLACE'S MARK STANDS, AND WHICH KIND OF MARK IT IS.
 *
 * Owner's decision, 2026-12-30: two kinds of map pin.
 *
 *   * SOLID, when a source names the town or the region.
 *   * HOLLOW, when the sources name only the country.
 *
 * Both rules live here, so the atlas and the dish page cannot disagree.
 *
 * THE POINT NEVER COMES FROM A DISH. A dish's stored point is discovery
 * data, mostly a capital city. Borrowing it put Spain, Cuba and
 * Venezuela on Lima and the United States on Hong Kong. So a country
 * stands at its own label point, and a region at its own centre
 * (`data/place-points.json`, Natural Earth, public domain).
 *
 * BUILD TIME ONLY: the pages call `pinPoint` in their frontmatter and
 * hand the islands plain numbers. No island may import this module,
 * because the point table is 120 kB.
 */

import placePoints from "../data/place-points.json" with { type: "json" };

const POINTS = placePoints as unknown as Record<string, [number, number]>;

/**
 * WHICH KIND OF PIN A PLACE GETS: solid when a source names the town or
 * the region, hollow when the sources name only the country, and none
 * when no source names the place at all.
 */
export type AtlasPinKind = "solid" | "hollow";

export function pinKind(place: {
  entityType: string | null | undefined;
  evidence: string | null | undefined;
}): AtlasPinKind | null {
  if (place.evidence !== "evidenced") return null;
  const type = (place.entityType ?? "").toLowerCase();
  if (type === "country") return "hollow";
  if (type === "continent" || type === "planet" || type === "") return null;
  return "solid";
}

/** The fields the rules need from a place. */
export interface PinnablePlace {
  entityType: string | null | undefined;
  isoCode?: string | null;
  lat?: number | null;
  lng?: number | null;
}

/**
 * The point for a place's mark, or null when none is known.
 *
 * A country always stands at its label point. A region or a town keeps
 * the point the catalogue holds for it, and a region without one takes
 * its centre from the table.
 */
export function pinPoint(
  place: PinnablePlace,
): { lat: number; lng: number } | null {
  const isCountry = (place.entityType ?? "").toLowerCase() === "country";
  if (
    !isCountry &&
    typeof place.lat === "number" &&
    typeof place.lng === "number"
  ) {
    return { lat: place.lat, lng: place.lng };
  }
  const point = POINTS[(place.isoCode ?? "").trim().toUpperCase()];
  return point ? { lat: point[1], lng: point[0] } : null;
}

/** An associated place, as the dish page knows it. */
export interface MarkedPlace {
  name: string;
  isoCode: string | null;
  entityType: string;
  /** True when the association is a legacy row no source supports. */
  unverified: boolean;
  /** The association's evidence state. */
  evidence: string | null;
}

/** A place as the dish page's map draws it. */
export interface DrawnPlace {
  name: string;
  isoCode: string | null;
  entityType: string;
  lat: number | null;
  lng: number | null;
}

/**
 * WHAT THE DISH PAGE'S MAP DRAWS.
 *
 *   * Every sourced place. An unverified row is drawn only when it is the
 *     country around a sourced region, or when nothing is sourced.
 *   * A pin for every town or region a source names.
 *   * `countryOnly` when the sources name a country and nothing smaller.
 */
export function mapMarksFor(
  associated: MarkedPlace[],
  origin: { name: string; isoCode: string | null; entityType: string } | null,
): {
  places: DrawnPlace[];
  pins: { name: string; lat: number; lng: number }[];
  countryOnly: boolean;
} {
  const drawn = (place: {
    name: string;
    isoCode: string | null;
    entityType: string;
  }): DrawnPlace => {
    const point = pinPoint(place);
    return {
      name: place.name,
      isoCode: place.isoCode,
      entityType: place.entityType,
      lat: point?.lat ?? null,
      lng: point?.lng ?? null,
    };
  };
  const once = new Map<string, MarkedPlace>();
  for (const place of associated) {
    const seen = once.get(place.name);
    if (!seen || (seen.unverified && !place.unverified))
      once.set(place.name, place);
  }
  const all = [...once.values()];
  const sourced = all.filter((place) => !place.unverified);
  const documented = sourced.filter((p) => p.evidence === "evidenced");
  const pinned = documented.filter((p) => pinKind(p) === "solid");
  const around = all.filter(
    (place) =>
      place.unverified &&
      place.isoCode !== null &&
      pinned.some((pin) => pin.isoCode?.startsWith(`${place.isoCode}-`)),
  );
  const shown = sourced.length > 0 ? [...around, ...sourced] : all;
  const places =
    shown.length > 0 ? shown.map(drawn) : origin ? [drawn(origin)] : [];
  const pins = pinned
    .map(drawn)
    .flatMap((place) =>
      place.lat !== null && place.lng !== null
        ? [{ name: place.name, lat: place.lat, lng: place.lng }]
        : [],
    );
  return {
    places,
    pins,
    countryOnly:
      pinned.length === 0 && documented.some((p) => pinKind(p) === "hollow"),
  };
}

/**
 * THE PLACE A ROUTE'S STEP STANDS FOR.
 *
 * The same places the dish's own page draws, narrowed to one: the first
 * town or region a source names, else the sourced country (the dish's
 * usual one when it is among them), else the stored country.
 */
export function stepPlace(
  associated: MarkedPlace[],
  origin: { name: string; isoCode: string | null; entityType: string } | null,
): DrawnPlace | null {
  const marks = mapMarksFor(associated, origin);
  const pinned = marks.places.find((place) =>
    marks.pins.some((pin) => pin.name === place.name),
  );
  return (
    pinned ??
    marks.places.find((place) => place.name === origin?.name) ??
    marks.places[0] ??
    null
  );
}

/** How far apart two steps in one country are drawn, as a share of the map. */
const STEP_GAP_SHARE = 0.035;
/** And never less than this, in degrees. */
const STEP_GAP_MIN_DEGREES = 0.8;

/**
 * STEPS THAT SHARE A POINT STAND SIDE BY SIDE.
 *
 * Pad thai and tom yum both stand in Thailand, and one number hid the
 * other. A country's mark claims no spot, so moving it a little to the
 * side claims nothing either. A step alone at its point does not move.
 */
export function spreadSharedPoints<
  T extends { lat: number | null; lng: number | null },
>(steps: T[]): T[] {
  const located = steps.filter((s) => s.lat !== null && s.lng !== null);
  if (located.length < 2) return steps;
  const lngs = located.map((s) => s.lng as number);
  const span = Math.max(...lngs) - Math.min(...lngs);
  const gap = Math.max(STEP_GAP_MIN_DEGREES, span * STEP_GAP_SHARE);
  const groups = new Map<string, T[]>();
  for (const step of located) {
    const key = `${step.lat},${step.lng}`;
    groups.set(key, [...(groups.get(key) ?? []), step]);
  }
  return steps.map((step) => {
    const group = groups.get(`${step.lat},${step.lng}`);
    if (!group || group.length < 2) return step;
    const offset = (group.indexOf(step) - (group.length - 1) / 2) * gap;
    return { ...step, lng: (step.lng as number) + offset };
  });
}

type Ring = number[][];
interface CountryFeature {
  properties: { iso: string };
  geometry:
    | { type: "Polygon"; coordinates: Ring[] }
    | { type: "MultiPolygon"; coordinates: Ring[][] };
}

/** Even-odd test: is the point inside the ring? */
function inRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat) {
      if (lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/**
 * How far outside a country's simplified coast a point may lie, in
 * degrees. Marseille and Singapore stand on the coast, and the shapes
 * are drawn at 1:110m.
 */
const COAST_TOLERANCE_DEGREES = 0.6;

/**
 * The ISO code of the country a point lies in, or null at sea.
 *
 * The country that contains the point wins. A point just off a
 * simplified coast belongs to the nearest coast point's country.
 */
export function countryOfPoint(
  lat: number,
  lng: number,
  features: CountryFeature[],
): string | null {
  let nearest: string | null = null;
  let nearestDistance = COAST_TOLERANCE_DEGREES;
  let containing: { iso: string; size: number } | null = null;
  for (const feature of features) {
    const polygons =
      feature.geometry.type === "Polygon"
        ? [feature.geometry.coordinates]
        : feature.geometry.coordinates;
    for (const polygon of polygons) {
      const [outer, ...holes] = polygon;
      if (!outer) continue;
      const lngs = outer.map((p) => p[0]);
      const lats = outer.map((p) => p[1]);
      const size =
        (Math.max(...lngs) - Math.min(...lngs)) *
        (Math.max(...lats) - Math.min(...lats));
      if (
        inRing(lng, lat, outer) &&
        !holes.some((hole) => inRing(lng, lat, hole)) &&
        // A small country inside a coarse neighbour (Singapore) wins.
        (containing === null || size < containing.size)
      ) {
        containing = { iso: feature.properties.iso, size };
      }
      for (const [x, y] of outer) {
        const distance = Math.hypot(x - lng, y - lat);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearest = feature.properties.iso;
        }
      }
    }
  }
  return containing?.iso ?? nearest;
}
