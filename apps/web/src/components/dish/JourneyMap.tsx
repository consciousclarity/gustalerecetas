/**
 * The journey map and the chapters beside it (docs/design/DISH-PAGE.md
 * §4.6).
 *
 * THE THREE LAYOUTS, EXACTLY AS THE SPEC GIVES THEM
 * ---------------------------------------------------
 *
 * §4.6: "**Journey map:** ≥ 1200 px and ≥ 2 located chapters → chapters
 * 7fr beside a sticky map 5fr; the active chapter's point grows, the
 * others show as outlined circles (never by opacity: it fails
 * contrast). Lines only for recorded movements. 900–1199 px: map above
 * the chapters. < 900 px: a 96×64 static locator beside each date, the
 * first 3 chapters, then "Chapters 04–‹n›: ‹first place, year› to ‹last
 * place, year› →" and a full-width "Show the journey on a map"."
 *
 * THE 7fr/5fr IS THE OTHER WAY ROUND FROM THE DISH MAP
 * ------------------------------------------------------
 *
 * §4.5's dish map is 5fr list · 7fr map. Here it is 7fr chapters · 5fr
 * map. That is not an inconsistency: a CHAPTER is a claim with a
 * title, a date, a label and a source, and it needs a column that can
 * hold a paragraph; a MAP needs to be big enough to read as a picture
 * of a journey, not a poster. The two sections have different content
 * and different needs, and the spec gives them different widths.
 *
 * BELOW 1200 px THE MAP GOES ABOVE
 * --------------------------------
 *
 * At 900–1199 px there is room for a map but not for two columns, so
 * the map sits ABOVE the chapters. It is still there, still the
 * picture -- and the reader meets it before the chapters, which is
 * the order the spec gives.
 *
 * BELOW 900 px: A STATIC LOCATOR, NOT A MAP
 * ------------------------------------------
 *
 * A 96×64 static locator beside each date -- a little position
 * thumbnail, not a live map. A live map on a phone, inside a list of
 * chapters, is a trap: it takes the scroll, it costs the reader the
 * whole viewport, and it draws the eye away from the text. So the
 * phone gets the first THREE chapters and a line that says what is
 * left -- "Chapters 04–‹n›: ‹first place, year› to ‹last place, year› →
 * -- plus a full-width button that shows the journey on a map when
 * the reader asks for it.
 */
import type { ReactNode } from "react";
import { BASEMAP_CARTO_CREDIT } from "../../lib/dishStrings";
import type { JourneyLine, JourneyPoint } from "./JourneyMapCanvas";
import JourneyMapCanvas from "./JourneyMapCanvas";

export interface JourneyMapProps {
  /** The located chapters. */
  points: JourneyPoint[];
  /** The recorded movements -- the only lines that are drawn. */
  lines: JourneyLine[];
  /** The chapter the reader is on, if any. */
  activeId: string | null;
  /** The dish's name, for the region's accessible name. */
  dishName: string;
  /** The "Skip the map" link's target. */
  chaptersId: string;
  /** The exact WebGL-failure copy. */
  fallbackText: string;
  /** The copy while the map is loading. */
  loadingText: string;
  /** The OSM credit. */
  credit: { href: string; label: string };
  /** What to say when there is nothing at all to draw. */
  emptyText: string;
  /** The < 900 px summary line, when there are more chapters than the phone shows. */
  summaryText?: string | null;
  /** The < 900 px "Show the journey on a map" button. */
  showMapText?: string | null;
}

export default function JourneyMap({
  points,
  lines,
  activeId,
  dishName,
  chaptersId,
  fallbackText,
  loadingText,
  credit,
  emptyText,
  summaryText,
  showMapText,
}: JourneyMapProps) {
  const hasAnything = points.length > 0;

  return (
    <div className="dp-journey">
      {/*
          THE MAP.

          IT COMES FIRST IN THE DOM AT EVERY WIDTH.

          The spec puts the map above the chapters at 900-1199 px, and
          at 1200 px it is beside them. The DOM order is the reading
          order -- and at 1200 px the map is a sticky aside, so the
          reader gets the picture first and then walks the chapters
          beside it. So there is no `order:` anywhere, and there must
          never be one.

          THE CHAPTERS ARE NOT HERE.

          They are in the History SECTION, which is this component's
          SIBLING on the page -- the page's layout grid puts the two
          side by side. And the chapter list has to be in the section,
          because the section's own `<ol>` is part of its structure and
          a list that lives in a sibling is a list the section does
          not contain.
      */}
      <div className="dp-journey__map-col">
        {hasAnything ? (
          <div className="dp-jmap__frame">
            {/*
                THE "SKIP THE MAP" LINK COMES FIRST.

                The reader's way past a picture they do not need, and
                it points at the CHAPTERS -- because the chapters are
                the record, and the map is the picture of it.
            */}
            <a className="dp-jmap__skip" href={`#${chaptersId}`}>
              Skip the map
            </a>

            <div
              className="dp-jmap__region"
              role="region"
              aria-label={`Map of the journey of ${dishName}`}
            >
              <JourneyMapCanvas
                points={points}
                lines={lines}
                activeId={activeId}
                loadingText={loadingText}
                fallbackText={fallbackText}
              />
            </div>

            <div className="dp-jmap__credit">
              <a href={credit.href} rel="noopener noreferrer" target="_blank">
                {credit.label}
              </a>
              {" · "}
              <a
                href={BASEMAP_CARTO_CREDIT.href}
                rel="noopener noreferrer"
                target="_blank"
              >
                {BASEMAP_CARTO_CREDIT.label}
              </a>
            </div>
          </div>
        ) : (
          <div className="dp-jmap__frame dp-jmap__frame--empty">
            <p className="dp-jmap__empty">{emptyText}</p>
          </div>
        )}
      </div>

      {/*
          THE PHONE'S WAY PAST THE FIRST THREE CHAPTERS.

          §4.6: the first 3 chapters, then "Chapters 04–‹n›: ‹first
          place, year› to ‹last place, year› →" and a full-width "Show
          the journey on a map".

          Both are BELOW the fold on purpose -- the reader gets three
          chapters and then a choice, not a wall of text and a map.
      */}
      {summaryText ? (
        <p className="dp-journey__summary">{summaryText}</p>
      ) : null}
      {showMapText ? (
        <p className="dp-journey__showmap">
          <a className="dp-journey__showmap-link" href="#history-heading">
            {showMapText}
          </a>
        </p>
      ) : null}
    </div>
  );
}
