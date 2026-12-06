/**
 * Deriving the PUBLISHED renditions of an AI ILLUSTRATION.
 *
 * THIS IS NOT THE ARCHIVAL PIPELINE, AND IT MUST NOT BE REPLACED BY IT.
 *
 * `deriveArchivalVariant` enforces the rules of a CC BY-SA archival
 * scan: never upscale, never crop, never retouch, and declare truthfully
 * what was done. Those rules exist because the scan is an ARCHIVAL
 * OBJECT -- a faithful record of a thing that happened.
 *
 * An AI illustration is NOT an archival object. It is an EDITORIAL
 * DRAWING, and it has different requirements:
 *
 *   1. NEVER UPSCALE. A rendition is never larger than the master. This
 *      rule is SHARED with the archival pipeline, and for the same
 *      reason: an upscale invents pixels.
 *   2. NEVER BURN NUMBERS INTO THE PIXELS. The anatomy markers are HTML,
 *      positioned over the image, NOT drawn into it. A marker drawn into
 *      the pixels would be fixed to one width, would be unreadable at
 *      every other width, and would be duplicated by the HTML marker on
 *      top of it. So this module NEVER composites anything onto the
 *      image.
 *   3. NEVER CROP THE MASTER. The master's aspect ratio is the brief's
 *      aspect ratio, and the annotation coordinates are relative to the
 *      master's natural bounds. A crop would silently move every
 *      annotation. So the master is never cropped, and the derivatives
 *      are the whole master, scaled.
 *   4. THE DERIVATIVES SHARE ONE `asset_version`. The `asset_version` is
 *      the digest of the MASTER bytes, not of the derivative. An
 *      annotation confirmed against the 1024-wide derivative is
 *      confirmed against the same picture as one confirmed against the
 *      512-wide one -- they are the same image. So the digest is
 *      computed once, from the master, and every derivative records it.
 *
 * WHY THE ASPECT RATIO IS PRESERVED
 * ---------------------------------
 * The `dish_anatomy_parts.x_pct` / `y_pct` coordinates are percentages of
 * the image's natural bounds. A derivative that changed the aspect ratio
 * would move every marker. `fit: "inside"` keeps the ratio.
 */

import { createHash } from "node:crypto";
import sharp, { type Metadata } from "sharp";

/** The media type the published renditions are encoded in. */
export const ILLUSTRATION_MIME_TYPE = "image/webp";

/**
 * The quality of the published WebP.
 *
 * 82 is the same quality the archival pipeline uses, and for the same
 * reason: the derivative is a smaller copy, not an optimised version.
 */
const PUBLISHED_QUALITY = 82;

/**
 * THE WIDTHS THE DERIVATIVES ARE CUT AT.
 *
 * They are READER widths: the widths a page actually asks for. A reader
 * on a phone asks for the small one; a reader on a wide screen asks for
 * the large one.
 *
 * THE MASTER'S WIDTH IS 1024 for a 1:1 image -- MEASURED on 2026-12-06,
 * not 2048. So the ladder tops out at 1024 and the master is never
 * upscaled into a 2048 derivative.
 */
export const ILLUSTRATION_WIDTHS = [320, 640, 1024] as const;

export class IllustrationVariantError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "IllustrationVariantError";
    this.code = code;
  }
}

export interface DeriveIllustrationVariantsInput {
  /** The MASTER bytes -- the original generated image. */
  master: Buffer;
  /** The media type of the master. */
  masterMimeType: string;
}

export interface DerivedIllustrationVariant {
  /** The encoded rendition. */
  buffer: Buffer;
  /** The width of the rendition, in pixels. */
  width: number;
  /** The height of the rendition, in pixels. */
  height: number;
  /** The media type of the rendition. */
  mimeType: string;
  /**
   * The KEY this rendition is stored under, relative to the media's
   * storage prefix. It is derived from the width, so the same master
   * always produces the same keys.
   */
  storageKey: string;
}

export interface DerivedIllustrationSet {
  /** The renditions, widest last. */
  variants: DerivedIllustrationVariant[];
  /** The master's own width, in pixels. */
  masterWidth: number;
  /** The master's own height, in pixels. */
  masterHeight: number;
  /**
   * THE ASSET VERSION: the sha256 of the MASTER bytes.
   *
   * Every rendition of this master records THIS digest, so an
   * annotation's `asset_version` names the picture it was measured
   * against, whichever width it was measured on.
   */
  assetVersion: string;
  /** The largest rendition -- the one the reader route serves by default. */
  primary: DerivedIllustrationVariant;
}

/**
 * The sha256 of the master bytes.
 *
 * This is the `asset_version`. It is the DIGEST OF THE MASTER, not of
 * any derivative, so it is the same for every width.
 */
export function computeAssetVersion(master: Buffer): string {
  return createHash("sha256").update(master).digest("hex");
}

/**
 * Produce the published renditions of an illustration.
 *
 * @throws IllustrationVariantError when the master cannot be read, when it
 *   has no readable dimensions, or when a rendition would be larger than
 *   the master.
 */
export async function deriveIllustrationVariants(
  input: DeriveIllustrationVariantsInput,
): Promise<DerivedIllustrationSet> {
  let meta: Metadata;
  try {
    meta = await sharp(input.master).metadata();
  } catch (err) {
    throw new IllustrationVariantError(
      "master_unreadable",
      `The generated illustration could not be read as an image: ${String(err)}`,
    );
  }

  const masterWidth = meta.width ?? 0;
  const masterHeight = meta.height ?? 0;
  if (masterWidth <= 0 || masterHeight <= 0) {
    throw new IllustrationVariantError(
      "master_has_no_dimensions",
      "The generated illustration has no readable dimensions, so it cannot be published.",
    );
  }

  // The master is a JPEG from the provider. A multi-frame master would
  // mean the provider returned something unexpected, and sharp decodes
  // only the first frame -- so the rendition would be one frame of
  // several. Refuse it rather than publish a partial picture.
  const frames = meta.pages ?? 1;
  if (frames > 1) {
    throw new IllustrationVariantError(
      "master_has_multiple_frames",
      `The generated illustration holds ${frames} frames, so it cannot be published as one picture.`,
    );
  }

  const assetVersion = computeAssetVersion(input.master);

  // Only the widths that are NOT LARGER than the master are cut. A
  // rendition wider than the master would be an upscale.
  const widths = ILLUSTRATION_WIDTHS.filter((w) => w <= masterWidth);

  // The master itself is always a rendition -- at its own width -- so
  // the ladder always has a widest entry and the primary is never
  // missing.
  const targetWidths = widths.includes(masterWidth as never)
    ? widths
    : [...widths, masterWidth].sort((a, b) => a - b);

  const variants: DerivedIllustrationVariant[] = [];

  for (const width of targetWidths) {
    const pipeline = sharp(input.master, { failOn: "warning" })
      .resize({
        width,
        fit: "inside",
        withoutEnlargement: true,
        position: "centre",
        kernel: sharp.kernel.lanczos3,
      })
      // NOTHING is composited onto the pixels. The markers are HTML.
      .webp({ quality: PUBLISHED_QUALITY, effort: 5 });

    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });

    if (info.width > masterWidth) {
      throw new IllustrationVariantError(
        "variant_wider_than_master",
        `The derived rendition (${info.width}px) is wider than the master (${masterWidth}px), which would be an upscale.`,
      );
    }

    variants.push({
      buffer: data,
      width: info.width,
      height: info.height,
      mimeType: ILLUSTRATION_MIME_TYPE,
      storageKey: `illustration-${width}.webp`,
    });
  }

  const primary = variants[variants.length - 1];
  if (!primary) {
    throw new IllustrationVariantError(
      "no_variants_derived",
      "No rendition could be derived from the generated illustration.",
    );
  }

  return {
    variants,
    masterWidth,
    masterHeight,
    assetVersion,
    primary,
  };
}
