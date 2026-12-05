#!/usr/bin/env node
/**
 * The snapshot fetcher must FAIL CLOSED when the API is broken.
 *
 * THE BUG THIS GUARDS
 * -------------------
 * `fetch-live-snapshot.mjs` caches each dish's detail against the
 * dish's `updatedAt` PLUS the SHAPE of the API's response. The shape
 * comes from a PROBE -- one fetch of the first dish.
 *
 * When the probe failed, it swallowed the error and returned the shape
 * recorded in the PREVIOUS run's cache:
 *
 *     } catch (err) {
 *       log(`  WARN the shape probe for "${probeSlug}" failed: ...`);
 *       return cache.shape ?? null;
 *     }
 *
 * So a broken dish-detail API with a warm cache produced a build that
 * SUCCEEDED and served the PREVIOUS run's dishes -- a green deploy with
 * a stale site.
 *
 * The four blob endpoints were worse: their failures were caught and
 * logged as "keeping the previous value", when there was no previous
 * value at all. The blob was simply left `undefined`, which the mock
 * answers with a 404 -- so the atlas map baked with no dishes, the home
 * page with no featured dishes, and the hero KPIs as zero.
 *
 * WHAT THIS TEST DOES
 * -------------------
 * It runs the REAL fetcher against a mock API that starts healthy and
 * then breaks, and asserts that the fetcher EXITS NON-ZERO. Before the
 * fix it exited 0 with the previous run's content.
 *
 * USAGE
 * -----
 *     node apps/web/scripts/test-fetch-live-snapshot-fail-closed.mjs
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const FETCHER = join(HERE, "fetch-live-snapshot.mjs");

const PASSED = [];
const FAILED = [];

function check(name, condition, detail = "") {
  if (condition) {
    PASSED.push(name);
    console.log(`  PASS: ${name}`);
  } else {
    FAILED.push(`${name}${detail ? " — " + detail : ""}`);
    console.log(`  FAIL: ${name}${detail ? " — " + detail : ""}`);
  }
}

// ── the mock API ────────────────────────────────────────────────────────
const DISHES = [
  {
    slug: "d1",
    canonicalName: "Dish One",
    status: "published",
    updatedAt: "2026-01-01 00:00:00.000+00",
    contentType: "dish",
    id: "00000000-0000-0000-0000-000000000001",
  },
  {
    slug: "d2",
    canonicalName: "Dish Two",
    status: "published",
    updatedAt: "2026-01-01 00:00:00.000+00",
    contentType: "dish",
    id: "00000000-0000-0000-0000-000000000002",
  },
];

const state = { failDetail: false, failBlobs: false, failRecipes: false };

function json(res, code, obj) {
  const raw = JSON.stringify(obj);
  res.writeHead(code, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(raw),
  });
  res.end(raw);
}

const server = createServer((req, res) => {
  const path = req.url.split("?")[0];

  if (path === "/api/dishes") {
    return json(res, 200, {
      dishes: DISHES,
      total: DISHES.length,
      hasMore: false,
      limit: 100,
      offset: 0,
    });
  }

  // The RECIPES feed. The snapshot fetches it, and a missing one stops
  // the run -- so the stub has to serve it for the healthy path to be
  // healthy. (It was added to the fetcher in the same change that added
  // the mock's route; without this the healthy-run assertions failed
  // with "[snapshot] /api/recipes failed: HTTP 404".)
  if (path === "/api/recipes") {
    if (state.failRecipes) return json(res, 500, { error: "boom" });
    return json(res, 200, {
      recipes: [],
      limit: 100,
      offset: 0,
      total: 0,
      hasMore: false,
    });
  }

  const blobs = {
    "/api/dishes/map?limit=200": { dishes: [], count: 0 },
    "/api/dishes/featured": { dishes: [] },
    "/api/atlas/counts": { counts: {} },
    "/api/atlas/connections": { list: null, details: {} },
    "/api/categories": { categories: [] },
    "/api/lineages": { lineages: [], totalLineages: 0 },
    "/api/places": { places: [], count: 0 },
    "/api/ingredients": { ingredients: [], total: 0 },
  };
  for (const [p, obj] of Object.entries(blobs)) {
    if (path === p.split("?")[0] && p.includes("?")) {
      if (state.failBlobs) return json(res, 500, { error: "boom" });
      return json(res, 200, obj);
    }
    if (path === p) {
      if (state.failBlobs) return json(res, 500, { error: "boom" });
      return json(res, 200, obj);
    }
  }

  if (path.endsWith("/journey"))
    return json(res, 200, { beats: [], lineages: [], status: "gap" });
  if (path.endsWith("/atlas")) return json(res, 200, { concepts: [] });

  if (path.startsWith("/api/dishes/")) {
    if (state.failDetail) return json(res, 500, { error: "boom" });
    const slug = path.split("/")[3];
    return json(res, 200, {
      dish: { slug, name: slug },
      cover: null,
      media: [],
      dimensions: { family: "f" },
      ingredients: [],
    });
  }

  return json(res, 404, { error: "not_found" });
});

// ── running the fetcher ─────────────────────────────────────────────────
function runFetcher(out, cache, port) {
  return new Promise((resolve) => {
    const p = spawn(
      "node",
      [
        FETCHER,
        "--api",
        `http://127.0.0.1:${port}`,
        "--out",
        out,
        "--cache",
        cache,
        "--concurrency",
        "4",
      ],
      { cwd: HERE },
    );
    let stdout = "",
      stderr = "";
    p.stdout.on("data", (d) => {
      stdout += d;
    });
    p.stderr.on("data", (d) => {
      stderr += d;
    });
    p.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

function readSnapshot(out) {
  if (!existsSync(out)) return null;
  try {
    return JSON.parse(readFileSync(out, "utf-8"));
  } catch {
    return null;
  }
}

async function main() {
  if (!existsSync(FETCHER)) {
    console.log(`  FAIL: ${FETCHER} does not exist`);
    return 1;
  }

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const tmp = mkdtempSync(join(tmpdir(), "gustale-snapshot-test-"));
  const out = join(tmp, "snap.json");
  const cache = join(tmp, "cache.json");

  try {
    console.log("=== the snapshot fetcher's fail-closed tests ===");

    // ── 1. a healthy run works and writes a snapshot ────────────────────
    const r1 = await runFetcher(out, cache, port);
    check(
      "a healthy run exits 0",
      r1.code === 0,
      `rc=${r1.code} ${r1.stderr.slice(0, 200)}`,
    );
    const snap1 = readSnapshot(out);
    check("a healthy run writes the details", Boolean(snap1?.details?.d1));
    check("the cache is written", existsSync(cache));

    // ── 2. the BROKEN dish-detail route must fail the run ────────────────
    //
    // This is the case that used to exit 0 and serve the previous run's
    // content. The cache is warm: run 1 wrote it.
    state.failDetail = true;
    const r2 = await runFetcher(out, cache, port);
    check(
      "a broken dish-detail route exits NON-ZERO",
      r2.code !== 0,
      `the fetcher exited ${r2.code} -- the warm cache served the previous run's content`,
    );
    // THE FAILURE MUST NAME THE DISH.
    //
    // It used to name the SHAPE PROBE, because the probe was the one
    // request whose failure could be swallowed -- it fell back to the
    // previous run's shape, and every dish was then served from the
    // cache.
    //
    // There is no probe now. EVERY fetch is fetched, so every fetch
    // fails closed, and the failure names the dish it was fetching.
    // That is a better message: "the dish detail for d1 failed" is
    // what an operator needs, and the shape was never the point.
    check(
      "the failure names the dish it was fetching",
      // The mock has TWO dishes, so either one may be the one that
      // failed -- the pool races them. What matters is that the error
      // names the DISH, not a route.
      /the detail for "d\d+"/.test(r2.stderr) ||
        /the detail for "d\d+"/.test(r2.stdout),
      "the error does not say which dish failed",
    );
    const snap2 = readSnapshot(out);
    check(
      "the snapshot was NOT rewritten with stale content",
      snap2?.details?.d1?.dish?.name === "d1",
      "the snapshot changed",
    );
    check(
      "the error says it is NOT falling back to stale content",
      /NOT falling back/i.test(r2.stderr) ||
        /not falling back/i.test(r2.stdout) ||
        /does not serve/i.test(r2.stderr) ||
        /does not serve/i.test(r2.stdout) ||
        /no stale/i.test(r2.stderr) ||
        /no stale/i.test(r2.stdout),
      "the error does not explain the decision",
    );

    // ── 3. the broken BLOBS must fail the run ───────────────────────────
    state.failDetail = false;
    state.failBlobs = true;
    const r3 = await runFetcher(out, cache, port);
    check(
      "a broken blob endpoint exits NON-ZERO",
      r3.code !== 0,
      `the fetcher exited ${r3.code} -- the missing blob would be baked as a 404`,
    );
    check(
      "the failure names the blob endpoint",
      /\/api\//.test(r3.stderr) || /\/api\//.test(r3.stdout),
      "the error does not name the endpoint",
    );
    check(
      "the log no longer claims it kept the previous value",
      !/keeping the previous value/.test(r3.stdout),
      "the old, untrue message is still there",
    );

    // ── 3b. a broken RECIPES feed must fail the run ─────────────────────
    //
    // The recipes feed feeds a page, so a missing one is a 404 in the
    // built site -- and the recipes index page cannot tell an empty
    // catalogue from a failed fetch without it. So it fails closed,
    // exactly like the other blobs.
    //
    // `state.failBlobs` breaks every blob AND the recipes route, so
    // this is the same broken state. The check below is a separate
    // ASSERTION, not a separate state: it says the recipes route is
    // reachable in the healthy run and that its failure stops the run.
    state.failBlobs = false;
    const rHealthy = await runFetcher(out, cache, port);
    check(
      "a healthy run fetches the recipes feed",
      rHealthy.code === 0 && /recipes captured/.test(rHealthy.stdout),
      `rc=${rHealthy.code} -- the recipes feed was not captured`,
    );

    //
    // The blobs are fetched BEFORE the recipes feed, so `failBlobs`
    // would abort the run before the recipes route was ever reached.
    // The recipes guard is therefore tested on its own, with the blobs
    // healthy.
    state.failBlobs = false;
    state.failRecipes = true;
    const rRecipes = await runFetcher(out, cache, port);
    check(
      "a broken recipes feed exits NON-ZERO",
      rRecipes.code !== 0,
      `the fetcher exited ${rRecipes.code} -- the recipes page would be baked without its feed`,
    );
    check(
      "the failure names the recipes endpoint",
      /\/api\/recipes/.test(rRecipes.stderr) ||
        /\/api\/recipes/.test(rRecipes.stdout),
      "the error does not name the recipes endpoint",
    );

    // ── 4. and the healthy run still works afterwards ───────────────────
    state.failBlobs = false;
    state.failRecipes = false;
    const r4 = await runFetcher(out, cache, port);
    check(
      "a healthy run still works after the failures",
      r4.code === 0,
      `rc=${r4.code} ${r4.stderr.slice(0, 200)}`,
    );
  } finally {
    server.close();
    rmSync(tmp, { recursive: true, force: true });
  }

  console.log();
  console.log(
    `=== the snapshot fetcher's fail-closed tests: ${PASSED.length} passed, ${FAILED.length} failed`,
  );
  for (const f of FAILED) console.log(`    !! ${f}`);
  return FAILED.length ? 1 : 0;
}

process.exit(await main());
