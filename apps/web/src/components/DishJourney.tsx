import type { CSSProperties, ReactNode } from "react";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type {
  DishJourneyBeat,
  DishJourneyLineage,
  DishJourneyMovement,
} from "../lib/api";
import { DISH_SECTION_IDS } from "../lib/dishSections";
import { dishNameInProse } from "../lib/dishNameInProse";
import {
  CONFIDENCE_LABELS,
  EVIDENCE_KIND_LABELS,
  formatJourneyDate,
  hasJourneyDate,
  isMembershipLineageRole,
  lineageCaveat,
  lineageMembersLabel,
  lineageRoleLabel,
  lineageRoleShort,
  PLACE_ROLE_LABELS,
} from "../lib/journey";
import {
  type Bibliography,
  buildBibliography,
  plainLocator,
  stripCaptureKey,
} from "../lib/journeyBibliography";
import {
  EVIDENCE_LEVEL_LABELS,
  EVIDENCE_LEVEL_NOTES,
  evidenceForBeat,
  type JourneyEvidenceBySequence,
  publishableChapters,
} from "../lib/journeyEvidence";
import { sourceTierWords } from "../lib/sourceTier";
import {
  DishJourneyBibliography,
  JourneyCitation,
} from "./DishJourneyBibliography";
import { EvidenceLabel } from "./EvidenceLabel";
import { JourneyRail } from "./JourneyRail";
import { LegacyJourney } from "./LegacyJourney";

export type { DishJourneyMovement as JourneyMovement } from "../lib/api";
export type {
  JourneyBeat,
  JourneyLineageLink,
} from "../lib/journey";

/**
 * The per-chapter map card is loaded lazily.
 *
 * `DishJourney` is reachable from the LEGACY path, so a static import of
 * the map card would put the pilot's map component into the chunk every
 * dish page loads. A dynamic import splits it into its own chunk, which
 * is only fetched when the pilot actually renders a map.
 */
const LazyJourneyMapCard = lazy(async () => {
  const mod = await import("./JourneyMapCard");
  return { default: mod.JourneyMapCard };
});

export interface DishJourneyProps {
  dishName: string;
  /** `history` = chapters exist. `gap` = no verified chronology. */
  status: "history" | "gap" | "unavailable";
  beats: DishJourneyBeat[];
  movements?: DishJourneyMovement[];
  lineages?: DishJourneyLineage[];
  /**
   * The new presentation (separate map cards, visible lineage section).
   * Off by default; the pilot gates it per dish.
   */
  presentation?: boolean;
  /**
   * The per-chapter verification record, keyed by chapter sequence.
   * Absent for every production dish, so nothing changes on the live
   * site; present for the review fixtures.
   */
  evidence?: JourneyEvidenceBySequence;
  /**
   * The chapters that exist but are NOT published yet.
   *
   * The live section has always said this, and it is the honest thing
   * to say: "N chapters are still being researched." Without it a
   * reader sees a short list and cannot tell whether the dish has a
   * short history or an unfinished one.
   */
  withheld?: number;
  /**
   * The section's other content -- the depth subsections (the name
   * trail and the stories).
   *
   * `lib/dishSections.ts` calls them History subsections, so they
   * belong INSIDE this section. They are rendered in every state,
   * including the gap: a dish can have no dated chapters and still
   * have a documented name trail.
   */
  children?: ReactNode;
  /**
   * The heading's id.
   *
   * It is the section's ANCHOR, and the section nav links to it
   * (`DISH_SECTION_IDS.history`). So it must be the shared constant
   * and not a literal here: a literal here would put "History" in the
   * nav and jump nowhere.
   */
  headingId?: string;
}

/**
 * The dish Journey — the historical spine of the page.
 *
 * Structure follows the approved reference:
 *
 *   1. The journey heading and lede.
 *   2. The chapters, each with its own dated record, claim and source.
 *   3. ONE MAP PER CHAPTER, laid out side by side so the reader can
 *      compare them. This is the reference's central idea and it is
 *      kept: six chapters means six maps, not one overlaid map.
 *   4. The lineage association, immediately after the journey.
 *
 * Editorial rules this component enforces:
 *
 *   * Every chapter keeps the precision its source supports. A missing
 *     date is never rendered as 0 or as the current year.
 *   * Confidence and evidence type are labelled separately.
 *   * A movement is drawn only when a source supports it.
 *   * A lineage relationship is described in the words the recorded role
 *     actually supports. A non-directional role is never drawn as an
 *     ancestor or a descendant.
 *   * When there are no chapters, the section SAYS so, in words the data
 *     supports: "no historical journey is available yet". It does NOT
 *     claim the dish is unresearched — zero journey records proves only
 *     that no records were returned, not that nobody has studied it. It
 *     is never dressed up with invented milestones.
 */
export function DishJourney({
  dishName,
  status,
  beats,
  movements = [],
  lineages = [],
  presentation = false,
  evidence,
  withheld = 0,
  children,
  headingId = DISH_SECTION_IDS.history,
}: DishJourneyProps) {
  /**
   * THE NAME AS IT READS IN A SENTENCE.
   *
   * "moussaka" is the dish's own name, and the `<h1>` renders it that
   * way. But "No historical journey is available for moussaka yet"
   * reads wrong: a lowercase word in the middle of an English
   * sentence.
   *
   * The stored name is left alone -- 548 published dishes have a
   * lowercase name, and most of those are right ("agnolotti",
   * "appam"). Only the SENTENCE capitalises the first letter.
   */
  const dishNameInSentence = dishNameInProse(dishName);

  /**
   * THE MOUNTED GATE.
   *
   * `lazy()` inside `Suspense` is a hydration trap. The server
   * resolves the lazy import immediately, but the client's FIRST
   * render suspends -- so the two trees differ and React complains
   * (#419). The pilot never hit it because the v2 presentation was
   * never mounted on a real page.
   *
   * The fix is to render NOTHING on the first pass, on both sides.
   * The map is WebGL, which is client-only anyway, so nothing is
   * lost by waiting for the client.
   */
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  /**
   * THE RAIL'S CURRENT CARD.
   *
   * The rail is a controlled element: the chapter decides which one is
   * current (it knows when it has been scrolled into view), and the
   * rail reflects it.
   */
  const [railCurrent, setRailCurrent] = useState(0);

  /**
   * THE BIBLIOGRAPHY.
   *
   * It is built from the SAME beats the chapters render -- the ones
   * that passed the visibility rule -- so a chapter can never cite a
   * source the bibliography does not list.
   */
  const bibliography = useMemo(
    () => buildBibliography(beats, sourceTierWords),
    [beats],
  );
  // The existing P1-1 presentation is preserved exactly. The new one
  // (separate map cards, per-chapter evidence, visible lineage) is
  // additive and scoped by the `dj--v2` class.
  const sectionClass = presentation ? "dj dj--v2" : "dj";

  if (status === "unavailable") {
    return (
      <section className={sectionClass} aria-labelledby={headingId}>
        <div className="dj__intro">
          <p className="dj__eyebrow">How this dish moved</p>
          <h2 id={headingId}>History</h2>
        </div>
        <p className="dj__state dj__state--unavailable">
          The historical journey for {dishNameInSentence} is temporarily
          unavailable. This
          is a loading problem, not a statement about the dish&rsquo;s history.
        </p>
        {children}
      </section>
    );
  }

  if (status === "gap" || beats.length === 0) {
    return (
      <section className={sectionClass} aria-labelledby={headingId}>
        <div className="dj__intro">
          <p className="dj__eyebrow">How this dish moved</p>
          <h2 id={headingId}>History</h2>
          <p className="dj__lede">
            A dated history of {dishNameInSentence} is not available yet.
          </p>
        </div>
        <div className="dj__state dj__state--gap">
          <p>
            No historical journey is available for {dishNameInSentence} yet.
            There are no dated chapters for it at present, so this section stays
            empty rather than showing a history that cannot be stood behind.
          </p>
          <p className="dj__state-note">
            A chapter appears here only when a traceable historical record
            supports it.
          </p>
          {withheld > 0 ? (
            <p className="dj__state-note dj__state-note--withheld">
              {withheld} {withheld === 1 ? "chapter is" : "chapters are"} still
              being researched for {dishNameInSentence}.
            </p>
          ) : null}
        </div>
        {children}
      </section>
    );
  }

  // THE PUBLISH RULE, ENFORCED.
  //
  // A chapter whose evidence is `reported_only` or `inaccessible` is
  // NOT rendered. It is not greyed out and it does not carry a warning:
  // it is absent, because a claim nobody has checked against its
  // record must not appear on the page at all.
  //
  // The exclusion happens on the beat list BEFORE the display
  // numbering, so the reader sees "1 / 3" and not "2 / 4".
  const sorted = publishableChapters(
    [...beats].sort((a, b) => a.sequence - b.sequence),
    evidence,
  );
  // How many chapters sit side by side. The reference shows three on a
  // wide screen, two on a tablet and one on a phone; the CSS media
  // queries reduce the column count, and the component sets the
  // desktop value here.
  const columns = Math.min(sorted.length, 3);
  const coordinateBeats = sorted.filter(
    (b) =>
      typeof b.lat === "number" &&
      typeof b.lng === "number" &&
      Number.isFinite(b.lat) &&
      Number.isFinite(b.lng),
  );

  // The existing presentation: one combined path map, timeline beats.
  // Unchanged, so no dish outside the pilot is affected.
  if (!presentation) {
    return (
      <LegacyJourney
        dishName={dishName}
        beats={sorted}
        lineages={lineages}
        headingId={headingId}
      />
    );
  }

  return (
    <section className={sectionClass} aria-labelledby={headingId}>
      <div className="dj__intro">
        <p className="dj__eyebrow">How this dish moved</p>
        <h2 id={headingId}>History</h2>
        <p className="dj__lede">
          Key records in the story of {dishNameInSentence} — places, dates as
          precisely as
          the source allows, and what each record does and does not establish.
          The earliest surviving record is not treated as the moment of
          invention.
        </p>
      </div>

      {/*
        The grid lays the chapters out in rows of `--djc-columns`. Each
        chapter needs to know its column within the row and which row it
        is in, so its map and its text land in the same column, directly
        above one another.
      */}
      {/*
        THE CHAPTERS.

        On a wide screen they are a GRID: three columns on a desktop,
        two on a tablet, with the map above its own text.

        On a phone they are a RAIL: one contained horizontal track, with
        previous/next controls, a position indicator and arrow-key
        navigation. The rail is CONTAINED -- the track scrolls, the
        page does not.
      */}
      <div
        className="dj__chapters"
        style={{ "--djc-columns": String(columns) } as CSSProperties}
        data-journey-chapters
      >
        <JourneyRail
          total={sorted.length}
          current={railCurrent}
          onMove={setRailCurrent}
          label={`${dishName} — ${sorted.length} historical chapters`}
        >
          {sorted.map((beat, index) => (
            <Chapter
              key={beat.id}
              beat={beat}
              number={index + 1}
              total={sorted.length}
              column={(index % columns) + 1}
              row={Math.floor(index / columns)}
              coordinateBeats={coordinateBeats}
              movements={movements}
              evidence={evidence}
              index={index}
              bibliography={bibliography}
              mounted={mounted}
            />
          ))}
        </JourneyRail>
      </div>

      {lineages.length > 0 && (
        <div className="dj__lineage-block">
          {lineages.map((lineage) => (
            <LineageNote key={lineage.slug} lineage={lineage} />
          ))}
        </div>
      )}

      {/*
        THE BIBLIOGRAPHY.

        It comes AFTER the maps and the lineages, because it is the
        reader's way BACK from a claim to the source that supports it.
      */}
      <DishJourneyBibliography beats={beats} />

      {children}
    </section>
  );
}

function Chapter({
  beat,
  number,
  total,
  column,
  row,
  coordinateBeats,
  movements,
  evidence,
  index,
  bibliography,
  mounted,
}: {
  beat: DishJourneyBeat;
  number: number;
  total: number;
  /** The chapter's column within its row of chapters (1-based). */
  column: number;
  /** Which row of chapters this is (0-based). */
  row: number;
  coordinateBeats: DishJourneyBeat[];
  movements: DishJourneyMovement[];
  evidence?: JourneyEvidenceBySequence;
  /** The chapter's index in the rail. */
  index: number;
  /** The bibliography the chapter's citation points into. */
  bibliography: Bibliography;
  /** Whether the client has taken over. */
  mounted: boolean;
}) {
  const date = formatJourneyDate(beat);
  const hasDate = hasJourneyDate(beat);
  const chapterEvidence = evidenceForBeat(beat, evidence);

  /*
   * THE SOURCE'S LABEL, WITH THE BOOKKEEPING TAKEN OUT.
   *
   * The citation text is preferred, because it is the most specific
   * thing the record has. The title comes next. The capture key is
   * stripped from whichever is used, and if what remains is nothing
   * then the source is named by its host, so the reader always sees
   * SOMETHING they can act on.
   *
   * `stripCaptureKey` removes a leading "[s18-...]" and keeps the rest.
   * When the citation text is nothing BUT a key, what remains is
   * empty, and the title is used instead -- a key on its own names
   * nothing.
   */
  const citationText = stripCaptureKey(beat.source?.citationText);
  const sourceTitle = stripCaptureKey(beat.source?.title);
  const sourceLabel = citationText || sourceTitle || "Source";

  return (
    <article
      className="djc"
      aria-labelledby={`dj-chapter-${beat.id}`}
      // THE CARD IS FOCUSABLE. The rail's arrow keys move between the
      // cards, and a card that cannot be reached by keyboard is a
      // card a keyboard reader cannot read.
      tabIndex={-1}
      data-journey-card={index}
    >
      <div
        className="djc__text"
        style={
          {
            "--djc-col": String(column),
            "--djc-row": String(row),
          } as CSSProperties
        }
      >
        <div className="djc__meta">
          <span className="djc__num" aria-hidden="true">
            {String(number).padStart(2, "0")}
          </span>
          <span className="djc__counter">
            {number} / {total}
          </span>
        </div>

        <h3 className="djc__title" id={`dj-chapter-${beat.id}`}>
          {beat.title ?? beat.placeName}
        </h3>

        <p className="djc__where">
          <span className="djc__place">{beat.placeName}</span>
          {hasDate && <span className="djc__date"> · {date}</span>}
          {beat.placeRole && (
            <span className="djc__role">
              {" "}
              · {PLACE_ROLE_LABELS[beat.placeRole]}
            </span>
          )}
        </p>

        <p className="djc__label">{beat.label}</p>

        <div className="djc__badges">
          {beat.evidenceKind && (
            <span className="djc__badge djc__badge--evidence">
              {EVIDENCE_KIND_LABELS[beat.evidenceKind]}
            </span>
          )}
          {/* THE EVIDENCE LABEL — the shared badge.
              This used to render `djc__badge--${beat.confidence}` with
              `CONFIDENCE_LABELS`, which meant the journey showed
              "Possible" and "Parallel tradition" while a dish page
              showed "unevidenced" for the same underlying state. Two
              vocabularies for one thing.

              Now the journey uses the site's four labels. The
              evidenceKind badge stays as it is: it describes the KIND
              of record, which is a different fact from how sure we
              are, and the blueprint keeps them apart. */}
          <EvidenceLabel
            confidence={beat.confidence}
            hasSource={Boolean(beat.source)}
            subject="beat"
          />
        </div>

        {/*
          THE CITATION.

          The `[2]` is a LINK to the bibliography item, so a claim the
          reader cannot check is not a claim -- and the reader can come
          back the same way.

          The source's own name and its link to the source stay here
          too, because the reader should not have to open the
          bibliography to follow the source itself.
        */}
        {beat.source && (
          <p className="djc__cite">
            <JourneyCitation bibliography={bibliography} beat={beat} />
            {/*
             * THE SOURCE LABEL.
             *
             * `citationText` is the source's own text, and it often
             * CARRIES THE CAPTURE KEY with it -- the live Chongqing
             * journey reads "[s18-nongyekaogu-wangmeng] 我国火锅的历史源流".
             *
             * A capture key is internal bookkeeping. It says nothing a
             * reader can use, and it is not a title. So the key is
             * stripped, and the reader gets the words that remain.
             *
             * This is the same rule the bibliography follows, and it
             * has to be the same rule: a source that is clean in the
             * bibliography and dirty in the card is a source that
             * leaks in one of the two places.
             */}
            {beat.source.url ? (
              <a
                href={beat.source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="djc__citesource"
              >
                {sourceLabel}
              </a>
            ) : (
              <span className="djc__citesource">{sourceLabel}</span>
            )}
            {beat.locator && (
              <span className="djc__locator">
                {" "}
                · {plainLocator(beat.locator)}
              </span>
            )}
            {beat.authors && (
              <span className="djc__authors"> · {beat.authors}</span>
            )}
          </p>
        )}

        {beat.scopeNote && (
          <details className="djc__scope">
            <summary>Evidence &amp; research limits</summary>
            <p>{beat.scopeNote}</p>
            {chapterEvidence && (
              <div className="djc__evidence">
                <p className="djc__evidence-level">
                  <span className="djc__evidence-badge">
                    {EVIDENCE_LEVEL_LABELS[chapterEvidence.level]}
                  </span>
                  {EVIDENCE_LEVEL_NOTES[chapterEvidence.level]}
                </p>
                <p className="djc__evidence-material">
                  <span className="djc__evidence-label">Inspected: </span>
                  {chapterEvidence.materialInspected}
                </p>
                {chapterEvidence.limits && (
                  <p className="djc__evidence-limits">
                    <span className="djc__evidence-label">
                      Not established:{" "}
                    </span>
                    {chapterEvidence.limits}
                  </p>
                )}
                {chapterEvidence.corrections &&
                  chapterEvidence.corrections.length > 0 && (
                    <div className="djc__evidence-corrections">
                      <span className="djc__evidence-label">Corrections: </span>
                      <ul>
                        {chapterEvidence.corrections.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                {chapterEvidence.unresolved && (
                  <p className="djc__evidence-unresolved">
                    This chapter&rsquo;s source was not reached, so the claim is
                    unresolved and it is not ready to publish.
                  </p>
                )}
              </div>
            )}
          </details>
        )}
      </div>

      <div
        className="djc__map"
        style={
          {
            "--djc-col": String(column),
            "--djc-row": String(row),
          } as CSSProperties
        }
      >
        {/*
          THE MAP IS GATED ON `mounted`.

          `lazy()` inside `Suspense` is a hydration trap: the server
          resolves the lazy import immediately but the client's first
          render suspends, so the two trees differ. Rendering NOTHING
          until the client has taken over makes the two trees the same
          on the first pass -- and the map is WebGL, which is
          client-only anyway, so nothing is lost by waiting.
        */}
        {mounted ? (
          <Suspense fallback={null}>
            <LazyJourneyMapCard
              beat={beat}
              coordinateBeats={coordinateBeats}
              movements={movements}
              markerNumber={number}
            />
          </Suspense>
        ) : null}
      </div>
    </article>
  );
}

/**
 * The lineage association, shown immediately after the journey.
 *
 * The wording comes from the RECORDED role. A grouping role reads as
 * "related to", never as an ancestor or a descendant, because the data
 * does not record a descent.
 */
function LineageNote({ lineage }: { lineage: DishJourneyLineage }) {
  const members = lineage.relatedDishes ?? [];

  return (
    <div className="djl">
      <p className="djl__lead">
        {/*
          The sentence is driven by the RECORDED ROLE. For a grouping
          role it reads "Part of the X lineage — a cousin dish in the X
          lineage". For a directional role it must NOT say "part of",
          because the recorded claim is an ancestry, not a membership.
        */}
        {isMembershipLineageRole(lineage.role) ? (
          <>
            Part of the{" "}
            <a href={`/history/${lineage.slug}`} className="djl__name">
              {lineage.name}
            </a>{" "}
            thread — {lineageRoleShort(lineage)}.
          </>
        ) : (
          <>
            <span className="djl__role">{lineageRoleLabel(lineage)}</span> —{" "}
            <a href={`/history/${lineage.slug}`} className="djl__name">
              {lineage.name}
            </a>
            .
          </>
        )}
      </p>

      {lineage.shortDescription && (
        <p className="djl__desc">{lineage.shortDescription}</p>
      )}

      {lineage.roleExplanation && (
        <p className="djl__why">{lineage.roleExplanation}</p>
      )}

      {lineage.changedElements.length > 0 && (
        <p className="djl__changed">
          <span className="djl__changed-label">What changed: </span>
          {lineage.changedElements.join(", ")}
        </p>
      )}

      {/*
        The caveat states what the data does and does not support. It
        is shown for a GROUPING, where "not a chain of descent" is the
        honest limit. It is NOT shown next to an explicit ancestry
        claim (an ancestor or a descendant role), because there the
        relationship IS a directional claim and the blanket caveat
        would contradict the sentence above it.
      */}
      {lineageCaveat(lineage) && (
        <p className="djl__uncertain">{lineageCaveat(lineage)}</p>
      )}

      {members.length > 0 && (
        <div className="djl__members">
          <h4 className="djl__members-title">{lineageMembersLabel(lineage)}</h4>
          <ul className="djl__member-list">
            {members.map((dish) => (
              <li key={dish.slug}>
                <a href={`/dishes/${dish.slug}`}>{dish.name}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
