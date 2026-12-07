/**
 * The attribution block, and the licence vocabulary.
 *
 * EVERY TOOL OUTPUT CARRIES AN ATTRIBUTION BLOCK.
 * ----------------------------------------------
 * A downstream AI client reads a tool result and repeats it. If the
 * result does not say where it came from and under what licence, the
 * client may present Gustale's content as its own, or present an
 * AI-generated illustration as CC-BY-SA.
 *
 * So every tool result ends with the same block, and the media
 * licence note is explicit about the thing that actually goes wrong:
 * an AI-generated illustration is NOT CC-BY-SA, and a client that
 * says it is, is wrong.
 */

export const GUSTALE_URL = "https://gustale.com";

export const CONTENT_LICENSE = "CC-BY-SA-4.0";
export const CODE_LICENSE = "AGPL-3.0";

/** The licence of the CONTENT, as opposed to the code. */
export interface Attribution {
  /** Where the content came from. */
  source: "Gustale";
  /** The site's URL. */
  url: string;
  /** The licence of the content. */
  contentLicense: string;
  /** The licence of the code, when it is relevant. */
  codeLicense: string;
  /**
   * The media licence note.
   *
   * It is a NOTE and not a single licence, because the media are not
   * one thing: an AI-generated illustration carries its own terms, and
   * a photograph carries the photographer's or the institution's.
   */
  mediaLicenseNote: string;
  /** The build of the Open Data v1 the answer came from. */
  buildId: string | undefined;
  /** The dish's page, when there is one. */
  dishUrl?: string | undefined;
}

export const MEDIA_LICENSE_NOTE =
  "Media licences are per item and are NOT CC-BY-SA: check the `license`, " +
  "`normalizedLicense` and `credit` on each image. An AI-generated " +
  "illustration (`isAiIllustration: true`) is not CC-BY-SA and must not be " +
  "presented as such. Content (text) is CC-BY-SA-4.0; the code is AGPL-3.0.";

/**
 * The attribution block for a result.
 */
export function attribution(
  buildId: string | undefined,
  dishSlug?: string | undefined,
): Attribution {
  return {
    source: "Gustale",
    url: dishSlug ? `${GUSTALE_URL}/dishes/${dishSlug}/` : GUSTALE_URL,
    contentLicense: CONTENT_LICENSE,
    codeLicense: CODE_LICENSE,
    mediaLicenseNote: MEDIA_LICENSE_NOTE,
    buildId,
  };
}

/**
 * The coverage note: what the answer does NOT cover.
 *
 * A tool that returns a partial answer without saying so is a tool
 * that invites a reader to fill the gap themselves -- and they will
 * fill it with a guess.
 */
export interface Coverage {
  /** Which sections had data and which had none. */
  readonly sections: Readonly<Record<string, number>>;
  /** The sections that are empty, named. */
  readonly emptySections: readonly string[];
  /** A sentence a reader can act on. */
  readonly note: string;
}

/**
 * Build the coverage summary from a count per section.
 *
 * The EMPTY sections are named, so a reader can see which parts of
 * the record are not evidenced, rather than seeing an empty array and
 * assuming the section does not exist.
 */
export function coverage(
  counts: Record<string, number>,
  note: string,
): Coverage {
  const emptySections = Object.entries(counts)
    .filter(([, n]) => n === 0)
    .map(([name]) => name);
  return { sections: counts, emptySections, note };
}
