#!/usr/bin/env node

/**
 * Screenshot the dish pages at 390 and 1440.
 *
 * A small local tool for the dish-page layout work: it captures the same
 * set of dishes at the same two widths, so a before/after pair can be
 * compared without hunting for the right browser settings.
 *
 * Usage:
 *   node scripts/shoot-dish-pages.mjs <outDir> [baseUrl] [dish,slug,...]
 *
 * A NOTE ON THE COVERS: the mock API serves no dish media, so the
 * page's cover image is a 404 and the page renders with a broken
 * image box in it. The screenshots are still usable -- the broken box
 * is where the cover sits -- but a PLACEHOLDER cover makes the
 * composition readable. Drop a WebP at
 * `apps/web/public/media/dishes/<slug>/cover-800w.webp` and
 * `cover-1536w.webp` and copy it into `dist/media/dishes/<slug>/`
 * after the build (the static server serves `dist/`, not `public/`).
 *
 * Use a PLACEHOLDER, never real dish media: a screenshot is a
 * measurement of the layout, and putting a different dish's
 * photograph in it would misrepresent the page.
 */

import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const outDir = process.argv[2] ?? "/tmp/dish-shots";
const baseUrl = process.argv[3] ?? "http://127.0.0.1:4599";
const slugs = (process.argv[4] ?? "moussaka-greek,nasi-goreng,baklava")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const WIDTHS = [
  { name: "390", width: 390, height: 844 },
  { name: "1440", width: 1440, height: 900 },
];

await mkdir(outDir, { recursive: true });

// The installed browser may be a different patch build than this
// Playwright expects, so an explicit path wins if it exists.
const CHROME =
  process.env.CHROME_PATH ??
  "/home/alex/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome";

// Chrome's NSS libraries are not installed system-wide here, so they are
// loaded from a local extraction. LD_LIBRARY_PATH must be set before the
// browser process starts.
const NSS_DIR = "/tmp/nsslibs/usr/lib/x86_64-linux-gnu";
if (existsSync(NSS_DIR)) {
  process.env.LD_LIBRARY_PATH = `${NSS_DIR}:${process.env.LD_LIBRARY_PATH ?? ""}`;
}

const browser = await chromium.launch(
  existsSync(CHROME) ? { executablePath: CHROME } : {},
);
const written = [];

for (const vp of WIDTHS) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();

  for (const slug of slugs) {
    const url = `${baseUrl}/dishes/${slug}/`;
    const res = await page.goto(url, {
      waitUntil: "networkidle",
      timeout: 60_000,
    });
    if (!res || !res.ok()) {
      console.error(
        `FAIL ${slug} @${vp.name}: ${res ? res.status() : "no response"}`,
      );
      continue;
    }
    // Give the lazy islands (map, related dishes) a moment to settle.
    await page.waitForTimeout(1200);

    const full = join(outDir, `${slug}-${vp.name}-full.png`);
    const fold = join(outDir, `${slug}-${vp.name}-fold.png`);
    await page.screenshot({ path: full, fullPage: true });
    await page.screenshot({ path: fold, fullPage: false });
    written.push(full, fold);
    console.log(`OK ${slug} @${vp.name} -> ${full}`);
  }

  await context.close();
}

await browser.close();
console.log(`\n${written.length} files written to ${outDir}`);
