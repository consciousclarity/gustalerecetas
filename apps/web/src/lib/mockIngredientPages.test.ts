/**
 * The production site is built from a live snapshot, served by the same
 * mock that serves CI. A sample page must never reach it, and a real page
 * must.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const MOCK = fileURLToPath(
  new URL("../../scripts/mock-api.mjs", import.meta.url),
);

async function serve(port: number, snapshot: object | null) {
  const dir = mkdtempSync(join(tmpdir(), "ingredients-"));
  const file = join(dir, "snapshot.json");
  if (snapshot) writeFileSync(file, JSON.stringify(snapshot));
  const env = { ...process.env };
  delete env.SNAPSHOT_FILE;
  if (snapshot) env.SNAPSHOT_FILE = file;
  const child = spawn(process.execPath, [MOCK, "--port", String(port)], {
    env,
    stdio: "ignore",
  });
  const get = async (path: string) =>
    (await fetch(`http://127.0.0.1:${port}${path}`)).json();
  for (let i = 0; ; i++) {
    try {
      await get("/api/ingredients");
      break;
    } catch (err) {
      if (i > 100) throw err;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  return {
    get,
    stop: () => {
      child.kill();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

const dish = {
  slug: "d1",
  canonicalName: "Dish One",
  status: "published",
  updatedAt: "2026-01-01",
};
const potato = { slug: "potato", name: "Potato", category: "potatoes" };
const saffron = {
  slug: "saffron",
  canonicalName: "Saffron",
  category: "aril-spices",
  dishCount: 0,
};
const snapshot = {
  list: [dish],
  details: { d1: { dish, ingredients: [potato] } },
  ingredients: {
    ingredients: [saffron],
    details: {
      saffron: {
        ingredient: { ...saffron, scientificName: "Crocus sativus" },
        page: { short: "the real page" },
        image: null,
        dishes: [],
      },
    },
  },
};

test("a live snapshot gets no sample page, and keeps its real one", async () => {
  const api = await serve(18751, snapshot);
  try {
    const drafted = await api.get("/api/ingredients/potato");
    assert.equal(drafted.page, null);
    assert.equal(drafted.image, null);
    const real = await api.get("/api/ingredients/saffron");
    assert.equal(real.page.short, "the real page");
    assert.equal(real.ingredient.scientificName, "Crocus sativus");
    const { ingredients } = await api.get("/api/ingredients?limit=200");
    assert.deepEqual(
      ingredients.map((i: { slug: string }) => i.slug),
      ["potato", "saffron"],
    );
  } finally {
    api.stop();
  }
});

test("the offline build has a sample to draw", async () => {
  const api = await serve(18752, null);
  try {
    const { page, image } = await api.get("/api/ingredients/potato");
    assert.equal(page.journey.steps.length, 6);
    assert.ok(image.publicUrl);
  } finally {
    api.stop();
  }
});
