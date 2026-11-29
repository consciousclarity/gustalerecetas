#!/usr/bin/env node
/**
 * The post-build SECTION floors must be able to FAIL.
 *
 * WHY THIS IS SEPARATE
 * --------------------
 * `post-build.mjs` has a completeness floor for the DISH pages: a
 * partial build is refused before it is shipped. It has a floor per
 * SECTION too -- sources, places, recipes -- and this covers those.
 *
 * The hole they close is real. `sources/[id].astro`'s `getStaticPaths`
 * used to return `[]` when GET /api/sources failed, so the build baked
 * ZERO source pages (240 on the live site) and reported success. The
 * dish floor passed -- the dishes WERE complete -- and the site shipped
 * with every /sources/<id> URL 404'ing.
 *
 * The same class of failure is possible for the places and the recipes,
 * whose INDEX pages soft-fail by design: a failed GET /api/places
 * leaves the place directory empty, and a failed GET /api/recipes
 * leaves the recipe hub empty. The index pages keep their banners -- the
 * owner asked for those to stay -- and the FLOOR is what stops the site
 * shipping with a whole section hollowed out.
 *
 * WHAT THIS TEST DOES
 * -------------------
 * It runs the REAL post-build.mjs against a workspace with a
 * controlled dist and a controlled API, and asserts, for EACH section:
 *
 *   - the floor FIRES when the API says there are pages and the dist
 *     has fewer;
 *   - the floor STAYS QUIET when the dist has them all;
 *   - the floor STAYS QUIET when the API reports NONE, because a
 *     section with no pages is a legitimate state;
 *   - the floor STAYS QUIET when the API cannot be reached, because
 *     then the count is UNKNOWN, not zero;
 *   - ALLOW_PARTIAL=1 downgrades the refusal to a warning.
 *
 * AND IT PROVES THE DISTINCT-SLUG RULE, which is the subtle one:
 * Astro emits ONE page per distinct slug, and the live places list
 * holds two duplicate slugs, so a count of LIST ENTRIES would fire on
 * every healthy build.
 *
 * USAGE
 * -----
 *   node apps/web/scripts/test-post-build-section-floors.mjs
 */
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = fileURLToPath(new URL(".", import.meta.url));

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

/**
 * The sections the floors cover, and how their API responses look.
 *
 * `distinct` is the number of DISTINCT slugs the API reports. The
 * `entries` is the raw list length, which is LARGER when the list
 * holds duplicate slugs -- which is the case the floors must survive.
 */
const SECTIONS = [
  {
    section: "sources",
    path: "/api/sources",
    listKey: "sources",
    entries: 4,
    distinct: 4,
    make: (i) => ({ id: `src-${i}`, title: `Source ${i}` }),
    pageName: (i) => `src-${i}`,
  },
  {
    section: "places",
    path: "/api/places",
    listKey: "places",
    entries: 6,
    distinct: 4, // two duplicate slugs, as the live data has
    make: (i) =>
      i < 4
        ? { slug: `place-${i}`, name: `Place ${i}` }
        : { slug: `place-${i - 4}`, name: `Place ${i - 4} (again)` },
  },
  {
    section: "recipes",
    path: "/api/recipes",
    listKey: "recipes",
    entries: 3,
    distinct: 3,
    make: (i) => ({ slug: `recipe-${i}`, title: `Recipe ${i}` }),
  },
];

function makeWorkspace({ dishCount, pageCounts }) {
  const ws = mkdtempSync(join(tmpdir(), "post-build-sections-"));
  const webDir = join(ws, "apps", "web");
  mkdirSync(join(webDir, "scripts"), { recursive: true });
  cpSync(
    join(scriptDir, "post-build.mjs"),
    join(webDir, "scripts", "post-build.mjs"),
  );

  // The repo-root scripts/ dir, where the sitemap generator lives.
  mkdirSync(join(ws, "scripts"), { recursive: true });
  writeFileSync(
    join(ws, "scripts", "generate_sitemaps.mjs"),
    [
      "// A generator that succeeds.",
      "console.log('[generate_sitemaps] simulated success');",
      "process.exit(0);",
    ].join("\n"),
  );

  // A dist with enough dish directories to pass the DISH floor.
  const dishes = join(webDir, "dist", "dishes");
  mkdirSync(dishes, { recursive: true });
  for (let i = 0; i < dishCount; i++) {
    const slug = join(dishes, `dish-${i}`);
    mkdirSync(slug, { recursive: true });
    writeFileSync(join(slug, "index.html"), "<html></html>");
  }

  // The section directories, with the given number of PAGES.
  for (const [section, count] of Object.entries(pageCounts)) {
    const dir = join(webDir, "dist", section);
    mkdirSync(dir, { recursive: true });
    // Every section has its index page.
    writeFileSync(join(dir, "index.html"), "<html></html>");
    for (let i = 0; i < count; i++) {
      const page = join(dir, `${section}-${i}`);
      mkdirSync(page, { recursive: true });
      writeFileSync(join(page, "index.html"), "<html></html>");
    }
  }

  return { ws, webDir };
}

function runPostBuild(ws, env = {}) {
  return new Promise((resolve) => {
    const proc = spawn(
      process.execPath,
      [join(ws, "apps", "web", "scripts", "post-build.mjs")],
      { cwd: ws, env: { ...process.env, ...env } },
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

/** An API that reports the given entries per section. */
async function startApi(counts) {
  const server = createServer((req, res) => {
    for (const spec of SECTIONS) {
      if (req.url.startsWith(spec.path)) {
        const n = counts[spec.section] ?? 0;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            [spec.listKey]: Array.from({ length: n }, (_, i) => spec.make(i)),
            total: n,
          }),
        );
        return;
      }
    }
    if (req.url.startsWith("/api/dishes")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ dishes: [], total: 0 }));
      return;
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, port: server.address().port };
}

/** The dist's page counts for a healthy build: every section complete. */
function completeCounts() {
  const counts = {};
  for (const spec of SECTIONS) counts[spec.section] = spec.distinct;
  return counts;
}

console.log("=== the post-build section floors ===");

// ── 1. each section, broken one at a time ────────────────────────────────
for (const spec of SECTIONS) {
  const counts = completeCounts();
  counts[spec.section] = 1; // the API says one page
  const { server, port } = await startApi(counts);
  try {
    const pageCounts = completeCounts();
    pageCounts[spec.section] = 0; // ...but the dist has none
    const { ws } = makeWorkspace({ dishCount: 25, pageCounts });
    const r = await runPostBuild(ws, {
      PUBLIC_API_BASE: `http://127.0.0.1:${port}`,
    });
    check(
      `the ${spec.section} floor refuses a build whose ${spec.section} pages are missing`,
      r.code !== 0,
      `exit=${r.code} -- the site would ship with a hollow ${spec.section} section`,
    );
    check(
      `...and names ${spec.section}`,
      r.out.includes(spec.section),
      r.out.slice(0, 300),
    );
    rmSync(ws, { recursive: true, force: true });
  } finally {
    server.close();
  }
}

// ── 2. a complete build passes ───────────────────────────────────────────
{
  const { server, port } = await startApi(completeCounts());
  try {
    const { ws } = makeWorkspace({
      dishCount: 25,
      pageCounts: completeCounts(),
    });
    const r = await runPostBuild(ws, {
      PUBLIC_API_BASE: `http://127.0.0.1:${port}`,
    });
    check(
      "a complete build passes",
      r.code === 0,
      `exit=${r.code} ${r.out.slice(0, 300)}`,
    );
    for (const spec of SECTIONS) {
      check(
        `...and says the ${spec.section} look complete`,
        new RegExp(`the ${spec.section} look complete`).test(r.out),
        r.out.slice(0, 400),
      );
    }
    rmSync(ws, { recursive: true, force: true });
  } finally {
    server.close();
  }
}

// ── 3. the DISTINCT-SLUG rule ────────────────────────────────────────────
//
// The places list holds duplicate slugs: 6 entries, 4 distinct. The
// build bakes 4 pages. A floor that compared the page count to the
// LIST LENGTH would fire on that healthy build.
{
  const places = SECTIONS.find((s) => s.section === "places");
  const { server, port } = await startApi({
    sources: 0,
    places: places.entries, // 6 ENTRIES
    recipes: 0,
  });
  try {
    const { ws } = makeWorkspace({
      dishCount: 25,
      pageCounts: { sources: 0, places: places.distinct, recipes: 0 },
    });
    const r = await runPostBuild(ws, {
      PUBLIC_API_BASE: `http://127.0.0.1:${port}`,
    });
    check(
      "a section whose list holds DUPLICATE slugs still passes",
      r.code === 0,
      `exit=${r.code} -- the floor compared pages to LIST ENTRIES, not to distinct slugs. ${r.out.slice(0, 300)}`,
    );
    rmSync(ws, { recursive: true, force: true });
  } finally {
    server.close();
  }
}

// ── 4. a section with no pages is legitimate ────────────────────────────
{
  const { server, port } = await startApi({
    sources: 0,
    places: 0,
    recipes: 0,
  });
  try {
    const { ws } = makeWorkspace({
      dishCount: 25,
      pageCounts: { sources: 0, places: 0, recipes: 0 },
    });
    const r = await runPostBuild(ws, {
      PUBLIC_API_BASE: `http://127.0.0.1:${port}`,
    });
    check(
      "a build with no pages in any section passes",
      r.code === 0,
      `exit=${r.code} ${r.out.slice(0, 300)}`,
    );
    rmSync(ws, { recursive: true, force: true });
  } finally {
    server.close();
  }
}

// ── 5. an unreachable API does not fail the build ────────────────────────
{
  const { ws } = makeWorkspace({
    dishCount: 25,
    pageCounts: { sources: 0, places: 0, recipes: 0 },
  });
  const r = await runPostBuild(ws, {
    // A port nothing listens on.
    PUBLIC_API_BASE: "http://127.0.0.1:1",
  });
  check(
    "an unreachable API does not fail the build",
    r.code === 0,
    `exit=${r.code} ${r.out.slice(0, 300)}`,
  );
  check(
    "...and says the floors were skipped",
    /floor is skipped/i.test(r.out),
    r.out.slice(0, 400),
  );
  rmSync(ws, { recursive: true, force: true });
}

// ── 6. ALLOW_PARTIAL=1 downgrades the refusal ────────────────────────────
{
  const counts = completeCounts();
  counts.sources = 2;
  const { server, port } = await startApi(counts);
  try {
    const pageCounts = completeCounts();
    pageCounts.sources = 0;
    const { ws } = makeWorkspace({ dishCount: 25, pageCounts });
    const r = await runPostBuild(ws, {
      PUBLIC_API_BASE: `http://127.0.0.1:${port}`,
      ALLOW_PARTIAL: "1",
    });
    check(
      "ALLOW_PARTIAL=1 downgrades the refusal to a warning",
      r.code === 0 && /WARNING/i.test(r.out),
      `exit=${r.code} ${r.out.slice(0, 300)}`,
    );
    rmSync(ws, { recursive: true, force: true });
  } finally {
    server.close();
  }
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
