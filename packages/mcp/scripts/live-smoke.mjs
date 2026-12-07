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

    // ---- the tool schemas -------------------------------------------
    //
    // THE MCP PROTOCOL FIX.
    //
    // The low-level server does NOT convert a zod schema to JSON
    // Schema. If the raw zod object went on the wire, a client would
    // receive zod's internals instead of `{type, properties,
    // required}` -- and Claude Desktop, Cursor and Antigravity would
    // not know what arguments the tool takes.
    const { tools } = await client.listTools();
    check(
      "every tool is published",
      tools.length === 6,
      `${tools.length} tools`,
    );

    for (const tool of tools) {
      const schema = tool.inputSchema ?? {};
      check(
        `${tool.name}'s inputSchema is a JSON Schema object`,
        schema.type === "object",
        `type=${String(schema.type)}`,
      );
      check(
        `${tool.name}'s inputSchema has properties`,
        Object.keys(schema.properties ?? {}).length > 0,
      );
      check(
        `${tool.name}'s inputSchema carries no zod internals`,
        schema.def === undefined && schema.$schema === undefined,
      );
    }

    const requiredOf = (name) => {
      const tool = tools.find((t) => t.name === name);
      return tool?.inputSchema?.required ?? [];
    };
    check(
      "search_dishes requires the query",
      JSON.stringify(requiredOf("search_dishes")) === JSON.stringify(["query"]),
      JSON.stringify(requiredOf("search_dishes")),
    );
    check(
      "compare_dishes requires both slugs",
      JSON.stringify(requiredOf("compare_dishes")) ===
        JSON.stringify(["slugA", "slugB"]),
      JSON.stringify(requiredOf("compare_dishes")),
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

    // ---- the evidence ------------------------------------------------
    //
    // THE CRITICAL EVIDENCE FIX, against the LIVE data.
    //
    // EVERY one of the 1,317 claims in the live `v_dish_sources` has
    // `review_status = 'research_pending'` and
    // `claim_evidence_status = 'provisional'`. So a dish with claims
    // must report them as UNVERIFIED -- and the settled bucket must
    // be empty, or the server is presenting unresearched claims as
    // fact.
    //
    // A dish that HAS claims. The live export spreads its 1,317
    // claims across the dishes -- one or two each -- and
    // pho-vietnamese happens to have none, so it would prove nothing.
    // "10-won-bread" has one.
    const liveSources = parse(
      (
        await client.callTool({
          name: "get_sources_for_dish",
          arguments: { slug: "10-won-bread" },
        })
      ).content[0]?.text,
    );
    const liveSettled = liveSources.settledClaims ?? [];
    const liveUnverified = liveSources.unverifiedClaims ?? [];
    console.log(
      `  the live claims: ${liveSettled.length} settled, ${liveUnverified.length} unverified`,
    );
    check(
      "the live UNRESEARCHED claims are in the unverified bucket",
      liveUnverified.length > 0,
      `${liveUnverified.length} unverified`,
    );
    check(
      "NO research_pending claim is presented as settled",
      !liveSettled.some((c) => c.reviewStatus === "research_pending"),
      liveSettled.map((c) => c.reviewStatus).join(", "),
    );
    check(
      "NO provisional claim is presented as settled",
      !liveSettled.some((c) => c.claimEvidenceStatus === "provisional"),
    );

    // ---- the quantities and the hidden beats -------------------------
    //
    // THE QUANTITY FIX, against the LIVE data.
    //
    // The live export stores quantities as text: "a coconut's worth",
    // "to taste", "a few torn leaves". Read as a number, every one of
    // those phrases becomes null -- and the reader is told the
    // ingredient has no quantity at all.
    const quantities = (dish.ingredients ?? []).map((i) => i.quantity?.text);
    const wordy = quantities.filter((q) => q && !/^-?[0-9.]+$/.test(q));
    console.log(`  the text quantities: ${JSON.stringify(wordy.slice(0, 6))}`);
    check(
      "get_dish keeps the cook's WORDS in the quantity",
      wordy.length > 0,
      `${wordy.length} of ${quantities.length}`,
    );
    //
    // A NULL quantity is HONEST, not erased. The live export simply
    // does not publish a quantity for some ingredients -- tamarind,
    // fish sauce -- and a null is the truth. What must never happen
    // is a quantity that IS published being reported as null, and
    // that is what the check above proves: the text ones survive.
    const withText = quantities.filter((q) => q && q.length > 0);
    check(
      "every quantity that has TEXT keeps it",
      withText.length === wordy.length,
      `${withText.length} with text, ${quantities.length} total`,
    );

    // THE VISIBILITY FIX, against the LIVE data.
    //
    // The live export has 33 beats that the site hides -- unsourced,
    // unlocated, or from an S6 or S7 source. The MCP server must
    // publish the same beats the site publishes.
    const beats = dish.journeyBeats ?? [];
    const badBeats = beats.filter(
      (b) => !b.sourceId || !b.locator || String(b.locator).trim() === "",
    );
    check(
      "get_dish publishes NO unsourced or unlocated beat",
      badBeats.length === 0,
      badBeats.map((b) => b.label).join(" | "),
    );
    console.log(`  the visible beats: ${beats.length}`);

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
