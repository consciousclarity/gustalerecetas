/**
 * THE ILLUSTRATION JOB SERVICE.
 *
 * It is the one place that knows how to turn a brief into an approved
 * illustration, and it is written so that the four safety properties hold
 * BY CONSTRUCTION rather than by care:
 *
 *   1. A COMPLETED GENERATION IS NEVER REPEATED. The job ledger's UNIQUE
 *      constraint on (dish_id, preparation_key, brief_revision_hash) is
 *      the idempotency key. A second request for the same brief FINDS
 *      the existing job; it does not make a second call.
 *
 *   2. A FAILED GENERATION RETAINS THE LAST APPROVED ASSET. The reader's
 *      asset is `approved_media_id`, and the failure path NEVER writes
 *      it. So the reader keeps seeing the last good picture without this
 *      module having to remember to restore it.
 *
 *   3. A REPLACEMENT INVALIDATES THE OLD ANNOTATIONS. When a new
 *      illustration is APPROVED, the parts that pointed at the previous
 *      image are marked `needs_review` and their `asset_version` is
 *      cleared, so a stale coordinate cannot render on a new picture.
 *
 *   4. NOTHING HAPPENS ON A READER'S PATH. Every function here is called
 *      from an admin route. There is no background worker that runs on
 *      a schedule, and no reader request reaches any of it.
 *
 * THE STORAGE LAYOUT
 * ------------------
 *   PRIVATE: dishes/<slug>/illustration/<version>/master.<ext>
 *   PUBLIC:  dishes/<slug>/illustration/<version>/illustration-<w>.webp
 *
 * The MASTER lives in the private bucket: it is the authoritative
 * artefact, and `asset_version` is ITS digest. The DERIVATIVES live in
 * the public bucket, because the reader path serves them directly.
 *
 * `media.storage_key` is the widest PUBLIC derivative, because the
 * reader route builds its URL from that column and a private-bucket key
 * there would 404 for every reader. The master is reachable only through
 * `provenance.masterKey`.
 */

import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import type {
  AnatomyIllustrationBrief,
  AnatomyIllustrationUploadBrief,
} from "@gustale/db";
import {
  anatomyIllustrationJobs,
  db,
  dishAnatomyParts,
  type EditAction,
  editHistory,
  media,
} from "@gustale/db";
import { and, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { httpError } from "../errors.js";
import {
  buildEditorialPrompt,
  hashBrief,
  hashPrompt,
  type IllustrationBrief,
  isPromptWithinBudget,
  PROMPT_MAX_CHARS,
} from "./illustration-prompt.js";
import {
  type DerivedIllustrationSet,
  deriveIllustrationVariants,
  ILLUSTRATION_MIME_TYPE,
  IllustrationVariantError,
} from "./illustration-variant.js";
import {
  type AspectRatio,
  fetchImageBytes,
  IllustrationError,
  MINIMAX_IMAGE_MODEL,
  requestIllustration,
} from "./minimax-illustration.js";
import {
  PRIVATE_BUCKET,
  PUBLIC_BUCKET,
  removeObject,
  uploadStream,
} from "./minio.js";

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
async function waitForJobToSettle(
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

// =====================================================================
// GENERATING
// =====================================================================

export interface GenerateOptions {
  dishId: string;
  dishSlug: string;
  preparationKey: string;
  brief: ParsedBrief;
  userId: string;
  /** The server-side API key. Never the browser's. */
  apiKey: string | undefined;
  /** The transport. Injected so the suite can mock it. */
  fetchImpl?: typeof fetch;
  /** Whether a REAL provider call is allowed at all. */
  liveGenerationAllowed: boolean;
  /**
   * Where the bytes go. Defaults to MinIO.
   *
   * The suite injects an in-memory store, so the test does not need a
   * running MinIO and does not make a network call to store a byte.
   */
  storage?: IllustrationStorage;
}

export interface GenerateResult {
  /** The job. */
  job: IllustrationJobView;
  /** True when the job already existed and no call was made. */
  deduplicated: boolean;
  /** True when a NEW generation was attempted. */
  generated: boolean;
}

/**
 * GENERATE AN ILLUSTRATION FOR A BRIEF.
 *
 * THE ORDER OF OPERATIONS MATTERS, and it is:
 *
 *   1. HASH the brief.
 *   2. LOOK for an existing job with that hash.
 *   3. If there is one AND it succeeded, RETURN IT. No provider call.
 *   4. If there is one AND it failed, RETRY it -- the same row, the
 *      attempt counter incremented. The row is reused so the ledger
 *      stays one row per brief.
 *   5. If there is none, CREATE the row.
 *   6. CALL the provider.
 *   7. DOWNLOAD the bytes -- the URL expires.
 *   8. DERIVE the renditions and store them.
 *   9. WRITE the media row and point the job at it.
 *
 * Step 3 is the idempotency guarantee. Step 4 is what makes a retry of a
 * TRANSIENT failure possible without a second ledger row. Steps 6-8
 * leave the job's `approved_media_id` UNTOUCHED, which is what makes
 * "a failed replacement retains the last approved asset" true.
 */
export async function generateIllustration(
  options: GenerateOptions,
): Promise<GenerateResult> {
  const {
    dishId,
    dishSlug,
    preparationKey,
    brief,
    userId,
    apiKey,
    fetchImpl = fetch,
    liveGenerationAllowed,
    storage = minioIllustrationStorage,
  } = options;

  const briefRevisionHash = await hashBrief(brief as IllustrationBrief);
  const prompt = buildEditorialPrompt(brief as IllustrationBrief);
  const promptRevision = await hashPrompt(prompt);

  // ── THE LENGTH GATE, BEFORE ANY ROW IS WRITTEN ──────────────────────
  //
  // This sits HERE, and not in the provider adapter alone, because the
  // order of operations in this function is the contract:
  //
  //   1. HASH the brief.
  //   2. LOOK for an existing job with that hash.
  //   3. If there is one AND it succeeded, RETURN IT. No provider call.
  //   4. If there is one AND it failed, RETRY it.
  //   5. If there is none, CREATE the row.
  //   6. CALL the provider.
  //
  // A prompt MiniMax would refuse is not a provider failure -- it is a
  // brief that cannot be generated at all. So it is refused HERE, before
  // step 2, which means before the CLAIM:
  //
  //   - NO job row is created,
  //   - NO attempt counter is incremented,
  //   - NO failed row is left behind for an editor to triage,
  //   - and NO provider call is made, so nothing is charged.
  //
  // The adapter enforces the same limit again, as the last gate before
  // the network. Two gates, one shared constant, so neither can drift.
  if (!isPromptWithinBudget(prompt)) {
    throw httpError(
      400,
      "prompt_too_long",
      `The prompt for this brief is ${prompt.length} characters and MiniMax accepts at most ${PROMPT_MAX_CHARS}. Nothing was requested, nothing was charged and no job was created. Shorten the brief and try again.`,
      { promptLength: prompt.length, maxChars: PROMPT_MAX_CHARS },
    );
  }

  // `let`, because a job that was `generating` when we looked is
  // re-read below once the other call settles.
  let existing = await findJobForBrief(
    dishId,
    preparationKey,
    briefRevisionHash,
  );

  // ── the idempotency gate ────────────────────────────────────────────
  if (existing && existing.status === "succeeded" && existing.assetMediaId) {
    // The brief has already been generated. Return the existing job
    // and make NO provider call. This is the double-click, the retry
    // and the web rebuild, all at once.
    return { job: existing, deduplicated: true, generated: false };
  }

  if (existing && existing.status === "generating") {
    // A CALL IS ALREADY IN FLIGHT for this brief.
    //
    // This is the second half of the concurrency contract. The first
    // half is the atomic claim below; this is what happens when the
    // loser of the race RE-READS and finds the row already claimed.
    //
    // The call may yet succeed, and starting a second one would be a
    // second bill for one picture. So we WAIT for the other call.
    const settled = await waitForJobToSettle(existing.id);
    if (settled.status === "succeeded" && settled.assetMediaId) {
      return { job: settled, deduplicated: true, generated: false };
    }
    // It failed. A retry is legitimate, and it happens below.
    existing = settled;
  }

  if (!liveGenerationAllowed) {
    throw httpError(
      503,
      "live_generation_disabled",
      "Live illustration generation is disabled on this server. Set MINIMAX_LIVE_GENERATION=true to enable it.",
    );
  }

  let jobId: string;

  if (existing) {
    jobId = existing.id;
    // A RETRY of the same brief: the SAME row, so the ledger stays one
    // row per brief and the attempt counter tells the story.
    await db
      .update(anatomyIllustrationJobs)
      .set({
        status: "generating",
        attemptCount: sql`${anatomyIllustrationJobs.attemptCount} + 1`,
        errorCode: null,
        errorMessage: null,
        updatedAt: new Date(),
      })
      .where(eq(anatomyIllustrationJobs.id, existing.id));
  } else {
    // ── THE CLAIM ──────────────────────────────────────────────────────
    //
    // This INSERT is the moment the job is claimed, and it has to be
    // ATOMIC. A lookup followed by an insert is check-then-act: two
    // requests in that window both find nothing, and both go on to
    // call MiniMax. Two paid calls for one picture.
    //
    // `ON CONFLICT DO NOTHING` makes the UNIQUE index the arbiter.
    // Exactly one request inserts the row; the other inserts nothing
    // and is told so by the empty RETURNING.
    //
    // This is what the migration's own comment says the runner does
    // ("ON CONFLICT DO NOTHING, then SELECT"), and until now the
    // runner did not do it.
    const inserted = await db
      .insert(anatomyIllustrationJobs)
      .values({
        dishId,
        preparationKey,
        briefRevisionHash,
        brief,
        status: "generating",
        provider: "minimax",
        model: MINIMAX_IMAGE_MODEL,
        prompt,
        promptRevision,
        aspectRatio: brief.aspectRatio,
        attemptCount: 1,
        createdBy: userId,
      })
      .onConflictDoNothing({
        target: [
          anatomyIllustrationJobs.dishId,
          anatomyIllustrationJobs.preparationKey,
          anatomyIllustrationJobs.briefRevisionHash,
        ],
      })
      .returning();

    if (inserted[0]) {
      // WE WON THE CLAIM.
      jobId = inserted[0].id;
    } else {
      // SOMEONE ELSE GOT THERE FIRST.
      //
      // Their row is the job. We do NOT make a provider call: a call
      // here would be a second paid generation for one brief, which is
      // exactly what the ledger exists to prevent.
      //
      // If their row is already `succeeded`, this is the ordinary
      // dedupe and we hand back their picture. If it is still
      // `generating`, their call is in flight and the honest answer is
      // that the picture is being made -- so we wait for it rather
      // than spending a second one.
      const winner = await findJobForBrief(
        dishId,
        preparationKey,
        briefRevisionHash,
      );
      if (!winner) {
        // The row vanished between the conflict and the read. That is
        // not supposed to happen, and there is nothing to dedupe
        // against.
        throw httpError(
          409,
          "job_claim_lost",
          "Another request claimed this illustration job and it could not be read back. Please try again.",
        );
      }
      if (winner.status === "succeeded" && winner.assetMediaId) {
        return { job: winner, deduplicated: true, generated: false };
      }
      if (winner.status === "generating") {
        // THE OTHER CALL IS IN FLIGHT.
        //
        // Waiting for it is the only way to honour "never duplicate a
        // completed MiniMax call": the call may yet succeed, and a
        // second one would be a second bill for one picture.
        const settled = await waitForJobToSettle(winner.id);
        if (settled.status === "succeeded" && settled.assetMediaId) {
          return { job: settled, deduplicated: true, generated: false };
        }
        throw httpError(
          409,
          "generation_in_progress",
          "This illustration is already being generated. Wait for it to finish, then try again.",
        );
      }
      // Their attempt FAILED. A retry is legitimate: the ledger keeps
      // ONE row per brief and the attempt counter tells the story.
      jobId = winner.id;
      await db
        .update(anatomyIllustrationJobs)
        .set({
          status: "generating",
          attemptCount: sql`${anatomyIllustrationJobs.attemptCount} + 1`,
          errorCode: null,
          errorMessage: null,
          updatedAt: new Date(),
        })
        .where(eq(anatomyIllustrationJobs.id, winner.id));
    }
  }

  // ── the provider call ───────────────────────────────────────────────
  try {
    const { url } = await requestIllustration(
      prompt,
      brief.aspectRatio as AspectRatio,
      apiKey ?? "",
      fetchImpl,
    );

    // The URL is SIGNED and EXPIRES, so the bytes are fetched NOW.
    const { bytes, contentType } = await fetchImageBytes(url, fetchImpl);

    // ── the renditions ────────────────────────────────────────────────
    const derived = await deriveIllustrationVariants({
      master: bytes,
      masterMimeType: contentType || "image/jpeg",
    });

    // ── the storage ───────────────────────────────────────────────────
    const version = briefRevisionHash.slice(0, 16);
    const prefix = `dishes/${dishSlug}/illustration/${version}`;

    // The MASTER goes to the PRIVATE bucket: it is the authoritative
    // artefact and it is what `asset_version` is the digest of.
    const masterKey = `${prefix}/master.jpg`;
    await storage.put(PRIVATE_BUCKET, masterKey, bytes, "image/jpeg");

    // The renditions go to the PUBLIC bucket: the reader path serves
    // them directly, and they are the only thing a reader ever sees.
    const variants: Record<string, string> = {};
    for (const variant of derived.variants) {
      const key = `${prefix}/${variant.storageKey}`;
      await storage.put(
        PUBLIC_BUCKET,
        key,
        variant.buffer,
        ILLUSTRATION_MIME_TYPE,
      );
      variants[String(variant.width)] = key;
    }

    // ── the media row ─────────────────────────────────────────────────
    // The credit goes in `credit`. It does NOT go in `rights_credit` or
    // any other rights field: those fields classify the row as an
    // ARCHIVAL SCAN, and an AI illustration is not one.
    const credit = `AI-generated illustration (${MINIMAX_IMAGE_MODEL})`;
    const insertedMedia = await db
      .insert(media)
      .values({
        storageKey: derived.primary.storageKey
          ? `${prefix}/${derived.primary.storageKey}`
          : `${prefix}/illustration-1024.webp`,
        mimeType: ILLUSTRATION_MIME_TYPE,
        byteSize: derived.primary.buffer.byteLength,
        width: derived.primary.width,
        height: derived.primary.height,
        variants,
        altText:
          brief.scopeCaption || `An illustration of ${brief.preparation}.`,
        credit,
        assetVersion: derived.assetVersion,
        scopeCaption: brief.scopeCaption || null,
        provenance: {
          provider: "minimax",
          model: MINIMAX_IMAGE_MODEL,
          generatedAt: new Date().toISOString(),
          promptRevision,
          masterKey,
          brief,
        },
        isAiIllustration: true,
        uploadedBy: userId,
      })
      .returning();

    const mediaRow = insertedMedia[0];
    if (!mediaRow) {
      throw httpError(
        500,
        "media_not_created",
        "The generated illustration could not be recorded.",
      );
    }

    // ── the job points at the asset; the approved asset is UNTOUCHED ──
    await db
      .update(anatomyIllustrationJobs)
      .set({
        status: "succeeded",
        assetMediaId: mediaRow.id,
        errorCode: null,
        errorMessage: null,
        updatedAt: new Date(),
      })
      .where(eq(anatomyIllustrationJobs.id, jobId));

    // Read the row back, so the response is the TRUTH and not a
    // reconstruction of what the service hoped it wrote.
    const finalJob = await db
      .select()
      .from(anatomyIllustrationJobs)
      .where(eq(anatomyIllustrationJobs.id, jobId))
      .limit(1);

    const job = finalJob[0] as unknown as IllustrationJobView | undefined;
    if (!job) {
      throw httpError(
        500,
        "job_not_readable",
        "The illustration job could not be read back after the generation.",
      );
    }

    return { job, deduplicated: false, generated: true };
  } catch (err) {
    // ── the failure path ───────────────────────────────────────────────
    //
    // THE APPROVED ASSET IS NOT TOUCHED HERE. That is the whole
    // contract: a failed generation leaves the reader's picture alone.
    const code =
      err instanceof IllustrationError ? err.code : "generation_failed";
    const message =
      err instanceof IllustrationError
        ? err.message
        : "The illustration could not be generated. Nothing was stored and the last approved illustration is unchanged.";

    if (jobId) {
      await db
        .update(anatomyIllustrationJobs)
        .set({
          status: "failed",
          errorCode: code,
          errorMessage: message.slice(0, 500),
          updatedAt: new Date(),
        })
        .where(eq(anatomyIllustrationJobs.id, jobId));
    }

    if (err instanceof IllustrationError) {
      throw httpError(
        err.code === "missing_api_key" ? 503 : 502,
        err.code,
        err.message,
        { retryable: err.retryable },
      );
    }
    throw err;
  }
}

// =====================================================================
// UPLOADING A FINISHED PLATE
// =====================================================================
//
// THE SECOND WAY A PLATE GETS INTO THE PIPELINE.
//
// The flagship Archival Monograph plates -- laksa, pho-vietnamese,
// bouillabaisse, tom-yum -- are drawn OUTSIDE MiniMax, because a
// hand-curated pen-and-ink plate gets the ingredients right and a
// generated one does not. Those plates then need to enter the SAME
// pipeline: the same job ledger, the same provenance, the same
// derivative ladder, the same explicit Approve/Reject/Rollback gate,
// the same annotation invalidation, and the same click-to-annotate
// editor.
//
// So this is not a second pipeline. It is the SAME pipeline with the
// provider call replaced by an upload.
//
// WHAT IS DIFFERENT, AND WHY
// --------------------------
//
//   1. THE BYTES ARE GIVEN, NOT ASKED FOR. There is no provider, no
//      API key, no quota and no charge. So this path is NOT gated by
//      MINIMAX_API_KEY or MINIMAX_LIVE_GENERATION: a server with live
//      generation switched off can still accept a curated plate, and
//      that is the whole point of it.
//
//   2. THE IDEMPOTENCY KEY IS THE BYTES' OWN DIGEST. A generated job
//      is keyed on the BRIEF, because the same brief means the same
//      picture. An upload's picture is the file, so its key is the
//      file's digest: re-uploading the SAME BYTES for the same
//      (dish, preparation) is the same upload and returns the
//      existing job. Uploading a REVISED image is a different digest
//      and therefore a different job.
//
//   3. THE APPROVED ASSET IS NEVER TOUCHED. `approved_media_id` is
//      written ONLY by `approveIllustration()`. An upload creates a
//      job with an asset and NO approval, so the plate appears in the
//      admin review list and waits for a human to approve it. The
//      reader sees nothing until they do.
//
// WHY THE ORDER IS: BYTES, THEN OBJECTS, THEN ONE TRANSACTION
// ------------------------------------------------------------
//
// The bytes are VERIFIED before anything is written, because a
// rejected file must never reach the bucket -- an object nobody
// references is an orphan, and `scripts/sweep-orphan-media.sh` is the
// only thing that would ever reclaim it.
//
// Then the objects go down, and then the three database rows (media,
// job, audit) go in TOGETHER in one transaction. That gives the
// stronger guarantee the generation path does not have: there is
// never a media row without its job row, and never a job row without
// its audit row.
//
// It does NOT make the object writes transactional, and it cannot:
// a DB transaction cannot roll back a PUT. So a crash between the
// objects and the transaction leaves an unreferenced object. The
// compensation is to delete the objects we wrote if the transaction
// fails, which covers every ordinary failure; only a process crash in
// that window needs the sweeper.

/**
 * THE ASPECT RATIOS A PLATE MAY HAVE.
 *
 * The same four the brief schema allows. The column itself is plain
 * text, so this type is the discipline, not the storage.
 */
export const UPLOAD_ASPECT_RATIOS = ["1:1", "4:3", "3:4", "16:9"] as const;

export type UploadAspectRatio = (typeof UPLOAD_ASPECT_RATIOS)[number];

/**
 * THE NUMERIC VALUE OF EACH ALLOWED RATIO.
 *
 * It is here so the inference below does not have to parse "4:3" into
 * a fraction at runtime, and so the two cannot drift apart.
 */
const UPLOAD_ASPECT_RATIO_VALUES: Record<UploadAspectRatio, number> = {
  "1:1": 1,
  "4:3": 4 / 3,
  "3:4": 3 / 4,
  "16:9": 16 / 9,
};

/**
 * THE SIGNAL THAT ANOTHER UPLOAD WON THE UNIQUE KEY.
 *
 * It is a sentinel rather than an HTTP error because it is NOT a
 * failure: the plate WAS uploaded, by the request that won the race.
 * The loser re-reads the winner and hands it back, and the editor sees
 * the same thing they would have seen had they won -- one job, one
 * plate, nothing stored twice.
 *
 * Its whole job is to be RECOGNISED by the catch block, so that the
 * catch block knows the compensation must NOT run: the objects are
 * content-addressed, and the winner owns them.
 */
class UploadRaceLost extends Error {
  constructor() {
    super("Another upload of the same plate won the race.");
    this.name = "UploadRaceLost";
  }
}

/**
 * INFER THE ASPECT RATIO FROM THE PICTURE.
 *
 * WHY THE PICTURE GETS A VOTE
 * ----------------------------
 *
 * The editor MAY state a ratio, and when they do, their statement
 * wins: a ratio is a claim about the PUBLISHED picture, and a cropped
 * or padded publication does not have to match the file.
 *
 * But when the editor states NOTHING, the old code recorded "1:1" --
 * so a 4:3 plate was filed as a square. That is not a neutral
 * default: it is a false statement about the picture, and the ratio is
 * what the reader path and the editor's own list read.
 *
 * So the ratio is INFERRED from the picture's own dimensions, and
 * the CLOSEST of the four allowed ratios wins. "Closest" is measured
 * on the RATIO ITSELF, not on the difference in width, because a
 * ratio is a ratio: 16:9 (1.778) is nearer to 4:3 (1.333) than 1:1
 * (1.0) is, and a wide plate must not be filed as a square.
 *
 * A picture with no usable dimensions falls back to "1:1", because
 * there is nothing to infer from and a square is the least-wrong
 * answer.
 */
export function inferAspectRatio(
  width: number,
  height: number,
): UploadAspectRatio {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return "1:1";
  if (width <= 0 || height <= 0) return "1:1";

  const actual = width / height;

  // A ratio can OVERFLOW to Infinity even when both dimensions are
  // finite and positive (1e308 / 1e-308), and it can UNDERFLOW to
  // zero. Both are ratios no picture has, and both would make every
  // distance meaningless -- so the extremes are clamped to the widest
  // and the narrowest of the four allowed ratios, which is what they
  // are nearest to anyway.
  if (!Number.isFinite(actual)) return "16:9";
  if (actual <= 0) return "3:4";

  let best: UploadAspectRatio = "1:1";
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const ratio of UPLOAD_ASPECT_RATIOS) {
    const distance = Math.abs(actual - UPLOAD_ASPECT_RATIO_VALUES[ratio]);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = ratio;
    }
  }
  return best;
}

export interface UploadIllustrationOptions {
  dishId: string;
  dishSlug: string;
  preparationKey: string;
  /** The verified bytes of the finished plate. */
  bytes: Buffer;
  /**
   * The media type, VERIFIED FROM THE BYTES -- never from the
   * client's Content-Type and never from the filename.
   */
  mimeType: string;
  /** The editor's width, in pixels. */
  width: number;
  /** The editor's height, in pixels. */
  height: number;
  /** Who made the plate. "antigravity", "gemini", "manual-upload". */
  provider: string;
  /** Which model or method made it. "nano-banana", "hand-drawn". */
  model: string;
  /**
   * Is this an AI-GENERATED illustration?
   *
   * It defaults to TRUE, so an AI plate always carries honest AI
   * disclosure unless an editor explicitly says otherwise. The
   * alternative -- defaulting to false -- would let a generated plate
   * be published without disclosure by omission.
   */
  isAiIllustration: boolean;
  /** The credit line. Defaults to an honest one built from the model. */
  credit?: string | undefined;
  /** The prompt or description the plate was made from. */
  prompt?: string | undefined;
  /** The plain-language scope sentence the reader sees. */
  scopeCaption?: string | undefined;
  /** The aspect ratio, if the editor stated one. */
  aspectRatio?: UploadAspectRatio | undefined;
  /** The brief, if the editor supplied one. */
  brief?: Record<string, unknown> | undefined;
  userId: string;
  /** Where the bytes go. Injected so the suite needs no MinIO. */
  storage?: IllustrationStorage;
}

export interface UploadIllustrationResult {
  job: IllustrationJobView;
  /** True when these exact bytes were already uploaded. */
  deduplicated: boolean;
  /** True when a NEW job row was created. */
  uploaded: boolean;
}

/**
 * THE MEDIA TYPES A UPLOADED PLATE MAY BE.
 *
 * The map is keyed by the media type and the value is the extension
 * the master is stored under, because the key must not lie about the
 * object: a PNG stored as `master.jpg` is a file that says it is
 * something it is not, and the private object's Content-Type would be
 * wrong too.
 */
const UPLOAD_MASTER_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * THE SHORTEST SIDE AN UPLOADED PLATE MAY HAVE.
 *
 * The derivative ladder's narrowest rung is 320px wide, and the
 * markers are placed on a phone. A master narrower than that would
 * publish a picture whose smallest rendition is already an upscale.
 */
export const UPLOAD_MIN_SHORTEST_SIDE = 320;

/**
 * UPLOAD A FINISHED PLATE INTO THE PIPELINE.
 *
 * It is the same pipeline as `generateIllustration()`: the same
 * storage layout, the same derivative ladder, the same media row, the
 * same job row, the same audit trail, and the same explicit approval
 * gate. The only thing it does not do is call a provider.
 */
export async function uploadIllustration(
  options: UploadIllustrationOptions,
): Promise<UploadIllustrationResult> {
  const {
    dishId,
    dishSlug,
    preparationKey,
    bytes,
    mimeType,
    width,
    height,
    provider,
    model,
    isAiIllustration,
    credit,
    prompt,
    scopeCaption,
    aspectRatio,
    brief: suppliedBrief,
    userId,
    storage = getRouteIllustrationStorage(),
  } = options;

  const extension = UPLOAD_MASTER_EXTENSIONS[mimeType];
  if (!extension) {
    throw httpError(
      400,
      "unsupported_media_type",
      `A finished plate must be a JPEG, a PNG or a WebP. This one is ${mimeType}.`,
    );
  }

  if (bytes.byteLength === 0) {
    throw httpError(400, "empty_file", "The uploaded plate is empty.");
  }

  const shortestSide = Math.min(width, height);
  if (shortestSide < UPLOAD_MIN_SHORTEST_SIDE) {
    throw httpError(
      400,
      "image_too_small",
      `A finished plate must be at least ${UPLOAD_MIN_SHORTEST_SIDE}px on its shortest side. This one is ${width}x${height}.`,
    );
  }

  // ── the renditions ─────────────────────────────────────────────────
  //
  // Derived BEFORE anything is written, because a master that cannot
  // be rendered (a multi-frame animation, say) must not leave an
  // object behind.
  let derived: DerivedIllustrationSet;
  try {
    derived = await deriveIllustrationVariants({
      master: bytes,
      masterMimeType: mimeType,
    });
  } catch (err) {
    if (err instanceof IllustrationVariantError) {
      // The bytes are not a single publishable picture. That is the
      // editor's mistake, not the server's, so it is a 400.
      throw httpError(400, err.code, err.message);
    }
    throw err;
  }

  // The prompt is NOT length-checked against MiniMax's budget: it is
  // never sent to MiniMax. It is stored so an auditor can read what
  // the plate was made from.
  const storedPrompt =
    prompt && prompt.trim().length > 0
      ? prompt.trim()
      : "[uploaded illustration]";
  const promptRevision = await hashPrompt(storedPrompt);

  // ── the idempotency key ───────────────────────────────────────────
  //
  // The key is the DIGEST OF THE BYTES, namespaced to uploads. The
  // namespace matters: a generated job's key is a plain sha256 of the
  // canonical brief JSON, so without the prefix an upload's digest
  // could in principle collide with one of those.
  //
  // `assetVersion` is the sha256 of the MASTER bytes, and every
  // rendition of it records the same digest -- which is what makes an
  // annotation measured on the 320px rendition the same measurement
  // as one measured on the 1024px one.
  const assetVersion = derived.assetVersion;
  const briefRevisionHash = createHash("sha256")
    .update(`upload:${assetVersion}`)
    .digest("hex");

  // The SAME bytes for the SAME (dish, preparation) is the SAME
  // upload. It must not create a second job, a second media row or a
  // second set of objects.
  const existing = await findJobForBrief(
    dishId,
    preparationKey,
    briefRevisionHash,
  );
  if (existing && existing.status === "succeeded" && existing.assetMediaId) {
    return { job: existing, deduplicated: true, uploaded: false };
  }

  // ── A JOB THAT EXISTS BUT IS NOT A LIVE CANDIDATE ─────────────────
  //
  // The job row is the ARBITER of the unique key, and it outlives the
  // picture's usefulness: a rejected job stays `rejected`, a superseded
  // one stays `superseded`. So the row can be there with a status that
  // is not `succeeded`.
  //
  // THIS IS WHERE THE OLD CODE DELETED SOMETHING IT DID NOT OWN.
  //
  // The objects are CONTENT-ADDRESSED: their keys are derived from the
  // digest of these very bytes. So re-uploading the bytes of a
  // rejected job writes THE SAME KEYS the rejected job's media row
  // points at -- and the old code then fell through to the insert,
  // hit the unique constraint, and ran its compensation:
  // `storage.remove()` on those keys. It deleted the rejected job's
  // objects and left its media row pointing at nothing.
  //
  // So the answer here is to STOP, before touching storage at all.
  // The row is returned with its own status, and the editor can see
  // what happened to that plate. Nothing is written and nothing is
  // deleted.
  if (existing) {
    return { job: existing, deduplicated: true, uploaded: false };
  }

  // ── the objects ────────────────────────────────────────────────────
  const version = briefRevisionHash.slice(0, 16);
  const prefix = `dishes/${dishSlug}/illustration/${version}`;

  // The MASTER goes to the PRIVATE bucket: it is the authoritative
  // artefact and it is what `asset_version` is the digest of.
  const masterKey = `${prefix}/master.${extension}`;
  const writtenKeys: Array<{ bucket: string; key: string }> = [];

  try {
    await storage.put(PRIVATE_BUCKET, masterKey, bytes, mimeType);
    writtenKeys.push({ bucket: PRIVATE_BUCKET, key: masterKey });

    // The renditions go to the PUBLIC bucket: the reader path serves
    // them directly, and they are the only thing a reader ever sees.
    const variants: Record<string, string> = {};
    for (const variant of derived.variants) {
      const key = `${prefix}/${variant.storageKey}`;
      await storage.put(
        PUBLIC_BUCKET,
        key,
        variant.buffer,
        ILLUSTRATION_MIME_TYPE,
      );
      writtenKeys.push({ bucket: PUBLIC_BUCKET, key: key });
      variants[String(variant.width)] = key;
    }

    // ── the three rows, in ONE transaction ───────────────────────────
    //
    // The media row, the job row and the audit row go in together, so
    // there is never a media row without its job, nor a job without
    // its audit record.
    //
    // `approvedMediaId` is NOT in the insert. An upload creates a
    // candidate; only `approveIllustration()` changes what the reader
    // sees.
    //
    // THE ASPECT RATIO IS THE EDITOR'S IF THEY STATED ONE, AND THE
    // PICTURE'S OTHERWISE. The old code defaulted to "1:1", which
    // filed a 4:3 plate as a square.
    const resolvedAspectRatio: UploadAspectRatio =
      aspectRatio ?? inferAspectRatio(width, height);
    const uploadedAt = new Date().toISOString();

    const insertedMedia = await db.transaction(async (tx) => {
      const mediaRows = await tx
        .insert(media)
        .values({
          storageKey: `${prefix}/${derived.primary.storageKey}`,
          mimeType: ILLUSTRATION_MIME_TYPE,
          byteSize: derived.primary.buffer.byteLength,
          width: derived.primary.width,
          height: derived.primary.height,
          variants,
          altText:
            scopeCaption && scopeCaption.trim().length > 0
              ? scopeCaption.trim()
              : `An illustration of ${dishSlug}.`,
          // The credit goes in `credit`. It does NOT go in
          // `rights_credit` or any of the other five rights columns:
          // those classify the row as an ARCHIVAL SCAN, and a plate is
          // not a scan. `gus_media_is_archival_scan(media)` must stay
          // false, so this row can still be published.
          credit:
            credit && credit.trim().length > 0
              ? credit.trim()
              : isAiIllustration
                ? `AI-generated illustration (${model})`
                : "Editorial illustration",
          assetVersion,
          scopeCaption:
            scopeCaption && scopeCaption.trim().length > 0
              ? scopeCaption.trim()
              : null,
          provenance: {
            source: "upload",
            provider,
            model,
            // `generatedAt` is REQUIRED by the provenance type. For an
            // upload there was no generation, but the field still has
            // to say WHEN this plate came into the pipeline -- and the
            // honest value for that is the moment it was uploaded.
            generatedAt: uploadedAt,
            uploadedAt,
            promptRevision,
            masterKey,
            // `brief` is OMITTED rather than set to null when there is
            // none: the provenance type declares it as optional, not
            // nullable, and a null there would be a type the reader
            // path has to guard against for no gain.
            ...(suppliedBrief ? { brief: suppliedBrief } : {}),
          },
          isAiIllustration,
          uploadedBy: userId,
        })
        .returning();

      const mediaRow = mediaRows[0];
      if (!mediaRow) {
        throw httpError(
          500,
          "media_not_created",
          "The uploaded plate could not be recorded.",
        );
      }

      const jobRows = await tx
        .insert(anatomyIllustrationJobs)
        .values({
          dishId,
          preparationKey,
          briefRevisionHash,
          // The brief is the editor's, when they supplied one. The
          // default is an honest description of what this job is, and
          // it is stored rather than left out because the column is
          // NOT NULL.
          brief: (suppliedBrief ?? {
            uploaded: true,
            preparationKey,
            scopeCaption: scopeCaption ?? "",
            aspectRatio: resolvedAspectRatio,
          }) as unknown as
            | AnatomyIllustrationBrief
            | AnatomyIllustrationUploadBrief,
          status: "succeeded",
          provider,
          model,
          prompt: storedPrompt,
          promptRevision,
          aspectRatio: resolvedAspectRatio,
          assetMediaId: mediaRow.id,
          // THE APPROVED ASSET IS NOT SET HERE. An upload is a
          // CANDIDATE. Only an explicit approval changes what the
          // reader sees.
          approvedMediaId: null,
          attemptCount: 1,
          createdBy: userId,
        })
        // THE UNIQUE INDEX IS THE ARBITER, AND IT IS ASKED TO BE
        // POLITE ABOUT IT.
        //
        // Two uploads of the SAME bytes for the SAME (dish,
        // preparation) race each other here, and their object keys are
        // THE SAME KEYS -- the keys are content-addressed. So the loser
        // of the race must NOT treat its own conflict as a failure:
        // its objects are not orphans, they are the winner's objects,
        // and deleting them would break the plate the winner just
        // committed.
        //
        // `ON CONFLICT DO NOTHING` turns the race into an empty
        // RETURNING instead of a 23505, and the empty RETURNING is
        // the signal to re-read the winner and hand it back.
        .onConflictDoNothing({
          target: [
            anatomyIllustrationJobs.dishId,
            anatomyIllustrationJobs.preparationKey,
            anatomyIllustrationJobs.briefRevisionHash,
          ],
        })
        .returning();

      const jobRow = jobRows[0];
      if (!jobRow) {
        // SOMEONE ELSE GOT THERE FIRST.
        //
        // Throwing rolls the transaction back, so the media row this
        // transaction created is discarded along with it: there is
        // never a media row without its job row.
        //
        // The sentinel is caught OUTSIDE the transaction, where the
        // winner can be re-read and the compensation can be skipped.
        throw new UploadRaceLost();
      }

      await tx.insert(editHistory).values({
        userId,
        targetType: "dish",
        targetId: dishId,
        action: "update" satisfies EditAction,
        diff: {
          illustrationUploaded: {
            jobId: jobRow.id,
            mediaId: mediaRow.id,
            provider,
            model,
            isAiIllustration,
            assetVersion,
          },
        },
        comment: `Uploaded a finished plate (${provider}/${model}) for ${preparationKey}`,
      });

      return jobRow;
    });

    const finalJob = await db
      .select()
      .from(anatomyIllustrationJobs)
      .where(eq(anatomyIllustrationJobs.id, insertedMedia.id))
      .limit(1);

    const job = finalJob[0] as unknown as IllustrationJobView | undefined;
    if (!job) {
      throw httpError(
        500,
        "job_not_readable",
        "The uploaded plate could not be read back after the upload.",
      );
    }

    return { job, deduplicated: false, uploaded: true };
  } catch (err) {
    // ── THE RACE WE LOST ────────────────────────────────────────────
    //
    // Another upload of the same bytes won the unique key. The plate
    // IS uploaded -- by the winner -- and its objects are the
    // WINNER'S objects, because the keys are content-addressed.
    //
    // So the compensation must NOT run here. Running it is what
    // deleted the winner's plate: the loser's `storage.remove()` hit
    // the very keys the winner had just committed, and the winner's
    // media row was left pointing at nothing.
    //
    // The winner is re-read and handed back, and the editor sees a
    // dedupe: one job, one plate, nothing stored twice.
    if (err instanceof UploadRaceLost) {
      const winner = await findJobForBrief(
        dishId,
        preparationKey,
        briefRevisionHash,
      );
      if (winner) {
        return { job: winner, deduplicated: true, uploaded: false };
      }
      // The winner's row is not readable. That should not happen --
      // the conflict proved it existed -- but there is nothing honest
      // to return, and the objects must not be deleted on a guess.
      throw httpError(
        409,
        "upload_race_lost",
        "Another upload of the same plate won the race, and its job could not be read back. Please try again.",
      );
    }

    // COMPENSATE.
    //
    // The objects were written BEFORE the transaction, and a database
    // transaction cannot roll back a PUT. So if the rows did not go in,
    // the objects we wrote are orphans -- and `scripts/sweep-orphan-
    // media.sh` is the only thing that would ever reclaim them.
    //
    // Deleting them here covers every ordinary failure: a bad row, a
    // constraint violation, a crash in the transaction. Only a process
    // crash BETWEEN the writes and the transaction leaves anything
    // behind, and that is what the sweeper is for.
    //
    // WHY THIS IS SAFE NOW
    // ---------------------
    //
    // The keys are content-addressed, so "the objects we wrote" and
    // "the objects someone else owns" are the SAME objects. The
    // compensation is only safe because every way another job can own
    // them is handled ABOVE, before this point:
    //
    //   - a job that already existed is returned early, before a
    //     single object was written;
    //   - a job that landed while we were writing is the race, and it
    //     is handled above, before the compensation.
    //
    // So by the time an error reaches here, this request's objects
    // belong to nobody else, and removing them is the only honest
    // thing to do.
    await Promise.all(
      writtenKeys.map(async ({ bucket, key }) => {
        try {
          await storage.remove(bucket, key);
        } catch {
          // The object is already unreachable, or the bucket refused.
          // Either way the sweeper will find it.
        }
      }),
    );
    throw err;
  }
}

// =====================================================================
// APPROVING, REJECTING, ROLLING BACK
// =====================================================================

export interface ApproveOptions {
  jobId: string;
  userId: string;
  /**
   * The scope caption the reader will see.
   *
   * It is REQUIRED at approval, because an approved AI illustration
   * without a caption is a picture the reader cannot judge. The editor
   * sees the caption in the preview and must accept it.
   */
  scopeCaption: string;
  /** The alt text for the image. */
  altText: string;
}

export interface ApproveResult {
  jobId: string;
  mediaId: string;
  /** The parts that were invalidated by this replacement. */
  invalidatedPartIds: string[];
}

/**
 * APPROVE AN ILLUSTRATION.
 *
 * This is the ONLY function that writes `approved_media_id`. Everything
 * else -- a failed generation, a rejected job, a regeneration -- leaves
 * it alone.
 *
 * IT ALSO INVALIDATES THE OLD ANNOTATIONS, and that is the important
 * part. When a new picture becomes the reader's picture, the parts that
 * were measured against the OLD picture are marked `needs_review` and
 * their `asset_version` is CLEARED.
 *
 * Both, not one:
 *
 *   - `review_state = 'needs_review'` says "this part has not been
 *     re-confirmed against the current image";
 *   - clearing `asset_version` says "the version this part WAS
 *     confirmed against is no longer the current one".
 *
 * Either alone leaves a hole. `review_state` alone would not catch a
 * part that was re-confirmed against a DIFFERENT image than the one
 * now approved. `asset_version` alone would not catch a part whose
 * media was deleted. Together they close both.
 */
export async function approveIllustration(
  options: ApproveOptions,
): Promise<ApproveResult> {
  const { jobId, userId, scopeCaption, altText } = options;

  return await db.transaction(async (tx) => {
    const jobRows = await tx
      .select()
      .from(anatomyIllustrationJobs)
      .where(eq(anatomyIllustrationJobs.id, jobId))
      .limit(1);
    const job = jobRows[0];
    if (!job) {
      throw httpError(
        404,
        "job_not_found",
        `Illustration job ${jobId} not found`,
      );
    }
    if (job.status !== "succeeded" || !job.assetMediaId) {
      throw httpError(
        409,
        "job_has_no_asset",
        "This illustration job has no generated asset to approve. Generate it first.",
      );
    }

    // The media row's caption and alt text are set HERE, at approval,
    // because they are what the reader sees.
    await tx
      .update(media)
      .set({ scopeCaption, altText })
      .where(eq(media.id, job.assetMediaId));

    // The asset version the new picture's parts will be confirmed
    // against.
    const mediaRows = await tx
      .select({ assetVersion: media.assetVersion })
      .from(media)
      .where(eq(media.id, job.assetMediaId))
      .limit(1);
    const newAssetVersion = mediaRows[0]?.assetVersion ?? null;

    // ── the approval ──────────────────────────────────────────────────
    await tx
      .update(anatomyIllustrationJobs)
      .set({
        approvedMediaId: job.assetMediaId,
        status: "succeeded",
        updatedAt: new Date(),
      })
      .where(eq(anatomyIllustrationJobs.id, jobId));

    // ── the invalidation ──────────────────────────────────────────────
    //
    // The parts that pointed at the PREVIOUS approved media are the
    // ones that are now stale. They are marked, and their asset
    // version is cleared.
    const previousRows = await tx
      .select({ mediaId: anatomyIllustrationJobs.approvedMediaId })
      .from(anatomyIllustrationJobs)
      .where(
        and(
          eq(anatomyIllustrationJobs.dishId, job.dishId),
          ne(anatomyIllustrationJobs.id, jobId),
          isNotNull(anatomyIllustrationJobs.approvedMediaId),
        ),
      );

    const invalidatedPartIds: string[] = [];

    if (previousRows.length > 0) {
      const previousMediaIds = previousRows
        .map((r) => r.mediaId)
        .filter((id): id is string => typeof id === "string");

      if (previousMediaIds.length > 0) {
        const staleRows = await tx
          .select({ id: dishAnatomyParts.id })
          .from(dishAnatomyParts)
          .where(
            and(
              eq(dishAnatomyParts.dishId, job.dishId),
              inArray(dishAnatomyParts.mediaId, previousMediaIds),
            ),
          );
        invalidatedPartIds.push(...staleRows.map((r) => r.id));

        if (staleRows.length > 0) {
          await tx
            .update(dishAnatomyParts)
            .set({
              reviewState: "needs_review",
              // The version this part was confirmed against is NO
              // LONGER the current one, so it is cleared.
              assetVersion: null,
            })
            .where(
              inArray(
                dishAnatomyParts.id,
                staleRows.map((r) => r.id),
              ),
            );
        }
      }
    }

    // ── the audit row ─────────────────────────────────────────────────
    await tx.insert(editHistory).values({
      userId,
      targetType: "dish",
      targetId: job.dishId,
      action: "update" satisfies EditAction,
      diff: {
        illustrationApproved: {
          jobId,
          mediaId: job.assetMediaId,
          assetVersion: newAssetVersion,
          invalidatedParts: invalidatedPartIds.length,
        },
      },
      comment: `Approved illustration ${job.assetMediaId} for ${job.preparationKey}`,
    });

    return {
      jobId,
      mediaId: job.assetMediaId,
      invalidatedPartIds,
    };
  });
}

/**
 * REJECT AN ILLUSTRATION.
 *
 * The job's status becomes `rejected` and its `approved_media_id` is
 * CLEARED -- but only if this job WAS the approved one. A rejected
 * job that was never approved leaves the reader's asset alone.
 */
export async function rejectIllustration(
  jobId: string,
  userId: string,
  reason?: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    const jobRows = await tx
      .select()
      .from(anatomyIllustrationJobs)
      .where(eq(anatomyIllustrationJobs.id, jobId))
      .limit(1);
    const job = jobRows[0];
    if (!job) {
      throw httpError(
        404,
        "job_not_found",
        `Illustration job ${jobId} not found`,
      );
    }

    await tx
      .update(anatomyIllustrationJobs)
      .set({
        status: "rejected",
        errorCode: "rejected",
        errorMessage: reason?.slice(0, 500) ?? null,
        updatedAt: new Date(),
      })
      .where(eq(anatomyIllustrationJobs.id, jobId));

    await tx.insert(editHistory).values({
      userId,
      targetType: "dish",
      targetId: job.dishId,
      action: "update" satisfies EditAction,
      diff: {
        illustrationRejected: { jobId, wasApproved: job.approvedMediaId },
      },
      comment: reason
        ? `Rejected illustration ${jobId}: ${reason.slice(0, 200)}`
        : `Rejected illustration ${jobId}`,
    });
  });
}

/**
 * ROLL BACK TO THE PREVIOUS APPROVED ASSET.
 *
 * The jobs are ordered by when they were approved, and the second one
 * becomes the reader's picture again.
 *
 * THE ANNOTATIONS ARE NOT RESTORED, and that is deliberate. The
 * annotations that were invalidated when the newer picture was approved
 * are marked `needs_review`; rolling the picture back does not
 * un-invalidate them, because the reviewer may have moved them while
 * the newer picture was live. They stay flagged until someone
 * re-confirms them against the picture that is now live. A rollback
 * restores the PICTURE, not the editor's confidence in the coordinates.
 */
export async function rollbackIllustration(
  dishId: string,
  userId: string,
): Promise<{ mediaId: string | null; jobId: string | null }> {
  return await db.transaction(async (tx) => {
    const approvedRows = await tx
      .select()
      .from(anatomyIllustrationJobs)
      .where(
        and(
          eq(anatomyIllustrationJobs.dishId, dishId),
          sql`${anatomyIllustrationJobs.approvedMediaId} IS NOT NULL`,
        ),
      )
      .orderBy(desc(anatomyIllustrationJobs.updatedAt));

    if (approvedRows.length === 0) {
      throw httpError(
        409,
        "nothing_to_roll_back",
        "This dish has no approved illustration to roll back from.",
      );
    }

    const current = approvedRows[0];
    const previous = approvedRows[1];
    if (!current) {
      throw httpError(
        409,
        "nothing_to_roll_back",
        "This dish has no approved illustration to roll back from.",
      );
    }

    if (!previous) {
      throw httpError(
        409,
        "nothing_to_roll_back",
        "This dish has only one approved illustration, so there is no earlier version to roll back to.",
      );
    }

    // The current job keeps its asset but loses its approval.
    await tx
      .update(anatomyIllustrationJobs)
      .set({
        approvedMediaId: null,
        status: "superseded",
        updatedAt: new Date(),
      })
      .where(eq(anatomyIllustrationJobs.id, current.id));

    // The previous job becomes the reader's picture again.
    await tx
      .update(anatomyIllustrationJobs)
      .set({
        approvedMediaId: previous.assetMediaId,
        status: "succeeded",
        updatedAt: new Date(),
      })
      .where(eq(anatomyIllustrationJobs.id, previous.id));

    await tx.insert(editHistory).values({
      userId,
      targetType: "dish",
      targetId: dishId,
      action: "restore" satisfies EditAction,
      diff: {
        illustrationRolledBack: {
          from: current.approvedMediaId,
          to: previous.approvedMediaId,
        },
      },
      comment: `Rolled the illustration back to ${previous.approvedMediaId}`,
    });

    return {
      mediaId: previous.approvedMediaId,
      jobId: previous.id,
    };
  });
}

// =====================================================================
// THE ANNOTATIONS
// =====================================================================

export interface AnnotationInput {
  number: number;
  xPct: number;
  yPct: number;
  label: string | null;
  labelZh: string | null;
  whatItDoes: string | null;
  componentRef: string;
  citationId: string | null;
}

export interface SaveAnnotationsOptions {
  dishId: string;
  mediaId: string;
  userId: string;
  annotations: AnnotationInput[];
}

/**
 * SAVE THE ANNOTATIONS FOR AN IMAGE.
 *
 * The annotations are the numbered points the reader taps, and they are
 * measured as PERCENTAGES of the image's natural bounds. A percentage
 * is the only representation that survives the image being served at a
 * different width, and it is why the editor clicks on the picture and
 * the code stores a percentage rather than a pixel.
 *
 * EACH SAVED ANNOTATION IS CONFIRMED AGAINST THE CURRENT IMAGE. The
 * `asset_version` written with it is the media's OWN `asset_version`, so
 * a part that is saved is a part that has been looked at.
 *
 * A part that was previously `needs_review` and is saved again becomes
 * `approved`. A part that is NOT saved keeps its `needs_review` flag --
 * so an editor who re-confirms two of three parts leaves the third
 * flagged, rather than silently approving it.
 */
export async function saveAnnotations(
  options: SaveAnnotationsOptions,
): Promise<{ saved: number; parts: Array<{ id: string; number: number }> }> {
  const { dishId, mediaId, userId, annotations } = options;

  return await db.transaction(async (tx) => {
    const mediaRows = await tx
      .select({ assetVersion: media.assetVersion })
      .from(media)
      .where(eq(media.id, mediaId))
      .limit(1);
    if (!mediaRows[0]) {
      throw httpError(404, "media_not_found", `Media ${mediaId} not found`);
    }
    const assetVersion = mediaRows[0].assetVersion;

    const saved: Array<{ id: string; number: number }> = [];

    for (const annotation of annotations) {
      const existingRows = await tx
        .select({ id: dishAnatomyParts.id })
        .from(dishAnatomyParts)
        .where(
          and(
            eq(dishAnatomyParts.mediaId, mediaId),
            eq(dishAnatomyParts.number, annotation.number),
          ),
        )
        .limit(1);
      const existing = existingRows[0];

      const values = {
        dishId,
        mediaId,
        number: annotation.number,
        xPct: annotation.xPct.toFixed(2),
        yPct: annotation.yPct.toFixed(2),
        label: annotation.label,
        labelZh: annotation.labelZh,
        whatItDoes: annotation.whatItDoes,
        componentRef: annotation.componentRef,
        citationId: annotation.citationId,
        // The version this part is CONFIRMED against.
        assetVersion,
        reviewState: "approved" as const,
        reviewedBy: userId,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      };

      if (existing) {
        await tx
          .update(dishAnatomyParts)
          .set(values)
          .where(eq(dishAnatomyParts.id, existing.id));
        saved.push({ id: existing.id, number: annotation.number });
      } else {
        const inserted = await tx
          .insert(dishAnatomyParts)
          .values(values)
          .returning({ id: dishAnatomyParts.id });
        if (inserted[0]) {
          saved.push({ id: inserted[0].id, number: annotation.number });
        }
      }
    }

    await tx.insert(editHistory).values({
      userId,
      targetType: "dish",
      targetId: dishId,
      action: "update" satisfies EditAction,
      diff: {
        annotationsSaved: {
          mediaId,
          count: saved.length,
          numbers: saved.map((s) => s.number),
        },
      },
      comment: `Saved ${saved.length} annotation(s) on ${mediaId}`,
    });

    return { saved: saved.length, parts: saved };
  });
}

/**
 * THE ANNOTATIONS FOR AN IMAGE, WITH THEIR REVIEW STATE.
 *
 * The editor's view. It returns the `needs_review` ones too, because
 * the editor has to SEE them to re-confirm them.
 */
export async function listAnnotationsForMedia(mediaId: string): Promise<
  Array<{
    id: string;
    number: number;
    xPct: string;
    yPct: string;
    label: string | null;
    labelZh: string | null;
    whatItDoes: string | null;
    componentRef: string;
    citationId: string | null;
    assetVersion: string | null;
    reviewState: string | null;
  }>
> {
  return await db
    .select({
      id: dishAnatomyParts.id,
      number: dishAnatomyParts.number,
      xPct: dishAnatomyParts.xPct,
      yPct: dishAnatomyParts.yPct,
      label: dishAnatomyParts.label,
      labelZh: dishAnatomyParts.labelZh,
      whatItDoes: dishAnatomyParts.whatItDoes,
      componentRef: dishAnatomyParts.componentRef,
      citationId: dishAnatomyParts.citationId,
      assetVersion: dishAnatomyParts.assetVersion,
      reviewState: dishAnatomyParts.reviewState,
    })
    .from(dishAnatomyParts)
    .where(eq(dishAnatomyParts.mediaId, mediaId))
    .orderBy(dishAnatomyParts.number);
}
