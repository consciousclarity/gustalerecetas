#!/usr/bin/env node
/**
 * Post-build filter for Astro static output.
 *
 * The Astro build emits every page in src/pages/. There is ONE site,
 * served from gustale.com, and it has two VARIANTS that share most
 * pages but differ on a few:
 *
 *   - the recipes VARIANT (encyclopedia): keeps /dishes, /ingredients,
 *     /dishes/new, /dishes/<slug>/edit. Drops /map.
 *   - the geo VARIANT (geo/map): keeps /map, /dishes list. Drops
 *     /ingredients, /dishes/new, /dishes/<slug>/edit.
 *
 * Pages kept in BOTH variants:
 *   - /, /about, /login, /register, /account
 *   - /dashboard          (contributor dashboard — contributor auth is
 *                         domain-agnostic: the same roles exist in
 *                         both variants, so the shell ships in both)
 *   - /dishes/<slug> (single dish view)
 *   - /404
 *
 * PUBLIC_DOMAIN env var picks which subset to keep. Defaults to
 * "recipes" (the encyclopedia variant) when unset, since that's the
 * more conservative choice.
 *
 * Run after `astro build`:
 *   PUBLIC_DOMAIN=recipes node scripts/post-build.mjs
 *   PUBLIC_DOMAIN=geo     node scripts/post-build.mjs
 *
 * Defensive behaviour:
 *   - If the dist looks incomplete (e.g. astro build was incremental and
 *     produced only a subset of pages), the script REFUSES to delete
 *     anything and exits non-zero, so the CI fails loudly instead of
 *     shipping a partial dist that breaks the live site.
 *   - The "completeness" check is: dist/dishes/ must contain ≥20 entries
 *     (we currently have 60 seeded dishes). 20 is a conservative floor
 *     that catches catastrophic partial builds (we saw 1 dish survive
 *     a flaky run) without false-positives on future schema changes.
 *   - Empty parent directories left behind after pruning are also
 *     removed, so requests to e.g. /dishes/new/ in the geo variant get
 *     a clean 404 from nginx rather than a 403 from autoindex.
 *   - The PREVIEW FIXTURES are stripped, always, unless the build
 *     explicitly asks to keep them. See below.
 *
 * THE PREVIEW FIXTURES
 * --------------------
 * `src/pages/preview/` holds DEMO pages -- a labelled fixture that
 * proves the anatomy explorer works on a second drawing -- and
 * `public/preview/` holds their images.
 *
 * They are development aids and they MUST NOT reach production. A
 * demo page on the live site is a page about a dish that is not in the
 * encyclopedia, published under the site's own origin, carrying
 * content that was never verified.
 *
 * So they are stripped here, in the same place the rest of the build's
 * output is decided -- rather than by a `prerender = false` in the
 * page, which would only remove the PAGE and leave its IMAGES in
 * dist/ as orphan files, and rather than by not having them in the
 * repository at all, because then they could not be run locally.
 *
 * GUSTALE_KEEP_PREVIEW=1 keeps them, for the local build that wants
 * to look at them.
 */
import {
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
// The repo root, so the sitemap generator can be run from the build.
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
// The domain defaults to GEO, not to the retired "recipes" variant.
// The same silent-fallback trap as resolveGustaleDomain(): a build
// with PUBLIC_DOMAIN unset would filter the dist for a site that is
// being retired and is not even deployed.
const DOMAIN = process.env.PUBLIC_DOMAIN ?? "geo";

// Floor: we have 31 seeded dishes. Anything <20 is almost certainly
// a partial build (stale cache, flaky incremental, etc.). Bump this
// if seed-data.ts grows.
const MIN_EXPECTED_DISHES = 20;

// A SCOPED build has its own floor.
//
// The floor of 20 exists to catch a PARTIAL build: a build that
// produced only a few dish pages because it was interrupted, or
// because the API only answered once, must never be pruned and
// shipped. That is a real and valuable guard.
//
// But a SCOPED build -- the staging environment -- is partial ON
// PURPOSE. It covers PUBLIC_BUILD_DISH_LIMIT dishes, and if that
// limit is below the floor, the floor would refuse a perfectly good
// build.
//
// So when a scope is set, the floor becomes the scope's own limit
// (minus a small tolerance for the non-dish directories that live
// under dist/dishes/ alongside the dishes). Without this, the
// staging build fails at the post-build step with a message about a
// "partial or stale build" when nothing is wrong.
//
// The production build is unaffected: no scope, so the floor stays 20.
const SCOPED_DISH_LIMIT = (() => {
  const raw = process.env.PUBLIC_BUILD_DISH_LIMIT;
  if (!raw || !raw.trim()) return null;
  const n = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
})();

// The floor for a scoped build.
//
// It CANNOT be the limit. The limit is a CEILING on what the build
// covers -- the staging database holds 7 dishes while the limit is
// 50 -- so a floor derived from the limit refuses a perfectly good
// build.
//
// The floor must be a FLOOR: the smallest number of dish directories
// that still means "the build worked". The guard's real job is
// catching an INTERRUPTED build -- one that produced a handful of
// pages out of thousands.
//
// So for a scoped build the floor is derived from what the build was
// SUPPOSED to produce: the smaller of the scope limit and the number
// of published dishes the API reports. The second one is what makes
// it correct -- the staging database has 7 dishes, so the build can
// produce 7 pages and it did, and a floor of 48 called that a
// partial build.
//
// The API count is read from PUBLIC_API_BASE, which the build already
// used. When there is no reachable API -- a mock build, or a build
// with no API configured -- the limit is used and the floor is a
// quarter of it, which is still a floor rather than a ceiling.
//
// The production floor is unchanged: without a scope, it is 20.
/**
 * How many published dishes the API reports.
 *
 * This is what a build can legitimately produce: it fetches exactly
 * the published dishes. The staging database holds 7, so a staging
 * build produces 7 dish pages, and a floor derived from the SCOPE
 * LIMIT (50) would call that a partial build.
 *
 * Returns null when there is no reachable API -- a mock build, or a
 * build with no API configured. The caller then falls back to a
 * fraction of the limit.
 */
async function apiDishCount() {
  const apiBase = process.env.PUBLIC_API_BASE;
  if (!apiBase || !apiBase.startsWith("http")) return null;
  try {
    const res = await fetch(`${apiBase}/api/dishes?limit=1`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const total = Number(json?.total);
    return Number.isFinite(total) && total > 0 ? total : null;
  } catch {
    return null;
  }
}

/**
 * How many DISTINCT page slugs the API says a section should have.
 *
 * THE COUNT IS OF DISTINCT SLUGS, NOT OF LIST ENTRIES.
 *
 * The pages are built by Astro from a `getStaticPaths` that maps a list
 * to one path per entry. Astro emits ONE page per DISTINCT slug: two
 * entries with the same slug produce one page, not two.
 *
 * That is not hypothetical. The live places list holds 180 entries and
 * bakes 178 pages, because `china` and `luxembourg` each appear
 * TWICE (once with an ISO code, once without). A floor that compared
 * the page count to the list LENGTH would fire on that perfectly good
 * build, and it would fire on EVERY build, because those two
 * duplicates are in the data.
 *
 * So the count is of distinct slugs, with the same filter the page's
 * own `getStaticPaths` applies. A place with no slug or no name does
 * not get a page, so it does not count.
 *
 * Each section names the field that holds its slug and the list field
 * that holds its entries, because the API shapes differ:
 * `/api/places` -> { places: [...] }, `/api/sources` -> { sources: [...] },
 * `/api/recipes` -> { recipes: [...] }.
 */
const SECTION_FLOORS = [
  {
    // The SOURCE pages. `sources/[id].astro`'s getStaticPaths.
    section: "sources",
    path: "/api/sources",
    listKey: "sources",
    slugKey: "id",
    // A source with no TITLE gets no page -- that is the page's own
    // filter: `.filter((s) => s.id && s.title)`.
    nameKey: "title",
    feeds: "the source index and every /sources/<id> page",
  },
  {
    // The PLACE pages. `places/[slug].astro`'s getStaticPaths.
    section: "places",
    path: "/api/places",
    listKey: "places",
    slugKey: "slug",
    // A place with no NAME gets no page: `.filter((p) => p.slug && p.name)`.
    nameKey: "name",
    feeds: "the place directory and every /places/<slug> page",
  },
  {
    // The RECIPE pages. `recipes/[slug].astro`'s getStaticPaths.
    section: "recipes",
    path: "/api/recipes",
    listKey: "recipes",
    slugKey: "slug",
    // The recipe feed already carries only published recipes, and each
    // has a slug; a recipe with no SLUG is not addressable, so there is
    // no name filter here.
    nameKey: null,
    feeds: "the recipe hub and every /recipes/<slug> page",
  },
];

/**
 * How many distinct page slugs the API says a section should have.
 *
 * Returns null when the count is UNKNOWN -- the API is unreachable, the
 * route answers something unexpected, or the list is empty. The caller
 * skips the floor in that case: an unknown count is not a zero count,
 * and a section with no pages is a legitimate state.
 */
async function apiSectionCount(spec) {
  const apiBase = process.env.PUBLIC_API_BASE;
  if (!apiBase || !apiBase.startsWith("http")) return null;
  try {
    const res = await fetch(`${apiBase}${spec.path}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const list = json?.[spec.listKey];
    if (!Array.isArray(list)) return null;
    const slugs = new Set();
    for (const entry of list) {
      const slug = entry?.[spec.slugKey];
      if (!slug) continue;
      // The page's own filter: a row with no slug, or with no name,
      // does not get a page.
      if (spec.nameKey && !entry?.[spec.nameKey]) continue;
      slugs.add(slug);
    }
    return slugs.size > 0 ? slugs.size : null;
  } catch {
    return null;
  }
}

const SCOPED_FLOOR =
  SCOPED_DISH_LIMIT !== null
    ? Math.max(1, Math.floor(SCOPED_DISH_LIMIT / 4))
    : MIN_EXPECTED_DISHES;

// `astro build`, only moussaka-greek ships in the dist. Setting
// ALLOW_PARTIAL=1 lets you run the post-build anyway for manual
// experimentation. CI MUST NOT set this.
const ALLOW_PARTIAL = process.env.ALLOW_PARTIAL === "1";

// ONE SITE.
//
// There is no per-domain route list any more. The filter used to be:
//
//     const GEO_ONLY = ["map/"];
//     const RECIPES_ONLY = [];
//     const drop = isGeoLike ? RECIPES_ONLY : GEO_ONLY;
//
// and then a geo-only block that removed /ingredients, /dishes/new
// and every /dishes/<slug>/edit from the dist.
//
// All of that is gone, and that is the point of the cutover. The
// filter existed because ONE BUILD SERVED TWO SITES, and a site that
// links to /ingredients must have /ingredients: the geo build
// stripped it and sent the reader to another host. Now gustale.com
// serves everything, so nothing is stripped and every link is local.
//
// What SURVIVES is the completeness floor and the sitemap generation,
// and both are load-bearing:
//
//   * the floor refuses to prune a partial build -- but there is
//     nothing left to prune, so it now only guards the sitemap step's
//     input;
//   * the sitemap generation is a HARD FAILURE. A build that cannot
//     produce the sitemaps does not produce an image.
//
// `DOMAIN` still selects the VARIANT of the one site (the /map page,
// the home hero). It no longer selects a different site with
// different pages.

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function listDirs(parent) {
  if (!(await exists(parent))) return [];
  const entries = await readdir(parent, { withFileTypes: true });
  return entries.filter((e) => e.isDirectory()).map((e) => e.name);
}

async function rmIfExists(path) {
  if (await exists(path)) {
    await rm(path, { recursive: true, force: true });
    return true;
  }
  return false;
}

/**
 * Remove an empty directory tree. Walks upward from `dir`, removing
 * any directory that has no entries left after `dir` itself is gone.
 * Stops at `stop` (exclusive).
 */
async function pruneEmptyParents(dir, stop) {
  let current = dir;
  while (current && current !== stop && current !== "/" && current !== ".") {
    if (!(await exists(current))) {
      current = join(current, "..");
      continue;
    }
    const entries = await readdir(current);
    if (entries.length > 0) break;
    await rm(current, { recursive: true, force: true });
    current = join(current, "..");
  }
}

// ─── Completeness check ────────────────────────────────────────────────────
// Refuse to prune anything if the dist looks partial. We compare the
// count of <slug> directories under dist/dishes/ against the floor.
// If the build is partial, the floor catches it BEFORE we delete the
// few surviving pages and end up with a near-empty dist.
// ─── Strip the preview fixtures ───────────────────────────────────────────
//
// The demo pages under dist/preview/ and their images. See the header.
//
// THIS RUNS FIRST, before the completeness floor, and that is the
// point.
//
// The floor below REFUSES to prune a partial dist and exits non-zero.
// If the fixtures were stripped after it, a failed build would exit
// with the fixtures still in dist/ -- and a failed build's dist is
// exactly the dist that some deployment step might pick up.
//
// The fixtures are not the site's content. Their presence or absence
// says nothing about whether the build is complete, so they are not
// the floor's business and they must not be behind it.
//
// The removal is a REMOVAL, not a skip: Astro has already written
// them, and there is no per-directory exclusion that would leave the
// IMAGES behind as orphans.
const keepPreview = process.env.GUSTALE_KEEP_PREVIEW === "1";
const previewDir = join(DIST, "preview");

if (keepPreview) {
  console.log(
    "[post-build] GUSTALE_KEEP_PREVIEW=1 -- keeping the preview fixtures",
  );
} else {
  let previewRemoved = false;
  // rm() with force:true does NOT throw for a directory that is not
  // there, so the removal is guarded by asking whether there was
  // anything to remove FIRST. Otherwise the flag is always true and
  // the log line lies.
  try {
    await stat(previewDir);
    await rm(previewDir, { recursive: true, force: true });
    previewRemoved = true;
  } catch {
    // Not there. The normal case for a build without the fixtures.
  }

  // A STRAY fixture, anywhere in the dist tree.
  //
  // Astro copies `public/` into the dist root, so a file under
  // `public/preview/` lands in `dist/preview/` and is removed with the
  // directory above. But a build can also copy a fixture somewhere
  // ELSE -- a public/ subdirectory mounted at a path, a plugin that
  // writes into dist/, a stray left by an earlier build -- and then the
  // fixture ships to production.
  //
  // The stray set is found by SCANNING for a directory named
  // `preview`, not by listing file names. A hardcoded list is a list
  // that goes stale: every fixture added later is a fixture that could
  // be published because nobody remembered to add its name. And the
  // old list was DEAD CODE in the common case anyway -- it named a
  // path under `dist/preview/`, which the removal above had already
  // taken.
  //
  // The scan is shallow (the dist tree is wide, not deep) and skips
  // the directories the build itself owns, so it cannot walk into a
  // 16,000-page dist.
  const scanRoots = [DIST];
  for (const sub of ["media", "assets", "_astro"]) {
    scanRoots.push(join(DIST, sub));
  }
  for (const root of scanRoots) {
    let entries;
    try {
      entries = await readdir(root, { withFileTypes: true });
    } catch {
      // Not there. Fine.
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name !== "preview") continue;
      const stray = join(root, entry.name);
      try {
        await stat(stray);
        await rm(stray, { recursive: true, force: true });
        previewRemoved = true;
        console.log(`[post-build] removed a stray preview fixture: ${stray}`);
      } catch {
        // Not there. Fine.
      }
    }
  }

  console.log(
    previewRemoved
      ? "[post-build] stripped the preview fixtures from dist/"
      : "[post-build] no preview fixtures in dist/ to strip",
  );
}

const dishDirs = await listDirs(join(DIST, "dishes"));

// The effective floor.
//
// For a scoped build it is the smaller of the scope limit and what
// the API reports -- because the build fetches exactly the published
// dishes, so THAT is the most the dist can legitimately contain. A
// staging build of 7 dishes against a limit of 50 is working
// correctly, not partially.
//
// Without a scope the floor is the production floor of 20, unchanged.
let effectiveFloor = MIN_EXPECTED_DISHES;
if (SCOPED_DISH_LIMIT !== null) {
  const apiTotal = await apiDishCount();
  if (apiTotal !== null) {
    // The tolerance: dist/dishes/ also holds the filter-kind parents
    // (category/, region/, technique/) and the reserved route
    // directories, which are not dishes.
    effectiveFloor = Math.max(1, Math.min(SCOPED_DISH_LIMIT, apiTotal));
    console.log(
      `[post-build] a scoped build: the API reports ${apiTotal} published dishes, ` +
        `the scope limit is ${SCOPED_DISH_LIMIT}, so the completeness floor is ${effectiveFloor}`,
    );
  } else {
    effectiveFloor = SCOPED_FLOOR;
    console.log(
      `[post-build] a scoped build (PUBLIC_BUILD_DISH_LIMIT=${SCOPED_DISH_LIMIT}): ` +
        `no API count available, so the completeness floor is ${effectiveFloor}`,
    );
  }
}

if (dishDirs.length < effectiveFloor) {
  if (ALLOW_PARTIAL) {
    console.warn(
      `[post-build] WARNING: dist/dishes/ has only ${dishDirs.length} ` +
        `directories (expected ≥${effectiveFloor}). ALLOW_PARTIAL=1 ` +
        `is set, so proceeding with pruning anyway. Do not deploy this dist.`,
    );
  } else {
    console.error(
      `[post-build] REFUSING to prune — dist/dishes/ has ${dishDirs.length} ` +
        `directories (expected ≥${effectiveFloor}). This looks like a ` +
        `partial or stale build. Re-run a clean astro build (e.g. ` +
        `"rm -rf dist .astro && astro build") before post-processing, ` +
        `or set ALLOW_PARTIAL=1 if you really mean to ship a partial dist.`,
    );
    process.exit(1);
  }
} else {
  console.log(
    `[post-build] dist looks complete: ${dishDirs.length} dishes found. ` +
      `Proceeding with ${DOMAIN} domain filter.`,
  );
}

// ─── The SECTION floors ───────────────────────────────────────────────────
//
// The dish floor above catches a PARTIAL build. These catch a build
// where the DISHES are complete and a whole SECTION is missing.
//
// The hole they close is real. `sources/[id].astro`'s getStaticPaths
// used to return `[]` when GET /api/sources failed, so the build baked
// ZERO source pages (240 on the live site) and reported success. The
// dish floor passed -- the dishes WERE complete -- and the site
// shipped with every /sources/<id> URL 404'ing.
//
// The same class of failure is possible for the places and the recipes,
// whose INDEX pages soft-fail by design (the owner asked for those
// banners to stay): a failed GET /api/places leaves the place
// directory empty, and a failed GET /api/recipes leaves the recipe hub
// empty. The index pages keep their banners; the FLOOR is what stops
// the site shipping with a whole section hollowed out.
//
// WHY THE FLOOR IS DERIVED, NOT TYPED
//
// The number of pages in a section changes with the content, so a
// hardcoded floor goes stale: too low and it catches nothing, too high
// and it refuses a perfectly good build. The count comes from the API
// the build itself used, which is what the dist can legitimately
// contain.
//
// A SECTION WITH NO PAGES IS LEGITIMATE. A site with no published
// claims has no sources, and the dist then has no source pages, and
// that is correct -- the live catalogue has zero recipes today. So
// when the API reports nothing for a section -- or cannot be reached
// -- the floor is SKIPPED rather than failed. It fires only when the
// API says there ARE pages and the dist has fewer, which is a
// contradiction and never a legitimate state.
//
// THE COUNT IS OF DISTINCT SLUGS
//
// See apiSectionCount(): Astro emits one page per distinct slug, and
// the live places list holds two duplicate slugs, so a count of list
// entries would fire on every healthy build.
for (const spec of SECTION_FLOORS) {
  const dirs = await listDirs(join(DIST, spec.section));
  // The section's own index page is not a slug.
  const pages = dirs.filter((d) => d !== "index.html").length;
  const expected = await apiSectionCount(spec);

  if (expected === null) {
    console.log(
      `[post-build] no API count for ${spec.section}, so its floor is skipped ` +
        `(${pages} page(s) in the dist).`,
    );
    continue;
  }

  if (pages < expected) {
    const msg =
      `[post-build] REFUSING to ship — the API reports ${expected} ` +
      `${spec.section} page(s) but dist/${spec.section}/ has only ${pages}. ` +
      `Those pages were not built: GET ${spec.path} failed, and they are ` +
      `built from it. This is a broken build, not an empty section.`;
    if (ALLOW_PARTIAL) {
      console.warn(
        `[post-build] WARNING: ${msg} ALLOW_PARTIAL=1 is set, so proceeding ` +
          `anyway. Do not deploy this dist.`,
      );
    } else {
      console.error(msg);
      process.exit(1);
    }
  } else {
    console.log(
      `[post-build] the ${spec.section} look complete: ${pages} page(s), ` +
        `the API reports ${expected}.`,
    );
  }
}

// ─── Nothing is stripped any more ──────────────────────────────────────────
let removed = 0;

// The geo build used to remove, from its own dist:
//
//   /dishes/new/                — the authoring form
//   /dishes/<slug>/edit/        — the editing surface
//   /ingredients/               — the ingredient pages
//
// and then FLATTEN /dishes/<slug>/index.html to /dishes/<slug>.html,
// so that nginx's two `location ~ ^/dishes/([^/.]+)` rewrite blocks
// could serve the dish page from a flat file.
//
// All of it is gone.
//
// WHY THE STRIPPING IS GONE
// -------------------------
// The stripping existed because ONE BUILD SERVED TWO SITES. The geo
// build could not serve /ingredients, because the recipes host
// served it — so the geo build removed it and the link to it crossed
// to another host. A build that removes content from the site it is
// serving is a build that has to be replaced by a second build, and
// the second build is a second thing to deploy, to keep in sync, and
// to redirect.
//
// Now gustale.com serves everything, so the build keeps everything.
//
// WHY THE FLATTENING IS GONE
// --------------------------
// The flattening was the geo build's compensation for the stripping:
// with /dishes/<slug>/edit/ removed from every dish directory, the
// directory could be collapsed to a flat file. With nothing stripped,
// the nested `dist/dishes/<slug>/index.html` layout is what Astro
// emits, and it is what nginx's `try_files $uri $uri/index.html`
// already serves.
//
// The nginx rewrite blocks in `apps/web/nginx.conf` go with it. They
// exist only for the flat layout; leaving them would make nginx look
// for a flat file that is not there, and fall through to the nested
// one — which works, but only by accident, and it costs a regex match
// on every dish request.
//
// The dishes are still counted, because the completeness floor reads
// them.

const dishDirsKept = dishDirs.length;
if (dishDirsKept > 0) {
  console.log(
    `[post-build] kept ${dishDirsKept} dish pages, with their nested index.html`,
  );
}

// ─── Final cleanup: prune empty parent dirs at dist root ──────────────────
// Catches anything left over (e.g. dist/dishes/ if every slug had its
// edit/ removed and the list page was also dropped — though we always
// keep the list on recipes, this is just defensive).
const rootEntries = await readdir(DIST, { withFileTypes: true });
for (const e of rootEntries) {
  if (!e.isDirectory()) continue;
  const sub = join(DIST, e.name);
  const remaining = await readdir(sub);
  if (remaining.length === 0) {
    await rm(sub, { recursive: true, force: true });
    console.log(`[post-build] pruned empty dir ${e.name}/`);
    removed++;
  }
}

// ─── ADR-003: the per-locale sitemaps ─────────────────────────────────
//
// The ADR: "Sitemap — Per-locale sitemap, referenced from sitemap.xml
// by index."
//
// The sitemaps are generated from the BUILD OUTPUT rather than from
// the database, so they list exactly the pages that exist. A sitemap
// with a 404 in it is worse than no sitemap.
//
// The generator is a Python script at the repo root; it is run from
// here so it runs for every domain variant.
// A MISSING SITEMAP MUST FAIL THE BUILD.
//
// This used to be a catch-and-log. That was a false green: the build
// exited 0, CI went green, the image was built and pushed to ghcr, the
// containers were swapped -- and the site was left with NO sitemap at
// all. The only trace was a line in the build log that nobody reads.
//
// The reasoning behind the old behaviour ("the site still works without
// it") is wrong in the one way that matters: a site with no sitemap
// works, and then silently stops being indexed. Nothing alerts. The
// degradation is invisible until the traffic is gone.
//
// So: the sitemap generation is now a HARD FAILURE. If the generator
// cannot produce the sitemaps, the build does not produce an image.
//
// There is one escape hatch, and it is deliberately hard to hit by
// accident: ALLOW_NO_SITEMAP=1. It exists for the case where someone
// is building the site locally and genuinely does not want to run the
// generator. It prints a loud warning, it is NOT set in CI, and the
// deploy's own sitemap check would catch a missing sitemap anyway.
console.log("[post-build] generating the per-locale sitemaps");
{
  const { execFileSync } = await import("node:child_process");
  try {
    execFileSync(
      "node",
      ["scripts/generate_sitemaps.mjs", "--dist", DIST, "--domain", DOMAIN],
      { cwd: repoRoot, stdio: "inherit" },
    );
  } catch (err) {
    const allowNoSitemap = process.env.ALLOW_NO_SITEMAP === "1";
    if (allowNoSitemap) {
      console.error(
        "[post-build] WARNING: sitemap generation FAILED, but " +
          "ALLOW_NO_SITEMAP=1 is set. The build will ship WITHOUT a " +
          "sitemap. Do not deploy this image.",
        err.message,
      );
    } else {
      console.error(
        "[post-build] sitemap generation FAILED — refusing to build an " +
          "image with no sitemap. Set ALLOW_NO_SITEMAP=1 only for local " +
          "experiments; CI must never set it.",
        err.message,
      );
      process.exit(1);
    }
  }
}

console.log(`[post-build] domain=${DOMAIN}, removed ${removed} paths`);
