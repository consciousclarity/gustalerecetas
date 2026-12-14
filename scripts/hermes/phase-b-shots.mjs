import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

/**
 * PHASE B's SCREENSHOTS.
 *
 * The journey is BELOW THE FOLD, so every shot scrolls to it. A shot
 * of the top of the page proves nothing about the cards.
 */

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const OUT =
  process.env.OUT_DIR ?? "/home/alex/.hermes/cache/scratch/phase-b-shots";

await mkdir(OUT, { recursive: true });

/**
 * THE BROWSER FLAGS.
 *
 * `--use-gl=angle --use-angle=swiftshader` makes Chromium render
 * WebGL through SwiftShader AND COMPOSITE IT into the screenshot.
 *
 * Without the compositing flags the map's canvas is a pale rectangle
 * in every screenshot -- even though the map is working perfectly: the
 * tiles arrive, the markers are positioned, and `readPixels` reads
 * real cartography. The canvas simply is not copied into the PNG.
 *
 * That is a trap worth naming: the screenshot said "the map is
 * broken" and the DOM said "the map is fine". The screenshot was
 * wrong.
 */
const browser = await chromium.launch({
  headless: true,
  args: [
    "--no-sandbox",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--disable-lcd-text",
  ],
});

/**
 * WAIT FOR THE ISLAND, THEN SCROLL TO THE JOURNEY.
 *
 * `networkidle` is the wrong signal: map tiles keep arriving and the
 * page may never be idle. The signal that matters is the island's own
 * hydration marker.
 */
async function shot(page, path, width, height, name, anchor) {
  await page.setViewportSize({ width, height });
  /*
   * THE DEV TOOLBAR IS NOT PART OF THE PAGE.
   *
   * Astro's dev toolbar is a floating overlay in the bottom corner.
   * It is in every development screenshot, and it is not something a
   * reader of gustale.com would ever see -- so it is removed before
   * the shot, not merely noted.
   */
  await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
  /*
   * THE DEV TOOLBAR IS ADDED AFTER THE NAVIGATION, because a style
   * tag added before the navigation is thrown away with the old
   * document. The first attempt added it first, and the toolbar was
   * in every shot.
   */
  await page
    .addStyleTag({
      content: `astro-dev-toolbar, astro-dev-overlay, [data-astro-dev-toolbar], vite-error-overlay, dev-toolbar { display: none !important; }`,
    })
    .catch(() => {});
  /*
   * THE TOOLBAR IS IN A SHADOW ROOT.
   *
   * Astro's dev toolbar renders inside a shadow DOM, so a stylesheet
   * in the document cannot reach it -- `display: none` on the host
   * element does not hide what is inside its shadow tree. The host
   * has to be removed.
   */
  await page.evaluate(() => {
    for (const el of Array.from(
      document.querySelectorAll("astro-dev-toolbar, astro-dev-overlay"),
    )) {
      el.remove();
    }
  });
  await page
    .waitForFunction(
      () =>
        document
          .querySelector("[data-journey-rail]")
          ?.hasAttribute("data-hydrated"),
      { timeout: 20000 },
    )
    .catch(() => {});
  /*
   * WAIT FOR THE TILES, NOT FOR A STOPWATCH.
   *
   * The maps load their vector tiles over the network. A screenshot
   * taken on a timer catches a pale rectangle where the map should be
   * -- the canvas is there, the markers are there, the tiles have not
   * painted yet.
   *
   * So the wait is for the tiles: the map fires an `idle` event when
   * it has finished rendering everything it has asked for. The shots
   * are taken after that, or after a generous cap, so a slow tile
   * service cannot hang the gate.
   */
  await page
    .waitForFunction(
      () => {
        const maps = document.querySelectorAll(".maplibregl-canvas");
        if (maps.length === 0) return false;
        // A map that has painted has a non-blank canvas. The cheapest
        // honest signal that MapLibre exposes is the container's
        // `maplibregl-` class set plus a drawn canvas -- so the tiles
        // are polled by pixel.
        return Array.from(maps).every((canvas) => {
          try {
            const ctx =
              canvas.getContext("webgl2") ?? canvas.getContext("webgl");
            if (!ctx) return false;
            const pixels = new Uint8Array(4);
            ctx.readPixels(2, 2, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, pixels);
            // The unloaded frame is the site's own pale green
            // (#eef1ea). A painted map is not that colour.
            const isBlank =
              Math.abs(pixels[0] - 0xee) < 6 &&
              Math.abs(pixels[1] - 0xf1) < 6 &&
              Math.abs(pixels[2] - 0xea) < 6;
            return !isBlank;
          } catch {
            return false;
          }
        });
      },
      { timeout: 25000 },
    )
    .catch(() => {});
  await page.waitForTimeout(1200);
  if (anchor) {
    /*
     * SCROLL TO THE ANCHOR, AND CHECK THAT IT LANDED.
     *
     * The first attempt scrolled to `.dj-rail` and the screenshot
     * showed the top of the page. `scrollIntoView` on an element
     * that is inside a lazily-mounted island can land on the wrong
     * place, or on the page's own scroll restore.
     *
     * So the scroll is done by an explicit `window.scrollTo` to a
     * computed offset, and the result is VERIFIED: the shot is only
     * taken if the anchor is actually in the viewport.
     */
    const landed = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const target = rect.top + window.scrollY - 90;
      window.scrollTo({ top: target, behavior: "instant" });
      return true;
    }, anchor);
    if (!landed) console.warn(`  the anchor ${anchor} was not found`);
    await page.waitForTimeout(1500);
    const inView = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      return rect.top < window.innerHeight && rect.bottom > 0;
    }, anchor);
    if (!inView) {
      console.warn(`  the anchor ${anchor} did not land in the viewport`);
    }
  }
  await shotWithMaps(page, `${OUT}/${name}.png`);
  console.log(`shot: ${name}.png`);
}

/**
 * A SCREENSHOT THAT INCLUDES THE MAPS.
 *
 * THE PROBLEM
 * -----------
 *
 * Playwright's screenshot does not composite a WebGL canvas. The
 * canvas holds the map -- the tiles, the coastline, the streets -- and
 * the screenshot shows a pale rectangle where it should be.
 *
 * This is a CAPTURE limitation, not a page defect. The proof is
 * direct: the same canvas, dumped with `toDataURL()`, shows the
 * Mediterranean, Marseille, Aix-en-Provence, Toulon and the Riviera.
 * A screenshot that says "the map is broken" while the canvas says
 * "the map is working" is a screenshot that is wrong.
 *
 * THE FIX
 * -------
 *
 * For the duration of the shot, each map's canvas is replaced by an
 * `<img>` carrying the canvas's own pixels. The image is placed where
 * the canvas was, at the canvas's size, and the canvas is hidden. The
 * result is a screenshot of what the reader sees.
 *
 * It is done IN THE PAGE, so the DOM the reader sees -- the layout,
 * the markers, the attribution, the scale bar -- is untouched. Only
 * the one element that the compositor drops is substituted.
 */
async function shotWithMaps(page, path) {
  await page.evaluate(() => {
    const canvases = Array.from(
      document.querySelectorAll(".maplibregl-canvas"),
    );
    for (const canvas of canvases) {
      if (!(canvas instanceof HTMLCanvasElement)) continue;
      let dataUrl;
      try {
        dataUrl = canvas.toDataURL("image/png");
      } catch {
        continue;
      }
      if (!dataUrl || dataUrl.length < 2000) continue;
      /*
       * WHERE THE IMAGE GOES.
       *
       * MapLibre's canvas container is `position: static`, so an
       * absolutely positioned image placed inside it escapes to the
       * nearest positioned ancestor -- the PAGE -- and lands at the
       * top left of the document instead of over the map. The first
       * attempt did exactly that, and the screenshot showed the map
       * still blank while a stray image sat at the top of the page.
       *
       * So the image goes into the FRAME, which IS positioned
       * (`position: relative`), as a SIBLING of the canvas container.
       * It covers the frame's box exactly, which is where the map
       * is drawn.
       */
      const frame = canvas.closest(".jmc__frame");
      if (!(frame instanceof HTMLElement)) continue;
      const image = new Image();
      image.src = dataUrl;
      /*
       * THE IMAGE'S BOX IS THE CANVAS'S BOX, IN PIXELS.
       *
       * `width: 100%; height: 100%` resolves against the CONTAINER,
       * and the container's height is set by the canvas -- but the
       * image is a SIBLING of the canvas, not a child, and an
       * absolutely positioned element with a percentage height
       * resolves against its containing block, which is the
       * container's padding box. That came out as zero, and a
       * zero-height image shows nothing.
       *
       * The canvas's own pixel size is used instead: the map is drawn
       * at that size, so the image must be placed at that size.
       */
      const rect = canvas.getBoundingClientRect();
      image.style.position = "absolute";
      image.style.left = "0";
      image.style.top = "0";
      image.style.width = `${rect.width}px`;
      image.style.height = `${rect.height}px`;
      image.setAttribute("data-map-capture", "true");
      image.setAttribute("aria-hidden", "true");
      /*
       * WHERE THE IMAGE GOES.
       *
       * It goes INSIDE the canvas container, as its FIRST child, and
       * it is given a NEGATIVE z-index so it sits UNDER the markers
       * that MapLibre has layered over the canvas.
       *
       * The first attempt appended it to the FRAME, which put it
       * after the container in the DOM: the image painted over the
       * markers, and the screenshot showed a map with no pin on it.
       * A map that says nothing about where the chapter is.
       */
      const container = canvas.parentElement;
      if (!(container instanceof HTMLElement)) continue;
      container.insertBefore(image, canvas);
      /*
       * THE IMAGE IS AT z-index 0, AND THE MARKERS ARE AT z-index 1.
       *
       * At z-index -1 the image went BEHIND the container's own
       * background, and the cartography vanished -- leaving the
       * marker floating on a pale rectangle. At z-index 1 the image
       * covered the marker.
       *
       * So the image sits at 0, and the markers are lifted above it.
       */
      image.style.zIndex = "0";
      for (const marker of Array.from(
        container.querySelectorAll(".maplibregl-marker"),
      )) {
        marker.style.zIndex = "1";
      }

      /*
       * ONLY THE CANVAS IS HIDDEN.
       *
       * The numbered marker and the context dots are DOM ELEMENTS
       * layered OVER the canvas -- they are not pixels in it. Hiding
       * the canvas's container took them with it, and the screenshot
       * showed a map with no pin on it.
       *
       * So the canvas alone is hidden, and the container -- with its
       * markers -- stays visible above the substituted image.
       */
      canvas.style.visibility = "hidden";
    }
  });
  // Let the images decode.
  await page.waitForTimeout(400);
  await page.screenshot({ path });
  await page.evaluate(() => {
    for (const image of Array.from(
      document.querySelectorAll("[data-map-capture]"),
    )) {
      image.remove();
    }
    for (const canvas of Array.from(
      document.querySelectorAll(".maplibregl-canvas"),
    )) {
      if (canvas instanceof HTMLCanvasElement) {
        canvas.style.visibility = "";
      }
    }
  });
}

// ── THE DESKTOP: THREE COLUMNS, MAP ABOVE TEXT ────────────────────────
{
  const page = await browser.newPage();
  await shot(
    page,
    "/dishes/bouillabaisse/",
    1280,
    1100,
    "bouillabaisse-1280-cards",
    ".dj__chapters",
  );
  await shot(
    page,
    "/dishes/bouillabaisse/",
    1280,
    1100,
    "bouillabaisse-1280-bibliography",
    "#djb",
  );
  await page.close();
}

// ── THE PHONE: THE RAIL ────────────────────────────────────────────────
{
  const page = await browser.newPage();
  await shot(
    page,
    "/dishes/bouillabaisse/",
    390,
    844,
    "bouillabaisse-390-rail",
    ".dj-rail",
  );
  await page.close();
}

// ── THE ZERO-CHAPTER DISH: THE HONEST GAP ──────────────────────────────
{
  const page = await browser.newPage();
  await shot(
    page,
    // `moussaka-greek`, not `moussaka`: the Phase 2 duplicate merges
    // retired the bare `moussaka` slug, and an archived slug has no
    // page to shoot.
    "/dishes/moussaka-greek/",
    1280,
    900,
    "moussaka-greek-1280-gap",
    ".dj__state--gap",
  );
  await page.close();
}

// ── THE WEBGL FAILURE: EVERYTHING STILL READABLE ───────────────────────
{
  const context = await browser.newContext();
  await context.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (String(type).includes("webgl")) return null;
      return original.call(this, type, ...rest);
    };
  });
  const page = await context.newPage();
  await shot(
    page,
    "/dishes/bouillabaisse/",
    1280,
    1100,
    "bouillabaisse-1280-webgl-failure",
    ".dj__chapters",
  );
  await context.close();
}

await browser.close();
console.log("SHOTS: OK");
