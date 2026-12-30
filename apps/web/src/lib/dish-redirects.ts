/**
 * THE DISH REDIRECTS — the retired slugs, and where each one went.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * A merge retires a dish slug. The page at the old URL is removed, and
 * every inbound link to it -- a search result, a bookmark, another
 * site's link -- becomes a 404. A 404 tells a search engine the page
 * is gone AND gives the reader a dead end. A duplicate page is a
 * ranking problem; a broken URL is a LOST READER.
 *
 * So before any dish merge, this map has to say where the retired slug
 * went. The identity audit (docs/IDENTITY-AUDIT-2026-11-29.md) makes
 * this the FIRST condition of any merge:
 *
 *   "The redirect must exist before the merge. ... Merging without one
 *    turns every inbound link to the losing slug into a 404."
 *
 * This file is that mechanism.
 *
 * HOW IT BECOMES A REAL 301
 * -------------------------
 * The site ships as a FULLY STATIC Astro build -- there is no SSR
 * adapter, so apps/web/src/middleware.ts never runs at request time and
 * cannot emit a redirect. The web image serves the built files with
 * nginx (apps/web/nginx.conf), and nginx IS the component that sees
 * every request, including the ones that match no static file.
 *
 * So the map is compiled into nginx `location` blocks by
 * apps/web/scripts/generate-redirect-rules.mjs, which writes them into
 * nginx.conf between its START and END markers. Each block is a
 * `return 301`, which is nginx's real 301 -- not a meta-refresh, and
 * not a 200 with a script.
 *
 * WHY IT IS A STATIC MAP AND NOT A DATABASE TABLE
 * ------------------------------------------------
 * A merge is a rare, editorial, reviewed event: six slugs, each one
 * proposed, approved by the owner, and merged. The map is the audit
 * trail, and it is reviewed in the SAME pull request as the data
 * migration that does the merge -- so the two cannot disagree.
 *
 * A table would put the answer in the database, which means the web
 * build would have to read the database to know which slugs retired,
 * and the answer would no longer be reviewable in the pull request that
 * makes the merge. It would also add a migration to a chain that is
 * already moving, for six rows that will never change again.
 *
 * THE RULES -- enforced by the generator, not by convention
 * ---------------------------------------------------------
 * 1. ONE HOP ONLY. A slug may not redirect to a slug that is itself
 *    redirected. Write `a -> b, b -> c` as `a -> c`. A chain makes the
 *    reader wait for two redirects, and a chain that loops is a
 *    redirect loop -- which nginx serves FOREVER.
 * 2. NO SELF-REDIRECT. `a -> a` is a loop.
 * 3. THE TARGET MUST BE A LIVE PAGE. The generator fails the build if
 *    the target has no page in the built site, because a 301 to a 404
 *    is worse than no redirect at all.
 * 4. THE SOURCE MUST NOT STILL BE A LIVE PAGE. If the retired slug
 *    still has a page in the build, the redirect would shadow it. That
 *    means the merge and the redirect were not applied together.
 * 5. A SLUG IS `[a-z0-9-]+`. No regex metacharacters, so a slug can
 *    never change the meaning of the generated rule.
 *
 * THE LOCALE PREFIX
 * -----------------
 * A dish page has two forms: `/dishes/<slug>` (English, at the root)
 * and `/<locale>/dishes/<slug>` (every other locale). Both are live:
 * `/dishes/bakso` and `/fr/dishes/bakso` both serve the page. So the
 * generated rule matches an OPTIONAL locale prefix and carries it
 * across -- a reader who followed a link to the French page must land
 * on the French page, not the English one.
 *
 * The shape of that path is the one in apps/web/src/lib/locales.ts,
 * which owns the site's locale routing rules.
 */

/**
 * The retired dish slugs, and the slug that replaced each one.
 *
 * The key is the OLD slug -- the one that is being retired. The value
 * is the slug that SURVIVES the merge, and it is the page a reader who
 * followed an old link must land on.
 *
 * THESE THREE, AND WHY EACH ONE IS HERE
 * --------------------------------------
 * The identity audit (docs/IDENTITY-AUDIT-2026-11-29.md) found three
 * pairs of catalogue slugs that are the same dish under two names. The
 * data migration that retires them is
 * db/migrations/gus-245-dish-duplicate-merges.sql, and it runs in the
 * SAME pull request as this file -- so the redirect and the merge are
 * reviewed together and cannot disagree.
 *
 *   shakshouka   -> shakshuka
 *     The English spelling and the Maghrebi one. The survivor is the
 *     richer record -- 17 names against 1 -- and it is the slug the
 *     catalogue had already built out. The retired row's prose said
 *     what the survivor's did not: the cumin, paprika and cayenne, and
 *     the Maghrebi detail of the sauce.
 *
 *   manti-food   -> manti
 *     A name collision in the legacy import. The survivor is the
 *     Turkish dish; the retired row had been given the cuisine
 *     `chinese` and an origin in Xinjiang, which is a different dish
 *     wearing the same name, so the migration DROPS that attribution
 *     rather than moving it. The retired row's prose about the dish
 *     being shared across the Uyghur, Central Asian, Caucasian and
 *     Balkan kitchens is kept.
 *
 *   menemen-food -> menemen
 *     The same name collision. The two rows carried the same cuisine,
 *     the same place and the same origin claim, so the merge is a
 *     straight retirement: the survivor keeps everything and the
 *     retired row's prose about the onion variant and the ground pepper
 *     is kept.
 *
 * THE PHASE 2 PAIRS
 * ------------------
 * These eight were found by a second identity sweep, over the whole
 * published catalogue rather than over a hand-picked list. Each is a
 * bare slug carrying a single name and no prose, standing beside a
 * built-out record whose alias list ALREADY CONTAINS the bare name.
 * The bare slug is the thin one in every case, so the survivor is the
 * built-out record and the bare slug is retired.
 *
 *   ceviche     -> ceviche-peruvian
 *   goulash     -> goulash-hungarian
 *   hamburger   -> hamburger-american
 *   moussaka    -> moussaka-greek
 *   paella      -> paella-valenciana (ended: `paella` is the page of the
 *                  whole family since gus-271)
 *   ramen       -> ramen-japanese
 *   tagine      -> tagine-moroccan
 *   nasi-campur -> nasi-campur-bali
 *
 * FOUR OF THEM CARRY A CONFLICTING ORIGIN ON THE RETIRED ROW, and
 * that attribution is DROPPED rather than moved -- the same rule the
 * `manti-food` merge above already set, and for the same reason. The
 * retired row claims an origin that does not belong to the dish it is
 * named after:
 *
 *   goulash   claims the Kingdom of Hungary, while the survivor
 *              claims Hungary -- the same place at two granularities;
 *   hamburger claims Germany, while the survivor claims the United
 *              States, and the dish's history is contested rather than
 *              German-owned;
 *   ramen     claims China, while the survivor claims Japan, and the
 *              two are the competing origin claims of one dish;
 *   tagine    claims the Maghreb, while the survivor claims Morocco,
 *              which is one country inside that region.
 *
 * A reader asking "where is this dish from" must not be told Germany
 * about a dish the catalogue files as American, or China about one it
 * files as Japanese. The survivor's own claim is the one that is kept.
 *
 * The retired rows are ARCHIVED, not deleted, so they are a 404 at the
 * API and at the web -- which is the state a retired slug has to be in
 * for the redirect to be the only way in.
 */
export const DISH_REDIRECTS: Record<string, string> = {
  "shakshouka": "shakshuka",
  "manti-food": "manti",
  "menemen-food": "menemen",
  "ceviche": "ceviche-peruvian",
  "goulash": "goulash-hungarian",
  "hamburger": "hamburger-american",
  "moussaka": "moussaka-greek",
  // 0077: folded national-suffixed slug into the canonical ramen hub.
  "ramen-japanese": "ramen",
  "tagine": "tagine-moroccan",
  "nasi-campur": "nasi-campur-bali",
};
