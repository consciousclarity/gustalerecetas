#!/usr/bin/env node
/**
 * Check the DATA endpoints the `live` build depends on, BEFORE the build.
 *
 * WHY THIS EXISTS
 * ---------------
 * The `live` data source points the Astro build straight at a running
 * API, and the build makes ~32,000 per-page requests. It is the path
 * used for a one-off emergency build.
 *
 * Its only gate was `wait-for-api.mjs`, which polls ONLY `GET /health`.
 * That is a LIVENESS check: the API process is up and answering. It
 * says nothing about whether the DATA endpoints work.
 *
 * And a broken data endpoint does not necessarily fail the build. Each
 * page handles its own fetch failure, and several of them SOFT-FAIL --
 * they render a degraded page and the build reports success:
 *
 *   sources/[id].astro   getStaticPaths returns [] on a failed list
 *                        fetch, so the build bakes ZERO source pages
 *                        (240 on the live site) and says nothing.
 *   sources/index.astro  renders "source data was unavailable".
 *   places/index.astro   renders "the place directory could not be
 *                        loaded".
 *   recipes/index.astro  renders "the recipe list could not be loaded".
 *   index.astro          hides the affected home-page section.
 *
 * So a `live` build against a half-broken API produces a site with
 * whole sections MISSING, and a green build. The site is then deployed
 * and the missing sections are what a reader sees.
 *
 * The snapshot path does not have this hole: PR #333 made the snapshot
 * fetcher FAIL CLOSED -- a broken endpoint aborts the fetch, and the
 * build never starts. This script is the `live` path's equivalent.
 *
 * WHAT IT CHECKS
 * --------------
 * One request per endpoint the build depends on, with `limit=1` where
 * the route honours it, so the whole check is about a dozen requests
 * against a build that makes 32,000. A 1,400-dish list is not fetched
 * to prove the endpoint answers; `limit=1` proves it.
 *
 * For each endpoint:
 *
 *   - the response must be 2xx;
 *   - the body must be JSON;
 *   - the body must carry the KEY the page reads.
 *
 * And the DISH LIST must be non-empty, because every other enumeration
 * hangs off it. An empty dish list is a broken build: `getStaticPaths`
 * would bake one placeholder dish page and the site would ship with
 * a single dish.
 *
 * AN EMPTY LIST ELSEWHERE IS A WARNING, NOT A FAILURE. A site with no
 * sources, or no recipes, is a legitimate state -- the live catalogue
 * has zero recipes today. Failing on it would make the guard refuse a
 * build that is perfectly correct.
 *
 * HOW IT FAILS
 * ------------
 * Exit 1, naming the endpoint, the pages it feeds, and what the
 * alternative would have been -- the house style of
 * `fetch-live-snapshot.mjs` and `lib/buildFailure.ts`.
 *
 * Every failing endpoint is reported, not just the first: one broken
 * API usually breaks several, and an operator fixing it wants the
 * whole list.
 *
 * USAGE
 * -----
 *   node apps/web/scripts/check-live-data-sources.mjs <api-base-url>
 *   node apps/web/scripts/check-live-data-sources.mjs <api-base-url> \
 *     --allow-empty=sources,recipes
 *
 * The `--allow-empty` flag is the EMERGENCY OVERRIDE: it downgrades the
 * listed endpoints' empty-list warning to a silent pass, and prints
 * what it skipped. It does NOT relax the status, JSON or key checks --
 * a broken endpoint is still a failure. An operator who knowingly
 * accepts a degraded build does it on the record.
 *
 * The script NEVER falls back to the mock or the snapshot. A guard that
 * quietly substitutes different data is not a guard.
 */

const args = process.argv.slice(2);
const apiBase = (args.find((a) => !a.startsWith("--")) ?? "").replace(
  /\/+$/,
  "",
);
const allowEmpty = new Set(
  (args.find((a) => a.startsWith("--allow-empty=")) ?? "")
    .slice("--allow-empty=".length)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);

if (!apiBase) {
  console.error(
    "usage: node check-live-data-sources.mjs <api-base-url> [--allow-empty=a,b]",
  );
  process.exit(2);
}

/**
 * The endpoints the build depends on.
 *
 * `key` is the top-level field the page reads. It is checked because a
 * 200 with the wrong shape is a broken endpoint: the page's fetch
 * helper would get `undefined` and bake an empty page.
 *
 * `mustBeNonEmpty` is true only for the dish list. Every other
 * enumeration hangs off it, and an empty dish list is a build that
 * ships one placeholder page.
 *
 * `warnIfEmpty` is for the endpoints whose emptiness is legitimate --
 * no sources and no recipes are both real states.
 */
const ENDPOINTS = [
  {
    path: "/api/dishes?status=published&limit=1",
    key: "dishes",
    mustBeNonEmpty: true,
    feeds: "every /dishes/<slug> page and the dish lists",
  },
  {
    path: "/api/categories",
    key: "categories",
    feeds: "the category vocabulary, the family pages and the home page",
  },
  {
    path: "/api/places",
    key: "places",
    feeds: "every /places/<slug> page and the atlas map",
  },
  {
    path: "/api/lineages",
    key: "lineages",
    feeds: "the history pages and the thread map",
  },
  {
    path: "/api/ingredients",
    key: "ingredients",
    feeds: "every /ingredients/<slug> page",
  },
  {
    path: "/api/sources",
    key: "sources",
    warnIfEmpty: true,
    feeds:
      "the source index and every /sources/<id> page (240 on the live site)",
  },
  {
    path: "/api/recipes",
    key: "recipes",
    warnIfEmpty: true,
    feeds: "the recipe hub and every /recipes/<slug> page",
  },
  {
    path: "/api/atlas/counts",
    key: "counts",
    feeds: "the home page's hero KPIs",
  },
  {
    path: "/api/atlas/connections",
    key: "connections",
    feeds: "the atlas map's connection lines",
  },
  {
    path: "/api/dishes/featured?limit=1",
    key: "dishes",
    feeds: "the home page's twelve featured dishes",
  },
  {
    path: "/api/dishes/map?limit=1",
    key: "dishes",
    feeds: "the map's dish points",
  },
];

/** How many times to try an endpoint before calling it broken. */
const ATTEMPTS = 3;
const RETRY_MS = 750;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Fetch one endpoint, with a retry.
 *
 * A transient 500 must not trip the guard: the build itself would
 * survive it, because `api.ts`'s `fetchWithRetry` retries 5xx before
 * the caller sees an error. So the guard retries too, and only calls it
 * broken when the failure survives.
 */
async function probe(path) {
  let lastError = null;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const res = await fetch(`${apiBase}${path}`, {
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
      } else {
        let json;
        try {
          json = await res.json();
        } catch (err) {
          lastError = `the body is not JSON (${err.message})`;
        }
        if (json !== undefined) {
          return { ok: true, json };
        }
      }
    } catch (err) {
      lastError = err.message;
    }
    if (attempt < ATTEMPTS) {
      await sleep(RETRY_MS);
    }
  }
  return { ok: false, error: lastError };
}

const failures = [];
const warnings = [];

for (const endpoint of ENDPOINTS) {
  const result = await probe(endpoint.path);
  if (!result.ok) {
    failures.push({ endpoint, error: result.error });
    continue;
  }

  const value = result.json?.[endpoint.key];
  if (value === undefined) {
    failures.push({
      endpoint,
      error: `the response has no "${endpoint.key}" key -- the page reads that field and would bake an empty page`,
    });
    continue;
  }

  const isEmpty = Array.isArray(value)
    ? value.length === 0
    : typeof value === "object" && value !== null
      ? Object.keys(value).length === 0
      : false;

  if (!isEmpty) continue;

  if (endpoint.mustBeNonEmpty) {
    failures.push({
      endpoint,
      error: `the "${endpoint.key}" list is EMPTY -- every other enumeration hangs off it, and getStaticPaths would bake one placeholder page`,
    });
  } else if (endpoint.warnIfEmpty) {
    if (allowEmpty.has(endpoint.key)) {
      console.log(
        `[live-check] WARNING suppressed by --allow-empty: "${endpoint.key}" is empty (${endpoint.feeds})`,
      );
    } else {
      warnings.push({ endpoint, error: `the "${endpoint.key}" list is empty` });
    }
  }
}

// ── the report ──────────────────────────────────────────────────────────
console.log(`[live-check] checked ${ENDPOINTS.length} endpoints on ${apiBase}`);

if (warnings.length > 0) {
  console.log("");
  console.log("[live-check] WARNINGS -- these lists are empty:");
  for (const w of warnings) {
    console.log(
      `[live-check]   ${w.endpoint.path}: ${w.error} (${w.endpoint.feeds})`,
    );
  }
  console.log(
    "[live-check] an empty list here is a legitimate state, but it does mean those pages bake empty.",
  );
}

if (failures.length > 0) {
  console.error("");
  console.error(
    `[live-check] FAILED: ${failures.length} endpoint(s) the build depends on are broken:`,
  );
  for (const f of failures) {
    console.error(`[live-check]   GET ${f.endpoint.path}: ${f.error}`);
    console.error(
      `[live-check]     it feeds ${f.endpoint.feeds}. Building now would bake those pages empty -- or not at all -- and the build would report success.`,
    );
  }
  console.error(
    "[live-check] Stopping here rather than spending ~30 minutes on a build that cannot ship.",
  );
  console.error(
    "[live-check] If the API is genuinely fine and this is a false alarm, re-run with --allow-empty=<key> to record that you accepted it.",
  );
  process.exit(1);
}

console.log("[live-check] every endpoint the build depends on answered  OK");
process.exit(0);
