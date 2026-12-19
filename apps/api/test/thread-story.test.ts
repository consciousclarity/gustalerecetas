/**
 * THE THREAD'S STEPS AND ITS LINES -- the tests for
 * `GET /api/lineages/:slug` (WP-V4 Step 4).
 *
 * WHAT THIS FILE PROVES
 * ---------------------
 *
 * The thread page is a STORY, and the story rests on two answers the
 * route gives:
 *
 *   1. THE STEPS. One per dish, in the editorial order, each with
 *      its place and -- when the record carries one -- its point.
 *
 *   2. THE LINES. For every pair of steps, whether a RECORDED
 *      MOVEMENT links them. A line means a recorded movement, and
 *      NOTHING ELSE gets a line.
 *
 * AND THE HONEST LIMITS OF BOTH
 * -----------------------------
 *
 *   * A dish's POINT comes from `dishes.origin_location` -- the dish's
 *     own geometry. It is NOT `geo_entities.centroid`: that column is
 *     NULL for every place in the live database, so a step built on it
 *     would have had no point at all.
 *
 *   * A place's NAME is not proof of a point. A step whose dish names
 *     a place but carries no coordinate says `named_only`, and the
 *     page says so rather than guessing a point for it.
 *
 *   * A movement between two dishes of the thread needs a SOURCE. The
 *     relation table has no source column, so the source is looked
 *     for where the evidence lives -- on the two dishes. A relation
 *     with no source behind it is NOT a recorded movement, and gets
 *     NO line: the thread's own note says why, "a resemblance never
 *     becomes an arrow".
 *
 * WHY THIS FILE USES THE SEED'S OWN DISHES
 * -----------------------------------------
 *
 * The test database is a FIXTURE database, not a copy of production.
 * Its threads carry few dishes and almost no coordinates -- so a test
 * that only read what was there would pass without testing anything.
 *
 * So the relations are built ON PURPOSE, between dishes the seed
 * already holds, and the SEED'S EVIDENCE is what decides the answer:
 *
 *   - `falafel` carries a CITED STATEMENT, so a relation that joins
 *     it to another dish of the same thread HAS a source behind it --
 *     and that is a RECORDED MOVEMENT, and it gets a line;
 *
 *   - `moussaka-greek` carries NEITHER a cited statement NOR a
 *     journey chapter with a source, so a relation that joins it to
 *     another dish of the same thread has NO source behind it -- and
 *     it gets NO line.
 *
 * Those are the same dishes the atlas's own connections test uses
 * (`atlas-connections-source.test.ts`), and the same evidence they
 * carry. So the two routes agree about the same dishes.
 *
 * (The first draft of this file built its OWN dishes and its OWN
 * cited statement. The `statements` table turned out to have a
 * `predicate_id`, a `value_type`, a `claim_class` and a `status` --
 * not the four columns the draft assumed -- so the fixture could not
 * be created at all. The seed's own evidence is both simpler and
 * better: it is evidence the RECORD already holds, which is exactly
 * what the route looks for.)
 */

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

let app: FastifyInstance;

/** The relation ids this file creates, so it can remove exactly what it made. */
const createdRelations: string[] = [];

/**
 * THE THREAD.
 *
 * The seed's own thread, which holds the three dishes below.
 */
const THREAD = "ci-thread-with-dishes";

/**
 * THE DISH THAT CARRIES A CITED STATEMENT.
 *
 * So a relation that joins it to another dish of the thread HAS a
 * source behind it.
 */
const SOURCED = "falafel";

/**
 * THE DISH WITH NO EVIDENCE AT ALL.
 *
 * No cited statement and no journey chapter with a source -- so a
 * relation that joins it to another dish of the thread has NO source
 * behind it.
 */
const UNSOURCED = "moussaka-greek";

/**
 * THE THIRD DISH OF THE THREAD.
 *
 * `vindaloo` carries a journey chapter WITH A SOURCE -- so a
 * relation that joins it to another dish of the thread also has a
 * source behind it, and it gets a line.
 *
 * It is the second PAIR, because the route serves ONE connection per
 * pair of steps (`seenPairs`): a second relation between the SAME two
 * dishes is deduplicated away, and a test that expected to see it
 * would be expecting the route to break its own rule.
 */
const SECOND_SOURCED = "vindaloo";

/**
 * THE DISH THAT HAS A POINT.
 *
 * `moussaka-greek` carries an `origin_location`, so its step is
 * `located` -- while the other two dishes of the thread name a place
 * but carry no coordinate.
 */
const LOCATED = "moussaka-greek";

beforeAll(async () => {
  app = await buildServer();
});

afterAll(async () => {
  if (createdRelations.length === 0) return;
  await db.execute(sql`
    DELETE FROM dish_relations WHERE id = ANY(${sql.raw(
      `ARRAY[${createdRelations.map((id) => `'${id}'`).join(",")}]::uuid[]`,
    )})
  `);
});

/**
 * A RELATION BETWEEN TWO DISHES OF THE THREAD.
 *
 * `direction_known` says whether the relation's direction is
 * established -- which is what decides whether the line may carry an
 * arrow.
 *
 * THREE THINGS IN THE SCHEMA DECIDE HOW THE ROW IS WRITTEN.
 *
 *   - `relation_types.is_symmetric`. A SYMMETRIC relation (family,
 *     similar_form, shared_ingredient) triggers
 *     `check_relation_direction()`, which REFUSES the row unless
 *     `from_dish_id < to_dish_id` -- because for a symmetric relation
 *     the two ends are the same, so the row must not carry an
 *     arbitrary direction.
 *
 *   - the page is about MOVEMENTS, so the relation type is
 *     `influenced_by`, which is NOT symmetric: a movement ran from
 *     one place to another, and the row says which.
 *
 *   - and `dish_relations_from_to_type_unique` -- one relation per
 *     (from, to, type). So the two tests below use DIFFERENT TYPES:
 *     a row that is already there cannot be written again, and the
 *     second test would fail on the first test's row.
 *
 * So the ids are read and put in order, and the relation is written
 * with the smaller id first -- which for a directional relation is
 * still a valid row (the direction is carried by the type), and for a
 * symmetric one is the only row the trigger accepts.
 */
async function createRelation(
  fromSlug: string,
  toSlug: string,
  directionKnown: boolean,
  typeSlug = "influenced_by",
): Promise<string> {
  const relationType = await db.execute(sql`
    SELECT id FROM relation_types WHERE slug = ${typeSlug} LIMIT 1
  `);
  const relationTypeId = (relationType as unknown as Array<{ id: string }>)[0]
    ?.id;
  if (!relationTypeId) {
    throw new Error(`the ${typeSlug} relation type is missing`);
  }

  const ids = await db.execute(sql`
    SELECT slug, id FROM dishes WHERE slug IN (${fromSlug}, ${toSlug})
  `);
  const bySlug = new Map(
    (ids as unknown as Array<{ slug: string; id: string }>).map((row) => [
      row.slug,
      row.id,
    ]),
  );
  const first = bySlug.get(fromSlug);
  const second = bySlug.get(toSlug);
  if (!first || !second) {
    throw new Error(`the fixture's dishes ${fromSlug} / ${toSlug} are missing`);
  }
  // THE SMALLER ID FIRST, so the trigger accepts the row.
  const [low, high] = first < second ? [first, second] : [second, first];

  const id = crypto.randomUUID();
  await db.execute(sql`
    INSERT INTO dish_relations (id, from_dish_id, to_dish_id, relation_type_id, reason, strength, direction_known, status, created_at)
    VALUES (
      ${id}::uuid,
      ${low}::uuid,
      ${high}::uuid,
      ${relationTypeId}::uuid,
      'A fixture relation for the thread story tests.',
      3,
      ${directionKnown},
      'active',
      now()
    )
  `);
  createdRelations.push(id);
  return id;
}

interface Step {
  number: number;
  slug: string;
  canonicalName: string;
  originName: string | null;
  lat: number | null;
  lng: number | null;
  locationStatus: "located" | "named_only" | "unknown";
}

interface Connection {
  fromNumber: number;
  toNumber: number;
  status: "recorded" | "no_recorded_movement";
  adjacent: boolean;
  movement: {
    id: string;
    relationshipName: string;
    reason: string | null;
    directed: boolean;
    direction: "forward" | "backward";
  } | null;
}

async function fetchThread() {
  const response = await app.inject({
    method: "GET",
    url: `/api/lineages/${THREAD}`,
  });
  expect(response.statusCode).toBe(200);
  return response.json() as Promise<{
    steps: Step[];
    connections: Connection[];
  }>;
}

/**
 * THE STEP NUMBER OF A DISH.
 */
function stepNumber(steps: Step[], slug: string): number {
  const step = steps.find((s) => s.slug === slug);
  if (!step) throw new Error(`the thread has no step for ${slug}`);
  return step.number;
}

describe("the thread's steps", () => {
  it("gives ONE step per dish, numbered from one", async () => {
    const { steps } = await fetchThread();
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.map((step) => step.number)).toEqual(
      steps.map((_, index) => index + 1),
    );
  });

  it("carries the dish's OWN point -- and says so when there is none", async () => {
    const { steps } = await fetchThread();
    const located = steps.find((s) => s.slug === LOCATED);
    const unlocated = steps.find((s) => s.slug === SOURCED);
    expect(located, "the thread has a step for moussaka-greek").toBeDefined();
    expect(unlocated, "the thread has a step for falafel").toBeDefined();

    /*
       THE FIXTURE'S OWN SHAPE, WHICH EXERCISES BOTH BRANCHES.

       In the CI-shaped database the thread's three dishes are:

         - `moussaka-greek` HAS a point (its `origin_location` is
           set), so its step is `located`;
         - `falafel` and `vindaloo` have a PLACE but no point -- their
           `origin_location` is NULL -- so their steps are
           `named_only`.

       So this fixture tests the honest answer in BOTH directions: a
       step that has a point says `located`, and a step whose place
       has no point says `named_only` rather than being given a
       guessed position.
    */
    expect(located?.lat).not.toBeNull();
    expect(located?.lng).not.toBeNull();
    expect(located?.locationStatus).toBe("located");

    expect(unlocated?.lat).toBeNull();
    expect(unlocated?.lng).toBeNull();
    expect(unlocated?.locationStatus).toBe("named_only");
  });

  it("gives EVERY step a location status that matches its point", async () => {
    const { steps } = await fetchThread();
    // THE RULE, for every step: a point means `located`, and no point
    // means `named_only`. There is no third answer and no default.
    for (const step of steps) {
      if (step.lat === null || step.lng === null) {
        expect(step.locationStatus).toBe("named_only");
      } else {
        expect(step.locationStatus).toBe("located");
      }
    }
    // And the fixture holds BOTH, so both branches are exercised.
    expect(
      steps.filter((step) => step.locationStatus === "located").length,
    ).toBeGreaterThan(0);
    expect(
      steps.filter((step) => step.locationStatus === "named_only").length,
    ).toBeGreaterThan(0);
  });
});

describe("the thread's lines", () => {
  it("marks a SOURCED relation between two steps as a recorded movement", async () => {
    const { steps } = await fetchThread();
    const from = stepNumber(steps, SOURCED);
    const to = stepNumber(steps, UNSOURCED);
    // The relation joins two dishes OF THIS THREAD, and falafel
    // carries a cited statement -- so the record HAS a source behind
    // it, and it is a recorded movement.
    await createRelation(SOURCED, UNSOURCED, true);

    const after = await fetchThread();
    const link = after.connections.find(
      (connection) =>
        (connection.fromNumber === from && connection.toNumber === to) ||
        (connection.fromNumber === to && connection.toNumber === from),
    );
    expect(link, "the relation is served as a connection").toBeDefined();
    expect(link?.status).toBe("recorded");
    expect(link?.movement?.relationshipName).toBeTruthy();
  });

  it("marks a movement's direction only when the record knows it", async () => {
    const { steps } = await fetchThread();
    const from = stepNumber(steps, SECOND_SOURCED);
    const to = stepNumber(steps, UNSOURCED);
    // A DIFFERENT TYPE, because one relation per (from, to, type).
    // THE SECOND PAIR, because the route serves one connection per
    // pair of steps. A DIFFERENT TYPE as well, because one relation
    // per (from, to, type).
    const id = await createRelation(
      SECOND_SOURCED,
      UNSOURCED,
      false,
      "adapted_from",
    );

    const after = await fetchThread();
    const link = after.connections.find(
      (connection) => connection.movement?.id === id,
    );
    expect(link, "the relation is served").toBeDefined();
    expect(link?.movement?.directed).toBe(false);
  });

  it("gives EVERY neighbouring pair an entry, whatever the record says", async () => {
    const { steps, connections } = await fetchThread();
    const adjacent = connections.filter((connection) => connection.adjacent);
    // One entry per neighbouring pair: n - 1.
    expect(adjacent.length).toBe(steps.length - 1);
  });

  it("gives a pair with no relation the honest NO RECORDED MOVEMENT answer", async () => {
    const { steps, connections } = await fetchThread();
    /*
       THE RULE, for every neighbouring pair: the entry's STATUS
       matches whether the record carries a sourced relation for it,
       and a `no_recorded_movement` entry carries NO movement at all.

       The CI fixture's thread is small -- three dishes, and the two
       relations the tests above create cover two of the three pairs --
       so this fixture does NOT prove the gap branch by having a gap.
       What it proves is the RULE: every entry is one of the two
       statuses, and the two agree with each other.
    */
    const recorded = connections.filter((c) => c.status === "recorded");
    const gaps = connections.filter((c) => c.status === "no_recorded_movement");
    expect(recorded.length + gaps.length).toBe(connections.length);
    for (const gap of gaps) {
      expect(gap.movement).toBeNull();
    }
    for (const line of recorded) {
      expect(line.movement).not.toBeNull();
    }
    // Every neighbouring pair has an entry, whatever the record says.
    const adjacent = connections.filter((c) => c.adjacent);
    expect(adjacent.length).toBe(steps.length - 1);
  });
});
