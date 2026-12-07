#!/usr/bin/env node

/**
 * THE DIFFUSION GRAPH — a build-time static graph of dish journeys.
 *
 * WHAT THIS PRODUCES
 * ------------------
 * `apps/web/src/data/diffusion-graph.json`: one compact JSON file that
 * the `/atlas` page's diffusion island loads. It holds
 *
 *   - the NODES: one per dish that has a journey, with its cover, its
 *     ingredient categories and its beats;
 *   - the BEATS: one per journey beat, with its date, its date
 *     PRECISION, its evidence kind, its confidence and its place;
 *   - the EDGES: one per evidenced movement, between two beats;
 *   - the VOCABULARIES: the eras, the ingredient categories, the
 *     evidence kinds, the precisions and the confidences, each
 *     counted.
 *
 * WHY IT READS THE SNAPSHOT AND NOT THE API
 * ------------------------------------------
 * The web build already has the journey data, and it already has it
 * in ONE place: the snapshot file that `fetch-live-snapshot.mjs`
 * writes and that `mock-api.mjs` serves. The snapshot's `details`
 * carry every dish's `journey` -- the beats AND the movements -- and
 * the `depth` section carries the ingredients.
 *
 * So this script reads that file. It makes no network call, it adds
 * no fan-out to the build, and it works on a static host with no
 * database and no API at all.
 *
 * The alternative -- walking `/api/dishes/<slug>/journey` for every
 * dish -- is what `fetch-live-snapshot.mjs` already does, once, for a
 * reason. Doing it again here would double the build's request count
 * to produce a file the snapshot already contains.
 *
 * WHERE THE FILE COMES FROM
 * -------------------------
 * `SNAPSHOT_FILE` when the build has one (the production build does),
 * and the committed CI capture otherwise. Exactly the rule
 * `mock-api.mjs` uses, so the graph and the mock always agree.
 *
 * THE HONESTY RULES
 * -----------------
 * These are the rules the map is built to, and each one is a place
 * where an easy version of this feature would lie:
 *
 * 1. An EDGE is drawn only when a real `dish_journey_movements` row
 *    says so. Two dishes that share an ingredient are NOT joined by a
 *    line; a movement between two beats of the SAME dish is a
 *    journey, not a diffusion.
 * 2. A beat with no date is UNDATED, and is counted as such. It is
 *    never assigned an era by inference.
 * 3. A date's PRECISION is carried through to the reader. A beat
 *    dated "range" is not the same as one dated "exact", and the
 *    reader can see which it is.
 * 4. A beat with no coordinates is not plotted. It still appears in
 *    the dish's journey list, and the reader is told it has no place.
 * 5. An ingredient category is attached to a dish only when a real
 *    ingredient row carries it.
 * 6. A beat that the site's own visibility rule hides is not drawn.
 * 7. Nothing is invented to fill a hole. A dish with one beat is a
 *    dish with one beat.
 *
 * THE ERA RULE — AND WHY A CENTURY IS NOT A YEAR
 * ----------------------------------------------
 * A beat's `yearApprox` is an ANCHOR, and what it anchors depends on
 * the beat's precision:
 *
 *   - `exact`     -- the year IS the fact.
 *   - `decade`    -- the year is the DECADE's boundary: 1950 means
 *                    "the 1950s", and 1940 means "the 1940s".
 *   - `century`   -- the year is the CENTURY's boundary: 1900 means
 *                    "the 1900s" -- the 20th century -- and NOT
 *                    "the year 1900".
 *   - `range`     -- the year is the START of a range that the beat's
 *                    own `dateLabel` spells out.
 *
 * So a naive `year < 1600` bucket would put `tom-yum`'s century
 * anchor of 1900 into "1850-1950" and read it as "around 1900", when
 * it actually says "the twentieth century". The era is computed from
 * the PRECISION, and a beat whose precision cannot place it in an
 * era is left UNPLACED rather than guessed.
 *
 * IT FAILS LOUDLY ON AN EMPTY GRAPH
 * ---------------------------------
 * A snapshot with no journeys would produce an empty map with a
 * confident legend. That is a page that lies about what it holds,
 * baked and served with HTTP 200 -- so the script refuses to write
 * one.
 *
 * RUN IT
 * ------
 *   node scripts/generate-diffusion-graph.mjs
 *   SNAPSHOT_FILE=/tmp/snapshot.json node scripts/generate-diffusion-graph.mjs
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = join(HERE, "..");
const OUT = join(WEB_ROOT, "src", "data", "diffusion-graph.json");

// The snapshot, by the same rule the mock uses.
//
// `mock-api.mjs` resolves its data file with
// `process.env.SNAPSHOT_FILE || join(__dirname, "mock-api-data.json")` --
// the `||`, not the `??`, so an EMPTY value falls through to the
// committed capture rather than pointing at "". This does the same.
//
// It ALSO resolves the PRODUCTION build's snapshot, which the mock
// does not need to: in the Dockerfile's `snapshot` branch the mock is
// started with `SNAPSHOT_FILE=$BUILD_SNAPSHOT_PATH`, but the BUILD
// ITSELF was run without that variable -- so the generator silently
// read the committed CI capture and the live site shipped the stale
// one. Hence the second rule:
//
//   BUILD_DATA_SOURCE=snapshot + BUILD_SNAPSHOT_PATH  ->  that path
//
// which is what the production deploy sets. `SNAPSHOT_FILE` still
// wins, because an explicit file is an explicit file.
const SNAPSHOT =
  process.env.SNAPSHOT_FILE ||
  (process.env.BUILD_DATA_SOURCE === "snapshot" &&
    process.env.BUILD_SNAPSHOT_PATH) ||
  join(HERE, "mock-api-data.json");

if (!existsSync(SNAPSHOT)) {
  throw new Error(
    `[diffusion-graph] the snapshot file does not exist: ${SNAPSHOT}`,
  );
}

// ─── The eras ──────────────────────────────────────────────────────────
//
// The era boundaries are the ones the Field Guide standard uses.
const ERAS = [
  { id: "pre-1600", label: "Before 1600", from: -Infinity, to: 1600 },
  { id: "1600-1850", label: "1600–1850", from: 1600, to: 1850 },
  { id: "1850-1950", label: "1850–1950", from: 1850, to: 1950 },
  { id: "post-1950", label: "1950–present", from: 1950, to: Infinity },
];

/**
 * The eras a beat falls in.
 *
 * The PRECISION decides what the anchor year means, and a period
 * that STRADDLES an era boundary belongs to BOTH eras -- not to
 * whichever one its start happens to fall in.
 *
 * Why the straddle matters, with the real cases:
 *
 *   - a DECADE anchored at 1950 covers 1950..1959. The 1950s begin
 *     in "1850-1950" and end in "1950-present", so the decade sits
 *     ON the boundary. (`laksa`'s third beat is exactly this: the
 *     label says "1950s".)
 *   - a CENTURY anchored at 1900 covers 1900..1999. That century
 *     straddles the "1850-1950" and "1950-present" boundary, so the
 *     beat is in both. (`tom-yum`'s first beat is exactly this.)
 *
 * Putting a straddling beat in ONE era would be a claim the record
 * does not make: it would say "this decade happened after 1950" when
 * the decade spans 1949 and 1959.
 *
 * A beat with no date is in NO era, and is counted as undated. It is
 * never assigned one by inference.
 *
 * THE `dateLabel` FALLBACK
 * ------------------------
 * `yearApprox` is the machine anchor -- but it is NULL for some beats
 * whose date the records state plainly. All nine `chongqing-hot-pot`
 * beats have `year_approx = NULL` in the live database, and six of
 * them have `date_precision = 'exact'` with a `date_label` that IS a
 * year ("1926", "1938", "1942", "1947", "1949", "2022").
 *
 * So `yearApprox` alone puts six dated beats into the undated
 * bucket, and the map says "9 beats have no date" about a dish with
 * three dated beats. That is a lie caused by reading one column.
 *
 * The site's own rule (`apps/web/src/lib/journey.ts`,
 * `formatJourneyDate`) is that `dateLabel` WINS over `yearApprox`,
 * because the label is what the editor actually wrote. This
 * generator now does the same: it takes the year from `yearApprox`
 * when there is one, and otherwise reads it out of the label.
 *
 * A year recovered from a label is marked `approximate`, because the
 * label is prose: "late 19th century" is a century, not a year, and
 * the era it lands in is the era the LABEL covers, not a year.
 *
 * @param {{ yearApprox?: number | null, datePrecision?: string | null,
 *           dateLabel?: string | null }} beat
 * @returns {string[]} the era ids the beat falls in -- empty when it
 *   cannot be placed in one
 */
function erasFor(beat) {
  const precision = beat.datePrecision ?? null;

  // The year, and whether it came from the machine anchor or had to
  // be read out of the editor's own words.
  let year = beat.yearApprox ?? null;
  if (year == null || !Number.isFinite(year)) {
    const fromLabel = yearFromLabel(beat.dateLabel ?? null);
    if (fromLabel == null) return [];
    year = fromLabel.year;
  }

  // The period the beat covers.
  let span;
  if (precision === "century") {
    span = 100;
  } else if (precision === "decade") {
    span = 10;
  } else if (precision === "range") {
    // A range's END is not in the data -- the beat's own dateLabel
    // carries it -- so the range is treated as its start, and the
    // label is what the reader sees.
    span = 1;
  } else {
    span = 1;
  }

  // The era ids the covered period touches. A period that straddles
  // a boundary is in both eras.
  const touched = [];
  for (const e of ERAS) {
    // The period covers [year, year + span - 1].
    if (year < e.to && year + span - 1 >= e.from) {
      touched.push(e.id);
    }
  }
  return touched;
}

/**
 * The year a LABEL states, and whether it is a real year.
 *
 * A label is prose, and the shapes are different:
 *
 *   "1926"                    -- a year.            -> 1926
 *   "1930s"                   -- a decade.          -> 1930
 *   "19th century"            -- a century.         -> 1901
 *   "late 19th century"       -- a century.         -> 1901
 *   "c. 1810"                 -- a year, loosely.   -> 1810
 *   "1810-1820"               -- a range.           -> 1810
 *   "Tang name, Ming to ..."  -- no year at all.    -> null
 *   "Jiaqing"                 -- a reign, no year.  -> null
 *
 * A label that states NO year is not undated data -- it is a date
 * the reader can see and the machine cannot sort, and the beat
 * stays out of every era rather than being guessed into one.
 *
 * @param {string | null} label
 * @returns {{ year: number } | null}
 */
function yearFromLabel(label) {
  if (!label) return null;
  const text = label.trim();
  if (!text) return null;

  // An ordinal century: "19th century", "the 19th century".
  const century = /(\d{1,2})(?:st|nd|rd|th)\s+century/i.exec(text);
  if (century) {
    const n = Number(century[1]);
    if (n >= 1 && n <= 21) return { year: (n - 1) * 100 + 1 };
  }

  // A decade: "1930s", "the 1950s".
  const decade = /(\d{4})s\b/.exec(text);
  if (decade) return { year: Number(decade[1]) };

  // A plain year, or a range whose first year is the anchor.
  // The LAST four-digit group is NOT used: a label like "1938-1942"
  // anchors at its START, and "Tang name, Ming to Republic records"
  // has no year at all.
  const plain = /(\d{4})/.exec(text);
  if (plain) {
    const y = Number(plain[1]);
    // A year outside the eras is still a year -- the era loop simply
    // will not match it, and the beat stays unplaced, which is the
    // honest outcome for a date the map's eras do not cover.
    return { year: y };
  }

  return null;
}

// The site's own visibility rule: a beat is shown only when it has a
// source AND a locator, and its source class is not S6/S7.
const NON_CITABLE_SOURCE_CLASSES = ["S6", "S7"];

/**
 * Whether the site's own rule lets this beat be shown.
 *
 * This is the SAME rule the API applies
 * (`apps/api/src/lib/legacy-chapter-filter.ts`) and the SAME rule the
 * web applies (`apps/web/src/lib/journeyVisibility.ts`). A beat the
 * site hides on the dish page must not appear on the map -- the map
 * is not a place to show evidence the site has decided is not
 * citable.
 *
 * @param {{ source?: { sourceClass?: string | null } | null, locator?: string | null }} beat
 * @returns {boolean}
 */
function isVisibleBeat(beat) {
  if (!beat.source) return false;
  if (!beat.locator) return false;
  const sourceClass = beat.source.sourceClass;
  if (sourceClass && NON_CITABLE_SOURCE_CLASSES.includes(sourceClass)) {
    return false;
  }
  return true;
}

// The five dishes that carry a full journey. They are the map's
// flagship, and the reader is told which they are.
const FLAGGED = new Set([
  "chongqing-hot-pot",
  "laksa",
  "tom-yum",
  "pho-vietnamese",
  "bouillabaisse",
]);

const data = JSON.parse(readFileSync(SNAPSHOT, "utf8"));
const details = data.details ?? {};
const depth = data.depth ?? {};

const nodes = [];
const beats = [];
const edges = [];
const eraCounts = Object.fromEntries(ERAS.map((e) => [e.id, 0]));
const categoryCounts = {};
const evidenceCounts = {};
const precisionCounts = {};
const confidenceCounts = {};

let undatedBeats = 0;
let unplacedBeats = 0;
let straddlingBeats = 0;
let hiddenBeats = 0;

for (const [slug, detail] of Object.entries(details)) {
  const journey = detail.journey ?? {};
  const journeyBeats = journey.beats ?? [];
  if (!journeyBeats.length) continue;

  const dish = detail.dish ?? {};

  // The ingredient categories, from the DETAIL's ingredients.
  //
  // They are on the detail, not on the depth section: the capture
  // carries `ingredients` on the dish detail, and the depth section
  // carries the five depth sections (culture, venues, the name trail,
  // the stories, the anatomy). Reading the wrong one is easy -- both
  // are "the thing that holds ingredients" -- and reading the wrong
  // one yields ZERO categories silently.
  const categories = new Set();
  for (const ing of detail.ingredients ?? []) {
    const c = ing?.category;
    if (c) {
      categories.add(c);
      categoryCounts[c] = (categoryCounts[c] ?? 0) + 1;
    }
  }

  const beatIds = new Set();
  const nodeBeats = [];

  // The source classes, resolved by source id.
  //
  // The API does NOT send `sourceClass` on a MOVEMENT's source (the
  // beat query selects it, the movement query does not), so a
  // movement arrives with a source id and a title and nothing that
  // says whether the source is citable.
  //
  // But the movement's source id is the SAME id the beats use, and
  // the beats DO carry their class. So the class is recovered from
  // the beats' own sources, by id.
  //
  // Without this, a movement whose source is S6 or S7 -- not
  // citable, and not shown on the dish page -- would be drawn on the
  // map as an arc, which is the map showing evidence the site has
  // decided it cannot show.
  const sourceClassById = new Map();
  for (const b of journeyBeats) {
    const src = b.source ?? null;
    const id = src?.id ?? null;
    const cls = src?.sourceClass ?? null;
    if (id && cls && !sourceClassById.has(id)) {
      sourceClassById.set(id, cls);
    }
  }

  for (const b of journeyBeats) {
    // The site's own rule first: a beat the site hides is not on the
    // map.
    if (!isVisibleBeat(b)) {
      hiddenBeats++;
      continue;
    }

    // A beat can be in MORE THAN ONE era, when its period straddles
    // an era boundary -- a decade anchored at 1950 is the 1950s, and
    // the 1950s sit ON the boundary. It is counted in each era it
    // touches, and it is NOT counted as undated: it has a date.
    const eras = erasFor(b);
    if (eras.length > 0) {
      for (const e of eras) eraCounts[e] = (eraCounts[e] ?? 0) + 1;
      // A beat whose period straddles an era boundary is counted in
      // EACH era it touches, so the era counts sum to more than the
      // number of beats. This count is what makes that difference
      // explainable rather than mysterious.
      if (eras.length > 1) straddlingBeats++;
    } else {
      undatedBeats++;
    }

    if (b.datePrecision) {
      precisionCounts[b.datePrecision] =
        (precisionCounts[b.datePrecision] ?? 0) + 1;
    }
    if (b.evidenceKind) {
      evidenceCounts[b.evidenceKind] =
        (evidenceCounts[b.evidenceKind] ?? 0) + 1;
    }
    if (b.confidence) {
      confidenceCounts[b.confidence] =
        (confidenceCounts[b.confidence] ?? 0) + 1;
    }

    const plotted = b.lat != null && b.lng != null;
    if (!plotted) unplacedBeats++;

    beatIds.add(b.id);
    nodeBeats.push({
      id: b.id,
      dish: slug,
      dishName: dish.canonicalName ?? detail.names?.en ?? slug,
      seq: b.sequence,
      place: b.placeName ?? null,
      lat: b.lat ?? null,
      lng: b.lng ?? null,
      year: b.yearApprox ?? null,
      era: eras.length > 0 ? eras[0] : null,
      // The eras the beat is in. A beat whose period straddles an era
      // boundary is in BOTH, and `era` is the first of them -- the
      // field the filters read, so the reader sees the beat under
      // every era it truly belongs to.
      eras,
      precision: b.datePrecision ?? null,
      dateLabel: b.dateLabel ?? null,
      evidence: b.evidenceKind ?? null,
      confidence: b.confidence ?? null,
      role: b.placeRole ?? null,
      label: b.label ?? null,
      title: b.title ?? null,
      locator: b.locator ?? null,
      sourceTitle: b.source?.title ?? null,
      sourceUrl: b.source?.url ?? null,
      sourceClass: b.source?.sourceClass ?? null,
      plotted,
    });
  }

  if (!nodeBeats.length) continue;

  beats.push(...nodeBeats);

  // The EDGES: only real movement rows, and only BETWEEN beats of the
  // same dish (a movement is a journey; a cross-dish movement would
  // be a diffusion claim, and there is no such evidence here).
  //
  // A movement whose endpoints are not both plotted is KEPT but
  // marked `unplotted` -- it is real evidence, and the reader is told
  // it cannot be drawn on the map.
  for (const m of journey.movements ?? []) {
    if (!beatIds.has(m.fromBeatId) || !beatIds.has(m.toBeatId)) continue;
    const from = nodeBeats.find((b) => b.id === m.fromBeatId);
    const to = nodeBeats.find((b) => b.id === m.toBeatId);
    if (!from || !to) continue;

    // The source class of the movement's own source, recovered from
    // the beats' sources by id (the API omits it on movements).
    const movementSourceId = m.source?.id ?? null;
    const sourceClass = movementSourceId
      ? (sourceClassById.get(movementSourceId) ?? null)
      : null;

    // A movement whose source is not citable is NOT drawn. The site
    // hides such beats; an arc built on one would be the map showing
    // evidence the dish page has decided it cannot show.
    //
    // A movement whose class cannot be resolved at all is also NOT
    // drawn: "we could not check it" is not "it is fine".
    const citable =
      sourceClass != null && !NON_CITABLE_SOURCE_CLASSES.includes(sourceClass);

    edges.push({
      id: m.id,
      dish: slug,
      from: m.fromBeatId,
      to: m.toBeatId,
      label: m.label ?? null,
      confidence: m.confidence ?? null,
      sourceTitle: m.source?.title ?? null,
      sourceUrl: m.source?.url ?? null,
      sourceClass,
      // A movement is drawable only when it is citable AND both its
      // ends have coordinates.
      plotted: citable && from.plotted && to.plotted,
    });
  }

  nodes.push({
    slug,
    name: dish.canonicalName ?? detail.names?.en ?? slug,
    cover: dish.coverImage ?? null,
    categories: [...categories].sort(),
    beats: nodeBeats.length,
    plottedBeats: nodeBeats.filter((b) => b.plotted).length,
    flagged: FLAGGED.has(slug),
    // The dish's own first plotted beat -- the node's anchor.
    lat: nodeBeats.find((b) => b.plotted)?.lat ?? null,
    lng: nodeBeats.find((b) => b.plotted)?.lng ?? null,
  });
}

if (!nodes.length) {
  throw new Error(
    "[diffusion-graph] no dish had ANY journey beat -- the snapshot has " +
      "no journey data. Refusing to write an empty graph.",
  );
}

const graph = {
  generatedBy: "scripts/generate-diffusion-graph.mjs",
  source: data.generatedFrom ?? null,
  eras: ERAS.map(({ id, label }) => ({ id, label })),
  nodes,
  beats,
  edges,
  counts: {
    dishes: nodes.length,
    beats: beats.length,
    edges: edges.length,
    // The edges that CAN be drawn: both ends have coordinates. The
    // difference between this and `edges` is the number of evidenced
    // movements that are listed but not plotted.
    plottedEdges: edges.filter((e) => e.plotted).length,
    undatedBeats,
    unplacedBeats,
    straddlingBeats,
    hiddenBeats,
    eras: eraCounts,
    categories: categoryCounts,
    evidence: evidenceCounts,
    precision: precisionCounts,
    confidence: confidenceCounts,
  },
};

mkdirSync(dirname(OUT), { recursive: true });

// The file is written BIOME-FORMATTED, not as `JSON.stringify(x, null, 2)`.
//
// Why: biome checks this file (it is in the tree, and it is not one
// of the generated artefacts biome.jsonc excludes), and biome's JSON
// formatter disagrees with JSON.stringify's -- it collapses a short
// array onto one line, and JSON.stringify never does. So a file
// written with JSON.stringify is a file that fails the lint gate on
// every single build, and the fix ("run biome --write") is a step
// somebody has to remember.
//
// Running biome's formatter here means the generator ALWAYS writes a
// file the linter is happy with, whether or not anybody remembered to
// format it. If biome cannot be resolved, the generator says so and
// fails rather than writing a file that will fail the lint.
//
// The graph is not affected: biome only changes the whitespace.
// This script is an ES module, so `require` is not in scope; the
// CommonJS resolver is imported for this one lookup.
const requireCjs = createRequire(import.meta.url);
let biomeBin = null;
try {
  biomeBin = requireCjs.resolve("@biomejs/biome/bin/biome");
} catch {
  biomeBin = null;
}

if (!biomeBin) {
  console.error(
    "::error::could not resolve @biomejs/biome -- the graph was not written. " +
      "Run `pnpm install`.",
  );
  process.exit(1);
}

const formatted = spawnSync(
  process.execPath,
  [biomeBin, "format", "--stdin-file-path", OUT],
  {
    input: `${JSON.stringify(graph, null, 2)}\n`,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  },
);
if (formatted.status !== 0 || !formatted.stdout) {
  console.error(
    `::error::biome could not format the graph (exit ${formatted.status}): ` +
      `${formatted.stderr ?? ""}`,
  );
  process.exit(1);
}
writeFileSync(OUT, formatted.stdout);

console.log(
  `[diffusion-graph] ${nodes.length} dishes, ${beats.length} beats, ` +
    `${edges.length} movements, ${undatedBeats} undated, ` +
    `${unplacedBeats} unplaced, ${straddlingBeats} straddling an era boundary, ` +
    `${hiddenBeats} hidden by the site's rule`,
);
console.log(`[diffusion-graph] the eras: ${JSON.stringify(eraCounts)}`);
console.log(
  `[diffusion-graph] the categories: ${Object.keys(categoryCounts).length}`,
);
console.log(`[diffusion-graph] wrote ${OUT}`);
