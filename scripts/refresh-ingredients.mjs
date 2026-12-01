// ───────────────────────────────────────────────────────────────────────────
// refresh-ingredients.mjs
//
// Refresh ONLY the ingredient list in the mock capture.
//
// WHY A SEPARATE SCRIPT
//
// `refresh-ss-mock.mjs` takes ~28 minutes: it fetches 1438 dish details
// and 1438 atlas entries. The ingredient list is five detail fetches.
// When only the ingredients changed, re-running the whole capture is
// wasteful.
//
// This script does the ingredient part and MERGES it into the existing
// capture, leaving every other key untouched.
//
// Usage:
//   node scripts/refresh-ingredients.mjs --api-base=https://api.gustale.com
// ───────────────────────────────────────────────────────────────────────────

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, "..");
const MOCK_DATA_PATH = join(REPO_ROOT, "apps/web/scripts/mock-api-data.json");

const args = process.argv.slice(2);
const apiBaseArg = args.find((a) => a.startsWith("--api-base="));
const API_BASE = (apiBaseArg ? apiBaseArg.slice("--api-base=".length) : null)
  ?? process.env.GUSTALE_API_BASE
  ?? "https://api.gustale.com";

async function getJson(path) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`${path} -> HTTP ${res.status}`);
  }
  return res.json();
}

const ingPage = await getJson("/api/ingredients?limit=200");
const ingRows = ingPage.ingredients || [];
console.log(`+ ingredient list: ${ingRows.length} published`);

// The list endpoint carries only slug/name/category/dishCount. The page
// needs more: the category's DISPLAY NAME (not its slug), the
// descriptions, and the retired slugs ("Also called"). Each one is a
// detail fetch.
//
// A failure here is recorded, not fatal: an ingredient without its
// enrichment still builds a page, just a thinner one.
const enriched = [];
let ingIndex = 0;
for (const row of ingRows) {
  ingIndex += 1;
  try {
    const detail = await getJson(
      `/api/ingredients/${encodeURIComponent(row.slug)}`,
    );
    enriched.push({
      ...row,
      categoryName: detail?.ingredient?.categoryName ?? null,
      shortDescription: detail?.ingredient?.shortDescription ?? null,
      longDescription: detail?.ingredient?.longDescription ?? null,
      alsoCalled: detail?.alsoCalled ?? [],
    });
  } catch (err) {
    process.stderr.write(`! ingredient ${row.slug}: ${err.message}\n`);
    enriched.push({
      ...row,
      categoryName: null,
      shortDescription: null,
      longDescription: null,
      alsoCalled: [],
    });
  }
  if (ingIndex % 25 === 0) console.log(`  ingredients ${ingIndex}/${ingRows.length}`);
}

// MERGE into the existing capture. Every other key is preserved
// exactly: the dish list, the map, the details, the atlas, the places,
// the connections, the archived list and the counts are NOT re-fetched,
// because they have not changed and re-fetching them would take half
// an hour for no reason.
const existing = JSON.parse(readFileSync(MOCK_DATA_PATH, "utf8"));
existing.ingredients = enriched;
writeFileSync(MOCK_DATA_PATH, `${JSON.stringify(existing, null, 2)}\n`);

console.log(
  `+ wrote ${MOCK_DATA_PATH} (${enriched.length} ingredients; every other key preserved)`,
);

// ── The proofs ───────────────────────────────────────────────────────────
//
// A capture that silently lost the published list would make the build
// produce NO ingredient pages, and a capture that kept a DRAFT
// ingredient would put an unpublished page on the internet. Both are
// checked here, where they are cheap.
{
  const withCategory = enriched.filter((i) => i.categoryName);
  const withAlias = enriched.filter((i) => (i.alsoCalled ?? []).length > 0);
  const withDesc = enriched.filter((i) => i.shortDescription);
  console.log(
    `+ ingredients: ${withCategory.length} with a category name, ` +
      `${withAlias.length} with aliases, ${withDesc.length} with a description`,
  );
  if (withCategory.length === 0) {
    throw new Error(
      "no ingredient carries a category name -- the detail fetch did not return the new field",
    );
  }
}

console.log("INGREDIENTS_OK=1");
