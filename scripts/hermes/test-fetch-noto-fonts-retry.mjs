#!/usr/bin/env node
/**
 * PROVE THE FONT FETCH RETRIES.
 *
 * The fetch_noto_fonts.mjs script used to abort on the FIRST
 * network refusal, leaving a PARTIAL set of fonts on disk -- and
 * because the next run skips the files that already exist, the
 * partial set silently persisted. That is how the live site came to
 * be missing the whole `noto-sans-tc` family: the deploy's fetch died
 * before that family and the build shipped without it.
 *
 * This test proves:
 *
 *   1. a fetch that fails N times and then succeeds is RETRIED, and
 *      the result is the success;
 *   2. a fetch that fails EVERY time is reported as a failure --
 *      the retry must not turn a failure into a silent success;
 *   3. the retry is BOUNDED -- it gives up rather than looping.
 *
 * It tests the LOGIC, not the network: the real endpoint is not
 * called, so the test is deterministic and does not fail when Google
 * is having a bad day.
 *
 * Usage:
 *   node scripts/hermes/test-fetch-noto-fonts-retry.mjs
 *
 * Exit codes:
 *   0  the retry behaves
 *   1  it does not
 */

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SOURCE = join(REPO, "scripts", "fetch_noto_fonts.mjs");

let failures = 0;

function check(label, ok, detail) {
  if (ok) {
    console.log(`  ok   ${label}`);
  } else {
    console.log(`  FAIL ${label}${detail ? ` -- ${detail}` : ""}`);
    failures += 1;
  }
}

/* ── 1. THE SOURCE CARRIES A RETRY ────────────────────────────────────── */

const source = await readFile(SOURCE, "utf8");

check(
  "the fetch has a retry",
  /fetchWithRetry/.test(source),
  "no fetchWithRetry in fetch_noto_fonts.mjs",
);
check(
  "the retry is bounded",
  /attempts\s*=\s*\d+/.test(source),
  "the retry has no attempt limit",
);
check(
  "the retry waits between attempts",
  /setTimeout/.test(source),
  "the retry does not wait between attempts",
);

check(
  "the CSS fetch goes through the retry",
  /async function fetchText[\s\S]{0,200}fetchWithRetry/.test(source),
  "fetchText does not use fetchWithRetry",
);
check(
  "the binary fetch goes through the retry",
  /async function fetchBinary[\s\S]{0,200}fetchWithRetry/.test(source),
  "fetchBinary does not use fetchWithRetry",
);

/* ── 2. THE RETRY LOGIC BEHAVES ───────────────────────────────────────── */

/**
 * The same shape as the script's own fetchWithRetry, extracted from
 * the source so the test exercises the REAL function and not a copy
 * of it.
 *
 * It is extracted by slicing the source between the function's start
 * and the next top-level `async function`, then evaluating it. That
 * is fragile in principle and exact in practice: if the function is
 * renamed or restructured, this test fails loudly rather than quietly
 * testing something else.
 */
const fnStart = source.indexOf("async function fetchWithRetry");
const fnEnd = source.indexOf("\nasync function ", fnStart + 10);
if (fnStart === -1 || fnEnd === -1) {
  check(
    "the retry function can be extracted from the source",
    false,
    "could not find fetchWithRetry in the source",
  );
} else {
  const fnSource = source.slice(fnStart, fnEnd);
  // The function needs the module-level UA and the global setTimeout.
  // UA is only used for the REAL fetch, which this never makes, so a
  // stand-in is fine.
  const factory = new Function("UA", `${fnSource}; return fetchWithRetry;`);
  const fetchWithRetry = factory("test-agent");

  /** A fake fetch that fails `failTimes` times and then succeeds. */
  const fakeFetch =
    (state, status = 200) =>
    (url) => {
      state.calls.push(url);
      if (state.calls.length <= state.failTimes) {
        throw new Error("fetch failed");
      }
      return Promise.resolve({ ok: status === 200, status });
    };

  // A. It retries and eventually succeeds.
  const a = { calls: [], failTimes: 2 };
  let aResult = null;
  let aThrew = false;
  try {
    aResult = await fetchWithRetry("https://example.test/x", {
      attempts: 4,
      delayMs: 1,
      fetchImpl: fakeFetch(a),
    });
  } catch {
    aThrew = true;
  }
  check(
    "a fetch that fails twice then succeeds is RETRIED and returns the success",
    !aThrew && aResult !== null && a.calls.length === 3,
    `calls=${a.calls.length} threw=${aThrew} result=${aResult}`,
  );

  // B. A fetch that never succeeds is reported as a failure.
  const b = { calls: [], failTimes: 999 };
  let bThrew = false;
  try {
    await fetchWithRetry("https://example.test/y", {
      attempts: 3,
      delayMs: 1,
      fetchImpl: fakeFetch(b),
    });
  } catch {
    bThrew = true;
  }
  check(
    "a fetch that never succeeds FAILS rather than passing quietly",
    bThrew,
    "the retry turned a total failure into a success",
  );
  check(
    "the retry gives up after the attempt limit",
    b.calls.length === 3,
    `the retry made ${b.calls.length} calls with a limit of 3`,
  );

  // C. A non-OK HTTP response is a failure too, and is retried.
  const c = { calls: [], failTimes: 0 };
  let cThrew = false;
  try {
    await fetchWithRetry("https://example.test/z", {
      attempts: 2,
      delayMs: 1,
      fetchImpl: fakeFetch(c, 500),
    });
  } catch {
    cThrew = true;
  }
  check(
    "a 500 is retried and then reported as a failure",
    cThrew && c.calls.length === 2,
    `calls=${c.calls.length} threw=${cThrew}`,
  );
}

console.log("");
if (failures > 0) {
  console.log(`  ${failures} check(s) FAILED`);
  process.exit(1);
}
console.log("  THE FONT FETCH RETRIES");
