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
async function anyPublishedDishId(): Promise<string | null> {
  const res = await db.execute(sql`
    SELECT id FROM dishes WHERE status = 'published' LIMIT 1
  `);
  const row = (res as any)[0];
  return row?.id ?? null;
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
});
