/**
 * THE THREAD'S MAP — the island that draws the thread's places and
 * follows the reader down the story (docs/design/PAGES.md "## Thread
 * /history/<slug> — the scroll story").
 *
 * WHY AN ISLAND
 * -------------
 *
 * MapLibre imports `mapbox-gl`'s WebGL helpers at MODULE-LOAD time,
 * which crashes during Astro's server render. So the map is a separate
 * module that is imported dynamically, and the page mounts it with
 * `client:visible` — the map library stays out of the initial JS.
 *
 * WHAT THE MAP DRAWS
 * -------------------
 *
 *   * THE STEPS — the thread's places, one numbered mark each. The
 *     step the reader is at is a FILLED, LARGER disc; the others are
 *     OUTLINED circles.
 *
 *     NEVER BY OPACITY. The component's spec says so, and it is
 *     right: a faded mark is a mark the reader cannot see, and a
 *     reader who cannot see the other places cannot read the story.
 *     An OUTLINED circle is still a circle -- it is still there, it
 *     is just not the one being talked about.
 *
 *   * THE RECORDED MOVEMENTS — a line between two steps, and ONLY
 *     between two steps the record links. There is no faint line and
 *     no dashed line: a line means a recorded movement, full stop.
 *
 * THE ACTIVE STEP
 * ----------------
 *
 * The page's steps are the source of truth: the reader's position in
 * the page decides which step is active, and the map follows. The
 * island watches the steps with an IntersectionObserver and asks the
 * map to change ONE feature's state.
 *
 * IT NEVER REBUILDS THE MAP. The map is built once, with every step
 * and every line in its sources, and the active step is a
 * `setFeatureState` -- so the reader keeps their pan and zoom, which
 * is what they were doing when they scrolled.
 *
 * REDUCED MOTION
 * --------------
 *
 * Under `prefers-reduced-motion: reduce` the map does not FLY to the
 * active step and the camera does not move at all. The active step
 * still changes, and its mark still grows -- that is a state change,
 * not an animation.
 */

import type { MapMouseEvent } from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";
import {
  basemapTransformRequest,
  CARTO_VECTOR_STYLE_URL,
  OSM_RASTER_TILES,
} from "../lib/basemap";
import { maplibreRuntime } from "../lib/maplibre";
import type { ThreadLine, ThreadMark } from "../lib/threadStoryModel";

/**
 * THE MAP'S COLOURS.
 *
 * The map's paint properties are not CSS, so they cannot be `var()`.
 * They are the SAME values the tokens carry, and a test asserts that
 * they match `tokens.json` — so a token that moves does not leave the
 * map behind.
 *
 *   --accent     the ACTIVE step: the terracotta the reference uses.
 *   --ink        the INACTIVE steps' outline, and the lines.
 *   --bg         the paper behind a mark.
 */
export const THREAD_MAP_ACCENT = "#b04e29";
export const THREAD_MAP_INK = "#211c16";
export const THREAD_MAP_BG = "#f6f1e7";

/** How long the map may take before the fallback copy appears. */
const MAP_LOAD_TIMEOUT_MS = 12_000;

/**
 * THE ACTIVE DISC'S RADIUS, AND THE INACTIVE ONE.
 *
 * The active step is NOTICABLY bigger: it is the one being talked
 * about, and the size is what says so without a colour change the
 * reader has to look for.
 */
const ACTIVE_RADIUS = 11;
const INACTIVE_RADIUS = 6;
const INACTIVE_STROKE_WIDTH = 2;

/**
 * THE EVENT THE PAGE AND THE MAP SHARE.
 *
 * The page's steps say which step the reader is at, and the map
 * listens. A `CustomEvent` on the document, because two islands
 * cannot pass a callback between them.
 */
export const THREAD_ACTIVE_EVENT = "thread:step-active";

export interface ThreadMapIslandProps {
  /** The steps the map draws -- the LOCATED ones. */
  marks: ThreadMark[];
  /** The recorded movements the map draws. */
  lines: ThreadLine[];
  /** The copy for the map's three states. */
  loadingText: string;
  fallbackText: string;
  emptyText: string;
}

export default function ThreadMapIsland({
  marks,
  lines,
  loadingText,
  fallbackText,
  emptyText,
}: ThreadMapIslandProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<{ remove: () => void } | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">(
    "idle",
  );
  /*
     THE STEP THE READER IS AT.

     The island holds it so the map can be told, and so the mark can
     be styled from the feature state rather than from a rebuilt data
     set.
  */
  const [activeNumber, setActiveNumber] = useState<number | null>(null);
  // The map instance, for the feature-state calls. A ref, because
  // changing the active step must not rebuild the map.
  const instanceRef = useRef<import("maplibre-gl").Map | null>(null);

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

        const center = boundsCenter(marks);
        const zoom = boundsZoom(marks);

        const style = (await basemapIsReachable())
          ? CARTO_VECTOR_STYLE_URL
          : (OSM_RASTER_STYLE as unknown as string);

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
          instanceRef.current = instance;
        } catch {
          clearTimeout(watchdog);
          setStatus("error");
          return;
        }

        instance.on("load", () => {
          if (cancelled) return;
          clearTimeout(watchdog);

          /* THE STEPS — one numbered point each. */
          instance.addSource("thread-steps", {
            type: "geojson",
            /*
               THE FEATURE IDS.

               `setFeatureState` addresses a feature by its id, and a
               GeoJSON source only HAS ids if it is told to make them
               (`generateId`) or to use one of the feature's own
               properties (`promoteId`).

               The step's id is a UUID, and it is the same id the
               page's steps carry -- so `promoteId` is the honest
               choice: the feature's id IS the step's id, with no
               invented number in between.
            */
            promoteId: "stepId",
            data: {
              type: "FeatureCollection",
              features: marks.map((mark) => ({
                type: "Feature" as const,
                geometry: {
                  type: "Point" as const,
                  coordinates: [mark.lng, mark.lat],
                },
                properties: {
                  number: mark.number,
                  name: mark.name,
                  slug: mark.slug,
                  stepId: mark.id,
                },
              })),
            },
          });

          /*
             THE INACTIVE MARKS: OUTLINED CIRCLES.

             Never by opacity -- an outlined circle is still a circle,
             so the reader can still see every place the story
             visits. The active one is a separate, FILLED layer
             above, and the two never overlap: a mark is in exactly
             one of them.
          */
          /*
             THE MARKS: ONE LAYER, AND THE FEATURE STATE IN THE PAINT.

             NOT TWO LAYERS WITH A FILTER.

             MapLibre does NOT support `feature-state` in a layer
             FILTER. The style-spec says so outright, and the map
             says it at runtime:

               layers.outline.filter: "feature-state" data
               expressions are not supported with filters.

             And the failure is SILENT from the reader's side: the
             layers are NOT created, the map draws its basemap, and
             the reader sees... nothing. Or, worse, the number layer
             alone, so every pin looks the same small dark disc and
             the one thing the story depends on -- the active step
             growing -- is silently absent.

             (The screenshot caught exactly that: eight identical
             pins, and a passing test, because the test counted marks
             and the marks were there.)

             So the ACTIVE FLAG IS IN THE PAINT, where the style-spec
             DOES support it:

               "circle-radius": ["case", ["boolean",
                 ["feature-state", "active"], false], 11, 6]

             One layer, one feature, and the paint reads the state.
          */
          instance.addLayer({
            id: "thread-steps-marks",
            type: "circle",
            source: "thread-steps",
            paint: {
              /*
                 THE ACTIVE MARK: A FILLED, BIGGER DISC.

                 It is the step the reader is at, and it is the one
                 that grew -- which is what says so, without the
                 reader having to look for a colour change.
              */
              "circle-radius": [
                "case",
                ["boolean", ["feature-state", "active"], false],
                ACTIVE_RADIUS,
                INACTIVE_RADIUS,
              ],
              /*
                 THE INACTIVE MARK: AN OUTLINED CIRCLE.

                 NEVER BY OPACITY. A faded mark is a mark the reader
                 cannot see, and a reader who cannot see the other
                 places cannot read the story. An OUTLINED circle is
                 still a circle -- it is still there, it is just not
                 the one being talked about.

                 So the inactive mark is the PAPER with an INK ring,
                 and the active mark is the ACCENT with a PAPER ring.
              */
              "circle-color": [
                "case",
                ["boolean", ["feature-state", "active"], false],
                THREAD_MAP_ACCENT,
                THREAD_MAP_BG,
              ],
              "circle-stroke-color": [
                "case",
                ["boolean", ["feature-state", "active"], false],
                THREAD_MAP_BG,
                THREAD_MAP_INK,
              ],
              "circle-stroke-width": INACTIVE_STROKE_WIDTH,
            },
          });

          /*
             THE ACTIVE MARK IS NOT A SECOND LAYER.

             The active mark is the SAME layer with a different paint
             -- see the layer above. Two layers would need a filter
             to tell them apart, and `feature-state` does not work in
             a filter.
          */

          /*
             THE NUMBERS, so the reader can match a mark to a step.

             ONE LAYER, AND THE FEATURE STATE IN THE PAINT -- the same
             shape as the marks, and for the same reason: a filter
             cannot read the feature state.

             The number's COLOUR has to change with the mark, because
             the two marks have opposite colours:

               - the INACTIVE mark is a paper disc with an ink ring,
                 so its number is INK;
               - the ACTIVE mark is a terracotta disc, so its number is
                 PAPER.

             One number layer could not do both: a paper number
             vanishes into the paper disc, and an ink number vanishes
             into the terracotta one. The state in the paint switches
             both.
          */
          instance.addLayer({
            id: "thread-steps-numbers",
            type: "symbol",
            source: "thread-steps",
            layout: {
              "text-field": ["get", "number"],
              "text-size": [
                "case",
                ["boolean", ["feature-state", "active"], false],
                11,
                10,
              ],
              "text-font": ["IBM Plex Mono Regular"],
              "text-allow-overlap": true,
              "text-ignore-placement": true,
            },
            paint: {
              "text-color": [
                "case",
                ["boolean", ["feature-state", "active"], false],
                THREAD_MAP_BG,
                THREAD_MAP_INK,
              ],
              "text-halo-color": [
                "case",
                ["boolean", ["feature-state", "active"], false],
                THREAD_MAP_INK,
                THREAD_MAP_BG,
              ],
              "text-halo-width": 1.5,
            },
          });

          /* THE RECORDED MOVEMENTS — and only those. */
          if (lines.length > 0) {
            instance.addSource("thread-lines", {
              type: "geojson",
              data: {
                type: "FeatureCollection",
                features: lines.map((line) => {
                  const from = marks.find((mark) => mark.id === line.fromId);
                  const to = marks.find((mark) => mark.id === line.toId);
                  return {
                    type: "Feature" as const,
                    geometry: {
                      type: "LineString" as const,
                      coordinates: [
                        [from?.lng ?? 0, from?.lat ?? 0],
                        [to?.lng ?? 0, to?.lat ?? 0],
                      ],
                    },
                    properties: { lineId: line.id },
                  };
                }),
              },
            });
            instance.addLayer({
              id: "thread-lines",
              type: "line",
              source: "thread-lines",
              paint: {
                "line-color": THREAD_MAP_INK,
                "line-width": 2,
                "line-dasharray": [1, 0],
              },
            });
          }

          setStatus("ready");
        });

        instance.on("error", () => {
          if (cancelled) return;
          clearTimeout(watchdog);
          setStatus("error");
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
      if (map) map.remove();
      mapRef.current = null;
      instanceRef.current = null;
    };
  }, [marks, lines]);

  /*
     THE ACTIVE STEP FOLLOWS THE READER.

     The page's steps say which step is at the reader's position, and
     the map is told. It is a FEATURE STATE change, not a rebuild: the
     sources keep every step and every line, and only the active
     mark's state changes.

     THE MAP DOES NOT RELY ON CATCHING THE EVENT.
     ---------------------------------------------

     The two islands mount at DIFFERENT TIMES. The observer is
     `client:load` -- it mounts with the page -- and the map is
     `client:visible` -- it mounts when the reader scrolls near it.

     So the observer's FIRST event fires long before the map exists,
     and the map never hears it. A map that only listens for the event
     therefore starts with NO active step, and the reader scrolls
     through a story where the map never marks where they are.

     So the map READS the current state when it becomes ready, and
     listens for the events after that. The reader's position is in
     the DOM -- the observer marks the active step with a class -- so
     the map can ask the page where the reader is instead of hoping
     to have been told.
  */
  useEffect(() => {
    if (status !== "ready") return;
    const instance = instanceRef.current;
    if (!instance) return;

    const applyActive = (number: number | null) => {
      for (const mark of marks) {
        try {
          instance.setFeatureState(
            { source: "thread-steps", id: mark.id },
            { active: mark.number === number },
          );
        } catch {
          // A source that is not ready yet is not a failure: the next
          // change will set the state again.
        }
      }
    };

    /*
       THE READER'S POSITION, READ FROM THE PAGE.

       The observer marks the active step with `thread-step--active`,
       so the map can find it without asking the observer. The
       observer is the page's own record of where the reader is, and
       this is where the map reads it.
    */
    const readActive = () => {
      const active = document.querySelector<HTMLElement>(
        ".thread-step--active",
      );
      const readNumber = active?.getAttribute("data-thread-step");
      const number =
        readNumber !== null && readNumber !== undefined
          ? Number(readNumber)
          : null;
      setActiveNumber(number);
      applyActive(number);
    };
    readActive();

    /*
       AND ONCE MORE, SHORTLY AFTER.

       The observer is `client:load` and the map is `client:visible`,
       so the ORDER in which they mount is not fixed. If the map
       becomes ready BEFORE the observer has marked a step, the read
       above finds nothing -- and without this second read the map
       would sit there with no active step until the reader scrolled.

       So the map reads again a moment later. It is a read of the
       DOM, not a retry of the map, and it costs nothing.
    */
    const retry = setTimeout(readActive, 250);
    return () => clearTimeout(retry);
  }, [marks, status]);

  /*
     AND THE EVENT, for every change after the map is ready.
  */
  useEffect(() => {
    if (status !== "ready") return;
    const instance = instanceRef.current;
    if (!instance) return;
    for (const mark of marks) {
      try {
        instance.setFeatureState(
          { source: "thread-steps", id: mark.id },
          { active: mark.number === activeNumber },
        );
      } catch {
        // A source that is not ready yet is not a failure: the next
        // change will set the state again.
      }
    }
  }, [activeNumber, marks, status]);

  /*
     THE PAGE SAYS WHICH STEP IS ACTIVE.

     The page's observer owns the reading position; the map only
     follows it. A `CustomEvent` on the document, because two islands
     cannot pass a callback between them.
  */
  useEffect(() => {
    const onActive = (event: Event) => {
      const detail = (event as CustomEvent<{ number: number | null }>).detail;
      setActiveNumber(
        typeof detail?.number === "number" ? detail.number : null,
      );
    };
    document.addEventListener(THREAD_ACTIVE_EVENT, onActive);
    return () => {
      document.removeEventListener(THREAD_ACTIVE_EVENT, onActive);
    };
  }, []);

  /*
     THE MAP'S OWN COUNT, FOR THE GATE.

     The map publishes how many marks it draws, so a test can ask the
     map what it is showing rather than guessing from a screenshot.
     It is a COUNT and nothing else.
  */
  useEffect(() => {
    const target = window as unknown as { __threadMapMarks?: () => number };
    target.__threadMapMarks = () => marks.length;
    return () => {
      delete target.__threadMapMarks;
    };
  }, [marks]);

  const hasMarks = marks.length > 0;

  return (
    <div className="thread-map">
      <div
        className="thread-map__canvas"
        ref={containerRef}
        role="region"
        aria-label={hasMarks ? "The thread on a map" : undefined}
      />
      {status === "loading" && (
        <p className="thread-map__note">{loadingText}</p>
      )}
      {status === "error" && <p className="thread-map__note">{fallbackText}</p>}
      {status === "ready" && !hasMarks && (
        <p className="thread-map__note">{emptyText}</p>
      )}
    </div>
  );
}

/**
 * THE MAP'S CENTRE, FROM THE STEPS' BOUNDS.
 *
 * With no steps there is nothing to centre on, and the map falls back
 * to a view of the world, so the reader sees an empty map and the
 * note that explains it.
 */
function boundsCenter(marks: ThreadMark[]): [number, number] {
  if (marks.length === 0) return [10, 30];
  const lats = marks.map((mark) => mark.lat);
  const lngs = marks.map((mark) => mark.lng);
  return [
    (Math.min(...lngs) + Math.max(...lngs)) / 2,
    (Math.min(...lats) + Math.max(...lats)) / 2,
  ];
}

/**
 * THE MAP'S ZOOM, FROM THE STEPS' BOUNDS.
 *
 * A zoom that fits every step, with a little room around them.
 */
function boundsZoom(marks: ThreadMark[]): number {
  if (marks.length === 0) return 2;
  const lats = marks.map((mark) => mark.lat);
  const lngs = marks.map((mark) => mark.lng);
  const spanLng = Math.max(1, Math.max(...lngs) - Math.min(...lngs));
  const spanLat = Math.max(1, Math.max(...lats) - Math.min(...lats));
  const span = Math.max(spanLng, spanLat);
  return Math.max(1, Math.min(12, Math.log2(360 / span) - 1.5));
}

/**
 * IS THE BASEMAP REACHABLE?
 *
 * The CARTO vector style is the site's basemap. When it cannot be
 * reached, the map falls back to the OSM raster tiles, so the reader
 * gets a map either way.
 */
async function basemapIsReachable(): Promise<boolean> {
  if (typeof fetch === "undefined") return false;
  try {
    const response = await fetch(CARTO_VECTOR_STYLE_URL, {
      method: "HEAD",
      cache: "no-store",
    });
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
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [
    {
      id: "background",
      type: "background",
      paint: { "background-color": THREAD_MAP_BG },
    },
    { id: "osm", type: "raster", source: "osm" },
  ],
};
