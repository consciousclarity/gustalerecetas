/**
 * Is this media item an ARCHIVAL SCAN?
 *
 * The four rights fields are the provenance of a scan (migration 0070). A
 * cover photograph has none of them. The test is INCLUSIVE on purpose: a row
 * with only SOME of the fields populated is still a scan that came out of an
 * archive, and treating it as an ordinary photo is how an incomplete row
 * escapes the protections that archival material needs.
 *
 * This mirrors `isArchivalScan` in the API (apps/api/src/lib/archival-scan.ts).
 * Both sides fail closed, and they must agree: the API decides what may be
 * attached, and the web decides what may be shown as a cover.
 */

/** The provenance fields that mark a row as an archival scan. */
const ARCHIVAL_FIELDS = [
  "rightsStatement",
  "sourceUrl",
  "holdingInstitution",
  "rightsCredit",
  // The two DECLARATION fields count too.
  //
  // A row that records only "format-conversion" and "CC BY-SA 3.0" --
  // no statement, no source, no institution -- is still a scan. It came
  // out of an archive, and it must not be served as a cropped cover.
  //
  // The API's `isArchivalScan` and the database trigger on
  // media_attachments use the same six-field definition. If the web used
  // four, a declaration-only row would be "not a scan" here and "a scan"
  // there -- and the hero would crop it.
  "rightsTransformations",
  "rightsShareAlike",
] as const;

export interface MaybeArchivalMedia {
  rightsStatement?: string | null;
  sourceUrl?: string | null;
  holdingInstitution?: string | null;
  rightsCredit?: string | null;
  rightsTransformations?: string | null;
  rightsShareAlike?: string | null;
}

export function isArchivalMedia(m: MaybeArchivalMedia): boolean {
  return ARCHIVAL_FIELDS.some((field) => {
    const value = m[field];
    return typeof value === "string" && value.trim().length > 0;
  });
}
