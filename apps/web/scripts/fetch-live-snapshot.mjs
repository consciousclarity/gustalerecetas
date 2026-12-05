#!/usr/bin/env node

/**
 * Fetch a LIVE data snapshot for the web build, in the exact shape
 * `mock-api-data.json` already has.
 *
 * WHY THIS EXISTS
 * ---------------
 * The production web build used to run with `BUILD_DATA_SOURCE=live`,
 * which points the Astro build straight at the live API. The build then
 * fetched EVERY page's data one request at a time:
 *
 *   - 16,764 x GET /api/dishes/<slug>
 *   - 16,757 x GET /api/dishes/<slug>/journey
 *
 * at a sustained ~48 requests/second, for 13+ minutes. The API itself is
 * fast (p50 12.3 ms, p95 39 ms), but the build pays that round-trip
 * ~32,000 times and the Astro build sits at 25-32% CPU on 4 vCPUs --
 * it is I/O-bound, not CPU-bound.
 *
 * The CI build does the SAME work in 2m43s, because it uses the mock:
 * the same endpoints, served from an inlined JSON file. So the data is
 * already available in a form that needs no network at all.
 *
 * THIS SCRIPT IS THE BRIDGE. It fetches the live data once before the
 * build and writes it in the shape the mock already reads. The
 * build then runs the mock against that snapshot: same code path as CI,
 * live data, and the API-call phase drops from ~11 minutes to <1 second.
 *
 * WHAT IT FETCHES
 * ---------------
 *   GET /api/dishes?limit=N&offset=...   the full list (paginated)
 *   GET /api/dishes/map?limit=...        the map points
 *   GET /api/dishes/featured              the startpage's twelve
 *   GET /api/categories                   the category tree
 *   GET /api/lineages                     the lineages blob
 *   GET /api/places                       the places blob
 *   GET /api/atlas/counts                 the counts
 *   GET /api/atlas/connections            the connections
 *   GET /api/ingredients                  the ingredients
 *   GET /api/recipes                      the published recipe feed
 *   GET /api/dishes/<slug>                every dish detail
 *   GET /api/dishes/<slug>/journey        every dish's journey
 *   GET /api/dishes/<slug>/atlas          every dish's associations
 *   GET /api/dishes/<slug>/depth          every dish's depth sections
 *
 * The per-dish fetches are the only remaining fan-out. They run with a
 * bounded concurrency so they finish in seconds instead of minutes, and
 * detail and journey responses are cached against the dish's `updatedAt`.
 *
 * THE DEPTH FETCH FAILS CLOSED
 * ------------------------------
 * `/api/dishes/<slug>/depth` is NOT optional. It is the five depth
 * sections -- culture, venues, the name trail, the stories and the
 * anatomy -- and the dish page renders them from it. The mock had no
 * route for it, so every dish's depth fetch 404'd, the page logged "the
 * depth sections will not render", and the build SUCCEEDED with every
 * depth section silently missing from every dish.
 *
 * A missing depth section is not an error the page can detect: the page
 * cannot tell "this dish has no depth" from "the fetch failed". So the
 * fetcher must not turn a failed depth fetch into an empty one. A depth
 * fetch that fails stops the run.
 *
 * USAGE
 * -----
 *   node scripts/fetch-live-snapshot.mjs \
 *       --api http://127.0.0.1:4000 \
 *       --out scripts/live-snapshot.json \
 *       [--concurrency 32] [--cache .live-snapshot-cache.json]
 *
 * The output is written in the mock's own shape, so the mock can serve
 * it with no changes at all.
 *
 * THE CACHE NO LONGER SERVES STALE CONTENT
 * -----------------------------------------
 * This fetcher used to skip the detail and journey requests for a dish
 * whose `updatedAt` and response SHAPE had not moved. That was wrong,
 * and the proof was on the live site:
 *
 *     laksa             updatedAt 2026-10-26   13 names  4 ingredients
 *     pho-vietnamese   updatedAt 2026-10-26   17 names  6 ingredients
 *
 * Both carry the SEED date, even though pho-vietnamese was re-bundled
 * live with new names, new ingredients and a new journey. `updatedAt`
 * is the DISH ROW's timestamp, and a content edit does not touch the
 * dish row -- it touches `dish_names`, `dish_ingredients`,
 * `dish_sources` and the journey beats. The shape stamp cannot see it
 * either: the keys are the same, only the values moved.
 *
 * So the cache served the OLD detail, the build shipped the previous
 * run's content, and every check passed. The `--no-cache` flag was the
 * escape hatch, but the caller is a timer and has to KNOW to pass it.
 *
 * There is no signal the API exposes per dish that moves on a
 * name/ingredient/source edit: `edit_count` is only bumped by
 * `PATCH /api/dishes/:slug`, and the content tables have inconsistent
 * timestamp coverage -- `dish_ingredients` has none at all.
 *
 * So the detail and the journey are now ALWAYS fetched. The cache is
 * kept for one thing: to REPORT what changed since the last run, so
 * that a change is VISIBLE rather than silent. The ~32,000 requests
 * the cache was blamed for are inside the Astro build, and they are
 * already gone -- the build reads the snapshot, not the API.
 *
 * The cost is one extra pass over the dishes, and the atlas was
 * already paying for a pass.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── args ────────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
function arg(name, fallback) {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
}

const API = arg(
  "api",
  process.env.PUBLIC_API_BASE || "http://127.0.0.1:4000",
).replace(/\/$/, "");
const OUT = arg("out", join(__dirname, "live-snapshot.json"));
const CONCURRENCY = Number(arg("concurrency", "32"));
const CACHE = arg("cache", join(__dirname, ".live-snapshot-cache.json"));
// --no-cache IS GONE.
//
// It used to mean "ignore the cache and re-fetch everything", and it
// was the escape hatch for a cache that could not see a VALUE-level
// change (2026-11-22: the API's dish-detail route stopped returning an
// unlisted placeholder family, so the `family` dimension disappeared
// from `dimensions` -- the same keys, different values).
//
// The cache no longer serves content at all, so there is nothing for
// the flag to bypass. It is ACCEPTED AND IGNORED, with a warning,
// because the flag is in the build script, in the timer, and in
// people's notes -- and a flag that suddenly ERRORS is worse than a
// flag that does nothing.
const LIMIT = Number(arg("limit", "100"));
const DISH_LIMIT = Number(arg("dishes", "0")); // 0 = every published dish

const t0 = Date.now();
const log = (m) =>
  console.log(`[snapshot ${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);

if (argv.includes("--no-cache")) {
  log(
    "  --no-cache is gone: the detail and the journey are always " +
      "fetched now, so there is no stale cache to bypass.",
  );
}

// ── fetch ───────────────────────────────────────────────────────────────────
async function get(path, tries = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const res = await fetch(`${API}${path}`, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (attempt < tries)
        await new Promise((r) => setTimeout(r, attempt * 500));
    }
  }
  throw lastErr;
}

// ── THE CACHE: WHAT CHANGED SINCE THE LAST RUN ────────────────────────────
//
// THE CACHE NO LONGER SERVES CONTENT.
//
// It used to hold each dish's detail and skip the fetch when the
// dish's `updatedAt` and the API's response SHAPE had not moved. Both
// are blind to a VALUE-level change, and the `updatedAt` half is
// blind to most changes at all -- see the header comment for the
// measurement.
//
// So the detail and the journey are ALWAYS fetched now. The cache is
// kept for the one thing it can still do well: say what changed.
//
// A content version is a short hash of the content a content edit
// touches. It is stored per dish, and each run compares the new
// version against the stored one. A dish whose version moved is
// REPORTED, by name.
//
// That is the difference between a change and a surprise. The old
// cache made a change invisible; this makes it a line in the log.
//
// WHY A HASH OF THE CONTENT, AND NOT A TIMESTAMP
// ---------------------------------------------
// Because there is no timestamp that moves. `updatedAt` is the dish
// row's, and a content edit does not touch the dish row. The content
// tables have inconsistent timestamp coverage -- `dish_ingredients`
// has none at all. So the version is computed FROM the content.
//
// WHY THE ARRAYS ARE SORTED
// -------------------------
// A dish's ingredients are a SET, not a sequence. If the API returns
// them in a different order, nothing about the dish changed, and a
// version that moved would report a change that did not happen.
let cache = { dishes: {} };
if (existsSync(CACHE)) {
  try {
    cache = JSON.parse(readFileSync(CACHE, "utf-8"));
    cache.dishes ??= {};
  } catch {
    cache = { dishes: {} };
  }
}

// ── THE CONTENT VERSION ───────────────────────────────────────────────────
//
// A short hash of the content a content edit changes.
//
// WHAT IT HASHES
// --------------
// The names, the ingredients, the sources, the preparations, the
// journey's beats, and the dish's own name and description.
//
// WHAT IT DELIBERATELY DOES NOT HASH
// ----------------------------------
//   - `updatedAt`. The version must not be a function of the
//     timestamp, or it inherits the timestamp's blindness -- which is
//     the bug this whole thing exists to fix.
//   - the slug. The version is a function of the CONTENT, not of the
//     dish's identity.
//   - the ORDER of an array. A reorder is not a content change.
//
// THE HASH
// --------
// SHA-256, truncated. It is not a security boundary; it is a change
// detector, and SHA-256 is already in Node.
function stableHash(value) {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

/**
 * The content version of a dish.
 *
 * @param {object} dish - the API's dish detail, with the journey merged in
 * @returns {string} the version
 */
function contentVersion(dish) {
  const parts = [];

  parts.push(
    JSON.stringify([
      dish.canonicalName ?? null,
      dish.name ?? null,
      dish.shortDescription ?? null,
      dish.longDescription ?? null,
    ]),
  );

  for (const section of ["names", "ingredients", "sources", "preparations"]) {
    const rows = dish[section];
    if (!Array.isArray(rows)) {
      parts.push(`${section}:null`);
      continue;
    }
    const canonical = rows.map((r) => JSON.stringify(r ?? null)).sort();
    parts.push(`${section}:${canonical.join("|")}`);
  }

  // The journey's beats, which live in their own tables.
  const beats = dish.journey?.beats;
  if (Array.isArray(beats)) {
    const canonical = beats.map((b) => JSON.stringify(b ?? null)).sort();
    parts.push(`journey:${canonical.join("|")}`);
  } else {
    parts.push("journey:null");
  }

  return stableHash(parts.join(" "));
}

// ── a bounded-concurrency pool ─────────────────────────────────────────────
async function pool(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  let done = 0;
  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      for (;;) {
        const i = next++;
        if (i >= items.length) return;
        results[i] = await worker(items[i], i);
        done++;
        if (done % 250 === 0 || done === items.length) {
          log(`  ${done}/${items.length}`);
        }
      }
    },
  );
  await Promise.all(runners);
  return results;
}

// ── 1. the list, paginated ──────────────────────────────────────────────────
log(`fetching the dish list from ${API}`);
const list = [];
for (let offset = 0; ; offset += LIMIT) {
  const page = await get(`/api/dishes?limit=${LIMIT}&offset=${offset}`);
  const rows = page?.dishes ?? [];
  list.push(...rows);
  if (rows.length < LIMIT) break;
}
log(`  ${list.length} dishes`);

const slugs = list.map((d) => d.slug).filter(Boolean);
const targets = DISH_LIMIT > 0 ? slugs.slice(0, DISH_LIMIT) : slugs;

// ── 2. the other top-level blobs ───────────────────────────────────────────
//
// A blob that fails to fetch STOPS THE RUN.
//
// The old code caught the failure, logged it, and left the blob
// `undefined` -- while the log said "keeping the previous value". There
// was no previous value: the phrase appears exactly once in this file,
// in that log message, and it was not true.
//
// Leaving the blob undefined is not a degradation, it is a BROKEN PAGE
// baked with a green build: the mock answers 404 for a missing blob,
// so the atlas map renders with no dishes, the homepage renders with
// no featured dishes, and the hero KPIs render as zero.
//
// The owner's decision, 2026-11-27: Option A -- fail closed.
log("fetching the top-level blobs");
const blobs = {};
await Promise.all(
  ["categories", "lineages", "places", "ingredients"].map(async (name) => {
    try {
      blobs[name] = await get(`/api/${name}`);
    } catch (err) {
      throw new Error(
        `[snapshot] /api/${name} failed: ${err.message}\n` +
          `[snapshot] this blob feeds a page, and a missing blob is a 404 in the ` +
          `built site -- the atlas map with no dishes, the home page with no ` +
          `featured dishes, the KPIs as zero. Stopping here rather than baking ` +
          `that.`,
        { cause: err },
      );
    }
  }),
);
for (const [name, path] of [
  ["map", "/api/dishes/map?limit=200"],
  ["featured", "/api/dishes/featured"],
  ["counts", "/api/atlas/counts"],
  ["connections", "/api/atlas/connections"],
]) {
  try {
    blobs[name] = await get(path);
  } catch (err) {
    throw new Error(
      `[snapshot] ${path} failed: ${err.message}\n` +
        `[snapshot] this blob feeds a page, and a missing blob is a 404 in the ` +
        `built site -- the atlas map with no dishes, the home page with no ` +
        `featured dishes, the KPIs as zero. Stopping here rather than baking ` +
        `that.`,
      { cause: err },
    );
  }
}

// ── 2b. the RECIPES feed ───────────────────────────────────────────────────
//
// The recipes feed is PAGED, and it is fetched as a WHOLE, because the
// recipes index page pages it itself and the total must be right.
//
// `recipes/index.astro` reads `total` to decide whether the catalogue
// is empty. If this fetch is missing, the mock answers 404, the page's
// catch fires, and it says "The recipe list could not be loaded" --
// true, but it describes the MOCK's missing route rather than the
// site's catalogue.
//
// It fails CLOSED for the same reason the other blobs do: a missing
// recipes feed is a 404 in the built site.
const RECIPES_PAGE_SIZE = 100;
const RECIPES_MAX_PAGES = 60; // the API caps `limit` at 100
log("fetching the recipes feed");
const recipeRows = [];
let recipesTotal = 0;
try {
  for (
    let offset = 0;
    offset < RECIPES_PAGE_SIZE * RECIPES_MAX_PAGES;
    offset += RECIPES_PAGE_SIZE
  ) {
    const page = await get(
      `/api/recipes?limit=${RECIPES_PAGE_SIZE}&offset=${offset}`,
    );
    const rows = page?.recipes ?? [];
    recipesTotal = page?.total ?? recipesTotal;
    recipeRows.push(...rows);
    if (rows.length < RECIPES_PAGE_SIZE) break;
  }
} catch (err) {
  throw new Error(
    `[snapshot] /api/recipes failed: ${err.message}\n` +
      `[snapshot] the recipes index page needs the feed to tell an empty ` +
      `catalogue from a failed fetch. Stopping here rather than baking a ` +
      `page that says the recipes could not be loaded when they could.`,
    { cause: err },
  );
}
const recipesFeed = { recipes: recipeRows, total: recipesTotal };
log(`  ${recipeRows.length} recipes captured (total ${recipesTotal})`);

// ── 3. the lineages, in the MOCK's shape ───────────────────────────────────
//
// The live API returns the lineages CONTENT at /api/lineages:
//   { lineages: [...], totalLineages, regions, techniques, ... }
// The mock stores it as { list: <that object>, details: { <slug>: <detail> } }
// and serves /api/lineages from `.list` and /api/lineages/:slug from
// `.details`. So the snapshot has to be wrapped, not copied.
if (blobs.lineages) {
  const lineages = blobs.lineages.lineages ?? [];
  log(`fetching ${lineages.length} lineage details`);
  const lineageDetails = await pool(lineages, CONCURRENCY, async (l) => {
    const slug = l.slug ?? l.methodSlug ?? l.id;
    if (!slug) return null;
    try {
      return {
        slug,
        detail: await get(`/api/lineages/${encodeURIComponent(slug)}`),
      };
    } catch {
      return null;
    }
  });
  blobs.lineages = {
    list: blobs.lineages,
    details: Object.fromEntries(
      lineageDetails.filter(Boolean).map((x) => [x.slug, x.detail]),
    ),
  };
}

// ── 4. the per-dish details and journeys ───────────────────────────────────
//
// THE DETAIL AND THE JOURNEY ARE ALWAYS FETCHED.
//
// This used to be a cache: a dish whose `updatedAt` and the API's
// response SHAPE had not moved kept its stored detail, and the fetch
// was skipped. That was wrong, and the proof was on the live site:
//
//     laksa             updatedAt 2026-10-26   13 names  4 ingredients
//     pho-vietnamese   updatedAt 2026-10-26   17 names  6 ingredients
//
// Both carry the SEED date, even though pho-vietnamese was re-bundled
// live with new names, new ingredients and a new journey. `updatedAt`
// is the DISH ROW's timestamp, and a content edit does not touch the
// dish row -- it touches `dish_names`, `dish_ingredients`,
// `dish_sources` and the journey beats. The shape stamp cannot see it
// either: the same keys, different values.
//
// There is no signal the API exposes per dish that moves on a
// name/ingredient/source edit. `edit_count` is bumped only by
// `PATCH /api/dishes/:slug`, and the content tables have inconsistent
// timestamp coverage -- `dish_ingredients` has none at all.
//
// So the whole class of bug is removed rather than narrowed: the
// detail and the journey are fetched for every dish, every run.
//
// WHAT THE CACHE IS FOR NOW
// -------------------------
// To say what CHANGED. Each dish's content version is compared
// against the one stored by the previous run, and a dish whose version
// moved is reported by name.
//
// That is the difference between a change and a surprise. The old
// cache made a change invisible; this makes it a line in the log.
//
// A FAILED DETAIL FETCH STOPS THE RUN.
//
// The proof is in docs/PROPOSAL-warm-cache-staleness.md: with a warm
// cache and a 500 on /api/dishes/:slug, the fetcher exited 0 and the
// snapshot carried the previous run's content. A dish with no depth is
// not a failure the page can detect -- the page cannot tell "this dish
// has no depth" from "the fetch failed" -- so a failed fetch must not
// become an empty one. The old probe guarded this by failing closed;
// now EVERY fetch is a probe, so every fetch fails closed.
//
// THE JOURNEY'S FAILURE IS A FAILURE TOO.
//
// The journey used to be swallowed (`catch { journey = null }`), which
// baked a dish with NO journey -- the same silent degradation the
// depth fetch was made to avoid. A dish that has a journey and is
// built without one is a dish with a missing section, and nothing
// downstream can tell the difference.
//
// A dish that genuinely has NO journey is a 200 with an empty beats
// array, not an error. So a 404 or a 500 is a failure and stops the
// run, while an empty journey is content.
log(
  `fetching ${targets.length} dish details + journeys (concurrency ${CONCURRENCY})`,
);
const details = {};
const nextCache = { dishes: {} };
const changed = [];

await pool(targets, CONCURRENCY, async (slug) => {
  // A FAILED DETAIL FETCH STOPS THE RUN, and says why.
  //
  // The proof is in docs/PROPOSAL-warm-cache-staleness.md: with a warm
  // cache and a 500 on /api/dishes/:slug, the fetcher exited 0 and the
  // snapshot carried the previous run's content.
  //
  // There is no cache now, so there is nothing to fall back to -- but
  // the failure still has to be LOUD. A raw "HTTP 500 for
  // /api/dishes/d2" does not say what the fetcher was doing or why it
  // stopped, and an operator reading a failed build log should not
  // have to work that out.
  let detail;
  try {
    detail = await get(`/api/dishes/${encodeURIComponent(slug)}`);
  } catch (err) {
    throw new Error(
      `[snapshot] the detail for "${slug}" failed: ${err.message}\n` +
        `[snapshot] A dish with no detail is a page with no content, and the ` +
        `page cannot tell "this dish has no detail" from "the fetch failed".\n` +
        `[snapshot] Not falling back to stale content -- there is no cached ` +
        `detail to fall back to, and serving the previous run's dish is how ` +
        `a green deploy shipped the wrong content.`,
      { cause: err },
    );
  }

  let journey;
  try {
    journey = await get(`/api/dishes/${encodeURIComponent(slug)}/journey`);
  } catch (err) {
    // A dish with no journey answers 200 with an empty `beats`. A 404
    // or a 500 means the JOURNEY ROUTE is broken, and a broken route
    // must not become "this dish has no journey".
    throw new Error(
      `[snapshot] the journey for "${slug}" failed: ${err.message}\n` +
        `[snapshot] a dish with no journey answers 200 with an empty beats ` +
        `array, so a failure here means the JOURNEY ROUTE is broken -- not ` +
        `that the dish has no journey.\n` +
        `[snapshot] Building it as "no journey" would bake a dish with a ` +
        `missing section, and nothing downstream could tell the difference.`,
      { cause: err },
    );
  }

  // The mock reads the journey from `detail.journey`; the live API serves
  // it at its own URL. Store it where the mock expects it.
  const merged = { ...detail, journey };

  // THE CONTENT VERSION, AND THE CHANGE REPORT.
  const version = contentVersion(merged);
  const previous = cache.dishes[slug]?.version ?? null;
  if (previous && previous !== version) {
    changed.push(slug);
  }
  nextCache.dishes[slug] = { version };

  details[slug] = merged;
});

log(`  ${Object.keys(details).length} details`);
if (changed.length > 0) {
  log(`  ${changed.length} dish(es) changed since the last run:`);
  for (const slug of changed.slice(0, 40)) log(`    - ${slug}`);
  if (changed.length > 40) log(`    ... and ${changed.length - 40} more`);
} else {
  log("  no dish's content changed since the last run");
}

// ── 5. the per-dish atlas ─────────────────────────────────────────────────
// Association reviews can change independently of the dish's updatedAt.
// Capture them afresh so the static pages reflect the latest evidence labels.
log(`fetching ${targets.length} dish atlases (concurrency ${CONCURRENCY})`);
const atlasRows = await pool(targets, CONCURRENCY, async (slug) => {
  try {
    return await get(`/api/dishes/${encodeURIComponent(slug)}/atlas`);
  } catch {
    return null;
  }
});
const atlas = Object.fromEntries(
  targets.map((slug, i) => [slug, atlasRows[i]]).filter(([, row]) => row),
);
log(`  ${Object.keys(atlas).length} atlases captured out of ${targets.length}`);

// ── 5b. the per-dish DEPTH ────────────────────────────────────────────────
//
// The five depth sections: culture, venues, the name trail, the stories
// and the anatomy. The dish page renders them, and it renders NOTHING
// when this fetch is missing -- the page logs "the depth sections will
// not render" and carries on.
//
// That is why this fetch FAILS CLOSED. The page cannot tell "this dish
// has no depth" from "the fetch failed", so an empty depth section is
// indistinguishable from a broken one. If the API's depth route is
// broken -- the `b44983c` deploy returned HTTP 500 on every dish with a
// venue row, because the live `dish_venues` table had no `confidence`
// column -- then a fetch that swallowed the error would bake a site
// with every depth section missing and report success.
//
// So a depth fetch that fails STOPS THE RUN.
//
// Note the difference from the atlas fetch above, which tolerates a
// failure: the atlas is a set of concepts that a dish may genuinely not
// have, and the mock answers 404 for a dish with no atlas row. The depth
// route answers 200 with EMPTY sections for a dish that has no depth --
// so a 404 or a 5xx from it is a broken API, not an empty dish.
log(`fetching ${targets.length} dish depths (concurrency ${CONCURRENCY})`);
const depthRows = await pool(targets, CONCURRENCY, async (slug) => {
  try {
    return await get(`/api/dishes/${encodeURIComponent(slug)}/depth`);
  } catch (err) {
    throw new Error(
      `[snapshot] the depth fetch for "${slug}" failed: ${err.message}\n` +
        `[snapshot] the depth sections -- culture, venues, the name trail, ` +
        `the stories, the anatomy -- are NOT optional, and the page cannot ` +
        `tell a missing depth section from a failed fetch. The API's depth ` +
        `route is broken, so baking this site would ship every dish with ` +
        `every depth section silently missing. Stopping here instead.`,
      { cause: err },
    );
  }
});
const depth = Object.fromEntries(
  targets.map((slug, i) => [slug, depthRows[i]]).filter(([, row]) => row),
);
log(`  ${Object.keys(depth).length} depths captured out of ${targets.length}`);

// ── 6. write it in the mock's shape ────────────────────────────────────────
const snapshot = {
  generatedFrom: `${API} (live snapshot, ${list.length} published dishes, captured ${new Date().toISOString()})`,
  list,
  map: blobs.map ?? { dishes: [], count: 0 },
  details,
  atlas,
  // The five depth sections per dish. The mock serves them at
  // /api/dishes/<slug>/depth. The dish page renders them, and it renders
  // nothing at all when they are missing -- so this is NOT optional.
  depth,
  counts: blobs.counts ?? {},
  places: blobs.places ?? { places: [], count: 0 },
  connections: blobs.connections ?? { list: null, details: {} },
  categories: blobs.categories ?? { categories: [] },
  lineages: blobs.lineages ?? { list: null, details: {} },
  ingredients: blobs.ingredients ?? { ingredients: [] },
  featured: blobs.featured ?? { dishes: [] },
  // The RECIPES feed. `recipes/index.astro` fetches it at build time,
  // and without it the page could not tell an empty catalogue from a
  // failed fetch.
  recipes: recipesFeed ?? { recipes: [], total: 0 },
};

writeFileSync(OUT, JSON.stringify(snapshot));
writeFileSync(CACHE, JSON.stringify(nextCache));

const bytes = JSON.stringify(snapshot).length;
log(`wrote ${OUT} (${(bytes / 1024 / 1024).toFixed(1)} MB)`);
log(
  `wrote ${CACHE} (${Object.keys(nextCache.dishes).length} content ` +
    `versions, for the change report)`,
);
log("done");
