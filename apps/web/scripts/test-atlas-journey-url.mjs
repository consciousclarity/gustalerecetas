#!/usr/bin/env node

/**
 * Browser regression test: opening `/atlas/?journey=laksa` 20 times in a row
 * must ALWAYS hydrate the Laksa Dish Journey card, ribbon `<select>`, and keep
 * `?journey=laksa` intact in the address bar (no mount-order race condition).
 *
 * Usage:
 *   node apps/web/scripts/test-atlas-journey-url.mjs [distDir]
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";

const RUNS = 20;
const distDir = resolve(process.argv[2] ?? "apps/web/dist");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  let filePath = join(distDir, urlPath);
  if (existsSync(filePath) && statSync(filePath).isDirectory()) {
    filePath = join(filePath, "index.html");
  } else if (!existsSync(filePath) && existsSync(`${filePath}.html`)) {
    filePath = `${filePath}.html`;
  }
  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const ext = extname(filePath);
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
  });
  res.end(readFileSync(filePath));
});

await new Promise((resolveListen) =>
  server.listen(0, "127.0.0.1", resolveListen),
);
const addr = server.address();
const port = typeof addr === "object" && addr ? addr.port : 0;
const baseUrl = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ headless: true });

try {
  for (let i = 1; i <= RUNS; i += 1) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(`${baseUrl}/atlas/?journey=laksa`, {
      waitUntil: "networkidle",
    });

    await page.waitForSelector("[data-atlas-journey-strip]", {
      timeout: 5000,
    });

    const state = await page.evaluate(() => {
      const strip = document.querySelector("[data-atlas-journey-strip]");
      const select = document.querySelector(
        'select[aria-label="Focus a dish journey"]',
      );
      return {
        search: window.location.search,
        selectValue: select?.value ?? "",
        stripText: strip?.textContent ?? "",
      };
    });

    assert.match(
      state.search,
      /journey=laksa/,
      `run ${i}/${RUNS}: URL lost ?journey=laksa (got "${state.search}")`,
    );
    assert.equal(
      state.selectValue,
      "laksa",
      `run ${i}/${RUNS}: ribbon select value was "${state.selectValue}"`,
    );
    assert.match(
      state.stripText,
      /Laksa/,
      `run ${i}/${RUNS}: journey card did not render Laksa`,
    );

    await context.close();
  }
  console.log(
    `test-atlas-journey-url: ${RUNS}/${RUNS} loads preserved ?journey=laksa, ribbon select, and journey card.`,
  );
} finally {
  await browser.close();
  server.close();
}
