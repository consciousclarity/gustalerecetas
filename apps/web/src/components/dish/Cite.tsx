/**
 * A CITATION: a superscript, and the note it points to.
 *
 * Desktop: the note sits in the margin beside the claim. Below 1200 px the
 * margin note is hidden and each chapter ends with a drawer that lists the
 * same sources (`ChapterDrawer`). Both are static HTML, so they work with
 * JavaScript off.
 *
 * `Documented` is never printed here. A verified claim is quiet; only the
 * exceptions carry a badge (`ExceptionTag`).
 */
import type {
  ExceptionBadge,
  LedgerEntry,
} from "../../lib/editorial/citations";
import type { OriginalExcerpt } from "../../lib/editorial/script";

/** "National Heritage Board, 2020" -- short enough for the margin. */
export function shortSource(entry: LedgerEntry): string {
  const title = entry.title;
  const cut = title.length > 90 ? `${title.slice(0, 88).trimEnd()}…` : title;
  return entry.year && !cut.includes(entry.year)
    ? `${cut}, ${entry.year}`
    : cut;
}

export function CiteMark({
  numbers,
}: {
  numbers: readonly (number | null | undefined)[];
}) {
  const shown = numbers.filter((n): n is number => typeof n === "number");
  if (shown.length === 0) return null;
  return (
    <sup className="dp-cite">
      {shown.map((n, i) => (
        <span key={n}>
          {i > 0 ? <span aria-hidden="true">,</span> : null}
          <a className="dp-cite__link" href={`#source-${n}`}>
            <span className="dp-cite__sr">Source </span>
            {n}
          </a>
        </span>
      ))}
    </sup>
  );
}

export function MarginNote({
  number,
  sources,
  evidence,
}: {
  number: number | null;
  sources: readonly LedgerEntry[];
  evidence?: string | null;
}) {
  const entry = sources.find((s) => s.number === number);
  if (!entry) return null;
  return (
    // Hidden from assistive tech: the superscript already links to this
    // source in the ledger, and hearing every title twice helps nobody.
    <small className="dp-sidenote" aria-hidden="true">
      <span className="dp-sidenote__number">{entry.number}</span>{" "}
      {shortSource(entry)}
      {evidence === "likely" ? " (secondary source)" : ""}
    </small>
  );
}

export function ExceptionTag({ badge }: { badge: ExceptionBadge | null }) {
  if (!badge) return null;
  const tone = badge === "Disputed" ? "disputed" : "quiet";
  return <span className={`dp-exception dp-exception--${tone}`}>{badge}</span>;
}

/** The source's own words, folded away and labelled with their language. */
export function OriginalSource({
  original,
}: {
  original: OriginalExcerpt | null | undefined;
}) {
  if (!original) return null;
  return (
    <details className="dp-original">
      <summary className="dp-original__summary">
        Original source ({original.language})
      </summary>
      <blockquote className="dp-original__text" lang={original.lang}>
        {original.text}
      </blockquote>
    </details>
  );
}
