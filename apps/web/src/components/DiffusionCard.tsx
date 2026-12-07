/**
 * THE DIFFUSION CARD — what a beat actually claims.
 *
 * THE RULE
 * --------
 * Every beat's card carries its evidence, or the card is not worth
 * opening. A reader who clicks a pin is asking "why is this here?",
 * and the answer is: a source, a locator, a date with a stated
 * precision, and the kind of evidence it is.
 *
 * THE PRECISION IS SPELLED OUT
 * ---------------------------
 * The date is shown the way the record states it. A beat whose
 * precision is `century` reads "the 1900s", not "1900" -- because a
 * century anchor of 1900 is a claim about the twentieth century, and
 * printing it as a year would be a claim the record does not make.
 *
 * THE SOURCE LINKS OUT
 * --------------------
 * When the beat has a source with a URL, the card links to it. That
 * is the difference between a claim and a citation.
 */

import type { DiffusionBeat, DiffusionGraph } from "../lib/diffusion-graph";

export interface DiffusionCardProps {
  beat: DiffusionBeat;
  graph: DiffusionGraph;
  onClose: () => void;
}

/**
 * The date, in the record's own words.
 *
 * The precision decides the wording, because the precision is what
 * the anchor year means.
 */
function dateText(beat: DiffusionBeat): string {
  if (beat.dateLabel) return beat.dateLabel;
  if (beat.year == null) return "No date";
  if (beat.precision === "century") {
    return `The ${Math.floor(beat.year / 100) * 100}s`;
  }
  if (beat.precision === "decade") {
    return `The ${beat.year}s`;
  }
  return String(beat.year);
}

/** A readable name for the evidence kind. */
function evidenceText(kind: string | null): string {
  if (!kind) return "Evidence not stated";
  return kind.replace(/_/g, " ");
}

export function DiffusionCard({ beat, graph, onClose }: DiffusionCardProps) {
  const node = graph.nodes.find((n) => n.slug === beat.dish);
  // EVERY era the beat is in, not just the first.
  //
  // A beat whose period straddles an era boundary is in SEVERAL eras,
  // and printing only the first hides the other -- which would claim
  // more than the record says, in the opposite direction from the
  // page's other mistake. `eras` holds them all.
  const beatEras = graph.eras.filter((e) => beat.eras.includes(e.id));

  return (
    <div
      className="dm-card"
      role="dialog"
      aria-label={`The beat for ${beat.dishName}`}
    >
      <div className="dm-card__head">
        {/* The heading is an h2, not an h3: the card's own title is a
            sibling of the page's h1 and of the list's h2, and a
            heading that skips a level breaks the outline a screen
            reader user navigates by. */}
        <h2 className="dm-card__title">
          {beat.title ?? beat.label ?? "A beat"}
        </h2>
        <button type="button" className="dm-card__close" onClick={onClose}>
          Close
        </button>
      </div>

      <dl className="dm-card__facts">
        <div className="dm-card__row">
          <dt>Dish</dt>
          <dd>
            <a href={`/dishes/${beat.dish}/`}>{beat.dishName}</a>
            {" · "}
            <a href={`/compare?a=${beat.dish}`}>Compare it</a>
          </dd>
        </div>
        <div className="dm-card__row">
          <dt>Place</dt>
          <dd>{beat.place ?? "No place recorded"}</dd>
        </div>
        <div className="dm-card__row">
          <dt>Date</dt>
          <dd>
            {dateText(beat)}
            {beat.precision && beat.precision !== "exact" && (
              <> — dated to the {beat.precision}</>
            )}
          </dd>
        </div>
        <div className="dm-card__row">
          <dt>Era</dt>
          <dd>
            {beatEras.length > 0 ? (
              <>
                {beatEras.map((e) => e.label).join(" and ")}
                {beatEras.length > 1 && (
                  <>
                    {" "}
                    — this beat’s period straddles the boundary, so it is in
                    both
                  </>
                )}
              </>
            ) : (
              "No chronology — this beat carries no date"
            )}
          </dd>
        </div>
        <div className="dm-card__row">
          <dt>Evidence</dt>
          <dd>{evidenceText(beat.evidence)}</dd>
        </div>
        {beat.confidence && (
          <div className="dm-card__row">
            <dt>Confidence</dt>
            <dd>{beat.confidence}</dd>
          </div>
        )}
        {beat.role && (
          <div className="dm-card__row">
            <dt>The place is to the dish</dt>
            <dd>{beat.role.replace(/_/g, " ")}</dd>
          </div>
        )}
        {node && node.categories.length > 0 && (
          <div className="dm-card__row">
            <dt>Ingredient categories</dt>
            <dd>{node.categories.join(", ")}</dd>
          </div>
        )}
        {!beat.plotted && (
          <div className="dm-card__row">
            <dt>On the map</dt>
            <dd>
              Not plotted — this beat has no coordinates, so it cannot be placed
              on the map. It is counted, not hidden.
            </dd>
          </div>
        )}
      </dl>

      {beat.locator && (
        <p className="dm-card__locator">
          <span className="dm-card__locator-label">The record says</span>{" "}
          {beat.locator}
        </p>
      )}

      {beat.sourceTitle && (
        <p className="dm-card__source">
          {beat.sourceUrl ? (
            <a href={beat.sourceUrl} rel="noreferrer noopener" target="_blank">
              {beat.sourceTitle}
            </a>
          ) : (
            beat.sourceTitle
          )}
          {beat.sourceClass && (
            <span className="dm-card__source-class">
              {" "}
              — source class {beat.sourceClass}
            </span>
          )}
        </p>
      )}
    </div>
  );
}
