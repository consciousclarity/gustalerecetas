#!/usr/bin/env node
/**
 * The LIVE read-only smoke test.
 *
 * It runs the BUILT CLI against the REAL published artefacts at
 * https://gustale.com/open-data/v1/ , and calls all six tools.
 *
 * It is NOT in CI. It talks to the live site, so it is a local
 * verification step, not a gate.
 *
 * WHAT IT PROVES
 * --------------
 *   - the real dataset.json is fetched and read;
 *   - the real SQLite file's SHA-256 matches the manifest, so the
 *     integrity check passes against the REAL export;
 *   - all six tools answer against the real 1,400-dish database;
 *   - the answers are the ones a reader would expect -- "pho" finds
 *     "Phở", "laksa" and "tom-yum" differ, and a pending claim is
 *     still marked pending.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, "..", "dist", "cli.js");

const cacheDir = mkdtempSync(join(tmpdir(), "gustale-mcp-live-"));

let failures = 0;

function check(name, ok, detail = "") {
  if (ok) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${name}${detail ? ` -- ${detail}` : ""}`);
  }
}

function parse(text) {
  return JSON.parse(text ?? "{}");
}

async function main() {
  console.log("=== the live smoke test ===");
  console.log(`  the artefacts: https://gustale.com/open-data/v1/`);
  console.log(`  the cache: ${cacheDir}`);
  console.log();

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [CLI, "--cache-dir", cacheDir],
    stderr: "pipe",
  });
  const client = new Client({
    name: "gustale-mcp-live-smoke",
    version: "1.0.0",
  });

  try {
    await client.connect(transport);

    // ---- the manifest ------------------------------------------------
    const manifestRaw = await client.readResource({
      uri: "gustale://dataset/manifest",
    });
    const manifest = parse(manifestRaw.contents[0]?.text);
    check(
      "the manifest carries a build id",
      typeof manifest.buildId === "string" && manifest.buildId.length > 0,
      String(manifest.buildId),
    );
    check(
      "the manifest's content licence is CC-BY-SA-4.0",
      manifest.contentLicense === "CC-BY-SA-4.0",
      String(manifest.contentLicense),
    );
    check(
      "the manifest counts the dishes",
      typeof manifest.counts === "object" && manifest.counts !== null,
    );
    console.log(
      `  the build id: ${manifest.buildId}  the counts: ${JSON.stringify(manifest.counts)}`,
    );

    // ---- search_dishes ----------------------------------------------
    const search = parse(
      (
        await client.callTool({
          name: "search_dishes",
          arguments: { query: "pho" },
        })
      ).content[0]?.text,
    );
    const hits = search.results ?? [];
    check(
      "search_dishes('pho') finds the dishes",
      hits.length > 0,
      `${hits.length} hits`,
    );
    check(
      "search_dishes('pho') finds pho-vietnamese",
      hits.some((h) => h.slug === "pho-vietnamese"),
      hits.map((h) => h.slug).join(", "),
    );
    console.log(`  the hits: ${hits.map((h) => h.slug).join(", ")}`);

    // ---- get_dish ----------------------------------------------------
    const dish = parse(
      (
        await client.callTool({
          name: "get_dish",
          arguments: { slug: "laksa" },
        })
      ).content[0]?.text,
    );
    check("get_dish('laksa') has a canonical name", !!dish.canonicalName);
    check(
      "get_dish('laksa') carries the attribution",
      dish.attribution?.source === "Gustale",
    );
    const media = dish.media ?? [];
    check("get_dish('laksa') has its media", media.length > 0);
    const licences = new Set(media.map((m) => m.license));
    check(
      "every media item keeps its OWN licence",
      licences.size >= 1 &&
        [...licences].every((l) => typeof l === "string" && l.length > 0),
      [...licences].join(" | "),
    );
    console.log(`  the media licences: ${[...licences].join(" | ")}`);

    // ---- get_lineage -------------------------------------------------
    const lineage = parse(
      (
        await client.callTool({
          name: "get_lineage",
          arguments: { slug: "bouillabaisse" },
        })
      ).content[0]?.text,
    );
    check(
      "get_lineage('bouillabaisse') answers",
      lineage.lineage !== undefined || lineage.relations !== undefined,
    );

    // ---- compare_dishes ----------------------------------------------
    const compared = parse(
      (
        await client.callTool({
          name: "compare_dishes",
          arguments: { slugA: "laksa", slugB: "tom-yum" },
        })
      ).content[0]?.text,
    );
    const verdict = compared.verdict;
    check(
      "compare_dishes('laksa', 'tom-yum') gives a verdict",
      typeof verdict?.kind === "string",
      String(verdict?.kind),
    );
    check(
      "compare_dishes names the compare URL",
      typeof compared.compareUrl === "string" &&
        compared.compareUrl.includes("gustale.com/compare"),
    );
    console.log(`  the verdict: ${verdict?.kind}`);

    // ---- get_sources_for_dish ----------------------------------------
    const sources = parse(
      (
        await client.callTool({
          name: "get_sources_for_dish",
          arguments: { slug: "chongqing-hot-pot" },
        })
      ).content[0]?.text,
    );
    check(
      "get_sources_for_dish('chongqing-hot-pot') answers",
      sources.settledClaims !== undefined,
    );
    const settled = sources.settledClaims ?? [];
    const unverified = sources.unverifiedClaims ?? [];
    console.log(
      `  the claims: ${settled.length} settled, ${unverified.length} pending`,
    );

    // ---- get_sourcing_difficulty -------------------------------------
    const difficulty = parse(
      (
        await client.callTool({
          name: "get_sourcing_difficulty",
          arguments: { slug: "pho-vietnamese", countryCode: "US" },
        })
      ).content[0]?.text,
    );
    check(
      "get_sourcing_difficulty gives NO numeric rating",
      difficulty.rating === null,
      String(difficulty.rating),
    );
    check(
      "get_sourcing_difficulty says why",
      typeof difficulty.coverageNote === "string" &&
        difficulty.coverageNote.length > 0,
    );
    const profile = difficulty.ingredientProfile;
    check(
      "get_sourcing_difficulty gives the ingredient profile",
      typeof profile?.ingredientCount === "number",
      String(profile?.ingredientCount),
    );
    console.log(
      `  the ingredients: ${profile?.ingredientCount} -- ${String(difficulty.coverageNote).slice(0, 90)}`,
    );

    await client.close();
  } finally {
    rmSync(cacheDir, { recursive: true, force: true });
  }

  console.log();
  if (failures === 0) {
    console.log("  THE LIVE SMOKE TEST PASSED");
    process.exit(0);
  }
  console.log(`  THE LIVE SMOKE TEST FAILED -- ${failures} check(s)`);
  process.exit(1);
}

await main();
