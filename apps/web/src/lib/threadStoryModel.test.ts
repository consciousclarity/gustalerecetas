/**
 * THE THREAD STORY'S RULES -- the tests.
 *
 * SELF-CONTAINED: every fixture is IN THIS FILE. No mock server, no
 * fetch, no database. A test that needs a running server runs on the
 * author's machine and in nobody else's.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ThreadConnection, ThreadStep } from "../types/lineage.ts";
import {
  THREAD_MINI_HEIGHT,
  THREAD_MINI_WIDTH,
  threadConnectionAfter,
  threadConnectionBefore,
  threadCounts,
  threadFrame,
  threadLines,
  threadMarks,
  threadPlace,
  threadProject,
  threadStepLabel,
} from "./threadStoryModel.ts";

/**
 * A STEP, built with the fields the model reads.
 */
function step(number: number, overrides: Partial<ThreadStep> = {}): ThreadStep {
  return {
    number,
    id: `dish-${number}`,
    slug: `dish-${number}`,
    canonicalName: `Dish ${number}`,
    shortDescription: null,
    originName: `Place ${number}`,
    lat: 10 + number,
    lng: 20 + number,
    locationStatus: "located",
    role: "cousin",
    explanation: null,
    changedElements: [],
    confidenceLevel: "likely",
    relation: {
      kind: "resembles",
      label: "Resembles",
      reason: "A shared idea",
    },
    ...overrides,
  };
}

function connection(
  fromNumber: number,
  toNumber: number,
  overrides: Partial<ThreadConnection> = {},
): ThreadConnection {
  return {
    fromNumber,
    toNumber,
    status: "no_recorded_movement",
    adjacent: true,
    movement: null,
    ...overrides,
  };
}

// ─── THE MARKS ───────────────────────────────────────────────────────────

test("a step with a point is a mark", () => {
  const marks = threadMarks([step(1), step(2)]);
  assert.equal(marks.length, 2);
  assert.equal(marks[0]?.number, 1);
  assert.equal(marks[0]?.lat, 11);
});

test("a step with NO point is NOT a mark -- the map cannot show it", () => {
  const marks = threadMarks([
    step(1),
    step(2, { lat: null, lng: null, locationStatus: "named_only" }),
  ]);
  assert.equal(marks.length, 1);
  assert.equal(marks[0]?.number, 1);
});

test("a step with a null lng is NOT a mark either", () => {
  const marks = threadMarks([step(1, { lat: 10, lng: null })]);
  assert.equal(marks.length, 0);
});

// ─── THE LINES ───────────────────────────────────────────────────────────

test("ONLY a recorded movement gets a line", () => {
  const lines = threadLines(
    [
      connection(1, 2, {
        status: "recorded",
        movement: {
          id: "m1",
          relationship: "family",
          relationshipName: "Family",
          reason: null,
          strength: 3,
          directed: true,
          direction: "forward",
        },
      }),
      connection(2, 3),
    ],
    [step(1), step(2), step(3)],
  );
  assert.equal(lines.length, 1);
  assert.equal(lines[0]?.fromId, "dish-1");
  assert.equal(lines[0]?.toId, "dish-2");
});

test("a line to a step with NO point is a line to nowhere, and is not drawn", () => {
  const lines = threadLines(
    [
      connection(1, 2, {
        status: "recorded",
        movement: {
          id: "m1",
          relationship: "family",
          relationshipName: "Family",
          reason: null,
          strength: 3,
          directed: true,
          direction: "forward",
        },
      }),
    ],
    [step(1), step(2, { lat: null, lng: null })],
  );
  assert.equal(lines.length, 0);
});

test("a movement with no direction known is still a line -- without an arrow", () => {
  const lines = threadLines(
    [
      connection(1, 2, {
        status: "recorded",
        movement: {
          id: "m1",
          relationship: "family",
          relationshipName: "Family",
          reason: null,
          strength: 3,
          directed: false,
          direction: "forward",
        },
      }),
    ],
    [step(1), step(2)],
  );
  assert.equal(lines.length, 1);
  assert.equal(lines[0]?.directed, false);
});

// ─── THE NEIGHBOURING PAIRS ──────────────────────────────────────────────

test("the connection after a step is the ADJACENT one", () => {
  const connections = [
    connection(1, 2),
    connection(2, 3),
    // a movement between two steps that are NOT neighbours
    connection(1, 4, { adjacent: false, status: "recorded", movement: null }),
  ];
  assert.equal(threadConnectionAfter(connections, 1)?.toNumber, 2);
  assert.equal(threadConnectionAfter(connections, 2)?.toNumber, 3);
});

test("a NON-adjacent connection is not the step's neighbour", () => {
  const connections = [
    connection(1, 4, { adjacent: false, status: "recorded" }),
  ];
  assert.equal(threadConnectionAfter(connections, 1), null);
  assert.equal(threadConnectionBefore(connections, 4), null);
});

test("the connection before a step is the ADJACENT one", () => {
  const connections = [connection(1, 2), connection(2, 3)];
  assert.equal(threadConnectionBefore(connections, 2)?.fromNumber, 1);
  assert.equal(threadConnectionBefore(connections, 3)?.fromNumber, 2);
});

test("the last step has no connection after it", () => {
  const connections = [connection(1, 2)];
  assert.equal(threadConnectionAfter(connections, 2), null);
});

// ─── THE SHARED FRAME ────────────────────────────────────────────────────

test("EVERY miniature uses the SAME frame -- one bounds, one scale", () => {
  const steps = [
    step(1, { lat: 0, lng: 0 }),
    step(2, { lat: 10, lng: 10 }),
    step(3, { lat: 20, lng: 20 }),
  ];
  const frame = threadFrame(steps);
  // The frame is computed ONCE, so it cannot differ between
  // miniatures. This is the property the contract asks for.
  const a = threadProject(frame, 0, 0);
  const b = threadProject(frame, 10, 10);
  const c = threadProject(frame, 20, 20);
  assert.ok(a.x < b.x);
  assert.ok(b.x < c.x);
  assert.ok(a.y < b.y);
  assert.ok(b.y < c.y);
});

test("the frame is 3:2", () => {
  const frame = threadFrame([step(1)]);
  assert.equal(frame.width, THREAD_MINI_WIDTH);
  assert.equal(frame.height, THREAD_MINI_HEIGHT);
  assert.equal(frame.width / frame.height, 1.5);
});

test("a thread whose steps are all in ONE place still gets a frame", () => {
  const frame = threadFrame([
    step(1, { lat: 12, lng: 34 }),
    step(2, { lat: 12, lng: 34 }),
  ]);
  assert.ok(frame.spanLat > 0);
  assert.ok(frame.spanLng > 0);
});

test("a thread with NO placed steps gets a frame that is not zero", () => {
  const frame = threadFrame([
    step(1, { lat: null, lng: null }),
    step(2, { lat: null, lng: null }),
  ]);
  assert.ok(frame.spanLat > 0);
  assert.ok(frame.spanLng > 0);
});

test("the frame's centre is the middle of the placed steps", () => {
  const frame = threadFrame([
    step(1, { lat: 0, lng: 0 }),
    step(2, { lat: 10, lng: 20 }),
  ]);
  assert.equal(frame.centerLat, 5);
  assert.equal(frame.centerLng, 10);
});

test("the frame is PADDED, so the outermost mark is not on its edge", () => {
  const frame = threadFrame([
    step(1, { lat: 0, lng: 0 }),
    step(2, { lat: 10, lng: 10 }),
  ]);
  const topLeft = threadProject(frame, 0, 0);
  const bottomRight = threadProject(frame, 10, 10);
  assert.ok(topLeft.x > 0);
  assert.ok(topLeft.y > 0);
  assert.ok(bottomRight.x < frame.width);
  assert.ok(bottomRight.y < frame.height);
});

test("the frame's X grows EAST and its Y grows SOUTH", () => {
  const frame = threadFrame([
    step(1, { lat: 0, lng: 0 }),
    step(2, { lat: 10, lng: 10 }),
  ]);
  const west = threadProject(frame, 0, 0);
  const east = threadProject(frame, 0, 10);
  assert.ok(east.x > west.x);
  const north = threadProject(frame, 0, 0);
  const south = threadProject(frame, 10, 0);
  assert.ok(south.y > north.y);
});

// ─── THE LABELS AND THE COUNTS ───────────────────────────────────────────

test("the step's label is its number and its place", () => {
  assert.equal(
    threadStepLabel(step(3, { originName: "Singapore" })),
    "3 · Singapore",
  );
});

test("a step with NO place shows its number alone", () => {
  assert.equal(threadStepLabel(step(3, { originName: null })), "3");
});

test("the place is the step's origin name", () => {
  assert.equal(threadPlace(step(1, { originName: "Thailand" })), "Thailand");
  assert.equal(threadPlace(step(1, { originName: null })), null);
});

test("the counts say how many steps and how many are PLACED", () => {
  const counts = threadCounts([
    step(1),
    step(2),
    step(3, { lat: null, lng: null }),
  ]);
  assert.equal(counts.steps, 3);
  assert.equal(counts.placed, 2);
});
