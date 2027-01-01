/**
 * THE TRAVEL MAP OF AN INGREDIENT, laid out at build time.
 *
 * The page draws this as a plain SVG, so the whole journey is on the page
 * without JavaScript. Positions are in pixels of the frame, which keeps
 * marks and letters the same size on every map; the land is scaled under
 * them.
 */

import { type Point, project } from "./atlasView.ts";

export type LngLat = [lng: number, lat: number];

export interface JourneyStep {
  kind: "home" | "carried" | "recorded";
  date: string;
  place: string;
  text: string;
  certainty: "documented" | "likely" | "disputed";
  source: number;
  points: { at: LngLat; label?: string }[];
  countries: string[];
  roads: { from: LngLat; to: LngLat }[];
}

export interface JourneyFrame {
  width: number;
  height: number;
  /** Room kept free around the marks. */
  margin: number;
  /** The radius of a numbered mark. */
  mark: number;
}

export const WIDE_FRAME: JourneyFrame = {
  width: 760,
  height: 480,
  margin: 76,
  mark: 12,
};
export const PHONE_FRAME: JourneyFrame = {
  width: 360,
  height: 290,
  margin: 36,
  mark: 11,
};

export interface JourneyLabel {
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
  text: string;
}
export interface JourneyLayout {
  /** The land's own transform: map units to pixels. */
  land: { x: number; y: number; scale: number };
  /** The part of the map in the frame, in map units. */
  view: [left: number, top: number, right: number, bottom: number];
  pins: {
    step: number;
    x: number;
    y: number;
    hollow: boolean;
    label: JourneyLabel;
  }[];
  roads: { step: number; line: string; tip: string | null }[];
  /** Places on a road that have no number of their own. */
  stops: { step: number; x: number; y: number }[];
}

/** Never closer than this many map units across, so a place has a context. */
const CLOSEST = 150;
const CLOSEST_FOCUS = 95;
/** A step this narrow gets a phone map of its own. */
const CROWDED = 80;

const same = (a: LngLat, b: LngLat) => a[0] === b[0] && a[1] === b[1];
const placesOf = (step: JourneyStep): LngLat[] => [
  ...step.points.map((p) => p.at),
  ...step.roads.flatMap((r) => [r.from, r.to]),
];

/** Steps whose roads are too short to read on a phone's map of the whole. */
export function crowdedSteps(steps: JourneyStep[]): number[] {
  const width = (all: LngLat[]) => {
    const xs = all.map(([lng, lat]) => project(lng, lat)[0]);
    return Math.max(...xs) - Math.min(...xs);
  };
  if (width(steps.flatMap(placesOf)) < CROWDED * 2) return [];
  return steps.flatMap((step, i) =>
    step.roads.length > 0 && width(placesOf(step)) < CROWDED ? [i + 1] : [],
  );
}

type Box = [number, number, number, number];
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
  Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/** A close enough width for 14 px Work Sans. */
const LETTER = 7.4;
const LINE = 16;

function placeLabel(
  text: string,
  [x, y]: Point,
  frame: JourneyFrame,
  taken: Box[],
): { label: JourneyLabel; box: Box } {
  const wide = text.length * LETTER;
  const gap = frame.mark + 6;
  // Above or below, a long name moves sideways to stay in the frame.
  const inside = Math.max(
    wide / 2 + 14,
    Math.min(x, frame.width - wide / 2 - 14),
  );
  const options: { label: JourneyLabel; box: Box }[] = [
    {
      label: { x: x + gap, y, anchor: "start", text },
      box: [x + gap, y - LINE / 2, x + gap + wide, y + LINE / 2],
    },
    {
      label: { x: x - gap, y, anchor: "end", text },
      box: [x - gap - wide, y - LINE / 2, x - gap, y + LINE / 2],
    },
    ...[-(gap + 5), gap + 6].map((dy) => ({
      label: { x: inside, y: y + dy, anchor: "middle" as const, text },
      box: [
        inside - wide / 2,
        y + dy - LINE / 2,
        inside + wide / 2,
        y + dy + LINE / 2,
      ] as Box,
    })),
  ];
  const cost = (box: Box) => {
    const outside =
      Math.max(0, 6 - box[0]) +
      Math.max(0, box[2] - frame.width + 6) +
      Math.max(0, 6 - box[1]) +
      Math.max(0, box[3] - frame.height + 6);
    return outside * 40 + taken.reduce((sum, t) => sum + overlap(box, t), 0);
  };
  return options.reduce((best, option) =>
    cost(option.box) < cost(best.box) ? option : best,
  );
}

const n = (value: number) => +value.toFixed(1);

/** Lay the journey out in a frame. `focus` shows one step close up. */
export function layoutJourney(
  steps: JourneyStep[],
  frame: JourneyFrame,
  focus?: number,
): JourneyLayout {
  const inView = focus === undefined ? steps : steps.slice(focus - 1, focus);
  const units = inView.flatMap(placesOf).map(([lng, lat]) => project(lng, lat));
  const closest = focus === undefined ? CLOSEST : CLOSEST_FOCUS;
  const xs = units.map((p) => p[0]);
  const ys = units.map((p) => p[1]);
  const wide = Math.max(Math.max(...xs) - Math.min(...xs), closest);
  const high = Math.max(Math.max(...ys) - Math.min(...ys), 40);
  const scale = Math.min(
    (frame.width - frame.margin * 2) / wide,
    (frame.height - frame.margin * 2) / high,
  );
  const left =
    frame.width / 2 - (scale * (Math.min(...xs) + Math.max(...xs))) / 2;
  const top =
    frame.height / 2 - (scale * (Math.min(...ys) + Math.max(...ys))) / 2;
  const at = ([lng, lat]: LngLat): Point => {
    const [x, y] = project(lng, lat);
    return [x * scale + left, y * scale + top];
  };

  const numbered = steps.flatMap((s) => s.points.map((p) => p.at));
  const taken: Box[] = numbered.map((place) => {
    const [x, y] = at(place);
    const r = frame.mark + 2;
    return [x - r, y - r, x + r, y + r];
  });

  const roads: JourneyLayout["roads"] = [];
  const stops: JourneyLayout["stops"] = [];
  steps.forEach((step, i) => {
    for (const { from, to } of step.roads) {
      const a = at(from);
      const b = at(to);
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      // Every road bends to the north, so two of them never lie on
      // each other and none looks like a surveyed route.
      let nx = (b[1] - a[1]) / length;
      let ny = -(b[0] - a[0]) / length;
      if (ny > 0) [nx, ny] = [-nx, -ny];
      const bend = Math.min(length * 0.2, 80);
      const middle: Point = [
        (a[0] + b[0]) / 2 + nx * bend,
        (a[1] + b[1]) / 2 + ny * bend,
      ];
      const short = (end: Point, by: number): Point => {
        const dx = middle[0] - end[0];
        const dy = middle[1] - end[1];
        const d = Math.hypot(dx, dy) || 1;
        return [end[0] + (dx / d) * by, end[1] + (dy / d) * by];
      };
      const ends = numbered.some((p) => same(p, to));
      const starts = numbered.some((p) => same(p, from));
      const s = short(a, starts ? frame.mark : 5);
      const e = short(b, ends ? frame.mark + 4 : 8);
      for (let t = 0.1; t < 1; t += 0.1) {
        const u = 1 - t;
        const x = u * u * a[0] + 2 * u * t * middle[0] + t * t * b[0];
        const y = u * u * a[1] + 2 * u * t * middle[1] + t * t * b[1];
        taken.push([x - 4, y - 4, x + 4, y + 4]);
      }
      const angle =
        (Math.atan2(e[1] - middle[1], e[0] - middle[0]) * 180) / Math.PI;
      roads.push({
        step: i + 1,
        line: `M${n(s[0])} ${n(s[1])}Q${n(middle[0])} ${n(middle[1])} ${n(e[0])} ${n(e[1])}`,
        // A road too short for its arrow keeps the line only.
        tip:
          length < frame.mark * 2 + 14
            ? null
            : `translate(${n(e[0])} ${n(e[1])}) rotate(${n(angle)})`,
      });
      for (const end of [from, to]) {
        const [x, y] = at(end);
        if (
          !numbered.some((p) => same(p, end)) &&
          !stops.some((stop) => stop.x === n(x) && stop.y === n(y))
        ) {
          stops.push({ step: i + 1, x: n(x), y: n(y) });
        }
      }
    }
  });

  const pins = steps.flatMap((step, i) =>
    step.points.flatMap((point) => {
      const spot = at(point.at);
      // A close-up shows only what lies in it. The name of a place outside
      // would be moved into the frame and stand at the wrong spot.
      const [x, y] = spot;
      if (x < 0 || y < 0 || x > frame.width || y > frame.height) return [];
      const { label, box } = placeLabel(
        point.label ?? step.place,
        spot,
        frame,
        taken,
      );
      taken.push(box);
      return {
        step: i + 1,
        x: n(spot[0]),
        y: n(spot[1]),
        hollow: step.kind === "recorded",
        label: { ...label, x: n(label.x), y: n(label.y) },
      };
    }),
  );

  return {
    land: { x: n(left), y: n(top), scale: +scale.toFixed(4) },
    view: [
      -left / scale,
      -top / scale,
      (frame.width - left) / scale,
      (frame.height - top) / scale,
    ],
    pins,
    roads,
    stops,
  };
}
