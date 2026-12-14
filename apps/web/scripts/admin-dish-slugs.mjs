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
 */
function dataFilePath() {
  const explicit = process.env.SNAPSHOT_FILE;
  if (explicit) return resolve(explicit);
  const buildSnapshot = process.env.BUILD_SNAPSHOT_PATH;
  if (buildSnapshot && existsSync(buildSnapshot)) return resolve(buildSnapshot);
  return join(HERE, "mock-api-data.json");
}

/**
 * Every dish slug the build knows about, whatever its status.
 *
 * The status is returned alongside because the caller may want it, but
 * the ADMIN EDITOR WANTS ALL OF THEM: a draft dish is exactly the one
 * an administrator needs to open.
 */
export function allDishSlugs() {
  const path = dataFilePath();
  if (!existsSync(path)) {
    console.error(`[admin-slugs] the build data file does not exist: ${path}`);
    return [];
  }
  const data = JSON.parse(readFileSync(path, "utf-8"));
  const list = Array.isArray(data.list) ? data.list : (data.list?.dishes ?? []);
  const seen = new Set();
  const out = [];
  for (const entry of list) {
    const slug = entry.slug;
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    out.push({ slug, status: entry.status ?? "published" });
  }
  return out;
}
