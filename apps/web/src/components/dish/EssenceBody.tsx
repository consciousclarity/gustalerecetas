/**
 * CHAPTER 1: ESSENCE & FLAVOR.
 *
 * What the dish is and what it tastes like. No dates and no regions: those
 * have their own chapters.
 */
import {
  flavorTagLabel,
  heatLevelLabel,
  textureTagLabel,
} from "../../lib/dishSpectrum";
import type { ChapterBeat, DishChapters } from "../../lib/editorial/chapters";
import { CiteMark, ExceptionTag, MarginNote } from "./Cite";
import StatementList from "./StatementList";

export default function EssenceBody({
  chapters,
  emptyText,
}: {
  chapters: Pick<DishChapters<ChapterBeat>, "essence" | "sources">;
  emptyText: string;
}) {
  const { about, portrait, portraitCite, notes, sensory, statements } =
    chapters.essence;
  const tags = sensory
    ? [
        ...sensory.flavorTags.map((t) => ({
          key: `f-${t}`,
          label: flavorTagLabel(t),
        })),
        ...(sensory.heatLevel
          ? [{ key: "heat", label: heatLevelLabel(sensory.heatLevel as never) }]
          : []),
        ...sensory.textureTags.map((t) => ({
          key: `t-${t}`,
          label: textureTagLabel(t),
        })),
      ].filter((t) => t.label)
    : [];

  if (
    about.length === 0 &&
    !portrait &&
    tags.length === 0 &&
    notes.length === 0 &&
    statements.length === 0
  ) {
    return <p className="dp-chapter-empty">{emptyText}</p>;
  }
  return (
    <div className="dp-essence" id="essence-flavor">
      {portrait ? (
        <p className="dp-essence__portrait">
          {portrait}
          <CiteMark numbers={[portraitCite?.number]} />{" "}
          <ExceptionTag badge={portraitCite?.badge ?? null} />
        </p>
      ) : null}
      {about.map((para) => (
        <p className="dp-essence__about" key={para.slice(0, 40)}>
          {para}
        </p>
      ))}
      {tags.length > 0 && sensory ? (
        <>
          <MarginNote
            number={sensory.number}
            sources={chapters.sources}
            evidence={sensory.evidence}
          />
          <p className="dp-essence__label">
            Flavor and texture
            <CiteMark numbers={[sensory.number]} />{" "}
            <ExceptionTag badge={sensory.badge} />
          </p>
          <ul className="dp-spectrum__tags">
            {tags.map((t) => (
              <li className="dp-spectrum__tag" key={t.key}>
                {t.label}
              </li>
            ))}
          </ul>
          {sensory.varies ? (
            <p className="dp-essence__varies">
              The taste changes with the form.{" "}
              <a href="#variants-heading">Compare the regional variants</a>
            </p>
          ) : null}
        </>
      ) : null}
      {notes.length > 0 ? (
        <ul className="dp-instructions">
          {notes.map((n) => (
            <li key={n.id}>
              {n.text}
              <CiteMark numbers={[n.number]} /> <ExceptionTag badge={n.badge} />
            </li>
          ))}
        </ul>
      ) : null}
      <StatementList statements={statements} sources={chapters.sources} />
    </div>
  );
}
