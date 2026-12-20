import { anatomyIllustrationJobs, db, media } from "@gustale/db";
import { eq, sql } from "drizzle-orm";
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
  findJobForBrief,
  type IllustrationJobView,
  type IllustrationStorage,
  minioIllustrationStorage,
  type ParsedBrief,
  waitForJobToSettle,
} from "./illustration-storage.js";
import {
  deriveIllustrationVariants,
  ILLUSTRATION_MIME_TYPE,
} from "./illustration-variant.js";
import {
  type AspectRatio,
  fetchImageBytes,
  IllustrationError,
  MINIMAX_IMAGE_MODEL,
  requestIllustration,
} from "./minimax-illustration.js";
import { PRIVATE_BUCKET, PUBLIC_BUCKET } from "./minio.js";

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
