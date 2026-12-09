#!/usr/bin/env node

/**
 * THE PHASE C ARCHIVAL STACK SCREENSHOTS.
 *
 * Six captures: three dishes at two widths.
 *
 *   laksa               the NEW Tier-2 Component Stack, on a dish that
 *                       has a depth bundle and no plate
 *   chongqing-hot-pot   the EXISTING 8-marker interactive anatomy, which
 *                       this change must NOT have broken
 *   moussaka-greek      the UNIVERSAL fallback on an ordinary dish --
 *                       proving there is no slug-specific branching
 *
 * THE DEV TOOLBAR
 * ----------------
 * The toolbar lives in a SHADOW ROOT, so a `display: none` on the host
 * does not hide the visible bar -- and a toolbar hidden with
 * `visibility` still casts a shadow into the capture, which reads as
 * a piece of the site in a review screenshot. So it is REMOVED from
 * the DOM.
 *
 * And Astro's dev client MOUNTS it ASYNCHRONOUSLY, so a single
 * removal is undone a frame later. So it is removed, then removed
 * again, and the COUNT is taken AFTER the removal -- a count taken
 * before would pass for a toolbar that is still in the capture.
 *
 * THE FRAMING
 * -----------
 * A viewport capture of a page whose subject is far down the document
 * frames the WRONG thing. So each shot SCROLLS ITS SUBJECT INTO
 * VIEW and then ASSERTS that it is in frame -- a screenshot of the
 * wrong section is worse than no screenshot.
 *
 * The scroll is taken, settled, and taken AGAIN: the page may have
 * grown while the islands hydrated, and a scroll taken against the
 * old height lands in the wrong place.
 *
 * Usage:
 *   BASE_URL=http://127.0.0.1:4321 \
 *   OUT_DIR=docs/pr<N>-screenshots \
 *   node scripts/hermes/phase-c-archival-shots.mjs
 */

import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const OUT_DIR = process.env.OUT_DIR ?? "/tmp/phase-c-archival-shots";

/**
 * THE WIDTHS.
 *
 * 1280 and 390 are the two the brief asks to be captured. 320 and 768
 * are MEASURED at the same time -- the brief asks for zero horizontal
 * overflow at 320/390/768/1280, and a screenshot at 390 does not
 * prove the 320 case.
 *
 * So the widths that are NOT captured are still checked: the overflow
 * assertion runs for every width, and only the PNG is written for the
 * two the brief names.
 */
const WIDTHS = [320, 390, 768, 1280];

/** The widths whose PNG is committed. */
const CAPTURE_WIDTHS = new Set([1280, 390]);

/**
 * THE SHOTS.
 *
 * `focus` is the element the shot is framed on. For the two fallback
 * dishes it is the stack; for chongqing it is the anatomy's own
 * figure, because that is the thing the shot is PROVING is intact.
 */
const DISHES = [
  {
    slug: "laksa",
    focus: ".field-guide-baseline--stack",
    label: "the Tier-2 Component Stack",
  },
  {
    slug: "chongqing-hot-pot",
    // The whole ANATOMY SECTION, not the figure and not a marker.
    //
    // `.field-guide-figure` does not exist -- the drawing is
    // `.field-guide-anatomy__image` -- and `.field-guide-marker` is
    // the FIRST marker, so the old selector scrolled to marker #1 and
    // framed the middle of the drawing, cutting off its top half and
    // the heading above it.
    //
    // The section is the right subject: it carries the heading, the
    // full SVG drawing and the markers together, which is exactly
    // what the shot has to prove is intact.
    focus: ".depth-section--anatomy",
    label: "the existing 8-marker interactive anatomy",
  },
  {
    slug: "moussaka-greek",
    focus: ".field-guide-baseline--stack",
    label: "the universal fallback on an ordinary dish",
  },
];

/**
 * THE TOOLBAR REMOVAL.
 *
 * Run REPEATEDLY, because the dev client mounts the toolbar
 * asynchronously and undoes a single removal.
 */
const STRIP_TOOLBAR = () => {
  for (const el of document.querySelectorAll(
    "astro-dev-toolbar, astro-dev-overlay",
  )) {
    el.remove();
  }
};

/** How many toolbar elements are still in the DOM. */
const TOOLBAR_COUNT = () =>
  document.querySelectorAll("astro-dev-toolbar, astro-dev-overlay").length;

/**
 * THE PAD, IN PIXELS: HOW MUCH OF THE TOP OF THE VIEWPORT IS COVERED
 * BY THE STICKY BARS.
 *
 * The site header is sticky at the top. The dish section rail (`.dsn`)
 * is sticky BELOW it on a phone -- `top: 68px`, 36px tall -- so the
 * two together cover the first 104px of a 390px-wide viewport.
 *
 * Both are MEASURED from the live DOM:
 *
 *   - the header's own height;
 *   - the rail's own height and its `top` offset, so the pad is the
 *     rail's BOTTOM edge -- where the rail actually ends -- and not
 *     the header's height plus a guess.
 *
 * On a desktop width the rail is not sticky, so the pad is the
 * header's height alone.
 */
const measureStickyPad = async (page) =>
  page.evaluate(() => {
    const header = document.querySelector("header");
    const headerHeight = header ? header.getBoundingClientRect().height : 0;

    const rail = document.querySelector(".dsn");
    if (rail && getComputedStyle(rail).position === "sticky") {
      // THE RAIL'S STICKY BOTTOM, COMPUTED -- NOT MEASURED FROM ITS
      // LIVE RECT.
      //
      // A sticky element's rect is its LIVE position, and BEFORE the
      // scroll the rail is way down the page at its natural position
      // (its bottom measured 934px on a 900px viewport). Reading the
      // pad from that rect pushed the subject 950px down the page --
      // clean off the screen.
      //
      // The rail's PINNED position is what matters, and it is the CSS
      // `top` offset plus the rail's own height: `top: 68px` plus
      // 54px of rail is a bottom edge at 122px, which is where the
      // rail sits once it has stuck.
      const style = getComputedStyle(rail);
      const offset = Number.parseFloat(style.top);
      const height = rail.getBoundingClientRect().height;
      const pinnedBottom =
        Number.isFinite(offset) && offset > 0 ? offset + height : headerHeight;
      if (pinnedBottom > headerHeight) {
        return Math.ceil(pinnedBottom) + 16;
      }
    }
    return Math.ceil(headerHeight) + 16;
  });

/** Scroll a selector into view, `pad` pixels from the top of the frame. */
const scrollTo = ({ sel, pad }) => {
  const el = document.querySelector(sel);
  if (!el) return;
  const y = window.scrollY + el.getBoundingClientRect().top - pad;
  window.scrollTo({ top: Math.max(0, y), behavior: "instant" });
};

await mkdir(OUT_DIR, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
});
let failures = 0;

for (const dish of DISHES) {
  for (const width of WIDTHS) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      deviceScaleFactor: 1,
    });

    const res = await page.goto(`${BASE_URL}/dishes/${dish.slug}/`, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });
    if (res?.status() !== 200) {
      console.error(
        `  FAIL -- ${dish.slug}@${width} answered ${res?.status()}`,
      );
      failures += 1;
      await page.close();
      continue;
    }

    // Wait for the subject, not for the network.
    await page.waitForSelector(dish.focus, { timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(1200);

    // Take the scroll, settle, take it AGAIN.
    //
    // The pad MUST clear BOTH sticky bars, or the subject is framed
    // UNDER one of them.
    //
    // There are TWO of them on a phone. The site header is sticky at
    // the top, and the dish section rail (`.dsn`) is sticky directly
    // BELOW it at `top: 68px`, 36px tall -- so together they occupy
    // the first 104px of the viewport. Padding by the header alone
    // (85px) framed the subject behind the rail, and the shot showed
    // the top half of "Inside this Laksa" chopped off.
    //
    // Both are MEASURED, not assumed: the header's height and the
    // rail's height and its `top` offset are read from the live DOM,
    // so the pad cannot drift away from the bars it exists to clear.
    const pad = await measureStickyPad(page);

    await page.evaluate(scrollTo, { sel: dish.focus, pad });
    await page.waitForTimeout(400);
    await page.evaluate(scrollTo, { sel: dish.focus, pad });
    await page.waitForTimeout(400);

    // Strip the toolbar, and STRIP IT AGAIN.
    await page.evaluate(STRIP_TOOLBAR);
    await page.waitForTimeout(150);
    await page.evaluate(STRIP_TOOLBAR);
    await page.waitForTimeout(150);

    // The count is taken AFTER the removal.
    const toolbar = await page.evaluate(TOOLBAR_COUNT);
    if (toolbar !== 0) {
      console.error(
        `  FAIL -- ${dish.slug}@${width}: ${toolbar} toolbar element(s) left in the DOM`,
      );
      failures += 1;
    }

    // AND CHECK THAT THE RIGHT THING IS IN FRAME.
    const inFrame = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return { ok: false, why: "the element is not in the DOM" };
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const header = document.querySelector("header");
      const headerHeight = header ? header.getBoundingClientRect().height : 0;
      if (r.bottom < 0 || r.top > vh) {
        return {
          ok: false,
          why: `it is off screen (top ${Math.round(r.top)})`,
        };
      }
      // The subject must clear EVERY sticky bar, not just the header.
      // The rail (`.dsn`) is sticky below the header on a phone, and
      // a subject framed behind it is chopped in half.
      const rail = document.querySelector(".dsn");
      let stickyBottom = headerHeight;
      if (rail && getComputedStyle(rail).position === "sticky") {
        const offset = Number.parseFloat(getComputedStyle(rail).top);
        const railHeight = rail.getBoundingClientRect().height;
        if (Number.isFinite(offset) && offset > 0) {
          stickyBottom = Math.max(stickyBottom, offset + railHeight);
        }
      }
      if (r.top < stickyBottom) {
        return {
          ok: false,
          why: `it starts under the sticky bars (top ${Math.round(r.top)}, they reach ${Math.round(stickyBottom)}px)`,
        };
      }
      return { ok: true };
    }, dish.focus);
    if (!inFrame.ok) {
      console.error(`  FAIL -- ${dish.slug}@${width}: ${inFrame.why}`);
      failures += 1;
    }

    // AND CHECK THERE IS NO HORIZONTAL OVERFLOW. The brief asks for
    // zero horizontal overflow at 320/390/768/1280, and a screenshot
    // is not a measurement.
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    if (overflow.scrollWidth > overflow.clientWidth + 1) {
      console.error(
        `  FAIL -- ${dish.slug}@${width}: horizontal overflow (${overflow.scrollWidth} > ${overflow.clientWidth})`,
      );
      failures += 1;
    }

    if (CAPTURE_WIDTHS.has(width)) {
      const file = path.join(OUT_DIR, `${dish.slug}-${width}.png`);
      await page.screenshot({ path: file });
      console.log(`  OK -- ${dish.slug}@${width} -> ${file}`);
    } else {
      console.log(`  ok  -- ${dish.slug}@${width} (measured, not captured)`);
    }
    await page.close();
  }
}

await browser.close();

if (failures > 0) {
  console.error(`\n${failures} problem(s).`);
  process.exit(1);
}
console.log("\nAll shots taken.");
