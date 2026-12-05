#!/usr/bin/env node
/**
 * PATCH THE JOURNEYS INTO THE MOCK DATA.
 *
 * WHY THIS EXISTS.
 *
 * The mock's data file (`mock-api-data.json`) was generated before the
 * journey bundles were applied, so every dish's `detail.journey` is
 * absent and the mock answers `/journey` with an empty shell. The
 * journey cards therefore never render in the local preview, and the
 * Phase B gate has nothing to check.
 *
 * The fix on the deploy is PR #408's content-version invalidation: the
 * snapshot is re-fetched when the CONTENT moves, and the content DID
 * move when the bundles landed.
 *
 * This script is the local equivalent -- it fetches the journeys for
 * the dishes the gate and the screenshots use, and writes them into
 * the mock data, so the local preview shows what production shows.
 *
 * IT TOUCHES ONLY THE LOCAL MOCK DATA FILE. Nothing live is written.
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

writeFileSync(DATA, `${JSON.stringify(data, null, 2)}\n`);
console.log(`patched ${patched} journey(s) into ${DATA}`);
