#!/usr/bin/env node
/**
 * The WP-V3 Step 3 screenshots: the "Where it belongs" section and the
 * "Find it near you" band, at 390 px and 1440 px, on the fixtures.
 *
 * Usage:
 *     node scripts/hermes/wp-v3-step3-shots.mjs
 *
 * Environment:
 *     BASE_URL   the built site (default http://127.0.0.1:4334)
 *     SHOT_DIR   where the PNGs go (default /tmp/wp-v3-step3-shots)
 *
 * THE FIXTURES.
 *
 * §6 names the rich dishes (`nasi-goreng`, `chongqing-hot-pot`), the
 * many-forms dish (`ramen`), the right-to-left one (`maqluba`) and a
 * sparse dish. Two of those are not BUILDABLE from the committed
 * capture, and the reasons are in the README beside the shots:
 *
 *   * `maqluba` is not in the capture at all, so `bulgur` stands in --
 *     and it is the RIGHT substitute, because its Arabic name is a
 *     true ENDONYM (`kind: endonym`), not a machine translation. Every
 *     dish in the capture has a machine-translated Arabic name, so
 *     "has an Arabic name" would prove nothing.
 *
 *   * 95 of the 100 built dishes have NO ingredient rows, so the
 *     "What's in it" section is EMPTY on most of them.
 *
 * WHAT EACH FIXTURE SHOWS.
 *
 *   * `nasi-goreng`     -- the legacy group and two ordinary venues.
 *   * `chongqing-hot-pot` -- the "Places of related dishes" group WITH
 *     the dashed mark, and the COMPETING CLAIMS: two venues both
 *     credited with the dish, under a Disputed label, with no winner.
 *   * `ramen-japanese`  -- one venue whose status was checked more
 *     than 12 months ago, so it reads "Status not checked".
 *   * `bulgur`          -- the RIGHT-TO-LEFT fixture.
 *   * `moussaka-greek`  -- the SPARSE one: NO venues, so the
 *     "Historic venues" H3 must not appear at all.
 *
 * The venues come from `apps/web/scripts/mock-depth-fixture.json`,
 * which is a fixture: it never leaves the machine.
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4334";
const SHOT_DIR = process.env.SHOT_DIR ?? "/tmp/wp-v3-step3-shots";

const FIXTURES = [
  { slug: "nasi-goreng", file: "nasi-goreng" },
  { slug: "chongqing-hot-pot", file: "chongqing-hot-pot" },
  { slug: "ramen-japanese", file: "ramen-japanese" },
  { slug: "bulgur", file: "bulgur-rtl" },
  { slug: "moussaka-greek", file: "moussaka-greek-sparse" },
];

const VIEWPORTS = [
  { width: 390, height: 844, tag: "390" },
  { width: 1440, height: 900, tag: "1440" },
];

mkdirSync(SHOT_DIR, { recursive: true });

const browser = await chromium.launch();

for (const viewport of VIEWPORTS) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  for (const fixture of FIXTURES) {
    const url = `${BASE_URL}/dishes/${fixture.slug}/`;
    const response = await page.goto(url, { waitUntil: "domcontentloaded" });
    if (!response || !response.ok()) {
      throw new Error(
        `${url} -> ${response ? response.status() : "no response"}`,
      );
    }

    await page
      .evaluate(() => {
        for (const el of document.querySelectorAll("astro-dev-toolbar")) {
          el.remove();
        }
      })
      .catch(() => {});

    await page.waitForSelector(".dp-where, .dp-map__frame", { timeout: 15000 });

    /*
       WAIT FOR THE MAP.

       The map is an island mounted with `client:visible`, so it does
       not even START until it is scrolled near the viewport -- and then
       it has to fetch the basemap style and the tiles.

       So the script scrolls the map into view and WAITS FOR IT TO BE
       READY, rather than taking a shot of a map that has not loaded.
       A shot of "Loading the map..." is a shot of the loading state,
       and it proves nothing about the map.
    */
    const hasMap = await page
      .$(".dp-map__canvas")
      .then((el) => !!el)
      .catch(() => false);
    if (hasMap) {
      await page
        .evaluate(() =>
          document
            .querySelector(".dp-map__canvas")
            ?.scrollIntoView({ block: "center" }),
        )
        .catch(() => {});
      await page
        .waitForFunction(
          () =>
            !!document.querySelector(".dp-map__canvas.is-ready") ||
            !!document.querySelector(".dp-map__note--warn"),
          { timeout: 30000 },
        )
        .catch(() => {});
      await page.waitForTimeout(2500);
    }
    await page.waitForTimeout(500);

    const file = `${SHOT_DIR}/${fixture.file}-${viewport.tag}.png`;
    await page.screenshot({ path: file, fullPage: false });
    console.log(`ok   ${fixture.slug} @${viewport.tag}px -- ${file}`);

    /*
       THE CROPS.

       A crop is taken from the VIEWPORT, so the section has to be
       scrolled into view first -- a section below the fold has no box
       in it, and the crop fails with "Clipped area is either empty or
       outside the resulting image".

       And the crop takes a MARGIN on the left: a crop that starts
       exactly at the section's left edge eats the first few pixels of
       the text, and a review reads that as "the left edge is clipped".
       The page was fine; the crop was tight.
    */
    for (const [selector, suffix] of [
      [".dp-where", "where"],
      [".dp-venue", "venues"],
      [".dp-band", "nearby"],
    ]) {
      const el = await page.$(selector);
      if (!el) continue;
      await el.scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(250);
      const box = await el.boundingBox();
      if (!box || box.height < 20) continue;

      const margin = 24;
      const cropLeft = Math.max(0, box.x - margin);
      const cropWidth = Math.min(viewport.width - cropLeft, box.width + margin);
      const height = Math.min(
        viewport.height - Math.max(0, box.y),
        2400,
        box.height,
      );
      if (height < 20) continue;

      await page.screenshot({
        path: `${SHOT_DIR}/${fixture.file}-${viewport.tag}-${suffix}.png`,
        clip: { x: cropLeft, y: Math.max(0, box.y), width: cropWidth, height },
      });
      console.log(`ok   ${fixture.slug} @${viewport.tag}px -- ${suffix} crop`);
    }
  }
  await context.close();
}

await browser.close();
console.log("");
console.log("wp-v3-step3 shots: all fixtures captured.");
