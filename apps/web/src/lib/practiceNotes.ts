/**
 * PHASE D -- THE PRACTICE NOTES, ON THE READER'S SIDE.
 *
 * The API hands the reader ONE list of notes, because the notes live in
 * one table. This module is where they become the modules the reader
 * sees, and -- more importantly -- where the rules about WHEN a module
 * earns its place are decided.
 *
 * WHY THE RULES LIVE HERE, AND NOT IN THE COMPONENT
 * --------------------------------------------------
 * A component that decides what to render cannot be tested without a
 * DOM. These are pure functions over plain data, so they can be
 * tested exhaustively -- and the rules they encode are the ones the
 * blueprint cares about:
 *
 * 1. THE COMPARISON EARNS ITS PLACE. "A comparison earns its place if
 *    at least two documented examples differ on a named dimension." So
 *    the comparison needs TWO notes that share ONE dimension and BOTH
 *    say what changes. Two tabs that differ in nothing look fine and
 *    teach nothing, so they are not rendered as a comparison.
 *
 * 2. A SINGLE EXAMPLE IS A LIST, NOT A COMPARISON. With one note there
 *    is nothing to compare against, so the reader gets a plain list.
 *
 * 3. NOTHING IS NOTHING. With no notes at all, no section anchor is
 *    emitted -- the page does not carry an empty "Preparations" heading
 *    for a dish that has none.
 *
 * 4. A STUDY WITH AN EMPTY PAYLOAD RENDERS NOTHING. "Use the optional
 *    interactive study only if a reader can learn something by
 *    operating it" -- so a study whose payload has no shape its kind
 *    needs is not rendered.
 *
 * These functions are the ones the tests assert, and the components
 * are thin wrappers around them.
 */

/**
 * ONE NOTE, AS THE API DELIVERS IT.
 */
export interface PracticeNote {
  id: string;
  kind: string;
  sequence: number;
  dimension: string | null;
  label: string;
  labelLocal: string | null;
  whatChanges: string | null;
  howAchieved: string | null;
  whatIsPerceived: string | null;
  sensoryText: string | null;
  instructionText: string | null;
  questionText: string | null;
  answerText: string | null;
  country: string | null;
  region: string | null;
  contextKind: string | null;
  difference: string | null;
  studyKind: string | null;
  studyPayload: unknown;
  scopeCaption: string | null;
  altText: string | null;
  // A note's `source_id` and `locator` are NOT on this type, and that is
  // deliberate. They are the research furniture the reader never sees -- a
  // pointer into a capture and the identifier of the row behind it -- and
  // the depth route does not select them at all, so the shape of the
  // response cannot leak them by accident. A reader is shown what the note
  // says and what it does not establish (`scopeNote`), never the
  // machinery behind it.
  scopeNote: string | null;
}

/**
 * THE COMPARISON DIMENSIONS, and what a reader should be told about
 * each.
 *
 * These are not invented: they are the axes the eight reference guides
 * use. And the LABEL matters -- "Vessel" tells the reader what is
 * being compared, which is the difference between a comparison and a
 * list.
 */
export const PRACTICE_DIMENSION_LABELS: Record<string, string> = {
  regional_style: "Regional style",
  cooking_technique: "Cooking technique",
  vessel: "Vessel",
  ordering_method: "How it is ordered",
  modern_adaptation: "Modern adaptation",
  component_dish: "Component dish",
  related_use: "Related use",
};

/**
 * THE PRESENT-DAY CONTEXT KINDS, and what a reader should be told
 * about each.
 *
 * The reader must be able to tell "this is how it is done HERE" from
 * "this is how it was ADOPTED here" from "this is what ONE COOK
 * does". Those are different claims, and a page that blurs them is
 * making a claim it has not earned.
 */
export const PRACTICE_CONTEXT_LABELS: Record<string, string> = {
  local_tradition: "Local tradition",
  adoption: "Adopted here",
  documented_reception: "Documented reception",
  individual_interpretation: "One cook's reading",
};

/**
 * A GROUP OF NOTES COMPARED ALONG ONE AXIS.
 */
export interface PracticeComparison {
  /** The axis. */
  dimension: string;
  /** What the reader is told the axis is. */
  dimensionLabel: string;
  /** The notes, in order. */
  notes: PracticeNote[];
}

/**
 * THE WHOLE PRACTICE SECTION, as the reader will render it.
 */
export interface PracticeSection {
  /**
   * THE COMPARISONS, one per axis that earned its place.
   *
   * There is more than one because a dish can differ on more than one
   * axis at once -- bibimbap has a VESSEL (the dolsot) and a REGIONAL
   * STYLE (Jeonju, Jinju, Tongyeong), and both are real comparisons.
   * Showing only one would hide half of what the dish is.
   *
   * They are in the order the axes were first used by the notes, so
   * the order follows the dish rather than a hidden rule.
   */
  comparisons: PracticeComparison[];
  /**
   * The FIRST comparison -- the one the module heads with.
   *
   * Kept because a reader that renders only one comparison is a
   * reader that hides half the dish.
   */
  comparison: PracticeComparison | null;
  /**
   * The preparations that did NOT make a comparison -- a single
   * example, or notes on axes with no sibling.
   */
  plainPreparations: PracticeNote[];
  /** The sensory portrait. */
  sensory: PracticeNote | null;
  /** The "at the table" instructions, in order. */
  atTheTable: PracticeNote[];
  /** The kitchen questions, in order. */
  questions: PracticeNote[];
  /** The present-day contexts, in order. */
  contexts: PracticeNote[];
  /** The optional interactive study -- when it has a payload worth operating. */
  study: PracticeNote | null;
}

/**
 * IS THIS NOTE A COMPARISON ENTRY?
 *
 * It is one when it is a preparation, it names an axis, and it says
 * what changes. The last two are enforced by the database and by the
 * bundle reader -- but the READER does not trust the database to be
 * the only thing that writes to it, so it checks again.
 */
export function isComparablePreparation(note: PracticeNote): boolean {
  return (
    note.kind === "preparation" &&
    typeof note.dimension === "string" &&
    note.dimension.length > 0 &&
    typeof note.whatChanges === "string" &&
    note.whatChanges.trim().length > 0
  );
}

/**
 * BUILD THE COMPARISON.
 *
 * The comparison is the group of comparable preparations that share
 * ONE dimension and number at least two. If two dimensions tie with
 * two notes each, the FIRST one (by the notes' order) wins -- because
 * picking the one with more examples would be a rule the reader
 * cannot see, and a rule the reader cannot see is a rule that will
 * change under them without warning.
 *
 * Returns null when no group earns the place -- which is the honest
 * answer, and the one that keeps the page free of a comparison that
 * compares nothing.
 */
export function buildComparison(
  notes: PracticeNote[],
): PracticeComparison | null {
  return buildComparisons(notes)[0] ?? null;
}

/**
 * BUILD EVERY COMPARISON THE DISH EARNS.
 *
 * One comparison per axis that has at least two documented
 * differences. The order follows the notes, so the order follows the
 * dish.
 */
export function buildComparisons(notes: PracticeNote[]): PracticeComparison[] {
  const byDimension = new Map<string, PracticeNote[]>();
  for (const note of notes) {
    if (!isComparablePreparation(note)) continue;
    const dimension = note.dimension as string;
    const group = byDimension.get(dimension);
    if (group) group.push(note);
    else byDimension.set(dimension, [note]);
  }

  const out: PracticeComparison[] = [];
  for (const [dimension, group] of byDimension) {
    if (group.length < 2) continue;
    out.push({
      dimension,
      dimensionLabel: PRACTICE_DIMENSION_LABELS[dimension] ?? dimension,
      notes: [...group].sort((a, b) => a.sequence - b.sequence),
    });
  }
  return out;
}

/**
 * THE STUDIES -- the three kinds the reference pack names.
 *
 * Each is an OPERATION, not a decoration, and each needs a payload
 * with a shape its kind can use. A payload that does not have that
 * shape is not rendered: the study would be a button that does
 * nothing, which is worse than no study at all.
 */
const STUDY_PAYLOAD_SHAPES: Record<string, (payload: unknown) => boolean> = {
  // A before-and-after study compares TWO THINGS, so it needs both.
  before_after_preservation: (payload) => {
    if (typeof payload !== "object" || payload === null) return false;
    const p = payload as Record<string, unknown>;
    return (
      typeof p.before === "object" &&
      p.before !== null &&
      typeof p.after === "object" &&
      p.after !== null
    );
  },
  // A first-bite chooser offers OPTIONS, so it needs a list of them.
  first_bite_chooser: (payload) => {
    if (typeof payload !== "object" || payload === null) return false;
    const p = payload as Record<string, unknown>;
    return Array.isArray(p.options) && p.options.length >= 2;
  },
  // An ordering guide walks STEPS, so it needs a list of them.
  ordering_guide: (payload) => {
    if (typeof payload !== "object" || payload === null) return false;
    const p = payload as Record<string, unknown>;
    return Array.isArray(p.steps) && p.steps.length >= 2;
  },
};

/**
 * DOES THIS STUDY HAVE A PAYLOAD WORTH OPERATING?
 *
 * "Use the optional interactive study only if a reader can learn
 * something by operating it." So the test is whether the payload has
 * the shape its kind needs -- not whether the payload exists.
 */
export function isOperableStudy(note: PracticeNote): boolean {
  if (note.kind !== "study") return false;
  if (typeof note.studyKind !== "string") return false;
  const shape = STUDY_PAYLOAD_SHAPES[note.studyKind];
  if (!shape) return false;
  return shape(note.studyPayload);
}

/**
 * BUILD THE WHOLE SECTION.
 *
 * This is the function the components render from, and the function
 * the tests assert against.
 */
export function buildPracticeSection(
  notes: PracticeNote[] | undefined | null,
): PracticeSection {
  const all = Array.isArray(notes) ? notes : [];
  const byKind = (kind: string): PracticeNote[] =>
    all.filter((n) => n.kind === kind).sort((a, b) => a.sequence - b.sequence);

  const comparisons = buildComparisons(all);
  const comparison = comparisons[0] ?? null;
  const compared = new Set(
    comparisons.flatMap((c) => c.notes.map((n) => n.id)),
  );

  // The preparations that did NOT make the comparison. A single
  // example, or an axis with no sibling, is shown as a plain list --
  // not as a one-tab "comparison", which would be a tab that compares
  // nothing.
  const plainPreparations = byKind("preparation").filter(
    (n) => !compared.has(n.id),
  );

  const sensoryNotes = byKind("sensory");
  const studies = byKind("study").filter(isOperableStudy);

  return {
    comparisons,
    comparison,
    plainPreparations,
    // Only the FIRST sensory portrait is used: a dish has one taste,
    // and two portraits would be two claims about it.
    sensory: sensoryNotes[0] ?? null,
    atTheTable: byKind("at_the_table"),
    questions: byKind("question"),
    contexts: byKind("present_day"),
    // Only the FIRST operable study is used. A study is an operation,
    // and two operations on one page compete with each other.
    study: studies[0] ?? null,
  };
}

/**
 * DOES THE SECTION HAVE ANYTHING TO SHOW?
 *
 * The page uses this to decide whether to emit the section's heading
 * and anchor at all. An empty "Preparations" heading is worse than no
 * heading: it promises something the dish does not have.
 */
export function hasPracticeContent(section: PracticeSection): boolean {
  return (
    section.comparisons.length > 0 ||
    section.plainPreparations.length > 0 ||
    section.sensory !== null ||
    section.atTheTable.length > 0 ||
    section.questions.length > 0 ||
    section.contexts.length > 0 ||
    section.study !== null
  );
}

/**
 * THE QUESTIONS, as the strings DishNearby shows under "Before you order".
 *
 * "Before you order" gives the reader one or two questions that
 * separate the real thing from the version that shares its name. The
 * practice notes' questions are exactly that kind -- a question about
 * the dish's preparation, asked of a kitchen. So they are handed over
 * to DishNearby rather than rendered in a second place.
 */
export function practiceQuestionsForFindIt(section: PracticeSection): string[] {
  return section.questions
    .map((n) => n.questionText)
    .filter((t): t is string => typeof t === "string" && t.trim().length > 0);
}

/**
 * WHERE A CONTEXT IS.
 *
 * A context names a country, a region, or both. "North-east England"
 * is a region; "Japan" is a country; "Japan, Osaka" is both. The
 * reader is shown what the note actually says, rather than a
 * normalised form that might name a different place than the source
 * did.
 */
export function contextPlace(note: PracticeNote): string {
  const parts: string[] = [];
  if (note.country) parts.push(note.country);
  if (note.region) parts.push(note.region);
  return parts.join(", ");
}
