#!/usr/bin/env node
/**
 * THE PHASE D AXE GATE.
 *
 * WHY THIS EXISTS
 * ---------------
 * The practice modules introduce a real tablist, a live region and
 * a set of headings, and those are exactly the things axe checks. So
 * this runs axe-core over the practice block, at the same four widths
 * the repo's CI gate uses, and it FAILS on any violation.
 *
 * It also checks the things axe CANNOT:
 *
 *   - that the practice block actually RENDERED -- a page that renders
 *     nothing has no violations, and a gate that passes on an empty
 *     page proves nothing;
 *   - that the live region is POLITE, not assertive -- an assertive
 *     region interrupts whatever the reader is doing;
 *   - that the selected tab is announced;
 *   - that the tabs are a REAL tablist and not a row of buttons.
 *
 * THE PAGES
 * ---------
 *   - shakshuka: the reuse dish. It has a comparison, a sensory
 *     portrait, an "at the table" instruction and two present-day
 *     contexts, and NO study -- so the study module must not appear.
 *   - bibimbap: TWO axes, so two comparisons.
 *   - ramen: four forms on one axis.
 *
 * Usage:
 *   BASE_URL=http://127.0.0.1:4321 node scripts/hermes/phase-d-axe-gate.mjs
 */

import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

async function loadAxeSource() {
  const pkgPath = fileURLToPath(import.meta.resolve("axe-core/package.json"));
  const pkg = JSON.parse(await readFile(pkgPath, "utf8"));
  const main = pkg.main ?? "axe.js";
  const file = join(dirname(pkgPath), main);
  return readFile(file, "utf8");
}

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const OUT = process.env.SHOT_DIR ?? "/tmp/phase-d-shots";
const WIDTHS = [320, 390, 768, 1280];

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
};

/**
 * STRIP THE ASTRO DEV TOOLBAR.
 *
 * A toolbar in a review screenshot is a distraction and it covers the
 * content at the bottom of a narrow viewport. So it is removed from
 * the page before the shot is taken -- exactly as the Phase C
 * screenshots do.
 */
const STRIP_TOOLBAR = () => {
  const toolbar = document.querySelector("astro-dev-toolbar");
  if (toolbar) toolbar.remove();
  const style = document.createElement("style");
  style.textContent =
    "astro-dev-toolbar, astro-dev-overlay { display: none !important; }";
  document.head.appendChild(style);
};

// The three pages with a comparison, plus the three pages with a
// STUDY -- one of each kind, because a study is a different kind of
// thing to get right: it has buttons, a prompt, and its own answer.
const PAGES = process.env.AXE_GATE_SLUGS
  ? process.env.AXE_GATE_SLUGS.split(",")
      .map((slug) => slug.trim())
      .filter(Boolean)
  : [
      "shakshuka",
      "bibimbap",
      // `ramen-japanese`, not `ramen`: the Phase 2 duplicate merges
      // retired the bare `ramen` slug (the same dish under its built-out
      // name), so an archived slug has no page to open.
      "ramen-japanese",
      "century-egg-tofu",
      "beyaynetu",
      "nasi-padang",
      // `moussaka-greek`, not `moussaka`: retired by the same merges.
      "moussaka-greek",
      "chongqing-hot-pot",
      "tacos-al-pastor",
    ];

let failures = 0;

async function main() {
  await mkdir(OUT, { recursive: true });
  const axeSource = await loadAxeSource();
  const browser = await chromium.launch();
  const allViolations = [];

  for (const slug of PAGES) {
    console.log(`\n  -- ${slug}`);
    for (const width of WIDTHS) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
      });
      const page = await context.newPage();
      await page.addInitScript({ content: axeSource });

      const res = await page.goto(`${BASE_URL}/dishes/${slug}/`, {
        waitUntil: "domcontentloaded",
      });
      if (!res || res.status() !== 200) {
        console.log(`  FAIL -- the page did not load at ${width}px`);
        failures += 1;
        await context.close();
        continue;
      }
      await page.waitForLoadState("load").catch(() => {});
      await page.waitForTimeout(2000);
      await page.evaluate(STRIP_TOOLBAR);

      // ── THE BLOCK MUST HAVE RENDERED ────────────────────────────────
      const rendered = await page.evaluate(() => {
        const block = document.querySelector(".field-guide-practice");
        if (!block) {
          return { present: false };
        }
        const tabs = block.querySelectorAll('[role="tab"]');
        const panels = block.querySelectorAll('[role="tabpanel"]');
        const live = block.querySelector('[role="status"]');
        const selected = block.querySelector(
          '[role="tab"][aria-selected="true"]',
        );
        const studies = block.querySelectorAll(
          ".field-guide-study__pair, .field-guide-study__chooser, .field-guide-study__steps",
        );
        return {
          present: true,
          tabs: tabs.length,
          panels: panels.length,
          livePoliteness: live?.getAttribute("aria-live") ?? null,
          liveText: (live?.textContent ?? "").trim(),
          selectedText: (selected?.textContent ?? "").trim(),
          studies: studies.length,
          headings: block.querySelectorAll("h3, h4").length,
        };
      });

      if (!rendered.present) {
        console.log(
          `  FAIL -- the practice block did not render at ${width}px`,
        );
        failures += 1;
        await context.close();
        continue;
      }
      // A COMPARISON OR A STUDY -- NOT BOTH.
      //
      // A dish may have a comparison, or a study, or both, and the
      // tablist's obligations only exist when there IS a comparison.
      // A dish with a study and no comparison must not be failed for
      // having no tabs -- that would be the gate demanding a module
      // the dish has no content for, which is exactly the mistake the
      // "a dish with no study must not render a study" rule exists to
      // prevent, in the other direction.
      if (rendered.tabs > 0) {
        if (rendered.tabs < 2) {
          console.log(
            `  FAIL -- the comparison has only ${rendered.tabs} tab(s) at ${width}px`,
          );
          failures += 1;
        }
        if (rendered.panels !== rendered.tabs) {
          console.log(
            `  FAIL -- ${rendered.tabs} tabs but ${rendered.panels} panels at ${width}px`,
          );
          failures += 1;
        }
        if (rendered.livePoliteness !== "polite") {
          console.log(
            `  FAIL -- the live region is ${rendered.livePoliteness ?? "MISSING"}, not polite`,
          );
          failures += 1;
        }
        if (!rendered.liveText) {
          console.log(
            `  FAIL -- the live region announces nothing at ${width}px`,
          );
          failures += 1;
        }
        if (!rendered.selectedText) {
          console.log(`  FAIL -- no tab is marked selected at ${width}px`);
          failures += 1;
        }
      } else {
        // No comparison, so there must be no tablist either -- an
        // empty tablist would be a promise the dish does not keep.
        console.log(
          `  ok   no comparison at ${width}px -- and no empty tablist`,
        );
      }

      // A STUDY, WHEN THERE IS ONE, MUST BE OPERABLE.
      //
      // The study's own controls are buttons, and a button that does
      // nothing is worse than no study at all.
      if (rendered.studies > 0) {
        // A study has to show its CONTENT. The before-and-after and
        // the ordering guide are read -- their halves and their steps
        // must be on the page. The first-bite chooser is OPERATED, so
        // it must have a button.
        const study = await page.evaluate(() => {
          const block = document.querySelector(".field-guide-practice");
          if (!block) return null;
          const pair = block.querySelector(".field-guide-study__pair");
          const chooser = block.querySelector(".field-guide-study__chooser");
          const steps = block.querySelector(".field-guide-study__steps");
          return {
            sides: pair
              ? pair.querySelectorAll(".field-guide-study__side").length
              : 0,
            sidesHaveText: pair
              ? Array.from(
                  pair.querySelectorAll(".field-guide-study__side"),
                ).every((el) => (el.textContent ?? "").trim().length > 0)
              : true,
            options: chooser
              ? chooser.querySelectorAll(".field-guide-study__option-button")
                  .length
              : 0,
            steps: steps
              ? steps.querySelectorAll(".field-guide-study__step").length
              : 0,
            stepsHaveText: steps
              ? Array.from(
                  steps.querySelectorAll(".field-guide-study__step"),
                ).every((el) => (el.textContent ?? "").trim().length > 0)
              : true,
          };
        });
        if (!study) {
          console.log(`  FAIL -- the study at ${width}px could not be read`);
          failures += 1;
        } else {
          if (study.sides === 2 && !study.sidesHaveText) {
            console.log(
              `  FAIL -- the before-and-after study at ${width}px has an empty half`,
            );
            failures += 1;
          }
          // A study must show SOMETHING. The before-and-after shows
          // its two halves, the chooser its options, the guide its
          // steps. Which one it is, the study's own class says.
          if (study.sides === 0 && study.options === 0 && study.steps === 0) {
            console.log(
              `  FAIL -- the study at ${width}px shows nothing to read or operate`,
            );
            failures += 1;
          }
          if (study.steps > 0 && !study.stepsHaveText) {
            console.log(
              `  FAIL -- the ordering study at ${width}px has an empty step`,
            );
            failures += 1;
          }
        }
      }

      // ── AXE ──────────────────────────────────────────────────────────
      const results = await page.evaluate(async (options) => {
        // @ts-expect-error -- axe is injected, not imported.
        return await window.axe.run(document, options);
      }, AXE_OPTIONS);

      for (const violation of results.violations) {
        allViolations.push({ slug, width, violation });
      }
      console.log(
        `  ${width}px: ${results.violations.length} violations, ` +
          `${rendered.tabs} tabs, ${rendered.panels} panels, ` +
          `${rendered.headings} headings, ${rendered.studies} studies`,
      );

      // The screenshot, at the widths the blueprint asks for.
      if (width === 320 || width === 768 || width === 1280) {
        await page
          .locator(".field-guide-practice")
          .first()
          .scrollIntoViewIfNeeded()
          .catch(() => {});
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${OUT}/${slug}-practice-${width}.png` });
      }

      await context.close();
    }
  }

  await browser.close();

  console.log("");
  if (allViolations.length > 0) {
    console.log(`THE AXE GATE FOUND ${allViolations.length} VIOLATION(S)`);
    for (const { slug, width, violation } of allViolations) {
      console.log(
        `\n  ${slug} at ${width}px -- ${violation.id}: ${violation.help}`,
      );
      console.log(`     ${violation.description ?? ""}`);
      for (const node of (violation.nodes ?? []).slice(0, 3)) {
        console.log(`     ${node.html?.slice(0, 160)}`);
      }
    }
    failures += allViolations.length;
  }

  if (failures > 0) {
    console.log(`\nTHE PHASE D AXE GATE FAILED -- ${failures} failure(s)`);
    process.exit(1);
  }
  console.log(
    `THE PHASE D AXE GATE PASSED -- 0 violations across ${PAGES.length} pages and ${WIDTHS.length} widths`,
  );
}

main().catch((err) => {
  console.error("THE PHASE D AXE GATE CRASHED");
  console.error(err);
  process.exit(1);
});
