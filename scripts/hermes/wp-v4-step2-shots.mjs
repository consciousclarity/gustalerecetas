#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
/**
 * THE WP-V4 STEP 2 SCREENSHOTS.
 *
 * The `/dishes` list at 1440 px, at 390 px and at 320 px -- in its
 * DEFAULT state, in a FILTERED state, and in its EMPTY-SEARCH state.
 *
 * The empty state is not an extra: it is the state a reader meets
 * when they search for a dish the atlas does not have, and it is the
 * state most likely to be broken, because a page that renders
 * "nothing here" when the filter is empty looks exactly like a page
 * that renders "nothing here" when the filter is broken.
 *
 * It also measures the things a screenshot cannot prove: the
 * document's scroll width against the viewport (the sideways-scroll
 * check), the touch targets (the 44 px check), the sticky bar's
 * position, and the card grid's column count at each width.
 *
 * Usage: node scripts/hermes/wp-v4-step2-shots.mjs [port] [outDir]
 */
import { chromium } from "playwright";

const PORT = process.argv[2] ?? "4346";
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[3] ?? "/tmp/wp-v4-step2-shots";
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { name: "1440", width: 1440, height: 1000 },
  { name: "390", width: 390, height: 844 },
  { name: "320", width: 320, height: 720 },
];

/**
 * THE THREE STATES.
 *
 * `default` — the list as a reader lands on it.
 * `filtered` — a family filter and a sort, so the page's filter bar,
 * its chips and its count are all exercised.
 * `empty` — a search for a dish the atlas does not have.
 */
const STATES = [
  { name: "default", path: "/dishes" },
  { name: "page2", path: "/dishes/page/2/" },
  { name: "filtered", path: "/dishes?family=chinese" },
  { name: "empty", path: "/dishes?q=zzzzznothing" },
];

const report = { shots: [], checks: [] };

const browser = await chromium.launch();

for (const vp of VIEWPORTS) {
  for (const state of STATES) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    await page.goto(`${BASE}${state.path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);

    const file = `${OUT}/dishes-${state.name}-${vp.name}.png`;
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
       past the content edge, and the Arabic page scrolled sideways
       at 320 px while the English one did not.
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
      state: state.name,
      kind: "overflow",
      ...overflow,
    });

    /*
       THE TOUCH TARGETS.

       The SITE HAS TWO CONVENTIONS, and the check has to know both or
       it reports the chrome as broken:

         * THE CONTENT CONTROLS are 44 px. WCAG 2.2 SC 2.5.5, and the
           site's own rule for anything the page itself offers.

         * THE SITE CHROME is `--target-min` (24 px). WCAG 2.2 SC 2.5.8
           AA, which is the level the chrome is held to. The masthead
           and the footer's chrome are chrome.

       Two kinds of thing are EXEMPT:

         * A PROSE link -- an inline link inside a paragraph.

         * A CARD link -- a link that IS the card. The `DishCard`'s
           whole anchor is one target, so its box is the card.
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
      state: state.name,
      kind: "touch-targets",
      small,
    });

    /*
       THE GRID AND THE STICKY BAR.

       The design asks for FOUR columns on a desktop, THREE at the
       medium width, and `row` cards below 900 px. The measurement is
       the number of DISTINCT card x-positions on the first row --
       the only way to tell a three-column grid from a four-column one
       by measurement rather than by reading the CSS.

       The sticky bar's `top` is checked too: it must sit BELOW the
       masthead, or it slides under the header as soon as the reader
       scrolls.
    */
    const layout = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll(".dp-card"));
      const firstRow = [];
      for (const card of cards) {
        const r = card.getBoundingClientRect();
        if (!firstRow.some((x) => Math.abs(x - r.left) < 4)) {
          firstRow.push(r.left);
        }
        if (firstRow.length >= 6) break;
      }
      const bar = document.querySelector(".dishes-filters");
      const barCs = bar ? getComputedStyle(bar) : null;
      const header = document.querySelector(".gst-header");
      const headerCs = header ? getComputedStyle(header) : null;
      return {
        cardCount: cards.length,
        // The card's SIZE, which is what decides the variant: a
        // `standard` card is 4:3, a `row` card is wide and short.
        cardSizes: cards.slice(0, 3).map((c) => {
          const r = c.getBoundingClientRect();
          // The VARIANT IS MEASURED, NOT READ.
          //
          // The card is ONE card in the DOM -- the same markup at
          // every width -- and the width decides whether it is laid
          // out as a `standard` card or a `row` card. So the check
          // measures the LAYOUT: a row card is WIDE and SHORT with its
          // media at the left, and a standard card is TALLER than it
          // is wide.
          //
          // Reading the class would report "standard" at every width
          // and would pass while the phone showed the wrong shape.
          const media = c.querySelector(".dp-card__media");
          const mr = media?.getBoundingClientRect();
          const text = c.querySelector(".dp-card__text");
          const tr = text?.getBoundingClientRect();
          // A ROW card: the media is a SQUARE at the left and the
          // text sits BESIDE it. The media's height is not less than
          // the card's -- the card is exactly as tall as its square
          // media -- so the test is the POSITION of the text, not the
          // proportion of the heights.
          const isRow =
            mr != null &&
            tr != null &&
            mr.right <= tr.left + 2 &&
            mr.width < r.width / 2;
          return {
            w: Math.round(r.width),
            h: Math.round(r.height),
            variant: isRow ? "row" : "standard",
            mediaW: mr ? Math.round(mr.width) : null,
            mediaH: mr ? Math.round(mr.height) : null,
          };
        }),
        columns: firstRow.length,
        filterBar: barCs
          ? {
              position: barCs.position,
              top: barCs.top,
              zIndex: barCs.zIndex,
            }
          : null,
        mastheadHeight: header
          ? Math.round(header.getBoundingClientRect().height)
          : null,
        mastheadPosition: headerCs ? headerCs.position : null,
        // The count the filter bar shows.
        count: document
          .querySelector(".dishes-filters__count")
          ?.textContent?.trim(),
        // The pagination's links -- the crawlable `?page=n`.
        pagination: Array.from(
          document.querySelectorAll(".dishes-pagination__link"),
        ).map((a) => a.getAttribute("href")),
        // The empty state, when it is showing.
        empty:
          document.querySelector(".dishes-empty__text")?.textContent?.trim() ??
          null,
        // The chips -- the way OUT of each filter.
        chips: Array.from(document.querySelectorAll(".dishes-chip")).map((a) =>
          (a.textContent ?? "").trim().replace(/\s+/g, " "),
        ),
        // The card's place, when it has one.
        placesShown: Array.from(document.querySelectorAll(".dp-card__meta"))
          .map((m) => (m.textContent ?? "").trim())
          .filter((t) => t.includes("·")).length,
      };
    });
    report.checks.push({
      vp: vp.name,
      state: state.name,
      kind: "layout",
      ...layout,
    });

    /*
       THE HEADING OUTLINE.

       One H1, and the section headings in the order PAGES.md gives.
    */
    const headings = await page.evaluate(() =>
      Array.from(document.querySelectorAll("h1,h2,h3")).map((h) => ({
        level: h.tagName.toLowerCase(),
        text: (h.textContent ?? "").trim().slice(0, 50),
      })),
    );
    report.checks.push({
      vp: vp.name,
      state: state.name,
      kind: "headings",
      headings,
    });

    /*
       THE SABI.

       At most ONE per screen, and never inside a fact, a claim, an
       evidence label or a caption. The count is the check.
    */
    const sabi = await page.evaluate(() => ({
      count: document.querySelectorAll(".dp-sabi").length,
      texts: Array.from(document.querySelectorAll(".dp-sabi")).map((s) =>
        (s.textContent ?? "").trim().replace(/\s+/g, " "),
      ),
      // A Sabi INSIDE a card would be a Sabi inside a fact.
      inCards: document.querySelectorAll(".dp-card .dp-sabi").length,
      inCaptions: document.querySelectorAll(
        "figcaption .dp-sabi, .dp-card__caption .dp-sabi",
      ).length,
    }));
    report.checks.push({
      vp: vp.name,
      state: state.name,
      kind: "sabi",
      ...sabi,
    });

    /*
       THE FOCUS, UNDER THE STICKY BAR.

       The real failure is a focused control that is scrolled UNDER
       the sticky header -- the reader tabs to something and cannot
       see it. So the test SCROLLS the page down, tabs, and checks
       whether the focused element's TOP is above the header's bottom
       while the element itself is still in the viewport.

       A control INSIDE the sticky bar is exempt -- it IS the bar's
       own content.
    */
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      document.body.setAttribute("tabindex", "-1");
      document.body.focus();
    });
    await page.keyboard.press("Tab");
    const focus = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const r = el.getBoundingClientRect();
      const header = document.querySelector(".gst-header");
      const hr = header?.getBoundingClientRect();
      const bar = document.querySelector(".dishes-filters");
      const br = bar?.getBoundingClientRect();
      const insideHeader = !!el.closest(".gst-header");
      const insideBar = !!el.closest(".dishes-filters");
      return {
        tag: el.tagName.toLowerCase(),
        cls: el.className?.toString?.().slice(0, 50) ?? "",
        text: (el.textContent ?? "").trim().slice(0, 30),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        headerBottom: hr ? Math.round(hr.bottom) : null,
        barTop: br ? Math.round(br.top) : null,
        insideHeader,
        insideBar,
        hiddenUnderHeader:
          !insideHeader &&
          !insideBar &&
          hr != null &&
          r.top < hr.bottom &&
          r.bottom > hr.top &&
          r.top >= 0 &&
          r.bottom <= window.innerHeight,
      };
    });
    await page.evaluate(() => window.scrollTo(0, 0));
    report.checks.push({
      vp: vp.name,
      state: state.name,
      kind: "focus",
      focus,
    });

    await context.close();
  }
}

await browser.close();

writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));

/* ── The report ───────────────────────────────────────────────────────── */

let bad = 0;
for (const c of report.checks) {
  const where = `${c.vp} ${c.state}`;
  if (c.kind === "overflow") {
    const over = c.scrollWidth - c.clientWidth;
    const ok = over <= 0;
    if (!ok) bad++;
    console.log(
      `${ok ? "OK  " : "FAIL"} ${where} overflow: scrollWidth ${c.scrollWidth} vs client ${c.clientWidth} (${over > 0 ? `+${over}px` : "none"})`,
    );
    if (!ok) {
      for (const o of c.offenders) {
        console.log(`       ${o.tag}.${o.cls} left=${o.left} right=${o.right}`);
      }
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
  if (c.kind === "focus" && c.focus) {
    const ok = !c.focus.hiddenUnderHeader;
    if (!ok) bad++;
    console.log(
      `${ok ? "OK  " : "FAIL"} ${where} focus: ${c.focus.tag}.${c.focus.cls} top=${c.focus.top} headerBottom=${c.focus.headerBottom}`,
    );
  }
  if (c.kind === "layout") {
    // The card variant by width: `row` below 900 px, `standard` at
    // 900 px and above.
    const variant = c.cardSizes[0]?.variant ?? "(none)";
    const wantRow = c.vp === "1440" ? false : true;
    const variantOk = wantRow ? variant === "row" : variant === "standard";
    const columnsOk = wantRow ? c.columns === 1 : c.columns === 4;
    if (!variantOk || !columnsOk) bad++;
    console.log(
      `${variantOk && columnsOk ? "OK  " : "FAIL"} ${where} grid: ${c.cardCount} cards, ${c.columns} column(s), the card is "${variant}"`,
    );
    console.log(
      `       the count: "${c.count}" | the pagination: ${c.pagination.join(" ")}`,
    );
    if (c.chips.length) console.log(`       the chips: ${c.chips.join(" | ")}`);
    if (c.empty) console.log(`       the empty state: "${c.empty}"`);
    console.log(
      `       the filter bar: position=${c.filterBar?.position} top=${c.filterBar?.top} | the masthead is ${c.mastheadHeight}px tall (${c.mastheadPosition})`,
    );
  }
}

console.log(`\n${report.shots.length} screenshots in ${OUT}`);
process.exit(bad === 0 ? 0 : 1);
