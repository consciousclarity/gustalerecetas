/**
 * THE OLD-TO-NEW PATHS — one redirect map.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * The blueprint's redirect map (section 6) names the old paths that
 * have to 301 to their new homes:
 *
 *   /map        -> /atlas
 *   /regions    -> /places
 *   /lineages/* -> /history/*
 *   /family/*   -> /families/*
 *   /place/*    -> /places/*
 *
 * Each target is a page that a LATER package builds: `/places` is
 * WP-C3, `/history` is WP-C4. A 301 to a 404 is worse than no 301 at
 * all — it tells a search engine the page is gone AND gives the reader
 * a dead end.
 *
 * So the map is declared here, with the package that creates each
 * target, and the nginx configuration only emits the redirects whose
 * targets exist. The day WP-C3 lands `/places`, the redirect starts
 * working with no second edit — the map says what the answer is.
 *
 * THE RULE
 * --------
 * A redirect is emitted only when:
 *
 *   1. its target is a REAL page on this build, and
 *   2. the target is not the source itself.
 *
 * `/map` and `/regions` are NOT renamed in WP-A3: `/map` is the home
 * page's map and `/regions` is the country directory, and both are
 * still the pages the site actually serves. Their new homes are part
 * of the WP-C1 home rebuild and the WP-C3 atlas rebuild, so they are
 * declared here and turned on when those land.
 *
 * WP-C3 AND WP-C4 HAVE NOW LANDED.
 *
 * The three rules whose target is WP-C3's work are switched on:
 * `/map` → `/atlas`, `/regions` → `/places` and `/place/*` →
 * `/places/*`.
 *
 * WP-C4's rule is switched on too: `/lineages/*` → `/history/*`. The
 * public word is now "thread"; the section index is `/history` and a
 * thread page is `/history/<slug>`.
 *
 * THE FAMILY RULE IS SWITCHED ON NOW TOO — WP-V4 STEP 5.
 *
 * `/family/*` → `/families/*` was HELD because the plural DETAIL page
 * did not exist: `/family/curry` was the live URL for a family and
 * returned 200 with real content, while `/families/curry` was a 404.
 * WP-V4 Step 5 builds `pages/families/[slug].astro`, so the plural is
 * now the page and the singular 301s to it.
 */

/** A path that has moved, and where it went. */
export interface RedirectRule {
  /** The old path, as a PREFIX. `/family` matches `/family/curry`. */
  readonly from: string;
  /** The new path, as a PREFIX. */
  readonly to: string;
  /** Why this path is being moved. */
  readonly reason: string;
  /**
   * The package that creates the TARGET.
   *
   * The redirect is only emitted once that package has shipped, so
   * there is never a 301 to a 404.
   */
  readonly targetBuiltBy: string;
  /**
   * Whether the target exists on this build RIGHT NOW.
   *
   * This is the switch. It is false for every rule whose target
   * package has not shipped, and the redirect is simply not emitted.
   */
  readonly targetExists: boolean;
}

/**
 * The redirect map.
 *
 * Order matters: the first matching prefix wins, so the more specific
 * rules come first.
 */
export const REDIRECT_RULES: readonly RedirectRule[] = [
  {
    from: "/dishes/technique/stew",
    to: "/families/stew",
    reason:
      "An old preparation bucket, not a technique. It has a page of its own as a family.",
    targetBuiltBy: "fix/technique-filter",
    targetExists: true,
  },
  {
    from: "/dishes/technique/curry",
    to: "/families/curry",
    reason:
      "An old preparation bucket, not a technique. It has a page of its own as a family.",
    targetBuiltBy: "fix/technique-filter",
    targetExists: true,
  },
  {
    from: "/dishes/technique/noodle-soup",
    to: "/families/noodle-soup",
    reason:
      "An old preparation bucket, not a technique. It has a page of its own as a family.",
    targetBuiltBy: "fix/technique-filter",
    targetExists: true,
  },
  {
    from: "/dishes/technique/fried-rice",
    to: "/families/rice-dish",
    reason:
      "An old preparation bucket, not a technique. It was called Rice bowl; its dishes are in the family of rice dishes.",
    targetBuiltBy: "fix/technique-filter",
    targetExists: true,
  },
  {
    from: "/dishes/technique/salad",
    to: "/dishes",
    reason:
      "An old preparation bucket, not a technique. It was called Small plates & preserves and has no page of its own.",
    targetBuiltBy: "fix/technique-filter",
    targetExists: true,
  },
  {
    from: "/dishes/technique/kebab",
    to: "/dishes",
    reason:
      "An old preparation bucket, not a technique. It was called Grilled & skewered; the technique is now Grilling.",
    targetBuiltBy: "fix/technique-filter",
    targetExists: true,
  },
  {
    from: "/dishes/technique/fried-and-topped",
    to: "/dishes",
    reason:
      "An old preparation bucket, not a technique. It was called Fried & topped; the technique is now Frying.",
    targetBuiltBy: "fix/technique-filter",
    targetExists: true,
  },
  {
    // THE SECTION IS "ROUTES" (owner's decision, 2026-12-24): one name
    // for the menu, the title and the address. Every `/history/...`
    // page has a `/routes/...` page with the same slug.
    from: "/history",
    to: "/routes",
    reason:
      "The section is called Routes in the menu, the page title and the address.",
    targetBuiltBy: "design/routes",
    targetExists: true,
  },
  {
    from: "/lineages",
    to: "/routes",
    reason:
      "The public concept becomes a thread inside History. The path moves with WP-C4.",
    targetBuiltBy: "WP-C4",
    // WP-C4 HAS NOW LANDED.
    //
    // `/history` is the section index and `/history/<slug>` is a thread
    // page. Both are built by this package, so the prefix redirect is
    // safe: every `/lineages/...` path has a `/history/...` target.
    targetExists: true,
  },
  {
    from: "/family",
    to: "/families",
    reason:
      "The singular family path was a spelling accident; the index is plural.",
    targetBuiltBy: "WP-C1",
    // ACTIVE NOW, BECAUSE THE PLURAL DETAIL PAGE EXISTS.
    //
    // WP-V4 Step 5 builds `pages/families/[slug].astro` -- the family
    // page at the PLURAL route, which is the site's live canonical
    // route (the families index links to it, and PAGES.md's singular
    // `/family/<slug>` is the OLD spelling).
    //
    // So the singular now 301s to the plural, and the plural is the
    // page. This was HELD until this page landed, because redirecting
    // the prefix while the plural was a 404 would turn a working page
    // into a 301 to a 404.
    targetExists: true,
  },
  {
    from: "/place",
    to: "/places",
    reason: "The place pages join the places index.",
    targetBuiltBy: "WP-C3",
    targetExists: true,
  },
  {
    from: "/regions",
    to: "/places",
    reason:
      "'Regions' became 'Places' when the country directory became a place directory.",
    targetBuiltBy: "WP-C3",
    targetExists: true,
  },
  {
    from: "/map",
    to: "/atlas",
    reason: "The map is part of the Atlas, not a page of its own.",
    targetBuiltBy: "WP-C3",
    targetExists: true,
  },
];

/**
 * The rules whose targets exist right now.
 *
 * This is what the nginx configuration is generated from.
 */
export function activeRedirects(): RedirectRule[] {
  return REDIRECT_RULES.filter((r) => r.targetExists);
}

/**
 * The redirect for a pathname, if there is one.
 *
 * Returns the new path, or null when the path does not move.
 */
export function redirectFor(pathname: string): string | null {
  for (const rule of activeRedirects()) {
    if (pathname === rule.from) return rule.to;
    if (pathname.startsWith(`${rule.from}/`)) {
      return `${rule.to}${pathname.slice(rule.from.length)}`;
    }
  }
  return null;
}
