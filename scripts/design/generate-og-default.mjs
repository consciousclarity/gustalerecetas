#!/usr/bin/env node
/**
 * Generate the default 1200x630 Open Graph PNG (`apps/web/public/og-default.png`)
 * from Gustale's own artwork, self-hosted brand fonts, and `docs/design/tokens.json`.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");
const PUB = join(REPO, "apps", "web", "public");
const tokens = JSON.parse(
  readFileSync(join(REPO, "docs", "design", "tokens.json"), "utf8"),
);

const b64 = (rel, mime) =>
  `data:${mime};base64,${readFileSync(join(PUB, rel)).toString("base64")}`;

const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  @font-face {
    font-family: "Instrument Serif";
    src: url("${b64("fonts/brand/instrument-serif-latin-400-normal.woff2", "font/woff2")}") format("woff2");
    font-weight: 400;
    font-style: normal;
  }
  @font-face {
    font-family: "Instrument Serif";
    src: url("${b64("fonts/brand/instrument-serif-latin-400-italic.woff2", "font/woff2")}") format("woff2");
    font-weight: 400;
    font-style: italic;
  }
  @font-face {
    font-family: "Work Sans";
    src: url("${b64("fonts/brand/work-sans-latin-400-normal.woff2", "font/woff2")}") format("woff2");
    font-weight: 400;
    font-style: normal;
  }
  @font-face {
    font-family: "IBM Plex Mono";
    src: url("${b64("fonts/brand/ibm-plex-mono-latin-400-normal.woff2", "font/woff2")}") format("woff2");
    font-weight: 400;
    font-style: normal;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1200px;
    height: 630px;
    background: ${tokens.color["--bg"].value};
    color: ${tokens.color["--ink"].value};
    font-family: "Work Sans", sans-serif;
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 56px 72px 52px;
  }
  .map-bg {
    position: absolute;
    inset: 0;
    background: url("${b64("hero-world-land.svg", "image/svg+xml")}") center right / 92% auto no-repeat;
    opacity: 0.14;
    pointer-events: none;
  }
  .frame {
    position: absolute;
    inset: 24px;
    border: 1px solid ${tokens.color["--line"].value};
    pointer-events: none;
  }
  .top {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .sabi-mark {
    width: 56px;
    height: 56px;
    object-fit: contain;
    mix-blend-mode: multiply;
    -webkit-mask-image: radial-gradient(circle, #000 54%, transparent 78%);
    mask-image: radial-gradient(circle, #000 54%, transparent 78%);
  }
  .wordmark {
    font-family: "Instrument Serif", Georgia, serif;
    font-size: 38px;
    letter-spacing: -0.01em;
    color: ${tokens.color["--ink"].value};
  }
  .center {
    position: relative;
    z-index: 1;
    max-width: 760px;
  }
  .kicker {
    font-family: "IBM Plex Mono", monospace;
    font-size: 16px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: ${tokens.color["--accent-dark"].value};
    margin-bottom: 18px;
  }
  h1 {
    font-family: "Instrument Serif", Georgia, serif;
    font-weight: 400;
    font-size: 80px;
    line-height: 0.98;
    color: ${tokens.color["--ink"].value};
    margin-bottom: 24px;
  }
  h1 em {
    font-style: italic;
    color: ${tokens.color["--accent"].value};
  }
  .rule {
    width: 140px;
    height: 10px;
    display: block;
    margin-bottom: 22px;
  }
  .lede {
    font-size: 23px;
    line-height: 1.45;
    color: ${tokens.color["--sub"].value};
    max-width: 620px;
  }
  .spot {
    position: absolute;
    right: 68px;
    bottom: 64px;
    width: 268px;
    height: 268px;
    object-fit: contain;
    mix-blend-mode: multiply;
    -webkit-mask-image: radial-gradient(circle, #000 56%, transparent 74%);
    mask-image: radial-gradient(circle, #000 56%, transparent 74%);
    z-index: 1;
  }
  .bottom {
    position: relative;
    z-index: 1;
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-top: 1px solid ${tokens.color["--line"].value};
    padding-top: 18px;
    font-family: "IBM Plex Mono", monospace;
    font-size: 15px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: ${tokens.color["--sub"].value};
  }
</style>
</head>
<body>
  <div class="map-bg"></div>
  <div class="frame"></div>
  <div class="top">
    <img class="sabi-mark" src="${b64("assets/sabi-perched.webp", "image/webp")}" alt="" />
    <span class="wordmark">Gustale</span>
  </div>
  <div class="center">
    <div class="kicker">An open atlas of food · every claim sourced</div>
    <h1>Every dish has a place, a path and a <em>paper trail.</em></h1>
    <img class="rule" src="${b64("assets/ink-rule.svg", "image/svg+xml")}" alt="" />
    <p class="lede">Documented dishes, regional forms, historic venues and dated sources from around the world.</p>
  </div>
  <img class="spot" src="${b64("assets/spot-place.webp", "image/webp")}" alt="" />
  <div class="bottom">
    <span>gustale.com</span>
    <span>Documented · Likely · Disputed · Unverified</span>
  </div>
</body>
</html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
const outPath = join(PUB, "og-default.png");
await page.screenshot({ path: outPath, type: "png" });
await browser.close();
console.log("Wrote", outPath);
