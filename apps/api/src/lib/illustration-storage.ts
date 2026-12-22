import { Readable } from "node:stream";
import { anatomyIllustrationJobs, db, media } from "@gustale/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { httpError } from "../errors.js";
import { getObjectBuffer, removeObject, uploadStream } from "./minio.js";

// =====================================================================
// THE STORAGE SEAM
// =====================================================================
//
// The service writes to object storage, and the STORAGE IS INJECTED.
//
// The reason is the same as the transport's: a test must not depend on a
// running MinIO. The default implementation is MinIO; a test supplies an
// in-memory one and the suite proves the SERVICE's behaviour -- the
// idempotency, the invalidation, the audit trail -- rather than
// re-proving that S3 works.
//
// The interface is deliberately small: put a buffer at a key in a bucket.
export interface IllustrationStorage {
  put(
    bucket: string,
    key: string,
    bytes: Buffer,
    mimeType: string,
  ): Promise<void>;
  /**
   * REMOVE an object.
   *
   * It exists for ONE reason: the upload path writes its objects
   * BEFORE its database transaction, because a transaction cannot roll
   * back a PUT. If the transaction then fails, the objects are
   * orphans, and the compensation is to delete them.
   *
   * A test supplies an in-memory store and can therefore PROVE that
   * the compensation runs, rather than taking it on trust.
   */
  remove(bucket: string, key: string): Promise<void>;
  /** Read an object's bytes (used by admin Vision auto-annotation). */
  get?(bucket: string, key: string): Promise<Buffer>;
}

/** THE REAL STORAGE: MinIO. */
export const minioIllustrationStorage: IllustrationStorage = {
  async put(bucket, key, bytes, mimeType) {
    await uploadStream(
      bucket,
      key,
      Readable.from(bytes),
      bytes.byteLength,
      mimeType,
    );
  },
  async remove(bucket, key) {
    await removeObject(bucket, key);
  },
  async get(bucket, key) {
    return await getObjectBuffer(bucket, key);
  },
};

/**
 * THE STORAGE THE ROUTES USE.
 *
 * The service takes its storage as an argument, which is how a unit
 * test proves the service's behaviour without a running MinIO. But a
 * ROUTE cannot pass an argument, so the routes need a default they can
 * reach -- and a test that exercises the route end to end needs to
 * swap THAT default for an in-memory one.
 *
 * So this is a settable module-level default. It starts as MinIO and
 * it is MinIO in production; a test replaces it and puts it back.
 */
let routeStorage: IllustrationStorage = minioIllustrationStorage;

/** Replace the storage the routes use. Returns the previous one. */
export function setRouteIllustrationStorage(
  storage: IllustrationStorage,
): IllustrationStorage {
  const previous = routeStorage;
  routeStorage = storage;
  return previous;
}

/** The storage the routes use right now. */
export function getRouteIllustrationStorage(): IllustrationStorage {
  return routeStorage;
}

// =====================================================================
// THE BRIEF, VALIDATED
// =====================================================================

/**
 * THE BRIEF SCHEMA.
 *
 * The list fields have a MINIMUM LENGTH OF ONE for the components: a
 * brief with no visible components produces a picture with nothing to
 * point at, and the editor would find that out only after paying for a
 * generation.
 *
 * The `scopeCaption` may be EMPTY -- it is a caption for the reader,
 * and it does not change the image. An empty caption is caught later,
 * at APPROVAL, where the editor can see what they are publishing.
 */
export const illustrationBriefSchema = z.object({
  preparation: z.string().trim().min(1).max(400),
  servingMoment: z.string().trim().min(1).max(400),
  vessel: z.string().trim().min(1).max(400),
  angle: z.string().trim().min(1).max(200),
  visibleComponents: z.array(z.string().trim().min(1).max(120)).min(1).max(30),
  exclusions: z.array(z.string().trim().min(1).max(120)).max(30),
  scopeCaption: z.string().trim().max(600),
  aspectRatio: z.enum(["1:1", "4:3", "3:4", "16:9"]),
});

/** The brief, parsed. */
export type ParsedBrief = z.infer<typeof illustrationBriefSchema>;

// =====================================================================
// THE JOB'S STATE, AS THE API SEES IT
// =====================================================================

export interface IllustrationJobView {
  id: string;
  dishId: string;
  preparationKey: string;
  briefRevisionHash: string;
  brief: unknown;
  status: string;
  provider: string;
  model: string;
  prompt: string;
  promptRevision: string;
  aspectRatio: string;
  assetMediaId: string | null;
  approvedMediaId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  attemptCount: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

// =====================================================================
// READING
// =====================================================================

/**
 * READ THE JOB FOR ONE BRIEF.
 *
 * This is the idempotency lookup. The generate route calls it FIRST,
 * before it does anything else.
 */
export async function findJobForBrief(
  dishId: string,
  preparationKey: string,
  briefRevisionHash: string,
): Promise<IllustrationJobView | null> {
  const rows = await db
    .select()
    .from(anatomyIllustrationJobs)
    .where(
      and(
        eq(anatomyIllustrationJobs.dishId, dishId),
        eq(anatomyIllustrationJobs.preparationKey, preparationKey),
        eq(anatomyIllustrationJobs.briefRevisionHash, briefRevisionHash),
      ),
    )
    .limit(1);
  const row = rows[0];
  return row ? (row as unknown as IllustrationJobView) : null;
}

/**
 * WAIT FOR A JOB TO LEAVE THE `generating` STATE.
 *
 * The other request that won the claim is calling MiniMax right now.
 * The only way to honour "never duplicate a completed MiniMax call" is
 * to WAIT for their call rather than start a second one -- the call may
 * yet succeed, and a second would be a second bill for one picture.
 *
 * The wait is bounded: a provider call that has not finished in two
 * minutes is not coming back, and the editor should be told rather than
 * left hanging.
 */
export async function waitForJobToSettle(
  jobId: string,
  timeoutMs = 120_000,
): Promise<IllustrationJobView> {
  const deadline = Date.now() + timeoutMs;
  // 250ms between reads: fast enough that a normal generation is
  // picked up almost immediately, slow enough not to hammer the
  // database.
  const POLL_MS = 250;
  while (Date.now() < deadline) {
    const row = await db
      .select()
      .from(anatomyIllustrationJobs)
      .where(eq(anatomyIllustrationJobs.id, jobId))
      .limit(1);
    const current = row[0] as unknown as IllustrationJobView | undefined;
    if (current && current.status !== "generating") {
      return current;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  // The timeout. The job is still `generating`; hand back what we
  // know and let the caller report it honestly.
  const rows = await db
    .select()
    .from(anatomyIllustrationJobs)
    .where(eq(anatomyIllustrationJobs.id, jobId))
    .limit(1);
  const current = rows[0] as unknown as IllustrationJobView | undefined;
  if (!current) {
    throw httpError(
      409,
      "job_claim_lost",
      "The illustration job could not be read back. Please try again.",
    );
  }
  return current;
}

/** THE JOB LIST FOR ONE DISH, NEWEST FIRST. */
export async function listJobsForDish(
  dishId: string,
): Promise<IllustrationJobView[]> {
  const rows = await db
    .select()
    .from(anatomyIllustrationJobs)
    .where(eq(anatomyIllustrationJobs.dishId, dishId))
    .orderBy(desc(anatomyIllustrationJobs.createdAt));
  return rows as unknown as IllustrationJobView[];
}

/**
 * THE APPROVED ASSET FOR A DISH, OR NULL.
 *
 * The reader path calls this. It is a single indexed lookup.
 */
export async function findApprovedMedia(dishId: string): Promise<{
  mediaId: string;
  storageKey: string;
  variants: Record<string, string>;
  width: number | null;
  height: number | null;
  altText: string | null;
  scopeCaption: string | null;
  provenance: unknown;
  isAiIllustration: boolean;
} | null> {
  const rows = await db
    .select({
      mediaId: anatomyIllustrationJobs.approvedMediaId,
      updatedAt: anatomyIllustrationJobs.updatedAt,
    })
    .from(anatomyIllustrationJobs)
    .where(
      and(
        eq(anatomyIllustrationJobs.dishId, dishId),
        sql`${anatomyIllustrationJobs.approvedMediaId} IS NOT NULL`,
      ),
    )
    .orderBy(desc(anatomyIllustrationJobs.updatedAt))
    .limit(1);

  const mediaId = rows[0]?.mediaId;
  if (!mediaId) return null;

  const mediaRows = await db
    .select()
    .from(media)
    .where(eq(media.id, mediaId))
    .limit(1);
  const row = mediaRows[0];
  if (!row) return null;

  return {
    mediaId: row.id,
    storageKey: row.storageKey,
    variants: row.variants,
    width: row.width,
    height: row.height,
    altText: row.altText,
    scopeCaption: row.scopeCaption,
    provenance: row.provenance,
    isAiIllustration: row.isAiIllustration,
  };
}
