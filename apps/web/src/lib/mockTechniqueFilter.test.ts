/**
 * The build server answers `technique` and `category` like the API does.
 *
 * It ignored the parameter, so each page under /dishes/technique/ was built
 * with all 100 dishes on it. And with the live snapshot, whose `map` is the
 * API's own answer, it gave no technique names at all.
 */
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPTS = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "scripts",
);
const running: ChildProcess[] = [];
const temp = mkdtempSync(join(tmpdir(), "mock-technique-"));

after(() => {
  for (const p of running) p.kill();
  rmSync(temp, { recursive: true, force: true });
});

async function start(port: number, snapshot?: string): Promise<string> {
  const child = spawn(
    process.execPath,
    [join(SCRIPTS, "mock-api.mjs"), `--port=${port}`],
    {
      env: {
        ...process.env,
        ...(snapshot ? { SNAPSHOT_FILE: snapshot } : {}),
      },
      stdio: "ignore",
    },
  );
  running.push(child);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${base}/api/dishes?limit=1`)).ok) return base;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("the build server did not start");
}

async function check(base: string) {
  const map = await (await fetch(`${base}/api/dishes/map`)).json();
  const names = map.facets.technique.map((t: { value: string }) => t.value);
  assert.ok(names.includes("steaming"), "the technique names are missing");

  const all = await (await fetch(`${base}/api/dishes?limit=1`)).json();
  const some = await (
    await fetch(`${base}/api/dishes?limit=1&technique=steaming`)
  ).json();
  assert.ok(some.total > 0 && some.total < all.total, "the filter is ignored");

  const bucket = await (
    await fetch(`${base}/api/dishes?limit=1&technique=salad`)
  ).json();
  assert.equal(bucket.total, 0);

  // The category filter reads the dish's own record, as the API does.
  const details = JSON.parse(
    readFileSync(join(SCRIPTS, "mock-api-data.json"), "utf8"),
  ).details as Record<string, { categories?: { slug: string }[] }>;
  const listed = await (
    await fetch(`${base}/api/dishes?limit=100&category=indonesian-cuisine`)
  ).json();
  const listedSlugs = listed.dishes.map((d: { slug: string }) => d.slug);
  assert.ok(listed.total >= 5, "a cuisine finds no dishes");
  const vocabulary = await (await fetch(`${base}/api/categories`)).json();
  assert.ok(
    vocabulary.categories.some(
      (c: { slug: string }) => c.slug === "indonesian-cuisine",
    ),
    "the cuisines are not in the vocabulary, so they get no page",
  );
  for (const slug of listedSlugs)
    assert.ok(
      details[slug]?.categories?.some((c) => c.slug === "indonesian-cuisine"),
      `${slug} is not in the category`,
    );
}

describe("the build server and the technique filter", () => {
  it("filters with the committed capture", async () => {
    await check(await start(18941));
  });

  it("filters with a live snapshot, whose map is the API's own answer", async () => {
    const data = JSON.parse(
      readFileSync(join(SCRIPTS, "mock-api-data.json"), "utf8"),
    );
    const { mapMeta, ...rest } = data;
    const file = join(temp, "snapshot.json");
    writeFileSync(
      file,
      JSON.stringify({ ...rest, map: { dishes: data.map, ...mapMeta } }),
    );
    await check(await start(18942, file));
  });
});
