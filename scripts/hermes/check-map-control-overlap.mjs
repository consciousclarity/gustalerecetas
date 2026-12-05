/**
 * THE MAP'S SCALE BAR MUST NOT SIT UNDER THE ATTRIBUTION.
 *
 * WHY THIS CHECK EXISTS
 * ---------------------
 * On 2026-12-05 the Phase B journey maps put the scale bar at
 * "bottom-left" -- which is where MapLibre puts the attribution. On a
 * wide map the two sit side by side and do not touch. On a PHONE they
 * do not fit.
 *
 * Measured at 390px, before the fix:
 *
 *     frame   335 x 224
 *     scale   left  11  right  91   (80 wide, 22 tall)
 *     attrib  left  41  right 324   (283 wide, 24 tall)
 *     OVERLAP 50 x 22
 *
 * So the attribution pill covered the RIGHT HALF of the scale bar: the
 * reader saw "00 km", not "100 km", and could not read the scale at
 * all.
 *
 * The attribution cannot move -- it is MapLibre's own control and it
 * has to stay visible for the licence. So the SCALE BAR moved, to the
 * top-left, where nothing else is.
 *
 * WHAT THIS PROVES
 * ----------------
 * At every width it checks, the scale bar's box and the attribution's
 * box do NOT overlap. It measures the rendered boxes -- not the CSS,
 * not the source -- because the overlap was never a CSS bug: it was
 * two MapLibre controls placed in the same corner of a 335px frame.
 *
 * Usage:
 *     node scripts/hermes/check-map-control-overlap.mjs
 *
 * Requires a served build (BASE_URL, default http://127.0.0.1:4325).
 * Exits 0 when there is no overlap, 1 when there is.
 */

import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const URL_UNDER_TEST =
  process.env.TARGET_URL ?? `${BASE}/dishes/bouillabaisse/`;
const WIDTHS = (process.env.WIDTHS ?? "320,390,768,1280")
  .split(",")
  .map((w) => Number(w.trim()))
  .filter((w) => Number.isFinite(w));

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
});

let failures = 0;

for (const width of WIDTHS) {
  // A TALL viewport, so the whole map -- and its controls -- can be in
  // the open at the same time. At 900px tall the map did not fit below
  // the chrome, and the paint check had nothing to judge.
  const page = await browser.newPage({ viewport: { width, height: 1400 } });
  await page.goto(URL_UNDER_TEST, { waitUntil: "domcontentloaded" });
  // The tiles and the controls need a moment to settle.
  await page.waitForTimeout(6000);

  /*
   * SCROLL THE MAP TO THE TOP OF THE VIEWPORT -- THE WORST CASE.
   *
   * The section nav is `position: sticky`, so it sits over the map
   * only when the map has been scrolled up under it. At the page's
   * natural scroll position the nav is far above the map and every
   * control looks clear; scroll the map to the top and the nav lands
   * on it.
   *
   * This is the position the reader is in when they are actually
   * looking at the map, and it is the position in which the scale bar
   * was invisible.
   */
  await page.evaluate(() => {
    const f = document.querySelector(".dj-rail .jmc__frame");
    if (f) {
      /*
       * Put the map's TOP a little BELOW the chrome, so the map is in
       * the open and its own controls are visible -- which is the
       * position the reader is in when they read the map.
       *
       * The chrome is the dish page's sticky section nav AND the site
       * header. Both are measured, not assumed.
       */
      const chrome = document.querySelector(".dsn");
      const header = document.querySelector(".gst-nav");
      const bottom = Math.max(
        chrome ? chrome.getBoundingClientRect().bottom : 0,
        header ? header.getBoundingClientRect().bottom : 0,
      );
      const top = f.getBoundingClientRect().top;
      window.scrollTo(0, window.scrollY + top - bottom - 8);
    }
  });
  await page.waitForTimeout(2500);

  const frames = await page.evaluate(() => {
    const out = [];
    // THE STICKY SECTION NAV.
    //
    // The dish page's section nav is `position: sticky` with a
    // z-index of 30, and at phone widths it hangs OVER the top of the
    // map. A control placed in the map's top-left is therefore
    // UNDER the nav -- invisible, and invisible to a check that only
    // compares the map's own controls.
    //
    // The nav is measured in the same page coordinates as the scale
    // bar, so the two can be compared.
    const nav = document.querySelector(".dsn");
    const navRect = nav ? nav.getBoundingClientRect() : null;
    // The site header is sticky too, and it is ABOVE the section nav.
    const header = document.querySelector(".gst-nav");
    const headerRect = header ? header.getBoundingClientRect() : null;

    for (const f of document.querySelectorAll(".jmc__frame")) {
      const r = f.getBoundingClientRect();
      const rel = (el) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return {
          left: b.left - r.left,
          right: b.right - r.left,
          top: b.top - r.top,
          bottom: b.bottom - r.top,
        };
      };
      const abs = (el) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return {
          left: b.left,
          right: b.right,
          top: b.top,
          bottom: b.bottom,
        };
      };
      const scale = rel(f.querySelector(".maplibregl-ctrl-scale"));
      const attrib = rel(f.querySelector(".maplibregl-ctrl-attrib"));
      if (!scale || !attrib) continue;
      const ox = Math.max(
        0,
        Math.min(scale.right, attrib.right) - Math.max(scale.left, attrib.left),
      );
      const oy = Math.max(
        0,
        Math.min(scale.bottom, attrib.bottom) - Math.max(scale.top, attrib.top),
      );

      // The scale bar against the sticky nav, in PAGE coordinates.
      const scaleAbs = abs(f.querySelector(".maplibregl-ctrl-scale"));
      let navOverlapX = 0;
      let navOverlapY = 0;
      if (scaleAbs && navRect) {
        navOverlapX = Math.max(
          0,
          Math.min(scaleAbs.right, navRect.right) -
            Math.max(scaleAbs.left, navRect.left),
        );
        navOverlapY = Math.max(
          0,
          Math.min(scaleAbs.bottom, navRect.bottom) -
            Math.max(scaleAbs.top, navRect.top),
        );
      }

      /*
       * WHAT IS ACTUALLY PAINTED AT THE SCALE BAR'S CENTRE?
       *
       * The box can be visible, un-clipped and still INVISIBLE to the
       * reader, because something else is painted over it. This is
       * the check that named the culprit: `elementFromPoint` returned
       * the section nav, not the scale bar.
       */
      /*
       * ONLY A VISIBLE FRAME CAN BE PAINTED.
       *
       * The journey rail is a HORIZONTAL strip: at 390px seven maps
       * sit side by side and only the first one or two are in the
       * viewport. `elementFromPoint` returns null for the others --
       * they are off the screen, not covered.
       *
       * So the paint check only judges a frame that is inside the
       * viewport. The others are still checked for the two OVERLAPS,
       * which are computed from their boxes and do not need to be on
       * screen.
       */
      /*
       * A FRAME THAT IS UNDER THE PAGE CHROME IS NOT A DEFECT.
       *
       * The page has TWO pieces of sticky chrome over the map: the
       * site header (`.gst-nav`, at the very top of the viewport) and
       * the dish page's section nav (`.dsn`). When the map is scrolled
       * under the site header, the scale bar of that map is under the
       * header -- and that is CORRECT: the reader is looking at the
       * header, not at that map.
       *
       * So the paint check only judges a frame whose scale bar is
       * BELOW the chrome. A frame under the chrome is not a defect;
       * a frame in the open with something painted over its scale bar
       * is.
       */
      /*
       * THE FRAME AND ITS SCALE BAR MUST BOTH BE ON SCREEN.
       *
       * The journey rail is a horizontal strip of maps, so most of
       * them are off to the side. `elementFromPoint` returns null for
       * a point that is outside the viewport, and null is NOT the
       * same as "covered" -- it means "not there to be seen".
       *
       * So the paint check only judges a scale bar whose own box is
       * inside the viewport.
       */
      const inViewport =
        scaleAbs !== null &&
        scaleAbs.top >= 0 &&
        scaleAbs.bottom <= window.innerHeight &&
        scaleAbs.left >= 0 &&
        scaleAbs.right <= window.innerWidth;

      // The bottom of the sticky chrome.
      const chromeBottom = Math.max(
        ...[navRect, headerRect].filter(Boolean).map((c) => c.bottom),
      );

      const belowChrome = scaleAbs ? scaleAbs.top >= chromeBottom : false;

      const cx = Math.round(
        scaleAbs.left + (scaleAbs.right - scaleAbs.left) / 2,
      );
      const cy = Math.round(
        scaleAbs.top + (scaleAbs.bottom - scaleAbs.top) / 2,
      );
      const painted = inViewport ? document.elementFromPoint(cx, cy) : null;
      const paintedCls = painted
        ? String(painted.className || painted.tagName)
        : inViewport
          ? "nothing (no element)"
          : "off-screen";

      out.push({
        frameW: Math.round(r.width),
        inViewport,
        frameInViewport:
          r.top < window.innerHeight &&
          r.bottom > 0 &&
          r.left < window.innerWidth &&
          r.right > 0,
        belowChrome,
        scale,
        attrib,
        overlapX: Math.round(ox),
        overlapY: Math.round(oy),
        navOverlapX: Math.round(navOverlapX),
        navOverlapY: Math.round(navOverlapY),
        paintedAtScale: paintedCls,
        scaleIsPainted:
          !inViewport || !belowChrome
            ? null
            : !!painted &&
              (painted === f.querySelector(".maplibregl-ctrl-scale") ||
                !!painted.closest(".maplibregl-ctrl-scale")),
      });
    }
    return out;
  });

  if (frames.length === 0) {
    console.log(
      `  FAIL ${width}px -- no map frame was found. The page did not render ` +
        `the journey maps, so this check proves nothing.`,
    );
    failures += 1;
    await page.close();
    continue;
  }

  for (const f of frames) {
    if (f.overlapX > 0 && f.overlapY > 0) {
      console.log(
        `  FAIL ${width}px -- the scale bar and the attribution OVERLAP by ` +
          `${f.overlapX}x${f.overlapY}px in a ${f.frameW}px frame. ` +
          `The scale bar reads as a truncated number.`,
      );
      failures += 1;
    }
    if (f.navOverlapX > 0 && f.navOverlapY > 0) {
      console.log(
        `  FAIL ${width}px -- the scale bar is UNDER the sticky section nav ` +
          `(${f.navOverlapX}x${f.navOverlapY}px of overlap). It is rendered ` +
          `but the reader cannot see it.`,
      );
      failures += 1;
    }
    if (f.scaleIsPainted === false) {
      console.log(
        `  FAIL ${width}px -- the scale bar's box is at its place, but the ` +
          `pixel at its centre is "${f.paintedAtScale}", not the scale bar. ` +
          `Something is painted OVER it: the reader cannot see the scale.`,
      );
      failures += 1;
    }
  }

  const worst = frames.reduce(
    (m, f) => Math.max(m, f.overlapX * f.overlapY),
    0,
  );
  const worstNav = frames.reduce(
    (m, f) => Math.max(m, f.navOverlapX * f.navOverlapY),
    0,
  );
  const visible = frames.filter((f) => f.inViewport && f.belowChrome);
  const painted = visible.length > 0 && visible.every((f) => f.scaleIsPainted);

  /*
   * A CHECK THAT JUDGES NOTHING IS NOT A PASS.
   *
   * If the scroll or the layout moves so that no scale bar is on
   * screen, the paint check would silently pass having checked
   * nothing -- and the bug it exists to catch would come back
   * unnoticed. So a width with nothing to judge is a FAILURE, not a
   * pass.
   */
  if (visible.length === 0) {
    console.log(
      `  FAIL ${width}px -- NO map's scale bar was on screen, so the paint ` +
        `check judged NOTHING. It cannot pass by checking nothing.`,
    );
    failures += 1;
  }
  console.log(
    `  ok   ${width}px -- ${frames.length} map(s), worst attribution overlap ` +
      `${worst}px, worst sticky-nav overlap ${worstNav}px, scale bar ` +
      `${painted ? "is painted" : "IS NOT PAINTED"} ` +
      `(${visible.length} map(s) in the open)`,
  );
  await page.close();
}

await browser.close();

console.log();
if (failures > 0) {
  console.log(`  ${failures} check(s) FAILED`);
  process.exit(1);
}
console.log(
  "  THE SCALE BAR IS CLEAR OF THE ATTRIBUTION AND OF THE STICKY NAV",
);
