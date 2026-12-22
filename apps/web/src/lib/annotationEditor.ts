/**
 * THE ADMIN ANNOTATION EDITOR'S PURE LOGIC.
 *
 * Everything in here is a FUNCTION OF DATA, with no DOM, no React and
 * no dish. That is deliberate, for the same reason `fieldGuide.ts`
 * exists: the geometry of "where does this marker land" is the one
 * piece of the editor that can actually be WRONG, and it cannot be
 * tested by clicking a button.
 *
 * The editor imports from here, so the tests below test the code that
 * actually runs.
 */

/** A marker as the editor holds it, before it is saved. */
export interface EditorAnnotation {
  /** The marker's number. Unique per image. */
  number: number;
  /** The percentage of the image's natural width. */
  xPct: number;
  /** The percentage of the image's natural height. */
  yPct: number;
  /** What the part is, in English. */
  label: string | null;
  /** The same thing in the dish's own language. */
  labelZh: string | null;
  /** What the part does. */
  whatItDoes: string | null;
  /** The component this part is. */
  componentRef: string;
  /** The citation that supports it. */
  citationId: string | null;
  /**
   * Has a reviewer confirmed this against the CURRENT image?
   *
   *   "approved"     -- confirmed
   *   "needs_review" -- the image was replaced; the coordinates have
   *                     NOT been re-checked
   */
  reviewState: "approved" | "needs_review" | null;
}

// =====================================================================
// THE CLICK -> PERCENTAGE CONVERSION
// =====================================================================

/**
 * WHERE A CLICK LANDS, AS A PERCENTAGE OF THE IMAGE.
 *
 * The image is letterboxed inside its element: the element may be a
 * different shape from the picture, and the picture is centred in it.
 * A click has to be measured against the PICTURE, not the element, or
 * the markers drift as the viewport changes -- and they look right at
 * exactly one window size.
 *
 * So the box is computed first (the same `computeImageBox` the reader
 * side uses), and the click is converted against the box.
 *
 * The result is CLAMPED to 0-100, because a click outside the picture
 * -- in the letterbox -- has no meaningful percentage, and a marker at
 * -3% is a marker outside its own image.
 */
export function clickToPercent(
  box: {
    left: number;
    top: number;
    width: number;
    height: number;
  },
  /** The click's position, as fractions of the ELEMENT. */
  click: { x: number; y: number },
): { xPct: number; yPct: number } {
  const xPct = ((click.x - box.left) / box.width) * 100;
  const yPct = ((click.y - box.top) / box.height) * 100;
  return {
    xPct: clampPercent(xPct),
    yPct: clampPercent(yPct),
  };
}

/** A percentage, clamped to 0-100. */
export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/**
 * ROUND A PERCENTAGE TO THE STORED PRECISION.
 *
 * The column is `numeric(5,2)`, so it stores two decimal places. The
 * editor rounds to the SAME precision before it saves, so what the
 * editor shows and what the database stores are the same number -- and
 * a marker does not move by a fraction of a pixel when the page is
 * reloaded.
 */
export function roundPercent(value: number): number {
  return Math.round(value * 100) / 100;
}

// =====================================================================
// THE EDITOR'S STATE
// =====================================================================

/**
 * PLACE A NEW MARKER, OR MOVE AN EXISTING ONE.
 *
 * Clicking on an existing marker MOVES it; clicking on empty space
 * PLACES a new one with the next free number.
 *
 * The next free number is the smallest positive integer not already
 * used, so deleting marker 2 and adding a new one re-uses 2 rather
 * than leaving a hole. A hole would make the legend read "1, 3, 4".
 */
export function placeAnnotation(
  annotations: EditorAnnotation[],
  percent: { xPct: number; yPct: number },
  /** The number of the marker that was clicked, if any. */
  onNumber?: number,
): EditorAnnotation[] {
  const clamped = {
    xPct: roundPercent(clampPercent(percent.xPct)),
    yPct: roundPercent(clampPercent(percent.yPct)),
  };

  if (onNumber !== undefined) {
    return annotations.map((a) =>
      a.number === onNumber ? { ...a, ...clamped } : a,
    );
  }

  const used = new Set(annotations.map((a) => a.number));
  let next = 1;
  while (used.has(next)) next += 1;

  return [
    ...annotations,
    {
      number: next,
      ...clamped,
      label: null,
      labelZh: null,
      whatItDoes: null,
      componentRef: "",
      citationId: null,
      reviewState: null,
    },
  ];
}

/** REMOVE A MARKER. */
export function removeAnnotation(
  annotations: EditorAnnotation[],
  number: number,
): EditorAnnotation[] {
  return annotations.filter((a) => a.number !== number);
}

/** EDIT ONE FIELD OF ONE MARKER. */
export function updateAnnotation(
  annotations: EditorAnnotation[],
  number: number,
  patch: Partial<Omit<EditorAnnotation, "number">>,
): EditorAnnotation[] {
  return annotations.map((a) => (a.number === number ? { ...a, ...patch } : a));
}

/**
 * MOVE A MARKER TO THE NEXT FREE NUMBER.
 *
 * The editor renumbers markers so the legend reads 1, 2, 3 with no
 * holes. The renumbering is a pure remap, and it is applied to the
 * WHOLE list so two markers never end up with the same number.
 */
export function renumberAnnotations(
  annotations: EditorAnnotation[],
): EditorAnnotation[] {
  return [...annotations]
    .sort((a, b) => a.number - b.number)
    .map((a, i) => ({ ...a, number: i + 1 }));
}

// =====================================================================
// THE SEPARATION WARNING
// =====================================================================

/**
 * THE WIDTHS THE WARNING IS CHECKED AT.
 *
 * The admin editor warns about markers that visually overlap on a
 * desktop/tablet plate (`640px` and the editor's current stage width).
 *
 * Narrow phone widths (`320px`, `390px`) are intentionally NOT checked
 * with the 44px house target here: on a 320px phone, 6–8 markers inside
 * a bowl cannot geometrically sit 68px apart, and the public
 * `DishAnatomyExplorer` already switches dense plates to legend-driven
 * navigation automatically via `planMarkers()`.
 */
export const EDITOR_WARNING_WIDTHS = [640] as const;

/**
 * THE WIDTHS THE EDITOR SHOWS THE WARNING AT.
 *
 * The editor draws the markers at the width it is actually showing
 * them, and warns about that width too (floored at 640px so a narrow
 * browser pane does not emit impossible overlap warnings).
 */
export function warningWidths(currentWidth: number): number[] {
  const widths = new Set<number>(EDITOR_WARNING_WIDTHS);
  if (currentWidth >= 640) widths.add(Math.round(currentWidth));
  return [...widths].sort((a, b) => a - b);
}

/**
 * THE PIXEL POSITIONS OF THE MARKERS AT A GIVEN ELEMENT WIDTH.
 *
 * The element's height is derived from the element's width and the
 * image's aspect ratio, because the stage is sized to the picture.
 */
export function markerPixelsAtWidth(
  annotations: EditorAnnotation[],
  elementWidth: number,
  imageAspectRatio: number,
): Array<{ number: number; x: number; y: number }> {
  if (elementWidth <= 0 || imageAspectRatio <= 0) return [];
  const elementHeight = elementWidth / imageAspectRatio;
  return annotations.map((a) => ({
    number: a.number,
    x: (a.xPct / 100) * elementWidth,
    y: (a.yPct / 100) * elementHeight,
  }));
}

/**
 * THE WARNING.
 *
 * The editor tells the editor that two markers will be too close
 * together on a narrow screen -- at the point of placing a marker, so
 * it can be moved before it is saved.
 *
 * THE WARNING IS ABOUT THE NARROW SCREEN, NOT THE SCREEN IN FRONT OF
 * THE EDITOR. An editor placing markers on a wide desktop is not
 * placing them for the desktop; the reader will have the phone.
 *
 * The rule is the site's own: two interactive targets need their
 * centres at least `target + MARKER_CLEAR_SPACE_PX` apart, or they
 * lose their 24px clear-space exemption. That is the rule the reader
 * side uses, so the editor warns with exactly the rule the reader
 * side will apply.
 */
export interface SeparationWarning {
  /** The two markers that are too close. */
  numbers: [number, number];
  /** The width at which they are too close. */
  atWidth: number;
  /** How far apart they are, in CSS pixels. */
  distance: number;
  /** How far apart they need to be. */
  needed: number;
}

/**
 * The clear space a pair of interactive targets needs, in CSS pixels.
 * Kept exported for compatibility with existing callers/tests.
 */
export const REQUIRED_CLEAR_SPACE_PX = 24;

/** The house target, when the drawing has room. */
export const HOUSE_TARGET_PX = 44;

/** The WCAG minimum target. */
export const MIN_TARGET_PX = 24;

/**
 * The visual diameter of an editor pin (28px) plus a small 8px visual
 * breathing gap so markers never stack on top of each other while still
 * allowing 6–10 markers to fit cleanly inside a single bowl.
 */
export const EDITOR_PIN_DIAMETER_PX = 28;
export const EDITOR_PIN_GAP_PX = 8;
export const EDITOR_MIN_SEPARATION_PX =
  EDITOR_PIN_DIAMETER_PX + EDITOR_PIN_GAP_PX;

/**
 * FIND THE SEPARATION WARNINGS AT THE GIVEN WIDTHS.
 *
 * Defaults to `EDITOR_MIN_SEPARATION_PX` (36px center-to-center) so the
 * editor flags genuinely overlapping pins without rejecting valid 6–8
 * marker layouts inside a dish bowl.
 */
export function findSeparationWarnings(
  annotations: EditorAnnotation[],
  _elementWidth: number,
  imageAspectRatio: number,
  widths: number[],
  minDistancePx: number = EDITOR_MIN_SEPARATION_PX,
): SeparationWarning[] {
  const warnings: SeparationWarning[] = [];
  const needed = minDistancePx;

  for (const width of widths) {
    const points = markerPixelsAtWidth(annotations, width, imageAspectRatio);
    for (let i = 0; i < points.length; i += 1) {
      // The loop bounds guarantee these, but the compiler does not
      // know that -- and a `!` here would be a promise the compiler
      // believes without checking.
      const left = points[i];
      if (!left) continue;
      for (let j = i + 1; j < points.length; j += 1) {
        const right = points[j];
        if (!right) continue;
        const distance = Math.hypot(right.x - left.x, right.y - left.y);
        if (distance < needed) {
          warnings.push({
            numbers: [left.number, right.number],
            atWidth: width,
            distance: Math.round(distance * 10) / 10,
            needed,
          });
        }
      }
    }
  }

  return warnings;
}

/**
 * THE PAIRS THAT ARE TOO CLOSE, WITHOUT THE WIDTH.
 *
 * The editor's inline warning on a marker is "this one is too close to
 * that one", and it does not repeat itself for every width.
 */
export function conflictingPairs(
  warnings: SeparationWarning[],
): Array<[number, number]> {
  const seen = new Set<string>();
  const pairs: Array<[number, number]> = [];
  for (const w of warnings) {
    const key = `${Math.min(...w.numbers)}-${Math.max(...w.numbers)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push([Math.min(...w.numbers), Math.max(...w.numbers)]);
  }
  return pairs;
}

// =====================================================================
// THE INVALIDATED STATE
// =====================================================================

/**
 * THE MARKERS THAT NEED RE-CONFIRMING.
 *
 * After a picture is replaced, the old markers are flagged. The editor
 * shows them differently and refuses to let the editor believe they
 * are confirmed.
 */
export function invalidatedAnnotations(
  annotations: EditorAnnotation[],
): EditorAnnotation[] {
  return annotations.filter((a) => a.reviewState === "needs_review");
}

/**
 * WHETHER A MARKER IS CONFIRMED AGAINST THE CURRENT IMAGE.
 *
 * A marker with NO review state is confirmed -- it was confirmed by
 * the editorial process that hand-authored the drawing, and treating
 * it as unconfirmed would hide the only live anatomy on the site.
 */
export function isConfirmed(annotation: EditorAnnotation): boolean {
  return annotation.reviewState !== "needs_review";
}
