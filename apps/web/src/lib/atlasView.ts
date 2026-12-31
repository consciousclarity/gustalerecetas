/**
 * THE ATLAS MAP'S ARITHMETIC — shared by the page, which draws the
 * countries at build time, and by the script that moves the map.
 *
 * The map is an SVG in Web Mercator, 1000 units wide. A VIEW is the map
 * unit at the centre of the frame and a scale in pixels per unit, so a
 * mark keeps its size on the screen at every zoom.
 */

export type Point = [x: number, y: number];
/** left, top, right, bottom, in map units. */
export type Box = [number, number, number, number];
export interface View {
  x: number;
  y: number;
  k: number;
}
export interface Frame {
  width: number;
  height: number;
  /** The part of the frame's right side a panel covers. */
  covered: number;
}

export const MAP_WIDTH = 1000;
/** The inhabited world: from the north of Greenland to Tierra del Fuego. */
export const WORLD_BOX: Box = [0, 205, MAP_WIDTH, 690];
/** The closest zoom, in pixels per unit. Deeper, the outlines get coarse. */
export const MAX_SCALE = 30;

const MAX_LAT = 80;
const MIN_LAT = -58;

/** Longitude and latitude to map units. */
export function project(lng: number, lat: number): Point {
  const clamped = Math.max(MIN_LAT, Math.min(MAX_LAT, lat));
  const y = Math.log(Math.tan(Math.PI / 4 + (clamped * Math.PI) / 360));
  return [((lng + 180) / 360) * MAP_WIDTH, ((1 - y / Math.PI) / 2) * MAP_WIDTH];
}

/** The view that shows the whole world. */
export function worldView(frame: Frame): View {
  const [left, top, right, bottom] = WORLD_BOX;
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    k: Math.min(frame.width / (right - left), frame.height / (bottom - top)),
  };
}

/** The view that shows a box, in the part of the frame no panel covers. */
export function viewOf(box: Box, frame: Frame, margin: number): View {
  const free = frame.width - frame.covered;
  const wide = Math.max(box[2] - box[0], 0.1);
  const high = Math.max(box[3] - box[1], 0.1);
  const k = Math.min(
    Math.max(free - margin * 2, 40) / wide,
    Math.max(frame.height - margin * 2, 40) / high,
    MAX_SCALE,
  );
  return {
    k,
    x: (box[0] + box[2]) / 2 + frame.covered / 2 / k,
    y: (box[1] + box[3]) / 2,
  };
}

/** The box around points, never smaller than a comfortable look round. */
export function boxAround(points: Point[], minWide = 14, minHigh = 8): Box {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const box: Box = [
    Math.min(...xs),
    Math.min(...ys),
    Math.max(...xs),
    Math.max(...ys),
  ];
  const wide = Math.max(0, minWide - (box[2] - box[0])) / 2;
  const high = Math.max(0, minHigh - (box[3] - box[1])) / 2;
  return [box[0] - wide, box[1] - high, box[2] + wide, box[3] + high];
}

/** Where a map unit stands in the frame, in pixels. */
export function onScreen(point: Point, view: View, frame: Frame): Point {
  return [
    frame.width / 2 + (point[0] - view.x) * view.k,
    frame.height / 2 + (point[1] - view.y) * view.k,
  ];
}

/** Records that would cover each other share one mark. */
export function groupClose<T extends { point: Point | null }>(
  items: T[],
  scale: number,
  gap = 20,
): { point: Point; members: number[] }[] {
  const groups: { point: Point; members: number[] }[] = [];
  items.forEach((item, index) => {
    const { point } = item;
    if (!point) return;
    const near = groups.find(
      (g) =>
        Math.hypot(g.point[0] - point[0], g.point[1] - point[1]) * scale < gap,
    );
    if (near) near.members.push(index);
    else groups.push({ point, members: [index] });
  });
  return groups;
}

/** "3", "2, 5", or "1 +6" when the numbers would not fit on the mark. */
export function markText(members: number[]): string {
  const numbers = members.map((i) => i + 1);
  return numbers.length > 3
    ? `${numbers[0]} +${numbers.length - 1}`
    : numbers.join(", ");
}

/** Lower case without accents, so "pho" finds "Phở". */
export function foldText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .replace(/ı/g, "i")
    .toLowerCase()
    .trim();
}

/**
 * How well a name answers a search: 0 when it starts with the words, 1
 * when one of its words does, 2 when they stand anywhere, null if not.
 */
export function matchRank(name: string, search: string): number | null {
  const wanted = foldText(search);
  if (!wanted) return null;
  const folded = foldText(name);
  if (folded.startsWith(wanted)) return 0;
  if (folded.includes(` ${wanted}`)) return 1;
  return folded.includes(wanted) ? 2 : null;
}

/** How dark a country is: the more dishes, the darker. */
export function shadeOf(dishes: number): 0 | 1 | 2 | 3 {
  if (dishes >= 8) return 3;
  if (dishes >= 3) return 2;
  return dishes > 0 ? 1 : 0;
}

export function dishCountText(count: number): string {
  return count === 1 ? "1 dish" : `${count} dishes`;
}
