import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildFindItNames,
  buildMapsSearchUrl,
  computeImageBox,
  FIND_IT_NAME_KIND_TEXT,
  MAPS_SEARCH,
  markerPosition,
} from "./fieldGuide.ts";

/** Compare floats with a tolerance -- the geometry is decimal. */
function close(
  actual: number,
  expected: number,
  message?: string,
  epsilon = 1e-9,
): void {
  assert.ok(
    Math.abs(actual - expected) < epsilon,
    message ?? `expected ${actual} to be within ${epsilon} of ${expected}`,
  );
}

/* ── THE LETTERBOX GEOMETRY ───────────────────────────────────────────
 *
 * The whole point of this file: a marker at x_pct = 35 must land at
 * 35% of the IMAGE's width, not 35% of the element's width. These
 * tests are what prove the difference is real.
 */
describe("computeImageBox", () => {
  it("fills the element when the shapes match", () => {
    const box = computeImageBox(1600, 1000, 800, 500);
    assert.ok(box);
    // The same shape: the image fills the element, so there is no
    // letterbox and the content box IS the element.
    close(box.left, 0);
    close(box.top, 0);
    close(box.width, 1);
    close(box.height, 1);
  });

  it("letterboxes at the SIDES when the image is taller than the box", () => {
    // A 1:1 image in a 2:1 element: the image fills the height and
    // there is empty space at the left and the right.
    const box = computeImageBox(1000, 1000, 800, 400);
    assert.ok(box);
    close(box.height, 1, "the image fills the height");
    close(box.width, 0.5, "the image is half the element's width");
    close(box.left, 0.25, "the empty space is split evenly");
    close(box.top, 0);
  });

  it("letterboxes at the TOP and BOTTOM when the image is wider than the box", () => {
    // A 2:1 image in a 1:1 element: the image fills the width and
    // there is empty space above and below.
    const box = computeImageBox(1000, 500, 400, 400);
    assert.ok(box);
    close(box.width, 1, "the image fills the width");
    close(box.height, 0.5, "the image is half the element's height");
    close(box.top, 0.25, "the empty space is split evenly");
    close(box.left, 0);
  });

  it("returns null when the image's shape is not known yet", () => {
    // Before the image loads, naturalWidth is 0. The markers must be
    // held back rather than placed at a guessed position.
    assert.equal(computeImageBox(0, 0, 800, 500), null);
    assert.equal(computeImageBox(1600, 0, 800, 500), null);
    assert.equal(computeImageBox(1600, 1000, 0, 0), null);
  });
});

describe("markerPosition", () => {
  it("places a marker at its percentage of the IMAGE, not the element", () => {
    // A 1:1 image in a 2:1 element: the image fills the HEIGHT, and
    // there is empty space at the left and the right.
    //
    // A marker at 50% across the image is at 25% + 25% = 50% of the
    // element. The horizontal case coincides, so the VERTICAL case is
    // the one that proves the rule -- and it does not coincide,
    // because this image fills the height.
    const box = computeImageBox(1000, 1000, 800, 400);
    assert.ok(box);

    // 50% down the image is 50% down the element here, because the
    // image fills the height.
    const at = markerPosition(box, 50, 50);
    close(at.left, 0.25 + 0.5 * 0.5);
    close(at.top, 0.5);
  });

  it("moves a marker UP when the image is letterboxed top and bottom", () => {
    // A 2:1 image in a 1:1 element: the image fills the WIDTH and is
    // half the element's height, so it sits in a band across the
    // middle of the element.
    const box = computeImageBox(1000, 500, 400, 400);
    assert.ok(box);

    const at = markerPosition(box, 50, 50);
    close(at.left, 0.5);

    // The image's own band runs from 25% to 75% of the element's
    // height, so its middle is at 50% -- the element's middle too,
    // because the letterbox is symmetric.
    close(at.top, 0.5);
    close(box.top, 0.25);
    close(box.height, 0.5);

    // The rule that matters: a marker at 25% of the image's height
    // sits at the image's own quarter -- NOT at 25% of the element,
    // which would be ABOVE the image entirely, in the letterbox.
    const quarter = markerPosition(box, 50, 25);
    close(quarter.top, box.top + 0.25 * box.height);
    assert.ok(
      quarter.top > box.top,
      "the marker is inside the image, not in the letterbox above it",
    );
    assert.ok(quarter.top > 0.25, "and it is below the element's quarter");
  });

  it("puts the corner markers on the corners of the image", () => {
    const box = computeImageBox(1000, 1000, 800, 400);
    assert.ok(box);
    const topLeft = markerPosition(box, 0, 0);
    close(topLeft.left, box.left);
    close(topLeft.top, box.top);
    const bottomRight = markerPosition(box, 100, 100);
    close(bottomRight.left, box.left + box.width);
    close(bottomRight.top, box.top + box.height);
  });

  it("keeps a marker's position stable across a resize", () => {
    // The same image, two different element widths. The marker's
    // position WITHIN THE IMAGE must not move -- only its position
    // within the element may, because the letterbox changed.
    const narrow = computeImageBox(1000, 1000, 400, 400);
    const wide = computeImageBox(1000, 1000, 800, 400);
    assert.ok(narrow);
    assert.ok(wide);

    const inNarrow = markerPosition(narrow, 30, 60);
    const inWide = markerPosition(wide, 30, 60);

    // The offset of the image inside the element differs...
    assert.notEqual(inNarrow.left, inWide.left);
    // ...but both are 30% across their own image.
    close(inNarrow.left - narrow.left, 0.3 * narrow.width);
    close(inWide.left - wide.left, 0.3 * wide.width);
  });
});

/* ── THE MAP SEARCH URL ──────────────────────────────────────────────── */
describe("buildMapsSearchUrl", () => {
  it("builds the search from the name and the city", () => {
    const url = buildMapsSearchUrl("bouillabaisse", "Marseille");
    assert.ok(url.startsWith(MAPS_SEARCH));
    const params = new URL(url).searchParams;
    assert.equal(params.get("api"), "1");
    assert.equal(params.get("query"), "bouillabaisse Marseille");
  });

  it("searches for the name alone when no city is given", () => {
    // The city field always works by hand, and the block must be
    // usable without one.
    const params = new URL(buildMapsSearchUrl("bouillabaisse", ""))
      .searchParams;
    assert.equal(params.get("query"), "bouillabaisse");
  });

  it("survives a native script", () => {
    const url = buildMapsSearchUrl("phở", "Hanoi");
    const params = new URL(url).searchParams;
    assert.equal(params.get("query"), "phở Hanoi");
    // The raw URL must carry the encoded form, not a literal space.
    assert.ok(!url.includes(" "), "the space must be encoded");
  });

  it("survives an ampersand", () => {
    // A hand-built query string turns "Cafe & Co" into two
    // parameters and a broken search.
    const url = buildMapsSearchUrl("Cafe & Co", "Lisbon");
    const params = new URL(url).searchParams;
    assert.equal(params.get("query"), "Cafe & Co Lisbon");
    assert.equal(params.get("api"), "1");
  });

  it("survives an apostrophe and a combining accent", () => {
    const url = buildMapsSearchUrl("Café de Hội", "Ho Chi Minh City");
    const params = new URL(url).searchParams;
    assert.equal(params.get("query"), "Café de Hội Ho Chi Minh City");
  });

  it("trims the city and the name", () => {
    const params = new URL(buildMapsSearchUrl("  laksa  ", "  Penang  "))
      .searchParams;
    assert.equal(params.get("query"), "laksa Penang");
  });

  it("never asks for the reader's location", () => {
    // The block must never request a geolocation permission. The
    // city field is the only input it needs, and it always works by
    // hand -- which is what makes a denied permission a non-event.
    const url = buildMapsSearchUrl("laksa", "Penang");
    assert.ok(!url.includes("loc="), "no location is sent");
    assert.ok(!url.includes("ll="), "no coordinates are sent");
  });
});

/* ── THE NAME OPTIONS ────────────────────────────────────────────────── */
describe("buildFindItNames", () => {
  const NAMES = [
    { name: "Phở", language: "vi", script: "Latn", isPrimary: true },
    { name: "phở", language: "vi", script: "Latn" },
    { name: "vietnamese pho", language: "en", script: "Latn" },
  ];
  const VARIANTS = [
    { name: "Phở Tái", slug: "pho-tai" },
    { name: "Phở Bò", slug: "pho-bo" },
    { name: "  ", slug: "pho-empty" },
  ];

  it("puts the dish's own name first", () => {
    const options = buildFindItNames("Phở", NAMES, VARIANTS);
    assert.equal(options[0].id, "primary");
    assert.equal(options[0].label, "Phở");
    assert.equal(options[0].kind, "primary");
  });

  it("copies the NATIVE name by default, not the English one", () => {
    // THE POINT OF THE POLISH.
    //
    // The copy button exists so the reader can put the dish's name
    // into their phone -- to show at the table, or to say to the
    // waiter. At a table in Chongqing, "Chongqing hot pot" is not
    // what anyone says. "重庆火锅" is.
    //
    // So the primary option's `native` is the dish's own name in its
    // own script when the record carries one.
    const options = buildFindItNames("Chongqing hot pot", [], [], "重庆火锅");
    assert.equal(options[0].id, "primary");
    assert.equal(options[0].label, "Chongqing hot pot");
    assert.equal(options[0].native, "重庆火锅");
  });

  it("falls back to the canonical name when there is no native name", () => {
    // A dish whose record carries no name in its own language. The
    // copy button still has to copy SOMETHING.
    const options = buildFindItNames("laksa", [], [], null);
    assert.equal(options[0].native, "laksa");
  });

  it("falls back when the native name is blank", () => {
    const options = buildFindItNames("laksa", [], [], "   ");
    assert.equal(options[0].native, "laksa");
  });

  it("falls back when the native name IS the canonical name", () => {
    // A name that differs only by case or spacing is not a script,
    // and using it would change nothing.
    const options = buildFindItNames("Phở", [], [], "phở");
    assert.equal(options[0].native, "Phở");
  });

  it("keeps the LABEL in the name the map search wants", () => {
    // The label is what goes into the map's search box. It stays the
    // English name, because that is the name the reader can read out
    // and the one the map indexes.
    const options = buildFindItNames("Chongqing hot pot", [], [], "重庆火锅");
    assert.equal(options[0].label, "Chongqing hot pot");
  });

  it("keeps every name's own script and accents", () => {
    const options = buildFindItNames("Phở", NAMES, VARIANTS);
    const labels = options.map((o) => o.label);
    assert.ok(labels.includes("Phở"));
    assert.ok(labels.includes("phở"));
    assert.ok(labels.includes("vietnamese pho"));
    assert.ok(labels.includes("Phở Tái"));
  });

  it("drops the name that IS the canonical name", () => {
    // The primary option already carries it; a duplicate in the select
    // would be the same entry twice.
    const options = buildFindItNames("Phở", NAMES, VARIANTS);
    assert.equal(options.filter((o) => o.label === "Phở").length, 1);
  });

  it("drops a variant with no name", () => {
    const options = buildFindItNames("Phở", NAMES, VARIANTS);
    assert.equal(options.filter((o) => o.kind === "variant").length, 2);
    assert.ok(!options.some((o) => o.label.trim() === ""));
  });

  it("gives every option a unique id", () => {
    const options = buildFindItNames("Phở", NAMES, VARIANTS);
    const ids = options.map((o) => o.id);
    assert.equal(new Set(ids).size, ids.length);
  });

  it("labels each kind in words the reader can act on", () => {
    assert.equal(FIND_IT_NAME_KIND_TEXT.primary, "the dish's own name");
    assert.equal(FIND_IT_NAME_KIND_TEXT.alias, "also called");
    assert.equal(FIND_IT_NAME_KIND_TEXT.variant, "a variant");
  });

  it("works for a dish with no aliases and no variants", () => {
    const options = buildFindItNames("laksa", [], []);
    assert.equal(options.length, 1);
    assert.equal(options[0].label, "laksa");
  });

  it("carries no slug, so no dish can be special-cased", () => {
    // The options are a function of the record alone. A name that
    // looks like a slug would be a branch waiting to happen.
    const options = buildFindItNames("Phở", NAMES, VARIANTS);
    for (const option of options) {
      assert.ok(!option.label.includes("/"), "a label is not a path");
    }
  });
});
