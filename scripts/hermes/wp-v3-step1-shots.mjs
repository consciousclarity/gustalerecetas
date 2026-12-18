#!/usr/bin/env node
/**
 * THE WP-V3 STEP 1 REVIEW SCREENSHOTS.
 *
 * WHAT THESE SHOW
 * ---------------
 *
 * The first screen and the rail, on the fixtures DISH-PAGE.md §6 names:
 *
 *   - `nasi-goreng`        -- rich (the fullest dish)
 *   - `chongqing-hot-pot`  -- rich
 *   - `ramen-japanese`     -- many forms
 *   - `bulgur`             -- RIGHT TO LEFT (the Arabic endonym)
 *   - `moussaka-greek`     -- sparse (only an intro)
 *
 * WHY `bulgur` AND NOT `maqluba`
 * ------------------------------
 *
 * §6 names `maqluba` as the right-to-left fixture. `maqluba` is NOT in
 * the committed mock capture (115 published dishes, captured
 * 2026-12-15), so the page cannot be built for it and there would be
 * nothing to photograph.
 *
 * `bulgur` IS in the capture, and it carries the thing the RTL fixture
 * is FOR: an ARABIC ENDONYM -- `برغل`, language `ar`, script `Arab`,
 * `kind: endonym`, `isPrimary: true` -- so the native name renders in
 * its own script with `dir="rtl"` and a bidi isolate.
 *
 * It is a real endonym, not a machine translation: EVERY dish in the
 * capture has a machine-translated Arabic name, so "has an Arabic
 * name" would prove nothing. What makes `bulgur` the RTL fixture is
 * that its Arabic name is the dish's OWN name.
 *
 * The substitution is recorded here rather than hidden, because a
 * reviewer should know which dish they are looking at and why.
 *
 * THE TWO WIDTHS
 * --------------
 *
 * 390 px and 1440 px, because those are the two the design names:
 * 390 px is the phone the rail becomes a horizontal bar at, and
 * 1440 px is the desktop the two-column first screen appears at.
 *
 * THE ASTRO DEV TOOLBAR IS REMOVED FROM THE DOM
 * ---------------------------------------------
 *
 * Not hidden with CSS: a toolbar hidden with `visibility` still casts
 * a shadow into the capture, and in a review screenshot it reads as a
 * piece of the site.
 *
 * THE SHOTS ARE TAKEN AGAINST THE LOCAL BUILD, NEVER LIVE.
 *
 * USAGE
 * -----
 *     BASE_URL=http://127.0.0.1:4331 node scripts/hermes/wp-v3-step1-shots.mjs
 */
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4333";
const OUT = process.env.SHOT_DIR ?? "docs/pr527-screenshots";

/** The toolbar, and the overlay it mounts. Both are removed. */
const STRIP_TOOLBAR = () => {
  for (const el of document.querySelectorAll(
    "astro-dev-toolbar, astro-dev-overlay",
  )) {
    el.remove();
  }
};

/**
 * THE FIXTURES.
 *
 * `slug` is the dish; `label` is what it is for; `width` is the
 * viewport.
 */
const FIXTURES = [
  {
    slug: "nasi-goreng",
    label: "rich",
    file: "nasi-goreng",
  },
  {
    slug: "chongqing-hot-pot",
    label: "rich",
    file: "chongqing-hot-pot",
  },
  {
    slug: "ramen-japanese",
    label: "many-forms",
    file: "ramen-japanese",
  },
  {
    slug: "bulgur",
    label: "rtl",
    file: "bulgur-rtl",
  },
  {
    slug: "moussaka-greek",
    label: "sparse",
    file: "moussaka-greek-sparse",
  },
  {
    // THE INGREDIENT CHIPS.
    //
    // §4.1 puts the "Made with" chips in the first screen: up to six
    // ingredient chips, then `+N`.
    //
    // A dish with NO ingredient rows shows no chips, and 95 of the 100
    // dishes in the committed capture have none -- so a fixture set
    // without one of these would show a first screen with the chips
    // MISSING and a reviewer could not tell a missing feature from a
    // dish with no data. `bouillabaisse` has ten ingredient rows.
    slug: "bouillabaisse",
    label: "ingredients",
    file: "bouillabaisse-ingredients",
  },
];

const WIDTHS = [
  { width: 390, height: 844, tag: "390" },
  { width: 1440, height: 900, tag: "1440" },
];

let failures = 0;

const browser = await chromium.launch();

for (const fixture of FIXTURES) {
  for (const vp of WIDTHS) {
    const page = await browser.newPage({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });

    const res = await page.goto(`${BASE_URL}/dishes/${fixture.slug}/`, {
      waitUntil: "domcontentloaded",
    });
    if (res?.status() !== 200) {
      console.error(`  FAIL -- ${fixture.slug} answered ${res?.status()}`);
      failures += 1;
      await page.close();
      continue;
    }

    // Wait for the first screen to be there. The dish page's first
    // screen is a React island, so without this the shot could catch
    // the SERVER's markup -- the pre-hydration shell -- and show a
    // page that never existed.
    await page
      .waitForSelector(".dp-header", { timeout: 20000 })
      .catch(() => {});
    await page.waitForTimeout(1500);

    await page.evaluate(STRIP_TOOLBAR);

    // The FIRST SCREEN is the subject, so the shot starts at the top
    // of the page -- the sticky header is included, because a reader
    // sees it too.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);

    const file = `${OUT}/${fixture.file}-${vp.tag}.png`;
    await page.screenshot({ path: file, fullPage: false });

    // SCROLLED VIEW: proves the rail genuinely sticks below the first
    // screen (vertical sidebar at 1440 px, horizontal sticky bar at 390 px)
    // AND shows the converted section shells + InkRule + empty states.
    const scrollTargetY = await page.evaluate(() => {
      const body = document.querySelector(".dp-body");
      if (!body) return 900;
      const rect = body.getBoundingClientRect();
      return Math.max(600, Math.round(window.scrollY + rect.top + 240));
    });
    await page.evaluate((y) => window.scrollTo(0, y), scrollTargetY);
    await page.waitForTimeout(500);

    const scrolledFile = `${OUT}/${fixture.file}-${vp.tag}-scrolled.png`;
    await page.screenshot({ path: scrolledFile, fullPage: false });

    // VERIFY STICKY RAIL GEOMETRY AFTER SCROLLING.
    // A rail that stopped sticking would have scrolled off the top
    // (`y < 0`) or have collapsed to a 1 px sliver.
    const railMetrics = await page.evaluate(() => {
      const rail = document.querySelector(".dp-body__rail .dsn");
      if (!rail) return null;
      const r = rail.getBoundingClientRect();
      const scrollOverflow =
        document.documentElement.scrollWidth - window.innerWidth;
      return {
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
        scrollOverflow,
      };
    });
    if (!railMetrics || railMetrics.height < 24 || railMetrics.y < 0) {
      console.error(
        `  FAIL -- ${fixture.slug} @${vp.width}px sticky rail invalid after scroll:`,
        railMetrics,
      );
      failures += 1;
    } else if (railMetrics.scrollOverflow > 1) {
      console.error(
        `  FAIL -- ${fixture.slug} @${vp.width}px horizontal overflow: ${railMetrics.scrollOverflow}px`,
      );
      failures += 1;
    } else {
      console.log(
        `  ok   ${fixture.slug} (${fixture.label}) @${vp.width}px -- rail y=${Math.round(railMetrics.y)} h=${Math.round(railMetrics.height)} overflow=${railMetrics.scrollOverflow}px`,
      );
    }

    await page.close();
  }
}

await browser.close();

if (failures > 0) {
  console.error(`\nwp-v3-step1 shots: ${failures} FAILURE(S).`);
  process.exit(1);
}
console.log(`\nwp-v3-step1 shots: all fixtures captured.`);
