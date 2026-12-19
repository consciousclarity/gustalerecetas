/**
 * "CONTINUE EXPLORING" (docs/design/DISH-PAGE.md §4.10).
 *
 * §4.10: "Up to four paths, each only when it returns something: Same
 * thread · Same family · Shares a key ingredient · Eaten in the same
 * place. 3 mini cards each, then "All ‹n› →". No dish repeated from
 * Variants or Connections; deterministic order (with a cover first,
 * then by name); never by popularity. Not in the rail."
 *
 * FOUR PATHS, EACH ONE CONDITIONAL
 * ---------------------------------
 *
 * "each only when it returns something". A path that returns nothing
 * is not shown as an empty path -- it is ABSENT. The section as a
 * whole may show one path, or none.
 *
 * NO DISH REPEATED
 * ----------------
 *
 * "No dish repeated from Variants or Connections."
 *
 * A reader who has just read the Resembles column and then meets the
 * same dish again in "Continue exploring" has been shown the same
 * thing twice, and the section has told them nothing. So the paths
 * EXCLUDE the dishes the Variants and Connections sections already
 * showed -- and the exclusion happens when the paths are BUILT, not
 * in the component, because the component does not know what the
 * other sections showed.
 *
 * THE ORDER IS DETERMINISTIC, AND NEVER BY POPULARITY
 * ------------------------------------------------------
 *
 * "deterministic order (with a cover first, then by name); never by
 * popularity."
 *
 * A cover first -- a dish with a photograph is more worth clicking --
 * and then by NAME, so the order is the same on every build and every
 * reader sees the same list.
 *
 * NEVER BY POPULARITY is the important half. Sorting by how many
 * dishes link to a dish makes the site's own traffic decide what a
 * reader is shown, and that is a ranking -- which DESIGN.md's
 * "Never" list and ATLAS-STYLE both rule out. The site's data does
 * not get to decide what is interesting.
 *
 * IT IS NOT IN THE RAIL
 * ---------------------
 *
 * §4.10: "Not in the rail."
 *
 * The rail is the page's table of contents -- the sections, in
 * reading order. "Continue exploring" is not a section of this page;
 * it is a set of ways out of it. A rail entry for it would offer the
 * reader a jump to the bottom of the page and label it as though it
 * were a subject.
 */
import { DISH_STEP5_STRINGS } from "../../lib/dishStrings";

/** The four paths, in the spec's order. */
export type ExplorePathKey =
  | "sameThread"
  | "sameFamily"
  | "sharedIngredient"
  | "samePlace";

/** One dish on a path. */
export interface ExploreDish {
  /** The dish's slug. */
  slug: string;
  /** The dish's name. */
  name: string;
  /** The dish's native name. */
  nativeName?: string | null;
  /** The dish's place. */
  placeName?: string | null;
  /**
   * The dish's cover, as a URL.
   *
   * A URL and not a React node, because the candidates are built in
   * the Astro page's frontmatter -- which is TypeScript, not JSX --
   * and the component renders the `<img>` itself. Passing a React
   * element from an Astro frontmatter is not possible.
   */
  thumbnail?: string | null;
}

/** One path. */
export interface ExplorePath {
  /** The path's key. */
  key: ExplorePathKey;
  /** The path's name. */
  label: string;
  /** The dishes on it. */
  dishes: ExploreDish[];
  /** The "All ‹n› →" link's href. */
  allHref: string;
}

export interface ContinueExploringProps {
  /** The paths that return something. */
  paths: ExplorePath[];
  /** The section's heading. */
  heading: string;
  /** The section's heading id. */
  headingId: string;
  /** How many mini cards each path shows. */
  limit?: number;
}

/**
 * THE MINI CARDS' COUNT.
 *
 * §4.10: "3 mini cards each, then "All ‹n› →"."
 */
export const EXPLORE_CARD_LIMIT = 3;

/**
 * THE ORDER.
 *
 * A COVER FIRST, THEN BY NAME.
 *
 * Deterministic on purpose: the same dish list gives the same order
 * on every build, so a reader who comes back sees the same page and
 * a screenshot in a PR means the same thing tomorrow.
 *
 * And NEVER by popularity -- see the file's note. Sorting by how many
 * dishes link here would let the site's own traffic decide what a
 * reader is shown.
 */
export function orderExploreDishes(dishes: ExploreDish[]): ExploreDish[] {
  return [...dishes].sort((a, b) => {
    // A cover first.
    const aHas = a.thumbnail ? 0 : 1;
    const bHas = b.thumbnail ? 0 : 1;
    if (aHas !== bHas) return aHas - bHas;
    // Then by name, and the locale's collation, so it is the same
    // order in every language.
    return a.name.localeCompare(b.name);
  });
}

/**
 * BUILD THE PATHS, EXCLUDING WHAT IS ALREADY ON THE PAGE.
 *
 * The exclusion is HERE, not in the component, because the component
 * does not know what the Variants and Connections sections showed.
 *
 * `alreadyShown` is the set of slugs those two sections carry.
 */
export function buildExplorePaths(
  candidates: Record<ExplorePathKey, ExploreDish[]>,
  alreadyShown: string[],
): ExplorePath[] {
  const seen = new Set(alreadyShown);
  const order: ExplorePathKey[] = [
    "sameThread",
    "sameFamily",
    "sharedIngredient",
    "samePlace",
  ];
  const labels: Record<ExplorePathKey, string> = {
    sameThread: DISH_STEP5_STRINGS.pathSameThread,
    sameFamily: DISH_STEP5_STRINGS.pathSameFamily,
    sharedIngredient: DISH_STEP5_STRINGS.pathSharedIngredient,
    samePlace: DISH_STEP5_STRINGS.pathSamePlace,
  };

  const paths: ExplorePath[] = [];
  for (const key of order) {
    // A dish already on the page is DROPPED, not hidden: a path of
    // three dishes where one is a repeat is a path of two.
    const fresh = (candidates[key] ?? []).filter(
      (dish) => !seen.has(dish.slug),
    );
    if (fresh.length === 0) continue;
    for (const dish of fresh) seen.add(dish.slug);
    paths.push({
      key,
      label: labels[key],
      dishes: orderExploreDishes(fresh),
      allHref: explorePathHref(key),
    });
  }
  return paths;
}

/**
 * A PATH'S OWN PAGE.
 *
 * The four paths have pages, so the "All ‹n› →" link reaches real
 * content rather than a filter that does not exist yet.
 */
export function explorePathHref(key: ExplorePathKey): string {
  switch (key) {
    case "sameThread":
      return "/threads";
    case "sameFamily":
      return "/families";
    case "sharedIngredient":
      return "/ingredients";
    case "samePlace":
      return "/places";
  }
}

export default function ContinueExploring({
  paths,
  heading,
  headingId,
  limit = EXPLORE_CARD_LIMIT,
}: ContinueExploringProps) {
  /*
     THE SECTION IS ABSENT WHEN NOTHING RETURNS.

     §4.10: "Up to four paths, each only when it returns something."
     So no paths means no section -- and the rail does not list it
     either, so nothing points at nothing.
  */
  if (paths.length === 0) return null;

  return (
    <section className="dp-explore" aria-labelledby={headingId}>
      {/*
          A SECTION, BECAUSE IT IS NOT INSIDE A SHELL.

          The other four sections are bodies inside a `SectionShell`,
          and the shell is the landmark. This one has no shell -- it is
          its own section of the page -- so it is a `<section>` itself.

          And it is NOT in the rail (§4.10): it is not a section OF
          this page, it is a set of ways out of it. A landmark the
          reader can jump to is a landmark the rail should list, and
          the rail does not list it. So its id is not in
          `DISH_SECTION_IDS`.

          AND THE COMMENT GOES INSIDE THE ELEMENT.

          A JSX comment cannot be the only content before a sibling
          element in a fragment: the parser reads `{/*` as the start
          of an object literal. So the comment lives inside the
          element it describes.
      */}
      <h2 className="dp-explore__heading" id={headingId}>
        {heading}
      </h2>

      {paths.map((path) => {
        const shown = path.dishes.slice(0, limit);
        const total = path.dishes.length;
        return (
          <div
            className="dp-explore__path"
            key={path.key}
            role="group"
            aria-labelledby={`${headingId}-${path.key}`}
          >
            <h3
              className="dp-explore__path-heading"
              id={`${headingId}-${path.key}`}
            >
              {path.label}
            </h3>

            <ul className="dp-explore__cards">
              {shown.map((dish) => (
                <li className="dp-explore__card" key={dish.slug}>
                  {dish.thumbnail ? (
                    <div className="dp-explore__thumb">
                      <img
                        className="dp-explore__image"
                        src={dish.thumbnail}
                        alt=""
                        loading="lazy"
                      />
                    </div>
                  ) : null}
                  <a className="dp-explore__name" href={`/dishes/${dish.slug}`}>
                    {dish.name}
                  </a>
                  {dish.nativeName ? (
                    <span className="dp-explore__native">
                      {dish.nativeName}
                    </span>
                  ) : null}
                  {dish.placeName ? (
                    <span className="dp-explore__place">{dish.placeName}</span>
                  ) : null}
                </li>
              ))}
            </ul>

            {total > shown.length ? (
              <p className="dp-explore__more">
                <a className="dp-explore__more-link" href={path.allHref}>
                  All {total} →
                </a>
              </p>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}
