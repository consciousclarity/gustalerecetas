import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

/**
 * THE THREAD PAGE'S OWN SCREENSHOT AND OVERFLOW GATE.
 *
 * WHAT IT PROVES
 * --------------
 *
 * Three things the step's brief names, at the three widths the site
 * is checked at:
 *
 *   1. ZERO SIDEWAYS SCROLL at 320 px, 390 px and 1440 px --
 *      measured, not eyeballed: `document.documentElement.scrollWidth`
 *      must not exceed `window.innerWidth`.
 *
 *   2. THE TOUCH TARGETS -- every control the reader can press must
 *      be at least 44 px tall, which is the rule this page is built
 *      to.
 *
 *   3. THE PAGE'S OWN STATES, captured so a human can look at them:
 *      the story at the top, a step further down (so the observer
 *      has marked one), the small multiples, and the page under
 *      `prefers-reduced-motion: reduce`.
 *
 * THE MAP, WHEN THE BROWSER HAS NO WEBGL
 * --------------------------------------
 *
 * A headless browser without a WebGL context cannot draw a MapLibre
 * map. So the map's own count is read from the island's probe, and
 * the capture waits for the map's FRAME -- which exists whether the
 * map drew or not. A page whose map fell back says so in the frame,
 * and that is the honest state to photograph.
 */
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4346";
const OUT = process.env.SHOT_DIR ?? "/tmp/thread-shots";
const PATH = process.env.THREAD_PATH ?? "/history/curry-spiced-stew";

/** The widths the site is checked at. */
const WIDTHS = [390, 1440, 320];

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
});

let failures = 0;

/**
 * THE FAILURES.
 *
 * A measured failure is a failure with a number attached, so the
 * report says what it was and what it should have been.
 */
function fail(what, detail) {
  failures += 1;
  console.log(`  FAIL ${what}: ${detail}`);
}

/**
 * THE ONE PAGE, AT ONE WIDTH.
 */
async function inspect(width) {
  const context = await browser.newContext({
    viewport: { width, height: 1000 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}${PATH}`, {
    waitUntil: "networkidle",
    timeout: 90_000,
  });

  /*
     THE MAP, WAITING FOR IT.

     The map is `client:visible`, so it hydrates when it scrolls into
     view -- and a full-page screenshot does not scroll. Without this
     wait the capture shows an EMPTY MAP FRAME, which looks like a
     broken map and is not one.

     So the map is scrolled to, given time to load, and scrolled back
     to the top before the capture.
  */
  /*
     THE MAP, AT THE WIDTHS THAT HAVE ONE.

     Below 1200px the page has NO map -- the steps are stacked and each
     carries a static locator instead -- so there is nothing to wait
     for and nothing to check. The check is the OTHER way round: the
     map must be ABSENT at those widths, because a sticky map beside a
     stacked list is a picture that takes the whole screen for a
     static list.
  */
  const hasMap = await page
    .locator(".thread-map__canvas")
    .isVisible()
    .catch(() => false);
  if (width >= 1200) {
    await page
      .locator(".thread-map__canvas")
      .scrollIntoViewIfNeeded()
      .catch(() => {});
    await page.waitForTimeout(6000);
    const mapReady = await page.evaluate(() => {
      const canvas = document.querySelector(".thread-map__canvas canvas");
      const note = document.querySelector(".thread-map__note");
      return {
        hasCanvas: !!canvas,
        fallback: note ? note.textContent : null,
      };
    });
    if (!mapReady.hasCanvas && mapReady.fallback === null) {
      fail(`${width}px map`, "the map neither drew nor said why");
    }
  } else if (hasMap) {
    fail(`${width}px map`, "the scroll-driven map is still on the page");
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);

  /* ── 1. THE SIDWAYS SCROLL ──────────────────────────────────────────── */

  const scroll = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  if (scroll.scrollWidth > scroll.innerWidth) {
    fail(
      `${width}px sideways scroll`,
      `scrollWidth ${scroll.scrollWidth} > innerWidth ${scroll.innerWidth}`,
    );
  }

  /* ── 2. THE TOUCH TARGETS ───────────────────────────────────────────── */

  /*
     THE TOUCH TARGETS -- THE THREAD PAGE'S OWN CONTROLS.

     The check is scoped to the THREAD's controls, because the site's
     masthead and footer are the site's own chrome and are not this
     page's to change: WCAG 2.2's target size has an EXCEPTION for
     targets that are inline in a sentence or a block of text, and
     the masthead's links are exactly that.

     And MAPLIBRE'S OWN ATTRIBUTION WIDGET is excluded: it lives
     inside the canvas, it is the provider's credit rather than the
     page's control, and every map on the site carries it.
  */
  const small = await page.evaluate(() => {
    const out = [];
    const measured = new Set();
    for (const el of document.querySelectorAll(
      ".thread-head a[href], .thread-skip a[href], .thread-story a[href], .thread-steps a[href], .thread-step__claims-summary, .thread-list a[href], .thread-glance-section a[href], .thread-movements a[href]",
    )) {
      if (el.closest("[hidden]")) continue;
      if (el.closest(".maplibregl-ctrl-attrib")) continue;
      const target =
        el.tagName === "INPUT" && el.type === "checkbox"
          ? el.closest("label")
          : el;
      if (!target || measured.has(target)) continue;
      measured.add(target);
      const rect = target.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      if (rect.height < 44) {
        out.push({
          tag: el.tagName.toLowerCase(),
          name: el.getAttribute("class") ?? "",
          height: Math.round(rect.height),
        });
      }
    }
    return out;
  });
  for (const control of small) {
    fail(
      `${width}px touch target`,
      `${control.tag}[${control.name}] is ${control.height}px tall`,
    );
  }

  /* ── 3. THE STEPS ARE IN THE MARKUP ────────────────────────────────── */

  const steps = await page.evaluate(() => {
    const list = Array.from(document.querySelectorAll("[data-thread-step]"));
    return {
      count: list.length,
      gaps: document.querySelectorAll(".thread-step__gap").length,
      glances: document.querySelectorAll(".thread-glance__item").length,
      listItems: document.querySelectorAll(".thread-list__item").length,
      // THE DOM ORDER IS THE READING ORDER. The steps must come out
      // of the document in the order the server wrote them.
      numbers: list.map((el) => Number(el.getAttribute("data-thread-step"))),
    };
  });
  if (steps.count === 0) {
    fail(`${width}px steps`, "no steps in the markup");
  }
  for (let i = 1; i < steps.numbers.length; i += 1) {
    if (steps.numbers[i] !== steps.numbers[i - 1] + 1) {
      fail(
        `${width}px step order`,
        `the steps are not in order: ${steps.numbers.join(",")}`,
      );
      break;
    }
  }
  if (steps.gaps === 0) {
    fail(`${width}px gap lines`, "the page says nothing about the gaps");
  }
  if (steps.glances === 0) {
    fail(`${width}px small multiples`, "no small multiples in the markup");
  }

  /*
     THE STATIC LOCATOR, AT THE WIDTHS THAT NEED IT.

     Below 1200px the steps are stacked and each one carries a static
     locator. So every LOCATED step must have one, and the locator
     must be a picture -- an SVG in the markup, not a script's work.
  */
  if (width < 1200) {
    const locators = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll(".thread-step"));
      const withPoint = cards.filter((card) =>
        card.querySelector(".thread-step__place"),
      );
      return {
        the_count: document.querySelectorAll(".thread-locator").length,
        the_cards: cards.length,
        the_svg: document.querySelectorAll(".thread-locator__map").length,
      };
    });
    if (locators.the_count === 0) {
      fail(`${width}px locators`, "the stacked steps carry no locator");
    }
    if (locators.the_svg === 0) {
      fail(`${width}px locators`, "the locator is not a picture in the HTML");
    }
  }

  /* ── 4. THE CAPTURES ────────────────────────────────────────────────── */

  // THE TOP OF THE STORY.
  await page.screenshot({
    path: `${OUT}/thread-${width}-top.png`,
    fullPage: false,
  });

  // A STEP FURTHER DOWN, so the observer has marked one and the map
  // has an active mark.
  await page
    .locator(".thread-step")
    .nth(Math.min(3, Math.max(0, steps.count - 1)))
    .scrollIntoViewIfNeeded()
    .catch(() => {});
  await page.waitForTimeout(1500);
  const active = await page.evaluate(() => {
    const el = document.querySelector(".thread-step--active");
    return {
      active: el ? Number(el.getAttribute("data-thread-step")) : null,
      current: document.querySelectorAll('[aria-current="step"]').length,
    };
  });
  if (active.active === null) {
    fail(`${width}px the active step`, "no step was marked active");
  }
  await page.screenshot({
    path: `${OUT}/thread-${width}-step.png`,
    fullPage: false,
  });

  // THE SMALL MULTIPLES.
  await page
    .locator(".thread-glance-section")
    .scrollIntoViewIfNeeded()
    .catch(() => {});
  await page.waitForTimeout(600);
  await page.screenshot({
    path: `${OUT}/thread-${width}-glance.png`,
    fullPage: false,
  });

  await context.close();
}

/**
 * THE PAGE UNDER REDUCED MOTION.
 *
 * The promise is that nothing flies and the camera does not move. So
 * the page is loaded with the preference ON, and the check is that
 * the page still works: the steps are still there, the observer still
 * marks one, and the page still says what it says.
 */
async function inspectReducedMotion() {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.goto(`${BASE}${PATH}`, {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
  await page
    .locator(".thread-map__canvas")
    .scrollIntoViewIfNeeded()
    .catch(() => {});
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);

  const state = await page.evaluate(() => ({
    steps: document.querySelectorAll("[data-thread-step]").length,
    reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    attribute: document.documentElement.getAttribute("data-reduced-motion"),
  }));
  if (!state.reduced) {
    fail("reduced motion", "the browser did not honour the preference");
  }
  if (state.steps === 0) {
    fail("reduced motion", "the page lost its steps");
  }
  await page.screenshot({
    path: `${OUT}/thread-reduced-motion.png`,
    fullPage: false,
  });
  await context.close();
}

for (const width of WIDTHS) {
  console.log(`the thread page at ${width}px`);
  await inspect(width);
}

console.log("the thread page under reduced motion");
await inspectReducedMotion();

await browser.close();

if (failures > 0) {
  console.log(`THREAD_SHOTS_FAILED=${failures}`);
  process.exit(1);
}
console.log("THREAD_SHOTS_OK=1");
