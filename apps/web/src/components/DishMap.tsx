// IMPORTANT: maplibre-gl is dynamically imported inside the effect, not
// statically imported at the top. Static imports execute at module-eval
// time, which means even a `client:only` island would try to evaluate
// the WebGL helpers before any client code runs. Dynamic import keeps
// the initial module payload tiny and lets us defer the WebGL
// dependency until the user actually sees the map. Mirrors the same
// pattern as <WorldMap>.
//
// The Web Worker is loaded via Vite's `?url` import so the built path
// is correct under Astro 7 (which otherwise does not copy
// `maplibre-gl/dist/maplibre-gl-worker.mjs` into the `_astro/` output).
// `setWorkerUrl(workerUrl)` must be called BEFORE the first Map() is
// created; the dynamic import chain below does it before the Map
// constructor. Same pattern is used in <DishMap> and
// <GustaleHomeIsland>.

import type {
  ErrorEvent,
  MapMouseEvent,
  Map as MlMap,
  Popup as PopupType,
} from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";
import {
  basemapTransformRequest,
  CARTO_VECTOR_STYLE_URL,
} from "../lib/basemap";
import { maplibreRuntime } from "../lib/maplibre";
import type { DishOrigin } from "../types/dish";

/**
 * How long the map is given to settle before the page stops waiting.
 *
 * A slow network is not a failure: the map chunk is ~1MB, and a reader
 * on a phone on a train may need more than this. But an unbounded wait
 * is a failure the reader cannot see -- the page says "Loading map…"
 * and nothing else ever happens, with no map and no message.
 *
 * So the wait is bounded. Eight seconds is long enough for the chunk
 * to arrive and for MapLibre to draw, and short enough that a reader
 * who is not getting a map finds out in one screen instead of one
 * minute.
 */
const MAP_LOAD_TIMEOUT_MS = 8000;

export interface DishMapProps {
  origin: DishOrigin;
  dishName: string;
  /**
   * Whether the place this map draws is a REVIEWED association.
   *
   * The map draws ONE point: the dish's legacy `origin` value. That
   * value is DISCOVERY data -- a Wikidata lookup, not a checked
   * historical claim -- so the map must not call it the dish's
   * origin, and the reader must be told it is unverified.
   *
   * The API says so itself: `legacy.origin.label` is "Associated
   * with", `isDiscoveryData` is true, and the warning reads "This is
   * a discovery value, not a reviewed historical claim."
   */
  isReviewed?: boolean;
}

/**
 * Per-dish mini-map showing the dish's geographic origin.
 *
 * Renders a single MapLibre map with one styled marker at the origin
 * lng/lat. Scroll-zoom, drag-pan, and double-click zoom all work out
 * of the box (same UX as the standalone /map globe page).
 *
 * Why MapLibre over Leaflet (this used to be a react-leaflet island
 * until 2026-06-18):
 *  - Single map library across the whole app. WorldMap and DishMap
 *    share tiles, controls, and styling conventions — drift between
 *    the two was a real maintenance liability.
 *  - WebGL rendering means a tiny canvas is also smooth on mobile.
 *  - We were already shipping ~1MB of maplibre-gl for the standalone
 *    /map page; loading another ~50KB of Leaflet on top of that on
 *    every dish page was pure waste.
 *
 * IMPORTANT: This component must be mounted with `client:only="react"`,
 * NOT `client:load`. MapLibre imports `mapbox-gl`'s WebGL helpers at
 * module-load time, which crashes during Astro SSR.
 */
export function DishMap({
  origin,
  dishName,
  isReviewed = false,
}: DishMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MlMap | null>(null);
  const popupRef = useRef<PopupType | null>(null);
  // True until the dynamic import of maplibre-gl resolves. We render a
  // subtle loading hint inside the container while we wait — better
  // than a blank grey box for the ~200ms cold-start case.
  const [mapReady, setMapReady] = useState<boolean>(false);
  // Set when the user can't see the map at all (WebGL disabled, headless
  // browser, init failure). Triggers a static fallback panel.
  const [mapError, setMapError] = useState<string | null>(null);

  // THE MAP HAS ACTUALLY STARTED LOADING.
  //
  // "Map: with WebGL off it says 'Loading map…' forever. Show a short
  // text fallback instead."
  //
  // The island this component lives in hydrates on `client:visible`,
  // so the SERVER-SENT HTML is what a reader sees first -- and it
  // said "Loading map…" for a map that had not begun loading. With
  // WebGL off that sentence never became untrue, because nothing
  // ever arrived to replace it: no WebGL check had run, no import
  // had been attempted, and the text sat there forever.
  //
  // So the text is now only allowed to appear once loading has
  // actually begun. Before that -- in the server HTML, and for the
  // moment before the island hydrates -- the reader gets the PLACE,
  // which is the thing the map was standing in for anyway. A place
  // name is never wrong; a promise to load something is.
  const [mapStarted, setMapStarted] = useState<boolean>(false);

  // THE WATCHDOG'S VIEW OF READINESS.
  //
  // The watchdog fires from a timer, and a timer closes over the values
  // it was created with -- so it cannot read the CURRENT `mapReady`.
  // This ref is the current value, and it is what the watchdog reads.
  const mapReadyRef = useRef<boolean>(false);
  mapReadyRef.current = mapReady;

  // Defensive: API sets origin.lat/lng to null when only the entity is
  // known but no geometry exists (or only the geometry without an
  // entity). Either way, render a graceful fallback rather than a
  // broken map.
  const lat = origin.lat;
  const lng = origin.lng;
  const hasCoords = typeof lat === "number" && typeof lng === "number";

  // Cheap, synchronous WebGL capability probe. Runs before any heavy
  // import. If this returns false we never even fetch the ~1MB
  // maplibre-gl bundle — we just show a static panel. This is the most
  // common reason map UIs appear as blank grey boxes in the wild.
  const detectWebGL = (): boolean => {
    if (typeof document === "undefined") return false;
    try {
      const canvas = document.createElement("canvas");
      // getContext's TypeScript types return `RenderingContext | null`
      // which is a union including 2D. Cast through `unknown` to the
      // WebGL-specific interface so we can use getParameter below.
      const gl = (canvas.getContext("webgl2") ??
        canvas.getContext("webgl") ??
        canvas.getContext(
          "experimental-webgl",
        )) as unknown as WebGLRenderingContext | null;
      if (!gl) return false;
      // Some browsers report a context but actually have a software-only
      // driver that crashes when used. Quick sanity check: query a basic
      // parameter. If it throws, the context is unusable.
      gl.getParameter(gl.VERSION);
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    if (!hasCoords) return; // No coords → static fallback renders below.
    if (!containerRef.current) return;
    let cancelled = false;
    let map: MlMap | null = null;

    // THE WATCHDOG (the second review).
    //
    // "Map: with WebGL off it says 'Loading map…' forever. Show a short
    // text fallback instead."
    //
    // The overlay said "Loading map…" while `!mapReady && !mapError`.
    // Every path that could end that wait set one of the two flags:
    // no WebGL → an error; a failed import → an error; a failed init →
    // an error. But there was one path that set NEITHER: the dynamic
    // import of `maplibre-gl` that simply never settles. A chunk that
    // is blocked, a request that hangs, a bundler that never emits the
    // file -- and the reader is left looking at "Loading map…" for
    // ever, with no map and no message.
    //
    // The watchdog closes that path. If the map has not settled within
    // MAP_LOAD_TIMEOUT_MS, we say so in one short line and show the
    // place. A slow map is better than an eternal one.
    const watchdog = setTimeout(() => {
      if (cancelled) return;
      if (mapReadyRef.current) return;
      // eslint-disable-next-line no-console
      console.warn("[DishMap] map did not settle in time — static fallback");
      setMapError(
        "The interactive map could not be loaded. The place is named above.",
      );
      setMapReady(true);
    }, MAP_LOAD_TIMEOUT_MS);

    // Pre-flight WebGL check. If the browser can't get a WebGL context
    // we never even fetch maplibre-gl — we just set an error and let the
    // fallback UI render. Saves a ~1MB bundle download for users who
    // can't use the map anyway.
    if (!detectWebGL()) {
      // eslint-disable-next-line no-console
      console.warn(
        "[DishMap] WebGL not available — falling back to static panel",
      );
      clearTimeout(watchdog);
      setMapError(
        "Your browser does not support WebGL, which is required for the interactive map. The place is named above.",
      );
      setMapReady(true);
      return;
    }

    // Loading has now actually begun, so the "Loading map…" line is
    // true. Before this point the reader saw the place panel.
    setMapStarted(true);

    // Dynamic import: keeps maplibre-gl out of the SSR/initial-hydration
    // critical path. The component itself becomes a thin React island
    // that, after mount, fetches the MapLibre bundle as a separate chunk.
    void import("maplibre-gl")
      .then((mod) => {
        if (cancelled) return;
        const maplibregl = maplibreRuntime(mod);
        // Point MapLibre at the worker bundle Astro/Vite emitted. The
        // `?url` import above resolves to a stable `/_astro/...mjs` path
        // at build time. Calling this before `new maplibregl.Map(...)`
        // is what prevents the `/_astro/maplibre-gl-worker.mjs` 404
        // we saw on gustale.com/map under Astro 7 + MapLibre 6.
        maplibregl.setWorkerUrl(maplibreWorkerUrl);

        // Same basemap as <WorldMap>. CARTO's vector GL style — see
        // lib/basemap for why the raster endpoint was abandoned. The
        // look is consistent across every map on the site.
        const style = CARTO_VECTOR_STYLE_URL;

        try {
          // MapLibre uses [lng, lat] (GeoJSON order). Our API stores
          // lat and lng separately, so swap them at the call site.
          map = new maplibregl.Map({
            container: containerRef.current!,
            style,
            center: [lng!, lat!],
            zoom: initialZoom(origin.entityType),
            minZoom: 0.5,
            maxZoom: 18,
            attributionControl: { compact: true },
            transformRequest: basemapTransformRequest,
          });
        } catch (err) {
          // eslint-disable-next-line no-console
          console.warn("[DishMap] MapLibre init failed:", err);
          clearTimeout(watchdog);
          setMapError(
            "The interactive map could not be initialised in this browser. The place is named above.",
          );
          setMapReady(true);
          return;
        }

        const mapInstance = map;

        // Surface MapLibre runtime errors so they don't get swallowed.
        mapInstance.on("error", (e: ErrorEvent) => {
          // eslint-disable-next-line no-console
          console.warn("[DishMap] MapLibre error:", e?.error?.message ?? e);
        });

        // Scale control — bottom-left, matching the standalone /map.
        mapInstance.addControl(
          new maplibregl.ScaleControl({ unit: "metric" }),
          "bottom-left",
        );

        mapRef.current = mapInstance;

        // The popup is created once and re-used via setLngLat + addTo.
        // MapLibre's Popup is the canonical way to render rich HTML
        // overlays anchored to a coordinate. We attach it on first
        // load so the user immediately sees the dish name on the map.
        popupRef.current = new maplibregl.Popup({
          closeButton: false,
          closeOnClick: false,
          offset: 14,
          maxWidth: "240px",
        });

        mapInstance.on("load", () => {
          if (cancelled) return;

          // Single-feature GeoJSON source — the dish's origin point.
          const featureCollection: GeoJSON.FeatureCollection = {
            type: "FeatureCollection",
            features: [
              {
                type: "Feature",
                geometry: { type: "Point", coordinates: [lng!, lat!] },
                properties: {
                  dishName,
                  originName: origin.name,
                  isoCode: origin.isoCode ?? "",
                },
              },
            ],
          };

          mapInstance.addSource("origin", {
            type: "geojson",
            data: featureCollection,
          });

          // Halo: a soft outer ring that scales up on hover.
          mapInstance.addLayer({
            id: "origin-halo",
            type: "circle",
            source: "origin",
            paint: {
              "circle-radius": [
                "case",
                ["boolean", ["feature-state", "hover"], false],
                14,
                10,
              ],
              "circle-color": "#10b981",
              "circle-opacity": [
                "case",
                ["boolean", ["feature-state", "hover"], false],
                0.35,
                0.18,
              ],
              "circle-radius-transition": { duration: 150 },
              "circle-opacity-transition": { duration: 150 },
            },
          });

          // Solid dot.
          mapInstance.addLayer({
            id: "origin-dot",
            type: "circle",
            source: "origin",
            paint: {
              "circle-radius": [
                "case",
                ["boolean", ["feature-state", "hover"], false],
                7,
                5,
              ],
              "circle-color": "#059669",
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 1.5,
              "circle-radius-transition": { duration: 150 },
            },
          });

          // Show the popup immediately on load (no click required) so the
          // user can see what the dot means without trial-and-error.
          // Hover keeps it open; moving the cursor away doesn't close it
          // because closeOnClick is false and we never call remove().
          const popup = popupRef.current;
          if (popup) {
            popup
              .setLngLat([lng!, lat!])
              .setHTML(buildPopupHTML(origin, dishName, isReviewed))
              .addTo(mapInstance);
          }

          // Hover state tracking — same pattern as <WorldMap>.
          let hovered = false;
          const setHover = (next: boolean): void => {
            if (hovered === next) return;
            hovered = next;
            mapInstance.setFeatureState(
              { source: "origin", id: 0 },
              { hover: next },
            );
            mapInstance.getCanvas().style.cursor = next ? "pointer" : "";
          };

          const onMove = (e: MapMouseEvent): void => {
            // MapLibre's queryRenderedFeatures hits the canvas at the
            // pointer position. With a tiny single-marker map the dot
            // is a small target — keep the cursor change on the larger
            // halo layer to make it feel responsive.
            const features = mapInstance.queryRenderedFeatures(e.point, {
              layers: ["origin-dot", "origin-halo"],
            });
            setHover(features.length > 0);
          };
          mapInstance.on("mousemove", onMove);
          mapInstance.on("mouseleave", "origin-dot", () => setHover(false));
          mapInstance.on("mouseleave", "origin-halo", () => setHover(false));
        });

        // THE MAP IS UP. The watchdog has nothing left to guard.
        clearTimeout(watchdog);
        setMapReady(true);
      })
      .catch((err: unknown) => {
        // eslint-disable-next-line no-console
        console.warn("[DishMap] failed to load maplibre-gl", err);
        if (cancelled) return;
        clearTimeout(watchdog);
        setMapError(
          "The interactive map could not be loaded. The place is named above.",
        );
        setMapReady(true);
      });

    return () => {
      cancelled = true;
      clearTimeout(watchdog);
      // Tear down in the documented order: detach the popup first
      // (MapLibre's Popup owns a DOM node), then destroy the map.
      if (popupRef.current) {
        popupRef.current.remove();
        popupRef.current = null;
      }
      if (map) map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [hasCoords, lat, lng, origin, dishName, isReviewed]);

  // No coordinates recorded → static fallback. Keeps the page readable
  // and consistent with the WebGL fallback styling.
  if (!hasCoords) {
    return (
      <div
        role="figure"
        aria-label={`${dishName} — associated place: ${origin.name || "not recorded"}`}
        className="flex h-48 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-sm text-slate-500"
      >
        {origin.name ? (
          <p>
            <strong className="text-slate-700">{origin.name}</strong>
            {origin.isoCode && (
              <span className="ml-1 text-slate-600">({origin.isoCode})</span>
            )}
            <br />
            <span className="text-xs text-slate-600">
              No coordinates recorded for this place.
            </span>
          </p>
        ) : (
          <p>No associated place recorded for this dish.</p>
        )}
      </div>
    );
  }

  return (
    <div
      role="figure"
      aria-label={`${dishName} — associated place: ${origin.name || `${lat}, ${lng}`}`}
      className="dish-map-frame"
    >
      {/*
        No aria-label here. A <div> with no role has no implicit role
        that permits aria-label, and axe reports aria-prohibited-attr
        as a SERIOUS violation. The wrapping element already carries
        role="figure" with the accessible name, so the canvas is
        correctly left unlabelled.
      */}
      <div
        ref={containerRef}
        className={
          mapReady && !mapError
            ? "dish-map-canvas"
            : "dish-map-canvas is-hidden"
        }
      />

      {/*
        MapLibre loading overlay. Shown only while the map is REALLY
        loading -- that is, after the island has hydrated, the WebGL
        check has passed, and the dynamic import is in flight. Before
        that the reader gets the place panel below, because "Loading
        map…" for a map that has not started loading is a promise the
        page has not made yet.
      */}
      {mapStarted && !mapReady && !mapError && (
        <div className="dish-map-overlay">
          <p className="dish-map-note">Loading map…</p>
        </div>
      )}

      {/*
        THE PLACE PANEL.

        This is what the reader gets when the map is not on screen:
        before the island hydrates, when WebGL is off, when the import
        fails, and when the watchdog gives up. It names the place and
        gives its coordinates -- the same information the map was
        carrying, in text.

        It is also what the SERVER sends, which is the point: the
        review found a page that said "Loading map…" for ever, and
        the honest fix is a panel that is true before any JavaScript
        runs at all.
      */}
      {(!mapReady || mapError) && (
        <div className="dish-map-overlay dish-map-overlay--stack">
          {mapError ? (
            <p className="dish-map-note dish-map-note--warn">{mapError}</p>
          ) : null}
          <p className="dish-map-origin">
            <strong>{dishName}</strong>
            <br />
            <span className="dish-map-origin-muted">
              Associated with: {origin.name}
              {origin.isoCode && (
                <span className="dish-map-origin-faint">
                  ({origin.isoCode})
                </span>
              )}
            </span>
            <br />
            <span className="dish-map-origin-faint">
              {formatCoord(lat!, "lat")}, {formatCoord(lng!, "lng")}
            </span>
          </p>
        </div>
      )}

      <noscript>
        <p className="dish-map-note dish-map-note--warn">
          Enable JavaScript to see the interactive map of the place this dish is
          associated with.
        </p>
      </noscript>

      {/*
        THE DISCLOSURE UNDER THE MAP.

        The map draws ONE point, and that point is the dish's legacy
        `origin` value -- a Wikidata lookup, which the API itself
        marks `isDiscoveryData: true` with the warning "This is a
        discovery value, not a reviewed historical claim."

        So the reader is told, in the page and in the site's own
        words, what the pin means. Without this line, a reader sees a
        map of Greece under the heading "Where it belongs" and reads
        it as a reviewed claim that the dish belongs to Greece --
        which is exactly the claim the site's evidence rules forbid
        stating without a qualifying source.

        The wording follows the API's own `legacy.origin.label`,
        "Associated with", and the site's "Unverified" for the state.
      */}
      {!isReviewed && (
        <p className="dish-map-disclosure">
          Associated with {origin.name || "a place not yet named"}. This is a
          discovery value, not a reviewed historical claim — it has not been
          checked against a qualifying source.
        </p>
      )}
    </div>
  );
}

/**
 * Pick a sensible default zoom based on how granular the origin
 * entity is. Country-level points get zoomed out enough to see the
 * whole country; region/city-level points zoom in tighter.
 *
 * Heuristic: if we don't know the entity type, country gets zoom 4
 * and city/region gets zoom 6. The user can always zoom in/out
 * further.
 */
function initialZoom(entityType: string): number {
  switch (entityType) {
    case "country":
      return 4;
    case "region":
    case "state":
    case "province":
      return 6;
    case "city":
    case "town":
    case "village":
      return 9;
    case "point":
    case "landmark":
      return 11;
    default:
      return 5;
  }
}

/**
 * Build the popup HTML for the marker. Kept as a string (vs JSX) so
 * MapLibre's Popup owns the DOM node — React reconciling over a
 * MapLibre-managed element is brittle and unnecessary.
 */
function buildPopupHTML(
  origin: DishOrigin,
  dishName: string,
  isReviewed: boolean,
): string {
  const safe = (s: string): string =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  const rows: string[] = [
    `<strong style="display:block;margin-bottom:2px;color:#0f172a;">${safe(dishName)}</strong>`,
  ];
  if (origin.name) {
    rows.push(`<span style="color:#475569;">${safe(origin.name)}</span>`);
  }
  if (origin.isoCode) {
    rows.push(
      `<span style="color:#64748b;margin-left:4px;">(${safe(origin.isoCode)})</span>`,
    );
  }
  // The place is labelled, and when it is DISCOVERY data the reader
  // is told so in the popup itself -- not only in a panel elsewhere
  // on the page. The wording is the API's own.
  rows.push(
    isReviewed
      ? `<span style="display:block;margin-top:3px;color:#475569;">Associated with</span>`
      : `<span style="display:block;margin-top:3px;color:#475569;">Associated with (unverified)</span>`,
  );
  // dishCountAtOrigin: live from the API if a fetch is already in flight
  // (cheap, no extra render). Falls back to "1" silently if the call
  // hasn't returned or failed.
  // We deliberately do NOT trigger a fetch here — this is a render
  // helper that runs synchronously inside MapLibre's setHTML.
  return rows.join("");
}

/**
 * Format a single coordinate for the fallback panel. 4 decimal places
 * is enough precision to identify a city (~11m); 6 places starts to
 * look noisy.
 */
function formatCoord(value: number, axis: "lat" | "lng"): string {
  const abs = Math.abs(value);
  const hemi =
    axis === "lat" ? (value >= 0 ? "N" : "S") : value >= 0 ? "E" : "W";
  return `${abs.toFixed(4)}° ${hemi}`;
}
