/**
 * What the nearby lookup searches FOR, and how a place is judged to
 * match it.
 *
 * TWO KINDS OF MATCH, AND WHY THEY ARE KEPT APART
 * -----------------------------------------------
 * OpenStreetMap does not record menus. What it records is a place's
 * NAME and, sometimes, a `cuisine` tag ("hot_pot", "ramen",
 * "sichuan"). So there are only two honest things the lookup can say
 * about a place:
 *
 *   - `exact_match`: the place's NAME contains one of the dish's own
 *     names ("重庆火锅", "Chongqing hot pot"), OR its cuisine tag IS the
 *     dish ("ramen" for ramen). The map's own data names the dish.
 *   - `cuisine_match`: the place's cuisine tag names the dish's FAMILY
 *     or its regional kitchen ("hot_pot", "sichuan" for Chongqing hot
 *     pot). That is a reason to look, not a promise the dish is served.
 *
 * WHAT IS NOT USED: THE ORIGIN COUNTRY
 * ------------------------------------
 * A dish's `origin` is the place it is associated with, and it is the
 * wrong guide to who cooks it now: hamburger's origin row is Germany
 * and ramen's is China. A "cuisine match" built from the origin would
 * send a reader looking for ramen to a Chinese restaurant. So the
 * regional kitchens come only from {@link CURATED_CUISINES}, which is
 * written per dish by a person, and from the dish's own names.
 */

/** OSM `amenity` values a reader could eat a dish at. */
export const EATING_AMENITIES = [
  "restaurant",
  "fast_food",
  "food_court",
  "cafe",
  "pub",
] as const;

/**
 * OSM `cuisine` values that name a DISH or a dish family, rather than a
 * country. Only these may be derived from a dish's own name; a value
 * outside this list never is, so a dish called "Greek salad" cannot
 * turn into a match for every place tagged "greek".
 *
 * Spaces in the dish's name are matched against the underscores here
 * ("hot pot" ↔ `hot_pot`).
 */
export const DISH_CUISINE_VOCABULARY: ReadonlySet<string> = new Set([
  "arepa",
  "bagel",
  "barbecue",
  "bubble_tea",
  "burger",
  "ceviche",
  "crepe",
  "curry",
  "dim_sum",
  "donut",
  "dumpling",
  "empanada",
  "falafel",
  "fish_and_chips",
  "fried_chicken",
  "gyros",
  "hot_dog",
  "hot_pot",
  "kebab",
  "noodle",
  "pancake",
  "pho",
  "pizza",
  "poke",
  "ramen",
  "sandwich",
  "shawarma",
  "soba",
  "souvlaki",
  "sushi",
  "tapas",
  "udon",
  "waffle",
]);

export interface CuratedCuisines {
  /** Cuisine tags that ARE the dish. */
  exact?: readonly string[];
  /** Cuisine tags for the dish's family or its regional kitchen. */
  cuisine?: readonly string[];
}

/**
 * Per-dish cuisine tags, written by a person.
 *
 * A dish that is not here still gets name matches, and still gets the
 * cuisine tags its own names imply (see {@link deriveCuisines}). Adding
 * a dish here is the way to tell the lookup which kitchens are worth
 * showing for it — "sichuan" for Chongqing hot pot — and it is a claim,
 * so it is kept short and specific.
 */
// Keyed by the dish's CURRENT slug. When a dish is renamed (the 2026-12
// dish merges renamed ramen -> ramen-japanese and hamburger ->
// hamburger-american), its entry must move with it, or the link silently
// stops applying: the route looks the entry up by the slug in the URL.
export const CURATED_CUISINES: Readonly<Record<string, CuratedCuisines>> = {
  // From 2026-12-11 on: researched per dish by geekobot Hermes (reason and
  // source per row in docs/nearby/research/cuisine-links-2026-12-11.csv)
  // and reviewed by Claude (every change in
  // docs/nearby/research/cuisine-links-review-2026-12-15.md). A tag is
  // listed only where a TYPICAL place of that kind commonly serves the
  // dish, and only if it occurs in the OSM data at all.
  "adobo-filipino": { cuisine: ["filipino"] },
  "aloo-gobi": { cuisine: ["north_indian", "punjabi", "indian"] },
  anticuchos: { cuisine: ["peruvian"] },
  "arroz-con-pollo": { cuisine: ["peruvian", "latin_american"] },
  "baba-ganoush": {
    cuisine: ["lebanese", "levantine", "middle_eastern", "mezze"],
  },
  "bacalhau-a-bras": { cuisine: ["portuguese"] },
  "bandeja-paisa": { cuisine: ["colombian"] },
  "biryani-hyderabadi": { cuisine: ["hyderabadi", "biryani", "indian"] },
  "boeuf-bourguignon": { cuisine: ["french"] },
  borscht: { cuisine: ["ukrainian", "russian", "eastern_european"] },
  bulgur: { cuisine: ["turkish", "lebanese", "levantine"] },
  "butter-chicken": {
    cuisine: ["north_indian", "punjabi", "mughlai", "indian"],
  },
  "cacio-e-pepe": { cuisine: ["italian"] },
  "char-siu": { cuisine: ["cantonese", "chinese"] },
  "chicken-tikka-masala": { cuisine: ["indian"] },
  "chiles-en-nogada": { cuisine: ["mexican"] },
  "chole-bhature": { cuisine: ["north_indian", "punjabi", "indian"] },
  "chongqing-hot-pot": { cuisine: ["hot_pot", "sichuan", "chongqing"] },
  choripan: { cuisine: ["argentinian"] },
  "chow-mein": { cuisine: ["cantonese", "chinese"] },
  congee: { exact: ["congee"], cuisine: ["cantonese"] },
  couscous: {
    exact: ["couscous"],
    cuisine: ["moroccan", "tunisian", "algerian", "north_african"],
  },
  dolma: { cuisine: ["turkish", "azerbaijani", "armenian", "levantine"] },
  "doro-wat": { cuisine: ["ethiopian", "eritrean"] },
  dosa: { cuisine: ["south_indian"] },
  falafel: { exact: ["falafel"] },
  fattoush: { cuisine: ["lebanese", "levantine", "middle_eastern"] },
  feijoada: { cuisine: ["brazilian"] },
  focaccia: { cuisine: ["italian"] },
  "gado-gado": { cuisine: ["indonesian", "javanese"] },
  gazpacho: { cuisine: ["spanish", "tapas"] },
  "hainanese-chicken-rice": {
    exact: ["chicken_rice"],
    cuisine: ["hainanese", "singaporean", "malaysian"],
  },
  "halo-halo": { cuisine: ["filipino"] },
  "hamburger-american": { exact: ["burger"], cuisine: ["american"] },
  humita: { cuisine: ["argentinian", "bolivian"] },
  hummus: {
    cuisine: ["lebanese", "levantine", "middle_eastern", "mezze", "falafel"],
  },
  idli: { cuisine: ["south_indian"] },
  injera: { cuisine: ["ethiopian", "eritrean"] },
  japchae: { cuisine: ["korean"] },
  "jollof-rice": { cuisine: ["nigerian", "ghanaian", "west_african"] },
  "kare-kare": { cuisine: ["filipino"] },
  kibbeh: { cuisine: ["lebanese", "levantine", "middle_eastern"] },
  kofta: { cuisine: ["lebanese", "levantine", "middle_eastern", "kebab"] },
  "kung-pao-chicken": { cuisine: ["sichuan", "sichuanese", "chinese"] },
  "lomo-saltado": { cuisine: ["peruvian", "chifa"] },
  mansaf: { cuisine: ["jordanian", "levantine"] },
  "mapo-tofu": { cuisine: ["sichuan", "sichuanese", "chinese"] },
  "masala-dosa": { cuisine: ["south_indian"] },
  menemen: { cuisine: ["turkish"] },
  "mole-poblano": { cuisine: ["mexican"] },
  "moussaka-greek": { cuisine: ["greek"] },
  "moussaka-levant": { cuisine: ["lebanese", "levantine"] },
  "musakka-turkish": { cuisine: ["turkish"] },
  "nasi-padang": { cuisine: ["padang", "minangkabau"] },
  "palak-paneer": { cuisine: ["north_indian", "punjabi", "indian"] },
  "peking-duck": { exact: ["peking_duck"], cuisine: ["beijing"] },
  // A pizzeria makes the three pizzas; the names start with "pizza",
  // which deriveCuisines deliberately does not read on its own.
  "pizza-margherita": { cuisine: ["pizza"] },
  "pizza-quattro-formaggi": { cuisine: ["pizza"] },
  "pizza-quattro-stagioni": { cuisine: ["pizza"] },
  poutine: { exact: ["poutine"], cuisine: ["canadian", "quebec", "quebecois"] },
  ramen: { exact: ["ramen"], cuisine: ["japanese"] },
  "ramen-japanese": { exact: ["ramen"], cuisine: ["japanese"] },
  rawon: { cuisine: ["javanese", "indonesian", "soto"] },
  rendang: { cuisine: ["padang", "minangkabau", "indonesian"] },
  "risotto-alla-milanese": { cuisine: ["italian"] },
  samosa: { exact: ["samosa"], cuisine: ["indian"] },
  "sate-lilit": { cuisine: ["balinese"] },
  shakshuka: { cuisine: ["israeli", "middle_eastern"] },
  sinigang: { cuisine: ["filipino"] },
  "soto-ayam": { cuisine: ["indonesian", "javanese", "soto"] },
  tabbouleh: { cuisine: ["lebanese", "levantine", "middle_eastern"] },
  "tacos-al-pastor": { cuisine: ["mexican", "tacos", "taqueria"] },
  "tagine-moroccan": {
    exact: ["tagine"],
    cuisine: ["moroccan", "north_african"],
  },
  "tarte-tatin": { cuisine: ["french"] },
  tiramisu: { cuisine: ["italian"] },
  tostones: { cuisine: ["puerto_rican", "cuban", "dominican", "caribbean"] },
  vada: { cuisine: ["south_indian"] },
  vindaloo: { cuisine: ["indian", "goan"] },
  "wiener-schnitzel": { exact: ["schnitzel"], cuisine: ["austrian"] },
  xiaolongbao: {
    exact: ["xiaolongbao"],
    cuisine: ["dumpling", "shanghainese", "shanghai"],
  },
};

/** A name the reader may search for. */
export interface NearbyTerm {
  /** The name as written, in its own script. */
  label: string;
  /** Whether it is the dish's primary name or one it is also called. */
  kind: "primary" | "alias";
}

/** NFC, trimmed, inner whitespace collapsed. */
export function normalizeLabel(label: string): string {
  return label.normalize("NFC").trim().replace(/\s+/gu, " ");
}

/** The comparison key for a label: normalized and case-folded. */
export function labelKey(label: string): string {
  return normalizeLabel(label).toLocaleLowerCase("und");
}

const HAN_KANA_HANGUL =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/**
 * Whether a name is specific enough to search a map for.
 *
 * A two-letter Latin name would match half the restaurants in a city.
 * A two-character Chinese name ("火锅") is a real word and is kept.
 */
export function isSearchableLabel(label: string): boolean {
  const letters = [...normalizeLabel(label)].filter((ch) =>
    /[\p{L}\p{N}]/u.test(ch),
  );
  if (letters.some((ch) => HAN_KANA_HANGUL.test(ch))) {
    return letters.length >= 2;
  }
  return letters.length >= 3;
}

/**
 * A regular-expression fragment that matches a name inside a place's
 * name, written so it is safe in BOTH an Overpass QL string literal
 * and a JavaScript RegExp.
 *
 * Letters, digits and combining marks are kept as they are. A space or
 * a hyphen becomes `[ -]?`, so "hot pot" also finds "Hotpot" and
 * "Hot-Pot". Every other character becomes `.?`. The result therefore
 * never contains a quote, a backslash or a bracket the caller did not
 * write, so it cannot break out of the query it is placed in.
 */
export function labelPattern(label: string): string {
  let out = "";
  for (const ch of normalizeLabel(label)) {
    if (/[\p{L}\p{N}\p{M}]/u.test(ch)) out += ch;
    else if (ch === " " || ch === "-") out += "[ -]?";
    else out += ".?";
  }
  return out;
}

/** One alternation for several names: `(a|b|c)`. */
export function namesPattern(labels: readonly string[]): string | null {
  const parts = [
    ...new Set(labels.filter(isSearchableLabel).map(labelPattern)),
  ];
  if (parts.length === 0) return null;
  return `(${parts.join("|")})`;
}

/** Turn a pattern into a case-insensitive JavaScript RegExp. */
export function patternToRegExp(pattern: string): RegExp {
  return new RegExp(pattern, "iu");
}

function cuisineKey(label: string): string {
  return labelKey(label).replace(/[\s-]+/gu, "_");
}

/**
 * A vocabulary value written in the plural ("noodles", "dumplings",
 * "sandwiches") is the same value. Dish names are mostly plural; the
 * OSM values are singular.
 */
function singularForms(word: string): string[] {
  const forms = [word];
  if (word.endsWith("es")) forms.push(word.slice(0, -2));
  if (word.endsWith("s")) forms.push(word.slice(0, -1));
  return forms;
}

/** The vocabulary value a key IS, singular or plural, if any. */
function vocabularyValue(key: string): string | undefined {
  return singularForms(key).find((form) => DISH_CUISINE_VOCABULARY.has(form));
}

/**
 * The cuisine tags a dish's OWN NAMES imply.
 *
 * - A name that IS a vocabulary value ("ramen", "falafel", "dumplings")
 *   gives an `exact` tag: a place tagged `ramen` serves ramen.
 * - A name whose LAST WORD(S) are a vocabulary value ("Chongqing hot
 *   pot", "Dan dan noodles") gives a `cuisine` tag: a place tagged
 *   `hot_pot` serves hot pot, which is the dish's family, not the dish.
 *
 * A name that only STARTS with one ("Pizza Margherita", "Sushi
 * burrito") gives nothing here: the first word is often a different
 * thing altogether. Those dishes are linked by hand in
 * {@link CURATED_CUISINES} when the family really serves them.
 */
export function deriveCuisines(labels: readonly string[]): {
  exact: string[];
  cuisine: string[];
} {
  const exact = new Set<string>();
  const cuisine = new Set<string>();
  for (const label of labels) {
    const key = cuisineKey(label);
    if (!key) continue;
    const whole = vocabularyValue(key);
    if (whole) {
      exact.add(whole);
      continue;
    }
    const words = key.split("_");
    // The last one or two words: "hot_pot" and "fish_and_chips" are
    // values of more than one word, so try each tail.
    for (let start = 1; start < words.length; start++) {
      const value = vocabularyValue(words.slice(start).join("_"));
      if (value) cuisine.add(value);
    }
  }
  return { exact: [...exact], cuisine: [...cuisine] };
}

/**
 * The full set of cuisine tags for a dish: the curated ones, then the
 * ones its names imply. A tag that is `exact` is never also `cuisine`.
 */
export function cuisinesForDish(
  slug: string,
  labels: readonly string[],
): { exact: string[]; cuisine: string[] } {
  const curated = CURATED_CUISINES[slug] ?? {};
  const derived = deriveCuisines(labels);
  const exact = [...new Set([...(curated.exact ?? []), ...derived.exact])];
  const cuisine = [
    ...new Set([...(curated.cuisine ?? []), ...derived.cuisine]),
  ].filter((value) => !exact.includes(value));
  return { exact, cuisine };
}

/** The values of an OSM `cuisine` tag, lower-cased and trimmed. */
export function splitCuisineTag(tag: string | undefined): string[] {
  if (!tag) return [];
  return tag
    .split(";")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * A pattern for an Overpass `cuisine` filter that matches a tag
 * containing any of the values as a whole `;`-separated entry.
 * The values come from {@link DISH_CUISINE_VOCABULARY} or the curated
 * table, which are `[a-z_]` only, so the pattern is safe to quote.
 */
export function cuisinePattern(values: readonly string[]): string | null {
  const safe = [...new Set(values)].filter((v) => /^[a-z_]+$/.test(v));
  if (safe.length === 0) return null;
  return `(^|;) *(${safe.join("|")}) *(;|$)`;
}
