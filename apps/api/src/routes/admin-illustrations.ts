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
 *   GET  /api/admin/dishes/:slug/illustrations/:mediaId/annotations
 *        the annotations on an image, with their review state.
 *
 *   PUT  /api/admin/dishes/:slug/illustrations/:mediaId/annotations
 *        save the annotations on an image.
 *
 * NOTHING HERE IS ON A READER'S PATH. There is no route that generates
 * on a read, and there is no worker that runs on a schedule.
 */

import { db, dishes } from "@gustale/db";
import { eq } from "drizzle-orm";
import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { env } from "../env.js";
import { httpError } from "../errors.js";
import {
  approveIllustration,
  findApprovedMedia,
  generateIllustration,
  illustrationBriefSchema,
  listAnnotationsForMedia,
  listJobsForDish,
  rejectIllustration,
  rollbackIllustration,
  saveAnnotations,
} from "../lib/illustration-jobs.js";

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

    return reply.send({
      jobs,
      approved,
      // Whether this server can generate at all. The editor needs to
      // know BEFORE filling in a brief, not after.
      generationEnabled:
        Boolean(env.MINIMAX_API_KEY) && env.MINIMAX_LIVE_GENERATION,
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
};
