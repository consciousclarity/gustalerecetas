/**
 * WHAT THE ATLAS PAGE HOLDS — docs/design/PAGES.md "## Atlas /atlas".
 *
 * BUILD TIME ONLY. The page reads the catalogue once, and this module
 * turns it into countries with their dishes, the towns and regions
 * inside them, and the dishes that can be followed through time.
 *
 * A REGION BELONGS TO ITS COUNTRY HERE. Kurume ramen is recorded for
 * Fukuoka and not for Japan. A reader who opens Japan expects it, so a
 * country shows its own dishes and those of its regions, and says which
 * region a dish is from.
 */

import type {
  AtlasPlaceSummary,
  MapVariationPin,
  PlaceDish,
  PlaceResponse,
} from "./api";
import type { Box, Point } from "./atlasView.ts";
import { project } from "./atlasView.ts";
import type { CountryShapeCollection } from "./countryShapes.ts";
import type { DiffusionBeat, DiffusionGraph } from "./diffusion-graph.ts";
import { EVIDENCE_LABELS, evidenceLabel } from "./evidenceLabel.ts";
import { pinKind, pinPoint } from "./placePins.ts";

export interface AtlasLink {
  name: string;
  href: string;
}

/** A dish in a country's list. */
export interface AtlasCountryDish {
  slug: string;
  /** The evidence label, or null when the association is Documented. */
  label: string | null;
  /** The regions of the country a source names for it. */
  regions: AtlasLink[];
}

export interface AtlasCountry {
  iso: string;
  name: string;
  localName: string | null;
  href: string;
  point: Point;
  box: Box;
  /** The country's outline, as an SVG path. Empty when there is none. */
  outline: string;
  dishes: AtlasCountryDish[];
}

export interface AtlasDish {
  name: string;
  text: string;
  family: string | null;
}

/** A town or a region a source names, inside a country. */
export interface AtlasPin {
  iso: string;
  name: string;
  point: Point;
  /** The dishes it is about, so a filter can leave it out. */
  dishes: string[];
}

/** A dish as it is made in one town or region. */
export interface AtlasVersion {
  iso: string;
  dish: string;
  label: string;
  text: string | null;
}

export interface AtlasRecord {
  date: string | null;
  place: string | null;
  title: string;
  text: string | null;
  label: string | null;
  source: { title: string; url: string | null } | null;
  point: Point | null;
}

export interface AtlasJourney {
  slug: string;
  name: string;
  records: AtlasRecord[];
}

export interface AtlasModel {
  countries: AtlasCountry[];
  /** The outlines of the countries without a dish. */
  land: string[];
  dishes: Record<string, AtlasDish>;
  families: { value: string; label: string; count: number }[];
  pins: AtlasPin[];
  versions: AtlasVersion[];
  journeys: AtlasJourney[];
}

export interface AtlasInput {
  places: AtlasPlaceSummary[];
  placeDishes: Map<string, PlaceResponse["groups"]>;
  dishes: {
    slug: string;
    familySlug?: string | null;
    familyName?: string | null;
  }[];
  variations: MapVariationPin[];
  graph: DiffusionGraph;
  shapes: CountryShapeCollection;
}

type Ring = number[][];

/** A country across the date line is drawn in one piece. */
function unwrapped(ring: Ring): Ring {
  const lngs = ring.map((p) => p[0] ?? 0);
  if (Math.max(...lngs) - Math.min(...lngs) <= 180) return ring;
  return ring.map(([lng = 0, lat = 0]) => [lng < 0 ? lng + 360 : lng, lat]);
}

function outerSize(points: Point[]): number {
  let sum = 0;
  points.forEach(([x, y], i) => {
    const next = points[(i + 1) % points.length] ?? [x, y];
    sum += x * next[1] - next[0] * y;
  });
  return Math.abs(sum / 2);
}

/** The smallest step an outline keeps, in map units. */
const OUTLINE_STEP = 0.12;

function ringPath(points: Point[]): string {
  const kept: Point[] = [];
  for (const point of points) {
    const last = kept.at(-1);
    if (
      !last ||
      Math.abs(point[0] - last[0]) + Math.abs(point[1] - last[1]) >=
        OUTLINE_STEP
    ) {
      kept.push(point);
    }
  }
  const line = kept.length < 3 ? points : kept;
  const text = line.map(([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`);
  return `M${text.join("L")}Z`;
}

/** How far from its label point a part of a country may lie, in degrees. */
const HOME_DEGREES = 40;
/** And how large it is at least, as a share of the largest part. */
const HOME_SHARE = 0.04;

/**
 * A country's outline, and the box the map zooms to.
 *
 * The box leaves out far and small parts: opening France shows France,
 * not the Atlantic with French Guiana at its edge.
 */
export function countryGeometry(
  geometry: CountryShapeCollection["features"][number]["geometry"],
  point: Point,
): { outline: string; box: Box } {
  const polygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const parts = polygons.map((rings) =>
    rings.map((ring) =>
      unwrapped(ring).map(([lng = 0, lat = 0]) => project(lng, lat)),
    ),
  );
  const outline = parts.flat().map(ringPath).join("");
  const outers = parts.flatMap(([outer]) => (outer ? [outer] : []));
  const largest = Math.max(...outers.map(outerSize));
  const reach = (HOME_DEGREES / 360) * 1000;
  const home = outers.filter((ring) => {
    const middle = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
    return (
      outerSize(ring) >= largest * HOME_SHARE &&
      Math.abs(middle - point[0]) <= reach
    );
  });
  const points = (home.length > 0 ? home : outers).flat();
  return {
    outline,
    box: [
      Math.min(...points.map((p) => p[0])),
      Math.min(...points.map((p) => p[1])),
      Math.max(...points.map((p) => p[0])),
      Math.max(...points.map((p) => p[1])),
    ],
  };
}

/** The first sentence: enough to choose a dish by. */
export function firstSentence(text: string | null): string {
  const clean = (text ?? "").trim();
  return clean.split(/(?<=[.!?])\s+(?=\p{Lu})/u)[0] ?? clean;
}

function shownLabel(input: Parameters<typeof evidenceLabel>[0]): string | null {
  const label = evidenceLabel(input);
  return label === "documented" ? null : EVIDENCE_LABELS[label];
}

const rounded = (point: Point): Point => [
  +point[0].toFixed(2),
  +point[1].toFixed(2),
];

function capitalised(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function recordOf(beat: DiffusionBeat): AtlasRecord {
  return {
    date: beat.dateLabel ?? (beat.year === null ? null : String(beat.year)),
    place: beat.place,
    title: beat.title ?? beat.label ?? beat.place ?? "A record",
    text: beat.title ? beat.label : null,
    label: shownLabel({
      confidence: beat.confidence,
      hasSource: beat.sourceTitle !== null,
    }),
    source: beat.sourceTitle
      ? { title: beat.sourceTitle, url: beat.sourceUrl }
      : null,
    point:
      beat.plotted && beat.lat !== null && beat.lng !== null
        ? rounded(project(beat.lng, beat.lat))
        : null,
  };
}

/** The years in order, a record without one last. */
function byYear(a: DiffusionBeat, b: DiffusionBeat): number {
  if (a.year !== b.year) {
    if (a.year === null) return 1;
    if (b.year === null) return -1;
    return a.year - b.year;
  }
  return a.seq - b.seq;
}

/** A place's dishes, each once: one may stand under two relationships. */
function dishesOnce(groups: PlaceResponse["groups"]): PlaceDish[] {
  const once = new Map<string, PlaceDish>();
  for (const dish of groups.flatMap((g) => g.dishes)) {
    if (!once.has(dish.slug)) once.set(dish.slug, dish);
  }
  return [...once.values()];
}

export function buildAtlasModel(input: AtlasInput): AtlasModel {
  const { places, placeDishes, shapes } = input;
  const shapeOf = new Map(shapes.features.map((f) => [f.properties.iso, f]));
  const isCountry = (p: AtlasPlaceSummary) =>
    p.entityType.toLowerCase() === "country";
  const countryIso = (p: AtlasPlaceSummary) =>
    (p.isoCode ?? "").toUpperCase().split("-")[0] ?? "";
  const hrefOf = (p: AtlasPlaceSummary) => `/places/${p.id}`;

  const familyOf = new Map(input.dishes.map((d) => [d.slug, d]));
  const dishes: Record<string, AtlasDish> = {};
  const countries = new Map<string, AtlasCountry>();

  const countryFor = (place: AtlasPlaceSummary): AtlasCountry | null => {
    const iso = countryIso(place);
    const known = countries.get(iso);
    if (known) return known;
    const point = pinPoint({ entityType: "country", isoCode: iso });
    if (!point) return null;
    const at = rounded(project(point.lng, point.lat));
    const shape = shapeOf.get(iso);
    const { outline, box } = shape
      ? countryGeometry(shape.geometry, at)
      : {
          outline: "",
          box: [at[0] - 3, at[1] - 2, at[0] + 3, at[1] + 2] as Box,
        };
    const country: AtlasCountry = {
      iso,
      name: isCountry(place)
        ? place.name
        : (shape?.properties.name ?? place.name),
      localName: isCountry(place) ? place.localName : null,
      href: hrefOf(place),
      point: at,
      box: box.map((n) => +n.toFixed(2)) as Box,
      outline,
      dishes: [],
    };
    countries.set(iso, country);
    return country;
  };

  const pins: AtlasPin[] = [];
  // Countries first, so a region finds its country and does not name it.
  const ordered = [
    ...places.filter(isCountry),
    ...places.filter((p) => !isCountry(p)),
  ];
  for (const place of ordered) {
    const country = countryFor(place);
    if (!country) continue;
    const listed = dishesOnce(placeDishes.get(place.id) ?? []);
    for (const dish of listed) {
      const family = familyOf.get(dish.slug);
      dishes[dish.slug] = {
        name: capitalised(dish.canonicalName),
        text: firstSentence(dish.shortDescription),
        family: family?.familySlug ?? null,
      };
      const label = shownLabel({
        evidenceStatus: dish.evidence.status,
        disputeState: dish.evidence.dispute,
      });
      const seen = country.dishes.find((d) => d.slug === dish.slug);
      const entry = seen ?? { slug: dish.slug, label, regions: [] };
      if (!seen) country.dishes.push(entry);
      if (!isCountry(place)) {
        entry.regions.push({ name: place.name, href: hrefOf(place) });
        // The region's own source is the closer one.
        entry.label = label;
      }
    }
    // A pin only where a source names the town or the region.
    if (pinKind(place) === "solid") {
      const point = pinPoint(place);
      if (point) {
        pins.push({
          iso: country.iso,
          name: place.name,
          point: rounded(project(point.lng, point.lat)),
          dishes: listed.map((d) => d.slug),
        });
      }
    }
  }

  const versions: AtlasVersion[] = [];
  for (const pin of input.variations) {
    const iso = (pin.countryCode ?? "").toUpperCase();
    if (!countries.has(iso) || !dishes[pin.dishSlug]) continue;
    versions.push({
      iso,
      dish: pin.dishSlug,
      label: pin.label,
      text: pin.notes ?? null,
    });
    const name = (pin.label.split(" (")[0] ?? pin.label).split(",")[0] ?? "";
    pins.push({
      iso,
      name,
      point: rounded(project(pin.lng, pin.lat)),
      dishes: [pin.dishSlug],
    });
  }

  const byName = <T extends { name: string }>(a: T, b: T) =>
    a.name.localeCompare(b.name, "en");
  for (const country of countries.values()) {
    country.dishes.sort((a, b) =>
      (dishes[a.slug]?.name ?? "").localeCompare(
        dishes[b.slug]?.name ?? "",
        "en",
      ),
    );
  }

  const families = new Map<
    string,
    { value: string; label: string; count: number }
  >();
  for (const [slug, dish] of Object.entries(dishes)) {
    if (!dish.family) continue;
    const known = families.get(dish.family) ?? {
      value: dish.family,
      label: capitalised(familyOf.get(slug)?.familyName ?? dish.family),
      count: 0,
    };
    known.count += 1;
    families.set(dish.family, known);
  }

  return {
    countries: [...countries.values()]
      .filter((c) => c.dishes.length > 0)
      .sort(byName),
    land: shapes.features
      .filter(
        (f) => !countries.has(f.properties.iso) && f.properties.iso !== "AQ",
      )
      .map((f) => countryGeometry(f.geometry, [500, 500]).outline),
    dishes,
    families: [...families.values()].sort((a, b) =>
      a.label.localeCompare(b.label, "en"),
    ),
    pins,
    versions,
    // ONLY a dish the map can show. Two dishes with dated records have no
    // located one, and choosing them moved nothing.
    journeys: input.graph.nodes
      .map((node) => ({
        slug: node.slug,
        name: capitalised(node.name),
        records: input.graph.beats
          .filter((beat) => beat.dish === node.slug)
          .sort(byYear)
          .map(recordOf),
      }))
      .filter((j) => j.records.some((r) => r.point !== null))
      .sort(byName),
  };
}
