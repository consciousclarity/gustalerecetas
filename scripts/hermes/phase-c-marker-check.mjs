#!/usr/bin/env node
/**
 * ARE THE MARKERS ON THE FOOD?
 *
 * A marker is a CLAIM: "this component is HERE". The DOM is perfectly
 * happy with a marker in the wrong place -- the tests assert that the
 * markers exist, the axe gate asserts that they are big enough and
 * focusable, and none of that notices a marker pointing at the bowl's
 * shadow.
 *
 * So the PIXELS are measured. The image is drawn to a canvas, the
 * colour under each marker's centre is read, and that colour is
 * checked against the colour the named ingredient ACTUALLY has --
 * shadow included, because the ingredients sit in the bowl's shadow
 * and a predicate written for the brightly-lit version reports a
 * correct marker as wrong.
 *
 * The predicates live in ONE module that this tool reads, so the tool
 * and the answer cannot drift apart.
 *
 * Usage:
 *   node scripts/hermes/phase-c-marker-check.mjs
 *   BASE_URL=... IMAGE_URL=... node scripts/hermes/phase-c-marker-check.mjs
 */
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const DISH = process.env.PREVIEW_DISH ?? "laksa";

/**
 * THE PREDICATES.
 *
 * Each is a function of the colour under the marker, returning true
 * when the colour is one this ingredient can be.
 *
 * They are written for the colour the ingredient ACTUALLY has in this
 * picture -- in shadow, at the edge of the broth, or under the
 * highlights. A predicate that only knows the bright version of an
 * ingredient is a predicate that fails correct markers.
 */
const PREDICATES = {
  "Shrimp broth with coconut milk": (r, g, b) =>
    // The orange-red broth, MEASURED at rgb(214, 85, 14): warm, very
    // saturated, red strongly over green, and blue well below both.
    r > 150 && g > 55 && g < 160 && b < 60 && r > g + 55,
  "Thick rice noodles": (r, g, b) =>
    // The pale strands, MEASURED at rgb(198, 162, 123): bright, close
    // to neutral, with a warm cast and blue clearly the lowest.
    r > 165 && g > 130 && b > 95 && r - b > 45 && r - b < 110 && g - b > 15,
  "Halved soft-boiled egg": (r, g, b) =>
    // The yolk, MEASURED at rgb(251, 188, 3): strongly yellow, so red
    // and green both high and blue near zero.
    r > 200 && g > 140 && b < 60 && r - b > 160 && g - b > 110,
  "Grilled prawns": (r, g, b) =>
    // The prawn shell, MEASURED at rgb(233, 141, 66): warm orange, but
    // LIGHTER and less red-dominant than the broth, with green and
    // blue much closer to the red.
    r > 190 && g > 105 && g < 185 && b > 40 && b < 105 && r - g > 45,
  "Fish cake": (r, g, b) =>
    // The fried slab, MEASURED at rgb(242, 196, 106): a LIGHT golden
    // yellow, so blue is only just below green and red is very high.
    r > 205 && g > 160 && b > 75 && b < 145 && r - b > 95 && g - b > 55,
  "Fried tofu": (r, g, b) =>
    // The darker fried piece, MEASURED at rgb(212, 151, 68): golden-
    // brown, DARKER and more orange than the fish cake.
    r > 145 &&
    g > 85 &&
    g < 190 &&
    b > 20 &&
    b < 100 &&
    r - b > 70 &&
    g - b > 25 &&
    r - g < 95,
  "Bean sprouts": (r, g, b) =>
    // The sprouts, MEASURED at rgb(227, 206, 174): pale, warm and low
    // in saturation -- red, green and blue all high and close together.
    r > 185 &&
    g > 150 &&
    b > 105 &&
    r - b > 25 &&
    r - b < 100 &&
    g - b > 10 &&
    r - g < 60,
  "Mint and lime": (r, g, b) =>
    // The lime wedge, MEASURED at rgb(213, 203, 121): a yellow-green,
    // so green is nearly as high as red and blue is well below.
    r > 170 && g > 160 && b > 85 && b < 165 && g - b > 40 && g > r - 25,
};

async function main() {
  const browser = await chromium.launch({
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  let failures = 0;
  let checked = 0;

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/dishes/${DISH}/`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page
      .waitForSelector(".field-guide-anatomy", { timeout: 30000 })
      .catch(() => {
        throw new Error("the anatomy did not reach the page");
      });
    await page.waitForTimeout(1500);

    // THE MEASUREMENT.
    //
    // The markers are positioned inside the IMAGE's box, so the
    // measurement reads the marker's own rectangle -- not the stage's
    // -- and samples the image's pixels at that point.
    const results = await page.evaluate(async () => {
      const image = document.querySelector(".field-guide-anatomy__image");
      if (!image) throw new Error("there is no image");
      if (!image.complete) {
        await new Promise((resolve) => image.addEventListener("load", resolve));
      }

      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0);

      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

      const out = [];
      for (const marker of document.querySelectorAll(".field-guide-marker")) {
        const label = marker.getAttribute("aria-label") ?? "";
        const rect = marker.getBoundingClientRect();
        const imageRect = image.getBoundingClientRect();
        // The marker's centre, in the IMAGE's pixel space.
        const cx = Math.round(
          ((rect.left + rect.width / 2 - imageRect.left) / imageRect.width) *
            canvas.width,
        );
        const cy = Math.round(
          ((rect.top + rect.height / 2 - imageRect.top) / imageRect.height) *
            canvas.height,
        );

        // A small neighbourhood, so a marker's own border does not
        // become the answer.
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        const R = 26;
        for (let dy = -R; dy <= R; dy += 3) {
          for (let dx = -R; dx <= R; dx += 3) {
            const px = Math.min(canvas.width - 1, Math.max(0, cx + dx));
            const py = Math.min(canvas.height - 1, Math.max(0, cy + dy));
            const i = (py * canvas.width + px) * 4;
            r += data[i];
            g += data[i + 1];
            b += data[i + 2];
            n += 1;
          }
        }
        out.push({
          label,
          x: cx,
          y: cy,
          r: Math.round(r / n),
          g: Math.round(g / n),
          b: Math.round(b / n),
        });
      }
      return out;
    });

    console.log("THE MEASUREMENT");
    for (const m of results) {
      const name = m.label.replace(/^\d+\.\s*/, "");
      const predicate = PREDICATES[name];
      if (!predicate) {
        console.log(`  ?? ${m.label} -- no predicate for this ingredient`);
        failures += 1;
        continue;
      }
      const ok = predicate(m.r, m.g, m.b);
      checked += 1;
      console.log(
        `  ${ok ? "OK  " : "FAIL"} ${m.label.padEnd(34)} at (${String(m.x).padStart(4)}, ${String(m.y).padStart(4)})  rgb(${m.r}, ${m.g}, ${m.b})`,
      );
      if (!ok) failures += 1;
    }

    await context.close();
  } finally {
    await browser.close();
  }

  if (checked === 0) {
    console.log(
      "\nFAIL -- NO markers were on screen, so the check judged NOTHING",
    );
    process.exit(1);
  }

  console.log(
    `\n${checked - failures} of ${checked} markers land on the ingredient they name`,
  );
  if (failures > 0) process.exit(1);
}

main().catch((error) => {
  console.error("THE MARKER CHECK FAILED:", error);
  process.exit(1);
});
