/**
 * THE ATLAS'S MAP — the island that draws the marks and owns the
 * selection (docs/design/PAGES.md "## Atlas /atlas", and the marks
 * the dish page's map already draws, DISH-PAGE.md §4.5).
 *
 * WHY AN ISLAND
 * -------------
 *
 * MapLibre imports `mapbox-gl`'s WebGL helpers at MODULE-LOAD time,
 * which crashes during Astro's server render. So the map is a separate
 * module that is imported dynamically, and the page mounts it with
 * `client:visible` — the map library stays out of the initial JS.
 *
 * WHY THIS IS NOT THE DISH PAGE'S MAP
 * -----------------------------------
 *
 * The dish page's map draws ONE dish's places, its venues and its
 * origin pin, and it has no selection. The atlas draws EVERY place in
 * the catalogue, so it needs three more things:
 *
 *   1. THE THREE LAYERS, and the reader's switches for them.
 *      "show associated", "show venues", "show recorded movements" are
 *      switches on the MAP — what the map draws is the map's business,
 *      and a switch that turned the map off would be a worse control.
 *      So they toggle MapLibre layers, client-side, and they cost no
 *      request.
 *
 *   2. THE SELECTION: clicking a place or a marker opens its card.
 *
 *   3. THE RECORDED MOVEMENTS: the connections between dishes, which
 *      the dish page's map does not draw.
 *
 * THE MARKS
 * ---------
 *
 *   * The associated PLACES, in teal — an AREA at the source's
 *     precision: a country is drawn as a circle big enough to stand
 *     for the country at that zoom, and a city as a small circle at
 *     the point. The site's geography has a centroid per place and no
 *     territory polygon, so the area is drawn at the centre and the
 *     key says so.
 *
 *   * The VENUES, as small INK SQUARES — square, not circle, because
 *     a circle is the origin's mark and a venue is not an origin. The
 *     shape carries the difference without a legend.
 *
 *   * The ORIGIN PIN, only where a source states the association.
 *
 *   * The RECORDED MOVEMENTS, as thin ink lines between the two dishes
 *     of a connection.
 *
 * THE COLOURS
 * -----------
 *
 * The map's paint properties are not CSS, so they cannot be `var()`.
 * They are the SAME values the tokens carry, and a test asserts that
 * they match `tokens.json` — so a token that moves does not leave the
 * map behind.
 */

import type { MapMouseEvent } from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";
import {
  atlasStateFromQuery,
  resolveInitialAtlasLayers,
} from "../lib/atlasLiveFilter";
import {
  type AtlasConnectionEnd,
  arcMidpointAndBearing,
  buildDishJourneyView,
  connectionsTouchingPlace,
  curvedArcCoordinates,
  ERA_ALL,
  filterDiffusionForMap,
  isSamePlaceEdge,
  readAtlasTimeFromQuery,
  spreadOverlappingBeatPositionsByPixels,
} from "../lib/atlasMovements";
import {
  type AtlasLayer,
  type AtlasPlace,
  type AtlasVariationPin,
  originPinPlaces,
  pinKind,
} from "../lib/atlasPageModel";
import {
  basemapTransformRequest,
  CARTO_VECTOR_STYLE_URL,
  OSM_RASTER_TILES,
} from "../lib/basemap";
import {
  countryCodeToShade,
  loadCountryShapes,
  shapesFor,
} from "../lib/countryShapes";
import type { DiffusionGraph } from "../lib/diffusion-graph";
import { maplibreRuntime } from "../lib/maplibre";

/** The teal, from the tokens. */
export const ATLAS_MAP_TEAL = "#1f5c5a";
/** The ink, from the tokens. */
export const ATLAS_MAP_INK = "#211c16";
/** The paper, from the tokens. */
export const ATLAS_MAP_BG = "#f6f1e7";
/** The terracotta accent, from the tokens (`--accent`). */
export const ATLAS_MAP_ACCENT = "#b04e29";

/** How long the map may take before the fallback copy appears. */
const MAP_LOAD_TIMEOUT_MS = 12_000;

/**
 * THE VENUE'S INK SQUARE.
 *
 * A MapLibre `circle` layer cannot draw a square, so the square is
 * an image: an 12x12 ink square with a paper-coloured ring around
 * it, so a square on a busy basemap still reads as a mark and not as
 * a hole.
 *
 * The colours are the map's own constants -- the ink and the paper
 * the key describes -- and the tests pin them against `tokens.json`.
 */
function atlasVenueSquareImage(): ImageData {
  const size = 12;
  const data = new Uint8ClampedArray(size * size * 4);
  // The ink, and the paper behind it.
  const ink = ATLAS_MAP_INK;
  const paper = ATLAS_MAP_BG;
  const inkRgb = hexToRgb(ink);
  const paperRgb = hexToRgb(paper);
  // The square itself is 6x6, centred, with a 2px paper ring.
  const inner = 6;
  const start = (size - inner) / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const inSquare =
        x >= start && x < start + inner && y >= start && y < start + inner;
      const rgb = inSquare ? inkRgb : paperRgb;
      data[offset] = rgb[0];
      data[offset + 1] = rgb[1];
      data[offset + 2] = rgb[2];
      // The ring's edge is faded so the mark does not look cut out.
      data[offset + 3] = inSquare ? 255 : 0;
    }
  }
  return new ImageData(data, size, size);
}

function atlasArcChevronImage(): ImageData {
  const size = 14;
  const data = new Uint8ClampedArray(size * size * 4);
  const accentRgb = hexToRgb(ATLAS_MAP_ACCENT);
  const bgRgb = hexToRgb(ATLAS_MAP_BG);
  // Upward-pointing chevron (0 deg = north) so MapLibre `icon-rotate`
  // aligns it along each arc's midpoint bearing.
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = Math.abs(x - 6.5);
      const dy = y - 2.5;
      const onChevron = dy >= 0 && dy <= 7 && Math.abs(dx - dy * 0.72) <= 1.35;
      const onHalo =
        !onChevron && dy >= -1 && dy <= 8.5 && Math.abs(dx - dy * 0.72) <= 2.3;
      const offset = (y * size + x) * 4;
      if (onChevron) {
        data[offset] = accentRgb[0];
        data[offset + 1] = accentRgb[1];
        data[offset + 2] = accentRgb[2];
        data[offset + 3] = 255;
      } else if (onHalo) {
        data[offset] = bgRgb[0];
        data[offset + 1] = bgRgb[1];
        data[offset + 2] = bgRgb[2];
        data[offset + 3] = 220;
      }
    }
  }
  return new ImageData(data, size, size);
}

/**
 * A HEX COLOUR AS ITS THREE BYTES.
 *
 * The map's paint properties cannot be `var()`, so they carry the
 * tokens' VALUES as hex -- and the test pins them against
 * `tokens.json`. This is where those hex strings become pixels.
 */
function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

/**
 * THE MAP'S FEATURES, BY SOURCE.
 *
 * The map's three sources carry the three kinds of mark, and the
 * list's filter narrows all three. So the features are kept here, by
 * source, and the narrowing reads them from here.
 *
 * It is a module-level registry rather than React state on purpose:
 * the features are BUILT ONCE, when the map loads, and the narrowing
 * only needs to read them. Putting them in state would re-render the
 * map island on every keystroke for no gain.
 */
const FEATURES_BY_SOURCE: Record<
  string,
  Array<{ properties?: Record<string, unknown> }>
> = {};

/** A recorded movement between two dishes. */
export interface AtlasMovement {
  id: string;
  /** The relationship's name — "Family", "Similar form". */
  relationshipName: string;
  from: AtlasConnectionEnd;
  to: AtlasConnectionEnd;
}

export interface AtlasMapIslandProps {
  /** The places the map draws, with their coordinates. */
  places: AtlasPlace[];
  /** The recorded movements, as lines. */
  movements: AtlasMovement[];
  /** Regional variation pins for divergent dishes (0077/0078). */
  variationPins?: AtlasVariationPin[];
  /** Static diffusion graph of dated dish journeys (beats & S1-S7 movements). */
  diffusionGraph?: DiffusionGraph;
  /** The layers the reader wants drawn. */
  layers: AtlasLayer[];
  /** The copy while the map loads. */
  loadingText: string;
  /** The copy when the map cannot load. */
  fallbackText: string;
  /** The copy when there is nothing to draw. */
  emptyText: string;
  /** The "Skip the map" link's target. */
  listId: string;
}

interface Bounds {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

function boundsOf(
  places: AtlasPlace[],
  movements: AtlasMovement[],
  variationPins: AtlasVariationPin[] = [],
): Bounds | null {
  const lats: number[] = [];
  const lngs: number[] = [];
  for (const place of places) {
    if (typeof place.lat === "number") lats.push(place.lat);
    if (typeof place.lng === "number") lngs.push(place.lng);
  }
  for (const movement of movements) {
    lats.push(movement.from.lat, movement.to.lat);
    lngs.push(movement.from.lng, movement.to.lng);
  }
  for (const pin of variationPins) {
    if (Number.isFinite(pin.lat) && Number.isFinite(pin.lng)) {
      lats.push(pin.lat);
      lngs.push(pin.lng);
    }
  }
  if (lats.length === 0) return null;
  return {
    minLat: Math.min(...lats),
    maxLat: Math.max(...lats),
    minLng: Math.min(...lngs),
    maxLng: Math.max(...lngs),
  };
}

/** IS THE CARTO STYLE REACHABLE? */
async function basemapIsReachable(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const response = await fetch(CARTO_VECTOR_STYLE_URL, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * THE OSM RASTER STYLE — the same fallback the site's other maps use.
 */
const OSM_RASTER_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: [OSM_RASTER_TILES],
      tileSize: 256,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    },
  },
  layers: [{ id: "osm-tiles", type: "raster", source: "osm" }],
} as unknown as import("maplibre-gl").StyleSpecification;

/**
 * THE MAP.
 *
 * It draws the three layers, and it reports a selection to the page
 * through a callback — the page renders the place card, because the
 * card is TEXT and text belongs in the HTML.
 */
export default function AtlasMapIsland({
  places,
  movements,
  variationPins = [],
  diffusionGraph,
  layers: initialLayers,
  loadingText,
  fallbackText,
  emptyText,
  listId,
}: AtlasMapIslandProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<{ remove: () => void } | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">(
    "idle",
  );
  const [layers, setLayers] = useState<AtlasLayer[]>(() =>
    typeof location === "undefined"
      ? initialLayers
      : atlasStateFromQuery(location.search).layers,
  );
  const layersRef = useRef<AtlasLayer[]>(layers);
  layersRef.current = layers;
  const [visibleIds, setVisibleIds] = useState<Set<string> | null>(null);
  const initialTime =
    typeof location === "undefined"
      ? { eraId: ERA_ALL, dishSlug: null }
      : readAtlasTimeFromQuery(location.search, diffusionGraph);
  const [activeEra, setActiveEra] = useState<string>(initialTime.eraId);
  const [focusedDishSlug, setFocusedDishSlug] = useState<string | null>(
    initialTime.dishSlug,
  );
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState<
    string | null
  >(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedBeatId, setSelectedBeatId] = useState<string | null>(null);
  const [zoomTick, setZoomTick] = useState(0);
  const standingIds = useRef<Set<string> | null>(null);
  standingIds.current = visibleIds;

  /*
     THE WEBGL PROBE.

     It runs BEFORE the MapLibre import, so a reader whose browser
     cannot run WebGL never downloads the library. The copy it gets is
     the fallback sentence, which says the places are listed beside it
     — and they are.
  */
  const detectWebGL = (): boolean => {
    if (typeof document === "undefined") return false;
    try {
      const canvas = document.createElement("canvas");
      const gl = (canvas.getContext("webgl2") ??
        canvas.getContext("webgl") ??
        canvas.getContext(
          "experimental-webgl",
        )) as WebGLRenderingContext | null;
      if (!gl) return false;
      gl.getParameter(gl.VERSION);
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    if (!containerRef.current) return;
    let cancelled = false;
    let map: { remove: () => void } | null = null;

    if (!detectWebGL()) {
      setStatus("error");
      return;
    }

    setStatus("loading");

    const watchdog = setTimeout(() => {
      if (cancelled) return;
      setStatus("error");
    }, MAP_LOAD_TIMEOUT_MS);

    void import("maplibre-gl")
      .then(async (mod) => {
        if (cancelled) return;
        const maplibregl = maplibreRuntime(mod);

        /* THE WORKER, BEFORE THE MAP. Without it the worker 404s and
           the map never paints. */
        maplibregl.setWorkerUrl(maplibreWorkerUrl);

        const bounds = boundsOf(places, movements, variationPins);
        const center: [number, number] = bounds
          ? [
              (bounds.minLng + bounds.maxLng) / 2,
              (bounds.minLat + bounds.maxLat) / 2,
            ]
          : [10, 30];
        const zoom = bounds
          ? Math.max(
              1,
              Math.log2(360 / Math.max(1, bounds.maxLng - bounds.minLng)) - 2,
            )
          : 2;

        const style = (await basemapIsReachable())
          ? CARTO_VECTOR_STYLE_URL
          : (OSM_RASTER_STYLE as unknown as string);

        /*
           THE COUNTRIES TO SHADE (lib/countryShapes.ts).

           A country-level place is shaded as the whole country instead
           of a circle on its stored coordinate -- Jakarta for
           Indonesia, Beirut for Lebanon, a point in Kansas for the US.
           Each shape carries the place's id, so a click, the filter and
           the mark count treat it exactly like the circle it replaces.
           A failed fetch leaves every place a circle.
        */
        const wantedShapes = new Map<string, Record<string, unknown>>();
        for (const place of places) {
          const code = countryCodeToShade(place);
          if (code)
            wantedShapes.set(code, { name: place.name, placeId: place.id });
        }
        const countryShapes =
          wantedShapes.size > 0
            ? shapesFor(await loadCountryShapes(), wantedShapes)
            : [];
        if (cancelled) return;
        const shadedCodes = new Set(
          countryShapes.map((shape) => shape.properties.iso),
        );

        let instance: import("maplibre-gl").Map;
        try {
          instance = new maplibregl.Map({
            container: containerRef.current as HTMLDivElement,
            style,
            center,
            zoom,
            attributionControl: { compact: true },
            /*
               COOPERATIVE GESTURES.

               A map that swallows the scroll traps the reader on the
               picture and away from the page. Cooperative gestures mean
               the map only takes a scroll once the reader has clicked
               into it — and the page scrolls past it as ordinary
               content until then.
            */
            cooperativeGestures: true,
            transformRequest: basemapTransformRequest,
          });
          map = instance as unknown as { remove: () => void };
          mapRef.current = map;
        } catch {
          clearTimeout(watchdog);
          setStatus("error");
          return;
        }

        instance.on("load", () => {
          if (cancelled) return;
          clearTimeout(watchdog);

          /* THE SHADED COUNTRIES, under every other mark. */
          FEATURES_BY_SOURCE.countries = countryShapes;
          if (countryShapes.length > 0) {
            instance.addSource("countries", {
              type: "geojson",
              data: {
                type: "FeatureCollection",
                features: countryShapes,
              } as never,
            });
            instance.addLayer({
              id: "countries-area",
              type: "fill",
              source: "countries",
              paint: { "fill-color": ATLAS_MAP_TEAL, "fill-opacity": 0.18 },
            });
            instance.addLayer({
              id: "countries-outline",
              type: "line",
              source: "countries",
              paint: {
                "line-color": ATLAS_MAP_TEAL,
                "line-width": 1.5,
                "line-opacity": 0.8,
              },
            });
          }

          /* THE TEAL PLACES — an area at the source's precision. */
          const placeFeatures = places
            .filter(
              (place) =>
                typeof place.lat === "number" &&
                typeof place.lng === "number" &&
                // A shaded country is not drawn a second time as a circle.
                !shadedCodes.has(countryCodeToShade(place) ?? ""),
            )
            .map((place) => ({
              type: "Feature" as const,
              geometry: {
                type: "Point" as const,
                coordinates: [place.lng as number, place.lat as number],
              },
              properties: {
                name: place.name,
                // The place's ID, so the map can be narrowed to the
                // places the reader's filter leaves standing.
                placeId: place.id,
                isoCode: place.isoCode ?? "",
                entityType: place.entityType,
              },
            }));

          FEATURES_BY_SOURCE.places = placeFeatures;

          FEATURES_BY_SOURCE.places = placeFeatures;

          if (placeFeatures.length > 0) {
            instance.addSource("places", {
              type: "geojson",
              data: { type: "FeatureCollection", features: placeFeatures },
            });

            instance.addLayer({
              id: "places-area",
              type: "circle",
              source: "places",
              paint: {
                "circle-color": ATLAS_MAP_TEAL,
                "circle-opacity": 0.18,
                "circle-radius": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  2,
                  6,
                  5,
                  18,
                  8,
                  48,
                ],
                "circle-stroke-color": ATLAS_MAP_TEAL,
                "circle-stroke-width": 1.5,
                "circle-stroke-opacity": 0.8,
              },
            });
          }

          /* THE INK SQUARES — the venues. */
          const venueFeatures = places
            .filter(
              (place) =>
                typeof place.lat === "number" &&
                typeof place.lng === "number" &&
                place.entityType.toLowerCase() === "city",
            )
            .map((place) => ({
              type: "Feature" as const,
              geometry: {
                type: "Point" as const,
                coordinates: [place.lng as number, place.lat as number],
              },
              // The place's ID, so a click can be reported to the page.
              properties: { name: place.name, placeId: place.id },
            }));

          FEATURES_BY_SOURCE.venues = venueFeatures;

          if (venueFeatures.length > 0) {
            instance.addSource("venues", {
              type: "geojson",
              data: { type: "FeatureCollection", features: venueFeatures },
            });

            /*
               THE VENUES, AS INK SQUARES.

               A SQUARE, not a circle -- and a MapLibre `circle` layer
               cannot draw one, so the square is an IMAGE: a small ink
               square with the paper behind it, added to the map
               before the layer that uses it.

               The site's dish map names its venue layer
               `venues-squares` and draws a `circle`, so the two maps
               disagree about the same mark. This one draws the shape
               the KEY describes, because a key that says "square"
               over a round mark teaches the reader a lie.
            */
            instance.addImage("atlas-venue-square", atlasVenueSquareImage());

            instance.addLayer({
              id: "venues-squares",
              type: "symbol",
              source: "venues",
              layout: {
                "icon-image": "atlas-venue-square",
                "icon-allow-overlap": true,
                "icon-ignore-placement": true,
              },
            });
          }

          /*
             THE PINS, IN TWO KINDS — only where a source states the place.

             SOLID when the source names a town or a region, HOLLOW when
             the sources name only the country. A hollow ring stands in
             the country and claims no spot in it. `pinKind` decides, and
             the key says what each means.
          */
          const pinFeatures = originPinPlaces(places).map((place) => ({
            type: "Feature" as const,
            geometry: {
              type: "Point" as const,
              coordinates: [place.lng as number, place.lat as number],
            },
            // The place's ID, so a click can be reported to the page.
            properties: {
              name: place.name,
              placeId: place.id,
              pin: pinKind(place),
            },
          }));

          FEATURES_BY_SOURCE.origin = pinFeatures;

          if (pinFeatures.length > 0) {
            instance.addSource("origin", {
              type: "geojson",
              data: { type: "FeatureCollection", features: pinFeatures },
            });

            instance.addLayer({
              id: "country-only-pin",
              type: "circle",
              source: "origin",
              filter: ["==", ["get", "pin"], "hollow"],
              paint: {
                "circle-color": ATLAS_MAP_BG,
                "circle-radius": 5,
                "circle-stroke-color": ATLAS_MAP_TEAL,
                "circle-stroke-width": 2,
              },
            });
            instance.addLayer({
              id: "origin-halo",
              type: "circle",
              source: "origin",
              filter: ["==", ["get", "pin"], "solid"],
              paint: {
                "circle-color": ATLAS_MAP_TEAL,
                "circle-radius": 12,
                "circle-opacity": 0.3,
              },
            });
            instance.addLayer({
              id: "origin-pin",
              type: "circle",
              source: "origin",
              filter: ["==", ["get", "pin"], "solid"],
              paint: {
                "circle-color": ATLAS_MAP_INK,
                "circle-radius": 5,
                "circle-stroke-color": ATLAS_MAP_TEAL,
                "circle-stroke-width": 2.5,
              },
            });
          }

          /* THE RECORDED MOVEMENTS — curved ambient arcs between dishes. */
          const movementFeatures = movements.map((movement) => ({
            type: "Feature" as const,
            geometry: {
              type: "LineString" as const,
              coordinates: curvedArcCoordinates(
                [movement.from.lng, movement.from.lat],
                [movement.to.lng, movement.to.lat],
              ),
            },
            properties: {
              movementId: movement.id,
              relationshipName: movement.relationshipName,
            },
          }));

          FEATURES_BY_SOURCE.movements = movementFeatures;

          if (movementFeatures.length > 0) {
            instance.addSource("movements", {
              type: "geojson",
              data: { type: "FeatureCollection", features: movementFeatures },
            });

            instance.addLayer({
              id: "movements-lines",
              type: "line",
              source: "movements",
              paint: {
                "line-color": ATLAS_MAP_INK,
                "line-width": 1.1,
                "line-opacity": 0.16,
                "line-dasharray": [2, 2],
              },
            });

            instance.addSource("movements-focus", {
              type: "geojson",
              data: { type: "FeatureCollection", features: [] },
            });

            instance.addLayer({
              id: "movements-lines-focus",
              type: "line",
              source: "movements-focus",
              paint: {
                "line-color": ATLAS_MAP_TEAL,
                "line-width": 2.2,
                "line-opacity": 0.8,
              },
            });
          }

          /* THE DOCUMENTED DISH JOURNEYS — curved directional arcs + beats. */
          if (diffusionGraph) {
            instance.addImage("atlas-arc-chevron", atlasArcChevronImage());

            instance.addSource("journey-arcs", {
              type: "geojson",
              data: { type: "FeatureCollection", features: [] },
            });

            instance.addLayer({
              id: "journey-arcs-documented",
              type: "line",
              source: "journey-arcs",
              filter: ["==", ["get", "documented"], true],
              paint: {
                "line-color": ATLAS_MAP_ACCENT,
                "line-width": [
                  "case",
                  ["boolean", ["get", "selected"], false],
                  3.5,
                  ["boolean", ["get", "focused"], false],
                  2.4,
                  1.5,
                ],
                "line-opacity": [
                  "case",
                  ["boolean", ["get", "selected"], false],
                  0.98,
                  ["boolean", ["get", "focused"], false],
                  0.88,
                  0.32,
                ],
              },
            });

            instance.addLayer({
              id: "journey-arcs-uncertain",
              type: "line",
              source: "journey-arcs",
              filter: ["!=", ["get", "documented"], true],
              paint: {
                "line-color": ATLAS_MAP_INK,
                "line-width": [
                  "case",
                  ["boolean", ["get", "selected"], false],
                  3,
                  ["boolean", ["get", "focused"], false],
                  2,
                  1.3,
                ],
                "line-opacity": [
                  "case",
                  ["boolean", ["get", "selected"], false],
                  0.95,
                  ["boolean", ["get", "focused"], false],
                  0.75,
                  0.26,
                ],
                "line-dasharray": [4, 3],
              },
            });

            instance.addSource("journey-chevrons", {
              type: "geojson",
              data: { type: "FeatureCollection", features: [] },
            });

            instance.addLayer({
              id: "journey-chevrons",
              type: "symbol",
              source: "journey-chevrons",
              layout: {
                "icon-image": "atlas-arc-chevron",
                "icon-rotate": ["get", "bearing"],
                "icon-rotation-alignment": "map",
                "icon-allow-overlap": true,
                "icon-ignore-placement": true,
              },
            });

            instance.addSource("journey-beats", {
              type: "geojson",
              data: { type: "FeatureCollection", features: [] },
            });

            instance.addLayer({
              id: "journey-beats-circle",
              type: "circle",
              source: "journey-beats",
              paint: {
                "circle-color": ATLAS_MAP_ACCENT,
                "circle-radius": [
                  "case",
                  ["boolean", ["get", "selected"], false],
                  12,
                  ["boolean", ["get", "focused"], false],
                  10,
                  5,
                ],
                "circle-stroke-color": ATLAS_MAP_BG,
                "circle-stroke-width": 2,
              },
            });

            instance.addLayer({
              id: "journey-beats-numbers",
              type: "symbol",
              source: "journey-beats",
              filter: ["==", ["get", "focused"], true],
              layout: {
                "text-field": ["get", "stepLabel"],
                "text-size": 11,
                "text-allow-overlap": true,
                "text-ignore-placement": true,
              },
              paint: {
                "text-color": ATLAS_MAP_BG,
              },
            });
          }

          /* THE REGIONAL VARIATIONS — documented expressions of divergent dishes. */
          const variationFeatures = variationPins
            .filter(
              (pin) =>
                typeof pin.lat === "number" && typeof pin.lng === "number",
            )
            .map((pin) => ({
              type: "Feature" as const,
              geometry: {
                type: "Point" as const,
                coordinates: [pin.lng, pin.lat],
              },
              properties: {
                variationId: pin.id,
                dishSlug: pin.dishSlug,
                dishName: pin.dishName,
                label: pin.label,
              },
            }));

          FEATURES_BY_SOURCE.variations = variationFeatures;

          if (variationFeatures.length > 0) {
            instance.addSource("variations", {
              type: "geojson",
              data: {
                type: "FeatureCollection",
                features: variationFeatures,
              },
            });

            instance.addLayer({
              id: "variations-pins",
              type: "circle",
              source: "variations",
              paint: {
                "circle-color": ATLAS_MAP_ACCENT,
                "circle-radius": 6.5,
                "circle-stroke-color": ATLAS_MAP_BG,
                "circle-stroke-width": 2,
              },
            });
          }

          /*
             THE READER'S SWITCHES.

             The layers are switched on and off here, in the map,
             because what the map draws is the map's business.
             They cost no request: the data is already in the browser.
          */
          const visibility = (layer: AtlasLayer, visible: boolean) => {
            const ids: Record<AtlasLayer, string[]> = {
              associated: [
                "places-area",
                "countries-area",
                "countries-outline",
              ],
              venues: ["venues-squares"],
              movements: [
                "movements-lines",
                "movements-lines-focus",
                "journey-arcs-documented",
                "journey-arcs-uncertain",
                "journey-chevrons",
                "journey-beats-circle",
                "journey-beats-numbers",
              ],
              variations: ["variations-pins"],
            };
            for (const id of ids[layer]) {
              if (instance.getLayer(id)) {
                instance.setLayoutProperty(
                  id,
                  "visibility",
                  visible ? "visible" : "none",
                );
              }
            }
          };

          const activeLayersAtLoad = layersRef.current;
          visibility("associated", activeLayersAtLoad.includes("associated"));
          visibility("venues", activeLayersAtLoad.includes("venues"));
          visibility("movements", activeLayersAtLoad.includes("movements"));
          visibility("variations", activeLayersAtLoad.includes("variations"));

          /*
             THE SELECTION.

             Clicking a mark tells the PAGE which place was chosen,
             and the page renders the card -- because the card is
             TEXT, and text belongs in the HTML.

             The report is a DOM EVENT rather than a callback prop:
             a callback cannot cross Astro's island boundary (it
             arrives as null), and an event reaches the page's own
             script, which is the server's markup.
          */
          instance.on("click", (event: MapMouseEvent) => {
            /*
               THE MARK UNDER THE POINTER.

               `queryRenderedFeatures` asks the map what is drawn at
               the point, which is the honest question: the reader
               clicked the MAP, and the map knows what is there. It
               also means the click works on the area's larger circle,
               not only on the pin's few pixels.
            */
            const activeLayers = [
              "journey-beats-circle",
              "journey-chevrons",
              "journey-arcs-documented",
              "journey-arcs-uncertain",
              "movements-lines-focus",
              "variations-pins",
              "places-area",
              "venues-squares",
              "origin-pin",
              "country-only-pin",
              "movements-lines",
              "countries-area",
            ].filter((layerId) => Boolean(instance.getLayer(layerId)));
            const hits = instance.queryRenderedFeatures(event.point, {
              layers: activeLayers,
            });
            const hitProps = hits[0]?.properties;
            const beatId = hitProps?.beatId;
            const beatDish = hitProps?.dishSlug;
            if (typeof beatId === "string" && typeof beatDish === "string") {
              document.dispatchEvent(
                new CustomEvent("atlas:journey-beat-selected", {
                  detail: { beatId, dishSlug: beatDish },
                }),
              );
              return;
            }
            const edgeId = hitProps?.edgeId;
            if (typeof edgeId === "string") {
              document.dispatchEvent(
                new CustomEvent("atlas:journey-edge-selected", {
                  detail: { edgeId },
                }),
              );
              return;
            }
            const movementId = hitProps?.movementId;
            if (typeof movementId === "string") {
              document.dispatchEvent(
                new CustomEvent("atlas:connection-selected", {
                  detail: { movementId },
                }),
              );
              return;
            }
            const variationId = hitProps?.variationId;
            if (typeof variationId === "string") {
              document.dispatchEvent(
                new CustomEvent("atlas:variation-selected", {
                  detail: { variationId },
                }),
              );
              return;
            }
            const id = hitProps?.placeId;
            document.dispatchEvent(
              new CustomEvent("atlas:place-selected", {
                detail: { placeId: typeof id === "string" ? id : null },
              }),
            );
          });

          /*
             THE HOVER CURSOR.

             A mark that does something should say so under the
             pointer.
          */
          for (const layerId of [
            "journey-beats-circle",
            "journey-chevrons",
            "journey-arcs-documented",
            "journey-arcs-uncertain",
            "movements-lines-focus",
            "movements-lines",
            "variations-pins",
            "places-area",
            "venues-squares",
            "origin-pin",
            "country-only-pin",
            "countries-area",
          ]) {
            if (!instance.getLayer(layerId)) continue;
            instance.on("mouseenter", layerId, () => {
              instance.getCanvas().style.cursor = "pointer";
            });
            instance.on("mouseleave", layerId, () => {
              instance.getCanvas().style.cursor = "";
            });
          }

          setStatus("ready");
          instance.on("zoomend", () => {
            setZoomTick((tick) => tick + 1);
          });
          instance.on("moveend", () => {
            setZoomTick((tick) => tick + 1);
          });
        });
      })
      .catch(() => {
        if (cancelled) return;
        clearTimeout(watchdog);
        setStatus("error");
      });

    return () => {
      cancelled = true;
      clearTimeout(watchdog);
      if (map) {
        map.remove();
        mapRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
     THE MAP'S OWN COUNT, FOR THE GATE.

     The map publishes how many marks it draws, so a test can ask the
     map what it is showing rather than guessing from a screenshot.
     It is a COUNT and nothing else -- the page's data is not exposed
     through it.
  */
  useEffect(() => {
    const marks = (): number => {
      let total = 0;
      for (const sourceId of ["places", "countries", "venues", "origin"]) {
        const features = FEATURES_BY_SOURCE[sourceId];
        if (!features) continue;
        total += features.filter((feature) => {
          const placeId = feature.properties?.placeId;
          if (typeof placeId !== "string") return false;
          const standing = standingIds.current;
          return standing === null || standing.has(placeId);
        }).length;
      }
      return total;
    };
    const target = window as unknown as { __atlasMapMarks?: () => number };
    target.__atlasMapMarks = marks;
    return () => {
      delete target.__atlasMapMarks;
    };
  }, [visibleIds, status]);

  /*
     THE MAP STARTS FROM THE LIST, NOT FROM THE PAGE.

     The filter island runs at `client:load` and the map at
     `client:visible`, so the filter's FIRST report can arrive before
     the map is listening -- and a filtered list with an unfiltered
     map is a page that contradicts itself.

     So the map reads the standing places when it loads, rather than
     waiting to be told. The event is still the channel for later
     changes; this is the catch-up for the first one.
  */
  useEffect(() => {
    const onFiltered = (event: Event) => {
      const detail = (event as CustomEvent<{ placeIds: string[] }>).detail;
      const ids = detail?.placeIds;
      setVisibleIds(Array.isArray(ids) ? new Set(ids) : null);
    };
    document.addEventListener("atlas:places-filtered", onFiltered);
    // The catch-up: the filter's own state, read from the DOM it
    // controls -- the rows it has hidden are the rows that survive.
    const hidden = document.querySelectorAll<HTMLElement>(
      "[data-atlas-place][hidden]",
    ).length;
    const total =
      document.querySelectorAll<HTMLElement>("[data-atlas-place]").length;
    if (hidden > 0 && hidden < total) {
      const ids = new Set<string>();
      for (const row of document.querySelectorAll<HTMLElement>(
        "[data-atlas-place]",
      )) {
        if (row.hidden) continue;
        const id = row.getAttribute("data-atlas-place");
        if (id) ids.add(id);
      }
      setVisibleIds(ids);
    }
    return () => {
      document.removeEventListener("atlas:places-filtered", onFiltered);
    };
  }, []);

  /*
     THE LIST'S FILTER NARROWS THE MAP.

     The map and the list are one page: a reader who filters the list
     expects the map to narrow too, or the map is showing places the
     page says are not there.

     The filter reports the standing places through a document event
     -- the same channel the map uses to report a selection -- and
     the map re-sets its source's data to those places.

     The map is NOT rebuilt: only the data changes, so the reader
     keeps their pan and zoom, which is the thing they were doing
     when they typed.
  */
  useEffect(() => {
    const onFiltered = (event: Event) => {
      const detail = (event as CustomEvent<{ placeIds: string[] }>).detail;
      const ids = detail?.placeIds;
      setVisibleIds(Array.isArray(ids) ? new Set(ids) : null);
    };
    document.addEventListener("atlas:places-filtered", onFiltered);
    return () => {
      document.removeEventListener("atlas:places-filtered", onFiltered);
    };
  }, []);

  /*
     THE SOURCES, NARROWED.

     The map's three sources all carry places, so they are all
     narrowed the same way. The data is set on the SOURCE, not on the
     layers: a layer's paint is the reader's business (the switches),
     and its data is the filter's.
  */
  useEffect(() => {
    const instance = mapRef.current as unknown as
      | import("maplibre-gl").Map
      | undefined;
    if (!instance || status !== "ready") return;
    if (!visibleIds) return;

    const standing = (placeId: unknown): boolean =>
      typeof placeId === "string" && visibleIds.has(placeId);

    for (const sourceId of ["places", "countries", "venues", "origin"]) {
      const source = instance.getSource(sourceId) as
        | import("maplibre-gl").GeoJSONSource
        | undefined;
      if (!source || typeof source.setData !== "function") continue;
      const features = FEATURES_BY_SOURCE[sourceId];
      if (!features) continue;
      source.setData({
        type: "FeatureCollection",
        features: features.filter((feature) =>
          standing(feature.properties?.placeId),
        ),
      } as never);
    }
  }, [visibleIds, status]);

  /*
     THE READER'S SWITCHES, IN THE PAGE.

     The three switches are rendered by the PAGE, in the rail with the
     other controls -- the reader finds them there, not buried in the
     map. The map finds them by their marker and listens to them.

     They are the PAGE's markup rather than the island's, for the same
     reason the filter bar is: the switch is a CONTROL, and a control
     belongs in the document whether the map has loaded or not.
  */
  useEffect(() => {
    const switches = Array.from(
      document.querySelectorAll<HTMLInputElement>("[data-atlas-layer]"),
    );
    if (switches.length === 0) return;

    const readSwitches = () =>
      switches
        .map((box) => {
          const value = box.getAttribute("data-atlas-layer");
          if (
            value !== "associated" &&
            value !== "venues" &&
            value !== "movements" &&
            value !== "variations"
          ) {
            return null;
          }
          return {
            layer: value as AtlasLayer,
            checked: box.checked,
            defaultChecked: box.defaultChecked,
          };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

    // Preserve any layer switches the reader toggled before this
    // `client:visible` island mounted; only sync checkboxes from the
    // URL when the reader has not touched them yet.
    const resolved = resolveInitialAtlasLayers(
      typeof location === "undefined" ? "" : location.search,
      readSwitches(),
    );
    if (resolved.shouldSyncCheckboxes) {
      const wanted = new Set(resolved.layers);
      for (const box of switches) {
        const value = box.getAttribute("data-atlas-layer") as AtlasLayer | null;
        if (value) {
          const wantChecked = wanted.has(value);
          if (box.checked !== wantChecked) box.checked = wantChecked;
        }
      }
    }
    setLayers(resolved.layers);
    document.dispatchEvent(
      new CustomEvent("atlas:layers-changed", {
        detail: { layers: resolved.layers },
      }),
    );

    const onChange = () => {
      const next = readSwitches()
        .filter((entry) => entry.checked)
        .map((entry) => entry.layer);
      setLayers(next);
      document.dispatchEvent(
        new CustomEvent("atlas:layers-changed", {
          detail: { layers: next },
        }),
      );
    };

    for (const box of switches) box.addEventListener("change", onChange);
    return () => {
      for (const box of switches) box.removeEventListener("change", onChange);
    };
  }, []);

  /*
     THE SWITCHES, APPLIED WHEN THEY CHANGE.

     The map is built once — rebuilding it on every switch would throw
     away the reader's pan and zoom, which is the thing they were
     doing when they pressed the switch. So the layers are toggled,
     not rebuilt.
  */
  useEffect(() => {
    const instance = mapRef.current as unknown as
      | import("maplibre-gl").Map
      | undefined;
    if (!instance || status !== "ready") return;
    const ids: Record<AtlasLayer, string[]> = {
      associated: ["places-area", "countries-area", "countries-outline"],
      venues: ["venues-squares"],
      movements: [
        "movements-lines",
        "movements-lines-focus",
        "journey-arcs-documented",
        "journey-arcs-uncertain",
        "journey-chevrons",
        "journey-beats-circle",
        "journey-beats-numbers",
      ],
      variations: ["variations-pins"],
    };
    for (const layer of [
      "associated",
      "venues",
      "movements",
      "variations",
    ] as AtlasLayer[]) {
      for (const id of ids[layer]) {
        if (instance.getLayer(id)) {
          instance.setLayoutProperty(
            id,
            "visibility",
            layers.includes(layer) ? "visible" : "none",
          );
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers, status]);

  /*
     SPATIAL-TEMPORAL FOCUS EVENTS.

     The Era Ribbon, Place Card and Map stay synchronized over document
     CustomEvents so Astro island boundaries stay clean.
  */
  useEffect(() => {
    const onEra = (event: Event) => {
      const detail = (event as CustomEvent<{ eraId: string }>).detail;
      setActiveEra(detail?.eraId ?? ERA_ALL);
    };
    const onJourney = (event: Event) => {
      const detail = (event as CustomEvent<{ dishSlug: string | null }>).detail;
      const slug = detail?.dishSlug ?? null;
      setFocusedDishSlug(slug);
      setSelectedEdgeId(null);
      setSelectedBeatId(null);
      if (slug) {
        setSelectedPlaceId(null);
        setSelectedConnectionId(null);
      }
    };
    const onPlace = (event: Event) => {
      const detail = (event as CustomEvent<{ placeId: string | null }>).detail;
      setSelectedPlaceId(detail?.placeId ?? null);
      setFocusedDishSlug(null);
      setSelectedConnectionId(null);
      setSelectedEdgeId(null);
      setSelectedBeatId(null);
    };
    const onVariation = () => {
      setSelectedPlaceId(null);
      setFocusedDishSlug(null);
      setSelectedConnectionId(null);
      setSelectedEdgeId(null);
      setSelectedBeatId(null);
    };
    const onConnection = (event: Event) => {
      const detail = (event as CustomEvent<{ movementId: string | null }>)
        .detail;
      setSelectedConnectionId(detail?.movementId ?? null);
      setSelectedPlaceId(null);
      setFocusedDishSlug(null);
      setSelectedEdgeId(null);
      setSelectedBeatId(null);
    };
    const onEdge = (event: Event) => {
      const detail = (event as CustomEvent<{ edgeId: string | null }>).detail;
      setSelectedEdgeId(detail?.edgeId ?? null);
      setSelectedPlaceId(null);
      setSelectedConnectionId(null);
    };
    const onBeat = (event: Event) => {
      const detail = (
        event as CustomEvent<{ beatId: string | null; dishSlug?: string }>
      ).detail;
      setSelectedBeatId(detail?.beatId ?? null);
      setSelectedPlaceId(null);
      setSelectedConnectionId(null);
      setSelectedEdgeId(null);
      if (detail?.dishSlug) setFocusedDishSlug(detail.dishSlug);
    };

    document.addEventListener("atlas:era-changed", onEra);
    document.addEventListener("atlas:journey-selected", onJourney);
    document.addEventListener("atlas:place-selected", onPlace);
    document.addEventListener("atlas:variation-selected", onVariation);
    document.addEventListener("atlas:connection-selected", onConnection);
    document.addEventListener("atlas:journey-edge-selected", onEdge);
    document.addEventListener("atlas:journey-beat-selected", onBeat);
    document.addEventListener("atlas:journey-beat-focus", onBeat);
    return () => {
      document.removeEventListener("atlas:era-changed", onEra);
      document.removeEventListener("atlas:journey-selected", onJourney);
      document.removeEventListener("atlas:place-selected", onPlace);
      document.removeEventListener("atlas:variation-selected", onVariation);
      document.removeEventListener("atlas:connection-selected", onConnection);
      document.removeEventListener("atlas:journey-edge-selected", onEdge);
      document.removeEventListener("atlas:journey-beat-selected", onBeat);
      document.removeEventListener("atlas:journey-beat-focus", onBeat);
    };
  }, []);

  /*
     UPDATE FOCUS-ON-DEMAND ARCS, CHEVRONS & NUMBERED BEATS.
  */
  useEffect(() => {
    const instance = mapRef.current as unknown as
      | import("maplibre-gl").Map
      | undefined;
    if (!instance || status !== "ready") return;

    // 1. Cross-dish focused connections (touching selected place or clicked arc).
    const focusSource = instance.getSource("movements-focus") as
      | import("maplibre-gl").GeoJSONSource
      | undefined;
    if (focusSource && typeof focusSource.setData === "function") {
      let highlighted: AtlasMovement[] = [];
      if (selectedConnectionId) {
        const hit = movements.find((m) => m.id === selectedConnectionId);
        if (hit) highlighted = [hit];
      } else if (selectedPlaceId) {
        const place = places.find((p) => p.id === selectedPlaceId);
        if (place) highlighted = connectionsTouchingPlace(place, movements);
      }
      focusSource.setData({
        type: "FeatureCollection",
        features: highlighted.map((movement) => ({
          type: "Feature" as const,
          geometry: {
            type: "LineString" as const,
            coordinates: curvedArcCoordinates(
              [movement.from.lng, movement.from.lat],
              [movement.to.lng, movement.to.lat],
            ),
          },
          properties: {
            movementId: movement.id,
            relationshipName: movement.relationshipName,
          },
        })),
      } as never);
    }

    // 2. Dim background countries/places gently while inspecting a dish journey.
    if (instance.getLayer("countries-area")) {
      instance.setPaintProperty(
        "countries-area",
        "fill-opacity",
        focusedDishSlug ? 0.08 : 0.18,
      );
    }
    if (instance.getLayer("movements-lines")) {
      instance.setPaintProperty(
        "movements-lines",
        "line-opacity",
        focusedDishSlug ? 0.06 : selectedPlaceId ? 0.09 : 0.16,
      );
    }

    // 3. Documented dish journey arcs, chevrons, and numbered beats.
    if (!diffusionGraph) return;
    const { beats, edges, beatsById } = filterDiffusionForMap(
      diffusionGraph,
      activeEra,
      focusedDishSlug,
    );

    const arcFeatures: Array<{
      type: "Feature";
      geometry: { type: "LineString"; coordinates: [number, number][] };
      properties: Record<string, unknown>;
    }> = [];
    const chevronFeatures: Array<{
      type: "Feature";
      geometry: { type: "Point"; coordinates: [number, number] };
      properties: Record<string, unknown>;
    }> = [];

    for (const edge of edges) {
      const from = beatsById.get(edge.from);
      const to = beatsById.get(edge.to);
      if (
        !from ||
        !to ||
        typeof from.lat !== "number" ||
        typeof from.lng !== "number" ||
        typeof to.lat !== "number" ||
        typeof to.lng !== "number" ||
        isSamePlaceEdge(from, to)
      ) {
        continue;
      }
      const coords = curvedArcCoordinates(
        [from.lng, from.lat],
        [to.lng, to.lat],
      );
      const documented = edge.confidence === "documented";
      const isFocused = focusedDishSlug !== null || activeEra !== ERA_ALL;
      const isSelected = selectedEdgeId === edge.id;
      arcFeatures.push({
        type: "Feature",
        geometry: { type: "LineString", coordinates: coords },
        properties: {
          edgeId: edge.id,
          dishSlug: edge.dish,
          documented,
          focused: isFocused,
          selected: isSelected,
        },
      });
      if (documented && (isFocused || isSelected)) {
        const mid = arcMidpointAndBearing(coords);
        if (mid) {
          chevronFeatures.push({
            type: "Feature",
            geometry: { type: "Point", coordinates: mid.point },
            properties: {
              edgeId: edge.id,
              bearing: mid.bearing,
            },
          });
        }
      }
    }

    const arcsSource = instance.getSource("journey-arcs") as
      | import("maplibre-gl").GeoJSONSource
      | undefined;
    if (arcsSource && typeof arcsSource.setData === "function") {
      arcsSource.setData({
        type: "FeatureCollection",
        features: arcFeatures,
      } as never);
    }

    const chevronsSource = instance.getSource("journey-chevrons") as
      | import("maplibre-gl").GeoJSONSource
      | undefined;
    if (chevronsSource && typeof chevronsSource.setData === "function") {
      chevronsSource.setData({
        type: "FeatureCollection",
        features: chevronFeatures,
      } as never);
    }

    // Show numbered beats when a dish journey is focused, or quiet era dots when an era is selected.
    const beatFeatures: Array<{
      type: "Feature";
      geometry: { type: "Point"; coordinates: [number, number] };
      properties: Record<string, unknown>;
    }> = [];
    if (focusedDishSlug) {
      const journey = buildDishJourneyView(
        focusedDishSlug,
        diffusionGraph,
        activeEra,
      );
      const activeBeats = (journey?.beats ?? []).filter(
        (beat) =>
          beat.plotted &&
          beat.inActiveEra &&
          beat.lat !== null &&
          beat.lng !== null,
      );
      const spreadPositions = spreadOverlappingBeatPositionsByPixels(
        activeBeats,
        ([lng, lat]) => {
          const projected = instance.project([lng, lat]);
          return [projected.x, projected.y];
        },
        ([x, y]) => {
          const unprojected = instance.unproject([x, y]);
          return [unprojected.lng, unprojected.lat];
        },
        28,
      );
      for (const beat of activeBeats) {
        const coords = spreadPositions.get(beat.id) ?? [
          beat.lng as number,
          beat.lat as number,
        ];
        beatFeatures.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: coords },
          properties: {
            beatId: beat.id,
            dishSlug: focusedDishSlug,
            stepLabel: String(beat.stepNumber),
            focused: true,
            selected: selectedBeatId === beat.id,
          },
        });
      }
    } else if (activeEra !== ERA_ALL) {
      for (const beat of beats) {
        if (typeof beat.lat !== "number" || typeof beat.lng !== "number") {
          continue;
        }
        beatFeatures.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [beat.lng, beat.lat] },
          properties: {
            beatId: beat.id,
            dishSlug: beat.dish,
            stepLabel: "",
            focused: false,
            selected: selectedBeatId === beat.id,
          },
        });
      }
    }

    const beatsSource = instance.getSource("journey-beats") as
      | import("maplibre-gl").GeoJSONSource
      | undefined;
    if (beatsSource && typeof beatsSource.setData === "function") {
      beatsSource.setData({
        type: "FeatureCollection",
        features: beatFeatures,
      } as never);
    }
  }, [
    status,
    activeEra,
    focusedDishSlug,
    selectedPlaceId,
    selectedConnectionId,
    selectedEdgeId,
    selectedBeatId,
    zoomTick,
    diffusionGraph,
    movements,
    places,
  ]);

  /*
     GENTLE CAMERA FRAME WHEN FOCUSING A DISH JOURNEY.
     Respects prefers-reduced-motion (duration 0).
  */
  useEffect(() => {
    const instance = mapRef.current as unknown as
      | import("maplibre-gl").Map
      | undefined;
    if (!instance || status !== "ready" || !focusedDishSlug || !diffusionGraph)
      return;
    const journey = buildDishJourneyView(
      focusedDishSlug,
      diffusionGraph,
      activeEra,
    );
    const plotted = (journey?.beats ?? []).filter(
      (b) => b.plotted && b.inActiveEra && b.lat !== null && b.lng !== null,
    );
    if (plotted.length === 0) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (plotted.length === 1) {
      instance.easeTo({
        center: [plotted[0].lng as number, plotted[0].lat as number],
        zoom: 4.5,
        duration: reduced ? 0 : 400,
      });
      return;
    }
    const lngs = plotted.map((b) => b.lng as number);
    const lats = plotted.map((b) => b.lat as number);
    instance.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      {
        padding: 48,
        maxZoom: 5,
        duration: reduced ? 0 : 450,
      },
    );
  }, [focusedDishSlug, activeEra, status, diffusionGraph]);

  const hasDrawableVariations = variationPins.some(
    (pin) => Number.isFinite(pin.lat) && Number.isFinite(pin.lng),
  );
  if (places.length === 0 && movements.length === 0 && !hasDrawableVariations) {
    return (
      <div className="atlas-map__frame atlas-map__frame--empty">
        <p className="atlas-map__empty">{emptyText}</p>
      </div>
    );
  }

  return (
    <div className="atlas-map__frame">
      {/* THE "SKIP THE MAP" LINK COMES FIRST.

          COMPONENTS.md: "Skip the map" link first. It is the reader's
          way past a picture they do not need, and it points at the
          LIST — because the list is where every place is named, so
          skipping the map loses nothing. */}
      <a className="atlas-map__skip" href={`#${listId}`}>
        Skip the map
      </a>

      <div
        className="atlas-map__region"
        role="region"
        aria-label="Map of the places associated with the catalogue's dishes"
      >
        <div className="atlas-map__canvas-wrap">
          <div
            ref={containerRef}
            className={
              status === "ready"
                ? "atlas-map__canvas is-ready"
                : "atlas-map__canvas"
            }
          />
          {status === "loading" ? (
            <p className="atlas-map__note">{loadingText}</p>
          ) : null}
          {status === "error" ? (
            <p className="atlas-map__note">{fallbackText}</p>
          ) : null}
        </div>
      </div>

      <div className="atlas-map__credit">
        <a
          href="https://www.openstreetmap.org/copyright"
          rel="noopener noreferrer"
          target="_blank"
        >
          OpenStreetMap contributors
        </a>
      </div>
    </div>
  );
}
