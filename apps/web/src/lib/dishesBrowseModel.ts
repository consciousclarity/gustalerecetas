/**
 * THE DISHES LIST'S DATA MODEL.
 *
 * Every fetch the `/dishes` page makes, and every derivation it does,
 * in ONE place — the way `lib/homePageModel.ts` does it for the home
 * page and `lib/dishPageModel.ts` does it for the dish page.
 *
 * WHY A MODEL AND NOT A PAGE
 * --------------------------
 *
 * The page is a picture; the model is the thing that can be tested.
 * The interesting parts of this page — which dish carries a place
 * that is allowed on a card, which courses the catalogue actually has
 * dishes for, what the filter bar offers when a filter's value set is
 * empty — are exactly the parts that are impossible to see in a
 * `.astro` file.
 *
 * THE RULES THIS FILE EXISTS TO KEEP
 * ----------------------------------
 *
 * **A PLACE IS PRINTED ONLY WHEN IT IS DOCUMENTED OR LIKELY.**
 *
 * The card's meta line reads "Greece · Casserole". The place half of
 * that is a CLAIM about where the dish comes from, and the site's
 * rule is that a claim without a source is not printed as a fact. So
 * the card shows the place only when the dish's place association is
 * evidenced or provisional — and when it is not, the place is
 * omitted, not blanked and not faked.
 *
 * The evidence travels on the LIST payload, so this costs no extra
 * request per dish. That is deliberate: the alternative is twenty-four
 * detail requests for one page of cards, and the design forbids it.
 *
 * **THE SORT IS NEVER POPULARITY.**
 *
 * The API offers `name_asc` and `updated_desc`, and no third value.
 * This model offers the same two, and the page's sort control offers
 * the same two. A view count is a fact about the encyclopedia, not
 * about the dish, and it has no place on a public list.
 *
 * **THE ORDER IS THE SAME ORDER EVERYWHERE.**
 *
 * The API pins its collation, the mock compares by code point, and
 * the page does not re-sort what it is given. A `?page=n` that means
 * different dishes in production and in the build is a broken page.
 */

/* ── The API ─────────────────────────────────────────────────────────── */

import type {
  CategoryListItem,
  DishListResponse,
  DishSummary,
} from "../types/dish";
import { getCategories, listDishes } from "./api";
import {
  flavorTagLabel,
  heatLevelLabel,
  mealTimingLabel,
  servingTempLabel,
} from "./dishSpectrum";

/** How many cards one page holds. */
export const DISHES_PAGE_SIZE = 24;

/**
 * The two sorts the site offers.
 *
 * There is no "popularity" here, and there is none in the API
 * either. The design says "A-Z and Recently updated, never
 * popularity", so a list that can be sorted by how many people looked
 * at it is a list that has not been given the design.
 */
export type DishesSort = "name_asc" | "updated_desc";

export const DISHES_SORTS: ReadonlyArray<{
  value: DishesSort;
  label: string;
}> = [
  { value: "name_asc", label: "A–Z" },
  { value: "updated_desc", label: "Recently updated" },
];

/** The sorts the API accepts. A value outside this is a 400, not a default. */
export function isDishesSort(
  value: string | null | undefined,
): value is DishesSort {
  return value === "name_asc" || value === "updated_desc";
}

/* ── The page's query ────────────────────────────────────────────────── */

/**
 * WHAT THE PAGE IS SHOWING — the filters, the sort and the page
 * number, read from the URL.
 *
 * Every field is a string or null, and every one of them is written
 * into the URL by the filter bar. That is what makes the page
 * crawlable: `?family=curry&sort=updated_desc&page=2` is a URL a
 * crawler can follow and a reader can share, and the page renders
 * that view in its HTML with no JavaScript at all.
 */
export interface DishesQuery {
  /** The free-text search: a name, a native script, an also-called name. */
  q: string;
  /** A family slug. */
  family: string | null;
  /** A course slug — `dish_courses.slug` (or legacy `course-group` category). */
  course: string | null;
  /** A place name. */
  place: string | null;
  /** A Dish Data Spectrum flavor tag (0076). */
  flavor?: string | null;
  /** A Dish Data Spectrum heat level (0076). */
  heat?: string | null;
  /** A Dish Data Spectrum serving temperature (0076). */
  temp?: string | null;
  /** A Dish Data Spectrum meal timing / occasion (0076). */
  timing?: string | null;
  /** The sort. `null` means the API's default, which is `name_asc`. */
  sort: DishesSort;
  /** The 1-based page number. */
  page: number;
}

/**
 * The URL keys the page reads.
 *
 * `course` and `place` are the page's own names for the two filters
 * the design asks for. The API's parameters are `category` and
 * `country`; the page's are what a reader would call them, and the
 * page translates.
 */
export const DISHES_QUERY_KEYS = [
  "q",
  "family",
  "course",
  "place",
  "flavor",
  "heat",
  "temp",
  "timing",
  "sort",
  "page",
] as const;

/**
 * Reads the page's query out of a URL.
 *
 * An unknown sort is NOT an error and NOT a silent default to
 * something else: it falls back to `name_asc`, because a reader who
 * asked for a sort the site does not offer should get the site's
 * order, not an error page. The API would answer 400 for it, so the
 * page never sends it.
 *
 * AND THE PAGE NUMBER COMES FROM THE PATH, NOT FROM HERE.
 *
 * The site is static HTML. A query string cannot change the HTML a
 * static file server returns, so `/dishes?page=2` and `/dishes` are
 * the SAME bytes, and a `?page=n` that is honoured only by the
 * client-side enhancement is not crawlable -- a crawler that does not
 * run JavaScript would read page 1 five times.
 *
 * So the page's number lives in the PATH: `/dishes/page/2/`. The
 * pagination links point there, and each page is a real file with its
 * own HTML, so it is crawlable AND it works with JavaScript off.
 *
 * The site's own convention says the same thing, in
 * `lib/filterPages.ts`: "A path page carries the filtered list in its
 * HTML, so it works with JavaScript disabled."
 *
 * The `page` in the query is still parsed, and it is still used: the
 * client-side enhancement reads it, and the query string is what the
 * API's `offset` is built from when the island refetches.
 */
export function parseDishesQuery(
  source: URLSearchParams | Record<string, string | string[] | undefined>,
): DishesQuery {
  const get = (key: string): string | null => {
    if (source instanceof URLSearchParams) return source.get(key);
    const v = source[key];
    if (v == null) return null;
    if (Array.isArray(v)) return v[0] ?? null;
    return v;
  };
  const emptyToNull = (v: string | null): string | null => {
    if (v == null) return null;
    const t = v.trim();
    return t === "" ? null : t;
  };

  const pageRaw = parseInt(get("page") ?? "1", 10);
  const page =
    Number.isFinite(pageRaw) && pageRaw >= 1
      ? Math.min(1000, Math.floor(pageRaw))
      : 1;

  const sortRaw = get("sort");
  return {
    q: (get("q") ?? "").trim(),
    family: emptyToNull(get("family")),
    course: emptyToNull(get("course")),
    place: emptyToNull(get("place")),
    flavor: emptyToNull(get("flavor")),
    heat: emptyToNull(get("heat")),
    temp: emptyToNull(get("temp")),
    timing: emptyToNull(get("timing")),
    sort: isDishesSort(sortRaw) ? sortRaw : "name_asc",
    page,
  };
}

/**
 * Writes the page's query back into a URL.
 *
 * The sort is written only when it is not the default, so the
 * common URL — `/dishes` — stays clean, and `?sort=name_asc` does
 * not litter the links a crawler follows.
 */
export function serializeDishesQuery(query: DishesQuery): URLSearchParams {
  const sp = new URLSearchParams();
  if (query.q) sp.set("q", query.q);
  if (query.family) sp.set("family", query.family);
  if (query.course) sp.set("course", query.course);
  if (query.place) sp.set("place", query.place);
  if (query.flavor) sp.set("flavor", query.flavor);
  if (query.heat) sp.set("heat", query.heat);
  if (query.temp) sp.set("temp", query.temp);
  if (query.timing) sp.set("timing", query.timing);
  if (query.sort !== "name_asc") sp.set("sort", query.sort);
  if (query.page > 1) sp.set("page", String(query.page));
  return sp;
}

/** The query string for a query — `""` when there is nothing to say. */
export function buildDishesQuery(query: DishesQuery): string {
  const s = serializeDishesQuery(query).toString();
  return s ? `?${s}` : "";
}

/**
 * THE PAGE'S PATH — the URL for one page of the current view.
 *
 * `/dishes` for page 1 and `/dishes/page/2/` for the rest.
 *
 * The trailing slash matters: nginx serves `dist/<dir>/index.html`
 * for the directory form, and the site's other section indexes are
 * served both ways. The slash form is the one the file has.
 */
export function dishesPagePath(page: number): string {
  return page <= 1 ? "/dishes" : `/dishes/page/${page}/`;
}

/**
 * The page number a PATH means.
 *
 * `/dishes` is page 1 and `/dishes/page/7/` is page 7. A path that
 * is neither is page 1 -- and the route that reads it does not
 * generate such a path, so this only answers for paths that exist.
 */
export function pageFromPath(pathname: string): number {
  const m = /^\/dishes\/page\/(\d+)\/?$/.exec(pathname);
  if (!m) return 1;
  const n = parseInt(m[1]!, 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(1000, n);
}

/**
 * The key that says "these filters are different".
 *
 * The page number is NOT in it: a different page is the same filters
 * with more of the list, and a filter change resets to page 1.
 */
export function dishesFiltersKey(query: DishesQuery): string {
  return [
    query.q,
    query.family ?? "",
    query.course ?? "",
    query.place ?? "",
    query.flavor ?? "",
    query.heat ?? "",
    query.temp ?? "",
    query.timing ?? "",
    query.sort,
  ].join("\u0000");
}

/* ── The card's place ────────────────────────────────────────────────── */

/**
 * THE PLACE'S EVIDENCE — the two statuses that let a place be printed.
 *
 * The API's `originEvidenceStatus` is `evidenced`, `provisional`,
 * `unevidenced` or null. The house's labels for those are Documented,
 * Likely, Unverified and nothing at all — and the design says the
 * place is printed only for the first two.
 *
 * So a dish with an `unevidenced` place shows NO place on its card,
 * and a dish with no place association at all shows no place either.
 * The card is not broken in either case: the meta line simply has the
 * family and not the place, and that is the truth about the record.
 */
export function placeIsPrintable(status: string | null | undefined): boolean {
  return status === "evidenced" || status === "provisional";
}

/**
 * The place to print on a card, or null.
 *
 * One place, from one rule, for every card on the site.
 */
export function cardPlace(dish: DishSummary): string | null {
  if (!placeIsPrintable(dish.originEvidenceStatus)) return null;
  return dish.originName ?? null;
}

/**
 * The card's meta line: "‹Place› · ‹Family›".
 *
 * The place comes first and is omitted when it is not printable, so
 * the line is either "Greece · Casserole" or "Casserole" — never
 * "· Casserole" and never a placeholder.
 */
export function cardMeta(dish: DishSummary): string {
  return [cardPlace(dish), dish.familyName].filter(Boolean).join(" · ");
}

/* ── The catalogue ───────────────────────────────────────────────────── */

/**
 * THE CATALOGUE — every published dish, fetched once.
 *
 * The page needs the WHOLE catalogue, not one page of it, because:
 *
 *   - the sort is `name_asc` or `updated_desc` over the whole
 *     catalogue, and the API's default order was popularity — so a
 *     sorted list is not a prefix of the API's list;
 *   - the count in the filter bar is the number that MATCHES the
 *     filters, not the number on the page;
 *   - the pagination is a slice of the filtered set, and the last
 *     page has to know it is the last.
 *
 * So the model fetches the catalogue in pages of 100 and sorts it
 * itself. The API's `sort` parameter and this model's sort agree,
 * because both compare by code point — the API pins `COLLATE "C"` and
 * this model compares the same way.
 */
export async function fetchCatalogue(
  fetchImpl?: typeof fetch,
): Promise<DishSummary[]> {
  const all: DishSummary[] = [];
  const limit = 100;
  for (;;) {
    const page: DishListResponse = await listDishes({
      status: "published",
      limit,
      offset: all.length,
    });
    const dishes = page.dishes ?? [];
    all.push(...dishes);
    if (dishes.length < limit) break;
    if (all.length >= 10_000) break;
  }
  return all;
}

/**
 * The comparison by code point — the order the API's `COLLATE "C"`
 * gives, and the order the mock gives.
 *
 * NOT `localeCompare`. That consults the locale's rules, so it puts
 * "Java Rice" after "Javanese fried rice" in one locale and before it
 * in another, and the page's order would not be the API's order.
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

/** Sorts a copy of the catalogue by the page's sort. */
export function sortDishes(
  dishes: DishSummary[],
  sort: DishesSort,
): DishSummary[] {
  const copy = dishes.slice();
  if (sort === "updated_desc") {
    copy.sort((a, b) => {
      const at = Date.parse(a.updatedAt ?? "");
      const bt = Date.parse(b.updatedAt ?? "");
      const byDate = (Number.isNaN(bt) ? 0 : bt) - (Number.isNaN(at) ? 0 : at);
      if (byDate !== 0) return byDate;
      return compareByCodePoint(a.canonicalName ?? "", b.canonicalName ?? "");
    });
    return copy;
  }
  copy.sort((a, b) =>
    compareByCodePoint(a.canonicalName ?? "", b.canonicalName ?? ""),
  );
  return copy;
}

/**
 * The dishes that match the query.
 *
 * The filters are applied HERE, not by the API, because the page
 * renders the whole filtered set: the count, the page, and the
 * "Load more" all read from it.
 *
 * The matching is the same as the API's, so a reader who follows a
 * crawlable `?family=curry` link gets the same dishes the API would
 * have returned:
 *
 *   - the search matches the canonical name, the description, the
 *     slug AND the dish's own names — the endonym, the exonym and
 *     the romanization;
 *   - the family matches the dish's family slug;
 *   - the course matches a course the dish carries — and NO published
 *     dish carries one yet, which the page says out loud;
 *   - the place matches the dish's origin name.
 */
export function filterDishes(
  dishes: DishSummary[],
  query: DishesQuery,
): DishSummary[] {
  const q = query.q.toLowerCase();
  return dishes.filter((dish) => {
    if (query.family && dish.familySlug !== query.family) return false;
    if (query.place && (dish.originName ?? "") !== query.place) return false;
    if (query.course && !dishCarriesCourse(dish, query.course)) return false;
    if (
      query.flavor &&
      !(dish.sensory?.flavorTags ?? []).includes(query.flavor)
    ) {
      return false;
    }
    if (query.heat && (dish.sensory?.heatLevel ?? null) !== query.heat) {
      return false;
    }
    if (query.temp && (dish.serving?.servingTemp ?? null) !== query.temp) {
      return false;
    }
    if (
      query.timing &&
      !(dish.serving?.mealTimings ?? []).includes(query.timing)
    ) {
      return false;
    }
    if (q) {
      const hay = [
        dish.canonicalName,
        dish.shortDescription,
        dish.slug,
        dish.originName,
        dish.familyName,
        dish.familySlug,
        dish.courseName,
        ...(dish.sensory?.flavorTags ?? []),
        // The dish's OWN names -- the endonym in its own script, the
        // exonym and the romanization. They are on the LIST payload,
        // so the search finds "비빔밥" without a detail request per
        // dish.
        ...namesOfDish(dish),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * THE NAMES OF A DISH — the endonym, the exonym and the
 * romanization.
 *
 * Read off the list payload, which carries them in the same query as
 * the rest of the card. The kinds are the three the API searches.
 */
export function namesOfDish(dish: DishSummary): string[] {
  const names = dish.names;
  if (!Array.isArray(names)) return [];
  return names
    .filter(
      (n) =>
        n &&
        typeof n.name === "string" &&
        n.name.length > 0 &&
        (n.kind === "endonym" ||
          n.kind === "exonym" ||
          n.kind === "romanization"),
    )
    .map((n) => n.name);
}

/**
 * Whether a dish carries a course.
 *
 * The course vocabulary is the `categories` rows whose kind is
 * `course-group`, and the API's `category` parameter matches a
 * category slug through `dish_categories`.
 *
 * The list payload does not carry the dish's categories, so this
 * reads them from the categories the model was given. When the
 * catalogue carries none — which is the case today, because every
 * course assignment is on a draft or an archived dish — the answer is
 * false for every dish, and the page says so.
 */
export function dishCarriesCourse(
  dish: DishSummary,
  courseSlug: string,
): boolean {
  if (dish.courseSlug === courseSlug) return true;
  const slugs = dishCategorySlugs(dish);
  return slugs.includes(courseSlug);
}

/**
 * The category slugs a dish carries.
 *
 * `DishSummary` does not carry its categories in the API's list
 * payload, so this reads the optional `categories` field when the
 * payload has one and answers nothing when it does not.
 */
export function dishCategorySlugs(dish: DishSummary): string[] {
  const cats = (dish as { categories?: unknown }).categories;
  if (!Array.isArray(cats)) return [];
  const out: string[] = [];
  for (const c of cats) {
    if (c && typeof c === "object" && "slug" in c) {
      const slug = (c as { slug?: unknown }).slug;
      if (typeof slug === "string") out.push(slug);
    }
  }
  return out;
}

/* ── The page's shape ────────────────────────────────────────────────── */

/**
 * THE PAGE — the slice of the catalogue this URL shows, and everything
 * around it.
 *
 * `total` is the number of dishes that MATCH the filters, `pages` is
 * how many pages of them there are, and `dishes` is the slice for
 * this page. The three cannot disagree: the count in the filter bar
 * is `total`, and the pagination says `pages`.
 */
export interface DishesPage {
  /** The dishes on this page. */
  dishes: DishSummary[];
  /** The number of dishes that match the filters. */
  total: number;
  /** How many pages of results there are. */
  pages: number;
  /** The page number being shown. */
  page: number;
  /** The page size. */
  pageSize: number;
  /** Whether there is a page after this one. */
  hasMore: boolean;
  /** The page number before this one, or null. */
  hasPrevious: boolean;
}

/**
 * Builds the page for a query.
 *
 * A page number past the end of the results shows the LAST page with
 * the real count, rather than an empty page: a reader who followed a
 * stale link sees the end of the list and the count that goes with
 * it, not a page that says "nothing here" when there are forty dishes.
 */
export function buildDishesPage(
  dishes: DishSummary[],
  query: DishesQuery,
  pageSize: number = DISHES_PAGE_SIZE,
): DishesPage {
  const pages = Math.max(1, Math.ceil(dishes.length / pageSize));
  const page = Math.min(Math.max(1, query.page), pages);
  const start = (page - 1) * pageSize;
  const slice = dishes.slice(start, start + pageSize);
  return {
    dishes: slice,
    total: dishes.length,
    pages,
    page,
    pageSize,
    hasMore: page < pages,
    hasPrevious: page > 1,
  };
}

/* ── The filter bar's vocabulary ─────────────────────────────────────── */

/**
 * THE FAMILIES — the family slugs in use, with their names.
 *
 * The filter offers the families the catalogue actually has, sorted by
 * name, so the reader is never offered a filter that returns nothing
 * because the family does not exist.
 */
export function familyOptions(
  dishes: DishSummary[],
): Array<{ value: string; label: string }> {
  const bySlug = new Map<string, string>();
  for (const dish of dishes) {
    if (!dish.familySlug) continue;
    if (!bySlug.has(dish.familySlug)) {
      bySlug.set(dish.familySlug, dish.familyName ?? dish.familySlug);
    }
  }
  return [...bySlug.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => compareByCodePoint(a.label, b.label));
}

/**
 * THE COURSES — the categories whose kind is `course-group`.
 *
 * The eleven the site holds are Mains, Soups & broths, Breads &
 * doughs, Noodles & pasta, Small plates & sides, Street foods &
 * snacks, Sweets & desserts, Preserves & condiments, Rice & grains,
 * Drinks and Techniques & bases.
 *
 * The kind is `course-group`, not `course` — the categories table's
 * four-value convention is dish-type, cuisine, family and
 * course-group, and the courses are the last of those.
 */
export function courseOptions(
  categories: CategoryListItem[],
): Array<{ value: string; label: string }> {
  return categories
    .filter((c) => c.kind === "course-group")
    .map((c) => ({ value: c.slug, label: c.name }))
    .sort((a, b) => compareByCodePoint(a.label, b.label));
}

/**
 * THE PLACES — the origin names in use.
 *
 * The place filter matches the origin name exactly, which is what the
 * API's `country` filter does when the page asks for a place.
 */
export function placeOptions(
  dishes: DishSummary[],
): Array<{ value: string; label: string }> {
  const names = new Set<string>();
  for (const dish of dishes) {
    if (dish.originName) names.add(dish.originName);
  }
  return [...names]
    .map((name) => ({ value: name, label: name }))
    .sort((a, b) => compareByCodePoint(a.label, b.label));
}

/**
 * THE COURSES IN USE — prefer the GUS-014 `courseSlug`/`courseName`
 * carried directly by published dishes, falling back to the legacy
 * `course-group` category list when no dish carries a course yet.
 */
export function dishCourseOptions(
  dishes: DishSummary[],
  fallbackCategories: CategoryListItem[] = [],
): Array<{ value: string; label: string }> {
  const bySlug = new Map<string, string>();
  for (const dish of dishes) {
    if (!dish.courseSlug) continue;
    if (!bySlug.has(dish.courseSlug)) {
      bySlug.set(dish.courseSlug, dish.courseName ?? dish.courseSlug);
    }
  }
  if (bySlug.size > 0) {
    return [...bySlug.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => compareByCodePoint(a.label, b.label));
  }
  return courseOptions(fallbackCategories);
}

/** Flavor tags actually present in the published catalogue (0076). */
export function flavorOptions(
  dishes: DishSummary[],
): Array<{ value: string; label: string }> {
  const seen = new Set<string>();
  for (const dish of dishes) {
    for (const tag of dish.sensory?.flavorTags ?? []) {
      if (tag) seen.add(tag);
    }
  }
  return [...seen]
    .map((value) => ({ value, label: flavorTagLabel(value) }))
    .sort((a, b) => compareByCodePoint(a.label, b.label));
}

const HEAT_ORDER = [
  "none",
  "mild",
  "medium",
  "hot",
  "very_hot",
  "regional_spectrum",
];

/** Heat levels actually present in the published catalogue (0076). */
export function heatOptions(
  dishes: DishSummary[],
): Array<{ value: string; label: string }> {
  const seen = new Set<string>();
  for (const dish of dishes) {
    const h = dish.sensory?.heatLevel;
    if (h) seen.add(h);
  }
  return [...seen]
    .map((value) => ({ value, label: heatLevelLabel(value) ?? value }))
    .sort((a, b) => {
      const ia = HEAT_ORDER.indexOf(a.value);
      const ib = HEAT_ORDER.indexOf(b.value);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return compareByCodePoint(a.label, b.label);
    });
}

const TEMP_ORDER = ["hot", "warm", "room_temp", "cold", "varies"];

/** Serving temperatures actually present in the published catalogue (0076). */
export function servingTempOptions(
  dishes: DishSummary[],
): Array<{ value: string; label: string }> {
  const seen = new Set<string>();
  for (const dish of dishes) {
    const t = dish.serving?.servingTemp;
    if (t) seen.add(t);
  }
  return [...seen]
    .map((value) => ({ value, label: servingTempLabel(value) ?? value }))
    .sort((a, b) => {
      const ia = TEMP_ORDER.indexOf(a.value);
      const ib = TEMP_ORDER.indexOf(b.value);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return compareByCodePoint(a.label, b.label);
    });
}

/** Meal timings / occasions actually present in the published catalogue (0076). */
export function mealTimingOptions(
  dishes: DishSummary[],
): Array<{ value: string; label: string }> {
  const seen = new Set<string>();
  for (const dish of dishes) {
    for (const timing of dish.serving?.mealTimings ?? []) {
      if (timing) seen.add(timing);
    }
  }
  return [...seen]
    .map((value) => ({ value, label: mealTimingLabel(value) }))
    .sort((a, b) => compareByCodePoint(a.label, b.label));
}

/**
 * A count of the dishes per family — the numbers beside the filter
 * options.
 *
 * The count is the number of dishes that would match when that filter
 * is applied ON TOP OF the other filters, so the reader sees what
 * choosing it would give them.
 */
export function countsByFamily(
  dishes: DishSummary[],
  query: DishesQuery,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const dish of dishes) {
    if (!dish.familySlug) continue;
    if (query.place && (dish.originName ?? "") !== query.place) continue;
    if (query.course && !dishCarriesCourse(dish, query.course)) continue;
    if (query.q) {
      const hay = [
        dish.canonicalName,
        dish.shortDescription,
        dish.slug,
        dish.originName,
        dish.familyName,
        dish.familySlug,
        ...namesOfDish(dish),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(query.q.toLowerCase())) continue;
    }
    counts.set(dish.familySlug, (counts.get(dish.familySlug) ?? 0) + 1);
  }
  return counts;
}
