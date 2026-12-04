/**
 * THE SHARED DEPEPTH CITATION PIECES
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * `Badge` and `CiteLine` were local functions inside
 * `DishDepthReader.tsx`. The Field Guide's anatomy explorer needs the
 * same two pieces — a part's evidence badge and the citation under it —
 * and a copy would be a copy that drifts.
 *
 * So they are EXTRACTED here, unchanged, and `DishDepthReader` imports
 * them from here. One implementation, two callers.
 *
 * THE LINK SHOWS THE PUBLISHER OR THE TITLE. NEVER THE URL.
 * -----------------------------------------------------
 * The owner asked for this by name, and it is the right rule for a
 * reader: a line of text that reads "https://epaper.cqcb.com/html/..."
 * tells the reader nothing they can use, and it breaks the page's
 * typography on a phone. The URL is still the href — a reader who
 * wants to check the claim can follow the link — but the text they
 * read is the name of the thing they are being sent to.
 *
 * A citation with no link is still shown, as plain text: the claim
 * still has a source, and a reader should know which one.
 */

import type { DepthCitation, DepthEvidence } from "../lib/dishDepth";
import { DEPTH_EVIDENCE_TEXT } from "../lib/dishDepth";

const BADGE_DOT: Record<DepthEvidence, string> = {
  documented: "evidence-label__dot--solid",
  likely: "evidence-label__dot--ring",
  disputed: "evidence-label__dot--split",
  unverified: "evidence-label__dot--hollow",
};

/** The evidence badge: a dot and the label, never colour alone. */
export function Badge({ evidence }: { evidence: DepthEvidence }) {
  return (
    <span className={`evidence-label evidence-label--${evidence}`}>
      <span className={`evidence-label__dot ${BADGE_DOT[evidence]}`} />
      <span className="evidence-label__text">
        {DEPTH_EVIDENCE_TEXT[evidence]}
      </span>
    </span>
  );
}

/** The citation, as a link when it has one and as plain text when not. */
export function Citation({ citation }: { citation: DepthCitation | null }) {
  if (!citation) return null;
  const label = citation.label?.trim();
  if (!label) return null;
  if (!citation.href) {
    return <span className="depth-cite__text">{label}</span>;
  }
  return (
    <a className="depth-cite__link" href={citation.href}>
      {label}
    </a>
  );
}

/** The citation line under a card, with the source's own words of date. */
export function CiteLine({ citation }: { citation: DepthCitation | null }) {
  if (!citation) return null;
  const year = citation.year ?? null;
  const when = year === null ? null : String(year);
  return (
    <p className="depth-cite">
      <Citation citation={citation} />
      {when ? <span className="depth-cite__year">{when}</span> : null}
    </p>
  );
}
