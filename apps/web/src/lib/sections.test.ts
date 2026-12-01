import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isSectionActive,
  RECIPES_HOST_SECTIONS,
  SECTION_LABELS,
  SECTION_PATHS,
  type SectionLabel,
  siteSections,
} from "./sections.ts";

describe("siteSections — the six sections", () => {
  it("has exactly six, in the blueprint's order", () => {
    assert.deepEqual(
      [...SECTION_LABELS],
      ["Atlas", "Dishes", "Families", "Ingredients", "History", "Recipes"],
    );
  });

  it("retires the old labels", () => {
    assert.ok(
      !SECTION_LABELS.includes("Explore" as never),
      '"Explore" is gone',
    );
    assert.ok(
      !SECTION_LABELS.includes("Dish origins" as never),
      '"Dish origins" is gone',
    );
    assert.ok(
      !SECTION_LABELS.includes("Lineages" as never),
      '"Lineages" is gone',
    );
    assert.ok(
      !SECTION_LABELS.includes("History & connections" as never),
      "the long label is gone",
    );
  });

  it("gives every section a description", () => {
    for (const s of siteSections(false)) {
      assert.ok(s.description.length > 10, `${s.label} has a description`);
    }
  });
});

describe("siteSections — the Atlas build", () => {
  it("points the local sections at this host", () => {
    const by = Object.fromEntries(siteSections(false).map((s) => [s.label, s]));
    assert.equal(by["Atlas"].path, "/");
    assert.equal(by["Dishes"].path, "/dishes");
    assert.equal(by["Families"].path, "/families");
    assert.equal(by["History"].path, "/lineages");
  });

  it("marks Ingredients and Recipes as living on the other host", () => {
    const by = Object.fromEntries(siteSections(false).map((s) => [s.label, s]));
    assert.equal(by["Ingredients"].external, true);
    assert.equal(by["Recipes"].external, true);
  });

  it("marks the local sections as not external", () => {
    for (const s of siteSections(false)) {
      if (s.external) continue;
      assert.equal(s.external, false, `${s.label} is local`);
    }
  });

  it("names exactly the two recipes-host sections", () => {
    assert.deepEqual([...RECIPES_HOST_SECTIONS], ["Ingredients", "Recipes"]);
  });
});

describe("siteSections — the Recipes build", () => {
  it("points everything at this host", () => {
    for (const s of siteSections(true)) {
      assert.equal(s.external, false, `${s.label} is local here`);
    }
  });

  it("keeps the same six paths on both hosts", () => {
    const atlas = siteSections(false).map((s) => [s.label, s.path]);
    const recipes = siteSections(true).map((s) => [s.label, s.path]);
    assert.deepEqual(atlas, recipes);
  });
});

describe("SECTION_PATHS", () => {
  it("are the paths the site actually serves", () => {
    // The History section's PATH stays "/lineages" even though the
    // public WORD is now "History" -- the path moves in WP-E1.
    assert.equal(SECTION_PATHS["History"], "/lineages");
    assert.equal(SECTION_PATHS["Atlas"], "/");
  });
});

describe("the Recipes section's destination", () => {
  // THE DEFECT PRODUCTION FOUND.
  //
  // The section's path was `/recipes`, and the recipes host has NO
  // `/recipes` page -- the recipes image has `/dishes`,
  // `/ingredients` and `/contribute`, and no `/recipes` directory at
  // all. So the header's Recipes link was a 404:
  //
  //     https://gustale.recipes/recipes   -> 404
  //
  // The recipes live on the recipes host's DISHES page until WP-D1
  // gives `/recipes` a page of its own.

  it("points at the recipes host's dishes page, not at a 404", () => {
    const atlas = siteSections(false).find((s) => s.label === "Recipes");
    assert.ok(atlas, "the Recipes section exists");
    assert.equal(atlas.path, "/dishes");
    assert.equal(atlas.external, true);
  });

  it("is the same on the recipes host, where it is not external", () => {
    const recipes = siteSections(true).find((s) => s.label === "Recipes");
    assert.ok(recipes, "the Recipes section exists");
    assert.equal(recipes.path, "/dishes");
    assert.equal(recipes.external, false);
  });

  it("keeps the Ingredients section on its own path", () => {
    // The Ingredients index DOES exist on the recipes host, so that
    // section keeps `/ingredients`.
    const ingredients = siteSections(false).find(
      (s) => s.label === "Ingredients",
    );
    assert.ok(ingredients);
    assert.equal(ingredients.path, "/ingredients");
  });

  it("gives every section a distinct path", () => {
    // Two sections sharing a path is what broke the active-state
    // matcher, so it is asserted rather than assumed.
    const paths = siteSections(false).map((s) => s.path);
    assert.equal(new Set(paths).size, paths.length);
  });
});

describe("isSectionActive", () => {
  // The LABEL, not the path -- because the Recipes section's path is
  // `/dishes` until WP-D1, and two sections cannot share a path.
  const cases: Array<
    [SectionLabel, string, boolean, string]
  > = [
    ["Atlas", "/", true, "the Atlas home"],
    ["Atlas", "/dishes/empanada", false, "a dish page is not the Atlas home"],
    ["Dishes", "/dishes", true, "the dish index"],
    ["Dishes", "/dishes/empanada", true, "a dish page"],
    ["Dishes", "/dishes/", true, "the dish index with a trailing slash"],
    ["Families", "/families", true, "the family index"],
    ["Families", "/families/curry", true, "a family page"],
    [
      "Families",
      "/family/curry",
      true,
      "the SINGULAR family path still counts",
    ],
    ["Families", "/family/", true, "the singular family path, trailing slash"],
    ["History", "/lineages", true, "the thread index"],
    ["History", "/lineages/threads", true, "a thread page"],
    ["Ingredients", "/ingredients", true, "the ingredients index"],
    ["Dishes", "/families/curry", false, "a family page is not a dish"],
    ["Atlas", "/families", false, "a family page is not the Atlas home"],
    // THE RECIPES SECTION IS NOT ACTIVE ON THE DISHES PAGES.
    //
    // Its path is `/dishes` until WP-D1, so a path-keyed matcher
    // would light up BOTH the Dishes section and the Recipes section
    // on the same page. Keying on the label keeps them apart.
    ["Recipes", "/dishes", false, "the recipes section does not own the dish index"],
    ["Recipes", "/dishes/empanada", false, "nor a dish page"],
    ["Recipes", "/recipes", true, "but it owns /recipes once that page exists"],
    ["Recipes", "/recipes/x", true, "and its sub-pages"],
  ];

  for (const [label, pathname, expected, why] of cases) {
    it(`${label} is ${expected ? "active" : "not active"} on ${pathname} — ${why}`, () => {
      assert.equal(isSectionActive(label, pathname), expected);
    });
  }
});
