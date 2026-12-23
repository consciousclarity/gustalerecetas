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

type Box = { minLng: number; minLat: number; maxLng: number; maxLat: number };

/**
 * The bounding box of some shapes, for framing the map.
 *
 * ACROSS THE 180TH MERIDIAN. A country with land on both sides of it
 * (Fiji, Russia, the US with the Aleutians) has vertices at both -180
 * and +180, and a naive box spans the whole world. When the naive box
 * is wider than 180 degrees, the western longitudes are read as east of
 * 180 (-179 becomes 181), which gives the tight box over the Pacific.
 * MapLibre frames a box whose east edge is past 180 correctly.
 */
export function shapesBounds(shapes: CountryShapeFeature[]): Box | null {
  const lngs: number[] = [];
  let minLat = Infinity;
  let maxLat = -Infinity;
  const visit = (ring: number[][]) => {
    for (const [lng, lat] of ring) {
      lngs.push(lng);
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
  if (lngs.length === 0) return null;
  let minLng = Math.min(...lngs);
  let maxLng = Math.max(...lngs);
  if (maxLng - minLng > 180) {
    const shifted = lngs.map((lng) => (lng < 0 ? lng + 360 : lng));
    const sMin = Math.min(...shifted);
    const sMax = Math.max(...shifted);
    if (sMax - sMin < maxLng - minLng) {
      minLng = sMin;
      maxLng = sMax;
    }
  }
  return { minLng, minLat, maxLng, maxLat };
}

/**
 * How long a map waits for the shapes before drawing without them.
 * The shapes are an improvement, not a requirement: a stalled request
 * must not hold the map back until the map's own watchdog gives up.
 */
export const COUNTRY_SHAPES_TIMEOUT_MS = 4000;

let cached: Promise<CountryShapeCollection | null> | null = null;

/**
 * Load the shapes once per page. A failed or stalled fetch resolves to
 * null within COUNTRY_SHAPES_TIMEOUT_MS, and the caller draws every
 * place as before.
 */
export function loadCountryShapes(): Promise<CountryShapeCollection | null> {
  if (!cached) {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      COUNTRY_SHAPES_TIMEOUT_MS,
    );
    cached = fetch(COUNTRY_SHAPES_URL, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null)
      .finally(() => clearTimeout(timer));
    // A failed or timed-out load is not cached for the rest of the
    // page: the next map may try again.
    void cached.then((value) => {
      if (value === null) cached = null;
    });
  }
  return cached;
}
