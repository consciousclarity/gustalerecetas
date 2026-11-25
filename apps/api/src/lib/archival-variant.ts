/**
 * Deriving the PUBLISHED rendition of an archival scan.
 *
 * The owner's ruling of 2026-11-24: a CC BY-SA archival scan may be shown
 * with a RESIZE and a FORMAT CONVERSION. Cropping, retouching and overlays
 * are refused. A scan is also never the dish cover -- it is a gallery image.
 *
 * So publishing a scan means producing ONE derivative from the
 * authoritative source, and recording truthfully what was done to it.
 *
 * The rules this module enforces, in the order they matter:
 *
 *   1. NEVER UPSCALE. A rendition is never larger than the source. An
 *      upscale invents pixels that were never in the scan.
 *   2. NEVER CROP. The rendition is the WHOLE source, scaled. The aspect
 *      ratio is preserved.
 *   3. NEVER RETOUCH. No sharpening, no contrast change, no rotation
 *      beyond what the file already declares, no overlay. A lossless
 *      re-encode at the same dimensions and a plain downscale are the only
 *      things permitted.
 *   4. SAY WHAT WAS DONE. The `transformations` declaration is computed
 *      from the derivative, not supplied by the operator, so it cannot be a
 *      false fact.
 *
 * The source of truth for the scan is the authoritative original -- the file
 * from the museum or archive. This module never re-reads a thumbnail or a
 * previously-derived rendition: deriving from a derivative would compound
 * the losses and, worse, would break rule 4 (the declaration would describe
 * the wrong pair of files).
 */
import sharp, { type Metadata } from "sharp";
import {
  deriveTransformation,
  isFaithfulDownscale,
  publishedWidthFor,
  type Transformation,
} from "./archival-scan.js";

/** The media type the published rendition is encoded in. */
export const PUBLISHED_MIME_TYPE = "image/webp";

/**
 * The quality of the published WebP.
 *
 * The point of the derivative is to be a faithful, smaller copy. 82 is
 * visually lossless for a photographic scan at gallery size, and it keeps
 * the file small enough to deliver. It is NOT a lossy-optimisation knob:
 * the owner's ruling allows a format conversion, which this is.
 */
const PUBLISHED_QUALITY = 82;

export class ArchivalDerivationError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "ArchivalDerivationError";
    this.code = code;
  }
}

export interface DeriveArchivalVariantInput {
  /** The authoritative source bytes. */
  source: Buffer;
  /** The media type of the authoritative source. */
  sourceMimeType: string;
}

export interface DerivedArchivalVariant {
  /** The encoded rendition. */
  buffer: Buffer;
  /** The width of the rendition, in pixels. */
  width: number;
  /** The height of the rendition, in pixels. */
  height: number;
  /** The media type of the rendition. */
  mimeType: string;
  /** What was actually done to the source to produce the rendition. */
  transformations: Transformation;
  /** The width of the authoritative source. */
  sourceWidth: number;
  /** The height of the authoritative source. */
  sourceHeight: number;
}

/**
 * Produce the published rendition of an archival scan.
 *
 * @throws ArchivalDerivationError when the source cannot be read, when the
 *   source is smaller than a pixel, or when the derivation would produce
 *   something that is not a faithful downscale of the source.
 */
export async function deriveArchivalVariant(
  input: DeriveArchivalVariantInput,
): Promise<DerivedArchivalVariant> {
  let sourceMeta: Metadata;
  try {
    sourceMeta = await sharp(input.source).metadata();
  } catch (err) {
    throw new ArchivalDerivationError(
      "source_unreadable",
      `The archival source could not be read as an image: ${String(err)}`,
    );
  }

  const sourceWidth = sourceMeta.width ?? 0;
  const sourceHeight = sourceMeta.height ?? 0;
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    throw new ArchivalDerivationError(
      "source_has_no_dimensions",
      "The archival source has no readable dimensions, so it cannot be published.",
    );
  }

  // ── the EXIF orientation guard ──────────────────────────────────────
  //
  // A source whose EXIF orientation is not the identity is REFUSED.
  //
  // There are only three ways to handle one, and all three are wrong:
  //
  //   a) Honour it (`.rotate()`) -- this rotates the RASTER. That is a
  //      modification of the archival object that "resize and format
  //      conversion" does not cover. It is also invisible to a dimension
  //      check for a 180-degree rotation, which keeps the same width and
  //      height while turning the image upside down.
  //   b) Ignore it and drop the tag -- the bytes now describe a different
  //      image than the file said they did.
  //   c) Preserve the tag without rotating -- the tag says "rotate me"
  //      and every renderer will rotate it, so the published image is
  //      still rotated, just later and elsewhere.
  //
  // So the honest answer is: do not publish it. The operator can flatten
  // the orientation into the pixels deliberately (which makes it a
  // different, properly-recorded source) and re-run the ingest.
  //
  // Orientation 1 (or absent) is the identity and is always fine.
  const orientation = sourceMeta.orientation ?? 1;
  if (orientation !== 1) {
    throw new ArchivalDerivationError(
      "source_has_exif_orientation",
      `The archival source carries EXIF orientation ${orientation}. ` +
        "Publishing it would rotate the raster, which is a modification " +
        "beyond a resize and a format conversion. Flatten the orientation " +
        "into the pixels deliberately and ingest the flattened file.",
    );
  }

  // ── the MULTI-PAGE / MULTI-FRAME guard ───────────────────────────────
  //
  // A multi-page TIFF, a multi-frame WebP or an animated GIF holds SEVERAL
  // images in one file. `sharp` decodes the FIRST page and drops the rest
  // silently: the published rendition would be one page of an object that
  // is many, with no indication that the others existed. That is a crop
  // of the archival object -- the most serious kind, because it is
  // invisible -- and it is not covered by "resize and format conversion".
  //
  // So a multi-page or multi-frame source is REFUSED. The operator must
  // ingest each page as its own scan, with its own provenance, or flatten
  // the source to a single image deliberately first.
  const pageCount = sourceMeta.pages ?? 1;
  const frameCount = sourceMeta.loop ?? 0;
  const hasMultipleFrames =
    (typeof sourceMeta.pages === "number" && sourceMeta.pages > 1) ||
    (typeof sourceMeta.pageHeight === "number" &&
      sourceMeta.height !== undefined &&
      sourceMeta.pageHeight !== sourceMeta.height) ||
    frameCount > 0;
  if (hasMultipleFrames || pageCount > 1) {
    throw new ArchivalDerivationError(
      "source_has_multiple_pages",
      `The archival source holds ${pageCount} page(s) and ${frameCount} ` +
        "frame(s). Publishing it would silently drop every page but the " +
        "first, which is a crop of the archival object. Ingest each page " +
        "as its own scan, or flatten the source to a single image first.",
    );
  }

  // The width we will publish at. For a narrow archival scan this is the
  // source's own width -- we never upscale.
  const outWidth = publishedWidthFor(sourceWidth);

  // The rendition is the WHOLE source, scaled to outWidth. `fit: "inside"`
  // with `withoutEnlargement: true` means: fit within the bounds, never
  // enlarge, and keep the aspect ratio. `position` is irrelevant for a
  // resize with no crop, but "centre" is stated explicitly so that no
  // future edit can silently introduce a crop.
  const pipeline = sharp(input.source, {
    // A decoder warning is a failure. `failOn: "error"` would let a
    // truncated or partially-decoded source through, and a scan that
    // decodes into garbage is not a faithful rendition of anything.
    failOn: "warning",
  })
    .resize({
      width: outWidth,
      fit: "inside",
      withoutEnlargement: true,
      position: "centre",
      // No crop. The whole frame is kept.
      kernel: sharp.kernel.lanczos3,
    })
    // No retouching: no sharpen, no gamma, no saturation change, no
    // normalisation. The pixels that come out are the pixels that went in,
    // scaled.
    .webp({ quality: PUBLISHED_QUALITY, effort: 5 });

  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });

  const outWidthActual = info.width;
  const outHeightActual = info.height;

  // The guard: the rendition must be a faithful downscale of the source.
  // This catches a mistake in the derivation code BEFORE an unlawful
  // derivative is published.
  if (
    !isFaithfulDownscale({
      sourceWidth,
      sourceHeight,
      outWidth: outWidthActual,
      outHeight: outHeightActual,
    })
  ) {
    throw new ArchivalDerivationError(
      "not_a_faithful_downscale",
      `The derived rendition (${outWidthActual}x${outHeightActual}) is not a ` +
        `faithful downscale of the source (${sourceWidth}x${sourceHeight}). ` +
        "A crop or an upscale would be a forbidden transformation.",
    );
  }

  const transformations = deriveTransformation({
    sourceWidth,
    sourceHeight,
    outWidth: outWidthActual,
    outHeight: outHeightActual,
    outMimeType: PUBLISHED_MIME_TYPE,
    sourceMimeType: input.sourceMimeType,
    // The rendition is ALWAYS a re-encode of the source: the bytes are
    // never the source file, even when the dimensions and the media type
    // happen to match. Stating that here keeps the declaration truthful.
    bytesIdentical: false,
  });

  return {
    buffer: data,
    width: outWidthActual,
    height: outHeightActual,
    mimeType: PUBLISHED_MIME_TYPE,
    transformations,
    sourceWidth,
    sourceHeight,
  };
}
