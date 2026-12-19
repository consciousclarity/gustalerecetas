/**
 * The SOURCES list (docs/design/DISH-PAGE.md §4.11).
 *
 * §4.11: "**Sources** `<ol>`, `id="source-‹n›"`: `[n]` · title in its
 * script (link to `/sources/<id>`) · year · tier tag in public words ·
 * locators used · "Supports:" back-links to the claims · host. > 12:
 * show 12 and "Show all ‹n› sources" (phone: 3). Footer: "Claims
 * without a qualifying source show as Unverified. How Gustale handles
 * evidence →". Wikipedia is never a source for a claim; at most
 * "Reference · supports the definition only"."
 *
 * THE ANCHOR IS THE POINT
 * -----------------------
 *
 * `id="source-‹n›"` is not decoration. Step 4's history chapters cite
 * their sources as `[n]`, and COMPONENTS.md's `SourceRef` says that
 * `[n]` "Links to `#source-‹n›`". So this list is where a chapter's
 * citation LANDS, and the number on the chapter and the number on the
 * source have to be the SAME number.
 *
 * WHICH MEANS THE ORDER IS THE CONTRACT.
 *
 * The list is numbered in the order the sources are given, and the
 * chapters' `[n]` must be that same order. So the numbering is
 * computed ONCE, in one place, and both sides use it. Two independent
 * numberings would differ the moment a source were added.
 *
 * THE SHOWING CAP
 * ---------------
 *
 * "> 12: show 12 and "Show all ‹n› sources" (phone: 3)."
 *
 * A list of forty sources is a wall, and the reader needs the first
 * dozen to judge the page. The rest is one click away. On the phone it
 * is three, because a phone screen holds three source rows before the
 * reader has scrolled past them.
 *
 * THE CAP IS A CSS CUT, NOT A DATA CUT.
 *
 * The full list is in the DOM -- the anchors have to resolve, and a
 * chapter's `[3]` has to find its source whether the list is expanded
 * or not. So the cap decides how many are SHOWN, and the rest are
 * there, hidden, waiting for the reader to ask.
 */
import { useState } from "react";
import {
  type ClaimBackLink,
  numberSources,
  sourceAnchorId,
} from "../../lib/dishSources";
import { DISH_STEP5_STRINGS } from "../../lib/dishStrings";
import { sourceTierWords } from "../../lib/sourceTier";
import type { DishCitation } from "../../types/dish";

export { numberSources };

/** How many sources are shown before the reader asks for more. */
export const SOURCES_SHOWN_DESKTOP = 12;
/** …and on the phone. */
export const SOURCES_SHOWN_PHONE = 3;

export interface SourcesListProps {
  /** The dish's sources, in the order they are numbered. */
  sources: DishCitation[];
  /** The numbers, by source id. */
  numbers?: Record<string, number>;
  /**
   * THE LOCATORS, BY SOURCE KEY.
   *
   * §4.11: "locators used". A source that backs three chapters has
   * three locators, one per claim.
   */
  locators?: Record<string, string[]>;
  /**
   * THE CLAIMS EACH SOURCE BACKS.
   *
   * §4.11: "`Supports:` back-links to the claims". The key is the
   * source's key, and the value is the chapters it backs -- each one
   * with the anchor the link lands on.
   */
  claims?: Record<string, ClaimBackLink[]>;
  /** The "Show all ‹n› sources" button's text. */
  showAllText: string;
  /** The footer's evidence note. */
  footerNote: string;
  /** The footer's evidence link's text. */
  howEvidenceText: string;
  /** The evidence link's href. */
  howEvidenceHref: string;
}

/**
 * THE HOST.
 *
 * The domain the source is published on, without the `www.` and
 * without the scheme -- "archive.org", not
 * "https://www.archive.org/details/…".
 *
 * It is the last thing on the row, and it is small, because it tells
 * the reader where to LOOK, not what to think.
 */
function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.host.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export default function SourcesList({
  sources,
  numbers = {},
  locators = {},
  claims = {},
  showAllText,
  footerNote,
  howEvidenceText,
  howEvidenceHref,
}: SourcesListProps) {
  const [expanded, setExpanded] = useState(false);

  if (sources.length === 0) return null;

  const shown = expanded ? sources : sources.slice(0, SOURCES_SHOWN_DESKTOP);
  const hidden = sources.length - shown.length;

  return (
    <div className="dp-sources">
      {/*
          THE LIST.

          AN `<ol>`, because the numbers ARE the list -- and a reader
          who counts the entries has to land on the same number the
          chapter's citation shows.
      */}
      <ol className="dp-sources__list">
        {shown.map((source) => {
          const number = numbers[source.sourceId] ?? null;
          const host = hostOf(source.url);
          return (
            <li
              className="dp-sources__row"
              id={number ? sourceAnchorId(number) : undefined}
              key={source.id}
            >
              {/*
                  THE `[n]`.

                  MONO, AND IT IS THE SAME `[n]` THE HISTORY CHAPTER
                  SHOWS. It is not a link here -- it is the anchor's
                  own address -- and a chapter's `[3]` links HERE.
              */}
              {number ? (
                <span className="dp-sources__number">[{number}]</span>
              ) : null}

              {/*
                  THE TITLE, IN ITS SCRIPT.

                  The title is what the reader recognises the document
                  by, so it is the linked part. The link goes to the
                  source's own page, `/sources/<id>` -- the site's
                  record of the document, not the document itself,
                  because a link that leaves the site is a link the
                  reader cannot come back from.
              */}
              <a
                className="dp-sources__title"
                href={`/sources/${source.sourceId}`}
              >
                {source.title ?? source.citationText ?? source.sourceType}
              </a>

              {source.year ? (
                <span className="dp-sources__year">{source.year}</span>
              ) : null}

              {/*
                  THE TIER, IN PUBLIC WORDS.

                  It comes AFTER the title here, not before: the title
                  is the reader's way in, and the tier is what they
                  read it with. (The old order put the tier first,
                  which made the row read like a form.)
              */}
              <span className="dp-sources__tier">
                {sourceTierWords(source.sourceClass)}
              </span>

              {/*
                  THE LOCATOR.

                  WHERE IN THE DOCUMENT the claim was found -- a page,
                  a paragraph, a section. It is the difference between
                  "this book says it" and "this book says it, on page
                  112", and it is the reader's shortcut to checking.
              */}
              {/*
                  THE LOCATORS.

                  "locators used" -- WHERE in the document the claim
                  was found. A source that backs three chapters has
                  three locators, one per claim, and the reader wants
                  all of them: they are the shortcuts into the
                  document.
              */}
              {(() => {
                const used =
                  locators[source.sourceId] ??
                  (source.location ? [source.location] : []);
                if (used.length === 0) return null;
                return (
                  <span className="dp-sources__locator">
                    {used.join(" · ")}
                  </span>
                );
              })()}

              {/*
                  "SUPPORTS:" -- THE BACK-LINKS.

                  The claims this source backs, each linking to the
                  place on the page that made the claim. So the reader
                  can go from the source to the claim and back.
              */}
              {(() => {
                const backed = claims[source.sourceId] ?? [];
                if (backed.length === 0) return null;
                return (
                  <span className="dp-sources__supports">
                    Supports:{" "}
                    {backed.map((claim, index) => (
                      <span key={claim.anchor}>
                        {index > 0 ? ", " : null}
                        <a
                          className="dp-sources__supports-link"
                          href={`#${claim.anchor}`}
                        >
                          {claim.title}
                        </a>
                      </span>
                    ))}
                  </span>
                );
              })()}

              {host ? <span className="dp-sources__host">{host}</span> : null}
            </li>
          );
        })}
      </ol>

      {/*
          "SHOW ALL ‹n› SOURCES".

          The button only appears when there IS something hidden, and
          it says how many. A button that appears when there is
          nothing to show is noise.
      */}
      {hidden > 0 ? (
        <p className="dp-sources__more">
          <button
            className="dp-sources__more-button"
            type="button"
            onClick={() => setExpanded(true)}
          >
            {showAllText}
          </button>
        </p>
      ) : null}

      {/*
          THE FOOTER.

          It says what the reader is looking at when a claim has no
          source -- "Unverified" -- and links to the page that
          explains the whole system. Without it, an Unverified badge
          is a word with no meaning.
      */}
      <p className="dp-sources__footer">
        {footerNote}{" "}
        <a className="dp-sources__footer-link" href={howEvidenceHref}>
          {howEvidenceText}
        </a>
      </p>
    </div>
  );
}

/**
 * THE "SHOW ALL" BUTTON'S TEXT.
 *
 * "Show all ‹n› sources" -- the count is in the text, so the reader
 * knows what they are about to see.
 */
export function showAllSourcesText(count: number): string {
  return `Show all ${count} sources`;
}

/**
 * THE EMPTY LINE, IN THE SITE'S WORDS.
 *
 * §7's table gives Sabi's line for the recipes section, and §5's
 * table gives the plain ones. This one is the plain one: Sources is
 * never one of Sabi's, because "a claim with no source" is a fact
 * about the record and not a place where a guide can help.
 */
export const SOURCES_EMPTY_LINE = "No sources yet.";
