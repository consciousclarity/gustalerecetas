#!/usr/bin/env node
/**
 * Deterministic screenshot regression tests (DESIGN.md §7, step V5).
 *
 * Captures 6 routes × 2 widths (390 px and 1440 px) against a local static
 * build (`apps/web/dist/`) built from mock data:
 *   - rich dish fixture (`/dishes/bouillabaisse`)
 *   - sparse dish fixture (`/dishes/pindang`)
 *   - home (`/`)
 *   - dishes (`/dishes`)
 *   - atlas (`/atlas`)
 *   - recipes (`/recipes`)
 *
 * Determinism guarantees:
 *   - Mock data only (local `dist/` server; all external requests aborted)
 *   - Fixed clock (`2026-12-25T12:00:00.000Z`)
 *   - Animations & transitions disabled (`reducedMotion: "reduce"` + CSS)
 *   - Self-hosted fonts awaited (`document.fonts.ready`)
 *   - MapLibre canvases & external map tiles hidden/blocked
 *
 * Usage:
 *   pnpm test:screenshots                      # compare against baselines
 *   pnpm test:screenshots -- --update          # regenerate baselines
 *   pnpm test:screenshots -- --dist <dir>      # test a specific dist/ dir
 *   pnpm test:screenshots -- --out <dir>       # write run output to <dir>
 *   pnpm test:screenshots -- --baseline <dir>  # compare against <dir>
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");

const FIXED_ISO = "2026-12-25T12:00:00.000Z";

export const SCREENSHOT_ROUTES = [
  { slug: "dish-rich", path: "/dishes/bouillabaisse" },
  { slug: "dish-sparse", path: "/dishes/pindang" },
  { slug: "dish-ar", path: "/ar/dishes/bulgur" },
  { slug: "home", path: "/" },
  { slug: "dishes", path: "/dishes" },
  { slug: "atlas", path: "/atlas" },
  { slug: "recipes", path: "/recipes" },
  { slug: "compare", path: "/compare/?a=laksa&b=tom-yum" },
  { slug: "route", path: "/routes/curry-spiced-stew" },
  { slug: "ingredient", path: "/ingredients/fish-sauce" },
  { slug: "place", path: "/places/greece" },
];

export const SCREENSHOT_VIEWPORTS = [
  { name: "390", width: 390, height: 844 },
  { name: "1440", width: 1440, height: 900 },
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

// 1x1 neutral archival-well (#efe8da) SVG used for offline `/media/*` paths
// so missing remote MinIO objects decode cleanly without network errors or
// broken image icons.
const STUB_MEDIA_SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="#efe8da"/></svg>',
  "utf8",
);

const DETERMINISTIC_CSS = `
  *, *::before, *::after {
    animation-duration: 0s !important;
    animation-delay: 0s !important;
    transition-duration: 0s !important;
    transition-delay: 0s !important;
    scroll-behavior: auto !important;
  }
  .maplibregl-canvas,
  .maplibregl-map canvas {
    visibility: hidden !important;
  }
`;

function parseArgs(argv) {
  const args = argv.slice(2);
  const get = (flag, fallback) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
  };
  return {
    update: args.includes("--update") || process.env.UPDATE_SCREENSHOTS === "1",
    distDir: resolve(get("--dist", join(REPO, "apps", "web", "dist"))),
    baselineDir: resolve(
      get("--baseline", join(REPO, "scripts", "screenshots", "baselines")),
    ),
    outDir: resolve(get("--out", "/tmp/gustale-screenshots-run")),
  };
}

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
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

async function startStaticServer(distDir, mockApiPort) {
  const server = createServer(async (req, res) => {
    const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
    const urlPath = parsed.pathname;
    if (urlPath.startsWith("/media/")) {
      res.writeHead(200, { "content-type": "image/svg+xml" });
      res.end(STUB_MEDIA_SVG);
      return;
    }
    if (urlPath.startsWith("/api/compare")) {
      try {
        const upstream = await fetch(
          `http://127.0.0.1:${mockApiPort}${parsed.pathname}${parsed.search}`,
        );
        const body = Buffer.from(await upstream.arrayBuffer());
        res.writeHead(upstream.status, {
          "content-type":
            upstream.headers.get("content-type") || "application/json",
        });
        res.end(body);
      } catch {
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{}");
      }
      return;
    }
    if (urlPath.startsWith("/api/")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end("{}");
      return;
    }

    const rel = urlPath.replace(/^\/+/, "");
    const candidates = [
      join(distDir, rel),
      join(distDir, rel, "index.html"),
      join(distDir, `${rel}.html`),
    ];
    for (const filePath of candidates) {
      try {
        const st = await stat(filePath);
        if (st.isFile()) {
          const body = await readFile(filePath);
          const type =
            MIME[extname(filePath).toLowerCase()] ?? "application/octet-stream";
          res.writeHead(200, { "content-type": type });
          res.end(body);
          return;
        }
      } catch {
        // try next candidate
      }
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  });

  await new Promise((resolveListen) =>
    server.listen(0, "127.0.0.1", resolveListen),
  );
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

async function main() {
  const opts = parseArgs(process.argv);
  if (!existsSync(opts.distDir)) {
    console.error(
      `[screenshots] dist directory not found: ${opts.distDir}\n` +
        "Build the geo site against the mock API first.",
    );
    process.exit(1);
  }

  const targetDir = opts.update ? opts.baselineDir : opts.outDir;
  await mkdir(targetDir, { recursive: true });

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
  const browser = await chromium.launch({
    args: ["--font-render-hinting=none", "--disable-gpu"],
  });

  const failures = [];
  const results = [];

  try {
    for (const vp of SCREENSHOT_VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 1,
        reducedMotion: "reduce",
        locale: "en-US",
        timezoneId: "UTC",
      });

      await context.addInitScript((fixedIso) => {
        const fixedMs = Date.parse(fixedIso);
        const RealDate = Date;
        class FixedDate extends RealDate {
          constructor(...args) {
            if (args.length === 0) {
              super(fixedMs);
            } else {
              super(...args);
            }
          }
          static now() {
            return fixedMs;
          }
        }
        // @ts-expect-error - overriding global Date for deterministic screenshots
        window.Date = FixedDate;
      }, FIXED_ISO);

      const page = await context.newPage();

      // Block all external network requests (map tiles, fonts, analytics, etc.)
      await page.route("**/*", (route) => {
        const url = route.request().url();
        if (
          url.startsWith(baseUrl) ||
          url.startsWith("data:") ||
          url.startsWith("blob:")
        ) {
          return route.continue();
        }
        return route.abort();
      });

      for (const item of SCREENSHOT_ROUTES) {
        const filename = `${item.slug}-${vp.name}.png`;
        const url = `${baseUrl}${item.path}`;
        await page.goto(url, { waitUntil: "networkidle" });
        if (item.slug === "compare") {
          await page
            .waitForSelector(".compare-verdict", { timeout: 5000 })
            .catch(() => {});
        }
        await page.addStyleTag({ content: DETERMINISTIC_CSS });
        await page.evaluate(async () => {
          await document.fonts.ready;
          // Force all local/stubbed images to load eagerly and decode before
          // fullPage capture so lazy images never race with the screenshot.
          await Promise.all(
            Array.from(document.images).map((img) => {
              if (img.loading === "lazy") img.loading = "eager";
              if (img.complete) return img.decode().catch(() => {});
              return new Promise((r) => {
                const timer = setTimeout(r, 2000);
                const done = () => {
                  clearTimeout(timer);
                  img
                    .decode()
                    .catch(() => {})
                    .finally(r);
                };
                img.addEventListener("load", done, { once: true });
                img.addEventListener("error", done, { once: true });
              });
            }),
          );
          await document.fonts.ready;
        });
        await page.waitForTimeout(200);
        await page.evaluate(() => document.fonts.ready);

        const outPath = join(targetDir, filename);
        const buf = await page.screenshot({
          path: outPath,
          fullPage: true,
          animations: "disabled",
        });
        const digest = sha256(buf);
        results.push({ filename, bytes: buf.length, sha256: digest });

        if (!opts.update) {
          const basePath = join(opts.baselineDir, filename);
          if (!existsSync(basePath)) {
            failures.push(`${filename}: missing baseline (${basePath})`);
          } else {
            const baseBuf = await readFile(basePath);
            if (!buf.equals(baseBuf)) {
              failures.push(
                `${filename}: differs from baseline (got ${buf.length}B ${digest.slice(0, 12)}, expected ${baseBuf.length}B ${sha256(baseBuf).slice(0, 12)})`,
              );
            }
          }
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
    if (mockChild) mockChild.kill();
  }

  for (const r of results) {
    console.log(
      `  ${opts.update ? "WROTE" : "SHOT "} ${r.filename.padEnd(24)} ${String(r.bytes).padStart(8)} B  ${r.sha256.slice(0, 12)}`,
    );
  }

  if (opts.update) {
    await writeFile(
      join(opts.baselineDir, "manifest.json"),
      `${JSON.stringify({ fixedClock: FIXED_ISO, shots: results }, null, 2)}\n`,
    );
    console.log(
      `\n[screenshots] updated ${results.length} baseline(s) in ${opts.baselineDir}`,
    );
    return;
  }

  if (failures.length > 0) {
    console.error(`\n[screenshots] FAILED (${failures.length} difference(s)):`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }

  console.log(
    `\n[screenshots] PASS — all ${results.length} screenshots match baselines with 0 differences.`,
  );
}

main().catch((err) => {
  console.error("[screenshots] FAILED:", err);
  process.exit(1);
});
