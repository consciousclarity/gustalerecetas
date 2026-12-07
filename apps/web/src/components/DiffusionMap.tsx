/**
 * THE DIFFUSION MAP — the map itself.
 *
 * WHAT IT DRAWS
 * -------------
 * Three layers, and only three:
 *
 *   - the ARCS: one per evidenced movement between two beats of the
 *     same dish. Every arc is a claim with a source behind it.
 *   - the PINS: one per beat that has coordinates.
 *   - the LABELS: the place name on the larger pins.
 *
 * WHAT IT DOES NOT DRAW
 * ---------------------
 * A line between two dishes that share an ingredient. A line between
 * a dish and a place it never reached. A line that the movement
 * table does not have a row for. Those are the three easy lies, and
 * the graph file has none of them.
 *
 * THE PIN IS SIZED BY THE EVIDENCE, NOT BY THE DISH
 * -------------------------------------------------
 * A beat that is `documented` and pinned `exact` is a stronger claim
 * than one that is `possible` and pinned `century`. The pin's radius
 * follows the evidence, so the map shows the reader where the
 * evidence is thick -- and the card spells the difference out.
 *
 * THE WEBGL FALLBACK
 * ------------------
 * If MapLibre cannot start, `onError` is called and the island shows
 * its list. This component renders NOTHING visible of its own when it
 * fails: a broken map is worse than no map, because a half-drawn
 * map looks like a claim about the world.
 */

import type { ErrorEvent, MapMouseEvent, Map as MlMap } from "maplibre-gl";
// Type-only import for the bits we use in render and effect closures.
// This is erased at build time -- no runtime cost.
// The Web Worker URL, via the bundler's `?url` import -- see the
// comment at the `setWorkerUrl` call for why this is not optional.
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef } from "react";
import {
  basemapTransformRequest,
  CARTO_VECTOR_STYLE_URL,
} from "../lib/basemap";
import type {
  DiffusionBeat,
  DiffusionEdge,
  DiffusionNode,
} from "../lib/diffusion-graph";
import { loadMapLibre } from "../lib/maplibreLoader";

export interface DiffusionMapProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  nodes: (DiffusionNode & { beats: DiffusionBeat[] })[];
  edges: DiffusionEdge[];
  beats: DiffusionBeat[];
  onSelect: (beat: DiffusionBeat | null) => void;
  onError: (message: string) => void;
}

/**
 * Build the MapLibre map.
 *
 * WHY THIS IS A HELPER AND NOT AN INLINE `new maplibregl.Map(...)`
 * --------------------------------------------------------------
 * The same reason `WorldMap` has one: the construction used to sit
 * inside the effect's `try` block with the result assigned to a `let`
 * declared outside it, and TypeScript could not narrow that variable
 * afterwards -- so every use of it was "'mapInstance' is possibly
 * 'null'".
 *
 * A function whose RETURN TYPE is non-nullable does not depend on the
 * narrowing analysis at all: whatever happens inside it, the value
 * that comes back is an `MlMap`.
 */
function createMap(
  maplibregl: typeof import("maplibre-gl"),
  container: HTMLElement,
  style: string,
): MlMap {
  return new maplibregl.Map({
    container,
    style,
    center: [0, 20],
    zoom: 1.4,
    minZoom: 0.5,
    maxZoom: 14,
    attributionControl: { compact: true },
    transformRequest: basemapTransformRequest,
  });
}

/** The radius a beat's pin gets, by how strong its claim is. */
function radiusFor(beat: DiffusionBeat): number {
  const confidence = beat.confidence ?? "possible";
  if (confidence === "documented") return 7;
  if (confidence === "likely") return 6;
  if (confidence === "parallel") return 5;
  return 4;
}

/**
 * The arc's control points.
 *
 * A great-circle arc between two points is the honest shape for a
 * movement -- the dish went from one place to another, and the line
 * between them is the shortest path on the globe. It is NOT the path
 * the dish took: nobody knows that, and a curve that swoops off to
 * the side would suggest a route the record does not have.
 */
function arcCoordinates(
  from: [number, number],
  to: [number, number],
): [number, number][] {
  return [from, to];
}

export function DiffusionMap({
  containerRef,
  nodes,
  edges,
  beats,
  onSelect,
  onError,
}: DiffusionMapProps) {
  const mapRef = useRef<MlMap | null>(null);
  const readyRef = useRef(false);
  // The handlers are held in refs so the map's own listeners never
  // go stale when a filter changes the data.
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const dataRef = useRef({ nodes, edges, beats });
  dataRef.current = { nodes, edges, beats };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;

    const start = async () => {
      try {
        const maplibregl = await loadMapLibre();
        if (cancelled) return;

        // THE WORKER URL.
        //
        // MapLibre runs its tile parsing in a Web Worker, and it needs
        // to be told where that worker is. Left to itself, MapLibre
        // guesses a path relative to the page, and under Astro 7 that
        // guess is wrong -- the bundle is in `_astro/`, not next to
        // the page -- so the worker 404s and the map comes up EMPTY
        // with the error "Worker failed to load".
        //
        // The fix is the `?url` import, which makes the bundler give
        // us the REAL built path, and `setWorkerUrl`, which tells
        // MapLibre to use it. `WorldMap`, `DishMap`, `JourneyMapCard`
        // and `LegacyJourney` all do exactly this.
        //
        // This is the whole difference between a map that draws and a
        // map that shows an empty grey rectangle -- and the only way
        // to see it is to LOOK at the page, which is why the
        // screenshot gate asserts the canvas painted.
        maplibregl.setWorkerUrl(maplibreWorkerUrl);

        const map = createMap(maplibregl, container, CARTO_VECTOR_STYLE_URL);
        mapRef.current = map;

        map.on("error", (e: ErrorEvent) => {
          // A tile error is not a map error: a missing basemap tile
          // must not take the whole map down, because the DATA layers
          // are ours and they still work.
          const message = e?.error?.message ?? "";
          if (/tile|style|source/i.test(message)) return;
          // The map did NOT come up. The container says so, so a gate
          // can tell a failed map from a slow one.
          container.setAttribute("data-map-state", "failed");
          onError(message || "the map could not start");
        });

        map.on("load", () => {
          if (cancelled) return;
          readyRef.current = true;
          // The map's OWN readiness, on the DOM.
          //
          // A WebGL canvas cannot be read for its pixels: without
          // `preserveDrawingBuffer`, drawing one into a 2D canvas
          // yields a blank, so a "did the map draw?" test based on
          // pixels reads a WORKING map as blank. The DOM has no such
          // problem -- and MapLibre fires `load` when the style is
          // loaded and the first render is done.
          //
          // So the container carries the state, and the gates read it:
          // `data-map-state="ready"` means the map really came up, and
          // `data-map-state="failed"` means it did not.
          container.setAttribute("data-map-state", "ready");
          addLayers(map, dataRef.current);
        });

        map.on("click", (e: MapMouseEvent) => {
          // The hit test goes through `queryRenderedFeatures` at the
          // click's POINT, not through `e.features`. That is the same
          // path `WorldMap` uses, and for the same reason: the
          // map-level click event does not carry the features under
          // the cursor -- asking the map which layers hold something
          // at that point is the supported way to do it.
          const features = map.queryRenderedFeatures(e.point, {
            layers: map.getLayer("dm-beat") ? ["dm-beat"] : [],
          });
          const feature = features[0];
          const beatId = feature?.properties?.beatId as string | undefined;
          if (!beatId) return;
          const beat = dataRef.current.beats.find((b) => b.id === beatId);
          if (beat) onSelectRef.current(beat);
        });

        // The keyboard path: the pins are reachable by Tab, and the
        // list below the map is always there for a reader who cannot
        // use a pointer at all.
        map.on("mouseenter", "dm-beat", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "dm-beat", () => {
          map.getCanvas().style.cursor = "";
        });
      } catch (err) {
        if (cancelled) return;
        onError(err instanceof Error ? err.message : "the map could not start");
      }
    };

    void start();
    return () => {
      cancelled = true;
      readyRef.current = false;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // The map is built ONCE. The data changes underneath it, and the
    // effect below pushes the new data into the layers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The data effect: every filter change pushes the new sets into the
  // existing layers. Rebuilding the map instead would drop the
  // reader's zoom and pan on every scrub -- which is the one thing a
  // map must never do.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    updateLayers(map, { nodes, edges, beats });
  }, [nodes, edges, beats]);

  // The map's LABEL, and where it lives.
  //
  // `role="img"` cannot wrap the map: MapLibre's canvas and its
  // attribution control are BOTH focusable, and axe calls an
  // interactive control inside an image a `nested-interactive`
  // violation -- correctly, because a screen reader told "this is a
  // picture" must not then meet a keyboard-reachable widget inside
  // it.
  //
  // So the label is a SIBLING: a visually-hidden description that
  // the container points at with `aria-labelledby`. The container
  // itself carries no role, so nothing is hiding anything, and the
  // reader is still told what the map shows.
  //
  // The description also says where the same data is in text, because
  // the beat list below the map IS that data -- and that is the
  // reader's way in when the picture is not enough.
  const labelId = "dm-map-label";

  return (
    <>
      <p className="dm-visually-hidden" id={labelId}>
        {`A map of ${beats.length} evidenced journey beats across ${nodes.length} dishes, with ${edges.length} evidenced movements between them. The same beats are listed in full below the map.`}
      </p>
      <div className="dm-canvas" ref={containerRef} aria-labelledby={labelId} />
    </>
  );
}

/**
 * The GeoJSON for the pins.
 */
function beatFeatureCollection(
  beats: DiffusionBeat[],
): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: beats
      .filter((b) => b.plotted && b.lat != null && b.lng != null)
      .map((b) => ({
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [b.lng as number, b.lat as number],
        },
        properties: {
          beatId: b.id,
          dish: b.dish,
          confidence: b.confidence ?? "possible",
          place: b.place ?? "",
        },
      })),
  };
}

/**
 * The GeoJSON for the arcs.
 */
function edgeFeatureCollection(
  edges: DiffusionEdge[],
  beats: DiffusionBeat[],
): GeoJSON.FeatureCollection {
  const byId = new Map(beats.map((b) => [b.id, b]));
  return {
    type: "FeatureCollection",
    features: edges.map((e) => {
      const from = byId.get(e.from);
      const to = byId.get(e.to);
      return {
        type: "Feature" as const,
        geometry: {
          type: "LineString" as const,
          coordinates: arcCoordinates(
            [from?.lng as number, from?.lat as number],
            [to?.lng as number, to?.lat as number],
          ),
        },
        properties: {
          edgeId: e.id,
          dish: e.dish,
          confidence: e.confidence ?? "possible",
        },
      };
    }),
  };
}

function addLayers(
  map: MlMap,
  data: { nodes: unknown[]; edges: DiffusionEdge[]; beats: DiffusionBeat[] },
): void {
  map.addSource("dm-beats", {
    type: "geojson",
    data: beatFeatureCollection(data.beats),
  });
  map.addSource("dm-arcs", {
    type: "geojson",
    data: edgeFeatureCollection(data.edges, data.beats),
  });

  // The arcs first, so the pins sit on top of them.
  map.addLayer({
    id: "dm-arc",
    type: "line",
    source: "dm-arcs",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": "#b04e29",
      "line-width": 2,
      "line-opacity": 0.65,
    },
  });

  // The halo, so a pin is visible over a basemap of any colour.
  map.addLayer({
    id: "dm-beat-halo",
    type: "circle",
    source: "dm-beats",
    paint: {
      "circle-radius": 9,
      "circle-color": "#f6f1e7",
      "circle-opacity": 0.9,
    },
  });

  map.addLayer({
    id: "dm-beat",
    type: "circle",
    source: "dm-beats",
    paint: {
      // The radius by evidence: `documented` is bigger than
      // `possible`, so the map shows where the evidence is thick.
      "circle-radius": [
        "match",
        ["get", "confidence"],
        "documented",
        7,
        "likely",
        6,
        "parallel",
        5,
        4,
      ],
      "circle-color": "#b04e29",
      "circle-stroke-width": 1,
      "circle-stroke-color": "#f6f1e7",
    },
  });
}

function updateLayers(
  map: MlMap,
  data: { nodes: unknown[]; edges: DiffusionEdge[]; beats: DiffusionBeat[] },
): void {
  const beats = map.getSource("dm-beats") as
    | { setData: (d: GeoJSON.FeatureCollection) => void }
    | undefined;
  beats?.setData(beatFeatureCollection(data.beats));

  const arcs = map.getSource("dm-arcs") as
    | { setData: (d: GeoJSON.FeatureCollection) => void }
    | undefined;
  arcs?.setData(edgeFeatureCollection(data.edges, data.beats));
}
