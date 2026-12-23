/**
 * SOURCED STATEMENTS AS PROSE.
 *
 * A culture record used to be a boxed card: kind, place, claim, disclaimer,
 * badge, source title. Ten of them read like an index drawer. Here a record
 * is a sentence with a superscript. What it does not establish is in the
 * ledger, beside its source.
 */

import type { Statement } from "../../lib/editorial/chapters";
import type { LedgerEntry } from "../../lib/editorial/citations";
import { CiteMark, ExceptionTag, MarginNote, OriginalSource } from "./Cite";

export default function StatementList({
  statements,
  sources,
}: {
  statements: readonly Statement[];
  sources: readonly LedgerEntry[];
}) {
  if (statements.length === 0) return null;
  return (
    <ul className="dp-statements">
      {statements.map((s) => (
        <li className="dp-statements__item" id={s.anchor} key={s.id}>
          <MarginNote
            number={s.number}
            sources={sources}
            evidence={s.evidence}
          />
          <p className="dp-statements__text">
            {s.text ??
              `This record is held in ${s.original?.language ?? "its original language"}. An English translation is not published yet.`}
            <CiteMark numbers={[s.number]} />
            {s.badge ? " " : null}
            <ExceptionTag badge={s.badge} />
          </p>
          {s.meta ? <p className="dp-statements__meta">{s.meta}</p> : null}
          <OriginalSource original={s.original} />
        </li>
      ))}
    </ul>
  );
}
