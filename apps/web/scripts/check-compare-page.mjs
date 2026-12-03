#!/usr/bin/env node

/**
 * Check the COMPARISON page.
 *
 * The comparison is the first page on the site whose CONTENT IS FETCHED
 * AT RUNTIME, in the browser. Every other page is baked at build time,
 * so a build that is green has already seen the page's data. The
 * comparison's data is NOT in the build: the island fetches
 * `/api/compare` when it hydrates.
 *
 * That makes this page able to fail in a way no other page can, and it
 * makes this script necessary. A green build proves the island's SHELL
 * compiled; it does not prove the island can fetch an answer, render
 * it, or that the answer it fetched was the answer it expected.
 *
 * So this script checks, for the page at 390px and 1440px:
 *
 *   1. AXE VIOLATIONS -- the same WCAG tags the dish pages are held to.
 *   2. CONSOLE ERRORS -- a React error in the island shows up here and
 *      nowhere else.
 *   3. NETWORK FAILURES -- a 404 on `/api/compare` is a silent blank
 *      page; it is NOT a console error.
 *   4. THE ANSWER ITSELF -- the page must actually show a verdict for
 *      the requested pair, not just an empty shell.
 *   5. A SCREENSHOT -- for the visual review.
 *
 * Usage:
 *   node scripts/check-compare-page.mjs <baseUrl> [pair,...]
 *
 * A pair is "a,b" -- two dish slugs.
 */

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4599";

// A pair is "a,b" -- two dish slugs -- and the PAIRS are separated by
// SEMICOLONS, not commas: a comma already separates the two slugs
// inside a pair, so splitting the whole argument on commas would
// shred every pair into single slugs and check nothing.
//
//   node scripts/check-compare-page.mjs <baseUrl> "tom-yum,laksa;chongqing-hot-pot,laksa"
//
const pairs = (process.argv[3] ?? "tom-yum,laksa;chongqing-hot-pot,laksa")
  .split(";")
  .map((s) => s.trim())
  .filter(Boolean);

const AXE_PATH =
  process.env.AXE_PATH ??
  "/home/alex/projects/gustale.com/node_modules/axe-core/axe.min.js";

// The installed browser is 1255; the default in `axe-dish-pages.mjs`
// still says 1254, and a path that does not exist makes Playwright
// fall back to the headless shell, which carries no NSS libraries and
// dies with `libnspr4.so: cannot open shared object file`.
const CHROME =
  process.env.CHROME_PATH ??
  "/home/alex/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";

const SHOT_DIR =
  process.env.SHOT_DIR ?? "/home/alex/.hermes/cache/scratch/compare-shots";

const NSS_DIR = "/tmp/nsslibs/usr/lib/x86_64-linux-gnu";
if (existsSync(NSS_DIR)) {
  process.env.LD_LIBRARY_PATH = `${NSS_DIR}:${process.env.LD_LIBRARY_PATH ?? ""}`;
}

if (!existsSync(AXE_PATH)) {
  console.error(`axe not found at ${AXE_PATH}`);
  process.exit(2);
}
const axeSource = readFileSync(AXE_PATH, "utf8");

mkdirSync(SHOT_DIR, { recursive: true });

const browser = await chromium.launch(
  existsSync(CHROME) ? { executablePath: CHROME } : {},
);

let totalViolations = 0;
let totalConsoleErrors = 0;
let totalNetworkFailures = 0;
let totalMissingAnswers = 0;
let totalEnvFailures = 0;

/**
 * THE ENVIRONMENT'S OWN 404s.
 *
 * The local static server does not serve the site's media or its
 * unhashed font names:
 *
 *   - `/media/dishes/<slug>/cover-*.webp` is served from MinIO in
 *     production, and `dist/media` does not exist in a local build.
 *   - `/fonts/noto/noto-sans-400-*.woff2` is the PRE-HASH name that the
 *     CSS requests; `dist/fonts` holds hashed names instead.
 *
 * Both of these fail identically on an ORDINARY dish page -- measured
 * with the same browser against the same server, `/dishes/tom-yum/`
 * reports the same font 404 and the same media 404, and `/compare/`
 * actually reports FEWER failures than a dish page does.
 *
 * That measurement is `scripts/check-env-baseline.mjs`, which loads an
 * ordinary dish page and `/compare` side by side and prints both. It
 * is the evidence for the claim above; this file only applies it.
 *
 * So they are not `/compare` defects, and counting them as defects
 * would mean this check can never be green locally. They are listed
 * separately, and the exit code is decided by the REAL failures.
 */
function isEnvironmental(url) {
  return (
    /\/media\/dishes\//.test(url) ||
    /\/fonts\/noto\//.test(url) ||
    /\/media\//.test(url)
  );
}

/** Split a failure line into its url, so it can be classified. */
function failureUrl(line) {
  const m = line.match(/https?:\/\/\S+/);
  return m ? m[0] : line;
}

for (const width of [390, 1440]) {
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const networkFailures = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    consoleErrors.push(`pageerror: ${err.message}`);
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      networkFailures.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on("requestfailed", (req) => {
    networkFailures.push(`FAILED ${req.url()} :: ${req.failure()?.errorText}`);
  });

  for (const pair of pairs) {
    const [slugA, slugB] = pair.split(",").map((s) => s.trim());
    if (!slugA || !slugB) continue;

    const url = `${baseUrl}/compare/?a=${encodeURIComponent(slugA)}&b=${encodeURIComponent(slugB)}`;

    consoleErrors.length = 0;
    networkFailures.length = 0;

    await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 });
    // The island fetches on hydration; give it room to land.
    await page.waitForTimeout(1200);

    // ── AXE ────────────────────────────────────────────────────────
    await page.addScriptTag({ content: axeSource });
    const violations = await page.evaluate(async () => {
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

    // ── DID THE ISLAND ACTUALLY ANSWER? ───────────────────────────
    //
    // A page that renders its shell and then fails to fetch is
    // indistinguishable from a page that is still loading, unless the
    // check reads the DOM. The verdict heading is the answer.
    const answer = await page.evaluate(() => {
      const heading = document.querySelector("#compare-verdict-heading");
      const error = document.querySelector(".compare-result__error");
      const loading = document.querySelector(".compare-result__loading");
      const verdictEl = document.querySelector(".compare-verdict");
      const columns = document.querySelectorAll(".compare-columns > *").length;
      return {
        verdictHeading: heading?.textContent?.trim() ?? null,
        verdictKind: verdictEl?.className ?? null,
        error: error?.textContent?.trim() ?? null,
        stillLoading: Boolean(loading),
        columns,
        bodyText: document.body.textContent?.length ?? 0,
      };
    });

    const hasAnswer = Boolean(answer.verdictHeading) && !answer.error;

    console.log(`\n=== /compare ${slugA} vs ${slugB} @ ${width}px ===`);
    console.log(
      `  verdict: ${answer.verdictHeading ?? "(none)"} | columns: ${answer.columns} | text: ${answer.bodyText} chars`,
    );
    if (answer.error) console.log(`  PAGE ERROR: ${answer.error}`);
    if (answer.stillLoading) console.log("  STILL LOADING after 1.2s");

    if (!hasAnswer) {
      totalMissingAnswers += 1;
      console.log("  [FAIL] the island did not render an answer");
    }

    if (violations.length === 0) {
      console.log("  axe: 0 violations");
    }
    for (const v of violations) {
      console.log(`  axe [${v.impact}] ${v.id}: ${v.help}`);
      for (const n of v.nodes) console.log(`      ${n.target} :: ${n.summary}`);
    }
    totalViolations += violations.length;

    // The console errors are the BROWSER's rendering of the network
    // failures, so they are classified the same way: a 404 for a font
    // or a media file is the environment's, not the page's.
    const realConsole = consoleErrors.filter(
      (e) =>
        !isEnvironmental(failureUrl(e)) &&
        !e.includes("Failed to load resource"),
    );
    const envConsole = consoleErrors.filter((e) => !realConsole.includes(e));
    totalEnvFailures += envConsole.length;
    const realNetwork = networkFailures.filter(
      (f) => !isEnvironmental(failureUrl(f)),
    );
    const envNetwork = networkFailures.filter((f) => !realNetwork.includes(f));

    if (realConsole.length === 0) {
      console.log("  console: 0 errors");
    }
    for (const e of realConsole) console.log(`  console ERROR: ${e}`);
    totalConsoleErrors += realConsole.length;

    if (realNetwork.length === 0) {
      console.log("  network: 0 failures");
    }
    for (const f of realNetwork) console.log(`  network FAILURE: ${f}`);
    totalNetworkFailures += realNetwork.length;

    // The environment's own 404s, listed so they are not hidden --
    // they are simply not this page's defects.
    if (envNetwork.length > 0) {
      console.log(
        `  (environment 404s, same on an ordinary dish page: ${envNetwork.length})`,
      );
    }
    totalEnvFailures += envNetwork.length;

    const shot = `${SHOT_DIR}/compare-${slugA}-vs-${slugB}-${width}.png`;
    await page.screenshot({ path: shot, fullPage: true });
    console.log(`  shot: ${shot}`);
  }

  await context.close();
}

await browser.close();

console.log("\n──────────────── SUMMARY ────────────────");
console.log(`axe violations:      ${totalViolations}`);
console.log(`console errors:      ${totalConsoleErrors}`);
console.log(`network failures:    ${totalNetworkFailures}`);
console.log(`missing answers:     ${totalMissingAnswers}`);
console.log(
  `environment 404s:    ${totalEnvFailures} (fonts + media, same on an ordinary dish page)`,
);

const clean =
  totalViolations === 0 &&
  totalConsoleErrors === 0 &&
  totalNetworkFailures === 0 &&
  totalMissingAnswers === 0;

console.log(clean ? "COMPARE_PAGE_OK=1" : "COMPARE_PAGE_FAILED=1");
process.exit(clean ? 0 : 1);
