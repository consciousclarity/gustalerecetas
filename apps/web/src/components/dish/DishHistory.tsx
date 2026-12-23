/**
 * The History section (docs/design/DISH-PAGE.md §4.6).
 *
 * WHAT THE SECTION IS
 * -------------------
 *
 * Four things, in this order:
 *
 *   1. "The name over time" -- an H3, only with ≥ 2 forms.
 *   2. "Chapters" -- an `<ol>` of the dated records.
 *   3. "Stories told about it" -- only with stories.
 *   4. "What the records don't show yet" -- the gap, in a dashed box.
 *
 * Plus the journey map beside the chapters.
 *
 * THE TWO LEDE SENTENCES
 * ----------------------
 *
 * §4.6: "Lede: "Records of ‹Dish› across time and place, with dates as
 * precise as each source allows." plus "The earliest surviving record
 * is not the moment of invention.""
 *
 * THE SECOND SENTENCE IS THE SECTION'S RULE, AND IT IS THE REASON THE
 * SECTION IS BUILT THIS WAY. Every chapter is a dated RECORD, and the
 * oldest one is the earliest record the site HAS -- not the moment the
 * dish was invented, and not even necessarily the moment it was
 * cooked. A reader who mistakes the first row for the origin has been
 * told something false, so the page says it in the lede, before any
 * chapter is read.
 *
 * THE CHAPTERS ARE CLAIMS, NOT A TIMELINE GRAPHIC
 * ------------------------------------------------
 *
 * The old section was a table of claim rows: a narrow label column,
 * the claim, and its evidence. That was right, and it stays right --
 * but §4.6 now asks for the chapter form, with a number, a date, a
 * title, a meta row, a label, chips, a quotation, the evidence and the
 * source.
 *
 * AND THE REASON A CHAPTER LIST IS NOT A LINE-AND-DOTS TIMELINE IS
 * STILL THE SAME ONE: a line between two points asserts a sequence and
 * a direction. A line between two chapters would be a claim that one
 * caused the other. The chapters are an ORDERED LIST of records, and
 * the ORDER is the research's order -- not a claim about cause.
 *
 * THE MAP IS A SIBLING, NEVER A CHILD
 * -----------------------------------
 *
 * The map is a hydrating island and this component is static. An
 * Astro/React boundary cannot carry an island as a prop -- it fails
 * the page's render with "Objects are not valid as a React child" --
 * so the map is mounted by the ASTRO PAGE and is a SIBLING of this
 * section. The same boundary Step 2 and Step 3 found.
 */
import type { DishJourneyBeat, DishJourneyMovement } from "../../lib/api";
import type { DepthNameForm, DepthStory } from "../../lib/dishDepth";
import type { LedgerEntry } from "../../lib/editorial/citations";
import type { OriginalExcerpt } from "../../lib/editorial/script";
import ChapterList from "./ChapterList";
import HistoryGap from "./HistoryGap";
import NameTrail from "./NameTrail";
import Stories from "./Stories";

export interface DishHistoryProps {
  /** The dish's name, for the lede. */
  dishName: string;
  /** The chapters, in sequence order. */
  beats: DishJourneyBeat[];
  /** The recorded movements. */
  movements: DishJourneyMovement[];
  /** The name forms, for "The name over time". */
  nameTrail?: DepthNameForm[];
  /** The accounts, for "Stories told about it". */
  stories?: DepthStory[];
  /** The section's heading. */
  heading: string;
  /** The heading's anchor id. */
  headingId: string;
  /** The name trail's heading and id. */
  nameTrailHeading: string;
  nameTrailHeadingId: string;
  /** The stories' heading and id. */
  storiesHeading: string;
  storiesHeadingId: string;
  /** The gap box's heading. */
  gapHeading: string;
  /** The gap: what is missing. */
  gap: string | null;
  /** Where the search looked, and when. */
  searchedWhere: string | null;
  searchedWhen: string | null;
  /** The "Add a source" link. */
  addSourceHref: string;
  addSourceText: string;
  /** The lede's two sentences. */
  lede: string;
  rule: string;
  /** The sentence that opens a conflicting set of stories. */
  conflictNote: string;
  /** The source's number, by the source's id -- for the `[n]` reference. */
  sourceNumbers?: Record<string, number>;
  sources?: readonly LedgerEntry[];
  /** Original-language excerpts, by beat id. */
  originals?: Record<string, OriginalExcerpt>;
}

export default function DishHistory({
  dishName,
  beats,
  movements,
  nameTrail = [],
  stories = [],
  heading,
  headingId,
  nameTrailHeading,
  nameTrailHeadingId,
  storiesHeading,
  storiesHeadingId,
  gapHeading,
  gap,
  searchedWhere,
  searchedWhen,
  addSourceHref,
  addSourceText,
  lede,
  rule,
  conflictNote,
  sourceNumbers = {},
  sources = [],
  originals = {},
}: DishHistoryProps) {
  const hasChapters = beats.length > 0;

  return (
    <section className="dp-history" aria-labelledby={headingId}>
      <h3 className="dp-part__title" id={headingId}>
        {heading}
      </h3>

      {/*
          THE TWO LEDE SENTENCES.

          The first says what the section holds; the second is the
          section's RULE, and it comes immediately after -- before any
          chapter -- because a reader who has not read it will
          misread the first chapter as the dish's beginning.
      */}
      <p className="dp-history__lede">{lede}</p>
      <p className="dp-history__rule">{rule}</p>

      {/*
          1. THE NAME OVER TIME.

          Before the chapters, because a name is often the earliest
          record a reader recognises -- and §4.6 lists it first.
      */}
      <NameTrail
        forms={nameTrail}
        heading={nameTrailHeading}
        headingId={nameTrailHeadingId}
      />

      {/*
          2. THE CHAPTERS.

          The map is the Astro page's island and is rendered as a
          SIBLING of this section -- an island cannot be a child of a
          static React tree -- so the chapters are the list the map's
          "Skip the map" link points at.
      */}
      {/*
          THE CHAPTERS.

          The id is `history-chapters`, and it is what the map's "Skip
          the map" link points at -- because the chapters are the
          RECORD and the map is the picture of it. The phone's summary
          line points at the rest of the chapters too.
      */}
      <div className="dp-history__chapters" id="history-chapters">
        <ChapterList
          beats={beats}
          movements={movements}
          sourceNumbers={sourceNumbers}
          sources={sources}
          originals={originals}
        />
      </div>

      {/*
          3. THE STORIES.

          Only when there are stories, and a conflicting set opens with
          the sentence that says none of them is preferred.
      */}
      <Stories
        stories={stories}
        heading={storiesHeading}
        headingId={storiesHeadingId}
        conflictNote={conflictNote}
      />

      {/*
          4. WHAT THE RECORDS DON'T SHOW YET.

          The dashed box -- a searched gap, not an absence.
      */}
      {gap && searchedWhere && searchedWhen ? (
        <HistoryGap
          gap={gap}
          searchedWhere={searchedWhere}
          searchedWhen={searchedWhen}
          heading={gapHeading}
          addSourceHref={addSourceHref}
          addSourceText={addSourceText}
        />
      ) : null}

      {/*
          THE EMPTY STATE.

          §5: "No dated history for ‹Dish› yet. Add a source →"

          It is rendered when there are no chapters -- and the section
          still shows, because a section that disappears is a reader
          who cannot tell "no history" from "not looked".
      */}
      {!hasChapters ? (
        <div className="dp-history__empty" role="status">
          <p className="dp-history__empty-line">
            No dated history for {dishName} yet.
          </p>
          <p className="dp-history__empty-action">
            <a href={addSourceHref}>{addSourceText}</a>
          </p>
        </div>
      ) : null}
    </section>
  );
}
