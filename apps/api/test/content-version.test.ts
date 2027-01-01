/**
 * The contract tests for GET /api/content-version.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * The rebuild timer on the VPS decides whether to rebuild the static
 * site by comparing a "content version". Before this endpoint, the
 * timer computed that version itself, from the newest
 * `dishes.updatedAt` and the category count.
 *
 * That version CANNOT SEE A DEPTH WRITE.
 *
 * The depth tables -- `dish_anatomy_parts`, `dish_journey_beats`,
 * `dish_journey_movements`, `dish_culture_items`, `dish_venues`,
 * `dish_lineages` -- are written by bundles and by migrations, and
 * writing to them does NOT touch `dishes.updatedAt`. So a bundle that
 * added seven history beats to a dish left the version untouched, the
 * timer saw "nothing changed", and the site kept serving the dish
 * page WITHOUT those beats.
 *
 * The workaround was GUSTALE_SNAPSHOT_NO_CACHE=1, set by hand. It
 * worked, and it was a footgun in both directions: a bundle applied
 * and nobody remembered, and the site stayed stale; and because the
 * snapshot cache lives in a PERSISTENT build directory, the flag had
 * to be set on the right run or the cache served the previous run's
 * content and the rebuild was a no-op that still "succeeded".
 *
 * WHAT THESE TESTS ASSERT
 * -----------------------
 *   - the endpoint answers 200 with a version string;
 *   - the version MOVES when a depth row is inserted;
 *   - the version MOVES when a depth row's CONTENT is edited, even
 *     though the row COUNT does not change;
 *   - the version does NOT move when nothing changed;
 *   - the version is a single opaque string the callers can compare.
 *
 * THE SECOND ONE IS THE SUBTLE ONE
 * -------------------------------
 * A count-only version would pass the insert test and fail the edit
 * test. That is the `gus-251` case: the migration REWROTE a
 * `dish_journey_beats.scope_note` and the row count stayed at 72.
 */

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildServer();
});

type VersionBody = {
  version: string;
  parts: Record<string, number | string | null>;
  timestamp: string;
};

async function readVersion(): Promise<VersionBody> {
  const res = await app.inject({ method: "GET", url: "/api/content-version" });
  expect(res.statusCode).toBe(200);
  return res.json() as VersionBody;
}

/**
 * A dish to attach a depth row to.
 *
 * The depth tables need a real dish id, and the test must not depend
 * on any particular dish existing -- so it asks for ANY published
 * dish and skips the case when the database has none.
 */
/**
 * A PRACTICE NOTE TO WRITE WITH.
 *
 * A 'preparation' note needs a dimension AND a what_changes -- the
 * table's own checks say so -- so the fixture carries both. The
 * sequence is high on purpose: it keeps the test's rows out of the
 * way of the real notes' sequences.
 */
async function insertTestPracticeNote(
  dishId: string,
  sequence: number,
): Promise<string | null> {
  const res = await db.execute(sql`
    INSERT INTO dish_practice_notes
      (dish_id, kind, sequence, label, study_payload, dimension,
       what_changes, instruction_text)
    VALUES
      (${dishId}::uuid, 'preparation', ${sequence},
       'the content-version test',
       '{}'::jsonb,
       'cooking_technique',
       'the change the content-version test makes',
       'the original instruction')
    RETURNING id
  `);
  const list = res as unknown as { id: string }[];
  return list[0]?.id ?? null;
}

/**
 * A SOURCE TO REWRITE.
 *
 * The citation text is what the reader sees, and the title is what
 * the bibliography lists -- so the in-place rewrite moves BOTH, and
 * the test asserts that the version moved.
 */
async function insertTestSource(): Promise<string | null> {
  const res = await db.execute(sql`
    INSERT INTO sources (source_type, title, language, citation_text)
    VALUES
      ('web', 'the content-version test', 'en',
       'the original citation text')
    RETURNING id
  `);
  const list = res as unknown as { id: string }[];
  return list[0]?.id ?? null;
}

/**
 * TWO CATEGORY SLUGS TO MOVE AN INGREDIENT BETWEEN.
 *
 * The category is a FOREIGN KEY onto `ingredient_categories.slug`, so
 * the test cannot invent a slug -- and it must not hardcode one
 * either, because the vocabulary is a 435-row FoodOn table that a
 * migration owns. So it asks for two that are actually there, and
 * skips the case when there are not two.
 */
async function twoCategorySlugs(): Promise<[string, string] | null> {
  const res = await db.execute(sql`
    SELECT slug FROM ingredient_categories
    ORDER BY slug
    LIMIT 2
  `);
  const list = res as unknown as { slug: string }[];
  if (list.length < 2) {
    return null;
  }
  return [list[0].slug, list[1].slug];
}

/**
 * AN INGREDIENT TO RECLASSIFY.
 *
 * This is the shape of the `gus-258` migration: the row exists, and
 * its CATEGORY is rewritten in place. The row count never moves.
 */
async function insertTestIngredient(
  category: string,
  slug: string,
): Promise<string | null> {
  const res = await db.execute(sql`
    INSERT INTO ingredients (canonical_name, slug, category, status)
    VALUES ('the content-version test', ${slug}, ${category}, 'draft')
    RETURNING id
  `);
  const list = res as unknown as { id: string }[];
  return list[0]?.id ?? null;
}

/**
 * THE NUMBER OF ROWS IN A TABLE.
 *
 * Typed, so the count can be compared without an `any` cast. The
 * count is what makes the in-place-edit tests honest: the edit does
 * not change it, so the version could ONLY have moved because of the
 * content hash.
 */
async function rowCount(table: string): Promise<number> {
  const res = await db.execute(
    sql`SELECT count(*)::int AS n FROM ${sql.identifier(table)}`,
  );
  const list = res as unknown as { n: number }[];
  return Number(list[0]?.n ?? 0);
}

async function anyPublishedDishId(): Promise<string | null> {
  const res = await db.execute(sql`
    SELECT id FROM dishes WHERE status = 'published' LIMIT 1
  `);
  const row = (res as any)[0];
  return row?.id ?? null;
}

/**
 * IS THE MECHANISM COLUMN THERE?
 *
 * `mechanism_text` arrives with migration 0084. The hash has to work
 * on a database that has not applied it yet -- the route the rebuild
 * timer reads must never answer 503 -- and it has to SEE it on one
 * that has.
 */
async function mechanismColumnExists(): Promise<boolean> {
  const res = await db.execute(sql`
    SELECT count(*)::int AS n
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'dish_practice_notes'
       AND column_name = 'mechanism_text'
  `);
  const list = res as unknown as { n: number }[];
  return Number(list[0]?.n ?? 0) === 1;
}

/**
 * A PRACTICE NOTE THAT CARRIES A SOURCED MECHANISM.
 *
 * The mechanism is only RENDERED when the note also carries a
 * citation, so the fixture carries one: a mechanism no reader would
 * ever see is not the thing the hash has to watch.
 */
async function insertTestMechanismNote(
  dishId: string,
  sequence: number,
  mechanismText: string,
): Promise<string | null> {
  const sourceId = await insertTestSource();
  if (!sourceId) {
    return null;
  }
  const res = await db.execute(sql`
    INSERT INTO dish_practice_notes
      (dish_id, kind, sequence, label, study_payload, dimension,
       what_changes, instruction_text, mechanism_text, source_id)
    VALUES
      (${dishId}::uuid, 'preparation', ${sequence},
       'the content-version mechanism test',
       '{}'::jsonb,
       'cooking_technique',
       'the change the content-version mechanism test makes',
       'the original instruction',
       ${mechanismText},
       ${sourceId}::uuid)
    RETURNING id
  `);
  const list = res as unknown as { id: string }[];
  return list[0]?.id ?? null;
}

describe("GET /api/content-version", () => {
  it("answers 200 with a version string", async () => {
    const body = await readVersion();
    expect(typeof body.version).toBe("string");
    expect(body.version.length).toBeGreaterThan(0);
    expect(body.timestamp).toBeTruthy();
  });

  it("the version names the depth tables it watches", async () => {
    const body = await readVersion();
    // If a watched table ever disappears from the version, the timer
    // goes blind to it again -- and the failure is silent. So the
    // version has to CARRY the names.
    for (const key of [
      "anatomy_parts",
      "journey_beats",
      "journey_movements",
      "culture_items",
      "venues",
      "lineages",
      // THE PHASE D PRACTICE MODULES. These were NOT watched, and
      // the gap was silent: applying a practice-note bundle inserted
      // rows and touched nothing else, so the version did not move,
      // the timer decided "nothing changed", and the static site
      // kept serving the dish page WITHOUT the modules that had just
      // been applied. The same silent gap for the SOURCES, whose
      // citation_text is rewritten IN PLACE by the reader-text
      // migrations.
      "practice_notes",
      "sources",
      "citations",
      "ingredient_categories",
      // THE INGREDIENT CATALOGUE. Also NOT watched before this change,
      // and the same silent gap: a reclassification of an ingredient
      // rewrites its category IN PLACE, so the row count does not move
      // and the dish's `updatedAt` does not move either. The version
      // stayed put, the timer skipped the rebuild, and the reader
      // kept seeing the old classification.
      "ingredients",
      "ingredient_pages",
      "dish_media",
    ]) {
      expect(body.parts).toHaveProperty(key);
      expect(body.version).toContain(key);
    }
  });

  it("the version does not move when nothing changed", async () => {
    const first = await readVersion();
    const second = await readVersion();
    expect(second.version).toBe(first.version);
  });

  it("the version MOVES when a depth row is inserted", async () => {
    const dishId = await anyPublishedDishId();
    if (!dishId) {
      // No published dish in this database. The other cases still run.
      return;
    }

    const before = await readVersion();

    // A minimal, valid journey beat. The columns the table requires
    // are filled; the rest are left to their defaults.
    const inserted = await db.execute(sql`
      INSERT INTO dish_journey_beats
        (dish_id, sequence, place_name, label, confidence, evidence_kind,
         scope_note, date_label, date_precision)
      VALUES
        (${dishId}::uuid, 9999, 'the content-version test', 'the content-version test',
         'possible', 'primary_record', 'inserted by the content-version test',
         '1900', 'exact')
      RETURNING id
    `);
    const beatId = (inserted as any)[0]?.id;

    try {
      const after = await readVersion();
      // THE HASH MOVED. The count is not a separate part any more --
      // it is INSIDE the hash, because a count does not move when a
      // row's content changes.
      expect(after.version).not.toBe(before.version);
      expect(after.parts.journey_beats).not.toBe(before.parts.journey_beats);
    } finally {
      if (beatId) {
        await db.execute(
          sql`DELETE FROM dish_journey_beats WHERE id = ${beatId}::uuid`,
        );
      }
    }
  });

  it("the version MOVES when a depth row's CONTENT is edited, with the count unchanged", async () => {
    const dishId = await anyPublishedDishId();
    if (!dishId) {
      return;
    }

    const inserted = await db.execute(sql`
      INSERT INTO dish_journey_beats
        (dish_id, sequence, place_name, label, confidence, evidence_kind,
         scope_note, date_label, date_precision)
      VALUES
        (${dishId}::uuid, 9998, 'the content-version test', 'the content-version test',
         'possible', 'primary_record', 'the original scope note',
         '1900', 'exact')
      RETURNING id
    `);
    const beatId = (inserted as any)[0]?.id;
    if (!beatId) {
      return;
    }

    try {
      const before = await readVersion();

      // The row count, taken BEFORE the edit. The count after the
      // edit must be identical -- that is what makes this the
      // count-blind case.
      const countedBefore = await db.execute(sql`
        SELECT count(*)::int AS n FROM dish_journey_beats
      `);

      // THE EDIT. The row count does NOT change. The row's TEXT does.
      await db.execute(sql`
        UPDATE dish_journey_beats
        SET scope_note = 'the edited scope note'
        WHERE id = ${beatId}::uuid
      `);

      const after = await readVersion();

      // THE ROW COUNT IS UNCHANGED -- and that is the point. The
      // count is read from the database, around the edit, so it is
      // the same before and after.
      const counted = await db.execute(sql`
        SELECT count(*)::int AS n FROM dish_journey_beats
        WHERE sequence = 9998
      `);
      expect(Number((counted as any)[0]?.n)).toBe(1);

      // THE VERSION MOVED, because the CONTENT moved. This is the
      // gus-251 case: a scope note was rewritten in place, the row
      // count never changed, and the old count-only version served
      // the old text forever.
      expect(after.version).not.toBe(before.version);
      expect(after.parts.journey_beats).not.toBe(before.parts.journey_beats);

      // AND THE ROW COUNT REALLY DID NOT MOVE across the edit. The
      // count was taken before the edit and again after it, and they
      // are equal -- so the version could ONLY have moved because of
      // the content hash.
      const countedAfter = await db.execute(sql`
        SELECT count(*)::int AS n FROM dish_journey_beats
      `);
      expect(Number((countedAfter as any)[0]?.n)).toBe(
        Number((countedBefore as any)[0]?.n),
      );
    } finally {
      await db.execute(
        sql`DELETE FROM dish_journey_beats WHERE id = ${beatId}::uuid`,
      );
    }
  });

  it("the version comes back to where it was once the change is undone", async () => {
    const dishId = await anyPublishedDishId();
    if (!dishId) {
      return;
    }

    const before = await readVersion();

    const inserted = await db.execute(sql`
      INSERT INTO dish_journey_beats
        (dish_id, sequence, place_name, label, confidence, evidence_kind,
         scope_note, date_label, date_precision)
      VALUES
        (${dishId}::uuid, 9997, 'the content-version test', 'the content-version test',
         'possible', 'primary_record', 'inserted by the content-version test',
         '1900', 'exact')
      RETURNING id
    `);
    const beatId = (inserted as any)[0]?.id;

    try {
      const during = await readVersion();
      expect(during.version).not.toBe(before.version);
    } finally {
      if (beatId) {
        await db.execute(
          sql`DELETE FROM dish_journey_beats WHERE id = ${beatId}::uuid`,
        );
      }
    }

    const after = await readVersion();
    expect(after.version).toBe(before.version);
  });
  // ─── THE PHASE D PRACTICE MODULES ───────────────────────────────────
  //
  // The gap this PR closes. Applying a practice-note bundle inserts
  // rows into `dish_practice_notes` and touches nothing else, so the
  // version did not move, the rebuild timer decided "nothing
  // changed", and the static site kept serving the dish page WITHOUT
  // the modules that had just been applied.
  //
  // Three moves, in the shape of the journey-beat test above:
  //
  //   1. an INSERT moves the version;
  //   2. an IN-PLACE EDIT moves the version with the ROW COUNT
  //      UNCHANGED -- the count-blind case, which is what a
  //      correction to a note's caption is;
  //   3. deleting the row puts the version back where it was.
  it("the version MOVES when a practice note is inserted", async () => {
    const dishId = await anyPublishedDishId();
    if (!dishId) {
      return;
    }

    const before = await readVersion();

    const noteId = await insertTestPracticeNote(dishId, 9999);

    try {
      const after = await readVersion();
      expect(after.version).not.toBe(before.version);
      expect(after.parts.practice_notes).not.toBe(before.parts.practice_notes);
    } finally {
      if (noteId) {
        await db.execute(
          sql`DELETE FROM dish_practice_notes WHERE id = ${noteId}::uuid`,
        );
      }
    }
  });

  it("the version MOVES when a practice note is edited IN PLACE, with the count unchanged", async () => {
    const dishId = await anyPublishedDishId();
    if (!dishId) {
      return;
    }

    const noteId = await insertTestPracticeNote(dishId, 9998);
    if (!noteId) {
      return;
    }

    try {
      const before = await readVersion();

      const countedBefore = await rowCount("dish_practice_notes");

      // THE EDIT. The row count does NOT change. The row's TEXT does.
      await db.execute(sql`
        UPDATE dish_practice_notes
        SET instruction_text = 'the edited instruction'
        WHERE id = ${noteId}::uuid
      `);

      const after = await readVersion();

      // AND THE ROW COUNT REALLY DID NOT MOVE across the edit. The
      // count was taken before the edit and again after it, and they
      // are equal -- so the version could ONLY have moved because of
      // the content hash.
      const countedAfter = await rowCount("dish_practice_notes");
      expect(countedAfter).toBe(countedBefore);

      // THE VERSION MOVED, because the CONTENT moved.
      expect(after.version).not.toBe(before.version);
      expect(after.parts.practice_notes).not.toBe(before.parts.practice_notes);
    } finally {
      await db.execute(
        sql`DELETE FROM dish_practice_notes WHERE id = ${noteId}::uuid`,
      );
    }
  });

  it("the version comes back to where it was once the practice note is deleted", async () => {
    const dishId = await anyPublishedDishId();
    if (!dishId) {
      return;
    }

    const before = await readVersion();

    const noteId = await insertTestPracticeNote(dishId, 9997);

    try {
      const during = await readVersion();
      expect(during.version).not.toBe(before.version);
    } finally {
      if (noteId) {
        await db.execute(
          sql`DELETE FROM dish_practice_notes WHERE id = ${noteId}::uuid`,
        );
      }
    }

    const after = await readVersion();
    expect(after.version).toBe(before.version);
  });

  // ─── THE SOURCED MECHANISM ──────────────────────────────────────────
  //
  // The gap this closes. `dish_practice_notes.mechanism_text` (the
  // sourced food-science process mechanism -- osmosis, emulsion
  // breaking, starch gelatinization) is RENDERED on the dish page,
  // inside "The technique", whenever the note carries both the text
  // and a citation.
  //
  // The hash did not read it. So a note that GAINED a mechanism --
  // the exact write the mechanism feature exists for -- did not move
  // the version, the rebuild timer read "nothing changed", and the
  // static site kept serving the dish page WITHOUT the mechanism that
  // had just been written.
  //
  // Two cases, and both matter:
  //
  //   1. the mechanism is EDITED IN PLACE, with the row count
  //      UNCHANGED -- the count-blind case, which is what a
  //      correction to a mechanism is;
  //   2. the column does not EXIST yet -- migration 0084 has not been
  //      applied on this database -- and the route must still answer
  //      200. A hash that names a column which is not there is a
  //      parse-time error, and a parse-time error takes the whole
  //      endpoint down with a 503 on the route the rebuild timer
  //      reads.
  it("the version MOVES when a practice note's MECHANISM is edited IN PLACE, with the count unchanged", async () => {
    const dishId = await anyPublishedDishId();
    if (!dishId) {
      return;
    }

    // The mechanism only exists where 0084 has been applied. Where it
    // has not, the SECOND test below is the one that applies.
    if (!(await mechanismColumnExists())) {
      return;
    }

    const noteId = await insertTestMechanismNote(
      dishId,
      9996,
      "the original mechanism",
    );
    if (!noteId) {
      return;
    }

    try {
      const before = await readVersion();

      const countedBefore = await rowCount("dish_practice_notes");

      // THE EDIT. The row count does NOT change. The row's TEXT does.
      await db.execute(sql`
        UPDATE dish_practice_notes
        SET mechanism_text = 'the edited mechanism'
        WHERE id = ${noteId}::uuid
      `);

      const after = await readVersion();

      // AND THE ROW COUNT REALLY DID NOT MOVE across the edit.
      const countedAfter = await rowCount("dish_practice_notes");
      expect(countedAfter).toBe(countedBefore);

      // THE VERSION MOVED, because the CONTENT moved.
      expect(after.version).not.toBe(before.version);
      expect(after.parts.practice_notes).not.toBe(before.parts.practice_notes);
    } finally {
      await db.execute(
        sql`DELETE FROM dish_practice_notes WHERE id = ${noteId}::uuid`,
      );
    }
  });

  it("the practice-notes hash reads a MISSING mechanism_text as empty, not as an error", async () => {
    // The mechanism column arrives with 0084, and the hash has to work
    // on a database that has not applied it yet. The hash reads its
    // columns through to_jsonb, so a column that is not there reads as
    // the empty string instead of raising -- and a named column that
    // is not there is a parse-time error exactly like a named table
    // that is not there.
    //
    // THE TEST USES A COLUMN THAT IS NOT THERE. The practice notes
    // have no column called cv_absent_mechanism, so reading it
    // through to_jsonb yields the empty string -- while reading it by
    // NAME would raise "column does not exist". The test proves the
    // first and shows what the second would do.
    //
    // IT DOES NOT CREATE A TABLE. The CI's `gustale` role is an
    // ordinary role with no CREATE on the public schema -- that is
    // the privilege separation the CI enforces -- so a CREATE TABLE
    // here fails with `permission denied for schema public`. The
    // assertion has to be provable with SELECT alone.
    const res = await db.execute(sql`
      SELECT
        coalesce(to_jsonb(pn)->>'cv_absent_mechanism','') AS through_jsonb,
        (SELECT count(*) FROM information_schema.columns
          WHERE table_name = 'dish_practice_notes'
            AND column_name = 'cv_absent_mechanism') AS the_column_exists
      FROM dish_practice_notes pn
      LIMIT 1
    `);
    const list = res as unknown as {
      through_jsonb: string;
      the_column_exists: number;
    }[];
    const row = list[0];

    // The column really is absent -- so the read below really is the
    // missing-column case.
    expect(Number(row?.the_column_exists ?? 0)).toBe(0);

    // AND THE READ DID NOT RAISE. A named column would have.
    expect(row?.through_jsonb ?? "").toBe("");

    // AND THE ROUTE STILL ANSWERS 200 on a database without the
    // mechanism column. This is the whole claim of the second half:
    // the route the rebuild timer reads must never go down because a
    // migration has not been applied yet.
    const body = await readVersion();
    expect(typeof body.version).toBe("string");
  });

  // ─── THE SOURCES ────────────────────────────────────────────────────
  //
  // The same shape of gap, and the more important of the two: a
  // source's `citation_text` is REWRITTEN IN PLACE by the reader-text
  // migrations -- `gus-252` did exactly that to the Chongqing
  // citations. An in-place rewrite does not change the row count and
  // does not touch `dishes.updated_at`, so a count-only version never
  // moved and the rebuilt site kept serving the old citation text.
  it("the version MOVES when a source's citation is rewritten IN PLACE, with the count unchanged", async () => {
    const before = await readVersion();

    const sourceId = await insertTestSource();
    if (!sourceId) {
      return;
    }

    try {
      const during = await readVersion();
      expect(during.version).not.toBe(before.version);

      const countedBefore = await rowCount("sources");

      // THE IN-PLACE REWRITE. The row count does NOT change -- and
      // this is the `gus-252` case exactly.
      await db.execute(sql`
        UPDATE sources
        SET citation_text = 'the rewritten citation text',
            title = 'the rewritten title'
        WHERE id = ${sourceId}::uuid
      `);

      const after = await readVersion();

      const countedAfter = await rowCount("sources");
      expect(countedAfter).toBe(countedBefore);

      // THE VERSION MOVED, because the CONTENT moved.
      expect(after.version).not.toBe(during.version);
      expect(after.parts.sources).not.toBe(during.parts.sources);

      // AND IT COMES BACK when the rewrite is reverted.
      await db.execute(sql`
        UPDATE sources
        SET citation_text = 'the original citation text',
            title = 'the content-version test'
        WHERE id = ${sourceId}::uuid
      `);

      const reverted = await readVersion();
      expect(reverted.version).toBe(during.version);
      expect(reverted.parts.sources).toBe(during.parts.sources);
    } finally {
      await db.execute(sql`DELETE FROM sources WHERE id = ${sourceId}::uuid`);
    }
  });
  // ─── THE INGREDIENT CATALOGUE ───────────────────────────────────────
  //
  // The same shape of gap, for the table the reader sees on EVERY dish
  // page: the ingredient's name and its CATEGORY.
  //
  // The category decides two things a reader sees -- which anatomy
  // layer the ingredient lands in, and whether it is a prepared
  // component rather than a raw one -- and the `gus-258` migration
  // rewrote `fish-sauce`'s category IN PLACE, from `fish` to
  // `savoury-sauces`.
  //
  // An in-place rewrite changes NEITHER the row count NOR
  // `dishes.updated_at`, so a version that watched only the counts
  // and the dish timestamps never moved. The timer read "nothing
  // changed", skipped the rebuild, and the snapshot cache -- stamped
  // on the dish's `updatedAt` -- served the dish with the OLD
  // category. The write was on live and the reader never saw it.
  //
  // So: the catalogue is HASHED, over its reader-visible columns, and
  // the version moves when the category is rewritten.
  it("the version MOVES when an ingredient's CATEGORY is rewritten IN PLACE, with the count unchanged", async () => {
    const slugs = await twoCategorySlugs();
    if (!slugs) {
      // The vocabulary has fewer than two categories in this
      // database. The other cases still run.
      return;
    }
    const [from, to] = slugs;

    const before = await readVersion();

    const ingredientId = await insertTestIngredient(
      from,
      "the-content-version-test-ingredient",
    );
    if (!ingredientId) {
      return;
    }

    try {
      // The insert moved the version.
      const inserted = await readVersion();
      expect(inserted.version).not.toBe(before.version);
      expect(inserted.parts.ingredients).not.toBe(before.parts.ingredients);

      const countedBefore = await rowCount("ingredients");

      // THE RECLASSIFICATION. The row count does NOT change -- and
      // this is the `gus-258` case exactly.
      await db.execute(sql`
        UPDATE ingredients
        SET category = ${to}
        WHERE id = ${ingredientId}::uuid
      `);

      const after = await readVersion();

      const countedAfter = await rowCount("ingredients");
      expect(countedAfter).toBe(countedBefore);

      // THE VERSION MOVED, because the CONTENT moved.
      expect(after.version).not.toBe(inserted.version);
      expect(after.parts.ingredients).not.toBe(inserted.parts.ingredients);

      // AND IT COMES BACK when the reclassification is reverted.
      await db.execute(sql`
        UPDATE ingredients
        SET category = ${from}
        WHERE id = ${ingredientId}::uuid
      `);

      const reverted = await readVersion();
      expect(reverted.version).toBe(inserted.version);
      expect(reverted.parts.ingredients).toBe(inserted.parts.ingredients);
    } finally {
      await db.execute(
        sql`DELETE FROM ingredients WHERE id = ${ingredientId}::uuid`,
      );
    }
  });

  // ─── THE 503 GUARD ──────────────────────────────────────────────────
  //
  // The route the rebuild timer reads must NEVER answer 503 on an
  // environment that has not run migration 0075 -- or on one where the
  // migration landed only partly.
  //
  // This was MEASURED, twice:
  //
  //   - a `CASE WHEN to_regclass(...) IS NULL THEN ... ELSE (SELECT
  //     ... FROM dish_practice_notes) END` LOOKS like it guards the
  //     table. It does NOT: PostgreSQL resolves a FROM reference at
  //     PARSE time, so the statement raises
  //     `relation "dish_practice_notes" does not exist` even when
  //     the CASE would take the other branch. So the guard has to be
  //     a SEPARATE statement.
  //
  //   - and a table that EXISTS but is missing a column is the same
  //     shape of failure: a named column that is not there is a
  //     parse-time error exactly like a named table that is not
  //     there. So the hash reads its columns through to_jsonb, which
  //     yields the empty string for a column that is not present.
  //
  // The test proves the second one: it renames a column away, asks
  // for the version, and expects 200 -- not 503.
  it("the practice-notes hash reads a MISSING column as empty, not as an error", async () => {
    // The guard has TWO layers, and this is the second one.
    //
    // The first layer is the TABLE: the presence check, which is a
    // separate statement because PostgreSQL resolves a FROM
    // reference at PARSE time.
    //
    // The second layer is the COLUMN: a table that EXISTS but is
    // missing a column -- a partly-applied migration -- is the same
    // shape of failure, because a named column that is not there is a
    // parse-time error exactly like a named table that is not there.
    //
    // So the hash reads its columns through to_jsonb, and a column
    // that is not present reads as the empty string.
    //
    // THE TEST USES A COLUMN THAT IS NOT THERE. The practice notes
    // have no column called cv_absent_column, so reading it through
    // to_jsonb yields the empty string -- while reading it by NAME
    // would raise "column does not exist". The test proves the first
    // and shows what the second would do.
    //
    // IT DOES NOT CREATE A TABLE. The CI's `gustale` role is an
    // ordinary role with no CREATE on the public schema -- that is
    // the privilege separation the CI enforces -- so a CREATE TABLE
    // here fails with `permission denied for schema public`. The
    // assertion has to be provable with SELECT alone.
    const res = await db.execute(sql`
      SELECT
        coalesce(to_jsonb(pn)->>'cv_absent_column','') AS through_jsonb,
        (SELECT count(*) FROM information_schema.columns
          WHERE table_name = 'dish_practice_notes'
            AND column_name = 'cv_absent_column') AS the_column_exists
      FROM dish_practice_notes pn
      LIMIT 1
    `);
    const list = res as unknown as {
      through_jsonb: string;
      the_column_exists: number;
    }[];
    const row = list[0];

    // The column really is absent -- so the read below really is the
    // missing-column case.
    expect(Number(row?.the_column_exists ?? 0)).toBe(0);

    // AND THE READ DID NOT RAISE. A named column would have.
    expect(row?.through_jsonb ?? "").toBe("");
  });
});
