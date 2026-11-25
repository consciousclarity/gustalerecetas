/**
 * The archival-cover race, and the lock that closes it.
 *
 * THE RULE
 * An archival scan is an archive's object. Gustale publishes it under the
 * archive's licence, with a credit line and a share-alike obligation, as a
 * GALLERY image -- never as the cover. The rule is enforced in the
 * DATABASE, by two triggers that guard the two directions:
 *
 *   * `gus_media_attachments_reject_archival_cover` refuses an INSERT or
 *     UPDATE of `media_attachments` that makes a scan a cover.
 *   * `gus_media_reject_becoming_archival_cover` refuses an UPDATE of
 *     `media` that turns an already-attached cover into a scan.
 *
 * THE BUG THESE TESTS EXIST FOR
 * The two triggers read and write the same media row, so they must
 * serialise. The attachment trigger used to read that row with a PLAIN
 * SELECT. Under READ COMMITTED a plain SELECT reads the last COMMITTED
 * version of the row, so it could not see a concurrent, uncommitted UPDATE
 * that was turning the row into a scan. The two sessions could therefore
 * both pass their own trigger, and the result was an archival scan
 * attached as a cover -- the exact thing the rule forbids.
 *
 * That was MEASURED, not theorised: with the plain SELECT, one session
 * read `is_scan = false` while the other held an uncommitted scan-ness
 * change, and BOTH sides committed. This file is that measurement, kept
 * as a regression test.
 *
 * THE FIX
 * The attachment trigger now takes `FOR NO KEY UPDATE` on the media row --
 * the same lock mode an ordinary UPDATE of that row takes implicitly, so
 * the two triggers share one lock and conflict by construction. Every path
 * takes the media row lock FIRST and only reads afterwards, so the
 * wait-for graph for one media row has a single resource and cannot
 * deadlock.
 *
 * THE TESTS
 * Test A is the updater-first interleaving: the one that was open. It
 * asserts that the attaching session BLOCKS (the lock is really taken),
 * and then that the insert is refused with a check_violation.
 *
 * Test B is the attacher-first interleaving: the other direction.
 *
 * Test C is a randomised stress run over both orderings.
 *
 * Test D asserts the rule still holds in the ordinary cases, so a fix
 * that simply disabled the trigger would fail here.
 *
 * Test E asserts the index the trigger's lookup needs exists, and that
 * the planner uses it.
 *
 * These tests need a database with migration 0072 applied. They are
 * SKIPPED when the trigger functions are absent, so the suite still runs
 * on a database that has not had 0072 applied yet.
 */

import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

const SCAN_STATEMENT = "https://creativecommons.org/licenses/by-sa/3.0/";

/** Two SEPARATE pools: one pool would share a connection and there would be no race. */
let sqlA: ReturnType<typeof postgres>;
let sqlB: ReturnType<typeof postgres>;

const url = process.env.DATABASE_URL;

async function hasArchivalTriggers(): Promise<boolean> {
  if (!url) return false;
  const probe = postgres(url, { max: 1, connect_timeout: 5 });
  try {
    const rows = await probe<{ n: number }[]>`
      SELECT count(*)::int AS n
        FROM pg_proc p
        JOIN pg_namespace ns ON ns.oid = p.pronamespace
       WHERE ns.nspname = 'public'
         AND p.proname IN (
           'gus_media_attachments_reject_archival_cover',
           'gus_media_reject_becoming_archival_cover'
         )`;
    return (rows[0]?.n ?? 0) === 2;
  } catch {
    return false;
  } finally {
    await probe.end({ timeout: 1 });
  }
}

/**
 * Is migration 0072 applied to the database this suite is pointed at?
 *
 * This is resolved at MODULE LOAD, not in beforeAll: `it.skipIf(...)` is
 * evaluated during collection, which happens before any beforeAll hook
 * runs, so a value computed in beforeAll would still be false when the
 * skip decision is made.
 */
const triggerAvailable = await hasArchivalTriggers();
const createdMediaIds: string[] = [];

/** A media row with no rights fields at all: NOT an archival scan. */
async function createPlainMedia(): Promise<string> {
  const id = randomUUID();
  createdMediaIds.push(id);
  await sqlA`
    INSERT INTO public.media (id, storage_key, mime_type, byte_size)
    VALUES (${id}, ${`test/${id}.jpg`}, 'image/jpeg', 1024)`;
  return id;
}

/** Make the row an archival scan by giving it a licence statement. */
async function makeScan(id: string): Promise<void> {
  await sqlA`
    UPDATE public.media SET rights_statement = ${SCAN_STATEMENT} WHERE id = ${id}`;
}

/**
 * The invariant the whole file exists for: no archival scan may be
 * attached as a cover. Checked on a fresh connection so it sees what
 * actually committed, not what a transaction believes.
 */
async function archivalCovers(): Promise<number> {
  const rows = await sqlA<{ n: number }[]>`
    SELECT count(*)::int AS n
      FROM public.media_attachments ma
      JOIN public.media m ON m.id = ma.media_id
     WHERE ma.role = 'cover'
       AND public.gus_media_is_archival_scan(m)`;
  return rows[0]?.n ?? 0;
}

/**
 * A promise that reports whether it is still pending after `ms`.
 *
 * This is the blocking assertion. Before the fix the attaching session's
 * insert RESOLVED immediately (the plain SELECT did not wait for the
 * other session's lock), so "still pending" was false. After the fix it
 * is still pending until the other session commits.
 */
function pendingProbe(promise: Promise<unknown>) {
  const state = { settled: false, error: undefined as unknown };
  const tracked = promise.then(
    () => {
      state.settled = true;
    },
    (error) => {
      state.settled = true;
      state.error = error;
    },
  );
  return { state, tracked };
}

/** Wait until the probe has settled, or the deadline passes. */
async function waitForSettle(
  probe: { state: { settled: boolean } },
  ms: number,
): Promise<void> {
  const deadline = Date.now() + ms;
  while (!probe.state.settled && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

beforeAll(async () => {
  if (!url) return;
  if (!triggerAvailable) return;
  sqlA = postgres(url, { max: 1, idle_timeout: 5 });
  sqlB = postgres(url, { max: 1, idle_timeout: 5 });
});

afterEach(async () => {
  if (!triggerAvailable) return;
  // Clear any attachment the test left behind, then the media rows.
  for (const id of createdMediaIds) {
    await sqlA`DELETE FROM public.media_attachments WHERE media_id = ${id}`;
    await sqlA`DELETE FROM public.media WHERE id = ${id}`;
  }
  createdMediaIds.length = 0;
});

afterAll(async () => {
  if (!triggerAvailable) return;
  await sqlA.end({ timeout: 2 });
  await sqlB.end({ timeout: 2 });
});

describe("the archival-cover race", () => {
  it.skipIf(!triggerAvailable)(
    "A: attaching a cover while another session turns the row into a scan is refused",
    async () => {
      const mediaId = await createPlainMedia();

      // Session B: turn the row into a scan, and DO NOT COMMIT.
      // postgres.js: `sql.begin(cb)` commits when cb returns, so the
      // transaction is held open explicitly here with `begin()` and
      // `COMMIT` -- otherwise B could not commit while A is blocked.
      await sqlB`BEGIN`;
      await sqlB`
        UPDATE public.media SET rights_statement = ${SCAN_STATEMENT}
         WHERE id = ${mediaId}`;

      try {
        // Session A: attach the row as a cover. With the lock in place
        // this MUST BLOCK, because B holds the media row lock.
        const insert = sqlA`
          INSERT INTO public.media_attachments
                 (media_id, target_type, target_id, role)
          VALUES (${mediaId}, 'dish', ${randomUUID()}, 'cover')`;
        const probe = pendingProbe(insert);

        await new Promise((resolve) => setTimeout(resolve, 500));
        expect(
          probe.state.settled,
          "the attach did not block on the media row lock -- the trigger is " +
            "reading the row without a lock and the race is open",
        ).toBe(false);

        // Now let B commit. A must wake up, re-read the row's NEW
        // version, see the scan, and refuse.
        await sqlB`COMMIT`;
        await waitForSettle(probe, 5000);

        expect(probe.state.settled, "the attach never finished").toBe(true);
        expect(probe.state.error).toBeDefined();
        expect(String((probe.state.error as Error).message)).toMatch(
          /archival scan cannot be attached as a cover/i,
        );
      } finally {
        await sqlB`ROLLBACK`;
      }

      // The invariant: no archival scan is attached as a cover.
      expect(await archivalCovers()).toBe(0);
    },
  );

  it.skipIf(!triggerAvailable)(
    "B: turning an attached cover into a scan is refused",
    async () => {
      const mediaId = await createPlainMedia();

      // Session A: attach the row as a cover, and DO NOT COMMIT.
      await sqlA`BEGIN`;
      await sqlA`
        INSERT INTO public.media_attachments
               (media_id, target_type, target_id, role)
        VALUES (${mediaId}, 'dish', ${randomUUID()}, 'cover')`;

      try {
        // Session B: turn the row into a scan. It must BLOCK on the
        // media row lock that A now holds.
        const update = sqlB`
          UPDATE public.media SET rights_statement = ${SCAN_STATEMENT}
           WHERE id = ${mediaId}`;
        const probe = pendingProbe(update);

        await new Promise((resolve) => setTimeout(resolve, 500));
        expect(
          probe.state.settled,
          "the update did not block on the media row lock -- the cover " +
            "could become a scan underneath its own attachment",
        ).toBe(false);

        // A commits; B wakes up, sees the committed cover, and refuses.
        await sqlA`COMMIT`;
        await waitForSettle(probe, 5000);

        expect(probe.state.settled, "the update never finished").toBe(true);
        expect(probe.state.error).toBeDefined();
        expect(String((probe.state.error as Error).message)).toMatch(
          /cannot become an archival scan/i,
        );
      } finally {
        await sqlA`ROLLBACK`;
      }

      expect(await archivalCovers()).toBe(0);
    },
  );

  it.skipIf(!triggerAvailable)(
    "C: under randomised interleavings an archival scan never ends up as a cover",
    async () => {
      const runs = 25;

      for (let i = 0; i < runs; i += 1) {
        const mediaId = await createPlainMedia();

        const attach = sqlA`
          INSERT INTO public.media_attachments
                 (media_id, target_type, target_id, role)
          VALUES (${mediaId}, 'dish', ${randomUUID()}, 'cover')`;
        const scan = sqlB`
          UPDATE public.media SET rights_statement = ${SCAN_STATEMENT}
           WHERE id = ${mediaId}`;

        const settled = await Promise.allSettled([attach, scan]);

        // The scan statement is unconditional, so at least one side must
        // lose. Both succeeding is the bug.
        const bothSucceeded =
          settled[0].status === "fulfilled" &&
          settled[1].status === "fulfilled";
        expect(
          bothSucceeded,
          `both the attach and the scan succeeded on iteration ${i}: ` +
            "an archival scan was attached as a cover",
        ).toBe(false);

        expect(await archivalCovers()).toBe(0);

        await sqlA`DELETE FROM public.media_attachments WHERE media_id = ${mediaId}`;
        createdMediaIds.length = 0;
      }
    },
  );

  it.skipIf(!triggerAvailable)(
    "D: the ordinary cases still behave (a fix that disabled the trigger would fail here)",
    async () => {
      const plainId = await createPlainMedia();
      const scanId = await createPlainMedia();
      await makeScan(scanId);

      // A plain (non-scan) row may still be attached as a cover.
      await expect(
        sqlA`
          INSERT INTO public.media_attachments
                 (media_id, target_type, target_id, role)
          VALUES (${plainId}, 'dish', ${randomUUID()}, 'cover')`,
      ).resolves.toBeDefined();

      // A scan may still be attached as a GALLERY image.
      await expect(
        sqlA`
          INSERT INTO public.media_attachments
                 (media_id, target_type, target_id, role)
          VALUES (${scanId}, 'dish', ${randomUUID()}, 'gallery')`,
      ).resolves.toBeDefined();

      // But a scan may NOT be attached as a cover.
      await expect(
        sqlA`
          INSERT INTO public.media_attachments
                 (media_id, target_type, target_id, role)
          VALUES (${scanId}, 'dish', ${randomUUID()}, 'cover')`,
      ).rejects.toThrow(/archival scan cannot be attached as a cover/i);
    },
  );

  it.skipIf(!triggerAvailable)(
    "E: the trigger's lookup uses an index on media_attachments(media_id, role)",
    async () => {
      const exists = await sqlA<{ n: number }[]>`
        SELECT count(*)::int AS n
          FROM pg_indexes
         WHERE schemaname = 'public'
           AND tablename = 'media_attachments'
           AND indexname = 'media_attachments_media_role_idx'`;
      expect(exists[0]?.n ?? 0, "the index the trigger needs is missing").toBe(
        1,
      );

      // With seqscan disabled the planner must choose the index even on a
      // tiny table, so the assertion is deterministic. Without the SET,
      // a 3-row table is cheaper to seq scan and the planner is RIGHT to
      // ignore the index -- so the SET is what makes this a test of the
      // index rather than of the table's size.
      await sqlA`SET enable_seqscan = off`;
      const plan = await sqlA.unsafe(
        "EXPLAIN (COSTS OFF) SELECT 1 FROM public.media_attachments WHERE media_id = $1 AND role = 'cover'",
        [randomUUID()],
      );
      await sqlA`SET enable_seqscan = on`;
      expect(JSON.stringify(plan)).toContain(
        "media_attachments_media_role_idx",
      );
    },
  );
});
