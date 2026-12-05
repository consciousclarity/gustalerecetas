#!/usr/bin/env node
/**
 * MEASURE THE FIXTURE'S MARKERS AGAINST THE ACTUAL PHOTOGRAPH.
 *
 * WHY THIS EXISTS
 * ---------------
 * The bibimbap preview fixture's markers are stored as percentages of
 * the image's box. A percentage is a CLAIM about where a thing is on
 * the picture, and a claim that is never checked is a claim that
 * rots.
 *
 * It rotted twice. Marker 5 ("Mushrooms") was at 79.0/35.0, which is
 * the bowl's dark inner rim -- RGB (20, 13, 7), luminance 14, the
 * darkest thing in the frame. The reader was told "mushrooms" and
 * shown a patch of shadow. Marker 2 ("Spinach") was at 30.0/13.0, on
 * the toasted edge of the greens: 62% warm brown, 38% green.
 *
 * So this samples the PHOTOGRAPH. For each marker it reads the real
 * pixels at the marker's position, classifies them, and prints what
 * each marker is actually pointing at.
 *
 * HOW THE PIXELS ARE READ
 * -----------------------
 * The image is a JPEG, and this repo's web app has no image decoder --
 * `sharp` belongs to `apps/api`, and adding a decoder to the web app
 * to check eight numbers would be the wrong trade.
 *
 * So the browser does it. The photograph is loaded into a canvas, and
 * `getImageData` reads the pixels back. Playwright is already a root
 * devDependency (the axe gate uses it), so this adds NO dependency at
 * all: it is the same browser the readers' screenshots come from,
 * decoding the same file.
 *
 * THE PREDICATES ARE SHARED WITH THE TEST
 * ---------------------------------------
 * `apps/web/src/lib/fieldGuideFixtureMarkers.ts` holds the colour
 * rules, the threshold, the photograph's size and checksum, and the
 * marker table. This tool imports them, and
 * `apps/web/src/lib/fieldGuideFixtureMarkers.test.ts` imports the same
 * file. So the tool and the test cannot disagree about what "on the
 * mushroom" means -- and a tool that imported the test's ANSWER would
 * prove nothing.
 *
 * WHAT IT PROVES, AND WHAT IT DOES NOT
 * ------------------------------------
 * It proves that each marker sits on a region of the photograph whose
 * colour matches the ingredient the marker names -- not the shadow, not
 * the tablecloth, not a different ingredient.
 *
 * It does NOT prove that the caption is a good description of that
 * ingredient. Only a person looking at the picture can say that. This
 * is the mechanical half of the check; the review is the other half.
 *
 * Usage:
 *   node scripts/hermes/measure-fixture-markers.mjs
 *   node scripts/hermes/measure-fixture-markers.mjs --json
 *
 * Exit codes:
 *   0  every marker is on the colour its label names
 *   1  at least one marker is not
 */

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const IMAGE = join(
  REPO,
  "apps/web/public/preview/field-guide/bibimbap-preview/anatomy.jpg",
);

/* The shared rules. This file is TypeScript, and it is imported with
 * Node's type-stripping, which the repo's own test runner already
 * uses (`node --test --experimental-strip-types`). */
const { INGREDIENT_RULES, MIN_MATCH_FRACTION, SAMPLE_RADIUS, SAMPLE_STEP } =
  await import(join(REPO, "apps/web/src/lib/fieldGuideFixtureMarkers.ts"));

/** Read the fixture's markers out of the source, so the measurement
 * always sees the real numbers and not a copy that can go stale. */
async function readFixtureMarkers() {
  const source = await readFile(
    join(REPO, "apps/web/src/data/fieldGuideFixtures.ts"),
    "utf8",
  );
  const block = source.split("export const BIBIMBAP_PREVIEW")[1] ?? "";
  const out = [];
  const re =
    /number:\s*(\d+),\s*\n\s*label:\s*"([^"]+)",[\s\S]*?xPct:\s*([\d.]+),\s*\n\s*yPct:\s*([\d.]+),/g;
  let m = re.exec(block);
  while (m !== null) {
    out.push({
      number: Number(m[1]),
      label: m[2],
      xPct: Number(m[3]),
      yPct: Number(m[4]),
    });
    m = re.exec(block);
  }
  return out;
}

async function main() {
  const asJson = process.argv.includes("--json");
  const markers = await readFixtureMarkers();
  if (markers.length !== 8) {
    console.error(
      `could not read the 8 markers out of the fixture (read ${markers.length})`,
    );
    process.exit(1);
  }

  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox"],
  });
  const page = await browser.newPage();
  const dataUrl =
    "data:image/jpeg;base64," + (await readFile(IMAGE)).toString("base64");

  const measured = await page.evaluate(
    async ({ dataUrl, markers, radius, step }) => {
      const img = new Image();
      img.src = dataUrl;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const W = canvas.width;
      const H = canvas.height;

      const px = (x, y) => {
        const i = (y * W + x) * 4;
        return [data[i], data[i + 1], data[i + 2]];
      };
      const hls = (r, g, b) => {
        const rf = r / 255,
          gf = g / 255,
          bf = b / 255;
        const max = Math.max(rf, gf, bf),
          min = Math.min(rf, gf, bf);
        const l = (max + min) / 2;
        let h = 0;
        const d = max - min;
        if (d !== 0) {
          if (max === rf) h = ((gf - bf) / d) % 6;
          else if (max === gf) h = (bf - rf) / d + 2;
          else h = (rf - gf) / d + 4;
          h *= 60;
          if (h < 0) h += 360;
        }
        const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
        return [h, l, s];
      };

      return {
        size: [W, H],
        markers: markers.map((mk) => {
          const cx = Math.round((mk.xPct / 100) * W);
          const cy = Math.round((mk.yPct / 100) * H);
          const samples = [];
          for (let dx = -radius; dx <= radius; dx += step) {
            for (let dy = -radius; dy <= radius; dy += step) {
              const x = Math.min(Math.max(cx + dx, 0), W - 1);
              const y = Math.min(Math.max(cy + dy, 0), H - 1);
              samples.push(hls(...px(x, y)));
            }
          }
          const center = hls(...px(cx, cy));
          return {
            ...mk,
            cx,
            cy,
            centerH: Math.round(center[0]),
            centerL: Number(center[1].toFixed(3)),
            centerS: Number(center[2].toFixed(3)),
            samples,
          };
        }),
      };
    },
    { dataUrl, markers, radius: SAMPLE_RADIUS, step: SAMPLE_STEP },
  );

  await browser.close();

  const results = measured.markers.map((mk) => {
    const rule = INGREDIENT_RULES[mk.label];
    if (!rule) {
      throw new Error(
        `there is no colour predicate for "${mk.label}", so marker ` +
          `${mk.number} cannot be checked. Add one to ` +
          `apps/web/src/lib/fieldGuideFixtureMarkers.ts`,
      );
    }
    const hits = mk.samples.filter((s) => rule.test(s[0], s[1], s[2])).length;
    const fraction = hits / mk.samples.length;
    return {
      ...mk,
      description: rule.describe,
      fraction: Number(fraction.toFixed(4)),
      ok: fraction >= MIN_MATCH_FRACTION,
    };
  });

  if (asJson) {
    console.log(
      JSON.stringify(
        {
          size: measured.size,
          threshold: MIN_MATCH_FRACTION,
          markers: results,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(`the photograph: ${measured.size[0]}x${measured.size[1]}`);
    console.log(
      `the sampled radius: ${SAMPLE_RADIUS}px, every ${SAMPLE_STEP}px` +
        `; the threshold: ${(MIN_MATCH_FRACTION * 100).toFixed(0)}%\n`,
    );
    for (const r of results) {
      console.log(
        `  ${r.ok ? "ok  " : "FAIL"} ${r.number} ${r.label.padEnd(20)} ` +
          `${String(r.xPct).padStart(5)}/${String(r.yPct).padEnd(5)} ` +
          `-> ${(r.fraction * 100).toFixed(1).padStart(5)}% matches ` +
          `(${r.description})`,
      );
      console.log(`       centre h=${r.centerH} l=${r.centerL} s=${r.centerS}`);
    }
  }

  const failed = results.filter((r) => !r.ok);
  console.log("");
  if (failed.length > 0) {
    console.log(
      `  ${failed.length} marker(s) are not on the ingredient they name: ` +
        failed.map((f) => `${f.number} ${f.label}`).join(", "),
    );
    process.exit(1);
  }
  console.log("  EVERY MARKER IS ON THE INGREDIENT IT NAMES");
}

await main();
