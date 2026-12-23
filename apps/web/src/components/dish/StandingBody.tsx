/**
 * CHAPTER 3, AROUND THE TIMELINE: the official registers above it, the name
 * and the present day below it.
 */
import { DISH_CHAPTER_STRINGS as T } from "../../lib/dishStrings";
import type { ChapterBeat, DishChapters } from "../../lib/editorial/chapters";
import { CiteMark, ExceptionTag, OriginalSource } from "./Cite";
import StatementList from "./StatementList";

type Part = Pick<DishChapters<ChapterBeat>, "chronicle" | "sources">;

/** One card for the official inscriptions, one row per register. */
export function RegisterCallout({ chapters }: { chapters: Part }) {
  const { registers } = chapters.chronicle;
  if (registers.length === 0) return null;
  return (
    <aside className="dp-registers" aria-label={T.registers}>
      <p className="dp-registers__kicker">{T.registers}</p>
      <ul className="dp-registers__list">
        {registers.map((r) => (
          <li
            className="dp-registers__row"
            id={`register-${r.key}`}
            key={r.key}
          >
            <p className="dp-registers__name">
              {r.name}
              {r.year ? (
                <span className="dp-registers__year"> · {r.year}</span>
              ) : null}
              <CiteMark numbers={[r.statement?.number]} />{" "}
              <ExceptionTag badge={r.statement?.badge ?? null} />
            </p>
            {r.statement?.text ? (
              <p className="dp-registers__text">{r.statement.text}</p>
            ) : null}
            <OriginalSource original={r.statement?.original} />
          </li>
        ))}
      </ul>
    </aside>
  );
}

const SHOWN = 3;

export function StandingToday({ chapters }: { chapters: Part }) {
  const { statements, standing } = chapters.chronicle;
  const item = (s: (typeof standing)[number]) => (
    <div key={s.id}>
      <dt>
        {s.title}
        {s.place ? <span className="dp-more__place"> {s.place}</span> : null}
      </dt>
      <dd>
        {s.text}
        <CiteMark numbers={[s.number]} /> <ExceptionTag badge={s.badge} />
      </dd>
    </div>
  );
  return (
    <>
      {statements.length > 0 ? (
        <div className="dp-part">
          <h3 className="dp-part__title">{T.nameAndMeaning}</h3>
          <StatementList statements={statements} sources={chapters.sources} />
        </div>
      ) : null}
      {standing.length > 0 ? (
        <div className="dp-part" id="standing-today">
          <h3 className="dp-part__title">{T.standing}</h3>
          <dl className="dp-more__list">
            {standing.slice(0, SHOWN).map(item)}
          </dl>
          {standing.length > SHOWN ? (
            <details className="dp-more">
              <summary className="dp-more__summary">
                {T.moreStanding(standing.length - SHOWN)}
              </summary>
              <dl className="dp-more__list">
                {standing.slice(SHOWN).map(item)}
              </dl>
            </details>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
