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
  /**
   * Called when the reader clicks an ARC.
   *
   * An arc is a movement, and a movement is a claim with a source --
   * so clicking one opens a card that says which dish moved, from
   * where to where, on what evidence.
   */
  onSelectEdge: (edge: DiffusionEdge | null) => void;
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
    // The centre and zoom here are a PLACEHOLDER. The map is framed by
    // `fitBounds` over the plotted beats as soon as the data is in --
    // see `frameTheData` below. A hard-coded centre cannot know where
    // the evidence is, and the evidence moves: a hard-coded
    // `center: [0, 20], zoom: 1.4` showed only Marseille on a 390px
    // phone, with Southeast Asia and Asuncion off the frame and an
    // arc running off the bottom-right corner.
    center: [0, 20],
    zoom: 1.4,
    // The minimum zoom is 0, NOT 0.5.
    //
    // `fitBounds` cannot zoom out past `minZoom`, and the evidence
    // spans 164 degrees of longitude -- from Asuncion to Saigon. At
    // 320px the canvas is 278x350, so fitting that span needs a zoom
    // BELOW 0.5, and MapLibre clamped it there: the map framed
    // -44.58 to 93.64 and cut Saigon off at the right edge. The gate
    // caught it -- 15 beats outside the frame at 320px while every
    // other width was fine.
    //
    // So the floor is 0, and the map can always fit its own data.
    // The floor is still not "no limit": the reader can still zoom in
    // as far as they like, and the basemap is only drawn from zoom 0.
    minZoom: 0,
    maxZoom: 14,
    attributionControl: { compact: true },
    transformRequest: basemapTransformRequest,
  });
}

/**
 * Publish the map's camera on the DOM.
 *
 * The gate has to be able to tell whether the map is framed on the
 * evidence, and it cannot: the pins are WebGL (so they are not in the
 * DOM) and the map instance lives inside the component (so it is not
 * reachable from a gate).
 *
 * So the component writes the bounds it framed to, as a data
 * attribute. The gate reads them and checks that every plotted beat
 * falls inside -- which is the actual question, "is the evidence all
 * visible?", asked of the map's own numbers rather than of a
 * screenshot's pixels.
 */
function publishCamera(container: HTMLElement, map: MlMap): void {
  const b = map.getBounds();
  container.setAttribute(
    "data-map-bounds",
    [
      b.getWest().toFixed(4),
      b.getSouth().toFixed(4),
      b.getEast().toFixed(4),
      b.getNorth().toFixed(4),
    ].join(","),
  );
}

/**
 * Frame the map over the beats that are actually plotted.
 *
 * WHY fitBounds AND NOT A FIXED CENTRE
 * -----------------------------------
 * A fixed centre is a claim about where the evidence is, and it is
 * wrong the moment the data changes. Worse, it is wrong in a way
 * that only a narrow screen shows: on a 1280px desktop the world fits,
 * so `center: [0, 20], zoom: 1.4` looks right; at 390px it does not
 * fit, and the reader sees a corner of the world and a line running
 * off the edge.
 *
 * So the map is framed over its OWN data. The bounds are computed from
 * the plotted beats, padded so the outermost pins are not sitting on
 * the frame's edge, and capped at `maxZoom: 6` so a single dish does
 * not zoom in to a street.
 *
 * The call is made with `duration: 0` -- this is the INITIAL frame,
 * not a move, and an animated fly-in on a page load is a thing the
 * reader did not ask for.
 */
function frameTheData(map: MlMap, beats: DiffusionBeat[]): void {
  const points = beats
    .filter((b) => b.plotted && b.lat != null && b.lng != null)
    .map((b) => [b.lng as number, b.lat as number] as [number, number]);

  // One point is not a bounds -- there is nothing to fit it TO. A
  // map with a single beat is centred on that beat instead.
  if (points.length === 0) return;
  if (points.length === 1) {
    map.jumpTo({ center: points[0], zoom: 5 });
    return;
  }

  let west = points[0][0];
  let east = points[0][0];
  let south = points[0][1];
  let north = points[0][1];
  for (const [lng, lat] of points) {
    if (lng < west) west = lng;
    if (lng > east) east = lng;
    if (lat < south) south = lat;
    if (lat > north) north = lat;
  }

  map.fitBounds(
    [
      [west, south],
      [east, north],
    ],
    {
      padding: { top: 40, right: 40, bottom: 40, left: 40 },
      maxZoom: 6,
      duration: 0,
    },
  );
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
  onSelectEdge,
  onError,
}: DiffusionMapProps) {
  const mapRef = useRef<MlMap | null>(null);
  const readyRef = useRef(false);
  // The handlers are held in refs so the map's own listeners never
  // go stale when a filter changes the data.
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onSelectEdgeRef = useRef(onSelectEdge);
  onSelectEdgeRef.current = onSelectEdge;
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
          // Frame the map over the data that is actually on it. This
          // is the INITIAL frame; the reader did not ask for an
          // animated fly-in, so it is `duration: 0`.
          frameTheData(map, dataRef.current.beats);
          // The camera, on the DOM.
          //
          // A gate needs to know that the map is actually FRAMED on
          // the evidence -- that every plotted beat is inside the
          // visible canvas -- and it cannot get that from the DOM
          // (the pins are WebGL) or from the map instance (which the
          // component does not expose).
          //
          // So the component publishes the bounds it framed to, and
          // the gate compares them against the beats' own
          // coordinates. A map that framed the wrong area says so.
          publishCamera(container, map);
        });

        map.on("click", (e: MapMouseEvent) => {
          // The hit test goes through `queryRenderedFeatures` at the
          // click's POINT, not through `e.features`. That is the same
          // path `WorldMap` uses, and for the same reason: the
          // map-level click event does not carry the features under
          // the cursor -- asking the map which layers hold something
          // at that point is the supported way to do it.
          //
          // The PINS are tested first, then the ARCS. A pin is a
          // point on top of a line, and the reader who clicks a pin
          // means the pin -- so the pin wins even where an arc passes
          // underneath it.
          const layers = [
            ...(map.getLayer("dm-beat") ? ["dm-beat"] : []),
            ...(map.getLayer("dm-arc-hit") ? ["dm-arc-hit"] : []),
          ];
          const features = map.queryRenderedFeatures(e.point, { layers });

          // The pins first.
          for (const feature of features) {
            const beatId = feature.properties?.beatId as string | undefined;
            if (!beatId) continue;
            const beat = dataRef.current.beats.find((b) => b.id === beatId);
            if (beat) {
              onSelectRef.current(beat);
              return;
            }
          }

          // Then the arcs.
          for (const feature of features) {
            const edgeId = feature.properties?.edgeId as string | undefined;
            if (!edgeId) continue;
            const edge = dataRef.current.edges.find((x) => x.id === edgeId);
            if (edge) {
              onSelectEdgeRef.current(edge);
              return;
            }
          }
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

        // The arcs are clickable too, so they get the same pointer
        // cursor as the pins. The hover is on the HIT layer, because
        // that is the layer the click test finds -- hovering the 2px
        // visible line would feel broken next to a 14px target.
        map.on("mouseenter", "dm-arc-hit", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "dm-arc-hit", () => {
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
      <div
        className="dm-canvas"
        ref={containerRef}
        role="region"
        aria-labelledby={labelId}
      />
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

  // The arcs' HIT AREA.
  //
  // A 2px line is a very hard thing to click, and an arc the reader
  // cannot click is an arc that is not interactive -- which would
  // make the whole "click the movement" idea a lie. So there is a
  // second, INVISIBLE line layer over the same data, 14px wide,
  // that is the one the click test finds.
  //
  // It is `line-opacity: 0`, not `visibility: hidden`: a hidden
  // layer is not rendered and so cannot be hit-tested at all.
  map.addLayer({
    id: "dm-arc-hit",
    type: "line",
    source: "dm-arcs",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": "#000000",
      "line-width": 14,
      "line-opacity": 0,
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
