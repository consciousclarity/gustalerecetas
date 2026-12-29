#!/usr/bin/env node
/**
 * Permanent local E2E test for the Gustale admin surfaces.
 *
 * Exercises:
 *   1. Loopback safety guard self-test (proves any non-127.0.0.1 request is
 *      blocked and recorded as a failure)
 *   2. /admin/                (dashboard stats + recent dishes)
 *   3. /admin/dishes/         (dish list + search/filter)
 *   4. /admin/translations/   (review queue + summary)
 *      and /admin/wanted/      (search words without a dish)
 *   5. /admin/dishes/bouillabaisse/ — full illustration workflow:
 *        upload -> approve -> edit caption/alt -> auto-place -> move marker -> edit text -> save -> reject
 *
 * Everything runs against an in-memory pretend server on 127.0.0.1 with a
 * pretend admin session. Zero real credentials, tokens, or network calls.
 *
 * Usage:
 *   pnpm test:admin-e2e
 *   pnpm test:admin-e2e -- --dist apps/web/dist
 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");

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

// Minimal valid 4x3 PNG (cream #f6f1e7) used both as upload fixture and
// `/media/*` response so `<img>` elements decode with real naturalWidth/Height.
const PRETEND_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEUlEQVR4nGP49vE5HDHg5AAAkUUhqfFFtuwAAAAASUVORK5CYII=",
  "base64",
);

/**
 * Returns true ONLY for `http://127.0.0.1` (or `data:` / `blob:` browser-local
 * object URLs created by `URL.createObjectURL(file)` during upload preview).
 */
export function isAllowedLocalUrl(rawUrl) {
  if (rawUrl.startsWith("data:") || rawUrl.startsWith("blob:")) return true;
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

/**
 * Install a strict network barrier on a Playwright page: every request whose
 * host is not `127.0.0.1` is aborted and recorded in `blocked`.
 */
export async function installLoopbackGuard(page, blocked, rewriteApiOrigin) {
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (isAllowedLocalUrl(url)) {
      if (
        rewriteApiOrigin &&
        !url.startsWith("data:") &&
        !url.startsWith("blob:")
      ) {
        const parsed = new URL(url);
        if (
          parsed.origin !== rewriteApiOrigin &&
          (parsed.pathname.startsWith("/api/") ||
            parsed.pathname.startsWith("/media/"))
        ) {
          route.continue({
            url: `${rewriteApiOrigin}${parsed.pathname}${parsed.search}`,
          });
          return;
        }
      }
      route.continue();
    } else {
      blocked.push(url);
      route.abort("blockedbyclient");
    }
  });
}

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolveBody(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function sendJson(res, status, data, reqOrigin) {
  const payload = JSON.stringify(data);
  const origin = reqOrigin ?? res.req?.headers?.origin;
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  };
  if (origin) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-credentials"] = "true";
  }
  res.writeHead(status, headers);
  res.end(payload);
}

/**
 * Stateful in-memory pretend server bound strictly to 127.0.0.1.
 * Serves `dist/` static files and mocks all `/api/auth/*` and `/api/admin/*`
 * routes used by the admin islands.
 */
async function startPretendAdminServer(distDir) {
  const state = {
    uploadCounter: 0,
    jobs: [],
    approved: null,
    annotationsByMediaId: new Map(),
    savedPayloads: [],
    updatedTextPayloads: [],
    rejectedJobIds: [],
  };

  const pretendDish = {
    id: "dish-pretend-1",
    slug: "bouillabaisse",
    canonicalName: "Bouillabaisse",
    nativeName: "Bouillabaisse",
    shortDescription: "A Provençal fish stew from Marseille.",
    longDescription: "Pretend local fixture for admin E2E verification.",
    status: "published",
    evidenceStatus: "evidenced",
    updatedAt: "2026-12-25T12:00:00.000Z",
    createdAt: "2026-12-20T12:00:00.000Z",
    names: [
      {
        id: "n1",
        name: "Bouillabaisse",
        language: "fr",
        script: "Latn",
        isPrimary: true,
      },
    ],
    categories: [
      { id: "cat-1", name: "Fish Soup", slug: "fish-soup", kind: "family" },
    ],
    ingredients: [
      { id: "ing-1", slug: "saffron", canonicalName: "Saffron", role: "key" },
      {
        id: "ing-2",
        slug: "scorpionfish",
        canonicalName: "Scorpionfish",
        role: "key",
      },
    ],
    media: [],
    variants: [],
    relations: [],
    sources: [],
    places: [{ id: "geo-1", name: "Marseille", country: "France" }],
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const method = req.method ?? "GET";
    const pathname = url.pathname;
    const reqOrigin = req.headers.origin;
    if (method === "OPTIONS") {
      res.writeHead(204, {
        ...(reqOrigin ? { "access-control-allow-origin": reqOrigin } : {}),
        "access-control-allow-credentials": "true",
        "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
        "access-control-allow-headers": "content-type",
      });
      res.end();
      return;
    }

    // Pretend sign-in session (no real token or credential)
    if (pathname === "/api/auth/get-session") {
      return sendJson(
        res,
        200,
        {
          session: {
            id: "pretend-session",
            expiresAt: "2027-01-01T00:00:00.000Z",
          },
          user: {
            id: "pretend-admin",
            name: "Pretend Admin",
            email: "pretend-admin@local.invalid",
            role: "admin",
          },
        },
        reqOrigin,
      );
    }

    // Admin dashboard stats
    if (pathname === "/api/admin/stats" && method === "GET") {
      return sendJson(
        res,
        200,
        {
          dishes: { total: 2, published: 1, draft: 1, archived: 0 },
          taxonomy: {
            categories: 1,
            families: 1,
            lineages: 1,
            regions: 1,
            ingredients: 2,
            tags: 0,
          },
          media: { total: 1 },
          health: {
            missingDescription: 0,
            missingPhoto: 0,
            missingSources: 0,
            missingOrigin: 0,
          },
        },
        reqOrigin,
      );
    }

    // Admin dish list
    if (pathname === "/api/admin/dishes" && method === "GET") {
      const q = (url.searchParams.get("q") || "").toLowerCase();
      const rows = [
        {
          id: pretendDish.id,
          slug: "bouillabaisse",
          canonicalName: "Bouillabaisse",
          nativeName: "Bouillabaisse",
          shortDescription: pretendDish.shortDescription,
          originName: "Marseille",
          viewCount: 42,
          status: "published",
          evidenceStatus: "evidenced",
          updatedAt: pretendDish.updatedAt,
        },
        {
          id: "dish-pretend-2",
          slug: "laksa",
          canonicalName: "Laksa",
          nativeName: "叻沙",
          shortDescription: "Spicy Peranakan noodle soup.",
          originName: "Penang",
          viewCount: 18,
          status: "draft",
          evidenceStatus: "provisional",
          updatedAt: pretendDish.updatedAt,
        },
      ].filter(
        (d) =>
          !q || d.canonicalName.toLowerCase().includes(q) || d.slug.includes(q),
      );
      return sendJson(
        res,
        200,
        {
          dishes: rows,
          total: rows.length,
          limit: 50,
          offset: 0,
        },
        reqOrigin,
      );
    }

    // Admin lookups
    if (pathname === "/api/admin/lookups" && method === "GET") {
      return sendJson(res, 200, {
        categories: [
          { id: "cat-1", name: "Fish Soup", slug: "fish-soup", kind: "family" },
        ],
        preparationMethods: [
          { id: "pm-1", name: "Simmering", slug: "simmering" },
        ],
        geoEntities: [{ id: "geo-1", name: "Marseille", country: "France" }],
        ingredients: [
          { id: "ing-1", canonicalName: "Saffron" },
          { id: "ing-2", canonicalName: "Scorpionfish" },
        ],
      });
    }

    // Admin translations endpoints
    if (
      pathname === "/api/admin/translations/review-queue" &&
      method === "GET"
    ) {
      return sendJson(res, 200, {
        queue: [
          {
            translationId: "tr-1",
            locale: "es",
            text: "Un guiso de pescado provenzal de Marsella.",
            status: "machine_translated",
            isStale: false,
            translator: "gemini",
            sourceText: "A Provençal fish stew from Marseille.",
            field: "short_description",
            position: 0,
            dishSlug: "bouillabaisse",
          },
        ],
      });
    }
    if (
      pathname === "/api/admin/translations/stale-queue" &&
      method === "GET"
    ) {
      return sendJson(res, 200, { queue: [] });
    }
    if (pathname === "/api/admin/translations/proposals" && method === "GET") {
      return sendJson(res, 200, { proposals: [] });
    }
    if (pathname === "/api/admin/translations/summary" && method === "GET") {
      return sendJson(res, 200, {
        byLocale: [
          { locale: "es", status: "machine_translated", isStale: false, n: 1 },
          { locale: "es", status: "reviewed", isStale: false, n: 5 },
        ],
        pendingProposals: 0,
      });
    }

    // The search words readers did not find (/admin/wanted)
    if (pathname === "/api/admin/search-demand" && method === "GET") {
      return sendJson(res, 200, {
        ready: true,
        days: 90,
        rows: [
          {
            term: "lasagna",
            searches: 4,
            requests: 2,
            days: 3,
            lastDay: "2026-12-28",
            locales: ["de", "en"],
            outcome: "weak",
            dishSlug: null,
            dishStatus: null,
          },
        ],
      });
    }

    // Admin single dish detail & sources
    if (pathname === "/api/admin/dishes/bouillabaisse" && method === "GET") {
      return sendJson(res, 200, { dish: pretendDish });
    }
    if (
      pathname === "/api/admin/dishes/bouillabaisse/sources" &&
      method === "GET"
    ) {
      return sendJson(res, 200, { sources: [] });
    }

    // Admin illustrations: list
    if (
      pathname === "/api/admin/dishes/bouillabaisse/illustrations" &&
      method === "GET"
    ) {
      return sendJson(res, 200, {
        dishId: pretendDish.id,
        slug: pretendDish.slug,
        jobs: state.jobs,
        approved: state.approved,
        generatorEnabled: false,
        autoAnnotateEnabled: true,
      });
    }

    // Admin illustrations: upload finished plate
    if (
      pathname === "/api/admin/dishes/bouillabaisse/illustrations/upload" &&
      method === "POST"
    ) {
      await readBody(req);
      state.uploadCounter += 1;
      const n = state.uploadCounter;
      const jobId = `job-pretend-${n}`;
      const mediaId = `media-pretend-${n}`;
      const job = {
        id: jobId,
        dishId: pretendDish.id,
        preparationKey: "default",
        status: "succeeded",
        provider: "antigravity",
        model: "nano-banana",
        aspectRatio: "4:3",
        assetMediaId: mediaId,
        approvedMediaId: null,
        previewUrl: `/media/pretend-plate-${n}.png`,
        brief: {
          scopeCaption: `Pretend archival plate #${n}`,
          altText: `Pretend alt text for plate #${n}`,
        },
        createdAt: "2026-12-25T12:00:00.000Z",
        errorMessage: null,
      };
      state.jobs.unshift(job);
      return sendJson(res, 200, { job, deduplicated: false, uploaded: true });
    }

    // Admin illustrations: approve job
    const approveMatch = pathname.match(
      /^\/api\/admin\/dishes\/bouillabaisse\/illustrations\/([^/]+)\/approve$/,
    );
    if (approveMatch && method === "POST") {
      const jobId = decodeURIComponent(approveMatch[1]);
      const raw = await readBody(req);
      const body = raw.length > 0 ? JSON.parse(raw.toString("utf8")) : {};
      const job = state.jobs.find((j) => j.id === jobId);
      if (!job) return sendJson(res, 404, { error: "Job not found" });
      job.approvedMediaId = job.assetMediaId;
      state.approved = {
        id: job.assetMediaId,
        mediaId: job.assetMediaId,
        storageKey: `pretend-plate-${job.id}.png`,
        width: 1200,
        height: 900,
        altText: body.altText || job.brief?.altText || "Pretend plate",
        scopeCaption:
          body.scopeCaption || job.brief?.scopeCaption || "Pretend plate",
      };
      return sendJson(res, 200, {
        approved: true,
        jobId,
        mediaId: job.assetMediaId,
        invalidatedPartCount: 0,
      });
    }

    // Admin illustrations: reject job
    const rejectMatch = pathname.match(
      /^\/api\/admin\/dishes\/bouillabaisse\/illustrations\/([^/]+)\/reject$/,
    );
    if (rejectMatch && method === "POST") {
      const jobId = decodeURIComponent(rejectMatch[1]);
      await readBody(req);
      const job = state.jobs.find((j) => j.id === jobId);
      if (!job) return sendJson(res, 404, { error: "Job not found" });
      job.status = "rejected";
      job.approvedMediaId = null;
      state.rejectedJobIds.push(jobId);
      return sendJson(res, 200, { rejected: true, jobId });
    }

    // Admin illustrations: update caption & alt text on approved media
    const patchTextMatch = pathname.match(
      /^\/api\/admin\/dishes\/bouillabaisse\/illustrations\/([^/]+)$/,
    );
    if (patchTextMatch && method === "PATCH") {
      const mediaId = decodeURIComponent(patchTextMatch[1]);
      const body = JSON.parse((await readBody(req)).toString("utf8"));
      if (!state.approved || state.approved.mediaId !== mediaId) {
        return sendJson(res, 404, { error: "approved_illustration_not_found" });
      }
      state.approved.scopeCaption = String(body.scopeCaption ?? "").trim();
      state.approved.altText = String(body.altText ?? "").trim();
      state.updatedTextPayloads.push({
        mediaId,
        scopeCaption: state.approved.scopeCaption,
        altText: state.approved.altText,
      });
      return sendJson(res, 200, {
        updated: true,
        mediaId,
        scopeCaption: state.approved.scopeCaption,
        altText: state.approved.altText,
      });
    }

    // Admin illustrations: get/save annotations
    const annMatch = pathname.match(
      /^\/api\/admin\/dishes\/bouillabaisse\/illustrations\/([^/]+)\/annotations$/,
    );
    if (annMatch && method === "GET") {
      const mediaId = decodeURIComponent(annMatch[1]);
      return sendJson(res, 200, {
        annotations: state.annotationsByMediaId.get(mediaId) ?? [],
      });
    }
    if (annMatch && method === "PUT") {
      const mediaId = decodeURIComponent(annMatch[1]);
      const body = JSON.parse((await readBody(req)).toString("utf8"));
      const anns = (body.annotations ?? []).map((a, idx) => ({
        id: `part-${idx + 1}`,
        number: a.number,
        xPct: String(a.xPct),
        yPct: String(a.yPct),
        label: a.label ?? null,
        labelZh: a.labelZh ?? null,
        whatItDoes: a.whatItDoes ?? null,
        componentRef: a.componentRef ?? "",
        citationId: a.citationId ?? null,
        assetVersion: "1",
        reviewState: "approved",
      }));
      state.annotationsByMediaId.set(mediaId, anns);
      state.savedPayloads.push(body.annotations ?? []);
      return sendJson(res, 200, {
        saved: anns.length,
        parts: anns.map((a) => ({ id: a.id, number: a.number })),
      });
    }

    // Admin illustrations: auto-annotate
    const autoMatch = pathname.match(
      /^\/api\/admin\/dishes\/bouillabaisse\/illustrations\/([^/]+)\/auto-annotate$/,
    );
    if (autoMatch && method === "POST") {
      await readBody(req);
      return sendJson(res, 200, {
        provider: "pretend-vision",
        model: "pretend-vision-1",
        annotations: [
          {
            number: 1,
            xPct: 25,
            yPct: 40,
            label: "Saffron broth",
            labelZh: null,
            whatItDoes: "Carries the saffron and fennel aromatics.",
            componentRef: "saffron",
            citationId: null,
          },
          {
            number: 2,
            xPct: 70,
            yPct: 55,
            label: "Poached scorpionfish",
            labelZh: null,
            whatItDoes: "Traditional firm rockfish cut.",
            componentRef: "scorpionfish",
            citationId: null,
          },
        ],
      });
    }

    // Pretend media images
    if (pathname.startsWith("/media/")) {
      res.writeHead(200, { "content-type": "image/png" });
      res.end(PRETEND_PNG);
      return;
    }

    // Static files from apps/web/dist/
    let filePath = join(distDir, pathname);
    try {
      const s = await stat(filePath);
      if (s.isDirectory()) filePath = join(filePath, "index.html");
    } catch {
      if (!extname(pathname)) {
        filePath = join(distDir, pathname, "index.html");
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
      res.end(`Not found: ${pathname}`);
    }
  });

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}`, state };
}

async function runSafetyGuardSelfTest(browser, baseUrl) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const blocked = [];
  await installLoopbackGuard(page, blocked);
  await page.goto(`${baseUrl}/admin/`, { waitUntil: "domcontentloaded" });

  const outcome = await page.evaluate(async () => {
    try {
      await fetch("https://example.invalid/canary-must-be-blocked");
      return "UNEXPECTED_SUCCESS";
    } catch {
      return "BLOCKED";
    }
  });

  assert.equal(outcome, "BLOCKED", "External request must be blocked");
  assert.ok(
    blocked.some((u) => u.includes("example.invalid/canary-must-be-blocked")),
    `Loopback guard must record blocked external URL (got: ${JSON.stringify(blocked)})`,
  );
  await ctx.close();
  console.log(
    "  ✓ safety guard self-test: blocked non-127.0.0.1 request and recorded failure",
  );
}

async function main() {
  const t0 = Date.now();
  const args = process.argv.slice(2);
  const distIdx = args.indexOf("--dist");
  const distDir = resolve(
    distIdx >= 0 && args[distIdx + 1]
      ? args[distIdx + 1]
      : join(REPO, "apps", "web", "dist"),
  );

  if (!existsSync(distDir)) {
    console.error(`[admin-e2e] dist not found: ${distDir}`);
    process.exit(1);
  }

  const { server, baseUrl, state } = await startPretendAdminServer(distDir);
  const browser = await chromium.launch();
  const blockedExternal = [];
  const pageErrors = [];

  try {
    // 1. Prove the loopback safety guard blocks external requests
    await runSafetyGuardSelfTest(browser, baseUrl);

    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const page = await ctx.newPage();
    await installLoopbackGuard(page, blockedExternal, baseUrl);
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 2. /admin (Dashboard)
    await page.goto(`${baseUrl}/admin/`, { waitUntil: "networkidle" });
    await page.waitForSelector("h1", { timeout: 10_000 });
    const dashText = await page.locator("main").innerText();
    assert.ok(dashText.length > 20, "/admin dashboard should render content");
    console.log("  ✓ /admin dashboard rendered");

    // 3. /admin/dishes (Dish list + search)
    await page.goto(`${baseUrl}/admin/dishes/`, { waitUntil: "networkidle" });
    await page.getByText("Bouillabaisse").first().waitFor({ timeout: 10_000 });
    console.log("  ✓ /admin/dishes list rendered");

    // 4. /admin/translations (Translation review)
    await page.goto(`${baseUrl}/admin/translations/`, {
      waitUntil: "networkidle",
    });
    await page
      .getByRole("heading", { name: /Translations/i })
      .waitFor({ timeout: 10_000 });
    await page
      .getByText("Un guiso de pescado provenzal de Marsella.")
      .waitFor({ timeout: 10_000 });
    await page
      .getByText("A Provençal fish stew from Marseille.")
      .waitFor({ timeout: 10_000 });
    console.log(
      "  ✓ /admin/translations review surface rendered (row visible)",
    );

    // 4b. /admin/wanted (Search words without a dish)
    await page.goto(`${baseUrl}/admin/wanted/`, { waitUntil: "networkidle" });
    await page
      .getByRole("row", { name: /lasagna 2 4 Only similar names/ })
      .waitFor({ timeout: 10_000 });
    console.log("  ✓ /admin/wanted list rendered (row visible)");

    // 5. /admin/dishes/bouillabaisse (Full 7-step illustration workflow)
    await page.goto(`${baseUrl}/admin/dishes/bouillabaisse/`, {
      waitUntil: "networkidle",
    });

    // Step 5.1: Upload a finished plate
    const fileInput = page.locator('input[type="file"][accept*="image/png"]');
    await fileInput.waitFor({ timeout: 10_000 });
    await fileInput.setInputFiles({
      name: "pretend-plate-1.png",
      mimeType: "image/png",
      buffer: PRETEND_PNG,
    });
    const uploadBtn = page.getByRole("button", { name: "Upload plate" });
    await uploadBtn.click();
    await page.getByText(/Uploaded\./i).waitFor({ timeout: 10_000 });
    console.log("  ✓ step 1/8: upload plate");

    // Step 5.2: Approve the uploaded plate
    const approveBtn = page.getByRole("button", { name: "Approve" }).first();
    await approveBtn.click();
    await page.getByText(/Approved\./i).waitFor({ timeout: 10_000 });
    console.log("  ✓ step 2/8: approve plate");

    // Step 5.2b: Edit caption and alt text on the already-approved plate
    const approvedCaptionInput = page.getByLabel("Approved scope caption", {
      exact: true,
    });
    const approvedAltInput = page.getByLabel(
      "Approved description for screen readers (alt text)",
      { exact: true },
    );
    await approvedCaptionInput.waitFor({ timeout: 5_000 });
    await approvedCaptionInput.fill(
      "Edited scope caption for the live approved plate.",
    );
    await approvedAltInput.fill(
      "Edited alt text describing the live approved plate.",
    );
    await page
      .getByRole("button", { name: "Save caption and alt text" })
      .click();
    await page
      .getByText(/Saved caption and alt text\./i)
      .waitFor({ timeout: 10_000 });
    assert.equal(
      state.updatedTextPayloads.length,
      1,
      "PATCH illustration text must be called once",
    );
    assert.equal(
      state.updatedTextPayloads[0].scopeCaption,
      "Edited scope caption for the live approved plate.",
    );
    assert.equal(
      state.updatedTextPayloads[0].altText,
      "Edited alt text describing the live approved plate.",
    );
    console.log("  ✓ step 3/8: edit approved caption and alt text");

    // Step 5.3: Auto-place markers
    const autoBtn = page.getByRole("button", { name: /Auto-place markers/i });
    await autoBtn.click();
    await page.getByText(/Auto-placed 2 marker/i).waitFor({ timeout: 10_000 });
    console.log("  ✓ step 4/8: auto-place markers");

    // Step 5.4: Move Marker 1 by clicking on the stage
    const marker1Btn = page.getByRole("button", { name: /^Marker 1/ });
    await marker1Btn.click();
    const stage = page.locator('figure[aria-label*="Click to place a marker"]');
    const box = await stage.boundingBox();
    assert.ok(
      box && box.width > 10 && box.height > 10,
      "Marker stage must have non-zero bounds",
    );
    // Click near 45% x, 30% y (distinct from initial 25%, 40%)
    await page.mouse.click(box.x + box.width * 0.45, box.y + box.height * 0.3);
    console.log("  ✓ step 5/8: move marker on plate");

    // Step 5.5: Edit Marker 1 text
    const markerFields = page.locator(".admin-illustration-fields");
    const labelInput = markerFields.getByLabel("Name", { exact: true });
    await labelInput.waitFor({ timeout: 5_000 });
    await labelInput.fill("Saffron-fennel broth (edited)");
    console.log("  ✓ step 6/8: edit marker text");

    // Step 5.6: Save the markers
    const saveBtn = page.getByRole("button", { name: /Save the markers/i });
    await saveBtn.click();
    await page.getByText(/Saved 2 marker/i).waitFor({ timeout: 10_000 });
    assert.equal(
      state.savedPayloads.length,
      1,
      "PUT annotations must be called once",
    );
    const savedM1 = state.savedPayloads[0].find((m) => m.number === 1);
    assert.ok(savedM1, "Saved payload must contain Marker 1");
    assert.equal(
      savedM1.label,
      "Saffron-fennel broth (edited)",
      "Saved Marker 1 must carry edited text",
    );
    assert.ok(
      Math.abs(savedM1.xPct - 25) > 5,
      `Marker 1 xPct should have moved from 25 (got ${savedM1.xPct})`,
    );
    console.log(
      `  ✓ step 7/8: save markers (Marker 1 moved to ${savedM1.xPct}%, ${savedM1.yPct}% with edited text)`,
    );

    // Step 5.7: Upload a second plate and Reject it
    await fileInput.setInputFiles({
      name: "pretend-plate-2.png",
      mimeType: "image/png",
      buffer: PRETEND_PNG,
    });
    await uploadBtn.click();
    await page.getByText(/Uploaded\./i).waitFor({ timeout: 10_000 });
    const rejectBtn = page.getByRole("button", { name: "Reject" }).first();
    await rejectBtn.click();
    await page.getByText(/Rejected\./i).waitFor({ timeout: 10_000 });
    assert.equal(
      state.rejectedJobIds.length,
      1,
      "Reject endpoint must be called once",
    );
    console.log("  ✓ step 8/8: reject plate");

    await ctx.close();

    assert.equal(
      blockedExternal.length,
      0,
      `Blocked ${blockedExternal.length} non-127.0.0.1 request(s): ${blockedExternal.join(", ")}`,
    );
    assert.equal(
      pageErrors.length,
      0,
      `Uncaught page error(s): ${pageErrors.join(" | ")}`,
    );

    const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(
      `\n[admin-e2e] PASS in ${elapsedSec}s (0 external requests, 0 page errors)`,
    );
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error("\n[admin-e2e] FAILED:", err);
  process.exit(1);
});
