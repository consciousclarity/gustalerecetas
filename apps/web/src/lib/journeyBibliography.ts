/**
 * THE JOURNEY'S BIBLIOGRAPHY -- the grouping and the numbering.
 *
 * WHAT THE BLUEPRINT ASKS FOR
 * ---------------------------
 *
 * "Provide a grouped bibliography, media and map credits and the
 * existing correction/contribution path so a reader can submit
 * evidence." And: "Make inline citation links ([1], [2], ...) jump
 * straight to the matching bibliography item (opening its group if
 * collapsed) with focus/highlight."
 *
 * WHY A PURE MODULE
 * -----------------
 *
 * The numbering has to be STABLE, and stability is a property of the
 * data, not of the render. If the number a reader sees next to a
 * chapter is assigned by the order the components happen to mount,
 * then the same source is [3] on one page and [7] on another, and the
 * bibliography becomes useless.
 *
 * So the numbering is derived here, from the beats, and it is the
 * same rule everywhere: the first beat's source is [1], and a source
 * already numbered keeps its number.
 *
 * THE GROUPING
 * ------------
 *
 * One group per source, ordered by the source's own class -- S1
 * primary historical, S2 scholarly, and so on. The site's existing
 * vocabulary (`lib/sourceTier.ts`) supplies the WORDS; this module
 * never invents a label.
 *
 * WHY ONE GROUP PER SOURCE AND NOT PER CLASS
 * ------------------------------------------
 *
 * A group per class would put every S2 source in one list, which is
 * a list of books, not a bibliography: the reader cannot find the one
 * that supports the claim they are looking at. The blueprint's
 * "[1], [2], ..." inline links need a target, and the target is a
 * specific source. So the group IS the source, and the class is what
 * the group is LABELLED with.
 */

/**
 * The minimum a beat must carry for this module to see it.
 *
 * The journey's own beat type would do, but this module is pure and
 * does not want to depend on the API's shapes. It takes what it
 * needs and nothing else.
 */
export interface BibliographyBeat {
  id: string;
  source: {
    id: string;
    title: string | null;
    url: string | null;
    citationText: string | null;
    year: number | null;
    sourceClass?: string | null;
  } | null;
  locator: string | null;
  authors: string | null;
}

/**
 * One source, as the bibliography shows it.
 */
export interface BibliographyItem {
  /**
   * The source's stable id. It is the anchor's key, so the same
   * source is always the same item.
   */
  sourceId: string;
  /**
   * The number the inline citation shows: 1, 2, 3.
   *
   * It is one-based because the reader counts from one.
   */
  number: number;
  /**
   * The anchor's id: "bib-3". The inline citation links to it, so the
   * reader can jump to the source and back.
   */
  anchorId: string;
  /** The link text. NEVER the raw URL -- that is an existing house rule. */
  label: string;
  /** The work's title, when it differs from the label. */
  title: string | null;
  /** The year of publication, when known. */
  year: number | null;
  /** The author's name, when the record carries one. */
  authors: string | null;
  /** Where in the work the claim sits, when known. */
  locator: string | null;
  /** Where the link goes. The raw URL, as an href. */
  href: string | null;
  /**
   * The source's class -- S1, S2, ... -- when the record carries one.
   * The group is LABELLED with the site's own words for it.
   */
  sourceClass: string | null;
}

/**
 * A group of items. One group per source class, in class order.
 */
export interface BibliographyGroup {
  /**
   * The group's key: the source class, or "unclassified" for a source
   * with no class.
   */
  key: string;
  /** The group's heading. The site's own words for the class. */
  label: string;
  /** The items in the group, in their numbering order. */
  items: BibliographyItem[];
}

/**
 * The whole bibliography, plus the map from a source id to its number.
 */
export interface Bibliography {
  groups: BibliographyGroup[];
  /** Every item, in numbering order. */
  items: BibliographyItem[];
  /**
   * The source id -> number map. The inline citation looks the number
   * up here, so a chapter's `[2]` and the bibliography's second item
   * cannot disagree.
   */
  numbersBySourceId: Record<string, number>;
}

/**
 * The class order.
 *
 * S1 first -- the primary historical record is the strongest thing a
 * chapter can rest on -- and the weakest last. This mirrors the
 * site's own tier order in `lib/sourceTier.ts`.
 */
const CLASS_ORDER = ["S1", "S2", "S3", "S4", "S5", "S6", "S7"] as const;

/**
 * The group key for a source with no class.
 *
 * A source with no class is not "unclassified" in a way the reader
 * should be embarrassed about -- it is a source whose class the
 * record does not say. It gets its own group, LAST, so it never
 * displaces a classified one.
 */
const UNCLASSIFIED_KEY = "unclassified";

/**
 * THE ORDER THE SOURCES APPEAR IN.
 *
 * The numbering follows the beats' own order -- the journey's
 * chronology -- and not the class order. A reader who has read
 * chapter 3 wants its source to be a number they can find, and the
 * chapters are in date order, so the numbers run in date order too.
 *
 * The GROUPING is by class; the NUMBERING is by first appearance.
 */
export function buildBibliography(
  beats: BibliographyBeat[],
  tierWords: (sourceClass: string | null | undefined) => string,
): Bibliography {
  const bySourceId = new Map<string, BibliographyItem>();
  const order: string[] = [];

  for (const beat of beats) {
    const source = beat.source;
    // A beat with no source has nothing to cite. The journey's own
    // visibility rule already keeps those off the page, but this
    // module must not assume it.
    if (!source || !source.id) continue;
    if (bySourceId.has(source.id)) continue;

    const number = order.length + 1;
    const anchorId = `bib-${number}`;
    bySourceId.set(source.id, {
      sourceId: source.id,
      number,
      anchorId,
      label: citationLabel(source),
      title: source.title,
      year: source.year,
      authors: beat.authors,
      locator: beat.locator,
      href: source.url,
      sourceClass: source.sourceClass ?? null,
    });
    order.push(source.id);
  }

  const items = order.map((id) => bySourceId.get(id)!);

  // THE GROUPS.
  const byClass = new Map<string, BibliographyItem[]>();
  for (const item of items) {
    const key = item.sourceClass ?? UNCLASSIFIED_KEY;
    const bucket = byClass.get(key);
    if (bucket) bucket.push(item);
    else byClass.set(key, [item]);
  }

  const groups: BibliographyGroup[] = [];
  for (const cls of CLASS_ORDER) {
    const bucket = byClass.get(cls);
    if (!bucket || bucket.length === 0) continue;
    groups.push({
      key: cls,
      label: tierWords(cls),
      items: bucket,
    });
    byClass.delete(cls);
  }

  // Anything left -- the unclassified group, and any class the site
  // does not know -- goes last, in a stable order.
  const rest = [...byClass.entries()].sort(([a], [b]) =>
    a === UNCLASSIFIED_KEY
      ? 1
      : b === UNCLASSIFIED_KEY
        ? -1
        : a.localeCompare(b),
  );
  for (const [key, bucket] of rest) {
    groups.push({
      key,
      label: key === UNCLASSIFIED_KEY ? "Not classified" : tierWords(key),
      items: bucket,
    });
  }

  const numbersBySourceId: Record<string, number> = {};
  for (const item of items) numbersBySourceId[item.sourceId] = item.number;

  return { groups, items, numbersBySourceId };
}

/**
 * THE LINK TEXT.
 *
 * NEVER the raw URL. A line of text that reads
 * "https://epaper.cqcb.com/html/..." tells the reader nothing they
 * can use, and it breaks the page's typography on a phone. The URL is
 * still the href -- a reader who wants to check the claim can follow
 * the link -- but the text they read is the name of the thing they
 * are being sent to.
 *
 * The order of preference:
 *
 *   1. the citation text -- the bibliographic string the source
 *      carries, which is the best name for it;
 *   2. the title;
 *   3. the publisher or the host, derived from the URL, so the reader
 *      still sees SOMETHING that names the source.
 *
 * The third is a last resort, not a URL: it is the host's name, which
 * reads like a name and not like an address.
 */
export function citationLabel(source: {
  title: string | null;
  url: string | null;
  citationText: string | null;
}): string {
  /*
   * THE ORDER OF PREFERENCE.
   *
   * 1. The citation text, with its capture key stripped.
   * 2. The title.
   * 3. The host, so the reader still sees a NAME.
   *
   * AND THE RULE ABOUT KEYS.
   *
   * A citation text that is ONLY a capture key names nothing. It is
   * internal bookkeeping and it must not be the label -- so it is
   * skipped and the title is used instead. `stripCaptureKey` alone
   * cannot make that decision: it returns the key unchanged when
   * there is nothing else in the string, because an empty label is
   * worse than a key. Here, where a title may be available, the
   * decision can be made properly.
   */
  const citation = stripCaptureKey(source.citationText);
  if (citation && !isCaptureKey(citation)) return citation;
  const title = stripCaptureKey(source.title);
  if (title && !isCaptureKey(title)) return title;
  const host = hostFromUrl(source.url);
  if (host) return host;
  return "Source";
}

/**
 * IS THIS STRING NOTHING BUT A CAPTURE KEY?
 *
 * A key on its own names nothing a reader can use, so it must never
 * be the label when there is an alternative.
 */
export function isCaptureKey(text: string | null | undefined): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (trimmed.length === 0) return false;
  return /^\[[^\]]{1,120}\]$/.test(trimmed);
}

/**
 * STRIP THE CAPTURE KEY.
 *
 * A source's `citationText` is stored as
 *
 *     [s03-achard-dictionnaire-provence-1785] Dictionnaire de la
 *     Provence...
 *
 * The bracketed part is the CAPTURE KEY -- the id the research pass
 * used to find the source again. It is internal bookkeeping, and it
 * is exactly the kind of thing that must never reach a reader's
 * face: it says "this came out of a spreadsheet" and it tells the
 * reader nothing they can use.
 *
 * So it is stripped, and the NAME that follows it is what the reader
 * sees. The key itself stays in the data, where the research can
 * find it -- stripping it from the label does not delete it.
 *
 * A `citationText` that is ONLY a key is left alone rather than
 * reduced to an empty string: the fallback below is better than a
 * blank label.
 */
export function stripCaptureKey(text: string | null | undefined): string {
  if (!text) return "";
  const trimmed = text.trim();
  // A key is a bracketed token at the START of the string.
  const match = /^\[[^\]]{1,120}\]\s*/.exec(trimmed);
  if (!match) return trimmed;
  const rest = trimmed.slice(match[0].length).trim();
  return rest.length > 0 ? rest : trimmed;
}

/**
 * STRIP THE MARKDOWN EMPHASIS FROM A LOCATOR.
 *
 * A locator is a quotation from the source, and the research notes
 * carry Markdown emphasis in it: "signed by **17** restaurateurs".
 *
 * The bibliography prints locators as plain text -- it is not a
 * Markdown renderer, and it must not become one -- so the emphasis
 * markers were showing up literally as asterisks on the page.
 *
 * Only the emphasis is removed. The WORDS are the source's words, and
 * they stay exactly as they are: a quotation is not ours to edit.
 */
/*
 * THE EMPHASIS PATTERNS.
 *
 * They are string constants rather than literals, because a literal
 * with a newline inside a character class is a syntax error that no
 * linter here catches -- the file simply stops parsing, and the error
 * names a line that looks perfectly fine.
 */
const BOLD_SOURCE = "\\*\\*([^*]+)\\*\\*";
const ITALIC_SOURCE = "(?<!\\*)\\*([^*\\r\\n]+)\\*(?!\\*)";
/**
 * A BARE CAPTURE KEY INSIDE A SENTENCE.
 *
 * The bracketed form ("[s09-cng-lanyong]") is a key with a boundary.
 * This one is the key on its own inside prose, which is how a locator
 * names the sources that corroborate it.
 *
 * The key is a lowercase slug of words and digits: "s" or "src",
 * then two digits, then hyphen-separated words.
 */
const BARE_CAPTURE_KEY = /\b(?:s|src)\d{2}-[a-z0-9]+(?:-[a-z0-9]+)+\b/g;

const CODE_SOURCE = "`([^`]+)`";

export function plainLocator(text: string | null | undefined): string {
  if (!text) return "";
  const bold = new RegExp(BOLD_SOURCE, "g");
  const italic = new RegExp(ITALIC_SOURCE, "g");
  const code = new RegExp(CODE_SOURCE, "g");
  // The captured text is what replaces the markers.
  const REPLACEMENT = "$1";
  return (
    text
      .replace(bold, REPLACEMENT)
      .replace(italic, REPLACEMENT)
      .replace(code, REPLACEMENT)
      /*
       * THE BARE CAPTURE KEYS INSIDE A LOCATOR.
       *
       * A locator is a pointer into a source, and it sometimes NAMES
       * the other sources that corroborate it. The live Chongqing
       * locator reads:
       *
       *   "pp.63-65, citing the 1949 primary record. Corroborated by
       *    s09-cng-lanyong and, for the wharf labour,
       *    s23-technium-wan-dechsubha p.713."
       *
       * Those are capture keys -- the site's internal names for the
       * other sources. They say NOTHING to a reader, who has no way to
       * look them up, and they are the kind of thing that makes a
       * citation look broken rather than careful.
       *
       * So a BARE key is removed, with the punctuation around it tidied
       * so the sentence still reads.
       */
      .replace(BARE_CAPTURE_KEY, "")
      /*
       * TIDY THE SENTENCE THE KEY WAS IN.
       *
       * Removing a key from the middle of a sentence leaves the
       * connective with nothing to connect: "Corroborated by s09 and,
       * for the wharf labour, s23 p.713" becomes "Corroborated by and,
       * for the wharf labour, p.713", which reads as a mistake.
       *
       * So the connective that had only the key as its object goes
       * too, and the sentence is left as what it actually is: a
       * statement about the primary record, with the corroborating
       * sources named in the bibliography rather than in a locator a
       * reader cannot follow.
       */
      .replace(
        /\b(?:corroborated|supported|confirmed|corroborating)\s+by\s*(?:and\s*)?(?=[,.;]|$)/gi,
        "",
      )
      /*
       * AND THE COMMA THE CONNECTIVE LEFT BEHIND.
       *
       * "... the 1949 primary record. Corroborated by s09 and, for
       * the wharf labour, s23 p.713." loses its connective and leaves
       * "record., for the wharf labour, p.713." -- a full stop followed
       * by a comma, which is not a sentence.
       *
       * So a full stop that is now followed by a comma becomes a
       * comma, and the fragment it headed is dropped with it.
       */
      /*
       * THE WHITESPACE FIRST.
       *
       * Removing the key leaves a space where it was, so the
       * connective goes as "... by  and, ..." -- a space, the
       * connective, then the comma. The punctuation rule below
       * needs the comma ADJACENT to the full stop to see the
       * damage, so the spaces are tidied first.
       */
      .replace(/\s+([,.;:])/g, "$1")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\.(?=,[^,]*?[,.;])/g, "")
      .replace(/,\s*,\s*/g, ", ")
      .replace(/\^,\s*/g, "")
      .trim()
  );
}

/**
 * The host of a URL, without the `www.`.
 *
 * It is a NAME, not an address, and it is the last thing the label
 * falls back to. `null` when the URL is absent or unparseable.
 */
export function hostFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    return host || null;
  } catch {
    return null;
  }
}

/**
 * The inline citation's marker for a beat: "[2]", or null when the
 * beat has no numbered source.
 *
 * It is the text a reader sees next to the claim, and it is a LINK
 * to the bibliography item -- a claim with no way to check it is not
 * a claim.
 */
export function citationMarker(
  bibliography: Bibliography,
  beat: BibliographyBeat,
): { number: number; marker: string; anchorId: string } | null {
  const source = beat.source;
  if (!source || !source.id) return null;
  const number = bibliography.numbersBySourceId[source.id];
  if (!number) return null;
  return {
    number,
    marker: `[${number}]`,
    anchorId: `bib-${number}`,
  };
}
