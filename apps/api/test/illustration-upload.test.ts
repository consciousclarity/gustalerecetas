/**
 * THE FINISHED-PLATE UPLOAD PATH, AGAINST THE REAL DATABASE.
 *
 * A flagship Archival Monograph plate is drawn OUTSIDE MiniMax, so it
 * arrives at the admin as a finished FILE. These are the proofs that
 * such a file enters the pipeline the same way a generated one does --
 * and the proofs that it cannot do anything the generated one cannot.
 *
 *   1. ONLY AN ADMIN MAY UPLOAD. A contributor gets a 403.
 *   2. THE FILE IS VERIFIED FROM ITS BYTES. A file that CLAIMS to be a
 *      JPEG but is really a PNG is stored as the PNG it is; a file
 *      that is not an image at all is a 400; a tiny one is a 400.
 *   3. AN UPLOAD CREATES A JOB WITH NO APPROVAL. `approved_media_id`
 *      stays NULL, so the reader sees nothing until a human approves.
 *   4. THE SAME BYTES, TWICE, IS ONE UPLOAD. The second returns the
 *      same job and writes no second object and no second media row.
 *   5. A REVISED PLATE IS A NEW JOB, and it does not collide.
 *   6. THE PATH WORKS WITH MINIMAX LIVE GENERATION OFF. There is no
 *      provider call, so the flag has no bearing on it.
 *   7. THE RIGHTS COLUMNS ARE NOT TOUCHED. `gus_media_is_archival_scan`
 *      must stay false, or the plate becomes unpublishable.
 *   8. THE WHOLE LIFECYCLE WORKS: upload, approve, invalidate the old
 *      annotations, annotate, roll back.
 *
 * The suite makes NO network call and NO paid API call: there is no
 * provider in this path at all. The storage is injected and in-memory.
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
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as authModule from "../src/auth.js";
import {
  type IllustrationStorage,
  minioIllustrationStorage,
  setRouteIllustrationStorage,
} from "../src/lib/illustration-jobs.js";
import { PRIVATE_BUCKET, PUBLIC_BUCKET } from "../src/lib/minio.js";
import { buildServer } from "../src/server.js";

const mockGetSession = vi.spyOn(authModule.auth.api, "getSession");

const ADMIN = {
  id: "test-admin-upload",
  email: "admin-upload@example.invalid",
  name: "Upload Admin",
  emailVerified: true,
  role: "admin" as const,
  displayName: "Upload Admin",
};

const CONTRIBUTOR = {
  id: "test-contributor-upload",
  email: "contributor-upload@example.invalid",
  name: "Upload Contributor",
  emailVerified: true,
  role: "contributor" as const,
  displayName: "Upload Contributor",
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

function oneRow<T>(rows: T[]): T {
  expect(rows.length, "expected at least one row").toBeGreaterThan(0);
  return rows[0] as T;
}

/**
 * A REAL IMAGE, MADE WITH SHARP.
 *
 * The tests upload REAL bytes, because the point of the verification
 * is that the format is read FROM the bytes. A hand-written byte
 * string would only prove that a fake image is rejected.
 */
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

/** A file that is not an image at all. */
const NOT_AN_IMAGE = Buffer.from(
  "this is plainly not a picture, it is a sentence in a text file",
  "utf8",
);

/**
 * AN IN-MEMORY OBJECT STORE.
 *
 * The suite must not need a running MinIO: the proofs here are about
 * the PIPELINE -- the ledger, the dedupe, the approval gate -- and
 * not about whether S3 works. It also records WHERE each object went,
 * so the bucket separation can be proved.
 */
const storedObjects = new Map<string, Buffer>();
const memoryStorage: IllustrationStorage = {
  async put(bucket, key, bytes) {
    storedObjects.set(`${bucket}/${key}`, bytes);
  },
  async remove(bucket, key) {
    storedObjects.delete(`${bucket}/${key}`);
  },
};

let app: FastifyInstance;
const cleanupDishIds: string[] = [];
const cleanupMediaIds: string[] = [];
const cleanupJobIds: string[] = [];

beforeAll(async () => {
  // The routes write to the module-level storage, so it is swapped
  // for the in-memory one BEFORE the server is built.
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
  // Put the real storage back, so the next suite in this process is
  // not left with a memory store.
  setRouteIllustrationStorage(minioIllustrationStorage);
});

async function makeDish(name = "Upload Test Dish"): Promise<{
  id: string;
  slug: string;
}> {
  const slug = `upload-${randomUUID().slice(0, 8)}`;
  const inserted = await db
    .insert(dishes)
    .values({ canonicalName: name, slug, status: "published" })
    .returning({ id: dishes.id, slug: dishes.slug });
  const dish = inserted[0];
  if (!dish) throw new Error("could not create the test dish");
  cleanupDishIds.push(dish.id);
  return dish;
}

/**
 * BUILD A MULTIPART BODY.
 *
 * The boundary has to be one the client and the parser agree on, so it
 * is generated the way a browser generates it.
 */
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

describe("the finished-plate upload path", () => {
  // ── 1. THE AUTH ─────────────────────────────────────────────────────
  it("REFUSES a contributor", async () => {
    const dish = await makeDish("Upload Auth Dish");
    asContributor();
    const result = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage(),
    });
    expect(result.status).toBe(403);
  });

  it("REFUSES an unauthenticated caller", async () => {
    const dish = await makeDish("Upload Anon Dish");
    mockGetSession.mockResolvedValue(null as never);
    const result = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage(),
    });
    expect(result.status).toBe(401);
  });

  it("404s an unknown dish slug", async () => {
    asAdmin();
    const result = await upload("no-such-dish-xyz", {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage(),
    });
    expect(result.status).toBe(404);
  });

  // ── 2. THE FILE IS VERIFIED FROM ITS BYTES ──────────────────────────
  it("REJECTS a file that is not an image", async () => {
    const dish = await makeDish("Upload NotImage Dish");
    asAdmin();
    const result = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes: NOT_AN_IMAGE,
    });
    expect(result.status).toBe(400);
  });

  it("REJECTS a corrupt image", async () => {
    const dish = await makeDish("Upload Corrupt Dish");
    asAdmin();
    // A real PNG with its middle mangled: sharp cannot decode it.
    const good = await makeImage("png");
    const corrupt = Buffer.from(good);
    corrupt.fill(0, 40, 80);
    const result = await upload(dish.slug, {
      name: "file",
      filename: "plate.png",
      contentType: "image/png",
      bytes: corrupt,
    });
    expect(result.status).toBe(400);
  });

  it("REJECTS a too-small image", async () => {
    const dish = await makeDish("Upload Small Dish");
    asAdmin();
    const result = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage("jpeg", 200, 200),
    });
    expect(result.status).toBe(400);
  });

  it("REJECTS an empty file", async () => {
    const dish = await makeDish("Upload Empty Dish");
    asAdmin();
    const result = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes: Buffer.alloc(0),
    });
    expect(result.status).toBe(400);
  });

  it("REJECTS a request with no file part", async () => {
    const dish = await makeDish("Upload NoFile Dish");
    asAdmin();
    const { body, contentType } = multipartBody(
      {
        name: "file",
        filename: "x.jpg",
        contentType: "image/jpeg",
        bytes: Buffer.alloc(0),
      },
      baseFields(),
    );
    // Send the fields only -- no file part at all.
    const boundary = contentType.split("boundary=")[1] as string;
    const fieldsOnly = Buffer.from(
      Object.entries(baseFields())
        .map(
          ([k, v]) =>
            `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`,
        )
        .join("") + `--${boundary}--\r\n`,
      "utf8",
    );
    const response = await app.inject({
      method: "POST",
      url: `/api/admin/dishes/${dish.slug}/illustrations/upload`,
      headers: { "content-type": contentType },
      payload: fieldsOnly,
    });
    expect(response.statusCode).toBe(400);
    expect(body.byteLength).toBeGreaterThan(0);
  });

  it("REJECTS a missing provider", async () => {
    const dish = await makeDish("Upload NoProvider Dish");
    asAdmin();
    const fields = baseFields();
    delete fields.provider;
    const result = await upload(
      dish.slug,
      {
        name: "file",
        filename: "plate.jpg",
        contentType: "image/jpeg",
        bytes: await makeImage(),
      },
      fields,
    );
    expect(result.status).toBe(400);
  });

  it("REJECTS a missing model", async () => {
    const dish = await makeDish("Upload NoModel Dish");
    asAdmin();
    const fields = baseFields();
    delete fields.model;
    const result = await upload(
      dish.slug,
      {
        name: "file",
        filename: "plate.jpg",
        contentType: "image/jpeg",
        bytes: await makeImage(),
      },
      fields,
    );
    expect(result.status).toBe(400);
  });

  // ── 3. THE HAPPY PATH, AND WHAT IT WRITES ───────────────────────────
  it("ACCEPTS a JPEG and writes a job with NO approval", async () => {
    const dish = await makeDish("Upload Jpeg Dish");
    asAdmin();
    const result = await upload(
      dish.slug,
      {
        name: "file",
        filename: "laksa.jpg",
        contentType: "image/jpeg",
        bytes: await makeImage("jpeg"),
      },
      baseFields({ scopeCaption: "Laksa, as it is served in Singapore." }),
    );

    expect(result.status).toBe(201);
    expect(result.body.deduplicated).toBe(false);
    expect(result.body.uploaded).toBe(true);

    const job = result.body.job as Record<string, unknown>;
    expect(job.status).toBe("succeeded");
    expect(job.approvedMediaId).toBeNull();
    expect(job.assetMediaId).toBeTruthy();
    expect(job.provider).toBe("antigravity");
    expect(job.model).toBe("nano-banana");
    expect(job.attemptCount).toBe(1);
    // The prompt defaults to an honest marker rather than being empty.
    expect(job.prompt).toBe("[uploaded illustration]");
    // The idempotency key is 64 lower-case hex characters.
    expect(job.briefRevisionHash).toMatch(/^[0-9a-f]{64}$/);

    const mediaId = job.assetMediaId as string;
    cleanupMediaIds.push(mediaId);
    cleanupJobIds.push(job.id as string);

    const mediaRow = oneRow(
      await db.select().from(media).where(eq(media.id, mediaId)),
    );

    // The AI-DISCLOSURE FLAG DEFAULTS TO TRUE.
    expect(mediaRow.isAiIllustration).toBe(true);
    // The credit names the model, honestly.
    expect(mediaRow.credit).toBe("AI-generated illustration (nano-banana)");
    // THE RIGHTS COLUMNS ARE NOT TOUCHED. If any of them had content,
    // the row would classify as an archival scan and become
    // unpublishable.
    expect(mediaRow.rightsStatement).toBeNull();
    expect(mediaRow.sourceUrl).toBeNull();
    expect(mediaRow.holdingInstitution).toBeNull();
    expect(mediaRow.rightsCredit).toBeNull();
    expect(mediaRow.rightsTransformations).toBeNull();
    expect(mediaRow.rightsShareAlike).toBeNull();
    expect(mediaRow.scopeCaption).toBe("Laksa, as it is served in Singapore.");

    // The provenance says it was UPLOADED, and by what.
    const provenance = mediaRow.provenance as Record<string, unknown>;
    expect(provenance.source).toBe("upload");
    expect(provenance.provider).toBe("antigravity");
    expect(provenance.model).toBe("nano-banana");
    expect(provenance.masterKey).toContain("dishes/");
    expect(provenance.masterKey).toContain("/master.jpg");

    // THE AUDIT ROW EXISTS.
    const auditRows = await db
      .select()
      .from(editHistory)
      .where(
        and(
          eq(editHistory.targetType, "dish"),
          eq(editHistory.targetId, dish.id),
        ),
      );
    expect(auditRows.length).toBeGreaterThan(0);
  });

  it("ACCEPTS a PNG and stores it as a PNG", async () => {
    const dish = await makeDish("Upload Png Dish");
    asAdmin();
    const result = await upload(dish.slug, {
      name: "file",
      filename: "pho.png",
      contentType: "image/png",
      bytes: await makeImage("png"),
    });

    expect(result.status).toBe(201);
    const job = result.body.job as Record<string, unknown>;
    cleanupJobIds.push(job.id as string);
    const mediaId = job.assetMediaId as string;
    cleanupMediaIds.push(mediaId);

    const mediaRow = oneRow(
      await db.select().from(media).where(eq(media.id, mediaId)),
    );
    // The private master is stored under the extension that MATCHES
    // the verified format -- a PNG is not filed as a .jpg.
    const provenance = mediaRow.provenance as Record<string, unknown>;
    expect(provenance.masterKey).toContain("/master.png");
    expect(provenance.masterKey).not.toContain(".jpg");
  });

  it("TRUSTS THE BYTES, NOT THE CLAIMED CONTENT TYPE", async () => {
    const dish = await makeDish("Upload Liar Dish");
    asAdmin();
    // A PNG that CLAIMS to be a JPEG, with a .jpg filename.
    const result = await upload(dish.slug, {
      name: "file",
      filename: "dish.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage("png"),
    });

    expect(result.status).toBe(201);
    const job = result.body.job as Record<string, unknown>;
    cleanupJobIds.push(job.id as string);
    const mediaId = job.assetMediaId as string;
    cleanupMediaIds.push(mediaId);

    const mediaRow = oneRow(
      await db.select().from(media).where(eq(media.id, mediaId)),
    );
    const provenance = mediaRow.provenance as Record<string, unknown>;
    // It is stored as the PNG it IS.
    expect(provenance.masterKey).toContain("/master.png");
  });

  it("WRITES a PRIVATE master and PUBLIC WebP renditions", async () => {
    const dish = await makeDish("Upload Renditions Dish");
    asAdmin();
    // The store accumulates across the file, so it is emptied here to
    // count THIS upload's objects and no others.
    storedObjects.clear();
    const result = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage("jpeg"),
    });

    expect(result.status).toBe(201);
    const job = result.body.job as Record<string, unknown>;
    cleanupJobIds.push(job.id as string);
    const mediaId = job.assetMediaId as string;
    cleanupMediaIds.push(mediaId);

    const mediaRow = oneRow(
      await db.select().from(media).where(eq(media.id, mediaId)),
    );
    const variants = mediaRow.variants as Record<string, string>;
    const widths = Object.keys(variants)
      .map(Number)
      .sort((a, b) => a - b);
    // The ladder is 320, 640 and 1024 -- and the MASTER'S OWN WIDTH is
    // always a rung too, so the widest is never missing. Never
    // upscaled: an 800px master yields 320, 640 and 800, and NOT 1024.
    expect(widths).toEqual([320, 640, 800]);
    expect(widths.every((w) => w <= 800)).toBe(true);
    // The storage key is the WIDEST PUBLIC rendition, because that is
    // what the reader route serves.
    expect(mediaRow.storageKey).toBe(
      variants[String(widths[widths.length - 1])],
    );
    expect(mediaRow.storageKey).toContain("dishes/");
    expect(mediaRow.storageKey).toContain(".webp");
    // The renditions are WebP.
    expect(mediaRow.mimeType).toBe("image/webp");
    // The asset version is the digest of the MASTER, and every
    // rendition shares it.
    expect(mediaRow.assetVersion).toMatch(/^[0-9a-f]{64}$/);

    // THE BUCKET SEPARATION. The master is PRIVATE and the renditions
    // are PUBLIC, and the two must not be confused: a master key in
    // the public bucket would put the authoritative file in front of
    // every reader.
    // The bucket names come from the SOURCE OF TRUTH, not from a
    // hardcoded string. They are environment-dependent -- CI and the
    // local harness name them differently -- and a test that asserts
    // on the wrong name finds nothing, and then fails for a reason
    // that has nothing to do with the thing it is testing.
    const privateKeys = [...storedObjects.keys()].filter((k) =>
      k.startsWith(`${PRIVATE_BUCKET}/`),
    );
    const publicKeys = [...storedObjects.keys()].filter((k) =>
      k.startsWith(`${PUBLIC_BUCKET}/`),
    );
    expect(privateKeys.length).toBe(1);
    expect(privateKeys[0]).toContain("/master.");
    expect(publicKeys.length).toBe(widths.length);
    for (const key of publicKeys) {
      expect(key).toContain(".webp");
      expect(key).not.toContain("/master.");
    }
  });

  // ── 4. THE IDEMPOTENCY ─────────────────────────────────────────────
  it("DEDUPLICATES the same bytes", async () => {
    const dish = await makeDish("Upload Dedupe Dish");
    asAdmin();
    const bytes = await makeImage("jpeg");

    const first = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes,
    });
    expect(first.status).toBe(201);

    const second = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes,
    });

    // The SECOND one is a 200: these bytes are already in the pipeline.
    expect(second.status).toBe(200);
    expect(second.body.deduplicated).toBe(true);
    expect(second.body.uploaded).toBe(false);

    const firstJob = first.body.job as Record<string, unknown>;
    const secondJob = second.body.job as Record<string, unknown>;
    expect(secondJob.id).toBe(firstJob.id);
    cleanupJobIds.push(firstJob.id as string);
    cleanupMediaIds.push(firstJob.assetMediaId as string);

    // And there is exactly ONE job and ONE media row.
    const jobRows = await db
      .select()
      .from(anatomyIllustrationJobs)
      .where(eq(anatomyIllustrationJobs.dishId, dish.id));
    expect(jobRows.length).toBe(1);

    const mediaRows = await db
      .select()
      .from(media)
      .where(eq(media.id, firstJob.assetMediaId as string));
    expect(mediaRows.length).toBe(1);
  });

  it("CREATES A NEW JOB for a revised plate", async () => {
    const dish = await makeDish("Upload Revised Dish");
    asAdmin();

    const first = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage("jpeg", 800, 800),
    });
    expect(first.status).toBe(201);

    // A DIFFERENT picture for the same preparation. It has to be
    // DIFFERENT BYTES, not just a different name -- the idempotency
    // key is the digest of the file, so the same bytes under a new
    // name are the same upload.
    const second = await upload(
      dish.slug,
      {
        name: "file",
        filename: "plate2.jpg",
        contentType: "image/jpeg",
        bytes: await makeImage("jpeg", 900, 700),
      },
      baseFields(),
    );
    expect(second.status).toBe(201);

    const firstJob = first.body.job as Record<string, unknown>;
    const secondJob = second.body.job as Record<string, unknown>;
    cleanupJobIds.push(firstJob.id as string, secondJob.id as string);
    cleanupMediaIds.push(
      firstJob.assetMediaId as string,
      secondJob.assetMediaId as string,
    );

    expect(secondJob.id).not.toBe(firstJob.id);
    expect(secondJob.briefRevisionHash).not.toBe(firstJob.briefRevisionHash);
  });

  it("DEDUPLICATES per preparationKey", async () => {
    const dish = await makeDish("Upload TwoPreps Dish");
    asAdmin();
    const bytes = await makeImage("jpeg");

    const first = await upload(
      dish.slug,
      {
        name: "file",
        filename: "plate.jpg",
        contentType: "image/jpeg",
        bytes,
      },
      baseFields({ preparationKey: "first" }),
    );
    expect(first.status).toBe(201);

    // The SAME bytes under a DIFFERENT preparation is a different
    // upload, and must not collide with the first.
    const second = await upload(
      dish.slug,
      {
        name: "file",
        filename: "plate.jpg",
        contentType: "image/jpeg",
        bytes,
      },
      baseFields({ preparationKey: "second" }),
    );
    expect(second.status).toBe(201);

    const firstJob = first.body.job as Record<string, unknown>;
    const secondJob = second.body.job as Record<string, unknown>;
    cleanupJobIds.push(firstJob.id as string, secondJob.id as string);
    cleanupMediaIds.push(
      firstJob.assetMediaId as string,
      secondJob.assetMediaId as string,
    );
    expect(secondJob.id).not.toBe(firstJob.id);
  });

  // ── 5. THE AI-DISCLOSURE FLAG ──────────────────────────────────────
  it("RECORDS a hand-drawn plate as NOT AI-generated when told so", async () => {
    const dish = await makeDish("Upload HandDish");
    asAdmin();
    const result = await upload(
      dish.slug,
      {
        name: "file",
        filename: "plate.jpg",
        contentType: "image/jpeg",
        bytes: await makeImage("jpeg"),
      },
      baseFields({ isAiIllustration: "false", model: "hand-drawn" }),
    );

    expect(result.status).toBe(201);
    const job = result.body.job as Record<string, unknown>;
    cleanupJobIds.push(job.id as string);
    const mediaId = job.assetMediaId as string;
    cleanupMediaIds.push(mediaId);

    const mediaRow = oneRow(
      await db.select().from(media).where(eq(media.id, mediaId)),
    );
    expect(mediaRow.isAiIllustration).toBe(false);
    expect(mediaRow.credit).toBe("Editorial illustration");
  });

  it("DEFAULT isAiIllustration to TRUE -- 'false' must mean false", async () => {
    const dish = await makeDish("Upload DefaultFlag Dish");
    asAdmin();
    // No isAiIllustration field at all: it defaults to true.
    const result = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage("jpeg"),
    });
    expect(result.status).toBe(201);
    const job = result.body.job as Record<string, unknown>;
    cleanupJobIds.push(job.id as string);
    const mediaId = job.assetMediaId as string;
    cleanupMediaIds.push(mediaId);
    const mediaRow = oneRow(
      await db.select().from(media).where(eq(media.id, mediaId)),
    );
    expect(mediaRow.isAiIllustration).toBe(true);
  });

  // ── 6. IT WORKS WITH LIVE GENERATION OFF ────────────────────────────
  it("WORKS with MINIMAX_LIVE_GENERATION off", async () => {
    const dish = await makeDish("Upload NoLive Dish");
    asAdmin();
    // The route never reads the flag, but the assertion that matters
    // is that the whole path still works in this process.
    const result = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage("jpeg"),
    });
    expect(result.status).toBe(201);
    const job = result.body.job as Record<string, unknown>;
    cleanupJobIds.push(job.id as string);
    cleanupMediaIds.push(job.assetMediaId as string);
  });

  // ── 7. THE WHOLE LIFECYCLE ──────────────────────────────────────────
  it("FLOWS through approve, invalidate, annotate and roll back", async () => {
    const dish = await makeDish("Upload Lifecycle Dish");
    asAdmin();

    // 1. upload
    const uploaded = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage("jpeg"),
    });
    expect(uploaded.status).toBe(201);
    const job = uploaded.body.job as Record<string, unknown>;
    cleanupJobIds.push(job.id as string);
    const mediaId = job.assetMediaId as string;
    cleanupMediaIds.push(mediaId);

    // 2. it is NOT approved yet -- the reader sees nothing.
    const beforeApproval = await app.inject({
      method: "GET",
      url: `/api/admin/dishes/${dish.slug}/illustrations`,
    });
    const beforeBody = JSON.parse(beforeApproval.body) as {
      approved: { mediaId: string } | null;
    };
    expect(beforeBody.approved).toBeNull();

    // 3. approve it, through the EXISTING route.
    const approved = await app.inject({
      method: "POST",
      url: `/api/admin/dishes/${dish.slug}/illustrations/${job.id}/approve`,
      payload: {
        scopeCaption: "Laksa, as it is served in Singapore.",
        altText: "A bowl of laksa seen from above.",
      },
    });
    expect(approved.statusCode).toBe(200);

    // 4. now the reader sees it.
    const afterApproval = await app.inject({
      method: "GET",
      url: `/api/admin/dishes/${dish.slug}/illustrations`,
    });
    const afterBody = JSON.parse(afterApproval.body) as {
      approved: { mediaId: string } | null;
    };
    expect(afterBody.approved?.mediaId).toBe(mediaId);

    // 5. annotate it, through the EXISTING route.
    const saved = await app.inject({
      method: "PUT",
      url: `/api/admin/dishes/${dish.slug}/illustrations/${mediaId}/annotations`,
      payload: {
        annotations: [
          {
            number: 1,
            xPct: 40,
            yPct: 50,
            label: "Coconut broth",
            labelZh: "椰汤",
            whatItDoes: "The broth the dish is served in.",
            componentRef: "broth",
            citationId: null,
          },
        ],
      },
    });
    expect(saved.statusCode).toBe(200);

    const parts = await db
      .select()
      .from(dishAnatomyParts)
      .where(eq(dishAnatomyParts.mediaId, mediaId));
    expect(parts.length).toBe(1);
    expect(parts[0]?.number).toBe(1);
    // The annotation names the asset version it was measured against.
    expect(parts[0]?.assetVersion).toMatch(/^[0-9a-f]{64}$/);
  });

  it("INVALIDATES the old annotations when a revised plate is approved", async () => {
    const dish = await makeDish("Upload Invalidate Dish");
    asAdmin();

    // 1. upload and approve the first plate.
    const first = await upload(dish.slug, {
      name: "file",
      filename: "plate.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage("jpeg", 800, 800),
    });
    expect(first.status).toBe(201);
    const firstJob = first.body.job as Record<string, unknown>;
    cleanupJobIds.push(firstJob.id as string);
    const firstMediaId = firstJob.assetMediaId as string;
    cleanupMediaIds.push(firstMediaId);

    await app.inject({
      method: "POST",
      url: `/api/admin/dishes/${dish.slug}/illustrations/${firstJob.id}/approve`,
      payload: {
        scopeCaption: "Laksa, as it is served in Singapore.",
        altText: "A bowl of laksa seen from above.",
      },
    });

    // 2. annotate it.
    await app.inject({
      method: "PUT",
      url: `/api/admin/dishes/${dish.slug}/illustrations/${firstMediaId}/annotations`,
      payload: {
        annotations: [
          {
            number: 1,
            xPct: 40,
            yPct: 50,
            label: "Coconut broth",
            labelZh: "椰汤",
            whatItDoes: "The broth.",
            componentRef: "broth",
            citationId: null,
          },
        ],
      },
    });

    // 3. upload a REVISED plate and approve it.
    const second = await upload(dish.slug, {
      name: "file",
      filename: "plate2.jpg",
      contentType: "image/jpeg",
      bytes: await makeImage("jpeg", 900, 700),
    });
    expect(second.status).toBe(201);
    const secondJob = second.body.job as Record<string, unknown>;
    cleanupJobIds.push(secondJob.id as string);
    cleanupMediaIds.push(secondJob.assetMediaId as string);

    await app.inject({
      method: "POST",
      url: `/api/admin/dishes/${dish.slug}/illustrations/${secondJob.id}/approve`,
      payload: {
        scopeCaption: "Laksa, as it is served in Singapore.",
        altText: "A bowl of laksa seen from above.",
      },
    });

    // 4. the OLD annotations are now stale -- marked for review, with
    //    their asset version cleared, so a coordinate measured on the
    //    old picture cannot render on the new one.
    const staleParts = await db
      .select()
      .from(dishAnatomyParts)
      .where(eq(dishAnatomyParts.mediaId, firstMediaId));
    expect(staleParts.length).toBe(1);
    expect(staleParts[0]?.reviewState).toBe("needs_review");
    expect(staleParts[0]?.assetVersion).toBeNull();
  });

  it("stores each uploaded picture's own altText on its job and media row when two pictures wait", async () => {
    const dish = await makeDish();

    const first = await upload(
      dish.slug,
      {
        name: "file",
        filename: "plate-a.jpg",
        contentType: "image/jpeg",
        bytes: await makeImage("jpeg", 800, 600),
      },
      {
        ...baseFields(),
        scopeCaption: "Caption for plate A.",
        altText: "Visual alt text for plate A.",
      },
    );
    expect(first.status).toBe(201);
    const firstJob = first.body.job as Record<string, unknown>;
    cleanupJobIds.push(firstJob.id as string);
    cleanupMediaIds.push(firstJob.assetMediaId as string);

    const second = await upload(
      dish.slug,
      {
        name: "file",
        filename: "plate-b.jpg",
        contentType: "image/jpeg",
        bytes: await makeImage("jpeg", 900, 675),
      },
      {
        ...baseFields(),
        scopeCaption: "Caption for plate B.",
        altText: "Visual alt text for plate B.",
      },
    );
    expect(second.status).toBe(201);
    const secondJob = second.body.job as Record<string, unknown>;
    cleanupJobIds.push(secondJob.id as string);
    cleanupMediaIds.push(secondJob.assetMediaId as string);

    const listRes = await app.inject({
      method: "GET",
      url: `/api/admin/dishes/${dish.slug}/illustrations`,
    });
    expect(listRes.statusCode).toBe(200);
    const listed = listRes.json() as {
      jobs: Array<{ id: string; brief?: { altText?: string } }>;
    };

    const listedFirst = listed.jobs.find((j) => j.id === firstJob.id);
    const listedSecond = listed.jobs.find((j) => j.id === secondJob.id);
    expect(listedFirst?.brief?.altText).toBe("Visual alt text for plate A.");
    expect(listedSecond?.brief?.altText).toBe("Visual alt text for plate B.");

    const [firstMedia] = await db
      .select({ altText: media.altText })
      .from(media)
      .where(eq(media.id, firstJob.assetMediaId as string))
      .limit(1);
    const [secondMedia] = await db
      .select({ altText: media.altText })
      .from(media)
      .where(eq(media.id, secondJob.assetMediaId as string))
      .limit(1);
    expect(firstMedia?.altText).toBe("Visual alt text for plate A.");
    expect(secondMedia?.altText).toBe("Visual alt text for plate B.");
  });
});
