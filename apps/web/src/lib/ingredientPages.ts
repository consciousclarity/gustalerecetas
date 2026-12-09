/**
 * WHICH INGREDIENTS HAVE A PAGE.
 *
 * THE PROBLEM
 * -----------
 * The ingredient encyclopedia lives at `/ingredients/<slug>/`. Those
 * pages are PRE-RENDERED: `getStaticPaths` in
 * `pages/ingredients/[slug].astro` enumerates the API's published
 * ingredient list and builds one page per slug.
 *
 * So a link to `/ingredients/<slug>/` is a DEAD LINK unless that slug
 * is in that list. And the list is not the same as the set of
 * ingredients a dish uses: an ingredient can be in a dish and still be
 * a draft, with no page of its own.
 *
 * Measured against live on 2026-12-09: 49 dish-ingredient rows
 * resolve to 44 ingredients that are NOT published. So most of the
 * ingredients in most dishes have no page, and a stack that linked
 * every ingredient would be mostly dead links.
 *
 * THE ANSWER
 * ----------
 * The list is fetched ONCE and cached, and the ingredient slugs that
 * are in it are the ones that may be linked. Everything else is
 * rendered as plain text.
 *
 * This is the same cached-index pattern `filterPages.ts` uses for the
 * filtered dish pages: one build-time fetch, reused by every page that
 * needs it, rather than one fetch per dish page.
 *
 * A CALLER THAT KNOWS NOTHING
 * ---------------------------
 * `getIngredientPageIndex()` returns an EMPTY set when the list cannot
 * be fetched. That is the safe failure: an empty set means "no
 * ingredient has a page", so every ingredient is rendered as plain
 * text. It never means "every ingredient has a page", so it can never
 * produce a dead link.
 */

import { listIngredients } from "./api.js";

/** The slugs that have a pre-rendered ingredient page. */
export type IngredientPageIndex = ReadonlySet<string>;

let cached: Promise<IngredientPageIndex> | null = null;

/**
 * THE INGREDIENT PAGE INDEX.
 *
 * Cached for the life of the build. The first caller fetches; every
 * later caller gets the same set.
 */
export function getIngredientPageIndex(): Promise<IngredientPageIndex> {
  cached ??= buildIndex();
  return cached;
}

async function buildIndex(): Promise<IngredientPageIndex> {
  const slugs = new Set<string>();
  try {
    // The API caps `limit` at 200, so the list is paged. In practice
    // the published pantry is small, but the loop is what makes the
    // answer correct rather than merely sufficient today.
    const PAGE = 200;
    for (let offset = 0; ; offset += PAGE) {
      const res = await listIngredients({ limit: PAGE, offset });
      const batch = res.ingredients ?? [];
      for (const ing of batch) {
        if (ing.slug) slugs.add(ing.slug);
      }
      if (batch.length < PAGE) break;
    }
  } catch {
    // The API is unreachable. An EMPTY index is the honest answer: no
    // ingredient can be shown to have a page, so none is linked. This
    // is deliberately not a build abort -- a dish page with plain-text
    // ingredients is a smaller loss than a site that does not build.
    return new Set<string>();
  }
  return slugs;
}
