import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const OUT = "/home/alex/.hermes/cache/scratch/phase-a-shots";

await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
});

/**
 * The anatomy lives below the fold, so the shot scrolls to it rather
 * than showing the top of the page. What has to be visible is the
 * DRAWING with its markers and the LEGEND beside it -- that is what
 * the screenshot is for.
 */
const SHOTS = [
  {
    path: "/dishes/chongqing-hot-pot/",
    width: 1280,
    height: 1000,
    name: "chongqing-1280",
    anchor: ".field-guide-anatomy, .field-guide-baseline",
  },
  {
    path: "/dishes/chongqing-hot-pot/",
    width: 390,
    height: 900,
    name: "chongqing-390",
    anchor: ".field-guide-anatomy__stage, .field-guide-baseline",
  },
  {
    path: "/dishes/chongqing-hot-pot/",
    width: 390,
    height: 900,
    name: "chongqing-390-legend",
    anchor: ".field-guide-anatomy__legend",
  },
  {
    path: "/dishes/laksa/",
    width: 1280,
    height: 900,
    name: "laksa-1280-baseline",
    anchor: ".field-guide-anatomy, .field-guide-baseline",
  },
  {
    path: "/dishes/laksa/",
    width: 390,
    height: 900,
    name: "laksa-390-baseline",
    anchor: ".field-guide-anatomy, .field-guide-baseline",
  },
  // THE PREVIEW FIXTURE -- the anatomy explorer on a SECOND drawing.
  {
    path: "/preview/field-guide/bibimbap/",
    width: 1280,
    height: 1000,
    name: "bibimbap-fixture-1280",
    anchor: ".field-guide-anatomy",
  },
];

for (const shot of SHOTS) {
  const context = await browser.newContext({
    viewport: { width: shot.width, height: shot.height },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}${shot.path}`, {
    waitUntil: "domcontentloaded",
    timeout: 90_000,
  });
  await page.waitForSelector(shot.anchor, { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(2500);

  const found = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    el.scrollIntoView({ block: "center" });
    return true;
  }, shot.anchor);
  await page.waitForTimeout(700);

  await page.screenshot({
    path: `${OUT}/${shot.name}.png`,
    fullPage: false,
  });
  console.log(
    `  wrote ${OUT}/${shot.name}.png (the anchor was found: ${found})`,
  );
  await context.close();
  await new Promise((r) => setTimeout(r, 1500));
}

await browser.close();
console.log("  the screenshots are written");
