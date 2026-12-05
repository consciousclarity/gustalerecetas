import { useCallback, useEffect, useState } from "react";

import {
  type Bibliography,
  type BibliographyBeat,
  buildBibliography,
  citationMarker,
  plainLocator,
} from "../lib/journeyBibliography";
import { sourceTierWords } from "../lib/sourceTier";

/**
 * THE JOURNEY'S GROUPED BIBLIOGRAPHY.
 *
 * WHAT THE BLUEPRINT ASKS FOR
 * ---------------------------
 *
 * "Provide a grouped bibliography, media and map credits and the
 * existing correction/contribution path so a reader can submit
 * evidence." And: "Make inline citation links ([1], [2], ...) jump
 * straight to the matching bibliography item (opening its group if
 * collapsed) with focus/highlight."
 *
 * THE THREE RULES
 * ----------------
 *
 * 1. THE LINK TEXT IS NEVER THE URL. A line of text that reads
 *    "https://epaper.cqcb.com/html/..." tells the reader nothing they
 *    can use and breaks the page's typography on a phone. The URL is
 *    the href. The text is the name of the thing.
 *
 * 2. THE GROUP IS THE SOURCE. The group is labelled with the site's
 *    own words for the source's class (S1, S2, ...) -- see
 *    `lib/sourceTier.ts` -- but the items in it are individual
 *    sources, because the inline "[2]" needs a specific target.
 *
 * 3. THE JUMP WORKS. Clicking "[2]" moves the reader to that source,
 *    OPENS the group if it is collapsed, and FOCUSES the item, so a
 *    keyboard reader lands where they were sent.
 */

export interface DishJourneyBibliographyProps {
  /** The beats, already filtered to the ones the reader may see. */
  beats: BibliographyBeat[];
}

export function DishJourneyBibliography({
  beats,
}: DishJourneyBibliographyProps) {
  const bibliography: Bibliography = buildBibliography(beats, sourceTierWords);

  // WHICH ITEM IS THE TARGET OF A JUMP, AND FOR HOW LONG.
  //
  // The highlight has to be VISIBLE, and it must not be colour alone
  // -- so the item also gets a marker and a heavier rule. The state
  // is cleared after a moment, because a permanent highlight would
  // suggest the item is special rather than "you were just sent
  // here".
  const [highlighted, setHighlighted] = useState<string | null>(null);

  /**
   * OPEN THE GROUP AND MOVE THE FOCUS.
   *
   * The anchor does the scrolling. The focus has to be moved
   * explicitly, because a link to an element with `tabindex="-1"`
   * moves the focus in some browsers and not in others -- and a
   * reader who used the keyboard and cannot see where they landed
   * has been lost.
   */
  const onJump = useCallback((anchorId: string) => {
    const target = document.getElementById(anchorId);
    if (!target) return;

    // OPEN THE GROUP. A collapsed `<details>` hides its content, and
    // a jump into a hidden element does nothing visible.
    const group = target.closest("details");
    if (group instanceof HTMLDetailsElement) group.open = true;

    target.focus({ preventScroll: true });
    target.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
    setHighlighted(anchorId);
  }, []);

  useEffect(() => {
    if (!highlighted) return;
    const timer = window.setTimeout(() => setHighlighted(null), 2400);
    return () => window.clearTimeout(timer);
  }, [highlighted]);

  if (bibliography.items.length === 0) return null;

  return (
    <section className="djb" aria-labelledby="djb-heading" id="djb">
      <div className="djb__intro">
        {/* THE HEADING IS "JOURNEY SOURCES", NOT "SOURCES".
         *
         * The dish page has TWO source landmarks: this one, and the
         * page's own "Sources" section (DishContentSections.tsx, the
         * <h2 id={DISH_SECTION_IDS.sources}>Sources</h2>).
         *
         * Both are <section> elements, and a <section> with an
         * accessible name is a LANDMARK. Two landmarks with the SAME
         * accessible name is axe's `landmark-unique` violation -- and
         * the rule is in the `best-practice` tag, which the
         * accessibility gate runs.
         *
         * It is also a real reader problem, not only a lint problem:
         * a screen reader user who navigates by landmark hears
         * "Sources" twice and cannot tell the journey's bibliography
         * from the dish's own citations. "Journey sources" says which
         * is which.
         */}
        <h3 className="djb__heading" id="djb-heading">
          Journey sources
        </h3>
        <p className="djb__lede">
          Every claim above rests on one of these. The number next to a claim is
          the number of the source it rests on. The groups are by the kind of
          source, so the numbers run in the order the chapters do, not down the
          page.
        </p>
      </div>

      <div className="djb__groups">
        {bibliography.groups.map((group) => (
          <details className="djb__group" key={group.key} open>
            <summary className="djb__summary">
              <span className="djb__grouplabel">{group.label}</span>
              <span className="djb__groupcount">
                {group.items.length}{" "}
                {group.items.length === 1 ? "source" : "sources"}
              </span>
            </summary>
            <ol className="djb__items">
              {group.items.map((item) => {
                const isHighlighted = highlighted === item.anchorId;
                return (
                  <li
                    key={item.sourceId}
                    className={
                      isHighlighted
                        ? "djb__item djb__item--highlighted"
                        : "djb__item"
                    }
                  >
                    <span
                      className="djb__itemnumber"
                      id={`${item.anchorId}-number`}
                    >
                      [{item.number}]
                    </span>
                    <span className="djb__itembody">
                      <span
                        className="djb__itemtarget"
                        id={item.anchorId}
                        tabIndex={-1}
                      >
                        {item.href ? (
                          <a
                            className="djb__itemlink"
                            href={item.href}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {item.label}
                          </a>
                        ) : (
                          <span className="djb__itemtext">{item.label}</span>
                        )}
                        {item.year ? (
                          <span className="djb__itemyear"> · {item.year}</span>
                        ) : null}
                      </span>
                      {item.title && item.title !== item.label ? (
                        <span className="djb__itemtitle">{item.title}</span>
                      ) : null}
                      {item.authors ? (
                        <span className="djb__itemauthors">{item.authors}</span>
                      ) : null}
                      {item.locator ? (
                        <span className="djb__itemlocator">
                          {plainLocator(item.locator)}
                        </span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ol>
          </details>
        ))}
      </div>
    </section>
  );
}

/**
 * THE INLINE CITATION.
 *
 * The `[2]` that sits next to a chapter's claim. It is a LINK to the
 * bibliography item, so a claim the reader cannot check is not a
 * claim -- and the reader can come back the same way.
 *
 * It is exported on its own so the chapter can use it without the
 * bibliography component having to be mounted twice.
 */
export function JourneyCitation({
  bibliography,
  beat,
}: {
  bibliography: Bibliography;
  beat: BibliographyBeat;
}) {
  const marker = citationMarker(bibliography, beat);
  if (!marker) return null;

  return (
    <a
      className="djc__citation"
      href={`#${marker.anchorId}`}
      aria-label={`Source ${marker.number}`}
      onClick={(event) => {
        const target = document.getElementById(marker.anchorId);
        if (!target) return;
        // Let the browser do the navigation -- but make sure the
        // group opens and the focus moves.
        event.preventDefault();
        target.closest("details");
        const group = target.closest("details");
        if (group instanceof HTMLDetailsElement) group.open = true;
        target.focus({ preventScroll: true });
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.classList.add("djb__itemtarget--highlighted");
        window.setTimeout(
          () => target.classList.remove("djb__itemtarget--highlighted"),
          2400,
        );
        window.history.replaceState(null, "", `#${marker.anchorId}`);
      }}
    >
      {marker.marker}
    </a>
  );
}
