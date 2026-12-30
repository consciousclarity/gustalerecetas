/**
 * WHERE THE ADMIN EDITOR OF A DISH LIVES: one page for every dish.
 *
 * The site is static. `/admin/dishes/<slug>` exists only for the first
 * hundred published dishes of the last build (`admin-dish-slugs.mjs`). A
 * draft had no page at all, a dish published a minute ago has none before
 * the next build, and the hundred-and-first published dish would never get
 * one. The admin lists linked to all of them, and the link was a 404.
 *
 * `/admin/dish/?slug=<slug>` reads the slug in the browser, so it works for
 * any dish in any state. The dish itself still comes from `/api/admin/...`
 * with the administrator's own session, so the address shows a stranger
 * nothing. The pages under `/admin/dishes/` stay, for saved addresses.
 */

/** What a slug may look like. The same shape the API writes. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function adminDishHref(slug: string): string {
  return `/admin/dish/?slug=${encodeURIComponent(slug)}`;
}

/** The slug in a page's query string, or null when there is no usable one. */
export function slugFromSearch(search: string): string | null {
  const slug = new URLSearchParams(search).get("slug")?.trim() ?? "";
  return slug.length <= 200 && SLUG.test(slug) ? slug : null;
}
