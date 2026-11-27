#!/usr/bin/env node
/**
 * The post-build SOURCES floor must be able to FAIL.
 *
 * WHY THIS IS SEPARATE
 * --------------------
 * `post-build.mjs` has a completeness floor for the DISH pages: a
 * partial build is refused before it is shipped. It had no equivalent
 * for the SOURCE pages, and that is the hole this closes.
 *
 * `sources/[id].astro`'s `getStaticPaths` used to return `[]` when
 * GET /api/sources failed, so the build baked ZERO source pages (240
 * on the live site) and reported success. The dish floor passed -- the
 * dishes WERE complete -- and the site shipped with every
 * /sources/<id> URL 404'ing.
 *
 * Nothing in the pipeline could see it: the sitemap is generated from
 * the routes that exist, so a sitemap with no source URLs is not a
 * mismatch, it is just smaller.
 *
 * WHAT THIS TEST DOES
 * -------------------
 * It runs the REAL post-build.mjs against a workspace whose dist has
 * a controlled number of dish and source directories, and an API that
 * reports a controlled number of published sources. It asserts:
 *
 *   - the floor FIRES when the API says there are sources and the dist
 *     has fewer than that;
 *   - the floor STAYS QUIET when the dist has them all;
 *   - the floor STAYS QUIET when the API reports NO sources, because a
 *     site with no published claims has no sources and that is
 *     correct;
 *   - the floor STAYS QUIET when the API cannot be reached, because
 *     then the count is unknown, not zero;
 *   - ALLOW_PARTIAL=1 downgrades the failure to a warning.
 *
 * USAGE
 * -----
 *   node apps/web/scripts/test-post-build-sources-floor.mjs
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
 * A workspace with a controlled dist.
 *
 * The API's reported source count is set by the API server the case
 * starts, not here.
 */
function makeWorkspace({ dishCount, sourceCount }) {
  const ws = mkdtempSync(join(tmpdir(), "post-build-sources-"));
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

  // And the source directories.
  const sources = join(webDir, "dist", "sources");
  mkdirSync(sources, { recursive: true });
  for (let i = 0; i < sourceCount; i++) {
    const id = join(sources, `src-${i}`);
    mkdirSync(id, { recursive: true });
    writeFileSync(join(id, "index.html"), "<html></html>");
  }

  return { ws, webDir };
}

function runPostBuild(ws, env = {}) {
  return new Promise((resolve) => {
    const proc = spawn(
      process.execPath,
      [join(ws, "apps", "web", "scripts", "post-build.mjs")],
      {
        cwd: ws,
        env: { ...process.env, ...env },
      },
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

/** An API that reports a fixed number of published sources. */
async function startApi(total) {
  const server = createServer((req, res) => {
    if (req.url.startsWith("/api/sources")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          total,
          sources: Array.from({ length: total }, (_, i) => ({
            id: `s${i}`,
            title: `Source ${i}`,
          })),
        }),
      );
      return;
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

// ── the cases ────────────────────────────────────────────────────────────
console.log("=== the post-build sources floor ===");

{
  // 1. The API says 10 sources; the dist has 3. The floor MUST fire.
  const { server, port } = await startApi(10);
  try {
    const { ws } = makeWorkspace({
      dishCount: 25,
      sourceCount: 3,
    });
    const r = await runPostBuild(ws, {
      PUBLIC_API_BASE: `http://127.0.0.1:${port}`,
    });
    check(
      "the floor REFUSES a build whose source pages are missing",
      r.code !== 0,
      `exit=${r.code} -- the site would ship with every /sources/<id> URL 404-ing`,
    );
    check(
      "...and says why",
      /REFUSING to ship/i.test(r.out) && /source/i.test(r.out),
      r.out.slice(0, 300),
    );
    rmSync(ws, { recursive: true, force: true });
  } finally {
    server.close();
  }
}

{
  // 2. The API says 5 sources; the dist has 5. The floor must NOT fire.
  const { server, port } = await startApi(5);
  try {
    const { ws } = makeWorkspace({
      dishCount: 25,
      sourceCount: 5,
    });
    const r = await runPostBuild(ws, {
      PUBLIC_API_BASE: `http://127.0.0.1:${port}`,
    });
    check(
      "a complete build passes",
      r.code === 0,
      `exit=${r.code} ${r.out.slice(0, 300)}`,
    );
    check(
      "...and says the sources look complete",
      /sources look complete/i.test(r.out),
      r.out.slice(0, 300),
    );
    rmSync(ws, { recursive: true, force: true });
  } finally {
    server.close();
  }
}

{
  // 3. The API reports NO sources. That is a legitimate state -- a site
  //    with no published claims has no sources -- so the floor must NOT
  //    fire, and the build must succeed.
  const { server, port } = await startApi(0);
  try {
    const { ws } = makeWorkspace({
      dishCount: 25,
      sourceCount: 0,
    });
    const r = await runPostBuild(ws, {
      PUBLIC_API_BASE: `http://127.0.0.1:${port}`,
    });
    check(
      "a build with NO sources passes",
      r.code === 0,
      `exit=${r.code} ${r.out.slice(0, 300)}`,
    );
    rmSync(ws, { recursive: true, force: true });
  } finally {
    server.close();
  }
}

{
  // 4. The API cannot be reached. The count is UNKNOWN, not zero, so
  //    the floor must not fire.
  const { ws } = makeWorkspace({
    dishCount: 25,
    sourceCount: 0,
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
    "...and says the floor was skipped",
    /sources floor is skipped/i.test(r.out),
    r.out.slice(0, 300),
  );
  rmSync(ws, { recursive: true, force: true });
}

{
  // 5. ALLOW_PARTIAL=1 downgrades the refusal to a warning.
  const { server, port } = await startApi(10);
  try {
    const { ws } = makeWorkspace({
      dishCount: 25,
      sourceCount: 3,
    });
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
