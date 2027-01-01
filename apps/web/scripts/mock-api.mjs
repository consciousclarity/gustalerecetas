#!/usr/bin/env node

/**
 * Mock API server for CI builds.
 *
 * Why this exists
 * ---------------
 * The Astro site is built as static HTML (SSG). At build time the pages in
 * `src/pages/` fetch from PUBLIC_API_BASE — including /lineages (groups dishes
 * by methodSlug), /families (groups by familySlug + originName), the /dishes
 * list, and every /dishes/:slug detail page via getStaticPaths.
 *
 * GHA runner IPs are blocked by the VPS firewall, so the build cannot reach
 * the production API at api.gustale.com. Instead, the Dockerfile starts
 * THIS server on a local port and points PUBLIC_API_BASE at it, making CI
 * fully self-contained.
 *
 * Source of truth
 * ---------------
 * The data in `mock-api-data.json` is captured verbatim from the live API
 * (https://api.gustale.com — all 60 published dishes) so the baked HTML
 * matches production exactly: real methodSlug/familySlug/originName, so
 * /lineages and /families render real lineages/families instead of "Other".
 *
 * To refresh after seed/data changes, re-capture the three endpoints from the
 * live API (list ?status=published&limit=100, /map?limit=200, and each
 * /dishes/:slug) and regenerate mock-api-data.json. See SHARED_STATE.md.
 *
 * Endpoints served (mirroring apps/api routes used at SSG time):
 *   GET /health
 *   GET /api/dishes              → { dishes, limit, offset } (supports ?category=)
 *   GET /api/dishes/map          → { dishes, count }
 *   GET /api/dishes/:slug        → full dish detail
 *   GET /api/categories          → { categories } (derived from list familySlug)
 *   GET /api/lineages …          → optional lineages blob
 *   GET /api/compare?a=&b=      → the comparison of two dishes
 *
 * Usage:
 *   node scripts/mock-api.mjs [--port 8742]
 */

import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath, URL } from "node:url";

import { buildComparison } from "./mock-compare.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));

// THE DATA FILE.
//
// By default the mock serves `mock-api-data.json` -- the committed CI
// capture. But it can also serve a LIVE SNAPSHOT: a file fetched from
// the running API just before the build.
//
// WHY THIS EXISTS
// ---------------
// The production build used to run with `BUILD_DATA_SOURCE=live`, which
// pointed the Astro build straight at the live API. The build then
// fetched every page's data one request at a time -- 16,764 x
// GET /api/dishes/<slug> plus 16,757 x .../journey, at a sustained ~48
// requests/second for 13+ minutes -- while the Astro build sat at
// 25-32% CPU on 4 vCPUs. It was I/O-bound, not CPU-bound.
//
// CI does the SAME work in 2m43s because it uses THIS mock: the same
// endpoints, served from a file. So the build does not need the network
// at all -- it needs the DATA in the shape this file already has.
//
// `fetch-live-snapshot.mjs` fetches the live data once (a few dozen
// requests, bounded concurrency, cached between runs) and writes it in
// this exact shape. Then the build runs this mock against it: the same
// code path as CI, with live data.
//
// The snapshot path is given by SNAPSHOT_FILE, or --snapshot. When it is
// absent the committed CI capture is used, exactly as before.
const SNAPSHOT_PATH = process.env.SNAPSHOT_FILE || null;
const DATA_PATH = SNAPSHOT_PATH ?? join(__dirname, "mock-api-data.json");
if (!existsSync(DATA_PATH)) {
  console.error(`mock-api: the data file does not exist: ${DATA_PATH}`);
  process.exit(1);
}
const DATA = JSON.parse(readFileSync(DATA_PATH, "utf-8"));
if (SNAPSHOT_PATH) {
  console.log(`mock-api: serving the LIVE SNAPSHOT ${DATA_PATH}`);
} else {
  console.log(`mock-api: serving the committed capture ${DATA_PATH}`);
}

// Lineages live in a separate JSON file (generated from packages/db seed-data.ts
// at seed time). Optional so older builds without lineages still work.
//
// A LIVE SNAPSHOT carries its own lineages, in `DATA.lineages`. When the
// snapshot is present it is used, so the build renders the lineages the
// live API actually has rather than the committed CI capture's -- which
// is the whole point of fetching a snapshot instead of using the
// committed file.
const LINEAGES_DATA_PATH = SNAPSHOT_PATH
  ? null
  : join(__dirname, "mock-api-lineages.json");
const HAS_LINEAGES = LINEAGES_DATA_PATH
  ? existsSync(LINEAGES_DATA_PATH)
  : Boolean(DATA.lineages?.list?.lineages);
const LINEAGES_DATA = LINEAGES_DATA_PATH
  ? JSON.parse(readFileSync(LINEAGES_DATA_PATH, "utf-8"))
  : (DATA.lineages ?? { list: null, details: {} });

const LIST = DATA.list ?? [];

// The RECIPES feed.
//
// WHY IT IS HERE
// --------------
// `recipes/index.astro` fetches GET /api/recipes at build time. The
// mock did NOT serve that route, so the fetch fell through to the
// mock's 404 fallback, `res.ok` was false, and the page's catch block
// set `feedFailed = true`.
//
// The result was a page that said "The recipe list could not be
// loaded" -- which is TRUE, but it replaced a page that said "No
// recipes published yet", which is also true (the catalogue really is
// empty). Neither is wrong, but the first describes a failure that
// does not exist: the build simply asked a mock that had no such
// route.
//
// So the mock serves the route now, and the build can see the real
// (empty) catalogue. The page says "No recipes published yet" again,
// and it says it for the RIGHT reason.
//
// The shape is the API's: apps/api/src/routes/recipes.ts.
const RECIPES = DATA.recipes ?? { recipes: [], total: 0 };

// ─── WP-C4: the "Influenced" / "Resembles" rule ────────────────────────
//
// The mock must produce the SAME relation the real API produces, or a
// build against the mock bakes wording the live API never emits.
//
// The rule (apps/api/src/routes/lineages.ts, `threadRelationFor`):
// "Influenced" only where a source states the transmission; otherwise
// "Resembles", or tentative. A role that asserts SIMILARITY is never
// "Influenced", whatever its confidence.
//
// The capture on disk predates the `relation` field, so it is DERIVED
// here. When the live API ships the field, the derived value and the
// served value agree — and a snapshot that already carries `relation`
// is passed through untouched.
const SIMILARITY_ROLES = new Set([
  "cousin",
  "technique_relative",
  "ingredient_relative",
  "parallel_evolution",
]);

const DIRECTIONAL_ROLES = new Set([
  "ancestor",
  "descendant",
  "regional_variant",
  "adaptation",
  "fusion",
  "diaspora_adaptation",
  "trade_route_spread",
  "colonial_spread",
  "migration",
  "possible_influence",
]);

function deriveRelation(role, confidence) {
  if (SIMILARITY_ROLES.has(role)) {
    return {
      kind: "resembles",
      label: "Resembles",
      reason:
        confidence === "parallel_evolution" ? "parallel development" : null,
    };
  }
  if (
    DIRECTIONAL_ROLES.has(role) &&
    (confidence === "documented" || confidence === "likely")
  ) {
    return { kind: "influenced", label: "Influenced", reason: null };
  }
  return { kind: "tentative", label: "Possibly related", reason: null };
}

/**
 * The mock's places, indexed by name, so a source page's place links
 * resolve to the same slug the place pages use.
 */
function mockPlaceByName(name) {
  if (!name) return null;
  const list = PLACES?.places ?? [];
  const hit = list.find((pl) => pl && pl.name === name);
  if (!hit) return null;
  return {
    slug: hit.slug ?? null,
    // The mock's places carry no geo entity id, and the page does not
    // need one — the slug is what the link is built from.
    geoEntityId: null,
  };
}

/**
 * Collect the sources the mock knows about, from the claims in the
 * lineage details.
 *
 * WP-C4: a source supports a claim, and a claim is a journey beat.
 * The mock's capture does not carry the claims yet (the capture
 * predates them), so this normally returns nothing — and an empty
 * list is the honest answer. When the capture DOES carry claims, the
 * sources appear without anyone hand-maintaining a list.
 */
function collectMockSources() {
  const byId = new Map();

  for (const detail of Object.values(LINEAGES_DATA.details ?? {})) {
    for (const claim of detail.claims ?? []) {
      const src = claim.source;
      // The claim's source must carry an id for the source page to be
      // reachable. A source without one is a title and nothing more.
      if (!src?.id) continue;

      let entry = byId.get(src.id);
      if (!entry) {
        entry = {
          summary: {
            id: src.id,
            title: src.title,
            sourceType: src.sourceType,
            authors: [],
            year: null,
            publisher: null,
            url: src.url,
            archiveName: null,
            archiveCatalogId: null,
            doi: null,
            isbn: null,
            citationText: src.citationText,
            language: "en",
            reliability: src.reliability,
            supportCount: 0,
          },
          supportedDishes: [],
          supportedPlaces: [],
        };
        byId.set(src.id, entry);
      }

      const dish = claim.dish ?? {};
      let dishEntry = entry.supportedDishes.find((d) => d.slug === dish.slug);
      if (!dishEntry) {
        dishEntry = {
          dishId: dish.slug,
          slug: dish.slug,
          name: dish.canonicalName,
          claims: [],
        };
        entry.supportedDishes.push(dishEntry);
        entry.summary.supportCount += 1;
      }
      dishEntry.claims.push({
        beatId: claim.id,
        sequence: claim.sequence,
        title: claim.title,
        label: claim.label,
        placeName: claim.placeName,
        yearApprox: claim.yearApprox,
        dateLabel: claim.dateLabel,
        confidence: claim.confidence,
        evidenceKind: claim.evidenceKind,
      });

      // The place's slug comes from the mock's places data, so the
      // source page's place links point at the SAME place page the
      // rest of the site links to. A place the mock knows gets its
      // real slug; a historical region with no geo entity stays
      // unlinked, which is the honest answer.
      const known = mockPlaceByName(claim.placeName);
      const place = entry.supportedPlaces.find(
        (pl) => pl.name === claim.placeName,
      );
      if (place) {
        place.claimCount += 1;
      } else {
        entry.supportedPlaces.push({
          name: claim.placeName,
          claimCount: 1,
          slug: known?.slug ?? null,
          geoEntityId: known?.geoEntityId ?? null,
        });
      }
    }
  }

  return [...byId.values()];
}

function withRelation(detail) {
  if (!detail || typeof detail !== "object") return detail;
  const groups = Array.isArray(detail.groupedDishes)
    ? detail.groupedDishes.map((g) => ({
        ...g,
        dishes: Array.isArray(g.dishes)
          ? g.dishes.map((d) => ({
              ...d,
              relation: d.relation ?? deriveRelation(d.role, d.confidenceLevel),
            }))
          : g.dishes,
      }))
    : detail.groupedDishes;
  return {
    ...detail,
    groupedDishes: groups,
    // WP-C4: the claims. A capture that predates them has none, and
    // the page renders its empty state rather than inventing them.
    claims: Array.isArray(detail.claims) ? detail.claims : [],
    // WP-V4 STEP 4: THE STORY.
    //
    // The steps and the connections between them, derived the way
    // the API derives them, so a build against the mock and a build
    // against the API render the SAME PAGE.
    ...deriveThreadStory(groups, detail),
  };
}

// ─── THE THREAD'S STORY: THE STEPS, AND THE LINES BETWEEN THEM ──────────
//
// THE STEPS ARE THE THREAD'S DISHES, IN THE EDGES' ORDER.
//
// The API orders the edges by `sortOrder` DESC, then by name. The
// capture's groups are already in that order (the capture was taken
// from the API), so flattening the groups preserves it -- and the
// order is the EDITORIAL order, which is what the story walks.
//
// The step's POINT comes from the capture's dish map, the same source
// the API reads `dishes.origin_location` from. A dish that is not in
// the map has no coordinate, and its step says so.
//
// THE LINES COME FROM THE CAPTURE'S CONNECTIONS.
//
// The capture's connections are dish-to-dish relations with both
// endpoints' coordinates, and each one says whether it rests on a
// source. A relation between two dishes of THIS thread that rests on
// a source is a recorded movement, and it is the ONLY thing that gets
// a line -- exactly as the API decides it.
function deriveThreadStory(groups, _detail) {
  const dishes = [];
  for (const group of Array.isArray(groups) ? groups : []) {
    for (const dish of Array.isArray(group.dishes) ? group.dishes : []) {
      dishes.push(dish);
    }
  }

  // THE ORDER IS THE EDGES' ORDER, NOT THE GROUPS' ORDER.
  //
  // The API's steps are the `dish_lineages` EDGES, ordered by
  // `sortOrder DESC, canonicalName` -- across every role. The
  // capture's GROUPS are those same edges bucketed BY ROLE, so
  // flattening the groups in group order gives a DIFFERENT order
  // whenever the roles' sort orders interleave.
  //
  // It does, for the shipped capture: "Curry and Spiced Stew" has
  // Tom Yum (sortOrder 1) in the cousins group and Laksa (2) and
  // Kimchi Jjigae (4) in the groups after it -- so the group order
  // puts Tom Yum before Laksa and Kimchi, and the edge order puts
  // it last.
  //
  // The two orders mean two different stories: different step
  // numbers, and a different set of NEIGHBOURING pairs -- which is
  // exactly which pairs the page says have no recorded movement. So
  // the mock sorts the way the API sorts.
  dishes.sort((a, b) => {
    const aSort = typeof a.sortOrder === "number" ? a.sortOrder : 0;
    const bSort = typeof b.sortOrder === "number" ? b.sortOrder : 0;
    if (bSort !== aSort) return bSort - aSort;
    // The API's tie-break is the canonical name, and the collation
    // is pinned to "C" -- so the comparison is by CODE POINT, never
    // by `localeCompare` (which consults the locale's rules).
    const aName = String(a.canonicalName ?? "");
    const bName = String(b.canonicalName ?? "");
    if (aName < bName) return -1;
    if (aName > bName) return 1;
    return 0;
  });

  // THE DISH'S POINT, from the capture's map.
  //
  // THE NORMALISED `MAP`, NOT `DATA.map`.
  //
  // `DATA.map` has TWO shapes: the committed capture holds a FLAT
  // ARRAY of dish records, and the live snapshot holds the API's shape
  // -- an OBJECT with `dishes` inside it. `MAP` (above) is the one
  // place that normalises the two, and it is the list every other
  // reader uses.
  //
  // Reading `DATA.map` here directly is the bug this replaces: with
  // the snapshot, `Array.isArray(DATA.map)` is FALSE, the loop reads
  // NO points, every step claims to have no coordinate, and the
  // thread page renders with no map marks and no small multiples at
  // all -- while the local mock build, which uses the capture, is
  // green. So the page was correct against one data source and empty
  // against the other, and only the PRODUCTION build found it.
  const points = new Map();
  for (const item of MAP) {
    if (!item || typeof item.slug !== "string") continue;
    points.set(item.slug, {
      lat: item.lat ?? null,
      lng: item.lng ?? null,
      placeName: item.region?.name ?? null,
    });
  }

  const steps = dishes.map((dish, index) => {
    const point = points.get(dish.slug) ?? null;
    const lat = point?.lat ?? null;
    const lng = point?.lng ?? null;
    return {
      number: index + 1,
      id: dish.id,
      slug: dish.slug,
      canonicalName: dish.canonicalName,
      shortDescription: dish.shortDescription ?? null,
      originName: dish.originName ?? point?.placeName ?? null,
      lat,
      lng,
      locationStatus:
        lat !== null && lng !== null
          ? "located"
          : (dish.originName ?? point?.placeName)
            ? "named_only"
            : "unknown",
      role: dish.role,
      explanation: dish.explanation ?? null,
      changedElements: Array.isArray(dish.changedElements)
        ? dish.changedElements
        : [],
      confidenceLevel: dish.confidenceLevel,
      relation:
        dish.relation ?? deriveRelation(dish.role, dish.confidenceLevel),
    };
  });

  // THE LINES: every sourced relation between two dishes of THIS
  // thread, and the NEIGHBOURING pairs always.
  //
  // The neighbours get an entry whatever happens, so the page can say
  // for each step the reader walks past whether anything is recorded
  // between it and the next one.
  const connections = [];
  const seenPairs = new Set();
  const list = Array.isArray(DATA.connections?.connections)
    ? DATA.connections.connections
    : [];
  for (const relation of list) {
    if (!relation || relation.hasSource !== true) continue;
    const from = steps.find((st) => st.slug === relation.from?.slug);
    const to = steps.find((st) => st.slug === relation.to?.slug);
    if (!from || !to) continue;
    const pairKey = [from.number, to.number].sort((a, b) => a - b).join("-");
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);
    const forward = from.number < to.number;
    connections.push({
      fromNumber: from.number,
      toNumber: to.number,
      status: "recorded",
      adjacent: Math.abs(from.number - to.number) === 1,
      movement: {
        id: relation.id,
        relationship: relation.relationship,
        relationshipName: relation.relationshipName,
        reason: relation.reason ?? null,
        strength: relation.strength,
        directed: relation.directionKnown === true,
        direction: forward ? "forward" : "backward",
      },
    });
  }
  for (let index = 0; index < steps.length - 1; index += 1) {
    const step = steps[index];
    const next = steps[index + 1];
    const already = connections.find(
      (c) =>
        (c.fromNumber === step.number && c.toNumber === next.number) ||
        (c.fromNumber === next.number && c.toNumber === step.number),
    );
    if (already) {
      already.adjacent = true;
      continue;
    }
    connections.push({
      fromNumber: step.number,
      toNumber: next.number,
      status: "no_recorded_movement",
      adjacent: true,
      movement: null,
    });
  }
  connections.sort((a, b) => a.fromNumber - b.fromNumber);

  return { steps, connections };
}

// PR 4 — the EDITORIAL CONTENT TYPE, for the mock.
//
// The fixture is a capture from 2026-11-02, before `content_type`
// existed as a column, so the dishes in it carry no content type.
// The eight VERIFIED DRINKS are named here explicitly, so the mock
// can honour the same rule the API does: the Startpage features no
// drinks.
//
// This is a MOCK. It does not decide what is a drink -- the API does,
// from the `content_type` column that migration 0049 adds. The list
// here is the same eight the verification produced, kept in one
// place so the mock and the API cannot quietly disagree.
const MOCK_DRINKS = new Set([
  "lassi",
  "buttermilk-koldskal",
  "ayran",
  "kefir",
  "kombucha",
  "malt",
  "sherbet",
  "sorbet",
]);

/** The editorial content type for a fixture dish. */
function mockContentType(d) {
  return MOCK_DRINKS.has(d.slug) ? "drink" : "dish";
}

// The MAP data — the plotted dishes.
//
// TWO SHAPES, ONE SOURCE
// The committed CI capture stores `map` as a flat ARRAY of dishes. The
// LIVE SNAPSHOT stores it as the API's own envelope: `{ dishes, count }`.
// The mock serves the live shape at the route, so the array must be
// unwrapped here — otherwise `MAP` is an object, the route returns
// `{ dishes: { dishes: [...] } }`, and every consumer that does
// `for (const d of response.dishes)` throws "object is not iterable".
//
// The snapshot's shape is the API's shape, so the API's shape wins; the
// committed capture's flat array is the legacy shape and is normalised
// into it.
const MAP_RAW = DATA.map ?? [];
const MAP = Array.isArray(MAP_RAW) ? MAP_RAW : (MAP_RAW.dishes ?? []);
const MAP_VARIATION_PINS = Array.isArray(MAP_RAW)
  ? []
  : (MAP_RAW.variationPins ?? []);
const DETAILS = DATA.details ?? {};

/**
 * THE DISH'S OWN NAMES -- the endonym in its own script, the exonym
 * English gives it, and the romanization.
 *
 * The capture holds them per dish in `details[].names`, with the
 * `kind` and the `script` beside each one. The API's `q` searches all
 * three kinds, so the mock must offer all three too.
 *
 * This is a function rather than a map because the DETAILS are read
 * from the capture at start-up and the names are looked up per dish
 * during a filter -- a map would be one more thing to keep in step
 * with the capture, for no gain.
 */
/**
 * THE PLACE'S EVIDENCE STATUS -- `unevidenced`, `provisional` or
 * `evidenced`, or null when the dish has no published place claim.
 *
 * The API reads it from `dish_place_associations`, on the dish's own
 * `origin_geo_id`, with only the PUBLISHED rows. The capture holds the
 * same thing in the ATLAS data: each dish's `placesAndTraditions`,
 * with the place's `entityId`, its `entityKind` and its `evidence`.
 *
 * The origin's own row is the one that matters -- it is the place the
 * dish's record names, and the place a card would print. A dish whose
 * origin has no row in the atlas has no published place claim, so its
 * card shows no place.
 *
 * The capture says 100 unevidenced and 3 evidenced, which is what the
 * live database says too. The mock therefore shows a place on very
 * few cards -- and that is the TRUTH, not a fixture artefact.
 */
function mockOriginEvidenceStatus(slug) {
  const atlas = ATLAS[slug];
  if (!atlas) return null;
  const originId = (DETAILS[slug]?.origin ?? {}).id ?? null;
  if (!originId) return null;
  const places = atlas.placesAndTraditions ?? [];
  // The row on the dish's OWN origin, and only a PLACE row: a
  // community is a people, not a place.
  const row = places.find(
    (p) => p?.entityKind === "place" && p?.entityId === originId,
  );
  if (!row) return null;
  const status = (row.evidence ?? {}).status;
  if (
    status === "unevidenced" ||
    status === "provisional" ||
    status === "evidenced"
  ) {
    return status;
  }
  return null;
}

/**
 * THE ORIGIN'S ISO CODE -- the dish's origin country, as the code the
 * site's own language map is keyed by.
 */
function mockOriginIsoCode(slug) {
  return DETAILS[slug]?.origin?.isoCode ?? null;
}

/**
 * THE DISH'S OWN NAMES -- the endonym in its own script, the exonym
 * English gives it, and the romanization.
 *
 * The API gathers them in the list query, so the browse page's search
 * can match them and its card can show the native one, without
 * fetching a detail per dish. The mock answers the same way.
 */
function mockNames(slug) {
  const names = DETAILS[slug]?.names;
  if (!Array.isArray(names)) return [];
  return names
    .filter(
      (n) =>
        n &&
        typeof n.name === "string" &&
        n.name.length > 0 &&
        (n.kind === "endonym" ||
          n.kind === "exonym" ||
          n.kind === "romanization"),
    )
    .map((n) => ({
      language: n.language ?? "",
      script: n.script ?? null,
      name: n.name,
      kind: n.kind ?? "endonym",
      isPrimary: Boolean(n.isPrimary),
    }))
    .sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
      const byLang = a.language.localeCompare(b.language);
      if (byLang !== 0) return byLang;
      return a.name.localeCompare(b.name);
    });
}

function mockNamesFor(slug) {
  const names = DETAILS[slug]?.names;
  if (!Array.isArray(names)) return [];
  return names
    .filter((n) => n && typeof n.name === "string" && n.name.length > 0)
    .filter(
      (n) =>
        n.kind === "endonym" ||
        n.kind === "exonym" ||
        n.kind === "romanization",
    )
    .flatMap((n) => (n.regionLabel ? [n.name, n.regionLabel] : [n.name]));
}

function mockCourse(d) {
  if (d?.courseSlug) {
    return {
      courseSlug: d.courseSlug,
      courseName: d.courseName ?? d.courseSlug,
    };
  }
  const dims = DETAILS[d?.slug]?.dimensions;
  if (Array.isArray(dims)) {
    const course = dims.find(
      (x) => x && x.vocabulary === "course" && typeof x.slug === "string",
    );
    if (course) {
      return {
        courseSlug: course.slug,
        courseName: course.name ?? course.slug,
      };
    }
  }
  return { courseSlug: null, courseName: null };
}

function mockSensory(d) {
  if (d?.sensory) return d.sensory;
  const sp = DETAILS[d?.slug]?.sensoryProfile;
  if (!sp) return null;
  const flavorTags = Array.isArray(sp.flavorTags) ? sp.flavorTags : [];
  const heatLevel = sp.heatLevel ?? null;
  const textureTags = Array.isArray(sp.textureTags) ? sp.textureTags : [];
  if (!flavorTags.length && !heatLevel && !textureTags.length) return null;
  return { flavorTags, heatLevel, textureTags };
}

function mockServing(d) {
  if (d?.serving) return d.serving;
  const svp = DETAILS[d?.slug]?.servingProfile;
  if (!svp) return null;
  const servingTemp = svp.servingTemp ?? null;
  const servingFormat = svp.servingFormat ?? null;
  const mealTimings = Array.isArray(svp.mealTimings) ? svp.mealTimings : [];
  if (!servingTemp && !servingFormat && !mealTimings.length) return null;
  return { servingTemp, servingFormat, mealTimings };
}
// The ATLAS data — the three concepts per dish (ADR-004), captured
// alongside the dish details. The atlas route is a DIFFERENT path from
// the dish detail, so it needs its own capture and its own store.
const ATLAS = DATA.atlas ?? {};
// The DEPTH data — the five depth sections per dish: culture, venues,
// the name trail, the stories and the anatomy.
//
// It needs its own capture and its own store for the same reason the
// atlas does: the depth route is a DIFFERENT path from the dish detail.
//
// The depth sections are NOT optional. The dish page renders them, and
// when the fetch fails it renders NOTHING and carries on -- so a missing
// depth block is indistinguishable from a dish that has no depth. The
// fetcher therefore fails closed on a broken depth route, and the mock
// serves what the snapshot carries.
/*
   THE DEPTH FIXTURE.

   The committed capture carries no `depth` key, so every dish's depth
   fetch 404s in a mock build and the Culture and anatomy sections
   render NOTHING -- and a section that renders nothing cannot be
   verified.

   So a FIXTURE file sits beside the capture, and the mock serves it
   when the capture has no depth of its own.

   THE DATA WINS, WHOLE. The live build runs this same mock on a fresh
   snapshot, and that snapshot carries every dish's real depth. The
   fixture used to be spread OVER it, so five live pages (nasi goreng,
   Chongqing hot pot, bulgur, moussaka, ramen) showed invented culture
   notes, an invented quotation and invented sources in place of the
   database's. A dish the snapshot has no depth for stays empty: it is
   never filled from the fixture.
*/
const DEPTH_FIXTURE_PATH = join(__dirname, "mock-depth-fixture.json");
const DEPTH_FIXTURE = existsSync(DEPTH_FIXTURE_PATH)
  ? JSON.parse(readFileSync(DEPTH_FIXTURE_PATH, "utf-8"))
  : {};
const DEPTH = DATA.depth ?? DEPTH_FIXTURE;
// The DEFINED COUNTS — the site-wide numbers, each with its definition.
//
// THE COUNTS ARE DERIVED, NOT COPIED.
//
// The capture used to carry a hand-maintained `counts` block. It went
// stale the moment the capture was refreshed: the capture's own data
// said 180 places and 108 communities, while the copied block still
// said 0 and 0.
//
// WHY A STALE ZERO IS WORSE THAN A STALE NUMBER. A stale non-zero
// prints a wrong figure. A stale ZERO does not print at all —
// `AtlasHeroKpi.astro` renders a metric only when its value is
// non-zero, so a zero SILENTLY DROPS the metric instead of showing a
// wrong one. The failure is invisible.
//
// WHAT IT COST, HONESTLY. As shipped, the two live consumers of these
// counts read only `dishes` and `families`, which were never stale, so
// no page shipped a wrong number and no metric was actually dropped:
// `AtlasHeroKpi.astro` is not mounted anywhere, and the homepage reads
// `counts.dishes` and `counts.families` only. The defect was a trap,
// not a visible outage — the moment anyone mounts the KPI band or adds
// a place/community figure, the zeroes would have silently swallowed
// two real numbers (180 and 108) that the catalogue has.
//
// A copied number can disagree with the data it describes. A derived
// number cannot. So the counts below are computed from the capture
// with the SAME semantics the live route uses
// (`apps/api/src/routes/atlas-counts.ts`):
//
//   * places      = count(DISTINCT entity_id) where kind = 'place'
//   * communities = count(DISTINCT entity_id) where kind = 'community'
//   * connections = the distinct UNDIRECTED pairs, normalised the way
//                   the route normalises them (LEAST/GREATEST), so a
//                   symmetric pair counts once, not twice.
//
// ENTITY IDENTITY, NOT NAMES. The live route counts `entity_id`. Two
// distinct entities may share a NAME — the catalogue has two "China"
// and two "Luxembourg" — so counting names would report 178 places
// where the live API reports 180.
//
// The captured `counts` block is kept as a FALLBACK for the metrics
// the capture cannot reproduce (the dimension-table counts: families,
// techniques, courses, contexts, and the published claims). It is
// never allowed to OVERRIDE a derived number.
//
// THE ASSIGNMENT IS BELOW, AFTER `CONNECTIONS`. The derivation reads
// `CONNECTIONS`, and a `const` cannot be read before its declaration
// is evaluated — calling `deriveCounts()` here would throw
// "Cannot access 'CONNECTIONS' before initialization".

// The PLACES — the places with published associations. The place page's
// static paths come from this list, so without it the build produces no
// /place/* pages at all.
const PLACES = DATA.places ?? null;

// The map's connections. Without them the mock's map would draw no
// edges at all, and the SSG build would bake an empty map.
const CONNECTIONS = DATA.connections ?? null;

// THE DERIVED COUNTS.
//
// The live route (`apps/api/src/routes/atlas-counts.ts`) computes every
// count with SQL over the PUBLISHED dishes and the same predicates the
// atlas route serves with. The mock cannot run SQL, but the capture
// already holds the result of those predicates: the `atlas` block is
// the per-dish VISIBLE associations, and the `connections` block is
// the active relation pairs.
//
// So the mock reproduces the route's semantics over that capture:
//
//   places      = DISTINCT entity_id where entity_kind = 'place'
//   communities = DISTINCT entity_id where entity_kind = 'community'
//   connections = DISTINCT UNDIRECTED pairs
//
// THE CONNECTIONS NORMALISATION. The live route counts a pair once,
// normalising with LEAST/GREATEST, because a symmetric relation stored
// in both directions is ONE connection, not two. The capture's
// `connections` block carries a `byRelationship` histogram but the
// pairs themselves are what matter, so the pairs are normalised here
// the same way.
//
// THE DISH COUNT. The route counts published dishes. The capture's
// `list` holds the published dishes, so the count is its length —
// but only if the list is the whole catalogue, which `mapMeta` records.
function deriveCounts() {
  const captured = DATA.counts ?? null;
  if (!captured) return null;

  const counts = { ...(captured.counts ?? {}) };
  const definitions = captured.definitions ?? {};

  // The distinct entities, by identity rather than by name.
  const placeIds = new Set();
  const communityIds = new Set();
  for (const entry of Object.values(ATLAS)) {
    for (const assoc of entry?.placesAndTraditions ?? []) {
      const id = assoc?.entityId;
      if (!id) continue;
      if (assoc?.entityKind === "place") placeIds.add(id);
      else if (assoc?.entityKind === "community") communityIds.add(id);
    }
  }

  // A derived number always wins over a copied one: the copied one is
  // the thing that went stale.
  if (placeIds.size > 0) counts.places = placeIds.size;
  if (communityIds.size > 0) counts.communities = communityIds.size;

  // The dish count, when the capture says how many there are.
  const published = DATA.mapMeta?.totalPublished;
  if (typeof published === "number" && published > 0) counts.dishes = published;

  // The distinct undirected pairs.
  //
  // THE ENDPOINT KEY. The capture identifies an endpoint by its dish
  // SLUG (`from.slug` / `to.slug`), not by a uuid — the capture is
  // built for the web, which addresses dishes by slug. The `id` is
  // tried first so a capture that does carry uuids still works.
  //
  // THE RELATIONSHIP IS PART OF THE KEY. The live route groups by
  // `(a, b, relation_type)`, so two relations between the same two
  // dishes are TWO connections. The capture agrees: 82 connections
  // over 78 distinct dish pairs, because four pairs are connected
  // twice under different relationship types.
  const pairs = new Set();
  const connList = Array.isArray(CONNECTIONS)
    ? CONNECTIONS
    : (CONNECTIONS?.connections ?? []);
  for (const conn of connList) {
    const from = conn?.from?.id ?? conn?.from?.slug ?? conn?.fromDishId;
    const to = conn?.to?.id ?? conn?.to?.slug ?? conn?.toDishId;
    const type =
      conn?.relationship ?? conn?.relationType ?? conn?.relation_type;
    if (!from || !to) continue;
    const [a, b] = String(from) < String(to) ? [from, to] : [to, from];
    pairs.add(`${a}|${b}|${type ?? ""}`);
  }
  if (pairs.size > 0) counts.connections = pairs.size;

  return { counts, definitions };
}

/*
   THE ATLAS'S PLACES -- derived from the capture.

   The live route (`apps/api/src/routes/atlas-places.ts`) answers
   `GET /api/atlas/places` in ONE query: each place with its
   centroid, its evidence state and its families, through the same
   visibility function the rest of the API uses.

   The mock cannot run SQL, but the capture holds the same facts, in
   three blocks:

     * `places`   -- each place's name, local name, ISO code and
                     entity type, and its dish and relationship counts.
     * `atlas`    -- each dish's VISIBLE place associations, each with
                     its evidence state and its food families.
     * `map`      -- each mapped dish's coordinates and its region.

   So the mock derives the same rows from the same capture:

     * A PLACE is one of the capture's `places` entries.
     * Its DISHES and its EVIDENCE come from the `atlas` block: the
       associations that name the place, and the BEST evidence among
       them (the same ranking the route's CASE expression uses).
     * Its FAMILIES come from the `atlas` block's family dimension,
       for the dishes associated with it.
     * Its CENTROID is NULL. The capture does not carry one, and the
       route returns null for nearly every place too.

   NEVER BORROW A DISH'S POINT HERE. This function did: the first mapped
   dish of a place gave it its coordinates. The production build reads
   this mock, so the live atlas pinned Spain, Cuba and Venezuela on Lima
   and the United States on Hong Kong. The page puts each mark in its
   place itself (`src/lib/placePins.ts`).
*/
function deriveAtlasPlaces() {
  const placeList = PLACES?.places;
  if (!Array.isArray(placeList) || placeList.length === 0) return null;

  const atlasBlock = DATA.atlas ?? {};
  // THE NORMALISED `MAP` -- the same list, in either shape's data.
  const mapList = MAP;

  // The evidence and families, per place, from the visible
  // associations.
  const byPlace = new Map();
  const EVIDENCE_RANK = {
    evidenced: 4,
    provisional: 3,
    research_pending: 2,
    unevidenced: 1,
  };
  const EVIDENCE_BY_RANK = {
    4: "evidenced",
    3: "provisional",
    2: "research_pending",
    1: "unevidenced",
  };

  // Per-dish spectrum and divergence lookup from LIST / MAP
  const spectrumByDish = new Map();
  for (const item of LIST) {
    if (!item?.slug) continue;
    spectrumByDish.set(item.slug, {
      flavorTags: Array.isArray(item.flavorTags) ? item.flavorTags : [],
      heatLevel: typeof item.heatLevel === "string" ? item.heatLevel : null,
      divergenceTier:
        typeof item.divergenceTier === "number" ? item.divergenceTier : null,
    });
  }
  for (const item of mapList) {
    if (!item?.slug) continue;
    const prev = spectrumByDish.get(item.slug) ?? {
      flavorTags: [],
      heatLevel: null,
      divergenceTier: null,
    };
    if (typeof item.divergenceTier === "number") {
      prev.divergenceTier = item.divergenceTier;
    }
    spectrumByDish.set(item.slug, prev);
  }

  for (const entry of Object.values(atlasBlock)) {
    const dishSlug = entry?.dish?.slug;
    const families = entry?.foodFamilies?.family ?? [];
    const dishSpec = dishSlug ? spectrumByDish.get(dishSlug) : null;
    for (const association of entry?.placesAndTraditions ?? []) {
      // A COMMUNITY is a people or a practice, not a place. The route
      // reads `entity_kind = 'place'` only.
      if (association?.entityKind !== "place") continue;
      const key = association.name;
      if (!key) continue;
      let row = byPlace.get(key);
      if (!row) {
        row = {
          rank: 0,
          dishes: new Set(),
          families: new Set(),
          flavors: new Set(),
          heatLevels: new Set(),
          divergenceTiers: new Set(),
          isoCode: association.isoCode ?? null,
          entityType: association.placeEntityType ?? "country",
        };
        byPlace.set(key, row);
      }
      row.dishes.add(dishSlug);
      for (const family of families) {
        if (family?.slug) row.families.add(family.slug);
      }
      if (dishSpec) {
        for (const tag of dishSpec.flavorTags) row.flavors.add(tag);
        if (dishSpec.heatLevel) row.heatLevels.add(dishSpec.heatLevel);
        if (dishSpec.divergenceTier !== null) {
          row.divergenceTiers.add(dishSpec.divergenceTier);
        }
      }
      const rank = EVIDENCE_RANK[association?.evidence?.status] ?? 1;
      if (rank > row.rank) row.rank = rank;
    }
  }

  const places = [];
  for (const place of placeList) {
    const row = byPlace.get(place.name);
    places.push({
      id: place.slug,
      name: place.name,
      localName: place.localName ?? null,
      isoCode: place.isoCode ?? null,
      entityType: place.entityType ?? "country",
      // No centroid in the capture, and never a dish's point instead.
      lat: null,
      lng: null,
      dishes: place.dishes ?? row?.dishes.size ?? 0,
      relationshipTypes: place.relationshipTypes ?? 0,
      evidence: EVIDENCE_BY_RANK[row?.rank ?? 1] ?? "unevidenced",
      families: [...(row?.families ?? [])].sort(),
      flavors: [...(row?.flavors ?? [])].sort(),
      heatLevels: [...(row?.heatLevels ?? [])].sort(),
      divergenceTiers: [...(row?.divergenceTiers ?? [])].sort((a, b) => a - b),
    });
  }

  // The order the route uses: by name, code point.
  places.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  return { places, count: places.length };
}

// The derived counts, assigned HERE — after `CONNECTIONS` is initialised.
// See the note above the declaration.
const COUNTS = deriveCounts();

// THE PUBLISHED INGREDIENTS, as the live API gave them out: each with its
// researched page and its drawing. A live snapshot carries them.
const PUBLISHED_INGREDIENTS = DATA.ingredients?.details ?? {};

// SAMPLE pages, for the committed capture ONLY, so that CI builds a
// researched page. A live snapshot never gets one: this server also feeds
// the production build, and a sample text must not reach a reader.
const INGREDIENT_SAMPLES = SNAPSHOT_PATH
  ? {}
  : JSON.parse(
      readFileSync(
        new URL("./mock-ingredient-pages.json", import.meta.url),
        "utf8",
      ),
    ).pages;

// Ingredient encyclopedia stubs derived from dish detail payloads so
// /ingredients and /ingredients/:slug SSG work offline in CI.
const INGREDIENTS = (() => {
  const bySlug = new Map();
  for (const detail of Object.values(DETAILS)) {
    const list = detail?.ingredients ?? [];
    for (const ing of list) {
      if (!ing?.slug) continue;
      const prev = bySlug.get(ing.slug);
      bySlug.set(ing.slug, {
        slug: ing.slug,
        canonicalName: ing.name ?? ing.canonicalName ?? ing.slug,
        category: ing.category ?? null,
        dishCount: (prev?.dishCount ?? 0) + 1,
      });
    }
  }
  // A published ingredient keeps its page when no published dish uses it.
  for (const ing of DATA.ingredients?.ingredients ?? []) {
    const derived = bySlug.get(ing.slug);
    bySlug.set(ing.slug, {
      ...ing,
      dishCount: derived?.dishCount ?? ing.dishCount ?? 0,
    });
  }
  if (bySlug.size === 0) {
    bySlug.set("eggplant", {
      slug: "eggplant",
      canonicalName: "Eggplant",
      category: "vegetable",
      dishCount: 1,
    });
  }
  return [...bySlug.values()].sort((a, b) =>
    a.canonicalName.localeCompare(b.canonicalName),
  );
})();

// Pagination fixture list: production GET /api/dishes caps limit at 100 and
// uses offset. This padded list is served only when the request asks for it
// (`X-Gustale-Fixture: pagination`) so normal SSG / homepage catalogs stay
// on the real captured snapshot. A unique familySlug appears only after the
// first page — used by validate-build to prove family fallback pagination.
export const LATE_PAGE_FAMILY_SLUG = "late-page-family";

// The relationship labels, the same wording as the API's. The mock and
// the API must not drift, or the mock shows different group headings
// than the live site does.
const RELATIONSHIP_LABELS = {
  historical_emergence: "Historical emergence",
  established_tradition: "Established tradition",
  regional_adaptation: "Regional adaptation",
  later_introduction: "Later introduction",
  earliest_documentation: "Earliest documentation",
  legacy_unreviewed: "Unreviewed legacy association",
};
const DISH_LIST_PAGE_LIMIT = 100;

/**
 * THE PAGINATION FIXTURE -- a family that is only on the second page.
 *
 * WHY IT IS INSERTED AFTER THE SORT
 * ----------------------------------
 *
 * The fixture proves one thing: that the API's OFFSET PAGING reaches a
 * family that the first page does not hold. That is a property of the
 * PAGINATION, not of the order.
 *
 * So the fixture has to land at offset 100 whatever the list's order
 * is -- and the list IS ordered, because the mock sorts by `name_asc`
 * (the API's default) so that a local screenshot shows the order
 * production serves rather than the capture's popularity order.
 *
 * The first version spliced the fixture into the UNSORTED list at
 * index 100, and the sort then moved it to its alphabetical place --
 * "Late Page Family Fixture" sorts under L, so it landed on page ONE.
 * The build gate caught it:
 *
 *     pagination fixture: late family absent from first page
 *     -- late-page-family unexpectedly on offset=0
 *
 * So the fixture is inserted after the sort, at the page boundary,
 * which is the only place the check reads it from.
 */
/**
 * THE FIXTURE ENTRY -- the dish whose family is only on page two.
 */
const PAGINATION_FIXTURE_ENTRY = {
  id: "mock-late-page-family",
  slug: "__late-page-family-dish",
  canonicalName: "Late Page Family Fixture",
  familySlug: LATE_PAGE_FAMILY_SLUG,
  familyName: "Late Page Family",
};

/**
 * INSERTS THE FIXTURE AT THE PAGE BOUNDARY.
 *
 * The insertion index is DISH_LIST_PAGE_LIMIT -- 100 -- which is the
 * first entry of the SECOND page. The check reads offset=100, so the
 * fixture must be in offsets 100..199, and offset 100 is the only
 * place that is true for every list length.
 *
 * It is called AFTER the sort, because the fixture's place in the
 * list is the point: the check reads page two and finds the family
 * there, whichever order the list is in.
 */
function insertPaginationFixture(sortedList) {
  if (!Array.isArray(sortedList) || sortedList.length === 0) {
    return sortedList ?? [];
  }
  const list = sortedList.slice();
  const template = list[0];

  // THE PADDING -- only for a SHORT list.
  //
  // The check reads offset=100, so the list has to be at least 101
  // entries long. A short list is padded to a full page first. The
  // pad entries carry the first dish's family, so they are ordinary
  // dishes as far as the check is concerned -- and they are added
  // AFTER the sort, so they do not change the order of the real ones.
  let pad = 0;
  while (list.length < DISH_LIST_PAGE_LIMIT) {
    pad += 1;
    list.push({
      ...template,
      id: `mock-pad-${pad}`,
      slug: `__pad-${pad}`,
      canonicalName: `Pagination pad ${pad}`,
      familySlug: template.familySlug,
      familyName: template.familyName,
    });
  }

  // The insertion index is DISH_LIST_PAGE_LIMIT -- 100 -- which is the
  // first entry of the SECOND page. The check reads offset=100, so the
  // fixture must be in offsets 100..199, and offset 100 is the only
  // place that is true for every list length.
  list.splice(DISH_LIST_PAGE_LIMIT, 0, {
    ...template,
    ...PAGINATION_FIXTURE_ENTRY,
  });
  return list;
}

// Categories for /family/[slug] getStaticPaths — derived from published list
// familySlug/familyName, plus the late-page fixture family so the page is
// generated via the preferred /api/categories path.
/**
 * THE CODE-POINT COMPARISON -- the order the API's `COLLATE "C"` gives.
 *
 * A comparison by code point is a comparison by the NUMBER the
 * character is, which is the same in every language and on every
 * machine. `localeCompare` is not: it consults the locale's rules, so
 * it puts "Java Rice" after "Javanese fried rice" in one locale and
 * before it in another.
 *
 * The mock compares by code point so that the mock's order and the
 * API's order are the same order, on every machine.
 */
function mockCompareByCodePoint(a, b) {
  const left = [...String(a)];
  const right = [...String(b)];
  const n = Math.min(left.length, right.length);
  for (let i = 0; i < n; i++) {
    const x = left[i].codePointAt(0);
    const y = right[i].codePointAt(0);
    if (x !== y) return x - y;
  }
  return left.length - right.length;
}

// THE COURSE VOCABULARY -- the `categories` rows whose kind is
// 'course-group'. See mock-courses.json for why this is a fixture and
// why no published dish carries one.
const COURSES_PATH = join(__dirname, "mock-courses.json");
const COURSES = existsSync(COURSES_PATH)
  ? (JSON.parse(readFileSync(COURSES_PATH, "utf-8")).categories ?? [])
  : [];

const CATEGORIES = (() => {
  const bySlug = new Map();
  // THE LIVE SNAPSHOT BRINGS THE REAL VOCABULARY, so it goes in first. It was
  // not read, and the list below knows families only: no cuisine and no
  // course had a page under /dishes/category/.
  for (const c of DATA.categories?.categories ?? []) {
    if (c?.slug) bySlug.set(c.slug, c);
  }
  // The committed capture has no vocabulary; the dishes' own records do.
  for (const record of Object.values(DETAILS)) {
    for (const c of record?.categories ?? []) {
      if (!c?.slug || bySlug.has(c.slug)) continue;
      bySlug.set(c.slug, {
        id: c.categoryId ?? `mock-cat-${c.slug}`,
        name: c.name ?? c.slug,
        slug: c.slug,
        parentId: null,
        icon: null,
        description: null,
        kind: c.slug.endsWith("-cuisine") ? "cuisine" : "dish-type",
      });
    }
  }
  for (const d of LIST) {
    if (!d.familySlug || bySlug.has(d.familySlug)) continue;
    bySlug.set(d.familySlug, {
      id: `mock-cat-${d.familySlug}`,
      name: d.familyName ?? d.familySlug,
      slug: d.familySlug,
      parentId: null,
      icon: null,
      description: null,
      // THE CATEGORY'S KIND -- the API projects it, so the mock does.
      // The families the mock derives are the dish-TYPE vocabulary.
      kind: "dish-type",
    });
  }
  if (!bySlug.has(LATE_PAGE_FAMILY_SLUG)) {
    bySlug.set(LATE_PAGE_FAMILY_SLUG, {
      id: `mock-cat-${LATE_PAGE_FAMILY_SLUG}`,
      name: "Late Page Family",
      slug: LATE_PAGE_FAMILY_SLUG,
      parentId: null,
      icon: null,
      description:
        "CI fixture: family discoverable only after the first dishes page.",
      kind: "dish-type",
    });
  }
  // The courses join the same list, with their own kind. A reader
  // asking for the COURSES needs the vocabulary the site holds, and
  // `kind` is how they tell a course from a dish-type.
  for (const c of COURSES) {
    if (!c?.slug || bySlug.has(c.slug)) continue;
    bySlug.set(c.slug, {
      id: c.id ?? `mock-cat-${c.slug}`,
      name: c.name ?? c.slug,
      slug: c.slug,
      parentId: c.parentId ?? null,
      icon: c.icon ?? null,
      description: c.description ?? null,
      kind: "course-group",
    });
  }
  return [...bySlug.values()].sort((a, b) => a.name.localeCompare(b.name));
})();

let PORT = 8742;
for (let i = 2; i < process.argv.length; i++) {
  if (process.argv[i] === "--port" && i + 1 < process.argv.length) {
    PORT = parseInt(process.argv[i + 1], 10);
  } else if (process.argv[i].startsWith("--port=")) {
    PORT = parseInt(process.argv[i].split("=")[1], 10);
  }
}
if (Number.isNaN(PORT) || PORT < 1 || PORT > 65535) PORT = 8742;
const HOST = "0.0.0.0";

// ─── HTTP Server ───────────────────────────────────────────────────────────

/**
 * THE DISH, IN THE LOCALE THAT WAS ASKED FOR.
 *
 * The real API's detail route takes `?language=xx` and answers with
 * both locales: `requestedLocale` is what was asked for, `locale` is
 * what was served. When the dish has a name in that language the two
 * are the same; when it does not, the API serves the English content
 * and the pair says so.
 *
 * The localised dish page reads that pair to show the English-fallback
 * notice, and the ADR makes the notice REQUIRED: a reader who asked
 * for the page in their language and was given English is entitled to
 * know that.
 *
 * So the mock does the same. The capture translates the dish's NAMES
 * and not its body, so the name changes and the body does not -- which
 * is honest about what the capture holds.
 */
function detailInLanguage(detail, language) {
  const asked = (language ?? "").trim().toLowerCase();
  // The mock/snapshot only stores English prose (fetch-live-snapshot.mjs
  // captures `/api/dishes/:slug` in English, which may carry the live API's
  // `translatedLocales` list even though the snapshot has no translated body).
  // So a snapshot/mock response can only honestly serve English prose.
  const hasTranslatedProse = false;
  const translatedLocales = ["en"];
  if (!asked || asked === "en") {
    return {
      ...detail,
      requestedLocale: "en",
      locale: "en",
      translatedLocales,
    };
  }
  const names = Array.isArray(detail.names) ? detail.names : [];
  const match = names.find((n) => (n.language ?? "").toLowerCase() === asked);
  if (!hasTranslatedProse) {
    return {
      ...detail,
      requestedLocale: asked,
      locale: "en",
      translatedLocales,
      dish: match ? { ...detail.dish, name: match.name } : detail.dish,
    };
  }
  return {
    ...detail,
    requestedLocale: asked,
    locale: asked,
    translatedLocales,
    dish: match ? { ...detail.dish, name: match.name } : detail.dish,
  };
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);

  // CORS headers (not strictly needed for Astro SSG, but harmless).
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  // GET /health
  if (url.pathname === "/health") {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ status: "ok" }));
    return;
  }

  // GET /api/categories — flat category list (used by /family/[slug] SSG)
  if (url.pathname === "/api/categories" && req.method === "GET") {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ categories: CATEGORIES }));
    return;
  }

  // GET /api/compare?a=<slug>&b=<slug> — the comparison of two dishes.
  //
  // The comparison island fetches this at RUNTIME, in the browser, so
  // the static build never exercises it. The mock is what makes the
  // contract testable: a build can be green while the island asks for
  // something the API does not serve. The mock derives its answer from
  // the same fixtures the mock already serves -- see mock-compare.mjs
  // for what it can and cannot know.
  //
  // The error cases MIRROR THE API, because an island that handles the
  // API's errors must handle the mock's:
  //   - a missing parameter      → 400
  //   - the same dish twice      → 400
  //   - a slug the catalogue does not carry → 404
  if (url.pathname === "/api/compare" && req.method === "GET") {
    const slugA = url.searchParams.get("a");
    const slugB = url.searchParams.get("b");

    if (!slugA || !slugB) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: "Bad request",
          message: "Give two dish slugs: /api/compare?a=<slug>&b=<slug>",
        }),
      );
      return;
    }

    if (slugA === slugB) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: "Bad request",
          message: "Pick two different dishes to compare",
        }),
      );
      return;
    }

    const comparison = buildComparison({
      slugA,
      slugB,
      LIST,
      ATLAS,
      DETAILS,
      DEPTH,
      LINEAGES: LINEAGES_DATA,
    });

    if (!comparison) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: "Not found",
          message: "No dish with that name",
        }),
      );
      return;
    }

    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(comparison));
    return;
  }

  // GET /api/taxonomy/family/:slug — a family's taxonomy.
  //
  // Mirrors apps/api/src/routes/taxonomy-family.ts. The mock resolves the
  // slug against the family dimension only (the capture's `familySlug`),
  // so the dimension is always "family"; the other four dimensions are
  // not carried in the capture.
  //
  // The response shape MUST match the real API exactly, because the
  // home page reads `family.name` and `counts.dishes` from it.
  const taxonomyFamilyMatch = url.pathname.match(
    /^\/api\/taxonomy\/family\/([^/]+)$/,
  );
  if (taxonomyFamilyMatch && req.method === "GET") {
    const slug = decodeURIComponent(taxonomyFamilyMatch[1]);
    const category = CATEGORIES.find((c) => c.slug === slug);
    if (!category) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({ error: "not_found", message: "Family not found" }),
      );
      return;
    }
    const dishes = LIST.filter((d) => d.familySlug === slug)
      .map((d) => ({
        slug: d.slug,
        canonicalName: d.canonicalName,
        shortDescription: d.shortDescription ?? null,
      }))
      .sort((a, b) => a.canonicalName.localeCompare(b.canonicalName))
      .slice(0, 200);
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        family: {
          slug: category.slug,
          name: category.name,
          dimension: "family",
          dimensionLabel: "Food family",
          dimensionExplanation:
            "A food family classifies dishes by form, course, content type, or cuisine within the family hierarchy.",
          definition: category.description ?? null,
        },
        inclusion: {
          criteria: null,
          hasCriteria: false,
        },
        notAncestry:
          "Classification is not ancestry. Two dishes in the same group were not necessarily invented from one another, and sharing a group says nothing about where either came from.",
        counts: { dishes: dishes.length },
        dishes,
      }),
    );
    return;
  }

  // GET /api/ingredients — flat list (powers /ingredients index)
  if (url.pathname === "/api/ingredients" && req.method === "GET") {
    res.setHeader("Content-Type", "application/json");
    const rawLimit = parseInt(url.searchParams.get("limit") ?? "50", 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(200, Math.max(1, rawLimit))
      : 50;
    const rawOffset = parseInt(url.searchParams.get("offset") ?? "0", 10);
    const offset = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0;
    const page = INGREDIENTS.slice(offset, offset + limit);
    res.end(JSON.stringify({ ingredients: page }));
    return;
  }

  // GET /api/ingredients/:slug — detail stub for SSG
  const ingMatch = url.pathname.match(/^\/api\/ingredients\/([^/]+)$/);
  if (ingMatch && req.method === "GET") {
    const ing = INGREDIENTS.find((i) => i.slug === ingMatch[1]);
    if (!ing) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: "Not found",
          message: `No ingredient "${ingMatch[1]}"`,
        }),
      );
      return;
    }
    // THE DISHES THAT USE IT.
    //
    // The real API returns the dishes an ingredient appears in, as
    // { dishSlug, dishName, isOptional, position }. The home page reads
    // `dishName`, so the mock must return the same shape — otherwise the
    // ingredient card builds in CI with no names in it, and the build
    // cannot catch a broken shape.
    const dishes = [];
    for (const dish of LIST) {
      const list = DETAILS[dish.slug]?.ingredients ?? [];
      const position = list.findIndex((i) => i?.slug === ing.slug);
      if (position < 0) continue;
      dishes.push({
        dishSlug: dish.slug,
        dishName: dish.canonicalName,
        isOptional: list[position]?.isOptional ?? false,
        position,
      });
    }
    const published = PUBLISHED_INGREDIENTS[ing.slug];
    const sample = INGREDIENT_SAMPLES[ing.slug];
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        ingredient: published?.ingredient ?? {
          slug: ing.slug,
          canonicalName: ing.canonicalName,
          scientificName: null,
          category: ing.category,
          shortDescription: null,
          longDescription: null,
        },
        page: published?.page ?? sample ?? null,
        image:
          published?.image ??
          (sample && {
            publicUrl: "/assets/spot-ingredient.webp",
            variantsUrls: {},
            width: null,
            height: null,
            altText: `A drawing of ${ing.canonicalName}`,
            credit: "Illustration · AI-assisted",
            license: null,
          }) ??
          null,
        dishes,
      }),
    );
    return;
  }

  // GET /api/dishes — list published dishes (optional ?category= / ?family= / ?q=)
  // Pagination mirrors apps/api listQuerySchema: limit max 100, offset >= 0.
  if (url.pathname === "/api/dishes" && req.method === "GET") {
    res.setHeader("Content-Type", "application/json");
    const category = (url.searchParams.get("category") ?? "").trim();
    const family = (url.searchParams.get("family") ?? "").trim();
    const q = (url.searchParams.get("q") ?? "").toLowerCase().trim();
    const country = (url.searchParams.get("country") ?? "")
      .toLowerCase()
      .trim();
    const filterSlug = category || family;
    const useFixture =
      (req.headers["x-gustale-fixture"] ?? "") === "pagination";
    let dishes = LIST;
    // ?status= -- the PUBLIC list serves published dishes and nothing
    // else (apps/api/src/routes/dishes.ts, PUBLIC_LIST_STATUS). The
    // real API's query schema accepts ONLY 'published' there now, so
    // 'draft' and 'archived' are a 400 -- the same answer zod's enum
    // gives for a value outside the vocabulary.
    //
    // It USED TO be the other way round, and it cost us a real defect.
    // The capture holds every dish the live API published when it was
    // taken, so its entries are all "published" -- but the three
    // duplicate slugs this branch retires (shakshouka, manti-food,
    // menemen-food) were archived by migration gus-245, and the Astro
    // build asks for ?status=published. With the filter ignored, the
    // build baked pages for all three retired slugs, and
    // check-dish-redirects-dist.mjs -- the check that exists to prove a
    // merge and its redirect ship together -- failed on them.
    //
    // THE MOCK MUST MIRROR THE API HERE. A mock that is more permissive
    // than the thing it stands in for is a mock that ships a defect the
    // real API would have refused.
    const statusParam = (url.searchParams.get("status") ?? "published")
      .trim()
      .toLowerCase();
    if (statusParam !== "published") {
      // The real API's schema rejects it, so the mock answers the same
      // way: a 400 with the same shape the API's error handler emits.
      // The ADMIN list is a different route (GET /api/admin/dishes)
      // and is behind requireRole("admin"); it keeps its own status
      // filter and is not mocked here.
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: "validation_error",
          message: `Invalid query parameter: status must be 'published'`,
          code: 400,
        }),
      );
      return;
    }
    dishes = dishes.filter((d) => (d.status ?? "published") === "published");
    if (filterSlug) {
      // THE CATEGORY FILTER -- by slug, across the vocabulary.
      //
      // The API's `category` param matches ANY category slug through
      // `dish_categories` (a cuisine or a dish-type), and the mock
      // matched only `familySlug`. The mock's list payload carries the
      // dish's family, so the family case is exact; a COURSE slug
      // matches nothing, because no published dish carries a course --
      // which is the truth, and the page says so rather than hiding
      // it.
      dishes = dishes.filter(
        (d) =>
          d.familySlug === filterSlug ||
          (d.categories ?? []).some((c) => c?.slug === filterSlug) ||
          // The live list carries no categories; the dish's own record does.
          // Without it "Soup" was built with 5 of its 9 dishes, and
          // "Indonesian cuisine" (15) got no page at all.
          (category !== "" &&
            (DETAILS[d.slug]?.categories ?? []).some(
              (c) => c?.slug === category,
            )),
      );
    }
    if (q) {
      // THE SEARCH -- the dish's OWN names, in their own scripts.
      //
      // The real API's `q` matches `canonical_name`,
      // `short_description`, `slug` AND every `dish_names` row
      // (endonym, exonym, romanization). The mock searched only the
      // first three, so a reader searching "비빔밥" found nothing in
      // the build and everything in production -- a mock that is
      // NARROWER than the thing it stands in for is a mock that
      // ships a defect the real API would not have.
      //
      // The names come from the capture's per-dish DETAILS, which hold
      // every name in every language the dish has one in -- the
      // endonym in its own script, the exonym English gives it, and
      // the romanization.
      dishes = dishes.filter((d) => {
        const hay = [
          d.canonicalName,
          d.shortDescription,
          d.slug,
          d.originName,
          d.familyName,
          d.familySlug,
          ...mockNamesFor(d.slug),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
    }
    if (country) {
      dishes = dishes.filter(
        (d) => (d.originName ?? "").toLowerCase() === country,
      );
    }
    const courseParam = (url.searchParams.get("course") ?? "").trim();
    if (courseParam) {
      dishes = dishes.filter((d) => mockCourse(d).courseSlug === courseParam);
    }
    // The technique, as the API filters it: the dish's own active technique
    // dimension. Until this was here, the filter was ignored, and every page
    // under /dishes/technique/ was built with all 100 dishes on it.
    const techniqueParam = (url.searchParams.get("technique") ?? "").trim();
    if (techniqueParam) {
      dishes = dishes.filter((d) =>
        (DETAILS[d.slug]?.dimensions ?? []).some(
          (x) => x.vocabulary === "technique" && x.slug === techniqueParam,
        ),
      );
    }
    const flavorParam = (url.searchParams.get("flavor") ?? "").trim();
    if (flavorParam) {
      const wantedFlavors = flavorParam
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      dishes = dishes.filter((d) => {
        const tags = mockSensory(d)?.flavorTags ?? [];
        return wantedFlavors.every((f) => tags.includes(f));
      });
    }
    const heatParam = (url.searchParams.get("heat") ?? "").trim();
    if (heatParam) {
      dishes = dishes.filter((d) => mockSensory(d)?.heatLevel === heatParam);
    }
    const textureParam = (url.searchParams.get("texture") ?? "").trim();
    if (textureParam) {
      dishes = dishes.filter((d) =>
        (mockSensory(d)?.textureTags ?? []).includes(textureParam),
      );
    }
    const tempParam = (url.searchParams.get("serving_temp") ?? "").trim();
    if (tempParam) {
      dishes = dishes.filter((d) => mockServing(d)?.servingTemp === tempParam);
    }
    const formatParam = (url.searchParams.get("serving_format") ?? "").trim();
    if (formatParam) {
      dishes = dishes.filter(
        (d) => mockServing(d)?.servingFormat === formatParam,
      );
    }
    const timingParam = (url.searchParams.get("meal_timing") ?? "").trim();
    if (timingParam) {
      dishes = dishes.filter((d) =>
        (mockServing(d)?.mealTimings ?? []).includes(timingParam),
      );
    }
    // THE SORT -- and the popularity order the capture happens to be in.
    //
    // The real API's list was `view_count DESC, canonical_name ASC` and
    // is now `name_asc` (the default) or `updated_desc`. The capture's
    // array order is whatever the live API returned, which was the
    // POPULARITY order -- so a mock that did not sort would ship a
    // list in popularity order, and every local screenshot and test
    // would be looking at an order production never serves.
    //
    // So the mock sorts explicitly, with the same two orders and the
    // same default as the API.
    const sort = (url.searchParams.get("sort") ?? "name_asc").trim();
    if (sort === "name_asc" || sort === "updated_desc") {
      dishes = dishes.slice().sort((a, b) => {
        if (sort === "updated_desc") {
          const byDate =
            (Date.parse(b.updatedAt ?? "") || 0) -
            (Date.parse(a.updatedAt ?? "") || 0);
          if (byDate !== 0) return byDate;
        }
        // The name always breaks the tie, so the order is TOTAL and
        // stable -- which is what makes `?page=n` mean the same thing
        // on every request.
        //
        // THE COMPARISON IS BY CODE POINT, not by locale. The API
        // pins its collation to "C" (byte order) because the site's
        // databases disagree -- live is `C` and the CI database is
        // `en_US.utf8` -- and a `?page=n` that means different dishes
        // in production and in the build is a broken page. So the
        // mock compares the same way: code point order.
        return mockCompareByCodePoint(
          a.canonicalName ?? "",
          b.canonicalName ?? "",
        );
      });
    }
    // THE PAGINATION FIXTURE GOES IN AFTER THE SORT.
    //
    // The fixture's whole purpose is to be on the SECOND page, so the
    // check that reads offset=100 finds it there. Splicing it in
    // before the sort put it wherever its name sorts -- which is
    // page one, and the build gate said so.
    if (useFixture) {
      dishes = insertPaginationFixture(dishes);
    }
    // Match production zod: limit 1..100 (default 20), offset >= 0.
    const rawLimit = parseInt(url.searchParams.get("limit") ?? "20", 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(100, Math.max(1, rawLimit))
      : 20;
    const rawOffset = parseInt(url.searchParams.get("offset") ?? "0", 10);
    const offset = Number.isFinite(rawOffset)
      ? Math.max(0, Math.min(10000, rawOffset))
      : 0;
    const page = dishes.slice(offset, offset + limit);
    // The total that MATCHES the filters, and whether more rows exist
    // past this page -- the same two fields the real API returns, so
    // the front-end's count logic is exercised by the fixture too.
    const total = dishes.length;
    const hasMore = offset + page.length < total;
    // PR 3 — the editorial content type travels with every dish.
    res.end(
      JSON.stringify({
        dishes: page.map((d) => ({
          ...d,
          ...mockCourse(d),
          sensory: mockSensory(d),
          serving: mockServing(d),
          contentType: mockContentType(d),
          // The place's evidence status, so the card can decide whether
          // to print the place without a second request per dish.
          originEvidenceStatus: mockOriginEvidenceStatus(d.slug),
          // The origin's ISO code, so a client can tell the dish's own
          // language from its neighbours' without a second request.
          originIsoCode: mockOriginIsoCode(d.slug),
          // The dish's own names -- the endonym in its own script, the
          // exonym and the romanization -- so the browse page's search
          // can match them and its card can show the native one.
          names: mockNames(d.slug),
        })),
        limit,
        offset,
        total,
        hasMore,
      }),
    );
    return;
  }

  // GET /api/recipes — the published recipe feed.
  //
  // This route DID NOT EXIST in the mock, and its absence was not
  // harmless: `recipes/index.astro` fetched it at build time, the
  // request fell through to the 404 fallback, `res.ok` was false, and
  // the page rendered "The recipe list could not be loaded".
  //
  // The page's honesty is right -- but the failure it described was
  // the mock's, not the site's. With the route present the build sees
  // the real catalogue and the page says "No recipes published yet",
  // which is the true statement.
  //
  // The contract mirrors apps/api/src/routes/recipes.ts:
  //   - `limit` is 1..100, default 24 (the route's own default);
  //   - `offset` is 0..10000;
  //   - `total` is the number that MATCHES the filters, not the
  //     number in this page;
  //   - `hasMore` is computed from `total`, so it cannot disagree.
  if (url.pathname === "/api/recipes" && req.method === "GET") {
    res.setHeader("Content-Type", "application/json");
    const rawLimit = parseInt(url.searchParams.get("limit") ?? "24", 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(100, Math.max(1, rawLimit))
      : 24;
    const rawOffset = parseInt(url.searchParams.get("offset") ?? "0", 10);
    const offset = Number.isFinite(rawOffset)
      ? Math.max(0, Math.min(10000, rawOffset))
      : 0;

    // The filters the API supports. The build uses none of them, but
    // the mock honours them so a local build cannot drift from the
    // server's behaviour.
    const all = RECIPES.recipes ?? [];
    const dishFilter = (url.searchParams.get("dish") ?? "").trim();
    const confidenceFilter = (url.searchParams.get("confidence") ?? "").trim();
    const contentTypeFilter = (
      url.searchParams.get("content_type") ?? ""
    ).trim();
    let recipes = all;
    if (dishFilter) {
      recipes = recipes.filter((r) => r?.dish?.slug === dishFilter);
    }
    if (confidenceFilter) {
      recipes = recipes.filter((r) => r?.confidence === confidenceFilter);
    }
    if (contentTypeFilter) {
      recipes = recipes.filter((r) => r?.contentType === contentTypeFilter);
    }

    const page = recipes.slice(offset, offset + limit);
    const total = recipes.length;
    res.end(
      JSON.stringify({
        recipes: page,
        limit,
        offset,
        total,
        hasMore: offset + page.length < total,
      }),
    );
    return;
  }

  // GET /api/recipes/<slug> — one published recipe, as the API answered it.
  const recipeMatch = url.pathname.match(/^\/api\/recipes\/([^/]+)$/);
  if (recipeMatch && req.method === "GET") {
    const detail = RECIPES.details?.[decodeURIComponent(recipeMatch[1])];
    res.statusCode = detail ? 200 : 404;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(detail ?? { error: "not_found", code: 404 }));
    return;
  }

  // GET /api/dishes/featured — the Startpage's twelve, chosen by a RULE.
  //
  // The rule, applied here the same way the API applies it: a dish
  // is featured when it has a photo, a definition, an origin and a
  // family. Drinks are excluded. The mock enforces the rule so the
  // local build cannot drift from the server's behaviour.
  if (url.pathname === "/api/dishes/featured" && req.method === "GET") {
    res.setHeader("Content-Type", "application/json");
    const rawLimit = parseInt(url.searchParams.get("limit") ?? "12", 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(24, Math.max(1, rawLimit))
      : 12;
    const featured = LIST.filter(
      (d) =>
        // PHOTO
        d.cover &&
        d.cover.publicUrl &&
        // DEFINITION
        d.shortDescription &&
        d.shortDescription.trim().length > 0 &&
        // ORIGIN
        d.originName &&
        // FAMILY
        d.familySlug &&
        d.familyName &&
        // NOT A DRINK
        mockContentType(d) !== "drink",
    )
      .slice()
      .sort((a, b) => (b.viewCount ?? 0) - (a.viewCount ?? 0))
      .slice(0, limit)
      .map((d) => ({
        ...d,
        id: d.id ?? d.slug,
        canonicalName: d.canonicalName ?? d.name,
        contentType: mockContentType(d),
        originName: d.originName ?? d.country ?? null,
        familySlug: d.familySlug ?? null,
        familyName: d.familyName ?? null,
      }));
    res.end(JSON.stringify({ dishes: featured, count: featured.length }));
    return;
  }

  // GET /api/dishes/map — map data
  //
  // The atlas's response carries more than the list: the counts the
  // heading needs ("121 of 1,474 dishes have map coordinates so far")
  // and the facet vocabulary the filter rail's dropdowns are built
  // from. The mock carries the same shape, so a build against the
  // mock exercises the same code path as a build against the real API.
  if (url.pathname === "/api/dishes/map" && req.method === "GET") {
    // The capture keeps these beside the list (`mapMeta`); the live snapshot
    // keeps the API's own answer, so they are inside `map`.
    const meta = DATA.mapMeta ?? (Array.isArray(MAP_RAW) ? {} : MAP_RAW);
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        dishes: MAP,
        variationPins: MAP_VARIATION_PINS,
        count: MAP.length,
        totalPublished: meta.totalPublished ?? MAP.length,
        places: meta.places ?? new Set(MAP.map((m) => m.region?.name)).size,
        facets: meta.facets ?? { family: [], technique: [], course: [] },
      }),
    );
    return;
  }

  // GET /api/dishes/:slug/journey — P1-1 journey beats (empty array if none)
  const journeyMatch = url.pathname.match(/^\/api\/dishes\/([^/]+)\/journey$/);
  if (journeyMatch && req.method === "GET") {
    const slug = decodeURIComponent(journeyMatch[1]);
    const detail = DETAILS[slug];
    if (!detail) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: "Not found",
          message: `No dish with slug "${slug}"`,
        }),
      );
      return;
    }
    const journey = detail.journey ?? {
      slug,
      beats: [],
      lineages: [],
    };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(journey));
    return;
  }

  // THE ALWAYS-PRESENT PRACTICE SECTION.
  //
  // The API returns `practice: { notes: [...] }` on EVERY depth
  // response -- empty on a database that has not run migration 0075,
  // but PRESENT. The mock serves a captured snapshot, and a capture
  // taken before Phase D has no practice section at all.
  //
  // So the mock adds it, the way the API does. That keeps the mock's
  // contract identical to the API's, so a web change that assumes the
  // section is present is exercised by the mock build rather than
  // only by the live API.
  const withPracticeSection = (body) => {
    if (!body || typeof body !== "object") return body;
    if (body.practice && typeof body.practice === "object") return body;
    return { ...body, practice: { notes: [] } };
  };

  // GET /api/dishes/:slug/depth — the five depth sections.
  //
  // culture, venues, the name trail, the stories and the anatomy. The
  // dish page renders these and renders NOTHING when the fetch fails,
  // so the snapshot carries them per dish and this route serves them.
  //
  // The route is registered BEFORE the /api/dishes/:slug route, which
  // matches /api/dishes/<slug> exactly and would otherwise shadow it.
  const depthMatch = url.pathname.match(/^\/api\/dishes\/([^/]+)\/depth$/);
  if (depthMatch && req.method === "GET") {
    const slug = decodeURIComponent(depthMatch[1]);
    const body = DEPTH[slug];
    if (!body) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: "Not found",
          message: `No depth data for "${slug}"`,
        }),
      );
      return;
    }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(withPracticeSection(body)));
    return;
  }

  // GET /api/dishes/:slug — dish detail
  // GET /api/dishes/:slug/atlas — the THREE CONCEPTS, separately.
  //
  // The dish route below matches /api/dishes/<slug> exactly, so this
  // path is not shadowed by it — but it is registered first so the
  // intent is unambiguous.
  const atlasMatch = url.pathname.match(/^\/api\/dishes\/([^/]+)\/atlas$/);
  if (atlasMatch) {
    const slug = decodeURIComponent(atlasMatch[1]);
    const body = ATLAS[slug];
    if (!body) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: "Not found",
          message: `No atlas data for "${slug}"`,
        }),
      );
      return;
    }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(body));
    return;
  }

  // GET /api/dishes/:slug/relations — the relations of one dish, grouped
  // by relation type.
  //
  // The dish page's Connections block reads this. It is registered
  // before the dish route below, because that route matches
  // /api/dishes/<slug> EXACTLY and would otherwise shadow it.
  //
  // The mock derives the relations from the ATLAS fixture, which is
  // where the connection records live. A dish with no connections gets
  // an empty grouping — which is what the API says for such a dish,
  // and NOT an error: "no relations" is a fact, not a failure.
  const relationsMatch = url.pathname.match(
    /^\/api\/dishes\/([^/]+)\/relations$/,
  );
  if (relationsMatch) {
    const slug = decodeURIComponent(relationsMatch[1]);
    const atlas = ATLAS[slug];
    const relationsByType = {};

    // The captured fixture lists each connection TWICE — once per
    // direction of the pair — so the same relation id appears twice for
    // the same other-dish. The API returns each relation once. Dedupe
    // by the relation id, so the mock matches the API's shape; without
    // this the Connections block would show "Levantine Moussaka" twice
    // under Resembles.
    const seenRelationIds = new Set();

    for (const conn of atlas?.historyAndConnections?.connections ?? []) {
      const type = conn.relationship;
      if (!type) continue;
      const relationId = conn.id ?? "";
      if (relationId && seenRelationIds.has(relationId)) continue;
      if (relationId) seenRelationIds.add(relationId);
      const list = relationsByType[type] ?? [];
      list.push({
        slug: conn.other?.slug ?? "",
        name: conn.other?.name ?? "",
        shortDescription: null,
        cuisineSlug: null,
        cuisineName: null,
        countryName: null,
        isoCode: null,
        relationId,
        relationType: type,
        reason: conn.reason ?? null,
        strength: 1,
      });
      relationsByType[type] = list;
    }

    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        sourceSlug: slug,
        totalRelations: Object.values(relationsByType).reduce(
          (n, list) => n + list.length,
          0,
        ),
        relationsByType,
      }),
    );
    return;
  }

  // GET /api/atlas/connections — the edges between dishes, with both
  // endpoints' coordinates. The map draws these, so a mock without
  // them would bake a map with no connections at all.
  if (url.pathname === "/api/atlas/connections") {
    if (!CONNECTIONS) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: "Not found",
          message: "No connections in the mock data",
        }),
      );
      return;
    }
    const byRelationship = {};
    for (const c of CONNECTIONS.connections ?? []) {
      byRelationship[c.relationship] =
        (byRelationship[c.relationship] ?? 0) + 1;
    }
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        connections: CONNECTIONS.connections ?? [],
        count: (CONNECTIONS.connections ?? []).length,
        byRelationship,
      }),
    );
    return;
  }

  // GET /api/atlas/counts — the DEFINED counts, each with its
  // definition. The homepage's statistics come from here (ADR-004 F7),
  // so a mock without it would bake the old undefined numbers.
  if (url.pathname === "/api/atlas/counts") {
    if (!COUNTS) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: "Not found",
          message: "No counts in the mock data",
        }),
      );
      return;
    }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(COUNTS));
    return;
  }

  // GET /api/auth/get-session — the signed-in user, or null.
  // The real API answers 200 with a null body when nobody is signed
  // in. Without this the mock answers 404, the browser logs a failed
  // request on EVERY page, and a real failure would hide in the noise.
  if (url.pathname === "/api/auth/get-session" && req.method === "GET") {
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.end("null");
    return;
  }

  // GET /api/atlas/places — the atlas's places, in ONE payload.
  //
  // The live route (`apps/api/src/routes/atlas-places.ts`) answers
  // this in one query: each place with its centroid, its evidence
  // state and its families, through the same visibility function the
  // rest of the API uses.
  //
  // The mock has the capture's `atlas` block -- the per-dish VISIBLE
  // associations, each with its evidence state -- and the capture's
  // `places` block -- each place's name, local name, ISO code and
  // entity type. So the mock derives the same rows from the same
  // capture: the places, their dish counts, their best evidence state,
  // and their families (from the captured dishes' family dimension).
  //
  // The CENTROID is the one thing the capture does not carry per
  // place, so it is null here. See `deriveAtlasPlaces`.
  if (url.pathname === "/api/atlas/places" && req.method === "GET") {
    const derived = deriveAtlasPlaces();
    if (!derived) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: "Not found",
          message: "No places in the mock data",
        }),
      );
      return;
    }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(derived));
    return;
  }

  // GET /api/places — the places with published associations.
  if (url.pathname === "/api/places" && req.method === "GET") {
    if (!PLACES) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: "Not found",
          message: "No places in the mock data",
        }),
      );
      return;
    }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(PLACES));
    return;
  }

  // GET /api/places/:slug — one place and its dishes, grouped by
  // relationship type.
  const placeMatch = url.pathname.match(/^\/api\/places\/([^/]+)$/);
  if (placeMatch) {
    const slug = decodeURIComponent(placeMatch[1]);
    const place = (PLACES?.places ?? []).find(
      (p) =>
        p.slug === slug ||
        (p.isoCode ?? "").toLowerCase() === slug.toLowerCase(),
    );
    if (!place) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: "Not found",
          message: `No place "${slug}"`,
        }),
      );
      return;
    }

    // The dishes come from the captured atlas data, so the page shows
    // what the API showed when it was captured.
    const groups = [];
    for (const dish of LIST) {
      const atlas = ATLAS[dish.slug];
      if (!atlas) continue;
      const hit = (atlas.placesAndTraditions ?? []).find(
        (a) => a.entityKind === "place" && a.name === place.name,
      );
      if (!hit) continue;
      const group = groups.find((g) => g.relationship === hit.relationship);
      const entry = {
        slug: dish.slug,
        canonicalName: dish.canonicalName,
        shortDescription: dish.shortDescription ?? null,
        viewCount: 0,
        evidence: hit.evidence,
        explanation: hit.explanation ?? null,
      };
      if (group) {
        group.dishes.push(entry);
      } else {
        groups.push({
          relationship: hit.relationship,
          label: RELATIONSHIP_LABELS[hit.relationship] ?? hit.relationship,
          dishes: [entry],
        });
      }
    }

    const slugs = new Set(groups.flatMap((g) => g.dishes.map((d) => d.slug)));

    // THE HISTORIC VENUES HERE.
    //
    // A venue belongs to a place through the DISH: the venue is a row
    // on a dish, and the dish is associated with the place. So the
    // venues are the venues of the place's ASSOCIATED dishes -- read
    // out of the depth fixture, which is where the mock keeps them.
    //
    // It is the same rule the API uses (`dish_place_associations` ->
    // `dish_venues`), and not a text match on the venue's own
    // `place_label`: a label holds a street address, and matching on
    // it would show four venues and hide nineteen.
    const venues = [];
    for (const group of groups) {
      for (const dish of group.dishes) {
        const depth = DEPTH[dish.slug];
        if (!depth?.venues) continue;
        const all = [
          ...(depth.venues.today ?? []),
          ...(depth.venues.history ?? []),
        ];
        for (const venue of all) {
          venues.push({
            name: venue.name,
            place: venue.placeLabel ?? null,
            years: venue.yearsLabel ?? null,
            role: venue.role ?? null,
            dishSlug: dish.slug,
            dishName: dish.canonicalName,
          });
        }
      }
    }

    // THE THREADS PASSING THROUGH.
    //
    // The API reads them from `dish_lineages` -- the dish-to-thread
    // JOIN table -- joined to the place's own associations. So a
    // thread passes through a place when one of the place's dishes is
    // in the thread's dish list.
    //
    // THE JOURNEY IS NOT THE SOURCE. The first implementation read
    // the threads from each dish's journey payload, and that is
    // empty for most dishes in the capture -- so the place page
    // showed NO threads at all, on every place. The journey is a
    // dish's own chapters; a thread can belong to a dish whose
    // chapters have not been written up yet.
    //
    // THE THREAD'S OWN DISH LIST IS THE SOURCE. It is the same list
    // the API's join reads, and the mock's lineage data holds it.
    //
    // THE COUNT IS OF DISTINCT THREADS, not of dishes: three
    // stuffed-leaf dishes from three places are three dishes on the
    // map but ONE thread.
    const threads = [];
    const threadSeen = new Map();
    const placeDishSlugs = new Set();
    for (const group of groups) {
      for (const dish of group.dishes) placeDishSlugs.add(dish.slug);
    }
    for (const lineage of LINEAGES_DATA.list?.lineages ?? []) {
      const detail = LINEAGES_DATA.details?.[lineage.slug];
      if (!detail) continue;
      const threadDishSlugs = new Set();
      for (const group of detail.groupedDishes ?? []) {
        for (const dish of group.dishes ?? []) {
          if (dish.slug) threadDishSlugs.add(dish.slug);
        }
      }
      const touching = [...threadDishSlugs].filter((slug) =>
        placeDishSlugs.has(slug),
      );
      if (touching.length === 0) continue;
      threadSeen.set(lineage.slug, {
        slug: lineage.slug,
        name: lineage.name,
        dishes: touching.length,
      });
    }
    for (const thread of threadSeen.values()) threads.push(thread);
    threads.sort(
      (a, b) =>
        b.dishes - a.dishes || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    );

    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        place: {
          slug: place.slug,
          name: place.name,
          localName: place.localName ?? null,
          isoCode: place.isoCode ?? null,
          entityType: place.entityType,
          subdivisionType: null,
          // A historical state carries the date it ended. The mock's
          // places are all in existence, so it is null -- and the page
          // says "still in existence" rather than printing a date it
          // does not have.
          dissolved: null,
          lat: null,
          lng: null,
        },
        groups,
        venues,
        threads,
        counts: {
          dishes: slugs.size,
          groups: groups.length,
          threads: threads.length,
        },
      }),
    );
    return;
  }

  const slugMatch = url.pathname.match(/^\/api\/dishes\/([^/]+)$/);
  if (slugMatch && req.method === "GET") {
    const detail = DETAILS[slugMatch[1]];
    if (detail) {
      // A dish that is not published is a 404, not a page. The real API
      // does this: its detail route looks the dish up with
      // `eq(dishes.status, "published")` and answers 404 for anything
      // else, so an archived dish simply does not exist to the public.
      // The mock used to serve every captured dish regardless of status,
      // which is what let the build bake pages for the three slugs
      // that migration gus-245 retires.
      //
      // The status comes from the LIST entry, which is where the
      // capture keeps it -- the detail entries are keyed by slug and
      // carry the dish's own fields.
      const listEntry = LIST.find((d) => d.slug === slugMatch[1]);
      const dishStatus = listEntry?.status ?? "published";
      if (dishStatus !== "published") {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "Not found",
            message: `No dish with slug "${slugMatch[1]}"`,
          }),
        );
        return;
      }
      /*
       * THE LOCALE THE READER ASKED FOR.
       *
       * The real API takes `?language=xx` and answers with the locale
       * it SERVED (`locale`) and the one it was ASKED for
       * (`requestedLocale`). When the dish has no name in that
       * language, the two differ: the API serves the English content
       * and says so, and the localised dish page reads the pair to
       * decide whether to show the English-fallback notice.
       *
       * The mock used to ignore `language` and always answer
       * `requestedLocale: "en"`, so the notice could never fire -- the
       * localised pages in a mock build, and in CI, served English with
       * nothing saying so.
       *
       * So the mock reads the parameter. The dish's NAME is what the
       * capture translates -- there is no Spanish description of Nasi
       * Goreng in it -- so the name changes and the body does not.
       */
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify(
          detailInLanguage(detail, url.searchParams.get("language")),
        ),
      );
      return;
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error: "Not found",
        message: `No dish with slug "${slugMatch[1]}"`,
      }),
    );
    return;
  }

  // ─── Lineages (GET /api/lineages, /api/lineages/:slug) ──────────────
  // Mirrors apps/api/src/routes/lineages.ts. Filter logic is duplicated here
  // because the mock server is intentionally standalone (no DB).
  if (url.pathname === "/api/lineages" && req.method === "GET") {
    if (!HAS_LINEAGES || !LINEAGES_DATA.list) {
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          lineages: [],
          totalLineages: 0,
          totalDishes: 0,
          totalRelations: 0,
          uncertainOrParallelCount: 0,
          regions: [],
          techniques: [],
          historicalForces: [],
          confidenceLevels: [],
        }),
      );
      return;
    }
    // Apply the same filters as the real API: search, origin, technique,
    // historicalForce, confidence.
    const search = (url.searchParams.get("search") ?? "").toLowerCase().trim();
    const origin = (url.searchParams.get("origin") ?? "").toLowerCase().trim();
    const technique = (url.searchParams.get("technique") ?? "")
      .toLowerCase()
      .trim();
    const historicalForce = (url.searchParams.get("historicalForce") ?? "")
      .toLowerCase()
      .trim();
    const confidence = (url.searchParams.get("confidence") ?? "").trim();

    let lineages = LINEAGES_DATA.list.lineages.slice();

    // WP-C4: HIDE the threads that have no dish mapped to them.
    //
    // A thread page with no dishes and no claims is a page that says
    // "nothing here yet" — twice. The blueprint's rule is "Hide the
    // empty", and the API applies it. The mock must apply it too, or a
    // build against the mock bakes two dead threads the live API
    // would never serve.
    //
    // The dish count comes from the DETAIL capture, not from the list's
    // own `dishCount` field, because the list field is what the API
    // computes and the mock must not trust a stale copy of it.
    const dishCountFor = (l) => {
      const detail = LINEAGES_DATA.details[l.slug];
      if (!detail) return 0;
      const ids = new Set(
        (detail.groupedDishes ?? []).flatMap((g) =>
          (g.dishes ?? []).map((d) => d.id),
        ),
      );
      return ids.size;
    };
    lineages = lineages.filter((l) => dishCountFor(l) > 0);

    if (search) {
      lineages = lineages.filter((l) => {
        const hay =
          `${l.name} ${l.shortDescription} ${l.conceptSummary ?? ""} ${(l.techniques ?? []).join(" ")} ${(l.originRegions ?? []).join(" ")} ${(l.relatedRegions ?? []).join(" ")}`.toLowerCase();
        return hay.includes(search);
      });
    }
    if (origin) {
      lineages = lineages.filter((l) => {
        const regs = [
          ...(l.originRegions ?? []),
          ...(l.relatedRegions ?? []),
        ].map((x) => x.toLowerCase());
        return regs.some((r) => r.includes(origin));
      });
    }
    if (technique) {
      lineages = lineages.filter((l) =>
        (l.techniques ?? []).some((t) => t.toLowerCase().includes(technique)),
      );
    }
    if (historicalForce) {
      lineages = lineages.filter((l) =>
        (l.historicalForces ?? []).some(
          (f) => f.toLowerCase() === historicalForce,
        ),
      );
    }
    if (confidence) {
      lineages = lineages.filter((l) => l.confidenceLevel === confidence);
    }

    // Recompute aggregates over the filtered set so the UI stays honest.
    //
    // THE KEY IS THE SLUG, NOT THE ID.
    //
    // This compared a lineage's `id` (a UUID) against the detail
    // capture's keys (slugs like "flatbread"). Those two sets never
    // overlap — not one — so `allEdges` was ALWAYS empty and the mock
    // reported totalDishes 0, totalRelations 0 and
    // uncertainOrParallelCount 0 for a catalogue that really holds
    // 12 threads' worth of dishes. A build against this mock baked
    // "0 dishes" onto the thread index.
    //
    // A count that is quietly zero is worse than a missing one: it
    // looks like an answer.
    const filteredSlugs = new Set(lineages.map((l) => l.slug));
    const allEdges = Object.entries(LINEAGES_DATA.details)
      .filter(([slug]) => filteredSlugs.has(slug))
      .flatMap(([, d]) =>
        (d.groupedDishes ?? []).flatMap((g) => g.dishes ?? []),
      );
    const distinctDishes = new Set(allEdges.map((d) => d.id));
    const uncertainCount = allEdges.filter((d) =>
      ["uncertain", "parallel_evolution", "possible"].includes(
        d.confidenceLevel,
      ),
    ).length;

    const regions = new Set();
    const techniques = new Set();
    const forces = new Set();
    // `for...of` rather than `forEach`: `Set.add()` RETURNS the Set, so
    // `(x) => regions.add(x)` is a callback with a non-undefined return
    // value. Biome is right to flag that -- and `for...of` says what
    // this loop actually means.
    for (const l of lineages) {
      for (const x of l.originRegions ?? []) regions.add(x);
      for (const x of l.relatedRegions ?? []) regions.add(x);
      for (const x of l.techniques ?? []) techniques.add(x);
      for (const x of l.historicalForces ?? []) forces.add(x);
    }

    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        lineages,
        totalLineages: lineages.length,
        totalDishes: distinctDishes.size,
        totalRelations: allEdges.length,
        uncertainOrParallelCount: uncertainCount,
        regions: [...regions].sort(),
        techniques: [...techniques].sort(),
        historicalForces: [...forces].sort(),
        confidenceLevels: [
          ...new Set(lineages.map((l) => l.confidenceLevel)),
        ].sort(),
      }),
    );
    return;
  }

  // GET /api/lineages/:slug
  const lineageMatch = url.pathname.match(/^\/api\/lineages\/([^/]+)$/);
  if (lineageMatch && req.method === "GET") {
    if (!HAS_LINEAGES) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "lineages not available in mock" }));
      return;
    }
    const detail = LINEAGES_DATA.details[lineageMatch[1]];
    if (detail) {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(withRelation(detail)));
      return;
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({ error: "lineage not found", slug: lineageMatch[1] }),
    );
    return;
  }

  // ─── Sources (GET /api/sources, /api/sources/:id) ───────────────────
  //
  // WP-C4: the LAST LEG of Journey 4.
  //
  // The mock DERIVES the sources from the lineage details it already
  // has: every claim that carries a source contributes that source.
  // The capture in mock-api-lineages.json predates the claims, so
  // there are usually none — and then the honest answer is an empty
  // list, not a fabricated source.
  const mockSources = collectMockSources();
  if (url.pathname === "/api/sources" && req.method === "GET") {
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        total: mockSources.length,
        sources: mockSources.map((s) => s.summary),
      }),
    );
    return;
  }

  const sourceMatch = url.pathname.match(/^\/api\/sources\/([^/]+)$/);
  if (sourceMatch && req.method === "GET") {
    const found = mockSources.find((s) => s.summary.id === sourceMatch[1]);
    if (found) {
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          source: found.summary,
          supportedDishes: found.supportedDishes,
          supportedPlaces: found.supportedPlaces,
          totals: {
            dishes: found.supportedDishes.length,
            places: found.supportedPlaces.length,
            claims: found.supportedDishes.reduce(
              (n, d) => n + d.claims.length,
              0,
            ),
          },
        }),
      );
      return;
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "source not found" }));
    return;
  }

  // GET /api/search?q=&type=&limit=  (P0-3)
  // Substring-only mock — no pg_trgm in JS. The CI build doesn't actually
  // call this endpoint at SSG time (search is a client-only live API call),
  // but it exists so dev builds and any future prod-like tests don't break.
  // Returns the canonical response shape the React island expects:
  //   { query, took_ms, groups: [{ type, total, results: [...] }] }
  // Empty groups are skipped; type param narrows to one group if given.
  if (url.pathname === "/api/search" && req.method === "GET") {
    const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
    const limit = Math.max(
      1,
      Math.min(20, parseInt(url.searchParams.get("limit") ?? "5", 10) || 5),
    );
    const typeFilter = url.searchParams.get("type"); // optional: dish|family|lineage|ingredient|place
    const start = Date.now();
    const matchScore = (haystack, needle) => {
      if (!needle) return 0;
      const h = (haystack ?? "").toLowerCase();
      if (h.startsWith(needle)) return 1.0;
      const idx = h.indexOf(needle);
      if (idx >= 0) return 0.5 - idx * 0.01; // earlier matches rank higher
      return 0;
    };
    const groups = [];

    if (!typeFilter || typeFilter === "dish") {
      // The dish search reads the name, the description, the PLACE and
      // the FAMILY — the same fields the real API reads. The mock has
      // no pg_trgm, so it uses a substring match, but the SHAPE of the
      // response must match: every hit says which field matched.
      const hits = LIST.filter((d) => d.status === "published")
        .map((d) => {
          const nameScore = matchScore(d.canonicalName, q);
          const descScore = matchScore(d.shortDescription, q) * 0.6;
          const placeScore = matchScore(d.originName, q) * 0.9;
          const familyScore = matchScore(d.familyName, q) * 0.8;
          const score = Math.max(nameScore, descScore, placeScore, familyScore);
          let matchedOn;
          if (
            nameScore >= descScore &&
            nameScore >= placeScore &&
            nameScore >= familyScore
          ) {
            matchedOn = "name";
          } else if (placeScore >= familyScore && placeScore >= descScore) {
            matchedOn = "place";
          } else if (familyScore >= descScore) {
            matchedOn = "family";
          } else {
            matchedOn = "description";
          }
          return {
            slug: d.slug,
            name: d.canonicalName,
            shortDescription: d.shortDescription ?? null,
            href: `/dishes/${d.slug}`,
            score,
            matchedOn,
          };
        })
        .filter((h) => h.score > 0)
        .sort((a, b) => b.score - a.score);
      groups.push({
        type: "dish",
        total: hits.length,
        results: hits.slice(0, limit),
      });
    }
    if (!typeFilter || typeFilter === "family") {
      // The families that have a dish behind them — the same test the
      // real API applies.
      const families = new Map();
      for (const d of LIST) {
        if (d.status !== "published") continue;
        if (d.familySlug && d.familyName) {
          families.set(d.familySlug, d.familyName);
        }
      }
      const hits = [...families.entries()]
        .map(([slug, name]) => ({
          slug,
          name,
          shortDescription: null,
          href: `/families/${slug}`,
          score: matchScore(name, q),
          matchedOn: "name",
        }))
        .filter((h) => h.score > 0)
        .sort((a, b) => b.score - a.score);
      groups.push({
        type: "family",
        total: hits.length,
        results: hits.slice(0, limit),
      });
    }
    if (!typeFilter || typeFilter === "lineage") {
      const list = HAS_LINEAGES ? (LINEAGES_DATA.list?.lineages ?? []) : [];
      const hits = list
        .filter((l) => (l.status ?? "published") === "published")
        .map((l) => ({
          slug: l.slug,
          name: l.name,
          shortDescription: l.shortDescription ?? null,
          href: `/routes/${l.slug}`,
          score: Math.max(
            matchScore(l.name, q),
            matchScore(l.shortDescription, q),
          ),
        }))
        .filter((h) => h.score > 0)
        .sort((a, b) => b.score - a.score);
      groups.push({
        type: "lineage",
        total: hits.length,
        results: hits.slice(0, limit),
      });
    }
    if (!typeFilter || typeFilter === "ingredient") {
      const hits = INGREDIENTS.map((ing) => ({
        slug: ing.slug,
        name: ing.canonicalName,
        shortDescription: ing.category,
        href: `/ingredients/${ing.slug}`,
        score: matchScore(ing.canonicalName, q),
      }))
        .filter((h) => h.score > 0)
        .sort((a, b) => b.score - a.score);
      groups.push({
        type: "ingredient",
        total: hits.length,
        results: hits.slice(0, limit),
      });
    }
    if (!typeFilter || typeFilter === "place") {
      // The places that have a published dish behind them. The mock's
      // dishes carry their origin in `originName`; the real API reads
      // `dish_place_associations`, which is empty on live today — so
      // this group is empty on live and populated in the mock.
      const places = new Map();
      for (const d of LIST) {
        if (d.status === "published" && d.originName) {
          places.set(d.originName, d.originName);
        }
      }
      const hits = [...places.values()]
        .map((name) => ({
          slug: name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, ""),
          name,
          shortDescription: null,
          href: `/places/${name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")}`,
          score: matchScore(name, q),
          matchedOn: "place",
        }))
        .filter((h) => h.score > 0)
        .sort((a, b) => b.score - a.score);
      groups.push({
        type: "place",
        total: hits.length,
        results: hits.slice(0, limit),
      });
    }

    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "public, max-age=60");
    res.end(
      JSON.stringify({
        query: q,
        took_ms: Date.now() - start,
        groups,
      }),
    );
    return;
  }

  // Fallback 404
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      error: "Not found",
      message: `Unknown route: ${url.pathname}`,
    }),
  );
});

server.listen(PORT, HOST, () => {
  console.log(`[mock-api] listening on http://${HOST}:${PORT}`);
  console.log(
    `[mock-api] ${LIST.length} dishes, ${CATEGORIES.length} categories loaded (${DATA.generatedFrom ?? "mock-api-data.json"})`,
  );
});
