import { createHash } from "node:crypto";
import type {
  AnatomyIllustrationBrief,
  AnatomyIllustrationUploadBrief,
} from "@gustale/db";
import {
  anatomyIllustrationJobs,
  db,
  type EditAction,
  editHistory,
  media,
} from "@gustale/db";
import { eq } from "drizzle-orm";
import { httpError } from "../errors.js";
import { hashPrompt } from "./illustration-prompt.js";
import {
  findJobForBrief,
  getRouteIllustrationStorage,
  type IllustrationJobView,
  type IllustrationStorage,
} from "./illustration-storage.js";
import {
  type DerivedIllustrationSet,
  deriveIllustrationVariants,
  ILLUSTRATION_MIME_TYPE,
  IllustrationVariantError,
} from "./illustration-variant.js";
import { PRIVATE_BUCKET, PUBLIC_BUCKET } from "./minio.js";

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
  /** The screen-reader description (alt text) stored with this upload. */
  altText?: string | undefined;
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
    altText,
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
    const trimmedAltText =
      altText && altText.trim().length > 0 ? altText.trim() : undefined;
    const trimmedScopeCaption =
      scopeCaption && scopeCaption.trim().length > 0
        ? scopeCaption.trim()
        : undefined;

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
            trimmedAltText ??
            trimmedScopeCaption ??
            `An illustration of ${dishSlug}.`,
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
          brief: (suppliedBrief
            ? {
                ...suppliedBrief,
                ...(trimmedAltText ? { altText: trimmedAltText } : {}),
              }
            : {
                uploaded: true,
                preparationKey,
                scopeCaption: scopeCaption ?? "",
                ...(trimmedAltText ? { altText: trimmedAltText } : {}),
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
