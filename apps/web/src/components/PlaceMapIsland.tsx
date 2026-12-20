/**
 * THE PLACE'S MAP — the island that draws the place's position
 * (docs/design/PAGES.md "## Place /places/<slug>").
 *
 * WHY AN ISLAND
 * --------------
 *
 * MapLibre imports `mapbox-gl`'s WebGL helpers at MODULE-LOAD time,
 * which crashes during Astro's server render. So the map is a separate
 * module that is imported dynamically, and the page mounts it with
 * `client:visible` — the map library stays out of the initial JS.
 *
 * WHAT THE MAP DRAWS
 * -------------------
 *
 * THE PLACE'S OWN POINT — and nothing else.
 *
 * A dish's origin point is the dish's claim; a place's centroid is the
 * place's. The place page does NOT borrow a dish's origin to stand in
 * for the place's position: that would draw a claim the place did not
 * make, on the place's own map.
 *
 * So when the record holds no coordinate for the place — which is the
 * case for EVERY place today (`geo_entities.centroid` is empty) — the
 * map shows its EMPTY state and the dishes are listed beside it. A
 * blank frame with no explanation would read as a broken map; an
 * invented position would read as a fact.
 *
 * COOPERATIVE GESTURES
 * --------------------
 *
 * A map that swallows the scroll traps the reader on the picture and
 * away from the page. Cooperative gestures mean the map only takes a
 * scroll once the reader has clicked into it.
 *
 * ONE CREDIT, NOT TWO
 * --------------------
 *
 * MapLibre draws its own attribution panel in the corner, where this
 * site's own OSM credit already sits — so the two STACK, and on a phone
 * the panel covered the "Skip the map" link. MapLibre's control is
 * hidden and the site's credit stays.
 */

import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";

import {
  basemapTransformRequest,
  CARTO_VECTOR_STYLE_URL,
  OSM_RASTER_TILES,
} from "../lib/basemap";
import { maplibreRuntime } from "../lib/maplibre";

/**
 * THE MAP'S COLOURS.
 *
 * The map's paint properties are not CSS, so they cannot be `var()`.
 * They are the SAME values the tokens carry, and a test asserts that
 * they match `tokens.json` — so a token that moves does not leave the
 * map behind.
 *
 *   --accent  the place's own point: the terracotta the reference uses.
 *   --ink     the point's outline.
 *   --bg      the paper behind the point.
 */
export const PLACE_MAP_ACCENT = "#b04e29";
export const PLACE_MAP_INK = "#211c16";
export const PLACE_MAP_BG = "#f6f1e7";

/** How long the map may take before the fallback copy appears. */
const MAP_LOAD_TIMEOUT_MS = 12_000;

export interface PlaceMapIslandProps {
  /** The place's own point, or null when the record has none. */
  point: { lat: number; lng: number } | null;
  /** The place's name — the map's accessible name. */
  placeName: string;
  /** The copy for the map's three states. */
  loadingText: string;
  fallbackText: string;
  emptyText: string;
  creditText: string;
}

export default function PlaceMapIsland({
  point,
  placeName,
  loadingText,
  fallbackText,
  emptyText,
  creditText,
}: PlaceMapIslandProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<{ remove: () => void } | null>(null);
  const [status, setStatus] = useState<
    "idle" | "loading" | "ready" | "error" | "empty"
  >("idle");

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
    /*
       NO POINT, NO MAP.

       The place has no coordinate, so there is nothing to draw. The
       island says so and does not fetch the library -- a map with
       nothing on it is a picture of the site's own colours, and it
       teaches the reader nothing.
    */
    if (!point) {
      setStatus("empty");
      return;
    }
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

        const style = (await basemapIsReachable())
          ? CARTO_VECTOR_STYLE_URL
          : OSM_RASTER_TILES;

        let instance: import("maplibre-gl").Map;
        try {
          instance = new maplibregl.Map({
            container: containerRef.current as HTMLDivElement,
            style,
            center: [point.lng, point.lat],
            zoom: 6,
            attributionControl: false,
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

          /* THE PLACE'S OWN POINT. */
          instance.addSource("place-point", {
            type: "geojson",
            data: {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature" as const,
                  geometry: {
                    type: "Point" as const,
                    coordinates: [point.lng, point.lat],
                  },
                  properties: { name: placeName },
                },
              ],
            },
          });

          /*
             THE POINT: A FILLED DISC WITH AN INK RING.

             ONE layer. The active/inactive distinction is the Thread
             map's, but a place has ONE point -- there is no second
             state to tell apart.
          */
          instance.addLayer({
            id: "place-point-mark",
            type: "circle",
            source: "place-point",
            paint: {
              "circle-radius": 9,
              "circle-color": PLACE_MAP_ACCENT,
              "circle-stroke-color": PLACE_MAP_BG,
              "circle-stroke-width": 2,
            },
          });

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
      map?.remove();
      mapRef.current = null;
    };
  }, [point, placeName]);

  return (
    <div className="ent-map__frame">
      <div
        className={`ent-map__canvas${status === "ready" ? " is-ready" : ""}`}
        ref={containerRef}
        role="region"
        aria-label={`Map of ${placeName}`}
      />
      {status === "loading" && <p className="ent-map__state">{loadingText}</p>}
      {status === "error" && <p className="ent-map__state">{fallbackText}</p>}
      {status === "empty" && <p className="ent-map__state">{emptyText}</p>}
      <p className="ent-map__credit">{creditText}</p>
    </div>
  );
}

/**
 * THE BASEMAP: PROBE, THEN FALL BACK.
 *
 * A style that loads but never reaches `load` leaves the map stuck on
 * its loading line with no error — so the vector style is probed, and
 * the OSM raster is the fallback.
 */
let basemapProbe: Promise<boolean> | null = null;

async function basemapIsReachable(): Promise<boolean> {
  if (basemapProbe) return basemapProbe;
  basemapProbe = (async () => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(CARTO_VECTOR_STYLE_URL, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      return res.ok;
    } catch {
      return false;
    }
  })();
  return basemapProbe;
}

/**
 * THE OSM RASTER STYLE.
 *
 * The fallback basemap: the vector style's own tiles, at a raster
 * source.
 */
export const OSM_RASTER_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: "raster" as const,
      tiles: [OSM_RASTER_TILES],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [{ id: "osm", type: "raster" as const, source: "osm" }],
};
