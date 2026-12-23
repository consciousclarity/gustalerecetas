/**
 * THE SOURCES & PROVENANCE LEDGER.
 *
 * One collapsible block holds everything that used to be repeated under each
 * claim: the document, how strong it is, what it supports, what it does NOT
 * establish, and its original wording. The claims themselves stay clean.
 *
 * It is a `<details>`. A link to `#source-3` has to open it: browsers do
 * that for a target inside closed details, and `sourceLedger.ts` covers the
 * ones that do not.
 */
import { DISH_CHAPTER_STRINGS as T } from "../../lib/dishStrings";
import type { LedgerEntry } from "../../lib/editorial/citations";
import { sourceTierWords } from "../../lib/sourceTier";

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export default function SourcesLedger({
  sources,
  sourcePages,
  hasAiDiagram,
  evidenceHref,
}: {
  sources: readonly LedgerEntry[];
  /** The ids that have a `/sources/<id>` page. The rest link to the document. */
  sourcePages: ReadonlySet<string>;
  hasAiDiagram: boolean;
  evidenceHref: string;
}) {
  return (
    <details className="dp-ledger" id="source-ledger">
      <summary className="dp-ledger__summary">
        {T.ledgerSummary(sources.length)}
      </summary>
      <p className="dp-ledger__method">
        {T.ledgerMethod}{" "}
        <a className="dp-ledger__link" href={evidenceHref}>
          {T.ledgerHow}
        </a>
      </p>
      {hasAiDiagram ? (
        <p className="dp-ledger__method">{T.ledgerDiagram}</p>
      ) : null}
      <ol className="dp-ledger__list">
        {sources.map((s) => {
          const host = hostOf(s.url);
          const limits = s.notes.filter((n) => n.limit);
          return (
            <li
              className="dp-ledger__row"
              id={`source-${s.number}`}
              key={s.key}
            >
              <span className="dp-ledger__number">{s.number}</span>
              <div className="dp-ledger__body">
                <p className="dp-ledger__title">
                  {s.sourceId && sourcePages.has(s.sourceId) ? (
                    <a href={`/sources/${s.sourceId}`}>{s.title}</a>
                  ) : s.url ? (
                    <a href={s.url} rel="noopener external">
                      {s.title}
                    </a>
                  ) : (
                    s.title
                  )}
                </p>
                <p className="dp-ledger__meta">
                  {[
                    s.year,
                    s.sourceClass
                      ? sourceTierWords(s.sourceClass as never)
                      : null,
                    host,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {s.locators.length > 0 ? (
                  <p className="dp-ledger__meta">{s.locators.join(" · ")}</p>
                ) : null}
                {s.notes.length > 0 ? (
                  <p className="dp-ledger__supports">
                    Supports:{" "}
                    {s.notes.map((n, i) => (
                      <span key={`${n.anchor} ${n.claim}`}>
                        {i > 0 ? "; " : null}
                        <a className="dp-ledger__link" href={`#${n.anchor}`}>
                          {n.claim.length > 80
                            ? `${n.claim.slice(0, 78).trimEnd()}…`
                            : n.claim}
                        </a>
                      </span>
                    ))}
                  </p>
                ) : null}
                {limits.length > 0 ? (
                  <div className="dp-ledger__limits">
                    <p className="dp-ledger__limits-title">{T.ledgerLimits}</p>
                    <ul>
                      {limits.map((n) => (
                        <li key={`${n.anchor} ${n.claim}`}>{n.limit}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </details>
  );
}
