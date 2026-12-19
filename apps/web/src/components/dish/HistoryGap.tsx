/**
 * "What the records don't show yet" (docs/design/DISH-PAGE.md §4.6).
 *
 * §4.6: "**What the records don't show yet** (dashed box): the gap,
 * "Searched: ‹where› (‹when›).", "Add a source →"."
 *
 * A DASHED BOX, AND THAT IS THE POINT
 * ------------------------------------
 *
 * A dashed border is a promise the page cannot keep yet, drawn as a
 * shape. Every other box on the site is a solid line, because a solid
 * line says "this is the extent of what is here". The dashed one says
 * "this is the extent of what is HERE, and here is where the work
 * stops" -- so the reader sees the hole rather than the absence.
 *
 * THE SITE'S OWN RULE, IN A BOX
 * -----------------------------
 *
 * §4.6's lede says "The earliest surviving record is not the moment of
 * invention." The gap box is where that rule becomes VISIBLE: it says
 * what has been looked for and where, so the reader can see that the
 * gap is a searched gap and not an unlooked one.
 *
 * "Searched: ‹where› (‹when›)."
 *
 * WHERE and WHEN, in that order -- because the search is a place and a
 * moment, and a date alone ("Searched: 2026") would say nothing about
 * what was looked for.
 *
 * "Add a source →"
 *
 * The link goes to the contribute page with the dish and the section,
 * so the reader arrives with the dish already chosen. A gap that the
 * reader can close is a different thing from a gap they can only
 * complain about.
 */
export interface HistoryGapProps {
  /** The gap: what is missing. */
  gap: string;
  /** Where the search looked. */
  searchedWhere: string;
  /** When the search looked. */
  searchedWhen: string;
  /** The heading. */
  heading: string;
  /** The "Add a source" link's href. */
  addSourceHref: string;
  /** The "Add a source" link's text. */
  addSourceText: string;
}

export default function HistoryGap({
  gap,
  searchedWhere,
  searchedWhen,
  heading,
  addSourceHref,
  addSourceText,
}: HistoryGapProps) {
  return (
    <aside className="dp-gap" aria-labelledby="history-gap-heading">
      <h3 className="dp-gap__heading" id="history-gap-heading">
        {heading}
      </h3>

      <p className="dp-gap__text">{gap}</p>

      {/*
          THE SEARCHED LINE.

          The proof that the gap is a searched gap.
      */}
      <p className="dp-gap__searched">
        Searched: {searchedWhere} ({searchedWhen}).
      </p>

      <p className="dp-gap__action">
        <a className="dp-gap__link" href={addSourceHref}>
          {addSourceText}
        </a>
      </p>
    </aside>
  );
}
