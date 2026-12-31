import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  crowdedSteps,
  type JourneyStep,
  layoutJourney,
  PHONE_FRAME,
  WIDE_FRAME,
} from "./ingredientJourney.ts";

const { pages } = JSON.parse(
  readFileSync(
    new URL("../../scripts/mock-ingredient-pages.json", import.meta.url),
    "utf-8",
  ),
) as { pages: Record<string, { journey: { steps: JourneyStep[] } }> };
const stepsOf = (slug: string) => pages[slug]?.journey.steps ?? [];

test("every mark of every sample stands inside its frame", () => {
  for (const slug of Object.keys(pages)) {
    for (const frame of [WIDE_FRAME, PHONE_FRAME]) {
      const { pins } = layoutJourney(stepsOf(slug), frame);
      assert.ok(pins.length >= stepsOf(slug).length);
      for (const pin of pins) {
        assert.ok(pin.x >= frame.mark && pin.x <= frame.width - frame.mark);
        assert.ok(pin.y >= frame.mark && pin.y <= frame.height - frame.mark);
      }
    }
  }
});

test("a road is drawn only for a step that names one", () => {
  for (const slug of Object.keys(pages)) {
    const steps = stepsOf(slug);
    const { roads } = layoutJourney(steps, WIDE_FRAME);
    assert.equal(roads.length, steps.flatMap((s) => s.roads).length);
    for (const road of roads) {
      assert.equal(steps[road.step - 1]?.kind, "carried");
    }
  }
});

test("a place that was only recorded has a hollow mark", () => {
  const steps = stepsOf("potato");
  for (const pin of layoutJourney(steps, WIDE_FRAME).pins) {
    assert.equal(pin.hollow, steps[pin.step - 1]?.kind === "recorded");
  }
});

test("Rome and Mons are stops on the way, without a number", () => {
  const { stops } = layoutJourney(stepsOf("potato"), WIDE_FRAME);
  assert.deepEqual(
    stops.map((s) => s.step),
    [4, 4],
  );
});

test("labels do not cover each other or the marks", () => {
  for (const slug of Object.keys(pages)) {
    const { pins } = layoutJourney(stepsOf(slug), WIDE_FRAME);
    const boxes = pins.map(({ label }) => {
      const wide = label.text.length * 7.4;
      const left =
        label.anchor === "start"
          ? label.x
          : label.anchor === "end"
            ? label.x - wide
            : label.x - wide / 2;
      return [left, label.y - 8, left + wide, label.y + 8] as const;
    });
    boxes.forEach((a, i) => {
      assert.ok(a[0] >= 0 && a[2] <= WIDE_FRAME.width, `${slug} label ${i}`);
      boxes.slice(i + 1).forEach((b) => {
        const apart =
          a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
        assert.ok(apart, `${slug}: two labels overlap`);
      });
    });
  }
});

test("only a step too small for the phone gets a map of its own", () => {
  assert.deepEqual(crowdedSteps(stepsOf("potato")), [4]);
  assert.deepEqual(crowdedSteps(stepsOf("stone-flower")), []);
});

test("a long name at the edge of the map is not cut off", () => {
  const at = (place: string, lng: number, lat: number): JourneyStep => ({
    kind: "recorded",
    date: "About 900",
    place,
    text: "It was there.",
    certainty: "documented",
    source: 0,
    points: [{ at: [lng, lat] }],
    countries: [],
    roads: [],
  });
  const { pins } = layoutJourney(
    [
      at("Eastern Mediterranean", 35.5, 34),
      at("Iran", 54, 32.5),
      at("Japan", 138, 36),
    ],
    WIDE_FRAME,
  );
  const label = pins[0]?.label;
  assert.equal(label?.anchor, "middle");
  assert.ok((label?.x ?? 0) - (21 * 7.4) / 2 >= 0);
});

test("a close-up leaves out the places that lie outside it", () => {
  const step = (
    place: string,
    at: [number, number],
    from?: [number, number],
  ): JourneyStep => ({
    kind: from ? "carried" : "recorded",
    date: "About 900",
    place,
    text: "It was there.",
    certainty: "likely",
    source: 0,
    points: [{ at }],
    countries: [],
    roads: from ? [{ from, to: at }] : [],
  });
  const steps = [
    step("China", [103.9, 36.6]),
    step("Eastern and northern Europe", [28, 50], [53, 33]),
  ];
  const { pins } = layoutJourney(steps, PHONE_FRAME, 2);
  assert.deepEqual(
    pins.map((pin) => pin.step),
    [2],
  );
});
