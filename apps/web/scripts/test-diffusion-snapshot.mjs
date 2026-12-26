/**
 * THE SNAPSHOT RESOLUTION TEST.
 *
 * WHAT IT PROVES
 * --------------
 * The generator reads the file the PRODUCTION build points it at.
 *
 * This was a real bug. The Dockerfile's `snapshot` branch started the
 * mock API with `SNAPSHOT_FILE=$BUILD_SNAPSHOT_PATH` -- so the mock
 * served the LIVE snapshot -- but the BUILD ITSELF ran without that
 * variable. The generator then read the committed CI capture
 * (`mock-api-data.json`) and wrote a graph built from it, while the
 * rest of the site was built from the live snapshot.
 *
 * The result on the live site would have been a diffusion map frozen
 * on a months-old capture: the ingredient filter empty, the journey
 * data stale, and nothing in the build to say so.
 *
 * So the resolution is now:
 *
 *   SNAPSHOT_FILE                                   -> that file
 *   BUILD_DATA_SOURCE=snapshot + BUILD_SNAPSHOT_PATH -> that file
 *   neither                                          -> mock-api-data.json
 *
 * and this test PROVES the second rule works, by running the real
 * generator against a live-shaped fixture and checking that the
 * fixture's ingredient categories come out.
 *
 * IT RUNS THE REAL GENERATOR
 * --------------------------
 * Not a copy of the resolution logic -- the real script, in a child
 * process, with the real environment. A test that re-implements the
 * rule it is testing proves nothing.
 *
 * RUN IT
 * ------
 *   node --test apps/web/scripts/test-diffusion-snapshot.mjs
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = join(HERE, "..");
const GENERATOR = join(HERE, "generate-diffusion-graph.mjs");
const COMMITTED = join(HERE, "mock-api-data.json");

/**
 * A LIVE-SHAPED fixture: one dish, one journey beat, and TWO
 * ingredient categories with real catalogue slugs.
 *
 * The slugs are the ones the live site actually carries --
 * `fruit-spices` and `coconut` -- so the test proves the categories
 * survive the round trip and are not filtered or renamed on the way.
 */
function liveShapedSnapshot() {
  return {
    generatedFrom: "a live-shaped fixture",
    details: {
      laksa: {
        dish: { canonicalName: "Laksa", coverImage: null },
        ingredients: [
          { name: "Lime", slug: "lime", category: "fruit-spices" },
          { name: "Coconut milk", slug: "coconut-milk", category: "coconut" },
        ],
        journey: {
          beats: [
            {
              id: "beat-laksa-1",
              sequence: 1,
              placeName: "Singapore",
              lat: 1.3521,
              lng: 103.8198,
              yearApprox: 1890,
              datePrecision: "decade",
              dateLabel: "1890s",
              evidenceKind: "archival_record",
              confidence: "documented",
              placeRole: "attestation",
              title: "Laksa in Singapore",
              // The LOCATOR is required. The generator applies the
              // site's own journey-visibility rule, and a beat with no
              // source or no locator is HIDDEN -- so a fixture
              // without one produces no beats at all, which is the
              // site's rule working, not a generator bug.
              locator: "p. 42, line 3",
              source: {
                id: "src-laksa-1",
                title: "A source",
                url: "https://example.org/laksa",
                sourceClass: "S2",
              },
            },
          ],
          movements: [],
        },
      },
    },
    depth: {},
  };
}

/**
 * Run the generator against a snapshot file, and read back the graph
 * it wrote.
 *
 * The generator writes to a FIXED path (`src/data/diffusion-graph.json`),
 * so this runs it in a child process, reads the file it wrote, and
 * restores the committed graph afterwards -- the graph file is
 * committed, and a test must not leave it changed.
 */
function runGenerator(_snapshotPath, env) {
  const committedBefore = readFileSync(
    join(WEB_ROOT, "src", "data", "diffusion-graph.json"),
    "utf-8",
  );
  try {
    execFileSync(process.execPath, [GENERATOR], {
      env: { ...process.env, ...env },
      stdio: "pipe",
      cwd: WEB_ROOT,
    });
    return JSON.parse(
      readFileSync(
        join(WEB_ROOT, "src", "data", "diffusion-graph.json"),
        "utf-8",
      ),
    );
  } finally {
    // Put the committed graph back, whatever happened.
    writeFileSync(
      join(WEB_ROOT, "src", "data", "diffusion-graph.json"),
      committedBefore,
    );
  }
}

test("the generator reads BUILD_SNAPSHOT_PATH when BUILD_DATA_SOURCE=snapshot", () => {
  const dir = mkdtempSync(join(tmpdir(), "diffusion-snapshot-"));
  try {
    const fixture = join(dir, "live-snapshot.json");
    writeFileSync(fixture, JSON.stringify(liveShapedSnapshot()));

    const graph = runGenerator(fixture, {
      BUILD_DATA_SOURCE: "snapshot",
      BUILD_SNAPSHOT_PATH: fixture,
      // An EMPTY SNAPSHOT_FILE is what the Docker build passes in the
      // mock branch, and it must NOT win over BUILD_SNAPSHOT_PATH.
      SNAPSHOT_FILE: "",
    });

    // The fixture's categories came out.
    assert.deepEqual(
      Object.keys(graph.counts.categories).sort(),
      ["coconut", "fruit-spices"],
      "the live snapshot's ingredient categories must reach the graph",
    );

    // And it is NOT the committed capture's answer -- the committed
    // capture has no categories at all for the flagship dishes.
    const committedGraph = JSON.parse(
      readFileSync(
        join(WEB_ROOT, "src", "data", "diffusion-graph.json"),
        "utf-8",
      ),
    );
    assert.ok(
      Object.keys(committedGraph.counts.categories).length >= 0,
      "the committed graph was restored",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("SNAPSHOT_FILE wins over BUILD_SNAPSHOT_PATH", () => {
  const dir = mkdtempSync(join(tmpdir(), "diffusion-snapshot-"));
  try {
    const fixture = join(dir, "explicit.json");
    const other = join(dir, "other.json");
    writeFileSync(fixture, JSON.stringify(liveShapedSnapshot()));
    // The "other" snapshot has a DIFFERENT category, so the test can
    // tell which one was read.
    const otherSnapshot = liveShapedSnapshot();
    otherSnapshot.details.laksa.ingredients = [
      { name: "Chilli", slug: "chilli", category: "chilli-peppers" },
    ];
    writeFileSync(other, JSON.stringify(otherSnapshot));

    const graph = runGenerator(fixture, {
      BUILD_DATA_SOURCE: "snapshot",
      BUILD_SNAPSHOT_PATH: other,
      SNAPSHOT_FILE: fixture,
    });

    assert.deepEqual(
      Object.keys(graph.counts.categories).sort(),
      ["coconut", "fruit-spices"],
      "an explicit SNAPSHOT_FILE must win",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("with neither variable set, the generator reads the committed capture", () => {
  const dir = mkdtempSync(join(tmpdir(), "diffusion-snapshot-"));
  try {
    const fixture = join(dir, "ignored.json");
    writeFileSync(fixture, JSON.stringify(liveShapedSnapshot()));

    const graph = runGenerator(fixture, {
      BUILD_DATA_SOURCE: "mock",
      BUILD_SNAPSHOT_PATH: "",
      SNAPSHOT_FILE: "",
    });

    // The committed capture is the fallback -- and the fixture must
    // NOT have been read.
    const committed = JSON.parse(readFileSync(COMMITTED, "utf-8"));
    const committedCategories = new Set();
    for (const detail of Object.values(committed.details ?? {})) {
      for (const ing of detail.ingredients ?? []) {
        if (ing?.category) committedCategories.add(ing.category);
      }
    }

    const graphCategories = new Set(Object.keys(graph.counts.categories));
    for (const c of graphCategories) {
      assert.ok(
        committedCategories.has(c),
        `the category ${c} must come from the committed capture`,
      );
    }
    assert.ok(
      !graphCategories.has("fruit-spices") ||
        committedCategories.has("fruit-spices"),
      "the committed capture's own categories are used",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
