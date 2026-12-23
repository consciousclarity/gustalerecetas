/**
 * FACT OWNERSHIP.
 *
 * The database normalises one event into several rows: a culture item, a
 * journey beat, a venue and a present-day context can all say that a stall
 * opened in 1963. Each row is right on its own. Printed together they say
 * the same thing four times.
 *
 * This module answers "is this the same fact?" so the chapter builder can
 * give each fact one owner. It compares words, years and sources; it never
 * looks at which dish it is reading.
 */

const STOP = new Set(
  (
    "about above after again against also although among another around because been before being below between both " +
    "called came city could dish does each even every first food form from further have having here hers his into itself its " +
    "just kind like made make makes many more most much must named near only other others over part place rather said same " +
    "says several she should since some such than that their them then there these they this those though through under " +
    "until uses used using very was were what when where which while whose will with within without would year years your " +
    "the and for are but not has had who how its one two all can may per via " +
    "describes described reports reported according commonly typically usually traditional"
  ).split(" "),
);

/** Four-digit years in the text, Buddhist-era years converted. */
export function yearsIn(text: string | null | undefined): number[] {
  if (!text) return [];
  const out = new Set<number>();
  for (const m of text.matchAll(/(?<![\d.,])(1[0-9]{3}|2[0-9]{3})(?![\d])/g)) {
    const n = Number(m[1]);
    if (n >= 2400 && n <= 2600) out.add(n - 543);
    else if (n >= 1000 && n <= 2100) out.add(n);
  }
  return [...out];
}

/** The words that carry the fact, lightly stemmed. */
export function keywords(
  text: string | null | undefined,
  ignore: ReadonlySet<string> = new Set(),
): Set<string> {
  const out = new Set<string>();
  for (const raw of text?.toLowerCase().match(/[\p{L}][\p{L}\p{M}'’-]+/gu) ??
    []) {
    const word = raw.replace(/['’]s$/, "").replace(/['’-]/g, "");
    if (word.length < 3 || STOP.has(word)) continue;
    const stem = word
      .replace(/(ies)$/, "y")
      .replace(/(?<=\p{L}{3})(es|s)$/u, "");
    if (!ignore.has(stem) && !ignore.has(word)) out.add(stem);
  }
  return out;
}

/** The share of `a`'s keywords that `b` already contains, 0 to 1. */
export function coverage(
  a: string | null | undefined,
  b: string | null | undefined,
  ignore?: ReadonlySet<string>,
): number {
  const ka = keywords(a, ignore);
  if (ka.size === 0) return 1;
  const kb = keywords(b, ignore);
  let hit = 0;
  for (const word of ka) if (kb.has(word)) hit += 1;
  return hit / ka.size;
}

export interface FactLike {
  text: string;
  /** The source's URL or title, when known. */
  source?: string | null;
}

/** The sentences of a paragraph. "St. Louis" and "c. 1900" do not end one. */
export function sentences(text: string): string[] {
  return text
    .split(/(?<=[^\s.]{3}[.!?]["”’)]?)\s+(?=["“‘(]?\p{Lu})/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Do two rows state the same fact?
 *
 * Three routes, each needing more than one signal:
 *   - they name the same year and share a third of their words;
 *   - they cite the same source and share half of their words;
 *   - one says nearly everything the other says.
 */
export function sameFact(
  a: FactLike,
  b: FactLike,
  ignore?: ReadonlySet<string>,
): boolean {
  const overlap = Math.max(
    coverage(a.text, b.text, ignore),
    coverage(b.text, a.text, ignore),
  );
  const years = yearsIn(b.text);
  const sharedYear = yearsIn(a.text).some((y) => years.includes(y));
  if (sharedYear && overlap >= 0.3) return true;
  if (a.source && a.source === b.source && overlap >= 0.5) return true;
  return overlap >= 0.8 && keywords(a.text, ignore).size >= 3;
}

// ── Official registers ────────────────────────────────────────────────────

/** The registers we can name. First match per row, most specific first. */
const REGISTERS: ReadonlyArray<{ key: string; name: string; re: RegExp }> = [
  {
    key: "unesco",
    name: "UNESCO Representative List of the Intangible Cultural Heritage of Humanity",
    re: /representative list|unesco(?!\s+creative)[^.]*(inscri|list|recogni|intangible)|(inscri|list)[^.]*unesco(?!\s+creative)|ยูเนสโก|UNESCO$/i,
  },
  {
    key: "national-ich",
    name: "National intangible cultural heritage register",
    re: /national (?:intangible|living|cultural) (?:cultural )?heritage|intangible cultural heritage of (?!humanity)[A-Z]|national(?:ly)? (?:register|inventory) of/i,
  },
  {
    key: "traditional-products",
    name: "National register of traditional products",
    re: /traditional products? (?:register|list)/i,
  },
  {
    key: "eu-quality",
    name: "EU quality scheme",
    re: /\b(?:PDO|PGI|TSG)\b|traditional speciality guaranteed|protected (?:geographical indication|designation of origin)/,
  },
  {
    key: "heritage-gazette",
    name: "Heritage gazette",
    re: /gazett(?:e|ed|ing)\b[^.]*heritage|heritage[^.]*gazett/i,
  },
];

/** A register entry has to say something was entered, not just name a body. */
const ENTERED =
  /inscri|register(?:ed)?\b|gazett|\blisted\b|enters? the|added to|recogni[sz]ed (?:as|by)|proclaimed|ขึ้นทะเบียน/i;
/**
 * Bids, dossiers, promises and withdrawals are news, not entries. Calling a
 * dish inscribed when it is only a candidate is the worst error this module
 * could make, so any sign of one refuses the match.
 */
const NOT_ENTERED =
  /\b(?:bid|seeks?|withdr[ae]w|applied|application|no longer|candidate|nominat|dossier|submi(?:t|ssion)|prepar(?:e|ing|ation) (?:of |a |for )?|agreed to|plans? to|propos(?:e|al)|hopes? to|not an? inscri|not (?:yet )?(?:inscribed|registered|listed))/i;

/** The registers this text records an entry in. */
export function registersIn(
  text: string | null | undefined,
): { key: string; name: string }[] {
  if (!text || !ENTERED.test(text) || NOT_ENTERED.test(text)) return [];
  return REGISTERS.filter((r) => r.re.test(text)).map(({ key, name }) => ({
    key,
    name,
  }));
}
