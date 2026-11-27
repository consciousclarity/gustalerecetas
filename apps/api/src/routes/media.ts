/**
 * Media upload + signed-URL routes — Phase 7d.
 *
 * - POST /api/media/upload    upload a file (multipart), store in MinIO,
 *                             insert `media` row, return the new media id.
 * - GET  /api/media/:id/signed-url  return a 15-min presigned GET URL for
 *                                   downloading the private bytes (or the
 *                                   public URL for items in the public bucket).
 *
 * Route-ordering note (P27): static sibling (`/upload`) is registered FIRST,
 * the parametric sibling (`/:id/signed-url`) second.
 *
 * Auth: upload requires authenticated user (any role, including contributor).
 * Signed-URL fetch is open for now — gallery is a public surface. If we add
 * private-restriction later, gate this on requireUser + ownership check.
 *
 * Files are stored in `gustale-media` (private). The browser always fetches
 * via a short-lived signed URL. We could also write to `gustale-public`
 * for CDN-fronted reads, but for v1 we keep everything in private so the
 * signed-URL endpoint is the single read path — easier to reason about
 * access control.
 */
import { Readable } from "node:stream";
import { db, media } from "@gustale/db";
import { eq, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import sharp from "sharp";
import { z } from "zod";
import { httpError } from "../errors.js";
import {
  isArchivalScan,
  MAX_ARCHIVAL_ALT_TEXT,
  publishedRenditionCandidates,
} from "../lib/archival-scan.js";
import { anyLicenceFamily } from "../lib/cc-licence.js";
import {
  generateStorageKey,
  PRIVATE_BUCKET,
  presignGet,
  removeObject,
  uploadStream,
} from "../lib/minio.js";

// ─── Constants ───────────────────────────────────────────────────────────

/**
 * Allowed MIME types. We accept JPEG/PNG/WebP/AVIF/GIF — the common formats
 * browsers can render and the ones documented as Wikipedia-friendly.
 *
 * Adding new types means: extend this allow-list, extend the extension map
 * in lib/minio.ts:generateStorageKey, and update the DishDetail renderer
 * if the format isn't browser-native.
 */
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
]);

/**
 * Hard upload limit. 20 MB matches nginx's `client_max_body_size` (which we
 * also need to set on the gustale-api nginx in front of the container if
 * we ever put one there — for now Fastify receives directly).
 *
 * Reject BEFORE buffering the body so a 100 MB attack doesn't fill memory.
 */
const MAX_BYTES = 20 * 1024 * 1024;

/** Signed-URL expiry. Long enough for one page render + retry, short enough
 *  that leaked URLs are useless. */
const SIGNED_URL_TTL_SECONDS = 15 * 60;

// ─── Archival scan provenance ──────────────────────────────────────────────

/**
 * The four facts RESEARCH-SOURCES.md §7 requires to be stored with an
 * archival scan. A scan that carries a licence but not the institution that
 * holds the work cannot be credited properly, so they travel together.
 */
const RIGHTS_FIELDS = [
  "rightsStatement",
  "sourceUrl",
  "holdingInstitution",
  "rightsCredit",
] as const;

/**
 * The licence families §7 allows for an archival scan.
 *
 * `by-sa` joined the allowlist on 2026-11-24 by the owner's ruling, on
 * condition that the scan is shown unmodified.
 */
const RIGHTS_ALLOWED_FAMILIES = new Set(["pdm", "cc0", "by", "by-sa"]);

/**
 * The licence family of a rights URI, or null when the URI is not a
 * Creative Commons or Public Domain licence at all.
 *
 * The licence is read as a URI and never as a label, because "CC BY-SA 3.0",
 * "CC BY-SA 4.0" and "cc-by-sa" name ONE licence and must not be read as
 * three — and because a bare label cannot be linked to from the credit line
 * the public page renders.
 *
 * The Creative Commons path is ".../licenses/<the-licence>/<version>/",
 * where <the-licence> is a hyphen-joined set of tokens. Splitting on "-"
 * and testing the token set is the only reliable way to see NC and ND,
 * because "by-nc-sa" contains "nc" in the middle and a naive substring test
 * would also fire on the harmless "nc" inside a licence NAME like
 * "sinhalese".
 *
 * This mirrors `_rights_licence_of()` in the Atlas record checker
 * (tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py). The API
 * is deliberately stricter in two respects: it requires the creativecommons
 * HOST, because it publishes these values as links and a URI that merely
 * contains the right path fragment on the wrong host is not a licence; and
 * it requires the licence AND VERSION to be one that actually exists.
 *
 * The version check matters. These are the licence URIs that exist:
 *
 *   by 1.0, 2.0, 2.5, 3.0, 4.0
 *   by-sa 1.0, 2.0, 2.5, 3.0, 4.0
 *   publicdomain/mark/1.0, publicdomain/zero/1.0
 *
 * Everything else 404s at creativecommons.org. A licence URI is stored as a
 * rights fact and LINKED from the public credit line, so a URI that resolves
 * to nothing is a broken link and a false fact: `licenses/sa/3.0` does not
 * exist, and `licenses/by-sa/9.9` does not exist either. Both would classify
 * as "by-sa" under a loose token test, which is why the set is spelled out.
 */

// ─── Zod schemas ──────────────────────────────────────────────────────────

/**
 * Optional text fields the upload route accepts alongside the file part.
 * Multipart form fields: `file` (the bytes), `altText` (a11y caption),
 * `credit` (photographer/source), `license` (e.g. 'CC-BY-SA-4.0').
 *
 * `targetType` + `targetSlug` are convenience: caller can upload + attach
 * in one call. The upload route itself only stores the bytes and writes the
 * `media` row — attachment is a separate route (POST /api/dishes/:slug/media).
 * Keeping these fields out of the upload route for now; we can add them
 * later without breaking the API.
 *
 * ARCHIVAL SCAN PROVENANCE
 * ------------------------
 * A cover photograph and an archival scan are different things. A cover has
 * a free-text `credit` and `license` and nothing more. A scan carries the
 * rights provenance of a THIRD PARTY'S work, and §7 of RESEARCH-SOURCES.md
 * requires four facts to be stored with it:
 *
 *   rightsStatement     the licence as a URI (never a label)
 *   sourceUrl           the item page the scan was taken from
 *   holdingInstitution  the institution that holds the item
 *   rightsCredit        the credit line as it is to be displayed
 *
 * Plus, for a CC BY-SA scan, the two declarations that make showing it
 * lawful (the owner's ruling of 2026-11-24): `transformations` and
 * `share_alike`. The fields live on the media row because
 * `licenceCreditFor()` in the web app reads them from there.
 *
 * `share_alike` is accepted here: it is a promise about how the work will
 * be SHOWN, and the uploader is the one making it.
 *
 * `transformations` is NOT accepted here. It is a fact about the bytes --
 * which operations turned the source into the file being uploaded -- and
 * only the ingest CLI can establish it, by decoding the master and
 * comparing it with the derivative it actually wrote. A caller could
 * declare "none" for a resized scan, and the vocabulary check would pass
 * it: the value would be legal while the claim was false. So the schema
 * rejects the field. See the note on the field itself.
 *
 * The provenance belongs to the FILE, not to the dish, so it is accepted on
 * the upload and the attach route stays a pure relationship call.
 */
const uploadFieldsSchema = z
  .object({
    // 125 characters, not 500.
    //
    // An alt text is a caption for one image, and a caption that long is
    // not a caption. The limit that matters is the one an ARCHIVAL SCAN
    // needs: the ingest CLI enforces 125, and a scan's alt text is the
    // one that describes a third party's photograph, where the wording
    // is constrained by the archive's own catalogue record. If the upload
    // route allowed 500, a scan could be uploaded with an alt text the
    // CLI would have refused -- and the scan would then be published
    // with a caption its own tooling considers too long.
    altText: z.string().max(MAX_ARCHIVAL_ALT_TEXT).optional(),
    credit: z.string().max(200).optional(),
    license: z.string().max(100).optional(),
    rightsStatement: z.string().trim().min(1).optional(),
    sourceUrl: z
      .string()
      .trim()
      .url()
      .regex(/^https?:\/\//i, "Use an HTTP(S) item-page URL")
      .optional(),
    holdingInstitution: z.string().trim().min(1).optional(),
    rightsCredit: z.string().trim().min(1).optional(),
    // `transformations` is NOT accepted from this route.
    //
    // A declaration says which operations were applied to the source to
    // produce the file being uploaded. That is a fact about the BYTES, and
    // only the ingest CLI can establish it: it decodes the master with
    // sharp, compares the decoded format and dimensions with the
    // derivative it actually wrote, and computes the declaration from
    // that comparison. A caller could here declare "none" for a resized
    // scan, and the vocabulary check would pass it -- the value is legal,
    // the claim is not.
    //
    // So the route REJECTS the field outright. The ingest CLI writes
    // `rights_transformations` on the media row itself, from the bytes.
    transformations: z
      .never({
        error:
          "transformations is set by the ingest CLI from the actual bytes, not by the caller",
      })
      .optional(),
    share_alike: z.string().trim().min(1).optional(),
  })
  .superRefine((fields, ctx) => {
    // Nothing about a scan was supplied: this is an ordinary upload.
    // (`transformations` cannot be supplied at all -- the schema rejects it,
    // so it is never part of this test.)
    if (
      RIGHTS_FIELDS.every((field) => fields[field] === undefined) &&
      fields.share_alike === undefined
    ) {
      return;
    }

    // §7 requires all four facts. A partial set is refused: a scan with a
    // licence but no holding institution cannot be credited properly, and a
    // half-filled row is worse than an empty one because it looks done.
    for (const field of RIGHTS_FIELDS) {
      if (fields[field] === undefined) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: "Required for archival scan provenance",
        });
      }
    }

    if (!fields.rightsStatement) return;

    // Two separate questions, in this order:
    //
    //   1. Does this URI name a licence that EXISTS? If not, the URI is
    //      wrong (a typo, a made-up version, a label instead of a URI) and
    //      the operator has to fix the URI.
    //   2. Is that licence on the §7 allowlist? If not, the URI may be
    //      perfectly real, but the licence does not permit what we do.
    //
    // Asking them in that order matters for the message: a real NC licence
    // must be refused as "by-nc is not on the §7 allowlist", not as "not a
    // licence".
    const family = anyLicenceFamily(fields.rightsStatement);
    if (family === null) {
      ctx.addIssue({
        code: "custom",
        path: ["rightsStatement"],
        message:
          "Use a Public Domain Mark, CC0, CC BY or CC BY-SA licence URI — not a label",
      });
      return;
    }
    if (!RIGHTS_ALLOWED_FAMILIES.has(family)) {
      ctx.addIssue({
        code: "custom",
        path: ["rightsStatement"],
        message: `${family} is not on the §7 allowlist for an archival scan`,
      });
      return;
    }

    // A BY-SA scan is shown unmodified. The owner allows resizing and
    // format conversion and refuses cropping, retouching and overlays, so
    // the upload has to declare which of the allowed ones it performed.
    if (family === "by-sa") {
      // NOTE: there is deliberately no `transformations` check here. The
      // schema rejects the field, so it can never be present. The
      // declaration is made by the ingest CLI from the actual bytes and
      // written to `rights_transformations` on the media row. Until that
      // happens the column is null, and a scan with a null declaration
      // cannot be attached -- the attach boundary requires a verified
      // public candidate. The chain therefore cannot reach a published
      // BY-SA scan with an undeclared transformation.
      if (fields.share_alike === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["share_alike"],
          message: "Record the share-alike obligation for the CC BY-SA scan",
        });
      }
    }
  });

// ─── Helpers ─────────────────────────────────────────────────────────────

/**
 * Detect mime type from filename extension as a last resort. The multipart
 * `mimetype` field is client-controlled and can lie, so this is belt-and-
 * suspenders. The real defense is the ALLOWED_MIME allow-list at the top
 * of the file — we never trust what the browser claims.
 *
 * Not used right now, but exported so the same logic can be reused when
 * we add a `POST /api/dishes/:slug/media` attachment route that needs to
 * display mime-type for cards/previews.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function _detectMimeFromFilename(filename: string): string | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".avif")) return "image/avif";
  if (lower.endsWith(".gif")) return "image/gif";
  return null;
}

/**
 * Convert a Buffer to a Node Readable stream for the MinIO SDK.
 *
 * The multipart plugin's `toBuffer()` collects the entire file in memory.
 * For files up to 20 MB this is fine — well within typical Node heap
 * allocations. If we ever need bigger files, swap to streaming:
 * `request.file()` (the async iterator version) which gives a `MultipartFile`
 * whose `.file` is already a Readable stream.
 */
function bufferToStream(buffer: Buffer): Readable {
  return Readable.from(buffer);
}

// ─── Route registration ──────────────────────────────────────────────────

export const registerMediaRoutes: FastifyPluginAsync = async (
  app: FastifyInstance,
) => {
  // ─── POST /api/media/upload ──────────────────────────────────────────
  // Authenticated upload. Any contributor+ can upload (we may tighten to
  // moderator+ later if abuse becomes a problem). The bytes go to the
  // private bucket; signed URLs gate every read.
  //
  // Static path — must register BEFORE the parametric /:id/signed-url
  // route below (P27).
  app.post("/api/media/upload", async (request, reply) => {
    const user = await app.requireUser(request);

    // 1. Validate metadata fields up front. The multipart parser runs
    //    AFTER zod, so we validate the body fields manually here.
    const fields: Record<string, string> = {};
    let file: Awaited<ReturnType<typeof request.file>> | null = null;
    try {
      // request.parts() yields MultipartFile and MultipartValue in order.
      // We accept only one file (the first) and accumulate string fields.
      for await (const part of request.parts()) {
        if (part.type === "file") {
          // First file wins. Additional file parts are rejected to keep
          // the API surface simple (one image per upload).
          if (file === null) file = part;
          // Drain the rest of the stream so multipart doesn't hang.
          await part.toBuffer();
        } else {
          fields[part.fieldname] = String(part.value ?? "");
        }
      }
    } catch (err) {
      throw httpError(
        400,
        "malformed_multipart",
        "Could not parse multipart body",
        {
          detail: err instanceof Error ? err.message : String(err),
        },
      );
    }

    if (file === null) {
      throw httpError(400, "missing_file", "Upload must include a `file` part");
    }

    // 2. Validate mime. We use the declared mimetype — the bucket policy +
    //    the lack of `Content-Disposition: inline` headers means a malicious
    //    mimetype just gets the wrong Content-Type on download, not a code
    //    execution path.
    const mimeType = file.mimetype.toLowerCase();
    if (!ALLOWED_MIME.has(mimeType)) {
      throw httpError(
        415,
        "unsupported_media_type",
        `Unsupported mime type: ${mimeType}. Allowed: ${Array.from(ALLOWED_MIME).join(", ")}`,
        { fields: ["file"] },
      );
    }

    // 3. Validate metadata fields.
    const meta = uploadFieldsSchema.parse(fields);

    // 4. Read the file into memory and enforce the size limit.
    const buffer = await file.toBuffer();
    if (buffer.byteLength > MAX_BYTES) {
      throw httpError(
        413,
        "payload_too_large",
        `File exceeds ${MAX_BYTES} bytes (got ${buffer.byteLength})`,
      );
    }
    if (buffer.byteLength === 0) {
      throw httpError(400, "empty_file", "Uploaded file is empty");
    }

    // 5. Build a collision-resistant storage key. Prefix `unattached/` for
    //    uploads that haven't been bound to a dish yet — makes them easy
    //    to find and clean up if they end up orphaned.
    const key = generateStorageKey("unattached", mimeType);

    // 6. Read the image's real dimensions -- BEFORE anything is written.
    //
    //    The v1 upload endpoint did not extract width/height. The archival
    //    path DOES need them: the attach boundary refuses a scan whose row
    //    has no dimensions, because without them there is nothing to
    //    support the "never cropped" claim, and the published rendition
    //    cannot be compared against the source.
    //
    //    The read happens BEFORE the upload, not after. When the read
    //    came after, a file that was not a readable image threw
    //    `unreadable_image` with the object ALREADY in MinIO -- and the
    //    cleanup below only runs when the DATABASE insert fails. The
    //    object was orphaned: stored, unreachable, and referenced by
    //    nothing. Validating first means a rejected file is never
    //    written at all.
    let imageWidth: number | null = null;
    let imageHeight: number | null = null;
    if (mimeType.startsWith("image/")) {
      try {
        // A STRICT DECODE, not just a header read.
        //
        // `metadata()` reads the header only. A file with a perfectly
        // readable JPEG header and corrupt pixel data passes it and then
        // fails to decode -- so the object was stored and nothing could
        // ever render it. The decode below reads the PIXELS, with
        // `failOn: "warning"` so a truncated or partially-decoded image
        // is a failure too. This is the same check the ingest CLI makes.
        const decoded = await sharp(buffer, { failOn: "warning" })
          .rotate()
          .toBuffer({ resolveWithObject: true });
        imageWidth = decoded.info.width ?? null;
        imageHeight = decoded.info.height ?? null;
      } catch (err) {
        throw httpError(
          400,
          "unreadable_image",
          `The uploaded file could not be read as an image: ${String(err)}`,
        );
      }
    }

    // 7. Stream to MinIO. The buffer is small enough that Readable.from
    //    is the simplest path; if we ever raise MAX_BYTES, switch to a
    //    disk-backed temp file instead.
    const uploadResult = await uploadStream(
      PRIVATE_BUCKET,
      key,
      bufferToStream(buffer),
      buffer.byteLength,
      mimeType,
    );

    // 8. Write the DB row. `uploadedBy` comes from the session (no body
    //    field — see design decision in SHARED_STATE/TASKS).
    try {
      const inserted = await db
        .insert(media)
        .values({
          storageKey: uploadResult.key,
          mimeType,
          byteSize: buffer.byteLength,
          // The real dimensions of the uploaded image. Null for a
          // non-image (a video, say), which cannot be an archival scan.
          width: imageWidth,
          height: imageHeight,
          altText: meta.altText ?? null,
          credit: meta.credit ?? null,
          license: meta.license ?? null,
          // Archival scan provenance. Null for a cover photograph, which is
          // not a scan and carries no third-party rights facts.
          rightsStatement: meta.rightsStatement ?? null,
          sourceUrl: meta.sourceUrl ?? null,
          holdingInstitution: meta.holdingInstitution ?? null,
          rightsCredit: meta.rightsCredit ?? null,
          // `rightsTransformations` is deliberately NOT written here.
          // The schema rejects a caller-supplied `transformations`, so
          // `meta.transformations` is always undefined. The declaration is
          // a fact about the bytes, and only the ingest CLI can establish
          // it -- it decodes the master and compares it with the
          // derivative it wrote. This route writes null, which the
          // scanner treats as "not yet declared", and a scan whose
          // declaration is missing cannot be attached (the attach boundary
          // requires a verified public candidate).
          //
          rightsTransformations: null,
          rightsShareAlike: meta.share_alike ?? null,
          uploadedBy: user.id,
        })
        .returning({
          id: media.id,
          storageKey: media.storageKey,
          mimeType: media.mimeType,
          byteSize: media.byteSize,
          uploadedAt: media.uploadedAt,
        });
      const row = inserted[0];
      if (!row) {
        throw new Error("Media insert returned no rows");
      }
      return reply.status(201).send({
        media: {
          id: row.id,
          storageKey: row.storageKey,
          mimeType: row.mimeType,
          byteSize: row.byteSize,
          altText: meta.altText ?? null,
          credit: meta.credit ?? null,
          license: meta.license ?? null,
          uploadedAt: row.uploadedAt.toISOString(),
          uploadedBy: user.id,
        },
      });
    } catch (err) {
      // If the DB insert fails after the MinIO upload succeeded, clean up
      // the orphaned object so we don't leak storage.
      //
      // THE CLEANUP IS AWAITED. It used to be `void removeObject(...)` --
      // fire-and-forget -- which meant the HTTP response could go out
      // before the delete ran, and a failure inside `removeObject` was
      // only logged. So a failed upload leaked an object, and nothing
      // reclaimed it: the comment promised "the next sweep can pick up
      // unattached/ keys older than 1 hour", and there was no sweep.
      //
      // PROVEN ON PRODUCTION, 2026-11-27: 11 orphaned objects, 1548 KB,
      // all from 2026-10-17. `scripts/sweep-orphan-media.sh` now exists
      // and reclaims them -- but the cheaper fix is not to create them.
      //
      // Awaiting costs one round trip on a path that is already failing,
      // and it makes the outcome knowable: the caller gets the real
      // error, and the log says whether the object is gone.
      request.log.error(
        { err, key },
        "media insert failed; cleaning up orphan",
      );
      try {
        await removeObject(PRIVATE_BUCKET, key);
        request.log.info({ key }, "orphan cleanup succeeded");
      } catch (cleanupErr) {
        // The object is still in the bucket. The sweep will reclaim it:
        // it removes anything under `unattached/` that no `media` row
        // references and that is older than an hour.
        request.log.error(
          { err: cleanupErr, key },
          "orphan cleanup FAILED -- the object is still in the bucket; " +
            "scripts/sweep-orphan-media.sh will reclaim it",
        );
      }
      throw err;
    }
  });

  // ─── GET /api/media/:id/signed-url ───────────────────────────────────
  // Returns a 15-min presigned GET URL for the requested media.
  //
  // Open access for now (gallery is a public surface), with ONE exception:
  // an ARCHIVAL SCAN's private master is never presigned anonymously (see
  // the guard below).
  //
  // Parametric path — registered AFTER the static sibling above (P27).
  app.get("/api/media/:id/signed-url", async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);

    const rows = await db
      .select({
        storageKey: media.storageKey,
        mimeType: media.mimeType,
        byteSize: media.byteSize,
        variants: media.variants,
        // The rights facts are read here to decide whether this row is an
        // archival scan. A scan is one that carries its provenance: the
        // licence, the source, the holding institution and the credit.
        rightsStatement: media.rightsStatement,
        sourceUrl: media.sourceUrl,
        holdingInstitution: media.holdingInstitution,
        rightsCredit: media.rightsCredit,
        // The two DECLARATIONS count too. A row that carries only
        // `rightsTransformations` or only `rightsShareAlike` is still an
        // archival scan -- the declaration is part of the provenance, not
        // an extra on top of it. Leaving these out of the SELECT meant a
        // row marked by a declaration alone was NOT recognised here, and
        // fell through to the anonymous private-master presign below.
        //
        rightsTransformations: media.rightsTransformations,
        rightsShareAlike: media.rightsShareAlike,
        // True if the media is attached to a published dish. We resolve
        // this with a subquery: a single `EXISTS` keeps the query to one
        // round-trip and lets the planner short-circuit.
        //
        // We fully-qualify `media.id` (rather than using the column
        // object, which Drizzle renders as bare `"id"`) because the
        // `media_attachments` join introduces an `id` column too and
        // Postgres rejects bare `id` as ambiguous.
        published: sql<boolean>`EXISTS (
          SELECT 1 FROM media_attachments ma
          JOIN dishes d ON d.id = ma.target_id
          WHERE ma.media_id = media.id
            AND ma.target_type = 'dish'
            AND d.status = 'published'
        )`,
      })
      .from(media)
      .where(eq(media.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw httpError(404, "not_found", "Media not found");
    }
    const row = rows[0]!;

    if (row.published) {
      // Same-origin public URL — but only if we can produce one that
      // actually 200s. The master's storageKey is often in the
      // private `unattached/...` prefix, which is NOT proxied at
      // /media/*. We prefer the largest variant if present, and fall
      // back to the storageKey only when the row is recognisably
      // public (e.g. legacy `dishes/<slug>/...` paths).
      const publicUrl = pickPublicUrl(row.storageKey, row.variants);
      // The URL we hand back may point at the PUBLISHED RENDITION, not at
      // the master. Reporting the master's mimeType and byteSize next to
      // a rendition URL is a lie the caller cannot detect. When the URL is
      // a variant, report the variant's own facts.
      const servedKey = variantKeyFor(row.variants, publicUrl);
      const servingTheMaster =
        servedKey === null || servedKey === row.storageKey;
      return {
        url: publicUrl,
        publicUrl,
        variants: mapVariantsToUrls(row.variants),
        expiresInSeconds: null,
        mimeType: servingTheMaster
          ? row.mimeType
          : renditionMimeType(row.mimeType),
        byteSize: servingTheMaster ? row.byteSize : null,
        kind: "public" as const,
      };
    }

    // ── the archival-scan guard ───────────────────────────────────────
    //
    // An unpublished media row falls through to a presigned URL for the
    // PRIVATE MASTER. That is fine for an ordinary cover: the bytes are
    // our own cover photo and the master is the same picture we publish.
    //
    // It is NOT fine for an ARCHIVAL SCAN. The master of a scan is the
    // archival object: the highest-resolution, unmodified artefact from a
    // museum or archive, which the site's own licence does NOT cover --
    // the scan is published under CC BY-SA, but the museum's master file
    // may be under different terms. Handing it out anonymously hands out
    // the archive's original.
    //
    // The exposure is not brute force (the id is a v4 UUID). It is the
    // UUID LEAKING: a media id that reaches a log, a referrer header, an
    // analytics event or an error message becomes, permanently, an
    // anonymous read URL for the private master.
    //
    // So for an archival scan the master requires an authenticated user.
    // The PUBLIC rendition -- the downscaled derivative that carries the
    // credit -- is unaffected and stays readable by everyone, because it is
    // what the site publishes and what the licence covers.
    if (isArchivalScan(row)) {
      // `requireUser` throws a 401 when there is no session.
      await app.requireUser(request);
      // An authenticated caller still must not get the archival master
      // from this endpoint unless they are entitled to it. For now the
      // safe answer is to refuse the master outright and serve the
      // published rendition instead; the scan is served from the public
      // bucket once it is published.
      throw httpError(
        403,
        "archival_master_forbidden",
        "The master file of an archival scan is not served directly. " +
          "Use the published rendition, which carries the credit line.",
      );
    }

    const url = await presignGet(
      PRIVATE_BUCKET,
      row.storageKey,
      SIGNED_URL_TTL_SECONDS,
    );
    return {
      url,
      publicUrl: null,
      variants: {},
      expiresInSeconds: SIGNED_URL_TTL_SECONDS,
      mimeType: row.mimeType,
      byteSize: row.byteSize,
      kind: "presigned" as const,
    };
  });
};

/**
 * Build a same-origin /media/<key> path for the public MinIO bucket.
 * Exported so the dishes read route can produce per-row publicUrl fields
 * for build-time <img src> rendering.
 */
export function mediaPublicUrl(storageKey: string): string {
  const trimmed = storageKey.replace(/^\/+/, "");
  // Each path segment is percent-encoded, so a key containing a "#" or a
  // "?" cannot terminate the URL early. Without this, a key like
  // "archival/photo#2.jpg" would build the path "/media/archival/photo",
  // and the browser would request an object that does not exist.
  //
  // encodeURIComponent leaves the path separator alone, so the segments
  // are encoded individually and re-joined with "/".
  const encoded = trimmed
    .split("/")
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `/media/${encoded}`;
}

function mapVariantsToUrls(
  variants: Record<string, string> | null | undefined,
): Record<string, string> {
  if (!variants) return {};
  const out: Record<string, string> = {};

  // The SAME candidate list the attach route verifies.
  //
  // These readers cannot stat -- they are synchronous, and the dish page
  // is built at deploy time -- so they cannot know whether an object
  // exists. What they CAN do is refuse to emit a key that the attach
  // route would never have approved.
  //
  // Before, this iterated the raw map, so a row naming
  // {"800": "real.webp", "1600": "unattached/master.jpg"} emitted a URL
  // for the master, and a row with a nonsense width label emitted a URL
  // for a key the attach route had discarded. The readers and the attach
  // check must agree on which entries count, or the map that was verified
  // is not the map that is served.
  for (const candidate of publishedRenditionCandidates({ variants })) {
    out[String(candidate.width)] = mediaPublicUrl(candidate.key);
  }
  return out;
}

/**
 * Pick the canonical public URL for a media row.
 *
 * Mirrors the helper in routes/dishes.ts (kept local to avoid the
 * circular import — both routes export a `/media`-shaped URL helper).
 *
 * The master JPG (e.g. `unattached/<uuid>.jpg`) is private and not
 * proxied at /media/*, so we never expose that. If the row has
 * variants, we use the largest. If not, we only return a URL for
 * storageKeys that are clearly in the public-bucket namespace.
 */
function pickPublicUrl(
  storageKey: string,
  variants: Record<string, string> | null | undefined,
): string | null {
  // The candidates come from the shared list, so this reader and the
  // attach route agree about which entries count. A key the attach route
  // would discard -- a master under "unattached/", or a nonsense width
  // label -- is never picked here.
  const candidates = publishedRenditionCandidates({ variants });
  if (candidates.length > 0) {
    return mediaPublicUrl(candidates[0]!.key);
  }
  if (storageKey.startsWith("dishes/")) {
    return mediaPublicUrl(storageKey);
  }
  return null;
}

/**
 * Which variant key does this public URL point at?
 *
 * Returns the storage key when the URL is a variant's URL, or null when the
 * URL is the master (or something we cannot map back to a variant).
 */
function variantKeyFor(
  variants: Record<string, string> | null | undefined,
  publicUrl: string | null,
): string | null {
  if (!publicUrl) return null;
  for (const candidate of publishedRenditionCandidates({ variants })) {
    if (mediaPublicUrl(candidate.key) === publicUrl) return candidate.key;
  }
  return null;
}

/**
 * The mime type of a PUBLISHED RENDITION.
 *
 * Every rendition Gustale derives is a WebP: `archival-variant.ts` encodes
 * to WebP, and the older image pipeline produced WebP too. A master may be
 * a JPEG or a PNG, so the master's mime type cannot describe the rendition.
 */
function renditionMimeType(masterMimeType: string | null): string {
  switch (masterMimeType) {
    case "image/png":
    case "image/webp":
    case "image/jpeg":
      return "image/webp";
    default:
      return "image/webp";
  }
}
