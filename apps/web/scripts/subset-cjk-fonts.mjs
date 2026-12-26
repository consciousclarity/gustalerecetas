#!/usr/bin/env node
/**
 * Build-time per-page CJK @font-face subsetting.
 *
 * `public/fonts/noto-cjk.css` holds 1,371 unicode-range @font-face rules
 * (~1.2 MB raw, ~356 KB gzip) across Noto Sans SC, TC, JP, and KR.
 * Linking the whole stylesheet on every page forces every visitor to download
 * ~356 KB of CSS even on pages with zero or a handful of CJK characters.
 *
 * This script runs after `post-build.mjs` over `apps/web/dist/`:
 *   1. Parses `public/fonts/noto-cjk.css` once.
 *   2. For each built `.html` file, extracts the distinct CJK codepoints in
 *      its visible text.
 *   3. Pages with 0 CJK codepoints get no CJK @font-face rules at all.
 *   4. Pages with CJK codepoints get an inline `<style id="noto-cjk-subset">`
 *      containing only the matching @font-face rules, with each rule's
 *      `unicode-range` narrowed to the exact codepoints present on that page
 *      (still pointing at the exact same self-hosted `.woff2` files).
 *
 * Narrowing `unicode-range` to the page's characters keeps every page well
 * under 15 KB gzip (typically 0.2–4 KB gzip) while rendering the exact same
 * glyphs in the exact same Noto CJK font face.
 *
 * Dynamic CJK text inserted later via JavaScript (search results, map popups)
 * is handled by the tiny MutationObserver loader in `Layout.astro`, which
 * fetches `/fonts/noto-cjk.css` on demand only when a new CJK character
 * appears in the DOM.
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

export const CJK_SUBSET_PLACEHOLDER = "<!-- noto-cjk-subset -->";
export const CJK_SUBSET_STYLE_ID = "noto-cjk-subset";
export const CJK_SUBSET_MAX_GZIP_BYTES = 15 * 1024;

const FONT_FACE_RE = /@font-face\s*\{[^}]*\}/g;

/**
 * Parse `@font-face` blocks from `noto-cjk.css`.
 *
 * @param {string} css
 * @returns {Array<{ family: string, weight: number, style: string, src: string, ranges: Array<[number, number]> }>}
 */
export function parseFontFaceRules(css) {
  const rules = [];
  for (const match of css.matchAll(FONT_FACE_RE)) {
    const raw = match[0];
    const famMatch = raw.match(/font-family:\s*['"]([^'"]+)['"]/);
    const weightMatch = raw.match(/font-weight:\s*(\d+)/);
    const styleMatch = raw.match(/font-style:\s*([^;]+);/);
    const srcMatch = raw.match(/src:\s*([^;]+);/);
    const rangeMatch = raw.match(/unicode-range:\s*([^;]+);/);
    if (!famMatch || !srcMatch || !rangeMatch) continue;

    /** @type {Array<[number, number]>} */
    const ranges = [];
    for (const part of rangeMatch[1].split(",")) {
      const trimmed = part.trim().replace(/^U\+/i, "");
      if (!trimmed) continue;
      if (trimmed.includes("-")) {
        const [a, b] = trimmed.split("-");
        ranges.push([Number.parseInt(a, 16), Number.parseInt(b, 16)]);
      } else if (trimmed.includes("?")) {
        const lo = Number.parseInt(trimmed.replace(/\?/g, "0"), 16);
        const hi = Number.parseInt(trimmed.replace(/\?/g, "f"), 16);
        ranges.push([lo, hi]);
      } else {
        const cp = Number.parseInt(trimmed, 16);
        ranges.push([cp, cp]);
      }
    }
    if (ranges.length === 0) continue;

    rules.push({
      family: famMatch[1],
      weight: weightMatch ? Number(weightMatch[1]) : 400,
      style: styleMatch ? styleMatch[1].trim() : "normal",
      src: srcMatch[1].trim(),
      ranges,
    });
  }
  return rules;
}

/**
 * True when a Unicode codepoint belongs to a CJK / Kana / Hangul block
 * served by Noto Sans SC/TC/JP/KR (excluding Latin/ASCII/common punctuation
 * already covered by Noto Sans / Work Sans).
 *
 * @param {number} cp
 * @returns {boolean}
 */
export function isCjkCodePoint(cp) {
  return (
    (cp >= 0x1100 && cp <= 0x11ff) || // Hangul Jamo
    (cp >= 0x2e80 && cp <= 0x2eff) || // CJK Radicals Supplement
    (cp >= 0x2f00 && cp <= 0x2fdf) || // Kangxi Radicals
    (cp >= 0x3000 && cp <= 0x303f) || // CJK Symbols and Punctuation
    (cp >= 0x3040 && cp <= 0x309f) || // Hiragana
    (cp >= 0x30a0 && cp <= 0x30ff) || // Katakana
    (cp >= 0x3100 && cp <= 0x312f) || // Bopomofo
    (cp >= 0x3130 && cp <= 0x318f) || // Hangul Compatibility Jamo
    (cp >= 0x3190 && cp <= 0x31ff) || // Kanbun, Bopomofo Ext, CJK Strokes, Katakana Ext
    (cp >= 0x3200 && cp <= 0x33ff) || // Enclosed CJK, CJK Compatibility
    (cp >= 0x3400 && cp <= 0x4dbf) || // CJK Unified Ideographs Extension A
    (cp >= 0x4e00 && cp <= 0x9fff) || // CJK Unified Ideographs
    (cp >= 0xac00 && cp <= 0xd7af) || // Hangul Syllables
    (cp >= 0xf900 && cp <= 0xfaff) || // CJK Compatibility Ideographs
    (cp >= 0xfe30 && cp <= 0xfe4f) || // CJK Compatibility Forms
    (cp >= 0xff00 && cp <= 0xffef) || // Halfwidth and Fullwidth Forms
    (cp >= 0x20000 && cp <= 0x2fa1f) // CJK Extensions B–G & Compat Ideographs Supp
  );
}

/**
 * Decode numeric HTML character references so entity-encoded CJK is detected.
 *
 * @param {string} text
 * @returns {string}
 */
function decodeNumericEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) && cp <= 0x10ffff
        ? String.fromCodePoint(cp)
        : "";
    })
    .replace(/&#([0-9]+);/g, (_, dec) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) && cp <= 0x10ffff
        ? String.fromCodePoint(cp)
        : "";
    });
}

/**
 * Extract the set of distinct CJK codepoints present in visible HTML text.
 *
 * @param {string} html
 * @returns {Set<number>}
 */
export function extractCjkCodePoints(html) {
  const stripped = decodeNumericEntities(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " "),
  );
  /** @type {Set<number>} */
  const cps = new Set();
  for (const ch of stripped) {
    const cp = ch.codePointAt(0);
    if (cp !== undefined && isCjkCodePoint(cp)) {
      cps.add(cp);
    }
  }
  return cps;
}

/**
 * Format sorted codepoints into a compact CSS `unicode-range` list.
 *
 * @param {number[]} cps
 * @returns {string}
 */
function formatNarrowRanges(cps) {
  const sorted = [...cps].sort((a, b) => a - b);
  const parts = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      parts.push(
        start === prev
          ? `U+${start.toString(16)}`
          : `U+${start.toString(16)}-${prev.toString(16)}`,
      );
      start = sorted[i];
      prev = sorted[i];
    }
  }
  parts.push(
    start === prev
      ? `U+${start.toString(16)}`
      : `U+${start.toString(16)}-${prev.toString(16)}`,
  );
  return parts.join(",");
}

/**
 * Build a minimal `@font-face` CSS string covering only `codePoints`.
 *
 * @param {Set<number>} codePoints
 * @param {ReturnType<typeof parseFontFaceRules>} rules
 * @returns {{ css: string, ruleCount: number }}
 */
export function buildNarrowSubsetCss(codePoints, rules) {
  if (codePoints.size === 0) return { css: "", ruleCount: 0 };
  const cpArr = [...codePoints];
  const out = [];
  for (const rule of rules) {
    const hitCps = [];
    for (const cp of cpArr) {
      for (const [lo, hi] of rule.ranges) {
        if (cp >= lo && cp <= hi) {
          hitCps.push(cp);
          break;
        }
      }
    }
    if (hitCps.length > 0) {
      out.push(
        `@font-face{font-family:'${rule.family}';font-style:${rule.style};font-weight:${rule.weight};font-display:swap;src:${rule.src};unicode-range:${formatNarrowRanges(hitCps)};}`,
      );
    }
  }
  return { css: out.join(""), ruleCount: out.length };
}

/**
 * Inject (or omit) the narrowed CJK `@font-face` subset for a single HTML document.
 *
 * @param {string} html
 * @param {ReturnType<typeof parseFontFaceRules>} rules
 */
export function injectCjkSubsetIntoHtml(html, rules) {
  // Remove any previously injected subset so the transform is idempotent.
  const cleaned = html.replace(
    new RegExp(
      `<style\\s+id="${CJK_SUBSET_STYLE_ID}">[\\s\\S]*?<\\/style>`,
      "g",
    ),
    CJK_SUBSET_PLACEHOLDER,
  );
  const codePoints = extractCjkCodePoints(cleaned);
  const { css, ruleCount } = buildNarrowSubsetCss(codePoints, rules);
  const replacement = css
    ? `<style id="${CJK_SUBSET_STYLE_ID}">${css}</style>`
    : "";

  let nextHtml;
  if (cleaned.includes(CJK_SUBSET_PLACEHOLDER)) {
    nextHtml = cleaned.replace(CJK_SUBSET_PLACEHOLDER, replacement);
  } else if (replacement && cleaned.includes("</head>")) {
    nextHtml = cleaned.replace("</head>", `${replacement}</head>`);
  } else {
    nextHtml = cleaned;
  }

  return {
    html: nextHtml,
    cjkCharCount: codePoints.size,
    ruleCount,
    subsetBytes: Buffer.byteLength(css, "utf8"),
    subsetGzipBytes: css ? gzipSync(css).length : 0,
  };
}

async function listHtmlFiles(dir) {
  const out = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await listHtmlFiles(full)));
    } else if (entry.isFile() && entry.name.endsWith(".html")) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Subset CJK `@font-face` rules across every HTML file in `distDir`.
 *
 * @param {string} distDir
 * @param {string} cjkCssPath
 */
export async function subsetDistCjkFonts(distDir, cjkCssPath) {
  const cjkCss = await readFile(cjkCssPath, "utf8");
  const rules = parseFontFaceRules(cjkCss);
  if (rules.length === 0) {
    throw new Error(`No @font-face rules parsed from ${cjkCssPath}`);
  }

  const files = await listHtmlFiles(distDir);
  let pagesWithCjk = 0;
  let pagesWithoutCjk = 0;
  let maxGzipBytes = 0;
  let maxGzipPage = "";

  for (const file of files) {
    const html = await readFile(file, "utf8");
    const result = injectCjkSubsetIntoHtml(html, rules);
    if (result.html !== html) {
      await writeFile(file, result.html, "utf8");
    }
    if (result.cjkCharCount > 0) {
      pagesWithCjk++;
      if (result.subsetGzipBytes > maxGzipBytes) {
        maxGzipBytes = result.subsetGzipBytes;
        maxGzipPage = relative(distDir, file);
      }
    } else {
      pagesWithoutCjk++;
    }
  }

  return {
    totalPages: files.length,
    pagesWithCjk,
    pagesWithoutCjk,
    maxGzipBytes,
    maxGzipPage,
  };
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const distDir = fileURLToPath(new URL("../dist/", import.meta.url));
  const cjkCssPath = fileURLToPath(
    new URL("../public/fonts/noto-cjk.css", import.meta.url),
  );
  const summary = await subsetDistCjkFonts(distDir, cjkCssPath);
  console.log(
    `[subset-cjk-fonts] ${summary.totalPages} HTML pages processed: ` +
      `${summary.pagesWithoutCjk} without CJK (0 B), ` +
      `${summary.pagesWithCjk} with CJK subset (max ${(summary.maxGzipBytes / 1024).toFixed(2)} KB gzip on ${summary.maxGzipPage})`,
  );
  if (summary.maxGzipBytes > CJK_SUBSET_MAX_GZIP_BYTES) {
    console.error(
      `[subset-cjk-fonts] FAILED: ${summary.maxGzipPage} exceeded ${(CJK_SUBSET_MAX_GZIP_BYTES / 1024).toFixed(0)} KB gzip budget ` +
        `(${(summary.maxGzipBytes / 1024).toFixed(2)} KB)`,
    );
    process.exit(1);
  }
}
