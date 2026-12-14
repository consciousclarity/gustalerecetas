/**
 * THE ADMIN EDITOR'S SLUG SET.
 *
 * WHY THIS EXISTS
 * ---------------
 * `apps/web/src/pages/admin/dishes/[slug].astro` is a static page, so
 * it has to know at BUILD TIME which slugs to prerender. It used to ask
 * the API for them: `GET /api/dishes?limit=100&offset=0&status=<s>` for
 * each of draft, published and archived.
 *
 * That is no longer possible. The public dish list serves published
 * dishes and nothing else (see PUBLIC_LIST_STATUS in
 * apps/api/src/routes/dishes.ts), so `?status=draft` and
 * `?status=archived` are a 400 there -- the list is ANONYMOUS, and a
 * status parameter on an anonymous route is a hole, not a filter.
 *
 * The admin editor still needs those slugs. The page SHELL is
 * slug-agnostic -- the dish data is fetched in the browser, from
 * /api/admin/dishes/<slug>, with the admin's session -- so the build
 * only needs the SET OF SLUGS, never the rows.
 *
 * WHERE THE SET COMES FROM
 * ------------------------
 * The build's own data file. The mock serves
 * `mock-api-data.json` (CI) or `live-snapshot.json` (production), and
 * both carry the `list` with each dish's own `status`. Reading that
 * file is:
 *
 *   - the same data the mock serves, so the slugs match exactly what
 *     the rest of the build sees;
 *   - a LOCAL read, with no network call and no auth;
 *   - not a public endpoint, so it does not reopen what was just closed.
 *
 * THE ADMIN API IS THE RIGHT PLACE FOR THE ROWS
 * ----------------------------------------------
 * An administrator who wants to filter by status uses
 * GET /api/admin/dishes, which is behind `requireRole(request,
 * "admin")` and keeps its own status filter. This file is about the
 * BUILD's need for a path list, not about who may read what.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * The data file the build is serving, in the mock's own order of
 * preference: an explicit snapshot path, then the build's snapshot
 * path, then the committed CI capture.
 *
 * WHY THERE ARE SEVERAL CANDIDATES
 * --------------------------------
 * The obvious one -- this file's own directory -- is NOT reliable on
 * its own. An .astro page imports this module, and Astro's build
 * bundles it into `apps/web/dist/.prerender/chunks/`, so
 * `import.meta.url` points THERE, not at `apps/web/scripts/`. The
 * first attempt read
 * `apps/web/dist/.prerender/chunks/mock-api-data.json`, found
 * nothing, and the admin editor fell back to a single placeholder
 * slug -- silently, because the fallback is a placeholder, not an
 * error.
 *
 * So the candidates are tried in order and the FIRST ONE THAT EXISTS
 * wins:
 *
 *   1. SNAPSHOT_FILE       -- what the mock itself is serving;
 *   2. BUILD_SNAPSHOT_PATH -- the Dockerfile's ARG, which is the
 *                             real snapshot in the production image;
 *   3. <cwd>/scripts/      -- the astro build runs with cwd =
 *      mock-api-data.json    apps/web, in CI and in the image alike;
 *   4. this file's own directory -- correct under a plain `node`,
 *      which is how the helper is unit-tested.
 */
function dataFilePath() {
  const explicit = process.env.SNAPSHOT_FILE;
  if (explicit && existsSync(explicit)) return resolve(explicit);
  const buildSnapshot = process.env.BUILD_SNAPSHOT_PATH;
  if (buildSnapshot && existsSync(buildSnapshot)) return resolve(buildSnapshot);
  const fromCwd = join(process.cwd(), "scripts", "mock-api-data.json");
  if (existsSync(fromCwd)) return fromCwd;
  return join(HERE, "mock-api-data.json");
}

/**
 * The dish slugs the admin editor must prerender a page for.
 *
 * THE OLD BEHAVIOUR, KEPT EXACTLY
 * ------------------------------
 * The page used to ask the API for them -- `GET /api/dishes?limit=100&
 * offset=0&status=<s>` for each of draft, published and archived --
 * which is the public list ordered by view_count DESC and capped at
 * 100 per status. So it got AT MOST 100 slugs per status, and on the
 * committed capture that was 111 slugs in total.
 *
 * This function returns the SAME set: the capture's list is already in
 * the API's order (view_count DESC), so the first 100 of each status
 * are the same 100 the API would have served. Anything else would
 * bake 1,363 extra pages into every build for no reason.
 *
 * The status is returned alongside because the caller may want it, and
 * because the ADMIN EDITOR WANTS ALL THREE: a draft dish is exactly
 * the one an administrator needs to open.
 */
export function allDishSlugs() {
  const path = dataFilePath();
  if (!existsSync(path)) {
    console.error(`[admin-slugs] the build data file does not exist: ${path}`);
    return [];
  }
  const data = JSON.parse(readFileSync(path, "utf-8"));
  const list = Array.isArray(data.list) ? data.list : (data.list?.dishes ?? []);
  // The API's cap: 100 rows per status.
  const PER_STATUS = 100;
  const seen = new Set();
  const counted = { draft: 0, published: 0, archived: 0 };
  const out = [];
  for (const entry of list) {
    const slug = entry.slug;
    if (!slug || seen.has(slug)) continue;
    const status = entry.status ?? "published";
    if (counted[status] >= PER_STATUS) continue;
    seen.add(slug);
    counted[status] += 1;
    out.push({ slug, status });
  }
  return out;
}
