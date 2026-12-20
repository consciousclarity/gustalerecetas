/**
 * The Step 5 captures: the five new sections, at 390 px and 1440 px.
 *
 * USAGE
 * -----
 *   node scripts/hermes/wp-v3-step5-shots.mjs
 *
 * Needs the mock API on :8742 and the built site served on :4345.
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
const OUT = process.env.SHOTS_OUT ?? "/tmp/wp-v3-step5-shots";

/**
 * THE FIXTURES.
 *
 * Each one proves something the others cannot:
 *
 *   nasi-goreng      -- two family relations and one resemblance, so
 *                       all three columns have something to say.
 *   ramen-japanese   -- a resemblance AND a same-family member, so
 *                       the "no repeat" rule has something to exclude.
 *   moussaka-greek   -- the SPARSE dish: two resemblances and no
 *                       family, and no journey.
 *   bulgur           -- the RTL fixture.
 *   chongqing-hot-pot -- nine chapters, so the sources list has the
 *                       chapter sources to number.
 */
const FIXTURES = [
  { slug: "nasi-goreng", label: "nasi-goreng" },
  { slug: "ramen-japanese", label: "ramen-japanese" },
  { slug: "moussaka-greek", label: "moussaka-greek" },
  { slug: "bulgur", label: "bulgur-rtl" },
  { slug: "chongqing-hot-pot", label: "chongqing-hot-pot" },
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

for (const fixture of FIXTURES) {
  const page = await ctx.newPage();
  await page.setViewportSize({
    width: 1440,
    height: VIEWPORTS[1].height,
  });
  await page.goto(`${BASE}/dishes/${fixture.slug}/`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForTimeout(700);

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(500);

    // The whole page, for the reading order.
    await page.screenshot({
      path: `${OUT}/${fixture.label}-${vp.name}-page.png`,
      fullPage: true,
    });

    /*
        THE SECTION CROPS.

        Each section is captured on its own, so a reader can look at
        one thing -- the three columns, the sources list -- without
        hunting for it in a full-page shot.
    */
    const sections = [
      ["connections", ".dish-connections-block"],
      // the culture section has no class of its own -- it is found by
      // the id its heading owns.
      ["culture", 'section[aria-labelledby="culture-heading"]'],
      ["variants", ".dish-variants-block"],
      ["recipes", ".dish-recipes-block"],
      ["explore", ".dp-explore"],
      ["sources", ".dish-sources-block"],
    ];

    for (const [name, selector] of sections) {
      const el = page.locator(selector).first();
      if ((await el.count()) === 0) continue;
      await el.scrollIntoViewIfNeeded({ timeout: 10000 });
      await page.waitForTimeout(250);
      await el.screenshot({
        path: `${OUT}/${fixture.label}-${vp.name}-${name}.png`,
      });
    }
  }

  await page.close();
  console.log(`captured ${fixture.label}`);
}

await browser.close();
console.log(`wp-v3-step5 shots: all fixtures captured into ${OUT}`);
