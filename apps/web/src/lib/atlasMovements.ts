/**
 * ATLAS MOVEMENTS & TIME — pure spatial-temporal model for /atlas.
 *
 * Unifies:
 *   1. Curved quadratic Bézier arc geometry + midpoint bearing for
 *      directional chevrons (no overlapping straight-line spiderwebs).
 *   2. Precision-honest Era Ribbon options and filtering built directly
 *      on `diffusion-graph.json` (`eras[]`, `precision`, `plotted`).
 *   3. Place <-> Dish Journey matching ("Journeys passing through here")
 *      and Dish Journey chronological beat strip assembly.
 *
 * Pure TypeScript with zero browser/MapLibre imports so Node's test
 * runner exercises every function directly.
 */

import type { AtlasPlace } from "./atlasPageModel.ts";
import type {
  DiffusionBeat,
  DiffusionEdge,
  DiffusionGraph,
  DiffusionNode,
} from "./diffusion-graph.ts";

/** Special era filter IDs alongside the graph's own era IDs. */
export const ERA_ALL = "all";
export const ERA_UNDATED = "undated";

/** Minimal cross-dish connection shape used on /atlas. */
export interface AtlasConnectionArc {
  id: string;
  relationshipName: string;
  from: AtlasConnectionEnd;
  to: AtlasConnectionEnd;
}

/** One end of a connection: a dish, its point, and its country. */
export interface AtlasConnectionEnd {
  slug: string;
  name: string;
  lat: number;
  lng: number;
  /** The ISO code of the dish's country, when the page knows it. */
  countryIso?: string | null;
}

/** One pill in the Era Ribbon beneath the /atlas map. */
export interface AtlasEraOption {
  id: string;
  label: string;
  beatCount: number;
  edgeCount: number;
}

/** A dish journey summary attached to a place card or journey picker. */
export interface AtlasPlaceJourney {
  slug: string;
  name: string;
  totalBeats: number;
  plottedBeats: number;
  matchingBeatCount: number;
  eras: string[];
}

/** One chronological beat entry inside the Dish Journey strip. */
export interface AtlasJourneyBeatView {
  id: string;
  stepNumber: number;
  seq: number;
  place: string;
  dateText: string;
  precision: string | null;
  role: string | null;
  confidence: string | null;
  label: string | null;
  title: string | null;
  sourceTitle: string | null;
  sourceUrl: string | null;
  sourceClass: string | null;
  lat: number | null;
  lng: number | null;
  plotted: boolean;
  eras: string[];
  inActiveEra: boolean;
}

/** One movement leg between two beats of a dish. */
export interface AtlasJourneyEdgeView {
  id: string;
  dish: string;
  dishName: string;
  fromBeat: DiffusionBeat | null;
  toBeat: DiffusionBeat | null;
  label: string | null;
  confidence: string | null;
  sourceTitle: string | null;
  sourceUrl: string | null;
  sourceClass: string | null;
  plotted: boolean;
  samePlace: boolean;
  inActiveEra: boolean;
}

/** Full Dish Journey focus payload for AtlasPlaceCard. */
export interface AtlasDishJourneyView {
  slug: string;
  name: string;
  totalBeats: number;
  plottedBeats: number;
  beats: AtlasJourneyBeatView[];
  edges: AtlasJourneyEdgeView[];
}

/** Clamp latitude so curved arcs never exceed Web Mercator bounds. */
function clampLat(lat: number): number {
  return Math.max(-85, Math.min(85, lat));
}

/**
 * Compute a smooth quadratic Bézier curve between two [lng, lat] points.
 *
 * Uses a perpendicular control point offset proportional to chord length
 * (capped so trans-continental arcs stay graceful and never bow over
 * the poles). Zero-length chords return the single pair unchanged.
 */
export function curvedArcCoordinates(
  from: [number, number],
  to: [number, number],
  steps = 24,
): [number, number][] {
  const [x1, y1] = from;
  const [x2, y2] = to;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-4 || steps < 2) {
    return [from, to];
  }

  // Perpendicular normal rotated consistently north-ward when going east
  // and slightly offset otherwise, keeping parallel reciprocal arcs distinct.
  const nx = -dy / dist;
  const ny = dx / dist;
  const curvature = Math.min(18, Math.max(1.2, dist * 0.16));
  const cx = (x1 + x2) / 2 + nx * curvature;
  const cy = clampLat((y1 + y2) / 2 + ny * curvature);

  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    const lng = inv * inv * x1 + 2 * inv * t * cx + t * t * x2;
    const lat = clampLat(inv * inv * y1 + 2 * inv * t * cy + t * t * y2);
    coords.push([lng, lat]);
  }
  return coords;
}

/**
 * Midpoint coordinate and clockwise screen bearing (degrees from north,
 * matching MapLibre `icon-rotate`) along a curved arc.
 */
export function arcMidpointAndBearing(
  coords: [number, number][],
): { point: [number, number]; bearing: number } | null {
  if (coords.length < 2) return null;
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (Math.hypot(last[0] - first[0], last[1] - first[1]) < 1e-4) {
    return null;
  }
  const mid = Math.floor(coords.length / 2);
  const prev = coords[Math.max(0, mid - 1)];
  const next = coords[Math.min(coords.length - 1, mid + 1)];
  const dLng = next[0] - prev[0];
  const dLat = next[1] - prev[1];
  if (Math.hypot(dLng, dLat) < 1e-6) return null;
  // Bearing in degrees clockwise from north (0 = north, 90 = east).
  const rad = Math.atan2(dLng, dLat);
  const bearing = ((rad * 180) / Math.PI + 360) % 360;
  return { point: coords[mid], bearing };
}

/** Whether two beats sit at the exact same coordinates (zero-length arc). */
export function isSamePlaceEdge(
  fromBeat: DiffusionBeat | null,
  toBeat: DiffusionBeat | null,
): boolean {
  if (
    !fromBeat ||
    !toBeat ||
    fromBeat.lat === null ||
    fromBeat.lng === null ||
    toBeat.lat === null ||
    toBeat.lng === null
  ) {
    return false;
  }
  return (
    Math.hypot(fromBeat.lat - toBeat.lat, fromBeat.lng - toBeat.lng) < 1e-4
  );
}

/**
 * Chronological comparator for a dish's journey beats.
 *
 * Dated beats (`year != null`) always precede undated beats, ordered
 * ascending by `year` so later records never appear as earlier steps.
 * Ties fall back to `seq` and then `id` for deterministic ordering.
 */
export function compareBeatsChronologically(
  a: DiffusionBeat,
  b: DiffusionBeat,
): number {
  const aHasYear = typeof a.year === "number" && Number.isFinite(a.year);
  const bHasYear = typeof b.year === "number" && Number.isFinite(b.year);
  if (aHasYear && bHasYear) {
    if ((a.year as number) !== (b.year as number)) {
      return (a.year as number) - (b.year as number);
    }
  } else if (aHasYear !== bHasYear) {
    return aHasYear ? -1 : 1;
  }
  if (a.seq !== b.seq) return a.seq - b.seq;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Read validated `era` and `journey` state directly from a URL query
 * string so every island (`AtlasEraRibbon`, `AtlasPlaceCard`,
 * `AtlasMapIsland`) starts in agreement even when hydrating at
 * different times (`client:load` vs `client:visible`).
 */
export function readAtlasTimeFromQuery(
  search: string,
  graph?: DiffusionGraph,
): { eraId: string; dishSlug: string | null } {
  if (!graph) return { eraId: ERA_ALL, dishSlug: null };
  const sp = new URLSearchParams(search);
  const eras = buildAtlasEraOptions(graph);
  const journeys = journeyPickerOptions(graph);
  const rawEra = sp.get("era");
  const eraId = rawEra && eras.some((e) => e.id === rawEra) ? rawEra : ERA_ALL;
  const rawJourney = sp.get("journey");
  const dishSlug =
    rawJourney && journeys.some((j) => j.slug === rawJourney)
      ? rawJourney
      : null;
  return { eraId, dishSlug };
}

/**
 * Spread plotted beats that share identical or nearly identical
 * coordinates into a small deterministic ring so overlapping numbered
 * markers (e.g. 7 Marseille beats on Bouillabaisse) remain individually
 * legible and clickable on the map.
 */
export function spreadOverlappingBeatPositions<
  T extends { id: string; lat: number | null; lng: number | null },
>(beats: T[]): Map<string, [number, number]> {
  const result = new Map<string, [number, number]>();
  const clusters = new Map<string, T[]>();

  for (const beat of beats) {
    if (beat.lat === null || beat.lng === null) continue;
    // Bucket to ~0.01 deg (~1 km) so identical/near-identical points group cleanly.
    const key = `${Math.round(beat.lat * 100)},${Math.round(beat.lng * 100)}`;
    const group = clusters.get(key) ?? [];
    group.push(beat);
    clusters.set(key, group);
  }

  for (const group of clusters.values()) {
    if (group.length === 1) {
      const only = group[0];
      result.set(only.id, [only.lng as number, only.lat as number]);
      continue;
    }
    const baseLat = group[0].lat as number;
    const baseLng = group[0].lng as number;
    // Gentle radius scaled with cluster size so markers separate cleanly.
    const radius = Math.min(0.24, 0.08 + group.length * 0.02);
    const cosLat = Math.max(0.25, Math.cos((baseLat * Math.PI) / 180));
    for (let i = 0; i < group.length; i += 1) {
      const angle = (2 * Math.PI * i) / group.length - Math.PI / 2;
      const lat = clampLat(baseLat + Math.sin(angle) * radius);
      const lng = baseLng + (Math.cos(angle) * radius) / cosLat;
      result.set(group[i].id, [lng, lat]);
    }
  }

  return result;
}

/**
 * Spread plotted beats that collide in SCREEN PIXELS at the map's
 * current zoom level (e.g. Laksa's 6 beats in Singapore at zoom 5, or
 * Bouillabaisse's 7 beats in Marseille).
 *
 * Uses connected-component proximity clustering in pixel space so even
 * distinct neighborhoods a few pixels apart at low zoom fan out cleanly
 * with at least `minCenterSpacingPx` between adjacent marker centers,
 * then snap back to their true positions once the reader zooms in.
 */
export function spreadOverlappingBeatPositionsByPixels<
  T extends { id: string; lat: number | null; lng: number | null },
>(
  beats: T[],
  project: (lngLat: [number, number]) => [number, number],
  unproject: (xy: [number, number]) => [number, number],
  minCenterSpacingPx = 28,
): Map<string, [number, number]> {
  const result = new Map<string, [number, number]>();
  const plotted: Array<{ beat: T; x: number; y: number }> = [];

  for (const beat of beats) {
    if (beat.lat === null || beat.lng === null) continue;
    const [x, y] = project([beat.lng, beat.lat]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    plotted.push({ beat, x, y });
  }

  // Group beats whose screen centers are within minCenterSpacingPx using BFS.
  const visited = new Array<boolean>(plotted.length).fill(false);
  for (let i = 0; i < plotted.length; i += 1) {
    if (visited[i]) continue;
    const cluster: Array<{ beat: T; x: number; y: number }> = [];
    const queue = [i];
    visited[i] = true;
    while (queue.length > 0) {
      const idx = queue.shift() as number;
      const cur = plotted[idx];
      cluster.push(cur);
      for (let j = 0; j < plotted.length; j += 1) {
        if (visited[j]) continue;
        const other = plotted[j];
        if (Math.hypot(cur.x - other.x, cur.y - other.y) < minCenterSpacingPx) {
          visited[j] = true;
          queue.push(j);
        }
      }
    }

    if (cluster.length === 1) {
      const only = cluster[0].beat;
      result.set(only.id, [only.lng as number, only.lat as number]);
      continue;
    }

    // Centroid of the cluster in screen pixels.
    let cx = 0;
    let cy = 0;
    for (const item of cluster) {
      cx += item.x;
      cy += item.y;
    }
    cx /= cluster.length;
    cy /= cluster.length;

    // Ring radius ensuring adjacent markers are >= minCenterSpacingPx apart.
    const n = cluster.length;
    const radiusPx = Math.max(
      minCenterSpacingPx * 0.85,
      Math.ceil(minCenterSpacingPx / (2 * Math.sin(Math.PI / n))),
    );

    for (let k = 0; k < n; k += 1) {
      const angle = (2 * Math.PI * k) / n - Math.PI / 2;
      const px = cx + Math.cos(angle) * radiusPx;
      const py = cy + Math.sin(angle) * radiusPx;
      const [lng, lat] = unproject([px, py]);
      result.set(cluster[k].beat.id, [lng, clampLat(lat)]);
    }
  }

  return result;
}

/** Format a beat's date in the record's own precision wording. */
export function formatBeatDate(beat: DiffusionBeat): string {
  if (beat.dateLabel) return beat.dateLabel;
  if (beat.year == null) return "Undated";
  if (beat.precision === "century") {
    return `the ${Math.floor(beat.year / 100) * 100}s`;
  }
  if (beat.precision === "decade") {
    return `the ${beat.year}s`;
  }
  return String(beat.year);
}

/** Whether a single beat belongs to the active era filter. */
export function beatMatchesEra(beat: DiffusionBeat, eraId: string): boolean {
  if (!eraId || eraId === ERA_ALL) return true;
  if (eraId === ERA_UNDATED) return beat.eras.length === 0;
  return beat.eras.includes(eraId);
}

/**
 * Whether a movement edge belongs to the active era filter.
 *
 * An edge matches an era when either of its endpoint beats falls in that
 * era (a movement spanning 1840 -> 1870 belongs to both eras honestly).
 */
export function edgeMatchesEra(
  edge: DiffusionEdge,
  beatsById: Map<string, DiffusionBeat>,
  eraId: string,
): boolean {
  if (!eraId || eraId === ERA_ALL) return true;
  const from = beatsById.get(edge.from);
  const to = beatsById.get(edge.to);
  if (!from && !to) return eraId === ERA_UNDATED;
  return (
    (from ? beatMatchesEra(from, eraId) : false) ||
    (to ? beatMatchesEra(to, eraId) : false)
  );
}

/** Build the ordered Era Ribbon options with honest beat and plotted-edge counts. */
export function buildAtlasEraOptions(graph: DiffusionGraph): AtlasEraOption[] {
  const beatsById = new Map(graph.beats.map((beat) => [beat.id, beat]));
  const plottedEdges = graph.edges.filter((edge) => edge.plotted);

  const options: AtlasEraOption[] = [
    {
      id: ERA_ALL,
      label: "All eras",
      beatCount: graph.beats.length,
      edgeCount: plottedEdges.length,
    },
  ];

  for (const era of graph.eras) {
    options.push({
      id: era.id,
      label: era.label,
      beatCount: graph.beats.filter((beat) => beatMatchesEra(beat, era.id))
        .length,
      edgeCount: plottedEdges.filter((edge) =>
        edgeMatchesEra(edge, beatsById, era.id),
      ).length,
    });
  }

  const undatedBeats = graph.beats.filter((beat) =>
    beatMatchesEra(beat, ERA_UNDATED),
  ).length;
  const undatedEdges = plottedEdges.filter((edge) =>
    edgeMatchesEra(edge, beatsById, ERA_UNDATED),
  ).length;
  if (undatedBeats > 0 || undatedEdges > 0) {
    options.push({
      id: ERA_UNDATED,
      label: "Undated",
      beatCount: undatedBeats,
      edgeCount: undatedEdges,
    });
  }

  return options;
}

/** Filter the graph's beats and plotted edges to the selected era and optional dish. */
export function filterDiffusionForMap(
  graph: DiffusionGraph,
  eraId: string,
  focusedDishSlug: string | null,
): {
  beats: DiffusionBeat[];
  edges: DiffusionEdge[];
  beatsById: Map<string, DiffusionBeat>;
} {
  const beatsById = new Map(graph.beats.map((beat) => [beat.id, beat]));
  const beats = graph.beats.filter(
    (beat) =>
      beat.plotted &&
      beat.lat != null &&
      beat.lng != null &&
      beatMatchesEra(beat, eraId) &&
      (focusedDishSlug === null || beat.dish === focusedDishSlug),
  );
  const edges = graph.edges.filter(
    (edge) =>
      edge.plotted &&
      edgeMatchesEra(edge, beatsById, eraId) &&
      (focusedDishSlug === null || edge.dish === focusedDishSlug),
  );
  return { beats, edges, beatsById };
}

/** Approximate degree distance check between two coordinates. */
function isNearCoordinate(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
  thresholdDeg: number,
): boolean {
  return Math.hypot(lat1 - lat2, lng1 - lng2) <= thresholdDeg;
}

/**
 * Find every dish journey in `diffusion-graph.json` that passes through
 * the selected `AtlasPlace` (by place name / local name match on beats,
 * by the beat's country for a country, or by coordinate proximity for a
 * smaller place).
 */
export function journeysForPlace(
  place: AtlasPlace,
  graph: DiffusionGraph,
): AtlasPlaceJourney[] {
  const needles = [place.name, place.localName ?? ""]
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 3);
  const isCountry = place.entityType === "country";
  const threshold = 1.5;

  const nodesBySlug = new Map<string, DiffusionNode>(
    graph.nodes.map((node) => [node.slug, node]),
  );
  const matchedByDish = new Map<string, DiffusionBeat[]>();

  for (const beat of graph.beats) {
    const beatPlace = (beat.place ?? "").toLowerCase();
    const nameHit =
      beatPlace.length > 0 &&
      needles.some((needle) => beatPlace.includes(needle));
    // A COUNTRY's mark stands in its middle, so a distance from it says
    // nothing about what is inside its border. The page gives each beat
    // the country it lies in, and that is compared instead.
    const coordHit = isCountry
      ? beat.countryIso != null && beat.countryIso === place.isoCode
      : place.lat !== null &&
        place.lng !== null &&
        beat.lat !== null &&
        beat.lng !== null &&
        isNearCoordinate(place.lat, place.lng, beat.lat, beat.lng, threshold);

    if (nameHit || coordHit) {
      const list = matchedByDish.get(beat.dish) ?? [];
      list.push(beat);
      matchedByDish.set(beat.dish, list);
    }
  }

  const results: AtlasPlaceJourney[] = [];
  for (const [slug, matchedBeats] of matchedByDish.entries()) {
    const node = nodesBySlug.get(slug);
    const allDishBeats = graph.beats.filter((b) => b.dish === slug);
    const eras = Array.from(new Set(allDishBeats.flatMap((b) => b.eras)));
    results.push({
      slug,
      name: node?.name ?? matchedBeats[0]?.dishName ?? slug,
      totalBeats: node?.beats ?? allDishBeats.length,
      plottedBeats:
        node?.plottedBeats ?? allDishBeats.filter((b) => b.plotted).length,
      matchingBeatCount: matchedBeats.length,
      eras,
    });
  }

  return results.sort((a, b) =>
    b.totalBeats !== a.totalBeats
      ? b.totalBeats - a.totalBeats
      : a.name < b.name
        ? -1
        : a.name > b.name
          ? 1
          : 0,
  );
}

/** Find cross-dish connections whose endpoints touch the selected place. */
export function connectionsTouchingPlace(
  place: AtlasPlace,
  connections: AtlasConnectionArc[],
): AtlasConnectionArc[] {
  // BY COUNTRY for a country: its mark stands in its middle, so a
  // distance from it would miss the edges and reach over the border.
  if (place.entityType === "country") {
    if (!place.isoCode) return [];
    return connections.filter(
      (conn) =>
        conn.from.countryIso === place.isoCode ||
        conn.to.countryIso === place.isoCode,
    );
  }
  if (place.lat === null || place.lng === null) return [];
  const threshold = 1.8;
  return connections.filter(
    (conn) =>
      isNearCoordinate(
        place.lat as number,
        place.lng as number,
        conn.from.lat,
        conn.from.lng,
        threshold,
      ) ||
      isNearCoordinate(
        place.lat as number,
        place.lng as number,
        conn.to.lat,
        conn.to.lng,
        threshold,
      ),
  );
}

/** Build the full Dish Journey view for the synchronized strip in AtlasPlaceCard. */
export function buildDishJourneyView(
  dishSlug: string,
  graph: DiffusionGraph,
  eraId: string = ERA_ALL,
): AtlasDishJourneyView | null {
  const node = graph.nodes.find((n) => n.slug === dishSlug);
  const dishBeats = graph.beats
    .filter((b) => b.dish === dishSlug)
    .sort(compareBeatsChronologically);
  if (!node && dishBeats.length === 0) return null;

  const beatsById = new Map(graph.beats.map((b) => [b.id, b]));
  const dishName = node?.name ?? dishBeats[0]?.dishName ?? dishSlug;

  const beats: AtlasJourneyBeatView[] = dishBeats.map((beat, index) => ({
    id: beat.id,
    stepNumber: index + 1,
    seq: beat.seq,
    place: beat.place ?? "Place not named in record",
    dateText: formatBeatDate(beat),
    precision: beat.precision,
    role: beat.role,
    confidence: beat.confidence,
    label: beat.label,
    title: beat.title,
    sourceTitle: beat.sourceTitle,
    sourceUrl: beat.sourceUrl,
    sourceClass: beat.sourceClass,
    lat: beat.lat,
    lng: beat.lng,
    plotted: beat.plotted,
    eras: beat.eras,
    inActiveEra: beatMatchesEra(beat, eraId),
  }));

  const edges: AtlasJourneyEdgeView[] = graph.edges
    .filter((e) => e.dish === dishSlug)
    .map((edge) => {
      const fromBeat = beatsById.get(edge.from) ?? null;
      const toBeat = beatsById.get(edge.to) ?? null;
      return {
        id: edge.id,
        dish: edge.dish,
        dishName,
        fromBeat,
        toBeat,
        label: edge.label,
        confidence: edge.confidence,
        sourceTitle: edge.sourceTitle,
        sourceUrl: edge.sourceUrl,
        sourceClass: edge.sourceClass,
        plotted: edge.plotted,
        samePlace: isSamePlaceEdge(fromBeat, toBeat),
        inActiveEra: edgeMatchesEra(edge, beatsById, eraId),
      };
    });

  return {
    slug: dishSlug,
    name: dishName,
    totalBeats: beats.length,
    plottedBeats: beats.filter((b) => b.plotted).length,
    beats,
    edges,
  };
}

/** Sorted list of dishes with journeys for the Era Ribbon's journey picker. */
export function journeyPickerOptions(
  graph: DiffusionGraph,
): Array<{ slug: string; name: string; beats: number; edges: number }> {
  const edgeCounts = new Map<string, number>();
  for (const edge of graph.edges) {
    if (!edge.plotted) continue;
    edgeCounts.set(edge.dish, (edgeCounts.get(edge.dish) ?? 0) + 1);
  }
  return [...graph.nodes]
    .filter((node) => node.beats > 0)
    .map((node) => ({
      slug: node.slug,
      name: node.name,
      beats: node.beats,
      edges: edgeCounts.get(node.slug) ?? 0,
    }))
    .sort((a, b) =>
      b.edges !== a.edges
        ? b.edges - a.edges
        : b.beats !== a.beats
          ? b.beats - a.beats
          : a.name < b.name
            ? -1
            : a.name > b.name
              ? 1
              : 0,
    );
}
