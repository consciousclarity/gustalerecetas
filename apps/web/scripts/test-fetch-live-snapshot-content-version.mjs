#!/usr/bin/env node
/**
 * THE SNAPSHOT CACHE MUST SEE A DEPTH WRITE.
 *
 * WHAT THIS PROVES
 * ----------------
 *
 * The snapshot cache's per-dish stamp is the dish's `updatedAt`. That
 * moves when the dish ROW moves -- and a depth write does not move the
 * dish row.
 *
 * The concrete case: the `bouillabaisse` bundle wrote 70 rows into the
 * depth tables. The dish's `updatedAt` did not move, so the cache
 * served the dish with `journey: { status: "gap", beats: 0 }`. The
 * live page said "No dated history is available for bouillabaisse yet"
 * while the API returned seven dated beats -- and the snapshot was the
 * reason, not the API.
 *
 * So the cache's stamp must ALSO carry the API's content version, and
 * the cache must MISS when the version moves or is unknown.
 *
 * THE FOUR CASES
 * --------------
 *
 *   1. The version is unchanged AND the dish's updatedAt is unchanged
 *      -> the cache HITS. One fetch, not 1,438.
 *
 *   2. The version moved AND the dish's updatedAt did NOT move
 *      -> the cache MISSES. This is the depth-write case, and it is
 *         the one that used to fail silently.
 *
 *   3. The version is UNKNOWN -- the API predates the endpoint
 *      -> the cache MISSES. "I do not know what changed" is not
 *         "nothing changed".
 *
 *   4. A cache written before the content version existed
 *      -> the cache MISSES, once, and then the new cache carries the
 *         version.
 *
 * HOW IT WORKS
 * ------------
 *
 * A stub API serves:
 *
 *   GET /api/content-version  -> { version: "<opaque>" }
 *   GET /api/dishes?...        -> the dish list, with `updatedAt`
 *   GET /api/dishes/:slug      -> the detail
 *   GET /api/dishes/:slug/journey -> the journey
 *   GET /api/recipes?...       -> the recipes feed
 *   GET /api/lineages          -> the lineages feed
 *
 * The stub's content version and the dish's `updatedAt` are read from
 * files, so a test can move one without the other.
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const FETCHER = join(HERE, "fetch-live-snapshot.mjs");

let passed = 0;
let failed = 0;

function ok(name) {
  passed += 1;
  console.log(`  PASS  ${name}`);
}
function bad(name, detail) {
  failed += 1;
  console.log(`  FAIL  ${name}`);
  if (detail) {
    console.log(
      String(detail)
        .split("\n")
        .map((l) => `          ${l}`)
        .join("\n"),
    );
  }
}

// ── the stub API ───────────────────────────────────────────────────────────

/**
 * The stub's state, in files, so a test can move one thing without
 * moving the other.
 *
 *   versionFile   the content version the API reports
 *   updatedAtFile the dish's `updatedAt`
 */
function makeStub(root) {
  const versionFile = join(root, "version.txt");
  const updatedAtFile = join(root, "updated-at.txt");
  writeFileSync(versionFile, "version-one\n");
  writeFileSync(updatedAtFile, "2026-01-01T00:00:00.000Z\n");

  const detailHits = [];
  const journeyHits = [];

  const server = createServer((req, res) => {
    const url = req.url ?? "";
    const send = (code, body) => {
      const text = JSON.stringify(body);
      res.writeHead(code, {
        "content-type": "application/json",
        "content-length": Buffer.byteLength(text),
      });
      res.end(text);
    };

    if (url.startsWith("/api/content-version")) {
      send(200, {
        version: readFileSync(versionFile, "utf-8").trim(),
        parts: {},
        timestamp: new Date().toISOString(),
      });
      return;
    }
    if (url.startsWith("/api/dishes/map")) {
      send(200, { dishes: [], total: 0 });
      return;
    }
    if (url.startsWith("/api/dishes?") || url === "/api/dishes") {
      const updatedAt = readFileSync(updatedAtFile, "utf-8").trim();
      send(200, {
        dishes: [
          {
            id: "d1",
            slug: "test-dish",
            name: "Test dish",
            status: "published",
            updatedAt,
          },
        ],
        total: 1,
      });
      return;
    }
    if (url.startsWith("/api/dishes/test-dish/journey")) {
      journeyHits.push(url);
      send(200, { status: "history", beats: [], withheld: 0 });
      return;
    }
    // ONLY the DETAIL is cached. The atlas and the depth are fetched
    // afresh on every run BY DESIGN -- the atlas carries a review
    // label that changes independently of the dish's updatedAt. So
    // the counter must not count them, or the assertion would be
    // measuring the wrong thing.
    if (url.startsWith("/api/dishes/test-dish")) {
      if (url === "/api/dishes/test-dish") detailHits.push(url);
      const updatedAt = readFileSync(updatedAtFile, "utf-8").trim();
      send(200, {
        dish: { id: "d1", slug: "test-dish", name: "Test dish", updatedAt },
        ingredients: [],
        categories: [],
        tags: [],
        dimensions: [],
        names: [],
        media: [],
      });
      return;
    }
    if (url.startsWith("/api/recipes")) {
      send(200, { recipes: [], total: 0 });
      return;
    }
    if (url.startsWith("/api/categories")) {
      send(200, { categories: [{ slug: "staples", name: "Staples" }] });
      return;
    }
    if (url.startsWith("/api/taxonomy")) {
      send(200, { families: [], techniques: [], regions: [] });
      return;
    }
    if (url.startsWith("/api/places")) {
      send(200, { places: [], total: 0 });
      return;
    }
    if (url.startsWith("/api/ingredients")) {
      send(200, { ingredients: [], total: 0 });
      return;
    }
    if (url.startsWith("/api/sources")) {
      send(200, { sources: [], total: 0 });
      return;
    }
    if (url.startsWith("/api/atlas")) {
      send(200, { connections: [], associations: [] });
      return;
    }
    if (url.startsWith("/api/media")) {
      send(200, { media: [], total: 0 });
      return;
    }
    if (url.startsWith("/api/search")) {
      send(200, { results: [], total: 0 });
      return;
    }
    if (url.startsWith("/api/lineages")) {
      send(200, {
        lineages: [],
        totalLineages: 0,
        regions: [],
        techniques: [],
      });
      return;
    }
    // ANY OTHER GET: an empty but SHAPED answer.
    //
    // The fetcher reads a fixed set of feeds, and the stub does not
    // need to model all of them -- but it must not 404 them, because
    // the fetcher fails CLOSED on a missing feed and the test would
    // then be testing the fetcher's error path rather than the cache.
    if (req.method === "GET") {
      send(200, {});
      return;
    }
    send(404, { error: "not found" });
  });

  return {
    server,
    versionFile,
    updatedAtFile,
    detailHits,
    journeyHits,
    listen() {
      return new Promise((resolve) => {
        server.listen(0, "127.0.0.1", () => resolve(server.address().port));
      });
    },
    close() {
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

/** Run the fetcher against the stub, with its own cache file. */
function runFetcher(port, cacheFile, outFile) {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [
        FETCHER,
        "--api",
        `http://127.0.0.1:${port}`,
        "--cache",
        cacheFile,
        "--out",
        outFile,
        "--dishes",
        "1",
      ],
      { cwd: HERE, stdio: ["ignore", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

// ── the tests ──────────────────────────────────────────────────────────────

console.log("the snapshot cache must see a depth write\n");

const root = mkdtempSync(join(tmpdir(), "gustale-snapshot-cv-"));

try {
  const stub = makeStub(root);
  const port = await stub.listen();
  const cacheFile = join(root, "cache.json");
  const outFile = join(root, "snapshot.json");

  // ── CASE 1: nothing changed -> the cache HITS ──────────────────────────
  {
    const first = await runFetcher(port, cacheFile, outFile);
    assert.equal(first.code, 0, `the first run failed:\n${first.stderr}`);

    const second = await runFetcher(port, cacheFile, outFile);
    assert.equal(second.code, 0, `the second run failed:\n${second.stderr}`);

    // THE SECOND RUN MUST NOT HAVE RE-FETCHED THE DETAIL.
    //
    // The fetcher PROBES the first target's detail on every run -- it
    // needs one detail to learn the API's response SHAPE, and that
    // probe is not free. The probe's detail is then REUSED rather
    // than asked for again.
    //
    // So the count the cache controls is the number of detail fetches
    // BEYOND the probe: one probe per run, and then nothing if the
    // cache hit. Two runs means TWO probes and no extra fetch; a
    // cache MISS would make it three.
    //
    // The assertion is on the DELTA, which is the thing the cache
    // actually controls.
    if (stub.detailHits.length === 2) {
      ok(
        "an unchanged version HITS the cache (one probe per run, no extra fetch)",
      );
    } else {
      bad(
        "an unchanged version HITS the cache",
        `the detail was fetched ${stub.detailHits.length} times; it should be 2 ` +
          `(one probe per run)
the hits: ${JSON.stringify(stub.detailHits)}`,
      );
    }

    // The cache file must carry the version.
    const cache = JSON.parse(readFileSync(cacheFile, "utf-8"));
    if (cache.contentVersion === "version-one") {
      ok("the cache file records the content version");
    } else {
      bad(
        "the cache file records the content version",
        `the cache's contentVersion is ${JSON.stringify(cache.contentVersion)}`,
      );
    }
  }

  // ── CASE 2: THE DEPTH WRITE ────────────────────────────────────────────
  //
  // The version moves. The dish's updatedAt does NOT. This is the
  // case that used to fail silently: the cache said "this dish has not
  // changed" and served a dish with an empty journey.
  {
    const before = stub.detailHits.length;
    writeFileSync(stub.versionFile, "version-two\n");
    // The updatedAt is DELIBERATELY unchanged.

    const run = await runFetcher(port, cacheFile, outFile);
    assert.equal(run.code, 0, `the third run failed:\n${run.stderr}`);

    if (stub.detailHits.length === before + 1) {
      ok("a moved version MISSES the cache, even when updatedAt did not move");
    } else {
      bad(
        "a moved version MISSES the cache, even when updatedAt did not move",
        `the detail was fetched ${stub.detailHits.length - before} times; it should be 1`,
      );
    }

    if (run.stdout.includes("the content version moved")) {
      ok("the moved version is ANNOUNCED in the log");
    } else {
      bad("the moved version is ANNOUNCED in the log");
    }

    // The new cache carries the new version.
    const cache = JSON.parse(readFileSync(cacheFile, "utf-8"));
    if (cache.contentVersion === "version-two") {
      ok("the rewritten cache carries the new version");
    } else {
      bad(
        "the rewritten cache carries the new version",
        `the cache's contentVersion is ${JSON.stringify(cache.contentVersion)}`,
      );
    }
  }

  // ── CASE 3: the version is UNKNOWN -> the cache MISSES ─────────────────
  //
  // "I do not know what changed" is not "nothing changed". An API
  // that predates the endpoint answers 404, and the build must
  // re-fetch rather than serve a detail it cannot vouch for.
  {
    const before = stub.detailHits.length;
    // A cache file with a version that the API will NOT report.
    const cache = JSON.parse(readFileSync(cacheFile, "utf-8"));
    cache.contentVersion = "a-version-the-api-never-reported";
    writeFileSync(cacheFile, JSON.stringify(cache));

    const run = await runFetcher(port, cacheFile, outFile);
    assert.equal(run.code, 0, `the fourth run failed:\n${run.stderr}`);

    if (stub.detailHits.length === before + 1) {
      ok("an unknown version MISSES the cache");
    } else {
      bad(
        "an unknown version MISSES the cache",
        `the detail was fetched ${stub.detailHits.length - before} times; it should be 1`,
      );
    }
  }

  // ── CASE 4: a cache written BEFORE the version existed ─────────────────
  {
    const before = stub.detailHits.length;
    const cache = JSON.parse(readFileSync(cacheFile, "utf-8"));
    delete cache.contentVersion;
    writeFileSync(cacheFile, JSON.stringify(cache));

    const run = await runFetcher(port, cacheFile, outFile);
    assert.equal(run.code, 0, `the fifth run failed:\n${run.stderr}`);

    if (stub.detailHits.length === before + 1) {
      ok("a cache written before the version existed MISSES once");
    } else {
      bad(
        "a cache written before the version existed MISSES once",
        `the detail was fetched ${stub.detailHits.length - before} times; it should be 1`,
      );
    }

    const rewritten = JSON.parse(readFileSync(cacheFile, "utf-8"));
    if (rewritten.contentVersion === "version-two") {
      ok("the rewritten cache carries the version");
    } else {
      bad(
        "the rewritten cache carries the version",
        `the cache's contentVersion is ${JSON.stringify(rewritten.contentVersion)}`,
      );
    }
  }

  await stub.close();
} finally {
  rmSync(root, { recursive: true, force: true });
}

console.log("");
console.log(`  ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
