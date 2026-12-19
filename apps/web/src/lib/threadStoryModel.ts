/**
 * THE THREAD STORY'S RULES.
 *
 * Pure functions, shared by the page (which renders them) and the
 * map island (which draws them). ONE source of truth, so the text a
 * reader sees and the marks on the map cannot disagree.
 *
 * Nothing here fetches, and nothing here touches the DOM.
 */
import type { ThreadConnection, ThreadStep } from "../types/lineage.ts";

/**
 * A STEP AS THE MAP DRAWS IT.
 *
 * A step with no point is NOT on the map -- it is a place in words.
 * The map's source carries only the located steps, so the map cannot
 * show a mark the record does not place.
 */
export interface ThreadMark {
  /** The step's number, as the reader sees it. */
  number: number;
  /** The step's id -- the map's feature property. */
  id: string;
  slug: string;
  name: string;
  lat: number;
  lng: number;
}

/**
 * A LINE AS THE MAP DRAWS IT.
 *
 * ONLY A RECORDED MOVEMENT GETS A LINE. A pair with no recorded
 * movement has no line at all: not a faint one, not a dashed one.
 */
export interface ThreadLine {
  /** The line's id. */
  id: string;
  fromId: string;
  toId: string;
  /** True when the line may carry an arrow. */
  directed: boolean;
  /** Which way the arrow points. */
  direction: "forward" | "backward";
}

/**
 * THE STEPS THAT ARE ON THE MAP.
 *
 * A step is on the map when the record carries a coordinate for it.
 */
export function threadMarks(steps: ThreadStep[]): ThreadMark[] {
  const marks: ThreadMark[] = [];
  for (const step of steps) {
    if (step.lat === null || step.lng === null) continue;
    marks.push({
      number: step.number,
      id: step.id,
      slug: step.slug,
      name: step.canonicalName,
      lat: step.lat,
      lng: step.lng,
    });
  }
  return marks;
}

/**
 * THE LINES THE MAP DRAWS.
 *
 * ONLY A RECORDED MOVEMENT, and only between two steps that are BOTH
 * on the map -- a line to a place the map cannot show would be a
 * line to nowhere.
 */
export function threadLines(
  connections: ThreadConnection[],
  steps: ThreadStep[],
): ThreadLine[] {
  const byNumber = new Map(steps.map((step) => [step.number, step]));
  const lines: ThreadLine[] = [];
  for (const connection of connections) {
    if (connection.status !== "recorded") continue;
    if (!connection.movement) continue;
    const from = byNumber.get(connection.fromNumber);
    const to = byNumber.get(connection.toNumber);
    if (!from || !to) continue;
    // Both ends must be PLACED: a line to a step with no point is a
    // line to nowhere.
    if (from.lat === null || from.lng === null) continue;
    if (to.lat === null || to.lng === null) continue;
    lines.push({
      id: connection.movement.id,
      fromId: from.id,
      toId: to.id,
      directed: connection.movement.directed,
      direction: connection.movement.direction,
    });
  }
  return lines;
}

/**
 * THE CONNECTION BETWEEN A STEP AND THE NEXT ONE.
 *
 * The page asks this for the step the reader is looking at, and the
 * answer is either a recorded movement or the honest admission that
 * the record has none.
 */
export function threadConnectionAfter(
  connections: ThreadConnection[],
  stepNumber: number,
): ThreadConnection | null {
  return (
    connections.find(
      (connection) =>
        connection.adjacent && connection.fromNumber === stepNumber,
    ) ?? null
  );
}

/**
 * THE CONNECTION BEFORE A STEP.
 */
export function threadConnectionBefore(
  connections: ThreadConnection[],
  stepNumber: number,
): ThreadConnection | null {
  return (
    connections.find(
      (connection) => connection.adjacent && connection.toNumber === stepNumber,
    ) ?? null
  );
}

/**
 * THE SMALL MULTIPLES' SHARED FRAME.
 *
 * EVERY MINI MAP USES THE SAME SCALE AND THE SAME KEY.
 *
 * That is why the bounds are computed ONCE, from every located step,
 * and shared by every miniature. A miniature with its own bounds would
 * zoom to its own dish, and eight dishes would look like eight
 * different scales -- which is the thing the contract forbids.
 *
 * So: one bounds, one projection, eight views into it.
 */
export interface ThreadFrame {
  /** The frame's width and height, in the SVG's own units. */
  width: number;
  height: number;
  /** The centre of the frame, in degrees. */
  centerLat: number;
  centerLng: number;
  /** How many degrees one unit covers, per axis. */
  spanLat: number;
  spanLng: number;
}

/**
 * THE MINI MAP'S SIZE.
 *
 * 3:2, the aspect the component's spec asks for.
 */
export const THREAD_MINI_WIDTH = 240;
export const THREAD_MINI_HEIGHT = 160;

/**
 * THE SMALLEST FRAME THE PROJECTION WILL DRAW.
 *
 * A thread whose steps all sit in one place would otherwise get a
 * frame of zero degrees -- and every miniature would be a single point
 * in the middle of nothing.
 */
const MIN_SPAN_DEGREES = 4;

/**
 * THE SHARED FRAME, FROM EVERY LOCATED STEP.
 *
 * The frame is PADDED, so the outermost mark is not on the frame's
 * edge: a dish's own point would otherwise be half out of the picture.
 */
export function threadFrame(steps: ThreadStep[]): ThreadFrame {
  const located = steps.filter(
    (step) => step.lat !== null && step.lng !== null,
  );
  if (located.length === 0) {
    return {
      width: THREAD_MINI_WIDTH,
      height: THREAD_MINI_HEIGHT,
      centerLat: 0,
      centerLng: 0,
      spanLat: MIN_SPAN_DEGREES,
      spanLng: MIN_SPAN_DEGREES,
    };
  }
  const lats = located.map((step) => step.lat as number);
  const lngs = located.map((step) => step.lng as number);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;
  // A tenth of the span of padding on every side, and never less than
  // MIN_SPAN_DEGREES on either axis -- so the frame is a frame, and
  // not a point.
  const padLat = Math.max((maxLat - minLat) * 0.1, MIN_SPAN_DEGREES / 2);
  const padLng = Math.max((maxLng - minLng) * 0.1, MIN_SPAN_DEGREES / 2);
  return {
    width: THREAD_MINI_WIDTH,
    height: THREAD_MINI_HEIGHT,
    centerLat,
    centerLng,
    spanLat: maxLat - minLat + padLat * 2,
    spanLng: maxLng - minLng + padLng * 2,
  };
}

/**
 * A PLACE'S POSITION IN THE SHARED FRAME.
 *
 * The frame's X grows EAST and its Y grows SOUTH, because an SVG's Y
 * grows down. The projection is a PLANE one -- a rectangle of degrees
 * -- and not a Mercator one, because a miniature at this size cannot
 * show the difference, and the plane one keeps the small multiples
 * honestly comparable with each other.
 */
export function threadProject(
  frame: ThreadFrame,
  lat: number,
  lng: number,
): { x: number; y: number } {
  const x =
    frame.width / 2 + ((lng - frame.centerLng) / frame.spanLng) * frame.width;
  const y =
    frame.height / 2 + ((lat - frame.centerLat) / frame.spanLat) * frame.height;
  return { x, y };
}

/**
 * THE STEP'S PLACE, OR WHY IT HAS NONE.
 *
 * The three cases, in the words the page uses.
 */
export function threadPlace(step: ThreadStep): string | null {
  return step.originName ?? null;
}

/**
 * THE STEP'S LABEL: "‹n› · ‹place›".
 *
 * The number and the place, which is what the small multiple's
 * caption asks for. A step with no place shows its number alone.
 */
export function threadStepLabel(step: ThreadStep): string {
  const place = threadPlace(step);
  return place ? `${step.number} · ${place}` : String(step.number);
}

/**
 * THE COUNT OF STEPS, AND OF PLACED STEPS.
 *
 * The header's kicker counts the STEPS -- the dishes -- and the map's
 * note counts the PLACED ones, because a thread can hold a dish the
 * record has no point for.
 */
export function threadCounts(steps: ThreadStep[]): {
  steps: number;
  placed: number;
} {
  return {
    steps: steps.length,
    placed: steps.filter((step) => step.lat !== null && step.lng !== null)
      .length,
  };
}
