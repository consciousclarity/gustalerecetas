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

export {
  type AnnotationInput,
  listAnnotationsForMedia,
  type SaveAnnotationsOptions,
  saveAnnotations,
} from "./illustration-annotations.js";
export {
  type AutoAnnotateDishContext,
  type AutoAnnotateOptions,
  autoAnnotateIllustration,
  buildAutoAnnotatePrompt,
  getRouteVisionTransport,
  parseVisionAnnotations,
  setRouteVisionTransport,
  type VisionAnnotateRequest,
  type VisionTransport,
} from "./illustration-auto-annotate.js";
export {
  type GenerateOptions,
  type GenerateResult,
  generateIllustration,
} from "./illustration-generate.js";
export {
  type ApproveOptions,
  type ApproveResult,
  approveIllustration,
  rejectIllustration,
  rollbackIllustration,
  type UpdateApprovedIllustrationTextOptions,
  type UpdateApprovedIllustrationTextResult,
  updateApprovedIllustrationText,
} from "./illustration-review.js";
export {
  findApprovedMedia,
  findJobForBrief,
  getRouteIllustrationStorage,
  type IllustrationJobView,
  type IllustrationStorage,
  illustrationBriefSchema,
  listJobsForDish,
  minioIllustrationStorage,
  type ParsedBrief,
  setRouteIllustrationStorage,
} from "./illustration-storage.js";
export {
  inferAspectRatio,
  UPLOAD_ASPECT_RATIOS,
  UPLOAD_MIN_SHORTEST_SIDE,
  type UploadAspectRatio,
  type UploadIllustrationOptions,
  type UploadIllustrationResult,
  uploadIllustration,
} from "./illustration-upload.js";
