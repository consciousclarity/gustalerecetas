/**
 * THE ATLAS ISLAND — the whole atlas, as one client island.
 *
 * WHY ONE ISLAND AND NOT THREE
 * -----------------------------
 *
 * The mockup shows three pieces that must agree with each other: the
 * filter rail, the map, and the place panel. If they were three
 * islands, the filter's state would have to cross the island boundary
 * on every keystroke, and the map's own re-render would be a message
 * between siblings. One island keeps the state in one place — a
 * `useState` — and the three pieces are three views of it.
 *
 * WHERE THE DATA COMES FROM
 * -------------------------
 *
 * The dishes are fetched on the CLIENT, not baked into the page. The
 * map is already an island that fetches its own connections, and the
 * atlas needs the dishes to answer a filter question. A static build
 * that baked 121 dishes into the page would also bake them into every
 * cached copy of it — and the atlas's whole point is that the filter
 * is live.
 *
 * So the page ships as a shell, and the island fills it. The shell has
 * a message for the reader until the island mounts, and the island
 * replaces it.
 *
 * THE URL IS THE STATE
 * --------------------
 *
 * The filter is in the query string: `?q=&family=&technique=&course=
 * &kinds=`. That makes a filtered atlas a LINK a reader can send to
 * someone else, and it makes the browser's back button work — both of
 * which a reader of an atlas expects without being told.
 *
 * The kinds are a COMMA-SEPARATED list, and the DEFAULT is the
 * three kinds the blueprint wants drawn. `family` is deliberately NOT
 * in the default: the blueprint says to stop drawing it, and it is 47
 * of the 82 live connections. A reader who wants it asks for it.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type FacetOption,
  getAtlasConnections,
  getMapDishes,
  type MapConnection,
  type MapDish,
} from "../lib/api";
import { drawingGroupsForKind } from "../lib/atlas-connection-kinds";
import {
  type AtlasFilterState,
  DEFAULT_KINDS,
  drawableKinds,
  readAtlasFilters,
  writeAtlasFilters,
} from "../lib/atlas-filters";
import type { PublicRelationshipKind } from "../lib/public-relationship";
import {
  type RelationshipKind,
  relationshipKindFor,
} from "../lib/relationship-grammar";
import { AtlasFilters } from "./AtlasFilters";
import { AtlasA2UILens } from "./a2ui/AtlasA2UILens";
import { PlacePanel } from "./PlacePanel";
import { WorldMap } from "./WorldMap";

/**
 * The kinds the atlas draws.
 *
 * `family` is left out on purpose — the blueprint says "Stop drawing
 * relation type `family`". The other three are the whole grammar
 * minus that one.
 *
 * IT IS NEVER DRAWN, NOT MERELY OFF BY DEFAULT.
 *
 * `family` is 47 of the 82 connections on the live data — nearly
 * three fifths of every edge on the map — and it is a relationship
 * the grammar has since dissolved: "same family" said that two dishes
 * resemble each other, which is what `likeness` now says. Leaving a
 * way to switch it back on (through the URL, say) would keep drawing
 * the very thing the blueprint retires, one query string away.
 *
 * So the exclusion is applied to EVERY kind set, whatever produced
 * it: the default, the URL, and a reader's click. `FILTERED_KINDS` is
 * the only kind set the atlas ever uses.
 */
/** The atlas's three views. */
export type AtlasView = "map" | "list" | "timeline";

const EMPTY_FACETS: {
  family: FacetOption[];
  technique: FacetOption[];
  course: FacetOption[];
} = { family: [], technique: [], course: [] };

export interface AtlasIslandProps {
  /**
   * The dishes, baked in at BUILD time.
   *
   * They are the first paint, not the source of truth: the island
   * fetches the live list on hydration, because the filter is the point
   * of the page and a filter over a baked-in list would be a filter
   * over a stale copy.
   */
  initialDishes?: MapDish[];
}

export function AtlasIsland({ initialDishes = [] }: AtlasIslandProps = {}) {
  const [filters, setFilters] = useState<AtlasFilterState>(() =>
    readAtlasFilters(
      typeof window === "undefined" ? "" : window.location.search,
    ),
  );
  const [dishes, setDishes] = useState<MapDish[]>(initialDishes);
  const [facets, setFacets] = useState(EMPTY_FACETS);
  const [connections, setConnections] = useState<MapConnection[]>([]);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<string | null>(null);
  const [panelTab, setPanelTab] = useState<"place" | "a2ui">("place");
  const [loading, setLoading] = useState(initialDishes.length === 0);
  const [error, setError] = useState<string | null>(null);

  // ─── The data ───
  //
  // The dishes and the connections are two different endpoints with
  // two different shapes, so they are two fetches. They are started
  // together rather than in sequence: the connections are small and
  // the map shows its dishes as soon as they arrive.
  useEffect(() => {
    let cancelled = false;

    getMapDishes()
      .then((res) => {
        if (cancelled) return;
        setDishes(res.dishes);
        if (res.facets) setFacets(res.facets);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "the map could not be loaded",
        );
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
      });

    getAtlasConnections()
      .then((res) => {
        if (cancelled) return;
        setConnections(res.connections ?? []);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        // The connections are NOT fatal. The map still shows the
        // dishes; only the edges are missing. Saying so is better than
        // showing an empty map as though the data were empty.
        setConnectionError(
          err instanceof Error
            ? err.message
            : "the connections could not be loaded",
        );
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // ─── The filter, in the URL ───
  //
  // EVERY kind-set change passes through here, so this is where the
  // atlas's one hard rule is enforced: `family` is never drawn.
  //
  // A kind set that arrives here is filtered, not trusted. That covers
  // the URL, the rail's checkboxes and the map's own legend -- a
  // kind set that named `family` would come back without it.
  const update = useCallback((patch: Partial<AtlasFilterState>) => {
    setFilters((prev) => {
      const next = { ...prev, ...patch };
      if (next.kinds) {
        next.kinds = drawableKinds(next.kinds);
      }
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", writeAtlasFilters(next));
      }
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setFilters({
      q: "",
      family: "",
      technique: "",
      course: "",
      kinds: new Set(DEFAULT_KINDS),
      sourceOnly: false,
    });
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        writeAtlasFilters(readAtlasFilters("")),
      );
    }
  }, []);

  /**
   * Switch a connection KIND on or off.
   *
   * The kind is a PUBLIC kind — "Associated with", "Resembles",
   * "Influenced" — the same three the map's legend teaches and the same
   * three the home page teaches.
   *
   * The filter's `kinds` set holds the DRAWING groups, because that is
   * what the map layer draws. So the public kind is mapped to the
   * groups it covers here, and a single click switches every group
   * the kind is made of.
   *
   * "Influenced" covers BOTH descent and migration. Switching it off
   * must take both line styles with it, or the reader switches a kind
   * off and its lines stay on the map.
   */
  const toggleKind = useCallback((kind: PublicRelationshipKind) => {
    const groups = drawingGroupsForKind(kind);
    if (groups.length === 0) return;
    setFilters((prev) => {
      const kinds = new Set(prev.kinds);
      const isOn = groups.some((g) => kinds.has(g));
      for (const g of groups) {
        if (isOn) kinds.delete(g);
        else kinds.add(g);
      }
      // `drawableKinds` is the one place that says `family` is never
      // drawn, and this is a path into the state too.
      const next = { ...prev, kinds: drawableKinds(kinds) };
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", writeAtlasFilters(next));
      }
      return next;
    });
  }, []);

  // ─── The filtered dishes ───
  //
  // The TEXT query matches the dish's name, its description, and the
  // place it belongs to — "Find a place or dish" is the rail's own
  // label, so a place name must find something.
  const visibleDishes = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return dishes.filter((d) => {
      if (
        filters.family &&
        !(d.facets?.family ?? []).includes(filters.family)
      ) {
        return false;
      }
      if (
        filters.technique &&
        !(d.facets?.technique ?? []).includes(filters.technique)
      ) {
        return false;
      }
      if (
        filters.course &&
        !(d.facets?.course ?? []).includes(filters.course)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        d.canonicalName.toLowerCase().includes(q) ||
        (d.shortDescription ?? "").toLowerCase().includes(q) ||
        d.region.name.toLowerCase().includes(q)
      );
    });
  }, [dishes, filters]);

  // ─── The filtered connections ───
  //
  // A connection is drawn when BOTH of its dishes are still on the
  // map and its kind is enabled. A connection to a dish the filter
  // removed is not drawn, because the reader would see an edge
  // leading to nothing.
  const visibleConnections = useMemo(() => {
    const slugs = new Set(visibleDishes.map((d) => d.slug));
    return connections.filter((c) => {
      // The connection's `relationship` is the RELATION TYPE
      // ("similar_form", "family"), and the filter's kinds are the
      // grammar's GROUPS ("likeness", "family"). `relationshipKindFor`
      // is the mapping between them — it throws on an unmapped type
      // rather than guessing.
      const kind = relationshipKindFor(c.relationship);
      if (!filters.kinds.has(kind)) return false;
      if (!slugs.has(c.from.slug)) return false;
      if (!slugs.has(c.to.slug)) return false;
      // The "Only claims with a source" switch. A connection without a
      // source is an editor's assertion that has no published evidence
      // behind it — the reader can ask to see only the evidenced ones.
      if (filters.sourceOnly && !c.hasSource) return false;
      return true;
    });
  }, [connections, visibleDishes, filters.kinds, filters.sourceOnly]);

  // ─── The panel's dishes ───
  //
  // The panel describes the MAP, so it counts the dishes the map is
  // showing for the selected place — not the place's full total.
  const panelDishes = useMemo(() => {
    if (!selectedPlace) return [];
    return visibleDishes.filter((d) => d.region.name === selectedPlace);
  }, [visibleDishes, selectedPlace]);

  if (error) {
    return (
      <div className="atlas__error">
        <p>The atlas could not be loaded: {error}</p>
      </div>
    );
  }

  return (
    <div className="atlas">
      <div className="atlas__views" role="group" aria-label="Atlas view">
        <a className="atlas__view is-current" href="/atlas" aria-current="page">
          Map
        </a>
        <a className="atlas__view" href="/places">
          List
        </a>
        {/*
          THE TIMELINE IS NOT SHOWN AT ALL.

          D21-12 says to hide it, and a view that is rendered greyed-out
          is still a view the reader is invited to want. The atlas has
          two views — a map and a list — and the third is not built.

          The "Timeline" label used to be rendered as a disabled span
          with a tooltip saying it was not built yet. That is the
          pattern this file removes everywhere: a thing that does not
          exist is not offered, not offered and withdrawn.
        */}
      </div>

      <div className="atlas__grid">
        <div className="atlas__rail">
          <AtlasFilters
            filters={filters}
            dishes={visibleDishes}
            facets={facets}
            connectionCount={visibleConnections.length}
            onChange={update}
            onToggleKind={toggleKind}
            onReset={reset}
            connectionError={connectionError}
          />
        </div>

        <div className="atlas__map">
          {loading ? (
            <p className="atlas__loading">Loading the atlas…</p>
          ) : (
            <WorldMap
              dishes={visibleDishes}
              showConnections
              connections={visibleConnections}
              enabledKinds={filters.kinds}
              onToggleKind={(kinds) => update({ kinds })}
              onSelectPlace={setSelectedPlace}
              selectedPlace={selectedPlace}
            />
          )}
          {/*
            The map's own footnote, from the mockup.

            It says what the map is showing and -- more usefully -- what
            it is NOT showing: an arrow is drawn only where a SOURCE
            documents the influence. A reader who sees a dish on the map
            with no edges should know that is because nothing has been
            documented, not because the dish stands alone.
          */}
          <p className="atlas__map-note">
            Numbers count dishes associated with a place. Arrows appear only
            where a source documents influence.
          </p>
        </div>

        <div className="atlas__panel">
          <div
            className="a2ui-panel-tabs"
            role="tablist"
            aria-label="Atlas inspector mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === "place"}
              className={`a2ui-panel-tab${panelTab === "place" ? " is-active" : ""}`}
              onClick={() => setPanelTab("place")}
            >
              Place
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === "a2ui"}
              className={`a2ui-panel-tab${panelTab === "a2ui" ? " is-active" : ""}`}
              onClick={() => setPanelTab("a2ui")}
            >
              Ask the Atlas
            </button>
          </div>
          {panelTab === "place" ? (
            <PlacePanel
              place={selectedPlace}
              dishes={panelDishes}
              totalDishes={visibleDishes.length}
            />
          ) : (
            <AtlasA2UILens
              selectedPlace={selectedPlace}
              placeDishes={panelDishes}
              sourceOnly={filters.sourceOnly}
              onFocusPlace={(placeName) => setSelectedPlace(placeName)}
              onToggleSourceOnly={(next) => update({ sourceOnly: next })}
            />
          )}
        </div>
      </div>
    </div>
  );
}
