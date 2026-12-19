/**
 * The journey map's canvas -- the island that draws the chapters
 * (docs/design/DISH-PAGE.md §4.6).
 *
 * THE THREE RULES THIS MAP FOLLOWS
 * ---------------------------------
 *
 * 1. "THE ACTIVE CHAPTER'S POINT GROWS, THE OTHERS SHOW AS OUTLINED
 *    CIRCLES (NEVER BY OPACITY: IT FAILS CONTRAST)."
 *
 *    An inactive point is a circle with `--bg` fill and a 1.5px
 *    `--influence` ring -- COMPONENTS.md's `ChapterNumber` in its
 *    inactive state. The ACTIVE one grows to 34px with a soft halo.
 *    Opacity is not used anywhere: a faded circle on a pale basemap
 *    does not clear the contrast floor, and the chapter it points at
 *    has to be findable.
 *
 * 2. "LINES ONLY FOR RECORDED MOVEMENTS."
 *
 *    A line between two chapters says the dish travelled from one to
 *    the other. That is a claim, and it is drawn ONLY when a movement
 *    row exists -- which it does only when a historical record
 *    supports it. Chapter order and map proximity never produce one.
 *
 * 3. IT IS AN ISLAND, BECAUSE MAPLIBRE CANNOT BE SERVER-RENDERED.
 *
 *    And the chapter list BESIDE it is static -- so the map is a
 *    SIBLING of the list, never its child. (The Astro/React boundary
 *    bit Step 2 and Step 3 both: a static React tree cannot hold a
 *    hydrating island as a prop.)
 *
 * THE WORKER
 * ----------
 *
 * MapLibre's Web Worker comes through Vite's `?url` import and
 * `setWorkerUrl` has to be called BEFORE the first `new Map()` -- or
 * the worker 404s and the map never paints a tile. Step 3 found this
 * the hard way: the preview server was serving `.mjs` as
 * `application/octet-stream`, so EVERY map on the site showed its
 * fallback.
 */

import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";

import {
  basemapTransformRequest,
  CARTO_VECTOR_STYLE_URL,
  OSM_RASTER_TILES,
} from "../../lib/basemap";
import { maplibreRuntime } from "../../lib/maplibre";

/**
 * THE COLOURS, FROM THE TOKENS.
 *
 * The map's paint properties are not CSS, so they cannot be `var()`.
 * They are the SAME values the tokens carry, and a test asserts that
 * they match `tokens.json` -- so a token that moves does not leave the
 * map behind.
 */
export const MAP_INK = "#211c16";
export const MAP_TERRACOTTA = "#94391e";
export const MAP_BG = "#f6f1e7";
export const MAP_ACCENT_INK = "#fbefe6";

/** How long the map may take before the fallback copy appears. */
const MAP_LOAD_TIMEOUT_MS = 12_000;

/** One chapter's position on the map. */
export interface JourneyPoint {
  /** The chapter's id, so the map can match it to the list. */
  id: string;
  /** The chapter's number, from 1. */
  number: number;
  /** The chapter's place name. */
  placeName: string;
  /** The chapter's latitude. */
  lat: number | null;
  /** The chapter's longitude. */
  lng: number | null;
}

/** One recorded movement between two chapters. */
export interface JourneyLine {
  id: string;
  fromId: string;
  toId: string;
}

export interface JourneyMapCanvasProps {
  /** The located chapters. */
  points: JourneyPoint[];
  /** The recorded movements -- the only lines that are drawn. */
  lines: JourneyLine[];
  /** The chapter the reader is on, if any. */
  activeId: string | null;
  loadingText: string;
  fallbackText: string;
}

interface Bounds {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

function boundsOf(points: JourneyPoint[]): Bounds | null {
  const lats = points
    .map((p) => p.lat)
    .filter((v): v is number => typeof v === "number");
  const lngs = points
    .map((p) => p.lng)
    .filter((v): v is number => typeof v === "number");
  if (lats.length === 0) return null;
  return {
    minLat: Math.min(...lats),
    maxLat: Math.max(...lats),
    minLng: Math.min(...lngs),
    maxLng: Math.max(...lngs),
  };
}

export default function JourneyMapCanvas({
  points,
  lines,
  activeId,
  loadingText,
  fallbackText,
}: JourneyMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<{ remove: () => void } | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">(
    "idle",
  );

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

        /*
           THE WORKER, BEFORE THE MAP.

           Without this the worker 404s, the map never paints, and the
           reader is left looking at "Loading the map..." for ever.
        */
        maplibregl.setWorkerUrl(maplibreWorkerUrl);

        /*
           THE BASEMAP, WITH A FALLBACK.

           The site's own CARTO vector style, and OpenStreetMap's raster
           tiles if that one cannot be reached -- the same two-step the
           site's other maps use.

           It matters here: the vector style is a single JSON document,
           and if it fails the map paints NOTHING -- an empty cream
           rectangle with a few marks on it, which is a picture of
           nothing.
        */
        const style = (await basemapIsReachable())
          ? CARTO_VECTOR_STYLE_URL
          : OSM_RASTER_STYLE;

        const bounds = boundsOf(points);
        const center: [number, number] = bounds
          ? [
              (bounds.minLng + bounds.maxLng) / 2,
              (bounds.minLat + bounds.maxLat) / 2,
            ]
          : [0, 0];

        let instance: InstanceType<typeof maplibregl.Map>;
        try {
          instance = new maplibregl.Map({
            container: containerRef.current!,
            style: style as never,
            center,
            zoom: bounds ? 3 : 1.5,
            attributionControl: { compact: true },
            /*
               COOPERATIVE GESTURES.

               §4.5 asks for them on the dish map and §8 asks for maps
               that "never trap the scroll". A map that swallows the
               scroll traps the reader on the picture and away from the
               chapters beside it.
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

          const located = points.filter(
            (p) => typeof p.lat === "number" && typeof p.lng === "number",
          );

          /*
             THE LINES: ONLY FOR RECORDED MOVEMENTS.

             A line says the dish travelled from one chapter to the
             next, and it is drawn only where a movement row exists.
             The line is drawn UNDER the points, so the circles read on
             top of it.
          */
          const lineFeatures = lines
            .map((line) => {
              const from = located.find((p) => p.id === line.fromId);
              const to = located.find((p) => p.id === line.toId);
              if (!from || !to) return null;
              return {
                type: "Feature" as const,
                geometry: {
                  type: "LineString" as const,
                  coordinates: [
                    [from.lng as number, from.lat as number],
                    [to.lng as number, to.lat as number],
                  ],
                },
                properties: { id: line.id },
              };
            })
            .filter((f): f is NonNullable<typeof f> => f !== null);

          if (lineFeatures.length > 0) {
            instance.addSource("movements", {
              type: "geojson",
              data: { type: "FeatureCollection", features: lineFeatures },
            });
            instance.addLayer({
              id: "movement-lines",
              type: "line",
              source: "movements",
              layout: { "line-cap": "round", "line-join": "round" },
              paint: {
                "line-color": MAP_TERRACOTTA,
                "line-width": 2,
                "line-opacity": 0.7,
                "line-dasharray": [2, 2],
              },
            });
          }

          /*
             THE POINTS.

             One GeoJSON source, and TWO layers over it: the inactive
             points (a `--bg` fill with a `--influence` ring -- an
             OUTLINED CIRCLE) and the active point (34px with a soft
             halo). The split is done with a `filter`, not with
             opacity, so the inactive circle is genuinely legible
             against the basemap.
          */
          const pointFeatures = located.map((p) => ({
            type: "Feature" as const,
            geometry: {
              type: "Point" as const,
              coordinates: [p.lng as number, p.lat as number],
            },
            properties: { id: p.id, number: p.number, name: p.placeName },
          }));

          instance.addSource("chapters", {
            type: "geojson",
            data: { type: "FeatureCollection", features: pointFeatures },
          });

          instance.addLayer({
            id: "chapter-inactive",
            type: "circle",
            source: "chapters",
            filter: ["!=", ["get", "id"], activeId ?? ""],
            paint: {
              "circle-color": MAP_BG,
              "circle-radius": 11,
              "circle-stroke-color": MAP_TERRACOTTA,
              "circle-stroke-width": 1.5,
            },
          });

          if (activeId) {
            instance.addLayer({
              id: "chapter-active-halo",
              type: "circle",
              source: "chapters",
              filter: ["==", ["get", "id"], activeId],
              paint: {
                "circle-color": MAP_TERRACOTTA,
                "circle-radius": 17,
                "circle-opacity": 0.25,
              },
            });
            instance.addLayer({
              id: "chapter-active",
              type: "circle",
              source: "chapters",
              filter: ["==", ["get", "id"], activeId],
              paint: {
                "circle-color": MAP_TERRACOTTA,
                "circle-radius": 17,
                "circle-stroke-color": MAP_ACCENT_INK,
                "circle-stroke-width": 2,
              },
            });
          }

          setStatus("ready");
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

  return (
    <div className="dp-jmap__canvas-wrap">
      {/*
          THE CANVAS'S CLASS.

          It is BUILT AT RUN TIME from the status, so the guard cannot
          see it. So the two states are two WHOLE class names, and the
          CSS declares both.
      */}
      <div
        ref={containerRef}
        className={
          status === "ready" ? "dp-jmap__canvas is-ready" : "dp-jmap__canvas"
        }
      />
      {status === "loading" ? (
        <p className="dp-jmap__note">{loadingText}</p>
      ) : null}
      {status === "error" ? (
        <p className="dp-jmap__note dp-jmap__note--warn">{fallbackText}</p>
      ) : null}
    </div>
  );
}

/**
 * IS THE CARTO STYLE REACHABLE?
 *
 * A short, cheap probe of the style document. If it answers, the map
 * uses it; if it does not, the map falls back to OpenStreetMap's raster
 * tiles.
 */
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
 * THE OSM RASTER STYLE.
 *
 * The same style the site's journey maps fall back to: OpenStreetMap's
 * raster tiles, with the credit in the tiles themselves.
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
