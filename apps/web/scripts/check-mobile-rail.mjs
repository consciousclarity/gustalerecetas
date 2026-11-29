#!/usr/bin/env node
/**
 * Check the mobile section rail: does it scroll, does it stay sticky,
 * and can a keyboard reach the links that are off-screen?
 *
 * The rail is the way into the dish's story on a phone, so "it is
 * there" is not enough -- it has to be reachable.
 */

import { existsSync } from "node:fs";
import { chromium } from "playwright";

const CHROME =
  process.env.CHROME_PATH ??
  "/home/alex/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome";
const NSS_DIR = "/tmp/nsslibs/usr/lib/x86_64-linux-gnu";
if (existsSync(NSS_DIR)) {
  process.env.LD_LIBRARY_PATH = `${NSS_DIR}:${process.env.LD_LIBRARY_PATH ?? ""}`;
}

const browser = await chromium.launch(
  existsSync(CHROME) ? { executablePath: CHROME } : {},
);

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4599";
const slugs = (process.argv[3] ?? "moussaka-greek").split(",");

const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
});
const page = await context.newPage();

for (const slug of slugs) {
  await page.goto(`${baseUrl}/dishes/${slug}/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);

  const rail = await page.evaluate(() => {
    const nav = document.querySelector("nav.dsn");
    const list = nav?.querySelector(".dsn__list");
    if (!nav || !list) return { present: false };
    const navR = nav.getBoundingClientRect();
    const listR = list.getBoundingClientRect();
    const links = Array.from(list.querySelectorAll("a")).map((a) => {
      const r = a.getBoundingClientRect();
      return {
        text: a.textContent.trim(),
        width: Math.round(r.width),
        height: Math.round(r.height),
        // Is the link's box at least the WCAG 2.2 minimum?
        meetsTargetMin: r.width >= 24 && r.height >= 24,
      };
    });
    return {
      present: true,
      navHeight: Math.round(navR.height),
      scrollWidth: list.scrollWidth,
      clientWidth: list.clientWidth,
      scrollable: list.scrollWidth > list.clientWidth,
      overflowX: getComputedStyle(list).overflowX,
      position: getComputedStyle(nav).position,
      top: getComputedStyle(nav).top,
      links,
    };
  });

  console.log(`\n=== ${slug} @ 390px ===`);
  if (!rail.present) {
    console.log("  NO RAIL FOUND");
    continue;
  }
  console.log(
    `  rail: position=${rail.position} top=${rail.top} height=${rail.navHeight}px`,
  );
  console.log(
    `  scroll: content=${rail.scrollWidth}px viewport=${rail.clientWidth}px overflowX=${rail.overflowX} scrollable=${rail.scrollable}`,
  );
  const tooSmall = rail.links.filter((l) => !l.meetsTargetMin);
  console.log(
    `  links: ${rail.links.length}, below 24px target: ${tooSmall.length}`,
  );
  if (tooSmall.length) {
    for (const l of tooSmall)
      console.log(`    TOO SMALL: ${l.text} ${l.width}x${l.height}`);
  }

  // Is it STICKY? Scroll down and check the rail is still on screen.
  await page.evaluate(() => window.scrollTo(0, 2000));
  await page.waitForTimeout(300);
  const sticky = await page.evaluate(() => {
    const nav = document.querySelector("nav.dsn");
    if (!nav) return null;
    const r = nav.getBoundingClientRect();
    return { top: Math.round(r.top), visible: r.top >= 0 && r.top < 200 };
  });
  console.log(
    `  after scrolling 2000px: rail top=${sticky?.top} onScreen=${sticky?.visible}`,
  );

  // Can the KEYBOARD reach the last link? Tab to it and check it scrolls
  // into view.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  const focusResult = await page.evaluate(async () => {
    const links = Array.from(document.querySelectorAll("nav.dsn a"));
    const last = links[links.length - 1];
    if (!last) return { ok: false };
    last.focus();
    await new Promise((r) => setTimeout(r, 200));
    const r = last.getBoundingClientRect();
    return {
      ok: true,
      text: last.textContent.trim(),
      inViewport: r.left >= 0 && r.right <= window.innerWidth,
      left: Math.round(r.left),
      right: Math.round(r.right),
      viewportWidth: window.innerWidth,
    };
  });
  console.log(
    `  keyboard focus on last link "${focusResult.text}": inViewport=${focusResult.inViewport} (left=${focusResult.left} right=${focusResult.right} vw=${focusResult.viewportWidth})`,
  );
}

await browser.close();
