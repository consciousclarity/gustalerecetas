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
  /** The licence URI, as a link target. Null when it is not publishable. */
  licenceUrl: string | null;
  /** The licence name as text, e.g. "CC BY-SA 3.0". */
  licenceLabel: string;
  /** The item page the scan was taken from, when known. */
  sourceUrl: string | null;
  /** The holding institution, when known. */
  holdingInstitution: string | null;
  /**
   * The transformations that were applied to the scan, as a short label.
   *
   * "resize", "format-conversion" or "resize-and-format-conversion". This
   * is the record of what was DONE to the file, and a reader of a
   * share-alike scan is entitled to see it: the whole point of the
   * declaration is that the published bytes are a faithful derivative of
   * the source. Null when the row carries no declaration.
   */
  transformationsLabel: string | null;
  /**
   * The share-alike obligation, as a short label.
   *
   * True when the row records that the derivative must be shared under
   * the same terms. Null when the row records no obligation.
   */
  shareAlike: string | null;
}

/**
 * Is this a licence URI that is safe to publish as a link?
 *
 * The API refuses to STORE a licence that is not a real Creative Commons
 * licence, so a row written through the API is safe by construction. But
 * the web renders whatever is in the row, and a row written before that
 * guard -- or by a seed script, or by hand -- could hold anything.
 *
 * So the renderer does not trust the row. A licence URI is only used as a
 * link target when it is:
 *
 *   - https (never http, never a scheme-relative "//host", never
 *     "javascript:", never "data:");
 *   - on the creativecommons.org host or www.creativecommons.org;
 *   - one of the licence paths Creative Commons actually publishes.
 *
 * Anything else renders as TEXT with no link, so a reader is never sent to
 * an unknown host and never handed a javascript: URL.
 */
export function isPublishableLicenceUri(uri: string): boolean {
  const u = uri.trim();
  if (!u) return false;

  let parsed: URL;
  try {
    parsed = new URL(u);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (!CC_HOSTS.has(parsed.hostname.toLowerCase())) return false;
  // The host AND the port. A Creative Commons hostname on an arbitrary
  // port is not Creative Commons.
  if (parsed.port !== "") return false;

  const path = parsed.pathname.toLowerCase();

  // ".../licenses/by-sa/3.0/" and ".../licenses/by-sa/3.0/deed.en".
  //
  // The DEED form is the licence's human-readable page. Creative Commons
  // publishes it in a fixed set of languages, and it is what an operator
  // copies when they take the licence link from a Commons file page -- so
  // refusing it would refuse the NORMAL case.
  //
  // The language list is closed, not "any alphabetic suffix": an open rule
  // would accept "/licenses/by-sa/3.0/deed.evil", which is not a deed
  // Creative Commons published.
  //
  // Note there is NO bare language form ("/licenses/by-sa/3.0/de/"). The
  // API's parser does not accept it either, and a URI that one side
  // accepts and the other refuses is a URI that fails at publish time.
  const licence = path.match(
    /^\/licenses\/([a-z-]+)\/([0-9.]+)(?:\/deed\.([a-z-]+))?\/?$/,
  );
  if (licence) {
    const deedLanguage = licence[3];
    if (deedLanguage !== undefined && !CC_DEED_LANGUAGES.has(deedLanguage)) {
      return false;
    }
    return (
      (licence[1] === "by" || licence[1] === "by-sa") &&
      PUBLISHED_VERSIONS.has(`${licence[1]}-${licence[2]}`)
    );
  }
  // ".../publicdomain/mark/1.0/" and ".../publicdomain/zero/1.0/"
  const pd = path.match(
    /^\/publicdomain\/(mark|zero)\/([0-9.]+)(?:\/deed\.([a-z-]+))?\/?$/,
  );
  if (pd) {
    if (pd[3] !== undefined && !CC_DEED_LANGUAGES.has(pd[3])) {
      return false;
    }
    return pd[2] === "1.0";
  }
  return false;
}

/**
 * The language codes Creative Commons publishes deeds in.
 *
 * Mirrors `CC_DEED_LANGUAGES` in apps/api/src/lib/cc-licence.ts and the
 * `CC_DEED_LANGUAGES` set in check_atlas.py. All three parsers must agree
 * on which licence URIs are real, or a record passes its own checker and
 * is then refused -- or rendered without a link -- at publish time.
 */
const CC_DEED_LANGUAGES = new Set([
  "ar",
  "ca",
  "cs",
  "da",
  "de",
  "el",
  "en",
  "es",
  "eu",
  "fi",
  "fr",
  "he",
  "hi",
  "hr",
  "hu",
  "id",
  "it",
  "ja",
  "ko",
  "lt",
  "lv",
  "mx",
  "nl",
  "no",
  "pl",
  "pt",
  "ro",
  "ru",
  "sk",
  "sl",
  "sl",
  "sv",
  "tr",
  "uk",
  "zh",
  "zh-hans",
  "zh-hant",
]);

/** The Creative Commons hosts a licence URI may live on. */
const CC_HOSTS = new Set(["creativecommons.org", "www.creativecommons.org"]);

/**
 * The licence/version pairs Creative Commons actually publishes.
 *
 * Everything else 404s at creativecommons.org, and a licence URI is stored
 * as a rights fact and LINKED, so a URI that resolves to nothing is both a
 * broken link and a false fact.
 */
const PUBLISHED_VERSIONS = new Set([
  "by-1.0",
  "by-2.0",
  "by-2.5",
  "by-3.0",
  "by-4.0",
  "by-sa-1.0",
  "by-sa-2.0",
  "by-sa-2.5",
  "by-sa-3.0",
  "by-sa-4.0",
]);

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
  rightsTransformations?: string | null;
  rightsShareAlike?: string | null;
}): LicenceCredit | null {
  const statement = m.rightsStatement?.trim();
  if (!statement) return null;

  const institution = m.holdingInstitution?.trim() || null;
  const supplied = m.rightsCredit?.trim() || null;

  // The credit must NAME THE INSTITUTION.
  //
  // The credit line is the attribution, and an attribution that does not
  // say which archive holds the object is not an attribution. The
  // institution is a separate field from the credit line on purpose -- a
  // credit line is written by hand and may forget the institution -- so
  // the institution is appended when the credit line does not already
  // mention it.
  //
  // It is never used INSTEAD of the credit line: a credit line with no
  // institution is incomplete, and an institution with no credit line is
  // incomplete in the other direction. Both are needed.
  //
  // The institution is ALWAYS shown, in FULL, when the row has one.
  //
  // The earlier rule appended the institution only when the credit line
  // did not already mention it. That was wrong in the other direction: a
  // credit naming only "Tropenmuseum" left the visible attribution
  // reading "Photograph from the Tropenmuseum collection", with the
  // current holder -- Wereldmuseum Amsterdam -- nowhere in sight. The
  // licence requires attribution to the HOLDING INSTITUTION, and the
  // record names it.
  //
  // So the institution is always appended, and the "does the credit
  // already name it" test decides only whether a connector is needed.
  // A credit that already names the institution in full is not repeated.
  let credit: string;
  if (!supplied) {
    credit = institution ?? "";
  } else if (!institution) {
    credit = supplied;
  } else if (creditNamesInstitutionInFull(supplied, institution)) {
    credit = supplied;
  } else {
    credit = `${supplied}, ${institution}`;
  }

  return {
    credit,
    // The licence URI is only a LINK when it is a real, publishable
    // Creative Commons licence. A row holding anything else renders the
    // label as text and links nowhere, rather than handing a reader a
    // javascript: URL or sending them to an unknown host.
    licenceUrl: isPublishableLicenceUri(statement) ? statement : null,
    licenceLabel: licenceLabel(statement),
    sourceUrl: safeExternalUrl(m.sourceUrl),
    holdingInstitution: institution,
    transformationsLabel: transformationLabel(m.rightsTransformations),
    shareAlike: shareAlikeObligation(m.rightsShareAlike),
  };
}

/**
 * The transformation declaration as a short label.
 *
 * The vocabulary is closed: "none", "resize", "format-conversion",
 * "resize-and-format-conversion". Anything else is not a label this
 * renderer knows how to state, so it is not shown -- an unrecognised
 * value would be a sentence in the credit line that means nothing.
 *
 * "none" IS shown. It says the bytes were republished unchanged, which
 * is a positive claim about the derivative -- and on a BY-SA scan it is
 * the claim the licence depends on. Hiding it would leave the reader
 * unable to tell "we did not touch it" from "we did not say".
 */
function transformationLabel(value: string | null | undefined): string | null {
  const v = value?.trim().toLowerCase();
  if (!v) return null;
  if (v === "none") return "unchanged";
  if (v === "resize") return "resized";
  if (v === "format-conversion") return "format converted";
  if (v === "resize-and-format-conversion") {
    return "resized and format converted";
  }
  return null;
}

/**
 * The share-alike obligation, as the text to show.
 *
 * The column holds the OBLIGATION, in the words that have to travel with
 * the image. The ingest CLI stores the full sentence -- "This image is
 * licensed under CC BY-SA 3.0. Share alike: any adapted image must be
 * licensed under the same terms." -- because that is what a reader of
 * the page has to be told.
 *
 * A boolean is the shorthand for the same thing, and is what an earlier
 * record stored. "true" means the obligation holds, so it is stated as
 * the standard sentence. "false" means it does not, so nothing is
 * claimed.
 *
 * A row that says nothing gives null, so the credit line does not claim
 * an obligation that was never declared.
 */
function shareAlikeObligation(value: string | null | undefined): string | null {
  const v = value?.trim();
  if (!v) return null;
  const lower = v.toLowerCase();
  if (lower === "true" || lower === "yes" || lower === "1") {
    return "Any adapted image must be licensed under the same terms.";
  }
  if (lower === "false" || lower === "no" || lower === "0") return null;
  // Anything else is the obligation itself, in the words the record
  // chose. It is shown as it was written.
  return v;
}

/**
 * An external URL that is safe to put in an href.
 *
 * The source link points at the archive's own page. It must be an http(s)
 * URL: a "javascript:" or "data:" source URL would be an injection.
 */
function safeExternalUrl(url: string | null | undefined): string | null {
  const u = url?.trim();
  if (!u) return null;
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return u;
  } catch {
    return null;
  }
}

/**
 * Does this credit line already name the institution?
 *
 * The comparison is on the DISTINGUISHING words of the institution name, so
 * "Wereldmuseum Amsterdam (formerly Tropenmuseum)" is recognised in a credit
 * that says "Tropenmuseum". The institution is then not appended twice.
 *
 * THE RULE HAS TO BE EXACT, and each of these was a real bug:
 *
 *   - It matched ANY distinguishing word. "Amsterdam" is a place name, and
 *     a credit that happens to say "Amsterdam" was treated as naming
 *     "Wereldmuseum Amsterdam" -- so the holding institution was dropped
 *     from the visible attribution. A credit is an attribution: it must
 *     name the archive that holds the object.
 *
 *   - It matched a word as a SUBSTRING. "Van Gogh Museum" has the head
 *     word "van", so a credit naming "Evan" or "Savanna" suppressed the
 *     institution. Every comparison is now on whole words.
 *
 *   - It applied the place list only to the LATER words. A place-HEADED
 *     institution -- "Amsterdam Museum" -- has the significant words
 *     ["amsterdam"], and "amsterdam" was its head, so any credit naming
 *     the city suppressed it. The place list now applies to every word.
 *
 *   - It split on non-ASCII letters, so "Musée d'Orsay" became
 *     ["mus", "orsay"] and the head "mus" matched "museum". The split
 *     keeps accented letters, and the comparison folds accents.
 *
 *   - It treated an institution made only of STOP_WORDS as "already
 *     mentioned", which silently suppressed the institution entirely.
 *
 * So the rule is now: the credit must contain the institution's full
 * distinguishing phrase, OR one of its distinctive proper names -- a word
 * that is neither a place nor a generic term. A place name on its own is
 * never enough.
 */
/**
 * Does the credit name the institution IN FULL?
 *
 * "Wereldmuseum Amsterdam (formerly Tropenmuseum)" is named in full by a
 * credit that says exactly that, or that says "Wereldmuseum Amsterdam".
 * A credit that names only "Tropenmuseum" -- the museum's former name --
 * does NOT name the holding institution in full, so the full name is
 * appended.
 */
function creditNamesInstitutionInFull(
  credit: string,
  institution: string,
): boolean {
  const full = institution.trim();
  if (!full) return false;

  // The exact name, or the name without a parenthetical qualifier.
  // "Wereldmuseum Amsterdam (formerly Tropenmuseum)" is named in full by
  // "Wereldmuseum Amsterdam".
  const head = full.split("(")[0]!.trim();
  if (head.length >= 3) {
    const haystack = foldAccents(credit);
    if (containsPhrase(haystack, significantWords(head))) return true;
  }
  return containsPhrase(credit, significantWords(full));
}

/**
 * Does this credit line attribute the work to a PERSON?
 *
 * "Photograph by Jane Smith" names a photographer. It does not name the
 * archive that holds the object, and it must never be read as doing so --
 * a photographer's surname is exactly the word most likely to coincide
 * with a word in an institution's name.
 *
 * The signal is the attributive phrase: "by <Name>", "photograph by",
 * "photographer:", "author:", "artist:", "creator:". A credit of that shape
 * is about a person, whatever else it says.
 */
function creditsAPerson(credit: string): boolean {
  // The word that attributes to a PERSON is "by" (or an explicit role
  // noun). A bare "photograph" does NOT attribute to a person -- "Photograph
  // from the Tropenmuseum collection" names the ARCHIVE -- so "photograph"
  // appears only in the "photograph by" form.
  return /\b(?:by|photograph\s+by|photo\s+by|photographer|photography|author|authored\s+by|artist|creator|designed\s+by)\s*[:\-]?\s+[\p{Lu}]/u.test(
    credit,
  );
}

/**
 * Is this word a NAME -- something that identifies the institution on its
 * own -- rather than a word that happens to coincide?
 *
 * Two conditions, both required:
 *
 *   - it is CAPITALISED in the institution's own name. "Tropenmuseum" and
 *     "Smith" are capitalised; "maritime" in "Smith Maritime Museum" is
 *     capitalised too, so this alone is not enough.
 *   - it is not a COMMON WORD. "Maritime" is an ordinary adjective; a
 *     person called "Maritime" is not a person. The list of common words
 *     is checked against a general English vocabulary, so a genuinely
 *     unusual surname is not in it.
 */
function isDistinctiveName(word: string, institution: string): boolean {
  if (COMMON_WORDS.has(word)) return false;

  // The word must be capitalised in the institution's own name. The
  // comparison is on the FOLDED word, so an accented capital still
  // matches.
  const original = institution
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 0);
  const capitalised = original.some(
    (w) => foldAccents(w) === word && isCapitalised(w),
  );
  return capitalised;
}

/** Does this word start with an upper-case letter? */
function isCapitalised(word: string): boolean {
  const first = [...word][0];
  return (
    first !== undefined &&
    first === first.toUpperCase() &&
    first !== first.toLowerCase()
  );
}

/**
 * Common English words that must not count as an institution's name on
 * their own.
 *
 * This is the "maritime" case: an ordinary adjective that appears in a
 * museum's name ("Smith Maritime Museum", "Museum of Modern Art") and
 * that a credit line might use for any other reason.
 *
 * The list covers the ordinary descriptive words that appear in museum and
 * archive names. It is a short, closed list on purpose: a word that is
 * NOT in it is treated as a name, so the failure mode is a redundant
 * institution in the credit line rather than a missing one.
 */
const COMMON_WORDS = new Set([
  "maritime",
  "national",
  "natural",
  "royal",
  "public",
  "private",
  "central",
  "civic",
  "municipal",
  "state",
  "modern",
  "contemporary",
  "imperial",
  "colonial",
  "scientific",
  "industrial",
  "technical",
  "historical",
  "artistic",
  "city",
  "town",
  "village",
  "county",
  "regional",
  "university",
  "polytechnic",
  "academy",
  "institute",
  "foundation",
  "society",
  "association",
  "trust",
  "committee",
  "council",
  "office",
  "bureau",
  "agency",
  "archive",
  "archives",
  "library",
  "gallery",
  "collection",
  "centre",
  "center",
  "dept",
  "department",
  "ministry",
  "ministry",
]);

/**
 * The distinguishing words of an institution name.
 *
 * Accented letters are KEPT ("Musée" stays "musée") and folded to ASCII
 * for comparison, so the word can be found in a credit line written
 * either way.
 */
function significantWords(institution: string): string[] {
  return foldAccents(institution)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w) && !PLACE_LIKE.has(w));
}

/**
 * Fold accents to ASCII: "Musée" -> "musee", "Tropenmuseum" -> itself.
 *
 * The comparison is done on the folded form, so a credit written with or
 * without accents matches the same way.
 */
function foldAccents(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * The set of whole words in a text, folded and lowercased.
 *
 * A word is matched WHOLE, never as a substring: "van" must not match
 * "Evan" or "Savanna".
 */
function wordSet(text: string): Set<string> {
  return new Set(
    foldAccents(text)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 0),
  );
}

/**
 * Does the text contain the given words, in order, as whole words?
 *
 * "wereldmuseum amsterdam" is found in "the wereldmuseum amsterdam scan",
 * but not in "the wereldmuseumamsterdam scan".
 */
function containsPhrase(text: string, words: string[]): boolean {
  if (words.length === 0) return false;
  const haystack = foldAccents(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 0);

  // The words must appear IN ORDER, but not necessarily ADJACENT.
  //
  // "Musée d'Orsay" folds to "musee d orsay" -- the apostrophe in "d'Orsay"
  // splits it into three tokens -- so an adjacent comparison for
  // ["musee", "orsay"] never matched. The connector "d" (and the other
  // short French, German and English particles that appear in museum
  // names) is skipped, so the comparison is over the SIGNIFICANT tokens
  // only.
  //
  // A gap is allowed for exactly this reason: "Musée d'Orsay" and
  // "Musée de l'Orsay" are the same institution, and the tokens between
  // two significant ones are particles, not other names.
  let matched = 0;
  for (const token of haystack) {
    if (token === words[matched]) {
      matched++;
      if (matched === words.length) return true;
    }
  }
  return false;
}

/**
 * Is this word a proper name rather than a place or a generic term?
 *
 * The list is small and deliberately conservative. A word that cannot be
 * confidently called a proper name does not count, because the cost of a
 * false positive is a missing attribution.
 */
const PLACE_LIKE = new Set([
  "amsterdam",
  "london",
  "paris",
  "berlin",
  "rotterdam",
  "utrecht",
  "haag",
  "den",
  "enschede",
  "nederland",
  "netherlands",
  "nederlands",
  "city",
  "town",
]);

function isProperName(word: string): boolean {
  return !PLACE_LIKE.has(word);
}

/**
 * Words that carry no distinguishing information about an institution, so
 * their presence in a credit line proves nothing.
 */
const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "formerly",
  "museum",
  "collection",
  "archive",
  "archives",
  "library",
  "gallery",
  "institute",
  "stichting",
]);
