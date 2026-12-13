/**
 * THE THREE BUGS THE FINISHED-PLATE UPLOAD HAD.
 *
 * The upload path landed working, and then a code review found three
 * real defects in it. They are proved here, against the real database
 * and an in-memory object store, because all three of them are about
 * what the path DOES rather than what it says:
 *
 *   1. THE ASPECT RATIO WAS HARDCODED TO "1:1". An editor who uploaded
 *      a 4:3 plate and said nothing about its ratio got a job row that
 *      called it a square. The picture is not square, and the row is
 *      what the reader path and the editor's own list read.
 *
 *   2. THE CAPTION WAS LOST ON APPROVAL. The editor's caption lived in
 *      the upload panel and on the job row, and the Approve button
 *      read neither -- so approving a plate published "An illustration
 *      of this dish." instead of the caption the editor wrote. (The
 *      web side of this is proved in `apps/web/src/lib/
 *      adminIllustrationUpload.test.ts`.)
 *
 *   3. THE COMPENSATION DELETED OBJECTS IT DID NOT OWN. The objects
 *      are CONTENT-ADDRESSED: `dishes/<slug>/illustration/<version>/`
 *      where `<version>` is derived from the digest of the bytes. So
 *      two uploads of the SAME bytes write the SAME keys, and the
 *      loser's compensation -- `storage.remove()` on the keys it
 *      wrote -- deleted the WINNER's objects. The same happened when
 *      an editor re-uploaded the bytes of a REJECTED job: the rejected
 *      job's row owns those objects, and the re-upload's failure path
 *      deleted them.
 *
 * The suite makes NO network call and NO paid API call. The storage is
 * injected and in-memory.
 *
 * The database is the CI-shaped scratch database. The suite NEVER runs
 * against production: `test/setup.ts` refuses the live database's name
 * outright.
 */

import { createHash, randomUUID } from "node:crypto";
import {
  anatomyIllustrationJobs,
  db,
  dishes,
  editHistory,
  media,
} from "@gustale/db";
import { and, eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as authModule from "../src/auth.js";
import {
  type IllustrationStorage,
  inferAspectRatio,
  minioIllustrationStorage,
  setRouteIllustrationStorage,
  uploadIllustration,
} from "../src/lib/illustration-jobs.js";
import { PUBLIC_BUCKET } from "../src/lib/minio.js";
import { buildServer } from "../src/server.js";

const mockGetSession = vi.spyOn(authModule.auth.api, "getSession");

const ADMIN = {
  id: "test-admin-upload-polish",
  email: "admin-upload-polish@example.invalid",
  name: "Upload Polish Admin",
  emailVerified: true,
  role: "admin" as const,
  displayName: "Upload Polish Admin",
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

/** A REAL IMAGE, MADE WITH SHARP. */
async function makeImage(
  format: "jpeg" | "png" | "webp" = "jpeg",
  width = 800,
  height = 800,
): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 240, g: 235, b: 225 },
    },
  })
    .toFormat(format)
    .toBuffer();
}

/**
 * AN IN-MEMORY OBJECT STORE THAT RECORDS EVERY MUTATION.
 *
 * The removals are recorded as well as the puts, because the third bug
 * is a bug in the REMOVAL: the assertion that matters is that the
 * committed job's objects are still there afterwards.
 */
const storedObjects = new Map<string, Buffer>();
const removalCalls: Array<{ bucket: string; key: string }> = [];

const memoryStorage: IllustrationStorage = {
  async put(bucket, key, bytes) {
    storedObjects.set(`${bucket}/${key}`, bytes);
  },
  async remove(bucket, key) {
    removalCalls.push({ bucket, key });
    storedObjects.delete(`${bucket}/${key}`);
  },
};

let app: FastifyInstance;
const cleanupDishIds: string[] = [];
const cleanupMediaIds: string[] = [];
const cleanupJobIds: string[] = [];

beforeAll(async () => {
  setRouteIllustrationStorage(memoryStorage);
  app = await buildServer();
});

afterAll(async () => {
  if (cleanupJobIds.length > 0) {
    await db
      .delete(anatomyIllustrationJobs)
      .where(inArray(anatomyIllustrationJobs.id, cleanupJobIds));
  }
  if (cleanupMediaIds.length > 0) {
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
  setRouteIllustrationStorage(minioIllustrationStorage);
});

async function makeDish(name = "Upload Polish Dish"): Promise<{
  id: string;
  slug: string;
}> {
  const slug = `upload-polish-${randomUUID().slice(0, 8)}`;
  const inserted = await db
    .insert(dishes)
    .values({ canonicalName: name, slug, status: "published" })
    .returning({ id: dishes.id, slug: dishes.slug });
  const dish = inserted[0];
  if (!dish) throw new Error("could not create the test dish");
  cleanupDishIds.push(dish.id);
  return dish;
}

/** BUILD A MULTIPART BODY, the way a browser builds one. */
function multipartBody(
  file: { name: string; filename: string; contentType: string; bytes: Buffer },
  fields: Record<string, string>,
): { body: Buffer; contentType: string } {
  const boundary = `----hermesupload${randomUUID().replace(/-/g, "")}`;
  const chunks: Buffer[] = [];

  for (const [name, value] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
        "utf8",
      ),
    );
  }

  chunks.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${file.name}"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`,
      "utf8",
    ),
  );
  chunks.push(file.bytes);
  chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`, "utf8"));

  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

/** THE FIELDS EVERY UPLOAD NEEDS. */
function baseFields(
  overrides: Record<string, string> = {},
): Record<string, string> {
  return {
    preparationKey: "default",
    provider: "antigravity",
    model: "nano-banana",
    ...overrides,
  };
}

async function upload(
  slug: string,
  file: { name: string; filename: string; contentType: string; bytes: Buffer },
  fields: Record<string, string> = baseFields(),
): Promise<{ status: number; body: Record<string, unknown> }> {
  const { body, contentType } = multipartBody(file, fields);
  const response = await app.inject({
    method: "POST",
    url: `/api/admin/dishes/${slug}/illustrations/upload`,
    headers: { "content-type": contentType },
    payload: body,
  });
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(response.body) as Record<string, unknown>;
  } catch {
    parsed = { raw: response.body };
  }
  return { status: response.statusCode, body: parsed };
}

/**
 * THE IDEMPOTENCY KEY, COMPUTED THE WAY THE SERVICE COMPUTES IT.
 *
 * The key is the sha256 of "upload:" plus the sha256 of the master's
 * bytes. The master IS the uploaded file, so the test can compute it
 * without asking the service -- which is what lets the test plant the
 * competing row at exactly the right key.
 */
function uploadBriefRevisionHash(bytes: Buffer): string {
  const assetVersion = createHash("sha256").update(bytes).digest("hex");
  return createHash("sha256").update(`upload:${assetVersion}`).digest("hex");
}

// =====================================================================
//
// BUG 2: THE ASPECT RATIO WAS HARDCODED TO "1:1"
//
// =====================================================================
describe("the upload's aspect ratio", () => {
  it("INFERRS the closest ratio to the PICTURE'S OWN proportions", () => {
    // The pure function, so the arithmetic is proved on its own.
    expect(inferAspectRatio(800, 600)).toBe("4:3");
    expect(inferAspectRatio(600, 800)).toBe("3:4");
    expect(inferAspectRatio(960, 540)).toBe("16:9");
    expect(inferAspectRatio(800, 800)).toBe("1:1");
  });

  it("CLAMPS the extremes rather than returning a meaningless ratio", () => {
    // A ratio can OVERFLOW to Infinity even when both dimensions are
    // finite and positive, and it can UNDERFLOW to zero. Both are
    // ratios no picture has, and both used to leave the answer at
    // whichever default the function started with.
    expect(inferAspectRatio(1e308, 1e-308)).toBe("16:9");
    expect(inferAspectRatio(1e-308, 1e308)).toBe("3:4");
    // And the ones that are simply not a picture.
    expect(inferAspectRatio(0, 600)).toBe("1:1");
    expect(inferAspectRatio(800, 0)).toBe("1:1");
    expect(inferAspectRatio(-800, 600)).toBe("1:1");
    expect(inferAspectRatio(Number.NaN, 600)).toBe("1:1");
    expect(inferAspectRatio(Number.POSITIVE_INFINITY, 600)).toBe("1:1");
  });

  it("INFERRS 4:3 from a 4:3 picture when the editor stated none", async () => {
    const dish = await makeDish("Upload Aspect 4x3 Dish");
    asAdmin();
    // 800 x 600 is 4:3. NO `aspectRatio` field at all.
    const result = await upload(dish.slug, {
      name: "file",
      filename: "bouillabaisse.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage("jpeg", 800, 600),
    });

    expect(result.status).toBe(201);
    const job = result.body.job as Record<string, unknown>;
    cleanupJobIds.push(job.id as string);
    cleanupMediaIds.push(job.assetMediaId as string);

    expect(
      job.aspectRatio,
      "a 4:3 picture must not be recorded as a square: the row is what the reader path and the editor's own list read",
    ).toBe("4:3");
  });

  it("INFERRS 1:1 from a square picture when the editor stated none", async () => {
    const dish = await makeDish("Upload Aspect 1x1 Dish");
    asAdmin();
    const result = await upload(dish.slug, {
      name: "file",
      filename: "laksa.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage("jpeg", 800, 800),
    });

    expect(result.status).toBe(201);
    const job = result.body.job as Record<string, unknown>;
    cleanupJobIds.push(job.id as string);
    cleanupMediaIds.push(job.assetMediaId as string);

    expect(job.aspectRatio).toBe("1:1");
  });

  it("INFERRS 16:9 from a wide picture", async () => {
    const dish = await makeDish("Upload Aspect 16x9 Dish");
    asAdmin();
    const result = await upload(dish.slug, {
      name: "file",
      filename: "wide.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage("jpeg", 960, 540),
    });

    expect(result.status).toBe(201);
    const job = result.body.job as Record<string, unknown>;
    cleanupJobIds.push(job.id as string);
    cleanupMediaIds.push(job.assetMediaId as string);

    expect(job.aspectRatio).toBe("16:9");
  });

  it("INFERRS 3:4 from a tall picture", async () => {
    const dish = await makeDish("Upload Aspect 3x4 Dish");
    asAdmin();
    const result = await upload(dish.slug, {
      name: "file",
      filename: "tall.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage("jpeg", 600, 800),
    });

    expect(result.status).toBe(201);
    const job = result.body.job as Record<string, unknown>;
    cleanupJobIds.push(job.id as string);
    cleanupMediaIds.push(job.assetMediaId as string);

    expect(job.aspectRatio).toBe("3:4");
  });

  it("OBEYS an aspect ratio the editor DID state, even when the picture disagrees", async () => {
    const dish = await makeDish("Upload Aspect Stated Dish");
    asAdmin();
    // The editor said 16:9 and the picture is square. The editor's
    // statement wins: they are publishing a crop, and the ratio is a
    // statement about the PUBLISHED picture, not about the file.
    const result = await upload(
      dish.slug,
      {
        name: "file",
        filename: "plate.jpg",
        contentType: "image/jpeg",
        bytes: await makeImage("jpeg", 800, 800),
      },
      baseFields({ aspectRatio: "16:9" }),
    );

    expect(result.status).toBe(201);
    const job = result.body.job as Record<string, unknown>;
    cleanupJobIds.push(job.id as string);
    cleanupMediaIds.push(job.assetMediaId as string);

    expect(job.aspectRatio).toBe("16:9");
  });
});

// =====================================================================
//
// BUG 2: THE COMPENSATION DELETED OBJECTS IT DID NOT OWN
//
// =====================================================================
describe("the upload's compensation on a duplicate", () => {
  it("DOES NOT DELETE the objects when the SAME bytes are re-uploaded after a rejection", async () => {
    const dish = await makeDish("Upload Rejected Dish");
    asAdmin();
    const bytes = await makeImage("jpeg", 800, 600);

    // 1. upload the plate.
    const first = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes,
    });
    expect(first.status).toBe(201);
    const firstJob = first.body.job as Record<string, unknown>;
    cleanupJobIds.push(firstJob.id as string);
    cleanupMediaIds.push(firstJob.assetMediaId as string);

    // The objects the job's media row points at.
    const mediaRow = (
      await db
        .select()
        .from(media)
        .where(eq(media.id, firstJob.assetMediaId as string))
    )[0];
    expect(mediaRow).toBeTruthy();
    const variants = mediaRow?.variants as Record<string, string>;
    const publicKey = variants[Object.keys(variants).sort().at(-1) as string];
    expect(publicKey).toBeTruthy();
    const publicObjectKey = `${PUBLIC_BUCKET}/${publicKey}`;
    expect(
      storedObjects.has(publicObjectKey),
      "the upload must have written the rendition the media row points at",
    ).toBe(true);

    // 2. reject it.
    const rejected = await app.inject({
      method: "POST",
      url: `/api/admin/dishes/${dish.slug}/illustrations/${firstJob.id}/reject`,
      payload: { reason: "Not the right plate." },
    });
    expect(rejected.statusCode).toBe(200);

    // 3. the editor re-uploads the SAME bytes -- a rejection is not a
    //    verdict on the file, and the editor may want it back.
    storedObjects.clear();
    removalCalls.length = 0;
    // The store is emptied so the re-upload's writes are visible; the
    // row is put back so the question "were the objects deleted?" has
    // an answer.
    storedObjects.set(publicObjectKey, Buffer.from("the committed object"));

    const second = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes,
    });

    expect(
      second.status,
      `a rejected job's bytes must not blow up the upload; the body was ${JSON.stringify(second.body)}`,
    ).toBeLessThan(500);

    // THE COMPENSATION MUST NOT HAVE RUN.
    expect(
      removalCalls,
      "the re-upload must not delete the objects: they are CONTENT-ADDRESSED, and the rejected job's row owns them",
    ).toEqual([]);
    expect(
      storedObjects.has(publicObjectKey),
      "the committed job's object must still be there after the re-upload",
    ).toBe(true);
  });

  it("DOES NOT DELETE the objects when a concurrent upload wins the unique key", async () => {
    const dish = await makeDish("Upload Race Dish");
    asAdmin();
    const bytes = await makeImage("jpeg", 800, 600);
    const briefRevisionHash = uploadBriefRevisionHash(bytes);

    // THE RACE, REPRODUCED.
    //
    // The service's flow is: look for an existing job, write the
    // objects, THEN insert the job row. The unique index on
    // (dish_id, preparation_key, brief_revision_hash) is the arbiter.
    //
    // So the window is: the lookup finds nothing, the objects go
    // down, and the competitor's row lands before this request's
    // insert. The competitor is planted by the STORAGE: the moment
    // the first object is written, the competing row is inserted --
    // which is exactly when a real concurrent request would commit.
    //
    // Before the fix, this request's insert hit 23505, the catch
    // block ran `storage.remove()` on the keys it had just written,
    // and the objects the WINNER owned were deleted. The winner's
    // media row then pointed at nothing.
    const competingDishId = dish.id;
    let planted = false;
    const racingStorage: IllustrationStorage = {
      async put(bucket, key, buffer, mimeType) {
        await memoryStorage.put(bucket, key, buffer, mimeType);
        if (!planted) {
          planted = true;
          await db.insert(anatomyIllustrationJobs).values({
            dishId: competingDishId,
            preparationKey: "default",
            briefRevisionHash,
            brief: { uploaded: true } as never,
            status: "succeeded",
            provider: "antigravity",
            model: "nano-banana",
            prompt: "[uploaded illustration]",
            promptRevision: "0".repeat(64),
            aspectRatio: "4:3",
            attemptCount: 1,
            createdBy: ADMIN.id,
          });
        }
      },
      async remove(bucket, key) {
        await memoryStorage.remove(bucket, key);
      },
    };

    storedObjects.clear();
    removalCalls.length = 0;

    const result = await uploadIllustration({
      dishId: dish.id,
      dishSlug: dish.slug,
      preparationKey: "default",
      bytes,
      mimeType: "image/jpeg",
      width: 800,
      height: 600,
      provider: "antigravity",
      model: "nano-banana",
      isAiIllustration: true,
      userId: ADMIN.id,
      storage: racingStorage,
    });

    expect(planted, "the competing row must have been planted").toBe(true);

    // The result must be a clean dedupe against the WINNER, not a 500.
    expect(
      result.deduplicated,
      "the loser of the race must report a dedupe, not a failure",
    ).toBe(true);
    expect(result.uploaded).toBe(false);

    // THE COMPENSATION MUST NOT HAVE RUN.
    expect(
      removalCalls,
      "the loser must not delete the content-addressed keys: the WINNER owns them",
    ).toEqual([]);
    expect(
      storedObjects.size,
      "the winner's objects must still be in the store",
    ).toBeGreaterThan(0);

    // And exactly ONE job row exists for the key -- the winner's.
    const jobRows = await db
      .select()
      .from(anatomyIllustrationJobs)
      .where(
        and(
          eq(anatomyIllustrationJobs.dishId, dish.id),
          eq(anatomyIllustrationJobs.briefRevisionHash, briefRevisionHash),
        ),
      );
    expect(jobRows.length).toBe(1);

    cleanupJobIds.push(jobRows[0]?.id as string);
  });
});
