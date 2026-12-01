/**
 * THE HISTORY SECTION — the journey beats as CLAIM ROWS.
 *
 * WHY NOT A TIMELINE
 *
 * The blueprint's dish-page mockup shows the history as a table of
 * claim rows: a narrow label column, the claim itself, and beneath it
 * an evidence chip and a source note. Not dots on a line, not an
 * arrowed map.
 *
 * That is not a cosmetic choice. A timeline GRAPHIC asserts a sequence
 * and a direction — it draws a line between two points, and a line
 * between two points is a claim that one thing caused another. A
 * claim row makes no such assertion. It says: here is a claim, here is
 * how well it is supported, here is the record. A reader can disagree
 * with a claim without the picture having misled them.
 *
 * This is the same rule the home map follows: a beat with no located,
 * non-Wikipedia source never becomes a route stop. Here it becomes a row
 * with an Unverified chip, which is honest, instead of a point on a
 * line, which is not.
 *
 * THE RULE AT THE TOP
 *
 * "Each line is one claim with its own evidence. The earliest surviving
 * record is not treated as the moment of invention."
 *
 * The second half matters as much as the first. The oldest beat on the
 * page is the earliest record WE HAVE, not the beginning of the dish.
 * The page says so, so a reader does not mistake the first row for the
 * origin.
 */

import type { ReactNode } from "react";
import type { DishJourneyBeat } from "../lib/api";
import {
  claimRowLabel,
  claimRowSourceNote,
  claimRowText,
} from "../lib/dishHistory.ts";
import { DISH_SECTION_IDS } from "../lib/dishSections";
import { EvidenceLabel } from "./EvidenceLabel";

export interface DishHistoryProps {
  /** The dish name, for the section's lede. */
  dishName: string;
  /** The publishable beats, in sequence order. */
  beats: DishJourneyBeat[];
  /**
   * True when the dish has no dated history yet.
   *
   * The section is still rendered — the reader gets the rule and the
   * honest absence, rather than a heading that is simply missing.
   */
  empty?: boolean;
  /**
   * How many chapters exist but are not published (GUS-243).
   *
   * The legacy-chapter filter withholds a beat with no source. When
   * the section is empty AND there are withheld chapters, the honest
   * statement is "this history is still being researched", not "this
   * dish has no history".
   */
  withheld?: number;
  /**
   * The section's own subsections, rendered under its chapters.
   *
   * The Name trail and the Stories are about the dish's history -- what
   * it was called and when, and the accounts of how it came to be -- so
   * they sit INSIDE this section rather than beside it.
   *
   * Rendering them here is what keeps the page's rule: a deep section
   * never hangs under an empty top. When there are no chapters the
   * section still shows its honest absence, and the subsections follow
   * under that heading -- not under a blank box.
   */
  children?: ReactNode;
}

export function DishHistory({
  dishName,
  beats,
  empty,
  withheld = 0,
  children,
}: DishHistoryProps) {
  return (
    <section className="dish-history">
      <h2 id={DISH_SECTION_IDS.history}>History</h2>
      <p className="dish-history__lede">
        Each line is one claim with its own evidence. The earliest surviving
        record is not treated as the moment of invention.
      </p>

      {empty || beats.length === 0 ? (
        <div className="dish-history__empty" role="status">
          <p>
            {withheld > 0
              ? `${withheld} ${withheld === 1 ? "chapter is" : "chapters are"} still being researched for ${dishName}, so this section stays empty rather than showing a history that cannot be stood behind.`
              : `No dated history is available for ${dishName} yet, so this section stays empty rather than showing a history that cannot be stood behind.`}
          </p>
          <p className="dish-history__emptynote">
            A claim appears here only when a traceable record supports it.
          </p>
        </div>
      ) : (
        <ol className="dish-history__claims">
          {beats.map((beat) => (
            <li key={beat.id} className="dish-history__claim">
              <div className="dish-history__claimlabel">
                {claimRowLabel(beat)}
              </div>
              <div className="dish-history__claimbody">
                <p className="dish-history__claimtext">{claimRowText(beat)}</p>
                <p className="dish-history__claimmeta">
                  <EvidenceLabel
                    subject="beat"
                    confidence={beat.confidence}
                    hasSource={beat.source !== null}
                  />
                  <span className="dish-history__sourcenote">
                    {claimRowSourceNote(beat)}
                  </span>
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}

      {children}
    </section>
  );
}

export default DishHistory;
