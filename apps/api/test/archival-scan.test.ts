/**
 * The archival derivation rules.
 *
 * These tests exist because the rules they check are LEGAL rules, not
 * preferences. A CC BY-SA archival scan may be resized and re-encoded; it
 * may not be cropped, retouched, overlaid or upscaled. If a change to the
 * derivation code makes any of those possible, the change is not a
 * refactor -- it is a licence violation, and this suite is the thing that
 * catches it.
 *
 * The suite needs no database and no MinIO: it is pure image processing.
 */
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import {
  ALLOWED_TRANSFORMATIONS,
  deriveTransformation,
  isArchivalScan,
  isFaithfulDownscale,
  missingProvenanceFacts,
  publishedWidthFor,
} from "../src/lib/archival-scan.js";
import {
  ArchivalDerivationError,
  deriveArchivalVariant,
  PUBLISHED_MIME_TYPE,
} from "../src/lib/archival-variant.js";

/** A small solid-colour JPEG, built in-process so the suite is self-contained. */
async function makeJpeg(
  width: number,
  height: number,
): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 120, g: 90, b: 60 },
    },
  })
    .jpeg()
    .toBuffer();
}

/**
 * A JPEG with an EXIF orientation tag.
 *
 * sharp writes the orientation through `withMetadata`, and the value is
 * the standard EXIF one: 1 = upright, 6 = rotate 90 degrees clockwise when
 * displayed, 3 = rotate 180 degrees.
 */
async function makeJpegWithOrientation(
  width: number,
  height: number,
  orientation: number,
): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 120, g: 90, b: 60 },
    },
  })
    .withMetadata({ orientation })
    .jpeg()
    .toBuffer();
}

describe("what counts as an archival scan", () => {
  const complete = {
    rightsStatement: "https://creativecommons.org/licenses/by-sa/3.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
    holdingInstitution: "Wereldmuseum Amsterdam",
    rightsCredit: "Photograph by P. Massaro, 1969, CC BY-SA 3.0",
  };

  it("is a row carrying all four provenance facts", () => {
    expect(isArchivalScan(complete)).toBe(true);
  });

  it("is a row missing some of them -- ANY provenance protects the row", () => {
    // The FIRST cut of this function required all four facts, so a
    // PARTIALLY filled row was NOT a scan. That was a hole: a row with a
    // licence but no institution escaped both the master protection and
    // the cover guard, which are exactly the two protections a scan needs.
    //
    // The rule is now the safe direction: ANY archival provenance makes
    // the row a scan, and `missingProvenanceFacts` reports what is still
    // absent so the attach route can refuse it.
    for (const key of Object.keys(complete) as (keyof typeof complete)[]) {
      const partial = { ...complete, [key]: null };
      expect(isArchivalScan(partial)).toBe(true);
      expect(missingProvenanceFacts(partial)).toEqual([key]);
    }
  });

  it("is NOT an ordinary cover", () => {
    expect(
      isArchivalScan({
        rightsStatement: null,
        sourceUrl: null,
        holdingInstitution: null,
        rightsCredit: null,
      }),
    ).toBe(false);
  });

  it("treats an empty string as missing, not as present", () => {
    // An empty string is not provenance. The OTHER three facts are present,
    // so the row is still a scan -- but the empty one is reported as
    // missing, and the attach route refuses it.
    const withEmpty = { ...complete, rightsCredit: "" };
    expect(isArchivalScan(withEmpty)).toBe(true);
    expect(missingProvenanceFacts(withEmpty)).toEqual(["rightsCredit"]);
  });
});

describe("the transformation vocabulary", () => {
  it("names every permitted outcome", () => {
    // A re-encode at the same dimensions is neither `none` (the bytes
    // changed) nor `resize` (the pixels did not move). Without its own value
    // it would have to be declared as one of the two, and both would be
    // false.
    expect(ALLOWED_TRANSFORMATIONS).toContain("format-conversion");
  });

  it("derives `none` when nothing changed AND the bytes are identical", () => {
    expect(
      deriveTransformation({
        sourceWidth: 100,
        sourceHeight: 200,
        outWidth: 100,
        outHeight: 200,
        outMimeType: "image/jpeg",
        sourceMimeType: "image/jpeg",
        bytesIdentical: true,
      }),
    ).toBe("none");
  });

  it("does NOT declare `none` for a same-size re-encode", () => {
    // A re-encode at the same dimensions and the same media type DID change
    // the bytes: the metadata is gone and the compression artefacts are
    // different. Declaring "none" -- "nothing was done to the source" --
    // would be a false statement about what was published.
    //
    // This is the default when the caller does not say the bytes are
    // identical, because the safe answer is the one that never
    // understates what was done.
    expect(
      deriveTransformation({
        sourceWidth: 100,
        sourceHeight: 200,
        outWidth: 100,
        outHeight: 200,
        outMimeType: "image/jpeg",
        sourceMimeType: "image/jpeg",
      }),
    ).toBe("format-conversion");
  });

  it("derives `resize` when only the pixels moved", () => {
    expect(
      deriveTransformation({
        sourceWidth: 100,
        sourceHeight: 200,
        outWidth: 50,
        outHeight: 100,
        outMimeType: "image/jpeg",
        sourceMimeType: "image/jpeg",
      }),
    ).toBe("resize");
  });

  it("derives `format-conversion` when only the encoding changed", () => {
    expect(
      deriveTransformation({
        sourceWidth: 100,
        sourceHeight: 200,
        outWidth: 100,
        outHeight: 200,
        outMimeType: "image/webp",
        sourceMimeType: "image/jpeg",
      }),
    ).toBe("format-conversion");
  });

  it("derives `resize-and-format-conversion` when both happened", () => {
    expect(
      deriveTransformation({
        sourceWidth: 100,
        sourceHeight: 200,
        outWidth: 50,
        outHeight: 100,
        outMimeType: "image/webp",
        sourceMimeType: "image/jpeg",
      }),
    ).toBe("resize-and-format-conversion");
  });
});

describe("choosing the published width", () => {
  it("never upscales a narrow source", () => {
    // The s18 scan is 506px wide. An upscale would invent pixels that were
    // never in the archive's file.
    expect(publishedWidthFor(506)).toBe(506);
    expect(publishedWidthFor(320)).toBe(320);
  });

  it("caps a wide source at the maximum published width", () => {
    expect(publishedWidthFor(4000)).toBe(1600);
  });

  it("leaves a mid-sized source alone", () => {
    expect(publishedWidthFor(1200)).toBe(1200);
  });

  it("refuses a zero width", () => {
    expect(() => publishedWidthFor(0)).toThrow();
  });
});

describe("the faithful-downscale guard", () => {
  it("accepts a proportional downscale", () => {
    expect(
      isFaithfulDownscale({
        sourceWidth: 506,
        sourceHeight: 700,
        outWidth: 253,
        outHeight: 350,
      }),
    ).toBe(true);
  });

  it("rejects an upscale", () => {
    expect(
      isFaithfulDownscale({
        sourceWidth: 506,
        sourceHeight: 700,
        outWidth: 1012,
        outHeight: 1400,
      }),
    ).toBe(false);
  });

  it("rejects a crop", () => {
    // 400x700 out of 506x700 is a crop of the sides.
    expect(
      isFaithfulDownscale({
        sourceWidth: 506,
        sourceHeight: 700,
        outWidth: 400,
        outHeight: 700,
      }),
    ).toBe(false);
  });

  it("accepts a one-pixel rounding difference", () => {
    expect(
      isFaithfulDownscale({
        sourceWidth: 1000,
        sourceHeight: 300,
        outWidth: 333,
        outHeight: 100,
      }),
    ).toBe(true);
  });

  it("accepts a one-pixel rounding difference on the SHORT side", () => {
    // 1800x301 downscaled to 1600 wide implies a height of 267.5, which
    // rounds to 268. The first cut of the tolerance was
    // 2/max(width, height) = 2/1800, which is far tighter than the
    // one-pixel error that the ROUNDED HEIGHT can actually have, so a
    // perfectly proportional downscale was rejected.
    //
    // The tolerance belongs on the SHORT side, where the rounding
    // happens.
    expect(
      isFaithfulDownscale({
        sourceWidth: 1800,
        sourceHeight: 301,
        outWidth: 1600,
        outHeight: 268,
      }),
    ).toBe(true);
  });

  it("still rejects a crop on the short side", () => {
    // The widened tolerance must not let a real crop through.
    expect(
      isFaithfulDownscale({
        sourceWidth: 1800,
        sourceHeight: 301,
        outWidth: 1600,
        outHeight: 200,
      }),
    ).toBe(false);
  });
});

describe("deriving the published rendition", () => {
  it("refuses a scan whose EXIF orientation is not the identity", async () => {
    // A JPEG whose EXIF says "rotate 90 degrees when displaying" has its
    // pixels stored sideways. Decoding it and applying the rotation
    // changes the raster -- a modification that neither "resize" nor
    // "format-conversion" declares, and that the owner's ruling does
    // not permit.
    //
    // The first cut of the derivation called sharp's `.rotate()`, which
    // applies the EXIF rotation. The comment above that call said the
    // code did NOT re-interpret the orientation, while the call itself
    // did exactly that: a 506x700 scan came out as 700x506.
    //
    // So a non-identity orientation is now REFUSED rather than silently
    // rotated. The operator must supply the archive's file as it is.
    const source = await makeJpegWithOrientation(506, 700, 6);
    await expect(
      deriveArchivalVariant({ source, sourceMimeType: "image/jpeg" }),
    ).rejects.toThrow(/orientation/i);
  });

  it("accepts a scan with the identity orientation", async () => {
    const source = await makeJpegWithOrientation(506, 700, 1);
    const out = await deriveArchivalVariant({
      source,
      sourceMimeType: "image/jpeg",
    });
    expect(out.width).toBe(506);
    expect(out.height).toBe(700);
    expect(out.transformations).toBe("format-conversion");
  });

  it("re-encodes a narrow scan without upscaling it", async () => {
    // The s18 case exactly: 506x700 JPEG in, 506x700 WebP out.
    const source = await makeJpeg(506, 700);
    const out = await deriveArchivalVariant({
      source,
      sourceMimeType: "image/jpeg",
    });

    expect(out.width).toBe(506);
    expect(out.height).toBe(700);
    expect(out.mimeType).toBe(PUBLISHED_MIME_TYPE);
    // The pixels did not move and the encoding changed.
    expect(out.transformations).toBe("format-conversion");
    expect(out.sourceWidth).toBe(506);
    expect(out.sourceHeight).toBe(700);
  });

  it("produces a WebP that is smaller than the JPEG source", async () => {
    const source = await makeJpeg(506, 700);
    const out = await deriveArchivalVariant({
      source,
      sourceMimeType: "image/jpeg",
    });
    expect(out.buffer.length).toBeLessThan(source.length);
    // And it really is a WebP. A RIFF container: "RIFF" at 0, "WEBP" at 8.
    expect(out.buffer.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(out.buffer.subarray(8, 12).toString("ascii")).toBe("WEBP");
  });

  it("downscales a wide source and says so", async () => {
    const source = await makeJpeg(2400, 1600);
    const out = await deriveArchivalVariant({
      source,
      sourceMimeType: "image/jpeg",
    });

    expect(out.width).toBe(1600);
    expect(out.height).toBe(Math.round((1600 * 1600) / 2400));
    expect(out.transformations).toBe("resize-and-format-conversion");
  });

  it("keeps the whole frame: the aspect ratio survives", async () => {
    const source = await makeJpeg(1200, 900);
    const out = await deriveArchivalVariant({
      source,
      sourceMimeType: "image/jpeg",
    });
    const sourceRatio = 1200 / 900;
    const outRatio = out.width / out.height;
    expect(Math.abs(sourceRatio - outRatio)).toBeLessThan(0.01);
  });

  it("refuses a file that is not an image", async () => {
    await expect(
      deriveArchivalVariant({
        source: Buffer.from("this is not an image"),
        sourceMimeType: "image/jpeg",
      }),
    ).rejects.toBeInstanceOf(ArchivalDerivationError);
  });
});
