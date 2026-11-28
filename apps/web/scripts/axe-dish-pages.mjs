#!/usr/bin/env node

/**
 * Run axe over the dish pages.
 *
 * The build gate requires 0 axe violations on the dish page, so this is
 * the check that has to stay green through the layout work.
 *
 * Usage:
 *   node scripts/axe-dish-pages.mjs <baseUrl> [slug,...]
 */

import { existsSync, readFileSync } from "node:fs";
import { chromium } from "playwright";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4599";
const slugs = (process.argv[3] ?? "moussaka-greek,nasi-goreng,baklava")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const AXE_PATH =
  process.env.AXE_PATH ??
  "/home/alex/projects/gustale.com/node_modules/axe-core/axe.min.js";

const CHROME =
  process.env.CHROME_PATH ??
  "/home/alex/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome";
const NSS_DIR = "/tmp/nsslibs/usr/lib/x86_64-linux-gnu";
if (existsSync(NSS_DIR)) {
  process.env.LD_LIBRARY_PATH = `${NSS_DIR}:${process.env.LD_LIBRARY_PATH ?? ""}`;
}

const axeSource = readFileSync(AXE_PATH, "utf8");

const browser = await chromium.launch(
  existsSync(CHROME) ? { executablePath: CHROME } : {},
);

let total = 0;

for (const width of [390, 1440]) {
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();

  for (const slug of slugs) {
    // A slug may be a bare dish slug ("moussaka-greek") or a path from
    // the site root ("es/dishes/moussaka-greek"), so the localised page
    // can be checked with the same script.
    const url = slug.includes("/")
      ? `${baseUrl}/${slug}/`
      : `${baseUrl}/dishes/${slug}/`;
    await page.goto(url, {
      waitUntil: "networkidle",
      timeout: 60_000,
    });
    await page.waitForTimeout(800);
    await page.addScriptTag({ content: axeSource });

    const result = await page.evaluate(async () => {
      // @ts-expect-error -- injected by axe
      const r = await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      });
      return r.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.slice(0, 3).map((n) => ({
          target: n.target.join(" "),
          summary: (n.failureSummary ?? "").split("\n").slice(0, 3).join(" | "),
        })),
      }));
    });

    console.log(`\n=== ${slug} @ ${width}px ===`);
    if (result.length === 0) {
      console.log("  0 violations");
    }
    for (const v of result) {
      console.log(`  [${v.impact}] ${v.id}: ${v.help}`);
      for (const n of v.nodes) console.log(`      ${n.target} :: ${n.summary}`);
    }
    total += result.length;
  }

  await context.close();
}

await browser.close();
console.log(`\nTOTAL VIOLATIONS: ${total}`);
process.exit(total === 0 ? 0 : 1);
