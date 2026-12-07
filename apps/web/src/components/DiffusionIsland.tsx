/**
 * THE DIFFUSION MAP — the map of how dishes travelled.
 *
 * WHAT IT IS
 * ----------
 * A second mode on `/atlas`: the existing catalogue map, and this.
 * The catalogue map answers "where are the dishes". This one answers
 * "how did they get there, when, and on what evidence".
 *
 * WHY IT IS ONE ISLAND
 * ---------------------
 * The era scrubber, the ingredient filter, the map and the detail
 * card all have to agree with each other on every frame. A scrub to
 * "1850–1950" has to change the pins, the arcs, the counts in the
 * legend and the list at the same moment. Split across islands, that
 * is a message between siblings on every frame. One island, one
 * `useState`, four views of it.
 *
 * WHY THE DATA IS STATIC
 * -----------------------
 * The graph is generated at BUILD time (`scripts/generate-diffusion-
 * graph.mjs`) and imported as JSON. No runtime fetch, no runtime
 * database, no runtime failure mode -- and the numbers in the legend
 * are the numbers the build saw, not the numbers a stale cached API
 * happens to return.
 *
 * THE HONESTY RULES, AGAIN
 * ------------------------
 * These are the rules the generator holds to, and the island holds
 * to the same ones. Each is a place where the easy version lies:
 *
 * 1. An ARC is drawn only for a real `dish_journey_movements` row.
 *    Two dishes that share an ingredient are NOT joined by a line.
 * 2. A beat with no date is UNDATED. The era scrubber counts it in
 *    "no chronology" and NEVER slides it into an era.
 * 3. A beat with no coordinates is not plotted. It stays in the
 *    dish's list, and the reader is told it has no place.
 * 4. A beat's PRECISION is shown. "the 1900s" is not "1900".
 * 5. The evidence kind and the source are on the card. A reader can
 *    click through to the source.
 *
 * THE FALLBACK
 * ------------
 * WebGL is not always there -- an old machine, a blocked WebGL
 * context, a browser with it turned off. When MapLibre cannot start,
 * the island shows a READABLE LIST of the same beats, with the same
 * filters, and the map's absence costs the reader nothing but the
 * picture. The list is not a consolation prize: it is the same data,
 * and it is always in the DOM.
 */

import { useCallback, useMemo, useRef, useState } from "react";
import type {
  DiffusionBeat,
  DiffusionEdge,
  DiffusionGraph,
  DiffusionNode,
} from "../lib/diffusion-graph";
import { loadMapLibre } from "../lib/maplibreLoader";
import { DiffusionCard } from "./DiffusionCard";
import { DiffusionMap } from "./DiffusionMap";
import { DiffusionMovementCard } from "./DiffusionMovementCard";

export interface DiffusionIslandProps {
  /** The graph, generated at build time. */
  graph: DiffusionGraph;
}

const ERA_ALL = "all";

/**
 * A CATEGORY SLUG, as a label a reader can read.
 *
 * The slugs are the catalogue's own: `fruit-spices`,
 * `processed-tomato-products`, `vegetable-fats-and-oils-edible`,
 * `onions-and-similar`, `garlic-and-similar`. Printed raw they read as
 * a machine name, not as a food group.
 *
 * The rule is deliberately simple: the hyphens become spaces, the
 * words are capitalised, and the trailing "-and-similar" is DROPPED
 * because "onions" is what the reader is being offered, not "onions
 * and everything in the same supermarket aisle".
 *
 * A slug that is already a plain word (`coconut`, `fish`) comes back
 * capitalised and otherwise untouched.
 */
function categoryLabel(slug: string): string {
  const trimmed = slug.replace(/-and-similar\b/, "").replace(/-+$/, "");
  return trimmed
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * The beats a filter keeps.
 *
 * The two filters are ANDed: a beat must be in the chosen era AND
 * carry the chosen ingredient category. A beat that is UNDATED is
 * kept by the era filter only when the era filter is "all" -- it is
 * never in an era, so it can never be in one.
 */
function beatsFor(
  graph: DiffusionGraph,
  era: string,
  category: string | null,
): DiffusionBeat[] {
  return graph.beats.filter((b) => {
    if (era !== ERA_ALL) {
      // A beat with no date is in NO era, so it can never be in one.
      // A beat whose period straddles a boundary is in SEVERAL, and
      // it is shown under every one of them -- the reader choosing
      // "1850-1950" should see a beat whose decade spans 1949 to
      // 1959, because that decade really does include 1949.
      if (!b.eras.includes(era)) return false;
    }
    if (category) {
      const node = graph.nodes.find((n) => n.slug === b.dish);
      if (!node?.categories.includes(category)) return false;
    }
    return true;
  });
}

export function DiffusionIsland({ graph }: DiffusionIslandProps) {
  const [era, setEra] = useState<string>(ERA_ALL);
  const [category, setCategory] = useState<string | null>(null);
  const [selected, setSelected] = useState<DiffusionBeat | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<DiffusionEdge | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);

  const beats = useMemo(
    () => beatsFor(graph, era, category),
    [graph, era, category],
  );

  const beatIds = useMemo(() => new Set(beats.map((b) => b.id)), [beats]);

  // The EDGES that survive the filter -- an arc whose endpoints are
  // both visible. An arc with one visible end is not half-drawn: it
  // is not drawn, because an arc between a visible point and an
  // invisible one is a line to nowhere.
  const edges = useMemo(
    () =>
      graph.edges.filter(
        (e) => beatIds.has(e.from) && beatIds.has(e.to) && e.plotted,
      ),
    [graph.edges, beatIds],
  );

  // The MOVEMENTS that survive the filter -- an evidenced movement
  // whose endpoints are both visible, whether or not it can be drawn.
  //
  // This is NOT the same number as the arcs. A movement whose end has
  // no coordinates is still a movement the records support; it is
  // listed, it is citable, and it is simply not an arc on the map.
  // Reporting only the arcs would say "7 evidenced movements" on a
  // page whose own lede says "10" -- two numbers, one map, and no
  // way for a reader to tell which is which.
  const movements = useMemo(
    () => graph.edges.filter((e) => beatIds.has(e.from) && beatIds.has(e.to)),
    [graph.edges, beatIds],
  );

  // The nodes that survive: a dish with at least one visible beat.
  const nodes = useMemo(() => {
    const byDish = new Map<string, DiffusionBeat[]>();
    for (const b of beats) {
      const list = byDish.get(b.dish) ?? [];
      list.push(b);
      byDish.set(b.dish, list);
    }
    return [...byDish.entries()].map(([slug, bs]) => {
      const node = graph.nodes.find((n) => n.slug === slug);
      return { ...(node as DiffusionNode), beats: bs } as DiffusionNode & {
        beats: DiffusionBeat[];
      };
    });
  }, [beats, graph.nodes]);

  // The COUNTS, computed from what is on screen right now -- not from
  // the totals in the graph file. A legend that reports the build's
  // totals while the map shows a filtered subset is a legend that
  // does not describe the map.
  const counts = useMemo(() => {
    let undated = 0;
    let unplaced = 0;
    let straddling = 0;
    // The count of beats in each era. A beat whose period straddles a
    // boundary is in SEVERAL eras, so these sum to more than the beat
    // count -- and the note under the scrubber says so.
    const eraCounts: Record<string, number> = {};
    for (const b of beats) {
      // A beat with NO date is undated. A beat whose period straddles
      // an era boundary is in several eras but it DOES have a date,
      // so it is not undated -- it is counted in each era it touches.
      if (b.eras.length === 0) undated++;
      if (b.eras.length > 1) straddling++;
      for (const e of b.eras) eraCounts[e] = (eraCounts[e] ?? 0) + 1;
      if (!b.plotted) unplaced++;
    }
    return {
      beats: beats.length,
      dishes: nodes.length,
      arcs: edges.length,
      movements: movements.length,
      undated,
      unplaced,
      straddling,
      eraCounts,
    };
  }, [beats, nodes, edges, movements]);

  // The ingredient categories, with their counts, from the beats that
  // are on screen. A category with no beat left is not offered.
  const categories = useMemo(() => {
    const countsByCat = new Map<string, number>();
    for (const n of nodes) {
      for (const c of n.categories) {
        countsByCat.set(c, (countsByCat.get(c) ?? 0) + 1);
      }
    }
    return [...countsByCat.entries()]
      .map(([slug, count]) => ({ slug, count }))
      .sort((a, b) => b.count - a.count || a.slug.localeCompare(b.slug));
  }, [nodes]);

  const onSelectBeat = useCallback((beat: DiffusionBeat | null) => {
    setSelected(beat);
    // Opening a beat CLOSES a movement, and the other way about. Two
    // cards open at once would leave the reader guessing which one
    // the map is talking about.
    if (beat) setSelectedEdge(null);
  }, []);

  const onSelectEdge = useCallback((edge: DiffusionEdge | null) => {
    setSelectedEdge(edge);
    if (edge) setSelected(null);
  }, []);

  const reset = useCallback(() => {
    setEra(ERA_ALL);
    setCategory(null);
    setSelected(null);
    setSelectedEdge(null);
  }, []);

  return (
    <div className="dm">
      {/* ── THE CONTROLS ─────────────────────────────────────────── */}
      <div className="dm__controls">
        <fieldset className="dm__eras">
          <legend className="dm__legend">Historical era</legend>
          <div className="dm__era-row">
            <button
              type="button"
              className={`dm__era ${era === ERA_ALL ? "is-on" : ""}`}
              aria-pressed={era === ERA_ALL}
              onClick={() => setEra(ERA_ALL)}
            >
              All eras
            </button>
            {graph.eras.map((e) => (
              <button
                key={e.id}
                type="button"
                className={`dm__era ${era === e.id ? "is-on" : ""}`}
                aria-pressed={era === e.id}
                onClick={() => setEra(e.id)}
              >
                {e.label}
                {/*
                  The count is IN the button, so a screen reader
                  announces "1950-present, 13 beats" rather than the
                  reader having to click and count.

                  The count is the number of beats IN that era -- and
                  because a beat whose period straddles a boundary is
                  in both, the counts can sum to more than the number
                  of beats on screen. The note below says so.
                */}
                <span className="dm__era-count">
                  {counts.eraCounts[e.id] ?? 0}
                </span>
              </button>
            ))}
          </div>
          <p className="dm__note">
            {counts.undated > 0 ? (
              <>
                <strong>{counts.undated}</strong> of the beats on screen have no
                date at all. They are counted separately and never placed in an
                era.
              </>
            ) : (
              "Every beat on screen has a date."
            )}
            {/*
              The era counts are counts of ERAS, not of beats. A beat
              whose period straddles a boundary -- a decade anchored at
              1950 is the 1950s, and the 1950s begin in one era and end
              in another -- is counted in both, so the numbers above can
              add up to more than there are beats. Saying so is the
              honest thing; letting the reader wonder is not.
            */}
            {counts.straddling > 0 && (
              <>
                {" "}
                <strong>{counts.straddling}</strong>{" "}
                {counts.straddling === 1 ? "beat falls" : "beats fall"} on an
                era boundary and {counts.straddling === 1 ? "is" : "are"}{" "}
                counted in both.
              </>
            )}
          </p>
        </fieldset>

        <fieldset className="dm__cats">
          <legend className="dm__legend">Ingredient category</legend>
          {categories.length === 0 ? (
            <p className="dm__note">
              No ingredient category is evidenced for the dishes on screen.
            </p>
          ) : (
            <div className="dm__cat-row">
              <button
                type="button"
                className={`dm__cat ${category === null ? "is-on" : ""}`}
                aria-pressed={category === null}
                onClick={() => setCategory(null)}
              >
                All
              </button>
              {categories.map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  className={`dm__cat ${category === c.slug ? "is-on" : ""}`}
                  aria-pressed={category === c.slug}
                  onClick={() => setCategory(c.slug)}
                >
                  {categoryLabel(c.slug)}{" "}
                  <span className="dm__cat-count">{c.count}</span>
                </button>
              ))}
            </div>
          )}
        </fieldset>

        <div className="dm__counts" role="status" aria-live="polite">
          <span>
            <strong>{counts.beats}</strong> beats
          </span>
          <span>
            <strong>{counts.dishes}</strong> dishes
          </span>
          <span>
            <strong>{counts.arcs}</strong> {counts.arcs === 1 ? "arc" : "arcs"}{" "}
            drawn
          </span>
          {counts.movements !== counts.arcs && (
            <span>
              <strong>{counts.movements}</strong> evidenced{" "}
              {counts.movements === 1 ? "movement" : "movements"} in total
            </span>
          )}
          {counts.unplaced > 0 && (
            <span>
              <strong>{counts.unplaced}</strong> with no place on the map
            </span>
          )}
          {(era !== ERA_ALL || category !== null) && (
            <button type="button" className="dm__reset" onClick={reset}>
              Reset the filters
            </button>
          )}
        </div>
      </div>

      {/* ── THE MAP ──────────────────────────────────────────────── */}
      <div className="dm__map-wrap">
        <DiffusionMap
          containerRef={mapRef}
          nodes={nodes}
          edges={edges}
          beats={beats}
          onSelect={onSelectBeat}
          onSelectEdge={onSelectEdge}
          onError={setMapError}
        />
        {mapError && (
          <p className="dm__map-error" role="status">
            The map could not start ({mapError}). The list below carries the
            same {counts.beats} beats.
          </p>
        )}
      </div>

      {/* ── THE CARD ─────────────────────────────────────────────── */}
      {selected && (
        <DiffusionCard
          beat={selected}
          graph={graph}
          onClose={() => setSelected(null)}
        />
      )}
      {selectedEdge && (
        <DiffusionMovementCard
          edge={selectedEdge}
          graph={graph}
          onClose={() => setSelectedEdge(null)}
        />
      )}

      {/* ── THE LIST ─────────────────────────────────────────────── */}
      {/* The list is ALWAYS in the DOM. It is the fallback when WebGL
          is not there, and it is the reader's way of reaching a beat
          the map cannot show. */}
      <div className="dm__list">
        {/* The heading is an h2, not an h3.

            The page's own heading is an h1, and there is no h2 between
            it and this. An h3 straight after an h1 skips a level, and
            axe calls that `heading-order` -- correctly, because the
            heading levels are how a screen reader user navigates, and
            a skipped level is a broken outline. */}
        <h2 className="dm__list-h">The beats on screen</h2>
        {beats.length === 0 ? (
          <p className="dm__note">
            No beat matches these filters. Every beat with a date is in one of
            the eras above, and a beat with no date is never in an era.
          </p>
        ) : (
          <ul className="dm__beats">
            {beats.map((b) => (
              <li key={b.id} className="dm__beat">
                <button
                  type="button"
                  className={`dm__beat-btn ${selected?.id === b.id ? "is-on" : ""}`}
                  onClick={() => onSelectBeat(b)}
                  aria-pressed={selected?.id === b.id}
                >
                  <span className="dm__beat-dish">{b.dishName}</span>
                  <span className="dm__beat-place">
                    {b.place ?? "no place"}
                  </span>
                  <span className="dm__beat-date">
                    {b.dateLabel ??
                      (b.year != null ? String(b.year) : "no date")}
                    {b.precision && b.precision !== "exact"
                      ? ` (${b.precision})`
                      : ""}
                  </span>
                  {b.evidence && (
                    <span className="dm__beat-ev">
                      {b.evidence.replace(/_/g, " ")}
                    </span>
                  )}
                  {!b.plotted && (
                    <span className="dm__beat-flag">not on the map</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ── THE MOVEMENTS ───────────────────────────────────────── */}
      {/* The movements are listed in the DOM, ALWAYS.

          The lede promises that "a movement with an end that has no
          coordinates is still a movement the records support, and it
          is listed rather than drawn". That promise is only true if
          the movements are somewhere the reader can reach. An arc on
          a map is not a list -- and a reader with WebGL turned off
          has no arcs at all, so the movements have to be here in
          the text or the lede is a lie for exactly the readers it
          was promising.

          So this list carries every surviving movement, and the ones
          with no arc are BADGED "not on the map" rather than being
          quietly dropped. */}
      <div className="dm__list dm__list--movements">
        <h2 className="dm__list-h">The evidenced movements</h2>
        {movements.length === 0 ? (
          <p className="dm__note">No movement matches these filters.</p>
        ) : (
          <ul className="dm__beats">
            {movements.map((m) => {
              const from = graph.beats.find((b) => b.id === m.from);
              const to = graph.beats.find((b) => b.id === m.to);
              const node = graph.nodes.find((n) => n.slug === m.dish);
              return (
                <li key={m.id} className="dm__beat">
                  <button
                    type="button"
                    className={`dm__beat-btn ${selectedEdge?.id === m.id ? "is-on" : ""}`}
                    onClick={() => onSelectEdge(m)}
                    aria-pressed={selectedEdge?.id === m.id}
                  >
                    <span className="dm__beat-dish">
                      {node?.name ?? m.dish}
                    </span>
                    <span className="dm__beat-place">
                      {from?.place ?? "a place with no name"} →{" "}
                      {to?.place ?? "a place with no name"}
                    </span>
                    <span className="dm__beat-date">
                      {m.label ?? "an evidenced movement"}
                      {m.confidence ? ` (${m.confidence})` : ""}
                    </span>
                    {!m.plotted && (
                      <span className="dm__beat-flag">not on the map</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
