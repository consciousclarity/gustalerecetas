/**
 * The attach boundary for an archival scan.
 *
 * A scan is an ARCHIVE's object. Gustale publishes it under the archive's
 * licence, with a credit line and a share-alike obligation, as a gallery
 * image -- never as the cover, and never before a published rendition
 * exists to carry the credit.
 *
 * These tests exercise POST /api/dishes/:slug/media against the three
 * refusals. They need only the database: the guard runs on the media row
 * BEFORE any storage is touched.
 *
 * The positive case is also here, because a guard that refuses everything
 * is not a guard -- the scan that has a rendition, a licence and a
 * share-alike obligation must attach cleanly as a gallery image.
 */

import { db, media, dishes, mediaAttachments } from "@gustale/db";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import sharp from "sharp";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as authModule from "../src/auth.js";
import { buildServer } from "../src/server.js";
import { PUBLIC_BUCKET, uploadStream } from "../src/lib/minio.js";

// ---------------------------------------------------------------------------
// Fixtures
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

const SEEDED_DISH_SLUG = "moussaka-greek";

const LICENCE = "https://creativecommons.org/licenses/by-sa/3.0/";
const SHARE_ALIKE =
  "This image is licensed under CC BY-SA 3.0. Share alike: any adapted " +
  "image must be licensed under the same terms.";

/** Every fact that makes a media row an archival scan. */
function scanFacts(): {
  rightsStatement: string;
  sourceUrl: string;
  holdingInstitution: string;
  rightsCredit: string;
  rightsTransformations: string;
  rightsShareAlike: string;
} {
  return {
    rightsStatement: LICENCE,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
    holdingInstitution: "Wereldmuseum Amsterdam",
    rightsCredit: "Photograph, 1969, TMnr 20000280, CC BY-SA 3.0",
    rightsTransformations: "format-conversion",
    rightsShareAlike: SHARE_ALIKE,
  };
}

/**
 * Upload a real rendition object to the public bucket.
 *
 * The attach route now VERIFIES that the published rendition actually
 * exists in the public bucket, so a test that writes a `variants` map
 * naming a key that was never uploaded no longer describes a publishable
 * scan -- it describes a broken one. This helper uploads the bytes so the
 * test exercises the real path.
 */
async function uploadTestRendition(key: string): Promise<void> {
  // A REAL 506-pixel-wide image, because a rendition is filed under the
  // width it actually is. The attach route measures the bytes and
  // refuses a rendition whose real width is not the width it claims --
  // otherwise a variant map could name an unrelated picture and the
  // gallery would show that picture under this scan's declaration.
  const bytes = await sharp({
    create: {
      width: 506,
      height: 700,
      channels: 3,
      background: { r: 90, g: 70, b: 50 },
    },
  })
    .webp()
    .toBuffer();
  await uploadStream(
    PUBLIC_BUCKET,
    key,
    Readable.from(bytes),
    bytes.length,
    "image/webp",
  );
}

/** Create a media row that is an archival scan, with the given overrides. */
async function createScan(
  overrides: Partial<{
    variants: Record<string, string>;
    rightsTransformations: string | null;
    rightsShareAlike: string | null;
    rightsStatement: string | null;
    sourceUrl: string | null;
    holdingInstitution: string | null;
    rightsCredit: string | null;
  }> = {},
): Promise<string> {
  const facts = scanFacts();
  // The default rendition is a REAL uploaded object, so the scan is
  // genuinely publishable. A test that wants the "no published rendition"
  // case passes its own variants map (and does not upload it).
  const variants = overrides.variants ?? { "506": `archival/test-${randomUUID()}.webp` };
  const isDefaultVariants = overrides.variants === undefined;
  if (isDefaultVariants) {
    await uploadTestRendition(variants["506"]!);
  }
  const rows = await db
    .insert(media)
    .values({
      storageKey: `archival/test-${Math.random().toString(36).slice(2)}.jpg`,
      mimeType: "image/jpeg",
      byteSize: 52880,
      width: 506,
      height: 700,
      altText: "A test archival scan",
      credit: facts.rightsCredit,
      license: SHARE_ALIKE,
      variants,
      rightsStatement:
        overrides.rightsStatement === undefined
          ? facts.rightsStatement
          : overrides.rightsStatement,
      sourceUrl:
        overrides.sourceUrl === undefined
          ? facts.sourceUrl
          : overrides.sourceUrl,
      holdingInstitution:
        overrides.holdingInstitution === undefined
          ? facts.holdingInstitution
          : overrides.holdingInstitution,
      rightsCredit:
        overrides.rightsCredit === undefined
          ? facts.rightsCredit
          : overrides.rightsCredit,
      rightsTransformations:
        overrides.rightsTransformations === undefined
          ? facts.rightsTransformations
          : overrides.rightsTransformations,
      rightsShareAlike:
        overrides.rightsShareAlike === undefined
          ? facts.rightsShareAlike
          : overrides.rightsShareAlike,
    })
    .returning({ id: media.id });
  return rows[0]!.id;
}

let app: FastifyInstance;
const createdMediaIds: string[] = [];

beforeAll(async () => {
  app = await buildServer();
  await app.ready();
});

afterAll(async () => {
  for (const id of createdMediaIds) {
    await db.delete(mediaAttachments).where(eq(mediaAttachments.mediaId, id));
    await db.delete(media).where(eq(media.id, id));
  }
  await app.close();
  mockGetSession.mockRestore();
});

// ---------------------------------------------------------------------------
// The refusals
// ---------------------------------------------------------------------------

describe("POST /api/dishes/:slug/media — the archival-scan guard", () => {
  it("refuses an archival scan as the COVER", async () => {
    asContributor();
    const mediaId = await createScan();
    createdMediaIds.push(mediaId);

    const res = await app.inject({
      method: "POST",
      url: `/api/dishes/${SEEDED_DISH_SLUG}/media`,
      payload: { mediaId, role: "cover" },
    });

    expect(res.statusCode).toBe(400);
    // The error envelope puts the machine code in `error` and the HTTP
    // status number in `code` (see src/errors.ts).
    const body = res.json() as { error?: string; message?: string };
    expect(body.error).toBe("archival_scan_cannot_be_cover");
    // The message must SAY why, not just fail.
    expect(body.message).toMatch(/cover/i);
    expect(body.message).toMatch(/gallery/i);
  });

  it("refuses an archival scan with NO published rendition", async () => {
    asContributor();
    const mediaId = await createScan({ variants: {} });
    createdMediaIds.push(mediaId);

    const res = await app.inject({
      method: "POST",
      url: `/api/dishes/${SEEDED_DISH_SLUG}/media`,
      payload: { mediaId, role: "gallery" },
    });

    expect(res.statusCode).toBe(400);
    // The error envelope puts the machine code in `error` and the HTTP
    // status number in `code` (see src/errors.ts).
    const body = res.json() as { error?: string; message?: string };
    expect(body.error).toBe("archival_scan_not_published");
    expect(body.message).toMatch(/rendition|variant/i);
  });

  it("refuses an archival scan with NO share-alike obligation", async () => {
    asContributor();
    const mediaId = await createScan({ rightsShareAlike: null });
    createdMediaIds.push(mediaId);

    const res = await app.inject({
      method: "POST",
      url: `/api/dishes/${SEEDED_DISH_SLUG}/media`,
      payload: { mediaId, role: "gallery" },
    });

    expect(res.statusCode).toBe(400);
    // The error envelope puts the machine code in `error` and the HTTP
    // status number in `code` (see src/errors.ts).
    const body = res.json() as { error?: string; message?: string };
    expect(body.error).toBe("archival_scan_missing_share_alike");
    expect(body.message).toMatch(/share-alike/i);
  });

  it("refuses an archival scan whose licence is not a permitted one", async () => {
    // A BY-NC statement is a REAL Creative Commons licence, but Gustale may
    // not publish it. Before the fix, `rightsLicenceFamily` returned null
    // for it and null only meant "no share-alike needed", so the scan
    // passed the gate -- and the web then rendered the licence as "CC
    // BY-SA" while linking to the original BY-NC URL.
    asContributor();
    const mediaId = await createScan({
      rightsStatement: "https://creativecommons.org/licenses/by-nc/4.0/",
    });
    createdMediaIds.push(mediaId);

    const res = await app.inject({
      method: "POST",
      url: `/api/dishes/${SEEDED_DISH_SLUG}/media`,
      payload: { mediaId, role: "gallery" },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json() as { error?: string; message?: string };
    expect(body.error).toBe("archival_scan_licence_not_permitted");
  });

  it("refuses an archival scan whose licence URL does not exist", async () => {
    // "/licenses/sa/3.0/" is not a licence Creative Commons publishes, and
    // "notcreativecommons.org" is not Creative Commons at all. Both used to
    // pass the gate.
    asContributor();
    const mediaId = await createScan({
      rightsStatement: "https://notcreativecommons.org/licenses/by-sa/3.0/",
    });
    createdMediaIds.push(mediaId);

    const res = await app.inject({
      method: "POST",
      url: `/api/dishes/${SEEDED_DISH_SLUG}/media`,
      payload: { mediaId, role: "gallery" },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json() as { error?: string };
    expect(body.error).toBe("archival_scan_bad_licence");
  });

  it("refuses an archival scan whose rendition does not exist", async () => {
    // The `variants` map names a key that was never uploaded. Every purely
    // syntactic check passes -- the key is a string, the width is a number
    // -- but there is no image behind it, so the gallery would show a
    // broken entry with a credit line.
    asContributor();
    const mediaId = await createScan({
      variants: { "506": "archival/never-uploaded.webp" },
    });
    createdMediaIds.push(mediaId);

    const res = await app.inject({
      method: "POST",
      url: `/api/dishes/${SEEDED_DISH_SLUG}/media`,
      payload: { mediaId, role: "gallery" },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json() as { error?: string };
    expect(body.error).toBe("archival_scan_not_published");
  });

  it("refuses a rendition filed under a width it does not have", async () => {
    // The bytes are a real image and they exist, so every other check
    // passes. But the image is 800 pixels wide and the map says "506".
    // Without the measurement, the gallery would show this picture
    // under a declaration made about a different one -- and the
    // rendition would be an upscale of a 506px source, which the
    // licence does not permit.
    asContributor();
    const key = `archival/test-${randomUUID()}.webp`;
    const bytes = await sharp({
      create: {
        width: 800,
        height: 700,
        channels: 3,
        background: { r: 10, g: 10, b: 10 },
      },
    })
      .webp()
      .toBuffer();
    await uploadStream(
      PUBLIC_BUCKET,
      key,
      Readable.from(bytes),
      bytes.length,
      "image/webp",
    );
    const mediaId = await createScan({ variants: { "506": key } });
    createdMediaIds.push(mediaId);

    const res = await app.inject({
      method: "POST",
      url: `/api/dishes/${SEEDED_DISH_SLUG}/media`,
      payload: { mediaId, role: "gallery" },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json() as { error?: string };
    expect(body.error).toBe("archival_scan_not_published");
  });

  it("refuses an archival scan whose provenance is incomplete", async () => {
    asContributor();
    // No sourceUrl and no holdingInstitution. The row carries a licence and
    // a credit, so it IS an archival scan -- and a scan with incomplete
    // provenance must not be attached to a public gallery.
    //
    // The first cut of this test asserted that it DID attach, because
    // "is an archival scan" then required all four facts and this row had
    // only two. That was the hole: a half-provenanced row was neither
    // protected as a scan nor refused as one.
    const mediaId = await createScan({
      sourceUrl: null,
      holdingInstitution: null,
    });
    createdMediaIds.push(mediaId);

    const res = await app.inject({
      method: "POST",
      url: `/api/dishes/${SEEDED_DISH_SLUG}/media`,
      payload: { mediaId, role: "gallery" },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("archival_scan_incomplete_provenance");
  });
});

// ---------------------------------------------------------------------------
// The acceptance case
// ---------------------------------------------------------------------------

describe("POST /api/dishes/:slug/media — a ready scan attaches", () => {
  it("attaches a scan with a rendition and a share-alike obligation as a gallery image", async () => {
    asContributor();
    const mediaId = await createScan();
    createdMediaIds.push(mediaId);

    const res = await app.inject({
      method: "POST",
      url: `/api/dishes/${SEEDED_DISH_SLUG}/media`,
      payload: { mediaId, role: "gallery" },
    });

    expect([200, 201]).toContain(res.statusCode);

    const dish = await db
      .select({ id: dishes.id })
      .from(dishes)
      .where(eq(dishes.slug, SEEDED_DISH_SLUG))
      .limit(1);
    const rows = await db
      .select({ role: mediaAttachments.role })
      .from(mediaAttachments)
      .where(eq(mediaAttachments.mediaId, mediaId));

    expect(rows.length).toBe(1);
    expect(rows[0]!.role).toBe("gallery");
    expect(dish.length).toBe(1);
  });
});
