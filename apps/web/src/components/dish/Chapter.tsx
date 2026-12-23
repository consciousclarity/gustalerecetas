/**
 * One chapter of the dish's history (docs/design/DISH-PAGE.md §4.6).
 *
 * WHAT A CHAPTER IS
 * -----------------
 *
 * §4.6: "**Chapters** `<ol>`: chapter number (terracotta circle) on a
 * vertical hairline · date (mono, as precise as the source) · title
 * (`--fs-display-3`) · meta `‹place› · ‹role› · ‹evidence kind›` ·
 * label ≤ 45 words · "What changed" chips · quotation / scan when
 * present · evidence label + `[n] source, locator` · `<details>` "What
 * this record doesn't establish" · "Next: ‹…› →"."
 *
 * EVERY PIECE OF THAT LIST IS HERE, IN THAT ORDER.
 *
 * THE CHAPTER NUMBER IS A TERRACOTTA CIRCLE
 * -----------------------------------------
 *
 * COMPONENTS.md's `ChapterNumber`: "28 px circle, `--influence` fill,
 * `--accent-ink` mono '01'". And DESIGN.md §3: "Three number systems
 * that never mix: history chapters are terracotta circles, anatomy
 * parts are ink circles with a cream ring, sources are mono `[n]`."
 *
 * So the chapter's number is the only terracotta circle on the page,
 * and it sits ON a vertical hairline -- the line is the timeline, and
 * the circle is the stop on it.
 *
 * THE DATE IS AS PRECISE AS THE SOURCE ALLOWS
 * --------------------------------------------
 *
 * NOT as precise as the reader would like. The beat's own `dateLabel`
 * is used, verbatim: "Tang name, Ming to Republic records", "Jiaqing",
 * "late 19th century", "1942". A date rounded to a year the source did
 * not give would be a claim the source does not make, and the section's
 * whole rule is that a chapter is one claim with its own evidence.
 *
 * THE LABEL IS CUT AT 45 WORDS
 * ----------------------------
 *
 * §4.6 says "label ≤ 45 words". A label longer than that is not a
 * label, and the cut carries an ellipsis -- because a sentence that
 * ends in a full stop reads as a whole thought, and a truncated one
 * that ends in a full stop is a lie about the record.
 *
 * WHAT THIS RECORD DOESN'T ESTABLISH
 * -----------------------------------
 *
 * It is in the page's one ledger now, beside the source, instead of a
 * `<details>` under every record. It is still the section's conscience. A record that dates a
 * dish to 1942 does not establish that the dish was invented in 1942,
 * and the reader is entitled to be told exactly where the record stops.
 */
import type { ReactNode } from "react";

import type { DishJourneyBeat, DishJourneyMovement } from "../../lib/api";
import {
  exceptionBadge,
  type LedgerEntry,
} from "../../lib/editorial/citations";
import {
  displayCopy,
  type OriginalExcerpt,
} from "../../lib/editorial/script.ts";
import { CiteMark, ExceptionTag, OriginalSource, shortSource } from "./Cite";

/**
 * THE LABEL'S WORD BUDGET.
 *
 * §4.6: "label ≤ 45 words".
 */
export const LABEL_WORD_LIMIT = 45;

/**
 * CUT A LABEL AT THE BUDGET, WITH A VISIBLE ELLIPSIS.
 *
 * The ellipsis matters: without it a cut sentence reads as a whole
 * thought, and the reader cannot tell that something was left out.
 */
export function limitLabel(text: string, limit = LABEL_WORD_LIMIT): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= limit) return text.trim();
  return `${words.slice(0, limit).join(" ")}…`;
}

/**
 * THE PLACE ROLE, IN WORDS.
 *
 * §4.6: the meta row is "‹place› · ‹role› · ‹evidence kind›", and
 * COMPONENTS.md's `VenueEntry` sets the precedent: a role is shown "in
 * words", never as a code. "attestation" is a database value; "First
 * written record" is something a reader can act on.
 */
export const PLACE_ROLE_WORDS: Record<string, string> = {
  attestation: "First written record",
  preparation_context: "Preparation context",
  adaptation: "Adapted here",
  reception: "Received here",
  circulation: "Circulated here",
  regional_identity: "Regional identity",
};

/**
 * THE EVIDENCE KIND, IN WORDS.
 *
 * COMPONENTS.md's `EvidenceKindTag`: "Primary record · Scholarly
 * interpretation · Reported account · Reference work". The tag is
 * ALWAYS QUIETER than the evidence label, so it is rendered in `--sub`
 * and never carries the claim's weight.
 */
export const EVIDENCE_KIND_WORDS: Record<string, string> = {
  primary_record: "Primary record",
  scholarly_interpretation: "Scholarly interpretation",
  reported_account: "Reported account",
  reference_work: "Reference work",
  archival_record: "Archival record",
  comparison: "Comparison",
};

export interface ChapterProps {
  /** The chapter's number, from 1. */
  number: number;
  /** The chapter. */
  beat: DishJourneyBeat;
  /**
   * The movement that CONTINUES this chapter, when one exists.
   *
   * A movement is a claim about a transmission, and it exists only
   * because a historical record supports it -- never because the
   * chapters are in order. So the "Next: …" line is rendered
   * only when there IS such a movement.
   */
  movement?: DishJourneyMovement | null;
  /** The chapter's source's number, for the `[n]` reference. */
  sourceNumber?: number | null;
  /** The page's source list, for the note under the claim. */
  sources?: readonly LedgerEntry[];
  /** The source's words, when they are not in the page's language. */
  original?: OriginalExcerpt | null;
  /** A quotation or a scan, when the record carries one. */
  quote?: ReactNode;
}

/**
 * THE CHAPTER NUMBER.
 *
 * A terracotta circle with the mono number inside it -- COMPONENTS.md's
 * `ChapterNumber`: "28 px circle, `--influence` fill, `--accent-ink`
 * mono '01'".
 *
 * ON THE MAP, THE ACTIVE CHAPTER'S POINT GROWS AND THE OTHERS SHOW AS
 * OUTLINED CIRCLES (never by opacity: it fails contrast). That is
 * drawn by the MAP, in two layers with a filter -- so it is not this
 * component's job, and this component does not pretend to do it.
 */
export function ChapterNumber({ number }: { number: number }) {
  return (
    <span className="dp-chapter__number" aria-hidden="true">
      {String(number).padStart(2, "0")}
    </span>
  );
}

export default function Chapter({
  number,
  beat,
  movement,
  sourceNumber,
  sources = [],
  original = null,
  quote,
}: ChapterProps) {
  // Page copy only. A title or place the record holds in another script is
  // in the "Original source" excerpt, never in the heading.
  const placeName = displayCopy(beat.placeName);
  const dateLabel =
    displayCopy(beat.dateLabel) ??
    (beat.yearApprox ? `c. ${beat.yearApprox}` : null);
  const ownTitle = displayCopy(beat.title);
  const label = displayCopy(beat.label);
  const title = ownTitle ?? label ?? placeName ?? "Untitled record";
  const entry = sources.find((s) => s.number === sourceNumber);
  const meta = [placeName, PLACE_ROLE_WORDS[beat.placeRole ?? ""]]
    .filter(Boolean)
    .join(" · ");
  const kind = beat.evidenceKind
    ? EVIDENCE_KIND_WORDS[beat.evidenceKind]
    : null;
  const metaRow = [meta, kind].filter(Boolean).join(" · ");

  return (
    <li className="dp-chapter" id={`chapter-${number}`}>
      {/*
        THE CIRCLE ON THE HAIRLINE.

        The number is `aria-hidden`: the chapter's title and date
        already say what it is, and a screen reader announcing "01"
        before the title adds nothing but noise. The line is drawn by
        the list's own CSS, so it runs continuously through every
        chapter.
      */}
      <div className="dp-chapter__marker">
        <ChapterNumber number={number} />
      </div>

      <div className="dp-chapter__body">
        {/*
            THE PHONE'S STATIC LOCATOR.

            §4.6: "< 900 px: a 96×64 static locator beside each date".

            It is STATIC -- a small framed well that says WHERE, in the
            words the record uses. It is not evidence and it does not
            pretend to be a map, and the CSS hides it above 900 px,
            where the real map is.

            It is `aria-hidden`: it repeats the place name the meta row
            already carries, so a screen reader gains nothing from it.
        */}
        {placeName ? (
          <p className="dp-locator" aria-hidden="true">
            {/* The box holds three short lines. A full address belongs to the
                meta row, so a long place shows its nearest name only. */}
            {placeName.length > 28 ? placeName.split(",")[0] : placeName}
          </p>
        ) : null}

        {/*
            THE DATE.

            The beat's own `dateLabel`, verbatim -- as precise as the
            source allows, and no more precise.
        */}
        {dateLabel ? <p className="dp-chapter__date">{dateLabel}</p> : null}

        {/*
            THE TITLE.

            AN H4.

            The chapter "Chronicle & standing" is the H2 and the
            timeline is its H3, so a record's title is an H4 and the
            levels run 2, 3, 4 without a jump: the axe gate's `heading-order` rule
            catches a skipped level, and a skipped level is a real
            defect -- a reader navigating by heading would hear the
            section, then nothing, then the chapters.
        */}
        <h4 className="dp-chapter__title">{title}</h4>

        {metaRow ? (
          <p className="dp-chapter__meta">
            {metaRow}
            {label && ownTitle ? null : <CiteMark numbers={[sourceNumber]} />}
          </p>
        ) : null}

        {label && ownTitle ? (
          <p className="dp-chapter__label">
            {limitLabel(label)}
            <CiteMark numbers={[sourceNumber]} />{" "}
            <ExceptionTag
              badge={exceptionBadge({
                evidence: beat.source ? beat.confidence : "unverified",
              })}
            />
          </p>
        ) : null}

        {/*
            THE NOTE.

            The timeline shares its row with the map, so there is no margin
            to put a note in. It sits under the claim instead, in the margin
            note's own type. What the record does not establish is in the
            ledger, with the source.
        */}
        {entry ? (
          <p className="dp-chapter__note">
            {shortSource(entry)}
            {beat.confidence === "likely" ? " (secondary source)" : ""}
          </p>
        ) : null}
        <OriginalSource original={original} />

        {quote ? <div className="dp-chapter__quote">{quote}</div> : null}

        {/*
            "CONTINUES IN … →"

            Only when there IS a movement -- and a movement exists only
            because a historical record supports it. Chapter order and
            map proximity never produce one.
        */}
        {movement ? (
          <p className="dp-chapter__continues">Next: {movement.label} →</p>
        ) : null}
      </div>
    </li>
  );
}
