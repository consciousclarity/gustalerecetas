/**
 * THE STEP 4 SCREENSHOTS -- WP-V3 Step 4, "History".
 *
 * WHAT IT CAPTURES
 * ----------------
 *
 * The History section at 390 px and 1440 px, on the five fixtures:
 *
 *   `nasi-goreng`       -- the name trail (3 forms) and the gap box.
 *   `chongqing-hot-pot` -- nine chapters and conflicting stories.
 *   `bouillabaisse`     -- the MAP fixture: seven located chapters and
 *                          three recorded movements.
 *   `ramen-japanese`    -- one story, no conflict.
 *   `bulgur`            -- the RTL fixture.
 *   `moussaka-greek`    -- the sparse dish: no chapters, no names, no
 *                          stories, no gap.
 *
 * `bouillabaisse` IS THE ONE DISH WHOSE CHAPTERS CARRY COORDINATES,
 * and it is the one dish with recorded movements -- so it is the only
 * fixture where the map has points and lines to draw. A capture that
 * only ever saw the empty map would not be looking at the map.
 *
 * AND THE TWO CUTS THAT MATTER:
 *
 *   `-history`  the whole section.
 *   `-chapters` the chapter list and the map beside it.
 *
 * THE MAP IS WAITED FOR, NOT ASSUMED.
 * ------------------------------------
 *
 * The map is a `client:visible` island, so it hydrates when it scrolls
 * INTO VIEW and its worker has to load before a tile paints. A capture
 * taken at first paint shows "Loading the map…" -- which looks like a
 * broken map and is not one. So the script scrolls the map into view
 * and waits for `.dp-jmap__canvas.is-ready`.
 *
 * Step 3 found this the hard way: the preview server was serving
 * `.mjs` as `application/octet-stream`, so MapLibre's Web Worker 404'd
 * and EVERY map on the site showed its fallback. `serve-dist.mjs` now
 * serves `.mjs` as JavaScript.
 */
import { mkdirSync, rmSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.SHOTS_BASE ?? "http://127.0.0.1:4335";
const OUT = process.env.SHOTS_OUT ?? "/tmp/wp-v3-step4-shots";

const FIXTURES = [
  { slug: "nasi-goreng", label: "nasi-goreng" },
  { slug: "chongqing-hot-pot", label: "chongqing-hot-pot" },
  { slug: "bouillabaisse", label: "bouillabaisse" },
  { slug: "ramen-japanese", label: "ramen-japanese" },
  { slug: "bulgur", label: "bulgur-rtl" },
  { slug: "moussaka-greek", label: "moussaka-greek" },
];

const VIEWPORTS = [
  { name: "390", width: 390, height: 1400 },
  { name: "1440", width: 1440, height: 1200 },
];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();

  for (const fixture of FIXTURES) {
    const url = `${BASE}/dishes/${fixture.slug}/`;
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });

    /*
        THE SECTION.

        The History section is well down the page, so it is scrolled
        into view before anything is measured or captured.
    */
    const section = page.locator(".dp-history").first();
    await section.scrollIntoViewIfNeeded({ timeout: 15000 });
    await page.waitForTimeout(600);

    /*
        THE MAP, IF THERE IS ONE.

        `client:visible` means it hydrates when it is in view, and the
        worker has to load before a tile paints. So wait for the
        readiness mark -- and if it never comes, the capture records
        the fallback, which is itself worth seeing.
    */
    const canvas = page.locator(".dp-jmap__canvas").first();
    if (await canvas.count()) {
      await canvas.scrollIntoViewIfNeeded({ timeout: 10000 });
      await page
        .waitForSelector(".dp-jmap__canvas.is-ready", { timeout: 20000 })
        .catch(() => {
          console.log(`  (the map did not become ready on ${fixture.slug})`);
        });
      await page.waitForTimeout(1200);
    }

    /*
        THE WHOLE LAYOUT.

        The map is the map's island and the chapters are in the
        section -- so the LAYOUT is what shows §4.6's two columns, and
        the section alone would be a single column with the map
        missing from the picture.
    */
    const layout = page.locator(".dp-history__layout").first();
    await layout.screenshot({
      path: `${OUT}/${fixture.label}-${vp.name}-history.png`,
    });

    /*
        THE CHAPTERS AND THE MAP BESIDE THEM.

        The `.dp-journey` grid is what §4.6's three layouts describe,
        so it is the cut that shows the 7fr/5fr columns -- or the map
        above the chapters -- or the phone's summary line.
    */
    const journey = page.locator(".dp-journey").first();
    if (await journey.count()) {
      await journey.scrollIntoViewIfNeeded({ timeout: 10000 });
      await page.waitForTimeout(400);
      await journey.screenshot({
        path: `${OUT}/${fixture.label}-${vp.name}-chapters.png`,
      });
    }

    /*
        THE MAP ALONE, WHEN THERE IS ONE.

        The map is the picture and the chapters are the record, so the
        map gets its own cut -- otherwise the reader cannot tell
        whether a mark is missing or the crop cut it off.
    */
    const frame = page.locator(".dp-jmap__frame").first();
    if (await frame.count()) {
      await frame.scrollIntoViewIfNeeded({ timeout: 10000 });
      await page.waitForTimeout(400);
      /*
          THE FIXED HEADER IS TAKEN OUT OF THE WAY.

          The site's header is `position: fixed`, so it covers the top
          of any element screenshot whose element starts near the top
          of the viewport -- and the map's frame does. The result is a
          crop of the page header with a sliver of map under it, and a
          reader (or a model) cannot tell that the map's "Skip the map"
          link is there.

          So the header is made static for the capture. It changes the
          crop, not the page.
      */
      await page.addStyleTag({
        content:
          "header.gst-header, .gst-header { position: static !important; }",
      });
      await page.waitForTimeout(200);
      await frame.screenshot({
        path: `${OUT}/${fixture.label}-${vp.name}-map.png`,
      });
    }

    console.log(`  ${fixture.label} @ ${vp.name}px`);
  }

  await ctx.close();
}

await browser.close();
console.log(`wp-v3-step4 shots: all fixtures captured into ${OUT}`);
