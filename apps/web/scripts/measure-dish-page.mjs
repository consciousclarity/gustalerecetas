#!/usr/bin/env node

/**
 * Measure the dish page's first screen.
 *
 * Reports where the H1, the native name, the section nav, the facts table
 * and each section's heading sit relative to the fold, at 390px and
 * 1440px. This is the evidence behind the layout problems: a number
 * beats an impression.
 *
 * Usage:
 *   node scripts/measure-dish-page.mjs <baseUrl> [slug,...]
 */

import { existsSync } from "node:fs";
import { chromium } from "playwright";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4599";
const slugs = (process.argv[3] ?? "moussaka-greek,nasi-goreng,baklava")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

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

const PROBES = [
  ["h1", "h1"],
  [".dish-first__native", "native name"],
  [".dish-first__desc", "intro"],
  [".dish-first__ingredients", "key ingredients"],
  [".dish-first__origin", "origin line"],
  [".dish-first__evidence", "Pool A notice"],
  [".dish-cover", "cover"],
  [".dish-facts", "facts table"],
  ["nav.dsn", "section nav"],
  ["[aria-labelledby='where-heading']", "Where it belongs"],
  ["#history-heading", "History"],
  ["#connections-heading", "Connections"],
  ["#variants-heading", "Variants"],
  ["#ingredients-heading", "Ingredients"],
  ["#recipes-heading", "Recipes"],
  ["#sources-heading", "Sources"],
];

for (const width of [390, 1440]) {
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();

  for (const slug of slugs) {
    // A slug may be a bare dish slug ("moussaka-greek") or a path from
    // the site root ("es/dishes/moussaka-greek"), so the locale page
    // can be measured with the same script as the default one.
    const url = slug.includes("/")
      ? `${baseUrl}/${slug}/`
      : `${baseUrl}/dishes/${slug}/`;
    await page.goto(url, {
      waitUntil: "networkidle",
      timeout: 60_000,
    });
    await page.waitForTimeout(800);

    const data = await page.evaluate((probes) => {
      const out = [];
      for (const [sel, label] of probes) {
        const el = document.querySelector(sel);
        if (!el) {
          out.push({ label, present: false });
          continue;
        }
        const r = el.getBoundingClientRect();
        const top = r.top + window.scrollY;
        out.push({
          label,
          present: true,
          top: Math.round(top),
          height: Math.round(r.height),
          fold390: top < 844 ? "in-fold" : "below",
          fold844: top < 844 ? "in-fold" : "below",
        });
      }
      return {
        probes: out,
        docHeight: document.documentElement.scrollHeight,
        h1: (() => {
          const el = document.querySelector("h1");
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return {
            top: Math.round(r.top + window.scrollY),
            height: Math.round(r.height),
          };
        })(),
        navLinks: Array.from(document.querySelectorAll(".dsn__link")).map((a) =>
          a.textContent.trim(),
        ),
        navWrapped: (() => {
          const list = document.querySelector(".dsn__list");
          if (!list) return null;
          const items = Array.from(list.children).map((li) =>
            Math.round(li.getBoundingClientRect().top),
          );
          return new Set(items).size > 1;
        })(),
        sections: Array.from(
          document.querySelectorAll(
            ".dish-content__section, section.dish-where",
          ),
        ).map((s) => {
          const h = s.querySelector("h2");
          return h ? h.textContent.trim() : "(no h2)";
        }),
      };
    }, PROBES);

    console.log(`\n=== ${slug} @ ${width}px ===`);
    console.log(`  document height: ${data.docHeight}px`);
    if (data.h1) {
      console.log(
        `  H1 top: ${data.h1.top}px (${data.h1.height}px tall) -> ${
          data.h1.top < 844 ? "in first screen" : "BELOW the fold"
        }`,
      );
    }
    console.log(`  nav links: ${data.navLinks.join(" | ")}`);
    console.log(
      `  nav wraps to ${data.navWrapped ? "multiple rows" : "one row"}`,
    );
    console.log(`  sections in DOM order: ${data.sections.join(" > ")}`);
    for (const p of data.probes) {
      if (!p.present) {
        console.log(`  ${p.label.padEnd(18)} ABSENT`);
      } else {
        console.log(
          `  ${p.label.padEnd(18)} top=${String(p.top).padStart(6)}px h=${String(p.height).padStart(5)}  ${p.fold844}`,
        );
      }
    }
  }

  await context.close();
}

await browser.close();
