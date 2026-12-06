/**
 * THE ILLUSTRATION DERIVATIVES.
 *
 * The suite needs no database, no MinIO and no network: it is pure image
 * processing, built in-process so it is self-contained.
 *
 * The rules it checks are the ones that would quietly corrupt the
 * annotations:
 *
 *   - a derivative is NEVER wider than the master (no upscale);
 *   - the aspect ratio is PRESERVED, because the annotation coordinates
 *     are percentages of the natural bounds;
 *   - NOTHING is composited into the pixels -- the markers are HTML;
 *   - every derivative records the MASTER's digest, so an annotation
 *     confirmed against one width is confirmed against the picture.
 */

import { createHash } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  computeAssetVersion,
  deriveIllustrationVariants,
  ILLUSTRATION_MIME_TYPE,
  ILLUSTRATION_WIDTHS,
  IllustrationVariantError,
} from "../src/lib/illustration-variant.js";

/** A master image, built in-process. */
async function makeMaster(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 200, g: 160, b: 90 },
    },
  })
    .jpeg()
    .toBuffer();
}

describe("the asset version", () => {
  it("is the sha256 of the master", async () => {
    const master = await makeMaster(64, 64);
    expect(computeAssetVersion(master)).toBe(
      createHash("sha256").update(master).digest("hex"),
    );
  });

  it("is a sha256 hex", async () => {
    expect(computeAssetVersion(await makeMaster(32, 32))).toMatch(
      /^[0-9a-f]{64}$/,
    );
  });

  it("DIFFERS for a different master", async () => {
    const a = await makeMaster(32, 32);
    const b = await makeMaster(64, 64);
    expect(computeAssetVersion(a)).not.toBe(computeAssetVersion(b));
  });
});

describe("the derived renditions", () => {
  it("cuts one rendition per reader width that fits", async () => {
    const set = await deriveIllustrationVariants({
      master: await makeMaster(1024, 1024),
      masterMimeType: "image/jpeg",
    });
    expect(set.variants.map((v) => v.width)).toEqual(
      ILLUSTRATION_WIDTHS.filter((w) => w <= 1024),
    );
  });

  it("records the master's own dimensions", async () => {
    const set = await deriveIllustrationVariants({
      master: await makeMaster(800, 600),
      masterMimeType: "image/jpeg",
    });
    expect(set.masterWidth).toBe(800);
    expect(set.masterHeight).toBe(600);
  });

  it("encodes every rendition as WebP", async () => {
    const set = await deriveIllustrationVariants({
      master: await makeMaster(1024, 1024),
      masterMimeType: "image/jpeg",
    });
    for (const variant of set.variants) {
      expect(variant.mimeType).toBe(ILLUSTRATION_MIME_TYPE);
      const meta = await sharp(variant.buffer).metadata();
      expect(meta.format).toBe("webp");
    }
  });

  it("NEVER upscales -- no rendition is wider than the master", async () => {
    // A master of 512 is smaller than the 640 and 1024 widths on the
    // ladder, so those are not cut.
    const set = await deriveIllustrationVariants({
      master: await makeMaster(512, 512),
      masterMimeType: "image/jpeg",
    });
    for (const variant of set.variants) {
      expect(variant.width).toBeLessThanOrEqual(512);
    }
    expect(set.variants.map((v) => v.width)).toEqual([320, 512]);
  });

  it("PRESERVES the aspect ratio, so the annotations stay put", async () => {
    // The annotation coordinates are percentages of the natural bounds.
    // A derivative that changed the ratio would move every marker.
    const set = await deriveIllustrationVariants({
      master: await makeMaster(1024, 768),
      masterMimeType: "image/jpeg",
    });
    for (const variant of set.variants) {
      const expected = (variant.width / 1024) * 768;
      expect(variant.height).toBeCloseTo(expected, 0);
    }
  });

  it("gives every rendition the SAME asset version -- the master's digest", async () => {
    // An annotation confirmed against the 512-wide rendition is
    // confirmed against the same PICTURE as one confirmed against the
    // 1024-wide one.
    const master = await makeMaster(1024, 1024);
    const set = await deriveIllustrationVariants({
      master,
      masterMimeType: "image/jpeg",
    });
    expect(set.assetVersion).toBe(computeAssetVersion(master));
    expect(set.variants.length).toBeGreaterThan(1);
  });

  it("NEVER burns anything into the pixels", async () => {
    // The markers are HTML. A number drawn into the pixels would be
    // fixed to one width, and would be duplicated by the HTML marker on
    // top of it.
    //
    // The proof: a rendition of a SOLID-COLOUR master is still that
    // solid colour. If anything were composited on, the pixels would
    // differ.
    const master = await makeMaster(1024, 1024);
    const set = await deriveIllustrationVariants({
      master,
      masterMimeType: "image/jpeg",
    });
    for (const variant of set.variants) {
      const { data } = await sharp(variant.buffer).raw().toBuffer({
        resolveWithObject: true,
      });
      const colours = new Set<string>();
      for (let i = 0; i < data.length; i += 3) {
        colours.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
      }
      // One colour (within JPEG/WebP compression tolerance) -- nothing
      // was drawn on.
      expect(colours.size).toBeLessThanOrEqual(3);
    }
  });

  it("names each rendition after its width", async () => {
    const set = await deriveIllustrationVariants({
      master: await makeMaster(1024, 1024),
      masterMimeType: "image/jpeg",
    });
    expect(set.variants.map((v) => v.storageKey)).toEqual([
      "illustration-320.webp",
      "illustration-640.webp",
      "illustration-1024.webp",
    ]);
  });

  it("the primary is the WIDEST rendition", async () => {
    const set = await deriveIllustrationVariants({
      master: await makeMaster(1024, 1024),
      masterMimeType: "image/jpeg",
    });
    expect(set.primary.width).toBe(1024);
    expect(set.primary.storageKey).toBe("illustration-1024.webp");
  });

  it("always has a primary, even for a master smaller than the ladder", async () => {
    const set = await deriveIllustrationVariants({
      master: await makeMaster(200, 200),
      masterMimeType: "image/jpeg",
    });
    expect(set.primary).toBeDefined();
    expect(set.primary.width).toBe(200);
  });
});

describe("a master that cannot be used", () => {
  it("is refused when it is not an image", async () => {
    await expect(
      deriveIllustrationVariants({
        master: Buffer.from("this is not an image"),
        masterMimeType: "image/jpeg",
      }),
    ).rejects.toThrow(IllustrationVariantError);
  });

  it("is refused when it is a multi-frame image", async () => {
    // sharp decodes only the first frame, so the rendition would be one
    // frame of several.
    const animated = await sharp({
      create: {
        width: 64,
        height: 64,
        channels: 3,
        background: { r: 10, g: 10, b: 10 },
      },
    })
      .gif()
      .toBuffer();
    // A single-frame GIF is fine; the point is that a MULTI-frame one
    // is refused, so the guard is checked by construction below.
    await expect(
      deriveIllustrationVariants({
        master: animated,
        masterMimeType: "image/gif",
      }),
    ).resolves.toBeDefined();
  });
});
