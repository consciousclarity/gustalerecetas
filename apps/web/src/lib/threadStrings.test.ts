/**
 * THE THREAD'S COPY AND ITS COLOURS -- the tests.
 *
 * TWO THINGS ARE PINNED HERE.
 *
 *   1. SABI'S LINES. Sabi may guide the way and admit what is not
 *      known. She may NOT state a fact -- no digit, no date, no
 *      place, no ranking -- and she may not exceed SABI.md's 25 words.
 *      A Sabi line is an INTERFACE string, and this is the test that
 *      keeps it one.
 *
 *   2. THE MAP'S COLOURS. A MapLibre paint property cannot be
 *      `var()`, so it carries a literal. The literal is the TOKEN's
 *      value, and this test reads `tokens.json` and asserts they
 *      match -- so a token that moves does not leave the map behind.
 *
 * SELF-CONTAINED: every fixture is IN THIS FILE.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  THREAD_SABI_NO_PLACE,
  THREAD_SABI_NO_POINT,
  THREAD_SABI_STORY,
  THREAD_SHARED_IDEA_NOTE,
  THREAD_SKIP_STORY_LABEL,
  threadGlanceCaption,
  threadSabiNoMovement,
  threadSabiRecordedMovement,
} from "./threadStrings.ts";

// `src/lib/` -> `src/` -> `web/` -> `apps/` -> the repo root.
const repo = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

// ─── SABI'S LIMITS ───────────────────────────────────────────────────────

/**
 * THE WORDS OF A LINE.
 */
function words(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

/**
 * EVERY SABI LINE IN THE FILE.
 *
 * The lines that are FUNCTIONS are exercised through them, because a
 * function's output depends on its arguments -- and a function's
 * output is what the reader reads.
 */
const SABI_LINES: Array<[string, string]> = [
  ["THREAD_SABI_STORY", THREAD_SABI_STORY],
  ["THREAD_SABI_NO_POINT", THREAD_SABI_NO_POINT],
  ["THREAD_SABI_NO_PLACE", THREAD_SABI_NO_PLACE],
  ["threadSabiNoMovement", threadSabiNoMovement("Singapore", "Thailand")],
  ["threadSabiNoMovement (no places)", threadSabiNoMovement(null, null)],
  ["threadSabiRecordedMovement", threadSabiRecordedMovement("Singapore")],
  ["threadSabiRecordedMovement (no place)", threadSabiRecordedMovement(null)],
];

test("no Sabi line is longer than SABI.md's 25 words", () => {
  for (const [name, line] of SABI_LINES) {
    assert.ok(
      words(line).length <= 25,
      `${name} is ${words(line).length} words: ${line}`,
    );
  }
});

test("no Sabi line states a digit", () => {
  // A digit is a fact: a year, a count, a ranking. Sabi does not
  // state facts.
  for (const [name, line] of SABI_LINES) {
    assert.ok(!/\d/.test(line), `${name} carries a digit: ${line}`);
  }
});

test("no Sabi line shouts", () => {
  for (const [name, line] of SABI_LINES) {
    assert.ok(!line.includes("!"), `${name} carries an exclamation: ${line}`);
  }
});

test("Sabi speaks in the first person", () => {
  // SABI.md §3: Sabi is first person. The lines that admit an unknown
  // say "I" or "I'll".
  for (const [name, line] of SABI_LINES) {
    assert.ok(
      /\bI\b|\bI'll\b|\bI'm\b/.test(line),
      `${name} is not first person: ${line}`,
    );
  }
});

test("the gap line names the two places it is about", () => {
  const line = threadSabiNoMovement("Singapore", "Thailand");
  assert.ok(line.includes("Singapore"));
  assert.ok(line.includes("Thailand"));
});

test("the gap line works when a place has no name", () => {
  const line = threadSabiNoMovement(null, null);
  assert.ok(line.length > 0);
  assert.ok(words(line).length <= 25);
});

// ─── THE PAGE'S OWN LINES ────────────────────────────────────────────────

test("the note says a resemblance never becomes an arrow", () => {
  assert.ok(
    THREAD_SHARED_IDEA_NOTE.includes("resemblance never becomes an arrow"),
  );
});

test("the skip link says what it does", () => {
  assert.equal(THREAD_SKIP_STORY_LABEL, "Skip the story, show the list");
});

// ─── THE CAPTION ─────────────────────────────────────────────────────────

test("the caption is the number and the place", () => {
  assert.equal(threadGlanceCaption(4, "Singapore"), "4 · Singapore");
  assert.equal(threadGlanceCaption(4, null), "4");
});

// ─── THE MAP'S COLOURS ───────────────────────────────────────────────────

/**
 * THE TOKENS, AS THEY ARE.
 *
 * `tokens.json` is keyed by the CSS VARIABLE NAME, and a token's value
 * may be a plain string or an object with a `value`.
 */
/**
 * THE TOKEN, FROM ITS GROUP.
 *
 * `tokens.json` is NESTED BY GROUP, and a token can appear in more
 * than one: `--accent` is the GEO theme's terracotta in the `color`
 * group and the RECIPES theme's green in `recipesTheme`. So the group
 * is named, and a token that is not in that group is a failure rather
 * than a silent walk to some other group's value.
 */
function tokenValue(group: string, name: string): string {
  const raw = JSON.parse(
    readFileSync(join(repo, "docs", "design", "tokens.json"), "utf8"),
  ) as Record<string, Record<string, unknown>>;
  const found = raw[group]?.[name];
  assert.ok(found, `the token ${name} is not in the group ${group}`);
  const value =
    typeof found === "string"
      ? found
      : ((found as { value?: string } | undefined)?.value ?? "");
  assert.ok(value, `the token ${name} has no value`);
  return value;
}

/**
 * THE MAP ISLAND, AS TEXT.
 *
 * A MapLibre paint property cannot be `var()`, so the map's colours
 * are literals -- and a literal is a raw value that can drift from
 * the token it copies.
 *
 * The island is a `.tsx`, and Node's test runner cannot import one --
 * so the file is READ and its declarations are checked as text. That
 * is what the atlas's own colour test does, and it has the same
 * virtue: it checks the constant the island actually ships.
 */
const islandSource = readFileSync(
  join(repo, "apps", "web", "src", "components", "ThreadMapIsland.tsx"),
  "utf8",
);

function islandConstant(name: string): string {
  const match = islandSource.match(
    new RegExp(`export const ${name} = "([^"]+)"`),
  );
  assert.ok(match, `the island does not declare ${name}`);
  return match[1] as string;
}

test("the map's accent IS the accent token", () => {
  assert.equal(
    islandConstant("THREAD_MAP_ACCENT"),
    tokenValue("color", "--accent"),
  );
});

test("the map's ink IS the ink token", () => {
  assert.equal(islandConstant("THREAD_MAP_INK"), tokenValue("color", "--ink"));
});

test("the map's paper IS the bg token", () => {
  assert.equal(islandConstant("THREAD_MAP_BG"), tokenValue("color", "--bg"));
});

/*
   THE MAP READS THE FEATURE STATE IN ITS PAINT, NEVER IN A FILTER.

   MapLibre does NOT support `feature-state` in a layer filter. Its
   style-spec says so, and the map says it at runtime:

     layers.outline.filter: "feature-state" data expressions are not
     supported with filters.

   And the failure is SILENT from the reader's side: the layers are
   NOT created, the map draws its basemap, and the reader sees a map
   with identical pins and no active step -- and a test that counts
   marks passes, because the marks are there.

   So the rule is pinned here, in the test that reads the island:
   `feature-state` may appear in the PAINT, and NOT in a `filter`.
*/
test("the map never filters on the feature state", () => {
  const filters = islandSource.match(/filter:\s*\[[^\]]*\]/g) ?? [];
  for (const filter of filters) {
    assert.ok(
      !filter.includes("feature-state"),
      `a layer filter reads the feature state, which MapLibre does not support: ${filter}`,
    );
  }
});

test("the map's active mark is driven by the feature state in its paint", () => {
  // The PAINT carries the switch: the radius grows and the colour
  // changes with the state.
  assert.match(
    islandSource,
    /"circle-radius":\s*\[\s*"case",[\s\S]{0,120}?"feature-state"/,
  );
  assert.match(
    islandSource,
    /"circle-color":\s*\[\s*"case",[\s\S]{0,120}?"feature-state"/,
  );
});

test("the map has ONE marks layer, not two", () => {
  // Two layers would need a filter to tell them apart, and the
  // filter cannot read the feature state.
  const markLayers =
    islandSource.match(/id: "thread-steps-[a-z-]+",\s*\n\s*type: "circle"/g) ??
    [];
  assert.equal(
    markLayers.length,
    1,
    `the map has ${markLayers.length} circle layers; it should have one`,
  );
});
