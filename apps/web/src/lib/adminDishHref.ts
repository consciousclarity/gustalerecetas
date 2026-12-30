/**
 * WHERE THE ADMIN EDITOR OF A DISH LIVES.
 *
 * The site is static, and it is built from published dishes only: the
 * public list serves nothing else. So `/admin/dishes/<slug>` exists for a
 * published dish and for no other. A draft had no page at all -- the admin
 * lists linked to it and the link was a 404, which left no way to look at
 * a draft, to give it a picture or to publish it.
 *
 * `/admin/draft/?slug=<slug>` is one page for all the others. It holds the
 * same editor and reads the slug in the browser. The dish itself still
 * comes from `/api/admin/...` with the administrator's own session, so the
 * address shows a stranger nothing.
 */

/** What a slug may look like. The same shape the API writes. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function adminDraftHref(slug: string): string {
  return `/admin/draft/?slug=${encodeURIComponent(slug)}`;
}

export function adminDishHref(slug: string, status: string): string {
  return status === "published"
    ? `/admin/dishes/${encodeURIComponent(slug)}`
    : adminDraftHref(slug);
}

/** The slug in a page's query string, or null when there is no usable one. */
export function slugFromSearch(search: string): string | null {
  const slug = new URLSearchParams(search).get("slug")?.trim() ?? "";
  return slug.length <= 200 && SLUG.test(slug) ? slug : null;
}
