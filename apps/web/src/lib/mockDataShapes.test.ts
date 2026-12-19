/**
 * THE MOCK'S DATA SHAPES, AND THE THREAD STORY'S POINTS.
 *
 * THE RISK THIS FILE EXISTS TO CLOSE
 *
 * The web build runs against the MOCK, and the mock reads ONE DATA
 * SOURCE -- which is NOT always the same one:
 *
 *   1. `apps/web/scripts/mock-api-data.json` -- the committed CAPTURE.
 *      Its `map` is a FLAT ARRAY of dish records.
 *
 *   2. `apps/web/scripts/live-snapshot.json` -- the SNAPSHOT the
 *      production image build uses. Its `map` is the API's shape: an
 *      OBJECT with the dish list under `dishes`.
 *
 * So `DATA.map` has TWO shapes, and any code that reads it must
 * accept both. Code that reads only the array shape works perfectly
 * against the capture -- which is what every LOCAL build uses -- and
 * silently finds NOTHING against the snapshot, which is what the
 * PRODUCTION build uses.
 *
 * That is not a crash. It is a page that renders with no map marks and
 * no small multiples, on the production build only, while every local
 * test and every local screenshot looks perfect.
 *
 * AND IT HAPPENED. The thread page's step points were read from
 * `DATA.map` as an array, so the production build found no points,
 * every step claimed to have no coordinate, the small multiples
 * section was empty, and the build gate failed with:
 *
 *     /history/:slug carries the small multiples -- the thread page
 *     carries no small multiples
 *
 * -- a failure that appears only in the production build, and only
 * after the page had been reviewed and merged.
 *
 * THE RULE
 *
 * `DATA.map` is read in exactly ONE place -- `MAP`, at the top of
 * `mock-api.mjs` -- and everything else reads `MAP`. This test pins
 * that: it asserts that no other read of `DATA.map` exists, that the
 * normalisation accepts both shapes, and that the thread story's
 * steps get their points from the normalised list.
 *
 * It also asserts the same for the OTHER shape-dependent read: the
 * atlas's places, which had the same array-only assumption.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
/** The repo root, from this file at apps/web/src/lib/. */
const REPO = join(HERE, "..", "..", "..", "..");

const MOCK = join(REPO, "apps", "web", "scripts", "mock-api.mjs");
const CAPTURE = join(REPO, "apps", "web", "scripts", "mock-api-data.json");

const mockSource = readFileSync(MOCK, "utf8");

describe("the mock's data shapes", () => {
  it("reads DATA.map in exactly ONE place -- the normalisation", () => {
    // Every occurrence of `DATA.map` in the mock, with its line --
    // and only the CODE. A COMMENT that names `DATA.map` is prose
    // about the shape, and a check that counted prose would fail on
    // the very explanation of the bug.
    const reads = mockSource
      .split("\n")
      .map((line, index) => ({ line: index + 1, text: line }))
      .map((entry) => ({
        ...entry,
        // Strip a trailing line comment, so `DATA.map` in prose is not
        // a read of it.
        code: entry.text.replace(/\/\/.*$/, ""),
      }))
      // `DATA.map` EXACTLY -- not `DATA.mapMeta`, which is a different
      // key with a different shape and is not the list.
      .filter((entry) => /DATA\.map\b(?!Meta)/.test(entry.code));

    // The normalisation is the ONE place allowed to look at DATA.map:
    // it is the place that knows the two shapes differ.
    const normalisations = reads.filter(
      (entry) =>
        entry.text.includes("MAP_RAW = DATA.map") ||
        entry.text.includes("DATA.map ??") ||
        entry.text.includes("MAP_RAW"),
    );
    assert.ok(
      normalisations.length >= 1,
      "the mock has no normalisation of DATA.map -- so every reader of it must handle both shapes, and none of them do",
    );

    // And NOBODY ELSE may read it. Every other read would be a
    // second, divergent assumption about the shape -- which is
    // exactly what broke the production build.
    const others = reads.filter((entry) => !normalisations.includes(entry));
    assert.deepEqual(
      others.map((entry) => `line ${entry.line}: ${entry.text.trim()}`),
      [],
      "DATA.map is read outside the normalisation -- every such read is an array-only assumption that silently finds nothing against the snapshot",
    );
  });

  it("normalises BOTH shapes -- the flat array and the API's object", () => {
    // The normalisation must accept the capture's flat array.
    assert.match(
      mockSource,
      /Array\.isArray\(MAP_RAW\)\s*\?\s*MAP_RAW\s*:\s*\(?MAP_RAW\.dishes/,
      "the normalisation does not read DATA.map's two shapes",
    );

    // And the API's shape is the object with `dishes` -- so the
    // fallback MUST be `MAP_RAW.dishes`, not anything else.
    assert.match(
      mockSource,
      /MAP_RAW\.dishes\s*\?\?\s*\[\]/,
      "the normalisation's fallback is not the API's `dishes` list",
    );
  });

  it("gives the thread story's steps their point from the normalised list", () => {
    // The step's POINT comes from the map list. If the thread story
    // reads anything else, a dish that HAS a coordinate in the
    // snapshot comes back with none.
    const storyStart = mockSource.indexOf("function deriveThreadStory(");
    // The story's body, with its line comments stripped -- for the
    // same reason: the comment that explains the fix NAMES `DATA.map`,
    // and the check must not read that as a read.
    const story = mockSource
      .slice(storyStart, storyStart + 6000)
      .split("\n")
      .map((line) => line.replace(/\/\/.*$/, ""))
      .join("\n");
    assert.match(
      story,
      /for \(const item of MAP\)/,
      "the thread story does not read the normalised MAP for its steps' points",
    );
    assert.doesNotMatch(
      story,
      /DATA\.map/,
      "the thread story still reads DATA.map directly",
    );
  });

  it("gives the atlas's places their point from the normalised list", () => {
    // The same array-only assumption lived in the atlas's place
    // derivation. It is the same bug in a second place.
    const atlasStart = mockSource.indexOf("function deriveAtlasPlaces(");
    const atlas = mockSource
      .slice(atlasStart, atlasStart + 4000)
      .split("\n")
      .map((line) => line.replace(/\/\/.*$/, ""))
      .join("\n");
    assert.doesNotMatch(
      atlas,
      /Array\.isArray\(DATA\.map\)/,
      "the atlas's places still read DATA.map as an array only",
    );
  });
});

describe("the committed capture", () => {
  it("holds the FLAT ARRAY shape -- the legacy one", () => {
    const data = JSON.parse(readFileSync(CAPTURE, "utf8")) as {
      map: unknown;
    };
    assert.ok(
      Array.isArray(data.map),
      "the capture's map is no longer a flat array -- so the normalisation's FIRST branch is now the snapshot's shape, and the test above would pass for the wrong reason",
    );
    assert.ok(data.map.length > 0, "the capture's map is empty");
  });

  it("holds the dishes the reference thread needs, WITH their points", () => {
    const data = JSON.parse(readFileSync(CAPTURE, "utf8")) as {
      map: Array<{
        slug: string;
        lat?: number;
        lng?: number;
      }>;
    };
    const bySlug = new Map(data.map.map((item) => [item.slug, item]));
    for (const slug of ["laksa", "tom-yum", "rendang", "goulash-hungarian"]) {
      const dish = bySlug.get(slug);
      assert.ok(dish, `the capture has no ${slug}`);
      assert.equal(
        typeof dish.lat,
        "number",
        `${slug} has no latitude in the capture`,
      );
      assert.equal(
        typeof dish.lng,
        "number",
        `${slug} has no longitude in the capture`,
      );
    }
  });
});
