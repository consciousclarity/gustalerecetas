/**
 * COUNTRY SHAPES -- a country-level place is shaded, not pinned.
 *
 * A dish associated with "Indonesia" was drawn as a circle on the
 * country's stored coordinate. For Indonesia that coordinate is Jakarta,
 * for Lebanon Beirut, for Peru Lima, for the United States a point in
 * Kansas. A small circle on a city reads as "this dish comes from here",
 * which the association does not say. Owner's decision, 2026-12-23: a
 * country is shaded as the whole country.
 *
 * The shapes are Natural Earth (public domain), built into
 * `public/data/countries.json` by `scripts/build-country-shapes.mjs`,
 * keyed by ISO 3166-1 alpha-2 -- the code the places already carry.
 *
 * A sub-national region (West Sumatra, Sichuan) has no shape in the
 * data, so it stays the translucent circle at its centre, and a city
 * stays a point. A country the file does not cover falls back to the
 * circle too: the map never drops a place.
 */

/** Where the shapes are served. Fetched only by a map that needs them. */
export const COUNTRY_SHAPES_URL = "/data/countries.json";

export interface CountryShapeFeature {
  type: "Feature";
  properties: { iso: string; name: string; [key: string]: unknown };
  geometry:
    | { type: "Polygon"; coordinates: number[][][] }
    | { type: "MultiPolygon"; coordinates: number[][][][] };
}

export interface CountryShapeCollection {
  type: "FeatureCollection";
  features: CountryShapeFeature[];
}

/** The fields this decision needs from a place. */
export interface ShadeablePlace {
  entityType: string | null | undefined;
  isoCode?: string | null;
}

/**
 * The ISO code to shade for a place, or null when the place is not a
 * country with a usable code. Only a COUNTRY is shaded: a region with an
 * ISO-like code is still a region.
 */
export function countryCodeToShade(place: ShadeablePlace): string | null {
  if ((place.entityType ?? "").toLowerCase() !== "country") return null;
  const code = (place.isoCode ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

/**
 * The shapes for the given codes, each carrying the extra properties
 * the caller asks for (a name, a place id for a click).
 */
export function shapesFor(
  all: CountryShapeCollection | null,
  wanted: ReadonlyMap<string, Record<string, unknown>>,
): CountryShapeFeature[] {
  if (!all || wanted.size === 0) return [];
  const out: CountryShapeFeature[] = [];
  for (const feature of all.features) {
    const extra = wanted.get(feature.properties.iso);
    if (!extra) continue;
    out.push({ ...feature, properties: { ...feature.properties, ...extra } });
  }
  return out;
}

/** The bounding box of some shapes, for framing the map. */
export function shapesBounds(
  shapes: CountryShapeFeature[],
): { minLng: number; minLat: number; maxLng: number; maxLat: number } | null {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  const visit = (ring: number[][]) => {
    for (const [lng, lat] of ring) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  };
  for (const shape of shapes) {
    if (shape.geometry.type === "Polygon") {
      for (const ring of shape.geometry.coordinates) visit(ring);
    } else {
      for (const polygon of shape.geometry.coordinates)
        for (const ring of polygon) visit(ring);
    }
  }
  return Number.isFinite(minLng) ? { minLng, minLat, maxLng, maxLat } : null;
}

let cached: Promise<CountryShapeCollection | null> | null = null;

/**
 * Load the shapes once per page. A failed fetch resolves to null, and
 * the caller draws every place as before.
 */
export function loadCountryShapes(): Promise<CountryShapeCollection | null> {
  if (!cached) {
    cached = fetch(COUNTRY_SHAPES_URL)
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null);
  }
  return cached;
}
