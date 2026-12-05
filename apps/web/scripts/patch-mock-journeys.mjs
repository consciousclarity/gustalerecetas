#!/usr/bin/env node
/**
 * PATCH THE JOURNEYS INTO THE MOCK DATA.
 *
 * WHY THIS EXISTS.
 *
 * The mock's data file (`mock-api-data.json`) was captured before the
 * journey bundles were applied, so every dish's `detail.journey` is
 * absent and the mock answers `/journey` with an empty shell. The
 * journey cards therefore never render in the local preview, and the
 * Phase B gate has nothing to check.
 *
 * The fix on the deploy is PR #408's content-version invalidation:
 * the snapshot is re-fetched when the CONTENT moves, and the content DID
 * move when the bundles landed.
 *
 * IT TOUCHES ONLY THE LOCAL MOCK DATA FILE. Nothing live is written.
 *
 * ── THE SHAPE RULE ──────────────────────────────────────────────────
 *
 * `apps/api/test/mock-data.test.ts` asserts that EVERY detail carries
 * the SAME key set as the first one. A capture that gave six dishes a
 * `journey` key and left 1,468 without one would fail that contract
 * test -- correctly, because a build would then bake pages with and
 * without a section, and the build would pass.
 *
 * So the key goes on EVERY detail, and the dishes that have no
 * journey carry an empty one. That is also what the live API does:
 * `/api/dishes/:slug/journey` answers `status: "gap"` for a dish with
 * no chronology, and the detail carries the journey alongside its
 * other sections.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = join(HERE, "mock-api-data.json");
const API = process.env.PUBLIC_API_BASE ?? "https://api.gustale.com";

/**
 * THE DISHES THE GATE AND THE SCREENSHOTS USE.
 *
 * A populated dish with several chapters, a dish whose journey carries
 * capture keys (so the sanitiser is exercised), and the zero-chapter
 * dish.
 */
const SLUGS = [
  "bouillabaisse",
  "chongqing-hot-pot",
  "pho-vietnamese",
  "laksa",
  "tom-yum",
  "moussaka",
];

const data = JSON.parse(readFileSync(DATA, "utf-8"));
const details = data.details ?? {};

let patched = 0;
for (const slug of SLUGS) {
  const detail = details[slug];
  if (!detail) {
    console.log(`  SKIP  ${slug} -- not in the mock data`);
    continue;
  }
  const res = await fetch(
    `${API}/api/dishes/${encodeURIComponent(slug)}/journey`,
  );
  if (!res.ok) {
    console.log(`  SKIP  ${slug} -- the API answered ${res.status}`);
    continue;
  }
  const journey = await res.json();
  const beats = journey.beats ?? [];
  detail.journey = journey;
  patched += 1;
  console.log(
    `  OK    ${slug} -- ${beats.length} beat(s), status ${journey.status ?? "(none)"}`,
  );
}

/**
 * EVERY OTHER DISH GETS AN EMPTY JOURNEY.
 *
 * Not because it has one, but because the key set must be the SAME for
 * every detail -- and because the live API answers a dish with no
 * chronology with `status: "gap"` and no beats. The mock says the same
 * thing, so the pages that read it say the same thing.
 */
const EMPTY_JOURNEY = {
  slug: "",
  beats: [],
  lineages: [],
  movements: [],
  status: "gap",
  withheld: 0,
};

for (const [slug, detail] of Object.entries(details)) {
  if (detail.journey) continue;
  detail.journey = { ...EMPTY_JOURNEY, slug };
}

// THE KEY SET MUST BE IDENTICAL FOR EVERY DETAIL.
const reference = Object.keys(details[Object.keys(details)[0]] ?? {}).sort();
const mismatched = Object.entries(details).filter(
  ([, detail]) => Object.keys(detail).sort().join(",") !== reference.join(","),
);
if (mismatched.length > 0) {
  console.error(
    `  ERROR  ${mismatched.length} detail(s) have a different key set. The mock's contract test would fail.`,
  );
  process.exitCode = 1;
}

writeFileSync(DATA, `${JSON.stringify(data, null, 2)}\n`);
console.log(`patched ${patched} journey(s) into ${DATA}`);
