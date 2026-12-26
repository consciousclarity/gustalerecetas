#!/usr/bin/env node
/**
 * Layout, narrow-phone, touch-target, text-clipping, and RTL sweep.
 *
 * Opens every page type at 320, 390, and 1440 px in English (LTR) and
 * Arabic (RTL — real `/ar/dishes/<slug>` for dish pages, `dir="rtl" lang="ar"`
 * on the document element for English-only pages so RTL CSS is audited
 * across every template).
 *
 * Reports (worst first):
 *   1. Horizontal page overflow (`scrollWidth > innerWidth`, excluding
 *      deliberate `overflow-x: auto|scroll` containers)
 *   2. Touch targets under 44 px on mobile widths (320 / 390 px)
 *   3. Clipped / cut-off text (`scrollWidth > clientWidth` on hidden overflow)
 *   4. RTL alignment / wrong-side issues in Arabic (`dir="rtl"`)
 *
 * Usage:
 *   pnpm test:layout                       # run full sweep & fail on overflow
 *   pnpm test:layout -- --check all        # fail on any category
 *   pnpm test:layout -- --check overflow   # fail only on horizontal overflow
 *   pnpm test:layout -- --check rtl        # fail only on RTL findings
 *   pnpm test:layout -- --check targets    # fail only on touch targets
 *   pnpm test:layout -- --report           # report only (always exit 0)
 *   pnpm test:layout -- --json /tmp/out.json
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");

export const LAYOUT_VIEWPORTS = [
  { name: "320", width: 320, height: 568, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1440", width: 1440, height: 900, mobile: false },
];

export const LAYOUT_ROUTES = [
  { name: "home", en: "/", ar: null },
  { name: "dishes", en: "/dishes/", ar: null },
  {
    name: "dish-rich",
    en: "/dishes/bouillabaisse/",
    ar: "/ar/dishes/bouillabaisse/",
  },
  { name: "dish-sparse", en: "/dishes/pindang/", ar: "/ar/dishes/pindang/" },
  { name: "atlas", en: "/atlas/", ar: null },
  { name: "diffusion", en: "/atlas/diffusion/", ar: null },
  { name: "route", en: "/routes/curry-spiced-stew/", ar: null },
  { name: "compare", en: "/compare/?a=tom-yum&b=laksa", ar: null },
  { name: "search", en: "/search/?q=laksa", ar: null },
  { name: "explore", en: "/explore/", ar: null },
  { name: "ingredient", en: "/ingredients/allspice/", ar: null },
  { name: "family", en: "/families/bread/", ar: null },
  { name: "place", en: "/places/china/", ar: null },
  { name: "recipes", en: "/recipes/", ar: null },
  { name: "about", en: "/about/", ar: null },
  { name: "about-evidence", en: "/about/evidence/", ar: null },
  { name: "contribute", en: "/contribute/", ar: null },
  { name: "login", en: "/login/", ar: null },
];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ico": "image/x-icon",
};

const STUB_MEDIA_SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="#efe8da"/></svg>',
  "utf8",
);

function parseArgs(argv) {
  const args = argv.slice(2);
  const get = (flag, fallback) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
  };
  return {
    distDir: resolve(get("--dist", join(REPO, "apps", "web", "dist"))),
    check: get("--check", "overflow"),
    reportOnly: args.includes("--report"),
    jsonPath: get("--json", ""),
  };
}

async function startStaticServer(distDir, mockApiPort) {
  const server = createServer(async (req, res) => {
    const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
    const urlPath = parsed.pathname;
    if (urlPath.startsWith("/api/")) {
      try {
        const upstream = await fetch(
          `http://127.0.0.1:${mockApiPort}${parsed.pathname}${parsed.search}`,
          { method: req.method ?? "GET" },
        );
        const body = Buffer.from(await upstream.arrayBuffer());
        res.writeHead(upstream.status, {
          "content-type":
            upstream.headers.get("content-type") || "application/json",
        });
        res.end(body);
      } catch {
        res.writeHead(502, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "mock-api proxy failed" }));
      }
      return;
    }
    if (urlPath.startsWith("/media/")) {
      res.writeHead(200, { "content-type": "image/svg+xml" });
      res.end(STUB_MEDIA_SVG);
      return;
    }
    let filePath = join(distDir, urlPath);
    try {
      const s = await stat(filePath);
      if (s.isDirectory()) filePath = join(filePath, "index.html");
    } catch {
      if (!extname(urlPath)) {
        filePath = join(distDir, urlPath, "index.html");
      }
    }
    try {
      const buf = await readFile(filePath);
      res.writeHead(200, {
        "content-type": MIME[extname(filePath)] || "application/octet-stream",
      });
      res.end(buf);
    } catch {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("Not found");
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  return { server, port: addr.port, baseUrl: `http://127.0.0.1:${addr.port}` };
}

async function startMockApi(port) {
  const child = spawn(
    process.execPath,
    [
      join(REPO, "apps", "web", "scripts", "mock-api.mjs"),
      "--port",
      String(port),
    ],
    { stdio: "ignore" },
  );
  const healthUrl = `http://127.0.0.1:${port}/health`;
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(healthUrl);
      if (res.ok) return child;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  child.kill();
  throw new Error(`mock-api failed to start on port ${port}`);
}

async function auditPage(page, meta) {
  return page.evaluate(({ isMobile, isRtl }) => {
    const vw = window.innerWidth;
    const docSw = document.documentElement.scrollWidth;
    const overflowPx = Math.max(0, Math.round(docSw - vw));

    const describeEl = (el) => {
      const tag = el.tagName.toLowerCase();
      const id = el.id ? `#${el.id}` : "";
      const cls =
        typeof el.className === "string" && el.className.trim()
          ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}`
          : "";
      const txt = (el.textContent || "")
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 32);
      return `${tag}${id}${cls}${txt ? ` "${txt}"` : ""}`;
    };

    const isInsideScrollContainer = (el) => {
      let cur = el.parentElement;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const cs = getComputedStyle(cur);
        if (
          cs.overflowX === "auto" ||
          cs.overflowX === "scroll" ||
          cs.overflowX === "hidden" ||
          cs.overflowX === "clip"
        ) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    };

    const isHidden = (el, cs) => {
      if (cs.display === "none" || cs.visibility === "hidden") return true;
      if (cs.opacity === "0") return true;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return true;
      if (el.closest("[aria-hidden='true']")) return true;
      return false;
    };

    // 1. Overflow culprits
    const overflowCulprits = [];
    if (overflowPx > 1) {
      for (const el of document.querySelectorAll("body *")) {
        const cs = getComputedStyle(el);
        if (isHidden(el, cs)) continue;
        if (isInsideScrollContainer(el)) continue;
        const r = el.getBoundingClientRect();
        const overRight = r.right - vw;
        const overLeft = -r.left;
        const excess = Math.max(overRight, overLeft);
        if (excess > 2) {
          overflowCulprits.push({
            el: describeEl(el),
            excessPx: Math.round(excess),
            width: Math.round(r.width),
          });
        }
      }
      overflowCulprits.sort((a, b) => b.excessPx - a.excessPx);
    }

    // 2. Touch targets under 44 px (mobile viewports only)
    const smallTargets = [];
    if (isMobile) {
      const sel =
        "a[href], button:not(:disabled), input:not([type='hidden']), select, textarea, summary, [role='button']";
      for (const el of document.querySelectorAll(sel)) {
        const cs = getComputedStyle(el);
        if (isHidden(el, cs)) continue;
        // Skip deliberate skip-links (sr-only until focused)
        if (
          el.classList.contains("gst-skip") ||
          el.classList.contains("skip-link")
        ) {
          continue;
        }
        // Skip anatomy markers on small screens (intentional per DISH-PAGE.md)
        if (
          el.classList.contains("anatomy-marker") ||
          el.closest(".dp-anatomy__markers")
        ) {
          continue;
        }
        // Skip inline prose links inside paragraphs/definitions/citations
        const inProse =
          el.tagName === "A" &&
          cs.display === "inline" &&
          Boolean(
            el.closest("p, dd, blockquote, figcaption, .dp-source__line"),
          );
        if (inProse) continue;

        const r = el.getBoundingClientRect();
        if (r.width < 43.5 || r.height < 43.5) {
          smallTargets.push({
            el: describeEl(el),
            width: Math.round(r.width),
            height: Math.round(r.height),
            minDim: Math.round(Math.min(r.width, r.height)),
          });
        }
      }
      smallTargets.sort((a, b) => a.minDim - b.minDim);
    }

    // 3. Clipped / cut-off text
    const clippedText = [];
    for (const el of document.querySelectorAll(
      "h1, h2, h3, h4, p, a, button, span, dt, dd, th, td, li, label",
    )) {
      const cs = getComputedStyle(el);
      if (isHidden(el, cs)) continue;
      if (cs.overflowX !== "hidden" && cs.overflowX !== "clip") continue;
      if (cs.textOverflow === "ellipsis") continue;
      // Ignore visually-hidden sr-only helpers
      if (el.clientWidth <= 2 || el.clientHeight <= 2) continue;
      if (el.scrollWidth > el.clientWidth + 4) {
        clippedText.push({
          el: describeEl(el),
          scrollW: Math.round(el.scrollWidth),
          clientW: Math.round(el.clientWidth),
          clipPx: Math.round(el.scrollWidth - el.clientWidth),
        });
      }
    }
    clippedText.sort((a, b) => b.clipPx - a.clipPx);

    // 4. RTL wrong-side checks
    const rtlIssues = [];
    if (isRtl) {
      for (const el of document.querySelectorAll("body *")) {
        const cs = getComputedStyle(el);
        if (isHidden(el, cs)) continue;
        // Explicit dir="ltr" islands (e.g. native Latin name / code) are fine
        if (el.closest("[dir='ltr']")) continue;

        // Check explicit left-aligned text in RTL
        if (cs.textAlign === "left") {
          const hasText = Array.from(el.childNodes).some(
            (n) => n.nodeType === 3 && (n.nodeValue || "").trim().length > 0,
          );
          if (hasText) {
            rtlIssues.push({
              kind: "text-align-left",
              el: describeEl(el),
              detail: "text-align: left in RTL",
            });
          }
        }

        // Check asymmetric accent/rule left borders that didn't flip to border-right
        const blw = Number.parseFloat(cs.borderLeftWidth) || 0;
        const brw = Number.parseFloat(cs.borderRightWidth) || 0;
        const btw = Number.parseFloat(cs.borderTopWidth) || 0;
        const bbw = Number.parseFloat(cs.borderBottomWidth) || 0;
        if (blw >= 2 && brw === 0 && btw === 0 && bbw === 0) {
          rtlIssues.push({
            kind: "physical-border-left",
            el: describeEl(el),
            detail: `border-left: ${blw}px (border-right: 0) in RTL`,
          });
        }
      }
    }

    return {
      vw,
      scrollWidth: Math.round(docSw),
      overflowPx,
      overflowCulprits: overflowCulprits.slice(0, 6),
      smallTargetsCount: smallTargets.length,
      smallTargets: smallTargets.slice(0, 8),
      clippedCount: clippedText.length,
      clippedText: clippedText.slice(0, 6),
      rtlCount: rtlIssues.length,
      rtlIssues: rtlIssues.slice(0, 8),
    };
  }, meta);
}

async function main() {
  const opts = parseArgs(process.argv);
  if (!existsSync(opts.distDir)) {
    console.error(`[layout] dist not found: ${opts.distDir}`);
    process.exit(1);
  }

  const mockApiPort = 8742;
  let mockChild = null;
  let mockAlreadyUp = false;
  try {
    const res = await fetch(`http://127.0.0.1:${mockApiPort}/health`);
    mockAlreadyUp = res.ok;
  } catch {
    mockAlreadyUp = false;
  }
  if (!mockAlreadyUp) {
    mockChild = await startMockApi(mockApiPort);
  }

  const { server, baseUrl } = await startStaticServer(
    opts.distDir,
    mockApiPort,
  );
  const browser = await chromium.launch();
  const results = [];

  try {
    for (const lang of ["en", "ar"]) {
      for (const vp of LAYOUT_VIEWPORTS) {
        const ctx = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          reducedMotion: "reduce",
        });
        const page = await ctx.newPage();
        await page.route("**/*", (route) => {
          const u = route.request().url();
          if (
            u.startsWith(baseUrl) ||
            u.startsWith(`http://127.0.0.1:${mockApiPort}`)
          ) {
            route.continue();
          } else {
            route.abort();
          }
        });

        for (const r of LAYOUT_ROUTES) {
          const targetPath = lang === "ar" && r.ar ? r.ar : r.en;
          const simulateRtl = lang === "ar" && !r.ar;
          await page.goto(`${baseUrl}${targetPath}`, {
            waitUntil: "networkidle",
          });
          if (simulateRtl) {
            await page.evaluate(() => {
              document.documentElement.setAttribute("dir", "rtl");
              document.documentElement.setAttribute("lang", "ar");
            });
          }
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(150);

          const audit = await auditPage(page, {
            isMobile: vp.mobile,
            isRtl: lang === "ar",
          });
          results.push({
            route: r.name,
            path: targetPath,
            lang,
            simulatedRtl: simulateRtl,
            viewport: vp.width,
            ...audit,
          });
        }
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    server.close();
    if (mockChild) mockChild.kill();
  }

  // Summarize findings, worst first
  const overflows = results
    .filter((r) => r.overflowPx > 1)
    .sort((a, b) => b.overflowPx - a.overflowPx);
  const targetFindings = results
    .filter((r) => r.smallTargetsCount > 0)
    .sort((a, b) => b.smallTargetsCount - a.smallTargetsCount);
  const clippedFindings = results
    .filter((r) => r.clippedCount > 0)
    .sort((a, b) => b.clippedCount - a.clippedCount);
  const rtlFindings = results
    .filter((r) => r.rtlCount > 0)
    .sort((a, b) => b.rtlCount - a.rtlCount);

  console.log(
    `\n[layout] swept ${results.length} page×viewport×locale combinations (${LAYOUT_ROUTES.length} routes × ${LAYOUT_VIEWPORTS.length} widths × 2 locales)`,
  );

  console.log(`\n── 1. HORIZONTAL OVERFLOW (${overflows.length} failing) ──`);
  for (const r of overflows) {
    const top = r.overflowCulprits[0]
      ? ` — top: ${r.overflowCulprits[0].el} (+${r.overflowCulprits[0].excessPx}px)`
      : "";
    console.log(
      `  +${String(r.overflowPx).padStart(4)}px  [${r.lang} ${r.viewport}px]  ${r.route} (${r.path})${top}`,
    );
  }

  console.log(`\n── 2. RTL WRONG-SIDE ISSUES (${rtlFindings.length} views) ──`);
  for (const r of rtlFindings.slice(0, 25)) {
    const sample = r.rtlIssues
      .slice(0, 2)
      .map((i) => `${i.kind}:${i.el}`)
      .join("; ");
    console.log(
      `  ${String(r.rtlCount).padStart(3)} issue(s)  [ar ${r.viewport}px]  ${r.route} — ${sample}`,
    );
  }

  console.log(
    `\n── 3. TOUCH TARGETS < 44px (${targetFindings.length} views) ──`,
  );
  for (const r of targetFindings.slice(0, 25)) {
    const sample = r.smallTargets
      .slice(0, 2)
      .map((t) => `${t.el} (${t.width}x${t.height})`)
      .join("; ");
    console.log(
      `  ${String(r.smallTargetsCount).padStart(3)} target(s)  [${r.lang} ${r.viewport}px]  ${r.route} — ${sample}`,
    );
  }

  console.log(`\n── 4. CLIPPED TEXT (${clippedFindings.length} views) ──`);
  for (const r of clippedFindings.slice(0, 20)) {
    const sample = r.clippedText
      .slice(0, 2)
      .map((c) => `${c.el} (-${c.clipPx}px)`)
      .join("; ");
    console.log(
      `  ${String(r.clippedCount).padStart(3)} clipped  [${r.lang} ${r.viewport}px]  ${r.route} — ${sample}`,
    );
  }

  if (opts.jsonPath) {
    await writeFile(
      opts.jsonPath,
      JSON.stringify(
        {
          totalChecks: results.length,
          overflowCount: overflows.length,
          rtlViewCount: rtlFindings.length,
          smallTargetViewCount: targetFindings.length,
          clippedViewCount: clippedFindings.length,
          results,
        },
        null,
        2,
      ),
      "utf8",
    );
    console.log(`\n[layout] wrote JSON report to ${opts.jsonPath}`);
  }

  if (opts.reportOnly) return;

  let failed = false;
  if (
    (opts.check === "overflow" || opts.check === "all") &&
    overflows.length > 0
  ) {
    failed = true;
  }
  if (
    (opts.check === "rtl" || opts.check === "all") &&
    rtlFindings.length > 0
  ) {
    failed = true;
  }
  if (
    (opts.check === "targets" || opts.check === "all") &&
    targetFindings.length > 0
  ) {
    failed = true;
  }

  if (failed) {
    console.error(`\n[layout] FAILED (mode=${opts.check})`);
    process.exit(1);
  }
  console.log(`\n[layout] PASS (mode=${opts.check})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
