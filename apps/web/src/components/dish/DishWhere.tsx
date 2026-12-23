/**
 * Where it belongs — the PLACE LIST (docs/design/DISH-PAGE.md §4.5).
 *
 * WHAT THIS IS
 * ------------
 *
 * The list of places the dish is associated with, and what each
 * association rests on. It is the reading half of the section: the map
 * beside it is the picture, and the list is the claims.
 *
 * THE SPEC, VERBATIM (§4.5)
 * -------------------------
 *
 *   "**Place entry:** name (link, 18 px 600, dates for historical
 *   places) · relationship kind in teal mono caps + evidence label ·
 *   explanation ≤ 25 words. Groups: the dish's own → "Places of
 *   related dishes" (dashed mark) → unverified legacy."
 *
 *   "**Map:** associated places teal (an area at the source's
 *   precision), venues small ink squares, one origin pin only when the
 *   origin is Documented, `cooperativeGestures`, "Skip the map" link,
 *   OSM credit; on WebGL failure the text "The map couldn't load.
 *   Every place is listed beside it.""
 *
 * THE THREE GROUPS ARE THREE DIFFERENT CLAIMS
 * --------------------------------------------
 *
 *   1. **"Where the dish is at home".** Where it emerged, was first
 *      recorded, or is an established tradition.
 *
 *   2. **"Where it travelled".** Where it was adapted or introduced later.
 *      A **dashed mark**, because these are one step from home. Every row
 *      is about THIS dish: the atlas has none about a related dish.
 *
 *   3. **Unverified legacy.** The rows the legacy import carried in
 *      with no source behind them. They go LAST, and they say so.
 *
 * The order is presentation metadata, and it is the order the spec
 * fixes: the dish's own claims first, the relatives' second, and the
 * unsourced last. A reader who met the legacy rows first would
 * reasonably read the section as being about unverified material.
 *
 * THE EXPLANATION IS ≤ 25 WORDS
 * ------------------------------
 *
 * The explanation says what the association IS — why this place is in
 * this list. It is the reader's one-line answer to "what does this
 * row mean?", and a long one is a second claim to check. So the
 * component TRUNCATES at 25 words and marks it: a truncated
 * explanation says so, rather than ending mid-sentence as though it
 * were whole.
 *
 * THE TEAL IS THE PLACE COLOUR
 * ----------------------------
 *
 * The relationship kind is in TEAL MONO CAPS — `--association`
 * (#1f5c5a), the same teal the map draws the associated places in.
 * The two are the same fact: this place is associated with the dish,
 * and the map draws it in the colour of association. The evidence
 * label beside it is the site's shared `EvidenceLabel`, so the four
 * states look the same here as everywhere else on the site.
 *
 * THE DASHED MARK
 * ----------------
 *
 * The "travelled" group carries a DASHED rule on the inline-start
 * side, in `--sub`. COMPONENTS.md's `RelationshipMark` family:
 * "Associated with: `--association` dot · Resembles: dashed `--sub`
 * line". The dash is a drawn mark, not a colour, so it survives a
 * reader who cannot see the teal.
 */
import type { ReactNode } from "react";
import { relationshipLabel } from "../../lib/dishFacts";
import { EvidenceLabel } from "../EvidenceLabel";
import { CiteMark } from "./Cite";

/**
 * The three groups, in the order the spec fixes them.
 *
 * `own` is where the dish is at home. `related` is where it was adapted or
 * introduced later. `legacy` is the unverified rows the import carried.
 */
export type WhereGroup = "own" | "related" | "legacy";

export interface WherePlace {
  /** The row's id. */
  id: string;
  /** The place's name. */
  name: string;
  /** The ISO code, when the place has one. */
  isoCode?: string | null;
  /** The relationship type — one of the six. */
  relationship: string;
  /** Which group the place belongs to. */
  group: WhereGroup;
  /** The evidence state, for the label. */
  evidenceStatus: string | null;
  /** The dispute state, for the label. */
  evidenceDispute?: string | null;
  /** The review state, for the label. */
  reviewState?: string | null;
  /** Where the reader can go to find out more about this place. */
  href?: string | null;
  /**
   * The explanation: what the association IS.
   *
   * ≤ 25 words. A longer one is truncated and marked.
   */
  explanation?: string | null;
  /** The dates, for a historical place. */
  yearsLabel?: string | null;
  /** The numbers of the sources this association rests on. */
  numbers?: readonly number[];
}

export interface DishWhereProps {
  /** The places, already grouped and ordered. */
  places: WherePlace[];
  /** The heading for the places the dish travelled to. */
  relatedHeading: string;
  /** The heading for the legacy group. */
  legacyHeading: string;
  /** The note under the legacy heading. */
  legacyNote: string;
  /** What to say when there are no places at all. */
  emptyText: string;
  /** The "skip the map" target — the list is the fallback for the map. */
  mapId: string;
  /** Extra content under the list — the "Find it near you" block. */
  children?: ReactNode;
}

/**
 * THE WORD LIMIT, AND WHAT HAPPENS AT IT.
 *
 * The spec says "explanation ≤ 25 words". So the component enforces it
 * rather than trusting the record: a longer explanation is cut at the
 * 25th word and marked with an ellipsis.
 *
 * THE MARK MATTERS. A truncated sentence that ends with a full stop
 * reads as a whole thought, and the reader has no way to know that
 * the record said more. So the cut is visible.
 */
export const EXPLANATION_WORD_LIMIT = 25;

export function limitExplanation(text: string | null | undefined): {
  text: string;
  truncated: boolean;
} {
  if (!text) return { text: "", truncated: false };
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= EXPLANATION_WORD_LIMIT) {
    return { text: words.join(" "), truncated: false };
  }
  return {
    text: `${words.slice(0, EXPLANATION_WORD_LIMIT).join(" ")}…`,
    truncated: true,
  };
}

/**
 * THE RELATIONSHIP KIND, OR NOTHING.
 *
 * The legacy rows' relationship is `legacy_unreviewed`, and
 * "Unverified association" says exactly what the evidence label says
 * — so printing both is the same fact twice, in two vocabularies, in
 * one line. The label carries the notice alone.
 */
export function relationshipText(relationship: string): string | null {
  if (!relationship || relationship === "legacy_unreviewed") return null;
  const label = relationshipLabel(relationship);
  if (!label) return null;
  if (label.toLowerCase().includes("unverified")) return null;
  return label;
}

/**
 * THE GROUP ORDER.
 *
 * Where the dish is at home, then where it travelled, then the
 * unverified legacy rows. The order is presentation metadata — the
 * spec fixes it — and it is what the reader reads first.
 */
export const WHERE_GROUP_ORDER: WhereGroup[] = ["own", "related", "legacy"];

export const WHERE_GROUP_HEADINGS: Record<WhereGroup, string> = {
  own: "Where the dish is at home",
  related: "Where it travelled",
  legacy: "Unverified associations",
};

function PlaceEntry({ place }: { place: WherePlace }) {
  const kind = relationshipText(place.relationship);
  const explanation = limitExplanation(place.explanation);

  return (
    <li className="dp-where__entry" id={`place-${place.id.slice(0, 8)}`}>
      <div className="dp-where__entry-head">
        <h4 className="dp-where__name">
          {place.href ? (
            <a className="dp-where__link" href={place.href}>
              {place.name}
            </a>
          ) : (
            place.name
          )}
          {place.yearsLabel ? (
            <span className="dp-where__years"> · {place.yearsLabel}</span>
          ) : null}
        </h4>
        {kind ? (
          <p className="dp-where__kind">
            <span className="dp-where__kind-text">{kind}</span>
            <CiteMark numbers={place.numbers ?? []} />
            {place.evidenceStatus === "evidenced" &&
            !place.evidenceDispute ? null : (
              <EvidenceLabel
                evidenceStatus={place.evidenceStatus}
                disputeState={place.evidenceDispute}
                reviewState={place.reviewState}
                subject="association"
              />
            )}
          </p>
        ) : null}
      </div>
      {explanation.text ? (
        <p className="dp-where__explanation">{explanation.text}</p>
      ) : null}
    </li>
  );
}

/**
 * ONE GROUP OF PLACES.
 *
 * The related group carries the DASHED MARK: a dashed rule on the
 * inline-start side, in `--sub`, so a reader who cannot see the teal
 * still sees that these places are one step removed from the dish's
 * own.
 */
function PlaceGroup({
  group,
  places,
  heading,
  note,
}: {
  group: WhereGroup;
  places: WherePlace[];
  heading: string;
  note?: string;
}) {
  if (places.length === 0) return null;
  const related = group === "related";
  return (
    <div
      className={`dp-where__group dp-where__group--${group}${
        related ? " dp-where__group--dashed" : ""
      }`}
    >
      <h4 className="dp-where__group-heading">{heading}</h4>
      {note ? <p className="dp-where__group-note">{note}</p> : null}
      <ul className="dp-where__list">
        {places.map((place) => (
          <PlaceEntry key={place.id} place={place} />
        ))}
      </ul>
    </div>
  );
}

export default function DishWhere({
  places,
  relatedHeading,
  legacyHeading,
  legacyNote,
  emptyText,
  mapId,
  children,
}: DishWhereProps) {
  const grouped = WHERE_GROUP_ORDER.map((group) => ({
    group,
    places: places.filter((place) => place.group === group),
  })).filter((entry) => entry.places.length > 0);

  return (
    <div className="dp-where">
      {/*
        THE LIST IS THE MAP'S FALLBACK.

        "Skip the map" is a link to this list, and the map's own
        failure copy says "Every place is listed beside it" — so this
        list is what a reader gets when the map does not load. It
        carries an `id` for exactly that.
      */}
      <div className="dp-where__list-wrap" id={mapId}>
        {grouped.length === 0 ? (
          <p className="dp-where__empty">{emptyText}</p>
        ) : (
          grouped.map((entry) => (
            <PlaceGroup
              key={entry.group}
              group={entry.group}
              places={entry.places}
              heading={
                entry.group === "related"
                  ? relatedHeading
                  : entry.group === "legacy"
                    ? legacyHeading
                    : WHERE_GROUP_HEADINGS.own
              }
              note={entry.group === "legacy" ? legacyNote : undefined}
            />
          ))
        )}
      </div>
      {children}
    </div>
  );
}
