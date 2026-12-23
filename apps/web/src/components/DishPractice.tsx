/**
 * THE INTERACTIVE STUDY.
 *
 * This island used to draw every practice note: one tab set per comparison
 * axis, each under the same "How {dish} is prepared" heading, then a list,
 * a taste note, table manners and present-day contexts. Those are prose or a
 * table and need no script, so each now lives in the chapter that owns it
 * (lib/editorial/chapters.ts). What is left is the one part a reader
 * operates.
 *
 * It renders nothing when the dish has no study worth operating.
 */

import { useState } from "react";
import {
  buildPracticeSection,
  type PracticeNote,
  type PracticeSection,
} from "../lib/practiceNotes";

export interface DishPracticeProps {
  /** The notes, as the depth route delivers them. */
  notes?: PracticeNote[] | null;
  /** The dish's name, for the accessible label. */
  dishName: string;
}

export default function DishPractice({ notes, dishName }: DishPracticeProps) {
  const section = buildPracticeSection(notes);
  if (!section.study) return null;
  // THE WHOLE STUDY, OR NOTHING. A payload with nothing to operate leaves no
  // heading and no empty region behind.
  const payload = (section.study.studyPayload ?? {}) as Record<string, unknown>;
  if (!studyIsOperable(section.study.studyKind, payload)) return null;
  return (
    <section
      className="field-guide-practice"
      aria-label={`${dishName}: ${section.study.label}`}
    >
      <PracticeStudy section={section} />
    </section>
  );
}

/**
 * THE OPTIONAL INTERACTIVE STUDY.
 *
 * Three kinds, each an OPERATION:
 *
 *   - `before_after_preservation` compares the before and the after;
 *   - `first_bite_chooser` lets the reader pick a first bite;
 *   - `ordering_guide` walks the ordering steps.
 *
 * The component refuses to render a study whose payload does not have
 * the shape its kind needs -- that check lives in `lib/practiceNotes`,
 * and it has already run by the time the section reaches here. What
 * that check cannot answer is whether the payload carries anything to
 * OPERATE, so `studyIsOperable` asks that here.
 */
function PracticeStudy({ section }: { section: PracticeSection }) {
  const study = section.study;
  if (!study) return null;
  const payload = (study.studyPayload ?? {}) as Record<string, unknown>;

  return (
    <div className="field-guide-practice__study">
      <h3 className="field-guide-practice__heading">{study.label}</h3>
      {study.sensoryText ? <p>{study.sensoryText}</p> : null}

      {study.studyKind === "before_after_preservation" ? (
        <BeforeAfterStudy payload={payload} />
      ) : null}
      {study.studyKind === "first_bite_chooser" ? (
        <FirstBiteChooser payload={payload} />
      ) : null}
      {study.studyKind === "ordering_guide" ? (
        <OrderingGuide payload={payload} />
      ) : null}

      {study.scopeNote ? (
        <p className="field-guide-practice__scope">{study.scopeNote}</p>
      ) : null}
    </div>
  );
}

/** A string with something in it. Whitespace is not something. */
function hasWords(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * AN ENTRY A READER CAN USE: a named thing, or a described one.
 *
 * A study's options and steps are objects with a `label` and a `text`.
 * An entry that has neither names nothing and describes nothing, so
 * whatever the reader does with it, nothing comes back.
 */
function isUsableEntry(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return hasWords(entry.label) || hasWords(entry.text);
}

/**
 * DOES THIS STUDY CARRY ANYTHING TO OPERATE?
 *
 * `lib/practiceNotes` answers the SHAPE question -- both halves are
 * objects, two options, two steps -- and it answers it about
 * containers, which is what it can see. `{ before: [], after: [] }`
 * and `{ steps: [{}, {}] }` are the right containers and hold nothing
 * at all, so they pass it and would draw a study with two empty sides
 * or a list of steps that say nothing.
 *
 * That is the case `practiceNotes` calls worse than no study at all:
 * "the study would be a button that does nothing". So the rule is
 * applied one level down, here: the study is drawn only when every
 * entry it offers is one the reader can use.
 */
function studyIsOperable(
  studyKind: string | null,
  payload: Record<string, unknown>,
): boolean {
  if (studyKind === "before_after_preservation") {
    return isUsableEntry(payload.before) && isUsableEntry(payload.after);
  }
  if (studyKind === "first_bite_chooser") {
    const options = payload.options;
    return (
      Array.isArray(options) &&
      options.length >= 2 &&
      options.every(isUsableEntry)
    );
  }
  if (studyKind === "ordering_guide") {
    const steps = payload.steps;
    return (
      Array.isArray(steps) && steps.length >= 2 && steps.every(isUsableEntry)
    );
  }
  // An unknown kind is not drawn: the reader cannot operate it.
  return false;
}

/** The before-and-after comparison. */
function BeforeAfterStudy({ payload }: { payload: Record<string, unknown> }) {
  const before = payload.before as Record<string, unknown> | undefined;
  const after = payload.after as Record<string, unknown> | undefined;
  if (!before || !after) return null;
  return (
    <div className="field-guide-study__pair">
      <div className="field-guide-study__side">
        <h4 className="field-guide-study__side-heading">
          {String(before.label ?? "Before")}
        </h4>
        {/* A side that only NAMES itself gets no empty paragraph. */}
        {hasWords(before.text) ? <p>{before.text}</p> : null}
      </div>
      <div className="field-guide-study__side">
        <h4 className="field-guide-study__side-heading">
          {String(after.label ?? "After")}
        </h4>
        {hasWords(after.text) ? <p>{after.text}</p> : null}
      </div>
    </div>
  );
}

/** The first-bite chooser. */
function FirstBiteChooser({ payload }: { payload: Record<string, unknown> }) {
  // THE HOOK COMES FIRST, ALWAYS.
  //
  // This used to return early -- before the useState -- when the
  // payload had no options. That is a rules-of-hooks violation: the
  // number of hooks must be the same on every render, so a study
  // whose options appeared or disappeared between renders mismatched
  // its state.
  //
  // So the hook is unconditional and the RENDER decides whether there
  // is anything to show.
  const [chosen, setChosen] = useState<number | null>(null);
  const options = payload.options as unknown[] | undefined;
  if (!Array.isArray(options) || options.length < 2) return null;

  return (
    <div className="field-guide-study__chooser">
      <p className="field-guide-study__prompt">
        {String(payload.prompt ?? "Which would you start with?")}
      </p>
      <ul className="field-guide-study__options">
        {options.map((option, i) => {
          const o = (option ?? {}) as Record<string, unknown>;
          const isChosen = chosen === i;
          return (
            <li key={i} className="field-guide-study__option">
              <button
                type="button"
                className="field-guide-study__option-button"
                aria-pressed={isChosen}
                onClick={() => setChosen(isChosen ? null : i)}
              >
                {String(o.label ?? `Option ${i + 1}`)}
              </button>
              {isChosen && o.text ? (
                <p className="field-guide-study__answer">{String(o.text)}</p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The ordering guide. */
function OrderingGuide({ payload }: { payload: Record<string, unknown> }) {
  const steps = payload.steps as unknown[] | undefined;
  if (!Array.isArray(steps) || steps.length < 2) return null;
  return (
    <ol className="field-guide-study__steps">
      {steps.map((step, i) => {
        const s = (step ?? {}) as Record<string, unknown>;
        return (
          <li key={i} className="field-guide-study__step">
            <span className="field-guide-study__step-label">
              {String(s.label ?? `Step ${i + 1}`)}
            </span>
            {s.text ? (
              <span className="field-guide-study__step-text">
                {String(s.text)}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
