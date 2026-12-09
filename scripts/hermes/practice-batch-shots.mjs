#!/usr/bin/env node
/**
 * THE REVIEW SCREENSHOTS -- the Field Guide Showcase, Batch 1.
 *
 * For EACH of the three dishes, at 1280px and 390px:
 *
 *   <slug>-practice-1280.png     the comparison, with the tabs visible
 *   <slug>-practice-390.png      the same, at the phone width
 *   <slug>-contexts-1280.png     the present-day contexts
 *   <slug>-questions-1280.png    the "Before you order" questions in Find it near you
 *   <slug>-study-1280.png        the study (bouillabaisse only)
 *
 * THE ASTRO DEV TOOLBAR IS REMOVED FROM THE DOM before every capture,
 * not hidden with CSS -- so it cannot cast a shadow into the image.
 *
 * THE SCROLL IS TAKEN AND THEN CHECKED. The page GROWS while the
 * islands hydrate, so a scroll taken too early lands somewhere else
 * entirely, and the screenshot looks plausible while showing the wrong
 * section. So the scroll is taken, the position is measured, and if
 * the module is not in frame the shot FAILS. A screenshot of the
 * wrong section is worse than no screenshot.
 *
 * The shots are taken against the LOCAL PREVIEW stack, never live.
 *
 * USAGE
 * -----
 *     BASE_URL=http://127.0.0.1:4321 SHOT_DIR=/tmp/shots \
 *       node scripts/hermes/practice-batch-shots.mjs
 */

import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const OUT = process.env.SHOT_DIR ?? "/tmp/shots-practice-batch1";
const SLUGS = (process.env.SHOTS_SLUGS ?? "laksa,pho-vietnamese,bouillabaisse")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const STRIP_TOOLBAR = () => {
  const toolbar = document.querySelector("astro-dev-toolbar");
  if (toolbar) toolbar.remove();
  const style = document.createElement("style");
  style.textContent =
    "astro-dev-toolbar, astro-dev-overlay { display: none !important; }";
  document.head.appendChild(style);
};

const failures = [];

function fail(label, detail = "") {
  failures.push(label);
  console.log(`  FAIL ${label}${detail ? ` -- ${detail}` : ""}`);
}

/**
 * SCROLL TO AN ELEMENT AND PROVE IT IS IN FRAME.
 */
async function scrollTo(p, selector, label) {
  const el = p.locator(selector).first();
  if ((await el.count()) === 0) {
    fail(`${label}: the section is not on the page`, selector);
    return false;
  }
  // SCROLL SO THE SECTION'S TOP IS AT THE TOP OF THE VIEWPORT.
  //
  // `scrollIntoViewIfNeeded` only guarantees that SOME part of the
  // element is in view, which for a section TALLER than the viewport
  // leaves its top ABOVE the fold -- the shot then shows the middle
  // of the list and the reviewer cannot see where it starts. So the
  // scroll is set explicitly, and the position is checked after.
  await p.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top, behavior: "instant" });
  }, selector);
  await p.waitForTimeout(400);

  const box = await el.boundingBox();
  if (!box) {
    fail(`${label}: the section has no box`);
    return false;
  }
  const vp = p.viewportSize();
  // A SUB-PIXEL TOLERANCE. The scroll puts the section's top at y=0,
  // but the browser rounds the scroll position to device pixels, so
  // the measured top comes back as -0.19px. That is not "out of
  // frame" -- it is the same place -- so the check allows a pixel of
  // slack rather than failing a shot that is correct.
  const TOL = 2;
  // A section TALLER than the viewport is not a failure -- it is
  // scrolled, and the shot shows its TOP, which is what a reviewer
  // wants. What must never happen is a shot of a section that is not
  // THERE, so the check is that the section's TOP is in frame.
  if (
    box.height <= vp.height &&
    (box.y < -TOL || box.y + box.height > vp.height + TOL)
  ) {
    fail(`${label}: the section is not fully in frame`, JSON.stringify(box));
    return false;
  }
  if (box.y < -TOL || box.y > vp.height) {
    fail(`${label}: the section's top is not in frame`, JSON.stringify(box));
    return false;
  }
  return true;
}

async function shoot(p, name) {
  const path = `${OUT}/${name}.png`;
  await p.screenshot({ path });
  console.log(`  --   ${path}`);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();

  for (const slug of SLUGS) {
    console.log(`\n  == ${slug}`);
    for (const width of [1280, 390]) {
      const context = await browser.newContext({
        viewport: { width, height: width === 1280 ? 900 : 844 },
        deviceScaleFactor: 1,
      });
      const p = await context.newPage();
      await p.goto(`${BASE_URL}/dishes/${slug}/`, {
        waitUntil: "domcontentloaded",
      });
      await p.waitForSelector('[role="tablist"] [role="tab"]', {
        timeout: 30000,
      });
      await p.evaluate(STRIP_TOOLBAR);
      await p.waitForTimeout(1200);

      // THE COMPARISON.
      if (
        await scrollTo(
          p,
          '[role="tablist"]',
          `${slug} @${width}: the comparison`,
        )
      ) {
        await shoot(p, `${slug}-practice-${width}`);
      }

      // THE PRESENT-DAY CONTEXTS.
      if (
        await scrollTo(
          p,
          ".field-guide-practice__contexts",
          `${slug} @${width}: the contexts`,
        )
      ) {
        await shoot(p, `${slug}-contexts-${width}`);
      }

      // THE CONVERSATION QUESTIONS.
      if (
        await scrollTo(
          p,
          ".nearby__questions",
          `${slug} @${width}: the questions`,
        )
      ) {
        await shoot(p, `${slug}-questions-${width}`);
      }

      // THE STUDY, where there is one. The ordering guide renders its
      // steps in `.field-guide-study__steps`; the other study kinds
      // render their own parts, so the study's OWN steps are what a
      // reviewer needs to see.
      const studySteps = p.locator(".field-guide-study__steps");
      if ((await studySteps.count()) > 0) {
        if (
          await scrollTo(
            p,
            ".field-guide-study__steps",
            `${slug} @${width}: the study`,
          )
        ) {
          await shoot(p, `${slug}-study-${width}`);
        }
      }

      await context.close();
    }
  }

  await browser.close();
  console.log("");
  if (failures.length) {
    console.log(`THE SHOTS FAILED -- ${failures.length} failure(s)`);
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
  console.log("THE SHOTS ARE CLEAN -- every section was in frame");
}

await main();
