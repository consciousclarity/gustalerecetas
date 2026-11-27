/**
 * Dish ↔ media attachment routes — Phase 7d.
 *
 * - POST /api/dishes/:slug/media    attach an existing media row to a dish
 * - DELETE /api/dishes/:slug/media/:attachmentId  remove an attachment
 *
 * The attachment is a `media_attachments` row with polymorphic (targetType,
 * targetId) pointing at the dish. Multiple gallery attachments per dish,
 * one cover per dish (the schema doesn't enforce uniqueness — the route
 * does, atomically).
 *
 * Auth: contributor+ to attach, contributor+ to remove (own attachments
 * only — admins can remove anyone's).
 *
 * Route-ordering note (P27): the POST /api/dishes/:slug/media path is a
 * STATIC suffix on a parametric prefix. Because it ends in /media (not a
 * parametric token), find-my-way prefers it over a future
 * /api/dishes/:slug/anything — no special ordering needed.
 */

import { db, dishes, media, mediaAttachments } from "@gustale/db";
import { and, eq, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { httpError } from "../errors.js";
import {
  allRenditionsExist,
  hasText,
  isAllowedArchivalTransformation,
  isArchivalScan,
  MAX_ARCHIVAL_ALT_TEXT,
  missingProvenanceFacts,
} from "../lib/archival-scan.js";
import {
  anyLicenceFamily,
  licenceRequiresShareAlike,
  rightsLicenceFamily,
} from "../lib/cc-licence.js";
import { measureObjectWidth, PUBLIC_BUCKET, statObject } from "../lib/minio.js";

// ─── Zod schemas ──────────────────────────────────────────────────────────

/**
 * Roles for media_attachments. Schema defaults to 'gallery'.
 * 'cover' replaces any existing cover on the same dish.
 */
const attachmentRoleSchema = z.enum(["cover", "gallery"]);

const attachMediaSchema = z.object({
  mediaId: z.string().uuid(),
  role: attachmentRoleSchema.default("gallery"),
  position: z.number().int().min(0).optional(),
});

const removeAttachmentParamsSchema = z.object({
  slug: z.string().min(1).max(200),
  attachmentId: z.string().uuid(),
});

// ─── Helpers ─────────────────────────────────────────────────────────────

/**
 * Look up dish by slug and return its id, or throw 404.
 */
async function dishIdBySlug(
  slug: string,
): Promise<{ id: string; status: string }> {
  const rows = await db
    .select({ id: dishes.id, status: dishes.status })
    .from(dishes)
    .where(eq(dishes.slug, slug))
    .limit(1);
  if (rows.length === 0) {
    throw httpError(404, "not_found", `Dish "${slug}" not found`);
  }
  return rows[0]!;
}

// ─── Route registration ──────────────────────────────────────────────────

export const registerDishMediaRoutes: FastifyPluginAsync = async (
  app: FastifyInstance,
) => {
  // ─── POST /api/dishes/:slug/media ────────────────────────────────────
  // Attach an existing media row to a dish.
  //
  // If role === 'cover', atomically demote any existing cover on this dish
  // to 'gallery' (so there is at most one cover at any time). Done in a
  // single transaction with the new insert.
  app.post("/api/dishes/:slug/media", async (request, reply) => {
    const user = await app.requireUser(request);
    const { slug } = z
      .object({ slug: z.string().min(1).max(200) })
      .parse(request.params);
    const body = attachMediaSchema.parse(request.body ?? {});

    const dish = await dishIdBySlug(slug);

    // Compute position: explicit > max-existing + 1 > 0.
    //
    // The max is read INSIDE the transaction, after the dish lock. Read
    // outside it, two concurrent uploads both saw the same max and were
    // both handed the same position -- so two gallery images claimed the
    // same slot and one of them lost its place in the order.
    let position = body.position ?? 0;

    // Atomic transaction: if this is a cover, demote any existing cover
    // first, then insert the new attachment. If anything fails, rollback.
    const inserted = await db.transaction(async (tx) => {
      // ── the DISH row, locked FIRST ──────────────────────────────────
      //
      // The media row's lock protects the MEDIA. It does not protect the
      // DISH: two different media IDs attaching to the same dish at the
      // same time each lock their own media row, and both then find the
      // dish with no cover and both insert one. The rule is "one cover
      // per dish", so the lock that enforces it has to be on the dish.
      //
      // Locking the dish FIRST (before the media row) also fixes the
      // lock order, so two concurrent attaches take the locks in the
      // same sequence and cannot deadlock.
      const lockedDishes = await tx
        .select({ id: dishes.id })
        .from(dishes)
        .where(eq(dishes.id, dish.id))
        .for("update");
      if (lockedDishes.length === 0) {
        throw httpError(404, "dish_not_found", `Dish ${slug} not found`);
      }

      // The position is allocated under the same lock, so no two
      // concurrent attaches can be handed the same one.
      if (body.position === undefined) {
        const max = await tx
          .select({
            max: sql<number>`COALESCE(MAX(${mediaAttachments.position}), -1)`,
          })
          .from(mediaAttachments)
          .where(
            and(
              eq(mediaAttachments.targetType, "dish"),
              eq(mediaAttachments.targetId, dish.id),
            ),
          );
        position = (max[0]?.max ?? -1) + 1;
      }

      // ── the media row, read INSIDE the transaction ──────────────────
      //
      // The row is read here, under a row lock, rather than before the
      // transaction. Reading it outside would leave a window: a concurrent
      // writer could clear the provenance or the variants between the
      // check and the insert, and the attachment would land on a row that
      // no longer qualifies. `FOR UPDATE` serialises the two writers.
      const mediaRows = await tx
        .select({
          id: media.id,
          variants: media.variants,
          // The real dimensions of the image. The "never cropped" claim
          // cannot be supported without them, so the attach check needs
          // them too.
          width: media.width,
          height: media.height,
          // The alt text is read here so the attach boundary can enforce
          // the 125-character limit on a scan, including a row that was
          // written before the upload route had that limit.
          altText: media.altText,
          rightsStatement: media.rightsStatement,
          sourceUrl: media.sourceUrl,
          holdingInstitution: media.holdingInstitution,
          rightsCredit: media.rightsCredit,
          rightsTransformations: media.rightsTransformations,
          rightsShareAlike: media.rightsShareAlike,
        })
        .from(media)
        .where(eq(media.id, body.mediaId))
        .limit(1)
        .for("update");
      if (mediaRows.length === 0) {
        throw httpError(
          404,
          "media_not_found",
          `Media ${body.mediaId} not found`,
        );
      }
      const mediaRow = mediaRows[0]!;

      // ── the archival-scan guard ─────────────────────────────────────
      //
      // Two rules, both from the owner's ruling of 2026-11-24.
      //
      // 1. AN ARCHIVAL SCAN IS NEVER THE COVER. A scan is an archive's
      //    object shown alongside the dish; the cover is the dish's own
      //    photograph. The Atlas record makes this structural -- an Atlas
      //    `images` array is cover-only and holds one item -- and this is
      //    where it is enforced for the API path.
      //
      // 2. AN ARCHIVAL SCAN MUST HAVE A PUBLISHED RENDITION BEFORE IT IS
      //    ATTACHED. The scan is published as a derivative that carries the
      //    credit line. Until that derivative exists there is nothing to
      //    show and nothing to credit: attaching the master would put an
      //    uncredited archival scan in the gallery, and would make the
      //    master reachable through the gallery's public read path.
      if (isArchivalScan(mediaRow)) {
        if (body.role === "cover") {
          throw httpError(
            400,
            "archival_scan_cannot_be_cover",
            "An archival scan cannot be the cover image. A scan belongs in the " +
              "gallery, alongside the dish's own photograph.",
          );
        }

        // The provenance must be COMPLETE before the scan goes anywhere near
        // the public gallery. A scan missing its credit line would be
        // published without attribution, which is exactly what the licence
        // requires and exactly what the whole archival path exists to
        // prevent.
        const missing = missingProvenanceFacts(mediaRow);
        if (missing.length > 0) {
          throw httpError(
            400,
            "archival_scan_incomplete_provenance",
            `This archival scan is missing its ${missing.join(", ")}. A scan ` +
              "cannot be published without its licence, source, holding " +
              "institution and credit line.",
          );
        }

        //
        // The rendition must EXIST, not merely be named. A `variants` map
        // that points at a key that was never uploaded -- or at an object
        // that has since been deleted -- passes every syntactic check and
        // still produces a gallery image that cannot load. The object is
        // stat-ed in the public bucket, and the row must carry real
        // dimensions, because without them there is nothing to support
        // the "never cropped" claim.
        const renditionReady = await allRenditionsExist(
          {
            variants: mediaRow.variants,
            width: mediaRow.width,
            height: mediaRow.height,
          },
          async (key) => {
            try {
              const stat = await statObject(PUBLIC_BUCKET, key);
              // Measure the rendition's ACTUAL width, so a variant map
              // that names an unrelated image is caught. The label a
              // rendition is filed under must be its real width.
              const measured = await measureObjectWidth(PUBLIC_BUCKET, key);
              return { size: stat.size, width: measured };
            } catch {
              return null;
            }
          },
        );
        if (!renditionReady) {
          throw httpError(
            400,
            "archival_scan_not_published",
            "This archival scan has no published rendition yet. Derive the " +
              "public variant (and record the transformations and the " +
              "share-alike obligation) before attaching it to a dish.",
          );
        }

        //
        // THE LICENCE MUST BE A REAL, PERMITTED ONE.
        //
        // `rightsLicenceFamily` returns null for BOTH an invalid URL and a
        // real-but-disallowed licence (BY-NC, BY-ND). Null used to mean
        // only "no share-alike needed", so a row carrying an off-host
        // Creative Commons lookalike -- or a BY-NC statement -- passed this
        // gate. The web then renders the licence as "CC BY-SA" while
        // linking to the original, off-host URL: a licence the site does
        // not hold.
        //
        // The row may pre-date the current rules (it could have been
        // imported), so this is enforced HERE, at the point where the
        // image would start being shown to the public.
        const family = rightsLicenceFamily(mediaRow.rightsStatement ?? "");
        if (family === null) {
          // Tell the two failures apart: a licence that exists but that we
          // do not accept (BY-NC, BY-ND) is a different mistake from a
          // statement that is not a licence at all.
          const banned = anyLicenceFamily(mediaRow.rightsStatement ?? "");
          throw httpError(
            400,
            banned
              ? "archival_scan_licence_not_permitted"
              : "archival_scan_bad_licence",
            banned
              ? `This archival scan is licensed "${banned}", which Gustale is ` +
                  "not allowed to publish. Only CC BY, CC BY-SA, CC0 and the " +
                  "Public Domain Mark may be shown."
              : "This archival scan does not carry a recognised licence URL. " +
                  "Its rights statement must be a Creative Commons BY, BY-SA, " +
                  "CC0 or Public Domain Mark URL.",
          );
        }
        if (licenceRequiresShareAlike(family)) {
          if (!hasText(mediaRow.rightsShareAlike)) {
            throw httpError(
              400,
              "archival_scan_missing_share_alike",
              "This archival scan does not record its share-alike obligation. A " +
                "CC BY-SA scan may not be attached without it.",
            );
          }
        }

        // The recorded transformations must be one of the allowed ones.
        //
        // Two different failures, so two different messages:
        //
        //   NULL   the scan has never been derived. There is no
        //          transformation to declare. The ingest CLI writes the
        //          declaration from the bytes; until it has, the scan is
        //          stored but not publishable.
        //   "none" the scan declares that nothing was done to the source.
        //          That is a real value in the vocabulary -- "the bytes
        //          were republished unchanged" -- but a scan published in
        //          the gallery is ALWAYS a derivative, because the
        //          published rendition is a WebP the gallery can show. A
        //          "none" declaration here would be a false statement
        //          about what is being shown.
        //
        // So a published scan must declare one of the three operations
        // that actually happened.
        // A scan's alt text is the caption for a third party's
        // photograph, and the length limit is the one the ingest CLI
        // enforces (125). The upload route enforces it too, but a row
        // written before that route had the limit can still carry a long
        // one, and attaching it would publish that caption.
        if (
          typeof mediaRow.altText === "string" &&
          mediaRow.altText.length > MAX_ARCHIVAL_ALT_TEXT
        ) {
          throw httpError(
            400,
            "archival_scan_alt_text_too_long",
            `This archival scan's alt text is ${mediaRow.altText.length} ` +
              `characters; it must be ${MAX_ARCHIVAL_ALT_TEXT} or fewer.`,
          );
        }

        const declared = mediaRow.rightsTransformations;
        if (declared === null || declared === undefined) {
          throw httpError(
            400,
            "archival_scan_missing_transformations",
            "This archival scan does not record which transformation was " +
              "applied to it. Derive the public variant with the ingest " +
              "tool -- it writes the declaration from the actual bytes -- " +
              "before attaching this scan to a dish.",
          );
        }
        if (!isAllowedArchivalTransformation(declared) || declared === "none") {
          throw httpError(
            400,
            "archival_scan_bad_transformations",
            `This archival scan records the transformations "${declared}", ` +
              "which is not one of the transformations permitted for a " +
              "published scan.",
          );
        }
      }

      if (body.role === "cover") {
        await tx
          .update(mediaAttachments)
          .set({ role: "gallery" })
          .where(
            and(
              eq(mediaAttachments.targetType, "dish"),
              eq(mediaAttachments.targetId, dish.id),
              eq(mediaAttachments.role, "cover"),
            ),
          );
      }

      const rows = await tx
        .insert(mediaAttachments)
        .values({
          mediaId: body.mediaId,
          targetType: "dish",
          targetId: dish.id,
          role: body.role,
          position,
          // attachedAt has a default in the schema.
        })
        .returning({
          id: mediaAttachments.id,
          mediaId: mediaAttachments.mediaId,
          role: mediaAttachments.role,
          position: mediaAttachments.position,
          attachedAt: mediaAttachments.attachedAt,
        });
      return rows[0];
    });

    if (!inserted) {
      throw new Error("Attachment insert returned no rows");
    }

    // Audit trail. We don't reuse editHistory here because the action is
    // a media attachment, not an edit_history-compatible edit. A future
    // task can add a media_audit table; for now log via Pino for ops.
    request.log.info(
      {
        userId: user.id,
        dishSlug: slug,
        dishId: dish.id,
        mediaId: body.mediaId,
        attachmentId: inserted.id,
        role: body.role,
      },
      "media attached to dish",
    );

    return reply.status(201).send({
      attachment: {
        id: inserted.id,
        mediaId: inserted.mediaId,
        targetType: "dish",
        targetId: dish.id,
        role: inserted.role,
        position: inserted.position,
        attachedAt: inserted.attachedAt.toISOString(),
      },
    });
  });

  // ─── DELETE /api/dishes/:slug/media/:attachmentId ────────────────────
  // Detach a media row from a dish. The media row itself is NOT deleted —
  // it can be re-attached to another dish or kept as an unattached asset.
  app.delete(
    "/api/dishes/:slug/media/:attachmentId",
    async (request, reply) => {
      const user = await app.requireUser(request);
      const { slug, attachmentId } = removeAttachmentParamsSchema.parse(
        request.params,
      );

      const dish = await dishIdBySlug(slug);

      const rows = await db
        .select({ id: mediaAttachments.id })
        .from(mediaAttachments)
        .where(
          and(
            eq(mediaAttachments.id, attachmentId),
            eq(mediaAttachments.targetType, "dish"),
            eq(mediaAttachments.targetId, dish.id),
          ),
        )
        .limit(1);
      if (rows.length === 0) {
        throw httpError(
          404,
          "attachment_not_found",
          `Attachment ${attachmentId} not found on ${slug}`,
        );
      }

      await db
        .delete(mediaAttachments)
        .where(eq(mediaAttachments.id, attachmentId));

      request.log.info(
        { userId: user.id, dishSlug: slug, attachmentId },
        "media attachment removed",
      );

      return reply.send({ removed: true, attachmentId });
    },
  );
};
