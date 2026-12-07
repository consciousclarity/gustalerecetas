#!/usr/bin/env node
/**
 * THE DIFFUSION MAP'S SCREENSHOTS.
 *
 * WHY THIS EXISTS
 * ---------------
 * The axe gate proves there are no accessibility violations. It does
 * not prove the page LOOKS right -- and a map that is technically
 * correct and visually empty is a failure the gate cannot see.
 *
 * So this takes the two widths the owner asked for -- 1280px and
 * 390px -- of the diffusion mode, with the dev toolbar stripped.
 *
 * It also ASSERTS, rather than only photographing. A screenshot
 * script that only writes files is a script that cannot fail: the
 * build would go green with a blank page and a PNG of it. So each
 * shot asserts that the map really came up, that the beat list has
 * rows in it, that the era scrubber is there, and that there is no
 * error banner -- and fails loudly when it is not.
 *
 * WHY THE MAP'S STATE, AND NOT ITS PIXELS
 * ----------------------------------------
 * A WebGL canvas cannot be read for its pixels. Without
 * `preserveDrawingBuffer`, drawing one into a 2D canvas yields a
 * blank -- so a "did the map draw?" test based on pixels reads a
 * WORKING map as broken. That mistake was made here once: the gate
 * failed a map that had drawn its tiles perfectly.
 *
 * The map's own state is on the DOM instead: the island sets
 * `data-map-state="ready"` on the container when MapLibre has loaded
 * the style and rendered, and `"failed"` when it has not. That is a
 * fact about the map, not an inference from pixels.
 */

import { existsSync, mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4370";
const SHOT_DIR = process.env.SHOT_DIR ?? "/tmp/pr2-shots";
const URL_PATH = process.env.URL_PATH ?? "/atlas/diffusion/";

const WIDTHS = [
  { w: 1280, h: 900, name: "desktop-1280" },
  { w: 390, h: 844, name: "mobile-390" },
];

const CHROME =
  process.env.CHROME_PATH ??
  "/home/alex/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome";
const NSS_DIR = "/tmp/nsslibs/usr/lib/x86_64-linux-gnu";
if (existsSync(NSS_DIR)) {
  process.env.LD_LIBRARY_PATH = `${NSS_DIR}:${process.env.LD_LIBRARY_PATH ?? ""}`;
}

mkdirSync(SHOT_DIR, { recursive: true });

const browser = await chromium.launch(
  existsSync(CHROME) ? { executablePath: CHROME } : {},
);
const page = await browser.newPage();

let failures = 0;

for (const { w, h, name } of WIDTHS) {
  await page.setViewportSize({ width: w, height: h });
  const res = await page.goto(`${BASE_URL}${URL_PATH}`, {
    waitUntil: "networkidle",
    timeout: 60000,
  });
  if (!res || res.status() >= 400) {
    console.log(`  -- ${name} -- the page did not load (${res?.status()})`);
    failures++;
    continue;
  }
  // The island is `client:only`, so it hydrates after the first paint.
  await page
    .waitForSelector(".dm__beats li", { timeout: 30000 })
    .catch(() => {});
  // And the map draws its tiles AFTER that -- the basemap is a remote
  // style, so the tiles arrive over the network after the canvas
  // exists.
  //
  // Waiting a fixed 2.5 seconds is how the gate read the canvas while
  // it was still blank and called a working map broken. So the wait is
  // on the MAP'S OWN signal: the island sets `data-map-state="ready"`
  // on the container when MapLibre has loaded the style and rendered.
  //
  // The wait is capped, so a map that never comes up does not hang the
  // gate -- it falls through to the assertions, which are what
  // actually decide.
  await page
    .waitForFunction(
      () =>
        document.querySelector(".dm-canvas")?.getAttribute("data-map-state") ===
        "ready",
      { timeout: 25000 },
    )
    .catch(() => {});
  await page.waitForTimeout(1500);

  // The assertions.
  const facts = await page.evaluate(() => {
    const beats = document.querySelectorAll(".dm__beats li").length;
    const eras = document.querySelectorAll(".dm__era").length;
    const cats = document.querySelectorAll(".dm__cat").length;
    const canvas = document.querySelector(".dm-canvas");
    // The WebGL canvas: MapLibre creates one inside the container.
    const gl = canvas?.querySelector("canvas") ?? null;
    let painted = false;
    if (gl) {
      painted = gl.width > 0 && gl.height > 0;
    }

    // DID THE MAP REALLY COME UP?
    //
    // "The canvas exists" is not "the map works". MapLibre creates
    // the canvas before it has drawn a single tile, and when its
    // Web Worker 404s the canvas is still there -- an empty grey
    // rectangle -- with an error banner above it. That is exactly
    // what this gate passed once, and what a reader would have seen.
    //
    // The test is the map's OWN state, which the island puts on the
    // container: `data-map-state="ready"` when MapLibre has loaded
    // the style and rendered, and `"failed"` when it has not.
    //
    // It is NOT a pixel test, and it cannot be: a WebGL canvas
    // without `preserveDrawingBuffer` reads as blank when drawn into
    // a 2D canvas, so a pixel test calls a WORKING map broken. (That
    // mistake was made here once and then removed.)
    const mapState = canvas?.getAttribute("data-map-state") ?? null;

    // The map's own error banner. If the map failed, the island says
    // so -- and a failed map is a failed gate, not a note.
    const errorBanner = document.querySelector(
      ".dm__map-error, .dm-map__error",
    );

    const overflow =
      document.documentElement.scrollWidth > window.innerWidth + 1;
    return {
      beats,
      eras,
      cats,
      hasCanvas: !!gl,
      mapState,
      mapError: errorBanner ? (errorBanner.textContent?.trim() ?? "") : null,
      overflow,
    };
  });

  const problems = [];
  if (facts.beats === 0) problems.push("the beat list is empty");
  if (facts.eras < 2) problems.push("the era scrubber is missing");
  if (!facts.hasCanvas) problems.push("the map canvas did not render");
  if (facts.mapError)
    problems.push(`the map reported an error: ${facts.mapError}`);
  // The map must say it is ready. Without this the gate passes on an
  // empty grey rectangle -- which is what it did once.
  if (facts.mapState !== "ready") {
    problems.push(
      `the map did not come up (the state is ${facts.mapState ?? "unset"}) -- the basemap did not draw`,
    );
  }
  if (facts.overflow) problems.push("the page overflows horizontally");

  const file = `${SHOT_DIR}/diffusion-${name}.png`;
  await page.screenshot({ path: file, fullPage: true });

  console.log(
    `  -- ${name} -- ${facts.beats} beats, ${facts.eras} eras, ${facts.cats} categories, ` +
      `the map ${facts.mapState === "ready" ? "ready" : `NOT READY (${facts.mapState ?? "unset"})`}` +
      (facts.overflow ? ", HORIZONTAL OVERFLOW" : "") +
      (problems.length ? ` -- ${problems.join("; ")}` : " -- OK"),
  );
  if (problems.length) failures++;
  console.log(`     the shot: ${file}`);
}

await browser.close();

if (failures > 0) {
  console.log(
    `THE DIFFUSION SCREENSHOT CHECK FAILED -- ${failures} problem(s)`,
  );
  process.exit(1);
}
console.log("THE DIFFUSION SCREENSHOT CHECK PASSED");
