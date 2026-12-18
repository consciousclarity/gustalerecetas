/**
 * "Find it near you" — places near the reader where a dish may be
 * found, on a small map with a list beside it.
 *
 * It replaces the "Find the dish. Start a conversation." block. What it
 * keeps from that block's design, because the reasons still hold:
 *
 *   - It is a SEARCH, not a recommendation, and it says so. The places
 *     come from OpenStreetMap; the site has not visited them. They are
 *     kept visibly apart from "Where to eat it", which lists only the
 *     places the dish's own sources name.
 *   - Every place says WHAT it matched on — the name on its sign, or a
 *     cuisine tag — so the reader can judge the match themselves.
 *   - Nothing is invented. A dish with no matching place nearby gets an
 *     honest empty state and a way to search a full map.
 *
 * What is new: a "Use my location" button, the dish's names as filter
 * pills, and the map. The reader's exact position never leaves this tab
 * (see lib/nearby.ts).
 *
 * Map stack: the same MapLibre + CARTO basemap as "Where it belongs",
 * loaded lazily, only once there is something to show, with the same
 * WebGL check and tile probe. When the map cannot be drawn the list
 * still works on its own.
 */

import type { Marker, Map as MlMap, Popup } from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  basemapTransformRequest,
  CARTO_VECTOR_STYLE_URL,
  OSM_RASTER_TILES,
  probeVectorTiles,
} from "../lib/basemap";
import { loadMapLibre } from "../lib/maplibreLoader";
import {
  cuisineLabel,
  directionsUrl,
  formatDistance,
  type LatLng,
  mapsSearchUrl,
  type NearbyOrigin,
  type NearbyResponse,
  type NearbyTerm,
  type NearbyVenue,
  nearbyRequestPath,
  nearText,
  pillTerms,
  rankVenues,
} from "../lib/nearby";

export interface DishNearbyProps {
  slug: string;
  dishName: string;
  /** The dish's names, as the page builds them (variants are skipped). */
  names: { label: string; kind: string }[];
  /** Authored kitchen questions; the block shows none when there are none. */
  tableQuestions?: string[];
}

type Status =
  | { kind: "idle" }
  | { kind: "locating" }
  | { kind: "loading" }
  | { kind: "ready" }
  | { kind: "error"; message: string };

const MAP_LOAD_TIMEOUT_MS = 12_000;

export function DishNearby({
  slug,
  dishName,
  names,
  tableQuestions = [],
}: DishNearbyProps) {
  const pills = useMemo<NearbyTerm[]>(() => pillTerms(names), [names]);
  const primary = pills[0]?.label ?? dishName;

  const [placeText, setPlaceText] = useState("");
  const [origin, setOrigin] = useState<NearbyOrigin | null>(null);
  // An empty selection means "all names".
  const [selectedTerms, setSelectedTerms] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [data, setData] = useState<NearbyResponse | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLOListElement>(null);

  const activeTerms =
    selectedTerms.length > 0 ? selectedTerms : pills.map((p) => p.label);

  // ── The lookup ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!origin) return;
    const controller = new AbortController();
    setStatus({ kind: "loading" });
    setActiveId(null);
    const path = nearbyRequestPath(slug, origin, selectedTerms);
    fetch(path, {
      signal: controller.signal,
      headers: { accept: "application/json" },
    })
      .then(async (res) => {
        if (res.ok) return (await res.json()) as NearbyResponse;
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errorMessage(res.status, body.error, origin));
      })
      .then((body) => {
        setData(body);
        setStatus({ kind: "ready" });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setData(null);
        setStatus({
          kind: "error",
          message:
            err instanceof Error && err.message
              ? err.message
              : "The place lookup did not answer. Try again, or search on the map.",
        });
      });
    return () => controller.abort();
  }, [slug, origin, selectedTerms]);

  // Distances from where the reader actually is: the exact point this
  // tab kept, or the place the server found for a typed name.
  const from = useMemo<LatLng | null>(
    () => (origin?.kind === "point" ? origin.exact : data ? data.center : null),
    [origin, data],
  );
  const venues = useMemo<NearbyVenue[]>(
    () =>
      data && from ? rankVenues(data.venues, from, data.radiusMeters) : [],
    [data, from],
  );

  // ── Controls ───────────────────────────────────────────────────────
  const submitPlace = (event: React.FormEvent) => {
    event.preventDefault();
    const text = placeText.trim();
    if (text.length < 2) {
      setStatus({ kind: "error", message: "Type a city or a neighbourhood." });
      inputRef.current?.focus();
      return;
    }
    setOrigin({ kind: "place", text });
  };

  const locateMe = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus({
        kind: "error",
        message: "This browser cannot share a location. Type a city instead.",
      });
      inputRef.current?.focus();
      return;
    }
    setStatus({ kind: "locating" });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPlaceText("");
        setOrigin({
          kind: "point",
          exact: { lat: pos.coords.latitude, lng: pos.coords.longitude },
        });
      },
      (err) => {
        setStatus({
          kind: "error",
          message:
            err.code === err.PERMISSION_DENIED
              ? "Location is off for this site. Type a city instead."
              : "Your location could not be found. Type a city instead.",
        });
        inputRef.current?.focus();
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  };

  const togglePill = (label: string | null) => {
    if (label === null) {
      setSelectedTerms([]);
      return;
    }
    setSelectedTerms((current) => {
      const next = current.includes(label)
        ? current.filter((t) => t !== label)
        : [...current, label];
      // Every name chosen is the same as "all".
      return next.length === pills.length ? [] : next;
    });
  };

  const selectFromMap = useCallback((id: string) => {
    setActiveId(id);
    const item = listRef.current?.querySelector<HTMLElement>(
      `[data-venue-id="${CSS.escape(id)}"]`,
    );
    item?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);

  const searchTerm =
    selectedTerms.length === 1 ? (selectedTerms[0] ?? primary) : primary;
  const near = nearText(origin, data?.center.label ?? null);
  const mapsHref = mapsSearchUrl(searchTerm, near);
  const questions = tableQuestions.filter((q) => q && q.trim().length > 0);
  const busy = status.kind === "loading" || status.kind === "locating";
  const showResults =
    origin !== null && (status.kind === "ready" || status.kind === "loading");

  return (
    <section
      id="find-nearby"
      className="dish-content__section depth-section nearby dp-band"
      aria-labelledby="find-nearby-heading"
    >
      <div className="nearby__header">
        <div className="nearby__intro">
          <h2 id="find-nearby-heading">Find it near you</h2>
          <p className="nearby__lede">
            Places near you whose name or cuisine tag on OpenStreetMap matches{" "}
            {dishName} or one of its other names. This is a live search of the
            map, not a recommendation, and it is separate from{" "}
            <em>Where to eat it</em>, which lists only places the dish's own
            sources name.
          </p>
        </div>

        <form
          className="nearby__controls"
          onSubmit={submitPlace}
          aria-label="Find places near a city or your location"
        >
          <label className="nearby__label" htmlFor="nearby-place">
            Your city or neighbourhood
          </label>
          <div className="nearby__control-row">
            <input
              ref={inputRef}
              id="nearby-place"
              className="nearby__input"
              type="text"
              autoComplete="address-level2"
              placeholder="e.g. Chengdu, Marseille, Soho"
              value={placeText}
              onChange={(e) => setPlaceText(e.target.value)}
              maxLength={120}
            />
            <button type="submit" className="nearby__submit" disabled={busy}>
              Search
            </button>
          </div>
          <button
            type="button"
            className="nearby__locate"
            onClick={locateMe}
            disabled={busy}
          >
            Use my location
          </button>
        </form>
      </div>

      {pills.length > 1 ? (
        <fieldset className="nearby__pills">
          <legend className="nearby__sr-only">Names to search for</legend>
          <button
            type="button"
            className="nearby__pill"
            aria-pressed={selectedTerms.length === 0}
            onClick={() => togglePill(null)}
          >
            All names
          </button>
          {pills.map((p) => (
            <button
              key={p.label}
              type="button"
              className="nearby__pill"
              aria-pressed={selectedTerms.includes(p.label)}
              onClick={() => togglePill(p.label)}
            >
              {p.label}
            </button>
          ))}
        </fieldset>
      ) : null}

      <p className="nearby__status" role="status" aria-live="polite">
        {statusLine(status, data, venues.length, activeTerms)}
      </p>

      {showResults ? (
        <div className="nearby__split">
          <div className="nearby__list-panel">
            {status.kind === "loading" ? (
              <ol className="nearby__list" aria-busy="true">
                {[0, 1, 2, 3].map((i) => (
                  <li
                    key={i}
                    className="nearby__item nearby__item--skeleton"
                    aria-hidden="true"
                  />
                ))}
              </ol>
            ) : venues.length > 0 ? (
              <ol className="nearby__list" ref={listRef}>
                {venues.map((v, i) => (
                  <li
                    key={v.id}
                    data-venue-id={v.id}
                    className="nearby__item"
                    data-active={activeId === v.id || undefined}
                    onMouseEnter={() => setHoverId(v.id)}
                    onMouseLeave={() => setHoverId(null)}
                  >
                    <span
                      className={`nearby__rank nearby__rank--${v.tier === "exact_match" ? "exact" : "cuisine"}`}
                      aria-hidden="true"
                    >
                      {i + 1}
                    </span>
                    <div className="nearby__item-body">
                      <button
                        type="button"
                        className="nearby__name"
                        onClick={() => setActiveId(v.id)}
                        onFocus={() => setHoverId(v.id)}
                        onBlur={() => setHoverId(null)}
                      >
                        {v.name}
                      </button>
                      <span className="nearby__meta">
                        {formatDistance(v.distanceMeters)}
                        {v.address ? ` · ${v.address}` : ""}
                      </span>
                      <span className="nearby__match">
                        <span
                          className={`nearby__badge nearby__badge--${v.tier === "exact_match" ? "exact" : "cuisine"}`}
                        >
                          {v.tier === "exact_match"
                            ? "Name or dish match"
                            : "Cuisine match"}
                        </span>{" "}
                        {v.matchedOn.kind === "name"
                          ? `name has “${v.matchedOn.value}”`
                          : `tagged “${cuisineLabel(v.matchedOn.value)}”`}
                      </span>
                      <a
                        className="nearby__directions"
                        href={directionsUrl(v)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Directions
                      </a>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="nearby__empty">
                <p>
                  No place within{" "}
                  {Math.round((data?.radiusMeters ?? 15_000) / 1000)} km is
                  tagged with these names on OpenStreetMap. The map does not
                  record every restaurant, so a full map search may still find
                  one.
                </p>
              </div>
            )}
          </div>

          <div className="nearby__map-panel">
            {status.kind === "ready" && from && venues.length > 0 ? (
              <NearbyMap
                center={from}
                venues={venues}
                activeId={activeId}
                hoverId={hoverId}
                onSelect={selectFromMap}
              />
            ) : (
              <div className="nearby__map-placeholder" aria-hidden="true" />
            )}
            <MapLegend />
          </div>
          {/* Docked bottom-right of the map on a wide screen; full width
              under the list on a narrow one (see field-guide.css). */}
          <a
            className="nearby__maps-link"
            href={mapsHref}
            target="_blank"
            rel="noopener noreferrer"
          >
            Search on the map
          </a>
        </div>
      ) : (
        <p className="nearby__maps-fallback">
          <a
            href={mapsHref}
            target="_blank"
            rel="noopener noreferrer"
            className="nearby__maps-link nearby__maps-link--inline"
          >
            Search on the map
          </a>
        </p>
      )}

      {data && showResults ? (
        <p className="nearby__attribution">
          {data.attribution}. Matches are by name and tag only; check with the
          place before you go.
        </p>
      ) : null}

      {questions.length > 0 ? (
        <div className="nearby__questions">
          <h3 className="nearby__questions-heading">Before you order</h3>
          <p className="nearby__questions-lede">
            Questions that separate {dishName} from versions that only share its
            name.
          </p>
          <ul className="nearby__question-list">
            {questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function statusLine(
  status: Status,
  data: NearbyResponse | null,
  shown: number,
  activeTerms: readonly string[],
): string {
  switch (status.kind) {
    case "idle":
      return "Search a city, or share your location, to see places nearby.";
    case "locating":
      return "Finding your location…";
    case "loading":
      return "Looking for places nearby… this can take up to half a minute.";
    case "error":
      return status.message;
    case "ready": {
      if (!data) return "";
      const where = data.center.label
        ? ` near ${data.center.label}`
        : " near you";
      const terms = activeTerms.length === 1 ? ` for “${activeTerms[0]}”` : "";
      const widened = data.widened
        ? ` (widened to ${Math.round(data.radiusMeters / 1000)} km)`
        : "";
      return shown === 0
        ? `Nothing found${terms}${where}${widened}.`
        : `${shown} ${shown === 1 ? "place" : "places"}${terms}${where}${widened}, closest first.`;
    }
  }
}

function errorMessage(
  status: number,
  code: string | undefined,
  origin: NearbyOrigin,
): string {
  if (code === "place_not_found" && origin.kind === "place") {
    return `“${origin.text}” could not be found on the map. Try a nearby city.`;
  }
  if (status === 429)
    return "Too many searches from here. Try again in a few minutes.";
  if (status === 400) return "Type a city or a neighbourhood.";
  return "The place lookup did not answer. Try again, or search on the map.";
}

function MapLegend() {
  return (
    <ul className="nearby__legend" aria-label="Map legend">
      <li>
        <span
          className="nearby__legend-key nearby__legend-key--exact"
          aria-hidden="true"
        />
        Name or dish match
      </li>
      <li>
        <span
          className="nearby__legend-key nearby__legend-key--cuisine"
          aria-hidden="true"
        />
        Cuisine match
      </li>
      <li>
        <span
          className="nearby__legend-key nearby__legend-key--center"
          aria-hidden="true"
        />
        You / search centre
      </li>
    </ul>
  );
}

// ── The mini-map ─────────────────────────────────────────────────────

interface NearbyMapProps {
  center: LatLng;
  venues: NearbyVenue[];
  activeId: string | null;
  hoverId: string | null;
  onSelect: (id: string) => void;
}

function NearbyMap({
  center,
  venues,
  activeId,
  hoverId,
  onSelect,
}: NearbyMapProps) {
  const containerRef = useRef<HTMLElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markersRef = useRef<Map<string, { marker: Marker; el: HTMLElement }>>(
    new Map(),
  );
  const popupRef = useRef<Popup | null>(null);
  const libRef = useRef<Awaited<ReturnType<typeof loadMapLibre>> | null>(null);
  const loadedRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [tilesNote, setTilesNote] = useState<string | null>(null);

  // Create the map once; the markers follow the props in the effect
  // below, so the center is only the starting view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: created once on purpose
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    if (!detectWebGL()) {
      setFailed(
        "The map needs WebGL, which this browser has turned off. The list has every place.",
      );
      return;
    }
    // Two different failures, kept apart. If MapLibre itself never
    // arrives, there is no map: say so and leave the list. If the map
    // exists but its basemap never loads, the numbered markers are
    // still right relative to each other, so they stay, with a note.
    const watchdog = window.setTimeout(() => {
      if (cancelled) return;
      if (!mapRef.current) {
        setFailed("The map could not be loaded. The list has every place.");
      } else if (!loadedRef.current) {
        setTilesNote(
          "The background map did not load; the markers are still placed.",
        );
      }
    }, MAP_LOAD_TIMEOUT_MS);

    void loadMapLibre()
      .then(async (maplibregl) => {
        if (cancelled) return;
        maplibregl.setWorkerUrl(maplibreWorkerUrl);
        const probe = await probeVectorTiles();
        if (cancelled) return;
        if (probe === "network_down") {
          setFailed(
            "The map service could not be reached. The list has every place.",
          );
          return;
        }
        const map = new maplibregl.Map({
          container,
          style: probe === "ok" ? CARTO_VECTOR_STYLE_URL : rasterStyle(),
          center: [center.lng, center.lat],
          zoom: 12,
          // The bottom corners hold the legend and the map-search
          // button, so the basemap credit goes top-left.
          attributionControl: false,
          transformRequest: basemapTransformRequest,
          canvasContextAttributes: { preserveDrawingBuffer: true },
        });
        map.addControl(
          new maplibregl.AttributionControl({ compact: true }),
          "top-left",
        );
        map.addControl(
          new maplibregl.NavigationControl({ showCompass: false }),
          "top-right",
        );
        libRef.current = maplibregl;
        mapRef.current = map;
        popupRef.current = new maplibregl.Popup({
          closeButton: false,
          closeOnClick: false,
          offset: 16,
          maxWidth: "220px",
        });
        map.on("load", () => {
          loadedRef.current = true;
          setTilesNote(null);
        });
        // Markers are DOM elements and do not wait for the basemap.
        setReady(true);
      })
      .catch(() => {
        if (!cancelled)
          setFailed("The map could not be loaded. The list has every place.");
      });

    return () => {
      cancelled = true;
      window.clearTimeout(watchdog);
      popupRef.current?.remove();
      mapRef.current?.remove();
      mapRef.current = null;
      markersRef.current.clear();
    };
  }, []);

  // Draw the markers whenever the places change.
  useEffect(() => {
    const map = mapRef.current;
    const lib = libRef.current;
    if (!ready || !map || !lib) return;
    for (const { marker } of markersRef.current.values()) marker.remove();
    markersRef.current.clear();

    const centerEl = document.createElement("div");
    centerEl.className = "nearby__pin nearby__pin--center";
    centerEl.setAttribute("aria-hidden", "true");
    const centerMarker = new lib.Marker({ element: centerEl })
      .setLngLat([center.lng, center.lat])
      .addTo(map);
    markersRef.current.set("__center", { marker: centerMarker, el: centerEl });

    const bounds = new lib.LngLatBounds(
      [center.lng, center.lat],
      [center.lng, center.lat],
    );
    venues.forEach((v, i) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `nearby__pin nearby__pin--${v.tier === "exact_match" ? "exact" : "cuisine"}`;
      el.textContent = String(i + 1);
      el.setAttribute("aria-label", `${i + 1}. ${v.name}`);
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        onSelect(v.id);
      });
      const marker = new lib.Marker({ element: el })
        .setLngLat([v.lng, v.lat])
        .addTo(map);
      markersRef.current.set(v.id, { marker, el });
      bounds.extend([v.lng, v.lat]);
    });
    // Extra room at the bottom, where the legend and the button sit,
    // so no marker hides under them.
    map.fitBounds(bounds, {
      padding: { top: 48, right: 56, bottom: 110, left: 48 },
      maxZoom: 15,
      duration: 0,
    });
  }, [ready, venues, center.lat, center.lng, onSelect]);

  // Highlight and open the popup for the active or hovered place.
  useEffect(() => {
    const map = mapRef.current;
    const popup = popupRef.current;
    if (!ready || !map || !popup) return;
    for (const [id, { el }] of markersRef.current) {
      el.toggleAttribute("data-active", id === activeId);
      el.toggleAttribute("data-hover", id === hoverId);
    }
    const focusId = activeId ?? hoverId;
    const venue = focusId ? venues.find((v) => v.id === focusId) : undefined;
    if (!venue) {
      popup.remove();
      return;
    }
    // Built with DOM text nodes, never HTML: a place's name comes from
    // OpenStreetMap and is not ours to trust as markup.
    const body = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = venue.name;
    const meta = document.createElement("div");
    meta.textContent =
      formatDistance(venue.distanceMeters) +
      (venue.address ? ` · ${venue.address}` : "");
    body.append(name, meta);
    popup.setLngLat([venue.lng, venue.lat]).setDOMContent(body).addTo(map);
    if (activeId === venue.id)
      map.easeTo({ center: [venue.lng, venue.lat], duration: 300 });
  }, [ready, activeId, hoverId, venues]);

  return (
    <div className="nearby__map-wrap">
      <section
        ref={containerRef}
        className="nearby__map"
        aria-label="Map of the places in the list"
        hidden={failed !== null}
      />
      {failed ? <p className="nearby__map-failed">{failed}</p> : null}
      {!failed && tilesNote ? (
        <p className="nearby__map-note">{tilesNote}</p>
      ) : null}
    </div>
  );
}

function rasterStyle() {
  return {
    version: 8 as const,
    sources: {
      "nearby-raster": {
        type: "raster" as const,
        tiles: [OSM_RASTER_TILES],
        tileSize: 256,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      },
    },
    layers: [
      {
        id: "nearby-raster-layer",
        type: "raster" as const,
        source: "nearby-raster",
        paint: { "raster-saturation": -0.4 },
      },
    ],
  };
}

function detectWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl = (canvas.getContext("webgl2") ??
      canvas.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getParameter(gl.VERSION);
    return true;
  } catch {
    return false;
  }
}

export default DishNearby;
