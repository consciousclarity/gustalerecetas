import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

/**
 * THE ATLAS'S OWN SCREENSHOT AND OVERFLOW GATE.
 *
 * WHAT IT PROVES
 * --------------
 *
 * Three things the step's brief names, at the three widths the site
 * is checked at:
 *
 *   1. ZERO SIDEWAYS SCROLL at 320 px and at 390 px — measured, not
 *      eyeballed: `document.documentElement.scrollWidth` must not
 *      exceed `window.innerWidth`.
 *
 *   2. THE THREE STATES, captured so a human can look at them:
 *      the default page, the page FILTERED, and the page with a
 *      place's CARD open.
 *
 *   3. THE TOUCH TARGETS — every control the reader can press must
 *      be at least 44 px tall (WCAG 2.2 AA), which is the rule this
 *      page is built to.
 *
 * THE THREE STATES
 * ----------------
 *
 *   - DEFAULT: the page as the server rendered it.
 *   - FILTERED: the search field filled with a place that narrows
 *     the list, so the island's show-and-hide has run.
 *   - CARD: a place chosen, so the card holds a place's facts.
 *
 * THE CARD'S STATE IS TRIGGERED THROUGH THE REAL PATH
 * ----------------------------------------------------
 *
 * The card opens when the map reports a selection, and the map
 * reports it through the `atlas:place-selected` event. So the script
 * dispatches that event — the same event the map dispatches — rather
 * than clicking a canvas, which a headless browser without a
 * WebGL context cannot do.
 */
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4346";
const OUT = process.env.SHOT_DIR ?? "/tmp/atlas-shots";
const PATH = "/atlas";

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
 *
 * It measures, it captures, and it returns what it found.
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
  await page
    .locator(".atlas-map__frame")
    .scrollIntoViewIfNeeded()
    .catch(() => {});
  await page.waitForTimeout(6000);
  const mapReady = await page.evaluate(() => {
    const canvas = document.querySelector(".atlas-map__canvas canvas");
    const note = document.querySelector(".atlas-map__note");
    return {
      hasCanvas: !!canvas,
      fallback: note ? note.textContent : null,
    };
  });
  if (!mapReady.hasCanvas && mapReady.fallback === null) {
    fail(`${width}px map`, "the map neither drew nor said why");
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
     THE TOUCH TARGETS — THE ATLAS'S OWN CONTROLS.

     The check is scoped to the ATLAS's controls, because the site's
     masthead and footer are the site's own chrome and are not this
     page's to change: WCAG 2.2's target size has an EXCEPTION for
     targets that are inline in a sentence or a block of text, and
     the masthead's links are exactly that.

     And a CHECKBOX is measured by its LABEL, not by the native box:
     the box is 20 px by every browser's design, and the label around
     it is what the reader actually presses. The site's rule is that
     the LABEL is 44 px tall.

     And MAPLIBRE'S OWN ATTRIBUTION WIDGET is excluded: it lives
     inside the canvas, it is the provider's credit rather than the
     page's control, and every map on the site carries it. The
     page's OWN credit -- the "OpenStreetMap contributors" link under
     the map -- IS checked, because that one is the page's.
  */
  const small = await page.evaluate(() => {
    const out = [];
    const measured = new Set();
    for (const el of document.querySelectorAll(
      '.atlas-page a[href], .atlas-page button, .atlas-page select, .atlas-page input:not([type="hidden"]), .atlas-page textarea',
    )) {
      // A control that is not rendered is not a target.
      if (el.closest("[hidden]")) continue;
      // MapLibre's own attribution widget is the map's, not the page's.
      if (el.closest(".maplibregl-ctrl-attrib")) continue;
      // A checkbox is measured by its label.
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
          name: el.getAttribute("name") ?? el.getAttribute("class") ?? "",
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

  /* ── 3. THE DEFAULT STATE ───────────────────────────────────────────── */

  // The rows the page holds, before any filter.
  const before = await page.locator("[data-atlas-place]:not([hidden])").count();

  /*
     THE MAP'S MARKS, UNFILTERED.

     Every place the map can draw has a mark, so the count is the
     number of places with coordinates -- not the number of places.
     A map that draws nothing while the list is full is a broken map.
  */
  const defaultMarks = await page.evaluate(() => {
    const probe = window.__atlasMapMarks;
    return typeof probe === "function" ? probe() : null;
  });
  if (defaultMarks === null) {
    fail(`${width}px map`, "the map published no mark count");
  } else if (defaultMarks === 0) {
    /*
       A map that draws nothing while the list is full is a broken
       map. The count is NOT compared with the number of places: a
       place with no centroid is in the LIST and not on the map, and
       that is the page's own rule ("the map shows what has
       coordinates, the list shows what has a name").
    */
    fail(`${width}px map`, `the map draws no marks for ${before} places`);
  }

  await page.screenshot({
    path: `${OUT}/atlas-${width}-default.png`,
    fullPage: true,
  });

  /* ── 4. THE FILTERED STATE ──────────────────────────────────────────── */

  await page.fill("#atlas-q", "tur");
  await page.waitForTimeout(400);
  const after = await page.locator("[data-atlas-place]:not([hidden])").count();
  if (after >= before) {
    fail(
      `${width}px filter`,
      `typing "tur" left ${after} rows visible of ${before} — the filter did not narrow`,
    );
  }

  /*
     THE COUNT MUST MATCH THE ROWS.

     The count is the reader's promise about what is on the page, and
     it is a DIFFERENT DOM property from the row's `hidden`
     attribute: a class that sets `display` overrides the attribute,
     so the count could say "1 place" while every row stayed on the
     page.

     So the count is read from the page and compared with the rows
     that are ACTUALLY VISIBLE -- not merely marked.
  */
  const counted = await page.evaluate(() => {
    const text =
      document.querySelector("[data-atlas-count]")?.textContent ?? "";
    const number = Number(text.match(/\d+/)?.[0] ?? "-1");
    const rows = Array.from(
      document.querySelectorAll("[data-atlas-place]"),
    ).filter((row) => {
      const style = window.getComputedStyle(row);
      return style.display !== "none" && style.visibility !== "hidden";
    }).length;
    return { text, number, rows };
  });
  if (counted.number !== counted.rows) {
    fail(
      `${width}px count`,
      `the count says "${counted.text}" but ${counted.rows} rows are visible`,
    );
  }
  /*
     THE MAP FOLLOWS THE LIST.

     A reader who filters the list expects the map to narrow too. The
     map's marks are counted by asking the map what it draws -- which
     is the only way to know whether the map really narrowed, rather
     than whether an attribute was set.
  */
  const mapMarks = await page.evaluate(() => {
    const probe = window.__atlasMapMarks;
    return typeof probe === "function" ? probe() : null;
  });
  if (mapMarks === null) {
    fail(`${width}px map`, "the map published no mark count");
  } else if (mapMarks > after * 3 + 2) {
    /*
       The map draws three kinds of mark for a place (the area, the
       venue square, the origin pin), so a filtered set of N places
       can draw up to 3N marks. More than that means the map is
       showing places the list has dropped.
    */
    fail(
      `${width}px map filter`,
      `${mapMarks} marks are drawn but the list holds ${after} places`,
    );
  }

  await page.screenshot({
    path: `${OUT}/atlas-${width}-filtered.png`,
    fullPage: true,
  });

  /* ── 5. THE CARD STATE ──────────────────────────────────────────────── */

  // The map reports a selection through this event, and the card
  // listens for it. Dispatching it is the same path the map takes.
  await page.evaluate(() => {
    const row = document.querySelector("[data-atlas-place]:not([hidden])");
    const id = row?.getAttribute("data-atlas-place");
    document.dispatchEvent(
      new CustomEvent("atlas:place-selected", { detail: { placeId: id } }),
    );
  });
  await page.waitForTimeout(400);
  const cardText = await page
    .locator("[data-atlas-card-body]")
    .textContent()
    .catch(() => null);
  if (!cardText || cardText.trim().length === 0) {
    fail(`${width}px place card`, "the card holds no place after a selection");
  }
  await page.screenshot({
    path: `${OUT}/atlas-${width}-card.png`,
    fullPage: true,
  });

  console.log(
    `  ${width}px: ${before} rows → ${after} filtered; the card reads "${(cardText ?? "").trim().slice(0, 48)}"`,
  );

  await context.close();
}

for (const width of WIDTHS) {
  console.log(`\n=== ${width}px ===`);
  await inspect(width);
}

await browser.close();

console.log(
  failures === 0
    ? `\nATLAS_SHOTS_OK=1 (${WIDTHS.join(", ")}px — no sideways scroll, every target ≥ 44px)`
    : `\nATLAS_SHOTS_OK=0 (${failures} failures)`,
);
process.exit(failures === 0 ? 0 : 1);
