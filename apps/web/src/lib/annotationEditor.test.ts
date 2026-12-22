import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clampPercent,
  clickToPercent,
  conflictingPairs,
  EDITOR_MIN_SEPARATION_PX,
  EDITOR_WARNING_WIDTHS,
  type EditorAnnotation,
  findSeparationWarnings,
  HOUSE_TARGET_PX,
  invalidatedAnnotations,
  isConfirmed,
  markerPixelsAtWidth,
  placeAnnotation,
  REQUIRED_CLEAR_SPACE_PX,
  removeAnnotation,
  renumberAnnotations,
  roundPercent,
  updateAnnotation,
  warningWidths,
} from "./annotationEditor.ts";
import { computeImageBox } from "./fieldGuide.ts";

/**
 * THE `imageBox()` HELPER.
 *
 * `computeImageBox(...)!` promises the picture has a box -- but the
 * `!` makes TypeScript believe it, so when the promise is broken the
 * test dies with `Cannot read properties of null` instead of saying
 * which measurement failed.
 *
 * `imageBox()` makes the promise CHECKED.
 */
function imageBox(
  naturalWidth: number,
  naturalHeight: number,
  boxWidth: number,
  boxHeight: number,
) {
  const computed = computeImageBox(
    naturalWidth,
    naturalHeight,
    boxWidth,
    boxHeight,
  );
  assert.ok(computed, "expected the picture to have a box");
  return computed;
}

/**
 * THE `at()` HELPER.
 *
 * A test that reads `at(out, 0).number` says "I promise there is an
 * element zero" -- and if there is not, TypeScript believes the
 * promise and the test crashes with `undefined` instead of a message
 * that says what was wrong.
 *
 * `at()` makes the promise CHECKED. If the array is empty the test
 * fails with "expected one marker, got 0" -- which is a failure a
 * reader can act on.
 */
function at<T>(items: T[], index: number): T {
  const item = items[index];
  assert.ok(
    item !== undefined,
    `expected an element at index ${index}, got ${items.length} element(s)`,
  );
  return item;
}

/* ── THE CLICK -> PERCENTAGE CONVERSION ──────────────────────────────────
 *
 * The editor clicks on a picture and the marker lands on what was
 * clicked. If the picture is letterboxed inside its element and the
 * click is measured against the ELEMENT, the marker drifts as the
 * viewport changes -- and it looks right at exactly one window size.
 * These tests pin the measurement against the PICTURE.
 */
describe("clickToPercent", () => {
  it("maps a click on the picture's own corner to 0,0", () => {
    const box = imageBox(1000, 1000, 1000, 1000);
    const out = clickToPercent(box, { x: 0, y: 0 });
    assert.equal(out.xPct, 0);
    assert.equal(out.yPct, 0);
  });

  it("maps a click on the picture's opposite corner to 100,100", () => {
    const box = imageBox(1000, 1000, 1000, 1000);
    const out = clickToPercent(box, { x: 1, y: 1 });
    assert.equal(out.xPct, 100);
    assert.equal(out.yPct, 100);
  });

  it("maps the picture's CENTRE to 50,50", () => {
    const box = imageBox(1000, 1000, 1000, 1000);
    const out = clickToPercent(box, { x: 0.5, y: 0.5 });
    assert.equal(out.xPct, 50);
    assert.equal(out.yPct, 50);
  });

  it("measures against the PICTURE, not the element, when the picture is letterboxed", () => {
    // A 1000x1000 picture in a 1000x500 element: the picture is
    // scaled to FIT THE HEIGHT, so it occupies the middle 500x500 of
    // the element and is letterboxed at the SIDES.
    //
    // So the element's quarter-width is the picture's LEFT EDGE, and
    // the element's three-quarter-width is its RIGHT EDGE. Measured
    // against the element instead, the same click would land at 25%
    // and 75% -- which is the bug this test exists to catch.
    const box = imageBox(1000, 1000, 1000, 500);
    assert.equal(box.left, 0.25);
    assert.equal(box.width, 0.5);

    const leftEdge = clickToPercent(box, { x: 0.25, y: 0.5 });
    assert.equal(leftEdge.xPct, 0);

    const centre = clickToPercent(box, { x: 0.5, y: 0.5 });
    assert.equal(centre.xPct, 50);

    const rightEdge = clickToPercent(box, { x: 0.75, y: 0.5 });
    assert.equal(rightEdge.xPct, 100);
  });

  it("measures against the PICTURE's own box when the picture is letterboxed at the sides", () => {
    // A 1000x500 picture in a 1000x1000 element: the picture is
    // 1000x500, centred vertically. A click at the element's top-left
    // is in the letterbox ABOVE the picture.
    const box = imageBox(1000, 500, 1000, 1000);
    const out = clickToPercent(box, { x: 0.5, y: 0.25 });
    // y=0.25 is the top of the picture, so 0%.
    assert.equal(out.yPct, 0);
    // x=0.5 is the picture's centre.
    assert.equal(out.xPct, 50);
  });

  it("CLAMPS a click in the letterbox to the picture's edge", () => {
    const box = imageBox(1000, 500, 1000, 1000);
    const out = clickToPercent(box, { x: 0.5, y: 0 });
    // The click is above the picture, so it clamps to the top edge.
    assert.equal(out.yPct, 0);
    assert.ok(out.yPct >= 0 && out.yPct <= 100);
  });

  it("never returns a percentage outside 0-100", () => {
    const box = imageBox(1000, 500, 1000, 1000);
    for (const click of [
      { x: -1, y: -1 },
      { x: 2, y: 2 },
      { x: 0, y: 5 },
    ]) {
      const out = clickToPercent(box, click);
      assert.ok(out.xPct >= 0 && out.xPct <= 100);
      assert.ok(out.yPct >= 0 && out.yPct <= 100);
    }
  });
});

describe("clampPercent", () => {
  it("clamps below zero", () => {
    assert.equal(clampPercent(-5), 0);
  });
  it("clamps above a hundred", () => {
    assert.equal(clampPercent(150), 100);
  });
  it("leaves a valid value alone", () => {
    assert.equal(clampPercent(42.5), 42.5);
  });
  it("turns a non-number into zero", () => {
    assert.equal(clampPercent(Number.NaN), 0);
  });
});

describe("roundPercent", () => {
  it("rounds to the two decimals the column stores", () => {
    assert.equal(roundPercent(33.333333), 33.33);
    assert.equal(roundPercent(66.666666), 66.67);
  });
  it("leaves an exact value alone", () => {
    assert.equal(roundPercent(50), 50);
  });
});

/* ── PLACING AND MOVING ──────────────────────────────────────────────────
 *
 * Clicking on empty space places a new marker; clicking on a marker
 * moves it. The numbers must stay 1, 2, 3 with no holes, because the
 * reader's legend reads them in order.
 */
describe("placeAnnotation", () => {
  const base: EditorAnnotation[] = [];

  it("places a new marker with the next free number", () => {
    const out = placeAnnotation(base, { xPct: 25, yPct: 30 });
    assert.equal(out.length, 1);
    assert.equal(at(out, 0).number, 1);
    assert.equal(at(out, 0).xPct, 25);
    assert.equal(at(out, 0).yPct, 30);
  });

  it("MOVES an existing marker when one is clicked", () => {
    const one = placeAnnotation(base, { xPct: 25, yPct: 30 });
    const out = placeAnnotation(one, { xPct: 60, yPct: 70 }, 1);
    assert.equal(out.length, 1);
    assert.equal(at(out, 0).xPct, 60);
    assert.equal(at(out, 0).yPct, 70);
  });

  it("does not change the other markers when one is moved", () => {
    const two = placeAnnotation(placeAnnotation(base, { xPct: 10, yPct: 10 }), {
      xPct: 80,
      yPct: 80,
    });
    const out = placeAnnotation(two, { xPct: 60, yPct: 70 }, 1);
    assert.equal(at(out, 0).xPct, 60);
    assert.equal(at(out, 1).xPct, 80);
  });

  it("re-uses a number that was freed", () => {
    const two = placeAnnotation(placeAnnotation(base, { xPct: 10, yPct: 10 }), {
      xPct: 80,
      yPct: 80,
    });
    const withoutTwo = removeAnnotation(two, 2);
    const out = placeAnnotation(withoutTwo, { xPct: 50, yPct: 50 });
    assert.equal(at(out, out.length - 1).number, 2);
  });

  it("rounds the placed percentage", () => {
    const out = placeAnnotation(base, { xPct: 33.333333, yPct: 66.666666 });
    assert.equal(at(out, 0).xPct, 33.33);
    assert.equal(at(out, 0).yPct, 66.67);
  });

  it("starts a new marker with NO review state -- it is not confirmed yet", () => {
    const out = placeAnnotation(base, { xPct: 25, yPct: 30 });
    assert.equal(at(out, 0).reviewState, null);
  });
});

describe("removeAnnotation", () => {
  it("removes the marker with that number", () => {
    const two = placeAnnotation(placeAnnotation([], { xPct: 10, yPct: 10 }), {
      xPct: 80,
      yPct: 80,
    });
    const out = removeAnnotation(two, 1);
    assert.equal(out.length, 1);
    assert.equal(at(out, 0).number, 2);
  });

  it("leaves the list alone for an unknown number", () => {
    const one = placeAnnotation([], { xPct: 10, yPct: 10 });
    assert.equal(removeAnnotation(one, 99).length, 1);
  });
});

describe("updateAnnotation", () => {
  it("changes one field of one marker", () => {
    const one = placeAnnotation([], { xPct: 10, yPct: 10 });
    const out = updateAnnotation(one, 1, { label: "Coconut broth" });
    assert.equal(at(out, 0).label, "Coconut broth");
  });

  it("leaves the other markers alone", () => {
    const two = placeAnnotation(placeAnnotation([], { xPct: 10, yPct: 10 }), {
      xPct: 80,
      yPct: 80,
    });
    const out = updateAnnotation(two, 1, { label: "Broth" });
    assert.equal(at(out, 1).label, null);
  });
});

describe("renumberAnnotations", () => {
  it("closes the holes", () => {
    const withHole: EditorAnnotation[] = [
      { ...at(placeAnnotation([], { xPct: 1, yPct: 1 }), 0), number: 1 },
      { ...at(placeAnnotation([], { xPct: 2, yPct: 2 }), 0), number: 3 },
      { ...at(placeAnnotation([], { xPct: 3, yPct: 3 }), 0), number: 5 },
    ];
    const out = renumberAnnotations(withHole);
    assert.deepEqual(
      out.map((a) => a.number),
      [1, 2, 3],
    );
  });

  it("keeps the markers in order", () => {
    const out = renumberAnnotations([
      { ...at(placeAnnotation([], { xPct: 1, yPct: 1 }), 0), number: 9 },
      { ...at(placeAnnotation([], { xPct: 2, yPct: 2 }), 0), number: 4 },
    ]);
    assert.deepEqual(
      out.map((a) => a.number),
      [1, 2],
    );
  });
});

/* ── THE SEPARATION WARNING ──────────────────────────────────────────────
 *
 * The editor must warn about the NARROW screen, not the screen in
 * front of the editor: an editor placing markers on a wide desktop is
 * not placing them for the desktop.
 */
describe("findSeparationWarnings", () => {
  const twoClose: EditorAnnotation[] = [
    { ...at(placeAnnotation([], { xPct: 10, yPct: 50 }), 0), number: 1 },
    { ...at(placeAnnotation([], { xPct: 13, yPct: 50 }), 0), number: 2 },
  ];

  it("warns about two markers that overlap on the plate", () => {
    const warnings = findSeparationWarnings(twoClose, 640, 1, [640]);
    assert.ok(warnings.length > 0);
  });

  it("does NOT warn about two markers that are far apart", () => {
    const far: EditorAnnotation[] = [
      { ...at(placeAnnotation([], { xPct: 5, yPct: 50 }), 0), number: 1 },
      { ...at(placeAnnotation([], { xPct: 95, yPct: 50 }), 0), number: 2 },
    ];
    const warnings = findSeparationWarnings(far, 640, 1, [640]);
    assert.equal(warnings.length, 0);
  });

  it("allows 8 well-spaced markers to fit inside a 4:3 bowl without false warnings", () => {
    const eightInBowl: EditorAnnotation[] = [
      { ...at(placeAnnotation([], { xPct: 30, yPct: 30 }), 0), number: 1 },
      { ...at(placeAnnotation([], { xPct: 50, yPct: 26 }), 0), number: 2 },
      { ...at(placeAnnotation([], { xPct: 70, yPct: 32 }), 0), number: 3 },
      { ...at(placeAnnotation([], { xPct: 26, yPct: 52 }), 0), number: 4 },
      { ...at(placeAnnotation([], { xPct: 50, yPct: 50 }), 0), number: 5 },
      { ...at(placeAnnotation([], { xPct: 72, yPct: 54 }), 0), number: 6 },
      { ...at(placeAnnotation([], { xPct: 36, yPct: 72 }), 0), number: 7 },
      { ...at(placeAnnotation([], { xPct: 62, yPct: 72 }), 0), number: 8 },
    ];
    const warnings = findSeparationWarnings(
      eightInBowl,
      640,
      4 / 3,
      warningWidths(640),
    );
    assert.equal(warnings.length, 0);
  });

  it("states how far apart the markers need to be", () => {
    const warnings = findSeparationWarnings(twoClose, 640, 1, [640]);
    assert.equal(at(warnings, 0).needed, EDITOR_MIN_SEPARATION_PX);
  });

  it("names the two markers", () => {
    const warnings = findSeparationWarnings(twoClose, 640, 1, [640]);
    assert.deepEqual(at(warnings, 0).numbers, [1, 2]);
  });

  it("warns about nothing when there is one marker", () => {
    const one = placeAnnotation([], { xPct: 10, yPct: 50 });
    assert.equal(findSeparationWarnings(one, 640, 1, [640]).length, 0);
  });
});

describe("markerPixelsAtWidth", () => {
  it("scales the percentages to the element's pixels", () => {
    const one = placeAnnotation([], { xPct: 50, yPct: 50 });
    const out = markerPixelsAtWidth(one, 390, 1);
    assert.equal(at(out, 0).x, 195);
    assert.equal(at(out, 0).y, 195);
  });

  it("returns nothing for a zero width", () => {
    const one = placeAnnotation([], { xPct: 50, yPct: 50 });
    assert.equal(markerPixelsAtWidth(one, 0, 1).length, 0);
  });
});

describe("warningWidths", () => {
  it("always includes the fixed widths", () => {
    const widths = warningWidths(800);
    for (const w of EDITOR_WARNING_WIDTHS) {
      assert.ok(widths.includes(w));
    }
  });

  it("includes the width the editor is showing", () => {
    assert.ok(warningWidths(1024).includes(1024));
  });

  it("returns them in order", () => {
    const widths = warningWidths(800);
    assert.deepEqual(
      [...widths].sort((a, b) => a - b),
      widths,
    );
  });
});

describe("conflictingPairs", () => {
  it("lists each pair ONCE, however many widths it warns at", () => {
    const warnings = findSeparationWarnings(
      [
        { ...at(placeAnnotation([], { xPct: 10, yPct: 50 }), 0), number: 1 },
        { ...at(placeAnnotation([], { xPct: 12, yPct: 50 }), 0), number: 2 },
      ],
      640,
      1,
      [640, 800],
    );
    assert.equal(conflictingPairs(warnings).length, 1);
  });
});

/* ── THE INVALIDATED STATE ───────────────────────────────────────────────
 *
 * After a picture is replaced, the old markers are flagged and must
 * not be believed.
 */
describe("the invalidated state", () => {
  const mixed: EditorAnnotation[] = [
    {
      ...at(placeAnnotation([], { xPct: 1, yPct: 1 }), 0),
      reviewState: "approved",
    },
    {
      ...at(placeAnnotation([], { xPct: 2, yPct: 2 }), 0),
      reviewState: "needs_review",
    },
    { ...at(placeAnnotation([], { xPct: 3, yPct: 3 }), 0), reviewState: null },
  ];

  it("finds the markers that need re-confirming", () => {
    assert.equal(invalidatedAnnotations(mixed).length, 1);
  });

  it("treats a marker with NO review state as CONFIRMED", () => {
    // The eight existing chongqing-hot-pot parts were confirmed by
    // the editorial process that hand-authored the drawing.
    assert.equal(isConfirmed(at(mixed, 2)), true);
  });

  it("treats a needs_review marker as NOT confirmed", () => {
    assert.equal(isConfirmed(at(mixed, 1)), false);
  });

  it("treats an approved marker as confirmed", () => {
    assert.equal(isConfirmed(at(mixed, 0)), true);
  });
});
