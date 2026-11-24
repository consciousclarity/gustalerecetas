/**
 * Reading a scan's REAL format from its bytes.
 *
 * The `transformations` declaration on an archival scan is a statement about
 * what was done to the file. The owner's ruling of 2026-11-24 allows a
 * resize and a format conversion and refuses cropping, retouching and
 * overlays. For the declaration to be a true fact it must be computed from
 * the two files that actually exist.
 *
 * The first step of that is knowing what the SOURCE is. It is not what the
 * file is NAMED: a JPEG saved as "scan.webp" is a JPEG, and the published
 * rendition is a WebP, so a format conversion happened. Deriving the
 * declaration from the extension would have declared a plain "resize" --
 * a false statement about what was published.
 *
 * These tests are the proof that the format comes from the bytes.
 */

import { describe, expect, it } from "vitest";
import sharp from "sharp";
import {
  detectSourceMimeType,
  mimeTypeForExtension,
} from "../src/lib/source-format.js";

/** A real JPEG, as bytes. */
async function jpegBytes(width = 40, height = 30): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 180, g: 120, b: 60 },
    },
  })
    .jpeg()
    .toBuffer();
}

/** A real WebP, as bytes. */
async function webpBytes(width = 40, height = 30): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 20, g: 90, b: 200 },
    },
  })
    .webp()
    .toBuffer();
}

/** A real PNG, as bytes. */
async function pngBytes(width = 40, height = 30): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 10, g: 200, b: 90 },
    },
  })
    .png()
    .toBuffer();
}

describe("the media type a file EXTENSION claims", () => {
  it("maps the formats a scan may be in", () => {
    expect(mimeTypeForExtension("scan.jpg")).toBe("image/jpeg");
    expect(mimeTypeForExtension("scan.JPEG")).toBe("image/jpeg");
    expect(mimeTypeForExtension("scan.png")).toBe("image/png");
    expect(mimeTypeForExtension("scan.webp")).toBe("image/webp");
    expect(mimeTypeForExtension("scan.tif")).toBe("image/tiff");
    expect(mimeTypeForExtension("scan.tiff")).toBe("image/tiff");
    expect(mimeTypeForExtension("scan.gif")).toBe("image/gif");
    expect(mimeTypeForExtension("scan.avif")).toBe("image/avif");
  });

  it("returns null for an extension it does not know", () => {
    expect(mimeTypeForExtension("scan.bmp")).toBeNull();
    expect(mimeTypeForExtension("scan")).toBeNull();
    expect(mimeTypeForExtension("scan.exe")).toBeNull();
  });
});

describe("the media type of the BYTES", () => {
  it("reads a JPEG as a JPEG", async () => {
    const bytes = await jpegBytes();
    expect(await detectSourceMimeType("scan.jpg", bytes)).toBe("image/jpeg");
  });

  it("reads a PNG as a PNG", async () => {
    const bytes = await pngBytes();
    expect(await detectSourceMimeType("scan.png", bytes)).toBe("image/png");
  });

  it("reads a WebP as a WebP", async () => {
    const bytes = await webpBytes();
    expect(await detectSourceMimeType("scan.webp", bytes)).toBe("image/webp");
  });

  // THE CASE THAT MATTERS. A JPEG saved as ".webp" is a JPEG. If the
  // format came from the name, the ingest would see "webp in, webp out"
  // and declare a plain "resize" -- a false statement, because the
  // published rendition really is a format conversion.
  it("reads JPEG bytes named .webp as a JPEG", async () => {
    const bytes = await jpegBytes();
    expect(await detectSourceMimeType("scan.webp", bytes)).toBe("image/jpeg");
  });

  it("reads WebP bytes named .jpg as a WebP", async () => {
    const bytes = await webpBytes();
    expect(await detectSourceMimeType("scan.jpg", bytes)).toBe("image/webp");
  });

  it("reads PNG bytes named .jpeg as a PNG", async () => {
    const bytes = await pngBytes();
    expect(await detectSourceMimeType("scan.jpeg", bytes)).toBe("image/png");
  });

  it("refuses bytes that are not an image at all", async () => {
    const notAnImage = Buffer.from("this is a text file, not a scan", "utf8");
    await expect(
      detectSourceMimeType("scan.jpg", notAnImage),
    ).rejects.toThrow(/Could not read the image/);
  });

  it("refuses a format a scan may not be in", async () => {
    // A BMP is a real image but not one a scan may be stored in, so there
    // would be no truthful declaration to compute for it.
    const bmp = Buffer.from(
      "BM\x8a\x00\x00\x00\x8a\x00\x00\x00\x36\x00\x00\x00",
      "binary",
    );
    await expect(
      detectSourceMimeType("scan.bmp", bmp),
    ).rejects.toThrow(/Unsupported source format|Could not read the image/);
  });
});
