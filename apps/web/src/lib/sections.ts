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
 * WP-D1 HAS NOW LANDED: there is ONE build, on gustale.com, and it
 * serves every section — the ingredients index, the recipes pages and
 * the map alike. The host split is gone, so every section's href is a
 * RELATIVE, same-origin path. There is no cross-host link left in
 * the navigation to get wrong.
 *
 * WHY THIS MODULE HAS NO `domain.ts` IMPORT
 * -----------------------------------------
 * `domain.ts` reads `import.meta.env`, which is a Vite thing and does
 * not exist under Node's test runner. Keeping this module free of it
 * means the navigation's rules can be asserted directly, on every
 * host, without a build step.
 */

/**
 * THE FIVE SECTIONS, in the order PAGES.md names them.
 *
 * `docs/design/PAGES.md` says: "All pages share the masthead (Sabi
 * mark + wordmark, Atlas - Dishes - Threads - Ingredients - Recipes,
 * search, 'Add a dish')". So the masthead is FIVE items, in that
 * order.
 *
 * There were six, and the two that changed are worth naming:
 *
 *   - "History" BECAME "Threads". Same destination (`/history`,
 *     which lists the threads), a clearer name. The site calls
 *     them threads everywhere else -- the thread band, the thread
 *     story, "Follow the thread" -- so the navigation was the one
 *     place that called them by another word.
 *
 *   - "Families" LEFT THE TOP LEVEL. A family is a way IN (the
 *     home page's "By form" card), not a section of the atlas. It is
 *     still served at `/families`, and the home still links to it.
 *
 * The navigation is defined in ONE place, so the masthead, the phone
 * sheet and the footer all read this list and cannot drift apart.
 */
export const SECTION_LABELS = [
  "Atlas",
  "Dishes",
  "Routes",
  "Ingredients",
  "Recipes",
] as const;

export type SectionLabel = (typeof SECTION_LABELS)[number];

/**
 * The section that each label points at, as a PATH.
 *
 * The path is the same on every host, and after the single-domain
 * cutover there is only one host: every path below is served by the
 * ONE build, on gustale.com. The `external` flag is therefore always
 * false — see `SectionLink.external`.
 */
export const SECTION_PATHS: Record<SectionLabel, string> = {
  // THE ATLAS IS THE MAP.
  //
  // WP-C3 moved the map from `/map` to `/atlas` and gave the atlas a
  // filter rail, a place panel and a list view. The Atlas section
  // therefore points at `/atlas`, not at the home page: the home page
  // is the site's front door, and a section that pointed there would be
  // a link that goes nowhere new.
  //
  // `/map` 301s to `/atlas`, so a reader who has the old bookmark
  // arrives where the navigation sends them.
  Atlas: "/atlas",
  Dishes: "/dishes",
  // ROUTES -- one name for the menu, the page title and the address
  // (owner's decision, 2026-12-24). The section was "History", then
  // "Threads" in the menu while the page said "History & connections"
  // and the address said /history: three names for one place.
  // `/history/*` and `/lineages/*` 301 here (lib/redirects.ts).
  Routes: "/routes",
  Ingredients: "/ingredients",
  Recipes: "/recipes",
};

/** One line: what this section is for. Used in the footer. */
export const SECTION_DESCRIPTIONS: Record<SectionLabel, string> = {
  Atlas: "The map, the places, and every dish.",
  Dishes: "Every dish in the archive.",
  Routes: "How dish ideas travel, adapt and reappear.",
  Ingredients: "What a dish is made of.",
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
   *
   * After the single-domain cutover this is ALWAYS false: there is no
   * other host to leave for. The field is kept because the footer's
   * and the drawer's "leaves the site" styling is keyed off it, and
   * deleting the flag would mean deleting that styling — which would
   * be a change of presentation for a change of fact, and not this
   * refactor's business.
   */
  readonly external: boolean;
}

/**
 * The five sections.
 *
 * There is ONE host now (gustale.com, blueprint decision D1) and it
 * serves every section, so every section is LOCAL: `external` is
 * false for all five, and every `path` is a relative, same-origin path
 * that this build actually serves.
 *
 * The argument the split used to need is gone. That is the point of
 * the cutover: the navigation no longer knows which host it is on.
 */
export function siteSections(): SectionLink[] {
  return SECTION_LABELS.map((label) => ({
    label,
    path: SECTION_PATHS[label],
    description: SECTION_DESCRIPTIONS[label],
    external: false,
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
export function isSectionActive(path: string, pathname: string): boolean {
  const p =
    pathname.endsWith("/") && pathname.length > 1
      ? pathname.slice(0, -1)
      : pathname;

  // The Atlas section points at /atlas, so the HOME PAGE is not the
  // Atlas. The home page has no section of its own — it is the front
  // door, and no nav item lights up when a reader is standing on it.
  if (path === "/") return p === "/" || p === "";
  if (path === "/atlas") return p === "/atlas" || p.startsWith("/atlas/");
  if (path === "/dishes") return p === "/dishes" || p.startsWith("/dishes/");
  if (path === "/families") {
    return (
      p === "/families" ||
      p.startsWith("/families/") ||
      p === "/family" ||
      p.startsWith("/family/")
    );
  }
  if (path === "/routes") {
    // The section index is `/routes` and a route page is
    // `/routes/<slug>` (2026-12-24). The OLD `/history` and
    // `/lineages` prefixes still count as this section, because a
    // reader who lands on them is 301'd into `/routes`.
    return (
      p === "/routes" ||
      p.startsWith("/routes/") ||
      p === "/history" ||
      p.startsWith("/history/") ||
      p === "/lineages" ||
      p.startsWith("/lineages/")
    );
  }
  if (path === "/ingredients") {
    return p === "/ingredients" || p.startsWith("/ingredients/");
  }
  if (path === "/recipes") {
    return p === "/recipes" || p.startsWith("/recipes/");
  }
  return p === path || p.startsWith(`${path}/`);
}
