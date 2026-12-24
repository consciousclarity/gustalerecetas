/**
 * CHAPTER 4, THE FIRST HALF: how the dish is served and eaten.
 */

import { DISH_SECTION_IDS } from "../../lib/dishSections";
import {
  formatTimeRange,
  mealTimingLabel,
  seasonalityLabel,
  servingFormatLabel,
  servingTempLabel,
} from "../../lib/dishSpectrum";
import { DISH_CHAPTER_STRINGS as T } from "../../lib/dishStrings";
import type { ChapterBeat, DishChapters } from "../../lib/editorial/chapters";
import { exceptionBadge } from "../../lib/editorial/citations";
import { isStorageClaim, STORAGE_SAFETY } from "../../lib/editorial/foodSafety";
import type { DishServingProfile } from "../../types/dish";
import { CiteMark, ExceptionTag } from "./Cite";
import StatementList from "./StatementList";

/** The safety rule, beside a claim that a dish keeps without a refrigerator. */
function StorageSafety({ text }: { text: string }) {
  if (!isStorageClaim(text)) return null;
  return (
    <p className="dp-safety" role="note">
      {STORAGE_SAFETY.text}{" "}
      <a href={STORAGE_SAFETY.href} rel="noopener">
        {STORAGE_SAFETY.linkText}
      </a>
    </p>
  );
}

export default function TableBody({
  chapters,
  serving,
}: {
  chapters: Pick<
    DishChapters<ChapterBeat>,
    "table" | "sources" | "servingNumber"
  >;
  serving: DishServingProfile | null;
}) {
  const { statements, instructions, questions } = chapters.table;
  const prep = serving
    ? formatTimeRange(serving.prepTimeMin, serving.prepTimeMax)
    : null;
  const cook = serving
    ? formatTimeRange(serving.cookTimeMin, serving.cookTimeMax)
    : null;
  const facts = serving
    ? [
        servingTempLabel(serving.servingTemp),
        servingFormatLabel(serving.servingFormat),
        ...serving.mealTimings.map(mealTimingLabel),
        serving.seasonality !== "year_round"
          ? seasonalityLabel(serving.seasonality)
          : null,
        prep ? `Prep ${prep}` : null,
        cook ? `Cook ${cook}` : null,
      ].filter((f): f is string => Boolean(f))
    : [];

  const hasTable = statements.length + instructions.length + facts.length > 0;
  if (!hasTable && questions.length === 0) return null;
  const table = (
    <div className="dp-part">
      <h3 className="dp-part__title" id={DISH_SECTION_IDS.culture}>
        {T.eaten}
      </h3>
      {facts.length > 0 ? (
        <p className="dp-table-facts">
          {facts.join(" · ")}
          <CiteMark numbers={[chapters.servingNumber]} />{" "}
          <ExceptionTag
            badge={exceptionBadge({ evidence: serving?.evidence })}
          />
        </p>
      ) : null}
      <StatementList statements={statements} sources={chapters.sources} />
      {instructions.length > 0 ? (
        <ul className="dp-instructions" id="at-the-table">
          {instructions.map((i) => (
            <li key={i.id}>
              {i.text}
              <CiteMark numbers={[i.number]} /> <ExceptionTag badge={i.badge} />
              <StorageSafety text={i.text} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
  return (
    <>
      {hasTable ? table : null}
      {questions.length > 0 ? (
        <div className="dp-part" id="questions">
          <h3 className="dp-part__title">{T.questions}</h3>
          <dl className="dp-more__list">
            {questions.map((q) => (
              <div key={q.id} id={`question-${q.id.slice(0, 8)}`}>
                <dt>{q.label}</dt>
                <dd>
                  {q.text}
                  <CiteMark numbers={[q.number]} />{" "}
                  <ExceptionTag badge={q.badge} />
                  <StorageSafety text={q.text} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </>
  );
}
