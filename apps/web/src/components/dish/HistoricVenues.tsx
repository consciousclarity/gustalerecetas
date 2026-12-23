/**
 * Historic venues (docs/design/DISH-PAGE.md §4.5).
 *
 * WHAT THIS IS
 * ------------
 *
 * The venues in the dish's history: the restaurants and institutions
 * the record ties the dish to, and the part each played.
 *
 * THE SPEC, VERBATIM (§4.5)
 * -------------------------
 *
 *   "**Historic venues** (H3, only when ≥ 1): name in its script,
 *   place · years, role in words (Credited with the dish · Earliest
 *   record found · Long association), status ("Status not checked"
 *   unless checked within 12 months), source. Two or more
 *   `credited_with` → grouped under "Competing claims" with a
 *   Disputed label; no winner."
 *
 * THE H3 ONLY WHEN THERE IS ONE
 * ------------------------------
 *
 * "H3, only when ≥ 1". So a dish with no venues has no heading at
 * all — not an empty heading, not a heading with nothing under it.
 *
 * THE THREE ROLES, IN WORDS
 * --------------------------
 *
 * The record carries a role code (`credited_with`, `early_recorded`,
 * `long_standing`) and the reader needs a phrase:
 *
 *     credited_with   →  "Credited with the dish"
 *     early_recorded  →  "Earliest record found"
 *     long_standing   →  "Long association"
 *
 * The code is never shown. A reader who meets `credited_with` learns
 * nothing; a reader who meets "Credited with the dish" learns what the
 * venue is for.
 *
 * COMPETING CLAIMS, AND NO WINNER
 * --------------------------------
 *
 * When TWO OR MORE venues claim the same role of `credited_with`,
 * they are grouped under "Competing claims" and carry a **Disputed**
 * label.
 *
 * NO WINNER. That is the whole point of the group: two sources say
 * two different places made this dish, and the site does not pick
 * one. The group is the claim — "these two places are both credited
 * with it" — and picking one of them would be the site making a
 * historical claim it cannot support.
 *
 * The status line
 * ---------------
 *
 * "Status not checked" unless checked within 12 months. The record's
 * own status string is used when it is checked and recent; when it is
 * stale the component says so, because a venue's status from two
 * years ago is not a fact about a business today.
 */
import type { DepthVenue } from "../../lib/dishDepth";
import type { EditorialVenue } from "../../lib/editorial/chapters";
import { CiteMark, ExceptionTag, OriginalSource } from "./Cite";

/**
 * THE THREE ROLES, IN WORDS.
 *
 * The record carries a code; the reader needs a phrase.
 */
export const VENUE_ROLE_WORDS: Record<string, string> = {
  credited_with: "Credited with the dish",
  early_recorded: "Earliest record found",
  long_standing: "Long association",
};

export function venueRoleWords(role: string): string {
  return VENUE_ROLE_WORDS[role] ?? role;
}

/**
 * HOW LONG A STATUS CHECK STAYS A FACT.
 *
 * The spec: "Status not checked unless checked within 12 months".
 */
export const STATUS_FRESH_MONTHS = 12;

/**
 * THE STATUS LINE.
 *
 * A venue whose status was checked within the last 12 months keeps
 * the record's own words. One that was checked longer ago, or never
 * checked at all, says "Status not checked" — because a status from
 * two years ago is not a fact about a business today, and printing it
 * as though it were would be a stale claim dressed as a current one.
 */
export function statusLine(
  status: string | null | undefined,
  statusCheckedAt: string | null | undefined,
  now: Date = new Date(),
): string {
  if (!status || !statusCheckedAt) return "Status not checked";
  const checked = new Date(statusCheckedAt);
  if (Number.isNaN(checked.getTime())) return "Status not checked";
  const months =
    (now.getTime() - checked.getTime()) / (1000 * 60 * 60 * 24 * 30.44);
  if (months > STATUS_FRESH_MONTHS) return "Status not checked";
  return status;
}

export interface HistoricVenuesProps {
  /** The venues, in the record's order. */
  venues: DepthVenue[];
  /** The heading. */
  heading: string;
  /** The heading for the competing-claims group. */
  competingHeading: string;
  /**
   * The same venues as page copy: names and places in the page's language,
   * years only when the timeline does not already tell them, and the
   * source's number.
   */
  editorial: readonly EditorialVenue[];
  /** The heading's anchor. */
  headingId?: string;
}

interface VenueEntryProps {
  venue: DepthVenue;
  copy: EditorialVenue | undefined;
  disputed: boolean;
  now: Date;
}

function VenueEntry({ venue, copy, disputed, now }: VenueEntryProps) {
  const status = statusLine(venue.status, venue.statusCheckedAt, now);
  return (
    <li className="dp-venue__entry" id={`venue-${venue.id.slice(0, 8)}`}>
      <h4 className="dp-venue__name">{copy?.name ?? venue.name}</h4>
      {copy?.nativeName ? (
        <p className="dp-venue__gloss">{copy.nativeName}</p>
      ) : null}
      {copy?.note ? <p className="dp-venue__gloss">{copy.note}</p> : null}
      {copy?.place || copy?.years ? (
        <p className="dp-venue__meta">
          {[copy.place, copy.years].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      <p className="dp-venue__role">
        {venueRoleWords(venue.role)}
        <CiteMark numbers={[copy?.number]} />{" "}
        <ExceptionTag badge={disputed ? "Disputed" : (copy?.badge ?? null)} />
      </p>
      <p className="dp-venue__status">{status}</p>
      <OriginalSource original={copy?.original} />
    </li>
  );
}

/**
 * THE VENUES, GROUPED.
 *
 * Two or more venues with the role `credited_with` go under
 * "Competing claims" and carry a Disputed label. The other venues stay
 * in their own list, in the record's order.
 *
 * NO WINNER: the group does not rank, does not pick, and does not
 * say which one is right. The claim the group makes is that the
 * record holds two of them.
 */
export function splitCompetingClaims(venues: DepthVenue[]): {
  competing: DepthVenue[];
  ordinary: DepthVenue[];
} {
  const credited = venues.filter((venue) => venue.role === "credited_with");
  if (credited.length < 2) {
    return { competing: [], ordinary: venues };
  }
  const competingIds = new Set(credited.map((venue) => venue.id));
  return {
    competing: credited,
    ordinary: venues.filter((venue) => !competingIds.has(venue.id)),
  };
}

export default function HistoricVenues({
  venues,
  heading,
  competingHeading,
  editorial,
  headingId,
}: HistoricVenuesProps) {
  /*
     THE H3 ONLY WHEN THERE IS ONE.

     "H3, only when ≥ 1" -- so a dish with no venues has no heading
     at all, and no empty group under it. The section around it
     decides whether there is anything to show.
  */
  if (venues.length === 0) return null;

  const now = new Date();
  const copyOf = (id: string) => editorial.find((v) => v.id === id);
  const { competing, ordinary } = splitCompetingClaims(venues);

  return (
    <div className="dp-venue">
      <h3 className="dp-part__title" id={headingId}>
        {heading}
      </h3>

      {competing.length > 0 ? (
        <div className="dp-venue__group dp-venue__group--competing">
          <h4 className="dp-venue__group-heading">{competingHeading}</h4>
          <p className="dp-venue__group-note">
            Two places are credited with this dish. The record holds both.
          </p>
          <ul className="dp-venue__list">
            {competing.map((venue) => (
              <VenueEntry
                key={venue.id}
                venue={venue}
                copy={copyOf(venue.id)}
                disputed
                now={now}
              />
            ))}
          </ul>
        </div>
      ) : null}

      {ordinary.length > 0 ? (
        <ul className="dp-venue__list">
          {ordinary.map((venue) => (
            <VenueEntry
              key={venue.id}
              venue={venue}
              copy={copyOf(venue.id)}
              disputed={false}
              now={now}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
