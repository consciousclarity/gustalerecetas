/**
 * Interactive MapLibre GL footprint card for Gustale A2UI `/explore`.
 *
 * Reuses Gustale's shared `lib/basemap.ts` and `lib/maplibreLoader.ts`
 * (matching `JourneyMapCard.tsx` and `WorldMap.tsx`):
 *   - Dynamically imports `maplibre-gl` inside `useEffect` (safe for SSG).
 *   - Plots real published dish coordinates only — never fabricates pins.
 *   - Draws GeoJSON arcs ONLY for recorded `viewport.arcs` edges.
 *   - Positions `ScaleControl` at `bottom-left` clear of compact attribution
 *     and assigns a unique ARIA landmark (`Exploration footprint map`).
 *   - Always keeps the accessible coordinate list below so WebGL/tile failure
 *     remains 100% readable.
 */

import type { Map as MlMap } from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";
import type { A2UIViewportModel } from "../../lib/a2ui/protocol";
import {
  basemapTransformRequest,
  CARTO_VECTOR_STYLE_URL,
  OSM_RASTER_TILES,
  probeVectorTiles,
} from "../../lib/basemap";
import { loadMapLibre } from "../../lib/maplibreLoader";

interface AtlasMapCardProps {
  viewport: A2UIViewportModel;
}

function rasterFallbackStyle() {
  return {
    version: 8 as const,
    sources: {
      osm: {
        type: "raster" as const,
        tiles: [...OSM_RASTER_TILES],
        tileSize: 256,
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [
      {
        id: "osm-tiles",
        type: "raster" as const,
        source: "osm",
      },
    ],
  };
}

export function AtlasMapCard({ viewport }: AtlasMapCardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  const pins = viewport.pins;
  const arcs = viewport.arcs ?? [];
  useEffect(() => {
    const container = containerRef.current;
    if (!container || pins.length === 0) return;

    let cancelled = false;
    let map: MlMap | null = null;
    const markers: Array<{ remove: () => void }> = [];

    // Probe WebGL availability cleanly before initializing MapLibre
    let webglOk = false;
    try {
      const testCanvas = document.createElement("canvas");
      webglOk = Boolean(
        testCanvas.getContext("webgl2") || testCanvas.getContext("webgl"),
      );
    } catch {
      webglOk = false;
    }

    if (!webglOk) {
      setMapError("Interactive map needs WebGL; coordinates are listed below.");
      return;
    }

    setMapError(null);

    void Promise.all([loadMapLibre(), probeVectorTiles()])
      .then(([maplibregl, probe]) => {
        if (cancelled || !container) return;

        if (typeof maplibregl.setWorkerUrl === "function") {
          maplibregl.setWorkerUrl(maplibreWorkerUrl);
        }

        const firstPin = pins[0];
        const initialCenter: [number, number] = firstPin
          ? [firstPin.lng, firstPin.lat]
          : [100, 15];

        map = new maplibregl.Map({
          container,
          style:
            probe === "ok" ? CARTO_VECTOR_STYLE_URL : rasterFallbackStyle(),
          center: initialCenter,
          zoom: pins.length === 1 ? 5 : 2.5,
          attributionControl: { compact: true },
          transformRequest: basemapTransformRequest,
        });

        // Unique canvas landmark so axe `landmark-unique` never collides
        const canvas = map.getCanvas();
        if (canvas) {
          canvas.setAttribute("aria-label", "Exploration footprint map");
        }

        map.addControl(
          new maplibregl.NavigationControl({ showCompass: false }),
          "top-right",
        );
        map.addControl(
          new maplibregl.ScaleControl({ unit: "metric" }),
          "bottom-left",
        );

        map.on("load", () => {
          if (cancelled || !map) return;

          // Draw recorded arcs only (never inferred from dish order)
          if (arcs.length > 0) {
            const features = arcs.map((arc) => ({
              type: "Feature" as const,
              properties: {
                relationType: arc.relationType,
                hasSource: arc.hasSource,
              },
              geometry: {
                type: "LineString" as const,
                coordinates: [
                  [arc.fromLng, arc.fromLat],
                  [arc.toLng, arc.toLat],
                ],
              },
            }));

            map.addSource("a2ui-arcs", {
              type: "geojson",
              data: { type: "FeatureCollection", features },
            });

            map.addLayer({
              id: "a2ui-arcs-line",
              type: "line",
              source: "a2ui-arcs",
              paint: {
                "line-color": "#b04e29",
                "line-width": 2,
                "line-dasharray": [3, 2],
                "line-opacity": 0.85,
              },
            });
          }

          // Numbered terracotta/olive dish markers
          const bounds = new maplibregl.LngLatBounds();
          pins.forEach((pin, idx) => {
            const el = document.createElement("button");
            el.type = "button";
            el.className = "a2ui-map-pin";
            el.textContent = String(idx + 1);
            el.setAttribute(
              "aria-label",
              `${pin.dishName} (${pin.placeLabel})`,
            );
            el.title = `${pin.dishName} — ${pin.placeLabel}`;
            el.addEventListener("click", () => {
              window.location.href = `/dishes/${encodeURIComponent(pin.dishSlug)}`;
            });

            const marker = new maplibregl.Marker({ element: el })
              .setLngLat([pin.lng, pin.lat])
              .addTo(map as MlMap);
            markers.push(marker);
            bounds.extend([pin.lng, pin.lat]);
          });

          if (pins.length > 1) {
            map.fitBounds(bounds, { padding: 48, maxZoom: 6, duration: 0 });
          }
        });

        map.on("error", () => {
          // Non-fatal tile errors keep the accessible pin list readable below
        });
      })
      .catch(() => {
        if (!cancelled) {
          setMapError(
            "Interactive map unavailable; coordinates are listed below.",
          );
        }
      });

    return () => {
      cancelled = true;
      for (const m of markers) m.remove();
      map?.remove();
    };
  }, [pins, arcs]);

  return (
    <div className="a2ui-map-wrap">
      {pins.length > 0 && !mapError && (
        <div ref={containerRef} className="a2ui-map-canvas" />
      )}
      {mapError && <p className="a2ui-muted a2ui-map-fallback">{mapError}</p>}

      {pins.length > 0 ? (
        <ul className="a2ui-pin-list">
          {pins.map((pin, idx) => (
            <li key={pin.dishSlug} className="a2ui-pin-item">
              <div>
                <span className="a2ui-pin-num" aria-hidden="true">
                  {idx + 1}
                </span>
                <strong>
                  <a href={`/dishes/${encodeURIComponent(pin.dishSlug)}`}>
                    {pin.dishName}
                  </a>
                </strong>
                <span className="a2ui-pin-item__place">
                  {" "}
                  — {pin.placeLabel}
                </span>
              </div>
              <code className="a2ui-pin-item__coords">
                {pin.lat.toFixed(2)}°, {pin.lng.toFixed(2)}°
              </code>
            </li>
          ))}
        </ul>
      ) : (
        <p className="a2ui-muted">
          None of the selected dishes carry published coordinates yet.
        </p>
      )}

      {viewport.unmappedDishes.length > 0 && (
        <p className="a2ui-muted a2ui-pin-unmapped">
          Not yet pinned on the map:{" "}
          {viewport.unmappedDishes.map((d) => d.name).join(", ")}.
        </p>
      )}
    </div>
  );
}
