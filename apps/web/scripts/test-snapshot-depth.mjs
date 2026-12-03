#!/usr/bin/env node
/**
 * The snapshot fetcher must fetch the DEPTH sections, and must FAIL CLOSED
 * when the API's depth route is broken.
 *
 * THE BUG THIS GUARDS
 * -------------------
 * `/api/dishes/<slug>/depth` returns the five depth sections: culture,
 * venues, the name trail, the stories and the anatomy. The dish page
 * renders them.
 *
 * The fetcher never fetched it, and the mock never served it. So in a
 * snapshot-mode build EVERY dish's depth fetch 404'd, the page logged
 *
 *     the depth fetch failed -- the depth sections will not render:
 *     ApiError: GET /api/dishes/<slug>/depth failed (404)
 *
 * and the build SUCCEEDED. The `b44983c` deploy baked 16,349 pages with
 * every depth section missing from every dish, and reported success.
 *
 * That is the failure mode this test guards: a page that renders
 * NOTHING and a build that reports SUCCESS. There is no signal anywhere
 * that the content is missing, because the page cannot tell "this dish
 * has no depth" from "the fetch failed" -- the API answers 200 with
 * empty sections for a dish that genuinely has no depth.
 *
 * So the fetcher must:
 *
 *   1. FETCH the depth sections, and put them in the snapshot.
 *   2. FAIL CLOSED when the depth route is broken -- a 5xx, or a 404.
 *      A broken depth route must stop the run, not bake a site with no
 *      depth sections and call it green.
 *
 * USAGE
 * -----
 *     node apps/web/scripts/test-snapshot-depth.mjs
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const FETCHER = join(HERE, "fetch-live-snapshot.mjs");
const MOCK = join(HERE, "mock-api.mjs");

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

// The depth payload. The shape matters: the page reads these five keys.
const DEPTH_BODY = {
  dish: { slug: "d1" },
  culture: [{ id: "c1", name: "A custom" }],
  venues: { today: [{ id: "v1", name: "A hall" }], history: [] },
  nameTrail: [{ id: "n1", name: "A name" }],
  stories: [{ id: "s1", headline: "A story" }],
  anatomy: { media: [], parts: [{ id: "p1", name: "A part" }] },
};

const state = { failDepth: false, depthMode: "ok" };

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

  if (path === "/api/recipes") {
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
      return json(res, 200, obj);
    }
    if (path === p) {
      return json(res, 200, obj);
    }
  }

  if (path.endsWith("/depth")) {
    if (state.depthMode === "500") return json(res, 500, { error: "boom" });
    if (state.depthMode === "404")
      return json(res, 404, { error: "not_found" });
    return json(res, 200, DEPTH_BODY);
  }
  if (path.endsWith("/journey"))
    return json(res, 200, { beats: [], lineages: [], status: "gap" });
  if (path.endsWith("/atlas")) return json(res, 200, { concepts: [] });

  if (path.startsWith("/api/dishes/")) {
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
  const tmp = mkdtempSync(join(tmpdir(), "gustale-snapshot-depth-test-"));
  const out = join(tmp, "snap.json");
  const cache = join(tmp, "cache.json");

  try {
    console.log("=== the snapshot fetcher's depth tests ===");

    // ── 1. the healthy run captures the depth ─────────────────────────
    const r1 = await runFetcher(out, cache, port);
    check(
      "a healthy run exits 0",
      r1.code === 0,
      `rc=${r1.code} ${r1.stderr.slice(0, 300)}`,
    );
    const snap = readSnapshot(out);
    check(
      "the snapshot carries a depth block",
      Boolean(snap?.depth),
      "the snapshot has no `depth` key",
    );
    check(
      "the depth block is per dish",
      Boolean(snap?.depth?.d1) && Boolean(snap?.depth?.d2),
      `the depth keys are ${JSON.stringify(Object.keys(snap?.depth ?? {}))}`,
    );
    check(
      "the depth payload is the API's, unchanged",
      snap?.depth?.d1?.culture?.[0]?.name === "A custom",
      "the depth payload was not stored as fetched",
    );
    check(
      "all five depth sections are carried",
      ["culture", "venues", "nameTrail", "stories", "anatomy"].every(
        (k) => k in (snap?.depth?.d1 ?? {}),
      ),
      `the sections are ${JSON.stringify(Object.keys(snap?.depth?.d1 ?? {}))}`,
    );
    check(
      "the log says the depths were captured",
      /depths captured/.test(r1.stdout),
      "the log does not mention the depths",
    );

    // ── 2. a BROKEN depth route must fail the run ──────────────────────
    //
    // This is the case that used to bake a site with every depth
    // section missing and report success. The snapshot must NOT be
    // rewritten with the broken run's content.
    state.depthMode = "500";
    const r2 = await runFetcher(out, cache, port);
    check(
      "a depth route that 500s exits NON-ZERO",
      r2.code !== 0,
      `the fetcher exited ${r2.code} -- the site would be baked with every depth section missing`,
    );
    check(
      "the failure names the depth fetch",
      /depth/i.test(r2.stderr) || /depth/i.test(r2.stdout),
      "the error does not mention the depth fetch",
    );
    check(
      "the failure says the depth sections are not optional",
      /not optional/i.test(r2.stderr) || /NOT optional/i.test(r2.stdout),
      "the error does not explain the decision",
    );
    const snapAfter = readSnapshot(out);
    check(
      "the snapshot was NOT rewritten with the broken run's content",
      snapAfter?.depth?.d1?.culture?.[0]?.name === "A custom",
      "the snapshot changed",
    );

    // ── 3. a depth route that 404s must ALSO fail ─────────────────────
    //
    // The mock had no /depth route at all, which is a 404. That is the
    // exact failure the b44983c deploy had: 1,438 dishes, all 404, and
    // a green build.
    state.depthMode = "404";
    const r3 = await runFetcher(out, cache, port);
    check(
      "a depth route that 404s exits NON-ZERO",
      r3.code !== 0,
      `the fetcher exited ${r3.code} -- this is the exact failure the b44983c deploy had`,
    );

    // ── 4. and the healthy run still works afterwards ──────────────────
    state.depthMode = "ok";
    const r4 = await runFetcher(out, cache, port);
    check(
      "a healthy run still works after the failures",
      r4.code === 0,
      `rc=${r4.code} ${r4.stderr.slice(0, 300)}`,
    );
  } finally {
    server.close();
    rmSync(tmp, { recursive: true, force: true });
  }

  console.log();
  console.log(
    `=== the snapshot fetcher's depth tests: ${PASSED.length} passed, ${FAILED.length} failed`,
  );
  for (const f of FAILED) console.log(`    !! ${f}`);
  return FAILED.length ? 1 : 0;
}

process.exit(await main());
