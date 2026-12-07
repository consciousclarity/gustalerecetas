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
 * shot asserts that the map canvas actually rendered, that the beat
 * list has rows in it, and that the era scrubber is there -- and
 * fails loudly when it is not.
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
  await page.waitForTimeout(2500);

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

    // THE MAP MUST HAVE DRAWN SOMETHING.
    //
    // "The canvas exists" is not "the map works". MapLibre creates
    // the canvas before it has drawn a single tile, and when its
    // Web Worker 404s the canvas is still there -- an empty grey
    // rectangle -- with an error banner above it. That is exactly
    // what this gate passed once, and what a reader would have seen.
    //
    // So the canvas's own pixels are read: a canvas that has drawn
    // the basemap has many distinct colours, and one that has drawn
    // nothing has one (or none). The count of distinct sampled
    // colours is the test.
    let distinctColours = 0;
    if (gl) {
      try {
        const scratch = document.createElement("canvas");
        scratch.width = 60;
        scratch.height = 40;
        const ctx = scratch.getContext("2d");
        if (ctx) {
          ctx.drawImage(gl, 0, 0, scratch.width, scratch.height);
          const data = ctx.getImageData(
            0,
            0,
            scratch.width,
            scratch.height,
          ).data;
          const seen = new Set();
          for (let i = 0; i < data.length; i += 4) {
            seen.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
          }
          distinctColours = seen.size;
        }
      } catch {
        // A tainted canvas (cross-origin tiles) cannot be read. The
        // basemap is a remote style, so this CAN happen -- and then
        // the colour test cannot run, so it must not be counted as a
        // pass. The error banner check below is the backstop.
        distinctColours = -1;
      }
    }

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
      painted,
      distinctColours,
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
  // A canvas that has drawn the basemap has plenty of colours. One
  // that has drawn nothing has one. The -1 is the tainted-canvas
  // case, which the error-banner check covers.
  if (facts.distinctColours >= 0 && facts.distinctColours < 3) {
    problems.push(
      `the map canvas is blank (only ${facts.distinctColours} distinct colours) -- the basemap did not draw`,
    );
  }
  if (facts.overflow) problems.push("the page overflows horizontally");

  const file = `${SHOT_DIR}/diffusion-${name}.png`;
  await page.screenshot({ path: file, fullPage: true });

  console.log(
    `  -- ${name} -- ${facts.beats} beats, ${facts.eras} eras, ${facts.cats} categories, ` +
      `the canvas ${facts.hasCanvas ? (facts.painted ? "painted" : "present but unpainted") : "MISSING"}` +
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
