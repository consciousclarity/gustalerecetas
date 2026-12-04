import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MARKER_CLEAR_SPACE_PX,
  MARKER_MAX_PUSH_PX,
  MARKER_TARGET_MIN_PX,
  MARKER_TARGET_PX,
  planMarkers,
  separateMarkers,
} from "./markerSeparation.ts";

/* ── THE MARKER SEPARATION ─────────────────────────────────────────────
 *
 * Two markers whose 44px targets overlap are a WCAG 2.2 SC 2.5.8
 * failure, and the axe gate fails on them. These tests pin the
 * separation, and — just as importantly — pin that the separation
 * never moves a marker further than it is allowed to.
 */
describe("separateMarkers", () => {
  it("leaves markers that are already far enough apart alone", () => {
    const points = [
      { id: "a", x: 0, y: 0 },
      { id: "b", x: 200, y: 0 },
    ];
    const out = separateMarkers(points);
    assert.equal(out[0].x, 0);
    assert.equal(out[1].x, 200);
  });

  it("pushes two overlapping markers apart", () => {
    // 10px apart: their 44px targets overlap badly. The separation
    // pushes them apart by what the allowance allows, which is not
    // always enough to reach the full target -- and that is the
    // point: the allowance bounds how far a marker may drift from
    // where the record put it.
    const points = [
      { id: "a", x: 100, y: 100 },
      { id: "b", x: 110, y: 100 },
    ];
    const out = separateMarkers(points);
    const distance = Math.hypot(out[1].x - out[0].x, out[1].y - out[0].y);
    assert.ok(
      distance > 10,
      `the markers are ${distance}px apart, which is no better than they were`,
    );
    assert.ok(
      distance <= 10 + MARKER_MAX_PUSH_PX * 2 + 1e-9,
      `the markers are ${distance}px apart, which is more than the allowance allows`,
    );
  });

  it("separates a pair fully when the allowance allows it", () => {
    // 20px apart: they need 12px each to reach 44px, which the
    // allowance allows.
    const points = [
      { id: "a", x: 100, y: 100 },
      { id: "b", x: 120, y: 100 },
    ];
    const out = separateMarkers(points);
    const distance = Math.hypot(out[1].x - out[0].x, out[1].y - out[0].y);
    assert.ok(
      distance >= MARKER_TARGET_PX - 1e-9,
      `the markers are ${distance}px apart, which is under the ${MARKER_TARGET_PX}px target`,
    );
  });

  it("pushes them apart symmetrically", () => {
    const points = [
      { id: "a", x: 100, y: 100 },
      { id: "b", x: 110, y: 100 },
    ];
    const out = separateMarkers(points);
    // Neither marker claims priority.
    const aMoved = Math.abs(out[0].x - points[0].x);
    const bMoved = Math.abs(out[1].x - points[1].x);
    assert.ok(Math.abs(aMoved - bMoved) < 1e-9, "the push is symmetric");
  });

  it("pushes them along the line between them", () => {
    // A diagonal pair: the push must be diagonal too, or the markers
    // would slide off their parts.
    const points = [
      { id: "a", x: 100, y: 100 },
      { id: "b", x: 110, y: 110 },
    ];
    const out = separateMarkers(points);
    const dx = out[1].x - out[0].x;
    const dy = out[1].y - out[0].y;
    assert.ok(Math.abs(dx - dy) < 1e-9, "the push keeps the diagonal");
    assert.ok(dx > 0 && dy > 0, "and it pushes them apart, not together");
  });

  it("never pushes a marker further than the allowed distance", () => {
    // Three markers stacked almost on top of each other: they cannot
    // all be separated within the allowance, so they are left close
    // rather than flung off their parts.
    const points = [
      { id: "a", x: 100, y: 100 },
      { id: "b", x: 100.5, y: 100 },
      { id: "c", x: 101, y: 100 },
    ];
    const out = separateMarkers(points);
    for (let i = 0; i < out.length; i += 1) {
      const moved = Math.hypot(out[i].x - points[i].x, out[i].y - points[i].y);
      assert.ok(
        moved <= MARKER_MAX_PUSH_PX + 1e-9,
        `marker ${points[i].id} moved ${moved}px, which is over the ${MARKER_MAX_PUSH_PX}px allowance`,
      );
    }
  });

  it("separates two markers that are exactly on top of each other", () => {
    const points = [
      { id: "a", x: 100, y: 100 },
      { id: "b", x: 100, y: 100 },
    ];
    const out = separateMarkers(points);
    const distance = Math.hypot(out[1].x - out[0].x, out[1].y - out[0].y);
    assert.ok(distance > 0, "the markers are not on top of each other");
  });

  it("handles one marker, and none", () => {
    assert.equal(separateMarkers([]).length, 0);
    const one = separateMarkers([{ id: "a", x: 1, y: 2 }]);
    assert.equal(one.length, 1);
    assert.equal(one[0].x, 1);
  });

  it("does not mutate the points it was given", () => {
    const points = [
      { id: "a", x: 100, y: 100 },
      { id: "b", x: 110, y: 100 },
    ];
    separateMarkers(points);
    assert.equal(points[0].x, 100);
    assert.equal(points[1].x, 110);
  });

  it("separates the real Chongqing markers at a phone's width", () => {
    // The real positions from the live API, and the drawing's size on
    // a 320px screen.
    //
    // The drawing is 1600x1000 -- NOT square -- and it is placed in
    // the page's 288px-wide column. So it is 288 x 180 on the screen,
    // and the y-positions scale by a DIFFERENT factor from the
    // x-positions. Getting that wrong makes the markers look far
    // closer together than they are, and it is the reason this test
    // has its own geometry rather than reusing the component's.
    const drawW = 288;
    const drawH = 180;
    const parts = [
      { id: "1", xPct: 19.81, yPct: 41 },
      { id: "2", xPct: 29.25, yPct: 33 },
      { id: "3", xPct: 35, yPct: 51 },
      { id: "4", xPct: 40.75, yPct: 57.6 },
      { id: "5", xPct: 20.7, yPct: 65.16 },
      { id: "6", xPct: 48.2, yPct: 72 },
      { id: "7", xPct: 81.25, yPct: 15.6 },
      { id: "8", xPct: 85.88, yPct: 65.8 },
    ];
    const points = parts.map((p) => ({
      id: p.id,
      x: (p.xPct / 100) * drawW,
      y: (p.yPct / 100) * drawH,
    }));

    // THE GEOMETRY SAYS NO.
    //
    // On a phone the drawing is 288x180, and eight markers cannot each
    // have 24px of clear space: the tightest cluster needs 48px
    // between centres and the drawing only offers 47.5px even after
    // every marker has been pushed as far as the allowance allows.
    //
    // That is arithmetic, not a bug, and no amount of pushing fixes
    // it. So the plan says the markers are an ILLUSTRATION there, and
    // the legend beside the drawing carries the interaction. The
    // reader still gets every part, named and numbered.
    const plan = planMarkers(points);
    assert.equal(
      plan.interactive,
      false,
      "the markers must not be interactive on a phone: the drawing is too small for compliant targets",
    );

    // The separation still happens, so the indicators do not sit on
    // top of each other -- they just cannot reach the clear space.
    const out = separateMarkers(points, MARKER_TARGET_MIN_PX);
    for (let i = 0; i < out.length; i += 1) {
      for (let j = i + 1; j < out.length; j += 1) {
        const distance = Math.hypot(out[j].x - out[i].x, out[j].y - out[i].y);
        assert.ok(
          distance > 0,
          `markers ${out[i].id} and ${out[j].id} are on top of each other`,
        );
      }
    }
  });

  it("separates the real Chongqing markers at a desktop's width", () => {
    // On a wide screen the target is 44px and the drawing is 720px
    // wide, so the markers are comfortably far apart and nothing needs
    // to move.
    const drawW = 720;
    const drawH = 450;
    const parts = [
      { id: "1", xPct: 19.81, yPct: 41 },
      { id: "2", xPct: 29.25, yPct: 33 },
      { id: "3", xPct: 35, yPct: 51 },
      { id: "4", xPct: 40.75, yPct: 57.6 },
      { id: "5", xPct: 20.7, yPct: 65.16 },
      { id: "6", xPct: 48.2, yPct: 72 },
      { id: "7", xPct: 81.25, yPct: 15.6 },
      { id: "8", xPct: 85.88, yPct: 65.8 },
    ];
    const points = parts.map((p) => ({
      id: p.id,
      x: (p.xPct / 100) * drawW,
      y: (p.yPct / 100) * drawH,
    }));

    const need = MARKER_TARGET_PX + MARKER_CLEAR_SPACE_PX;
    const out = separateMarkers(points, need);
    for (let i = 0; i < out.length; i += 1) {
      for (let j = i + 1; j < out.length; j += 1) {
        const distance = Math.hypot(out[j].x - out[i].x, out[j].y - out[i].y);
        assert.ok(
          distance >= need - 1e-9,
          `markers ${out[i].id} and ${out[j].id} are ${distance.toFixed(1)}px apart, which is under ${need}px`,
        );
      }
    }
  });
});

/* ── THE PLAN ───────────────────────────────────────────────────────── */
describe("planMarkers", () => {
  const CHONGQING = [
    { id: "1", xPct: 19.81, yPct: 41 },
    { id: "2", xPct: 29.25, yPct: 33 },
    { id: "3", xPct: 35, yPct: 51 },
    { id: "4", xPct: 40.75, yPct: 57.6 },
    { id: "5", xPct: 20.7, yPct: 65.16 },
    { id: "6", xPct: 48.2, yPct: 72 },
    { id: "7", xPct: 81.25, yPct: 15.6 },
    { id: "8", xPct: 85.88, yPct: 65.8 },
  ];

  const at = (drawW: number, drawH: number) =>
    CHONGQING.map((p) => ({
      id: p.id,
      x: (p.xPct / 100) * drawW,
      y: (p.yPct / 100) * drawH,
    }));

  it("makes the markers interactive at the house target on a desktop", () => {
    const plan = planMarkers(at(720, 450));
    assert.equal(plan.interactive, true);
    assert.equal(plan.target, MARKER_TARGET_PX);
  });

  it("makes the markers an illustration on a phone", () => {
    // The drawing is 280x176 on a 320px screen, and eight markers
    // cannot all be separated at any compliant size within the
    // allowance. So they are indicators and the legend carries the
    // interaction.
    const plan = planMarkers(at(280, 176));
    assert.equal(plan.interactive, false);
  });

  it("never goes below the WCAG minimum", () => {
    for (const width of [0, 100, 200, 280, 320, 360, 720, 2000]) {
      const plan = planMarkers(at(width, (width / 1600) * 1000));
      assert.ok(
        plan.target >= MARKER_TARGET_MIN_PX,
        `the target at ${width}px is under the WCAG minimum`,
      );
    }
  });

  it("decides on the geometry, not on the width alone", () => {
    // Two drawings of the SAME width, with different spacing.
    //
    // The roomy pair is already further apart than the house target,
    // so it keeps the 44px target with nothing moved. The crowded
    // pair needs more than the allowance allows, so the markers stop
    // being interactive.
    const roomy = [
      { id: "a", x: 0, y: 0 },
      { id: "b", x: 200, y: 0 },
    ];
    const crowded = [
      { id: "a", x: 0, y: 0 },
      { id: "b", x: 5, y: 0 },
    ];
    assert.equal(planMarkers(roomy).interactive, true);
    assert.equal(planMarkers(roomy).target, MARKER_TARGET_PX);
    assert.equal(planMarkers(crowded).interactive, false);
  });

  it("makes a single marker interactive", () => {
    const plan = planMarkers([{ id: "a", x: 1, y: 1 }]);
    assert.equal(plan.interactive, true);
  });
});
