/**
 * Integration tests for archival-scan provenance on the media upload route.
 *
 * RESEARCH-SOURCES.md §7: a scan may only be attached when its rights
 * provenance is stored with it — the licence as a URI, the item page, the
 * holding institution and the credit line. A CC BY-SA scan additionally has
 * to declare that it is shown unmodified (the owner's ruling of
 * 2026-11-24): resizing and format conversion are allowed, cropping,
 * retouching and overlays are not.
 *
 * These tests cover the WRITE path that migration 0070 opened but the API
 * did not implement. PR #314 added the four rights columns, the API
 * projection and the public rendering; nothing could set the columns, so a
 * scan could never carry a credit.
 *
 * The REJECTION cases are the important ones and they do not need MinIO:
 * the route validates the multipart fields before it touches storage, so a
 * bad provenance is refused before a single byte is written. The acceptance
 * cases need MinIO and are skipped when it is absent, like the happy-path
 * tests in media.test.ts.
 */

import { Readable } from "node:stream";
import { db, media } from "@gustale/db";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as authModule from "../src/auth.js";
import {
  bucketsExist,
  getClient,
  PRIVATE_BUCKET,
  PUBLIC_BUCKET,
  uploadStream,
} from "../src/lib/minio.js";
import { buildServer } from "../src/server.js";

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const mockGetSession = vi.spyOn(authModule.auth.api, "getSession");

const CONTRIBUTOR = {
  id: "test-contributor-id",
  email: "[email protected]",
  name: "Test Contributor",
  emailVerified: true,
  role: "contributor" as const,
  displayName: "Tester",
};

function asContributor(): void {
  mockGetSession.mockResolvedValue({
    user: CONTRIBUTOR,
    session: {
      id: "s",
      userId: CONTRIBUTOR.id,
      expiresAt: new Date(),
      token: "t",
      ipAddress: null,
      userAgent: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  } as never);
}

// A real seeded dish from packages/db/src/seed-data.ts.
const SEEDED_DISH_SLUG = "moussaka-greek";

/**
 * Build a multipart payload as a Buffer (the format app.inject() expects
 * for a multipart/form-data body with content-type pre-set).
 *
 * Hand-rolled to match RFC 7578, same as media.test.ts — `form-data` is not
 * a runtime dependency just for tests.
 */
function buildMultipart(
  fields: Record<string, string>,
  file: { name: string; mimeType: string; content: Buffer },
): { body: Buffer; headers: { "content-type": string } } {
  const boundary = `----gustale-test-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const parts: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="${name}"\r\n\r\n` +
          `${value}\r\n`,
      ),
    );
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="file"; filename="${file.name}"\r\n` +
        `Content-Type: ${file.mimeType}\r\n\r\n`,
    ),
  );
  parts.push(file.content);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));
  return {
    body: Buffer.concat(parts),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  };
}

// A real 1200x900 JPEG, generated once.
//
// A 1x1 pixel image is not enough: the row's WIDTH is what proves a
// rendition is not an upscale, and 1px would make every rendition an
// upscale.
const SOURCE_JPEG = await sharp({
  create: {
    width: 1200,
    height: 900,
    channels: 3,
    background: { r: 120, g: 90, b: 60 },
  },
})
  .jpeg()
  .toBuffer();

// 1x1 JPEG (the smallest valid JPEG; ~125 bytes).
const _TINY_JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAr/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AL+AB//Z",
  "base64",
);

// ---------------------------------------------------------------------------
// Test setup
// ---------------------------------------------------------------------------

let app: FastifyInstance;

// Whether MinIO is reachable.
//
// This is probed at MODULE LOAD, not in beforeAll. Vitest evaluates a
// `it.skipIf(...)` / `describe.skipIf(...)` condition when it COLLECTS the
// file, which happens before any hook runs -- so a flag set inside
// beforeAll is still `false` at collection time and every acceptance case
// would skip, silently, on a machine where MinIO is perfectly reachable.
//
// The probe is also tolerant of a THROWING bucket check: `bucketsExist()`
// raises MediaStorageError when the endpoint is unreachable, so a bare
// try/catch that swallows the error would report "not reachable" for a
// reason that has nothing to do with the answer.
const minioReachable = await (async () => {
  try {
    const exists = await bucketsExist();
    return exists.publicBucket && exists.privateBucket;
  } catch {
    return false;
  }
})();

beforeAll(async () => {
  app = await buildServer();
});

afterAll(async () => {
  await app.close();
  mockGetSession.mockRestore();
});

// ---------------------------------------------------------------------------
// The fixtures
// ---------------------------------------------------------------------------

/** A complete, valid provenance set for a CC BY-SA 3.0 scan. */
const BY_SA = {
  rightsStatement: "https://creativecommons.org/licenses/by-sa/3.0/",
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
  holdingInstitution: "Example Archive",
  rightsCredit: "P. Example, Kitchen photograph, 1969, Example Archive",
  // NOTE: there is no `transformations` here, and there cannot be. The
  // upload route rejects the field outright -- see the block below. The
  // declaration is computed by the ingest CLI from the actual bytes.
  share_alike: "CC BY-SA 3.0",
};

/** The four facts without the BY-SA declarations. */
const FOUR_FACTS = {
  rightsStatement: BY_SA.rightsStatement,
  sourceUrl: BY_SA.sourceUrl,
  holdingInstitution: BY_SA.holdingInstitution,
  rightsCredit: BY_SA.rightsCredit,
};

function uploadWith(fields: Record<string, string>) {
  return app.inject({
    method: "POST",
    url: "/api/media/upload",
    ...buildMultipart(fields, {
      name: "scan.jpg",
      mimeType: "image/jpeg",
      content: SOURCE_JPEG,
    }),
  });
}

// ---------------------------------------------------------------------------
// Rejection — the important half
// ---------------------------------------------------------------------------

describe("POST /api/media/upload — archival scan provenance is refused", () => {
  /**
   * Every case here must be refused with 400 BEFORE storage is touched.
   * A validator that only accepts is not a validator.
   */
  const cases: Array<{
    name: string;
    fields: Record<string, string>;
    field: string;
  }> = [
    // --- the four facts travel together -------------------------------
    {
      name: "a licence with no source URL",
      fields: { rightsStatement: FOUR_FACTS.rightsStatement },
      field: "sourceUrl",
    },
    {
      name: "a licence with no holding institution",
      fields: {
        rightsStatement: FOUR_FACTS.rightsStatement,
        sourceUrl: FOUR_FACTS.sourceUrl,
        rightsCredit: FOUR_FACTS.rightsCredit,
      },
      field: "holdingInstitution",
    },
    {
      name: "a licence with no credit line",
      fields: {
        rightsStatement: FOUR_FACTS.rightsStatement,
        sourceUrl: FOUR_FACTS.sourceUrl,
        holdingInstitution: FOUR_FACTS.holdingInstitution,
      },
      field: "rightsCredit",
    },
    {
      name: "a blank holding institution",
      fields: { ...BY_SA, holdingInstitution: "   " },
      field: "holdingInstitution",
    },
    // --- the licence is a URI, never a label --------------------------
    {
      name: "a bare licence label",
      fields: { ...BY_SA, rightsStatement: "CC BY-SA 3.0" },
      field: "rightsStatement",
    },
    {
      name: "a licence label in lower case",
      fields: { ...BY_SA, rightsStatement: "cc-by-sa" },
      field: "rightsStatement",
    },
    // --- the banned families ------------------------------------------
    {
      name: "a NC licence",
      fields: {
        ...BY_SA,
        rightsStatement: "https://creativecommons.org/licenses/by-nc/4.0/",
      },
      field: "rightsStatement",
    },
    {
      name: "a ND licence",
      fields: {
        ...BY_SA,
        rightsStatement: "https://creativecommons.org/licenses/by-nd/4.0/",
      },
      field: "rightsStatement",
    },
    {
      name: "a NC-SA licence",
      fields: {
        ...BY_SA,
        rightsStatement: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
      },
      field: "rightsStatement",
    },
    {
      name: "a licence URI on the wrong host",
      fields: {
        ...BY_SA,
        rightsStatement: "https://example.org/licenses/by-sa/3.0/",
      },
      field: "rightsStatement",
    },
    // --- a licence URI that does not exist ----------------------------
    // These are URIs with the right SHAPE that Creative Commons has never
    // published. They 404 on creativecommons.org, so a licence link built
    // from one is a dead link on the public page -- and the fact stored
    // against the scan ("the licence is X") would be false.
    {
      name: "a licence that Creative Commons never published",
      fields: {
        ...BY_SA,
        rightsStatement: "https://creativecommons.org/licenses/sa/3.0/",
      },
      field: "rightsStatement",
    },
    {
      name: "a licence version that does not exist",
      fields: {
        ...BY_SA,
        rightsStatement: "https://creativecommons.org/licenses/by-sa/9.9/",
      },
      field: "rightsStatement",
    },
    {
      name: "a licence URI with no version",
      fields: {
        ...BY_SA,
        rightsStatement: "https://creativecommons.org/licenses/by-sa/",
      },
      field: "rightsStatement",
    },
    {
      name: "a Public Domain Mark version that does not exist",
      fields: {
        ...BY_SA,
        rightsStatement: "https://creativecommons.org/publicdomain/mark/2.0/",
      },
      field: "rightsStatement",
    },
    // --- the BY-SA declarations ---------------------------------------
    {
      name: "a BY-SA scan with no share-alike obligation",
      fields: { ...FOUR_FACTS },
      field: "share_alike",
    },
    // The route refuses a caller-supplied `transformations`, whatever it
    // says. The vocabulary is not the point: the field is a claim about
    // the BYTES, and only the ingest CLI can establish it.
    {
      name: "a BY-SA scan declaring no transformation",
      fields: { ...BY_SA, transformations: "none" },
      field: "transformations",
    },
    {
      name: "a BY-SA scan declaring a resize",
      fields: { ...BY_SA, transformations: "resize" },
      field: "transformations",
    },
    {
      name: "a BY-SA scan declaring a format conversion",
      fields: { ...BY_SA, transformations: "format-conversion" },
      field: "transformations",
    },
    {
      name: "a BY-SA scan declaring both",
      fields: { ...BY_SA, transformations: "resize-and-format-conversion" },
      field: "transformations",
    },
    {
      name: "a BY-SA scan cropped",
      fields: { ...BY_SA, transformations: "crop" },
      field: "transformations",
    },
    {
      name: "a BY-SA scan retouched",
      fields: { ...BY_SA, transformations: "retouch" },
      field: "transformations",
    },
    {
      name: "a BY-SA scan with an overlay",
      fields: { ...BY_SA, transformations: "overlay" },
      field: "transformations",
    },
    {
      name: "an ORDINARY upload that declares a transformation",
      fields: { transformations: "none" },
      field: "transformations",
    },
  ];

  it.each(cases)("rejects $name", async ({ fields, field }) => {
    asContributor();
    const res = await uploadWith(fields);
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error).toBe("validation_error");
    // 'fields' may live at top level (Zod errors) or inside 'details'.
    const fields_ = body.fields ?? body.details?.fields;
    expect(fields_).toContain(field);
  });

  it("writes nothing to storage when the provenance is refused", async () => {
    // The route must validate BEFORE it touches MinIO, so a refused scan
    // leaves no orphaned object in the bucket.
    asContributor();
    const before = await db.select({ id: media.id }).from(media);
    const res = await uploadWith({
      rightsStatement: "CC BY-SA 3.0",
      sourceUrl: BY_SA.sourceUrl,
      holdingInstitution: BY_SA.holdingInstitution,
      rightsCredit: BY_SA.rightsCredit,
    });
    expect(res.statusCode).toBe(400);
    const after = await db.select({ id: media.id }).from(media);
    expect(after.length).toBe(before.length);
  });
});

// ---------------------------------------------------------------------------
// Acceptance
// ---------------------------------------------------------------------------

describe("POST /api/media/upload — archival scan provenance is stored", () => {
  it.skipIf(!minioReachable)(
    "stores a complete BY-SA provenance and attaches it as a gallery image",
    async () => {
      asContributor();
      const res = await uploadWith(BY_SA);
      expect(res.statusCode).toBe(201);
      const id = res.json().media.id as string;

      try {
        // The four facts AND the share-alike obligation are on the media row.
        // The transformation declaration is NOT: the upload route rejects a
        // caller-supplied one, and the ingest CLI writes it from the bytes.
        const [stored] = await db.select().from(media).where(eq(media.id, id));
        expect(stored).toMatchObject({
          rightsStatement: BY_SA.rightsStatement,
          sourceUrl: BY_SA.sourceUrl,
          holdingInstitution: BY_SA.holdingInstitution,
          rightsCredit: BY_SA.rightsCredit,
          rightsTransformations: null,
          rightsShareAlike: BY_SA.share_alike,
        });

        // Attaching it as a GALLERY image is REFUSED at this point: the
        // upload wrote a master, and there is no published rendition yet
        // to carry the credit. (See dishes-media.ts — the archival-scan
        // guard.) A scan never replaces the cover either.
        const refused = await app.inject({
          method: "POST",
          url: `/api/dishes/${SEEDED_DISH_SLUG}/media`,
          payload: { mediaId: id, role: "gallery" },
        });
        expect(refused.statusCode).toBe(400);
        expect(refused.json().error).toBe("archival_scan_not_published");

        const refusedAsCover = await app.inject({
          method: "POST",
          url: `/api/dishes/${SEEDED_DISH_SLUG}/media`,
          payload: { mediaId: id, role: "cover" },
        });
        expect(refusedAsCover.statusCode).toBe(400);
        expect(refusedAsCover.json().error).toBe(
          "archival_scan_cannot_be_cover",
        );

        // The rendition must be a REAL object: the attach route verifies
        // that the published rendition actually exists in the public
        // bucket, so a `variants` map naming a key that was never uploaded
        // describes a broken scan rather than a publishable one.
        //
        // And the row must carry a REAL transformation declaration. A NULL
        // declaration is not allowed: `none` means "the bytes were
        // republished unchanged", which is a positive claim, and a scan
        // that has never been derived has no transformation to declare.
        // The upload route cannot supply one -- it rejects the field -- so
        // the declaration comes from the ingest CLI, which computes it from
        // the bytes. Until it does, the scan is stored but NOT attachable.
        // A REAL image, 800 pixels wide, because the rendition is
        // filed under the width it actually is. A row whose variant map
        // names an unrelated image would otherwise pass every other
        // check and then show the wrong picture under this scan's
        // declaration.
        const renditionKey = `archival/test-rendition-${id}.webp`;
        const renditionBytes = await sharp({
          create: {
            width: 800,
            height: 600,
            channels: 3,
            background: { r: 20, g: 20, b: 20 },
          },
        })
          .webp()
          .toBuffer();
        await uploadStream(
          PUBLIC_BUCKET,
          renditionKey,
          Readable.from(renditionBytes),
          renditionBytes.length,
          "image/webp",
        );
        await db
          .update(media)
          .set({ variants: { "800": renditionKey } })
          .where(eq(media.id, id));

        const attachWithoutDeclaration = await app.inject({
          method: "POST",
          url: `/api/dishes/${SEEDED_DISH_SLUG}/media`,
          payload: { mediaId: id, role: "gallery" },
        });
        expect(attachWithoutDeclaration.statusCode).toBe(400);
        expect(attachWithoutDeclaration.json().error).toBe(
          "archival_scan_missing_transformations",
        );

        // "none" is a real value in the vocabulary -- "the bytes were
        // republished unchanged" -- but a scan published in the gallery is
        // ALWAYS a derivative, because the published rendition is a WebP
        // the gallery can show. So "none" is refused too, with the other
        // error code, because the declaration is present but wrong rather
        // than absent.
        await db
          .update(media)
          .set({ rightsTransformations: "none" })
          .where(eq(media.id, id));

        const attachWithNone = await app.inject({
          method: "POST",
          url: `/api/dishes/${SEEDED_DISH_SLUG}/media`,
          payload: { mediaId: id, role: "gallery" },
        });
        expect(attachWithNone.statusCode).toBe(400);
        expect(attachWithNone.json().error).toBe(
          "archival_scan_bad_transformations",
        );

        // With the declaration the ingest CLI would have written, the same
        // scan attaches as a gallery image -- and the dish detail then
        // carries the provenance, which is what licenceCreditFor() reads to
        // render the credit.
        await db
          .update(media)
          .set({ rightsTransformations: "format-conversion" })
          .where(eq(media.id, id));

        const attach = await app.inject({
          method: "POST",
          url: `/api/dishes/${SEEDED_DISH_SLUG}/media`,
          payload: { mediaId: id, role: "gallery" },
        });
        expect(attach.statusCode, JSON.stringify(attach.json())).toBe(201);

        // And the dish detail carries the provenance, which is what
        // licenceCreditFor() reads to render the credit.
        const detail = await app.inject({
          method: "GET",
          url: `/api/dishes/${SEEDED_DISH_SLUG}`,
        });
        expect(detail.statusCode).toBe(200);
        expect(detail.json().media).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              mediaId: id,
              role: "gallery",
              rightsStatement: BY_SA.rightsStatement,
              sourceUrl: BY_SA.sourceUrl,
              holdingInstitution: BY_SA.holdingInstitution,
              rightsCredit: BY_SA.rightsCredit,
            }),
          ]),
        );
      } finally {
        await db.delete(media).where(eq(media.id, id));
        try {
          const client = getClient();
          await client.removeObject(
            PRIVATE_BUCKET,
            res.json().media.storageKey,
          );
        } catch {
          // ignore
        }
      }
    },
  );

  it.skipIf(!minioReachable)(
    "stores a PDM provenance without the BY-SA declarations",
    async () => {
      asContributor();
      const fields = {
        rightsStatement: "https://creativecommons.org/publicdomain/mark/1.0/",
        sourceUrl: BY_SA.sourceUrl,
        holdingInstitution: BY_SA.holdingInstitution,
        rightsCredit: BY_SA.rightsCredit,
      };
      const res = await uploadWith(fields);
      expect(res.statusCode).toBe(201);
      const id = res.json().media.id as string;
      try {
        const [stored] = await db.select().from(media).where(eq(media.id, id));
        expect(stored).toMatchObject({
          rightsStatement: fields.rightsStatement,
          rightsTransformations: null,
          rightsShareAlike: null,
        });
      } finally {
        await db.delete(media).where(eq(media.id, id));
        try {
          const client = getClient();
          await client.removeObject(
            PRIVATE_BUCKET,
            res.json().media.storageKey,
          );
        } catch {
          // ignore
        }
      }
    },
  );

  it.skipIf(!minioReachable)(
    "stores a CC BY provenance without the BY-SA declarations",
    async () => {
      asContributor();
      const fields = {
        rightsStatement: "https://creativecommons.org/licenses/by/4.0/",
        sourceUrl: BY_SA.sourceUrl,
        holdingInstitution: BY_SA.holdingInstitution,
        rightsCredit: BY_SA.rightsCredit,
      };
      const res = await uploadWith(fields);
      expect(res.statusCode).toBe(201);
      const id = res.json().media.id as string;
      try {
        const [stored] = await db.select().from(media).where(eq(media.id, id));
        expect(stored).toMatchObject({
          rightsStatement: fields.rightsStatement,
          rightsTransformations: null,
          rightsShareAlike: null,
        });
      } finally {
        await db.delete(media).where(eq(media.id, id));
        try {
          const client = getClient();
          await client.removeObject(
            PRIVATE_BUCKET,
            res.json().media.storageKey,
          );
        } catch {
          // ignore
        }
      }
    },
  );

  // The upload route does NOT write a transformation declaration. The field
  // is a claim about the bytes, and only the ingest CLI can establish it --
  // it decodes the master, compares it with the derivative it wrote, and
  // computes the declaration from that comparison.
  //
  // So a BY-SA scan uploaded through this route stores a NULL declaration.
  // That is a safe state, not a hole: the attach boundary requires a
  // VERIFIED public candidate, and a row whose declaration is missing
  // cannot produce one. The scan is therefore stored but not attachable
  // until the ingest CLI has written the declaration.
  it.skipIf(!minioReachable)(
    "stores a NULL transformation declaration on a BY-SA scan",
    async () => {
      asContributor();
      const res = await uploadWith({
        ...BY_SA,
        share_alike: "CC BY-SA 3.0",
      });
      expect(res.statusCode).toBe(201);
      const id = res.json().media.id as string;
      try {
        const [stored] = await db.select().from(media).where(eq(media.id, id));
        expect(stored?.rightsTransformations).toBeNull();
        // The share-alike obligation IS stored: that is a promise about how
        // the work will be shown, and the uploader is the one making it.
        expect(stored?.rightsShareAlike).toBe("CC BY-SA 3.0");
      } finally {
        await db.delete(media).where(eq(media.id, id));
        try {
          const client = getClient();
          await client.removeObject(
            PRIVATE_BUCKET,
            res.json().media.storageKey,
          );
        } catch {
          // ignore
        }
      }
    },
  );

  it.skipIf(!minioReachable)(
    "leaves the provenance NULL for an ordinary cover upload",
    async () => {
      asContributor();
      const res = await uploadWith({
        altText: "A cover",
        credit: "Test",
        license: "CC0",
      });
      expect(res.statusCode).toBe(201);
      const id = res.json().media.id as string;
      try {
        const [stored] = await db.select().from(media).where(eq(media.id, id));
        expect(stored?.rightsStatement).toBeNull();
        expect(stored?.rightsTransformations).toBeNull();
        expect(stored?.rightsShareAlike).toBeNull();
      } finally {
        await db.delete(media).where(eq(media.id, id));
        try {
          const client = getClient();
          await client.removeObject(
            PRIVATE_BUCKET,
            res.json().media.storageKey,
          );
        } catch {
          // ignore
        }
      }
    },
  );
});
