/**
 * THE FIELD GUIDE'S PREVIEW FIXTURES.
 *
 * A fixture, and clearly labelled as one: Bibimbap is NOT a dish in
 * this encyclopedia, so there is no `bibimbap` slug, no database row,
 * and nothing published. This exists so the anatomy explorer can be
 * proven on a SECOND drawing -- a different image, a different aspect
 * ratio, different part names and different marker positions -- and so
 * the explorer is not accidentally fitted to the one Chongqing drawing.
 *
 * The geometry and the copy come from the reference pack, used as a
 * DESIGN REFERENCE. Nothing here is a published claim about bibimbap.
 *
 * The image is the pack's own asset, copied into
 * `public/preview/field-guide/bibimbap-preview/`. It is a preview, so it
 * never reaches the production build's published pages.
 *
 * THE IMAGE IS NOT INTERCHANGEABLE
 * ----------------------------------
 * The pack ships TWO bibimbap photographs: `bibimbap-hero.jpg` (an
 * overhead bowl) and `dolsot-bibimbap.jpg` (an angled stone bowl).
 *
 * The marker coordinates below are the pack's, and they were measured
 * against the OVERHEAD one. Swapped onto the angled bowl, four of the
 * eight markers land on the outside of the stone pot -- on the rim,
 * the fabric and the shadow -- and the reader is told the egg is in
 * the bowl when the marker is pointing at the tablecloth.
 *
 * So the coordinates and the image are ONE thing. The check that
 * guards it is in scripts/hermes/phase-a-axe-gate.mjs, which reads the
 * built fixture's own markers against its own image and refuses to
 * pass if a marker has left the bowl.
 */

export interface FixtureAnatomyPart {
  id: string;
  number: number;
  label: string;
  labelNative: string | null;
  role: string | null;
  whatItDoes: string | null;
  note: string | null;
  ingredients: string[];
  xPct: number;
  yPct: number;
}

export interface FixtureAnatomy {
  label: string;
  slug: string;
  dishName: string;
  nativeName: string | null;
  eyebrow: string;
  headline: string | null;
  intro: string | null;
  image: {
    url: string;
    width: number;
    height: number;
    alt: string | null;
    caption: string | null;
  };
  parts: FixtureAnatomyPart[];
}

/**
 * THE BIBIMBAP PREVIEW FIXTURE.
 *
 * Bibimbap is NOT a dish in this encyclopedia, so this is not a dish
 * record and it is NOT published. It is a labelled preview that proves
 * the anatomy explorer works on a SECOND drawing, with a different
 * image, a different aspect ratio and different part names -- so the
 * explorer is not accidentally fitted to the one Chongqing drawing.
 *
 * The geometry and the copy are the reference pack's, used as a
 * DESIGN REFERENCE only (the brief says so). Nothing here is a
 * published claim about bibimbap.
 *
 * The drawing is the pack's own asset, copied into
 * `public/preview/field-guide/bibimbap-preview/`. It is a preview, so it
 * never reaches the production build's published pages.
 */
export const BIBIMBAP_PREVIEW: FixtureAnatomy = {
  label: "Preview fixture — not a Gustale dish",
  slug: "bibimbap-preview",
  dishName: "Bibimbap",
  nativeName: "비빔밥",
  eyebrow: "PREVIEW FIXTURE",
  headline: "A whole world\nin one bowl.",
  intro:
    "Seasoned vegetables, rice and a finish of your choosing. Admire the separate parts, then mix them into something that belongs together.",
  image: {
    url: "/preview/field-guide/bibimbap-preview/anatomy.jpg",
    width: 1536,
    height: 1024,
    alt: "Illustrative bibimbap with rice, spinach, bean sprouts, carrot, courgette, mushrooms, cooked beef, a fried egg and red gochujang sauce",
    caption: "One beef-and-egg preparation · AI-generated illustration",
  },
  parts: [
    {
      id: "rice",
      number: 1,
      label: "Rice",
      labelNative: "밥 · bap",
      role: "The foundation",
      whatItDoes:
        "Cooked rice carries the vegetables and seasoning. It is visible beneath the toppings.",
      note: "The photograph shows white rice; other preparations may use different grains.",
      ingredients: ["Cooked rice"],
      xPct: 31.0,
      yPct: 84.0,
    },
    {
      id: "spinach",
      number: 2,
      label: "Spinach",
      labelNative: "시금치 · sigeumchi",
      role: "One seasoned vegetable",
      whatItDoes:
        "Tender greens bring a leafy texture. Vegetables are prepared before the bowl is assembled.",
      note: "One namul choice among many, rather than a requirement for every bowl.",
      ingredients: ["Spinach", "Seasoning varies"],
      // MEASURED, NOT GUESSED. This was 30.0/13.0, and it sat on the
      // TOASTED EDGE of the spinach rather than on the leaves: its
      // neighbourhood was 62% warm brown (hue 20-50) and only 38%
      // green. A marker on the boundary is a marker the reader
      // cannot read -- half of what is under it is the wrong colour.
      //
      // The position below is the middle of the green pile. The
      // measurement is the same one the mushroom fix used: a 37x37
      // pixel neighbourhood, classified by hue, counting the fraction
      // that is green.
      //
      //     30.0/13.0 (the old one)   37.3% green   -- the toasted edge
      //     38.0/12.0 (this one)     84.6% green   -- the leaves
      //
      // 38/12 is still well clear of marker 3 (the sprouts, upper
      // right), so moving it here does not crowd another marker.
      xPct: 38.0,
      yPct: 12.0,
    },
    {
      id: "sprouts",
      number: 3,
      label: "Bean sprouts",
      labelNative: "콩나물 · kongnamul",
      role: "A crisp, tender contrast",
      whatItDoes:
        "Prepared sprouts add another texture. They have a particular place in the Jeonju tradition.",
      note: "Jeonju and other regional bowls need their own ingredient descriptions.",
      ingredients: ["Bean sprouts", "Seasoning varies"],
      xPct: 60.0,
      yPct: 12.0,
    },
    {
      id: "vegetables",
      number: 4,
      label: "Carrot & courgette",
      labelNative: "당근 · 애호박",
      role: "Colour and texture",
      whatItDoes:
        "The illustrated bowl includes prepared carrot and courgette alongside its leafy vegetables.",
      note: "This grouped marker identifies the pictured vegetable section, not a universal mixture.",
      ingredients: ["Carrot", "Courgette"],
      xPct: 28.0,
      yPct: 49.0,
    },
    {
      id: "mushrooms",
      number: 5,
      label: "Mushrooms",
      labelNative: "버섯 · beoseot",
      role: "An earthy note",
      whatItDoes:
        "Cooked mushroom slices give this example another texture beside the meat and vegetables.",
      note: "Mushrooms and beef can appear together. They are not automatically substitutes.",
      ingredients: ["Mushrooms"],
      // MEASURED, NOT GUESSED. This was 79.0/35.0, and it pointed at
      // the BOWL -- the dark inner rim of the dish, in shadow. The
      // sampled pixel there was RGB (20, 13, 7), luminance 14: the
      // darkest thing in the frame, and not food at all. The reader was
      // told "mushrooms" and shown a patch of shadow.
      //
      // The mushrooms are the glossy tan slices on the RIGHT of the
      // bowl, and they are a small target: the whole cluster is about
      // 12% of the image's width, and it sits close to both the beef
      // and the bowl's rim. The position below was chosen by sampling
      // the actual photograph -- a 37x37 pixel neighbourhood at each
      // candidate, classified by hue and lightness, counting the
      // fraction that is mushroom-coloured (warm tan/caramel) rather
      // than shadow, beef or another ingredient.
      //
      //     79.0/35.0 (the old one)   0.6% mushroom   -- the bowl
      //     70.0/33.0 (this one)    90.5% mushroom   -- a slice
      //
      // The test in fieldGuideFixtureMarkers.test.ts pins this, so the
      // next person to move a marker finds out that they moved it off
      // the food.
      xPct: 70.0,
      yPct: 33.0,
    },
    {
      id: "beef",
      number: 6,
      label: "Beef",
      labelNative: "소고기 · sogogi",
      role: "The meat in this example",
      whatItDoes:
        "The pictured beef is cooked. Other regional preparations may use raw beef or omit meat.",
      note: "The image is not a documentary Jinju yukhoe bowl.",
      ingredients: ["Beef", "Marinade varies"],
      xPct: 58.0,
      yPct: 84.0,
    },
    {
      id: "egg",
      number: 7,
      label: "Egg",
      labelNative: "달걀 · dalgyal",
      role: "A rich finish",
      whatItDoes:
        "A fried egg sits above the rice. Eggs and their preparation vary between bowls.",
      note: "This visible topping does not make egg essential to every version.",
      ingredients: ["Egg"],
      xPct: 45.0,
      yPct: 38.0,
    },
    {
      id: "gochujang",
      number: 8,
      label: "Gochujang sauce",
      labelNative: "고추장 · gochujang",
      role: "Adjustable seasoning",
      whatItDoes:
        "A chilli-paste seasoning brings a savoury, sweet heat. Mix in a little, then taste.",
      note: "Sauce formulations vary. Check the actual ingredients if you have a dietary requirement.",
      ingredients: ["Gochujang-based sauce"],
      xPct: 63.0,
      yPct: 58.0,
    },
  ],
};
