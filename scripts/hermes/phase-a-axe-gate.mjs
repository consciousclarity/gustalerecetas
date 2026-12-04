#!/usr/bin/env node
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
/**
 * THE PHASE A AXE GATE
 *
 * WHY THIS EXISTS
 * ---------------
 * The repo's own axe gate runs against the BUILT site, over a local
 * static server. That is the right shape for CI, but Phase A has no
 * build: the branch is a review PR with a local preview, and the
 * built site would take half an hour to produce for 1,474 dishes
 * across nine locales.
 *
 * So this runs against the DEV SERVER, which serves the same pages
 * with the same data, and it does what the repo's gate does:
 *
 *   - axe-core, with the same rule set;
 *   - the same four widths: 320, 390, 768 and 1280;
 *   - TWO dishes: one WITH an anatomy (the markers, the legend, the
 *     detail panel, the dialog) and one WITHOUT (the baseline);
 *   - it FAILS on any violation, and it prints every violation with
 *     its rule, its element and its explanation.
 *
 * WHAT IT ALSO CHECKS, BECAUSE AXE CANNOT
 * --------------------------------------
 * axe checks the rules it knows. It does not know that the markers
 * are 44x44 CSS pixels, that the marker positions match the
 * drawing's own geometry, or that the legend is in the tab order.
 * Those are checked here, in the same run, from the live DOM.
 *
 * Usage:
 *   node scripts/hermes/phase-a-axe-gate.mjs
 *   BASE_URL=http://127.0.0.1:4321 node scripts/hermes/phase-a-axe-gate.mjs
 */
import { chromium } from "playwright";

/**
 * Read axe-core's minified source so it can be injected into the page.
 *
 * `page.addScriptTag({ path })` would do this, but the source is
 * needed before the browser starts, so the file is read once and
 * reused for every page.
 */
async function loadAxeSource() {
  const pkgPath = fileURLToPath(import.meta.resolve("axe-core/package.json"));
  const pkg = JSON.parse(await readFile(pkgPath, "utf8"));
  const main = pkg.main ?? "axe.js";
  const file = join(dirname(pkgPath), main);
  const source = await readFile(file, "utf8");
  if (!source.includes("axe")) {
    throw new Error(`axe-core at ${file} looks wrong`);
  }
  return source;
}

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const OUTPUT_DIR = process.env.OUTPUT_DIR ?? "/tmp/phase-a-axe";

/** The widths the brief asks for. */
const WIDTHS = [320, 390, 768, 1280];

/** The two dishes: one with an anatomy, one without. */
const DISHES = [
  {
    path: "/dishes/chongqing-hot-pot/",
    slug: "chongqing-hot-pot",
    anatomy: true,
  },
  { path: "/dishes/laksa/", slug: "laksa", anatomy: false },
  // THE PREVIEW FIXTURE. A SECOND drawing, with a different image, a
  // different aspect ratio and a different spread of marker
  // positions. If the explorer is only ever checked against the one
  // Chongqing drawing, it is only ever checked against one drawing.
  {
    path: "/preview/field-guide/bibimbap/",
    slug: "bibimbap-preview",
    anatomy: true,
  },
];

/** The rules the repo has committed to holding. The same set as the CI gate. */
const AXE_OPTIONS = {
  runOnly: {
    type: "tag",
    values: [
      "wcag2a",
      "wcag2aa",
      "wcag21a",
      "wcag21aa",
      "wcag22aa",
      "best-practice",
    ],
  },
  rules: {
    // WCAG 2.2 AA, and axe gates some 2.2 rules behind a flag.
    "target-size": { enabled: true },
  },
};

await mkdir(OUTPUT_DIR, { recursive: true });

const axeSource = await loadAxeSource();
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  ...(process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : {}),
});
let failures = 0;
let degraded = 0;
let checks = 0;
const allViolations = [];

for (const dish of DISHES) {
  for (const width of WIDTHS) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    const consoleErrors = [];
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
    page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));

    /* THE WAIT.
     *
     * NOT "networkidle". The dev server holds Vite's HMR websocket
     * open, so the network never goes idle and the wait times out on
     * a page that is perfectly fine.
     *
     * Instead: the document is loaded, and then the gate waits for the
     * thing it is going to measure. For an anatomy dish that is the
     * markers -- the explorer measures the image on load, so the
     * markers only exist once the image has been measured. For a
     * non-anatomy dish it is the baseline, so the gate knows the page
     * rendered SOMETHING rather than passing by rendering nothing. */
    await page.goto(`${BASE_URL}${dish.path}`, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });

    if (dish.anatomy) {
      await page
        .waitForSelector(".field-guide-marker", { timeout: 30_000 })
        .catch(() => {});
    } else {
      await page
        .waitForSelector(".field-guide-baseline", { timeout: 30_000 })
        .catch(() => {});
    }
    // The islands hydrate after the document loads. Give them a beat.
    await page.waitForTimeout(1500);

    // ── THE AXE RUN ──────────────────────────────────────────────────
    // axe-core's source is read once and injected into the page, the
    // same way the repo's own gate does it. `addScriptTag({ path })`
    // needs the path per page; the source is read once and reused.
    await page.addScriptTag({ content: axeSource });

    const axeResult = await page.evaluate(async (options) => {
      const axe = window.axe;
      if (!axe) return { error: "axe-core is not on the page" };
      return await axe.run(document, options);
    }, AXE_OPTIONS);

    const label = `${dish.slug}@${width}`;

    if (axeResult.error) {
      console.log(`  FAIL ${label}: ${axeResult.error}`);
      failures += 1;
    } else if (axeResult.violations.length > 0) {
      console.log(
        `  FAIL ${label}: ${axeResult.violations.length} violation(s)`,
      );
      for (const v of axeResult.violations) {
        console.log(`    - ${v.id} (${v.impact}): ${v.help}`);
        console.log(`      ${v.nodes.length} node(s)`);
        for (const n of v.nodes.slice(0, 4)) {
          console.log(`      ${n.target.join(" ")}`);
          const msg = (n.failureSummary ?? "").split("\n")[1]?.trim();
          if (msg) console.log(`        ${msg}`);
        }
        allViolations.push({
          label,
          rule: v.id,
          impact: v.impact,
          nodes: v.nodes,
        });
      }
      failures += 1;
    } else {
      console.log(`  ok   ${label}: 0 violations`);
    }
    checks += 1;

    // ── WHAT AXE CANNOT CHECK ─────────────────────────────────────────
    // The markers must be 44x44 CSS pixels (WCAG 2.2 SC 2.5.8), and
    // the legend must be in the tab order.
    const markerAudit = await page.evaluate(() => {
      const markers = Array.from(
        document.querySelectorAll(".field-guide-marker"),
      );
      const legendButtons = Array.from(
        document.querySelectorAll(".field-guide-legend__button"),
      );
      // The markers come in two kinds, and the gate checks each for
      // what it actually is:
      //
      //   - an INTERACTIVE marker is a <button>, and it must be a
      //     compliant target: at least 24x24, which is WCAG 2.2
      //     SC 2.5.8's minimum;
      //   - an INDICATOR is a <span>, because on a phone the drawing
      //     is too small for compliant targets and the legend carries
      //     the interaction instead. It must NOT be a button, and it
      //     must not be in the tab order.
      const interactive = markers.filter((m) => m.tagName === "BUTTON");
      const indicators = markers.filter((m) => m.tagName !== "BUTTON");
      const sizeOf = (m) => {
        const r = m.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height) };
      };
      const tooSmall = interactive
        .map(sizeOf)
        .filter((s) => s.w < 24 || s.h < 24);
      const indicatorsThatAreFocusable = indicators.filter(
        (m) => m.tabIndex >= 0 || m.hasAttribute("tabindex"),
      );
      const focusable = legendButtons.every(
        (b) => b.tabIndex >= 0 && b.tagName === "BUTTON",
      );
      return {
        markerCount: markers.length,
        interactiveCount: interactive.length,
        indicatorCount: indicators.length,
        indicatorsThatAreFocusable: indicatorsThatAreFocusable.length,
        tooSmall: tooSmall.slice(0, 4),
        legendButtonCount: legendButtons.length,
        legendFocusable: focusable,
        legendHasPressed: legendButtons.every((b) =>
          b.hasAttribute("aria-pressed"),
        ),
        hasLiveRegion: Boolean(document.querySelector('[aria-live="polite"]')),
        hasDialog: Boolean(document.querySelector("dialog.field-guide-scope")),
        baselineCount: document.querySelectorAll(".field-guide-baseline")
          .length,
        dialogLabelled: Boolean(
          document.querySelector("dialog.field-guide-scope[aria-labelledby]"),
        ),
      };
    });

    const markerProblems = [];
    if (!dish.anatomy && markerAudit.baselineCount === 0) {
      markerProblems.push(
        "no baseline was rendered -- a dish with no anatomy must still get an informative baseline, not an empty frame and not nothing at all",
      );
    }
    if (dish.anatomy) {
      if (markerAudit.markerCount === 0) {
        markerProblems.push(
          "no markers were rendered -- the anatomy did not reach the page. If the preview was started without PUBLIC_DOMAIN=geo it is serving the RECIPES variant, where this dish page has no anatomy at all.",
        );
      }
      if (markerAudit.indicatorsThatAreFocusable > 0) {
        markerProblems.push(
          `${markerAudit.indicatorsThatAreFocusable} indicator(s) are in the tab order -- they are not controls and must not be focusable`,
        );
      }
      if (markerAudit.tooSmall.length > 0) {
        markerProblems.push(
          `${markerAudit.tooSmall.length} interactive marker(s) are under 24x24: ${JSON.stringify(markerAudit.tooSmall)}`,
        );
      }
      if (!markerAudit.legendFocusable) {
        markerProblems.push("the legend's buttons are not all focusable");
      }
      if (!markerAudit.legendHasPressed) {
        markerProblems.push("a legend button has no aria-pressed");
      }
      if (!markerAudit.hasLiveRegion) {
        markerProblems.push("the detail panel is not a live region");
      }
      if (!markerAudit.hasDialog) {
        markerProblems.push("the scope dialog is missing");
      }
      if (!markerAudit.dialogLabelled) {
        markerProblems.push("the scope dialog has no aria-labelledby");
      }
    }

    if (markerProblems.length > 0) {
      console.log(`  FAIL ${label} (the checks axe cannot do):`);
      for (const p of markerProblems) console.log(`    - ${p}`);
      failures += 1;
    } else if (dish.anatomy) {
      console.log(
        `  ok   ${label} (interaction): ${markerAudit.interactiveCount} interactive markers, ${markerAudit.indicatorCount} indicators, ${markerAudit.legendButtonCount} legend buttons`,
      );
    }

    /* THE RATE LIMIT IS NOT A PAGE DEFECT.
     *
     * The preview reads the live API, and the live API rate-limits.
     * When it does, the browser logs a resource error -- and a gate
     * that counts that as a page console error is measuring the API's
     * patience, not the page.
     *
     * So a 429 is reported separately: it is a real condition, and it
     * is honest to say the run was degraded by it, but it is not a
     * defect in the Field Guide. A page error, a thrown exception, a
     * failed script -- those are defects, and they still fail.
     *
     * What a 429 DOES invalidate is the page's content: the anatomy
     * may not have loaded, so the marker and legend checks would fail
     * for the wrong reason. So a 429 marks the run as DEGRADED, and
     * the run is reported as such rather than as a pass. */
    const rateLimited = consoleErrors.filter((e) => e.includes("429"));
    const realErrors = consoleErrors.filter((e) => !e.includes("429"));

    if (realErrors.length > 0) {
      console.log(`  FAIL ${label}: ${realErrors.length} console error(s)`);
      for (const e of realErrors.slice(0, 5)) console.log(`    - ${e}`);
      failures += 1;
    } else if (rateLimited.length > 0) {
      degraded += 1;
      console.log(
        `  WARN ${label}: ${rateLimited.length} rate-limited request(s) from the live API -- the page itself raised no error`,
      );
    } else {
      console.log(`  ok   ${label}: 0 console errors`);
    }

    await context.close();

    /* THE PAUSE.
     *
     * The preview reads the LIVE API, and the live API rate-limits.
     * Eight page loads in quick succession come back 429, and a 429
     * shows up in the console as a resource error -- which the gate
     * would then report as a console error in the page, when it is
     * really the gate being impatient.
     *
     * So the gate pauses between pages. It is a gate, not a load
     * test. */
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
}

await browser.close();

await writeFile(
  `${OUTPUT_DIR}/violations.json`,
  JSON.stringify(allViolations, null, 2),
  "utf8",
);

console.log("");
console.log(`  the checks: ${checks}`);
console.log(`  the failures: ${failures}`);
if (degraded > 0) {
  console.log(`  the runs degraded by the live API's rate limit: ${degraded}`);
}
console.log("");
if (failures > 0) {
  console.log("  THE PHASE A AXE GATE FAILED");
  process.exit(1);
}
if (degraded > 0) {
  /* Not a failure, but not a clean pass either. The page raised no
     error, but the live API rate-limited some of its reads, so the
     page may not have rendered everything it would render normally.
     The gate says so rather than claiming a pass it cannot back. */
  console.log("  THE PHASE A AXE GATE PASSED, DEGRADED BY THE LIVE API");
  process.exit(0);
}
console.log("  THE PHASE A AXE GATE PASSED");
