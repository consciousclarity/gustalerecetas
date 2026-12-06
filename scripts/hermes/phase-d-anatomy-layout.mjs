#!/usr/bin/env node
/**
 * WHERE DOES THE ANATOMY LEGEND SIT?
 *
 * The claim under test: on a desktop anatomy grid whose image is 1:1,
 * the numbered legend drops to the BOTTOM of its column instead of
 * staying at the top.
 *
 * `align-items: start` on the grid is the obvious suspect -- but a
 * property can be present and the symptom still happen, because the
 * legend may not be the thing that is mis-aligned. The grid has THREE
 * children (stage, legend, detail) and TWO columns, so the detail
 * panel wraps to row 2 and the legend sits in row 1 column 2.
 *
 * So this measures the ACTUAL boxes:
 *
 *   - the stage's top, bottom and height
 *   - the legend's top, bottom and height
 *   - whether the legend's TOP is level with the stage's TOP
 *   - the legend's WIDTH against the width its content needs
 *
 * and prints a verdict. A measurement that cannot fail proves
 * nothing, so the script exits non-zero when the legend is not aligned
 * to the top.
 *
 * Usage:
 *   node scripts/hermes/phase-d-anatomy-layout.mjs <url> [--width 1280]
 */
import { chromium } from "playwright";

const url = process.argv[2];
const widthArg = process.argv.indexOf("--width");
const width = widthArg > 0 ? Number(process.argv[widthArg + 1]) : 1280;

if (!url) {
  console.error("usage: phase-d-anatomy-layout.mjs <url> [--width 1280]");
  process.exit(2);
}

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width, height: 1000 } });

// The dev toolbar must never be in a measurement.
await page
  .addStyleTag({
    content:
      "astro-dev-toolbar, astro-dev-overlay { display: none !important; }",
  })
  .catch(() => {});

await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);

const result = await page.evaluate(() => {
  const grid = document.querySelector(".field-guide-anatomy");
  const stage = document.querySelector(".field-guide-anatomy__stage");
  const legend = document.querySelector(".field-guide-anatomy__legend");
  const detail = document.querySelector(".field-guide-anatomy__detail");
  const image = document.querySelector(".field-guide-anatomy__image");

  if (!grid || !stage || !legend) {
    return { ok: false, why: "the anatomy did not render" };
  }

  const g = grid.getBoundingClientRect();
  const s = stage.getBoundingClientRect();
  const l = legend.getBoundingClientRect();
  const d = detail ? detail.getBoundingClientRect() : null;
  const im = image ? image.getBoundingClientRect() : null;

  const cs = getComputedStyle(grid);

  // The legend's content width: how wide the rows actually want to be.
  const items = Array.from(legend.querySelectorAll("li"));
  const longest = items.reduce((max, li) => {
    const button = li.querySelector("button");
    const w = button ? button.scrollWidth : 0;
    return Math.max(max, w);
  }, 0);

  return {
    ok: true,
    grid: {
      columns: cs.gridTemplateColumns,
      alignItems: cs.alignItems,
      width: Math.round(g.width),
    },
    stage: {
      top: Math.round(s.top),
      bottom: Math.round(s.bottom),
      height: Math.round(s.height),
      width: Math.round(s.width),
    },
    legend: {
      top: Math.round(l.top),
      bottom: Math.round(l.bottom),
      height: Math.round(l.height),
      width: Math.round(l.width),
      columns: getComputedStyle(legend).gridTemplateColumns,
      items: items.length,
      longestItem: Math.round(longest),
    },
    image: im
      ? {
          width: Math.round(im.width),
          height: Math.round(im.height),
          ratio: (im.width / im.height).toFixed(3),
        }
      : null,
    detail: d ? { top: Math.round(d.top), width: Math.round(d.width) } : null,
  };
});

await browser.close();

if (!result.ok) {
  console.error(`FAIL: ${result.why}`);
  process.exit(1);
}

const { grid, stage, legend, image, detail } = result;
const topDelta = legend.top - stage.top;

console.log(JSON.stringify(result, null, 2));
console.log("");
console.log(`grid columns      : ${grid.columns}`);
console.log(`grid align-items  : ${grid.alignItems}`);
console.log(
  `image ratio       : ${image ? image.ratio : "?"} (${image ? `${image.width}x${image.height}` : "?"})`,
);
console.log(`stage box         : top ${stage.top} height ${stage.height}`);
console.log(
  `legend box        : top ${legend.top} height ${legend.height} width ${legend.width}`,
);
console.log(`legend columns    : ${legend.columns} over ${legend.items} items`);
console.log(`legend vs stage   : top delta ${topDelta}px`);
console.log("");

// THE VERDICT: the legend's top must be level with the stage's top.
if (Math.abs(topDelta) > 2) {
  console.error(
    `FAIL: the legend starts ${topDelta}px from the top of the drawing.`,
  );
  process.exit(1);
}
console.log("PASS: the legend is aligned to the top of the drawing.");
