/**
 * THE ADMIN ILLUSTRATION ROUTES (Phase C).
 *
 * They are the ONLY way to generate, approve, reject, roll back and
 * annotate an AI illustration, and they are ADMIN-ONLY. A contributor
 * cannot reach any of them.
 *
 *   GET  /api/admin/dishes/:slug/illustrations
 *        the job stream for this dish, and the approved asset
 *
 *   POST /api/admin/dishes/:slug/illustrations/generate
 *        generate an illustration for a brief. IDEMPOTENT: a brief that
 *        has already been generated returns the existing job and makes
 *        NO provider call.
 *
 *   POST /api/admin/dishes/:slug/illustrations/:jobId/approve
 *        approve a generated illustration. This is the only thing that
 *        changes what the reader sees, and it invalidates the old
 *        annotations.
 *
 *   POST /api/admin/dishes/:slug/illustrations/:jobId/reject
 *        reject a generated illustration.
 *
 *   POST /api/admin/dishes/:slug/illustrations/rollback
 *        restore the previous approved illustration.
 *
 *   PATCH /api/admin/dishes/:slug/illustrations/:mediaId
 *        update the scope caption and alt text of an already-approved
 *        illustration without re-approving or invalidating its markers.
 *
 *   GET  /api/admin/dishes/:slug/illustrations/:mediaId/annotations
 *        the annotations on an image, with their review state.
 *
 *   PUT  /api/admin/dishes/:slug/illustrations/:mediaId/annotations
 *        save the annotations on an image.
 *
 * NOTHING HERE IS ON A READER'S PATH. There is no route that generates
 * on a read, and there is no worker that runs on a schedule.
 */

import { db, dishes, media } from "@gustale/db";
import { eq, inArray } from "drizzle-orm";
import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import sharp, { type Metadata } from "sharp";
import { z } from "zod";
import { env } from "../env.js";
import { httpError } from "../errors.js";
import {
  approveIllustration,
  autoAnnotateIllustration,
  findApprovedMedia,
  generateIllustration,
  illustrationBriefSchema,
  listAnnotationsForMedia,
  listJobsForDish,
  rejectIllustration,
  rollbackIllustration,
  saveAnnotations,
  updateApprovedIllustrationText,
  uploadIllustration,
} from "../lib/illustration-jobs.js";

// =====================================================================
// THE UPLOAD'S OWN HELPERS
// =====================================================================

/**
 * THE LARGEST FINISHED PLATE THAT MAY BE UPLOADED.
 *
 * It is the same ceiling the multipart plugin is configured with, so
 * the two agree: the plugin refuses an oversized body at the socket,
 * and this refuses one that slipped through.
 */
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/**
 * THE IMAGE FORMATS A FINISHED PLATE MAY BE.
 *
 * The value is the media type, which is what the row is labelled
 * with, and the master is stored under an extension that MATCHES it.
 */
const UPLOAD_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/**
 * READ A BOOLEAN OUT OF A FORM FIELD.
 *
 * A multipart field is always a STRING, and `Boolean("false")` is
 * TRUE. So "false", "0", "no" and "off" all have to be named
 * explicitly, or an editor who unticks "AI-generated illustration"
 * would publish a generated plate with the disclosure silently
 * dropped.
 */
function parseBooleanField(
  raw: string | undefined,
  fallback: boolean,
): boolean {
  if (raw === undefined || raw.trim().length === 0) {
    return fallback;
  }
  const value = raw.trim().toLowerCase();
  if (value === "false" || value === "0" || value === "no" || value === "off") {
    return false;
  }
  if (value === "true" || value === "1" || value === "yes" || value === "on") {
    return true;
  }
  throw httpError(400, "invalid_boolean", `"${raw}" is not a yes or a no.`);
}

type VerifiedImage =
  | { ok: true; mimeType: string; width: number; height: number }
  | { ok: false; code: string; message: string };

/**
 * VERIFY THE BYTES.
 *
 * THE CLIENT'S CLAIMS ARE NOT TRUSTED. A browser will happily send
 * `Content-Type: image/jpeg` for a PNG, and a file called
 * `plate.jpg` may be a PDF. So the format is read from the DECODED
 * image -- which is also the only way to know its real dimensions,
 * and therefore whether it is big enough to publish.
 *
 * It fails closed: a file sharp cannot decode is rejected rather than
 * trusted, because a file that is not an image has no business in the
 * media table.
 */
async function verifyUploadedImage(bytes: Buffer): Promise<VerifiedImage> {
  let meta: Metadata;
  try {
    meta = await sharp(bytes).metadata();
  } catch {
    return {
      ok: false,
      code: "unreadable_image",
      message:
        "The uploaded file could not be read as an image. It may be corrupt, or not an image at all.",
    };
  }

  const format = meta.format;
  if (format !== "jpeg" && format !== "png" && format !== "webp") {
    return {
      ok: false,
      code: "unsupported_media_type",
      message: `A finished plate must be a JPEG, a PNG or a WebP. This one is ${format ?? "an unknown format"}.`,
    };
  }

  // sharp's `format` is already the media type's subtype, and it
  // says "jpeg", not "jpg".
  const mimeType = `image/${format}`;
  if (!UPLOAD_MIME_TYPES.has(mimeType)) {
    return {
      ok: false,
      code: "unsupported_media_type",
      message: `A finished plate must be a JPEG, a PNG or a WebP. This one is ${mimeType}.`,
    };
  }

  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (width <= 0 || height <= 0) {
    return {
      ok: false,
      code: "unreadable_image",
      message: "The uploaded file has no readable dimensions.",
    };
  }

  // A multi-frame file is not one picture. sharp decodes only the
  // FIRST frame, so publishing it would publish one frame of several
  // and call it the plate.
  if ((meta.pages ?? 1) > 1) {
    return {
      ok: false,
      code: "multiple_frames",
      message: `The uploaded file holds ${meta.pages} frames, so it is not one picture.`,
    };
  }

  return { ok: true, mimeType, width, height };
}

// =====================================================================
// THE SCHEMAS
// =====================================================================

const slugParams = z.object({
  slug: z.string().min(1).max(200),
});

const generateBody = z.object({
  /** Which preparation is being illustrated. */
  preparationKey: z.string().trim().min(1).max(200),
  /** The brief. */
  brief: illustrationBriefSchema,
});

/**
 * THE FIELDS OF AN UPLOAD, BESIDES THE FILE.
 *
 * These arrive as multipart FORM FIELDS, so they are all strings.
 * `z.coerce.boolean` is the trap here: it treats the STRING "false"
 * as TRUE, because any non-empty string is truthy. So the boolean is
 * parsed by hand below, where "false" and "0" and "no" mean false.
 */
const uploadFields = z.object({
  /** Which preparation is being illustrated. */
  preparationKey: z.string().trim().min(1).max(200).default("default"),
  /** Who made the plate. */
  provider: z.string().trim().min(1).max(60),
  /** Which model or method made it. */
  model: z.string().trim().min(1).max(120),
  /** The credit line, if the editor wants a specific one. */
  credit: z.string().trim().max(600).optional(),
  /**
   * The prompt or description the plate was made from.
   *
   * It is NOT capped at MiniMax's 1499-character budget, because it
   * is never sent to MiniMax -- it is stored, so an auditor can read
   * what the plate was made from.
   */
  prompt: z.string().trim().max(4000).optional(),
  /** The plain-language scope sentence the reader sees. */
  scopeCaption: z.string().trim().max(600).optional(),
  /** The screen-reader description (alt text) stored with this upload. */
  altText: z.string().trim().max(400).optional(),
  /** The aspect ratio, if the editor states one. */
  aspectRatio: z.enum(["1:1", "4:3", "3:4", "16:9"]).optional(),
  /** The brief, as a JSON string. */
  brief: z.string().max(20000).optional(),
  /** Is this an AI-GENERATED illustration? */
  isAiIllustration: z.string().max(20).optional(),
});

const jobParams = z.object({
  slug: z.string().min(1).max(200),
  jobId: z.string().uuid(),
});

const mediaParams = z.object({
  slug: z.string().min(1).max(200),
  mediaId: z.string().uuid(),
});

const approveBody = z.object({
  /** The scope sentence the reader sees. Required at approval. */
  scopeCaption: z.string().trim().min(1).max(600),
  /** The alt text for the image. */
  altText: z.string().trim().min(1).max(400),
});

const rejectBody = z.object({
  reason: z.string().trim().max(600).optional(),
});

const annotationSchema = z.object({
  number: z.number().int().min(1).max(99),
  /** The percentage of the image's natural width. */
  xPct: z.number().min(0).max(100),
  /** The percentage of the image's natural height. */
  yPct: z.number().min(0).max(100),
  label: z.string().trim().max(200).nullable(),
  labelZh: z.string().trim().max(200).nullable(),
  whatItDoes: z.string().trim().max(600).nullable(),
  componentRef: z.string().trim().min(1).max(200),
  citationId: z.string().uuid().nullable(),
});

const annotationsBody = z.object({
  annotations: z.array(annotationSchema).max(60),
});

// =====================================================================
// THE ROUTES
// =====================================================================

export const registerAdminIllustrationRoutes: FastifyPluginAsync = async (
  app: FastifyInstance,
) => {
  /** Find the dish, or 404. */
  async function requireDish(slug: string) {
    const rows = await db
      .select({ id: dishes.id, slug: dishes.slug })
      .from(dishes)
      .where(eq(dishes.slug, slug))
      .limit(1);
    const dish = rows[0];
    if (!dish) {
      throw httpError(404, "not_found", `Dish "${slug}" not found`);
    }
    return dish;
  }

  // ─── GET /api/admin/dishes/:slug/illustrations ────────────────────────
  app.get("/api/admin/dishes/:slug/illustrations", async (request, reply) => {
    await app.requireRole(request, "admin");
    const { slug } = slugParams.parse(request.params);
    const dish = await requireDish(slug);

    const jobs = await listJobsForDish(dish.id);
    const approved = await findApprovedMedia(dish.id);

    // Resolve thumbnail preview URLs for every job in ONE DB query so
    // the admin editor can show which plate is live, pending, or rejected.
    // Uses public WebP renditions (`media.variants`) or approved public
    // `storageKey` so zero MinIO network calls are needed.
    const mediaIds = Array.from(
      new Set(
        jobs
          .flatMap((j) => [j.approvedMediaId, j.assetMediaId])
          .filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          ),
      ),
    );
    const mediaById = new Map<
      string,
      { storageKey: string; variants: Record<string, string> | null }
    >();
    if (mediaIds.length > 0) {
      const mediaRows = await db
        .select({
          id: media.id,
          storageKey: media.storageKey,
          variants: media.variants,
        })
        .from(media)
        .where(inArray(media.id, mediaIds));
      for (const row of mediaRows) {
        mediaById.set(row.id, {
          storageKey: row.storageKey,
          variants:
            row.variants && typeof row.variants === "object"
              ? (row.variants as Record<string, string>)
              : null,
        });
      }
    }

    const pickPublicPreview = (
      entry:
        | { storageKey: string; variants: Record<string, string> | null }
        | undefined,
      allowStorageKey: boolean,
    ): string | null => {
      if (!entry) return null;
      const v = entry.variants;
      if (v) {
        const key =
          v["800"] ??
          v["400"] ??
          v["1200"] ??
          Object.values(v).find(
            (val) => typeof val === "string" && val.length > 0,
          );
        if (key) return `/media/${key}`;
      }
      if (allowStorageKey && entry.storageKey) {
        return `/media/${entry.storageKey}`;
      }
      return null;
    };

    const jobsWithPreviews = jobs.map((job) => {
      const previewUrl =
        pickPublicPreview(
          job.approvedMediaId ? mediaById.get(job.approvedMediaId) : undefined,
          true,
        ) ??
        pickPublicPreview(
          job.assetMediaId ? mediaById.get(job.assetMediaId) : undefined,
          false,
        );
      return { ...job, previewUrl };
    });

    return reply.send({
      jobs: jobsWithPreviews,
      approved,
      // Whether this server can generate at all. The editor needs to
      // know BEFORE filling in a brief, not after.
      generationEnabled:
        Boolean(env.MINIMAX_API_KEY) && env.MINIMAX_LIVE_GENERATION,
      autoAnnotateEnabled:
        Boolean(env.GEMINI_API_KEY) && env.VISION_LIVE_ANNOTATION,
    });
  });

  // ─── POST /api/admin/dishes/:slug/illustrations/generate ─────────────
  app.post(
    "/api/admin/dishes/:slug/illustrations/generate",
    async (request, reply) => {
      const user = await app.requireRole(request, "admin");
      const { slug } = slugParams.parse(request.params);
      const body = generateBody.parse(request.body);
      const dish = await requireDish(slug);

      const result = await generateIllustration({
        dishId: dish.id,
        dishSlug: dish.slug,
        preparationKey: body.preparationKey,
        brief: body.brief,
        userId: user.id,
        apiKey: env.MINIMAX_API_KEY,
        liveGenerationAllowed: env.MINIMAX_LIVE_GENERATION,
      });

      // 200 for a job that already existed, 201 for a new one. The
      // distinction matters to the editor: a 200 means "this was
      // already generated, nothing was charged".
      return reply.status(result.deduplicated ? 200 : 201).send({
        job: result.job,
        deduplicated: result.deduplicated,
        generated: result.generated,
      });
    },
  );

  // ─── POST /api/admin/dishes/:slug/illustrations/upload ───────────────
  //
  // THE SECOND WAY A PLATE GETS INTO THE PIPELINE.
  //
  // The flagship plates are drawn OUTSIDE MiniMax, so they arrive here
  // as a finished file. From this point on they are the same thing a
  // generated plate is: a job in the ledger, an asset with its
  // renditions, provenance, a credit and an AI-disclosure flag, and an
  // approval gate that a human has to open before a reader sees it.
  //
  // It is NOT gated by MINIMAX_API_KEY or MINIMAX_LIVE_GENERATION:
  // there is no provider call here, so neither flag has any bearing.
  // A server with live generation switched off can still accept a
  // curated plate, and that is the entire reason this route exists.
  app.post(
    "/api/admin/dishes/:slug/illustrations/upload",
    async (request, reply) => {
      const user = await app.requireRole(request, "admin");
      const { slug } = slugParams.parse(request.params);
      const dish = await requireDish(slug);

      if (!request.isMultipart()) {
        throw httpError(
          400,
          "not_multipart",
          "A finished plate must be uploaded as multipart/form-data.",
        );
      }

      // ── the file and the fields ──────────────────────────────────────
      //
      // The parts are read as a STREAM, not collected into memory
      // first: a 20MB upload that is buffered whole, and then copied
      // again into a Buffer for sharp, is two copies of a file nobody
      // asked us to keep.
      const fields: Record<string, string> = {};
      let fileBytes: Buffer | null = null;
      let fileTooLarge = false;

      for await (const part of request.parts()) {
        if (part.type === "file") {
          if (fileBytes) {
            // A second file is a mistake, not a second plate.
            throw httpError(
              400,
              "too_many_files",
              "Upload ONE finished plate at a time.",
            );
          }
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of part.file) {
            size += chunk.length;
            if (size > MAX_UPLOAD_BYTES) {
              fileTooLarge = true;
              // Keep draining so the stream closes cleanly, but stop
              // keeping the bytes.
              continue;
            }
            chunks.push(chunk as Buffer);
          }
          if (fileTooLarge) {
            throw httpError(
              400,
              "file_too_large",
              `A finished plate may be at most ${Math.floor(MAX_UPLOAD_BYTES / (1024 * 1024))}MB.`,
            );
          }
          fileBytes = Buffer.concat(chunks);
        } else {
          // Every non-file part is a field. `part.value` is already a
          // string for a text field.
          fields[part.fieldname] = String(part.value ?? "");
        }
      }

      if (!fileBytes) {
        throw httpError(
          400,
          "file_required",
          "A finished plate must be uploaded as the 'file' part.",
        );
      }

      if (fileBytes.byteLength === 0) {
        throw httpError(400, "empty_file", "The uploaded plate is empty.");
      }

      // ── the fields ───────────────────────────────────────────────────
      const parsed = uploadFields.safeParse(fields);
      if (!parsed.success) {
        throw httpError(
          400,
          "invalid_upload_fields",
          `The upload's fields are not valid: ${parsed.error.issues
            .map(
              (issue) =>
                `${issue.path.join(".") || "(root)"}: ${issue.message}`,
            )
            .join("; ")}`,
        );
      }
      const fields_ = parsed.data;

      // The BOOLEAN is parsed BY HAND, because `z.coerce.boolean` reads
      // the STRING "false" as true.
      const isAiIllustration = parseBooleanField(
        fields_.isAiIllustration,
        true,
      );

      // ── the bytes are the truth ──────────────────────────────────────
      //
      // The client's Content-Type and the filename's extension are
      // both CLAIMS. The bytes are the fact. So the format is read
      // from the decoded image, and a file that claims to be a JPEG
      // but is really a PNG is stored as the PNG it is.
      const verified = await verifyUploadedImage(fileBytes);
      if (!verified.ok) {
        throw httpError(400, verified.code, verified.message);
      }

      // ── the brief ────────────────────────────────────────────────────
      let brief: Record<string, unknown> | undefined;
      if (fields_.brief && fields_.brief.trim().length > 0) {
        try {
          const parsedBrief = JSON.parse(fields_.brief);
          const validated = illustrationBriefSchema.safeParse(parsedBrief);
          if (validated.success) {
            brief = validated.data;
          } else {
            throw new Error("not the brief shape");
          }
        } catch {
          throw httpError(
            400,
            "invalid_brief",
            "The brief must be a JSON object matching the brief shape.",
          );
        }
      }

      const result = await uploadIllustration({
        dishId: dish.id,
        dishSlug: dish.slug,
        preparationKey: fields_.preparationKey,
        bytes: fileBytes,
        mimeType: verified.mimeType,
        width: verified.width,
        height: verified.height,
        provider: fields_.provider,
        model: fields_.model,
        isAiIllustration,
        credit: fields_.credit,
        prompt: fields_.prompt,
        scopeCaption: fields_.scopeCaption,
        altText: fields_.altText,
        aspectRatio: fields_.aspectRatio,
        brief,
        userId: user.id,
      });

      // 200 for bytes that were already uploaded, 201 for new ones.
      // The editor needs the distinction: a 200 means "this exact
      // plate is already in the pipeline -- nothing was stored again".
      return reply.status(result.deduplicated ? 200 : 201).send({
        job: result.job,
        deduplicated: result.deduplicated,
        uploaded: result.uploaded,
      });
    },
  );

  // ─── POST /api/admin/dishes/:slug/illustrations/:jobId/approve ───────
  app.post(
    "/api/admin/dishes/:slug/illustrations/:jobId/approve",
    async (request, reply) => {
      const user = await app.requireRole(request, "admin");
      const { slug, jobId } = jobParams.parse(request.params);
      const body = approveBody.parse(request.body);
      // The dish must exist. The RESULT is not used here -- the job
      // carries its own dish -- but the lookup is what turns an unknown
      // slug into a 404 instead of a confusing failure further down.
      await requireDish(slug);

      const result = await approveIllustration({
        jobId,
        userId: user.id,
        scopeCaption: body.scopeCaption,
        altText: body.altText,
      });

      return reply.send({
        approved: true,
        jobId: result.jobId,
        mediaId: result.mediaId,
        // The parts that need re-confirming now. The editor sees this
        // count so it is not a surprise later.
        invalidatedPartCount: result.invalidatedPartIds.length,
      });
    },
  );

  // ─── POST /api/admin/dishes/:slug/illustrations/:jobId/reject ────────
  app.post(
    "/api/admin/dishes/:slug/illustrations/:jobId/reject",
    async (request, reply) => {
      const user = await app.requireRole(request, "admin");
      const { slug, jobId } = jobParams.parse(request.params);
      const body = rejectBody.parse(request.body ?? {});
      // The dish must exist. The RESULT is not used here -- the job
      // carries its own dish -- but the lookup is what turns an unknown
      // slug into a 404 instead of a confusing failure further down.
      await requireDish(slug);

      await rejectIllustration(jobId, user.id, body.reason);

      return reply.send({ rejected: true, jobId });
    },
  );

  // ─── POST /api/admin/dishes/:slug/illustrations/rollback ─────────────
  //
  // REGISTERED BEFORE the `/:jobId/...` routes would matter, but the
  // paths do not collide: `rollback` is not a UUID, so the parametric
  // sibling would not match it. It is registered here for clarity.
  app.post(
    "/api/admin/dishes/:slug/illustrations/rollback",
    async (request, reply) => {
      const user = await app.requireRole(request, "admin");
      const { slug } = slugParams.parse(request.params);
      const dish = await requireDish(slug);

      const result = await rollbackIllustration(dish.id, user.id);

      return reply.send({
        rolledBack: true,
        mediaId: result.mediaId,
        jobId: result.jobId,
      });
    },
  );

  // ─── PATCH /api/admin/dishes/:slug/illustrations/:mediaId ────────────
  app.patch(
    "/api/admin/dishes/:slug/illustrations/:mediaId",
    async (request, reply) => {
      const user = await app.requireRole(request, "admin");
      const { slug, mediaId } = mediaParams.parse(request.params);
      const body = approveBody.parse(request.body);
      const dish = await requireDish(slug);

      const result = await updateApprovedIllustrationText({
        dishId: dish.id,
        mediaId,
        userId: user.id,
        scopeCaption: body.scopeCaption,
        altText: body.altText,
      });

      return reply.send({
        updated: true,
        mediaId: result.mediaId,
        scopeCaption: result.scopeCaption,
        altText: result.altText,
      });
    },
  );

  // ─── GET /api/admin/dishes/:slug/illustrations/:mediaId/annotations ──
  app.get(
    "/api/admin/dishes/:slug/illustrations/:mediaId/annotations",
    async (request, reply) => {
      await app.requireRole(request, "admin");
      const { slug, mediaId } = mediaParams.parse(request.params);
      await requireDish(slug);

      const annotations = await listAnnotationsForMedia(mediaId);

      return reply.send({ annotations });
    },
  );

  // ─── PUT /api/admin/dishes/:slug/illustrations/:mediaId/annotations ──
  app.put(
    "/api/admin/dishes/:slug/illustrations/:mediaId/annotations",
    async (request, reply) => {
      const user = await app.requireRole(request, "admin");
      const { slug, mediaId } = mediaParams.parse(request.params);
      const body = annotationsBody.parse(request.body);
      const dish = await requireDish(slug);

      const result = await saveAnnotations({
        dishId: dish.id,
        mediaId,
        userId: user.id,
        annotations: body.annotations,
      });

      return reply.send({
        saved: result.saved,
        parts: result.parts,
      });
    },
  );

  // ─── POST /api/admin/dishes/:slug/illustrations/:mediaId/auto-annotate ─
  app.post(
    "/api/admin/dishes/:slug/illustrations/:mediaId/auto-annotate",
    async (request, reply) => {
      await app.requireRole(request, "admin");
      const { slug, mediaId } = mediaParams.parse(request.params);
      const dish = await requireDish(slug);

      const result = await autoAnnotateIllustration({
        dishId: dish.id,
        dishSlug: dish.slug,
        mediaId,
        apiKey: env.GEMINI_API_KEY,
        model: env.VISION_ANNOTATE_MODEL,
        liveAnnotationAllowed: env.VISION_LIVE_ANNOTATION,
      });

      return reply.send({
        annotations: result.annotations,
        provider: result.provider,
        model: result.model,
      });
    },
  );
};
