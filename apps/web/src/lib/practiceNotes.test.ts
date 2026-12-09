import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildComparison,
  buildPracticeSection,
  contextPlace,
  hasPracticeContent,
  isComparablePreparation,
  isOperableStudy,
  type PracticeNote,
  practiceQuestionsForFindIt,
} from "./practiceNotes.ts";

/**
 * PHASE D -- THE READER'S RULES.
 *
 * These are the rules the blueprint cares about, and they are the ones
 * that decide whether a module appears on the page at all. So they are
 * asserted here rather than only observed in a screenshot.
 */

function note(over: Partial<PracticeNote> = {}): PracticeNote {
  return {
    id: over.id ?? "n-1",
    kind: over.kind ?? "preparation",
    sequence: over.sequence ?? 1,
    dimension: over.dimension ?? null,
    label: over.label ?? "A note",
    labelLocal: over.labelLocal ?? null,
    whatChanges: over.whatChanges ?? null,
    howAchieved: over.howAchieved ?? null,
    whatIsPerceived: over.whatIsPerceived ?? null,
    sensoryText: over.sensoryText ?? null,
    instructionText: over.instructionText ?? null,
    questionText: over.questionText ?? null,
    answerText: over.answerText ?? null,
    country: over.country ?? null,
    region: over.region ?? null,
    contextKind: over.contextKind ?? null,
    difference: over.difference ?? null,
    studyKind: over.studyKind ?? null,
    studyPayload: over.studyPayload ?? {},
    scopeCaption: over.scopeCaption ?? null,
    altText: over.altText ?? null,
    sourceId: over.sourceId ?? null,
    locator: over.locator ?? null,
    scopeNote: over.scopeNote ?? null,
  };
}

const DOLDOT = note({
  id: "p-dolsot",
  dimension: "vessel",
  sequence: 1,
  label: "Dolsot bibimbap",
  whatChanges: "The rice is served in a heated stone bowl.",
});

const JEONJU = note({
  id: "p-jeonju",
  dimension: "regional_style",
  sequence: 2,
  label: "Jeonju bibimbap",
  whatChanges: "The seasoning is gochujang and the beef is rare.",
});

const JINJU = note({
  id: "p-jinju",
  dimension: "regional_style",
  sequence: 3,
  label: "Jinju bibimbap",
  whatChanges: "The seaweed salad is salted more heavily.",
});

describe("the practice notes -- the comparison", () => {
  it("TWO notes on ONE axis make a comparison", () => {
    const comparison = buildComparison([JEONJU, JINJU]);
    assert.ok(comparison);
    assert.equal(comparison.dimension, "regional_style");
    assert.equal(comparison.dimensionLabel, "Regional style");
    assert.equal(comparison.notes.length, 2);
  });

  it("ONE note alone makes NO comparison -- there is nothing to compare against", () => {
    assert.equal(buildComparison([DOLDOT]), null);
  });

  it("notes on DIFFERENT axes make NO comparison -- like with like", () => {
    assert.equal(buildComparison([DOLDOT, JEONJU]), null);
  });

  it("a preparation that says NOTHING CHANGES does not count", () => {
    const silent = note({
      id: "p-silent",
      dimension: "regional_style",
      label: "Silent",
      whatChanges: null,
    });
    assert.equal(buildComparison([JEONJU, silent]), null);
    assert.equal(isComparablePreparation(silent), false);
  });

  it("a preparation with NO axis does not count", () => {
    const axisless = note({
      id: "p-axisless",
      dimension: null,
      label: "Axisless",
      whatChanges: "Something changes.",
    });
    assert.equal(isComparablePreparation(axisless), false);
    assert.equal(buildComparison([axisless, JEONJU]), null);
  });

  it("the comparison's notes are in SEQUENCE order", () => {
    const comparison = buildComparison([JINJU, JEONJU]);
    assert.ok(comparison);
    assert.deepEqual(
      comparison.notes.map((n) => n.label),
      ["Jeonju bibimbap", "Jinju bibimbap"],
    );
  });

  it("the FIRST group with two wins, so the rule is one a reader can SEE", () => {
    // Two axes, each with two notes.
    const comparison = buildComparison([DOLDOT, JEONJU, JINJU]);
    assert.ok(comparison);
    // `regional_style` comes second in the list, but the first group
    // WITH two is the one that wins -- and the rule is fixed, not
    // dependent on how many notes a group happens to have.
    assert.equal(comparison.dimension, "regional_style");
  });
});

describe("the practice notes -- the section", () => {
  it("an EMPTY list produces an empty section", () => {
    const section = buildPracticeSection([]);
    assert.equal(section.comparison, null);
    assert.equal(section.sensory, null);
    assert.equal(section.study, null);
    assert.equal(hasPracticeContent(section), false);
  });

  it("a MISSING list is treated as an empty one -- the route may not have it", () => {
    const section = buildPracticeSection(undefined);
    assert.equal(hasPracticeContent(section), false);
  });

  it("the comparison's notes do NOT also appear in the plain list", () => {
    const section = buildPracticeSection([DOLDOT, JEONJU, JINJU]);
    assert.ok(section.comparison);
    const comparedIds = section.comparison.notes.map((n) => n.id);
    for (const plain of section.plainPreparations) {
      assert.ok(
        !comparedIds.includes(plain.id),
        `${plain.label} is in both the comparison and the plain list`,
      );
    }
  });

  it("a SINGLE example is a PLAIN LIST, not a one-tab comparison", () => {
    const section = buildPracticeSection([DOLDOT]);
    assert.equal(section.comparison, null);
    assert.equal(section.plainPreparations.length, 1);
    assert.equal(section.plainPreparations[0]?.label, "Dolsot bibimbap");
  });

  it("the sensory portrait is the FIRST one -- a dish has one taste", () => {
    const section = buildPracticeSection([
      note({ id: "s-1", kind: "sensory", sequence: 1, sensoryText: "Hot." }),
      note({ id: "s-2", kind: "sensory", sequence: 2, sensoryText: "Cold." }),
    ]);
    assert.equal(section.sensory?.id, "s-1");
  });

  it("the questions, the instructions and the contexts keep their order", () => {
    const section = buildPracticeSection([
      note({
        id: "q-2",
        kind: "question",
        sequence: 2,
        questionText: "Second",
      }),
      note({ id: "q-1", kind: "question", sequence: 1, questionText: "First" }),
      note({
        id: "t-1",
        kind: "at_the_table",
        sequence: 1,
        instructionText: "Mix",
      }),
      note({
        id: "c-1",
        kind: "present_day",
        sequence: 1,
        contextKind: "adoption",
        country: "Japan",
      }),
    ]);
    assert.deepEqual(
      section.questions.map((q) => q.questionText),
      ["First", "Second"],
    );
    assert.equal(section.atTheTable.length, 1);
    assert.equal(section.contexts.length, 1);
  });
});

describe("the practice notes -- the optional study", () => {
  it("a study with an EMPTY payload renders NOTHING", () => {
    const section = buildPracticeSection([
      note({
        id: "st-1",
        kind: "study",
        studyKind: "first_bite_chooser",
        studyPayload: {},
      }),
    ]);
    assert.equal(section.study, null);
    assert.equal(hasPracticeContent(section), false);
  });

  it("a study with NO KIND renders NOTHING", () => {
    const section = buildPracticeSection([
      note({
        id: "st-1",
        kind: "study",
        studyKind: null,
        studyPayload: { options: [1, 2] },
      }),
    ]);
    assert.equal(section.study, null);
  });

  it("a study with an UNKNOWN kind renders NOTHING -- the reader cannot draw it", () => {
    const section = buildPracticeSection([
      note({
        id: "st-1",
        kind: "study",
        studyKind: "invention",
        studyPayload: { options: [1, 2] },
      }),
    ]);
    assert.equal(section.study, null);
  });

  it("a first-bite chooser needs at least TWO options", () => {
    const one = note({
      id: "st-1",
      kind: "study",
      studyKind: "first_bite_chooser",
      studyPayload: { options: ["only one"] },
    });
    assert.equal(isOperableStudy(one), false);

    const two = note({
      id: "st-2",
      kind: "study",
      studyKind: "first_bite_chooser",
      studyPayload: { options: ["a", "b"] },
    });
    assert.equal(isOperableStudy(two), true);
  });

  it("a before-and-after study needs BOTH halves", () => {
    const half = note({
      id: "st-1",
      kind: "study",
      studyKind: "before_after_preservation",
      studyPayload: { before: { label: "Fresh" } },
    });
    assert.equal(isOperableStudy(half), false);

    const both = note({
      id: "st-2",
      kind: "study",
      studyKind: "before_after_preservation",
      studyPayload: {
        before: { label: "Fresh" },
        after: { label: "Centured" },
      },
    });
    assert.equal(isOperableStudy(both), true);
  });

  it("an ordering guide needs at least TWO steps", () => {
    const one = note({
      id: "st-1",
      kind: "study",
      studyKind: "ordering_guide",
      studyPayload: { steps: ["Choose"] },
    });
    assert.equal(isOperableStudy(one), false);

    const two = note({
      id: "st-2",
      kind: "study",
      studyKind: "ordering_guide",
      studyPayload: { steps: ["Choose", "Pay"] },
    });
    assert.equal(isOperableStudy(two), true);
  });

  it("only the FIRST operable study is used -- two operations compete", () => {
    const section = buildPracticeSection([
      note({
        id: "st-1",
        kind: "study",
        sequence: 1,
        studyKind: "first_bite_chooser",
        studyPayload: { options: ["a", "b"] },
      }),
      note({
        id: "st-2",
        kind: "study",
        sequence: 2,
        studyKind: "ordering_guide",
        studyPayload: { steps: ["a", "b"] },
      }),
    ]);
    assert.equal(section.study?.id, "st-1");
  });
});

describe("the practice notes -- the questions DishNearby shows", () => {
  it("the questions are handed over as STRINGS", () => {
    const section = buildPracticeSection([
      note({ id: "q-1", kind: "question", questionText: "Is the oil sesame?" }),
      note({ id: "q-2", kind: "question", questionText: "  " }),
    ]);
    assert.deepEqual(practiceQuestionsForFindIt(section), [
      "Is the oil sesame?",
    ]);
  });

  it("no questions means no strings -- DishNearby omits them", () => {
    const section = buildPracticeSection([]);
    assert.deepEqual(practiceQuestionsForFindIt(section), []);
  });
});

describe("the practice notes -- the present-day contexts", () => {
  it("the place is shown as the note actually says it", () => {
    assert.equal(
      contextPlace(note({ country: "Japan", region: "Osaka" })),
      "Japan, Osaka",
    );
    assert.equal(contextPlace(note({ country: "Japan" })), "Japan");
    assert.equal(
      contextPlace(note({ region: "North-east England" })),
      "North-east England",
    );
  });
});

// ── §9.5: A DISH CAN DIFFER ON MORE THAN ONE AXIS ────────────────────
//
// "Express regional styles, cooking techniques, vessels/serving
// methods, ordering methods, modern adaptations, component dishes,
// and related uses DISTINCTLY."
//
// Bibimbap really does differ on two axes at once -- the VESSEL (the
// dolsot) and the REGIONAL STYLE (Jeonju, Jinju, Tongyeong) -- and
// showing only one would hide half of what the dish is.
it("a dish that differs on two axes gets TWO comparisons", () => {
  const notes = [
    note({
      kind: "preparation",
      whatChanges: "Something changes",
      id: "a",
      dimension: "vessel",
      sequence: 1,
      label: "Dolsot",
    }),
    note({
      kind: "preparation",
      whatChanges: "Something changes",
      id: "a2",
      dimension: "vessel",
      sequence: 2,
      label: "Brass bowl",
    }),
    note({
      kind: "preparation",
      whatChanges: "Something changes",
      id: "b",
      dimension: "regional_style",
      sequence: 1,
      label: "Jeonju",
    }),
    note({
      kind: "preparation",
      whatChanges: "Something changes",
      id: "c",
      dimension: "regional_style",
      sequence: 2,
      label: "Jinju",
    }),
  ];
  const section = buildPracticeSection(notes);
  assert.equal(section.comparisons.length, 2);
  assert.deepEqual(
    section.comparisons.map((c) => c.dimension),
    ["vessel", "regional_style"],
  );
  // The FIRST comparison is still the one the module heads with.
  assert.equal(section.comparison?.dimension, "vessel");
});

it("the order of the comparisons follows the notes, not a hidden rule", () => {
  const notes = [
    note({
      kind: "preparation",
      whatChanges: "Something changes",
      id: "a",
      dimension: "regional_style",
      sequence: 1,
    }),
    note({
      kind: "preparation",
      whatChanges: "Something changes",
      id: "b",
      dimension: "regional_style",
      sequence: 2,
    }),
    note({
      kind: "preparation",
      whatChanges: "Something changes",
      id: "c",
      dimension: "vessel",
      sequence: 1,
    }),
    note({
      kind: "preparation",
      whatChanges: "Something changes",
      id: "d",
      dimension: "vessel",
      sequence: 2,
    }),
  ];
  const section = buildPracticeSection(notes);
  assert.deepEqual(
    section.comparisons.map((c) => c.dimension),
    ["regional_style", "vessel"],
  );
});

it("a note on an axis with NO sibling is a plain preparation, not a comparison", () => {
  const notes = [
    note({
      kind: "preparation",
      whatChanges: "Something changes",
      id: "a",
      dimension: "regional_style",
      sequence: 1,
    }),
    note({
      kind: "preparation",
      whatChanges: "Something changes",
      id: "b",
      dimension: "regional_style",
      sequence: 2,
    }),
    note({
      kind: "preparation",
      whatChanges: "Something changes",
      id: "c",
      dimension: "vessel",
      sequence: 1,
      label: "A lone vessel",
    }),
  ];
  const section = buildPracticeSection(notes);
  assert.equal(section.comparisons.length, 1);
  assert.deepEqual(
    section.plainPreparations.map((n) => n.id),
    ["c"],
  );
});

it("a preparation WITHOUT what_changes is not comparable", () => {
  const notes = [
    note({
      kind: "preparation",
      whatChanges: "Something changes",
      id: "a",
      dimension: "vessel",
      sequence: 1,
    }),
    note({
      kind: "preparation",
      id: "b",
      dimension: "vessel",
      sequence: 2,
      whatChanges: null,
    }),
  ];
  const section = buildPracticeSection(notes);
  assert.equal(section.comparisons.length, 0);
  // It is not a comparison -- but it is still a preparation, so it is
  // still shown as a plain list.
  assert.equal(section.plainPreparations.length, 2);
});
