#!/usr/bin/env node
/**
 * THE COVER-PLACEHOLDER CONTRAST CHECK.
 *
 * WHY THIS EXISTS
 * ---------------
 * `--paper-2` was undefined, so `.dish-cover__frame` and
 * `.dish-cover__mark` -- the placeholder for a dish with NO photograph
 * -- fell back to the literal `#f1ece4`. This change makes them use
 * `--bg` (`#f6f1e7`) instead.
 *
 * That is a COLOUR CHANGE, not just a rename, and the coverless
 * placeholder is exactly the place a contrast regression would hide:
 * the cover code (the two-letter dish mark) sits on that ground, and
 * it is small.
 *
 * The Phase D axe gate covers the dish pages, but it runs on the pages
 * that have a PHOTOGRAPH. The coverless case -- `tacos-al-pastor` --
 * IS in the fixture, and this check measures the ACTUAL rendered
 * colours rather than trusting the token names.
 *
 * It measures the computed background and foreground of the element
 * and its text, so it proves what the BROWSER painted, not what the
 * CSS said.
 *
 * Usage:
 *   BASE_URL=http://127.0.0.1:4356 node scripts/hermes/check-cover-placeholder-contrast.mjs
 */
import { existsSync, readFileSync } from "node:fs";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4356";

// The coverless dishes in the fixture. Each of them renders the
// placeholder rather than a photograph.
const PAGES = ["tacos-al-pastor", "century-egg-tofu", "beyaynetu"];
const WIDTHS = [320, 390, 768, 1280];

const CHROME =
  process.env.CHROME_PATH ??
  "/home/alex/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome";
const NSS_DIR = "/tmp/nsslibs/usr/lib/x86_64-linux-gnu";
if (existsSync(NSS_DIR)) {
  process.env.LD_LIBRARY_PATH = `${NSS_DIR}:${process.env.LD_LIBRARY_PATH ?? ""}`;
}

function relativeLuminance([r, g, b]) {
  const ch = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

function contrastRatio(fg, bg) {
  const a = relativeLuminance(fg);
  const b = relativeLuminance(bg);
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

const browser = await chromium.launch(
  existsSync(CHROME) ? { executablePath: CHROME } : {},
);
const page = await browser.newPage();

let failures = 0;
const measured = [];

for (const slug of PAGES) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const res = await page.goto(`${BASE_URL}/dishes/${slug}/`, {
      waitUntil: "domcontentloaded",
      timeout: 45000,
    });
    if (!res || res.status() >= 400) {
      console.log(
        `  -- ${slug} at ${width}px -- the page did not load (${res?.status()})`,
      );
      failures++;
      continue;
    }
    await page.waitForTimeout(600);

    // The cover code's own text colour, and the ground it is painted on.
    const found = await page.evaluate(() => {
      const parse = (c) => {
        const m = c.match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        const parts = m[1].split(",").map((p) => parseFloat(p.trim()));
        return parts.length > 3 && parts[3] === 0 ? null : parts.slice(0, 3);
      };
      const groundOf = (el) => {
        let node = el;
        while (node) {
          const bg = getComputedStyle(node).backgroundColor;
          if (bg && !/rgba\(0, 0, 0, 0\)|transparent/.test(bg)) {
            const c = parse(bg);
            if (c) return c;
          }
          node = node.parentElement;
        }
        return parse(getComputedStyle(document.body).backgroundColor);
      };
      const code = document.querySelector(".dish-cover__code");
      const frame = document.querySelector(".dish-cover__frame");
      const mark = document.querySelector(".dish-cover__mark");
      if (!code) return { code: null };
      const codeStyle = getComputedStyle(code);
      const fg = parse(codeStyle.color);
      const bg = groundOf(code);
      return {
        code: {
          fg,
          bg,
          text: codeStyle.color,
          fontSize: parseFloat(codeStyle.fontSize),
          fontWeight: codeStyle.fontWeight,
          frameBg: frame ? getComputedStyle(frame).backgroundColor : null,
          markBg: mark ? getComputedStyle(mark).backgroundColor : null,
        },
      };
    });

    if (!found.code) {
      // The dish has a photograph, so there is no placeholder to check.
      continue;
    }

    const { fg, bg, fontSize, fontWeight } = found.code;
    if (!fg || !bg) {
      console.log(`  -- ${slug} at ${width}px -- could not read the colours`);
      failures++;
      continue;
    }
    const ratio = contrastRatio(fg, bg);
    // Large text: >= 24px, or >= 18.66px when bold.
    const isLarge =
      fontSize >= 24 || (fontSize >= 18.66 && Number(fontWeight) >= 700);
    const threshold = isLarge ? 3.0 : 4.5;
    const ok = ratio >= threshold;
    if (!ok) failures++;

    measured.push({ slug, width, ratio, fontSize, fontWeight, threshold, ok });
    console.log(
      `  -- ${slug} at ${width}px -- the cover code is ${ratio.toFixed(2)}:1 ` +
        `(${fontSize}px/${fontWeight}, the threshold is ${threshold}) ${ok ? "OK" : "FAILED"}`,
    );
  }
}

await browser.close();

console.log("");
if (failures > 0) {
  console.log(
    `THE COVER-PLACEHOLDER CONTRAST CHECK FAILED -- ${failures} violation(s)`,
  );
  for (const m of measured.filter((m) => !m.ok)) {
    console.log(
      `  ${m.slug} at ${m.width}px -- ${m.ratio.toFixed(2)}:1, needs ${m.threshold}:1`,
    );
  }
  process.exit(1);
}
console.log(
  `THE COVER-PLACEHOLDER CONTRAST CHECK PASSED -- ${measured.length} measurements, 0 violations`,
);
