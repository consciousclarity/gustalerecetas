#!/usr/bin/env node
import { readFileSync } from "node:fs";
/**
 * ARE THE ADMIN PINS CIRCLES?
 *
 * The editor's marker pins are dots on a picture. They were rendering
 * as VERTICAL OVALS -- 28px wide and 44px tall -- because the
 * editor's own button rule carries `min-height: 44px` (the WCAG 2.2
 * touch-target floor), and `min-height` BEATS the inline `height`.
 *
 * So the pin was a squashed ellipse, and the number inside it did not
 * sit in the middle of a circle.
 *
 * This measures the rendered boxes and FAILS if any pin is not
 * square. A pin that is 1px off is a pin that is off.
 *
 * Usage:
 *   node scripts/hermes/phase-d-pin-shape.mjs <admin-url> <cookie-file>
 */
import { chromium } from "playwright";

const url = process.argv[2];
const cookieFile = process.argv[3];

if (!url || !cookieFile) {
  console.error("usage: phase-d-pin-shape.mjs <admin-url> <cookie-file>");
  process.exit(2);
}

/** The curl cookie file, including the HttpOnly lines. */
function readCookies(file) {
  return readFileSync(file, "utf8")
    .split("\n")
    .map((line) => line.replace(/^#HttpOnly_/, ""))
    .filter(
      (line) => line && !line.startsWith("#") && line.split("\t").length >= 7,
    )
    .map((line) => {
      const p = line.split("\t");
      return {
        name: p[5],
        value: p[6],
        domain: p[0],
        path: p[2],
      };
    });
}

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const context = await browser.newContext({
  viewport: { width: 1280, height: 1000 },
});
await context.addCookies(readCookies(cookieFile));

const page = await context.newPage();
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2500);

const result = await page.evaluate(() => {
  const pins = Array.from(
    document.querySelectorAll(
      ".admin-illustration-editor button[aria-label^='Marker ']",
    ),
  );
  return {
    count: pins.length,
    boxes: pins.map((pin) => {
      const rect = pin.getBoundingClientRect();
      const cs = getComputedStyle(pin);
      return {
        label: pin.getAttribute("aria-label"),
        width: Math.round(rect.width * 100) / 100,
        height: Math.round(rect.height * 100) / 100,
        radius: cs.borderRadius,
        aspectRatio: cs.aspectRatio,
      };
    }),
  };
});

await browser.close();

console.log(`pins found: ${result.count}`);
for (const box of result.boxes) {
  console.log(
    `  ${box.width} x ${box.height}  radius ${box.radius}  aspect ${box.aspectRatio}  ${box.label}`,
  );
}

if (result.count === 0) {
  console.error(
    "FAIL: no pins were rendered. The editor did not load, so this gate proved nothing.",
  );
  process.exit(1);
}

const bad = result.boxes.filter((b) => Math.abs(b.width - b.height) > 0.5);
if (bad.length > 0) {
  console.error(
    `FAIL: ${bad.length} pin(s) are not square. A pin must be a circle.`,
  );
  process.exit(1);
}

console.log("PASS: every admin pin is a circle.");
