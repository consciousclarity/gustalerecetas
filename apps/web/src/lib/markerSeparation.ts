/**
 * THE MARKER SEPARATION.
 *
 * THE PROBLEM
 * -----------
 * The anatomy's markers are placed at their own coordinates, and two
 * of them can be close together. On a wide screen that is fine: the
 * drawing is large and the markers are far apart. On a 320px phone
 * the drawing is about 288px wide, so two markers 18% apart are about
 * 52px apart — and each marker is a 44x44 CSS-pixel button, so their
 * TARGETS OVERLAP.
 *
 * That is not a cosmetic problem. WCAG 2.2 SC 2.5.8 asks for a target
 * of 24x24, or 24px of clear space around it; an overlapping target
 * has less clear space than that, and the axe `target-size` rule
 * fails on it. A reader with a tremor cannot hit the right one.
 *
 * THE FIX
 * -------
 * After the markers' positions are computed, any two that are closer
 * together than the target size are SEPARATED: they are pushed apart
 * along the line between them, until they are far enough apart.
 *
 * The rule is deliberately simple:
 *
 *   - the separation is measured in CSS pixels, because the target
 *     size is in CSS pixels — a percentage rule would be wrong at
 *     every size but one;
 *   - the push is along the line between the two markers, so they
 *     separate in the direction they already sit from each other and
 *     the drawing is not distorted;
 *   - a marker is never pushed more than a small distance from where
 *     the record says it is, because a marker that has drifted far
 *     from its part is worse than a marker that overlaps slightly;
 *   - the push is symmetric, so neither marker claims priority.
 *
 * A marker is ALWAYS a button. When two parts are too close even for
 * the minimum, the numbered legend does the same job with room
 * between its rows (SC 2.5.8, "Equivalent" exception). A marker that
 * looks clickable and does nothing is what readers report as broken.
 */

/**
 * THE TARGET SIZE, IN CSS PIXELS.
 *
 * WCAG 2.2 SC 2.5.8 (Target Size, Minimum) asks for a 24x24 target.
 * The site aims higher, 44x44, wherever the drawing has room for it,
 * and drops to 24x24 where it does not (a phone). A target of at
 * least 24x24 that nothing overlaps passes by its size, so two
 * markers only need their centres one target apart.
 */

/** The target the site aims for when the drawing has room. */
export const MARKER_TARGET_PX = 44;

/**
 * The target on a small screen: the WCAG 2.2 minimum.
 *
 * The site does not go below this. Below 24px the target fails SC
 * 2.5.8 on its own, whatever the separation does.
 */
export const MARKER_TARGET_MIN_PX = 24;

/**
 * How far a marker may be pushed from its recorded position, in CSS
 * pixels. Enough to separate the tightest cluster in the drawing, and
 * small enough that the marker is still recognisably on its part.
 */
export const MARKER_MAX_PUSH_PX = 12;

/**
 * THE TARGET SIZE FOR THIS DRAWING: the house target when the markers
 * can be kept from overlapping at it, the WCAG minimum otherwise.
 *
 * Asked of the geometry rather than of the width: two drawings of the
 * same width can have very differently spaced parts.
 *
 * @param points    the markers, in CSS pixels
 * @param targetPx  the target the site aims for
 * @param maxPushPx the most a marker may be moved
 */
export function planMarkers(
  points: MarkerPoint[],
  targetPx: number = MARKER_TARGET_PX,
  maxPushPx: number = MARKER_MAX_PUSH_PX,
): { target: number } {
  return {
    target: canSeparate(points, targetPx, maxPushPx)
      ? targetPx
      : MARKER_TARGET_MIN_PX,
  };
}

/**
 * Whether the markers can all be pushed apart, within the allowance,
 * until no two targets of this size overlap.
 */
function canSeparate(
  points: MarkerPoint[],
  target: number,
  maxPushPx: number,
): boolean {
  const separated = separateMarkers(points, target, maxPushPx);
  for (let i = 0; i < separated.length; i += 1) {
    for (let j = i + 1; j < separated.length; j += 1) {
      const distance = Math.hypot(
        separated[j].x - separated[i].x,
        separated[j].y - separated[i].y,
      );
      if (distance < target - 1e-9) return false;
    }
  }
  return true;
}

/**
 * How many times the separation runs before it gives up.
 *
 * The relaxation converges in a handful of passes for a drawing with
 * a dozen markers; the limit is a backstop, not a budget.
 */
const MAX_PASSES = 24;

/** A marker, in CSS pixels, relative to the drawing's content box. */
export interface MarkerPoint {
  id: string;
  x: number;
  y: number;
}

/**
 * Separate the markers that are too close together.
 *
 * @param points  the markers, in CSS pixels relative to the drawing
 * @param targetPx   the target size, in CSS pixels
 * @param maxPushPx  the most a marker may be moved
 */
export function separateMarkers(
  points: MarkerPoint[],
  targetPx: number = MARKER_TARGET_PX,
  maxPushPx: number = MARKER_MAX_PUSH_PX,
): MarkerPoint[] {
  if (points.length < 2) return points.map((p) => ({ ...p }));

  const out = points.map((p) => ({ ...p }));
  // How far each marker has been pushed from where the record put it.
  const moved = out.map(() => 0);

  // ONE pass at a time, until nothing is left to do.
  //
  // A single greedy pass does not work, and the tests say so. Pushing
  // one pair apart can push a marker INTO another pair: separating
  // markers 1 and 3 in the Chongqing drawing left markers 1 and 2
  // closer than they were.
  //
  // So the separation is a RELAXATION: it keeps going over the pairs,
  // and each pass only pushes a pair that is STILL too close, by the
  // amount that pair still needs -- minus what the two markers have
  // already been pushed. It stops when a whole pass finds nothing
  // left to do, or when the allowance is used up.
  //
  // The allowance is checked against the TOTAL movement of each
  // marker, not per pass. That is the whole difference between a
  // marker that is nudged and a marker that is flung.
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    let changed = false;

    for (let i = 0; i < out.length; i += 1) {
      for (let j = i + 1; j < out.length; j += 1) {
        const a = out[i];
        const b = out[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy);

        // Far enough apart: nothing to do.
        if (distance >= targetPx) continue;

        // Exactly on top of each other: there is no line between
        // them, so pick one. A horizontal push is the least
        // surprising: the drawing's parts are side by side far more
        // often than they are stacked.
        let ux: number;
        let uy: number;
        if (distance < 0.001) {
          ux = 1;
          uy = 0;
        } else {
          ux = dx / distance;
          uy = dy / distance;
        }

        // How far they must move apart, in total. Half each -- so
        // neither marker claims priority.
        const needed = (targetPx - distance) / 2;

        // How far each may still move, given what it has already moved.
        const aRoom = Math.max(0, maxPushPx - moved[i]);
        const bRoom = Math.max(0, maxPushPx - moved[j]);

        // The push is what both can afford, and never more than needed.
        const push = Math.min(needed, aRoom, bRoom);
        if (push <= 1e-9) continue;

        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        moved[i] += push;
        moved[j] += push;
        changed = true;
      }
    }

    // Nothing left to do: the separation has converged.
    if (!changed) break;
  }

  return out;
}
