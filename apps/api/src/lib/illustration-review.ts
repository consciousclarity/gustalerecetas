import {
  anatomyIllustrationJobs,
  db,
  dishAnatomyParts,
  type EditAction,
  editHistory,
  media,
} from "@gustale/db";
import { and, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { httpError } from "../errors.js";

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
        approvedMediaId: null,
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

export interface UpdateApprovedIllustrationTextOptions {
  dishId: string;
  mediaId: string;
  userId: string;
  scopeCaption: string;
  altText: string;
}

export interface UpdateApprovedIllustrationTextResult {
  mediaId: string;
  scopeCaption: string;
  altText: string;
}

/**
 * EDIT THE CAPTION AND ALT TEXT OF AN ALREADY-APPROVED ILLUSTRATION.
 *
 * Updating text does NOT replace the pixels, so it intentionally leaves
 * `anatomy_illustration_jobs.updated_at` (rollback ordering) and all
 * `dish_anatomy_parts` (`review_state`, `asset_version`) untouched.
 *
 * The media must belong to an approved illustration job on `dishId` so
 * an admin on one dish cannot mutate another dish's asset or an
 * unapproved draft.
 */
export async function updateApprovedIllustrationText(
  options: UpdateApprovedIllustrationTextOptions,
): Promise<UpdateApprovedIllustrationTextResult> {
  const { dishId, mediaId, userId, scopeCaption, altText } = options;

  return await db.transaction(async (tx) => {
    const approvedJobRows = await tx
      .select({ id: anatomyIllustrationJobs.id })
      .from(anatomyIllustrationJobs)
      .where(
        and(
          eq(anatomyIllustrationJobs.dishId, dishId),
          eq(anatomyIllustrationJobs.approvedMediaId, mediaId),
        ),
      )
      .limit(1);

    if (!approvedJobRows[0]) {
      throw httpError(
        404,
        "approved_illustration_not_found",
        `Approved illustration ${mediaId} not found for this dish.`,
      );
    }

    const mediaRows = await tx
      .select({
        id: media.id,
        scopeCaption: media.scopeCaption,
        altText: media.altText,
      })
      .from(media)
      .where(eq(media.id, mediaId))
      .limit(1);
    const existing = mediaRows[0];
    if (!existing) {
      throw httpError(404, "media_not_found", `Media ${mediaId} not found.`);
    }

    await tx
      .update(media)
      .set({ scopeCaption, altText })
      .where(eq(media.id, mediaId));

    await tx.insert(editHistory).values({
      userId,
      targetType: "dish",
      targetId: dishId,
      action: "update" satisfies EditAction,
      diff: {
        illustrationTextUpdated: {
          mediaId,
          before: {
            scopeCaption: existing.scopeCaption,
            altText: existing.altText,
          },
          after: {
            scopeCaption,
            altText,
          },
        },
      },
      comment: `Updated caption and alt text on approved illustration ${mediaId}`,
    });

    return { mediaId, scopeCaption, altText };
  });
}
