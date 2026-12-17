/**
 * PHASE D -- WHAT THE PRACTICE MODULES DRAW.
 *
 * `lib/practiceNotes` decides WHICH modules a dish earns; this file
 * pins what `DishPractice` actually puts on the page for the shapes
 * the 21 Field Guide dishes really carry -- a preparation alone on its
 * axis, several sensory portraits, the three study kinds, and notes
 * whose optional fields are empty.
 *
 * It renders with `renderToString`, the same way the Astro build
 * renders the island server-side, so the assertions are about the HTML
 * a reader receives. The TSX is loaded through Vite, exactly as
 * `AssociationIslands.test.ts` does it: Node's own type stripping does
 * not read `.tsx`.
 */

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import type { PracticeNote } from "../lib/practiceNotes.ts";

type DishPracticeComponent = (props: {
  notes?: PracticeNote[] | null;
  dishName: string;
}) => unknown;

let DishPractice: DishPracticeComponent;
let vite: {
  close: () => Promise<void>;
  ssrLoadModule: (id: string) => Promise<unknown>;
};

before(async () => {
  const astroRequire = createRequire(import.meta.resolve("astro"));
  const { createServer } = await import(
    pathToFileURL(astroRequire.resolve("vite")).href
  );
  vite = await createServer({
    configFile: false,
    oxc: { jsx: { runtime: "automatic" } },
    server: { middlewareMode: true, ws: false },
  });
  const mod = (await vite.ssrLoadModule(
    "/src/components/DishPractice.tsx",
  )) as { default: DishPracticeComponent };
  DishPractice = mod.default;
});

after(async () => {
  await vite.close();
});

/** A note, with every field the depth route delivers. */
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

function render(notes: PracticeNote[]): string {
  return renderToString(
    createElement(DishPractice as never, { notes, dishName: "Bibimbap" }),
  );
}

describe("the practice modules -- a preparation alone on its axis", () => {
  it("renders as a PLAIN LIST, not a tab that compares nothing", () => {
    const html = render([
      note({
        id: "p-1",
        dimension: "vessel",
        label: "The stone pot",
        whatChanges: "The rice is served in a heated stone bowl.",
      }),
    ]);

    // No tablist: one tab is a control that compares nothing.
    assert.doesNotMatch(html, /role="tablist"/);
    assert.doesNotMatch(html, /role="tab"/);
    // And the note is still shown, as a list entry.
    assert.match(html, /field-guide-practice__plain-list/);
    assert.match(html, /The stone pot/);
    assert.match(html, /The rice is served in a heated stone bowl\./);
  });
});

describe("the practice modules -- several notes of one kind", () => {
  it("renders only the FIRST sensory portrait", () => {
    const html = render([
      note({
        id: "s-1",
        kind: "sensory",
        sequence: 1,
        label: "First portrait",
        sensoryText: "The first portrait.",
      }),
      note({
        id: "s-2",
        kind: "sensory",
        sequence: 2,
        label: "Second portrait",
        sensoryText: "The second portrait.",
      }),
    ]);

    assert.match(html, /The first portrait\./);
    // A second portrait would be a second claim about what the dish
    // tastes like, and the page makes one.
    assert.doesNotMatch(html, /The second portrait\./);
  });

  it("renders only the FIRST operable study", () => {
    const html = render([
      note({
        id: "st-1",
        kind: "study",
        sequence: 1,
        label: "The first study",
        studyKind: "ordering_guide",
        studyPayload: {
          steps: [{ label: "Choose" }, { label: "Stir" }],
        },
      }),
      note({
        id: "st-2",
        kind: "study",
        sequence: 2,
        label: "The second study",
        studyKind: "first_bite_chooser",
        studyPayload: { options: [{ label: "A" }, { label: "B" }] },
      }),
    ]);

    assert.match(html, /The first study/);
    // Two operations on one page compete with each other.
    assert.doesNotMatch(html, /The second study/);
  });
});

describe("the practice modules -- the three study kinds", () => {
  it("an ordering guide renders its steps", () => {
    const html = render([
      note({
        kind: "study",
        label: "How to order",
        studyKind: "ordering_guide",
        studyPayload: {
          steps: [
            { label: "Choose the pot", text: "Pick the stone pot." },
            { label: "Stir it through", text: "Fold the egg in." },
          ],
        },
      }),
    ]);

    assert.match(html, /field-guide-study__steps/);
    assert.match(html, /Choose the pot/);
    assert.match(html, /Pick the stone pot\./);
    assert.match(html, /Stir it through/);
    assert.match(html, /Fold the egg in\./);
  });

  it("a first-bite chooser renders its options and its prompt", () => {
    const html = render([
      note({
        kind: "study",
        label: "Where to start",
        studyKind: "first_bite_chooser",
        studyPayload: {
          prompt: "Which would you start with?",
          options: [
            { label: "The crust", text: "The crisp bottom." },
            { label: "The rice", text: "The steamed rice." },
          ],
        },
      }),
    ]);

    assert.match(html, /Which would you start with\?/);
    assert.match(html, /The crust/);
    assert.match(html, /The rice/);
    // The answer is revealed only once the reader chooses, so it is not
    // in the server-rendered HTML.
    assert.doesNotMatch(html, /The crisp bottom\./);
  });

  it("a before-and-after study renders both halves", () => {
    const html = render([
      note({
        kind: "study",
        label: "Before and after",
        studyKind: "before_after_preservation",
        studyPayload: {
          before: { label: "Fresh", text: "Before it is salted." },
          after: { label: "Salted", text: "After it is salted." },
        },
      }),
    ]);

    assert.match(html, /Fresh/);
    assert.match(html, /Before it is salted\./);
    assert.match(html, /Salted/);
    assert.match(html, /After it is salted\./);
  });

  it("a study with an EMPTY payload renders nothing at all", () => {
    const html = render([
      note({
        kind: "study",
        label: "A study with nothing in it",
        studyKind: "ordering_guide",
        studyPayload: {},
      }),
    ]);

    // Not an empty heading: a heading promises something the dish does
    // not have.
    assert.doesNotMatch(html, /A study with nothing in it/);
    assert.doesNotMatch(html, /field-guide-practice__study/);
  });

  it("a study with an UNKNOWN kind renders nothing at all", () => {
    const html = render([
      note({
        kind: "study",
        label: "An unknown study",
        studyKind: "invention",
        studyPayload: { options: [{ label: "A" }, { label: "B" }] },
      }),
    ]);

    assert.doesNotMatch(html, /An unknown study/);
    assert.doesNotMatch(html, /field-guide-practice__study/);
  });

  it("a study whose payload has the WRONG SHAPE renders nothing at all", () => {
    // Three payloads that pass the shape check -- both halves are
    // objects, the lists have two entries -- and carry nothing a reader
    // could operate.
    const wrongShapes: Array<{ label: string; payload: unknown }> = [
      {
        label: "Halves that are lists, not sides",
        payload: { before: [], after: [] },
      },
      {
        label: "Halves with nothing in them",
        payload: { before: {}, after: {} },
      },
      {
        label: "Options that are not options",
        payload: { options: ["a", "b"] },
      },
    ];

    for (const shape of wrongShapes) {
      const html = render([
        note({
          kind: "study",
          label: "A study that cannot be operated",
          studyKind:
            shape.payload !== null &&
            typeof shape.payload === "object" &&
            "options" in (shape.payload as Record<string, unknown>)
              ? "first_bite_chooser"
              : "before_after_preservation",
          studyPayload: shape.payload,
        }),
      ]);

      assert.doesNotMatch(
        html,
        /A study that cannot be operated/,
        `${shape.label}: the study's heading was rendered`,
      );
      assert.doesNotMatch(
        html,
        /field-guide-practice__study/,
        `${shape.label}: the study block was rendered`,
      );
    }
  });

  it("a study with an ordering guide whose steps are EMPTY renders nothing", () => {
    const html = render([
      note({
        kind: "study",
        label: "A guide with no steps in it",
        studyKind: "ordering_guide",
        studyPayload: { steps: [{}, {}] },
      }),
    ]);

    assert.doesNotMatch(html, /A guide with no steps in it/);
    assert.doesNotMatch(html, /field-guide-practice__study/);
  });

  it("a MISSING optional field does not cost the reader the study", () => {
    const html = render([
      note({
        kind: "study",
        label: "Where to start",
        studyKind: "first_bite_chooser",
        // No `prompt`, and an option with no `text`.
        studyPayload: {
          options: [{ label: "The crust" }, { label: "The rice" }],
        },
      }),
    ]);

    assert.match(html, /Where to start/);
    // The prompt has a house default rather than an empty line.
    assert.match(html, /Which would you start with\?/);
    assert.match(html, /The crust/);
    assert.match(html, /The rice/);
  });
});

describe("the practice modules -- notes whose optional fields are empty", () => {
  it("a sensory note with NO text renders no portrait", () => {
    const html = render([
      note({
        id: "s-1",
        kind: "sensory",
        label: "A portrait with nothing in it",
        sensoryText: null,
      }),
    ]);

    // A heading that says what the dish tastes like, over nothing, is a
    // promise the note does not keep.
    assert.doesNotMatch(html, /What it tastes like/);
  });

  it("an at-the-table note with NO text is not rendered", () => {
    const html = render([
      note({
        id: "t-1",
        kind: "at_the_table",
        label: "An instruction with nothing in it",
        instructionText: null,
      }),
      note({
        id: "t-2",
        kind: "at_the_table",
        sequence: 2,
        label: "A real instruction",
        instructionText: "Mix the bowl before the first bite.",
      }),
    ]);

    assert.match(html, /Mix the bowl before the first bite\./);
    // The empty instruction leaves no empty list item behind.
    assert.doesNotMatch(html, /field-guide-practice__instruction"><\/li>/);
  });
});
