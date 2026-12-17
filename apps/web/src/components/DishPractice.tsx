/**
 * PHASE D -- THE PRACTICE MODULES.
 *
 * "What is this dish prepared like, and how is it eaten?"
 *
 * These are the modules the reference pack asks for, and they are
 * rendered from ONE list of notes -- because the notes live in one
 * table. The rules about WHAT to render live in `lib/practiceNotes`,
 * where they can be tested without a DOM; this file is the thin
 * layer that draws them.
 *
 * THE MODULES
 * ------------
 *   - the COMPARISON: the dish's named forms, on one axis
 *   - the plain LIST: the preparations that did not make a comparison
 *   - the SENSORY PORTRAIT and the "AT THE TABLE" instructions
 *   - the CONVERSATION QUESTIONS (handed to DishNearby, "Before you order")
 *   - the PRESENT-DAY CONTEXTS
 *   - the optional INTERACTIVE STUDY
 *
 * WHY THE COMPARISON IS A REAL TABLIST
 * -------------------------------------
 * A row of buttons that swaps a panel is not a tablist, and a screen
 * reader will not tell the reader which of the forms they are
 * looking at. So this is `role="tablist"` with `role="tab"` and
 * `role="tabpanel"`, `aria-selected` on the chosen tab, and
 * `aria-controls`/`aria-labelledby` tying the two together.
 *
 * The ARROW KEYS move between the tabs, because the WAI-ARIA tabs
 * pattern says they should and because a keyboard reader expects it:
 * with four forms of the dish, tabbing through four buttons to reach
 * one that changes what is on screen is a trap.
 *
 * THE SELECTED TAB IS ANNOUNCED, POLITELY
 * ---------------------------------------
 * Changing a tab changes what is on screen without moving the
 * reader's focus anywhere. A screen-reader user who presses an arrow
 * key must be told what is now shown, or the change is silent. So
 * there is a polite live region that names the newly selected form.
 *
 * WHY THERE IS NO JAVASCRIPT FALLBACK FOR THE TABS
 * -------------------------------------------------
 * The tab PANEL is rendered server-side for every form; the island
 * only decides which one is visible. Without JavaScript the reader
 * sees the first form's panel and the full list of forms beneath it,
 * so the content is readable. The content is never JavaScript-only.
 */

import { useId, useRef, useState } from "react";
import {
  buildPracticeSection,
  contextPlace,
  hasPracticeContent,
  PRACTICE_CONTEXT_LABELS,
  type PracticeComparison,
  type PracticeNote,
  type PracticeSection,
} from "../lib/practiceNotes";

export interface DishPracticeProps {
  /** The notes, as the depth route delivers them. */
  notes?: PracticeNote[] | null;
  /** The dish's name, for the accessible labels. */
  dishName: string;
}

/**
 * THE WHOLE PRACTICE BLOCK.
 *
 * It renders NOTHING at all when the dish has no practice notes -- not
 * an empty heading, not an empty list. An empty "Preparations" section
 * promises something the dish does not have.
 */
export default function DishPractice({ notes, dishName }: DishPracticeProps) {
  const section = buildPracticeSection(notes);
  if (!hasPracticeContent(section)) return null;

  return (
    <section
      className="field-guide-practice"
      aria-label={`How ${dishName} is prepared and eaten`}
    >
      {section.comparisons.map((comparison, i) => (
        <PracticeComparisonTabs
          key={comparison.dimension}
          comparison={comparison}
          dishName={dishName}
          headingLevel={i === 0 ? "h3" : "h3"}
        />
      ))}
      <PlainPreparations section={section} />
      <AtTheTable section={section} />
      <PresentDayContexts section={section} />
      <PracticeStudy section={section} />
    </section>
  );
}

/**
 * THE COMPARISON.
 *
 * The tabs are the dish's named forms along ONE axis. The axis is
 * named above them, because "Dolsot bibimbap | Jeonju bibimbap" tells
 * the reader less than "Vessel: Dolsot | Regional style: Jeonju" --
 * and because a reader must be able to see WHAT is being compared.
 */
function PracticeComparisonTabs({
  comparison,
  dishName,
}: {
  comparison: PracticeComparison;
  dishName: string;
  headingLevel?: "h3" | "h4";
}) {
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const headingId = useId();

  const notes = comparison.notes;
  const active = notes[selected] ?? notes[0];
  if (!active) return null;

  /** Move to the next or previous tab, wrapping round. */
  const move = (delta: number) => {
    const next = (selected + delta + notes.length) % notes.length;
    setSelected(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="field-guide-practice__comparison">
      <h3 className="field-guide-practice__heading" id={headingId}>
        How {dishName} is prepared
      </h3>
      <p className="field-guide-practice__axis">
        Compared by <strong>{comparison.dimensionLabel.toLowerCase()}</strong>.
      </p>

      <div
        className="field-guide-practice__tabs"
        role="tablist"
        aria-label={`${comparison.dimensionLabel} of ${dishName}`}
      >
        {notes.map((n, i) => (
          <button
            key={n.id}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${headingId}-tab-${i}`}
            aria-selected={i === selected}
            aria-controls={`${headingId}-panel-${i}`}
            tabIndex={i === selected ? 0 : -1}
            className="field-guide-practice__tab"
            onClick={() => setSelected(i)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") {
                e.preventDefault();
                move(1);
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                move(-1);
              } else if (e.key === "Home") {
                e.preventDefault();
                setSelected(0);
                tabRefs.current[0]?.focus();
              } else if (e.key === "End") {
                e.preventDefault();
                setSelected(notes.length - 1);
                tabRefs.current[notes.length - 1]?.focus();
              }
            }}
          >
            {n.label}
            {n.labelLocal ? (
              <span className="field-guide-practice__tab-local">
                {n.labelLocal}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {/*
        THE POLITE ANNOUNCEMENT.

        Changing a tab changes what is on screen without moving the
        focus. A screen-reader user who pressed an arrow key must be
        told what is now shown -- `aria-live="polite"` so it does not
        interrupt, and `role="status"` so it is a status message.
      */}
      <p
        className="field-guide-practice__announce"
        role="status"
        aria-live="polite"
      >
        {active.label}
        {comparison.dimensionLabel
          ? ` — ${comparison.dimensionLabel.toLowerCase()}`
          : ""}
      </p>

      {/*
        EVERY PANEL IS RENDERED. The island only decides which one is
        VISIBLE. So the content is in the document for a reader
        without JavaScript, and for a search engine, and for a reader
        who copies the page.

        THE WRAPPER IS NOT A PANEL. An earlier version made the
        wrapper `role="tabpanel"` and gave it the SAME id as the
        panel inside it -- so the document held two elements with the
        same id, three tabpanels where there should have been two, and
        a wrapper that was always visible next to the visible panel.
        The gate caught it: "exactly ONE panel is visible" reported
        two. The wrapper is now a plain div, and each panel owns its
        own id.
      */}
      <div className="field-guide-practice__panels">
        {notes.map((n, i) => (
          <div
            key={n.id}
            id={`${headingId}-panel-${i}`}
            role="tabpanel"
            aria-labelledby={`${headingId}-tab-${i}`}
            hidden={i !== selected}
            // THE PANEL IS FOCUSABLE, AND THE SPEC SAYS SO.
            //
            // Biome's `noNoninteractiveTabindex` says a non-interactive
            // element should not be in the tab sequence. This one is,
            // and the WAI-ARIA Authoring Practices say to put it
            // there:
            //
            //   "When the tabpanel does not contain any focusable
            //    elements or the first element with content is not
            //    focusable, the tabpanel should set tabindex="0" to
            //    include it in the tab sequence of the page."
            //
            // (https://www.w3.org/WAI/ARIA/apg/patterns/tabs/)
            //
            // The condition holds: a panel holds a heading and
            // paragraphs -- no links, no buttons, nothing focusable.
            // Without tabIndex="0" the keyboard user tabs straight
            // past the panel and never reaches the comparison they
            // just chose from the tab list.
            //
            // So the attribute stays and the rule is silenced HERE,
            // for THIS element, with the reason written down.
            // biome-ignore lint/a11y/noNoninteractiveTabindex: the ARIA tabs pattern requires tabindex="0" on a panel with no focusable content
            tabIndex={0}
            className="field-guide-practice__panel"
          >
            <ComparisonBody note={n} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * WHAT A COMPARISON ENTRY SHOWS.
 *
 * The seven things the blueprint asks for: the relationship type, the
 * local name, what changes, how the cook achieves it, what the diner
 * perceives, the citations, and an optional image with its own scope.
 */
function ComparisonBody({ note }: { note: PracticeNote }) {
  return (
    <>
      <h4 className="field-guide-practice__name">
        {note.label}
        {note.labelLocal ? (
          <span className="field-guide-practice__local">{note.labelLocal}</span>
        ) : null}
      </h4>
      {note.whatChanges ? (
        <p className="field-guide-practice__changes">
          <span className="field-guide-practice__label">What changes</span>
          {note.whatChanges}
        </p>
      ) : null}
      {note.howAchieved ? (
        <p className="field-guide-practice__how">
          <span className="field-guide-practice__label">How it is done</span>
          {note.howAchieved}
        </p>
      ) : null}
      {note.whatIsPerceived ? (
        <p className="field-guide-practice__perceived">
          <span className="field-guide-practice__label">What you notice</span>
          {note.whatIsPerceived}
        </p>
      ) : null}
      {note.scopeNote ? (
        <p className="field-guide-practice__scope">{note.scopeNote}</p>
      ) : null}
    </>
  );
}

/**
 * THE PREPARATIONS THAT DID NOT MAKE A COMPARISON.
 *
 * A single example, or an axis with no sibling, is a LIST -- not a
 * one-tab "comparison", which would be a tab that compares nothing.
 */
function PlainPreparations({ section }: { section: PracticeSection }) {
  if (section.plainPreparations.length === 0) return null;
  return (
    <div className="field-guide-practice__plain">
      <h3 className="field-guide-practice__heading">Another way to make it</h3>
      <ul className="field-guide-practice__plain-list">
        {section.plainPreparations.map((n) => (
          <li key={n.id} className="field-guide-practice__plain-item">
            <h4 className="field-guide-practice__name">{n.label}</h4>
            {n.whatChanges ? <p>{n.whatChanges}</p> : null}
            {n.howAchieved ? <p>{n.howAchieved}</p> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * THE SENSORY PORTRAIT AND THE "AT THE TABLE" INSTRUCTIONS.
 *
 * The instructions are the practical ones -- mix this, dip that, tear
 * the bread, season gradually -- because the reader is about to eat
 * the dish and wants to know what to do with it.
 *
 * A NOTE WITH NO TEXT IS NOT A PORTRAIT AND NOT AN INSTRUCTION.
 *
 * Every text column on `dish_practice_notes` is nullable, so a sensory
 * note with no `sensory_text` and an instruction with no
 * `instruction_text` are both rows the database accepts. Rendering
 * them as they are draws a heading that promises a taste over an empty
 * paragraph, and an empty list item under "At the table" -- which is
 * the same empty promise the section itself refuses to make.
 */
function AtTheTable({ section }: { section: PracticeSection }) {
  const sensory =
    section.sensory && hasWords(section.sensory.sensoryText)
      ? section.sensory
      : null;
  const instructions = section.atTheTable.filter((n) =>
    hasWords(n.instructionText),
  );
  if (!sensory && instructions.length === 0) return null;

  return (
    <div className="field-guide-practice__table">
      {sensory ? (
        <>
          <h3 className="field-guide-practice__heading">What it tastes like</h3>
          <p className="field-guide-practice__sensory">{sensory.sensoryText}</p>
        </>
      ) : null}
      {instructions.length > 0 ? (
        <>
          <h3 className="field-guide-practice__heading">At the table</h3>
          <ol className="field-guide-practice__instructions">
            {instructions.map((n) => (
              <li key={n.id} className="field-guide-practice__instruction">
                {n.instructionText}
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </div>
  );
}

/**
 * THE PRESENT-DAY CONTEXTS.
 *
 * The reader must be able to tell "this is how it is done here" from
 * "this is how it was adopted here" from "this is what one cook
 * does". So the kind is shown, not implied.
 */
function PresentDayContexts({ section }: { section: PracticeSection }) {
  if (section.contexts.length === 0) return null;
  return (
    <div className="field-guide-practice__contexts">
      <h3 className="field-guide-practice__heading">Where it sits today</h3>
      <ul className="field-guide-practice__context-list">
        {section.contexts.map((n) => (
          <li key={n.id} className="field-guide-practice__context">
            <h4 className="field-guide-practice__name">{n.label}</h4>
            <p className="field-guide-practice__context-meta">
              {n.contextKind ? (
                <span className="field-guide-practice__context-kind">
                  {PRACTICE_CONTEXT_LABELS[n.contextKind] ?? n.contextKind}
                </span>
              ) : null}
              {contextPlace(n) ? (
                <span className="field-guide-practice__context-place">
                  {contextPlace(n)}
                </span>
              ) : null}
            </p>
            {n.difference ? <p>{n.difference}</p> : null}
            {n.scopeNote ? (
              <p className="field-guide-practice__scope">{n.scopeNote}</p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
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

  // THE WHOLE STUDY, OR NOTHING.
  //
  // The heading, the portrait line and the scope note belong to the
  // study: dropping only the operation would leave a heading over an
  // empty block, which promises something the note does not have.
  if (!studyIsOperable(study.studyKind, payload)) return null;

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
