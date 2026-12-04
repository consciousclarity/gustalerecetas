import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const OUT = "/home/alex/.hermes/cache/scratch/phase-a-shots";

await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
});

/**
 * The anatomy lives below the fold, so the shot scrolls to it rather
 * than showing the top of the page. What has to be visible is the
 * DRAWING with its markers and the LEGEND beside it -- that is what
 * the screenshot is for.
 */
const SHOTS = [
  {
    path: "/dishes/chongqing-hot-pot/",
    width: 1280,
    height: 1000,
    name: "chongqing-1280",
    anchor: ".field-guide-anatomy, .field-guide-baseline",
  },
  {
    path: "/dishes/chongqing-hot-pot/",
    width: 390,
    height: 900,
    name: "chongqing-390",
    anchor: ".field-guide-anatomy__stage, .field-guide-baseline",
  },
  {
    path: "/dishes/chongqing-hot-pot/",
    width: 390,
    height: 900,
    name: "chongqing-390-legend",
    anchor: ".field-guide-anatomy__legend",
  },
  {
    path: "/dishes/laksa/",
    width: 1280,
    height: 900,
    name: "laksa-1280-baseline",
    anchor: ".field-guide-anatomy, .field-guide-baseline",
  },
  {
    path: "/dishes/laksa/",
    width: 390,
    height: 900,
    name: "laksa-390-baseline",
    anchor: ".field-guide-anatomy, .field-guide-baseline",
  },
  // THE PREVIEW FIXTURE -- the anatomy explorer on a SECOND drawing.
  {
    path: "/preview/field-guide/bibimbap/",
    width: 1280,
    height: 1100,
    name: "bibimbap-fixture-1280",
    // The HEADING, not the anatomy: the shot is of the drawing with
    // its markers, and the heading is what tells the reader what the
    // drawing IS. Scrolling to the anatomy instead put the heading
    // half under the sticky header.
    anchor: ".field-guide-preview__banner",
  },
  {
    path: "/preview/field-guide/bibimbap/",
    width: 390,
    height: 900,
    name: "bibimbap-fixture-390",
    anchor: ".field-guide-preview__banner",
  },

  // THE HERO -- the first screen, above the fold.
  //
  // This is the Field Guide's front door: the dish's own image, its
  // name, and the two actions (Save, Share). It has never been
  // captured, because every other shot scrolls PAST it to reach the
  // anatomy.
  {
    path: "/dishes/chongqing-hot-pot/",
    width: 1280,
    height: 900,
    name: "chongqing-1280-hero",
    anchor: ".dish-first",
    scroll: false,
  },
  {
    path: "/dishes/chongqing-hot-pot/",
    width: 390,
    height: 844,
    name: "chongqing-390-hero",
    anchor: ".dish-first",
    scroll: false,
  },
  {
    path: "/dishes/laksa/",
    width: 1280,
    height: 900,
    name: "laksa-1280-hero",
    anchor: ".dish-first",
    scroll: false,
  },
  {
    path: "/dishes/laksa/",
    width: 390,
    height: 844,
    name: "laksa-390-hero",
    anchor: ".dish-first",
    scroll: false,
  },

  // "FIND THE DISH. START A CONVERSATION."
  //
  // The block that sends the reader to a map with the dish's own name
  // and the city typed out in front of them, and that gives them two
  // questions to ask. It is the last thing Phase A adds, and it is the
  // only part of the Field Guide that leaves the site.
  {
    path: "/dishes/chongqing-hot-pot/",
    width: 1280,
    height: 1000,
    name: "chongqing-1280-find",
    anchor: ".field-guide-find",
  },
  {
    path: "/dishes/chongqing-hot-pot/",
    width: 390,
    height: 900,
    name: "chongqing-390-find",
    anchor: ".field-guide-find",
  },
  {
    path: "/dishes/laksa/",
    width: 1280,
    height: 1000,
    name: "laksa-1280-find",
    anchor: ".field-guide-find",
  },
  {
    path: "/dishes/laksa/",
    width: 390,
    height: 900,
    name: "laksa-390-find",
    anchor: ".field-guide-find",
  },
];

for (const shot of SHOTS) {
  const context = await browser.newContext({
    viewport: { width: shot.width, height: shot.height },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}${shot.path}`, {
    waitUntil: "domcontentloaded",
    timeout: 90_000,
  });
  await page.waitForSelector(shot.anchor, { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(2500);

  const found = await page.evaluate(
    ([sel, shouldScroll]) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      if (shouldScroll) {
        el.scrollIntoView({ block: "center" });
        return true;
      }
      // The shots that do NOT scroll are the ones that must show the
      // FIRST SCREEN. But "do not scroll" is not enough on its own:
      // the page may have been restored at a scroll position by the
      // browser, or the anchor may be under the sticky header.
      //
      // So this goes to the very top, and then checks that the
      // element the shot is FOR is actually visible below the header
      // rather than behind it.
      window.scrollTo(0, 0);
      return true;
    },
    [shot.anchor, shot.scroll !== false],
  );
  await page.waitForTimeout(700);

  // THE STICKY HEADER MUST NOT COVER WHAT THE SHOT IS FOR.
  //
  // The "Inside this bowl" heading was half behind the header in an
  // earlier round of these shots: the screenshot scrolled to the
  // ANATOMY, the heading passed under the sticky bar on the way, and
  // the shot showed a clipped heading.
  //
  // So every shot asserts that its element is fully visible below
  // the header, and says so loudly when it is not.
  const theHeaderClear = await page.evaluate(
    ([sel, mustBeOnScreen]) => {
      const el = document.querySelector(sel);
      if (!el) return { theOk: false, theWhy: "the anchor is missing" };
      const nav = document.querySelector(".gst-nav");
      const b = el.getBoundingClientRect();
      const navBottom = nav ? nav.getBoundingClientRect().bottom : 0;

      // The anchor's TOP must be below the header. That is the check
      // that catches a heading half-hidden behind the bar.
      if (b.top < navBottom) {
        return {
          theOk: false,
          theWhy:
            `the anchor starts at ${Math.round(b.top)}px, under the ` +
            `header which ends at ${Math.round(navBottom)}px`,
        };
      }

      // Whether the anchor's BOTTOM must also be on screen depends on
      // the shot. A hero block is taller than a phone viewport by
      // design -- the shot is of its TOP, which is the part that
      // matters -- so requiring the whole block on screen would be a
      // false alarm. A shot that scrolls to its anchor DOES require
      // it to be on screen, or the shot is of nothing.
      if (mustBeOnScreen && (b.bottom <= 0 || b.top >= window.innerHeight)) {
        return { theOk: false, theWhy: "the anchor is off-screen" };
      }
      return { theOk: true };
    },
    [shot.anchor, shot.scroll !== false],
  );
  if (!theHeaderClear.theOk) {
    console.log(
      `  WARNING ${shot.name}: ${theHeaderClear.theWhy} -- the header may ` +
        `cover what this shot is for`,
    );
  }

  // THE ASTRO DEV TOOLBAR MUST NOT BE IN THE PICTURE.
  //
  // In the dev server it renders a small tab at the bottom-centre of
  // the viewport, over the content. It is not part of the site, it
  // is not part of the design, and a screenshot with it in is a
  // screenshot of the TOOLING.
  //
  // It lives in a shadow root inside <astro-dev-toolbar>, so it is
  // removed from the DOM rather than merely hidden with CSS.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("astro-dev-toolbar")) {
      el.remove();
    }
  });
  await page.waitForTimeout(300);

  await page.screenshot({
    path: `${OUT}/${shot.name}.png`,
    fullPage: false,
  });
  console.log(
    `  wrote ${OUT}/${shot.name}.png (the anchor was found: ${found})`,
  );
  await context.close();
  await new Promise((r) => setTimeout(r, 1500));
}

await browser.close();
console.log("  the screenshots are written");
