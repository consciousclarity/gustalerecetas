// IMPORTANT: maplibre-gl is dynamically imported inside the effect, not
// statically imported at the top. Static imports execute at module-eval
// time, so the WebGL helpers would be evaluated before any client code
// runs. This mirrors <DishMap> and <WorldMap> exactly.
//
// The worker is loaded via Vite's `?url` import so the built path is
// correct under Astro 7. `setWorkerUrl` must be called BEFORE the first
// Map() is created.

import type { AllPaintProperties, Map as MlMap } from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";
import type { DishJourneyBeat, DishJourneyMovement } from "../lib/api";
import {
  basemapTransformRequest,
  CARTO_VECTOR_STYLE_URL,
  isOsmRasterTile,
  OSM_RASTER_TILES,
  OSM_TILE_REFERER,
  OSM_TILE_USER_AGENT,
  probeVectorTiles,
} from "../lib/basemap";
import { frameForBeat, mapCaptionForBeat } from "../lib/journey";
import { loadMapLibre } from "../lib/maplibreLoader";

export interface JourneyMapCardProps {
  beat: DishJourneyBeat;
  /** Chapters that have coordinates — used to draw sourced movements. */
  coordinateBeats: DishJourneyBeat[];
  /** Source-supported movements only. Never inferred. */
  movements: DishJourneyMovement[];
  /** Chapter number shown in the marker. */
  markerNumber: number;
}

interface MovementLine {
  from: [number, number];
  to: [number, number];
  label: string;
}

/**
 * One historical chapter = one map card.
 *
 * The reference design shows SIX SEPARATE, COMPARABLE maps — one per
 * chapter — rather than one combined map of the whole journey. That is
 * the point: a reader compares "what this record is about" against
 * "where the record places it", and a single combined map destroys
 * that comparison by overlaying six periods on one canvas.
 *
 * The map is the real OSM-derived CARTO vector basemap the rest of the
 * site already uses (see lib/basemap), restyled toward the reference
 * palette: pale water, light land, restrained borders, olive numbered
 * markers. OSM attribution stays visible and linked.
 *
 * A movement between two chapters is drawn ONLY when a source supports
 * it. Chapter order and map proximity never produce a line.
 */
export function JourneyMapCard({
  beat,
  coordinateBeats,
  movements,
  markerNumber,
}: JourneyMapCardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  const hasPoint = typeof beat.lat === "number" && typeof beat.lng === "number";
  const hasBounds = (beat.bounds?.length ?? 0) === 4;
  const frame = frameForBeat(beat);

  // The movements this card can draw: sourced edges that touch this
  // chapter and whose other end also has coordinates.
  const lines = collectMovementLines(beat, coordinateBeats, movements);

  // Stable key: only the geometry that matters, so the map is not torn
  // down and rebuilt on every render.
  const geometryKey = [
    beat.id,
    beat.lat ?? "",
    beat.lng ?? "",
    (beat.bounds ?? []).join(","),
    lines.map((l) => `${l.label}:${l.to[0]}:${l.to[1]}`).join("|"),
  ].join("~");

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let map: MlMap | null = null;
    // The raster-fallback watchdog's timer.
    //
    // IT IS DECLARED HERE, NOT INSIDE THE `.then()` CALLBACK. It used
    // to be declared there:
    //
    //     void loadMapLibre().then(async (maplibregl) => {
    //       ...
    //       const fallbackTimer = window.setTimeout(...);
    //       ...
    //     });
    //
    //     return () => {
    //       if (fallbackTimer) window.clearTimeout(fallbackTimer);
    //     };
    //
    // The `const` was INSIDE the callback and the read was OUTSIDE it,
    // so the cleanup read a binding that does not exist there. At
    // runtime that is a ReferenceError on EVERY unmount -- the cleanup
    // threw before it could clear the timer or remove the map.
    //
    // TypeScript was reporting it as "Cannot find name 'fallbackTimer'"
    // (ts2304), and it went unnoticed because the web package had no
    // typecheck script at all.
    //
    // The effect scope is where the cleanup lives, so that is where the
    // timer belongs.
    let fallbackTimer: number | null = null;

    if (!detectWebGL()) {
      setMapError("This map needs WebGL, which this browser has disabled.");
      return;
    }

    void loadMapLibre()
      .then(async (maplibregl) => {
        if (cancelled) return;

        // The worker URL must be set BEFORE the first Map() is created.
        maplibregl.setWorkerUrl(maplibreWorkerUrl);

        // Probe the vector tile service ONCE, before the map is created.
        // A service that does not answer would otherwise leave the map
        // as an empty canvas that still shows attribution and a scale
        // bar — a plausible-looking but blank map. The probe makes the
        // decision consistent across every map on the page, so the
        // reader never sees a mix of drawn and blank maps.
        const probe = await probeVectorTiles();

        if (probe === "network_down") {
          // The network cannot reach any tile service. Do not create a
          // map that would ask one for tiles; show the fallback panel
          // with the place name and the reason instead.
          if (!cancelled) {
            setMapError(
              "This map could not be loaded — the map service could not be reached.",
            );
          }
          return;
        }

        const vectorTilesUsable = probe === "ok";

        const instance = new maplibregl.Map({
          container,
          style: vectorTilesUsable ? CARTO_VECTOR_STYLE_URL : rasterOnlyStyle(),
          /*
           * KEEP THE DRAWING BUFFER.
           *
           * Without this the drawing buffer is CLEARED once the browser
           * has composited it, and anything that reads the canvas
           * afterwards -- a screenshot, a `toDataURL`, a print -- gets
           * an empty canvas. The map is drawn and correct; it is only
           * the COPY that is blank.
           *
           * This is not a screenshot-only concern: it is also what
           * lets the site's own visual checks read a pixel out of the
           * map to tell a painted map from an unpainted one.
           *
           * It is `canvasContextAttributes`, not a top-level option:
           * MapLibre passes the object straight to `getContext`.
           */
          canvasContextAttributes: {
            preserveDrawingBuffer: true,
          },
          center: frame.center,
          zoom: frame.zoom,
          minZoom: 0.5,
          maxZoom: 12,
          attributionControl: { compact: true },
          transformRequest: (url: string) => {
            const out = basemapTransformRequest(url);
            // The OSM tile policy asks for an identifying User-Agent.
            // MapLibre can set it per request.
            if (isOsmRasterTile(url)) {
              return {
                url: out.url,
                headers: { "User-Agent": OSM_TILE_USER_AGENT },
              };
            }
            return out;
          },
          // The reference maps are calm and non-interactive in feel:
          // no spinning, no accidental zoom while the reader scrolls.
          scrollZoom: false,
          dragRotate: false,
          pitchWithRotate: false,
        });
        map = instance;

        /*
         * THE CANVAS NEEDS A NAME OF ITS OWN.
         *
         * MapLibre gives its canvas `role="region"` and
         * `aria-label="Map"`. On a page with SEVEN of them, that is
         * seven landmarks called the same thing -- and axe calls that
         * `landmark-unique`, which is a real failure: a screen reader
         * offers the reader seven identical entries in the landmark
         * list and no way to tell them apart.
         *
         * So each canvas is named for the chapter it draws. The name
         * is the chapter's own place and date, which is what the
         * reader would call it: "Map of Marseille, 1785".
         *
         * The canvas is set, not the container, because the canvas is
         * what MapLibre made the region.
         */
        const canvas = instance.getCanvas();
        if (canvas) {
          canvas.setAttribute(
            "aria-label",
            `Map of ${beat.placeName}, ${beat.dateLabel ?? beat.yearApprox ?? "undated"}`,
          );
        }

        /*
         * THE SCALE BAR GOES IN THE BOTTOM-LEFT SLOT.
         *
         * IT USED TO BE AT "bottom-left", which is where MapLibre puts
         * the attribution. On a WIDE map the two sit side by side and
         * do not touch -- the scale bar is 80px wide and the
         * attribution starts after it.
         *
         * On a PHONE they do not fit. At 390px the map frame is 335px
         * wide, the compact attribution is 283px of it, and the two
         * overlap by 50 pixels -- the attribution covers the right
         * half of the scale bar, so "100 km" reads as "00 km" and the
         * reader cannot see the scale at all.
         *
         * AND NOT AT THE TOP, WHERE IT LOOKED OBVIOUS.
         *
         * The obvious fix -- "top-left", then "top-right" -- was
         * wrong both times, for a reason that only a screenshot could
         * show. The dish page's SECTION NAV is `position: sticky`
         * with a `z-index` of 20, and at 320px, 390px and 768px it
         * hangs OVER the top of the map across its whole width: the
         * nav's bottom edge is at row 122 and the map frame starts at
         * row 76. So a scale bar at the map's top sat UNDER the nav,
         * and the reader could not see it at all -- while every DOM
         * measurement said it was visible and un-clipped.
         *
         * SO IT GOES BACK TO "bottom-left" -- THE SLOT, NOT THE
         * POSITION.
         *
         * MapLibre puts the ATTRIBUTION in the bottom-right. Its
         * bottom-left slot is EMPTY (it measures 0x0 on every width),
         * because nothing is in it. The scale bar goes in that slot,
         * and the CSS raises it clear of the attribution.
         *
         * Measured, not assumed (scripts/hermes/check-map-control-overlap.mjs):
         * at 390px the attribution overlap was 49x22px. It is now
         * zero, at every width -- and the check also proves the scale
         * bar is actually PAINTED, not just positioned.
         */
        instance.addControl(
          new maplibregl.ScaleControl({ unit: "metric" }),
          "bottom-left",
        );

        instance.on("load", () => {
          if (cancelled) return;

          applyReferencePalette(instance);

          if (lines.length > 0) {
            instance.addSource("journey-movement", {
              type: "geojson",
              data: {
                type: "FeatureCollection",
                features: lines.map((l) => ({
                  type: "Feature" as const,
                  properties: { label: l.label },
                  geometry: {
                    type: "LineString" as const,
                    coordinates: [l.from, l.to],
                  },
                })),
              },
            });
            instance.addLayer({
              id: "journey-movement-line",
              type: "line",
              source: "journey-movement",
              paint: {
                "line-color": "#b04e29",
                "line-width": 2,
                "line-opacity": 0.72,
                "line-dasharray": [3, 2],
              },
            });
          }

          if (hasPoint) {
            const el = document.createElement("div");
            el.className = "jmc__marker";
            el.textContent = String(markerNumber);
            el.setAttribute("aria-hidden", "true");
            new maplibregl.Marker({ element: el })
              .setLngLat([beat.lng as number, beat.lat as number])
              .addTo(instance);
          }

          // Other chapters, as small context dots: a quiet outline
          // marker, never a number, so a neighbouring chapter can never
          // be mistaken for this one.
          for (const b of coordinateBeats) {
            if (b.id === beat.id) continue;
            if (typeof b.lat !== "number" || typeof b.lng !== "number")
              continue;
            const el = document.createElement("div");
            el.className = "jmc__context-dot";
            el.setAttribute("aria-hidden", "true");
            new maplibregl.Marker({ element: el })
              .setLngLat([b.lng, b.lat])
              .addTo(instance);
          }

          if (hasPoint) {
            instance.jumpTo({
              center: [beat.lng as number, beat.lat as number],
              zoom: Math.max(frame.zoom, 5),
            });
          } else if (hasBounds) {
            const [w, s, e, n] = beat.bounds as [
              number,
              number,
              number,
              number,
            ];
            // The two-argument form is the documented API; the third
            // argument (an animation frame) is optional. The maplibre
            // types in this version only declare the three-argument
            // overload, so the cast is needed.
            (
              instance.fitBounds as unknown as (
                bounds: [[number, number], [number, number]],
                options: { padding: number; duration: number; maxZoom: number },
              ) => void
            )(
              [
                [w, s],
                [e, n],
              ],
              { padding: 40, duration: 0, maxZoom: 6 },
            );
          }
        });

        // The vector source can fail SILENTLY: the style, the fonts and
        // the sprite all load, but no vector tile ever arrives, and the
        // map stays an empty canvas while still showing attribution and
        // a scale bar. `sourcedata` reports the failure when the tiles
        // return an error STATUS.
        instance.on(
          "sourcedata",
          (e: { isSourceLoaded?: boolean; sourceId?: string }) => {
            if (cancelled) return;
            if (e?.isSourceLoaded !== false) return;
            // Only the vector source matters; the raster fallback's own
            // tiles are expected to succeed.
            if (!e.sourceId || e.sourceId === "journey-raster") return;
            applyRasterFallbackIfNeeded(instance);
          },
        );

        // A TIMING OUT tile service produces neither tiles nor a
        // `sourcedata` failure promptly, so there is also a watchdog:
        // if the vector source has not loaded within a few seconds, use
        // the raster tiles. Observed on 12 November 2026, when CARTO's
        // vector service timed out while OSM's raster service did not.
        let vectorLoaded = false;
        instance.on(
          "sourcedata",
          (e: { isSourceLoaded?: boolean; sourceId?: string }) => {
            if (e?.isSourceLoaded) vectorLoaded = true;
          },
        );
        fallbackTimer = window.setTimeout(() => {
          if (cancelled || vectorLoaded) return;
          applyRasterFallbackIfNeeded(instance);
        }, 4000);

        instance.on("error", () => {
          // A tile error is not fatal — the basemap may still draw. Only
          // a hard init failure shows the fallback.
          if (!instance.loaded()) {
            setMapError("This map could not be loaded.");
          }
        });

        // A map that has LOADED but painted NOTHING is the silent
        // failure: the style, the fonts and the sprite all arrive, the
        // attribution and the scale bar render, and the canvas stays
        // empty because no tile did.
        //
        // MapLibre fires `idle` when it has finished rendering what it
        // has. If that happens and no tile source has produced
        // anything, the map is showing nothing and must say so rather
        // than sit blank.
        instance.on("idle", () => {
          if (cancelled) return;
          // `idle` fires when the map has nothing left to do. If it is
          // then loaded and has painted NOTHING, the map is empty and
          // must say so rather than sit blank.
          if (instance.loaded() && !hasPaintedTiles(instance)) {
            setMapError("This map could not be loaded.");
          }
        });
      })
      .catch(() => {
        if (cancelled) return;
        setMapError("This map could not be loaded.");
      });

    return () => {
      cancelled = true;
      if (fallbackTimer) window.clearTimeout(fallbackTimer);
      if (map) map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geometryKey]);

  // Hide the decorative loading note as soon as the map's canvas is in
  // the DOM. This is deliberately DOM-driven rather than state-driven:
  // the MapLibre `load` event can fire before React has mounted this
  // island, and the resulting state update is then lost, leaving the
  // note sitting on top of a perfectly good map.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const note =
      container.parentElement?.querySelector<HTMLElement>("[data-map-loading]");
    if (!note) return;

    const hide = () => {
      if (container.querySelector("canvas")) {
        note.dataset.mapLoaded = "true";
      }
    };

    hide();
    const observer = new MutationObserver(hide);
    observer.observe(container, { childList: true, subtree: true });
    const timer = window.setInterval(hide, 400);
    const stop = window.setTimeout(() => {
      clearInterval(timer);
      observer.disconnect();
    }, 20000);

    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
      observer.disconnect();
    };
  }, [geometryKey]);

  const caption = mapCaptionForBeat(beat);

  return (
    <figure className="jmc">
      <div className="jmc__frame">
        <div
          ref={containerRef}
          className={
            mapError ? "jmc__canvas jmc__canvas--hidden" : "jmc__canvas"
          }
        />
        {/*
          The loading note is DECORATIVE. The map's readiness is observed
          from the DOM (the MapLibre canvas appears), not from React state,
          because the `load` event can fire before React has mounted this
          island and the state update can then be missed. A screen-reader
          user gets the map's own content; sighted users see the note only
          while the tiles are genuinely still loading.
        */}
        <p className="jmc__status" aria-hidden="true" data-map-loading>
          Preparing this map…
        </p>
        {mapError && (
          <div className="jmc__fallback">
            <p className="jmc__status">{mapError}</p>
            {/* The record's own words stay readable even when the map
                cannot be drawn. */}
            <p className="jmc__fallback-place">{beat.placeName}</p>
          </div>
        )}
      </div>
      <figcaption className="jmc__caption">{caption}</figcaption>
    </figure>
  );
}

/**
 * Collect the sourced movements that touch this chapter.
 *
 * A movement is drawable only when it carries a source AND both of its
 * endpoints have coordinates. An unsourced claim is never drawn.
 */
function collectMovementLines(
  beat: DishJourneyBeat,
  coordinateBeats: DishJourneyBeat[],
  movements: DishJourneyMovement[],
): MovementLine[] {
  const out: MovementLine[] = [];
  for (const m of movements) {
    if (!m.source) continue;
    const isFrom = m.fromBeatId === beat.id;
    const isTo = m.toBeatId === beat.id;
    if (!isFrom && !isTo) continue;

    const otherId = isFrom ? m.toBeatId : m.fromBeatId;
    const other = coordinateBeats.find((b) => b.id === otherId);
    if (!other) continue;
    if (typeof other.lat !== "number" || typeof other.lng !== "number")
      continue;
    if (typeof beat.lat !== "number" || typeof beat.lng !== "number") continue;

    const self: [number, number] = [beat.lng, beat.lat];
    const theirs: [number, number] = [other.lng, other.lat];
    out.push({
      from: isFrom ? self : theirs,
      to: isFrom ? theirs : self,
      label: m.label,
    });
  }
  return out;
}

/**
 * A minimal style that uses ONLY the OSM raster tiles.
 *
 * Used when the CARTO vector tile service does not answer. It carries
 * the same attribution, so the credit stays correct whichever source
 * drew the map.
 */
function rasterOnlyStyle() {
  return {
    version: 8 as const,
    sources: {
      "journey-raster": {
        type: "raster" as const,
        tiles: [OSM_RASTER_TILES],
        tileSize: 256,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      },
    },
    layers: [
      {
        id: "journey-raster-layer",
        type: "raster" as const,
        source: "journey-raster",
        paint: {
          "raster-opacity": 1,
          "raster-saturation": -0.4,
          "raster-contrast": -0.05,
          "raster-brightness-min": 0.08,
          "raster-brightness-max": 0.97,
        },
      },
    ],
  };
}

/**
 * True when the map has actually painted something.
 *
 * `queryRenderedFeatures()` is a DOCUMENTED MapLibre method: with no
 * arguments it returns the features currently rendered in the
 * viewport. A map with real geography returns features; an empty
 * canvas returns none.
 *
 * An earlier version of this reached into MapLibre's private
 * `style.sourceCaches` to count tiles. That is not a supported API and
 * it reported "no tiles" on a map that had fetched 28 of them, so
 * every map wrongly showed its fallback. This is the supported way.
 */
function hasPaintedTiles(instance: MlMap): boolean {
  try {
    const features = (
      instance as unknown as {
        queryRenderedFeatures?: () => unknown[];
      }
    ).queryRenderedFeatures?.();
    return Array.isArray(features) && features.length > 0;
  } catch {
    // If the map cannot be queried, do not claim it is empty: showing
    // the fallback over a map that is actually fine is worse than the
    // reverse.
    return true;
  }
}

/**
 * Switch a map to OSM's raster tiles when the vector source has failed
 * or has not loaded at all.
 *
 * The CARTO vector source can fail SILENTLY: the style, the fonts and
 * the sprite all load, and the map still renders an empty canvas while
 * showing attribution and a scale bar, because no vector tile ever
 * arrived. That is a plausible-looking but blank map, and it was
 * observed on the LIVE site as well as in this build on 12 November
 * 2026, so it is a provider outage rather than a per-page defect.
 *
 * `sourcedata` reports the failure when the tiles return an error
 * STATUS; a TIMING OUT service produces neither tiles nor a prompt
 * failure, which is why the caller also runs a watchdog.
 *
 * When CARTO's vector service works — the normal case — this never
 * runs and the map is exactly as before.
 */
function applyRasterFallbackIfNeeded(instance: MlMap): void {
  if (instance.getSource("journey-raster")) return;

  const style = instance.getStyle();
  const sources = (style?.sources ?? {}) as Record<
    string,
    { type?: string; url?: string } | undefined
  >;

  // Only fall back when there IS a vector source to fall back FROM.
  const hasVectorSource = Object.values(sources).some(
    (s) =>
      s?.type === "vector" &&
      !String(s.url ?? "").includes("tile.openstreetmap.org"),
  );
  if (!hasVectorSource) return;

  instance.addSource("journey-raster", {
    type: "raster",
    tiles: [OSM_RASTER_TILES],
    tileSize: 256,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  });

  // The raster layer goes ABOVE the (empty) vector layers.
  const layers = instance.getStyle()?.layers ?? [];
  const vectorLayerIds = layers
    .filter((l) => (l as { source?: string }).source === "protomaps")
    .map((l) => l.id);

  instance.addLayer(
    {
      id: "journey-raster-layer",
      type: "raster",
      source: "journey-raster",
      paint: { "raster-opacity": 1 },
    },
    vectorLayerIds.length
      ? vectorLayerIds[vectorLayerIds.length - 1]
      : undefined,
  );

  // Keep the reference palette's quiet, warm look on the raster tiles.
  instance.setPaintProperty("journey-raster-layer", "raster-saturation", -0.4);
  instance.setPaintProperty("journey-raster-layer", "raster-contrast", -0.05);
  instance.setPaintProperty(
    "journey-raster-layer",
    "raster-brightness-min",
    0.08,
  );
  instance.setPaintProperty(
    "journey-raster-layer",
    "raster-brightness-max",
    0.97,
  );
}

/**
 * Restyle the site's existing CARTO vector basemap toward the
 * reference palette: pale blue-green water, warm light land, quiet
 * borders, recessive roads.
 *
 * This is a RESTYLE of the basemap the whole site already uses — the
 * same tiles, the same attribution, the same provider policy. No new
 * provider, no new account, no new library.
 *
 * The layer ids are the CARTO `voyager-gl-style` ones. The style's own
 * paint properties are EXPRESSIONS (zoom-dependent `stops`), so a flat
 * replacement is used only where it cannot hide another layer: the
 * land fills are left alone, because painting them opaquely would
 * cover the boundaries, roads and labels underneath.
 */
function applyReferencePalette(instance: MlMap): void {
  // ONE PROPERTY AT A TIME.
  //
  // MapLibre's two-argument form (a whole property group) threw
  // "e.endsWith is not a function" from inside getPaintProperty: the
  // runtime resolved the call against the single-property signature
  // and treated the property GROUP as a property NAME. The
  // single-property form is unambiguous, so the palette is applied
  // property by property.
  //
  // THE PROPERTY NAME IS TYPED, NOT `string`.
  //
  // MapLibre's signature is
  // `setPaintProperty<K extends keyof AllPaintProperties>(layerId, name: K, value: AllPaintProperties[K])`,
  // so a `property: string` cannot be passed to it. Every call site
  // below uses a property that MapLibre defines -- `fill-color`,
  // `line-color`, `background-color` -- so the type is taken from
  // MapLibre's own union rather than cast away.
  const setPaint = <K extends keyof AllPaintProperties>(
    layerId: string,
    property: K,
    value: AllPaintProperties[K],
  ): void => {
    if (!instance.getLayer(layerId)) return;
    instance.setPaintProperty(layerId, property, value);
  };

  // Water: the reference's pale blue-green.
  setPaint("water", "fill-color", "#d7e3e0");
  setPaint("water_shadow", "fill-color", "#cfdedb");
  setPaint("waterway", "line-color", "#c6d6d3");

  // Boundaries: present but quiet.
  setPaint("boundary_county", "line-color", "rgba(33,28,22,0.14)");
  setPaint("boundary_state", "line-color", "rgba(33,28,22,0.18)");
  setPaint("boundary_country", "line-color", "rgba(33,28,22,0.26)");

  // The ground itself stays the basemap's own warm cream: the reference
  // shows light land, and the CARTO `background` is already that colour.
  setPaint("background", "background-color", "#f6f1e7");
}

function detectWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl = (canvas.getContext("webgl2") ??
      canvas.getContext("webgl") ??
      canvas.getContext(
        "experimental-webgl",
      )) as unknown as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getParameter(gl.VERSION);
    return true;
  } catch {
    return false;
  }
}
