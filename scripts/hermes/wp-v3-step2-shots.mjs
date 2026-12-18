#!/usr/bin/env node
/**
 * The WP-V3 Step 2 screenshots: the Culture section and the "What's in
 * it" section, at 390 px and 1440 px, on the fixtures.
 *
 * Usage:
 *     node scripts/hermes/wp-v3-step2-shots.mjs
 *
 * Environment:
 *     BASE_URL   the built site (default http://127.0.0.1:4334)
 *     SHOT_DIR   where the PNGs go (default /tmp/wp-v3-step2-shots)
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
 *     "What's in it" section is EMPTY on most of them. `moussaka-
 *     greek` (23 rows) and `bouillabaisse` (10 rows) have them, and
 *     one of those has to be in the set or the section cannot be seen
 *     at all.
 *
 * THE CULTURE DATA IS A FIXTURE.
 *
 * The committed capture carries no `depth` key, so every dish's
 * depth fetch 404s in a mock build and the Culture section renders
 * NOTHING -- and a section that renders nothing cannot be
 * photographed. `apps/web/scripts/mock-depth-fixture.json` fills that
 * gap, and it is a fixture: it never leaves the machine.
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4334";
const SHOT_DIR = process.env.SHOT_DIR ?? "/tmp/wp-v3-step2-shots";

const FIXTURES = [
  { slug: "nasi-goreng", file: "nasi-goreng" },
  { slug: "chongqing-hot-pot", file: "chongqing-hot-pot" },
  { slug: "ramen-japanese", file: "ramen-japanese" },
  { slug: "bulgur", file: "bulgur-rtl" },
  { slug: "moussaka-greek", file: "moussaka-greek-sparse" },
  { slug: "bouillabaisse", file: "bouillabaisse-ingredients" },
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

    // The Astro dev toolbar is not in a production build, but the
    // toolbar's script can still be present in a preview server, and
    // it draws over the page.
    await page
      .evaluate(() => {
        for (const el of document.querySelectorAll("astro-dev-toolbar")) {
          el.remove();
        }
      })
      .catch(() => {});

    await page.waitForSelector(".dp-culture, .dp-made", { timeout: 15000 });
    await page.waitForTimeout(400);

    const file = `${SHOT_DIR}/${fixture.file}-${viewport.tag}.png`;
    await page.screenshot({ path: file, fullPage: false });
    console.log(`ok   ${fixture.slug} @${viewport.tag}px -- ${file}`);

    // A crop of each of the two sections, so the review can look at
    // the section itself rather than at the first screen.
    for (const [selector, suffix] of [
      [".dp-culture", "culture"],
      [".dp-made", "made"],
    ]) {
      const el = await page.$(selector);
      if (!el) continue;
      const box = await el.boundingBox();
      if (!box || box.height < 20) continue;

      /*
         SCROLL IT INTO VIEW FIRST.

         The crop is taken from the VIEWPORT, and a section that is
         below the fold has no box in it -- so the first attempt at
         this failed with "Clipped area is either empty or outside the
         resulting image". Scrolling to the section puts it in the
         viewport, and the crop then has something to take.
      */
      await el.scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(250);
      const inView = await el.boundingBox();
      if (!inView || inView.height < 20) continue;

      /*
         THE CROP STARTS A LITTLE BEFORE THE SECTION.

         The first crop started exactly at the section's left edge, and
         the review read the result as "the left edge is clipped --
         'CCASION' instead of 'OCCASION'". The page was fine: the
         crop had eaten the first few pixels of the text.

         So the crop takes a margin on the left, and the review can
         tell the difference between a page that is clipped and a
         crop that is tight.
      */
      const margin = 24;
      const cropLeft = Math.max(0, inView.x - margin);
      const cropWidth = Math.min(
        viewport.width - cropLeft,
        inView.width + margin,
      );

      // The crop's height is capped at the viewport: a crop taller
      // than the viewport is a clip outside the image.
      const height = Math.min(
        viewport.height - Math.max(0, inView.y),
        2400,
        inView.height,
      );
      if (height < 20) continue;

      await page.screenshot({
        path: `${SHOT_DIR}/${fixture.file}-${viewport.tag}-${suffix}.png`,
        clip: {
          x: cropLeft,
          y: Math.max(0, inView.y),
          width: cropWidth,
          height,
        },
      });
      console.log(`ok   ${fixture.slug} @${viewport.tag}px -- ${suffix} crop`);
    }
  }
  await context.close();
}

await browser.close();
console.log("");
console.log("wp-v3-step2 shots: all fixtures captured.");
