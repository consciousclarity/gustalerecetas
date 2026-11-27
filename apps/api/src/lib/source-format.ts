/**
 * Reading the ACTUAL format of a scan's bytes.
 *
 * The `transformations` declaration on an archival scan is a statement
 * about what was done to the file. The owner's ruling of 2026-11-24 allows
 * a resize and a format conversion, and refuses cropping, retouching and
 * overlays. For the declaration to be a TRUE fact it has to be computed
 * from the two files that actually exist -- the authoritative original and
 * the derivative that gets published -- and never taken from what the
 * operator said.
 *
 * This module is the first half of that: it establishes what the SOURCE
 * really is, by decoding the bytes.
 *
 * Why the extension is not enough. A JPEG saved as "scan.webp" is a JPEG.
 * The published rendition is a WebP, so a format conversion happened. If
 * the declaration had been derived from the extension, it would have seen
 * "webp in, webp out" and declared a plain "resize" -- a false statement
 * about what was published, which is the one thing the declaration column
 * exists to prevent. The extension is a NAME the file was given; the
 * decoded format is what the file IS.
 *
 * The mismatch is reported rather than silently resolved, because a renamed
 * file usually means the wrong file was downloaded from the archive.
 */
import sharp from "sharp";

/** The formats a scan's source may be in, and the media type of each. */
const MIME_BY_DECODED_FORMAT: Record<string, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  tiff: "image/tiff",
  gif: "image/gif",
  avif: "image/avif",
};

/** The media type a file EXTENSION claims. Used only to report a mismatch. */
export function mimeTypeForExtension(path: string): string | null {
  const lower = path.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".tif") || lower.endsWith(".tiff")) return "image/tiff";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".avif")) return "image/avif";
  return null;
}

/**
 * The media type of an image, read from its BYTES.
 *
 * Throws when the bytes are not a readable image, or are in a format a scan
 * may not be in. Both are refusal cases, not silent fallbacks: a scan whose
 * real format is unknown cannot have a truthful declaration computed for
 * it, and a scan whose source has been hand-re-encoded by whoever
 * downloaded it is not the archive's original.
 */
export async function detectSourceMimeType(
  path: string,
  bytes: Buffer,
): Promise<string> {
  // Sharp reports the format it actually decoded.
  let decoded: string | undefined;
  try {
    const meta = await sharp(bytes, { failOn: "none" }).metadata();
    decoded = meta.format;
  } catch (err) {
    throw new Error(
      `Could not read the image "${path}": ` +
        (err instanceof Error ? err.message : String(err)),
    );
  }

  const real = decoded ? MIME_BY_DECODED_FORMAT[decoded] : undefined;
  if (!real) {
    throw new Error(
      `Unsupported source format "${decoded ?? "unknown"}" in "${path}". ` +
        "Convert the scan to JPEG or PNG first; the archive's original should " +
        "not be re-encoded by hand.",
    );
  }

  // The extension and the bytes must agree. A mismatch means the file was
  // renamed, and the archive's original is the one with the right name --
  // but the mismatch is worth reporting rather than silently resolving,
  // because it usually means the wrong file was downloaded.
  const named = mimeTypeForExtension(path);
  if (named && named !== real) {
    console.warn(
      `WARNING: "${path}" is named as ${named} but the bytes are ${real}. ` +
        "The declaration is computed from the bytes.",
    );
  }
  return real;
}
