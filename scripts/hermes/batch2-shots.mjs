#!/usr/bin/env node
import { mkdirSync } from "node:fs";
import path from "node:path";
/**
 * THE BATCH 2 FIELD GUIDE SCREENSHOTS.
 *
 * Two dishes -- tom yum and chongqing hot pot -- at 1280px and 390px.
 *
 * WHAT A SHOT HAS TO PROVE
 * ------------------------
 * A screenshot of a page's TOP proves nothing about the Field Guide,
 * because the practice module sits far below the fold. So each shot is
 * taken of the PRACTICE BLOCK itself, scrolled into view, and the
 * script ASSERTS that the block is really in frame:
 *
 *   - the block's own box intersects the viewport;
 *   - the block's heading is visible and not clipped;
 *   - the module's tabs are rendered and at least one is selected;
 *   - the study module is rendered with its parts.
 *
 * A capture that found nothing would be a capture that PROVED
 * NOTHING, so the script fails in that case rather than writing a
 * picture of an empty page.
 *
 * THE DEV TOOLBAR IS REMOVED FROM THE DOM
 * ----------------------------------------
 * Not hidden with CSS -- removed -- so it cannot cast a shadow into
 * the capture. Astro's dev client re-mounts it after hydration, so it
 * is removed again immediately before each capture.
 */
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const OUT = process.env.SHOT_DIR ?? "/tmp/batch2-shots";

const DISHES = [
  { slug: "tom-yum", label: "tom-yum" },
  { slug: "chongqing-hot-pot", label: "chongqing-hot-pot" },
];

const WIDTHS = [
  { width: 1280, height: 1400 },
  { width: 390, height: 1100 },
];

const TOOLBAR_SELECTOR = "astro-dev-toolbar, astro-dev-overlay";

/**
 * Blank the toolbar's shadow root, then remove the element.
 *
 * The toolbar is a custom element with `display: contents` whose
 * visible bar lives in its SHADOW DOM. So a `display: none` rule on
 * the host does NOT hide it -- the shadow's own children carry their
 * own display values and keep painting. Blank the shadow first, then
 * remove the element.
 */
const STRIP_TOOLBAR = () => {
  for (const el of document.querySelectorAll(TOOLBAR_SELECTOR)) {
    if (el.shadowRoot) {
      for (const node of el.shadowRoot.querySelectorAll("*")) {
        node.style.setProperty("display", "none", "important");
      }
    }
    el.remove();
  }
};

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
});

let failures = 0;
const fail = (msg) => {
  console.log(`  FAIL  ${msg}`);
  failures += 1;
};

for (const dish of DISHES) {
  for (const vp of WIDTHS) {
    const label = `${dish.label}-${vp.width}`;
    console.log(`\n-- ${label}`);

    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 2,
    });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/dishes/${dish.slug}/`, {
      waitUntil: "domcontentloaded",
    });

    // The practice block must EXIST before anything is measured.
    await page.waitForSelector("section.field-guide-practice", {
      timeout: 45_000,
    });
    await page.waitForTimeout(2500);

    // Scroll the practice block into view, and measure whether it is
    // really in frame.
    const inFrame = await page.evaluate(() => {
      const block = document.querySelector("section.field-guide-practice");
      if (!block) return { ok: false, why: "no section.field-guide-practice" };
      block.scrollIntoView({ block: "start", behavior: "instant" });
      return { ok: true };
    });
    if (!inFrame.ok) {
      fail(`${label}: ${inFrame.why}`);
      await ctx.close();
      continue;
    }
    await page.waitForTimeout(1200);

    // Now measure.
    const state = await page.evaluate(() => {
      const block = document.querySelector("section.field-guide-practice");
      const r = block.getBoundingClientRect();
      const heading = block.querySelector("h2, h3, h4");
      const hr = heading ? heading.getBoundingClientRect() : null;
      // THE ARIA RULES ARE PER TABLIST.
      //
      // A dish may carry SEVERAL comparison axes, and the component
      // renders ONE tablist PER AXIS -- the correct design, because
      // each axis is its own comparison and the reader compares WITHIN
      // an axis. So "exactly one tab is selected" is a claim about a
      // TABLIST, not about the page.
      //
      // Asking the page for every [role="tab"] and demanding one
      // selected would declare a correct multi-axis dish broken.
      const tablists = [...block.querySelectorAll('[role="tablist"]')];
      const perTablist = tablists.map((tl) => {
        const tabs = [...tl.querySelectorAll('[role="tab"]')];
        const selected = tabs.filter(
          (t) => t.getAttribute("aria-selected") === "true",
        );
        // The panels are SIBLINGS of the tablist, not children -- find
        // them through the tab's own aria-controls.
        const panels = tabs
          .map((t) => {
            const id = t.getAttribute("aria-controls");
            return id ? document.getElementById(id) : null;
          })
          .filter(Boolean);
        const visible = panels.filter((p) => {
          const pr = p.getBoundingClientRect();
          return pr.width > 0 && pr.height > 0;
        });
        return {
          tabs: tabs.length,
          selected: selected.length,
          panels: panels.length,
          visiblePanels: visible.length,
        };
      });
      const study = block.querySelector(".field-guide-practice__study");
      const studyParts = study
        ? study.querySelectorAll(".field-guide-study__step, ol > li, ul > li")
        : [];
      return {
        blockTop: r.top,
        blockBottom: r.bottom,
        blockHeight: r.height,
        headingText: heading ? heading.textContent.trim() : null,
        headingTop: hr ? hr.top : null,
        headingVisible: hr
          ? hr.bottom > 0 &&
            hr.top < window.innerHeight &&
            hr.height > 0 &&
            hr.bottom <= window.innerHeight
          : false,
        tablists: tablists.length,
        tabs: perTablist.reduce((n, t) => n + t.tabs, 0),
        selected: perTablist.reduce((n, t) => n + t.selected, 0),
        visiblePanels: perTablist.reduce((n, t) => n + t.visiblePanels, 0),
        badTablists: perTablist.filter(
          (t) => t.selected !== 1 || t.visiblePanels !== 1,
        ).length,
        hasStudy: Boolean(study),
        studyParts: studyParts.length,
        studyText: study ? study.textContent.trim().length : 0,
        viewportHeight: window.innerHeight,
      };
    });

    // THE ASSERTIONS. Each one is a claim the picture has to support.
    if (state.blockHeight <= 0) {
      fail(
        `${label}: the practice block has no height -- the capture would be empty`,
      );
    }
    if (state.blockBottom <= 0 || state.blockTop >= state.viewportHeight) {
      fail(
        `${label}: the practice block is NOT in frame (top ${state.blockTop}, bottom ${state.blockBottom}, viewport ${state.viewportHeight})`,
      );
    }
    if (!state.headingVisible) {
      fail(`${label}: the practice heading is not visible in frame`);
    }
    if (state.tablists === 0) {
      fail(
        `${label}: no tablist rendered -- the capture would show an empty module`,
      );
    }
    if (state.badTablists > 0) {
      fail(
        `${label}: ${state.badTablists} tablist(s) do not hold exactly one selected tab and one visible panel`,
      );
    }
    if (!state.hasStudy) {
      fail(`${label}: the study module did not render`);
    }
    if (state.studyParts < 2) {
      fail(
        `${label}: the study shows ${state.studyParts} part(s), expected 2 or more`,
      );
    }

    // Strip the toolbar, then WAIT FOR IT TO STAY STRIPPED, then
    // capture. Astro's dev client mounts its toolbar asynchronously, so
    // a single removal can be undone a frame later -- and the toolbar
    // is `position: fixed` at the bottom of the viewport, which is
    // exactly where the capture is looking.
    let quiet = 0;
    for (let i = 0; i < 15 && quiet < 5; i += 1) {
      const count = await page.evaluate(() => {
        for (const el of document.querySelectorAll(
          "astro-dev-toolbar, astro-dev-overlay",
        )) {
          if (el.shadowRoot) {
            for (const node of el.shadowRoot.querySelectorAll("*")) {
              node.style.setProperty("display", "none", "important");
            }
          }
          el.remove();
        }
        return document.querySelectorAll(
          "astro-dev-toolbar, astro-dev-overlay",
        ).length;
      });
      quiet = count === 0 ? quiet + 1 : 0;
      await page.waitForTimeout(120);
    }
    if (quiet < 5) {
      fail(`${label}: the dev toolbar would not stay out of the frame`);
    }

    const file = path.join(OUT, `${label}.png`);
    await page.screenshot({ path: file });
    console.log(
      `  ok    ${path.basename(file)}  heading="${state.headingText}"  tablists=${state.tablists}  tabs=${state.tabs}  panels=${state.visiblePanels}  study parts=${state.studyParts}`,
    );

    await ctx.close();
  }
}

await browser.close();

if (failures) {
  console.log(`\nTHE BATCH 2 SCREENSHOTS FAILED -- ${failures} problem(s)`);
  process.exit(1);
}
console.log("\nTHE BATCH 2 SCREENSHOTS ARE GOOD");
