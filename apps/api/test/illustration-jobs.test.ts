/**
 * THE ILLUSTRATION JOB SERVICE, AGAINST THE REAL DATABASE.
 *
 * These are the SAFETY proofs of Phase C, and they are the ones that
 * cannot be checked by reading the code:
 *
 *   1. A COMPLETED GENERATION IS NEVER REPEATED. The same brief, twice,
 *      makes ONE provider call.
 *   2. A FAILED REPLACEMENT RETAINS THE LAST APPROVED ASSET. The
 *      reader's picture does not change when a new one fails.
 *   3. A REPLACEMENT INVALIDATES THE OLD ANNOTATIONS. The parts are
 *      marked `needs_review` and their asset version is cleared, so a
 *      stale coordinate cannot render on a new picture.
 *   4. A ROLLBACK RESTORES THE PREVIOUS PICTURE -- and does NOT
 *      un-invalidate the annotations, because the reviewer may have
 *      moved them while the newer picture was live.
 *   5. EVERY WRITE LEAVES AN `edit_history` ROW.
 *
 * THE MINIMAX TRANSPORT IS MOCKED. The suite makes NO network call and
 * NO paid API call. The transport is injected, so the test proves the
 * SERVICE's behaviour rather than the provider's.
 *
 * The database is the CI-shaped scratch database. The suite NEVER runs
 * against production: `test/setup.ts` refuses the live database's name
 * outright.
 */

import { randomUUID } from "node:crypto";
import {
  anatomyIllustrationJobs,
  db,
  dishAnatomyParts,
  dishes,
  editHistory,
  media,
} from "@gustale/db";
import { and, eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as authModule from "../src/auth.js";
import {
  approveIllustration,
  findApprovedMedia,
  generateIllustration,
  listAnnotationsForMedia,
  rejectIllustration,
  rollbackIllustration,
  saveAnnotations,
} from "../src/lib/illustration-jobs.js";
import { PROMPT_MAX_CHARS } from "../src/lib/illustration-prompt.js";
import { buildServer } from "../src/server.js";

/**
 * THE `defined()` HELPER.
 *
 * `expect(row).toBeDefined()` followed by `row!.field` promises the
 * row is there -- but the `!` makes TypeScript believe it, so when
 * the promise is broken the test dies with `Cannot read properties
 * of undefined` instead of saying which assertion failed.
 *
 * `defined()` makes the promise CHECKED.
 */
function defined<T>(value: T | null | undefined, what = "value"): T {
  expect(value, `expected ${what} to be defined`).toBeDefined();
  expect(value, `expected ${what} to be defined`).not.toBeNull();
  return value as T;
}

/**
 * THE `oneRow()` HELPER.
 *
 * A test that reads `rows[0]!.status` promises there is a first row.
 * If there is not, TypeScript believes the promise and the test fails
 * with `Cannot read properties of undefined` -- a message that says
 * nothing about what was actually wrong.
 *
 * `oneRow()` makes the promise CHECKED, so the failure names the thing
 * that was missing.
 */
function oneRow<T>(rows: T[]): T {
  expect(rows.length, "expected at least one row").toBeGreaterThan(0);
  const row = rows[0];
  expect(row, "expected a first row").toBeDefined();
  return row as T;
}

const mockGetSession = vi.spyOn(authModule.auth.api, "getSession");

const ADMIN = {
  id: "test-admin-phasec",
  email: "admin-phasec@example.invalid",
  name: "Phase C Admin",
  emailVerified: true,
  role: "admin" as const,
  displayName: "Phase C Admin",
};

const CONTRIBUTOR = {
  id: "test-contributor-phasec",
  email: "contributor-phasec@example.invalid",
  name: "Phase C Contributor",
  emailVerified: true,
  role: "contributor" as const,
  displayName: "Phase C Contributor",
};

function asAdmin(): void {
  mockGetSession.mockResolvedValue({
    user: ADMIN,
    session: {
      id: "s",
      userId: ADMIN.id,
      expiresAt: new Date(),
      token: "t",
      ipAddress: null,
      userAgent: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  } as never);
}

function asContributor(): void {
  mockGetSession.mockResolvedValue({
    user: CONTRIBUTOR,
    session: {
      id: "s",
      userId: CONTRIBUTOR.id,
      expiresAt: new Date(),
      token: "t",
      ipAddress: null,
      userAgent: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  } as never);
}

/** A 1x1 PNG, so the "image" the mocked provider returns is real. */
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const BRIEF = {
  preparation: "Laksa, Singapore",
  servingMoment: "at the table, in the bowl it is served in",
  vessel: "a deep ceramic bowl",
  angle: "directly overhead",
  visibleComponents: ["coconut broth", "rice noodles", "prawn", "tofu puffs"],
  exclusions: ["chopsticks", "hands"],
  scopeCaption: "An illustration of laksa as it is served in Singapore.",
  aspectRatio: "1:1" as const,
};

/** A second brief, so the two briefs hash differently. */
const BRIEF_2 = {
  ...BRIEF,
  visibleComponents: [...BRIEF.visibleComponents, "bean sprouts"],
};

/**
 * A mocked MiniMax: the generation call, then the image download.
 */
function mockProvider(): { fetchImpl: typeof fetch; calls: () => number } {
  let calls = 0;
  const fetchImpl = (async (url: string | URL | Request) => {
    const href = typeof url === "string" ? url : url.toString();
    if (href.includes("image_generation")) {
      calls += 1;
      return new Response(
        JSON.stringify({
          id: "img_mock",
          data: { image_urls: ["https://example.invalid/signed.png"] },
          base_resp: { status_code: 0, status_msg: "success" },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(TINY_PNG, {
      status: 200,
      headers: { "content-type": "image/png" },
    });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls: () => calls };
}

/**
 * A MOCKED MINIMAX WHOSE FIRST CALL BLOCKS.
 *
 * The ordinary mock returns instantly, so the first request finishes
 * before the second one starts -- and the race never happens. This one
 * holds the first generation call open until the test releases it, so
 * the second request genuinely arrives while the first is mid-flight.
 *
 * THAT IS THE ONLY WAY TO TEST THE RACE. A test that fires two
 * requests at a mock that answers immediately proves nothing: the
 * second request just sees a finished job and dedupes.
 */
function mockBlockingProvider(): {
  fetchImpl: typeof fetch;
  calls: () => number;
  release: () => void;
  reached: () => Promise<void>;
} {
  let calls = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let signal!: () => void;
  const arrived = new Promise<void>((resolve) => {
    signal = resolve;
  });

  const fetchImpl = (async (url: string | URL | Request) => {
    const href = typeof url === "string" ? url : url.toString();
    if (href.includes("image_generation")) {
      calls += 1;
      if (calls === 1) {
        // The FIRST call waits. The second request runs while this is
        // still open.
        signal();
        await gate;
      }
      return new Response(
        JSON.stringify({
          id: "img_mock",
          data: { image_urls: ["https://example.invalid/signed.png"] },
          base_resp: { status_code: 0, status_msg: "success" },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(TINY_PNG, {
      status: 200,
      headers: { "content-type": "image/png" },
    });
  }) as unknown as typeof fetch;

  return {
    fetchImpl,
    calls: () => calls,
    release,
    reached: () => arrived,
  };
}

/**
 * AN IN-MEMORY OBJECT STORE.
 *
 * The suite must not need a running MinIO: the proofs here are about
 * the SERVICE's behaviour -- the idempotency, the invalidation, the
 * audit trail -- and not about whether S3 works.
 */
const storedObjects = new Map<string, Buffer>();
const memoryStorage = {
  async put(bucket: string, key: string, bytes: Buffer): Promise<void> {
    storedObjects.set(`${bucket}/${key}`, bytes);
  },
};

/** A provider whose generation FAILS. */
function mockFailingProvider(): { fetchImpl: typeof fetch } {
  const fetchImpl = (async () =>
    new Response("insufficient balance", {
      status: 429,
      headers: { "content-type": "text/plain" },
    })) as unknown as typeof fetch;
  return { fetchImpl };
}

let app: FastifyInstance;
const cleanupDishIds: string[] = [];
const cleanupMediaIds: string[] = [];
const cleanupJobIds: string[] = [];

beforeAll(async () => {
  app = await buildServer();
});

afterAll(async () => {
  if (cleanupJobIds.length > 0) {
    await db
      .delete(anatomyIllustrationJobs)
      .where(inArray(anatomyIllustrationJobs.id, cleanupJobIds));
  }
  if (cleanupMediaIds.length > 0) {
    await db
      .delete(dishAnatomyParts)
      .where(inArray(dishAnatomyParts.mediaId, cleanupMediaIds));
    await db.delete(media).where(inArray(media.id, cleanupMediaIds));
  }
  if (cleanupDishIds.length > 0) {
    await db
      .delete(editHistory)
      .where(
        and(
          eq(editHistory.targetType, "dish"),
          inArray(editHistory.targetId, cleanupDishIds),
        ),
      );
    await db.delete(dishes).where(inArray(dishes.id, cleanupDishIds));
  }
  await app.close();
  mockGetSession.mockRestore();
});

/** Create a dish to illustrate. */
async function makeDish(name = "Phase C Test Dish"): Promise<{
  id: string;
  slug: string;
}> {
  const slug = `phasec-${randomUUID().slice(0, 8)}`;
  const inserted = await db
    .insert(dishes)
    .values({ canonicalName: name, slug, status: "published" })
    .returning({ id: dishes.id, slug: dishes.slug });
  const dish = inserted[0];
  if (!dish) throw new Error("could not create the test dish");
  cleanupDishIds.push(dish.id);
  return dish;
}

// =====================================================================
// THE TESTS
// =====================================================================

describe("the illustration job service", () => {
  // ── 1. THE IDEMPOTENCY CONTRACT ─────────────────────────────────────
  it("NEVER repeats a completed generation for the same brief", async () => {
    const dish = await makeDish("Idempotency");
    const provider = mockProvider();

    const first = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });

    expect(first.generated).toBe(true);
    expect(first.deduplicated).toBe(false);
    expect(provider.calls()).toBe(1);

    // The SAME brief again -- the double-click, the retry, the rebuild.
    const second = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });

    expect(second.deduplicated).toBe(true);
    expect(second.generated).toBe(false);
    // THE POINT: still ONE provider call.
    expect(provider.calls()).toBe(1);
    expect(second.job.id).toBe(first.job.id);
    expect(second.job.assetMediaId).toBe(first.job.assetMediaId);
    cleanupJobIds.push(first.job.id);
    if (first.job.assetMediaId) cleanupMediaIds.push(first.job.assetMediaId);
  });

  // ── 1b. THE CONCURRENT CASE ─────────────────────────────────────────
  //
  // The sequential dedupe above is the easy half. The hard half is two
  // editors hitting "Generate" at the SAME moment, or one editor
  // double-clicking fast enough that the second request is still in
  // flight when the first one has created the job row.
  //
  // The window is real: between "look for the job" and "insert the
  // job" there is a round trip to the database, and between that and
  // "call MiniMax" there is another. Two requests in that window both
  // find nothing.
  //
  // What MUST be true afterwards:
  //
  //   1. There is ONE job row. The ledger is one row per brief, and
  //      the UNIQUE constraint is what enforces it -- but a constraint
  //      that raises an error is not the same as a constraint that
  //      DEDUPLICATES. The loser of the race must get the winner's
  //      row, not a 500.
  //
  //   2. The provider was called ONCE. Two calls means the reader's
  //      money was spent twice for one picture.
  it("TWO CONCURRENT requests make ONE provider call and ONE job row", async () => {
    const dish = await makeDish("Concurrency");
    const provider = mockBlockingProvider();

    // The FIRST request starts and BLOCKS inside the provider call.
    const first = generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });

    // Wait until the first request is genuinely inside the provider
    // call -- that is the moment the race window is open.
    await provider.reached();

    // Now the SECOND request, while the first is still in flight.
    const second = generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });

    // Let the first call finish.
    provider.release();

    const [a, b] = await Promise.all([first, second]);

    // BOTH resolve. Neither throws -- a duplicate click is not an
    // error the editor should have to understand.
    expect(a.job.id).toBe(b.job.id);

    // THE POINT: ONE provider call, not two. Two calls means the
    // reader's money was spent twice for one picture.
    expect(provider.calls()).toBe(1);

    // And ONE row in the ledger.
    const rows = await db
      .select({ id: anatomyIllustrationJobs.id })
      .from(anatomyIllustrationJobs)
      .where(eq(anatomyIllustrationJobs.dishId, dish.id));
    expect(rows).toHaveLength(1);
    cleanupJobIds.push(a.job.id);
    if (a.job.assetMediaId) cleanupMediaIds.push(a.job.assetMediaId);
  });

  it("makes a NEW call when the brief actually changes", async () => {
    const dish = await makeDish("A Different Brief");
    const provider = mockProvider();

    const first = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });

    const second = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF_2,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });

    expect(provider.calls()).toBe(2);
    expect(second.job.id).not.toBe(first.job.id);
    cleanupJobIds.push(first.job.id, second.job.id);
    for (const id of [first.job.assetMediaId, second.job.assetMediaId]) {
      if (id) cleanupMediaIds.push(id);
    }
  });

  it("keeps ONE job row per brief", async () => {
    const dish = await makeDish("One Row Per Brief");
    const provider = mockProvider();

    await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });

    const rows = await db
      .select({ id: anatomyIllustrationJobs.id })
      .from(anatomyIllustrationJobs)
      .where(eq(anatomyIllustrationJobs.dishId, dish.id));
    expect(rows.length).toBe(1);
    cleanupJobIds.push(oneRow(rows).id);
    const mediaRows = await db
      .select({ id: media.id })
      .from(media)
      .where(eq(media.isAiIllustration, true));
    for (const row of mediaRows) cleanupMediaIds.push(row.id);
  });

  // ── 2. THE FAILURE CONTRACT ─────────────────────────────────────────
  it("a FAILED replacement RETAINS the last approved asset", async () => {
    const dish = await makeDish("Failed Replacement");
    const provider = mockProvider();

    // A good generation, approved.
    const good = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(good.job.id);
    if (good.job.assetMediaId) cleanupMediaIds.push(good.job.assetMediaId);

    await approveIllustration({
      jobId: good.job.id,
      userId: ADMIN.id,
      scopeCaption: BRIEF.scopeCaption,
      altText: "An illustration of laksa.",
    });

    const approvedBefore = await findApprovedMedia(dish.id);
    expect(approvedBefore?.mediaId).toBe(good.job.assetMediaId);

    // A DIFFERENT brief, whose generation FAILS.
    const failing = mockFailingProvider();
    await expect(
      generateIllustration({
        dishId: dish.id,
        dishSlug: dish.slug,
        preparationKey: "default",
        brief: BRIEF_2,
        userId: ADMIN.id,
        apiKey: "test-key",
        fetchImpl: failing.fetchImpl,
        liveGenerationAllowed: true,
        storage: memoryStorage,
      }),
    ).rejects.toThrow();

    // THE POINT: the reader's picture did not change.
    const approvedAfter = await findApprovedMedia(dish.id);
    expect(approvedAfter?.mediaId).toBe(approvedBefore?.mediaId);
    expect(approvedAfter?.mediaId).toBe(good.job.assetMediaId);

    // And the failed job says why.
    const failedRows = await db
      .select()
      .from(anatomyIllustrationJobs)
      .where(eq(anatomyIllustrationJobs.dishId, dish.id));
    const failed = failedRows.find((r) => r.status === "failed");
    expect(failed).toBeDefined();
    expect(defined(failed, "the failed job").errorCode).toBe("quota_exceeded");
    cleanupJobIds.push(defined(failed, "the failed job").id);
  });

  it("a failed job never points at an approved asset", async () => {
    const dish = await makeDish("A Failed Job Points Nowhere");
    const failing = mockFailingProvider();

    await expect(
      generateIllustration({
        dishId: dish.id,
        dishSlug: dish.slug,
        preparationKey: "default",
        brief: BRIEF,
        userId: ADMIN.id,
        apiKey: "test-key",
        fetchImpl: failing.fetchImpl,
        liveGenerationAllowed: true,
        storage: memoryStorage,
      }),
    ).rejects.toThrow();

    const rows = await db
      .select()
      .from(anatomyIllustrationJobs)
      .where(eq(anatomyIllustrationJobs.dishId, dish.id));
    expect(rows.length).toBe(1);
    expect(oneRow(rows).status).toBe("failed");
    expect(oneRow(rows).approvedMediaId).toBeNull();
    expect(oneRow(rows).assetMediaId).toBeNull();
    cleanupJobIds.push(oneRow(rows).id);
  });

  it("refuses to generate when live generation is disabled", async () => {
    const dish = await makeDish("Generation Disabled");
    const provider = mockProvider();

    await expect(
      generateIllustration({
        dishId: dish.id,
        dishSlug: dish.slug,
        preparationKey: "default",
        brief: BRIEF,
        userId: ADMIN.id,
        apiKey: "test-key",
        fetchImpl: provider.fetchImpl,
        liveGenerationAllowed: false,
        storage: memoryStorage,
      }),
    ).rejects.toThrow(/disabled/i);

    // No provider call was made.
    expect(provider.calls()).toBe(0);
  });

  // ── 3. THE INVALIDATION CONTRACT ────────────────────────────────────
  it("a REPLACEMENT invalidates the old annotations until re-confirmed", async () => {
    const dish = await makeDish("Invalidation");
    const provider = mockProvider();

    const first = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(first.job.id);
    if (first.job.assetMediaId) cleanupMediaIds.push(first.job.assetMediaId);

    await approveIllustration({
      jobId: first.job.id,
      userId: ADMIN.id,
      scopeCaption: BRIEF.scopeCaption,
      altText: "An illustration of laksa.",
    });

    // Two annotations on the approved picture.
    await saveAnnotations({
      dishId: dish.id,
      mediaId: defined(first.job.assetMediaId, "the asset media id"),
      userId: ADMIN.id,
      annotations: [
        {
          number: 1,
          xPct: 25,
          yPct: 30,
          label: "Coconut broth",
          labelZh: null,
          whatItDoes: "The liquid the dish is named for.",
          componentRef: "coconut-milk",
          citationId: null,
        },
        {
          number: 2,
          xPct: 70,
          yPct: 60,
          label: "Prawn",
          labelZh: null,
          whatItDoes: "The shellfish.",
          componentRef: "prawn",
          citationId: null,
        },
      ],
    });

    const before = await listAnnotationsForMedia(
      defined(first.job.assetMediaId, "the asset media id"),
    );
    expect(before.length).toBe(2);
    expect(before.every((a) => a.reviewState === "approved")).toBe(true);

    // A SECOND picture is generated and approved.
    const second = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF_2,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(second.job.id);
    if (second.job.assetMediaId) cleanupMediaIds.push(second.job.assetMediaId);

    const approval = await approveIllustration({
      jobId: second.job.id,
      userId: ADMIN.id,
      scopeCaption: BRIEF_2.scopeCaption,
      altText: "An illustration of laksa.",
    });

    // THE POINT: the old parts are invalidated.
    expect(approval.invalidatedPartIds.length).toBe(2);

    const after = await listAnnotationsForMedia(
      defined(first.job.assetMediaId, "the asset media id"),
    );
    expect(after.length).toBe(2);
    expect(after.every((a) => a.reviewState === "needs_review")).toBe(true);
    // And their asset version is CLEARED, so a version comparison can
    // never match them against the new picture.
    expect(after.every((a) => a.assetVersion === null)).toBe(true);
  });

  it("re-confirming an annotation against the current image clears the flag", async () => {
    const dish = await makeDish("Reconfirm");
    const provider = mockProvider();

    const first = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(first.job.id);
    if (first.job.assetMediaId) cleanupMediaIds.push(first.job.assetMediaId);
    await approveIllustration({
      jobId: first.job.id,
      userId: ADMIN.id,
      scopeCaption: BRIEF.scopeCaption,
      altText: "x",
    });
    await saveAnnotations({
      dishId: dish.id,
      mediaId: defined(first.job.assetMediaId, "the asset media id"),
      userId: ADMIN.id,
      annotations: [
        {
          number: 1,
          xPct: 25,
          yPct: 30,
          label: "Coconut broth",
          labelZh: null,
          whatItDoes: null,
          componentRef: "coconut-milk",
          citationId: null,
        },
      ],
    });

    const second = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF_2,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(second.job.id);
    if (second.job.assetMediaId) cleanupMediaIds.push(second.job.assetMediaId);
    await approveIllustration({
      jobId: second.job.id,
      userId: ADMIN.id,
      scopeCaption: BRIEF_2.scopeCaption,
      altText: "x",
    });

    const stale = await listAnnotationsForMedia(
      defined(first.job.assetMediaId, "the asset media id"),
    );
    expect(stale[0]?.reviewState).toBe("needs_review");

    // Re-confirming against the CURRENT picture approves it again, and
    // stamps the current asset version.
    await saveAnnotations({
      dishId: dish.id,
      mediaId: defined(second.job.assetMediaId, "the asset media id"),
      userId: ADMIN.id,
      annotations: [
        {
          number: 1,
          xPct: 25,
          yPct: 30,
          label: "Coconut broth",
          labelZh: null,
          whatItDoes: null,
          componentRef: "coconut-milk",
          citationId: null,
        },
      ],
    });

    const fresh = await listAnnotationsForMedia(
      defined(second.job.assetMediaId, "the asset media id"),
    );
    expect(oneRow(fresh).reviewState).toBe("approved");
    expect(oneRow(fresh).assetVersion).toBeTruthy();

    // Removing a marker and saving deletes it from the database instead of
    // letting it reappear on reload.
    await saveAnnotations({
      dishId: dish.id,
      mediaId: defined(second.job.assetMediaId, "the asset media id"),
      userId: ADMIN.id,
      annotations: [
        {
          number: 1,
          xPct: 25,
          yPct: 30,
          label: "Coconut broth",
          labelZh: null,
          whatItDoes: null,
          componentRef: "coconut-milk",
          citationId: null,
        },
        {
          number: 2,
          xPct: 60,
          yPct: 40,
          label: "Prawn",
          labelZh: null,
          whatItDoes: null,
          componentRef: "prawn",
          citationId: null,
        },
      ],
    });
    expect(
      (
        await listAnnotationsForMedia(
          defined(second.job.assetMediaId, "the asset media id"),
        )
      ).map((r) => r.number),
    ).toEqual([1, 2]);

    await saveAnnotations({
      dishId: dish.id,
      mediaId: defined(second.job.assetMediaId, "the asset media id"),
      userId: ADMIN.id,
      annotations: [
        {
          number: 1,
          xPct: 25,
          yPct: 30,
          label: "Coconut broth",
          labelZh: null,
          whatItDoes: null,
          componentRef: "coconut-milk",
          citationId: null,
        },
      ],
    });
    expect(
      (
        await listAnnotationsForMedia(
          defined(second.job.assetMediaId, "the asset media id"),
        )
      ).map((r) => r.number),
    ).toEqual([1]);
  });

  // ── 4. THE ROLLBACK CONTRACT ────────────────────────────────────────
  it("a ROLLBACK restores the previous approved picture", async () => {
    const dish = await makeDish("Rollback");
    const provider = mockProvider();

    const first = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(first.job.id);
    if (first.job.assetMediaId) cleanupMediaIds.push(first.job.assetMediaId);
    await approveIllustration({
      jobId: first.job.id,
      userId: ADMIN.id,
      scopeCaption: BRIEF.scopeCaption,
      altText: "x",
    });

    const second = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF_2,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(second.job.id);
    if (second.job.assetMediaId) cleanupMediaIds.push(second.job.assetMediaId);
    await approveIllustration({
      jobId: second.job.id,
      userId: ADMIN.id,
      scopeCaption: BRIEF_2.scopeCaption,
      altText: "x",
    });

    expect((await findApprovedMedia(dish.id))?.mediaId).toBe(
      second.job.assetMediaId,
    );

    const rolled = await rollbackIllustration(dish.id, ADMIN.id);

    expect(rolled.mediaId).toBe(first.job.assetMediaId);
    expect((await findApprovedMedia(dish.id))?.mediaId).toBe(
      first.job.assetMediaId,
    );
  });

  it("a ROLLBACK does NOT un-invalidate the annotations", async () => {
    // The reviewer may have moved the coordinates while the newer
    // picture was live, so a rollback restores the PICTURE and not the
    // editor's confidence in the coordinates.
    const dish = await makeDish("Rollback Annotations");
    const provider = mockProvider();

    const first = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(first.job.id);
    if (first.job.assetMediaId) cleanupMediaIds.push(first.job.assetMediaId);
    await approveIllustration({
      jobId: first.job.id,
      userId: ADMIN.id,
      scopeCaption: BRIEF.scopeCaption,
      altText: "x",
    });
    await saveAnnotations({
      dishId: dish.id,
      mediaId: defined(first.job.assetMediaId, "the asset media id"),
      userId: ADMIN.id,
      annotations: [
        {
          number: 1,
          xPct: 25,
          yPct: 30,
          label: "Coconut broth",
          labelZh: null,
          whatItDoes: null,
          componentRef: "coconut-milk",
          citationId: null,
        },
      ],
    });

    const second = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF_2,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(second.job.id);
    if (second.job.assetMediaId) cleanupMediaIds.push(second.job.assetMediaId);
    await approveIllustration({
      jobId: second.job.id,
      userId: ADMIN.id,
      scopeCaption: BRIEF_2.scopeCaption,
      altText: "x",
    });

    await rollbackIllustration(dish.id, ADMIN.id);

    const parts = await listAnnotationsForMedia(
      defined(first.job.assetMediaId, "the asset media id"),
    );
    expect(parts[0]?.reviewState).toBe("needs_review");
  });

  // ── 5. THE AUDIT CONTRACT ────────────────────────────────────────────
  it("every approval writes an edit_history row", async () => {
    const dish = await makeDish("Audit");
    const provider = mockProvider();

    const job = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(job.job.id);
    if (job.job.assetMediaId) cleanupMediaIds.push(job.job.assetMediaId);

    await approveIllustration({
      jobId: job.job.id,
      userId: ADMIN.id,
      scopeCaption: BRIEF.scopeCaption,
      altText: "x",
    });

    const rows = await db
      .select()
      .from(editHistory)
      .where(
        and(
          eq(editHistory.targetType, "dish"),
          eq(editHistory.targetId, dish.id),
        ),
      );
    const approval = rows.find((r) =>
      JSON.stringify(r.diff ?? {}).includes("illustrationApproved"),
    );
    expect(approval).toBeDefined();
    expect(defined(approval, "the approval audit row").userId).toBe(ADMIN.id);
  });

  it("saving annotations writes an edit_history row", async () => {
    const dish = await makeDish("Audit Annotations");
    const provider = mockProvider();

    const job = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(job.job.id);
    if (job.job.assetMediaId) cleanupMediaIds.push(job.job.assetMediaId);

    await saveAnnotations({
      dishId: dish.id,
      mediaId: defined(job.job.assetMediaId, "the asset media id"),
      userId: ADMIN.id,
      annotations: [
        {
          number: 1,
          xPct: 10,
          yPct: 20,
          label: "Broth",
          labelZh: null,
          whatItDoes: null,
          componentRef: "broth",
          citationId: null,
        },
      ],
    });

    const rows = await db
      .select()
      .from(editHistory)
      .where(
        and(
          eq(editHistory.targetType, "dish"),
          eq(editHistory.targetId, dish.id),
        ),
      );
    expect(
      rows.some((r) =>
        JSON.stringify(r.diff ?? {}).includes("annotationsSaved"),
      ),
    ).toBe(true);
  });

  it("a rollback writes a RESTORE audit row", async () => {
    const dish = await makeDish("Audit Rollback");
    const provider = mockProvider();

    const first = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(first.job.id);
    if (first.job.assetMediaId) cleanupMediaIds.push(first.job.assetMediaId);
    await approveIllustration({
      jobId: first.job.id,
      userId: ADMIN.id,
      scopeCaption: BRIEF.scopeCaption,
      altText: "x",
    });

    const second = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF_2,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(second.job.id);
    if (second.job.assetMediaId) cleanupMediaIds.push(second.job.assetMediaId);
    await approveIllustration({
      jobId: second.job.id,
      userId: ADMIN.id,
      scopeCaption: BRIEF_2.scopeCaption,
      altText: "x",
    });

    await rollbackIllustration(dish.id, ADMIN.id);

    const rows = await db
      .select()
      .from(editHistory)
      .where(
        and(
          eq(editHistory.targetType, "dish"),
          eq(editHistory.targetId, dish.id),
        ),
      );
    const restore = rows.find((r) => r.action === "restore");
    expect(restore).toBeDefined();
  });

  // ── 6. THE ROLE CONTRACT ─────────────────────────────────────────────
  it("the admin routes REFUSE a contributor", async () => {
    asContributor();
    const dish = await makeDish("Role Protected");

    const res = await app.inject({
      method: "GET",
      url: `/api/admin/dishes/${dish.slug}/illustrations`,
    });
    expect(res.statusCode).toBe(403);
  });

  it("the generate route REFUSES a contributor", async () => {
    asContributor();
    const dish = await makeDish("Role Protected Generate");

    const res = await app.inject({
      method: "POST",
      url: `/api/admin/dishes/${dish.slug}/illustrations/generate`,
      payload: { preparationKey: "default", brief: BRIEF },
    });
    expect(res.statusCode).toBe(403);
  });

  it("the annotations route REFUSES a contributor", async () => {
    asContributor();
    const dish = await makeDish("Role Protected Annotations");

    const res = await app.inject({
      method: "PUT",
      url: `/api/admin/dishes/${dish.slug}/illustrations/${randomUUID()}/annotations`,
      payload: { annotations: [] },
    });
    expect(res.statusCode).toBe(403);
  });

  it("the admin routes REFUSE an anonymous reader", async () => {
    mockGetSession.mockResolvedValue(null as never);
    const dish = await makeDish("Role Protected Anonymous");

    const res = await app.inject({
      method: "GET",
      url: `/api/admin/dishes/${dish.slug}/illustrations`,
    });
    expect(res.statusCode).toBe(401);
  });

  it("an ADMIN can read the illustration panel", async () => {
    asAdmin();
    const dish = await makeDish("Admin Can Read");

    const res = await app.inject({
      method: "GET",
      url: `/api/admin/dishes/${dish.slug}/illustrations`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { jobs: unknown[]; generationEnabled: boolean };
    expect(Array.isArray(body.jobs)).toBe(true);
  });

  it("the generate route REJECTS a brief with no components", async () => {
    asAdmin();
    const dish = await makeDish("Bad Brief");

    const res = await app.inject({
      method: "POST",
      url: `/api/admin/dishes/${dish.slug}/illustrations/generate`,
      payload: {
        preparationKey: "default",
        brief: { ...BRIEF, visibleComponents: [] },
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it("the generate route REJECTS a bad aspect ratio", async () => {
    asAdmin();
    const dish = await makeDish("Bad Aspect Ratio");

    const res = await app.inject({
      method: "POST",
      url: `/api/admin/dishes/${dish.slug}/illustrations/generate`,
      payload: {
        preparationKey: "default",
        brief: { ...BRIEF, aspectRatio: "21:9" },
      },
    });
    expect(res.statusCode).toBe(400);
  });

  // ── 7. THE MEDIA ROW ─────────────────────────────────────────────────
  it("the media row records the provenance and does NOT claim to be an archival scan", async () => {
    const dish = await makeDish("Provenance");
    const provider = mockProvider();

    const job = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(job.job.id);
    if (job.job.assetMediaId) cleanupMediaIds.push(job.job.assetMediaId);

    const rows = await db
      .select()
      .from(media)
      .where(eq(media.id, defined(job.job.assetMediaId, "the asset media id")))
      .limit(1);
    const row = oneRow(rows);

    expect(row.isAiIllustration).toBe(true);
    expect(row.assetVersion).toMatch(/^[0-9a-f]{64}$/);
    expect(row.credit).toMatch(/AI-generated/);
    // NOT an archival scan: none of the six rights fields is populated.
    expect(row.rightsStatement).toBeNull();
    expect(row.rightsCredit).toBeNull();
    expect(row.holdingInstitution).toBeNull();
    expect(row.sourceUrl).toBeNull();
    expect(row.rightsTransformations).toBeNull();
    expect(row.rightsShareAlike).toBeNull();

    const provenance = row.provenance as {
      provider: string;
      model: string;
      masterKey: string;
    };
    expect(provenance.provider).toBe("minimax");
    expect(provenance.model).toBe("image-01");
    expect(provenance.masterKey).toMatch(
      /^dishes\/.*\/illustration\/.*\/master\.jpg$/,
    );
  });

  it("the master goes to the PRIVATE bucket and the renditions to the PUBLIC one", async () => {
    const dish = await makeDish("Storage Layout");
    const provider = mockProvider();
    storedObjects.clear();

    const job = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(job.job.id);
    if (job.job.assetMediaId) cleanupMediaIds.push(job.job.assetMediaId);

    const keys = [...storedObjects.keys()];
    // The master is private.
    expect(keys.some((k) => k.includes("/master."))).toBe(true);
    // The renditions are public.
    expect(keys.some((k) => k.includes("illustration-"))).toBe(true);
    // And the two are in DIFFERENT buckets.
    const buckets = new Set(keys.map((k) => k.split("/")[0]));
    expect(buckets.size).toBe(2);
  });

  it("the job records the exact prompt that was sent", async () => {
    const dish = await makeDish("Prompt On Record");
    const provider = mockProvider();

    const job = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(job.job.id);
    if (job.job.assetMediaId) cleanupMediaIds.push(job.job.assetMediaId);

    expect(job.job.prompt).toContain("Laksa, Singapore");
    expect(job.job.prompt).toContain(
      "No text, numerals, arrows, labels, logos or watermark.",
    );
    expect(job.job.promptRevision).toMatch(/^[0-9a-f]{64}$/);
    expect(job.job.model).toBe("image-01");
    expect(job.job.provider).toBe("minimax");
  });

  it("a rejected job is recorded and is not approved", async () => {
    const dish = await makeDish("Rejected");
    const provider = mockProvider();

    const job = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(job.job.id);
    if (job.job.assetMediaId) cleanupMediaIds.push(job.job.assetMediaId);

    await rejectIllustration(
      job.job.id,
      ADMIN.id,
      "the broth is the wrong colour",
    );

    const rows = await db
      .select()
      .from(anatomyIllustrationJobs)
      .where(eq(anatomyIllustrationJobs.id, job.job.id))
      .limit(1);
    expect(oneRow(rows).status).toBe("rejected");
    expect(oneRow(rows).approvedMediaId).toBeNull();
    expect(await findApprovedMedia(dish.id)).toBeNull();
  });

  it("refuses to approve a job that has no asset", async () => {
    const dish = await makeDish("No Asset");
    const failing = mockFailingProvider();

    await expect(
      generateIllustration({
        dishId: dish.id,
        dishSlug: dish.slug,
        preparationKey: "default",
        brief: BRIEF,
        userId: ADMIN.id,
        apiKey: "test-key",
        fetchImpl: failing.fetchImpl,
        liveGenerationAllowed: true,
        storage: memoryStorage,
      }),
    ).rejects.toThrow();

    const rows = await db
      .select()
      .from(anatomyIllustrationJobs)
      .where(eq(anatomyIllustrationJobs.dishId, dish.id))
      .limit(1);
    cleanupJobIds.push(oneRow(rows).id);

    await expect(
      approveIllustration({
        jobId: oneRow(rows).id,
        userId: ADMIN.id,
        scopeCaption: "x",
        altText: "x",
      }),
    ).rejects.toThrow(/no generated asset/i);
  });

  // ── 9. THE LENGTH GUARD ──────────────────────────────────────────────
  //
  // MiniMax `image-01` refuses a prompt of 1500 characters or more with
  // `invalid params, prompt length must be less than 1500` (status 2013).
  // Before this guard existed, that refusal arrived as a PROVIDER ERROR
  // after the job row had been claimed and the attempt counter had been
  // incremented -- so every too-long brief left a failed row behind for
  // an editor to triage, and the failure looked like a fault at MiniMax
  // rather than a fault in the brief.
  //
  // The guard refuses it LOCALLY, and the refusal must be COMPLETE:
  //
  //   1. ZERO provider calls. Nothing is charged.
  //   2. ZERO job rows. Nothing is left behind to triage.
  //   3. A 400 with a code the editor can branch on.
  //   4. A message that says how long the prompt is and what the limit
  //      is, so the editor knows what to shorten.
  it("REFUSES an over-limit brief WITHOUT calling the provider", async () => {
    const dish = await makeDish("Over Limit");
    const provider = mockProvider();

    // A brief whose prompt is over the limit. The preparation field is
    // long enough to push it past 1500 characters, and the brief is
    // otherwise an ordinary one.
    const tooLong = {
      ...BRIEF,
      preparation: "Laksa Lemak ".repeat(200),
    };

    await expect(
      generateIllustration({
        dishId: dish.id,
        dishSlug: dish.slug,
        preparationKey: "default",
        brief: tooLong,
        userId: ADMIN.id,
        apiKey: "test-key",
        fetchImpl: provider.fetchImpl,
        liveGenerationAllowed: true,
        storage: memoryStorage,
      }),
    ).rejects.toThrow();

    // THE POINT: not one call was made.
    expect(provider.calls()).toBe(0);
  });

  it("REFUSES an over-limit brief WITHOUT creating a job row", async () => {
    const dish = await makeDish("Over Limit No Row");
    const provider = mockProvider();

    const tooLong = {
      ...BRIEF,
      preparation: "Laksa Lemak ".repeat(200),
    };

    await expect(
      generateIllustration({
        dishId: dish.id,
        dishSlug: dish.slug,
        preparationKey: "default",
        brief: tooLong,
        userId: ADMIN.id,
        apiKey: "test-key",
        fetchImpl: provider.fetchImpl,
        liveGenerationAllowed: true,
        storage: memoryStorage,
      }),
    ).rejects.toThrow();

    // THE POINT: not one row was written. A failed row would be a
    // ledger entry for a brief that can never be generated, and an
    // editor would have to clear it by hand.
    const rows = await db
      .select()
      .from(anatomyIllustrationJobs)
      .where(eq(anatomyIllustrationJobs.dishId, dish.id));
    expect(rows).toHaveLength(0);
  });

  it("refuses with a 400, a code, and the length -- so the editor can act", async () => {
    const dish = await makeDish("Over Limit Message");
    const provider = mockProvider();

    const tooLong = {
      ...BRIEF,
      preparation: "Laksa Lemak ".repeat(200),
    };

    let caught: unknown;
    try {
      await generateIllustration({
        dishId: dish.id,
        dishSlug: dish.slug,
        preparationKey: "default",
        brief: tooLong,
        userId: ADMIN.id,
        apiKey: "test-key",
        fetchImpl: provider.fetchImpl,
        liveGenerationAllowed: true,
        storage: memoryStorage,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeDefined();
    const error = caught as {
      statusCode?: number;
      code?: string;
      message?: string;
      details?: { promptLength?: number; maxChars?: number };
    };
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe("prompt_too_long");
    // The message must carry the numbers, so the editor does not have to
    // count characters by hand.
    expect(error.message).toMatch(/\d+ characters/);
    expect(error.details?.maxChars).toBe(PROMPT_MAX_CHARS);
    expect(error.details?.promptLength).toBeGreaterThan(PROMPT_MAX_CHARS);
  });

  it("still generates a brief that IS within the limit", async () => {
    // The other half of the contract: the guard must not refuse work
    // that MiniMax would accept. If it did, the pipeline would be
    // broken in the other direction.
    const dish = await makeDish("Within Limit");
    const provider = mockProvider();

    const result = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });

    expect(result.generated).toBe(true);
    expect(provider.calls()).toBe(1);
    cleanupJobIds.push(result.job.id);
    if (result.job.assetMediaId) cleanupMediaIds.push(result.job.assetMediaId);
  });

  // ── 10. EDITING CAPTION AND ALT TEXT ON AN APPROVED DRAWING ──────────
  it("PATCH updates caption and alt text on an approved drawing without invalidating markers", async () => {
    asAdmin();
    const dish = await makeDish("Edit Approved Text");
    const provider = mockProvider();

    const gen = await generateIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(gen.job.id);
    const mediaId = defined(gen.job.assetMediaId, "asset media id");
    cleanupMediaIds.push(mediaId);

    await approveIllustration({
      jobId: gen.job.id,
      userId: ADMIN.id,
      scopeCaption: "An illustration of edit-approved-text.",
      altText: "An illustration of edit-approved-text.",
    });

    await saveAnnotations({
      dishId: dish.id,
      mediaId,
      userId: ADMIN.id,
      annotations: [
        {
          number: 1,
          xPct: 50,
          yPct: 50,
          label: "Broth",
          labelZh: null,
          whatItDoes: "Carries the spice paste.",
          componentRef: "coconut-broth",
          citationId: null,
        },
      ],
    });

    const newCaption =
      "One form of Greek moussaka, from the bottom up: aubergine, potato, minced meat in tomato, and béchamel with grated cheese.";
    const newAlt =
      "A square portion of Greek moussaka on a plate, cut so that its layers show: aubergine, potato, minced meat, and a browned white sauce on top.";

    const res = await app.inject({
      method: "PATCH",
      url: `/api/admin/dishes/${dish.slug}/illustrations/${mediaId}`,
      payload: {
        scopeCaption: `  ${newCaption}  `,
        altText: `  ${newAlt}  `,
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      updated: true,
      mediaId,
      scopeCaption: newCaption,
      altText: newAlt,
    });

    // Reader path reflects the new caption and alt text immediately.
    const approved = defined(await findApprovedMedia(dish.id), "approved");
    expect(approved.scopeCaption).toBe(newCaption);
    expect(approved.altText).toBe(newAlt);

    // Markers stay approved and keep their assetVersion.
    const parts = await listAnnotationsForMedia(mediaId);
    expect(parts).toHaveLength(1);
    expect(oneRow(parts).reviewState).toBe("approved");
    expect(oneRow(parts).assetVersion).toBeTruthy();

    // Audit row records the text update with before/after diff.
    const audits = await db
      .select()
      .from(editHistory)
      .where(
        and(
          eq(editHistory.targetType, "dish"),
          eq(editHistory.targetId, dish.id),
        ),
      );
    const textAudit = audits.find(
      (row) =>
        row.diff &&
        typeof row.diff === "object" &&
        "illustrationTextUpdated" in row.diff,
    );
    expect(textAudit).toBeDefined();
  });

  it("PATCH refuses non-admin, blank text, unapproved media, and cross-dish media", async () => {
    const dishA = await makeDish("Patch Auth A");
    const dishB = await makeDish("Patch Auth B");
    const provider = mockProvider();

    const genA = await generateIllustration({
      dishId: dishA.id,
      dishSlug: dishA.slug,
      preparationKey: "default",
      brief: BRIEF,
      userId: ADMIN.id,
      apiKey: "test-key",
      fetchImpl: provider.fetchImpl,
      liveGenerationAllowed: true,
      storage: memoryStorage,
    });
    cleanupJobIds.push(genA.job.id);
    const mediaA = defined(genA.job.assetMediaId, "media A");
    cleanupMediaIds.push(mediaA);

    // Unapproved media -> 404.
    asAdmin();
    const unapprovedRes = await app.inject({
      method: "PATCH",
      url: `/api/admin/dishes/${dishA.slug}/illustrations/${mediaA}`,
      payload: { scopeCaption: "Caption", altText: "Alt text" },
    });
    expect(unapprovedRes.statusCode).toBe(404);

    // Approve on dish A.
    await approveIllustration({
      jobId: genA.job.id,
      userId: ADMIN.id,
      scopeCaption: "Initial caption",
      altText: "Initial alt",
    });

    // Contributor -> 403.
    asContributor();
    const contribRes = await app.inject({
      method: "PATCH",
      url: `/api/admin/dishes/${dishA.slug}/illustrations/${mediaA}`,
      payload: { scopeCaption: "New", altText: "New" },
    });
    expect(contribRes.statusCode).toBe(403);

    // Blank caption / alt text -> 400.
    asAdmin();
    const blankRes = await app.inject({
      method: "PATCH",
      url: `/api/admin/dishes/${dishA.slug}/illustrations/${mediaA}`,
      payload: { scopeCaption: "   ", altText: "Valid alt" },
    });
    expect(blankRes.statusCode).toBe(400);

    // Cross-dish media -> 404 (cannot edit dish A's media via dish B's URL).
    const crossDishRes = await app.inject({
      method: "PATCH",
      url: `/api/admin/dishes/${dishB.slug}/illustrations/${mediaA}`,
      payload: { scopeCaption: "Hijack", altText: "Hijack" },
    });
    expect(crossDishRes.statusCode).toBe(404);
  });
});
