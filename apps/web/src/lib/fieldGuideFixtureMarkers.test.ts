import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { BIBIMBAP_PREVIEW } from "../data/fieldGuideFixtures.ts";
import {
  FIXTURE_MARKERS,
  IMAGE_MD5,
  IMAGE_SIZE,
  INGREDIENT_RULES,
  MIN_MATCH_FRACTION,
} from "./fieldGuideFixtureMarkers.ts";

/* ── THE FIXTURE'S MARKERS MUST BE ON THE FOOD ──────────────────────────
 *
 * WHY THIS EXISTS
 * ---------------
 * The bibimbap preview fixture's markers are percentages of the
 * photograph's box. A percentage is a CLAIM about where a thing is on
 * the picture, and an unchecked claim rots.
 *
 * It rotted twice. Marker 5 ("Mushrooms") was at 79.0/35.0, which is
 * the bowl's dark inner rim in shadow -- RGB (20, 13, 7), the darkest
 * thing in the frame. The reader was told "mushrooms" and shown a
 * patch of shadow. Marker 2 ("Spinach") was at 30.0/13.0, which sat
 * on the TOASTED EDGE of the spinach: 62% warm brown, 38% green.
 *
 * Nothing in the build caught either of them. The tests checked the
 * DOM, and the DOM is perfectly happy with a marker in the wrong
 * place. The axe gate checked accessibility, and a marker on the rim
 * is as accessible as a marker on a mushroom slice.
 *
 * WHAT IS CHECKED HERE, AND WHAT IS CHECKED BY THE TOOL
 * -----------------------------------------------------
 * The measurement -- reading the photograph's real pixels and asking
 * what each marker is pointing at -- lives in
 * `scripts/hermes/measure-fixture-markers.mjs`, because the web app
 * has no JPEG decoder and a decoder is a real dependency to add for
 * eight numbers.
 *
 * What lives HERE is the half that can rot silently: the positions.
 * The tool measures them; this pins them. Move a marker without
 * re-measuring it and this fails.
 *
 * THE PREDICATES ARE SHARED, NOT DUPLICATED.
 * `./fieldGuideFixtureMarkers.ts` holds the colour rules, the
 * threshold, the photograph's size and its checksum, and the marker
 * table -- and the tool imports them too. So the tool and the test
 * cannot disagree about what "on the mushroom" means.
 */

/** The photograph. */
const IMAGE = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "public",
  "preview",
  "field-guide",
  "bibimbap-preview",
  "anatomy.jpg",
);

describe("the bibimbap preview fixture's markers", () => {
  it("has eight parts, numbered one to eight", () => {
    const parts = BIBIMBAP_PREVIEW.parts;
    assert.equal(parts.length, 8);
    assert.deepEqual(
      parts.map((p) => p.number),
      [1, 2, 3, 4, 5, 6, 7, 8],
    );
  });

  it("pins every marker's position to the measured one", () => {
    const parts = BIBIMBAP_PREVIEW.parts;
    assert.equal(parts.length, FIXTURE_MARKERS.length);
    for (const pinned of FIXTURE_MARKERS) {
      const part = parts.find(
        (p: { number: number }) => p.number === pinned.number,
      );
      assert.ok(part, `marker ${pinned.number} is missing from the fixture`);
      assert.equal(
        part.label,
        pinned.label,
        `marker ${pinned.number} was renamed from ${pinned.label}`,
      );
      assert.equal(
        part.xPct,
        pinned.xPct,
        `marker ${pinned.number} (${pinned.label}) moved in x. ` +
          `It was measured against the photograph; if it must move, ` +
          `re-measure it with scripts/hermes/measure-fixture-markers.mjs ` +
          `and update FIXTURE_MARKERS in the same commit.`,
      );
      assert.equal(
        part.yPct,
        pinned.yPct,
        `marker ${pinned.number} (${pinned.label}) moved in y. ` +
          `It was measured against the photograph; if it must move, ` +
          `re-measure it with scripts/hermes/measure-fixture-markers.mjs ` +
          `and update FIXTURE_MARKERS in the same commit.`,
      );
    }
  });

  it("keeps the mushroom marker OFF the bowl's dark rim", () => {
    // THE REGRESSION THIS FILE EXISTS FOR.
    //
    // 79.0/35.0 was the bowl's inner rim in shadow. A reader was told
    // "mushrooms" and shown a patch of the darkest pixels in the
    // frame. The measured position is on a tan mushroom slice.
    const mushroom = BIBIMBAP_PREVIEW.parts.find(
      (p: { number: number }) => p.number === 5,
    );
    assert.ok(mushroom);
    assert.notEqual(
      `${mushroom.xPct}/${mushroom.yPct}`,
      "79/35",
      "the mushroom marker is back on the bowl's rim, where the reader " +
        "is shown a patch of shadow",
    );
    assert.equal(`${mushroom.xPct}/${mushroom.yPct}`, "70/33");
  });

  it("keeps the spinach marker OFF the spinach's toasted edge", () => {
    // 30.0/13.0 sat on the browned edge of the greens: 62% warm
    // brown, 38% green. The measured position is on the leaves.
    const spinach = BIBIMBAP_PREVIEW.parts.find(
      (p: { number: number }) => p.number === 2,
    );
    assert.ok(spinach);
    assert.notEqual(
      `${spinach.xPct}/${spinach.yPct}`,
      "30/13",
      "the spinach marker is back on the toasted edge of the greens",
    );
    assert.equal(`${spinach.xPct}/${spinach.yPct}`, "38/12");
  });

  it("keeps the markers clear of one another", () => {
    // Two markers whose 44px targets overlap are a WCAG 2.2 SC 2.5.8
    // failure. The marker separation has an allowance for this, but
    // the fixture's positions should not need it.
    const parts = BIBIMBAP_PREVIEW.parts;
    const px = (p: { xPct: number }) => (p.xPct / 100) * IMAGE_SIZE.width;
    const py = (p: { yPct: number }) => (p.yPct / 100) * IMAGE_SIZE.height;
    for (let i = 0; i < parts.length; i++) {
      for (let j = i + 1; j < parts.length; j++) {
        const d = Math.hypot(
          px(parts[i]) - px(parts[j]),
          py(parts[i]) - py(parts[j]),
        );
        assert.ok(
          d >= 44,
          `markers ${parts[i].number} and ${parts[j].number} are ${d.toFixed(0)}px apart, ` +
            `which is less than the 44px target size`,
        );
      }
    }
  });

  it("names a colour predicate for every ingredient it points at", () => {
    // So a new ingredient cannot be added without deciding what it
    // LOOKS like, and so the tool and the test cannot drift.
    for (const part of BIBIMBAP_PREVIEW.parts) {
      const rule = INGREDIENT_RULES[part.label];
      assert.ok(
        rule,
        `there is no colour predicate for "${part.label}", so nothing ` +
          `can check whether marker ${part.number} is on it`,
      );
      assert.equal(typeof rule.test, "function");
      assert.ok(rule.describe.length > 0);
    }
  });

  it("has a threshold the measured positions clear and the bad ones miss", () => {
    // The threshold is a number, and a number set too low passes
    // everything. So this pins it against the two measurements that
    // matter: the bad positions scored 0.6% (mushroom) and 37.3%
    // (spinach) against the ingredient they name; the good ones score
    // above 59%.
    assert.ok(
      MIN_MATCH_FRACTION > 0.37,
      "the threshold is below the spinach's old score, so the bad " +
        "position would pass",
    );
    assert.ok(
      MIN_MATCH_FRACTION < 0.59,
      "the threshold is above the lowest good score, so a correct " +
        "marker would fail",
    );
  });
});

describe("the fixture's photograph", () => {
  it("is the overhead bowl, and not the angled stone pot", async () => {
    // The pack ships TWO bibimbap photographs: an overhead bowl and an
    // angled stone bowl. The marker coordinates were measured against
    // the overhead one, and the fixture once used the angled one -- so
    // markers 1 and 6 landed on the OUTSIDE of the stone pot, 4 on
    // gochujang, and 8 on bean sprouts.
    //
    // This asserts the FILE is the overhead one, by its bytes.
    const bytes = await readFile(IMAGE);
    const md5 = createHash("md5").update(bytes).digest("hex");
    assert.equal(
      md5,
      IMAGE_MD5,
      "the fixture's anatomy.jpg is not the overhead bibimbap bowl. " +
        "Every marker position in this fixture was measured against " +
        "that photograph.",
    );
  });

  it("is the size the marker percentages were measured against", () => {
    // A percentage is a percentage OF A BOX. A different photograph
    // with the same name would invalidate every number in the
    // fixture, so the size is pinned too.
    assert.equal(BIBIMBAP_PREVIEW.image.width, IMAGE_SIZE.width);
    assert.equal(BIBIMBAP_PREVIEW.image.height, IMAGE_SIZE.height);
  });
});
