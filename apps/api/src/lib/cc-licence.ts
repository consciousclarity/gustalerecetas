/**
 * The Creative Commons licence URI parser.
 *
 * ONE implementation, shared by the upload route and the attach route. The
 * two must agree: a licence that the upload route accepts must be one the
 * attach route is willing to publish, or a row can be stored and then
 * refused (or worse, the reverse).
 *
 * Why a hand-written parser rather than a library: the set of licence URIs
 * that actually exist is small, fixed and published. Spelling it out means
 * a URI that resolves to nothing at creativecommons.org is refused rather
 * than stored as a rights fact and LINKED from the public credit line.
 *
 * The Creative Commons path is ".../licenses/<the-licence>/<version>/",
 * where <the-licence> is a hyphen-joined set of tokens. Splitting on "-"
 * and testing the token set is the only reliable way to see NC and ND,
 * because "by-nc-sa" contains "nc" in the middle and a naive substring test
 * would also fire on the harmless "nc" inside a licence NAME like
 * "sinhalese".
 *
 * This mirrors `_rights_licence_of()` in the Atlas record checker
 * (tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py). The API
 * is deliberately stricter in two respects: it requires the creativecommons
 * HOST, because it publishes these values as links and a URI that merely
 * contains the right path fragment on the wrong host is not a licence; and
 * it requires the licence AND VERSION to be one that actually exists.
 *
 * The version check matters. These are the licence URIs that exist:
 *
 *   by 1.0, 2.0, 2.5, 3.0, 4.0
 *   by-sa 1.0, 2.0, 2.5, 3.0, 4.0
 *   publicdomain/mark/1.0, publicdomain/zero/1.0
 *
 * Everything else 404s at creativecommons.org. A licence URI is stored as a
 * rights fact and LINKED from the public credit line, so a URI that resolves
 * to nothing is a broken link and a false fact: `licenses/sa/3.0` does not
 * exist, and `licenses/by-sa/9.9` does not exist either. Both would classify
 * as "by-sa" under a loose token test, which is why the set is spelled out.
 */

/** The licence identifiers Creative Commons has actually published. */
const CC_LICENCE_VERSIONS: Record<string, readonly string[]> = {
  by: ["1.0", "2.0", "2.5", "3.0", "4.0"],
  "by-sa": ["1.0", "2.0", "2.5", "3.0", "4.0"],
};

/** The version of each Public Domain instrument. Both are 1.0 only. */
const CC_PUBLIC_DOMAIN_VERSIONS: Record<string, readonly string[]> = {
  mark: ["1.0"],
  zero: ["1.0"],
};

/**
 * Every Creative Commons licence family that exists, INCLUDING the ones §7
 * bans for an archival scan (the NC and ND variants).
 *
 * This is what lets the upload route say WHY a licence was refused. The
 * allowlist check needs the family name to report it -- "by-nc is not on the
 * §7 allowlist" is actionable; "not a licence" is not, when the URI is a
 * perfectly real NC licence.
 *
 * The versions below are the published ones. A licence family with no
 * published version is not recognised at all.
 *
 * Note the "by-nd-nc" spelling: Creative Commons published the 1.0
 * non-derivative non-commercial licence under that name as well as
 * "by-nc-nd", and both are real URIs.
 */
const CC_ALL_LICENCE_VERSIONS: Record<string, readonly string[]> = {
  by: ["1.0", "2.0", "2.5", "3.0", "4.0"],
  "by-sa": ["1.0", "2.0", "2.5", "3.0", "4.0"],
  "by-nc": ["1.0", "2.0", "2.5", "3.0", "4.0"],
  "by-nd": ["1.0", "2.0", "2.5", "3.0", "4.0"],
  "by-nc-sa": ["1.0", "2.0", "2.5", "3.0", "4.0"],
  "by-nc-nd": ["1.0", "2.0", "2.5", "3.0", "4.0"],
  "by-nd-nc": ["1.0", "2.0", "2.5", "3.0", "4.0"],
};

/**
 * The Creative Commons hosts a licence URI may live on.
 *
 * The PORT is checked as well as the host. `creativecommons.org:8443` is
 * not Creative Commons, it is whatever happens to run on that port of that
 * host, and it must never be published as a licence link.
 */
const CC_HOSTS = new Set(["creativecommons.org", "www.creativecommons.org"]);

/**
 * The language codes Creative Commons publishes deeds in.
 *
 * A deed URL is ".../licenses/by-sa/3.0/deed.en" -- the same licence, in
 * one language. Commons links to these, so an operator copying the licence
 * link from a Commons file page gets the deed form and refusing it would
 * refuse the normal case.
 *
 * The list is closed rather than "any alphabetic suffix": an open rule
 * would accept "/licenses/by-sa/3.0/deed.evil", which is not a deed
 * Creative Commons published.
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
  "sv",
  "tr",
  "uk",
  "zh",
  "zh-hans",
  "zh-hant",
]);

/** The parsed shape of a licence URI. */
interface ParsedLicenceUri {
  /** "by", "by-sa", "pdm", "cc0", ... */
  family: string;
  /** "3.0", "1.0", ... */
  version: string;
  /** The canonical (deed-free) URI, so the stored value is stable. */
  canonical: string;
}

/**
 * Parse a Creative Commons licence URI, or return null.
 *
 * `knownFamilies` bounds the set of licences that are recognised. Pass the
 * full set to recognise the banned NC/ND families too (so the caller can
 * report "this is a real licence we do not accept" rather than "this is
 * not a licence"); pass the allowlist to recognise only the acceptable
 * ones.
 */
function parseLicenceUri(
  statement: string,
  knownFamilies: Record<string, readonly string[]>,
): ParsedLicenceUri | null {
  const u = statement.trim();
  if (!/^https?:\/\//i.test(u)) return null;

  let parsed: URL;
  try {
    parsed = new URL(u);
  } catch {
    return null;
  }

  // The host AND the port. A Creative Commons hostname on an arbitrary port
  // is not Creative Commons.
  if (!CC_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  if (parsed.port !== "") return null;
  if (parsed.protocol.toLowerCase() !== "https:") {
    // Creative Commons serves every licence over https. An http:// URI is
    // either a typo or a downgrade attempt; neither should be published.
    return null;
  }

  const path = parsed.pathname.toLowerCase();

  // ── the Public Domain instruments ──
  //
  // Both have exactly one version (1.0), and the path segment must be the
  // instrument name, not a prefix of it. The deed form is accepted here
  // too: Creative Commons publishes "/publicdomain/zero/1.0/deed.en".
  const pdm = path.match(
    /^\/publicdomain\/(mark|zero)\/([^/]+)(?:\/deed\.([a-z-]+))?\/?$/,
  );
  if (pdm) {
    const [, instrument, version, deedLang] = pdm;
    if (!CC_PUBLIC_DOMAIN_VERSIONS[instrument!]?.includes(version!)) {
      return null;
    }
    if (deedLang !== undefined && !CC_DEED_LANGUAGES.has(deedLang)) {
      return null;
    }
    const family = instrument === "mark" ? "pdm" : "cc0";
    return {
      family,
      version: version!,
      canonical: `https://creativecommons.org/publicdomain/${instrument}/${version}/`,
    };
  }

  // ── the licence path ──
  //
  // /licenses/<licence>/<version>[/deed.<lang>]
  //
  // The licence must be one Creative Commons has published, and the version
  // one that exists for it. Anything else is not a licence URI, even if the
  // shape looks right.
  const m = path.match(
    /^\/licenses\/([a-z-]+)\/([^/]+)(?:\/deed\.([a-z-]+))?\/?$/,
  );
  if (!m) return null;

  const licence = m[1]!;
  const version = m[2]!;
  const deedLang = m[3];

  if (!knownFamilies[licence]?.includes(version)) {
    return null;
  }
  if (deedLang !== undefined && !CC_DEED_LANGUAGES.has(deedLang)) {
    return null;
  }

  return {
    family: licence,
    version,
    canonical: `https://creativecommons.org/licenses/${licence}/${version}/`,
  };
}

/**
 * The licence family of an ACCEPTABLE licence URI, or null.
 *
 * This recognises ONLY the licences on the §7 allowlist: CC BY, CC BY-SA
 * (any published version), the Public Domain Mark 1.0 and CC0 1.0.
 *
 * A real-but-banned licence (by-nc, by-nd, by-nc-sa) returns null here,
 * which is correct: it is not acceptable for use. Use `anyLicenceFamily`
 * when the caller needs to tell "not a licence" from "a licence we refuse".
 */
export function rightsLicenceFamily(statement: string): string | null {
  const parsed = parseLicenceUri(statement, CC_LICENCE_VERSIONS);
  return parsed ? parsed.family : null;
}

/**
 * The licence family of ANY real Creative Commons licence URI, or null when
 * the URI does not name a licence that exists.
 *
 * Unlike `rightsLicenceFamily`, this recognises the NC and ND variants, so
 * the caller can distinguish "not a licence" from "a licence we do not
 * accept". It does not imply the licence is acceptable for use.
 */
export function anyLicenceFamily(statement: string): string | null {
  const parsed = parseLicenceUri(statement, CC_ALL_LICENCE_VERSIONS);
  return parsed ? parsed.family : null;
}

/**
 * The canonical form of a licence URI, or null.
 *
 * A deed URL and its plain form name the same licence. The canonical form
 * is the plain one, so the stored value does not change when the operator
 * happens to use a different language.
 */
export function canonicalLicenceUri(statement: string): string | null {
  const parsed = parseLicenceUri(statement, CC_ALL_LICENCE_VERSIONS);
  return parsed ? parsed.canonical : null;
}

/**
 * Does this licence family carry a SHARE-ALIKE obligation?
 *
 * Only the SA family does. CC BY and the public-domain instruments do not,
 * so requiring a share-alike declaration for them would refuse a perfectly
 * valid archival scan.
 */
export function licenceRequiresShareAlike(family: string | null): boolean {
  return family === "by-sa";
}
