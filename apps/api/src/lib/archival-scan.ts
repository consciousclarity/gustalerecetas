/**
 * What counts as an ARCHIVAL SCAN, and what may legally be done to one.
 *
 * The owner ruled on 2026-11-24 that a CC BY-SA archival scan may be shown
 * with a RESIZE and a FORMAT CONVERSION, and that cropping, retouching and
 * overlays are refused. A scan that is shown must therefore be published as
 * a derivative of the authoritative source, carrying its credit line and its
 * share-alike obligation.
 *
 * This module holds the two decisions that follow from that ruling:
 *
 *   1. `isArchivalScan()` -- does this media row carry archival provenance?
 *      It decides whether the private master gets special handling and
 *      whether a row may be attached to a dish at all.
 *
 *   2. `deriveArchivalVariant()` -- what may be produced from a scan, and
 *      what the resulting `transformations` declaration must say.
 *
 * Both are deliberately separate from the HTTP layer so that the Atlas
 * writer's checker, the API and the operator script all agree on what a scan
 * is and what may be done to it.
 */

// ─── What counts as an archival scan ──────────────────────────────────────

/**
 * The four rights facts that make a media row an archival scan.
 *
 * A scan is identified by its PROVENANCE, not by a flag on the row: it has a
 * licence, the item page it came from, the institution that holds it and the
 * credit line for it. A cover photograph has none of these -- a cover is
 * ours, not an archive's.
 *
 * A database CHECK constraint cannot express this: it would have to decide
 * which licences are archival, and the allowlist (Public Domain Mark 1.0,
 * CC0 1.0, CC BY, CC BY-SA) and the banlist (NC, ND) are enforced by the
 * Atlas writer's `check_atlas.py`, which can tell a scan from a cover. A
 * CHECK would also refuse the many covers licensed CC BY-SA.
 */
export interface ArchivalProvenance {
  rightsStatement: string | null;
  sourceUrl: string | null;
  holdingInstitution: string | null;
  rightsCredit: string | null;
  /** The declared transformation. Null for a cover photograph. */
  rightsTransformations?: string | null;
  /** The share-alike obligation. Null for a cover photograph. */
  rightsShareAlike?: string | null;
}

/**
 * Is this media row an archival scan?
 *
 * A row is a scan when it carries ANY archival provenance.
 *
 * This is deliberately not "all four facts present". The first cut of this
 * function required all four, on the reasoning that a partially-filled row
 * is a mistake. But the database permits a partial row (only the API
 * validates completeness), and a partial row that reads as "not a scan"
 * ESCAPES the protections: an unpublished scan missing only its credit
 * line would be presigned anonymously -- handing out the archive's master
 * -- and could be attached as the cover.
 *
 * The failure mode of being too strict is that a broken row is treated
 * like a cover. The failure mode of being too loose is that an archival
 * master leaks. The second is far worse, so ANY provenance marks the row
 * as protected, and the completeness of the provenance is checked
 * SEPARATELY (see `missingProvenanceFacts`).
 *
 * Whitespace-only values do not count as provenance: a column holding
 * "   " is not a licence.
 */
export function isArchivalScan(row: ArchivalProvenance): boolean {
  return (
    hasText(row.rightsStatement) ||
    hasText(row.sourceUrl) ||
    hasText(row.holdingInstitution) ||
    hasText(row.rightsCredit) ||
    // The two DECLARATION fields count too.
    //
    // A row that records only "format-conversion" and "CC BY-SA 3.0" --
    // no statement, no source, no institution -- is still a scan. It came
    // out of an archive, and its master must not be served anonymously
    // and it must not become a cropped cover.
    //
    // The trigger on media_attachments and the dish-list cover queries
    // already use the six-field definition. If the classifier used four,
    // a declaration-only row would be "not a scan" here and "a scan"
    // there -- and the cover would pick it up.
    hasText(row.rightsTransformations) ||
    hasText(row.rightsShareAlike)
  );
}

/** Is this string a real, non-blank value? */
export function hasText(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * The four facts an archival scan must carry, as a field->value map, for a
 * caller that wants to report which one is missing.
 *
 * A whitespace-only value counts as MISSING: it is not a licence, and
 * publishing it would put an empty-looking credit line on the page.
 */
export function missingProvenanceFacts(
  row: ArchivalProvenance,
): string[] {
  const missing: string[] = [];
  if (!hasText(row.rightsStatement)) missing.push("rightsStatement");
  if (!hasText(row.sourceUrl)) missing.push("sourceUrl");
  if (!hasText(row.holdingInstitution)) missing.push("holdingInstitution");
  if (!hasText(row.rightsCredit)) missing.push("rightsCredit");
  return missing;
}

/**
 * The PUBLIC rendition of a media row, if it has one.
 *
 * A rendition is a published derivative in the public bucket: the
 * downscaled WebP that the gallery serves and that carries the credit
 * line. The `variants` map is `{ width: storageKey }`.
 *
 * This returns the LARGEST such rendition, or null when there is none.
 *
 * "There is one" is stricter than "the map is not empty". A variant key
 * must:
 *
 *   - name a width that is a positive number (a key of "abc" is not a
 *     rendition width, and the URL builder ignores it);
 *   - be a public key, not a key in the private `unattached/` space;
 *   - actually EXIST as an object in the public bucket.
 *
 * The existence check is what stops a scan attaching with a rendition
 * reference that points at nothing -- a row whose variants were set by
 * hand, or whose object was deleted, would otherwise pass.
 */
export async function findPublishedRendition(
  row: { variants: Record<string, string> | null | undefined },
  options: {
    /** Verify the object exists in the public bucket. */
    verifyExists?: (key: string) => Promise<boolean>;
  } = {},
): Promise<{ width: number; key: string } | null> {
  // The candidate list is built in ONE place, so this function, the
  // synchronous check and the URL mappers cannot disagree about which
  // entries count.
  const candidates = publishedRenditionCandidates(row);
  if (candidates.length === 0) return null;

  // Largest first, so the first one that verifies is the one we publish.
  if (!options.verifyExists) {
    return candidates[0]!;
  }

  for (const candidate of candidates) {
    if (await options.verifyExists(candidate.key)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Does this media row have a PUBLISHED RENDITION?
 *
 * Synchronous, existence-checking variant. Prefer `findPublishedRendition`
 * where an async check is possible -- this one can only tell that the
 * variants map names a plausible public rendition.
 */
export function hasPublishedRendition(row: {
  variants: Record<string, string> | null | undefined;
}): boolean {
  return publishedRenditionCandidates(row).length > 0;
}

/**
 * Does this media row have a PUBLISHED RENDITION THAT ACTUALLY EXISTS?
 *
 * This is the check the attach route uses, and it is stronger than
 * `hasPublishedRendition`:
 *
 *   - the object must EXIST in the public bucket (a hand-written or stale
 *     `variants` map naming a key that was never uploaded, or an object
 *     that has since been deleted, fails);
 *   - the object's real byte size must be non-zero (a zero-byte object
 *     would render as a broken image);
 *   - the media row must carry real dimensions (a rendition whose width
 *     and height are NULL has nothing to assert that it is uncropped).
 *
 * A `variants` map alone is NOT a published rendition. `{"800":
 * "missing.webp"}` satisfies every purely-syntactic check and still
 * points at nothing, which would attach a scan whose image cannot load.
 */
export async function hasVerifiedPublishedRendition(
  row: {
    variants: Record<string, string> | null | undefined;
    width: number | null | undefined;
    height: number | null | undefined;
  },
  verify: (key: string) => Promise<{ size: number } | null>,
): Promise<boolean> {
  // The row must record the real dimensions of the image. Without them
  // there is nothing to compare the rendition against, and the "never
  // cropped" claim cannot be supported.
  if (
    !Number.isFinite(row.width) ||
    !Number.isFinite(row.height) ||
    (row.width as number) <= 0 ||
    (row.height as number) <= 0
  ) {
    return false;
  }

  const candidates = publishedRenditionCandidates(row);
  for (const candidate of candidates) {
    const stat = await verify(candidate.key);
    if (stat && stat.size > 0) return true;
  }
  return false;
}

/**
 * Does EVERY rendition the row names actually exist?
 *
 * This is STRICTER than `hasVerifiedPublishedRendition`, and it is the check
 * the attach route uses.
 *
 * The readers -- `pickPublicUrl`, `mapVariantsToUrls`, the lightbox's
 * `pickLargest` -- pick the LARGEST key in the `variants` map and serve it.
 * They cannot check whether that key exists, because they are synchronous
 * and a stat would be a round trip. So the map itself must be trustworthy:
 * if it names a key that was never uploaded, the readers will happily
 * serve a 404.
 *
 * `{"800": "real.webp", "1600": "never-uploaded.webp"}` would attach under
 * the looser rule and then break in the lightbox, which asks for the
 * largest one. Every candidate must therefore exist.
 */
export async function allRenditionsExist(
  row: {
    variants: Record<string, string> | null | undefined;
    width: number | null | undefined;
    height: number | null | undefined;
  },
  verify: (
    key: string,
  ) => Promise<{ size: number; width?: number | null } | null>,
): Promise<boolean> {
  if (
    !Number.isFinite(row.width) ||
    !Number.isFinite(row.height) ||
    (row.width as number) <= 0 ||
    (row.height as number) <= 0
  ) {
    return false;
  }
  const candidates = publishedRenditionCandidates(row);
  if (candidates.length === 0) return false;
  for (const candidate of candidates) {
    const stat = await verify(candidate.key);
    if (!stat || stat.size <= 0) return false;
    // The rendition's ACTUAL width must match the width it is filed
    // under.
    //
    // Without this, a row whose variant map names an unrelated image
    // ("1600" -> some other picture) passes: the bytes exist, so the
    // check is satisfied, and the gallery then shows that other
    // picture under a declaration that was made about this one. The
    // declaration would be a lie about what the reader is looking at.
    //
    // A rendition is also never WIDER than the source it came from --
    // that would be an upscale, which the licence does not permit.
    if (stat.width === undefined || stat.width === null) {
      // The verifier could not measure it. That is not a pass.
      return false;
    }
    if (stat.width !== candidate.width) return false;
    if (stat.width > (row.width as number)) return false;
  }
  return true;
}

/**
 * The public renditions a row names, largest first.
 *
 * Shared by the synchronous and the verified check so the two can never
 * disagree about which entries count.
 */
export function publishedRenditionCandidates(row: {
  variants: Record<string, string> | null | undefined;
}): { width: number; key: string }[] {
  if (!row.variants || typeof row.variants !== "object") return [];
  const candidates: { width: number; key: string }[] = [];
  for (const [rawWidth, key] of Object.entries(row.variants)) {
    if (typeof key !== "string" || key.length === 0) continue;
    // The width label must be a CANONICAL positive integer.
    //
    // `Number("1.5")` is 1.5 and `Number("0x320")` is 800, so a label
    // like either would have passed a finiteness check and then been
    // emitted as a width. The public URL and the "a rendition is never
    // larger than the source" check both compare against the SOURCE
    // width, so a fractional or hex label is a number that does not mean
    // what the map says it means.
    //
    // The test is on the STRING, not the parsed number: only a run of
    // digits parses back to itself. "800" is a width; "1.5", "0x320",
    // " 800", "800.0", "0800" and "8e2" are not.
    if (!CANONICAL_WIDTH.test(rawWidth)) continue;
    const width = Number(rawWidth);
    // A width beyond the safe integer range cannot be compared reliably.
    if (!Number.isSafeInteger(width)) continue;
    // The key must be a canonical object key: relative, no dot segments,
    // no empty segments, and not in the private space.
    if (!isCanonicalPublicObjectKey(key)) continue;
    candidates.push({ width, key });
  }
  candidates.sort((a, b) => b.width - a.width);
  return candidates;
}

/**
 * A width label is canonical only if it is a run of digits with no sign,
 * no leading zero and no fractional part.
 */
const CANONICAL_WIDTH = /^[1-9][0-9]*$/;

/**
 * Is this a canonical PUBLIC object key?
 *
 * A key names an object in the public bucket. Three things must hold:
 *
 *   1. It is relative. A leading "/" would be stripped by the URL
 *      builder, so "/unattached/x" would become "unattached/x" and be
 *      emitted as "/media/unattached/x" -- a private key wearing a
 *      public-looking path.
 *   2. It has no "." or ".." segment. A browser normalises those out of
 *      a path, so "/media/a/../unattached/x" and "/media/unattached/x"
 *      are the same request to the server while looking different in
 *      the HTML.
 *   3. It is not in the private space. "unattached/" is where a master
 *      lives until it is attached. ("archival/" is NOT private -- the
 *      ingest CLI writes the PUBLIC rendition there too; the bucket is
 *      what separates the master from the rendition, not the prefix.)
 */
export function isCanonicalPublicObjectKey(key: string): boolean {
  if (key.length === 0) return false;
  if (key.startsWith("/")) return false;
  if (key.includes("\\")) return false;
  const segments = key.split("/");
  for (const segment of segments) {
    if (segment.length === 0) return false;
    if (segment === "." || segment === "..") return false;
  }
  const first = segments[0]!;
  // "unattached/" is the PRIVATE space -- a master that has not been
  // attached yet. A public rendition is never there.
  //
  // "archival/" is NOT private: the ingest CLI writes the public
  // rendition to the PUBLIC bucket under "archival/<id>-<name>.webp",
  // and the master to the PRIVATE bucket under "archival/<id>-<name>.jpg".
  // The bucket is what separates them, not the prefix.
  if (first === "unattached") return false;
  return true;
}

// ─── The transformations vocabulary ───────────────────────────────────────

/**
 * The transformations that may be applied to an archival scan.
 *
 * These are the two operations the owner's ruling permits, and their
 * combination. The vocabulary names each permitted outcome so that the
 * declaration stored against the image is always TRUE of the bytes:
 *
 *   none                          nothing was done to the source
 *   resize                        the pixels were scaled, the encoding is unchanged
 *   format-conversion             the encoding changed, the dimensions are unchanged
 *   resize-and-format-conversion  both
 *
 * `format-conversion` exists because a re-encode at the same dimensions is
 * neither `none` (the bytes changed) nor `resize` (the pixels did not move).
 * Without it, a same-size WebP would have to be declared as one of the two,
 * and both would be false.
 *
 * This vocabulary is shared with the Atlas record checker
 * (`check_atlas.py`) and with `atlas-record.schema.json`. If you change it
 * here, change it there.
 */
export const ALLOWED_TRANSFORMATIONS = [
  "none",
  "resize",
  "format-conversion",
  "resize-and-format-conversion",
] as const;

export type Transformation = (typeof ALLOWED_TRANSFORMATIONS)[number];

/**
 * Is this recorded transformation one of the allowed ones?
 *
 * The stored value must come from the shared vocabulary. A row that says
 * "crop" or "retouched" or "resized-and-cropped" is recording a
 * transformation the policy forbids, and a row that says something
 * unrecognised is recording nothing at all.
 *
 * A NULL value is NOT allowed here. A scan that has never been derived
 * has no transformation to declare; "none" means "the bytes were
 * republished unchanged", which is a positive claim and must be made
 * deliberately.
 */
export function isAllowedArchivalTransformation(
  value: string | null | undefined,
): value is Transformation {
  if (typeof value !== "string") return false;
  return (ALLOWED_TRANSFORMATIONS as readonly string[]).includes(value);
}

/**
 * Derive the transformation declaration from what was actually done to the
 * bytes.
 *
 * The declaration is a FACT about the derivative, so it is computed from the
 * derivative rather than supplied by the operator. An operator who declares
 * "resize" for a same-size re-encode is stating something false, and the
 * whole point of the column is that it can be audited.
 *
 * @param sourceWidth  the width of the authoritative source
 * @param sourceHeight the height of the authoritative source
 * @param outWidth     the width of the published rendition
 * @param outHeight    the height of the published rendition
 * @param outMimeType  the media type of the published rendition
 * @param sourceMimeType the media type of the authoritative source
 */
export function deriveTransformation(input: {
  sourceWidth: number;
  sourceHeight: number;
  outWidth: number;
  outHeight: number;
  outMimeType: string;
  sourceMimeType: string;
  /**
   * Are the published bytes BYTE-IDENTICAL to the source?
   *
   * `none` means "nothing was done to the source". A re-encode at the same
   * dimensions and the same media type DID change the bytes -- the metadata
   * is gone and the compression artefacts are different -- so declaring
   * `none` for it would be a false statement about what was published.
   *
   * The previous version inferred this from the media type alone, so a
   * JPEG-in, JPEG-out re-encode was declared `none`. The caller knows
   * whether the bytes are identical, so it says so.
   *
   * When this is not supplied it defaults to FALSE: the safe answer is the
   * one that never understates what was done.
   */
  bytesIdentical?: boolean;
}): Transformation {
  const resized =
    input.outWidth !== input.sourceWidth || input.outHeight !== input.sourceHeight;
  const converted = input.outMimeType !== input.sourceMimeType;

  if (resized && converted) return "resize-and-format-conversion";
  if (resized) return "resize";
  if (converted) return "format-conversion";
  // Same size, same media type. `none` is only truthful if the bytes are
  // literally the source file.
  return input.bytesIdentical === true ? "none" : "format-conversion";
}

// ─── The guards on what may be produced ───────────────────────────────────

/** The width of the widest rendition we will publish. */
/**
 * The longest alt text an archival scan may carry.
 *
 * An alt text is a caption for one image. The limit is the one the ingest
 * CLI enforces, and the upload route and the attach boundary enforce the
 * same one, so a scan cannot be published with a caption the tooling
 * would have refused.
 */
export const MAX_ARCHIVAL_ALT_TEXT = 125;

export const MAX_PUBLISHED_WIDTH = 1600;

/**
 * The largest rendition we publish for a scan whose source is NARROWER than
 * this. A narrow archival scan (a 506px museum photograph, say) must not be
 * upscaled: an upscale invents pixels that were never in the scan, and the
 * owner's ruling allows resizing but says nothing about synthesising
 * detail. The published rendition is therefore the source's own width.
 */
export const NARROW_SOURCE_THRESHOLD = 800;

/**
 * Choose the width of the rendition to publish.
 *
 * @param sourceWidth the width of the authoritative source
 */
export function publishedWidthFor(sourceWidth: number): number {
  if (sourceWidth <= 0) {
    throw new Error("source width must be positive");
  }
  if (sourceWidth < NARROW_SOURCE_THRESHOLD) {
    // Narrow source: publish at the source's own width. Never upscale.
    return sourceWidth;
  }
  return Math.min(sourceWidth, MAX_PUBLISHED_WIDTH);
}

/**
 * Is this rendition a faithful downscale of the source?
 *
 * A rendition of an archival scan must be the WHOLE source, scaled down. It
 * must not be cropped, and it must not be larger than the source. This
 * checks both, so that a mistake in the derivation code is caught before an
 * unlawful derivative is published.
 */
export function isFaithfulDownscale(input: {
  sourceWidth: number;
  sourceHeight: number;
  outWidth: number;
  outHeight: number;
}): boolean {
  if (input.outWidth > input.sourceWidth) return false;
  if (input.outHeight > input.sourceHeight) return false;
  if (input.outWidth <= 0 || input.outHeight <= 0) return false;

  // The aspect ratio must be preserved, to within the rounding a resizer is
  // allowed to introduce.
  //
  // The check is made on the HEIGHT, against the height the source implies
  // for this output width -- NOT as a ratio difference. A ratio difference
  // is a misleading unit: the rounding error lands on the shorter side, so
  // a 1800x301 source scaled to 1600 wide becomes 1600x268, and the ratio
  // check with a tolerance of `2 / max(w, h)` = 2/1600 rejects a height
  // that is off by less than half a pixel of the SHORTER side.
  //
  // Comparing the height directly lets the tolerance be expressed in the
  // unit the error is actually in: pixels.
  const scale = input.outWidth / input.sourceWidth;
  const expectedHeight = input.sourceHeight * scale;
  // One pixel of rounding either way is the most a resizer may introduce.
  return Math.abs(input.outHeight - expectedHeight) <= 1;
}
