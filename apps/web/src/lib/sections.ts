/**
 * THE SIX SECTIONS — the site's navigation, in one place.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * The header, the mobile drawer, the footer and the search's
 * "browse these instead" links all used to carry their own copy of the
 * navigation. Four copies is four chances to drift, and they HAD
 * drifted: the header said "Explore / Dish origins / Food families /
 * History & connections / About" while the footer said "Atlas /
 * Recipes / Food families / Lineages / About" — different labels for
 * the same pages, and one of the footer's links ("Lineages") named a
 * concept the blueprint retires.
 *
 * The blueprint's decision D2 names six sections, and each maps to
 * one entity type:
 *
 *   Atlas       — the map, the places, the whole thing
 *   Dishes      — the dishes themselves
 *   Families    — what shape a dish has
 *   Ingredients — what it is made of
 *   History     — threads, influences, connections
 *   Recipes     — how to cook it
 *
 * "Explore" and "Dish origins" disappear as labels: the first named
 * nothing in particular, and the second named a field the blueprint
 * stops presenting as an origin (D7).
 *
 * THE HOST SWITCH IS GONE
 * -----------------------
 * The header used to carry a two-cell Atlas/Recipes switch, and the
 * footer carried a second copy. The blueprint wants ONE site
 * (gustale.com, decision D1) with six sections, and a switch is a
 * message that there are two sites.
 *
 * Until WP-D1 lands the single build, the Recipes and Ingredients
 * sections still have to point at the host where those pages actually
 * live. That is what `authoringHref()` is for, and it is the only
 * place in the navigation that knows about the split. When WP-D1
 * ships, this file changes in one place.
 *
 * WHY THIS MODULE HAS NO `domain.ts` IMPORT
 * -----------------------------------------
 * `domain.ts` reads `import.meta.env`, which is a Vite thing and does
 * not exist under Node's test runner. Keeping this module free of it
 * means the navigation's rules can be asserted directly, on every
 * host, without a build step.
 */

/** The six sections' identities, in the blueprint's order. */
export const SECTION_LABELS = [
  "Atlas",
  "Dishes",
  "Families",
  "Ingredients",
  "History",
  "Recipes",
] as const;

export type SectionLabel = (typeof SECTION_LABELS)[number];

/**
 * The section that each label points at, as a PATH.
 *
 * The path is the same on every host. What changes is whether the path
 * is served here or on the recipes host, and that is the `external`
 * flag's job.
 */
export const SECTION_PATHS: Record<SectionLabel, string> = {
  Atlas: "/",
  Dishes: "/dishes",
  Families: "/families",
  Ingredients: "/ingredients",
  History: "/lineages",
  Recipes: "/recipes",
};

/**
 * The Recipes section's path, on the RECIPES host -- until WP-D1.
 *
 * WHY IT IS NOT "/recipes" YET
 * ---------------------------
 * The blueprint's WP-D1 moves the recipe hubs to `/recipes`, on one
 * unified build. Until that lands, the Recipes section points at the
 * recipes host, and there IS NO `/recipes` PAGE on it: the recipes
 * image has `/dishes`, `/ingredients`, `/contribute` and no `/recipes`
 * directory at all.
 *
 * So a link to `/recipes` is a 404 -- and it WAS one. The production
 * check of WP-A3 found it:
 *
 *     https://gustale.recipes/recipes   -> 404
 *
 * The recipes live on the recipes host's DISHES page: a recipe is a
 * dish with a preparation attached, and `/dishes` is where they are
 * listed. So that is where the section points until WP-D1 gives
 * `/recipes` a page.
 *
 * The atlas build's own `/recipes` is also a 404 today, for the same
 * reason -- there are 0 published recipes (the blueprint's own
 * measure). But the ATLAS build does not link to its own `/recipes`:
 * the section is external there, so it always crosses to the recipes
 * host, and there it lands on `/dishes`.
 */
export const RECIPES_SECTION_PATH_UNTIL_WP_D1 = "/dishes";

/**
 * Which sections live on the RECIPES host until WP-D1 ships.
 *
 * The ingredients index and the recipes pages are built into the
 * recipes image, and the geo build strips them in post-build. A
 * relative link to them from the Atlas would be a 404, so these two
 * are the ones that have to cross to the other host.
 */
export const RECIPES_HOST_SECTIONS: readonly SectionLabel[] = [
  "Ingredients",
  "Recipes",
];

/** One line: what this section is for. Used in the footer. */
export const SECTION_DESCRIPTIONS: Record<SectionLabel, string> = {
  Atlas: "The map, the places, and every dish.",
  Dishes: "Every dish in the archive.",
  Families: "What shape a dish has.",
  Ingredients: "What a dish is made of.",
  History: "Threads, influences and connections.",
  Recipes: "How to cook it.",
};

export interface SectionLink {
  /** The section's name, as it appears in the navigation. */
  readonly label: SectionLabel;
  /** The section's path, on whichever host serves it. */
  readonly path: string;
  /** One line: what this section is for. */
  readonly description: string;
  /**
   * Whether this section lives on the OTHER host.
   *
   * The footer and the mobile drawer mark these, so a reader knows
   * they are leaving the site rather than moving within it.
   */
  readonly external: boolean;
}

/**
 * The six sections, for a given host.
 *
 * `onRecipesHost` says whether this build is the recipes one. When it
 * is, every section is served here. When it is not, the two
 * recipes-host sections are marked external.
 */
export function siteSections(onRecipesHost: boolean): SectionLink[] {
  return SECTION_LABELS.map((label) => ({
    label,
    // The Recipes section points at the recipes host's DISHES page
    // until WP-D1 gives `/recipes` a page. On the atlas build the
    // section is external anyway, so the path is only ever used to
    // build the cross-host URL.
    path:
      label === "Recipes"
        ? RECIPES_SECTION_PATH_UNTIL_WP_D1
        : SECTION_PATHS[label],
    description: SECTION_DESCRIPTIONS[label],
    external: !onRecipesHost && RECIPES_HOST_SECTIONS.includes(label),
  }));
}

/**
 * Whether a pathname is inside a section.
 *
 * The matcher is deliberately forgiving about the old paths, because
 * the old paths are still in the wild: a dish page at `/dishes/...`
 * marks "Dishes" active, and a family page at `/family/...` (the
 * singular form) marks "Families" active.
 */
export function isSectionActive(label: SectionLabel, pathname: string): boolean {
  const p =
    pathname.endsWith("/") && pathname.length > 1
      ? pathname.slice(0, -1)
      : pathname;

  // THE LABEL, NOT THE PATH.
  //
  // The Recipes section's path is `/dishes` until WP-D1, because the
  // recipes host has no `/recipes` page. That makes the path ambiguous
  // between two sections, so the matcher keys on the LABEL, which is
  // not ambiguous.
  //
  // The Recipes section is only ever marked active on the recipes
  // host, and there the Dishes section is the one that owns `/dishes`
  // -- so the Recipes section is never marked active at all until
  // WP-D1 gives it its own path.
  if (label === "Recipes") {
    return (
      pathname === "/recipes" ||
      pathname.startsWith("/recipes/")
    );
  }

  const path = SECTION_PATHS[label];
  if (path === "/") return p === "/" || p === "";
  if (path === "/dishes") return p === "/dishes" || p.startsWith("/dishes/");
  if (path === "/families") {
    return (
      p === "/families" ||
      p.startsWith("/families/") ||
      p === "/family" ||
      p.startsWith("/family/")
    );
  }
  if (path === "/lineages") {
    // The blueprint retires "lineage" as a public word and calls the
    // concept a thread, but the PATH stays until WP-E1 moves it.
    return p === "/lineages" || p.startsWith("/lineages/");
  }
  if (path === "/ingredients") {
    return p === "/ingredients" || p.startsWith("/ingredients/");
  }
  return p === path || p.startsWith(`${path}/`);
}
