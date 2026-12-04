import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  readDrawingMarkerPercents,
  readDrawingMarkers,
  readDrawingViewBox,
} from "./drawingMarkers.ts";

// THE REAL DRAWING.
//
// The Chongqing anatomy, reduced to the part that matters: the
// viewBox, and the marker groups it publishes. The eighth marker is
// the interesting one -- it is the one whose stored percentage
// disagrees with the drawing, by 70 pixels.
const CHONGQING = `<svg viewBox="0 0 1600 1000" width="1600" height="1000">
  <g class="marker" data-number="1" data-x="317" data-y="410">
    <circle cx="317" cy="410" r="14" class="dot" />
    <text x="317" y="415.0" class="dotnum">1</text>
  </g>
  <g class="marker" data-number="2" data-x="468" data-y="330">
    <circle cx="468" cy="330" r="14" class="dot" />
    <text x="468" y="335.0" class="dotnum">2</text>
  </g>
  <g class="marker" data-number="3" data-x="560" data-y="440">
    <circle cx="560" cy="440" r="14" class="dot" />
    <text x="560" y="445.0" class="dotnum">3</text>
  </g>
  <g class="marker" data-number="8" data-x="1374" data-y="658">
    <circle cx="1374" cy="658" r="14" class="dot" />
    <text x="1374" y="663.0" class="dotnum">8</text>
  </g>
</svg>`;

describe("readDrawingMarkers", () => {
  it("reads the markers the drawing publishes", () => {
    const markers = readDrawingMarkers(CHONGQING);
    assert.equal(markers.length, 4);
    assert.deepEqual(markers[0], { number: 1, x: 317, y: 410 });
    assert.deepEqual(markers[2], { number: 3, x: 560, y: 440 });
  });

  it("returns them in ascending number order", () => {
    const shuffled = `<svg viewBox="0 0 100 100">
      <g data-number="9" data-x="1" data-y="1"></g>
      <g data-number="2" data-x="2" data-y="2"></g>
      <g data-number="5" data-x="3" data-y="3"></g>
    </svg>`;
    const markers = readDrawingMarkers(shuffled);
    assert.deepEqual(
      markers.map((m) => m.number),
      [2, 5, 9],
    );
  });

  it("reads a drawing that publishes no markers as an empty list", () => {
    // A photograph. There is nothing to read, and saying so is the
    // honest answer.
    assert.deepEqual(readDrawingMarkers("not an svg at all"), []);
    assert.deepEqual(readDrawingMarkers(""), []);
    assert.deepEqual(
      readDrawingMarkers(`<svg viewBox="0 0 10 10"><rect /></svg>`),
      [],
    );
  });

  it("skips a group whose attributes are not numbers", () => {
    // A typo must not become a position.
    const broken = `<svg viewBox="0 0 100 100">
      <g data-number="1" data-x="abc" data-y="5"></g>
      <g data-number="2" data-x="10" data-y="20"></g>
    </svg>`;
    const markers = readDrawingMarkers(broken);
    assert.equal(markers.length, 1);
    assert.equal(markers[0].number, 2);
  });

  it("skips a group that is missing an attribute", () => {
    const partial = `<svg viewBox="0 0 100 100">
      <g data-number="1" data-x="10"></g>
      <g data-number="2" data-x="10" data-y="20"></g>
    </svg>`;
    const markers = readDrawingMarkers(partial);
    assert.equal(markers.length, 1);
    assert.equal(markers[0].number, 2);
  });
});

describe("readDrawingViewBox", () => {
  it("reads the drawing's own coordinate space", () => {
    assert.deepEqual(readDrawingViewBox(CHONGQING), {
      width: 1600,
      height: 1000,
    });
  });

  it("reads a viewBox with a comma separator", () => {
    assert.deepEqual(readDrawingViewBox(`<svg viewBox="0,0,800,600"></svg>`), {
      width: 800,
      height: 600,
    });
  });

  it("reads a viewBox with a negative origin", () => {
    assert.deepEqual(
      readDrawingViewBox(`<svg viewBox="-10 -20 800 600"></svg>`),
      { width: 800, height: 600 },
    );
  });

  it("returns null for a drawing with no viewBox", () => {
    assert.equal(readDrawingViewBox(`<svg></svg>`), null);
  });

  it("returns null for a viewBox with a zero dimension", () => {
    // A zero width would make every percentage infinite.
    assert.equal(readDrawingViewBox(`<svg viewBox="0 0 0 100"></svg>`), null);
  });
});

describe("readDrawingMarkerPercents", () => {
  it("converts the drawing's coordinates to percentages", () => {
    const percents = readDrawingMarkerPercents(CHONGQING);
    assert.equal(percents.length, 4);

    const one = percents.find((p) => p.number === 1);
    assert.ok(one);
    assert.equal(Math.round(one.xPct * 100) / 100, 19.81);
    assert.equal(Math.round(one.yPct * 100) / 100, 41);
  });

  it("gives the eighth marker's own position, not the stored one", () => {
    // THIS IS THE DEFECT IT FIXES.
    //
    // The stored percentage for part 3 says y=51 (510 of 1000). The
    // drawing publishes y=440. The difference is 70 pixels, which is
    // how the reader ended up seeing the number 3 twice.
    const percents = readDrawingMarkerPercents(CHONGQING);
    const three = percents.find((p) => p.number === 3);
    assert.ok(three);
    assert.equal(three.yPct, 44);
    assert.notEqual(three.yPct, 51);
  });

  it("is empty for a drawing that publishes nothing", () => {
    assert.deepEqual(readDrawingMarkerPercents("<svg></svg>"), []);
  });
});
