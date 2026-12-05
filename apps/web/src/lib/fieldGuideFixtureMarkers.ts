/**
 * WHAT EACH INGREDIENT LOOKS LIKE IN THE BIBIMBAP PHOTOGRAPH.
 *
 * This module is the SINGLE SOURCE OF TRUTH for the fixture's marker
 * positions, and it is shared by two things:
 *
 *   1. `scripts/hermes/measure-fixture-markers.mjs` -- the TOOL, which
 *      reads the photograph's real pixels through a canvas and reports
 *      what each marker is actually pointing at. This is what a person
 *      runs when a marker needs to be moved.
 *
 *   2. `apps/web/src/lib/fieldGuideFixtureMarkers.test.ts` -- the TEST,
 *      which pins the positions and refuses to let a marker drift off
 *      the food.
 *
 * They share it so the tool and the test cannot disagree about what
 * "on the mushroom" means. A tool that imports the test's answer
 * proves nothing; a test that imports the tool's answer proves
 * nothing. The PREDICATES are the substance, so they live here, and
 * both sides read them.
 *
 * WHY THE THRESHOLDS ARE WHAT THEY ARE
 * ------------------------------------
 * They were set by MEASURING the photograph, not by guessing, and the
 * first attempt at them was wrong in a way worth recording:
 *
 *   - the rice marker sits on rice IN THE BOWL'S SHADOW, so its
 *     lightness is 0.58, not the 0.72 a fully-lit rice grain reaches.
 *     A predicate that only recognises the brightly-lit version of an
 *     ingredient reports a CORRECT marker as wrong.
 *   - the spinach sits in deep shade, at lightness 0.06 -- nearly
 *     black -- so "green and mid-dark" caught only a third of it. The
 *     predicate asks for HUE and lets the darkness be anything.
 *   - the sprouts are cream-yellow and fairly saturated (0.5), well
 *     past any cap that "pale" implies.
 *
 * THE MEASUREMENT
 * ---------------
 * The photograph is a JPEG and the web app has no image decoder --
 * `sharp` belongs to `apps/api`, and adding one to check eight
 * numbers would be the wrong trade. So the browser decodes it, by way
 * of a canvas, through the Playwright that is already a root
 * devDependency (the axe gate uses the same one).
 *
 * `h` is hue in degrees, `l` is lightness 0..1 and `s` is saturation
 * 0..1. A predicate may ignore any of them.
 */

/** A pixel, as the predicates see it. */
export interface Hls {
  h: number;
  l: number;
  s: number;
}

/** What one ingredient looks like, and whether a pixel matches it. */
export interface IngredientRule {
  /** A sentence a person can read and disagree with. */
  describe: string;
  /** Does this pixel belong to this ingredient? */
  test: (h: number, l: number, s: number) => boolean;
}

/**
 * THE RULES.
 *
 * The key is the fixture's own `label`, so a marker whose label has no
 * rule is a marker nothing can check.
 */
export const INGREDIENT_RULES: Record<string, IngredientRule> = {
  Rice: {
    describe: "white rice, in the bowl's shadow: pale and desaturated",
    // The rice in this bowl is shadowed, so "bright" is wrong. What
    // separates it from the bowl and the tablecloth is that it is PALE
    // and barely saturated -- the rim and the cloth are dark.
    test: (_h, l, s) => l >= 0.42 && s <= 0.35,
  },
  Spinach: {
    describe: "leafy greens: green hue, deeply shadowed",
    // The spinach is nearly black in its folds. Hue still says green;
    // lightness does not. So the predicate asks for GREEN and lets the
    // darkness be anything, and the median over the neighbourhood
    // does the work.
    test: (h, _l, s) => h >= 70 && h <= 170 && s >= 0.25,
  },
  "Bean sprouts": {
    describe: "pale sprouts: cream to light yellow-beige",
    // Not white -- these are cream, with the yellow of a soybean in
    // them. So the range runs from pale to warm yellow.
    test: (h, l, _s) => l >= 0.42 && h >= 20 && h <= 70,
  },
  "Carrot & courgette": {
    describe: "orange carrot and green courgette strips",
    test: (h, l, s) =>
      (h >= 15 && h <= 45 && l >= 0.35 && s >= 0.3) ||
      (h >= 75 && h <= 165 && s >= 0.2),
  },
  Mushrooms: {
    describe: "mushroom slices: warm tan/caramel, not shadow",
    test: (h, l, s) =>
      h >= 15 && h <= 55 && l >= 0.25 && l <= 0.75 && s <= 0.85,
  },
  Beef: {
    describe: "cooked beef: dark red-brown",
    test: (h, l, _s) => h >= 5 && h <= 35 && l >= 0.1 && l <= 0.45,
  },
  Egg: {
    describe: "the fried egg: bright yolk and pale white",
    test: (h, l, s) =>
      (h >= 15 && h <= 50 && l >= 0.55 && s >= 0.35) || (l >= 0.7 && s <= 0.3),
  },
  "Gochujang sauce": {
    describe: "gochujang: deep saturated red",
    test: (h) => h >= 340 || h <= 18,
  },
};

/**
 * THE THRESHOLD A MARKER HAS TO CLEAR.
 *
 * It is 0.4 rather than 0.9 because the neighbourhood straddles the
 * edge of a slice: a marker squarely inside a slice scores above 0.8,
 * and one on the boundary scores near 0.37. The line between those is
 * where the useful information is.
 *
 * MEASURED AGAINST THE PHOTOGRAPH:
 *
 *   1 Rice                       59.2%
 *   2 Spinach                    84.6%   (37.3% on the old position)
 *   3 Bean sprouts               84.6%
 *   4 Carrot & courgette         81.1%
 *   5 Mushrooms                 85.8%   ( 0.6% on the old position)
 *   6 Beef                       61.5%
 *   7 Egg                        84.6%
 *   8 Gochujang sauce            87.6%
 */
export const MIN_MATCH_FRACTION = 0.4;

/**
 * THE SAMPLED NEIGHBOURHOOD.
 *
 * 18px on a 1536px-wide image -- a little over 1% of the width,
 * which at this scale is roughly the width of a mushroom slice.
 */
export const SAMPLE_RADIUS = 18;
export const SAMPLE_STEP = 3;

/**
 * THE PHOTOGRAPH'S SIZE.
 *
 * A percentage is a percentage OF A BOX, so the box is part of the
 * contract: a different photograph with the same name would
 * invalidate every number in the fixture.
 */
export const IMAGE_SIZE = { width: 1536, height: 1024 };

/**
 * THE PHOTOGRAPH'S CHECKSUM.
 *
 * The md5 of the overhead bibimbap bowl as committed. The pack ships
 * TWO bibimbap photographs -- an overhead bowl and an angled stone
 * bowl -- and every marker position in the fixture was measured
 * against the overhead one. The angled one has a different checksum,
 * so swapping the file is caught.
 */
export const IMAGE_MD5 = "16627798ab7b674d964d4e806a55f789";

/**
 * THE MARKERS, AND WHERE THEY POINT.
 *
 * The tool measures these against the photograph; the test pins them.
 * They live here so the two cannot drift apart.
 */
export const FIXTURE_MARKERS = [
  { number: 1, label: "Rice", xPct: 31.0, yPct: 84.0 },
  { number: 2, label: "Spinach", xPct: 38.0, yPct: 12.0 },
  { number: 3, label: "Bean sprouts", xPct: 60.0, yPct: 12.0 },
  { number: 4, label: "Carrot & courgette", xPct: 28.0, yPct: 49.0 },
  { number: 5, label: "Mushrooms", xPct: 70.0, yPct: 33.0 },
  { number: 6, label: "Beef", xPct: 58.0, yPct: 84.0 },
  { number: 7, label: "Egg", xPct: 45.0, yPct: 38.0 },
  { number: 8, label: "Gochujang sauce", xPct: 63.0, yPct: 58.0 },
];
