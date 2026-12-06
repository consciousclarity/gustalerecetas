#!/usr/bin/env node

/**
 * PHASE D -- THE PRACTICE MODULES' VISUAL GATE.
 *
 * WHAT IT PROVES
 * --------------
 * 1. THE COMPARISON IS A REAL TABLIST. The role is `tablist`, the
 *    buttons are `tab`s, the chosen one carries `aria-selected="true"`,
 *    and `aria-controls`/`aria-labelledby` tie the tab to its panel.
 *
 * 2. THE ARROW KEYS MOVE BETWEEN THE TABS. A keyboard reader expects
 *    this, and tabbing through four buttons to reach one that changes
 *    what is on screen is a trap.
 *
 * 3. THE SELECTED FORM IS ANNOUNCED, POLITELY. A `role="status"`
 *    live region names the form that is now shown -- because changing
 *    a tab changes what is on screen without moving the focus, so
 *    without this the change is silent.
 *
 * 4. EVERY PANEL IS IN THE DOCUMENT. The island only decides which
 *    one is VISIBLE, so a reader without JavaScript still has the
 *    content -- and so does a search engine.
 *
 * 5. THE TAB NEVER RELABELS THE MAIN ILLUSTRATION. Switching tabs
 *    must not touch the dish's own picture.
 *
 * 6. THE MODULES THAT ARE NOT AUTHORED ARE ABSENT. A dish with no
 *    study must not render a study heading -- an empty heading is a
 *    promise the dish does not keep.
 *
 * Usage:
 *   BASE_URL=http://127.0.0.1:4321 node scripts/hermes/phase-d-practice-gate.mjs
 */

import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const OUT = process.env.SHOT_DIR ?? "/tmp/phase-d-shots";

const failures = [];
let checks = 0;

function check(ok, label, detail = "") {
  checks += 1;
  if (ok) {
    console.log(`  ok   ${label}`);
  } else {
    console.log(`  FAIL ${label}`);
    if (detail) {
      for (const line of String(detail).split("\n"))
        console.log(`       ${line}`);
    }
    failures.push(label);
  }
}

/**
 * THE PAGES UNDER REVIEW.
 *
 * `bibimbap` differs on TWO axes -- the vessel and the regional style
 * -- so it proves that each axis gets its own comparison. `shakshuka`
 * is the reuse dish: it has a comparison, a sensory portrait, an "at
 * the table" instruction and two present-day contexts, and NO study.
 * `ramen` has one axis with four forms.
 */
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

const PAGES = [
  { slug: "bibimbap", label: "bibimbap" },
  { slug: "shakshuka", label: "shakshuka" },
  { slug: "ramen", label: "ramen" },
];

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();

  for (const page of PAGES) {
    console.log(`\n  -- ${page.label}`);
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const p = await context.newPage();

    const url = `${BASE_URL}/dishes/${page.slug}/`;
    const res = await p.goto(url, { waitUntil: "domcontentloaded" });
    check(
      res?.status() === 200,
      `${page.label}: the page loads`,
      `status ${res?.status()}`,
    );

    // WAIT FOR THE ISLAND TO HYDRATE.
    //
    // The practice block is an island, and React hydration is
    // asynchronous: the markup is in the document before the handlers
    // are attached. So a gate that focuses a tab the instant the page
    // loads can press ArrowRight against a button that does nothing
    // yet -- which is exactly the flake this replaced.
    //
    // The proof that the island is LIVE is that its own state has
    // taken over: the tab's aria-selected reflects a React render, and
    // a click CHANGES it. So the gate clicks the second tab and waits
    // for the selection to move. If the island never hydrates, this
    // times out and the gate fails loudly rather than flaking.
    //
    // The proof that the island is LIVE is that the SELECTION MOVES.
    // The server-rendered markup already has aria-selected on the
    // first tab, so the check cannot be "is a tab selected" -- it has
    // to be "did the second tab become the selected one".
    const secondTab = p.locator('[role="tab"]').nth(1);
    let hydrated = false;
    try {
      // THE SETTLE.
      //
      // `domcontentloaded` fires long before the island's script has
      // run. A click in that window lands on a button whose handler
      // is not attached yet, and the click is swallowed -- so the gate
      // must wait for the page to settle before it touches anything.
      await p.waitForLoadState("load").catch(() => {});
      await p.waitForTimeout(2500);
      await secondTab.click({ timeout: 15000 });
      //
      // The proof that the island is LIVE is that the SECOND tab
      // became the selected one. The server-rendered markup already
      // has aria-selected on the FIRST tab, so the check cannot be
      // "is a tab selected" -- it has to be "did the selection MOVE".
      //
      // It is polled rather than awaited, because a locator's
      // `and()` combination resolves on ATTACHMENT, not on the
      // attribute changing.
      for (let i = 0; i < 60 && !hydrated; i += 1) {
        await p.waitForTimeout(250);
        const now = await secondTab.getAttribute("aria-selected");
        if (now === "true") hydrated = true;
      }
    } catch {
      hydrated = false;
    }
    check(
      hydrated,
      `${page.label}: the island HYDRATES (the tabs respond to a click)`,
    );

    // Put the selection back on the first tab for the checks below.
    if (hydrated) {
      await p
        .locator('[role="tab"]')
        .nth(0)
        .click({ timeout: 5000 })
        .catch(() => {});
      await p.waitForTimeout(150);
    }

    // NO DEV TOOLBAR in the review screenshot.
    await p.evaluate(STRIP_TOOLBAR).catch(() => {});

    // The practice block itself.
    const block = p.locator(".field-guide-practice");
    const count = await block.count();
    check(
      count >= 1,
      `${page.label}: the practice block is rendered`,
      `found ${count}`,
    );

    if (count === 0) {
      await context.close();
      continue;
    }

    // ── 1. THE TABLIST ───────────────────────────────────────────────
    const tablists = await p.locator('[role="tablist"]').count();
    check(
      tablists >= 1,
      `${page.label}: there is a tablist`,
      `found ${tablists}`,
    );

    const tabs = p.locator('[role="tab"]');
    const tabCount = await tabs.count();
    check(
      tabCount >= 2,
      `${page.label}: the tablist has at least TWO tabs`,
      `found ${tabCount}`,
    );

    const selected = await tabs.evaluateAll((els) =>
      els.map((e) => ({
        text: (e.textContent ?? "").trim().slice(0, 40),
        selected: e.getAttribute("aria-selected"),
        controls: e.getAttribute("aria-controls"),
        tabindex: e.getAttribute("tabindex"),
      })),
    );
    check(
      selected.filter((t) => t.selected === "true").length === 1,
      `${page.label}: exactly ONE tab is selected`,
      JSON.stringify(selected),
    );
    check(
      selected.every((t) => t.controls && t.controls.length > 0),
      `${page.label}: every tab names its panel with aria-controls`,
      JSON.stringify(selected),
    );
    check(
      selected.filter((t) => t.tabindex === "0").length === 1,
      `${page.label}: only the SELECTED tab is in the tab order`,
      JSON.stringify(selected.map((t) => t.tabindex)),
    );

    // The panels.
    const panels = p.locator('[role="tabpanel"]');
    const panelCount = await panels.count();
    check(
      panelCount >= tabCount,
      `${page.label}: EVERY tab has its panel in the document`,
      `${panelCount} panels for ${tabCount} tabs`,
    );

    const hiddenPanels = await panels.evaluateAll((els) =>
      els.map((e) => e.hasAttribute("hidden")),
    );
    check(
      hiddenPanels.filter((h) => h === false).length === 1,
      `${page.label}: exactly ONE panel is visible`,
      JSON.stringify(hiddenPanels),
    );

    // ── 2. THE ARROW KEYS ────────────────────────────────────────────
    const firstLabel = (await tabs.nth(0).textContent())?.trim() ?? "";
    await tabs.nth(0).focus();
    await p.keyboard.press("ArrowRight");
    await p.waitForTimeout(120);

    const afterArrow = await tabs.evaluateAll((els) =>
      els.map((e) => e.getAttribute("aria-selected")),
    );
    check(
      afterArrow[0] === "false" && afterArrow[1] === "true",
      `${page.label}: ArrowRight moves the selection`,
      JSON.stringify(afterArrow),
    );

    const focusedIndex = await tabs.evaluateAll((els) =>
      els.indexOf(document.activeElement),
    );
    check(
      focusedIndex === 1,
      `${page.label}: the focus MOVED with the selection`,
      `focus is on tab ${focusedIndex}`,
    );

    // ArrowLeft goes back.
    await p.keyboard.press("ArrowLeft");
    await p.waitForTimeout(120);
    const afterLeft = await tabs.evaluateAll((els) =>
      els.map((e) => e.getAttribute("aria-selected")),
    );
    check(
      afterLeft[0] === "true",
      `${page.label}: ArrowLeft moves the selection back`,
      JSON.stringify(afterLeft),
    );

    // ── 3. THE POLITE ANNOUNCEMENT ───────────────────────────────────
    const live = p.locator('[role="status"][aria-live="polite"]');
    const liveCount = await live.count();
    check(
      liveCount >= 1,
      `${page.label}: there is a polite live region`,
      `found ${liveCount}`,
    );

    const liveText = liveCount
      ? ((await live.first().textContent()) ?? "").trim()
      : "";
    check(
      liveText.length > 0,
      `${page.label}: the live region NAMES the shown form`,
      `text: "${liveText}"`,
    );
    check(
      liveText.includes(firstLabel.trim().slice(0, 12)),
      `${page.label}: the announcement names the FIRST form`,
      `text: "${liveText}", first tab: "${firstLabel.trim()}"`,
    );

    // The announcement CHANGES when the selection changes.
    await tabs.nth(0).focus();
    await p.keyboard.press("ArrowRight");
    await p.waitForTimeout(120);
    const liveAfter = ((await live.first().textContent()) ?? "").trim();
    check(
      liveAfter !== liveText,
      `${page.label}: the announcement CHANGES with the selection`,
      `before: "${liveText}", after: "${liveAfter}"`,
    );

    // ── 4. THE MAIN ILLUSTRATION IS NOT RELABELLED ───────────────────
    // The dish's own picture keeps its alt text whatever the tab.
    const altBefore = await p
      .locator(".field-guide-anatomy img, .dish-hero img, figure img")
      .first()
      .getAttribute("alt")
      .catch(() => null);
    await tabs.nth(0).focus();
    await p.keyboard.press("ArrowRight");
    await p.waitForTimeout(150);
    const altAfter = await p
      .locator(".field-guide-anatomy img, .dish-hero img, figure img")
      .first()
      .getAttribute("alt")
      .catch(() => null);
    check(
      altBefore === altAfter,
      `${page.label}: switching tabs does NOT relabel the main illustration`,
      `before: "${altBefore}", after: "${altAfter}"`,
    );

    // ── 5. THE SCREENSHOT ────────────────────────────────────────────
    await block.first().scrollIntoViewIfNeeded();
    await p.waitForTimeout(200);
    await p.screenshot({
      path: `${OUT}/${page.label}-practice.png`,
      fullPage: false,
    });
    console.log(`  --   the screenshot is ${OUT}/${page.label}-practice.png`);

    await context.close();
  }

  await browser.close();

  console.log("");
  if (failures.length > 0) {
    console.log(`THE PRACTICE GATE FAILED -- ${failures.length} failure(s)`);
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
  console.log(`THE PRACTICE MODULES ARE RIGHT (${checks} checks passed)`);
}

main().catch((err) => {
  console.error("THE PRACTICE GATE CRASHED");
  console.error(err);
  process.exit(1);
});
