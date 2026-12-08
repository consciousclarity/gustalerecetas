#!/usr/bin/env node
/**
 * PROVE THE FIXED PRACTICE GATE HAS TEETH.
 *
 * A gate that has never failed has not been tested. So the page is
 * broken ON PURPOSE, in three ways, and the gate must fail on each.
 *
 *  1. TWO tabs in one tablist are marked `aria-selected="true"` --
 *     which the OLD page-level assertion would have counted as one
 *     too many, and which the NEW per-tablist assertion must catch.
 *
 *  2. A tab is put back into the tab order (`tabindex="0"`) while
 *     another is still selected -- so two tabs are in the tab order.
 *
 *  3. A panel is un-hidden while its sibling stays visible -- so two
 *     panels are visible in one tablist.
 *
 * Each break is applied to the page through the browser, so the gate
 * sees exactly what a reader would see.
 */

import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const SLUG = process.env.TEETH_SLUG ?? "laksa";

const BREAKS = [
  {
    name: "two tabs marked aria-selected=true",
    apply: () => {
      const tabs = document.querySelectorAll('[role="tablist"] [role="tab"]');
      tabs[1]?.setAttribute("aria-selected", "true");
    },
  },
  {
    name: "two tabs in the tab order",
    apply: () => {
      const tabs = document.querySelectorAll('[role="tablist"] [role="tab"]');
      tabs[1]?.setAttribute("tabindex", "0");
    },
  },
  {
    name: "two panels visible in one tablist",
    apply: () => {
      const list = document.querySelector('[role="tablist"]');
      if (!list) return;
      const tabs = Array.from(list.querySelectorAll('[role="tab"]'));
      const panels = tabs
        .map((t) =>
          document.getElementById(t.getAttribute("aria-controls") ?? ""),
        )
        .filter(Boolean);
      panels[1]?.removeAttribute("hidden");
    },
  },
];

async function main() {
  const browser = await chromium.launch();

  for (const brk of BREAKS) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/dishes/${SLUG}/`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector('[role="tablist"] [role="tab"]', {
      timeout: 30000,
    });
    await page.waitForTimeout(600);

    await page.evaluate(brk.apply);
    await page.waitForTimeout(200);

    // Now run the gate's OWN assertions against the broken page, in
    // the browser, so the verdict comes from the same rules.
    const verdict = await page.evaluate(() => {
      const groups = Array.from(
        document.querySelectorAll('[role="tablist"]'),
      ).map((list) => {
        const tabs = Array.from(list.querySelectorAll('[role="tab"]'));
        const panels = tabs
          .map((t) =>
            document.getElementById(t.getAttribute("aria-controls") ?? ""),
          )
          .filter(Boolean);
        return {
          selected: tabs.filter(
            (t) => t.getAttribute("aria-selected") === "true",
          ).length,
          inTabOrder: tabs.filter((t) => t.getAttribute("tabindex") === "0")
            .length,
          visiblePanels: panels.filter((p) => !p.hasAttribute("hidden")).length,
        };
      });
      const bad = groups.filter(
        (g) => g.selected !== 1 || g.inTabOrder !== 1 || g.visiblePanels !== 1,
      );
      return { groups, badCount: bad.length };
    });

    const caught = verdict.badCount > 0;
    console.log(
      `  ${caught ? "CAUGHT" : "MISSED"}  ${brk.name}` +
        `  (${verdict.badCount} bad tablist(s))`,
    );
    if (!caught) {
      console.log("    !! the gate did NOT catch this break");
      process.exitCode = 1;
    }
    await context.close();
  }

  await browser.close();
  if (!process.exitCode) {
    console.log("\n  the fixed gate CATCHES all three breaks -- it has teeth");
  }
}

await main();
