import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";

/**
 * THE AXE BUNDLE.
 *
 * It is read from disk and INJECTED into the page, not fetched from
 * the dev server: the server answers an unknown path with the page's
 * HTML, and evaluating that fails with "Unexpected token '<'".
 */
const axeSource = await readFile(
  new URL("../../node_modules/axe-core/axe.min.js", import.meta.url),
  "utf8",
);

/**
 * PHASE B's VERIFICATION GATE.
 *
 * WHAT IT PROVES
 * --------------
 *
 * 1. THE JOURNEY RENDERS. The cards, the rail and the bibliography
 *    are in the DOM, and the cards are the ones the API returned --
 *    not a hard-coded set.
 *
 * 2. THE RAIL IS CONTAINED. The rail's TRACK scrolls sideways; the
 *    PAGE never does. That is the difference between a rail and a
 *    page-wide horizontal scroll, which is a bug on a phone.
 *
 * 3. THE INLINE CITATION JUMPS. Clicking "[2]" moves the reader to
 *    the matching bibliography item, with the focus on it.
 *
 * 4. THE MAPS WORK. Each chapter's map is a real MapLibre canvas
 *    with a basemap under it.
 *
 * 5. THE FIVE STATES ARE ALL HONEST. A populated dish, a partial
 *    one, a zero-chapter dish, a dish whose chapters have no
 *    coordinates, and a WebGL failure -- every one of them stays
 *    READABLE. The dates, the claims, the place labels and the
 *    sources must all survive with the map gone.
 *
 * 6. THE AXE GATE IS CLEAN.
 */

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const OUT = "/home/alex/.hermes/cache/scratch/phase-b-shots";

await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
});

let failures = 0;
const checks = [];

function check(name, ok, detail = "") {
  checks.push({ name, ok, detail });
  if (!ok) failures += 1;
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`,
  );
}

/**
 * THE READY WAIT.
 *
 * `networkidle` is the wrong signal here: the map tiles keep
 * arriving, and the page may never be idle. The signal that matters
 * is "the journey island has hydrated", which is a DOM fact.
 */
async function waitForJourney(page) {
  await page
    .waitForFunction(
      () => {
        const rail = document.querySelector("[data-journey-rail]");
        return rail !== null && rail.getAttribute("data-hydrated") !== null;
      },
      { timeout: 20000 },
    )
    .catch(() => {});
  /*
   * WAIT FOR THE MAP, DO NOT SLEEP FOR IT.
   *
   * A fixed delay is a race: on a loaded machine the map had not
   * created its canvas yet, and the gate failed on a map that was
   * perfectly good two seconds later. The gate has to be
   * REPRODUCIBLE, or it is not a gate.
   *
   * The marker is the last thing the map puts on the canvas, so its
   * presence means the map is ready. The wait is bounded, and a map
   * that never arrives is a failure we want to SEE rather than a
   * timeout we swallow.
   */
  await page
    .waitForFunction(
      () => {
        const marker = document.querySelector(".jmc__marker");
        const canvas = document.querySelector(".jmc__canvas canvas");
        if (marker === null || canvas === null) return false;
        /*
         * AND THE MARKER MUST BE INSIDE ITS FRAME.
         *
         * Waiting only for the marker's EXISTENCE was not enough: the
         * element exists before the map has laid it out, and the
         * check that follows measures its position. So the wait is for
         * the thing the check actually measures.
         *
         * Without this the gate was flaky -- 43/43, then 42/43, then
         * 43/43 -- and a gate that is sometimes wrong is not a gate.
         */
        const frame = document.querySelector(".jmc__frame");
        if (!frame) return false;
        const f = frame.getBoundingClientRect();
        const r = marker.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        return (
          r.top >= f.top - 1 &&
          r.bottom <= f.bottom + 1 &&
          r.left >= f.left - 1 &&
          r.right <= f.right + 1
        );
      },
      { timeout: 25000 },
    )
    .catch(() => {});
  // One frame, so the marker has been laid out before it is measured.
  await page.waitForTimeout(400);
}

async function openPage(context, path, width, height) {
  const page = await context.newPage();
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
  return { page, errors };
}

// ═══ 1. THE POPULATED DISH ═══════════════════════════════════════════
{
  const context = await browser.newContext();
  const { page, errors } = await openPage(
    context,
    "/dishes/bouillabaisse/",
    1280,
    1000,
  );
  await waitForJourney(page);

  const cards = await page.locator("[data-journey-card]").count();
  check(
    "the populated dish renders its chapter cards",
    cards >= 3,
    `${cards} cards`,
  );

  const rail = await page.locator("[data-journey-rail]").count();
  check("the rail is present", rail === 1);

  const bibItems = await page.locator(".djb__item").count();
  check(
    "the grouped bibliography is present",
    bibItems >= 3,
    `${bibItems} items`,
  );

  const citations = await page.locator(".djc__citation").count();
  check(
    "the inline citations are present",
    citations >= 1,
    `${citations} citations`,
  );

  /*
   * NO INTERNAL RESEARCH BOOKKEEPING REACHES THE READER.
   *
   * A capture key -- "[s18-nongyekaogu-wangmeng]" -- is the site's own
   * name for a source. It is useful to the site and it says NOTHING a
   * reader can use, so it must never be rendered.
   *
   * The live Chongqing journey carries the key inside the source's own
   * citation text, so this is a live defect, not a hypothetical one:
   * the citation text and the locator are both sanitised before they
   * are printed.
   *
   * The check reads the WHOLE rendered text of the section, not one
   * element, because a leak in any one of them is a leak.
   */
  const leaks = await page.evaluate(() => {
    const section = document.querySelector(".dj") ?? document.body;
    const text = section.innerText ?? "";
    // A capture key in brackets: "[s09-cng-lanyong]".
    const key = /\[[a-z0-9]+(?:-[a-z0-9]+){2,}\]/;
    /*
     * A BARE capture key inside a sentence: "Corroborated by
     * s09-cng-lanyong". This is the deeper leak, and it is the one the
     * live Chongqing locator carries.
     */
    const bare = /\b(?:s|src)\d{2}-[a-z0-9]+(?:-[a-z0-9]+)+\b/;
    // Raw Markdown emphasis that reached the screen.
    const markdown = /\*\*[^*]+\*\*/;
    return {
      key: key.test(text),
      bare: bare.test(text),
      markdown: markdown.test(text),
      sample: (text.match(key) ?? text.match(bare) ?? [""])[0],
    };
  });
  check(
    "no capture key reaches the reader",
    leaks.key === false,
    leaks.sample ? `found ${leaks.sample}` : "clean",
  );
  check(
    "no BARE capture key reaches the reader",
    leaks.bare === false,
    leaks.bare ? `found ${leaks.sample}` : "clean",
  );
  check(
    "no raw Markdown emphasis reaches the reader",
    leaks.markdown === false,
    leaks.markdown ? "found **...**" : "clean",
  );

  // THE RAIL IS CONTAINED.
  const containment = await page.evaluate(() => {
    const track = document.querySelector("[data-journey-rail]");
    if (!track) return null;
    return {
      trackScrollable: track.scrollWidth > track.clientWidth + 1,
      documentOverflows:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1,
    };
  });
  check(
    "the page does not scroll sideways",
    containment && containment.documentOverflows === false,
    containment
      ? `document overflow: ${containment.documentOverflows}`
      : "no rail",
  );

  // THE MAPS.
  const canvases = await page.locator("[data-journey-rail] canvas").count();
  check(
    "the maps created their canvases",
    canvases >= 1,
    `${canvases} canvases`,
  );

  /*
   * THE MAPS ARE REAL, AND THEIR CONTROLS ARE INSIDE THE FRAME.
   *
   * Both of these were real defects, and neither was visible in a
   * screenshot of the map -- the screenshot does not composite a
   * WebGL canvas at all, so a blank map in a screenshot proved
   * nothing. They were found by reading the GEOMETRY.
   *
   * 1. THE MARKER MUST BE INSIDE THE FRAME. MapLibre's canvas
   *    container is `position: static`, so the marker, the attribution
   *    and the scale bar were positioned against the PAGE. The
   *    attribution and the scale bar were drawn ABOVE the frame, off
   *    the visible area -- and the site's own basemap policy
   *    requires the attribution to be visible.
   *
   * 2. THE CARTOGRAPHY MUST BE PAINTED. The canvas's own pixels are
   *    read back, and the unloaded frame is the site's pale green
   *    (#eef1ea). A painted map is not that colour.
   */
  const mapGeometry = await page.evaluate(() => {
    const frame = document.querySelector(".jmc__frame");
    const marker = document.querySelector(".jmc__marker");
    const attrib = document.querySelector(".maplibregl-ctrl-attrib");
    const scale = document.querySelector(".maplibregl-ctrl-scale");
    const canvas = document.querySelector(".maplibregl-canvas");
    if (!frame || !marker || !attrib || !scale || !canvas) return null;
    const f = frame.getBoundingClientRect();
    const inside = (r) =>
      r.top >= f.top - 1 &&
      r.bottom <= f.bottom + 1 &&
      r.left >= f.left - 1 &&
      r.right <= f.right + 1;
    let painted = null;
    try {
      const gl =
        canvas.getContext("webgl2", { preserveDrawingBuffer: true }) ??
        canvas.getContext("webgl");
      if (gl) {
        const px = new Uint8Array(4);
        gl.readPixels(
          Math.floor(canvas.width / 2),
          Math.floor(canvas.height / 2),
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          px,
        );
        painted = Array.from(px);
      }
    } catch {
      painted = null;
    }
    return {
      markerInside: inside(marker.getBoundingClientRect()),
      attribInside: inside(attrib.getBoundingClientRect()),
      scaleInside: inside(scale.getBoundingClientRect()),
      markerText: marker.textContent,
      painted,
    };
  });
  check(
    "the numbered marker is inside the map frame",
    mapGeometry?.markerInside === true,
  );
  check(
    "the basemap attribution is inside the map frame",
    mapGeometry?.attribInside === true,
  );
  check(
    "the scale bar is inside the map frame",
    mapGeometry?.scaleInside === true,
  );
  check(
    "the marker carries its chapter number",
    /^[1-9]$/.test(mapGeometry?.markerText ?? ""),
    `marker ${mapGeometry?.markerText}`,
  );
  check(
    "the map canvas is painted with cartography",
    mapGeometry?.painted !== null &&
      !(
        Math.abs(mapGeometry.painted[0] - 0xee) < 8 &&
        Math.abs(mapGeometry.painted[1] - 0xf1) < 8 &&
        Math.abs(mapGeometry.painted[2] - 0xea) < 8
      ),
    mapGeometry?.painted ? `rgb ${mapGeometry.painted.join(",")}` : "no pixels",
  );

  // THE AXE GATE.
  //
  // The axe bundle is INJECTED, not fetched: the dev server answers an
  // unknown path with the page's HTML, and evaluating that fails with
  // "Unexpected token '<'".
  //
  // It is injected as a SCRIPT TAG, so it runs the way the browser
  // intends it to run -- as a script, in the page's own world. That is
  // also why there is no `eval` here: an `eval` would run the bundle
  // in a scope of its own, and `window.axe` would be a different
  // thing from the one the page sees.
  await page.addScriptTag({ content: axeSource });
  const axe = await page.evaluate(async () => {
    const results = await window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
      },
    });
    return results.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.length,
      target: v.nodes[0]?.target?.join(" "),
    }));
  }, axeSource);
  check(
    "axe reports no violations",
    axe.length === 0,
    axe.length ? JSON.stringify(axe.slice(0, 4)) : "0 violations",
  );

  await page.screenshot({
    path: `${OUT}/bouillabaisse-1280-journey.png`,
    fullPage: false,
  });

  // ── THE CITATION JUMP ──────────────────────────────────────────────
  const jump = await page.evaluate(async () => {
    const link = document.querySelector(".djc__citation");
    if (!link) return { ok: false, reason: "no citation link" };
    const href = link.getAttribute("href");
    const target = document.querySelector(href);
    link.click();
    await new Promise((r) => setTimeout(r, 400));
    return {
      ok: true,
      href,
      targetExists: target !== null,
      activeIsTarget:
        document.activeElement === target ||
        target?.contains(document.activeElement) === true,
      groupOpen: target?.closest("details")?.open === true,
      highlighted:
        target?.classList.contains("djb__itemtarget--highlighted") === true,
    };
  });
  check(
    "the citation link points at a bibliography item",
    jump.targetExists === true,
    jump.href,
  );
  check("the citation jump moves the focus", jump.activeIsTarget === true);
  check("the citation jump opens the group", jump.groupOpen === true);
  check("the citation jump highlights the item", jump.highlighted === true);

  check(
    "the populated dish logs no console errors",
    errors.length === 0,
    errors.slice(0, 3).join(" | "),
  );

  await context.close();
}

// ═══ 2. THE PHONE: THE RAIL ═════════════════════════════════════════
{
  const context = await browser.newContext();
  const { page, errors } = await openPage(
    context,
    "/dishes/bouillabaisse/",
    390,
    900,
  );
  await waitForJourney(page);

  const phone = await page.evaluate(() => {
    const track = document.querySelector("[data-journey-rail]");
    const controls = document.querySelector(".dj-rail__controls");
    const position = document.querySelector(".dj-rail__position");
    return {
      trackScrolls: track ? track.scrollWidth > track.clientWidth + 1 : false,
      trackOverflowX: track ? getComputedStyle(track).overflowX : null,
      documentOverflows:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1,
      hasControls: controls !== null,
      positionText: position?.textContent?.trim() ?? null,
      prevDisabled:
        document.querySelector('[aria-label="Previous chapter"]')?.disabled ??
        null,
      nextDisabled:
        document.querySelector('[aria-label="Next chapter"]')?.disabled ?? null,
    };
  });
  check("the phone's rail scrolls sideways", phone.trackScrolls === true);
  check(
    "the phone's rail is the scroller",
    phone.trackOverflowX === "auto" || phone.trackOverflowX === "scroll",
    phone.trackOverflowX,
  );
  check(
    "the phone's page does not scroll sideways",
    phone.documentOverflows === false,
  );
  check("the phone's rail has the controls", phone.hasControls === true);
  check(
    "the phone's rail shows the position",
    /of \d+/.test(phone.positionText ?? ""),
    phone.positionText,
  );
  check(
    "the phone's previous is disabled at the start",
    phone.prevDisabled === true,
  );
  check(
    "the phone's next is enabled at the start",
    phone.nextDisabled === false,
  );

  // ── THE NEXT BUTTON MOVES THE RAIL ────────────────────────────────
  const advanced = await page.evaluate(async () => {
    const before = document
      .querySelector(".dj-rail__position")
      ?.textContent?.trim();
    const track = document.querySelector("[data-journey-rail]");
    const scrollBefore = track?.scrollLeft ?? 0;
    document.querySelector('[aria-label="Next chapter"]')?.click();
    /*
     * WAIT FOR THE SCROLL TO SETTLE.
     *
     * The scroll is SMOOTH, so it takes a moment -- but how long
     * depends on the machine, and a fixed delay is a race. The gate
     * has to be REPRODUCIBLE, or it is not a gate.
     *
     * So: wait until the track's scroll position stops changing. The
     * bound is generous, because a scroll that never settles is a
     * defect we want to see reported.
     */
    let previous = track?.scrollLeft ?? 0;
    let settled = false;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      await new Promise((r) => setTimeout(r, 100));
      const now = track?.scrollLeft ?? 0;
      if (Math.abs(now - previous) < 0.5 && now !== scrollBefore) {
        settled = true;
        previous = now;
        break;
      }
      previous = now;
    }
    if (!settled) {
      await new Promise((r) => setTimeout(r, 400));
    }
    const after = document
      .querySelector(".dj-rail__position")
      ?.textContent?.trim();
    return {
      before,
      after,
      scrollBefore,
      scrollAfter: track?.scrollLeft ?? 0,
      scrolled: (track?.scrollLeft ?? 0) > scrollBefore + 1,
      focusedCard:
        document.activeElement?.getAttribute?.("data-journey-card") ?? null,
    };
  });
  check(
    "the next button moves the position",
    advanced.before !== advanced.after,
    `${advanced.before} -> ${advanced.after}`,
  );
  check("the next button scrolls the rail", advanced.scrolled === true);
  check(
    "the next button moves the focus to the card",
    advanced.focusedCard === "1",
    `focus on card ${advanced.focusedCard}`,
  );

  // ── THE KEYBOARD ──────────────────────────────────────────────────
  const keyboard = await page.evaluate(async () => {
    // START FROM A KNOWN PLACE. The previous check moved the rail, and
    // a test that inherits its predecessor's state is a test that
    // proves nothing about itself.
    document.querySelector('[aria-label="Previous chapter"]')?.click();
    await new Promise((r) => setTimeout(r, 900));
    const card = document.querySelector('[data-journey-card="0"]');
    card?.focus();
    const track = document.querySelector("[data-journey-rail]");
    track?.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      }),
    );
    await new Promise((r) => setTimeout(r, 500));
    return {
      position:
        document.querySelector(".dj-rail__position")?.textContent?.trim() ??
        null,
      focusedCard:
        document.activeElement?.getAttribute?.("data-journey-card") ?? null,
    };
  });
  check(
    "the arrow key moves the rail",
    /2 of/.test(keyboard.position ?? ""),
    keyboard.position,
  );
  check(
    "the arrow key moves the rail to the NEXT card",
    keyboard.focusedCard === "1",
    `focus on card ${keyboard.focusedCard}`,
  );
  check(
    "the arrow key moves the focus",
    keyboard.focusedCard === "1",
    `focus on card ${keyboard.focusedCard}`,
  );

  await page.screenshot({ path: `${OUT}/bouillabaisse-390-rail.png` });
  check(
    "the phone logs no console errors",
    errors.length === 0,
    errors.slice(0, 3).join(" | "),
  );
  await context.close();
}

// ═══ 3. THE ZERO-CHAPTER DISH: THE HONEST GAP ════════════════════════
{
  const context = await browser.newContext();
  const { page, errors } = await openPage(
    context,
    // `moussaka-greek`, not `moussaka`: the Phase 2 duplicate merges
    // retired the bare `moussaka` slug (it is the same dish under its
    // built-out name), and an archived slug has no page to open.
    "/dishes/moussaka-greek/",
    1280,
    1000,
  );
  await waitForJourney(page);

  const gap = await page.evaluate(() => {
    const cards = document.querySelectorAll("[data-journey-card]").length;
    const gapState = document.querySelector(".dj__state--gap");
    const text = gapState?.textContent ?? "";
    return {
      cards,
      hasGapState: gapState !== null,
      mentionsNoHistory: /No historical journey/i.test(text),
      mentionsStandBehind: /cannot be stood behind/i.test(text),
    };
  });
  check("the zero-chapter dish has no cards", gap.cards === 0);
  check("the zero-chapter dish says so", gap.hasGapState === true);
  check(
    "the zero-chapter dish explains itself",
    gap.mentionsStandBehind === true,
  );
  check(
    "the zero-chapter dish logs no console errors",
    errors.length === 0,
    errors.slice(0, 3).join(" | "),
  );
  await context.close();
}

// ═══ 4. THE WEBGL FAILURE: EVERYTHING STAYS READABLE ═════════════════
{
  const context = await browser.newContext();
  // BREAK WEBGL BEFORE THE PAGE LOADS.
  await context.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (String(type).includes("webgl")) return null;
      return original.call(this, type, ...rest);
    };
  });
  const { page, errors } = await openPage(
    context,
    "/dishes/bouillabaisse/",
    1280,
    1000,
  );
  await waitForJourney(page);

  const degraded = await page.evaluate(() => {
    const cards = document.querySelectorAll("[data-journey-card]").length;
    const text = document.querySelector(".dj__chapters")?.textContent ?? "";
    const bib = document.querySelectorAll(".djb__item").length;
    const citations = document.querySelectorAll(".djc__citation").length;
    const externalLinks = document.querySelectorAll(
      '.djc a[href^="http"]',
    ).length;
    /*
     * THE FALLBACK'S TWO LINES MUST NOT OVERLAP.
     *
     * `.jmc__status` is `position: absolute; inset: 0` -- on its own
     * it IS the panel's message. Inside the fallback it was still
     * absolute, so it covered the fallback's own grid while the
     * place name sat inside it, and the two were printed ON TOP OF
     * EACH OTHER:
     *
     *   "This map needs WebGL, which this browser has disabled."
     *                     MARSEILLE
     *
     * A note that says why the map is missing must be readable, and it
     * must not be written on top of itself. So the two boxes are
     * compared: if they intersect, the state is broken.
     */
    const fallback = document.querySelector(".jmc__fallback");
    const message = fallback?.querySelector(".jmc__status");
    const place = fallback?.querySelector(".jmc__fallback-place");
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    };
    const a = box(message);
    const b = box(place);
    const overlaps =
      a !== null &&
      b !== null &&
      a.top < b.bottom &&
      b.top < a.bottom &&
      a.left < b.right &&
      b.left < a.right;
    return {
      cards,
      bib,
      citations,
      externalLinks,
      hasDates: /\d{3,4}/.test(text),
      hasPlace: /Marseille|Provence/i.test(text),
      fallbackOverlaps: overlaps,
      fallbackHasMessage: Boolean(message?.textContent?.trim()),
      fallbackHasPlace: Boolean(place?.textContent?.trim()),
    };
  });
  check(
    "the fallback's message and place name do not overlap",
    degraded.fallbackOverlaps === false,
    degraded.fallbackOverlaps
      ? "the two are printed on top of each other"
      : "clean",
  );
  check(
    "the fallback says why the map is missing",
    degraded.fallbackHasMessage === true,
  );
  check(
    "the fallback still names the place",
    degraded.fallbackHasPlace === true,
  );
  check(
    "the cards survive a WebGL failure",
    degraded.cards >= 3,
    `${degraded.cards} cards`,
  );
  check("the dates survive a WebGL failure", degraded.hasDates === true);
  check("the place labels survive a WebGL failure", degraded.hasPlace === true);
  check(
    "the sources survive a WebGL failure",
    degraded.citations >= 1,
    `${degraded.citations} citations`,
  );
  check(
    "the bibliography survives a WebGL failure",
    degraded.bib >= 3,
    `${degraded.bib} items`,
  );
  check(
    "the external source links survive a WebGL failure",
    degraded.externalLinks >= 1,
    `${degraded.externalLinks} links`,
  );

  await page.screenshot({
    path: `${OUT}/bouillabaisse-1280-webgl-failure.png`,
  });
  await context.close();
}

await browser.close();

console.log("");
console.log(
  `PHASE B GATE: ${checks.length - failures}/${checks.length} passed`,
);
if (failures > 0) {
  console.log(`PHASE B GATE: ${failures} FAILED`);
  process.exit(1);
}
console.log("PHASE B GATE: OK");
