/**
 * LOCALE ISOLATION.
 *
 * Page copy is written in the page's locale. A verbatim source quote keeps
 * its own language, but only inside a citation or an "Original source"
 * excerpt. This module decides which of the two a string is.
 *
 * The page and `scripts/audit_dish_quality.ts` both use it, so the audit
 * cannot pass text the page would withhold.
 */

/** Above this share of foreign-script letters, a string is not display copy. */
export const LEAKAGE_THRESHOLD = 0.15;

/** The scripts we can name. Order matters: kana before Han, so Japanese wins. */
const SCRIPTS: ReadonlyArray<{ id: string; re: RegExp; language: string }> = [
  { id: "Latn", re: /\p{Script=Latin}/u, language: "" },
  { id: "Thai", re: /\p{Script=Thai}/u, language: "Thai" },
  { id: "Arab", re: /\p{Script=Arabic}/u, language: "Arabic script" },
  { id: "Hebr", re: /\p{Script=Hebrew}/u, language: "Hebrew" },
  { id: "Grek", re: /\p{Script=Greek}/u, language: "Greek" },
  { id: "Cyrl", re: /\p{Script=Cyrillic}/u, language: "Cyrillic script" },
  { id: "Deva", re: /\p{Script=Devanagari}/u, language: "Devanagari script" },
  { id: "Beng", re: /\p{Script=Bengali}/u, language: "Bengali" },
  { id: "Taml", re: /\p{Script=Tamil}/u, language: "Tamil" },
  { id: "Kore", re: /\p{Script=Hangul}/u, language: "Korean" },
  {
    id: "Kana",
    re: /[\p{Script=Hiragana}\p{Script=Katakana}]/u,
    language: "Japanese",
  },
  { id: "Hani", re: /\p{Script=Han}/u, language: "Chinese" },
  { id: "Ethi", re: /\p{Script=Ethiopic}/u, language: "Ethiopic script" },
  { id: "Khmr", re: /\p{Script=Khmer}/u, language: "Khmer" },
  { id: "Laoo", re: /\p{Script=Lao}/u, language: "Lao" },
  { id: "Mymr", re: /\p{Script=Myanmar}/u, language: "Burmese" },
  { id: "Sinh", re: /\p{Script=Sinhala}/u, language: "Sinhala" },
  { id: "Geor", re: /\p{Script=Georgian}/u, language: "Georgian" },
  { id: "Armn", re: /\p{Script=Armenian}/u, language: "Armenian" },
];

/** The scripts a site locale is written in. Latin is always readable. */
const LOCALE_SCRIPTS: Record<string, readonly string[]> = {
  ar: ["Arab"],
  hi: ["Deva"],
  ja: ["Kana", "Hani"],
  zh: ["Hani"],
};

function scriptOfLetter(letter: string): string {
  for (const s of SCRIPTS) if (s.re.test(letter)) return s.id;
  return "Zyyy";
}

/** Letters per script. Digits, punctuation and marks are not letters. */
export function scriptCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const letter of text.match(/\p{L}/gu) ?? []) {
    const id = scriptOfLetter(letter);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/** The share of letters a reader of `locale` is not expected to read. */
export function foreignScriptRatio(text: string, locale = "en"): number {
  const allowed = new Set(["Latn", ...(LOCALE_SCRIPTS[locale] ?? [])]);
  let total = 0;
  let foreign = 0;
  for (const [id, n] of scriptCounts(text)) {
    total += n;
    if (!allowed.has(id)) foreign += n;
  }
  return total === 0 ? 0 : foreign / total;
}

/** True when the string may be printed as page copy in this locale. */
export function isDisplayCopy(
  text: string | null | undefined,
  locale = "en",
): text is string {
  if (!text?.trim()) return false;
  return foreignScriptRatio(text, locale) <= LEAKAGE_THRESHOLD;
}

/** The text when it is display copy, otherwise null. */
export function displayCopy(
  text: string | null | undefined,
  locale = "en",
): string | null {
  return isDisplayCopy(text, locale) ? text.trim() : null;
}

/** The dominant non-Latin script, for "Original source (Thai)" and `lang`. */
export function dominantForeignScript(
  text: string,
): { id: string; language: string } | null {
  const counts = scriptCounts(text);
  // Any kana makes Han text Japanese.
  if (counts.has("Kana")) return { id: "Kana", language: "Japanese" };
  let best: string | null = null;
  let n = 0;
  for (const [id, c] of counts) {
    if (id === "Latn" || id === "Zyyy" || c <= n) continue;
    best = id;
    n = c;
  }
  const found = SCRIPTS.find((s) => s.id === best);
  return found ? { id: found.id, language: found.language } : null;
}

/** `lang` for an excerpt, when its script names exactly one language. */
export function languageTagFor(text: string): string | undefined {
  const tags: Record<string, string> = {
    Thai: "th",
    Hebr: "he",
    Grek: "el",
    Beng: "bn",
    Taml: "ta",
    Kore: "ko",
    Kana: "ja",
    Hani: "zh",
    Khmr: "km",
    Laoo: "lo",
    Mymr: "my",
    Sinh: "si",
    Geor: "ka",
    Armn: "hy",
  };
  const script = dominantForeignScript(text);
  return script ? tags[script.id] : undefined;
}

export interface OriginalExcerpt {
  text: string;
  /** "Thai", "Chinese"... for the label "Original source (Thai)". */
  language: string;
  lang?: string;
}

/** The excerpt for a string that may not be page copy, or null when it may. */
export function originalExcerpt(
  text: string | null | undefined,
  locale = "en",
): OriginalExcerpt | null {
  const value = text?.trim();
  if (!value || isDisplayCopy(value, locale)) return null;
  const script = dominantForeignScript(value);
  return {
    text: value,
    language: script?.language ?? "original language",
    lang: languageTagFor(value),
  };
}

// ── A component's own native name ─────────────────────────────────────────

/**
 * The scripts a native subtitle may use, by the dish's origin country.
 *
 * Latin is always allowed (Bánh Phở, Fenouil). A country that is not listed
 * allows Latin only: a subtitle in an unexpected script is far more often an
 * import error than a name a cook there would use.
 */
const COUNTRY_SCRIPTS: Record<string, readonly string[]> = {
  AE: ["Arab"],
  AM: ["Armn"],
  BD: ["Beng"],
  BG: ["Cyrl"],
  CN: ["Hani"],
  DZ: ["Arab"],
  EG: ["Arab"],
  ER: ["Ethi"],
  ET: ["Ethi"],
  GE: ["Geor"],
  GR: ["Grek"],
  HK: ["Hani"],
  IL: ["Hebr", "Arab"],
  IN: ["Deva", "Beng", "Taml", "Arab"],
  IQ: ["Arab"],
  IR: ["Arab"],
  JO: ["Arab"],
  JP: ["Kana", "Hani"],
  KH: ["Khmr"],
  KR: ["Kore", "Hani"],
  LA: ["Laoo"],
  LB: ["Arab"],
  LK: ["Sinh", "Taml"],
  MA: ["Arab"],
  MM: ["Mymr"],
  MO: ["Hani"],
  MY: ["Hani", "Taml"],
  NP: ["Deva"],
  PK: ["Arab"],
  PS: ["Arab"],
  RS: ["Cyrl"],
  RU: ["Cyrl"],
  SA: ["Arab"],
  SG: ["Hani", "Taml"],
  SY: ["Arab"],
  TH: ["Thai"],
  TN: ["Arab"],
  TW: ["Hani"],
  UA: ["Cyrl"],
  YE: ["Arab"],
};

export function scriptsAllowedFor(isoCode: string | null | undefined) {
  return new Set([
    "Latn",
    ...(COUNTRY_SCRIPTS[isoCode?.trim().toUpperCase() ?? ""] ?? []),
  ]);
}

const fold = (s: string) => s.normalize("NFKC").trim().toLocaleLowerCase();

export type NativeNameProblem = "dish_name" | "script";

/** Why a component's native name may not be shown, or null when it may. */
export function nativeNameProblem(
  nativeName: string | null | undefined,
  dishNames: readonly string[],
  isoCode: string | null | undefined,
): NativeNameProblem | null {
  const value = nativeName?.trim();
  if (!value) return null;
  // A component is never called what the dish is called. When it is, the
  // record fell back from the component's name to the dish's.
  if (dishNames.some((name) => fold(name) === fold(value))) return "dish_name";
  const allowed = scriptsAllowedFor(isoCode);
  for (const id of scriptCounts(value).keys()) {
    if (id !== "Zyyy" && !allowed.has(id)) return "script";
  }
  return null;
}

/**
 * The subtitle under a component, or null.
 *
 * There is NO fallback. A component with no verified native name shows
 * nothing, and a name that only repeats the English label says nothing.
 */
export function componentNativeName(
  part: { label?: string | null; labelZh?: string | null },
  dishNames: readonly string[],
  isoCode: string | null | undefined,
): string | null {
  const value = part.labelZh?.trim();
  if (!value) return null;
  if (nativeNameProblem(value, dishNames, isoCode)) return null;
  if (part.label && fold(part.label) === fold(value)) return null;
  return value;
}
