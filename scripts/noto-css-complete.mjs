/**
 * Read the font list that Google sends, and make sure that it is complete.
 *
 * GOOGLE WRITES THE ADDRESS OF A FONT IN TWO WAYS
 * -----------------------------------------------
 *   url(https://fonts.gstatic.com/s/notosanskr/v40/....107.woff2) format('woff2')
 *   url(https://fonts.gstatic.com/l/font?kit=...&skey=...&v=v40)  format('woff2')
 *
 * Both are woff2 files. The second form came in 6 of 160 requests on
 * 2026-12-30, for one family at a time and for all of its faces.
 * fetch_noto_fonts.mjs looked for `.woff2)`, found none, wrote no rule for
 * that family and went on. With nine families that is about one build in
 * four that lost a whole script. Mostly nobody noticed. That day a deploy
 * stopped in validate-build.mjs, because the home page had a Korean name and
 * no font rule for it; the second try of the same commit passed.
 *
 * So the address is now recognised by `format('woff2')`, and the list of each
 * family is checked before it is used. A short list is asked for again.
 *
 * WHY CHARACTERS AND NOT A NUMBER OF FACES
 * ----------------------------------------
 * Google cuts the CJK families into about a hundred slices and may cut them
 * differently tomorrow. A fixed number would then stop a build that is fine.
 * What the site needs is that a name can be written, so the check asks for a
 * few characters from both ends of each script.
 */

/** Characters each family must cover, in every weight it is fetched in. */
export const PROBES = {
  "Noto Sans": "aéΩ",
  "Noto Serif": "aéΩ",
  "Noto Sans SC": "一麻饺鸡面",
  "Noto Sans JP": "あラー麺鍋",
  "Noto Naskh Arabic": "ابي",
  "Noto Sans Devanagari": "कमी",
  "Noto Sans Thai": "กมำ",
  "Noto Sans KR": "가비빔밥힘",
  "Noto Sans TC": "一體餃雞麵",
};

const WOFF2_SRC =
  /url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)\s*format\(['"]woff2['"]\)/;

/**
 * The address of the woff2 file of one @font-face block, or null.
 * @param {string} face
 * @returns {string | null}
 */
export function woff2UrlOf(face) {
  return (face.match(WOFF2_SRC) ?? [])[1] ?? null;
}

/** @param {string} range the value of `unicode-range` */
function parseRanges(range) {
  return range.split(",").map((part) => {
    const text = part.trim().replace(/^U\+/i, "");
    const [lo, hi] = text.includes("-")
      ? text.split("-")
      : [text.replace(/\?/g, "0"), text.replace(/\?/g, "F")];
    return [Number.parseInt(lo, 16), Number.parseInt(hi, 16)];
  });
}

/**
 * What is missing in the CSS of one family. An empty list means complete.
 * @param {string} family
 * @param {string} css
 * @param {string[]} weights the weights that were asked for
 * @returns {string[]}
 */
export function missingFrom(family, css, weights) {
  const probes = PROBES[family];
  if (!probes) return [`no probe characters are set for ${family}`];
  const faces = (css.match(/@font-face\s*\{[^}]*\}/g) ?? [])
    .filter((face) => woff2UrlOf(face) !== null)
    .map((face) => ({
      weight: (face.match(/font-weight:\s*([^;]+);/) ?? [])[1]?.trim(),
      ranges: parseRanges(
        (face.match(/unicode-range:\s*([^;]+);/) ?? [])[1] ?? "U+0-10FFFF",
      ),
    }));
  const missing = [];
  for (const weight of weights) {
    const own = faces.filter((face) => face.weight === weight);
    const lost = [...probes].filter((ch) => {
      const cp = ch.codePointAt(0);
      return !own.some((face) =>
        face.ranges.some(([lo, hi]) => cp >= lo && cp <= hi),
      );
    });
    if (lost.length > 0) missing.push(`weight ${weight}: ${lost.join(" ")}`);
  }
  return missing;
}

/**
 * Fetch the CSS of one family until it is complete, or give up.
 * @param {string} family
 * @param {string[]} weights
 * @param {() => Promise<string>} fetchCss
 * @param {{attempts?: number, delayMs?: number}} [options]
 * @returns {Promise<string>}
 */
export async function fetchCompleteCss(
  family,
  weights,
  fetchCss,
  { attempts = 4, delayMs = 1500 } = {},
) {
  let missing = [];
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const css = await fetchCss();
    missing = missingFrom(family, css, weights);
    if (missing.length === 0) return css;
    console.error(
      `[fonts] ${family}: the list is incomplete (${missing.join("; ")}), try ${attempt} of ${attempts}`,
    );
    if (attempt < attempts) {
      await new Promise((r) => setTimeout(r, delayMs * attempt));
    }
  }
  throw new Error(
    `the list stayed incomplete after ${attempts} tries (${missing.join("; ")})`,
  );
}
