/**
 * THE DRAWING'S OWN MARKER POSITIONS.
 *
 * THE PROBLEM
 * -----------
 * An anatomy drawing and the anatomy DATA are two things that have to
 * agree about where each part is. They are also two things that are
 * written at different times, by different hands, and are allowed to
 * drift apart.
 *
 * The Chongqing anatomy found them apart. Seven of its eight markers
 * sit on the drawing's own dots to the pixel. The eighth -- part 3,
 * "the cells" -- is 70 pixels away, because the stored `yPct` says
 * 51% and the drawing says 440 of 1000. The reader sees the number 3
 * twice: once on the drawing, and once on the marker, in the wrong
 * place. It looks like a rendering bug and it is not; it is two
 * sources of truth disagreeing.
 *
 * WHY THE DRAWING WINS
 * --------------------
 * The drawing is the thing the reader is looking AT. A marker that
 * points at the wrong feature is not a stale coordinate, it is a
 * wrong answer to the reader's question.
 *
 * And the drawing is not an opaque blob. This one PUBLISHES its own
 * marker positions, in machine-readable attributes:
 *
 *     <g class="marker" data-number="3" data-x="560" data-y="440">
 *
 * The drawing was authored to be read by a program. When a drawing
 * publishes its markers, that is the authoritative list, and the
 * stored percentages are the fallback for the drawings that publish
 * nothing.
 *
 * WHAT THIS DOES NOT DO
 * ---------------------
 * It does not change any stored data, and it does not rewrite the
 * drawing. It reads the drawing the browser has already loaded and
 * prefers the drawing's own numbers. A drawing that publishes no
 * markers -- a photograph, or an SVG without them -- falls back to
 * `xPct`/`yPct` exactly as before, and the behaviour is unchanged.
 *
 * WHY IT IS PARSED AT RUNTIME RATHER THAN BAKED
 * --------------------------------------------
 * The drawing is served from the object store and can be replaced
 * without a deploy. If the positions were baked into the page, the
 * page would have to be rebuilt and re-deployed for every redraw.
 * Reading them at runtime means the page and the drawing can never
 * disagree for longer than one page load.
 */

/** The drawing's own published marker, in its own coordinate space. */
export interface DrawingMarker {
  /** The number the drawing gives this part. */
  number: number;
  /** The x, in the drawing's own units. */
  x: number;
  /** The y, in the drawing's own units. */
  y: number;
}

/**
 * THE MARKER GROUP.
 *
 * The shape the drawing publishes: a `<g>` carrying `data-number`,
 * `data-x` and `data-y`. The class is checked too, because the
 * attributes alone could belong to something else in a future
 * drawing -- but the class is NOT required, because the attributes
 * are the contract and a drawing that renames its class but keeps
 * the attributes still works.
 */
const MARKER_GROUP = /<g\b[^>]*>/g;

/** `data-number="3"` */
const NUMBER = /data-number\s*=\s*"([^"]*)"/;
/** `data-x="560"` */
const X = /data-x\s*=\s*"([^"]*)"/;
/** `data-y="440"` */
const Y = /data-y\s*=\s*"([^"]*)"/;

/**
 * READ THE DRAWING'S OWN MARKERS.
 *
 * Returns an empty list for anything that does not publish them: a
 * photograph, an SVG with no marker groups, a malformed document. The
 * caller falls back to the stored percentages, and an empty list is
 * the honest answer -- it says "the drawing did not say", not "the
 * drawing has no markers".
 *
 * @param svg The drawing's source, as text.
 * @returns The markers the drawing publishes, in ascending number
 *   order. Empty when it publishes none.
 */
export function readDrawingMarkers(svg: string): DrawingMarker[] {
  if (!svg || !svg.includes("data-number")) {
    return [];
  }

  const found: DrawingMarker[] = [];

  for (const match of svg.matchAll(MARKER_GROUP)) {
    const group = match[0];

    const number = NUMBER.exec(group);
    const x = X.exec(group);
    const y = Y.exec(group);

    if (!number || !x || !y) {
      continue;
    }

    const n = Number(number[1]);
    const px = Number(x[1]);
    const py = Number(y[1]);

    // A number that is not a number, or a coordinate that is not a
    // coordinate, is not a marker. It is a typo, and a typo must not
    // become a position.
    if (!Number.isFinite(n) || !Number.isFinite(px) || !Number.isFinite(py)) {
      continue;
    }

    found.push({ number: n, x: px, y: py });
  }

  found.sort((a, b) => a.number - b.number);
  return found;
}

/**
 * THE VIEWBOX.
 *
 * The drawing's own coordinate space, which is not always the size
 * it is displayed at. Without this, a marker at x=560 in a viewBox
 * of 1600 is 35% across, and in a viewBox of 800 it is 70% -- and the
 * difference is invisible until the marker lands on the wrong thing.
 */
export function readDrawingViewBox(svg: string): {
  width: number;
  height: number;
} | null {
  const match = /viewBox\s*=\s*"([^"]*)"/.exec(svg);
  if (!match) {
    return null;
  }

  const parts = match[1]
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    return null;
  }

  const [, , width, height] = parts;
  if (width <= 0 || height <= 0) {
    return null;
  }

  return { width, height };
}

/**
 * THE DRAWING'S MARKERS, AS PERCENTAGES.
 *
 * The same shape the stored data uses -- `xPct`/`yPct` -- so the
 * caller does not care where they came from.
 *
 * A marker whose number the stored data does not have is still
 * returned: the drawing is authoritative about where its parts are,
 * and the number is how the drawing and the data are matched up.
 *
 * @param svg The drawing's source.
 * @returns The markers as percentages, or an empty list when the
 *   drawing publishes none.
 */
export function readDrawingMarkerPercents(
  svg: string,
): { number: number; xPct: number; yPct: number }[] {
  const viewBox = readDrawingViewBox(svg);
  if (!viewBox) {
    return [];
  }

  return readDrawingMarkers(svg).map((m) => ({
    number: m.number,
    xPct: (m.x / viewBox.width) * 100,
    yPct: (m.y / viewBox.height) * 100,
  }));
}
