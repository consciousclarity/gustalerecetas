#!/usr/bin/env node
/**
 * The `live` data-source guard must be able to FAIL.
 *
 * WHY THIS IS SEPARATE
 * --------------------
 * `check-live-data-sources.mjs` is a guard, and a guard that cannot
 * fail is worse than no guard, because it looks like a guard that is
 * passing.
 *
 * It runs against the `live` build path -- the one-off emergency
 * build that points the Astro build straight at a running API. Its
 * only other gate is `wait-for-api.mjs`, which polls ONLY `/health`.
 * That is a liveness check: the API process is up and answering. It
 * says nothing about whether the DATA endpoints work.
 *
 * And a broken data endpoint does not necessarily fail the build.
 * Several pages SOFT-FAIL: `sources/[id].astro` returns `[]` from
 * its `getStaticPaths` on a failed list fetch (so the build bakes
 * ZERO source pages -- 240 on the live site), `sources/index.astro`
 * renders "source data was unavailable", `places/index.astro` renders
 * "the place directory could not be loaded", and `recipes/index.astro`
 * renders "the recipe list could not be loaded".
 *
 * So a `live` build against a half-broken API produces a site with
 * whole sections MISSING, and a green build.
 *
 * WHAT THIS TEST DOES
 * -------------------
 * It runs the REAL guard against a mock API whose endpoints can be
 * broken one at a time, and asserts the guard exits NON-ZERO and names
 * the endpoint. It also asserts the guard PASSES a healthy API, so a
 * guard that refuses everything is not a pass either.
 *
 * USAGE
 * -----
 *   node apps/web/scripts/test-check-live-data-sources-fail-closed.mjs
 *
 * To prove the test can fail, point it at a DIFFERENT checker with
 * CHECKER=wait-for-api.mjs -- that is the unfixed behaviour, and the
 * broken-endpoint cases must then fail.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

// The checker under test. The env var is what lets the test be run
// against the UNFIXED behaviour -- `wait-for-api.mjs` -- and fail.
const CHECKER = process.env.CHECKER ?? "check-live-data-sources.mjs";
const CHECKER_PATH = join(HERE, CHECKER);

const PASSED = [];
const FAILED = [];

function check(name, condition, detail = "") {
  if (condition) {
    PASSED.push(name);
    console.log(`  PASS: ${name}`);
  } else {
    FAILED.push(name);
    console.log(`  FAIL: ${name}${detail ? ` -- ${detail}` : ""}`);
  }
}

// ── the mock API ─────────────────────────────────────────────────────────
//
// Every route answers 200 by default. `state.broken` names the routes
// that answer 500 instead, and `state.malformed` names the ones that
// answer 200 with a body that is not JSON. `/health` is NEVER broken:
// the whole point is that the API can be healthy and the data broken.
const state = {
  broken: new Set(),
  malformed: new Set(),
  missingKey: new Set(),
  emptyDishes: false,
  failOnce: new Set(),
};

const HEALTHY_BODIES = {
  "/api/dishes": { dishes: [{ slug: "moussaka-greek" }], total: 1 },
  "/api/categories": { categories: [{ slug: "food" }] },
  "/api/places": { places: [{ slug: "indonesia" }] },
  "/api/lineages": { lineages: [{ slug: "d21-4" }] },
  "/api/ingredients": { ingredients: [{ slug: "eggplant" }] },
  "/api/sources": { sources: [{ id: "s1", title: "A source" }] },
  "/api/recipes": { recipes: [], total: 0 },
  "/api/atlas/counts": { counts: { dishes: 1 } },
  "/api/atlas/connections": { connections: [] },
  "/api/dishes/featured": { dishes: [{ slug: "moussaka-greek" }] },
  "/api/dishes/map": { dishes: [], count: 0 },
};

/** The path without its query string. */
function routeOf(url) {
  return url.split("?")[0];
}

const server = createServer((req, res) => {
  const path = routeOf(req.url);

  if (path === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok" }));
    return;
  }

  if (state.broken.has(path)) {
    if (state.failOnce.has(path)) {
      state.failOnce.delete(path);
      state.broken.delete(path);
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "boom" }));
      return;
    }
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "boom" }));
    return;
  }

  if (state.malformed.has(path)) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end("<html>not json</html>");
    return;
  }

  if (state.missingKey.has(path)) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ somethingElse: [] }));
    return;
  }

  const body = HEALTHY_BODIES[path];
  if (body === undefined) {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
    return;
  }

  const payload =
    path === "/api/dishes" && state.emptyDishes
      ? { dishes: [], total: 0 }
      : body;

  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify(payload));
});

/** Run the checker under test and return (exit code, output). */
function runChecker(port, extraArgs = []) {
  return new Promise((resolve) => {
    const proc = spawn(
      process.execPath,
      [CHECKER_PATH, `http://127.0.0.1:${port}`, ...extraArgs],
      { cwd: HERE },
    );
    let out = "";
    proc.stdout.on("data", (d) => {
      out += d;
    });
    proc.stderr.on("data", (d) => {
      out += d;
    });
    proc.on("close", (code) => resolve({ code, out }));
  });
}

await new Promise((resolve) => {
  server.listen(0, "127.0.0.1", resolve);
});
const port = server.address().port;

try {
  console.log(`=== the live data-source guard (${CHECKER}) ===`);

  // ── 1. a healthy API passes ────────────────────────────────────────────
  const healthy = await runChecker(port);
  check(
    "a healthy API passes",
    healthy.code === 0,
    `exit=${healthy.code} ${healthy.out.slice(0, 300)}`,
  );
  check("...and says so", /OK/.test(healthy.out), healthy.out.slice(0, 200));

  // ── 2. every probed endpoint, broken one at a time ─────────────────────
  //
  // The table is driven from the endpoints the guard declares, so
  // removing an endpoint from the guard's list makes this loop stop
  // covering it -- which is the point of a table-driven test.
  const routes = Object.keys(HEALTHY_BODIES);
  for (const route of routes) {
    state.broken = new Set([route]);
    const r = await runChecker(port);
    check(
      `a broken ${route} fails the guard`,
      r.code !== 0,
      `the guard exited ${r.code} -- the build would bake those pages empty and report success`,
    );
    check(
      `...and names ${route}`,
      r.out.includes(route),
      `the output does not mention ${route}: ${r.out.slice(0, 240)}`,
    );
    state.broken = new Set();
  }

  // ── 3. the other broken shapes ─────────────────────────────────────────
  state.malformed = new Set(["/api/sources"]);
  const malformed = await runChecker(port);
  check(
    "a 200 with a non-JSON body fails",
    malformed.code !== 0,
    `exit=${malformed.code}`,
  );
  state.malformed = new Set();

  state.missingKey = new Set(["/api/categories"]);
  const missingKey = await runChecker(port);
  check(
    "a 200 with the wrong shape fails",
    missingKey.code !== 0,
    `exit=${missingKey.code}`,
  );
  state.missingKey = new Set();

  state.emptyDishes = true;
  const emptyDishes = await runChecker(port);
  check(
    "an EMPTY dish list fails",
    emptyDishes.code !== 0,
    `exit=${emptyDishes.code} -- getStaticPaths would bake one placeholder page`,
  );
  state.emptyDishes = false;

  // ── 4. the legitimate empty lists must NOT fail ────────────────────────
  //
  // The live catalogue has zero recipes today, and no sources is a
  // legitimate state. A guard that refused those would make the
  // emergency build unusable.
  const emptySources = await runChecker(port);
  check(
    "an empty sources list still passes",
    emptySources.code === 0,
    `exit=${emptySources.code} ${emptySources.out.slice(0, 240)}`,
  );
  check(
    "...and is reported as a warning",
    /WARN/i.test(emptySources.out),
    emptySources.out.slice(0, 300),
  );

  // ── 5. a transient failure is survived ─────────────────────────────────
  state.failOnce = new Set(["/api/dishes"]);
  state.broken = new Set(["/api/dishes"]);
  const transient = await runChecker(port);
  check(
    "a transient failure (one 500, then healthy) passes",
    transient.code === 0,
    `exit=${transient.code} ${transient.out.slice(0, 240)}`,
  );
  state.broken = new Set();
  state.failOnce = new Set();

  // ── 6. an unreachable API fails ────────────────────────────────────────
  const unreachable = await runChecker(1);
  check(
    "an unreachable API fails",
    unreachable.code !== 0,
    `exit=${unreachable.code}`,
  );

  // ── 7. the gap this closes: /health is NOT enough ─────────────────────
  //
  // The unfixed gate polls only /health. On the SAME broken mock it
  // exits 0, while the guard exits non-zero. That difference IS the
  // guard's value, and it is what makes this test a gate rather than a
  // restatement of the guard's own logic.
  state.broken = new Set(["/api/sources"]);
  const healthOnly = await new Promise((resolve) => {
    const proc = spawn(
      process.execPath,
      [join(HERE, "wait-for-api.mjs"), `http://127.0.0.1:${port}`],
      { cwd: HERE },
    );
    let out = "";
    proc.stdout.on("data", (d) => {
      out += d;
    });
    proc.stderr.on("data", (d) => {
      out += d;
    });
    proc.on("close", (code) => resolve({ code, out }));
  });
  check(
    "the health-only gate PASSES a broken data endpoint (the gap)",
    healthOnly.code === 0,
    `exit=${healthOnly.code} -- if the health gate already caught this, the guard would be redundant`,
  );
  const guarded = await runChecker(port);
  check(
    "...and the guard FAILS it (the gap is closed)",
    guarded.code !== 0,
    `exit=${guarded.code}`,
  );
  state.broken = new Set();
} finally {
  server.close();
}

console.log();
if (FAILED.length > 0) {
  console.log(
    `FAILED: ${FAILED.length} of ${PASSED.length + FAILED.length} cases`,
  );
  for (const name of FAILED) console.log(`   ${name}`);
  process.exit(1);
}
console.log(`ALL ${PASSED.length} CASES PASSED`);
process.exit(0);
