/**
 * CHAPTER 2, THE PROSE HALF: how the dish is made everywhere, then where
 * that changes.
 *
 * Each facet has ONE place: `cooking_technique` is the summary here,
 * `component_dish` is with the anatomy, `regional_style` is the table.
 */

import { DISH_SECTION_IDS } from "../../lib/dishSections";
import { DISH_CHAPTER_STRINGS as T } from "../../lib/dishStrings";
import type { ChapterBeat, DishChapters } from "../../lib/editorial/chapters";
import type { DishVariant } from "../../types/dish";
import { CiteMark, ExceptionTag } from "./Cite";
import { VariantsBody } from "./DishStep5";
import StatementList from "./StatementList";
import VariantMatrix from "./VariantMatrix";

export default function CraftBody({
  chapters,
  dishName,
  variants,
}: {
  chapters: Pick<DishChapters<ChapterBeat>, "craft" | "sources">;
  dishName: string;
  /** Plain variant rows, for a dish whose forms are not researched. */
  variants: DishVariant[];
}) {
  const { summary, mechanisms, more, lead, rows, statements } = chapters.craft;
  const hasTechnique =
    summary.length > 0 || mechanisms.length > 0 || statements.length > 0;
  return (
    <>
      {hasTechnique ? (
        <div className="dp-part" id="technique">
          <h3 className="dp-part__title">{T.technique}</h3>
          {summary.length > 0 ? (
            <p className="dp-part__prose">
              {summary.map((s) => (
                <span key={s.id}>
                  {s.text}
                  <CiteMark numbers={[s.number]} />{" "}
                  <ExceptionTag badge={s.badge} />{" "}
                </span>
              ))}
            </p>
          ) : null}
          <StatementList statements={statements} sources={chapters.sources} />
          {mechanisms.length > 0 ? (
            <div className="dp-mechanism">
              <h4 className="dp-part__title">{T.processMechanism}</h4>
              <dl className="dp-more__list">
                {mechanisms.map((m) => (
                  <div key={m.id}>
                    <dt>{m.label}</dt>
                    <dd>
                      {m.text}
                      <CiteMark numbers={[m.number]} />{" "}
                      <ExceptionTag badge={m.badge} />
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
          {more.length > 0 ? (
            <details className="dp-more">
              <summary className="dp-more__summary">
                {T.moreTechnique(more.length)}
              </summary>
              <dl className="dp-more__list">
                {more.map((m) => (
                  <div key={m.id}>
                    <dt>{m.label}</dt>
                    <dd>
                      {m.text}
                      <CiteMark numbers={[m.number]} />{" "}
                      <ExceptionTag badge={m.badge} />
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          ) : null}
        </div>
      ) : null}
      <div className="dp-part">
        <h3 className="dp-part__title" id={DISH_SECTION_IDS.variants}>
          {T.variants}
        </h3>
        {lead ? <p className="dp-part__prose">{lead}</p> : null}
        <VariantMatrix rows={rows} dishName={dishName} />
        <VariantsBody variants={variants} />
        {rows.length === 0 && variants.length === 0 ? (
          <p className="dp-chapter-empty">{T.variantsEmpty}</p>
        ) : null}
      </div>
    </>
  );
}
