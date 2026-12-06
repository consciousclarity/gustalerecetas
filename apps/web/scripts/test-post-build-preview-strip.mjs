#!/usr/bin/env node
/**
 * A PRODUCTION BUILD MUST EMIT NO PREVIEW FIXTURES.
 *
 * WHY THIS IS SEPARATE
 * --------------------
 * `src/pages/preview/` holds DEMO pages: a labelled fixture that proves
 * the anatomy explorer works on a second drawing. `public/preview/`
 * holds its images.
 *
 * They are development aids. A demo page on the live site is a page
 * about a dish that is NOT in the encyclopedia, published under the
 * site's own origin, carrying content that was never verified. It is
 * also a page that says "this is a preview fixture" -- on a site where
 * every other page is content, a page that says it is not content is
 * a page that has to be explained.
 *
 * So `post-build.mjs` strips `dist/preview/` on every build.
 *
 * WHAT THIS TEST DOES
 * -------------------
 * It runs the REAL `post-build.mjs` against a workspace whose dist
 * contains the preview fixtures, and asserts:
 *
 *   - a NORMAL build emits ZERO files under dist/preview/;
 *   - the fixtures' IMAGES are gone too, not just their pages;
 *   - `GUSTALE_KEEP_PREVIEW=1` keeps them, for the local build that
 *     wants to look at them;
 *   - the fixtures are stripped even when the build is INCOMPLETE --
 *     the "refuse to prune a partial dist" guard is about the DISH
 *     pages, and a broken build must not also ship a demo page.
 *
 * USAGE
 * -----
 *   node apps/web/scripts/test-post-build-preview-strip.mjs
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));

/**
 * A workspace with a dist that contains the preview fixtures, plus
 * enough dish pages to pass the completeness floor.
 */
function makeWorkspace({
  dishCount = 25,
  withPreview = true,
  strayPreview = null,
} = {}) {
  const ws = mkdtempSync(join(tmpdir(), "post-build-preview-"));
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

  const dishes = join(webDir, "dist", "dishes");
  mkdirSync(dishes, { recursive: true });
  for (let i = 0; i < dishCount; i++) {
    const slug = join(dishes, `dish-${i}`);
    mkdirSync(slug, { recursive: true });
    writeFileSync(join(slug, "index.html"), "<html></html>");
  }

  if (withPreview) {
    // The page AND its image, because the failure mode is the IMAGE
    // surviving while the page is gone.
    const page = join(webDir, "dist", "preview", "field-guide", "bibimbap");
    mkdirSync(page, { recursive: true });
    writeFileSync(join(page, "index.html"), "<html>the fixture</html>");

    const asset = join(
      webDir,
      "dist",
      "preview",
      "field-guide",
      "bibimbap-preview",
    );
    mkdirSync(asset, { recursive: true });
    writeFileSync(join(asset, "anatomy.jpg"), "not really a jpeg");
  }

  // A STRAY fixture -- a `preview` directory somewhere OTHER than
  // dist/preview/, which is where it really lands when a build copies
  // a public/ subdirectory into a path of its own.
  //
  // It is named by the caller, so the test can prove the strip does
  // not depend on a hardcoded list of names.
  if (strayPreview) {
    const stray = join(webDir, "dist", strayPreview);
    mkdirSync(stray, { recursive: true });
    writeFileSync(join(stray, "fixture.bin"), "not really anything");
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
      out += d.toString();
    });
    proc.stderr.on("data", (d) => {
      out += d.toString();
    });
    proc.on("close", (code) => resolve({ code, out }));
  });
}

/**
 * EVERY FILE under a directory, recursively.
 *
 * The assertion is about FILES, not about the directory's existence: a
 * build that leaves an empty `dist/preview/` behind has still shipped
 * the path, and a crawler that finds it will see a 200 on it.
 */
function filesUnder(dir) {
  const found = [];
  const walk = (d) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) {
        walk(p);
      } else {
        found.push(p.slice(dir.length + 1));
      }
    }
  };
  walk(dir);
  return found;
}

const failures = [];
function check(name, fn) {
  try {
    fn();
    console.log(`  ok   ${name}`);
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
    console.log(`  FAIL ${name}`);
    console.log(`       ${err.message}`);
  }
}

// ── 1. A normal build emits ZERO preview files ───────────────────────────
{
  const { ws, webDir } = makeWorkspace();
  const { code, out } = await runPostBuild(ws, { PUBLIC_DOMAIN: "geo" });
  const previewDir = join(webDir, "dist", "preview");

  check("a normal build exits 0", () => {
    assert.equal(code, 0, `exit ${code}\n${out}`);
  });
  check("a normal build emits ZERO files under dist/preview/", () => {
    const files = filesUnder(previewDir);
    assert.deepEqual(
      files,
      [],
      `dist/preview/ still holds ${files.length} file(s): ${files.join(", ")}`,
    );
  });
  check("a normal build says it stripped them", () => {
    assert.match(out, /stripped the preview fixtures/);
  });
  rmSync(ws, { recursive: true, force: true });
}

// ── 1b. A STRAY fixture with ANY name is stripped ───────────────────────
//
// Some Astro configurations copy a public/ directory's contents to the
// dist root, so a fixture can survive the removal of dist/preview/ --
// as a stray somewhere under it.
//
// The strip used to remove a HARDCODED list of file names, so a
// fixture added later could be shipped to production because nobody
// remembered to add its name to the list. This case uses a name that
// has never been in any list, which is the point.
{
  const { ws, webDir } = makeWorkspace({
    strayPreview: join("media", "preview", "phase-d-a-fixture-nobody-listed"),
  });
  const { code, out } = await runPostBuild(ws, { PUBLIC_DOMAIN: "geo" });
  const strayDir = join(
    webDir,
    "dist",
    "media",
    "preview",
    "phase-d-a-fixture-nobody-listed",
  );

  check("a build with a stray fixture exits 0", () => {
    assert.equal(code, 0, `exit ${code}\n${out}`);
  });
  check("a stray fixture with an unlisted name is stripped", () => {
    const files = filesUnder(strayDir);
    assert.deepEqual(
      files,
      [],
      `a stray preview file survived: ${files.join(", ")}`,
    );
  });
  check("the strip says it removed the stray", () => {
    assert.match(out, /removed a stray preview fixture/);
  });
  rmSync(ws, { recursive: true, force: true });
}

// ── 2. The OPT-IN keeps them ─────────────────────────────────────────────
{
  const { ws, webDir } = makeWorkspace();
  const { code, out } = await runPostBuild(ws, {
    PUBLIC_DOMAIN: "geo",
    GUSTALE_KEEP_PREVIEW: "1",
  });
  const previewDir = join(webDir, "dist", "preview");

  check("GUSTALE_KEEP_PREVIEW=1 exits 0", () => {
    assert.equal(code, 0, `exit ${code}\n${out}`);
  });
  check("GUSTALE_KEEP_PREVIEW=1 keeps the fixture page", () => {
    const files = filesUnder(previewDir);
    assert.ok(
      files.some((f) => f.endsWith(join("bibimbap", "index.html"))),
      `the fixture page is gone: ${files.join(", ")}`,
    );
  });
  check("GUSTALE_KEEP_PREVIEW=1 keeps the fixture image", () => {
    const files = filesUnder(previewDir);
    assert.ok(
      files.some((f) => f.endsWith("anatomy.jpg")),
      `the fixture image is gone: ${files.join(", ")}`,
    );
  });
  check("GUSTALE_KEEP_PREVIEW=1 says it kept them", () => {
    assert.match(out, /keeping the preview fixtures/);
  });
  rmSync(ws, { recursive: true, force: true });
}

// ── 3. An INCOMPLETE build strips them anyway ────────────────────────────
{
  // Two dishes is below the floor of 20, so post-build REFUSES to
  // prune. That refusal is about the DISH pages: a partial build is
  // not shipped.
  //
  // But a broken build must not also ship a DEMO PAGE. The fixtures
  // are not part of the site's content, so their presence or absence
  // says nothing about whether the build is complete, and leaving them
  // in a failed build would put a fixture into a dist that some
  // deployment might still pick up.
  const { ws, webDir } = makeWorkspace({ dishCount: 2 });
  const { out } = await runPostBuild(ws, { PUBLIC_DOMAIN: "geo" });
  const previewDir = join(webDir, "dist", "preview");

  check("an incomplete build still emits ZERO preview files", () => {
    const files = filesUnder(previewDir);
    assert.deepEqual(
      files,
      [],
      `dist/preview/ still holds ${files.length} file(s): ${files.join(", ")}`,
    );
  });
  check("the incomplete build still refused to prune the dishes", () => {
    // The refusal must still have happened -- this test is about the
    // fixtures being separate from it, not about it going away.
    assert.match(out, /REFUSING to prune/);
  });
  rmSync(ws, { recursive: true, force: true });
}

// ── 4. A build with no fixtures in it is fine ────────────────────────────
{
  const { ws } = makeWorkspace({ withPreview: false });
  const { code, out } = await runPostBuild(ws, { PUBLIC_DOMAIN: "geo" });

  check("a build with no fixtures exits 0", () => {
    assert.equal(code, 0, `exit ${code}\n${out}`);
  });
  check("a build with no fixtures says so", () => {
    assert.match(out, /no preview fixtures in dist\/ to strip/);
  });
  rmSync(ws, { recursive: true, force: true });
}

console.log("");
if (failures.length > 0) {
  console.log(`FAILED (${failures.length}):`);
  for (const f of failures) {
    console.log(`  - ${f}`);
  }
  process.exit(1);
}
console.log("OK: the preview fixtures never reach a production build.");
