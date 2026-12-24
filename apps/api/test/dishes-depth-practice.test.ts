/**
 * PHASE D -- THE PRACTICE NOTES THE DEPTH ROUTE SERVES.
 *
 * `/api/dishes/:slug/depth` reads `public.dish_practice_notes` and hands
 * the reader ONE list. The rules about WHAT the reader draws -- whether
 * a comparison has earned its place, whether a study is worth operating
 * -- live on the web side, in `lib/practiceNotes`. So these tests pin
 * the two things the ROUTE promises:
 *
 *   1. It serves every note WHOLE, so the reader can apply its rules.
 *      A note dropped or reshaped here is a rule the reader cannot
 *      apply, and the page then renders something the data does not
 *      support.
 *
 *   2. It serves no RESEARCH FURNITURE. The route's own header says the
 *      response omits `source_locator`, the research's own citation
 *      string and the internal identifiers behind them -- "research
 *      furniture rather than reader text". The practice notes carry the
 *      same furniture (`source_id`, `locator`), so they are covered by
 *      the same rule, and the test below walks the WHOLE response
 *      rather than a couple of fields.
 *
 * The dish fixtures are this file's own and are deleted afterwards; no
 * seeded row is touched.
 */

import { randomUUID } from "node:crypto";
import {
  db,
  dishCultureItems,
  dishCultureItemTranslations,
  dishes,
  dishPracticeNotes,
  sources,
} from "@gustale/db";
import { inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

let app: FastifyInstance;

const cleanupDishIds: string[] = [];
const cleanupSourceIds: string[] = [];

/** One practice note, as the depth route delivers it. */
interface PracticeNoteBody {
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
  scopeNote: string | null;
  citation: { title: string | null; href: string | null } | null;
  evidence: string;
}

interface DepthBody {
  dish: { id: string; slug: string };
  practice: { notes: PracticeNoteBody[] };
  culture: Array<{
    label: string;
    placeLabel: string | null;
    periodLabel: string | null;
    original: { text: string } | null;
  }>;
}

beforeAll(async () => {
  app = await buildServer();
});

afterAll(async () => {
  // The notes go with the dish: `dish_practice_notes.dish_id` is ON
  // DELETE CASCADE.
  if (cleanupDishIds.length > 0) {
    await db.delete(dishes).where(inArray(dishes.id, cleanupDishIds));
  }
  if (cleanupSourceIds.length > 0) {
    await db.delete(sources).where(inArray(sources.id, cleanupSourceIds));
  }
  await app.close();
});

async function makeDish(): Promise<{ id: string; slug: string }> {
  const slug = `phased-depth-practice-${randomUUID().slice(0, 8)}`;
  const inserted = await db
    .insert(dishes)
    .values({
      canonicalName: "Phase D practice fixture",
      slug,
      status: "published",
    })
    .returning({ id: dishes.id, slug: dishes.slug });
  const dish = inserted[0];
  if (!dish) throw new Error("could not create the test dish");
  cleanupDishIds.push(dish.id);
  return dish;
}

/** A source row, so a note can carry a real `source_id`. */
async function makeSource(): Promise<string> {
  const inserted = await db
    .insert(sources)
    .values({
      sourceType: "article",
      sourceClass: "S2",
      title: "A fixture work",
      publisher: "A fixture publisher",
      year: 2026,
      url: "https://example.invalid/fixture",
      // The research's own bibliographic string, which carries the
      // research key. It is in the database and must never reach the
      // reader.
      citationText: "Fixture Author (2026). A fixture work. [s99-fixture-key]",
    })
    .returning({ id: sources.id });
  const source = inserted[0];
  if (!source) throw new Error("could not create the test source");
  cleanupSourceIds.push(source.id);
  return source.id;
}

type NoteInput = Partial<typeof dishPracticeNotes.$inferInsert> & {
  kind: string;
  label: string;
};

async function addNotes(dishId: string, notes: NoteInput[]): Promise<void> {
  await db
    .insert(dishPracticeNotes)
    .values(
      notes.map(
        (n) => ({ dishId, ...n }) as typeof dishPracticeNotes.$inferInsert,
      ),
    );
}

async function readDepth(slug: string): Promise<DepthBody> {
  const res = await app.inject({
    method: "GET",
    url: `/api/dishes/${slug}/depth`,
  });
  expect(res.statusCode).toBe(200);
  return res.json() as DepthBody;
}

describe("the depth route's practice notes", () => {
  it("serves a preparation that is ALONE on its axis, whole", async () => {
    const dish = await makeDish();
    await addNotes(dish.id, [
      {
        kind: "preparation",
        sequence: 1,
        dimension: "vessel",
        label: "The stone pot",
        whatChanges: "The rice is served in a heated stone bowl.",
        howAchieved: "The bowl is heated before the rice goes in.",
      },
    ]);

    const body = await readDepth(dish.slug);
    const notes = body.practice.notes;

    // The note is served WITH the two things the reader's rule needs:
    // the axis it sits on, and what changes. The reader is what decides
    // that one note is a list and not a comparison -- so the route must
    // not decide it by dropping or reshaping the row.
    expect(notes.length).toBe(1);
    expect(notes[0]?.dimension).toBe("vessel");
    expect(notes[0]?.whatChanges).toBe(
      "The rice is served in a heated stone bowl.",
    );
    expect(notes[0]?.label).toBe("The stone pot");

    // And the section is ONE flat list. The route does not group the
    // notes into comparisons: a comparison the route invented would be
    // a rule the reader cannot see.
    expect(Object.keys(body.practice)).toEqual(["notes"]);
  });

  it("serves EVERY sensory note, in sequence order", async () => {
    const dish = await makeDish();
    await addNotes(dish.id, [
      {
        kind: "sensory",
        sequence: 2,
        label: "Second portrait",
        sensoryText: "The second portrait.",
      },
      {
        kind: "sensory",
        sequence: 1,
        label: "First portrait",
        sensoryText: "The first portrait.",
      },
    ]);

    const body = await readDepth(dish.slug);

    // Both are served: the rule that only the FIRST portrait reaches
    // the page is the READER's, so a route that dropped the second here
    // would make that rule untestable and unchangeable.
    expect(body.practice.notes.map((n) => n.sensoryText)).toEqual([
      "The first portrait.",
      "The second portrait.",
    ]);
  });

  it("serves EVERY study, in sequence order", async () => {
    const dish = await makeDish();
    await addNotes(dish.id, [
      {
        kind: "study",
        sequence: 1,
        label: "First study",
        studyKind: "ordering_guide",
        studyPayload: { steps: [{ label: "One" }, { label: "Two" }] },
      },
      {
        kind: "study",
        sequence: 2,
        label: "Second study",
        studyKind: "first_bite_chooser",
        studyPayload: { options: [{ label: "A" }, { label: "B" }] },
      },
    ]);

    const body = await readDepth(dish.slug);

    expect(body.practice.notes.map((n) => n.label)).toEqual([
      "First study",
      "Second study",
    ]);
  });

  it("serves each study kind's payload exactly as it was written", async () => {
    const dish = await makeDish();
    await addNotes(dish.id, [
      {
        kind: "study",
        sequence: 1,
        label: "The ordering guide",
        studyKind: "ordering_guide",
        studyPayload: {
          steps: [
            { label: "Choose", text: "Choose the pot." },
            { label: "Stir", text: "Stir it through." },
          ],
        },
      },
      {
        kind: "study",
        sequence: 2,
        label: "The first-bite chooser",
        studyKind: "first_bite_chooser",
        studyPayload: {
          prompt: "Which would you start with?",
          options: [
            { label: "The crust", text: "The crisp bottom." },
            { label: "The rice", text: "The steamed rice." },
          ],
        },
      },
      {
        kind: "study",
        sequence: 3,
        label: "The before and after",
        studyKind: "before_after_preservation",
        studyPayload: {
          before: { label: "Fresh", text: "Before it is salted." },
          after: { label: "Salted", text: "After it is salted." },
        },
      },
    ]);

    const body = await readDepth(dish.slug);
    const byKind = new Map(
      body.practice.notes.map((n) => [n.studyKind, n.studyPayload]),
    );

    expect(byKind.get("ordering_guide")).toEqual({
      steps: [
        { label: "Choose", text: "Choose the pot." },
        { label: "Stir", text: "Stir it through." },
      ],
    });
    expect(byKind.get("first_bite_chooser")).toEqual({
      prompt: "Which would you start with?",
      options: [
        { label: "The crust", text: "The crisp bottom." },
        { label: "The rice", text: "The steamed rice." },
      ],
    });
    expect(byKind.get("before_after_preservation")).toEqual({
      before: { label: "Fresh", text: "Before it is salted." },
      after: { label: "Salted", text: "After it is salted." },
    });
  });

  it("serves a study with an EMPTY payload as an empty object", async () => {
    const dish = await makeDish();
    await addNotes(dish.id, [
      {
        kind: "study",
        sequence: 1,
        label: "A study with nothing in it",
        studyKind: "ordering_guide",
        studyPayload: {},
      },
    ]);

    const body = await readDepth(dish.slug);

    // The payload is handed over as it is, so the reader can refuse the
    // study. A route that turned an empty payload into `null` would
    // leave the reader with no way to tell "no payload" from "a payload
    // the database never had".
    expect(body.practice.notes.length).toBe(1);
    expect(body.practice.notes[0]?.studyPayload).toEqual({});
  });

  it("carries no source id, no locator, no citation text and no research key anywhere", async () => {
    const dish = await makeDish();
    const sourceId = await makeSource();
    const locator = "p. 713, the ingredient and eating-practice paragraph";
    await addNotes(dish.id, [
      {
        kind: "preparation",
        sequence: 1,
        dimension: "vessel",
        label: "The stone pot",
        whatChanges: "The rice is served in a heated stone bowl.",
        sourceId,
        locator,
        scopeNote: "What the record establishes, and what it does not.",
      },
    ]);

    const res = await app.inject({
      method: "GET",
      url: `/api/dishes/${dish.slug}/depth`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as DepthBody;

    // The reader's text is still there -- the fix must not take the
    // scope note with the furniture.
    expect(body.practice.notes[0]?.scopeNote).toBe(
      "What the record establishes, and what it does not.",
    );

    // EVERY key and EVERY string in the response, at any depth.
    const keys: string[] = [];
    const strings: string[] = [];
    const walk = (node: unknown, path: string): void => {
      if (Array.isArray(node)) {
        for (const [i, child] of node.entries()) walk(child, `${path}[${i}]`);
        return;
      }
      if (node !== null && typeof node === "object") {
        for (const [key, value] of Object.entries(node)) {
          keys.push(`${path}.${key}`);
          walk(value, `${path}.${key}`);
        }
        return;
      }
      if (typeof node === "string") strings.push(`${path}=${node}`);
    };
    walk(body, "$");

    const forbiddenKeys = [
      "sourceId",
      "source_id",
      "sourceLocator",
      "source_locator",
      "locator",
      "citationText",
      "citation_text",
      "note",
    ];
    const leakedKeys = keys.filter((path) =>
      forbiddenKeys.includes(path.slice(path.lastIndexOf(".") + 1)),
    );
    expect(leakedKeys).toEqual([]);

    // And nothing the research wrote about itself: not the locator, not
    // the citation string, not the research key inside it.
    const leakedValues = strings.filter(
      (entry) =>
        entry.includes(locator) ||
        entry.includes("Fixture Author (2026)") ||
        entry.includes("s99-fixture-key"),
    );
    expect(leakedValues).toEqual([]);
  });

  it("names the document behind a note, so a claim is scoped to its own form", async () => {
    const dish = await makeDish();
    const sourceId = await makeSource();
    await addNotes(dish.id, [
      {
        kind: "preparation",
        sequence: 1,
        label: "One form",
        dimension: "regional_style",
        whatChanges: "A sour broth.",
        sourceId,
      },
      {
        kind: "preparation",
        sequence: 2,
        label: "Another form",
        dimension: "regional_style",
        whatChanges: "A rich broth.",
      },
    ]);

    const { practice } = await readDepth(dish.slug);
    expect(practice.notes[0]?.citation?.title).toBe("A fixture work");
    expect(practice.notes[0]?.evidence).toBe("documented");
    // A note with no source keeps its own silence. It does not borrow one.
    expect(practice.notes[1]?.citation).toBeNull();
    expect(practice.notes[1]?.evidence).toBe("unverified");
  });
});

describe("the depth route's translations", () => {
  it("serves the place and the period in English, with the original beside them", async () => {
    const dish = await makeDish();
    const sourceId = await makeSource();
    const [item] = await db
      .insert(dishCultureItems)
      .values({
        dishId: dish.id,
        kind: "serving",
        label: "ต้มยำกุ้ง",
        placeLabel: "ประเทศไทย",
        periodLabel: "ปัจจุบัน",
        sourceId,
        sourceLocator: "p. 1",
      } as typeof dishCultureItems.$inferInsert)
      .returning({ id: dishCultureItems.id });
    if (!item) throw new Error("could not create the culture item");
    await db.insert(dishCultureItemTranslations).values({
      cultureItemId: item.id,
      locale: "en",
      label: "Prawn soup",
      placeLabel: "Thailand",
      periodLabel: "Today",
    });

    const { culture } = await readDepth(dish.slug);
    expect(culture[0]).toMatchObject({
      label: "Prawn soup",
      placeLabel: "Thailand",
      periodLabel: "Today",
      original: { text: "ต้มยำกุ้ง" },
    });
  });
});
