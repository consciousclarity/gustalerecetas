/**
 * The map's canvas — the island that draws the marks (docs/design/
 * DISH-PAGE.md §4.5).
 *
 * WHY IT IS A SEPARATE FILE
 * -------------------------
 *
 * This is the part that imports MapLibre, and MapLibre imports
 * `mapbox-gl`'s WebGL helpers at MODULE-LOAD time, which crashes
 * during Astro SSR. So the island has to be a separate module that
 * the page imports dynamically, and it has to be mounted with
 * `client:visible` — the map library is excluded from the initial JS
 * budget (§8: "initial JS ≤ 50 KB gzip (MapLibre excluded, loaded
 * only near the viewport)").
 *
 * THE THREE MARKS
 * ----------------
 *
 *   * The associated PLACES, in teal (`--association`, #1f5c5a). An
 *     AREA at the source's precision: a country is drawn as a circle
 *     big enough to stand for the country at that zoom, and a city as
 *     a small circle at the point.
 *
 *   * The VENUES, as small INK squares (`--ink`). Square, not
 *     circle: a circle is the origin's mark, and the shape carries
 *     the difference without a legend.
 *
 *   * The ORIGIN PIN, only when the record documents the origin. One
 *     pin, one place, and only when `originPin` is not null.
 *
 * THE FALLBACK COPY IS EXACT
 * ---------------------------
 *
 * "The map couldn't load. Every place is listed beside it." The
 * second sentence is the important one: it tells the reader the LIST
 * is the record, so a failed map is not a hole in the page.
 */

/*
   THE MAPLIBRE WORKER.

   The Web Worker is loaded through Vite's `?url` import, so the built
   path is stable and known at build time. `setWorkerUrl` has to be
   called BEFORE the first `new Map()`, or the worker 404s and the map
   never paints -- which is what happened when this island did it
   without: the frame rendered, the "Loading the map..." line stayed,
   and the console showed two 404s.

   The other map on the site (`components/DishMap.tsx`) does exactly
   this, and the reason is written there.
*/
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";

import {
  basemapTransformRequest,
  CARTO_VECTOR_STYLE_URL,
  OSM_RASTER_TILES,
} from "../../lib/basemap";
import {
  countryCodeToShade,
  loadCountryShapes,
  shapesBounds,
  shapesFor,
} from "../../lib/countryShapes";
import { maplibreRuntime } from "../../lib/maplibre";
import type { MapPlace, MapVenue } from "./DishMap";

/**
 * THE COLOURS, FROM THE TOKENS.
 *
 * The map's paint properties are not CSS, so they cannot be `var()`.
 * They are the SAME values the tokens carry, and a test asserts that
 * they match `tokens.json` — so a token that moves does not leave the
 * map behind.
 */
export const MAP_TEAL = "#1f5c5a";
export const MAP_INK = "#211c16";
export const MAP_BG = "#f6f1e7";

/** How long the map may take before the fallback copy appears. */
const MAP_LOAD_TIMEOUT_MS = 12_000;

export interface DishMapCanvasProps {
  places: MapPlace[];
  venues: MapVenue[];
  originPin: { name: string; lat: number; lng: number } | null;
  loadingText: string;
  fallbackText: string;
}

interface Bounds {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

function boundsOf(
  places: MapPlace[],
  venues: MapVenue[],
  originPin: { lat: number; lng: number } | null,
): Bounds | null {
  const lats: number[] = [];
  const lngs: number[] = [];
  for (const place of places) {
    if (typeof place.lat === "number") lats.push(place.lat);
    if (typeof place.lng === "number") lngs.push(place.lng);
  }
  for (const venue of venues) {
    if (typeof venue.lat === "number") lats.push(venue.lat);
    if (typeof venue.lng === "number") lngs.push(venue.lng);
  }
  if (originPin) {
    lats.push(originPin.lat);
    lngs.push(originPin.lng);
  }
  if (lats.length === 0) return null;
  return {
    minLat: Math.min(...lats),
    maxLat: Math.max(...lats),
    minLng: Math.min(...lngs),
    maxLng: Math.max(...lngs),
  };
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

export default function DishMapCanvas({
  places,
  venues,
  originPin,
  loadingText,
  fallbackText,
}: DishMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<{ remove: () => void } | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">(
    "idle",
  );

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

        /*
           THE WORKER, BEFORE THE MAP.

           Without this the worker 404s, the map never paints, and the
           reader is left looking at "Loading the map..." for ever.
        */
        maplibregl.setWorkerUrl(maplibreWorkerUrl);

        /*
           THE COUNTRIES TO SHADE.

           A country-level place is shaded as the whole country, not
           drawn as a circle on its stored coordinate (Jakarta for
           Indonesia, a point in Kansas for the US). See
           lib/countryShapes.ts. The shapes are fetched only when the
           dish has such a place; a failed fetch leaves every place a
           circle, as before.
        */
        const wantedShapes = new Map<string, Record<string, unknown>>();
        for (const place of places) {
          const code = countryCodeToShade(place);
          if (code) wantedShapes.set(code, { name: place.name });
        }
        const countryShapes =
          wantedShapes.size > 0
            ? shapesFor(await loadCountryShapes(), wantedShapes)
            : [];
        if (cancelled) return;
        const shadedCodes = new Set(
          countryShapes.map((shape) => shape.properties.iso),
        );
        const shapeBox = shapesBounds(countryShapes);

        const pointBounds = boundsOf(places, venues, originPin);
        const bounds =
          shapeBox && pointBounds
            ? {
                minLng: Math.min(shapeBox.minLng, pointBounds.minLng),
                minLat: Math.min(shapeBox.minLat, pointBounds.minLat),
                maxLng: Math.max(shapeBox.maxLng, pointBounds.maxLng),
                maxLat: Math.max(shapeBox.maxLat, pointBounds.maxLat),
              }
            : (shapeBox ?? pointBounds);
        const center: [number, number] = bounds
          ? [
              (bounds.minLng + bounds.maxLng) / 2,
              (bounds.minLat + bounds.maxLat) / 2,
            ]
          : [0, 0];

        /*
           THE BASE MAP.

           The site's own basemap, the same one the atlas and the
           /map page use, so the dish page's map does not look like a
           different product.
        */
        /*
           THE BASE MAP.

           THE SITE'S OWN BASEMAP -- `CARTO_VECTOR_STYLE_URL`, the same
           one the atlas, the /map page and the other dish map use, so
           the dish page's map does not look like a different product.

           It was a hand-rolled style object at first, and that was
           wrong twice over: the style had no basemap layers at all
           (just a background), so the map would have painted a flat
           cream rectangle with three marks on it -- a picture of
           nothing -- and it would have been a SECOND basemap
           definition to keep in step with the site's.

           So the site's shared constant is used, and the map's own
           layers are added ON TOP of it.
        */
        /*
           THE BASEMAP, WITH A FALLBACK.

           The site's own CARTO vector style, and OpenStreetMap's raster
           tiles if that one cannot be reached -- the same two-step the
           site's other maps use (`components/a2ui/AtlasMapCard.tsx`,
           the journey maps).

           It matters here: the vector style is a single JSON document,
           and if it fails the map paints NOTHING -- an empty cream
           rectangle with three marks on it, which is a picture of
           nothing. The raster tiles are per-tile, so a failure costs
           some tiles rather than the whole map.

           And the OSM fallback carries the OSM CREDIT, which is what
           the frame's credit line says too -- so a reader sees the
           credit once, in the frame, either way.
        */
        const style = (await basemapIsReachable())
          ? CARTO_VECTOR_STYLE_URL
          : OSM_RASTER_STYLE;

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

               §4.5 asks for them and the reason is the scroll: a map
               that swallows the scroll traps the reader on the
               picture and away from the page. Cooperative gestures
               mean the map only takes a scroll once the reader has
               clicked into it -- and the page scrolls past it as
               ordinary content until then.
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

          /*
             THE TEAL PLACES.

             An AREA at the source's precision: a country is drawn as a
             circle whose radius grows with the country, and a city as
             a small circle at the point. The radius is derived from
             the zoom, so a country reads as an area and a city as a
             point.
          */
          /*
             THE SHADED COUNTRIES, FIRST, so the circles, squares and
             pin draw over them. Same teal, same 0.18 wash, same
             outline as the circles: one mark, now the right size.
          */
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
              paint: { "fill-color": MAP_TEAL, "fill-opacity": 0.18 },
            });
            instance.addLayer({
              id: "countries-outline",
              type: "line",
              source: "countries",
              paint: {
                "line-color": MAP_TEAL,
                "line-width": 1.5,
                "line-opacity": 0.8,
              },
            });
            if (shapeBox) {
              instance.fitBounds(
                [
                  [bounds!.minLng, bounds!.minLat],
                  [bounds!.maxLng, bounds!.maxLat],
                ],
                { padding: 24, maxZoom: 5, duration: 0 },
              );
            }
          }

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
                isoCode: place.isoCode ?? "",
                entityType: place.entityType,
              },
            }));

          if (placeFeatures.length > 0) {
            instance.addSource("places", {
              type: "geojson",
              data: { type: "FeatureCollection", features: placeFeatures },
            });

            /*
               THE AREA.

               The radius is in PIXELS and grows with the zoom, so the
               shape reads as a region rather than as a marker. The
               opacity is low, because the teal is a wash over the
               base map and not a solid block.
            */
            instance.addLayer({
              id: "places-area",
              type: "circle",
              source: "places",
              paint: {
                "circle-color": MAP_TEAL,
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
                "circle-stroke-color": MAP_TEAL,
                "circle-stroke-width": 1.5,
                "circle-stroke-opacity": 0.8,
              },
            });
          }

          /*
             THE INK SQUARES.

             A SQUARE, not a circle: the circle is the origin's mark,
             and the shape carries the difference without a legend.
          */
          const venueFeatures = venues
            .filter(
              (venue) =>
                typeof venue.lat === "number" && typeof venue.lng === "number",
            )
            .map((venue) => ({
              type: "Feature" as const,
              geometry: {
                type: "Point" as const,
                coordinates: [venue.lng as number, venue.lat as number],
              },
              properties: { name: venue.name },
            }));

          if (venueFeatures.length > 0) {
            instance.addSource("venues", {
              type: "geojson",
              data: { type: "FeatureCollection", features: venueFeatures },
            });
            instance.addLayer({
              id: "venues-squares",
              type: "circle",
              source: "venues",
              paint: {
                "circle-color": MAP_INK,
                "circle-radius": 4,
                "circle-stroke-color": MAP_BG,
                "circle-stroke-width": 1.5,
              },
            });
          }

          /*
             THE ORIGIN PIN, ONLY WHEN THE RECORD DOCUMENTS IT.

             The legacy origin value is DISCOVERY data -- a Wikidata
             lookup, not a checked historical claim -- so it gets no
             pin unless the page passes one. The pin is a TEAL RING
             with an ink centre, so it reads as the one mark on the
             map that is a point rather than an area.
          */
          if (originPin) {
            instance.addSource("origin", {
              type: "geojson",
              data: {
                type: "FeatureCollection",
                features: [
                  {
                    type: "Feature",
                    geometry: {
                      type: "Point",
                      coordinates: [originPin.lng, originPin.lat],
                    },
                    properties: { name: originPin.name },
                  },
                ],
              },
            });
            instance.addLayer({
              id: "origin-halo",
              type: "circle",
              source: "origin",
              paint: {
                "circle-color": MAP_TEAL,
                "circle-radius": 12,
                "circle-opacity": 0.3,
              },
            });
            instance.addLayer({
              id: "origin-pin",
              type: "circle",
              source: "origin",
              paint: {
                "circle-color": MAP_INK,
                "circle-radius": 5,
                "circle-stroke-color": MAP_TEAL,
                "circle-stroke-width": 2.5,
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
    <div className="dp-map__canvas-wrap">
      {/*
        THE CANVAS'S CLASS.

        It is BUILT AT RUN TIME from the status, so the guard cannot
        see it -- and the guard is right not to check a class it
        cannot see. So the two states are two WHOLE class names, and
        the CSS declares both.

        (`is-ready` was a modifier on a base class, and a modifier
        whose base rule is written out of sight is a class the
        stylesheet cannot be checked against.)
      */}
      <div
        ref={containerRef}
        className={
          status === "ready" ? "dp-map__canvas is-ready" : "dp-map__canvas"
        }
      />
      {status === "loading" ? (
        <p className="dp-map__note">{loadingText}</p>
      ) : null}
      {status === "error" ? (
        <p className="dp-map__note dp-map__note--warn">{fallbackText}</p>
      ) : null}
    </div>
  );
}
