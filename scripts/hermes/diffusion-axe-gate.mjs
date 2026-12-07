#!/usr/bin/env node

/**
 * THE DIFFUSION MAP'S AXE GATE.
 *
 * WHY IT IS ITS OWN GATE
 * ----------------------
 * The Phase D axe gate (`scripts/hermes/phase-d-axe-gate.mjs`) walks
 * the nine DISH pages, at four widths, checking the Field Guide's
 * sections. The diffusion map is a different page with different
 * content -- a map, a scrubber, a filter, a card and a long list --
 * and a gate that does not look at it cannot say anything about it.
 *
 * So this gate walks the diffusion page at the same four widths, with
 * the same axe options, and it checks the things the Phase D gate
 * cannot:
 *
 * 1. ZERO axe violations, at every width.
 * 2. The page does not OVERFLOW HORIZONTALLY. A 320px screen with a
 *    filter row that does not wrap is a page a reader cannot use, and
 *    no axe rule catches it.
 * 3. The controls are KEYBOARD REACHABLE, and each one says whether
 *    it is on. `aria-pressed` is what a screen reader announces; a
 *    button that is styled "on" but does not say so is a control
 *    that lies to the reader using a screen reader.
 * 4. The beat list is not empty. A gate that runs on an empty page
 *    proves nothing.
 * 5. The map canvas exists, so the map has somewhere to draw, AND the
 *    map CAME UP -- a MapLibre worker that 404s leaves the canvas
 *    empty and the page showing an error banner, and a gate that
 *    passes on that is reporting the absence of a problem as the
 *    presence of a pass. The map's own state is read from the DOM
 *    (`data-map-state`), NOT from its pixels: a WebGL canvas without
 *    `preserveDrawingBuffer` reads as blank when copied, so a pixel
 *    test calls a working map broken.
 *
 * RUN IT
 * ------
 *   BASE_URL=http://127.0.0.1:4370 node scripts/hermes/diffusion-axe-gate.mjs
 */

import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

async function loadAxeSource() {
  const pkgPath = fileURLToPath(import.meta.resolve("axe-core/package.json"));
  const pkg = JSON.parse(await readFile(pkgPath, "utf8"));
  const main = pkg.main ?? "axe.js";
  const file = join(dirname(pkgPath), main);
  return readFile(file, "utf8");
}

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4370";
const OUT = process.env.SHOT_DIR ?? "/tmp/diffusion-axe-shots";
const URL_PATH = process.env.URL_PATH ?? "/atlas/diffusion/";
const WIDTHS = [320, 390, 768, 1280];

/** The rules the repo has committed to holding. The same set as the CI gate. */
const AXE_OPTIONS = {
  runOnly: {
    type: "tag",
    values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
  },
};

const CHROME =
  process.env.CHROME_PATH ??
  "/home/alex/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome";
const NSS_DIR = "/tmp/nsslibs/usr/lib/x86_64-linux-gnu";
if (existsSync(NSS_DIR)) {
  process.env.LD_LIBRARY_PATH = `${NSS_DIR}:${process.env.LD_LIBRARY_PATH ?? ""}`;
}

await mkdir(OUT, { recursive: true });
const axeSource = await loadAxeSource();

// THE GRAPH, for the framing check.
//
// The gate needs the plotted beats' own coordinates to ask whether
// they are all inside the map's frame. The graph is the built
// artifact the page imported, so it is the right answer to compare
// against -- not a second copy of the data.
const GRAPH_PATH =
  process.env.GRAPH_PATH ??
  join(
    dirname(fileURLToPath(import.meta.url)),
    "..",
    "..",
    "apps",
    "web",
    "src",
    "data",
    "diffusion-graph.json",
  );
const graph = JSON.parse(await readFile(GRAPH_PATH, "utf8"));
const plottedBeats = (graph.beats ?? []).filter(
  (b) => b.plotted && b.lat != null && b.lng != null,
);

const browser = await chromium.launch(
  existsSync(CHROME) ? { executablePath: CHROME } : {},
);
const page = await browser.newPage();

const violations = [];
const problems = [];

for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  const res = await page.goto(`${BASE_URL}${URL_PATH}`, {
    waitUntil: "networkidle",
    timeout: 60000,
  });
  if (!res || res.status() >= 400) {
    problems.push(`${width}px -- the page did not load (${res?.status()})`);
    continue;
  }
  // The island is `client:only`, so it hydrates after the first paint.
  await page
    .waitForSelector(".dm__beats li", { timeout: 30000 })
    .catch(() => {});
  await page.waitForTimeout(2000);

  // The axe run.
  await page.addScriptTag({ content: axeSource });
  const result = await page.evaluate(async (options) => {
    // @ts-expect-error -- axe is injected, not imported.
    const axe = window.axe;
    const r = await axe.run(document, options);
    return r.violations.map((v) => ({
      id: v.id,
      help: v.help,
      nodes: v.nodes.length,
    }));
  }, AXE_OPTIONS);
  for (const v of result) {
    violations.push({ width, ...v });
  }

  // The things axe does not catch.
  const facts = await page.evaluate(() => {
    const overflow =
      document.documentElement.scrollWidth > window.innerWidth + 1;
    const beats = document.querySelectorAll(".dm__beats li").length;
    const eras = Array.from(document.querySelectorAll(".dm__era"));
    const cats = Array.from(document.querySelectorAll(".dm__cat"));
    // Every toggle must say whether it is on.
    const unannounced = [...eras, ...cats].filter(
      (b) => b.getAttribute("aria-pressed") === null,
    ).length;
    // The controls must be reachable by Tab: they must be real
    // buttons, not divs with a click handler.
    const notButtons = [...eras, ...cats].filter(
      (b) => b.tagName !== "BUTTON",
    ).length;
    // The canvas must exist, so the map has somewhere to draw.
    const hasCanvas = !!document.querySelector(".dm-canvas");
    // The map must not have FAILED. When MapLibre's worker 404s the
    // island shows an error banner and the map stays empty -- and an
    // a11y gate that passes on a broken map reports the absence of a
    // problem as the presence of a pass.
    // The map's OWN state -- see the header. `data-map-state="ready"`
    // means MapLibre loaded the style and rendered.
    const mapCanvas = document.querySelector(".dm-canvas");
    const mapState = mapCanvas?.getAttribute("data-map-state") ?? null;
    const mapErrorEl = document.querySelector(".dm__map-error");
    const mapError = mapErrorEl
      ? (mapErrorEl.textContent?.trim() ?? "the map reported an error")
      : null;
    // The map's CAMERA -- the bounds it framed to.
    //
    // The map publishes these itself (`data-map-bounds`), because the
    // pins are WebGL and a gate cannot see where they are. With the
    // bounds and the graph's own coordinates, the gate can ask the
    // real question: is EVERY plotted beat inside the visible frame?
    const mapBoundsRaw = mapCanvas?.getAttribute("data-map-bounds") ?? null;
    const mapBounds = mapBoundsRaw
      ? {
          west: Number(mapBoundsRaw.split(",")[0]),
          south: Number(mapBoundsRaw.split(",")[1]),
          east: Number(mapBoundsRaw.split(",")[2]),
          north: Number(mapBoundsRaw.split(",")[3]),
        }
      : null;
    return {
      overflow,
      beats,
      eras: eras.length,
      cats: cats.length,
      unannounced,
      notButtons,
      hasCanvas,
      mapState,
      mapError,
      mapBounds,
    };
  });

  const at = [];
  if (facts.overflow) at.push("the page overflows horizontally");
  if (facts.beats === 0) at.push("the beat list is empty");
  if (facts.eras < 2) at.push("the era scrubber is missing");
  if (facts.unannounced > 0)
    at.push(`${facts.unannounced} control(s) do not say whether they are on`);
  if (facts.notButtons > 0)
    at.push(`${facts.notButtons} control(s) are not real buttons`);
  if (!facts.hasCanvas) at.push("the map canvas is missing");
  if (facts.mapError) at.push(`the map reported an error: ${facts.mapError}`);
  // The map must say it came up. A map whose worker 404s leaves the
  // canvas empty, and an a11y gate that passes on an empty map is
  // reporting the absence of a problem as the presence of a pass.
  if (facts.mapState !== "ready") {
    at.push(
      `the map did not come up (the state is ${facts.mapState ?? "unset"})`,
    );
  }
  // THE FRAMING.
  //
  // A map that came up is not necessarily a map the reader can use.
  // The hard-coded centre this replaced showed only Marseille on a
  // 390px phone -- Southeast Asia and Asuncion were off the frame,
  // and an arc ran off the bottom-right corner. The map was "ready"
  // and the gate was green and the map was still hiding most of the
  // evidence.
  //
  // So the gate checks the camera against the graph's OWN
  // coordinates: every plotted beat must fall inside the bounds the
  // map framed to. This is the question "is the evidence all
  // visible?", asked of the map's numbers rather than of a
  // screenshot's pixels.
  if (!facts.mapBounds) {
    at.push("the map did not publish its bounds (data-map-bounds is unset)");
  } else {
    const outside = plottedBeats.filter(
      (b) =>
        b.lng < facts.mapBounds.west ||
        b.lng > facts.mapBounds.east ||
        b.lat < facts.mapBounds.south ||
        b.lat > facts.mapBounds.north,
    );
    if (outside.length > 0) {
      at.push(
        `${outside.length} plotted beat(s) are OUTSIDE the map's frame ` +
          `(e.g. ${outside
            .slice(0, 3)
            .map((b) => `${b.dish}: ${b.place ?? "no place"}`)
            .join("; ")})`,
      );
    }
  }

  await page.screenshot({
    path: `${OUT}/diffusion-${width}.png`,
    fullPage: true,
  });

  console.log(
    `  ${width}px -- ${result.length} axe violations, ${facts.beats} beats, ` +
      `${facts.eras} eras, ${facts.cats} categories` +
      (at.length ? ` -- ${at.join("; ")}` : " -- OK"),
  );
  for (const a of at) problems.push(`${width}px -- ${a}`);
}

await browser.close();

if (violations.length) {
  console.log("\nTHE AXE VIOLATIONS:");
  for (const v of violations) {
    console.log(`  ${v.width}px -- ${v.id}: ${v.help} (${v.nodes} node(s))`);
  }
}
if (problems.length) {
  console.log("\nTHE PROBLEMS:");
  for (const p of problems) console.log(`  ${p}`);
}

if (violations.length || problems.length) {
  console.log(
    `\nTHE DIFFUSION AXE GATE FAILED -- ${violations.length} violation(s), ${problems.length} problem(s)`,
  );
  process.exit(1);
}
console.log(
  `\nTHE DIFFUSION AXE GATE PASSED -- 0 violations across 1 page and ${WIDTHS.length} widths`,
);
