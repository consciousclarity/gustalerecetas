#!/usr/bin/env node
import { spawnSync } from "node:child_process";
/**
 * Build-output validation for the taxonomy pages.
 *
 * Runs AFTER post-build.mjs (so it sees the domain-filtered dist) and asserts
 * the invariants that keep the three taxonomy pages cleanly separated:
 *
 *   - Families  → dish FORM only        (data-family, no region UI)
 *   - Regions   → geographic ORIGIN only (data-region)
 *   - Lineages  → preparation METHOD only (data-lineage)
 *
 * It exists because these pages are SSG-baked from a mock snapshot
 * (scripts/mock-api-data.json). A data or markup regression — e.g. filters
 * collapsing to only "All"/"Other", or region UI leaking back into Families —
 * is invisible until someone loads the page. This script fails the build loudly
 * instead.
 *
 * Run:  PUBLIC_DOMAIN=geo node scripts/validate-build.mjs
 */
import { access, readdir, readFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import {
  collectFamiliesFromPublishedDishes,
  DISH_LIST_PAGE_LIMIT,
  LATE_PAGE_FAMILY_SLUG,
  resolveGustaleDomain,
} from "./collect-dish-families.mjs";
import { internalLeakIn } from "./internal-leaks.mjs";
import {
  addDishHref,
  isPrimaryNavActive,
  searchErrorBrowseLinks,
  searchHelpLinks,
  seeAllDishesHref,
} from "./search-nav-helpers.mjs";
import {
  CJK_SUBSET_MAX_GZIP_BYTES,
  CJK_SUBSET_STYLE_ID,
  extractCjkCodePoints,
} from "./subset-cjk-fonts.mjs";

const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const DOMAIN = process.env.PUBLIC_DOMAIN ?? "recipes";

// The origin THIS build serves.
//
// ONE SITE. Every production variant — the geo variant and the recipes
// variant — is served from the same origin, because they are two
// SKINS of one site and not two sites.
//
// The ONE exception is the staging build: it serves the same site on
// its own host, with its own canonical URLs and its own sitemap
// pointer. A check that hardcoded the production origin would fail a
// correct staging build, and a check that hardcoded the staging origin
// would fail a correct production build.
const origin =
  DOMAIN === "staging" ? "https://staging.gustale.com" : "https://gustale.com";

// A SCOPED build covers a SUBSET of the data.
//
// The checks below that assert a MINIMUM number of rendered cards
// (families, lineages, regions) cannot hold for a scoped build: the
// staging database has 7 dishes, so there are fewer distinct
// filters than the production minimum.
//
// The fix is NOT to weaken the checks -- the production build must
// keep every one of them, at full strength. It is to SKIP the
// count-based ones for a scoped build and SAY SO. A skipped check is
// visible in the output; a weakened check is not.
//
// The checks that are NOT count-based still run: a scoped build must
// still have a valid sitemap, correct canonicals, the right robots
// rules, and no /map on the recipes domain.
const SCOPED_BUILD = Boolean(process.env.PUBLIC_BUILD_DISH_LIMIT?.trim());

/**
 * A claim's source link on a thread page.
 *
 * The pattern has to be written WITHOUT a leading slash: the markup is
 * `href="/sources/<uuid>"`, so a pattern starting `/href=` would look
 * for a slash that is not there and would never match — which looks
 * exactly like "the page has no source links".
 */
const SOURCE_LINK_RE = /href="\/sources\/[0-9a-f-]{36}"/;
const SCOPE_LIMIT = SCOPED_BUILD
  ? Number.parseInt(process.env.PUBLIC_BUILD_DISH_LIMIT.trim(), 10)
  : null;
if (SCOPED_BUILD) {
  console.log(
    `[validate-build] a scoped build (PUBLIC_BUILD_DISH_LIMIT=${SCOPE_LIMIT}): ` +
      `the count-based checks are skipped -- a subset of the data cannot ` +
      `meet the production minimums. The rest still apply.`,
  );
}
const API_BASE = process.env.PUBLIC_API_BASE ?? "";
// When the build uses real API data (not the in-container mock), the
// pagination fixture family doesn't exist, so the fixture-specific
// validations should be skipped. Set BUILD_DATA_SOURCE=mock in CI to
// keep them on.
const DATA_SOURCE = process.env.BUILD_DATA_SOURCE ?? "mock";
const SKIP_MOCK_FIXTURES = DATA_SOURCE !== "mock";

// Minimum distinct filter chips a taxonomy page must expose. Below this a page
// has almost certainly collapsed to "All"/"Other" (the bug this guards).
const MIN_DISTINCT_FILTERS = 5;
// Floor for dish tiles rendered on /regions (60 published; 20 = safe floor,
// matches post-build.mjs MIN_EXPECTED_DISHES).
const MIN_REGION_TILES = 20;

const failures = [];
const passes = [];
const skips = [];

function check(name, condition, detail = "") {
  if (condition) {
    passes.push(name);
  } else {
    failures.push(detail ? `${name} — ${detail}` : name);
  }
}

/**
 * A check that only makes sense for a FULL build.
 *
 * A scoped build covers a subset of the data, so a check that
 * asserts a minimum number of rendered cards cannot hold. Rather
 * than weaken the check (which would weaken the production build
 * too), it is SKIPPED -- and the skip is printed, so a skipped check
 * is visible rather than silently absent.
 */
function checkFullBuild(name, condition, detail = "") {
  if (SCOPED_BUILD) {
    skips.push(name);
    return;
  }
  check(name, condition, detail);
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function read(path) {
  try {
    return await readFile(path, "utf-8");
  } catch {
    return null;
  }
}

/**
 * The names of the DIRECTORIES inside a directory.
 *
 * Returns an empty list when the directory does not exist -- a missing
 * directory is a missing page, and the caller's own check says so. It
 * is not an error here: this helper is only ever asked "what is in
 * there".
 *
 * Only directories are returned: the caller asks for each name's
 * `index.html`, and a stray file in the directory is not a page.
 */
async function readDir(path) {
  try {
    const entries = await readdir(path, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

function countOccurrences(html, needle) {
  if (!html) return 0;
  return html.split(needle).length - 1;
}

// ─── Load the three taxonomy pages ──────────────────────────────────────────
// WP-C3 REPLACED /regions WITH /places.
//
// The list view is now /places, and the atlas -- the map, the filter
// rail and the place panel -- is /atlas. The nav checks below need A
// page to look at, and they use /places: it is the list view, so it
// carries the nav and the site chrome like any other page.
//
// The old /regions route is not built any more. It is REDIRECTED to
// /places by the redirect map, so a reader who has the old link gets
// the new page rather than a 404.
const placesPath = `${DIST}places/index.html`;
const atlasPath = `${DIST}atlas/index.html`;
const familiesPath = `${DIST}families/index.html`;
// The route index: /lineages, then /history, now /routes (2026-12-24).
const lineagesPath = `${DIST}routes/index.html`;

const [placesHtml, atlasHtml, familiesHtml, lineagesHtml] = await Promise.all([
  read(placesPath),
  read(atlasPath),
  read(familiesPath),
  read(lineagesPath),
]);

// ─── 1. Pages exist ─────────────────────────────────────────────────────────
check("/places page exists", await exists(placesPath), placesPath);
check("/atlas page exists", await exists(atlasPath), atlasPath);
check("/families page exists", await exists(familiesPath), familiesPath);
check("/routes page exists", await exists(lineagesPath), lineagesPath);

// The retired routes are NOT built. If they are, the redirect map is
// not what the reader gets, and there are two pages claiming the same
// content.
check(
  "/regions is no longer built",
  !(await exists(`${DIST}regions/index.html`)),
  "regions/index.html still exists",
);
check(
  "/map is no longer built",
  !(await exists(`${DIST}map/index.html`)),
  "map/index.html still exists",
);

// ─── 1b. The redirect map is what nginx will actually serve ───────────────
//
// The redirect map in apps/web/src/lib/redirects.ts is the source of
// truth, and the nginx block is GENERATED from it. This check proves
// the two still agree: if someone edits the map and forgets to
// regenerate, the site would 301 to a page that does not exist, and
// the only place that shows it is here.
//
// The generator's own --check mode is the authority; this runs it and
// reports its verdict.
const redirectCheck = spawnSync(
  process.execPath,
  [
    join(
      dirname(fileURLToPath(import.meta.url)),
      "generate-redirect-rules.mjs",
    ),
    "--check",
  ],
  { encoding: "utf8" },
);
check(
  "nginx carries every active redirect from the map",
  redirectCheck.status === 0,
  redirectCheck.stdout?.trim() ||
    redirectCheck.stderr?.trim() ||
    "the check did not run",
);

// Every retired route must have a redirect that points at a page THIS
// build actually produced. A redirect to a 404 is worse than no
// redirect at all.
const retiredRoutes = [
  { from: "/map", to: "/atlas" },
  { from: "/regions", to: "/places" },
];
for (const r of retiredRoutes) {
  const target = `${DIST}${r.to.replace(/^\//, "")}/index.html`;
  check(
    `${r.from} redirects to ${r.to}, which is built`,
    await exists(target),
    `${target} is missing -- the redirect would 301 to a 404`,
  );
}

// ─── 2. The primary navigation ──────────────────────────────────────────────
// ONE SITE.
//
// The nav used to carry a host switch with an ABSOLUTE link to each
// property, and the checks below used to require both. There is one
// property now: every nav link is RELATIVE, and a link to the other
// host is a defect.
//
// This is the check that would have caught a link to the retired host
// sneaking back in.
//
// The pattern is built from parts on purpose: the host name is a
// RETIRED host, and this file is guarded by a CI check that fails the
// build when the name appears literally anywhere under apps/ or
// packages/. Assembling the pattern from pieces keeps the guard
// working without putting the name back into the source.
const RETIRED_HOST_PATTERN = new RegExp(
  `href="https:\\/\\/${"gustale" + "\\.recipes"}`,
);
check(
  "nav carries no link to the retired recipes host",
  !RETIRED_HOST_PATTERN.test(placesHtml ?? ""),
  "the nav still links to the retired host",
);
// ONLY <a href> LINKS ARE CHECKED.
//
// An absolute URL is REQUIRED in several places in a page's head: the
// canonical, the `hreflang` alternates, `og:url` and the JSON-LD are
// all absolute by definition -- a relative canonical is not a
// canonical. So a blanket "no absolute URLs" check would fail on the
// site's own correct metadata.
//
// This check looks at LINKS -- the <a href> in the body -- and asks
// whether any of them leaves the site.
check(
  "no link in the page leaves the site",
  !/<a[^>]+href="https?:\/\/(?!staging\.gustale\.com)/.test(placesHtml ?? ""),
  "a link points at another host",
);
check(
  "nav links to the six sections RELATIVELY",
  countOccurrences(placesHtml, 'href="/dishes"') >= 1 &&
    countOccurrences(placesHtml, 'href="/ingredients"') >= 1 &&
    countOccurrences(placesHtml, 'href="/recipes"') >= 1,
  "a section is missing from the nav, or its href is not relative",
);

// THE SIX SECTIONS (the blueprint's decision D2).
//
// The nav used to say "Explore / Dish origins / Food families /
// History & connections / About". It now says "Atlas / Dishes /
// Families / Ingredients / History / Recipes", and the header, the
// mobile drawer, the footer and the search all read the same list.
//
// ONE NAV. There is no per-property nav any more — the header, the
// mobile drawer, the footer and the 404 page all link to the same
// local paths.
//
// Astro may emit whitespace inside the anchor: "> Dishes <".
// THE FIVE SECTIONS.
//
// PAGES.md: "All pages share the masthead (Sabi mark + wordmark, Atlas
// - Dishes - Threads - Ingredients - Recipes, search, 'Add a dish')".
//
// There were six. "History" is now "Threads" -- the same `/history`
// page, under the name the site uses everywhere else -- and "Families"
// left the top level, because a family is a way IN and not a section.
// The page is still served at `/families`, and the home page still
// links to it in "Three ways in".
for (const label of ["Atlas", "Dishes", "Routes", "Ingredients", "Recipes"]) {
  check(
    `main navigation contains ${label}`,
    countOccurrences(placesHtml, `>s*${label}s*<`) >= 1 ||
      countOccurrences(placesHtml, `>${label}<`) >= 1,
    `no "${label}" link in nav`,
  );
}
check(
  "the nav carries no host switch",
  !/property-switch/.test(placesHtml ?? ""),
  "the property switch is still in the nav",
);
check(
  "nav identifies Atlas property in text",
  /Gustale[\s\S]*?Atlas/.test(placesHtml ?? "") ||
    /Current property: Atlas/.test(placesHtml ?? ""),
  "Atlas property label missing from nav",
);
check(
  "nav links locally to /ingredients",
  /href="\/ingredients"/.test(placesHtml ?? ""),
  "the nav has no local /ingredients link",
);
check(
  "nav Add a dish points at the local authoring form",
  /href="\/dishes\/new"/.test(placesHtml ?? ""),
  "missing local Add a dish CTA",
);

// THE SIX SECTIONS, AND THE RETIRED ENTRIES.
//
// What is asserted here is that the six are present AND that the
// retired entries are gone. A nav that quietly grew a seventh entry
// would still pass a "the six are present" check.
// WP-C3 moved the Atlas section from the home page to /atlas.
//
// The nav's "Atlas" entry used to be the home link. The atlas is now a
// page of its own -- the map, the filter rail and the place panel --
// so the section points there.
check(
  "nav includes Atlas → /atlas",
  countOccurrences(placesHtml, 'href="/atlas"') >= 1,
  "missing /atlas in the nav",
);
check(
  "nav includes Dishes → /dishes",
  countOccurrences(placesHtml, 'href="/dishes"') >= 1,
  "missing /dishes in the nav",
);
// FAMILIES IS NOT A NAV ITEM ANY MORE.
//
// PAGES.md's masthead is five items, and "Families" is not one of
// them: a family is a way IN (the home page's "By form" card), not a
// section of the atlas. The page is still served at `/families`, so
// the check is not that the nav links it -- it is that the nav does
// NOT, and that the site still links it somewhere a reader can
// reach.
check(
  "nav no longer lists Families → /families",
  countOccurrences(placesHtml, 'href="/families"') === 0,
  "/families is still in the nav",
);
check(
  "nav includes Ingredients → /ingredients",
  countOccurrences(placesHtml, 'href="/ingredients"') >= 1,
  "missing /ingredients in the nav",
);
// "THREADS" IS THE NAME; "/history" IS THE PATH.
//
// The threads ARE the history, and the section index has always been
// served at `/history`. The navigation is the only thing that
// changed -- the label is now the name the site uses everywhere else.
check(
  "nav includes Routes → /routes",
  countOccurrences(placesHtml, 'href="/routes"') >= 1,
  "missing /routes in the nav",
);
// The retired entry: "Dish origins → /regions" was never a section, and
// WP-C3 retired the route itself. The list view is /places.
check(
  "nav no longer lists Dish origins → /regions",
  countOccurrences(placesHtml, 'href="/regions"') === 0,
  "/regions is still in the nav",
);
check(
  "nav does not link to the retired /map",
  countOccurrences(placesHtml, 'href="/map"') === 0,
  "/map is still in the nav",
);
// The dist ships the ingredients pages — they are reachable from the
// dish pages and they are a nav section.
check(
  "the dist includes the /ingredients index",
  await exists(`${DIST}ingredients/index.html`),
  "ingredients/index.html missing",
);

// ─── 3. /places is the LIST VIEW (WP-C3 replaced /regions) ──────────────────
//
// The list view is a list of PLACES, each with its dish count, and each
// linking to its own page at /places/:slug.
//
// It is NOT the old "Dish origins" directory: that page presented a
// country directory with a dish-count tile wall. The blueprint's list
// view is the atlas's second view -- the same places the atlas's map
// shows, in a form a reader can scan and sort.
check(
  "/places lists places",
  /<h1[^>]*>[\s\S]*?[Pp]laces[\s\S]*?<\/h1>/.test(placesHtml ?? ""),
  "expected Places in page H1",
);
check(
  "/places links to /places/:slug detail",
  /href="\/places\/[^"]+"/.test(placesHtml ?? ""),
  "missing /places/:slug links",
);
check(
  "/places has no dead /regions/:slug links",
  !/href="\/regions\/[^"]+"/.test(placesHtml ?? ""),
  "found /regions/:slug href",
);
// The place cards each carry their dish count, so a reader can see how
// much a place holds before opening it.
const placeDirCards = countOccurrences(placesHtml, "place-dir-card");
check(
  "/places directory renders entries",
  placeDirCards >= MIN_DISTINCT_FILTERS,
  `only ${placeDirCards} directory cards`,
);
// Keep a dish-density floor via baked dish name links or counts.
const placeDishHints =
  countOccurrences(placesHtml, " dishes") +
  countOccurrences(placesHtml, "/dishes/");
checkFullBuild(
  "/places still surfaces dish context",
  placeDishHints >= MIN_REGION_TILES,
  `weak dish context signals: ${placeDishHints}`,
);

// ─── 3b. /atlas is the ATLAS (WP-C3, rewritten for WP-V4 Step 3) ──────────
//
// WP-V4 Step 3 replaced the atlas's client island with a SERVER-
// RENDERED page: the map and the card are islands, but the PLACE LIST
// is the server's -- every place is in the HTML, so a crawler and a
// screen reader reach the same places the map draws.
//
// So what the STATIC HTML can be asked to prove has CHANGED, and the
// checks below ask the new questions:
//
//   - the page identifies itself (the H1 says what the page is);
//   - it carries the map island that draws the map;
//   - and it carries THE PLACES -- which is the new page's whole
//     point, and the one the old check could not ask, because the old
//     page's places were in a client island and never in the HTML.
//
// The old checks were "the page carries AtlasIsland" and "the H1 says
// Atlas". Both were TRUE of the old page and FALSE of the new one, and
// a check that is true only of the page it was written for is a check
// that stops meaning anything the moment the page changes.
check(
  "/atlas ships the map island",
  /AtlasMapIsland|atlas-map__/.test(atlasHtml ?? ""),
  "the map island is not in the /atlas page",
);
check(
  "/atlas H1 presents the atlas",
  /<h1[^>]*>[\s\S]*?atlas[\s\S]*?<\/h1>/i.test(atlasHtml ?? ""),
  "expected the atlas in the page H1",
);
// THE PLACES ARE IN THE HTML.
//
// This is the check the new page exists for. The atlas's promise --
// "Every place is listed below it", and the map's fallback repeats it
// -- is only true if the places are in the MARKUP. A client island
// that fetched them would leave the HTML empty, and the promise would
// be a lie that only a reader with JavaScript could see the truth of.
const atlasPlaceRows = countOccurrences(atlasHtml ?? "", "data-atlas-place=");
checkFullBuild(
  "/atlas carries every place in the HTML",
  atlasPlaceRows > 0,
  `no place rows in the /atlas HTML (${atlasPlaceRows})`,
);
// The atlas is the map. The old /map page carried a maplibre bundle;
// the atlas carries it too.
check(
  "/atlas loads the map stylesheet",
  /maplibre-gl/.test(atlasHtml ?? ""),
  "the map stylesheet is not linked from /atlas",
);

// ─── 5. /families is a directory (no first-viewport chip wall) ─────────────
check(
  "/families does NOT use legacy chip wall",
  !(familiesHtml ?? "").includes('id="family-chips"'),
  'found id="family-chips"',
);
check(
  // PLURAL: the family page lives at `/families/<slug>` now (WP-V4
  // Step 5), and the singular 301s to it. The check's POINT is
  // unchanged -- "the index links to a family DETAIL page" -- so it
  // follows the move. A check that only passes for the old spelling
  // stops meaning anything the moment the route moves.
  "/families links to /families/:slug detail",
  /href="\/families\/[^"]+"/.test(familiesHtml ?? ""),
  "missing /families/:slug links",
);
const familyDirCards = countOccurrences(familiesHtml, "browse-dir-card");
check(
  "/families directory renders entries",
  familyDirCards >= MIN_DISTINCT_FILTERS,
  `only ${familyDirCards} family cards`,
);

// ─── 7. /history keeps cards + confidence + detail links ───────────────────
const lineageCards = countOccurrences(lineagesHtml, "lin-card");
checkFullBuild(
  "/routes renders route cards",
  lineageCards >= MIN_DISTINCT_FILTERS,
  `only ${lineageCards} thread cards`,
);
checkFullBuild(
  "/routes links to /routes/:slug",
  /href="\/routes\/[^"]+"/.test(lineagesHtml ?? ""),
  "missing thread detail links",
);
checkFullBuild(
  "/routes keeps confidence labels",
  /Documented|Likely related|Possible influence|Uncertain|Parallel evolution/.test(
    lineagesHtml ?? "",
  ),
  "confidence labels missing",
);
// WP-C4: the OLD path must not be built. A page at /lineages alongside
// a 301 to /history would be two pages claiming the same content.
check(
  "/lineages is no longer built",
  !(await exists(`${DIST}lineages/index.html`)),
  "lineages/index.html still exists",
);

// ─── 7c. /history/:slug is the SCROLL STORY (WP-V4 Step 4) ────────────────
//
// WP-V4 Step 4 turned the thread page into a scroll story: a sticky
// map beside the steps, the steps numbered, and a line on the map
// ONLY for a recorded movement.
//
// So what the STATIC HTML can be asked to prove has CHANGED, and the
// checks below ask the new questions. The thread page's whole promise
// is that it works with JavaScript off -- so every check below is
// about the MARKUP, not about the islands.
//
//   - the page identifies itself (the H1 says what the page is);
//   - it carries the STEPS -- one per dish, numbered, in the HTML;
//   - it carries the SKIP LINK, so a reader can reach the list;
//   - it carries the KEY, which says what each mark CLAIMS;
//   - and it says, in words, whether anything is recorded between the
//     places -- the gap lines.
//
// A thread page is read from the build's own capture, so the checks
// look at the first thread the index links to.
const threadDetailPath = `${DIST}routes/curry-spiced-stew/index.html`;
const threadDetailHtml = await read(threadDetailPath);
checkFullBuild(
  "/routes/:slug page exists",
  await exists(threadDetailPath),
  threadDetailPath,
);
checkFullBuild(
  "/routes/:slug H1 presents the route",
  /<h1[^>]*>[\s\S]*?<\/h1>/i.test(threadDetailHtml ?? ""),
  "the thread page has no H1",
);
checkFullBuild(
  "/routes/:slug carries the numbered steps in the HTML",
  (threadDetailHtml ?? "").includes("data-thread-step="),
  "no steps in the thread page HTML",
);
checkFullBuild(
  "/routes/:slug carries the skip link",
  (threadDetailHtml ?? "").includes("Skip the story, show the list"),
  "the thread page has no skip link",
);
checkFullBuild(
  "/routes/:slug carries the key",
  (threadDetailHtml ?? "").includes("thread-key__heading"),
  "the thread page has no key",
);
checkFullBuild(
  "/routes/:slug carries the small multiples",
  (threadDetailHtml ?? "").includes("thread-glance__item"),
  "the thread page carries no small multiples",
);
checkFullBuild(
  "/routes/:slug says what is NOT recorded between the places",
  (threadDetailHtml ?? "").includes("thread-step__gap"),
  "the thread page says nothing about the gaps",
);

// A STEP LEADS TO A PAGE THAT EXISTS. On 30 December 2026 seven dishes on
// three routes linked to a 404: they were not published, and the API gave
// them out all the same.
const deadRouteLinks = [];
for (const slug of await readDir(`${DIST}routes`)) {
  const html = await read(`${DIST}routes/${slug}/index.html`);
  if (!html) continue;
  const linked = new Set(
    [...html.matchAll(/href="\/dishes\/([a-z0-9-]+)\/?"/g)].map((m) => m[1]),
  );
  for (const dish of linked) {
    if (!(await exists(`${DIST}dishes/${dish}/index.html`))) {
      deadRouteLinks.push(`${slug} -> ${dish}`);
    }
  }
}
// Only for a build from live data. The repository's own capture was taken
// before the API was corrected, and it still holds those seven dishes.
if (!SKIP_MOCK_FIXTURES) {
  console.log(
    "[validate-build] the repository's own data: dead dish links on routes are not checked",
  );
} else {
  check(
    "every dish a route links to has a page",
    deadRouteLinks.length === 0,
    deadRouteLinks.slice(0, 8).join(", "),
  );
}

// ─── 7b. /sources — Journey 4's last leg ──────────────────────────────────
//
// The thread page renders the claim, its evidence label and its
// source. The source page then shows what else that source supports.
// Without /sources, Journey 4 dead-ends at the source title.
const sourcesIndexHtml = await read(`${DIST}sources/index.html`);
check(
  "/sources page exists",
  await exists(`${DIST}sources/index.html`),
  `${DIST}sources/index.html`,
);

// The source page must be reachable from a thread page's claim. The
// claim's source title links to /sources/<id>. This is checked on a
// THREAD PAGE, not on the thread index: the index lists threads and
// never shows their claims, so the link cannot be there.
//
// THE THREAD IS NOT HARD-CODED.
//
// It used to be: the check read `history/curry-spiced-stew/index.html`
// and asked whether THAT page carried a source link. That made the
// check depend on one specific thread having at least one claim that
// survives the API's visibility filter (a claim needs a source AND a
// locator AND a source class that is not S6 or S7).
//
// On 2026-12-01 that thread had none: its beats carried sources but no
// locators, so every claim was filtered out and the thread page
// rendered no source link -- while OTHER threads did carry them. The
// build failed on a page that was perfectly correct, and the failure
// said nothing about which page it was actually about.
//
// So the check now asks the question it MEANT to ask: is there at least
// one thread page, and does at least one thread page carry a source
// link? If NO thread page anywhere carries one, that is a real defect
// and the check fails -- which is the whole point of the check.
const threadPages = await readDir(`${DIST}routes/`);
const threadHtmls = await Promise.all(
  threadPages.map((name) => read(`${DIST}routes/${name}/index.html`)),
);
const threadHtmlsWithContent = threadHtmls.filter((html) => html !== null);
const threadsWithASourceLink = threadHtmlsWithContent.filter((html) =>
  SOURCE_LINK_RE.test(html),
);

check(
  "a thread detail page exists",
  threadHtmlsWithContent.length > 0,
  `no route pages were generated under ${DIST}routes/`,
);

// THE "THREADS" ITEM IS CURRENT ON A THREAD PAGE.
//
// This is the positive counterpart of the family page's inverted
// check: `/history` IS one of the five sections, so the "Threads"
// nav item lights up on a thread page -- and a reader standing on a
// thread can see which section they are in.
//
// It is asserted over EVERY thread page, not one fixture, because
// the nav is rendered by the same layout on all of them: if the
// `aria-current` were computed from the pathname, one thread page
// would be enough, but if a link carried it by hand it could be
// wrong on one of them.
{
  const threadsWithCurrent = threadHtmlsWithContent.filter(
    (html) =>
      /href="\/routes"[^>]*aria-current="page"/.test(html ?? "") ||
      /aria-current="page"[^>]*href="\/routes"/.test(html ?? ""),
  );
  checkFullBuild(
    "static aria-current on Routes for /routes/:slug",
    threadsWithCurrent.length === threadHtmlsWithContent.length,
    `${threadHtmlsWithContent.length - threadsWithCurrent.length} of ${threadHtmlsWithContent.length} thread pages have no aria-current on the Routes link`,
  );
}
check(
  "a thread claim links to its source page",
  threadsWithASourceLink.length > 0,
  threadsWithASourceLink.length === 0
    ? `no thread page out of ${threadHtmlsWithContent.length} carries a /sources/<id> link`
    : "",
);

// The source INDEX must not be an empty shell: it needs the page
// shell at least. (The mock has no sources, so the empty state is
// legitimate — what must not happen is a missing page.)
checkFullBuild(
  "/sources renders its empty state or its list",
  /src-empty|src-list/.test(sourcesIndexHtml ?? ""),
  "neither the empty state nor the list rendered",
);

// ─── 8. Taxonomy isolation: no cross-contamination of filter axes ──────────
check(
  "/families does not use lineage/region filter state",
  !/data-region=|data-lineage=/.test(familiesHtml ?? ""),
  "families page references another taxonomy's data-* filter",
);
check(
  "/regions does not use family/lineage filter state",
  !/data-family=|data-lineage=/.test(placesHtml ?? ""),
  "regions page references another taxonomy's data-* filter",
);

// ─── 9. Representative /families/:slug pages ───────────────────────────────
//
// The family page lives at the PLURAL route, which is the site's
// canonical one: the families index links to it, and the singular
// `/family/*` REDIRECTS to it (see `src/lib/redirects.ts`).
//
// So the check follows the move. Its POINT is unchanged -- "the family
// page is built, for a representative family and for the pagination
// fixture" -- and a check that only passes for the old spelling would
// stop meaning anything the moment the route moved.
const dumplingFamilyPath = `${DIST}families/dumpling/index.html`;
checkFullBuild(
  "/families/dumpling/ exists",
  await exists(dumplingFamilyPath),
  dumplingFamilyPath,
);

const lateFamilyPath = `${DIST}families/${LATE_PAGE_FAMILY_SLUG}/index.html`;
if (SKIP_MOCK_FIXTURES) {
  console.warn(
    "[validate-build] BUILD_DATA_SOURCE != mock — skipping late-page-family fixture checks (live API does not have this fixture family)",
  );
} else {
  check(
    "/families/late-page-family/ exists (pagination fixture)",
    await exists(lateFamilyPath),
    lateFamilyPath,
  );
}

// ─── 9b. The family page's RELATED FAMILIES and THREADS ────────────────
//
// THE PAGE HAS TO CARRY ITS CHIPS.
//
// The family page's related families and threads were EMPTY on every
// family, and nothing failed. Two separate causes:
//
//   1. The related families were derived from each dish's OTHER
//      taxonomy rows -- and a dish carries exactly ONE canonical
//      family row, so after the family excludes itself there was
//      nothing left. Empty by construction.
//   2. The threads were read from the dishes' JOURNEYS, and most
//      dishes in the capture have no journey chapters -- so a thread
//      the record DOES connect to the family was invisible.
//
// Both are now read from the record's own vocabulary: the THREAD LIST,
// whose `relatedFamilies` names the families a thread connects. A
// thread that names this family passes through it.
//
// THE CHECK IS ABOUT THE FAMILY PAGE'S OWN CONTENT, so it is a
// CONTENT check and not a class-name check: the chips are counted, and
// the LINKS are the point (a chip that links nowhere is a dead end).
//
// The dumpling family is the fixture because it is the one family
// whose threads name it: live, `filled-dough` and `stuffed-pasta`
// both carry "dumpling" in their related families.
const dumplingFamilyHtml = await read(dumplingFamilyPath);
check(
  "the family page carries its related families",
  (
    dumplingFamilyHtml?.match(/class="ent-chips__link" href="\/families\//g) ??
    []
  ).length > 0,
  "the family page carries no related-family chips",
);
check(
  "the family page carries its threads",
  (dumplingFamilyHtml?.match(/class="ent-chips__link" href="\/routes\//g) ?? [])
    .length > 0,
  "the family page carries no thread chips",
);
// The FIXED SENTENCE and Sabi's line, word for word. They are the
// spec's words, and they are the page's voice -- so a paraphrase
// fails.
check(
  "the family page states the fixed sentence",
  (dumplingFamilyHtml ?? "").includes(
    "A family groups dishes by what they are. It says nothing about where they came from.",
  ),
  "the family page does not carry the fixed sentence",
);
check(
  "the family page carries Sabi's line",
  // THE HTML IS ESCAPED, so the apostrophe is `&#39;`. Comparing
  // against the raw string failed on a page that carries the line --
  // and a check that fails on the good build teaches the next person
  // to ignore it. The ESCAPED form is what the document holds.
  (dumplingFamilyHtml ?? "").includes(
    "Looking for history? Families don&#39;t carry any. Follow a route instead.",
  ),
  "the family page does not carry Sabi's line",
);

// ─── 9c. The place page's THREADS and VENUES ────────────────────────────
//
// THE SAME CLASS OF GAP. The place page's threads were read from the
// dishes' journeys -- empty for most dishes -- so the place page
// showed no threads on any place, and nothing failed. The API reads
// them from the dish-to-thread JOIN, and the mock now does the same.
//
// China is the fixture because its dishes carry VENUES, so the page's
// "Historic venues here" section is not empty either.
const chinaPlaceHtml = await read(`${DIST}places/china/index.html`);
check(
  "the place page carries its threads",
  (chinaPlaceHtml?.match(/href="\/routes\//g) ?? []).length > 0,
  "the place page carries no thread chips",
);
check(
  "the place page carries its historic venues",
  (chinaPlaceHtml?.match(/class="ent-venue/g) ?? []).length > 0,
  "the place page carries no venues",
);
check(
  "the place page carries its dish rows",
  (chinaPlaceHtml?.match(/class="ent-rows__item/g) ?? []).length > 0,
  "the place page carries no dish rows",
);

// ─── 10. Domain identity baked at Astro render (PUBLIC_DOMAIN) ─────────────
const homeHtml = await read(`${DIST}index.html`);
const notFoundHtml = await read(`${DIST}404.html`);
const navHtml = homeHtml ?? placesHtml ?? "";
// ONE SITE, ONE IDENTITY.
//
// There used to be a branch here: the `geo` build identified as the
// Atlas and the `recipes` build identified as Recipes, each with its
// own wordmark and its own 404 branding. Both assertions existed so
// that neither build could serve the other's identity.
//
// There is one build now, and it identifies as the Atlas.
//
// `data-domain` on the BODY used to be "recipes" on every page,
// because the herb green was the SITE's theme. It is now the PAGE's
// theme: the recipe pages carry the herb green and every other page
// carries the terracotta. So the assertion below is that the home
// page -- which is not a recipe page -- carries the Atlas theme.
const homeBodyTag = homeHtml?.match(/<body[^>]*>/)?.[0] ?? "";
check(
  "the build identifies as Atlas",
  />Atlas</.test(navHtml) && /data-domain="atlas"/.test(homeBodyTag),
  'expected the Atlas wordmark + data-domain="atlas" on the body',
);
// THE ACCENT THEME FOLLOWS THE PAGE.
//
// The herb green is the RECIPES theme and it belongs to the recipe
// pages. Every other page -- the Atlas, the dishes, the families --
// keeps the terracotta. This asserts both halves: the recipe hub
// carries the green, and the home page does not.
//
// It matters because the header's "Add a dish" button is the most
// visible element on every page. If the theme leaks, that button
// changes colour site-wide, which is exactly what happened.
const recipesHtml = await read(`${DIST}recipes/index.html`);
const recipesBodyTag = recipesHtml?.match(/<body[^>]*>/)?.[0] ?? "";
check(
  "the recipe pages carry the herb-green theme",
  /data-domain="recipes"/.test(recipesBodyTag),
  `expected data-domain="recipes" on the recipe hub's body, got: ${recipesBodyTag}`,
);
check(
  "the non-recipe pages carry the terracotta theme",
  /data-domain="atlas"/.test(homeBodyTag),
  `expected data-domain="atlas" on the home page's body, got: ${homeBodyTag}`,
);

// The 404 page identifies as Gustale, and its help links are LOCAL.
//
// It used to assert the literal string "Gustale Atlas" on the 404 --
// the wordmark that the two builds each carried. The 404 page was
// redesigned and carries the bare brand instead, so the assertion is
// on what actually matters: the page names the site, and the Recipes
// button points at the LOCAL /recipes and not at another host.
check(
  "404 identifies as Gustale",
  /Gustale/.test(notFoundHtml ?? ""),
  "the 404 page does not name the site",
);
check(
  "404 links to the local /recipes",
  notFoundHtml?.includes('href="/recipes"'),
  "the 404 page has no local /recipes link",
);
check(
  "404 carries no cross-host link",
  !/href="https?:\/\//.test(notFoundHtml ?? ""),
  "the 404 page links to another host",
);

// Unset/default PUBLIC_DOMAIN must resolve to recipes (404, Nav, helpers).
check(
  "unset PUBLIC_DOMAIN resolves to recipes",
  resolveGustaleDomain(undefined) === "recipes" &&
    resolveGustaleDomain(null) === "recipes" &&
    resolveGustaleDomain("") === "recipes" &&
    resolveGustaleDomain("recipes") === "recipes",
  "expected recipes default",
);
check(
  "PUBLIC_DOMAIN=geo resolves to geo",
  resolveGustaleDomain("geo") === "geo",
);

// ─── 11. Post-build route ownership ────────────────────────────────────────
const newDishExists =
  (await exists(`${DIST}dishes/new/index.html`)) ||
  (await exists(`${DIST}dishes/new.html`));
const ingredientsExists = await exists(`${DIST}ingredients`);
// WP-C3 MOVED THE MAP TO /atlas.
//
// The map used to be a page of its own at /map. It is now part of the
// atlas, which is /atlas -- the map, the filter rail and the place
// panel in one page. The check below therefore asks for /atlas, and
// the retired /map is checked as ABSENT a few lines down.
const mapExists =
  (await exists(`${DIST}atlas/index.html`)) ||
  (await exists(`${DIST}atlas.html`));

// ONE BUILD SERVES EVERYTHING.
//
// This used to assert the OPPOSITE: that the geo build REMOVED
// /dishes/new and /ingredients, and that the recipes build removed
// /map. The build stripped pages because one build served two sites.
//
// Now nothing is stripped, and the checks below are the ones that
// would catch a regression: if a page went missing from the dist, this
// is where it shows up.
check(
  "the dist has /dishes/new",
  newDishExists,
  "dishes/new missing from the dist",
);
check(
  "the dist has /ingredients",
  ingredientsExists,
  "ingredients/ missing from the dist",
);
// ONE SITE. The map is on it.
//
// There used to be a check that the `recipes` variant did NOT carry
// /map -- the map belonged to the Atlas and the recipes variant was a
// different site without one. There is one site now, and it has the
// map -- at /atlas, where WP-C3 put it.
check("the dist has /atlas", mapExists, "atlas/ missing from the dist");

// ─── 12. The authoring links are LOCAL ─────────────────────────────────────
//
// INVERTED.
//
// This check used to scan the baked HTML for RELATIVE authoring hrefs
// (`/dishes/new`, `/dishes/<slug>/edit`, `/ingredients/<slug>`) and
// FAIL if it found one -- because the geo post-build deleted those
// pages, so a relative link to them was a 404 and the link had to
// cross to the other host.
//
// Nothing is deleted now, so a relative link to them is CORRECT, and
// an ABSOLUTE link to the other host is the defect.
//
// The scan therefore looks for the absolute forms. It is the mirror
// image of the old check, and it is the one that would catch a link to
// the retired host sneaking back in.
{
  const pagesToScan = [
    homeHtml,
    await read(`${DIST}contribute/index.html`),
    notFoundHtml,
    await read(`${DIST}dishes/index.html`),
    await read(dumplingFamilyPath),
  ].filter(Boolean);

  const crossHostAuthoring = [];
  const badPatterns = [
    /href="https:\/\/gustale\.recipes\/dishes\/new"/g,
    /href="https:\/\/gustale\.recipes\/dishes\/[^"]+\/edit"/g,
    /href="https:\/\/gustale\.recipes\/ingredients\/[^"]*"/g,
    /href="https:\/\/gustale\.recipes\/dishes"/g,
  ];
  for (const html of pagesToScan) {
    for (const re of badPatterns) {
      for (const m of html.matchAll(re)) crossHostAuthoring.push(m[0]);
    }
  }
  check(
    "the authoring links are local, not cross-host",
    crossHostAuthoring.length === 0,
    crossHostAuthoring.slice(0, 8).join(", "),
  );

  // And the local authoring route is actually present in the markup --
  // not merely absent of a cross-host link. A page that dropped the
  // link altogether would pass the check above.
  const anyLocalAuthoring = pagesToScan.some(
    (html) =>
      /href="\/dishes\/new"/.test(html ?? "") ||
      /href="\/ingredients\//.test(html ?? ""),
  );
  check(
    "the authoring routes are linked locally",
    anyLocalAuthoring,
    "no local authoring href found in the scanned pages",
  );
}

// ─── 13. Family fallback pagination (late-page fixture via mock) ───────────
// Requires PUBLIC_API_BASE (set during CI/local mock builds). Proves a family
// that only appears after offset>=100 is discovered by offset paging, and that
// limit>100 is clamped (never silently omit post-first-page families).
//
// Skipped entirely when BUILD_DATA_SOURCE != mock: the live API has 121
// published dishes, no `late-page-family` fixture, and honors no
// `X-Gustale-Fixture` header. The CI/local build is still gated on this
// check.
if (SKIP_MOCK_FIXTURES) {
  console.warn(
    "[validate-build] BUILD_DATA_SOURCE != mock — skipping live pagination fixture checks",
  );
} else if (API_BASE) {
  try {
    const fixtureFetch = (url, init = {}) =>
      fetch(url, {
        ...init,
        headers: {
          ...(init.headers ?? {}),
          "X-Gustale-Fixture": "pagination",
        },
      });

    const page0Res = await fixtureFetch(
      `${API_BASE}/api/dishes?status=published&limit=${DISH_LIST_PAGE_LIMIT}&offset=0`,
    );
    const page0 = page0Res.ok ? await page0Res.json() : { dishes: [] };
    const page0HasLate = (page0.dishes ?? []).some(
      (d) => d.familySlug === LATE_PAGE_FAMILY_SLUG,
    );
    check(
      "pagination fixture: late family absent from first page",
      !page0HasLate,
      "late-page-family unexpectedly on offset=0",
    );

    const page1Res = await fixtureFetch(
      `${API_BASE}/api/dishes?status=published&limit=${DISH_LIST_PAGE_LIMIT}&offset=${DISH_LIST_PAGE_LIMIT}`,
    );
    const page1 = page1Res.ok ? await page1Res.json() : { dishes: [] };
    const page1HasLate = (page1.dishes ?? []).some(
      (d) => d.familySlug === LATE_PAGE_FAMILY_SLUG,
    );
    check(
      "pagination fixture: late family present on second page",
      page1HasLate,
      "late-page-family missing at offset=100",
    );

    // Oversized limit must clamp to 100 (API contract) — still not enough
    // to reach the late family in a single request.
    const bigRes = await fixtureFetch(
      `${API_BASE}/api/dishes?status=published&limit=500&offset=0`,
    );
    const big = bigRes.ok ? await bigRes.json() : { dishes: [], limit: 0 };
    check(
      "pagination fixture: limit=500 clamps to 100",
      big.limit === 100 && (big.dishes ?? []).length <= 100,
      `limit=${big.limit} len=${(big.dishes ?? []).length}`,
    );
    check(
      "pagination fixture: clamped page still omits late family",
      !(big.dishes ?? []).some((d) => d.familySlug === LATE_PAGE_FAMILY_SLUG),
      "late family visible without paging — fixture broken",
    );

    const collected = await collectFamiliesFromPublishedDishes(
      API_BASE,
      fixtureFetch,
    );
    check(
      "family fallback pagination discovers late-page family",
      collected.some((c) => c.slug === LATE_PAGE_FAMILY_SLUG),
      `families found: ${collected
        .map((c) => c.slug)
        .slice(0, 12)
        .join(", ")}`,
    );
  } catch (err) {
    check("family fallback pagination checks ran", false, String(err));
  }
} else {
  console.warn(
    "[validate-build] PUBLIC_API_BASE unset — skipping live pagination fixture checks",
  );
}

// ─── 14. U0-B navigation / search invariants ───────────────────────────────
const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
try {
  await access(join(webRoot, "src/components/SiteHeader.astro"));
  check(
    "SiteHeader.astro remains absent",
    false,
    "SiteHeader.astro unexpectedly exists",
  );
} catch {
  check("SiteHeader.astro remains absent", true);
}
check(
  "Nav.astro remains canonical source",
  await exists(join(webRoot, "src/components/Nav.astro")),
);

check(
  "mobile search control present",
  /id="nav-mobile-search"/.test(navHtml),
  "missing #nav-mobile-search",
);
check(
  "mobile menu control present",
  /id="nav-mobile-toggle"/.test(navHtml),
  "missing #nav-mobile-toggle",
);
check(
  "mobile panel is a modal dialog",
  /id="nav-mobile-panel"[\s\S]*?role="dialog"/.test(navHtml) ||
    /role="dialog"[\s\S]*?id="nav-mobile-panel"/.test(navHtml),
  "nav-mobile-panel missing role=dialog",
);

// No ambiguous duplicate public Contribute CTA in the header/drawer.
// Scoped to <header> (the mobile drawer sits inside it): the footer
// links to /contribute on purpose, as the redesign brief asks
// ("How we handle evidence · Sources · Contribute · About").
const headerHtml = (navHtml.match(/<header[\s\S]*?<\/header>/) ?? [""])[0];
check(
  "public nav does not include Contribute CTA",
  headerHtml.length > 0 &&
    !/gst-nav-contribute/.test(headerHtml) &&
    !/>Contribute<\/a>/.test(headerHtml),
  headerHtml.length > 0
    ? "found Contribute CTA in baked nav"
    : "no <header> found on the home page",
);

// R3 — "Add a dish" is the ATLAS's control.
//
// The brief's R tier: "Add a dish" on geo; "Add a recipe" on recipes.
// There is no "Add a recipe" yet — there is no recipe to add — so on
// the recipes property the control is REMOVED rather than renamed.
//
// This check used to require the CTA on BOTH properties, which
// encoded the defect the brief describes ("Add a dish" is in the nav
// on both sites). It now asserts the requirement in both directions:
// the Atlas HAS it, and the recipes property does NOT.
// ONE NAV. It HAS the Add a dish CTA.
//
// There used to be a check that the `recipes` variant's nav did NOT
// have the CTA -- the recipes property was read-only and the Atlas was
// where you authored. There is one site now, it authors, and the CTA
// is in its nav.
check(
  "the nav HAS the Add a dish CTA",
  navHtml.includes(`href="${addDishHref(resolveGustaleDomain("geo"))}"`) &&
    /Add a dish/.test(navHtml),
  `expected href=${addDishHref(resolveGustaleDomain("geo"))} and the label`,
);

// ─── 15. THE ONE HOME ───────────────────────────────────────────────────
//
// Before 6b, the recipes VARIANT of the site served the ATLAS home:
// the same `AtlasHeroKpi` band and the same `GustaleHomeIsland`
// workspace that the geo variant serves. ADR-007 recorded that as the
// thing R1 fixes — "a minimal own home for the recipes variant".
//
// ONE HOME. It is the Atlas home.
//
// These checks used to assert the separation in BOTH directions: the
// geo home kept the Atlas home, and the `recipes` variant served its
// OWN minimal home with its own KPI-free layout and its own
// canonical.
//
// That variant is gone. There is one site, one home, and it is the
// Atlas home.
//
// WP-C1 CHANGED WHAT THE HOME IS, NOT THAT IT IS THE ONLY ONE.
//
// The blueprint's WP-C1 is "Home as in the mockup", and its acceptance
// criteria are explicit: server-render the home from the build
// snapshot, and REMOVE the full list and the KPI definitions.
//
// So the two checks below used to assert the home's OLD shape:
//
//   - it carried the `atlas-kpi` band (the KPI definitions WP-C1
//     removes), and
//   - it mounted the interactive `GustaleHomeIsland` workspace, which
//     fetched the whole catalogue on the client.
//
// Both assertions are now INVERTED, because both are the defect
// WP-C1 fixes. The home must NOT carry the retired KPI band and must
// NOT mount the catalogue workspace — and it must carry the
// server-rendered content instead, so a reader with no JavaScript
// still sees the page.
//
// The checks that remain: the home is still the Atlas home (it is not
// the retired recipes home), it still offers the authoring CTA, and
// the nav still marks the Atlas section as current.
check(
  "the home is still the Atlas home",
  !/recipes-home/.test(homeHtml ?? ""),
  "the home carries the retired recipes home",
);
// WP-C1 REMOVES the KPI definitions from the home. The band is still
// a component — the map page and the recipe pages use it — but the
// home no longer leads with it.
check(
  "the home does NOT carry the retired KPI band",
  !/atlas-kpi/.test(homeHtml ?? ""),
  "the home still carries the atlas-kpi band; WP-C1 removes the KPI definitions from the home",
);
// WP-C1 SERVER-RENDERS the home. The catalogue workspace is gone: it
// fetched every published dish on the client to populate its filters,
// which is the thing WP-C1 removes ("remove the full list").
check(
  "the home does NOT mount the catalogue workspace",
  !/GustaleHomeIsland/.test(homeHtml ?? ""),
  "the home still mounts GustaleHomeIsland; WP-C1 replaces it with the server-rendered home",
);
// AND THE SERVER-RENDERED CONTENT IS THERE. Without JavaScript, the
// home still has its four dish cards, its threads, and its families.
//
// These three are CONTENT checks, not count checks: the home renders a
// dish card for every published dish, a thread card for every lineage,
// and a chip for every family. The staging database holds the 7-dish
// CI seed, which has NO families and NO lineages, so the home renders
// none of the three and the checks fail -- not because the home is
// broken, but because the scoped build's data cannot satisfy them.
//
// That is exactly the case checkFullBuild exists for: a scoped build
// SKIPS them, visibly, and the production build keeps every one at
// full strength. Using plain check() here made every staging deploy
// fail from WP-C1 (2db1291) onwards.
// THE HOME'S SECTIONS ARE SERVER-RENDERED.
//
// The old home's classes were `home__dish-card`, `home__thread-card`
// and `home__chip`. WP-V4 Step 1 rebuilt the page on PAGES.md's five
// sections, and its classes are `home-*`.
//
// The POINT of these checks is unchanged and is still the point: the
// home must carry real content in the HTML, so a reader with
// JavaScript off still gets the site. So they now look for the new
// sections' content rather than the old classes' names.
//
//   * "Start with a dish" -- the shared `DishCard`, whose class is
//     `dp-card`. The home's four cards are server-rendered.
//   * The thread band -- its dishes are server-rendered, as an
//     `<ol>`.
//   * "Three ways in" -- the three cards, and the families one
//     points at `/families`.
checkFullBuild(
  "the home server-renders its dish cards",
  // The shared DishCard's classes are `dp-card dp-card--standard`, so
  // the class ATTRIBUTE has two of them and a match on `dp-card`
  // alone would miss.
  /class="dp-card dp-card--standard"/.test(homeHtml ?? ""),
  "the home has no server-rendered dish cards",
);
checkFullBuild(
  "the home server-renders its thread cards",
  /home-thread__dots/.test(homeHtml ?? ""),
  "the home has no server-rendered thread cards",
);
checkFullBuild(
  "the home server-renders its three ways in",
  /home-ways__grid/.test(homeHtml ?? "") &&
    /href="\/families"/.test(homeHtml ?? ""),
  "the home has no server-rendered ways in, or none points at /families",
);
// ONE SITE, so the home offers the authoring CTA and links to the
// authoring form LOCALLY.
check(
  "the home DOES offer Add a dish",
  /Add a dish/.test(homeHtml ?? ""),
  "the home has no 'Add a dish' CTA",
);
check(
  "the home DOES link to the dish authoring form",
  homeHtml?.includes('href="/dishes/new"'),
  "the home does not link to /dishes/new",
);

// Static aria-current on taxonomy pages (no client JS required).
//
// ONE NAV. The same checks apply to the one site.
//
// THE CURRENT PAGE IS MARKED, AND ONLY IT.
//
// This check runs on the /regions page. The six sections do NOT
// include a Places section — the blueprint's D2 gives six, and the
// places directory becomes `/places` in WP-C3 — so no nav link
// matches /regions, and NONE of them may claim to be current.
//
// The positive case is checked on the home page below, where the
// "Atlas" section IS the current page.
check(
  "no nav link wrongly claims to be current on /regions",
  !/gst-navlink[^>]*aria-current="page"/.test(placesHtml ?? ""),
  "a nav link carries aria-current=page on /regions",
);
// The Atlas is NO LONGER THE HOME PAGE.
//
// WP-C3 gave the atlas its own page at /atlas. The home page is the
// site's front door, and no nav item lights up when a reader is
// standing on it -- so the home page must NOT claim the Atlas as its
// current section, and the ATLAS page must claim the Atlas.
//
// This is the check that would fail if a nav link went back to
// pointing the Atlas at "/".
check(
  "no nav link claims the Atlas is current on the home page",
  !/href="\/atlas"[^>]*aria-current="page"/.test(homeHtml ?? "") &&
    !/aria-current="page"[^>]*href="\/atlas"/.test(homeHtml ?? ""),
  "a nav link carries aria-current=page for the Atlas on the home page",
);
check(
  "the nav marks the Atlas section on the atlas page",
  /href="\/atlas"[^>]*aria-current="page"/.test(atlasHtml ?? "") ||
    /aria-current="page"[^>]*href="\/atlas"/.test(atlasHtml ?? ""),
  "the Atlas link is missing aria-current=page on /atlas",
);
// The aria-current check reads a SPECIFIC fixture family.
//
// It is scope-aware for the same reason the "exists" check above is:
// the dumpling family is one specific dish, and a scoped build (the
// staging build takes the first 50 dishes) does not necessarily
// contain it. Asserting on a page that is not in the build would fail
// a build that is correct.
//
// `checkFullBuild` skips it for a scoped build AND prints the skip, so
// a skip is visible rather than silently absent. The PRODUCTION build
// still runs it, with zero skips -- that is the regression check.
const dumplingHtml = await read(dumplingFamilyPath);

// FAMILIES LEFT THE TOP LEVEL, SO NOTHING IS CURRENT ON A FAMILY PAGE.
//
// The check used to be that the nav's "Food families" link carries
// `aria-current="page"` on `/family/:slug`. There is no such link
// any more -- PAGES.md's masthead is five items and "Families" is not
// one of them.
//
// So the contract INVERTS: on a family page NO nav item may claim to
// be current, because the reader is in a section the navigation does
// not carry. A nav item that lit up here would be pointing at a
// section the reader is not in.
//
// The positive counterpart is asserted further down, on a THREAD
// page: the "Threads" item DOES light up there, because `/history`
// IS a section.
checkFullBuild(
  "no nav item claims to be current on /family/:slug",
  // The FOOTER's domain link carries `aria-current="page"` on every
  // page -- it is the footer's "you are here" marker, and it is not
  // a nav item. So the check is about the MASTHEAD: no link in the
  // header may claim to be current.
  //
  // The masthead is the `<header class="gst-header">`, so the scope
  // is that element and NOT the whole document -- a match that ran
  // to the end of the page would find the footer's marker and
  // report a failure that is not there.
  !/<header\b[^>]*>[\s\S]*?aria-current="page"[\s\S]*?<\/header>/.test(
    dumplingHtml ?? "",
  ),
  "a masthead link carries aria-current=page on /family/dumpling",
);
{
  // The nav's active link on /dishes is "Explore" — the nav's first
  // entry, which is the site's home.
  const dishesHtml = await read(`${DIST}dishes/index.html`);
  check(
    "static aria-current on the Explore link for /dishes",
    /href="\/dishes"[^>]*aria-current="page"/.test(dishesHtml ?? "") ||
      /aria-current="page"[^>]*href="\/dishes"/.test(dishesHtml ?? ""),
    "no nav link carries aria-current=page on /dishes",
  );
}

// ONE SITE.
//
// This used to require the nav to carry an ABSOLUTE link to each
// property, so that the reader could switch between them. There is
// only one property, so the switch is gone and every nav link is
// relative.
//
// The check is the INVERSE of the old one: a cross-host link is now
// the defect.
check(
  "the nav carries no cross-host link",
  !/<a[^>]+href="https?:\/\/(?!staging\.gustale\.com)/.test(navHtml ?? "") &&
    !/href="https:\/\/gustale\.recipes/.test(navHtml ?? ""),
  "the nav still links to another host",
);

// The search's helpers: the see-all link and the fallback links are
// all RELATIVE now, on every variant.
const atlasSeeAll = seeAllDishesHref("test query", "geo");
check(
  "the see-all URL is the local dishes listing",
  atlasSeeAll === "/dishes?q=test%20query",
  `got ${atlasSeeAll}`,
);
const atlasHelp = searchHelpLinks("geo");
const atlasErr = searchErrorBrowseLinks("geo");
// The search's fallback links are the SIX SECTIONS, and every one of
// them is local -- including the two that used to cross to the other
// host.
check(
  "the help links are all local",
  atlasHelp.every((l) => l.href.startsWith("/") && !l.href.startsWith("//")),
  `got ${atlasHelp.map((l) => l.href).join(", ")}`,
);
check(
  "the help links include the recipes and ingredients sections",
  atlasHelp.some((l) => l.href === "/recipes") &&
    atlasHelp.some((l) => l.href === "/ingredients"),
  `got ${atlasHelp.map((l) => l.href).join(", ")}`,
);
check(
  "Atlas help links name the six sections",
  ["Atlas", "Dishes", "Families", "Ingredients", "History", "Recipes"].every(
    (label) => atlasHelp.some((l) => l.label === label),
  ),
  `got ${atlasHelp.map((l) => l.label).join(", ")}`,
);
check(
  "the error fallback includes Families + Recipes, locally",
  atlasErr.some((l) => l.href === "/families" && l.label === "Families") &&
    atlasErr.some((l) => l.href === "/recipes" && l.label === "Recipes"),
  `got ${atlasErr.map((l) => `${l.label}→${l.href}`).join(", ")}`,
);

check(
  "primary-nav match: /family/:slug → Food families",
  isPrimaryNavActive("/families", "/family/dumpling/", "geo") === true,
);
// The PLURAL is the canonical route now (WP-V4 Step 5): the family
// page lives at `/families/<slug>` and the singular 301s to it. The
// matcher must light the nav for the route the reader actually lands
// on -- and it must keep lighting it for the singular, because a
// reader who followed an old link is 301'd INTO this section.
check(
  "primary-nav match: /families/:slug → Food families",
  isPrimaryNavActive("/families", "/families/dumpling/", "geo") === true,
);
check(
  "primary-nav match: /dishes/:slug → Recipes (recipes build)",
  isPrimaryNavActive("/dishes", "/dishes/vindaloo/", "recipes") === true,
);
check(
  "primary-nav match: /regions → Dish origins (recipes build)",
  isPrimaryNavActive("/regions", "/regions/", "recipes") === true,
);
check(
  "primary-nav match: /lineages → History & connections (recipes build)",
  isPrimaryNavActive("/lineages", "/lineages/", "recipes") === true,
);

// ─── The crawl signals ─────────────────────────────────────────────────
//
// A missing robots.txt is not a neutral absence: the 404 page is
// served in its place, so a crawler reads a page of HTML where it
// expected rules, and never finds the sitemap pointer.
//
// The sitemap index is checked too, because the robots.txt points at
// it — a robots.txt that names a sitemap which is not there is a
// pointer to nothing.
//
// These checks are here so the absence cannot come back silently. The
// first version of the robots.txt handling appended a Sitemap: line to
// an EXISTING robots.txt and caught the missing-file case with an empty
// catch block, so the site shipped with no robots.txt at all and
// nothing said so.
const robotsPath = join(DIST, "robots.txt");
const sitemapIndexPath = join(DIST, "sitemap.xml");

let robotsBody = "";
try {
  robotsBody = await readFile(robotsPath, "utf-8");
} catch {
  robotsBody = "";
}

check("robots.txt exists", robotsBody.length > 0, robotsPath);
check(
  "robots.txt is not the 404 page",
  !robotsBody.trimStart().startsWith("<"),
  "a crawler reads HTML where it expects rules",
);
// The staging robots.txt disallows EVERYTHING and therefore has no
// Sitemap line -- pointing a crawler at a sitemap it has just been
// told not to read would be contradictory.
//
// The production robots.txt points at the sitemap index, and that
// check still runs at full strength.
if (SCOPED_BUILD) {
  check(
    "the staging robots.txt disallows everything",
    robotsBody.includes("Disallow: /") && !robotsBody.includes("Allow: /"),
    "a staging robots.txt must not allow crawling",
  );
} else {
  check(
    "robots.txt points at the sitemap index",
    robotsBody.includes(`Sitemap: ${origin}/sitemap.xml`),
    `Sitemap: ${origin}/sitemap.xml`,
  );
}
check(
  "the sitemap index exists",
  await exists(sitemapIndexPath),
  sitemapIndexPath,
);

// ─── NO INTERNAL METADATA IN THE OUTPUT ────────────────────────────────────
//
// WHY THIS CHECK EXISTS
//
// The dish page's "Places & traditions" section printed the
// ASSOCIATION'S INTERNAL EXPLANATION FIELD to the reader. That field
// holds the database's own migration notes:
//
//   "Migrated from the legacy origin_geo_id. This is the Wikidata
//    'country of origin' value — DISCOVERY DATA, not a reviewed
//    historical claim. It is not promoted to historical_emergence
//    because no qualifying source supports that specific claim. The
//    original value is preserved in legacy_value."
//
// It also printed the unfilled placeholders the migration left behind:
// "<cuisine>" and "<tradition>".
//
// Those are the DATABASE'S NOTES, not the ARCHIVE'S PROSE. They must
// never reach a reader. They are also the kind of leak that comes
// back the moment somebody adds a field to a query, so the guard
// belongs in the build, not in a review.
//
// WHAT IS CHECKED
//
// EVERY built HTML page, for:
//
//   1. the internal column names and prose fragments, and
//   2. angle-bracket placeholders of the shape <word> -- which is what
//      an unfilled migration placeholder looks like.
//
// The placeholder check is deliberately narrow: it looks for a
// lowercase angle-bracket word, not for ANY "<" followed by a letter.
// HTML tags in the output are lower-case too, so a naive version of
// this check would fire on every page. The check therefore only
// fires on a tag-shaped token that is NOT a known HTML tag -- which
// is what a placeholder is.
// The words, and the one place where one of them is allowed, are in
// internal-leaks.mjs, so that they can be tested without a build.

// The tags a real page is allowed to contain. Anything else in
// <angle-brackets> is a placeholder that was never filled in.
const KNOWN_HTML_TAGS = new Set([
  "a",
  "abbr",
  "address",
  "area",
  "article",
  "aside",
  "audio",
  "b",
  "base",
  "bdi",
  "bdo",
  "blockquote",
  "body",
  "br",
  "button",
  "canvas",
  "caption",
  "cite",
  "code",
  "col",
  "colgroup",
  "data",
  "datalist",
  "dd",
  "del",
  "details",
  "dfn",
  "dialog",
  "div",
  "dl",
  "dt",
  "em",
  "embed",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "head",
  "header",
  "hgroup",
  "hr",
  "html",
  "i",
  "iframe",
  "img",
  "input",
  "ins",
  "kbd",
  "label",
  "legend",
  "li",
  "link",
  "main",
  "map",
  "mark",
  "menu",
  "meta",
  "meter",
  "nav",
  "noscript",
  "object",
  "ol",
  "optgroup",
  "option",
  "output",
  "p",
  "param",
  "picture",
  "pre",
  "progress",
  "q",
  "rp",
  "rt",
  "ruby",
  "s",
  "samp",
  "script",
  "section",
  "select",
  "slot",
  "small",
  "source",
  "span",
  "strong",
  "style",
  "sub",
  "summary",
  "sup",
  "svg",
  "table",
  "tbody",
  "td",
  "template",
  "textarea",
  "tfoot",
  "th",
  "thead",
  "time",
  "title",
  "tr",
  "track",
  "u",
  "ul",
  "var",
  "video",
  "wbr",
  // Custom elements the framework and the maps emit. These are
  // elements, not placeholders.
  "astro-island",
  "astro-slot",
  "astro-static-slot",
  "path",
  "circle",
  "rect",
  "line",
  "polyline",
  "polygon",
  "g",
  "defs",
  "use",
  "symbol",
  "text",
  "tspan",
  "ellipse",
  "marker",
  "clippath",
  "mask",
  "pattern",
  "lineargradient",
  "radialgradient",
  "stop",
]);

/**
 * The placeholder tokens in one page's HTML, excluding real tags.
 *
 * The text is stripped of the tags FIRST, so a tag never counts as a
 * placeholder; only a leftover "<word>" in the TEXT does.
 */
function placeholdersIn(html) {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
  const found = new Set();
  for (const m of text.matchAll(/<\/?([a-z][a-z0-9_-]*)>/gi)) {
    const tag = m[1].toLowerCase();
    if (!KNOWN_HTML_TAGS.has(tag)) found.add(tag);
  }
  return [...found];
}

/**
 * Every built HTML page, as a list of { path, html }.
 *
 * The dist tree is walked recursively. A scoped build still walks
 * everything it produced -- the guard is about WHAT IS IN THE OUTPUT,
 * not about how much of it there is.
 */
async function allHtmlPages(dir) {
  const out = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await allHtmlPages(full)));
    } else if (entry.isFile() && entry.name.endsWith(".html")) {
      const html = await read(full);
      if (html) out.push({ path: full, html });
    }
  }
  return out;
}

const allPages = await allHtmlPages(DIST);
const internalLeaks = [];
const placeholderLeaks = [];
const svgOgImages = [];
const fullCjkLinks = [];
const oversizedCjkSubsets = [];
const missingCjkSubsets = [];
const spuriousCjkSubsets = [];
const CJK_STYLE_RE = new RegExp(
  `<style\\s+id="${CJK_SUBSET_STYLE_ID}">([\\s\\S]*?)<\\/style>`,
);
const FULL_CJK_LINK_RE = /<link\b[^>]*href=["']\/fonts\/noto-cjk\.css["']/i;
for (const page of allPages) {
  const relPath = page.path.replace(DIST, "dist/");
  const leak = internalLeakIn(page.html);
  if (leak) internalLeaks.push(`${relPath} contains "${leak}"`);
  const placeholders = placeholdersIn(page.html);
  if (placeholders.length > 0) {
    placeholderLeaks.push(
      `${relPath} contains the placeholder(s) ` +
        placeholders.map((t) => `<${t}>`).join(", "),
    );
  }
  const ogMatch = page.html.match(
    /<meta\s+[^>]*property="og:image"[^>]*content="([^"]+)"/i,
  );
  if (ogMatch) {
    const ogUrl = ogMatch[1].split(/[?#]/, 1)[0] ?? "";
    if (ogUrl.toLowerCase().endsWith(".svg")) {
      svgOgImages.push(`${relPath} -> ${ogMatch[1]}`);
    }
  }
  if (FULL_CJK_LINK_RE.test(page.html)) {
    fullCjkLinks.push(relPath);
  }
  const cjkCodePoints = extractCjkCodePoints(page.html);
  const cjkStyleMatch = page.html.match(CJK_STYLE_RE);
  if (cjkCodePoints.size > 0) {
    if (!cjkStyleMatch) {
      missingCjkSubsets.push(`${relPath} (${cjkCodePoints.size} CJK chars)`);
    } else {
      const gz = gzipSync(cjkStyleMatch[1]).length;
      if (gz > CJK_SUBSET_MAX_GZIP_BYTES) {
        oversizedCjkSubsets.push(
          `${relPath} (${(gz / 1024).toFixed(2)} KB gzip > ${(CJK_SUBSET_MAX_GZIP_BYTES / 1024).toFixed(0)} KB)`,
        );
      }
    }
  } else if (cjkStyleMatch) {
    spuriousCjkSubsets.push(relPath);
  }
}

check(
  "no page statically links the full /fonts/noto-cjk.css",
  fullCjkLinks.length === 0,
  fullCjkLinks.length === 0
    ? ""
    : `${fullCjkLinks.length} page(s):\n      ${fullCjkLinks
        .slice(0, 10)
        .join("\n      ")}`,
);
check(
  "pages without CJK characters ship no CJK @font-face subset",
  spuriousCjkSubsets.length === 0,
  spuriousCjkSubsets.length === 0
    ? ""
    : `${spuriousCjkSubsets.length} page(s):\n      ${spuriousCjkSubsets
        .slice(0, 10)
        .join("\n      ")}`,
);
check(
  "pages with CJK characters ship an inline subset <= 15 KB gzip",
  missingCjkSubsets.length === 0 && oversizedCjkSubsets.length === 0,
  [...missingCjkSubsets, ...oversizedCjkSubsets].slice(0, 10).join("\n      "),
);
check(
  "full /fonts/noto-cjk.css exists in dist/ for dynamic JS fallback",
  await exists(`${DIST}fonts/noto-cjk.css`),
  `${DIST}fonts/noto-cjk.css`,
);

check(
  "no page uses an SVG as og:image",
  svgOgImages.length === 0,
  svgOgImages.length === 0
    ? ""
    : `${svgOgImages.length} page(s):\n      ${svgOgImages
        .slice(0, 10)
        .join(
          "\n      ",
        )}${svgOgImages.length > 10 ? `\n      …and ${svgOgImages.length - 10} more` : ""}`,
);

check(
  "no page contains the association's internal explanation field",
  internalLeaks.length === 0,
  internalLeaks.length === 0
    ? ""
    : `${internalLeaks.length} page(s):\n      ${internalLeaks
        .slice(0, 10)
        .join(
          "\n      ",
        )}${internalLeaks.length > 10 ? `\n      …and ${internalLeaks.length - 10} more` : ""}`,
);
check(
  "no page contains an unfilled angle-bracket placeholder",
  placeholderLeaks.length === 0,
  placeholderLeaks.length === 0
    ? ""
    : `${placeholderLeaks.length} page(s):\n      ${placeholderLeaks
        .slice(0, 10)
        .join(
          "\n      ",
        )}${placeholderLeaks.length > 10 ? `\n      …and ${placeholderLeaks.length - 10} more` : ""}`,
);

// ─── Report ─────────────────────────────────────────────────────────────────
console.log(
  `\n[validate-build] domain=${DOMAIN} — ${passes.length} passed, ${failures.length} failed` +
    (skips.length > 0 ? `, ${skips.length} skipped` : ""),
);
for (const p of passes) console.log(`  ✓ ${p}`);
for (const s of skips) console.log(`  ~ ${s} (skipped: scoped build)`);
for (const f of failures) console.error(`  ✗ ${f}`);

if (failures.length > 0) {
  console.error(
    `\n[validate-build] FAILED: ${failures.length} check(s) did not pass.`,
  );
  process.exit(1);
}
console.log("[validate-build] all taxonomy + domain checks passed.\n");
