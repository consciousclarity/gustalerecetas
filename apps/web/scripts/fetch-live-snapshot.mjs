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
 *   GET /api/ingredients?limit=200&offset  the published ingredients
 *   GET /api/ingredients/<slug>           each one's page and drawing
 *   GET /api/recipes                      the published recipe feed
 *   GET /api/recipes/<slug>               each published recipe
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
 *       [--concurrency 32] [--cache .live-snapshot-cache.json] \
 *       [--no-cache]
 *
 * The output is written in the mock's own shape, so the mock can serve
 * it with no changes at all.
 *
 * `--no-cache` re-fetches every dish and ignores the cache file. Use it
 * when the API's response VALUES change in a way the cache's stamp
 * cannot see (see the flag's comment below).
 */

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
// --no-cache IGNORES the cache entirely and re-fetches everything.
//
// WHY THIS FLAG EXISTS
// -------------------
// The cache's stamp is the dish's `updatedAt` PLUS the SHAPE of the
// API's response. Both are blind to a VALUE-level change: a response
// can keep exactly the same keys while a value inside it changes, and
// the cache will keep serving the old one.
//
// The concrete case, 2026-11-22: the API's dish-DETAIL route stopped
// returning an UNLISTED placeholder family (the `AND f.listed` filter
// that the LIST route already had). For an unclassified dish the
// `family` dimension DISAPPEARED from `dimensions`.
//
// That changes the response's VALUES, not its shape -- for a dish that
// still has a real family the shape is identical, and the probe dish
// (the first target) is exactly such a dish. So the shape stamp does
// not move, the `updatedAt` does not move, and the persistent cache
// on the VPS would have kept serving the stale placeholder dimensions
// across EVERY subsequent rebuild. The fix would have been in the
// code and absent from the site.
//
// So: when the API's response VALUES change in a way the shape cannot
// see, the build must be told to re-fetch. That is what this flag is
// for. It costs one full fetch (the same cost the shape-change
// invalidation already accepts).
const NO_CACHE = arg("no-cache", null) !== null;

/**
 * THE SITE'S CONTENT VERSION, as ONE opaque string.
 *
 * It is the API's answer to "what changed since last time", and it is
 * the ONLY stamp that can see a DEPTH write.
 *
 * WHY THE DISH'S updatedAt IS NOT ENOUGH
 * ---------------------------------------
 *
 * The cache's per-dish stamp is the dish's `updatedAt`. That moves
 * when the dish ROW moves -- and a depth write does not move the dish
 * row.
 *
 * The concrete case: the `bouillabaisse` bundle wrote 70 rows into
 * the depth tables. The dish's `updatedAt` did not move, so the
 * cache said "this dish has not changed" and kept serving the dish
 * with `journey: { status: "gap", beats: 0 }`. The live page said
 * "No dated history is available for bouillabaisse yet" while the API
 * returned seven dated beats -- and the snapshot was the reason, not
 * the API.
 *
 * The depth write is invisible to `updatedAt` by construction: the
 * depth tables are separate tables with their own rows.
 *
 * WHAT THIS IS
 * ------------
 *
 * `GET /api/content-version` hashes the CONTENT of the tables the
 * pages render -- the depth tables, the dishes, the names, the
 * ingredients. A count would not do: a count does not move when a
 * row's text changes. A timestamp would not do either: most of those
 * tables have no `updated_at` column at all.
 *
 * So it is a hash, and it is part of the cache's stamp.
 *
 * WHEN IT IS UNAVAILABLE
 * ----------------------
 *
 * An API that predates the endpoint answers 404. Then the version is
 * UNKNOWN, and the cache must MISS -- never silently serve the old
 * detail on the strength of an unknown version. "I do not know what
 * changed" is not "nothing changed".
 */
async function fetchContentVersion() {
  try {
    const body = await get("/api/content-version");
    return body?.version ?? null;
  } catch (err) {
    // The version is unknown. The caller decides what to do with
    // that, and it must be the CONSERVATIVE thing.
    log(
      `  the content version could not be read (${err.message}); the cache ` +
        "will MISS rather than serve a detail it cannot vouch for",
    );
    return null;
  }
}

const LIMIT = Number(arg("limit", "100"));
const DISH_LIMIT = Number(arg("dishes", "0")); // 0 = every published dish

const t0 = Date.now();
const log = (m) =>
  console.log(`[snapshot ${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);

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

// ── the cache: a dish is re-fetched only when its updatedAt moved ──────────
//
// ...OR WHEN THE API'S RESPONSE SHAPE MOVED. See §4.
//
// ...OR WHEN `--no-cache` IS PASSED. See the flag's comment above: the
// stamp cannot see a VALUE-level change, and the caller has to be able
// to say "the API's values moved; re-fetch everything".
// THE CONTENT VERSION, read ONCE, before the cache is consulted.
//
// It is part of every dish's stamp, so a single read answers the
// question for all 1,438 dishes.
const contentVersion = await fetchContentVersion();
log(
  contentVersion
    ? `  the content version: ${contentVersion.length} chars`
    : "  the content version is UNKNOWN -- every cache entry will MISS",
);

let cache = { dishes: {}, contentVersion: null };
if (existsSync(CACHE) && !NO_CACHE) {
  try {
    cache = JSON.parse(readFileSync(CACHE, "utf-8"));
    cache.dishes ??= {};
  } catch {
    cache = { dishes: {} };
  }
} else if (NO_CACHE) {
  log("  --no-cache: ignoring the snapshot cache; re-fetching everything");
}

// THE CACHE'S OWN VERSION.
//
// The cache file records the content version it was written against.
// When the version moves, every dish is re-fetched -- because the
// version says the CONTENT moved, and the content is what the pages
// render.
//
// When the version is UNKNOWN, the cache is NOT trusted at all: an
// unknown version cannot vouch for a detail. The build then re-fetches
// everything, which is the cost the `--no-cache` flag already pays.
const cacheVersion = cache.contentVersion ?? null;
const versionMatches =
  contentVersion !== null && cacheVersion === contentVersion;
if (!versionMatches) {
  if (contentVersion === null) {
    log(
      "  the content version is unknown, so the cache cannot be trusted; " +
        "re-fetching every dish",
    );
  } else if (cacheVersion === null) {
    log(
      "  the cache was written before the content version existed; " +
        "re-fetching every dish",
    );
  } else {
    log("  the content version moved; re-fetching every dish");
  }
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
  ["categories", "lineages", "places"].map(async (name) => {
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
// Each recipe's own answer too: the recipe page is built from it. Without it
// the build writes a page that says "Recipe not found".
const recipeDetails = Object.fromEntries(
  await pool(recipeRows, CONCURRENCY, async ({ slug }) => [
    slug,
    await get(`/api/recipes/${encodeURIComponent(slug)}`),
  ]),
);
const recipesFeed = {
  recipes: recipeRows,
  total: recipesTotal,
  details: recipeDetails,
};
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

// ── 4. the per-dish details and journeys, with a cache ─────────────────────
//
// THE SHAPE OF THE API'S RESPONSE.
//
// The cache decides whether a dish needs re-fetching by comparing the
// dish's `updatedAt` against the stamp it cached with. That is enough
// for a change to the DISH. It is not enough for a change to the API's
// RESPONSE SHAPE: a new field can appear on every dish without a single
// dish's `updatedAt` moving.
//
// So the shape is part of the stamp. It is computed from ONE dish -- the
// response has the same shape for every dish -- and it is the list of
// keys the API returns, at every level of the payload.
//
// The shape is computed from a PROBE fetch, before the pool, so that
// every dish in this run is compared against the same shape. A probe
// A probe that fails must not silently mean "the API's shape has not
// changed". That was the bug: the probe fell back to the shape recorded
// in the PREVIOUS run's cache, so a broken dish-detail API produced a
// build that SUCCEEDED and served the previous run's dishes.
//
// The proof is in docs/PROPOSAL-warm-cache-staleness.md: with a warm
// cache and a 500 on /api/dishes/:slug, the fetcher exited 0 and the
// snapshot carried the previous run's content.
//
// So a failed probe now STOPS the run. Returning `null` instead would
// also have worked -- it makes every cache entry miss, so everything is
// re-fetched, and the re-fetch throws -- but stopping here is
// clearer: the probe is ONE request, `get()` has already retried it
// three times with a backoff, so a failure that survives that is not a
// blip.
//
// The `?? null` fallback is GONE on purpose. It is the one branch that
// asserts "the shape is unchanged" at the exact moment there is no
// evidence for that.
let probeDetail = null;
async function computeShape() {
  if (!targets.length) return null;
  const probeSlug = targets[0];
  try {
    probeDetail = await get(`/api/dishes/${encodeURIComponent(probeSlug)}`);
    return shapeOf(probeDetail);
  } catch (err) {
    throw new Error(
      `[snapshot] the shape probe for "${probeSlug}" failed: ${err.message}\n` +
        `[snapshot] the API's dish-detail route is broken, so the cache cannot ` +
        `be trusted: the shape is what says whether the API changed, and there ` +
        `is no evidence for it now.\n` +
        `[snapshot] NOT falling back to the cached shape -- that is how a green ` +
        `deploy served the previous run's dishes. Stopping here instead.`,
      { cause: err },
    );
  }
}

/**
 * The shape of an API response: the set of keys at every level.
 *
 * Arrays are described by their ELEMENT's shape, not by their length --
 * a dish with 23 ingredients and a dish with 4 have the same shape, and
 * the count must not invalidate the cache. A key that is present but
 * null is still part of the shape: the field exists in the API, and
 * that is what the build cares about.
 */
function shapeOf(value, depth = 0) {
  if (value === null || typeof value !== "object") {
    return typeof value;
  }
  if (Array.isArray(value)) {
    // The union of the element shapes, so a field that appears on SOME
    // ingredients (and is null on others) is still part of the shape.
    const parts = value.map((v) => shapeOf(v, depth + 1));
    return `array<${[...new Set(parts)].sort().join("|")}>`;
  }
  const keys = Object.keys(value).sort();
  if (depth > 6) return `{${keys.join(",")}}`;
  const inner = keys
    .map((k) => `${k}:${shapeOf(value[k], depth + 1)}`)
    .join(",");
  return `{${inner}}`;
}

log(
  `fetching ${targets.length} dish details + journeys (concurrency ${CONCURRENCY})`,
);
const details = {};

const shape = await computeShape();
log(`  shape: ${shape ? shape.length : 0} chars`);

// `probeOk` is TRUE whenever we get here: computeShape() now throws
// rather than falling back. It is recorded anyway, because it is the
// belt to that braces: if the probe's error handling ever regresses and
// it starts falling back to the cached shape again, a cache written
// with `probeOk: false` will not be trusted.
//
// The point is that the cache must NEVER be able to serve stale data
// after a broken API. The probe throwing is the primary guard; this is
// the one that survives the primary guard being broken.
const probeOk = Boolean(shape);
const nextCache = { dishes: {}, shape, probeOk };

await pool(targets, CONCURRENCY, async (slug) => {
  const cached = cache.dishes[slug];
  // The list row carries the dish's updatedAt. If it is unchanged, the
  // cached detail is still correct.
  //
  // AND THE SHAPE MUST MATCH. A dish's `updatedAt` says nothing about
  // the API's RESPONSE SHAPE. When the API starts sending a field the
  // cache has never seen -- `ingredients[].category`, for instance --
  // every dish's `updatedAt` is unchanged, so the cache would serve
  // every stale detail and the new field would never appear in the
  // built pages.
  //
  // That is not hypothetical: on 2026-11-19 the API gained
  // `ingredients[].category` (the "Prepared components" list needs it),
  // and the build served a snapshot in which all 23 ingredients of a
  // moussaka had `category: null`, so the page printed no prepared
  // components at all. The cache is keyed on the dish's `updatedAt`
  // (2026-10-26, never touched again) and it lives in a PERSISTENT
  // build directory, so the stale entry survived every rebuild.
  //
  // The shape is taken from ONE dish's detail -- the response is the
  // same shape for every dish -- and it is part of the cache's stamp.
  // When the API's shape changes, the stamp changes, and every dish is
  // re-fetched. That is the correct cost: one full fetch when the API
  // changes shape, and no fetch at all when it does not.
  const row = list.find((d) => d.slug === slug);
  const stamp = row?.updatedAt ?? null;
  // The shape of the API's response as it is NOW (computed by the probe
  // above), against the shape the cached detail was stored with. They
  // must be the same, or the cached detail is missing a field the API
  // now sends.
  const cachedShape = cached?.shape ?? null;

  if (
    cached &&
    stamp &&
    cached.stamp === stamp &&
    cached.detail &&
    shape &&
    cachedShape === shape &&
    // THE CONTENT VERSION MUST MATCH TOO.
    //
    // The dish's `updatedAt` cannot see a depth write. The bundle
    // wrote 70 rows into the depth tables and the dish row did not
    // move, so the cache served the dish with an empty journey. The
    // content version IS the stamp that sees it.
    versionMatches &&
    // A cache written when the probe did NOT succeed is not trusted.
    cached.probeOk !== false
  ) {
    details[slug] = cached.detail;
    nextCache.dishes[slug] = cached;
    return;
  }

  // The probe above already fetched the FIRST target's detail. Reuse it
  // rather than asking for it again -- the probe is not free, and a
  // second request for the same dish would be waste.
  //
  // A failed detail fetch stops the run, and it says WHICH DISH.
  //
  // The bare `get()` threw with only the URL -- "HTTP 500 for
  // /api/dishes/d2" -- which is the API's error, not the fetcher's. An
  // operator reading a failed build log had to work out that the
  // fetcher was fetching a dish's DETAIL, and why it stopped.
  //
  // It stopped because a dish with no detail is a PAGE WITH NO CONTENT,
  // and the page cannot tell "this dish has no detail" from "the fetch
  // failed". Serving the previous run's dish instead is how a green
  // deploy shipped the wrong content.
  let detail;
  try {
    detail =
      probeDetail && slug === targets[0]
        ? probeDetail
        : await get(`/api/dishes/${encodeURIComponent(slug)}`);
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
  let journey = null;
  try {
    journey = await get(`/api/dishes/${encodeURIComponent(slug)}/journey`);
  } catch {
    journey = null;
  }
  // The mock reads the journey from `detail.journey`; the live API serves
  // it at its own URL. Store it where the mock expects it.
  const merged = journey ? { ...detail, journey } : detail;
  details[slug] = merged;
  nextCache.dishes[slug] = { stamp, shape, probeOk, detail: merged };
});

// The cache file carries the content version it was written against,
// so the NEXT build can tell whether the content moved since.
nextCache.contentVersion = contentVersion;

log(`  ${Object.keys(details).length} details`);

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

// ── the ingredients ────────────────────────────────────────────────────────
//
// Each published ingredient with its researched page and its drawing. NOT
// optional: the mock would otherwise serve an ingredient without them, and
// the site would say "not researched yet" about a page that exists.
const ingredientList = [];
for (;;) {
  const { ingredients } = await get(
    `/api/ingredients?limit=200&offset=${ingredientList.length}`,
  );
  ingredientList.push(...ingredients);
  if (ingredients.length < 200) break;
}
const ingredientDetails = Object.fromEntries(
  await pool(ingredientList, CONCURRENCY, async ({ slug }) => [
    slug,
    await get(`/api/ingredients/${slug}`),
  ]),
);
log(`  ${ingredientList.length} published ingredients captured`);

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
  ingredients: { ingredients: ingredientList, details: ingredientDetails },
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
log(`wrote ${CACHE} (${Object.keys(nextCache.dishes).length} cached dishes)`);
log("done");
