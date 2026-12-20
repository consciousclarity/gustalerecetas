/**
 * The Step 6 captures: locale parity, RTL, and the phone widths.
 *
 * USAGE
 * -----
 *   node scripts/hermes/wp-v3-step6-shots.mjs
 *
 * Needs the mock API on :8742 and the built site served on :4345.
 *
 * WHAT THESE PROVE
 *
 *   1. THE LOCALISED PAGE IS THE SAME PAGE. The Spanish and the
 *      Arabic pages are captured whole, so a reader can look at the
 *      sections and see that they are the English page's sections in
 *      the same order.
 *
 *   2. THE RTL PAGE READS RIGHT TO LEFT. The Arabic build is `dir=rtl`
 *      and the capture shows the sections mirrored.
 *
 *   3. 320 px HAS NO SIDEWAYS SCROLL. The overflow is measured in the
 *      DOM, not judged from the picture: a crop can look clipped when
 *      the page is not, and the other way round.
 *
 * THE FIXED HEADER IS TAKEN OUT OF THE WAY FOR THE ELEMENT CROPS.
 *
 * The site's header is `position: fixed`, so it covers the top of any
 * element screenshot whose element starts near the top of the viewport.
 * It changes the crop, not the page.
 */

import { mkdirSync, rmSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.SHOTS_BASE ?? "http://127.0.0.1:4345";
const OUT = process.env.SHOTS_OUT ?? "/tmp/wp-v3-step6-shots";

/**
 * THE PAGES.
 *
 * Each one proves something the others cannot:
 *
 *   nasi-goreng (en)  -- the English page, for comparison.
 *   nasi-goreng (es)  -- a LOCALISED page: the same page, in another
 *                        language's route.
 *   bulgur (ar)       -- the RTL build.
 *   bulgur (en)       -- the same dish in the English route, so the
 *                        RTL capture has something to compare with.
 *   chongqing-hot-pot -- nine chapters, so the sources list has the
 *                        chapter sources to number.
 *   moussaka-greek    -- the SPARSE dish: two resemblances and no
 *                        family, and no journey.
 */
const PAGES = [
  { path: "/dishes/nasi-goreng/", label: "nasi-goreng-en" },
  { path: "/es/dishes/nasi-goreng/", label: "nasi-goreng-es" },
  { path: "/ar/dishes/bulgur/", label: "bulgur-ar" },
  { path: "/dishes/bulgur/", label: "bulgur-en" },
  { path: "/dishes/chongqing-hot-pot/", label: "chongqing-hot-pot" },
  { path: "/dishes/moussaka-greek/", label: "moussaka-greek" },
];

const VIEWPORTS = [
  { name: "390", width: 390, height: 1400 },
  { name: "1440", width: 1440, height: 1200 },
];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 1200 },
  deviceScaleFactor: 1,
});

/* ── THE WHOLE PAGE, AT BOTH WIDTHS ────────────────────────────────── */
for (const entry of PAGES) {
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1440, height: VIEWPORTS[1].height });
  await page.goto(`${BASE}${entry.path}`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForTimeout(700);

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(500);
    await page.screenshot({
      path: `${OUT}/${entry.label}-${vp.name}-page.png`,
      fullPage: true,
    });
  }
  await page.close();
}

/* ── THE SECTION CROPS, ON THE LOCALISED PAGE ──────────────────────── */
{
  const page = await ctx.newPage();
  await page.goto(`${BASE}/es/dishes/nasi-goreng/`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForTimeout(900);
  // The fixed header covers the top of an element crop.
  await page.addStyleTag({
    content: "header.gst-header, .gst-header { position: static !important; }",
  });

  const sections = [
    ["connections", ".dish-connections-block"],
    ["culture", 'section[aria-labelledby="culture-heading"]'],
    ["history", ".dp-history"],
    ["where", ".dp-where"],
    ["sources", ".dish-sources-block"],
  ];
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(400);
    for (const [name, selector] of sections) {
      const el = await page.$(selector);
      if (!el) continue;
      await el
        .screenshot({ path: `${OUT}/locale-es-${name}-${vp.name}.png` })
        .catch(() => {});
    }
  }
  await page.close();
}

/* ── THE RTL CROPS ─────────────────────────────────────────────────── */
{
  const page = await ctx.newPage();
  await page.goto(`${BASE}/ar/dishes/bulgur/`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForTimeout(900);
  await page.addStyleTag({
    content: "header.gst-header, .gst-header { position: static !important; }",
  });
  const sections = [
    ["connections", ".dish-connections-block"],
    ["where", ".dp-where"],
    ["sources", ".dish-sources-block"],
  ];
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(400);
    for (const [name, selector] of sections) {
      const el = await page.$(selector);
      if (!el) continue;
      await el
        .screenshot({ path: `${OUT}/rtl-ar-${name}-${vp.name}.png` })
        .catch(() => {});
    }
  }
  await page.close();
}

/* ── THE OVERFLOW MEASUREMENT AT 320 px ────────────────────────────── */
{
  const page = await ctx.newPage();
  let failures = 0;
  for (const entry of PAGES) {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(`${BASE}${entry.path}`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.waitForTimeout(900);
    const r = await page.evaluate(() => {
      const doc = document.documentElement;
      // An element inside a horizontal scroller is NOT an offender:
      // that is what makes it a scroller.
      const inScroller = (el) => {
        for (let n = el; n; n = n.parentElement) {
          const s = getComputedStyle(n);
          if (
            s.overflowX === "auto" ||
            s.overflowX === "scroll" ||
            s.overflowX === "hidden" ||
            s.overflowX === "clip"
          ) {
            return true;
          }
        }
        return false;
      };
      const offenders = [];
      for (const el of document.querySelectorAll("body *")) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (r.right > window.innerWidth + 1 && !inScroller(el)) {
          offenders.push(
            `${el.tagName.toLowerCase()}.${(el.className || "").toString().split(" ")[0]} right=${Math.round(r.right)}`,
          );
        }
      }
      return {
        clientWidth: doc.clientWidth,
        scrollWidth: doc.scrollWidth,
        offenders: offenders.slice(0, 6),
        dir: doc.getAttribute("dir"),
      };
    });
    const ok = r.clientWidth === r.scrollWidth && r.offenders.length === 0;
    if (!ok) failures += 1;
    console.log(
      `[${ok ? " ok " : "FAIL"}] ${entry.label} at 320 px -- client=${r.clientWidth} scroll=${r.scrollWidth} dir=${r.dir}` +
        (r.offenders.length ? `; offenders: ${r.offenders.join(", ")}` : ""),
    );
  }
  await page.close();
  if (failures) {
    console.log(`${failures} page(s) scroll sideways at 320 px`);
    process.exitCode = 1;
  }
}

await browser.close();
console.log(`step6 shots: written to ${OUT}`);
