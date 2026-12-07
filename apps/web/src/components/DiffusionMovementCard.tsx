/**
 * THE MOVEMENT CARD — what an arc actually claims.
 *
 * WHY A MOVEMENT GETS ITS OWN CARD
 * --------------------------------
 * A BEAT is a place: "the dish was in Marseille in 1860". A MOVEMENT
 * is a claim that the dish went from one place to another, and it is
 * a DIFFERENT kind of claim with a DIFFERENT kind of evidence: a
 * source about a journey, not a source about a place.
 *
 * So the movement card says the journey: from where, to where, when,
 * on what evidence, with the link to the source. It shows the two
 * ends' dates and places -- because a movement whose ends have no
 * coordinates is still a movement the records support, and the card
 * is where that is said plainly rather than the movement quietly
 * going missing.
 *
 * IT SAYS WHEN IT IS NOT ON THE MAP
 * ---------------------------------
 * A movement whose end has no coordinates has no arc. The card says
 * so, in words, at the top of the facts. "It is listed rather than
 * drawn" is a promise the page makes in its lede, and this is where
 * the promise is kept.
 */

import type {
  DiffusionBeat,
  DiffusionEdge,
  DiffusionGraph,
} from "../lib/diffusion-graph";

export interface DiffusionMovementCardProps {
  edge: DiffusionEdge;
  graph: DiffusionGraph;
  onClose: () => void;
}

/** The date, in the record's own words. */
function dateText(beat: DiffusionBeat): string {
  if (beat.dateLabel) return beat.dateLabel;
  if (beat.year == null) return "no date";
  if (beat.precision === "century") {
    return `the ${Math.floor(beat.year / 100) * 100}s`;
  }
  if (beat.precision === "decade") {
    return `the ${beat.year}s`;
  }
  return String(beat.year);
}

/** A readable name for the confidence word. */
function confidenceText(confidence: string | null): string {
  if (!confidence) return "not stated";
  return confidence.replace(/_/g, " ");
}

export function DiffusionMovementCard({
  edge,
  graph,
  onClose,
}: DiffusionMovementCardProps) {
  const from = graph.beats.find((b) => b.id === edge.from) ?? null;
  const to = graph.beats.find((b) => b.id === edge.to) ?? null;
  const node = graph.nodes.find((n) => n.slug === edge.dish);
  const dishName = node?.name ?? edge.dish;

  const fromPlace = from?.place ?? "a place with no name in the record";
  const toPlace = to?.place ?? "a place with no name in the record";

  return (
    <div
      className="dm-card dm-card--movement"
      role="dialog"
      aria-label={`The movement for ${dishName}`}
    >
      <div className="dm-card__head">
        {/* The heading is an h2, for the same reason the beat card's
            is: it is a sibling of the page's h1 and of the list's h2,
            and a skipped level breaks the outline. */}
        <h2 className="dm-card__title">
          {edge.label ?? `The movement of ${dishName}`}
        </h2>
        <button type="button" className="dm-card__close" onClick={onClose}>
          Close
        </button>
      </div>

      <dl className="dm-card__facts">
        <div className="dm-card__row">
          <dt>Dish</dt>
          <dd>
            <a href={`/dishes/${edge.dish}/`}>{dishName}</a>
            {" · "}
            <a href={`/compare?a=${edge.dish}`}>Compare it</a>
          </dd>
        </div>
        <div className="dm-card__row">
          <dt>From</dt>
          <dd>
            {fromPlace}
            {from && (
              <>
                {" — "}
                {dateText(from)}
                {from.precision && from.precision !== "exact"
                  ? ` (${from.precision})`
                  : ""}
              </>
            )}
          </dd>
        </div>
        <div className="dm-card__row">
          <dt>To</dt>
          <dd>
            {toPlace}
            {to && (
              <>
                {" — "}
                {dateText(to)}
                {to.precision && to.precision !== "exact"
                  ? ` (${to.precision})`
                  : ""}
              </>
            )}
          </dd>
        </div>
        <div className="dm-card__row">
          <dt>Confidence</dt>
          <dd>{confidenceText(edge.confidence)}</dd>
        </div>
        {!edge.plotted && (
          <div className="dm-card__row">
            <dt>On the map</dt>
            <dd>
              Not drawn — one of this movement’s two ends has no coordinates, so
              it cannot be an arc. It is counted, not hidden.
            </dd>
          </div>
        )}
      </dl>

      {edge.sourceTitle && (
        <p className="dm-card__source">
          {edge.sourceUrl ? (
            <a href={edge.sourceUrl} rel="noreferrer noopener" target="_blank">
              {edge.sourceTitle}
            </a>
          ) : (
            edge.sourceTitle
          )}
          {edge.sourceClass && (
            <span className="dm-card__source-class">
              {" "}
              — source class {edge.sourceClass}
            </span>
          )}
        </p>
      )}
    </div>
  );
}
