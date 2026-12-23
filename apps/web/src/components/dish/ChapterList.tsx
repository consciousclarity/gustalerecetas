/**
 * The chapter list -- the `<ol>` the journey map's "Skip the map" link
 * points at (docs/design/DISH-PAGE.md §4.6).
 *
 * §4.6: "**Chapters** `<ol>`: chapter number (terracotta circle) on a
 * vertical hairline · date (mono, as precise as the source) · title
 * (`--fs-display-3`) · meta `‹place› · ‹role› · ‹evidence kind›` · label
 * ≤ 45 words · "What changed" chips · quotation / scan when present ·
 * evidence label + `[n] source, locator` · `<details>` "What this
 * record doesn't establish" · "Continues in ‹…› →"."
 *
 * AND, BELOW 900 px, A STATIC LOCATOR BESIDE EACH DATE.
 *
 * §4.6: "< 900 px: a 96×64 static locator beside each date, the first 3
 * chapters, then "Chapters 04–‹n›: ‹first place, year› to ‹last place,
 * year› →" and a full-width "Show the journey on a map"."
 *
 * THE LOCATOR IS STATIC, AND THAT IS THE POINT.
 *
 * A live map on a phone, inside a list of chapters, takes the scroll,
 * costs the reader the whole viewport, and draws the eye away from the
 * text. So the phone gets a small framed well that says WHERE, in the
 * words the record uses, and the reader can ask for the real map with
 * one button.
 *
 * THE CHAPTERS ARE CLAIMS, NOT A TIMELINE GRAPHIC
 * -------------------------------------------------
 *
 * A line-and-dots timeline asserts a sequence and a direction: a line
 * between two points is a claim that one caused the other. A chapter
 * is a RECORD with its own date, its own evidence and its own source,
 * and a reader can disagree with it without the picture having misled
 * them.
 */
import type { DishJourneyBeat, DishJourneyMovement } from "../../lib/api";
import type { LedgerEntry } from "../../lib/editorial/citations";
import type { OriginalExcerpt } from "../../lib/editorial/script";
import Chapter from "./Chapter";

export interface ChapterListProps {
  /** The chapters, in sequence order. */
  beats: DishJourneyBeat[];
  /** The recorded movements. */
  movements: DishJourneyMovement[];
  /** The source's number, by the source's id -- for the `[n]` reference. */
  sourceNumbers?: Record<string, number>;
  sources?: readonly LedgerEntry[];
  /** Original-language excerpts, by beat id. */
  originals?: Record<string, OriginalExcerpt>;
}

export default function ChapterList({
  beats,
  movements,
  sourceNumbers = {},
  sources = [],
  originals = {},
}: ChapterListProps) {
  /*
     THE MOVEMENT OUT OF EACH CHAPTER.

     A movement runs FROM one chapter TO the next, and the "Continues
     in …" line belongs to the chapter it LEAVES. So a movement is
     attached to its `fromBeatId`, and the last chapter has none --
     which is correct: nothing continues after the last record.
  */
  const movementByFrom = new Map<string, DishJourneyMovement>();
  for (const movement of movements) {
    if (!movementByFrom.has(movement.fromBeatId)) {
      movementByFrom.set(movement.fromBeatId, movement);
    }
  }

  return (
    <ol className="dp-chapters">
      {beats.map((beat, index) => {
        const number = index + 1;
        const movement = movementByFrom.get(beat.id) ?? null;
        const sourceNumber = beat.source ? sourceNumbers[beat.source.id] : null;

        return (
          <Chapter
            key={beat.id}
            number={number}
            beat={beat}
            movement={movement}
            sourceNumber={sourceNumber}
            sources={sources}
            original={originals[beat.id]}
          />
        );
      })}
    </ol>
  );
}
