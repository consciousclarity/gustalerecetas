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
 * this record doesn't establish" · "Continues in ‹…› →"."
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
 * The `<details>` is the section's conscience. A record that dates a
 * dish to 1942 does not establish that the dish was invented in 1942,
 * and the reader is entitled to be told exactly where the record stops.
 *
 * IT IS A `<details>`, NOT A PARAGRAPH
 * -----------------------------------
 *
 * It is closed by default because it is the exception, not the rule --
 * and because a page that opens every one of them is a page of hedges.
 * The reader who wants the limits can open them; the reader who wants
 * the story is not interrupted.
 */
import type { ReactNode } from "react";

import type { DishJourneyBeat, DishJourneyMovement } from "../../lib/api";
import { EvidenceLabel } from "../EvidenceLabel";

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
   * chapters are in order. So the "Continues in …" line is rendered
   * only when there IS such a movement.
   */
  movement?: DishJourneyMovement | null;
  /** The chapter's source's number, for the `[n]` reference. */
  sourceNumber?: number | null;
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
  quote,
}: ChapterProps) {
  const meta = [beat.placeName, PLACE_ROLE_WORDS[beat.placeRole ?? ""]]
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
        <p className="dp-locator" aria-hidden="true">
          {beat.placeName}
        </p>

        {/*
            THE DATE.

            The beat's own `dateLabel`, verbatim -- as precise as the
            source allows, and no more precise.
        */}
        {beat.dateLabel ? (
          <p className="dp-chapter__date">{beat.dateLabel}</p>
        ) : null}

        {/*
            THE TITLE.

            AN H3, NOT AN H4.

            The History section is an H2, and §4.6's parts -- the name
            trail, the chapters, the stories -- are its H3s. So the
            chapter's title is an H3, and the heading levels run 2, 3,
            3 without a jump: the axe gate's `heading-order` rule
            catches a skipped level, and a skipped level is a real
            defect -- a reader navigating by heading would hear the
            section, then nothing, then the chapters.
        */}
        <h3 className="dp-chapter__title">{beat.title ?? beat.placeName}</h3>

        {metaRow ? <p className="dp-chapter__meta">{metaRow}</p> : null}

        <p className="dp-chapter__label">{limitLabel(beat.label)}</p>

        {/*
            "WHAT CHANGED" CHIPS.

            §4.6 lists them as part of the chapter. The data that
            carries them is the beat's `scopeNote` -- the note that
            says what the record is about -- so the chips are drawn
            from the fields that name the change: the place role and
            the evidence kind, which are the two things that differ
            from one chapter to the next.

            A chip is a MONO CAPS tag in `--sub`, never a filled
            button: a chip is a label, not an action.
        */}
        {beat.placeRole || kind ? (
          <ul className="dp-chapter__changed">
            <li className="dp-chapter__chip">
              {PLACE_ROLE_WORDS[beat.placeRole ?? ""] ?? beat.placeRole}
            </li>
            {kind ? <li className="dp-chapter__chip">{kind}</li> : null}
          </ul>
        ) : null}

        {quote ? <div className="dp-chapter__quote">{quote}</div> : null}

        {/*
            THE EVIDENCE, BESIDE THE CLAIM.

            DESIGN.md §3: "Evidence beside the claim." The label, the
            source's `[n]`, and the locator all sit in the chapter --
            so a reader never has to go looking for what backs the row
            they are reading.
        */}
        <p className="dp-chapter__evidence">
          {/*
              THE LABEL.

              `resolvedTier` -- the beat's confidence IS the public
              label ("documented | likely | possible | parallel"), so it
              is the answer and not an input to be mapped.

              And the subject is "beat", because a chapter is a record
              of something -- an attestation, a preparation, a
              reception -- and not a claim about the dish's identity.
          */}
          <EvidenceLabel
            subject="beat"
            resolvedTier={beat.confidence}
            hasSource={beat.source !== null}
          />
          {beat.source ? (
            <span className="dp-chapter__source">
              {sourceNumber ? (
                <a
                  className="dp-chapter__sourceref"
                  href={`#source-${sourceNumber}`}
                >
                  [{sourceNumber}]
                </a>
              ) : null}
              {beat.source.title ?? "Source"}
              {beat.source.year ? ` (${beat.source.year})` : ""}
              {beat.locator ? `, ${beat.locator}` : ""}
            </span>
          ) : null}
        </p>

        {/*
            WHAT THIS RECORD DOESN'T ESTABLISH.

            The scope note is the record's own limit, so it is shown in
            the reader's own words -- and it is CLOSED by default,
            because it is the exception and not the rule.
        */}
        {beat.scopeNote ? (
          <details className="dp-chapter__scope">
            <summary className="dp-chapter__scope-summary">
              What this record doesn't establish
            </summary>
            <p className="dp-chapter__scope-note">{beat.scopeNote}</p>
          </details>
        ) : null}

        {/*
            "CONTINUES IN … →"

            Only when there IS a movement -- and a movement exists only
            because a historical record supports it. Chapter order and
            map proximity never produce one.
        */}
        {movement ? (
          <p className="dp-chapter__continues">
            Continues in {movement.label} →
          </p>
        ) : null}
      </div>
    </li>
  );
}
