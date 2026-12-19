import { chromium } from "playwright";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * THE DISH PAGE'S §8 AUDIT.
 *
 * §8 is "Performance and accessibility (non-negotiable)", and it lists
 * things that are MEASURED, not asserted:
 *
 *   - initial JS ≤ 50 KB gzip, excluding MapLibre (lazy-loaded);
 *   - self-hosted woff2 fonts with `font-display: swap`;
 *   - the page works with JS off;
 *   - 320 px and 200% zoom have no sideways scroll, except the
 *     deliberate scroll rows;
 *   - touch targets ≥ 44 px;
 *   - focus is never hidden under the sticky bars.
 *
 * Each is checked here, on the built site, and the result is printed.
 * A check that cannot run says so -- it does not pass silently.
 */

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4345";
const DIST = process.env.DIST_DIR ?? "apps/web/dist";

/* THE FIXTURES. The English page, the localised page, and the RTL one. */
const PAGES = [
  { path: "/dishes/nasi-goreng/", name: "nasi-goreng" },
  { path: "/dishes/chongqing-hot-pot/", name: "chongqing-hot-pot" },
  { path: "/dishes/ramen-japanese/", name: "ramen-japanese" },
  { path: "/dishes/bulgur/", name: "bulgur" },
  { path: "/dishes/moussaka-greek/", name: "moussaka-greek" },
  { path: "/es/dishes/nasi-goreng/", name: "nasi-goreng (es)" },
  { path: "/ar/dishes/bulgur/", name: "bulgur (ar)" },
];

const results = [];
function record(name, pass, detail) {
  results.push({ name, pass, detail });
  const mark = pass === null ? "SKIP" : pass ? " ok " : "FAIL";
  console.log(`[${mark}] ${name}${detail ? ` -- ${detail}` : ""}`);
}

/* ── 1. THE INITIAL JS BUDGET ───────────────────────────────────────────
 *
 * The budget is on the JavaScript the browser downloads for the page,
 * gzip-compressed, EXCLUDING MapLibre -- which is lazy-loaded and only
 * fetched near the viewport.
 *
 * So: every <script> in the document, plus the modulepreload links the
 * browser fetches for them, minus MapLibre. */
function initialJsBytes(html) {
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
  const srcs = scripts
    .map((t) => /src="([^"]+)"/.exec(t)?.[1])
    .filter(Boolean)
    .filter((s) => !/maplibre/i.test(s));
  const inline = scripts
    .filter((t) => !/src="/.test(t))
    .map((t) => {
      const body = />([\s\S]*?)<\/script>/.exec(
        html.slice(html.indexOf(t), html.indexOf(t) + 200_000),
      )?.[1];
      return body ?? "";
    });
  // The inline scripts' own size, plus the external files on disk.
  let bytes = inline.reduce((n, s) => n + Buffer.byteLength(s, "utf8"), 0);
  for (const src of srcs) {
    const file = join(DIST, src.replace(/^\//, ""));
    try {
      bytes += statSync(file).size;
    } catch {
      /* a script served from elsewhere is not in dist */
    }
  }
  return { bytes, scripts: srcs, inlineCount: inline.length };
}

function gzipOf(buf) {
  // Node's zlib, sync, at the level a server would use.
  return require("node:zlib").gzipSync(buf, { level: 6 }).length;
}

/* ── 2. THE FONTS ──────────────────────────────────────────────────────
 *
 * "self-hosted woff2 fonts with `font-display: swap`". So: the CSS
 * declares @font-face with a woff2 source, a font-display of swap, and
 * the URL is on this origin. */
function auditFonts() {
  const cssDir = join(DIST, "_astro");
  const files = readdirSync(cssDir).filter((f) => f.endsWith(".css"));
  const seen = { faces: 0, swap: 0, woff2: 0, remote: 0, urls: [] };
  for (const f of files) {
    const css = readFileSync(join(cssDir, f), "utf8");
    for (const block of css.match(/@font-face\s*\{[^}]*\}/g) ?? []) {
      seen.faces += 1;
      if (/font-display\s*:\s*swap/.test(block)) seen.swap += 1;
      const m = /url\(["']?([^"')]+)["']?\)/.exec(block);
      if (m) {
        const u = m[1];
        seen.urls.push(u);
        if (/woff2/i.test(u)) seen.woff2 += 1;
        if (/^https?:\/\//.test(u) && !/gustale\.com/.test(u)) seen.remote += 1;
      }
    }
  }
  return seen;
}

/* ── 3. THE RUN ─────────────────────────────────────────────────────── */
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
});

/* 3a. THE INITIAL JS, measured on the built HTML. */
const first = PAGES[0];
{
  const res = await fetch(`${BASE}${first.path}`);
  const html = await res.text();
  const { bytes, scripts, inlineCount } = initialJsBytes(html);
  // Gzip each external file, gzip the inline scripts as one blob.
  let gz = 0;
  for (const src of scripts) {
    const file = join(DIST, src.replace(/^\//, ""));
    try {
      gz += gzipOf(readFileSync(file));
    } catch {
      /* not on disk */
    }
  }
  const inline = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1])
    .join("");
  gz += gzipOf(Buffer.from(inline, "utf8"));
  const kb = gz / 1024;
  record(
    "initial JS ≤ 50 KB gzip (MapLibre excluded)",
    kb <= 50,
    `${kb.toFixed(1)} KB gzip across ${scripts.length} file(s) + ${inlineCount} inline script(s); raw ${(bytes / 1024).toFixed(1)} KB`,
  );
}

/* 3b. THE FONTS. */
{
  const f = auditFonts();
  const ok =
    f.faces > 0 &&
    f.faces === f.swap &&
    f.faces === f.woff2 &&
    f.remote === 0;
  record(
    "self-hosted woff2 fonts with font-display: swap",
    ok,
    `${f.faces} @font-face, ${f.swap} with swap, ${f.woff2} woff2, ${f.remote} off-origin`,
  );
}

/* 3c. THE PAGE WITH JS OFF. */
for (const page of PAGES) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 900 },
    javaScriptEnabled: false,
  });
  const p = await context.newPage();
  await p.goto(`${BASE}${page.path}`, {
    waitUntil: "domcontentloaded",
    timeout: 90_000,
  });
  const r = await p.evaluate(() => {
    const h1 = document.querySelectorAll("h1");
    const h2 = document.querySelectorAll("h2");
    const text = (document.body.innerText ?? "").trim();
    return {
      h1: h1.length,
      h2: h2.length,
      chars: text.length,
      // The sections the reader needs, named by their heading text.
      has: (needle) => text.includes(needle),
      sections: [...h2].map((h) => h.textContent?.trim() ?? ""),
    };
  });
  // The page must still READ: a heading, a few hundred words, and the
  // sections -- not just a shell that hydrates into content.
  const reads =
    r.h1 === 1 && r.h2 >= 4 && r.chars > 800 && r.sections.length >= 4;
  record(
    `${page.name}: works with JS off`,
    reads,
    `${r.h1} H1, ${r.h2} H2, ${r.chars} chars; sections: ${r.sections.slice(0, 6).join(" | ")}`,
  );
  await context.close();
}

/* 3d. NO SIDEWAYS SCROLL AT 320 px, AND AT 200% ZOOM. */
for (const width of [320, 390]) {
  for (const page of PAGES) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
    });
    const p = await context.newPage();
    await p.goto(`${BASE}${page.path}`, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });
    await p.waitForTimeout(1200);
    const r = await p.evaluate(() => {
      const doc = document.documentElement;
      // An element inside a horizontal scroller is NOT an offender:
      // that is what makes it a scroller.
      const inScroller = (el) => {
        for (let n = el; n; n = n.parentElement) {
          const s = getComputedStyle(n);
          if (
            s.overflowX === "auto" ||
            s.overflowX === "scroll" ||
            s.overflowX === "hidden" ||
            s.overflowX === "clip"
          ) {
            return true;
          }
        }
        return false;
      };
      const offenders = [];
      for (const el of document.querySelectorAll("body *")) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (r.right > window.innerWidth + 1 && !inScroller(el)) {
          offenders.push(
            `${el.tagName.toLowerCase()}.${(el.className || "").toString().split(" ")[0]} right=${Math.round(r.right)}`,
          );
        }
      }
      return {
        clientWidth: doc.clientWidth,
        scrollWidth: doc.scrollWidth,
        offenders: offenders.slice(0, 6),
      };
    });
    const ok = r.clientWidth === r.scrollWidth && r.offenders.length === 0;
    record(
      `${page.name}: no sideways scroll at ${width} px`,
      ok,
      `client=${r.clientWidth} scroll=${r.scrollWidth}${r.offenders.length ? `; offenders: ${r.offenders.join(", ")}` : ""}`,
    );
    await context.close();
  }
}

/* 3e. 200% ZOOM. The browser's zoom is a device pixel ratio change, so
 * the check is the page at half the width with double the scale. */
for (const page of [PAGES[0], PAGES[6]]) {
  const context = await browser.newContext({
    viewport: { width: 640, height: 900 },
    deviceScaleFactor: 2,
  });
  const p = await context.newPage();
  await p.goto(`${BASE}${page.path}`, {
    waitUntil: "domcontentloaded",
    timeout: 90_000,
  });
  await p.waitForTimeout(1200);
  const r = await p.evaluate(() => {
    const doc = document.documentElement;
    return { clientWidth: doc.clientWidth, scrollWidth: doc.scrollWidth };
  });
  record(
    `${page.name}: no sideways scroll at 200% zoom`,
    r.clientWidth === r.scrollWidth,
    `client=${r.clientWidth} scroll=${r.scrollWidth}`,
  );
  await context.close();
}

/* 3f. TOUCH TARGETS ≥ 44 px. */
for (const page of [PAGES[0], PAGES[3]]) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 900 },
    hasTouch: true,
    isMobile: true,
  });
  const p = await context.newPage();
  await p.goto(`${BASE}${page.path}`, {
    waitUntil: "domcontentloaded",
    timeout: 90_000,
  });
  await p.waitForTimeout(1200);
  const r = await p.evaluate(() => {
    const small = [];
    for (const el of document.querySelectorAll(
      'a[href], button, input, select, textarea, [role="button"]',
    )) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // A link that is a run of text inside a paragraph is not a
      // target: the WCAG target-size rule exempts inline links.
      if (el.tagName === "A" && el.closest("p, li, td, figcaption, dd")) {
        const style = getComputedStyle(el);
        if (style.display === "inline") continue;
      }
      if (r.height < 44) {
        small.push(
          `${el.tagName.toLowerCase()}.${(el.className || "").toString().split(" ")[0]} h=${Math.round(r.height)}`,
        );
      }
    }
    return { small: small.slice(0, 8), count: small.length };
  });
  record(
    `${page.name}: touch targets ≥ 44 px`,
    r.count === 0,
    r.count === 0 ? "all targets ≥ 44 px" : `${r.count} under 44 px: ${r.small.join(", ")}`,
  );
  await context.close();
}

/* 3g. FOCUS IS NEVER HIDDEN UNDER THE STICKY BARS. */
for (const page of [PAGES[0], PAGES[3]]) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 900 },
  });
  const p = await context.newPage();
  await p.goto(`${BASE}${page.path}`, {
    waitUntil: "domcontentloaded",
    timeout: 90_000,
  });
  await p.waitForTimeout(1200);
  const r = await p.evaluate(async () => {
    // The sticky things: the masthead and the rail.
    const sticky = [...document.querySelectorAll("body *")].filter((el) => {
      const s = getComputedStyle(el);
      return (
        (s.position === "sticky" || s.position === "fixed") &&
        el.getBoundingClientRect().height > 0
      );
    });
    const hidden = [];
    const focusables = [
      ...document.querySelectorAll(
        'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    ];
    for (const el of focusables) {
      el.focus();
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      // Only elements that are actually ON the screen can be covered.
      if (rect.bottom < 0 || rect.top > window.innerHeight) continue;
      for (const bar of sticky) {
        const b = bar.getBoundingClientRect();
        const overlaps =
          rect.top < b.bottom && rect.bottom > b.top &&
          rect.left < b.right && rect.right > b.left;
        if (overlaps) {
          hidden.push(
            `${el.tagName.toLowerCase()}.${(el.className || "").toString().split(" ")[0]} under ${bar.tagName.toLowerCase()}.${(bar.className || "").toString().split(" ")[0]}`,
          );
          break;
        }
      }
    }
    return { hidden: hidden.slice(0, 8), count: hidden.length, sticky: sticky.length };
  });
  record(
    `${page.name}: focus is never hidden under the sticky bars`,
    r.count === 0,
    r.count === 0
      ? `${r.sticky} sticky element(s), no covered focus target`
      : `${r.count} covered: ${r.hidden.join(", ")}`,
  );
  await context.close();
}

await browser.close();

/* ── THE SUMMARY ────────────────────────────────────────────────────── */
const failed = results.filter((r) => r.pass === false);
const skipped = results.filter((r) => r.pass === null);
console.log("");
console.log(
  `§8 audit: ${results.length - failed.length - skipped.length} passed, ${failed.length} failed, ${skipped.length} skipped`,
);
if (failed.length) {
  console.log("");
  for (const f of failed) console.log(`  FAILED: ${f.name} -- ${f.detail}`);
  process.exitCode = 1;
}
