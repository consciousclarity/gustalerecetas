/**
 * THE DISHES LIST'S LIVE FILTERING.
 *
 * The page is SERVER-RENDERED and carries the WHOLE catalogue in its
 * HTML. That is what makes it crawlable and what makes it work with
 * JavaScript off: every dish is in the markup, and every page of it
 * is a real file.
 *
 * And it is what makes this island SMALL. The island does not fetch
 * anything and it does not render any cards. It filters the cards the
 * server already rendered, in place, and it updates the URL.
 *
 * WHY THE FILTERS ARE AN ISLAND AND NOT THE PAGE
 * -----------------------------------------------
 *
 * The site is static HTML, so a query string cannot change the HTML
 * that a static file server returns. `/dishes?family=chinese` and
 * `/dishes` are the SAME BYTES. So the filtering has to happen in the
 * browser: the server sends the whole catalogue, and the island
 * narrows it.
 *
 * That is the same division the site's own filtered path pages make
 * -- `lib/filterPages.ts` prerenders the BIG lists as real pages and
 * leaves the small ones to the client-side filter -- and it is the
 * only division a static site has.
 *
 * WHY THE SERVER STILL FILTERS
 * -----------------------------
 *
 * Because the server CAN: the page's own build-time query is read
 * from the URL when the page is prerendered, and a page that is
 * reached with a filter in the URL shows the filtered list in its
 * HTML where the build knew the filter. And because the SERVER's
 * filter is the one that knows the dish's OWN NAMES -- the endonym,
 * the exonym and the romanization -- which are on the list payload
 * for exactly this reason.
 *
 * So both filters use the SAME rule, and the island's data is the
 * same data the server filtered.
 */

import type { DishListResponse, DishSummary } from "../types/dish";

/** What the island is told when it starts. */
export interface DishesLiveFilterData {
  /** The dishes the server rendered, with the data the filter needs. */
  dishes: Array<{
    slug: string;
    canonicalName: string;
    shortDescription: string | null;
    familySlug: string | null;
    familyName: string | null;
    courseSlug?: string | null;
    courseName?: string | null;
    originName: string | null;
    /** The dish's own names -- the endonym, the exonym, the romanization. */
    names: string[];
    /** Dish Data Spectrum (0076) sensory & serving tags. */
    flavorTags?: string[];
    heatLevel?: string | null;
    servingTemp?: string | null;
    mealTimings?: string[];
  }>;
  /** The families in the catalogue, for the filter's vocabulary. */
  families: Array<{ value: string; label: string }>;
  /** The courses in the catalogue. */
  courses: Array<{ value: string; label: string }>;
  /** The places in the catalogue. */
  places: Array<{ value: string; label: string }>;
  /** The page's size. */
  pageSize: number;
  /** This page's slugs: what shows while no filter is on. */
  pageSlugs?: string[];
}

/** The state the island holds. */
export interface DishesLiveState {
  q: string;
  family: string;
  course: string;
  place: string;
  flavor: string;
  heat: string;
  temp: string;
  timing: string;
  sort: "name_asc" | "updated_desc";
}

/**
 * THE COMPARISON BY CODE POINT -- the order the API's `COLLATE "C"`
 * gives, and the order the mock gives.
 *
 * NOT `localeCompare`: that consults the locale's rules, so it puts
 * "Java Rice" after "Javanese fried rice" in one locale and before it
 * in another. The page's order must be the API's order, or the same
 * page means different dishes in the build and in production.
 */
export function compareByCodePoint(a: string, b: string): number {
  const left = [...a];
  const right = [...b];
  const n = Math.min(left.length, right.length);
  for (let i = 0; i < n; i++) {
    const x = left[i]!.codePointAt(0)!;
    const y = right[i]!.codePointAt(0)!;
    if (x !== y) return x - y;
  }
  return left.length - right.length;
}

/**
 * THE HAYSTACK -- everything a dish can be found by.
 *
 * The dish's own names are in it, which is the point: a reader who
 * knows the dish as "비빔밥" or "Ψητό" finds it, because the
 * atlas holds those names and the search holds them too.
 */
export function haystack(dish: DishesLiveFilterData["dishes"][number]): string {
  return [
    dish.canonicalName,
    dish.shortDescription,
    dish.familyName,
    dish.familySlug,
    dish.courseName,
    dish.originName,
    ...(dish.flavorTags ?? []),
    ...dish.names,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/**
 * THE FILTER -- the same rule the server's `filterDishes` uses.
 */
export function applyLiveFilter(
  dishes: DishesLiveFilterData["dishes"],
  state: DishesLiveState,
): DishesLiveFilterData["dishes"] {
  const q = state.q.trim().toLowerCase();
  return dishes.filter((dish) => {
    if (state.family && dish.familySlug !== state.family) return false;
    if (state.place && (dish.originName ?? "") !== state.place) return false;
    if (state.course && (dish.courseSlug ?? "") !== state.course) return false;
    if (state.flavor && !(dish.flavorTags ?? []).includes(state.flavor)) {
      return false;
    }
    if (state.heat && (dish.heatLevel ?? "") !== state.heat) return false;
    if (state.temp && (dish.servingTemp ?? "") !== state.temp) return false;
    if (state.timing && !(dish.mealTimings ?? []).includes(state.timing)) {
      return false;
    }
    if (q && !haystack(dish).includes(q)) return false;
    return true;
  });
}

/**
 * THE SORT -- A-Z or Recently updated.
 *
 * There is no popularity, because the design says never popularity.
 */
export function applyLiveSort(
  dishes: DishesLiveFilterData["dishes"],
  sort: DishesLiveState["sort"],
): DishesLiveFilterData["dishes"] {
  const copy = dishes.slice();
  if (sort === "name_asc") {
    copy.sort((a, b) => compareByCodePoint(a.canonicalName, b.canonicalName));
    return copy;
  }
  // "Recently updated" cannot be sorted in the browser: the list
  // payload's `updatedAt` is not carried into the island's data, and
  // inventing an order would be worse than the honest one.
  //
  // So "Recently updated" is the SERVER's sort -- it is a URL, and
  // the server prerenders the sorted list. The island leaves the
  // order alone.
  return copy;
}
