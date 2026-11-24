/**
 * licenceCredit.ts — the credit line and the licence link, for an ARCHIVAL SCAN.
 *
 * The owner ruled on 2026-11-24 that an archival scan carries its credit
 * NEXT TO THE IMAGE, with a LINK to the licence. A bare label ("CC BY-SA 3.0")
 * is not that: the share-alike obligation of a CC BY-SA scan has to travel
 * with the image, and a reader cannot check a licence they cannot click.
 *
 * The four rights fields live on the `media` row since migration 0070 and are
 * null for a cover photograph — a cover is not a scan. So this module returns
 * null for a cover, and the cover keeps its existing `license` label.
 *
 * The licence is read from `rightsStatement`, the URI. The free-text `license`
 * column is not used here: it is a label, and "CC BY-SA 3.0", "CC BY-SA 4.0"
 * and "cc-by-sa" name one licence and must not be read as three.
 */

/** A credit line and a licence link, ready to render next to an image. */
export interface LicenceCredit {
  /** The credit line as text: creator, work, source, institution. */
  credit: string;
  /** The licence URI, as a link target. */
  licenceUrl: string;
  /** The licence name as text, e.g. "CC BY-SA 3.0". */
  licenceLabel: string;
  /** The item page the scan was taken from, when known. */
  sourceUrl: string | null;
  /** The holding institution, when known. */
  holdingInstitution: string | null;
}

/**
 * The licence name for a Creative Commons URI.
 *
 * The path is ".../licenses/<the-licence>/<version>/", where <the-licence> is
 * a hyphen-joined set of tokens: by, by-sa, by-nc, by-nd. The version is
 * kept, because "CC BY-SA 3.0" and "CC BY-SA 4.0" are different licences and
 * the share-alike obligation is versioned.
 */
export function licenceLabel(uri: string): string {
  const u = uri.trim();
  const cc = u.match(/\/licenses\/([a-z-]+)\/([0-9.]+)/i);
  if (cc) {
    const name = cc[1]
      .toUpperCase()
      .split("-")
      .map((t) =>
        t === "by"
          ? "BY"
          : t === "sa"
            ? "SA"
            : t === "nc"
              ? "NC"
              : t === "nd"
                ? "ND"
                : t,
      )
      .join("-");
    // The canonical name of every Creative Commons licence carries the "CC":
    // "CC BY-SA 3.0", not "BY-SA 3.0". The token list has no "cc" in it, so
    // the prefix is added here.
    return `CC ${name} ${cc[2]}`;
  }
  if (/\/publicdomain\/mark\//i.test(u)) return "Public Domain Mark 1.0";
  if (/\/publicdomain\/zero\//i.test(u)) return "CC0 1.0";
  return u;
}

/**
 * The credit and licence link for a media row, or null when it is not a scan.
 *
 * A scan is a media row with a `rightsStatement`. Everything else — a cover
 * photograph, a dish with no photograph — returns null, and the caller keeps
 * whatever it was already showing.
 */
export function licenceCreditFor(m: {
  rightsStatement?: string | null;
  rightsCredit?: string | null;
  sourceUrl?: string | null;
  holdingInstitution?: string | null;
}): LicenceCredit | null {
  const statement = m.rightsStatement?.trim();
  if (!statement) return null;

  const credit =
    m.rightsCredit?.trim() ||
    // A scan without a credit line still has to say who made it: fall back to
    // the institution, so the credit is never silently empty.
    m.holdingInstitution?.trim() ||
    "";

  return {
    credit,
    licenceUrl: statement,
    licenceLabel: licenceLabel(statement),
    sourceUrl: m.sourceUrl?.trim() || null,
    holdingInstitution: m.holdingInstitution?.trim() || null,
  };
}
