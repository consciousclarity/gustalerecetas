#!/usr/bin/env node
/**
 * Fetch the self-hosted Noto fonts the ADR-003 locales need.
 *
 * The ADR says: "Fonts — **Noto** — Noto Sans / Noto Serif for Latin,
 * plus the Noto family for CJK (`Noto Sans SC/JP`), Arabic (`Noto Naskh
 * Arabic`) and Devanagari (`Noto Sans Devanagari`). Self-hosted, subset
 * per locale."
 *
 * Self-hosted means the files are fetched at BUILD time from the Google
 * Fonts CSS API, which serves each family already subset by
 * unicode-range, and the woff2 files are written into
 * apps/web/public/fonts/noto/. The @font-face rules then point at the
 * local files.
 *
 * WHY THE GOOGLE FONTS CSS API rather than the Noto release files:
 * the release files are the FULL font, tens of megabytes for CJK. The
 * CSS API serves the SAME fonts already split into unicode-range
 * subsets, so a browser downloads only the ranges it needs. That is
 * what "subset per locale" means in practice.
 *
 * WHY NODE AND NOT PYTHON: this runs inside the web Docker image,
 * which is `node:22-slim` and has no Python. The first attempt used a
 * Python script and the build failed with exit code 127 — "python3:
 * not found".
 *
 * THE FILES ARE NOT COMMITTED. They are fetched by the build.
 * Committing a hundred megabytes of CJK woff2 to a public repository
 * would be indefensible; fetching them is a normal build step. The
 * @font-face rules in noto.css ARE committed.
 *
 * Output: apps/web/public/fonts/noto/*.woff2
 *         apps/web/src/styles/noto.css
 */

import { access, mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fetchCompleteCss, woff2UrlOf } from "./noto-css-complete.mjs";

// The browser UA the Google Fonts CSS API requires. Without it the
// API serves the legacy CSS, which points at .ttf rather than .woff2.
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const FONT_DIR = "apps/web/public/fonts/noto";
const CSS_OUT = "apps/web/src/styles/noto.css";
const CJK_CSS_OUT = "apps/web/public/fonts/noto-cjk.css";

const CJK_FAMILIES = new Set([
  "Noto Sans SC",
  "Noto Sans TC",
  "Noto Sans JP",
  "Noto Sans KR",
]);

// The family, the CSS query, and what the family is for.
const FAMILIES = [
  [
    "Noto Sans",
    "Noto+Sans:wght@400;500;600;700",
    "Latin — the base face for en, es, de, fr, pt, id",
  ],
  ["Noto Serif", "Noto+Serif:wght@400;600", "Latin display face"],
  ["Noto Sans SC", "Noto+Sans+SC:wght@400;500;700", "Chinese — zh"],
  ["Noto Sans JP", "Noto+Sans+JP:wght@400;500;700", "Japanese — ja"],
  [
    "Noto Naskh Arabic",
    "Noto+Naskh+Arabic:wght@400;500;700",
    "Arabic — ar (RTL)",
  ],
  [
    "Noto Sans Devanagari",
    "Noto+Sans+Devanagari:wght@400;500;700",
    "Devanagari — hi",
  ],
  // The three faces below were added for the native-script names on the
  // dish page (Phase 1). A dish's own name is written in its own script,
  // and a name in a script no face covers renders as tofu boxes.
  //
  //   Thai   — the native name of a Thai dish
  //   Korean — the native name of a Korean dish
  //   Greek  — ALREADY covered: "Noto Sans" and "Noto Serif" each carry
  //            a Greek subset (U+0370-03FF). What Greek was missing was
  //            the FALLBACK in the Latin stacks -- see the --noto-latin
  //            and --display stacks in global.css.
  //
  // Noto Sans TC is the traditional-Chinese face; "Noto Sans SC" only
  // covers simplified, and a traditional name in a simplified face is
  // not reliably correct.
  ["Noto Sans Thai", "Noto+Sans+Thai:wght@400;500;700", "Thai — native names"],
  ["Noto Sans KR", "Noto+Sans+KR:wght@400;500;700", "Hangul — native names"],
  ["Noto Sans TC", "Noto+Sans+TC:wght@400;500;700", "Traditional Chinese"],
];

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * FETCH WITH RETRIES.
 *
 * The Google Fonts CSS API is a public endpoint and it occasionally
 * refuses a connection -- `fetch failed`, with no status code at all,
 * because the failure is in the socket rather than in the response.
 *
 * Without a retry, one such refusal ABORTS the whole font fetch. And
 * the abort is silent in the worst way: the fonts already written
 * stay on disk, so the next run finds them present and skips them,
 * and the build proceeds with a PARTIAL set of fonts. The site then
 * ships with the Latin faces and none of the CJK ones, and the
 * missing faces are only noticed by a reader whose dish has a native
 * name in that script.
 *
 * That is what happened locally on 2026-12-05: the fetch died on
 * "Noto Sans", and the directory was left holding Noto Sans, Noto
 * Serif, Noto Sans SC and Noto Sans JP -- and nothing for Thai,
 * Korean, Traditional Chinese, Arabic or Devanagari.
 *
 * So: retry, and treat a family that could not be fetched as FATAL
 * for that family but not for the run -- and say so loudly, because a
 * build with four of nine font families is not a build that should
 * pass quietly.
 *
 * The retry waits are deliberately short: these are sub-second
 * failures, not rate limits, and a build must not hang on them.
 *
 * THE FETCH IS A PARAMETER so the retry can be PROVED without a
 * network: `scripts/hermes/test-fetch-noto-fonts-retry.mjs` calls this
 * function with a fake fetch that fails a set number of times and then
 * succeeds, and asserts the retry did what it claims. Without the
 * parameter the test could only inspect the source text, which proves
 * nothing about the behaviour.
 */
async function fetchWithRetry(
  url,
  { attempts = 4, delayMs = 750, fetchImpl = fetch } = {},
) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const res = await fetchImpl(url, { headers: { "User-Agent": UA } });
      if (!res.ok) throw new Error(`${res.status} for ${url}`);
      return res;
    } catch (err) {
      lastError = err;
      if (attempt < attempts) {
        await new Promise((r) => setTimeout(r, delayMs * attempt));
      }
    }
  }
  throw lastError;
}

async function fetchText(url) {
  const res = await fetchWithRetry(url);
  return res.text();
}

async function fetchBinary(url) {
  const res = await fetchWithRetry(url);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  await mkdir(FONT_DIR, { recursive: true });

  const coreRules = [];
  const cjkRules = [];
  for (const [family, query, note] of FAMILIES) {
    const url = `https://fonts.googleapis.com/css2?family=${query}&display=swap`;
    let css;
    try {
      const weights = query.slice(query.indexOf("@") + 1).split(";");
      css = await fetchCompleteCss(family, weights, () => fetchText(url));
    } catch (err) {
      console.error(
        `[fonts] could not fetch the CSS for ${family}: ${err.message}`,
      );
      process.exit(1);
    }

    // Each @font-face block, with the unicode-range that IS the subset.
    const faces = css.match(/@font-face\s*\{[^}]*\}/g) ?? [];
    const targetRules = CJK_FAMILIES.has(family) ? cjkRules : coreRules;
    let kept = 0;
    for (const face of faces) {
      const src = woff2UrlOf(face);
      if (!src) continue;
      const weight =
        (face.match(/font-weight:\s*([^;]+);/) ?? [])[1]?.trim() ?? "400";
      const style =
        (face.match(/font-style:\s*([^;]+);/) ?? [])[1]?.trim() ?? "normal";
      const range = (face.match(/unicode-range:\s*([^;]+);/) ?? [])[1]?.trim();

      const local = `${family.toLowerCase().replace(/ /g, "-")}-${weight}-${kept}.woff2`;
      const target = join(FONT_DIR, local);
      if (!(await exists(target))) {
        try {
          await writeFile(target, await fetchBinary(src));
        } catch (err) {
          console.error(`[fonts] could not fetch ${src}: ${err.message}`);
          process.exit(1);
        }
      }

      targetRules.push(
        "@font-face {\n" +
          `  font-family: '${family}';\n` +
          `  font-style: ${style};\n` +
          `  font-weight: ${weight};\n` +
          "  font-display: swap;\n" +
          `  src: url('/fonts/noto/${local}') format('woff2');\n` +
          (range ? `  unicode-range: ${range};\n` : "") +
          "}",
      );
      kept++;
    }
    console.log(`[fonts] ${family}: ${kept} faces  (${note})`);
  }

  const coreHeader = `/* ADR-003 — the self-hosted Noto core faces (Latin, Arabic, Devanagari, Thai).
 *
 * Generated by scripts/fetch_noto_fonts.mjs. Do not hand-edit.
 *
 * The four CJK families (Noto Sans SC/TC/JP/KR, ~1.24 MB of unicode-range
 * subsets) live in apps/web/public/fonts/noto-cjk.css so they are never
 * bundled into the render-blocking global.css stylesheet on every page.
 * Layout.astro loads /fonts/noto-cjk.css synchronously for zh/ja locales
 * and asynchronously for all other locales so CJK endonyms still render
 * cleanly without delaying first paint.
 */

`;
  const cjkHeader = `/* ADR-003 — the self-hosted Noto CJK faces (SC, TC, JP, KR).
 *
 * Generated by scripts/fetch_noto_fonts.mjs. Do not hand-edit.
 * Served statically from /fonts/noto-cjk.css and linked by Layout.astro.
 */

`;
  await writeFile(CSS_OUT, coreHeader + coreRules.join("\n") + "\n");
  await writeFile(CJK_CSS_OUT, cjkHeader + cjkRules.join("\n") + "\n");

  const files = await readdir(FONT_DIR);
  console.log(`[fonts] -> ${CSS_OUT} (${coreRules.length} faces)`);
  console.log(`[fonts] -> ${CJK_CSS_OUT} (${cjkRules.length} faces)`);
  console.log(`[fonts] -> ${FONT_DIR} (${files.length} files)`);
}

main().catch((err) => {
  console.error("[fonts] FAILED:", err);
  process.exit(1);
});
