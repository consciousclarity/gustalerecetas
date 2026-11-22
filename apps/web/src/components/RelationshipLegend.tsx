/**
 * The relationship legend — the map's key.
 *
 * WHY THE LEGEND CARRIES THE MEANING, NOT JUST THE COLOUR
 *
 * Every group in the legend shows FOUR things, and the colour is the
 * last of them:
 *
 *   1. the MARKER — a shape that survives being printed in one colour
 *   2. the LINE — the group's dash pattern, drawn
 *   3. the NAME — "Associated with", "Resembles", "Influenced"
 *   4. the MEANING — one sentence saying what a line of this kind
 *      asserts
 *
 * A reader who cannot separate the colours reads the legend and
 * understands the map. A reader who can, uses the colour as a
 * shortcut. That order is deliberate.
 *
 * THREE KINDS, NOT FOUR
 * --------------------
 * This legend used to teach FOUR kinds — "Same family", "Resemblance",
 * "Descent", "Migration". It now teaches the SAME THREE the home
 * page and the evidence page teach:
 *
 *   Associated with · Resembles · Influenced
 *
 * Three changes came with that, and all three are corrections rather
 * than redesigns:
 *
 *   1. "Same family" is GONE. A family is CLASSIFICATION, not a
 *      relationship between two dishes, and the atlas already refused
 *      to draw it (`atlas-filters.ts` — `?kinds=family` cannot bring
 *      it back). A legend entry promising a line the map will never
 *      draw taught the reader a kind that does not exist. Of the 82
 *      live connections, 47 were family rows, so the honest number of
 *      connections is 35, and the legend now says 35.
 *
 *   2. "Descent" and "Migration" became ONE entry, "Influenced".
 *      Both are influences — one dish came from the other, or one
 *      dish travelled to another place — and a reader does not need
 *      to know which of the two it was to understand the line. They
 *      are still DRAWN differently, because they are different
 *      assertions; see `relationship-grammar.ts`, which owns the
 *      drawing and keeps the four groups.
 *
 *   3. The counts are per KIND, summed over the relation types in it.
 *
 * WHY A KIND'S TOGGLE SWITCHES TWO GROUPS
 * ---------------------------------------
 * The map draws four groups; the legend teaches three kinds. "Descent"
 * and "Migration" are both taught as "Influenced", so switching
 * "Influenced" off must switch BOTH drawing groups off — otherwise
 * the reader switches a kind off and its lines stay on the map. That
 * mapping lives in `atlas-connection-kinds.ts`, next to the labels, so
 * the legend cannot get it wrong on its own.
 */

import {
  ATLAS_CONNECTION_KIND_LABELS,
  ATLAS_CONNECTION_KIND_MEANINGS,
  countAtlasConnectionKinds,
  drawingGroupsForKind,
  drawnAtlasConnectionKinds,
  totalAtlasConnections,
} from "../lib/atlas-connection-kinds";
import type { PublicRelationshipKind } from "../lib/public-relationship";
import {
  RELATIONSHIP_STYLES,
  type RelationshipKind,
} from "../lib/relationship-grammar";

export interface RelationshipLegendProps {
  /** The count per relation type, from the API. */
  byRelationship?: Record<string, number>;
  /** The groups the reader has switched on. */
  enabledKinds?: Set<RelationshipKind>;
  /**
   * Called when a KIND is switched on or off.
   *
   * The callback carries the PUBLIC kind, not a drawing group, because
   * the legend teaches public kinds. The map owns the mapping from a
   * public kind to the drawing groups it covers — "Influenced" covers
   * both descent and migration — so a single click switches every
   * group the kind is made of, and no line is left behind a kind the
   * reader switched off.
   */
  onToggle?: (kind: PublicRelationshipKind) => void;
  /** Whether the map is showing every connection or only the visible ones. */
  showAll?: boolean;
  onToggleShowAll?: (showAll: boolean) => void;
}

/**
 * The marker for a group, as an inline SVG.
 *
 * The shapes are chosen so they are distinguishable by FORM:
 *
 *   likeness   TWO concentric circles
 *   descent    ONE filled triangle
 *   migration  ONE hollow ring
 *
 * Each is STRUCTURALLY different, not merely drawn differently: a
 * reader has the same problem the verification does, and two markers
 * that differ only in size read as the same marker.
 */
function Marker({ kind }: { kind: RelationshipKind }) {
  const style = RELATIONSHIP_STYLES[kind];
  switch (style.marker) {
    case "solid-dot":
      return (
        <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" fill={style.colour} />
        </svg>
      );
    case "double-dot":
      return (
        <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true">
          <circle
            cx="7"
            cy="7"
            r="5"
            fill="none"
            stroke={style.colour}
            strokeWidth="1.5"
          />
          <circle cx="7" cy="7" r="2" fill={style.colour} />
        </svg>
      );
    case "arrow":
      return (
        <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true">
          <path d="M 3 2 L 12 7 L 3 12 Z" fill={style.colour} />
        </svg>
      );
    case "ring":
      // A HOLLOW ring — ONE circle, no fill, no inner dot. An earlier
      // version drew a dot inside it, which made it two circles:
      // structurally identical to the likeness marker, and it read as
      // the same shape.
      return (
        <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true">
          <circle
            cx="7"
            cy="7"
            r="4.5"
            fill="none"
            stroke={style.colour}
            strokeWidth="2"
          />
        </svg>
      );
  }
}

/**
 * The sample line for a kind, as an inline SVG.
 *
 * A kind that covers more than one drawing group shows the FIRST
 * group's line — the reader is being taught the KIND, and the
 * differences between the groups inside it are the map's own
 * business. "Influenced" shows the descent line, because descent is
 * the group's first member and the arrow is the part that carries the
 * direction.
 */
function LineSample({ kind }: { kind: PublicRelationshipKind }) {
  const groups = drawingGroupsForKind(kind);
  const style = RELATIONSHIP_STYLES[groups[0] ?? "likeness"];
  return (
    <svg width="58" height="14" viewBox="0 0 58 14" aria-hidden="true">
      <line
        x1="2"
        y1="7"
        x2="56"
        y2="7"
        stroke={style.colour}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={
          style.pattern.length ? style.pattern.join(" ") : undefined
        }
      />
      {style.arrow && <path d="M 46 3 L 56 7 L 46 11 Z" fill={style.colour} />}
    </svg>
  );
}

/**
 * The marker for a kind, as an inline SVG.
 *
 * A kind that covers more than one drawing group shows the FIRST
 * group's marker, for the same reason the line sample does.
 */
function KindMarker({ kind }: { kind: PublicRelationshipKind }) {
  const groups = drawingGroupsForKind(kind);
  return <Marker kind={groups[0] ?? "likeness"} />;
}

export function RelationshipLegend({
  byRelationship,
  enabledKinds,
  onToggle,
  showAll = false,
  onToggleShowAll,
}: RelationshipLegendProps) {
  // The count per KIND, summed over the relation types in it. A type
  // that is not classified is not counted, and the legend does not
  // invent a group for it — see `atlas-connection-kinds.ts`.
  const counts = countAtlasConnectionKinds(byRelationship);

  // The kinds the map actually draws. The legend lists these and only
  // these — a key entry for a kind with no lines on the map would be
  // promising something the reader will not find.
  const drawnKinds = drawnAtlasConnectionKinds(byRelationship);

  // The total the legend's own list adds up to. This is NOT the API's
  // `count`: the API counts family rows, and the legend does not teach
  // families, so a "Show all N connections" that used the API's number
  // would name a number the legend's list does not reach.
  const total = totalAtlasConnections(byRelationship);

  /**
   * Is a kind switched on?
   *
   * A kind is on when at least one of the drawing groups it covers is
   * on. When the reader has not chosen, every kind is on.
   */
  const isKindOn = (kind: PublicRelationshipKind): boolean => {
    if (!enabledKinds) return true;
    const groups = drawingGroupsForKind(kind);
    if (groups.length === 0) return true;
    return groups.some((g) => enabledKinds.has(g));
  };

  /**
   * Switch a kind on or off.
   *
   * The legend hands the PUBLIC kind to the map, and the map does the
   * group work. The legend does not toggle groups itself, because the
   * map already owns the enabled set — a legend that wrote to it
   * directly would be a second writer, and the two would disagree the
   * first time a kind covered more than one group.
   */
  const toggleKind = (kind: PublicRelationshipKind): void => {
    onToggle?.(kind);
  };

  return (
    <div className="rel-legend" role="group" aria-label="Connection types">
      <h2 className="rel-legend__title">How the connections are drawn</h2>

      <p className="rel-legend__note">
        {drawnKinds.length === 1
          ? "One kind of connection."
          : `${drawnKinds.length} kinds of connection.`}{" "}
        Each is drawn with its own line pattern and its own shape, so the map
        reads without relying on colour alone.
      </p>

      <ul className="rel-legend__list">
        {drawnAtlasConnectionKinds(byRelationship).map((kind) => {
          const count = counts.get(kind) ?? 0;
          const on = isKindOn(kind);
          return (
            <li key={kind} className="rel-legend__item">
              <button
                type="button"
                className="rel-legend__toggle"
                aria-pressed={on}
                onClick={() => toggleKind(kind)}
                disabled={!onToggle}
              >
                <span className="rel-legend__marker">
                  <KindMarker kind={kind} />
                </span>
                <span className="rel-legend__line">
                  <LineSample kind={kind} />
                </span>
                <span className="rel-legend__text">
                  <span className="rel-legend__name">
                    {ATLAS_CONNECTION_KIND_LABELS[kind]}
                  </span>
                  <span className="rel-legend__meaning">
                    {ATLAS_CONNECTION_KIND_MEANINGS[kind]}
                  </span>
                </span>
                <span className="rel-legend__count">
                  {count} {count === 1 ? "connection" : "connections"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {onToggleShowAll && (
        <label className="rel-legend__scope">
          <input
            type="checkbox"
            checked={showAll}
            onChange={(e) => onToggleShowAll(e.target.checked)}
          />
          <span>
            Show all {total} connections, not only those between dishes in view
          </span>
        </label>
      )}
    </div>
  );
}
