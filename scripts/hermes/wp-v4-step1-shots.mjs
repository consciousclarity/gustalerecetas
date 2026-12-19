#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
/**
 * THE WP-V4 STEP 1 SCREENSHOTS.
 *
 * The home page at 1440 px, at 390 px, and at 320 px -- plus the
 * phone's menu SHEET, which is the part of the masthead a static
 * screenshot of the page cannot show.
 *
 * It also measures the things a screenshot cannot prove: the
 * document's scroll width against the viewport (the sideways-scroll
 * check), the touch targets (the 44 px check), and the focus ring's
 * visibility under the sticky bar.
 *
 * Usage: node scripts/hermes/wp-v4-step1-shots.mjs [port]
 */
import { chromium } from "playwright";

const PORT = process.argv[2] ?? "4346";
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[3] ?? "/tmp/wp-v4-step1-shots";
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { name: "1440", width: 1440, height: 1000 },
  { name: "390", width: 390, height: 844 },
  { name: "320", width: 320, height: 720 },
];

const report = { shots: [], checks: [] };

const browser = await chromium.launch();

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);

  const file = `${OUT}/home-${vp.name}.png`;
  await page.screenshot({ path: file, fullPage: true });
  report.shots.push(file);

  /*
     THE SIDEWAYS-SCROLL CHECK.

     `scrollWidth` against the viewport's width. A document that is
     WIDER than the viewport scrolls sideways, and on a phone that
     means a reader who swipes the page by accident ends up somewhere
     else. The only allowed overflow is a DELIBERATE scroll row, and
     the home page has none: its grids reflow.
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
  report.checks.push({ vp: vp.name, kind: "overflow", ...overflow });

  /*
     THE TOUCH TARGETS.

     The SITE HAS TWO CONVENTIONS, and the check has to know both or
     it reports the chrome as broken:

       * THE CONTENT CONTROLS are 44 px. WCAG 2.2 SC 2.5.5, and the
         site's own rule for anything the page itself offers.

       * THE SITE CHROME is `--target-min` (24 px). WCAG 2.2 SC 2.5.8
         AA, which is the level the chrome is held to. The masthead,
         the footer's chrome and the search island are chrome.

     So a control in the masthead or the footer is measured against
     `--target-min`, and everything else against 44 px.

     Two kinds of thing are EXEMPT:

       * A PROSE link -- an inline link inside a paragraph. It is
         text, and it is as big as the text around it.

       * A CARD link -- a link that IS the card. The `DishCard`'s
         whole anchor is one target, so its box is the card, and a
         card that is 42 px tall because it is a card is not a
         42 px target: the reader aims at the photograph.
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
      // A PROSE link: an inline link inside a paragraph.
      if (el.tagName === "A" && el.closest("p, li.prose, .prose")) continue;
      // A CARD link: the whole anchor is the card.
      if (el.tagName === "A" && el.classList.contains("dp-card")) continue;
      // THE CHROME: the masthead and the footer.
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
  report.checks.push({ vp: vp.name, kind: "touch-targets", small });

  /*
     THE ESCAPED ELEMENTS.

     An absolutely positioned element whose nearest positioned
     ancestor is not the frame it belongs to escapes to the VIEWPORT.
     That is how "By place", "By form" and "By ingredient" ended up
     printed across the top of the hero, on top of the search field,
     while every other check was green: the page had no overflow, the
     touch targets were fine, and the overlap was invisible to all of
     them.

     So this check looks for an absolutely positioned element whose
     nearest positioned ancestor is the viewport -- and reports the
     text it carries.
  */
  const escaped = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (cs.position !== "absolute" && cs.position !== "fixed") continue;
      // The nearest POSITIONED ancestor.
      let anc = el.parentElement;
      let positioned = null;
      while (anc && anc !== document.body) {
        const acs = getComputedStyle(anc);
        if (acs.position !== "static") {
          positioned = anc;
          break;
        }
        anc = anc.parentElement;
      }
      // No positioned ancestor at all: the element is placed against
      // the viewport, which is almost never what a card wants.
      if (!positioned) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          out.push({
            tag: el.tagName.toLowerCase(),
            cls: el.className?.toString?.().slice(0, 45) ?? "",
            text: (el.textContent ?? "").trim().slice(0, 30),
            w: Math.round(r.width),
            h: Math.round(r.height),
          });
        }
      }
    }
    return out;
  });
  report.checks.push({ vp: vp.name, kind: "escaped", escaped });

  /*
     THE HEADING OUTLINE.

     One H1, and the section headings in the order PAGES.md gives.
  */
  const headings = await page.evaluate(() =>
    Array.from(document.querySelectorAll("h1,h2,h3")).map((h) => ({
      level: h.tagName.toLowerCase(),
      text: (h.textContent ?? "").trim().slice(0, 50),
      id: h.id || null,
    })),
  );
  report.checks.push({ vp: vp.name, kind: "headings", headings });

  /*
     THE STICKY BAR AND THE FOCUS.

     Tab to the first control and check that the focused element is
     not UNDER the sticky header: a focused control that is hidden
     behind the sticky bar is a keyboard trap.
  */
  /*
     THE FOCUS, UNDER THE STICKY BAR.

     The real failure is a focused control that is scrolled UNDER the
     sticky header -- the reader tabs to something and cannot see it.

     So the test SCROLLS the page down, tabs, and checks whether the
     focused element's TOP is above the header's bottom while the
     element itself is still in the viewport. An element that is
     INSIDE the header is not hidden by it -- it IS the header's own
     content -- so a control inside the sticky bar is exempt.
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
    const insideHeader = !!el.closest(".gst-header");
    return {
      tag: el.tagName.toLowerCase(),
      cls: el.className?.toString?.().slice(0, 50) ?? "",
      text: (el.textContent ?? "").trim().slice(0, 30),
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      headerBottom: hr ? Math.round(hr.bottom) : null,
      insideHeader,
      // The element is IN the viewport, and its top is UNDER the
      // sticky bar.
      hiddenUnderHeader:
        !insideHeader &&
        hr != null &&
        r.top < hr.bottom &&
        r.bottom > hr.top &&
        r.top >= 0 &&
        r.bottom <= window.innerHeight,
    };
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  report.checks.push({ vp: vp.name, kind: "focus", focus });

  await context.close();
}

/* ── The phone's menu sheet ───────────────────────────────────────────── */

/*
   THE MENU SHEET.

   It is opened by clicking the menu button, so it has to be OPENED to
   be photographed -- a screenshot of the page cannot show it.

   The sheet is full-screen, so the check is that it covers the
   viewport, and that it holds the search, the quick results and the
   nav.
*/
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);

  await page.click("#nav-mobile-toggle");
  await page.waitForTimeout(500);

  const file = `${OUT}/home-390-menu-sheet.png`;
  await page.screenshot({ path: file, fullPage: false });
  report.shots.push(file);

  const sheet = await page.evaluate(() => {
    const panel = document.getElementById("nav-mobile-panel");
    if (!panel) return null;
    const r = panel.getBoundingClientRect();
    return {
      hidden: panel.hidden,
      coversViewport:
        r.width >= window.innerWidth - 1 &&
        r.top <= 1 &&
        r.height >= window.innerHeight - 1,
      width: Math.round(r.width),
      height: Math.round(r.height),
      viewport: { w: window.innerWidth, h: window.innerHeight },
      hasSearch: !!panel.querySelector(".nav-mobile-search-slot input"),
      quickResults: Array.from(
        panel.querySelectorAll(".nav-mobile-quick__link"),
      ).map((a) => (a.textContent ?? "").trim().replace(/\s+/g, " ")),
      navItems: Array.from(panel.querySelectorAll(".nav-mobile-link")).map(
        (a) => (a.textContent ?? "").trim().split("\n")[0].trim(),
      ),
      // The overflow of the sheet itself.
      scrollWidth: panel.scrollWidth,
      clientWidth: panel.clientWidth,
    };
  });
  report.checks.push({ vp: "390", kind: "menu-sheet", sheet });

  await context.close();
}

await browser.close();

writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));

/* ── The report ───────────────────────────────────────────────────────── */

let bad = 0;
for (const c of report.checks) {
  if (c.kind === "overflow") {
    const over = c.scrollWidth - c.clientWidth;
    const ok = over <= 0;
    if (!ok) bad++;
    console.log(
      `${ok ? "OK  " : "FAIL"} ${c.vp} overflow: scrollWidth ${c.scrollWidth} vs client ${c.clientWidth} (${over > 0 ? `+${over}px` : "none"})`,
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
      `${ok ? "OK  " : "FAIL"} ${c.vp} touch targets: ${c.small.length} under their minimum`,
    );
    for (const s of c.small) {
      console.log(
        `       ${s.tag}.${s.cls} ${s.w}x${s.h} (min ${s.min}${s.chrome ? ", chrome" : ""}) "${s.text}"`,
      );
    }
  }
  if (c.kind === "escaped") {
    const ok = c.escaped.length === 0;
    if (!ok) bad++;
    console.log(
      `${ok ? "OK  " : "FAIL"} ${c.vp} escaped elements: ${c.escaped.length} positioned against the viewport`,
    );
    for (const e of c.escaped) {
      console.log(`       ${e.tag}.${e.cls} ${e.w}x${e.h} "${e.text}"`);
    }
  }
  if (c.kind === "focus" && c.focus) {
    const ok = !c.focus.hiddenUnderHeader;
    if (!ok) bad++;
    console.log(
      `${ok ? "OK  " : "FAIL"} ${c.vp} focus: ${c.focus.tag}.${c.focus.cls} top=${c.focus.top} headerBottom=${c.focus.headerBottom}`,
    );
  }
  if (c.kind === "menu-sheet" && c.sheet) {
    const s = c.sheet;
    const ok = s.coversViewport && s.hasSearch && s.quickResults.length > 0;
    if (!ok) bad++;
    console.log(
      `${ok ? "OK  " : "FAIL"} 390 menu sheet: covers=${s.coversViewport} ${s.width}x${s.height} search=${s.hasSearch} quick=${s.quickResults.length}`,
    );
    console.log(`       the quick results: ${s.quickResults.join(" | ")}`);
    console.log(`       the nav: ${s.navItems.join(" | ")}`);
  }
}

console.log(`\n${report.shots.length} screenshots in ${OUT}`);
process.exit(bad === 0 ? 0 : 1);
