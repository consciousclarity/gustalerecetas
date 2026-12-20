#!/usr/bin/env node
import { mkdirSync } from "node:fs";
/**
 * THE WP-V4 STEP 5 SCREENSHOTS.
 *
 * The FOUR NEW PAGE TYPES at 1440 px, at 390 px and at 320 px:
 *
 *   /search?q=eggplant      the query field, the chips, the groups
 *   /ingredients/fish-sauce the fact list, the plate, the grid, the
 *                            journey chapters
 *   /families/dumpling      the fixed sentence, the grid, the chips
 *   /places/china           the map frame, the rows, the venues
 *
 * It also measures the things a screenshot cannot prove: the
 * document's scroll width against the viewport (the sideways-scroll
 * check), the touch targets (the 44 px check), the SABI count per
 * screen (Sabi guides, and one line per region is the site's rule),
 * and whether the page still has its CONTENT with JavaScript off.
 *
 * The JS-OFF capture is the point of the whole exercise: three of
 * these four pages were islands once, and an island is a page with
 * nothing on it when the reader has JavaScript disabled.
 *
 * Usage: node scripts/hermes/wp-v4-step5-shots.mjs [port] [outDir]
 */
import { chromium } from "playwright";

const PORT = process.argv[2] ?? "4347";
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[3] ?? "/tmp/wp-v4-step5-shots";
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { name: "1440", width: 1440, height: 1000 },
  { name: "390", width: 390, height: 844 },
  { name: "320", width: 320, height: 720 },
];

/**
 * THE FOUR PAGES.
 *
 * THE FIXTURES ARE CHOSEN FOR WHAT THEY CARRY:
 *
 *   `fish-sauce`  an ingredient whose dishes have journeys, so the
 *                  "How it travelled" section renders its chapters
 *                  rather than the gap line.
 *   `dumpling`    a family with dishes behind it.
 *   `china`       the place whose dishes carry VENUES, so the
 *                  "Historic venues here" section is not empty.
 *   `eggplant`    a query with hits in more than one group.
 */
const PAGES = [
  { name: "search", path: "/search?q=eggplant" },
  { name: "ingredient", path: "/ingredients/fish-sauce" },
  { name: "family", path: "/families/dumpling" },
  { name: "place", path: "/places/china" },
];

const report = { shots: [], checks: [] };

const browser = await chromium.launch();

for (const vp of VIEWPORTS) {
  for (const target of PAGES) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    await page.goto(`${BASE}${target.path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);

    const file = `${OUT}/${target.name}-${vp.name}.png`;
    await page.screenshot({ path: file, fullPage: true });
    report.shots.push(file);

    /*
       THE SIDEWAYS-SCROLL CHECK.

       `scrollWidth` against the viewport's width. A document that is
       WIDER than the viewport scrolls sideways, and on a phone that
       means a reader who swipes the page by accident ends up
       somewhere else.

       This is the check that caught the `-1px` sr-only label: in
       RIGHT-TO-LEFT the negative margin pushed the hidden box a pixel
       past the content edge.
    */
    const overflow = await page.evaluate(() => {
      const doc = document.documentElement;
      const offenders = [];
      if (doc.scrollWidth > doc.clientWidth) {
        for (const el of document.querySelectorAll("body *")) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.right > doc.clientWidth + 1 || r.left < -1) {
            offenders.push({
              tag: el.tagName.toLowerCase(),
              cls: el.className?.toString?.().slice(0, 60) ?? "",
              left: Math.round(r.left),
              right: Math.round(r.right),
            });
          }
        }
      }
      return {
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        offenders: offenders.slice(0, 12),
      };
    });
    report.checks.push({
      vp: vp.name,
      page: target.name,
      kind: "overflow",
      ...overflow,
    });

    /*
       THE TOUCH TARGETS.

       THE SITE HAS TWO CONVENTIONS, and the check has to know both or
       it reports the chrome as broken:

         * THE CONTENT CONTROLS are 44 px. WCAG 2.2 SC 2.5.5, and the
           site's own rule for anything the page itself offers.
         * THE SITE CHROME is `--target-min` (24 px). WCAG 2.2 SC 2.5.8
           AA, which is the level the chrome is held to.

       Two kinds of thing are EXEMPT:

         * A PROSE link -- an inline link inside a paragraph.
         * A CARD link -- a link that IS the card.
    */
    const small = await page.evaluate(() => {
      const MIN = 44;
      const CHROME_MIN = 24;
      const small = [];
      const seen = new Set();
      for (const el of document.querySelectorAll(
        'a[href], button, input, select, textarea, [role="button"]',
      )) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (el.tagName === "A" && el.closest("p, li.prose, .prose")) continue;
        if (el.tagName === "A" && el.classList.contains("dp-card")) continue;
        const isChrome = !!el.closest(".gst-header, .site-footer, footer");
        const min = isChrome ? CHROME_MIN : MIN;
        const key = el.tagName + (el.className?.toString?.() ?? "");
        if (seen.has(key)) continue;
        seen.add(key);
        if (r.height < min - 0.5 || r.width < min - 0.5) {
          small.push({
            tag: el.tagName.toLowerCase(),
            cls: el.className?.toString?.().slice(0, 50) ?? "",
            text: (el.textContent ?? "").trim().slice(0, 30),
            w: Math.round(r.width),
            h: Math.round(r.height),
            min,
            chrome: isChrome,
          });
        }
      }
      return small;
    });
    report.checks.push({
      vp: vp.name,
      page: target.name,
      kind: "touch-targets",
      small,
    });

    /*
       THE SABI COUNT.

       Sabi GUIDES -- and one line per region is the site's rule. A
       page with two Sabi notes in one region has two voices saying
       the same thing, and a page with Sabi's line inside a card is
       a card that talks.
    */
    const sabi = await page.evaluate(() => {
      /*
         THE SELECTOR IS THE SHARED COMPONENT'S OWN.

         `SabiNote.astro` renders `dp-sabi` -- NOT `sabi-note`. The
         first version of this check counted `.sabi-note`, which
         matches NOTHING, so it reported zero Sabi notes on every page
         -- including the pages that carry one. A gate that measures
         the wrong selector is worse than no gate: it looks green.
      */
      const notes = Array.from(document.querySelectorAll(".dp-sabi"));
      return {
        count: notes.length,
        inCards: notes.filter((n) => n.closest(".dp-card")).length,
        inCaptions: notes.filter((n) => n.closest("figcaption, .caption"))
          .length,
        texts: notes.map((n) => (n.textContent ?? "").trim().slice(0, 90)),
      };
    });
    report.checks.push({
      vp: vp.name,
      page: target.name,
      kind: "sabi",
      ...sabi,
    });

    /*
       THE PAGE'S OWN CONTENT.

       The four page types each carry something only they carry: the
       search page its result groups, the ingredient page its journey
       chapters, the family page its dish grid, the place page its
       venue list. A page that renders NONE of its own content is a
       page with its clothes off.
    */
    const content = await page.evaluate(() => {
      const count = (sel) => document.querySelectorAll(sel).length;
      return {
        groups: count(".search-group"),
        chips: count(".search-chips__item"),
        cards: count(".dp-card"),
        rows: count(".ent-rows__item"),
        venues: count(".ent-venue"),
        beats: count(".ent-chapter"),
        marks: count("mark"),
        h1: document.querySelector("h1")?.textContent?.trim() ?? "",
      };
    });
    report.checks.push({
      vp: vp.name,
      page: target.name,
      kind: "content",
      ...content,
    });

    await context.close();
  }
}

/*
   THE JAVASCRIPT-OFF CAPTURE.

   Three of these four pages were islands once -- the place page's
   dishes, the search page's results, and the ingredient's journey
   chapters -- and an island is a page with NOTHING on it when the
   reader has JavaScript disabled.

   So the four pages are opened with JavaScript turned OFF, and the
   check is whether they still carry their content.

   THE SEARCH PAGE IS THE EXCEPTION, AND SAYS SO.

   The site is a STATIC build: nginx serves `dist/` with `try_files`,
   and a query string is not part of the file path. So `/search?q=x`
   and `/search` are the SAME BYTES -- there is no server-side thing
   that reads the query and chooses a result list. The search page's
   RESULTS are the island's work, and that is a property of the
   build, not a choice this step made. What the search page DOES
   carry without JavaScript is the form (a plain GET) and the filter
   links (the `<noscript>` row) -- and a reader with JavaScript off
   can search by following those.
*/
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    javaScriptEnabled: false,
  });
  const page = await context.newPage();

  for (const target of PAGES) {
    await page.goto(`${BASE}${target.path}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(300);

    const file = `${OUT}/${target.name}-nojs-390.png`;
    await page.screenshot({ path: file, fullPage: true });
    report.shots.push(file);

    const nojs = await page.evaluate(() => {
      const count = (sel) => document.querySelectorAll(sel).length;
      return {
        groups: count(".search-group"),
        chips: count(".search-chips__item"),
        cards: count(".dp-card"),
        rows: count(".ent-rows__item"),
        venues: count(".ent-venue"),
        beats: count(".ent-chapter"),
        h1: document.querySelector("h1")?.textContent?.trim() ?? "",
        bodyText: (document.body?.textContent ?? "").trim().length,
      };
    });
    report.checks.push({
      vp: "nojs",
      page: target.name,
      kind: "nojs",
      ...nojs,
    });
  }

  await context.close();
}

/*
   THE REDUCED-MOTION CHECK.

   A reader who has asked their system for less motion must not get
   a page that moves anyway. So the pages are opened with
   `reducedMotion: "reduce"` and the check is that no transition or
   animation is left running.
*/
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();

  for (const target of PAGES) {
    await page.goto(`${BASE}${target.path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(300);

    const motion = await page.evaluate(() => {
      const moving = [];
      for (const el of document.querySelectorAll("body *")) {
        const cs = getComputedStyle(el);
        const dur = parseFloat(cs.transitionDuration) || 0;
        const adur = parseFloat(cs.animationDuration) || 0;
        if (dur > 0.01 || adur > 0.01) {
          moving.push({
            tag: el.tagName.toLowerCase(),
            cls: el.className?.toString?.().slice(0, 50) ?? "",
            transition: cs.transitionDuration,
            animation: cs.animationDuration,
          });
        }
      }
      return { count: moving.length, moving: moving.slice(0, 8) };
    });
    report.checks.push({
      vp: "reduced-motion",
      page: target.name,
      kind: "motion",
      ...motion,
    });
  }

  await context.close();
}

await browser.close();

/*
   THE REPORT.

   The exit code is the answer: a non-zero code means a check failed,
   and a failed check is a finding, not a warning.
*/
let bad = 0;
for (const c of report.checks) {
  const where = `${c.vp} ${c.page}`;
  if (c.kind === "overflow") {
    const over = c.scrollWidth - c.clientWidth;
    const ok = over <= 0;
    if (!ok) bad++;
    console.log(
      `${ok ? "OK  " : "FAIL"} ${where} overflow: scrollWidth ${c.scrollWidth} vs client ${c.clientWidth} (${over > 0 ? `+${over}px` : "none"})`,
    );
    for (const o of c.offenders) {
      console.log(`       ${o.tag}.${o.cls} left=${o.left} right=${o.right}`);
    }
  }
  if (c.kind === "touch-targets") {
    const ok = c.small.length === 0;
    if (!ok) bad++;
    console.log(
      `${ok ? "OK  " : "FAIL"} ${where} touch targets: ${c.small.length} under their minimum`,
    );
    for (const s of c.small) {
      console.log(
        `       ${s.tag}.${s.cls} ${s.w}x${s.h} (min ${s.min}${s.chrome ? ", chrome" : ""}) "${s.text}"`,
      );
    }
  }
  if (c.kind === "sabi") {
    const ok = c.count <= 1 && c.inCards === 0 && c.inCaptions === 0;
    if (!ok) bad++;
    console.log(
      `${ok ? "OK  " : "FAIL"} ${where} sabi: ${c.count} on the screen, ${c.inCards} in a card, ${c.inCaptions} in a caption`,
    );
    if (c.count > 0) console.log(`       "${c.texts.join(" | ")}"`);
  }
  if (c.kind === "content") {
    console.log(
      `     ${where} content: ${c.groups} groups, ${c.chips} chips, ${c.cards} cards, ${c.rows} rows, ${c.venues} venues, ${c.beats} beats, ${c.marks} marks | "${c.h1}"`,
    );
  }
  if (c.kind === "nojs") {
    /*
       THE SEARCH PAGE'S RESULTS ARE THE ISLAND'S WORK, and the site
       is a STATIC build -- so the exception is EXPECTED and it is
       reported, not counted as a failure. Everything else on the
       search page (the form, the filter links) is still there.
    */
    const isSearch = c.page === "search";
    const carries = c.cards + c.rows + c.venues + c.beats;
    const ok = isSearch ? c.chips > 0 : carries > 0;
    if (!ok) bad++;
    console.log(
      `${ok ? "OK  " : "FAIL"} ${where} without JavaScript: ${c.groups} groups, ${c.chips} chips, ${c.cards} cards, ${c.rows} rows, ${c.venues} venues, ${c.beats} beats | "${c.h1}"`,
    );
    if (isSearch) {
      console.log(
        "       (the search RESULTS are the island's work -- the site is a static build, so a query string cannot vary the HTML)",
      );
    }
  }
  if (c.kind === "motion") {
    const ok = c.count === 0;
    if (!ok) bad++;
    console.log(
      `${ok ? "OK  " : "FAIL"} ${where} reduced motion: ${c.count} element(s) still animating`,
    );
    for (const m of c.moving) {
      console.log(
        `       ${m.tag}.${m.cls} transition=${m.transition} animation=${m.animation}`,
      );
    }
  }
}

console.log(`\n${report.shots.length} screenshots in ${OUT}`);
process.exit(bad === 0 ? 0 : 1);
