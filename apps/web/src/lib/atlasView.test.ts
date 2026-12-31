import assert from "node:assert/strict";
import { test } from "node:test";
import {
  boxAround,
  type Frame,
  groupClose,
  MAX_SCALE,
  markText,
  matchRank,
  onScreen,
  project,
  shadeOf,
  viewOf,
  worldView,
} from "./atlasView.ts";

const frame: Frame = { width: 1240, height: 560, covered: 0 };
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.01);

test("the equator and the prime meridian meet in the middle of the map", () => {
  const [x, y] = project(0, 0);
  close(x, 500);
  close(y, 500);
  assert.ok(project(0, 50)[1] < 500, "north is up");
});

test("the world view shows the whole world, whatever the frame's shape", () => {
  for (const shape of [frame, { width: 358, height: 230, covered: 0 }]) {
    const view = worldView(shape);
    const [left, top] = onScreen([0, 205], view, shape);
    const [right, bottom] = onScreen([1000, 690], view, shape);
    assert.ok(left >= -0.01 && top >= -0.01);
    assert.ok(right <= shape.width + 0.01 && bottom <= shape.height + 0.01);
  }
});

test("an opened country stands in the part the panel does not cover", () => {
  const covered = { ...frame, covered: 380 };
  const view = viewOf([760, 480, 880, 530], covered, 70);
  const [left] = onScreen([760, 480], view, covered);
  const [right] = onScreen([880, 530], view, covered);
  assert.ok(left >= 69 && right <= 1240 - 380 - 69, `${left} ${right}`);
});

test("a tiny country does not zoom past the outlines' detail", () => {
  assert.equal(viewOf([788, 496, 788.1, 496.1], frame, 70).k, MAX_SCALE);
});

test("one lone record gets a look round it, not the deepest zoom", () => {
  const [left, top, right, bottom] = boxAround([[540, 380]]);
  close(right - left, 14);
  close(bottom - top, 8);
});

test("records that would cover each other share a mark, and part when closer", () => {
  const records = [
    { point: [500, 400] as [number, number] },
    { point: null },
    { point: [501, 400] as [number, number] },
  ];
  assert.deepEqual(
    groupClose(records, 1).map((g) => g.members),
    [[0, 2]],
  );
  assert.equal(groupClose(records, 40).length, 2);
});

test("a mark names its records, and shortens a long row", () => {
  assert.equal(markText([2]), "3");
  assert.equal(markText([1, 4]), "2, 5");
  assert.equal(markText([0, 1, 2, 3, 4, 7, 8]), "1 +6");
});

test("a search ignores accents and prefers the start of a name", () => {
  assert.equal(matchRank("Phở", "pho"), 0);
  assert.equal(matchRank("İmam bayıldı", "imam bayildi"), 0);
  assert.equal(matchRank("South Korea", "korea"), 1);
  assert.equal(matchRank("Bibimbap", "bap"), 2);
  assert.equal(matchRank("Laksa", "pho"), null);
  assert.equal(matchRank("Laksa", "  "), null);
});

test("a country with more dishes is darker, one with none is not shaded", () => {
  assert.deepEqual([0, 1, 3, 20].map(shadeOf), [0, 1, 2, 3]);
});
