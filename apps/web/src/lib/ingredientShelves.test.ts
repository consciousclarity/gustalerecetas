import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  byLetter,
  fillShelves,
  matchesSearch,
  SHELVES,
  type ShelfItem,
  searchWords,
  shelfOf,
} from "./ingredientShelves.ts";

const migration = readFileSync(
  new URL(
    "../../../../db/migrations/0020_gus242_ingredient_categories.sql",
    import.meta.url,
  ),
  "utf-8",
);
const categories = [
  ...new Set(
    [
      ...migration
        .slice(migration.indexOf("-- The FoodOn-derived rows (parents first)"))
        .matchAll(/^\s*\('([a-z0-9-]+)'/gm),
    ].map((m) => m[1] as string),
  ),
];

const item = (name: string, more: Partial<ShelfItem> = {}): ShelfItem => ({
  slug: name.toLowerCase(),
  name,
  category: null,
  short: null,
  names: [],
  drawn: false,
  ...more,
});

test("only what no cook looks for is left without a kitchen shelf", () => {
  assert.equal(categories.length, 380);
  const left = categories.filter((c) => shelfOf("", c) === "more");
  const chemistry =
    /^(vitamin|omega|poly|phyto|natural-food|artificial|enzymes|live-micro|micro-phyte|other-(ingredients|procaryotes|regulated)|processing|major-isolated|preservative|antioxidant|emulsifier|taste-enhancing|home-preparation|bird-nest|collagen|gelatine|hyaluronic|carotenoids|carnitine|creatine|bromine|calcium|chromium|copper|fluorine|iodine|iron|magnesium|manganese|molybdenum|phosphorus|potassium|selenium|zinc)/;
  assert.deepEqual(
    left.filter((c) => !chemistry.test(c)),
    [],
  );
});

test("a category stands where a cook looks for it", () => {
  const expected: Record<string, string> = {
    "cucurbits-fruiting-vegetables": "vegetables",
    "garlic-and-similar": "herbs",
    "parsley-roots-and-similar": "vegetables",
    "fruit-spices": "spices",
    "citrus-fruits": "fruit",
    "legumes-nuts-oilseeds-and-spices": "beans",
    "primary-derivatives-from-nuts-and-similar-seeds": "beans",
    "leavened-bread-and-similar": "grains",
    "potato-starch": "grains",
    "potatoes-and-similar": "vegetables",
    "sweet-corn-and-similar": "vegetables",
    "preserved-or-partly-preserved-sausages": "meat",
    "poultry-liver": "meat",
    "fish-liver": "fish",
    "squids-cuttlefishes-octopuses": "fish",
    "whole-eggs": "dairy",
    "savoury-sauces": "sauces",
    "chocolate-sauce": "sweet",
    "cocoa-ingredients": "drinks",
    vinegar: "sauces",
  };
  for (const [category, shelf] of Object.entries(expected)) {
    assert.equal(shelfOf("", category), shelf, category);
  }
});

test("an ingredient can stand elsewhere than its category", () => {
  assert.equal(shelfOf("coconut-milk", "cream-and-cream-products"), "sauces");
  assert.equal(shelfOf("land-snails", null), "meat");
  assert.equal(shelfOf("something-new", null), "more");
});

test("every ingredient is on one shelf, drawings first, no shelf is empty", () => {
  const items = [
    item("Onion", { category: "onions-and-similar" }),
    item("Garlic", { category: "garlic-and-similar", drawn: true }),
    item("Basil", { category: "aromatic-herbs" }),
    item("Tomato", { category: "produce", drawn: true }),
    item("Mystery"),
  ];
  const shelves = fillShelves(items);
  assert.deepEqual(
    shelves.map((s) => [s.id, s.face]),
    [
      ["vegetables", "tomato"],
      ["herbs", "garlic"],
      ["more", null],
    ],
  );
  assert.deepEqual(
    shelves[1]?.names.map((i) => i.name),
    ["Basil", "Onion"],
  );
  const count = shelves.reduce(
    (n, s) => n + s.cards.length + s.names.length,
    0,
  );
  assert.equal(count, items.length);
});

test("a shelf whose own face has no drawing shows the first it has", () => {
  const [shelf] = fillShelves([
    item("Cucumber", { category: "produce", drawn: true }),
  ]);
  assert.equal(shelf?.face, "cucumber");
});

test("shelf names and anchors are used once", () => {
  for (const key of ["id", "name"] as const) {
    assert.equal(new Set(SHELVES.map((s) => s[key])).size, SHELVES.length);
  }
});

test("the search knows other names, accents and scripts", () => {
  const tomato = searchWords(item("Tomato", { names: ["pomodoro", "番茄"] }));
  assert.ok(matchesSearch(tomato, "Pomo"));
  assert.ok(matchesSearch(tomato, "番"));
  assert.ok(matchesSearch(searchWords(item("Béchamel sauce")), "bechamel"));
  assert.ok(matchesSearch(searchWords(item("Skhug")), ""));
  assert.ok(matchesSearch(searchWords(item("Bamboo shoots (menma)")), "me"));
  assert.ok(!matchesSearch(searchWords(item("Garlic")), "li"));
  assert.ok(!matchesSearch(tomato, "kimchi"));
});

test("the A to Z puts an accent under its letter", () => {
  const letters = byLetter([item("Éclair"), item("Egg"), item("Amba")]);
  assert.deepEqual(
    letters.map((l) => [l.letter, l.items.length]),
    [
      ["A", 1],
      ["E", 2],
    ],
  );
});
