#!/usr/bin/env node
/**
 * THE BEFORE/AFTER SCREENSHOTS FOR THE RAIL.
 *
 * The pair is taken from the SAME live page and the SAME server, with
 * the only difference being the curtain: the "before" shot has the
 * curtain's stylesheet removed. That makes the pair a real
 * before/after rather than two captures taken under different
 * conditions.
 *
 * The Astro dev toolbar is REMOVED FROM THE DOM -- not hidden with
 * CSS -- so it cannot cast a shadow into the capture. It is re-mounted
 * by Astro's dev client after hydration, so it is removed again
 * immediately before each capture.
 *
 * The rail is scrolled into view before every capture: it sits below
 * the fold on a dish page, and a shot of the top of the page would
 * show no rail at all and prove nothing.
 */
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4321";
const PATH = process.env.RAIL_PATH ?? "/dishes/chongqing-hot-pot/";
const OUT = process.env.SHOT_DIR ?? "/tmp/rail-shots";

const STRIP_TOOLBAR = () => {
  for (const el of document.querySelectorAll(
    "astro-dev-toolbar, astro-dev-overlay",
  )) {
    el.remove();
  }
};

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
});

let failures = 0;

for (const width of [390, 320]) {
  for (const [name, css] of [
    [
      "before",
      `.dsn::after { display: none !important; }`,
    ],
    ["after", ""],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width, height: 900 },
      deviceScaleFactor: 2,
    });
    const page = await ctx.newPage();
    await page.goto(`${BASE}${PATH}`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".dsn__list", { timeout: 30_000 });
    await page.waitForTimeout(2000);
    if (css) {
      await page.addStyleTag({ content: css });
      await page.waitForTimeout(400);
    }
    await page.evaluate(STRIP_TOOLBAR);
    await page.evaluate(() => {
      document
        .querySelector(".dsn__list")
        ?.scrollIntoView({ block: "center", behavior: "instant" });
    });
    await page.waitForTimeout(600);
    // The toolbar is re-mounted after hydration; remove it again.
    await page.evaluate(STRIP_TOOLBAR);
    await page.waitForTimeout(200);

    const lb = await page.locator(".dsn__list").boundingBox();
    const listRight = await page.evaluate(
      () =>
        Math.round(
          document.querySelector(".dsn__list").getBoundingClientRect().right,
        ),
    );

    // The edge crop, ending at the strip's clip edge.
    const x = Math.max(0, listRight - 150);
    await page.screenshot({
      path: `${OUT}/rail-${name}-${width}.png`,
      clip: {
        x,
        y: Math.max(0, lb.y - 6),
        width: listRight - x,
        height: lb.height + 12,
      },
    });
    // The whole rail row, for context.
    await page.screenshot({
      path: `${OUT}/rail-${name}-${width}-full.png`,
      clip: {
        x: 0,
        y: Math.max(0, lb.y - 6),
        width,
        height: lb.height + 12,
      },
    });
    console.log(`  ${OUT}/rail-${name}-${width}.png (clip edge at ${listRight})`);

    await ctx.close();
  }
}

// The END of the strip, where the cue goes away.
for (const width of [390, 320]) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}${PATH}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".dsn__list", { timeout: 30_000 });
  await page.waitForTimeout(2000);
  await page.evaluate(() => {
    const list = document.querySelector(".dsn__list");
    if (list) list.scrollLeft = list.scrollWidth;
  });
  await page.waitForTimeout(800);
  await page.evaluate(STRIP_TOOLBAR);
  await page.evaluate(() => {
    document
      .querySelector(".dsn__list")
      ?.scrollIntoView({ block: "center", behavior: "instant" });
  });
  await page.waitForTimeout(600);
  await page.evaluate(STRIP_TOOLBAR);
  await page.waitForTimeout(200);

  const lb = await page.locator(".dsn__list").boundingBox();
  const listRight = await page.evaluate(
    () =>
      Math.round(
        document.querySelector(".dsn__list").getBoundingClientRect().right,
      ),
  );
  const x = Math.max(0, listRight - 150);
  await page.screenshot({
    path: `${OUT}/rail-end-${width}.png`,
    clip: {
      x,
      y: Math.max(0, lb.y - 6),
      width: listRight - x,
      height: lb.height + 12,
    },
  });
  console.log(`  ${OUT}/rail-end-${width}.png`);
  await ctx.close();
}

await browser.close();
console.log("");
console.log(`rail shots: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
