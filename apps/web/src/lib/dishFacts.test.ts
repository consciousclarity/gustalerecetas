import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  alsoCalledNames,
  buildDishFacts,
  type DishDimension,
  type DishName,
  type DishPlaceAssociation,
  primaryDimension,
} from "./dishFacts.ts";
import {
  DISH_FACT_KEYS,
  DISH_FACT_MISSING,
  DISH_FACT_UNCLASSIFIED,
} from "./dishSections.ts";

const dim = (
  vocabulary: string,
  slug: string,
  name: string,
  isPrimary = true,
): DishDimension => ({
  vocabulary,
  valueId: `${vocabulary}-${slug}`,
  slug,
  name,
  isPrimary,
});

const nm = (
  name: string,
  language = "en",
  kind = "endonym",
  isPrimary = false,
): DishName => ({
  language,
  script: "Latn",
  name,
  kind,
  isPrimary,
});

describe("primaryDimension", () => {
  it("finds the primary value of a vocabulary", () => {
    const dims = [
      dim("family", "casserole", "Casserole"),
      dim("technique", "frying", "Frying"),
    ];
    assert.equal(primaryDimension(dims, "family")?.name, "Casserole");
  });

  it("ignores a non-primary value when a primary one exists", () => {
    const dims = [
      dim("family", "stew", "Stew", false),
      dim("family", "casserole", "Casserole", true),
    ];
    assert.equal(primaryDimension(dims, "family")?.slug, "casserole");
  });

  it("returns undefined for a vocabulary the dish does not have", () => {
    assert.equal(primaryDimension([], "family"), undefined);
  });
});

describe("alsoCalledNames", () => {
  it("drops the dish's own canonical name", () => {
    // "Moussaka; Moussaka" is noise.
    const out = alsoCalledNames([nm("Moussaka")], "Moussaka");
    assert.deepEqual(out, []);
  });

  it("keeps the other names", () => {
    const out = alsoCalledNames(
      [nm("Moussaka"), nm("Musaca", "es"), nm("Mousakas", "en")],
      "Moussaka",
    );
    assert.deepEqual(out, ["Musaca", "Mousakas"]);
  });

  it("drops a duplicate that differs only in case", () => {
    const out = alsoCalledNames([nm("Musaca", "es"), nm("musaca", "fr")], "X");
    assert.deepEqual(out, ["Musaca"]);
  });
});

describe("buildDishFacts", () => {
  it("builds every row in the mockup's order", () => {
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [],
      places: [],
    });
    assert.deepEqual(
      rows.map((r) => r.key),
      [...DISH_FACT_KEYS],
    );
  });

  it("reads the family, serving and technique from the dimensions", () => {
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [
        dim("family", "casserole", "Casserole"),
        dim("serving", "main-course", "Main course"),
        dim("technique", "frying", "Frying"),
      ],
      names: [],
      places: [],
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.equal(by.family?.value, "Casserole");
    assert.equal(by.servedAs?.value, "Main course");
    assert.equal(by.technique?.value, "Frying");
  });

  it("links a family to its page but leaves a technique as plain text", () => {
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [
        dim("family", "casserole", "Casserole"),
        dim("technique", "frying", "Frying"),
      ],
      names: [],
      places: [],
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    // SINGULAR, with the trailing slash: `/family/casserole/`.
    //
    // This used to assert `/families/casserole`, which pinned the BUG.
    // The family detail page is `pages/family/[slug].astro`; there is
    // no `pages/families/[slug].astro`, so the plural is a 404 on the
    // live site -- every dish with a family linked there.
    assert.equal(by.family?.href, "/family/casserole/");
    assert.equal(by.technique?.href, undefined);
  });

  it("uses the SAME url shape as the families directory", () => {
    // Two places build this link: the dish facts table (here) and the
    // families directory (`familyDetailHref` in `browse.ts`). They must
    // agree, or one of them is a dead link.
    //
    // `browse.ts` cannot be imported into a test -- it imports
    // `./api`, which reads `import.meta.env`, an Astro/Vite virtual
    // that plain Node cannot resolve. So the shape is compared against
    // the page route that actually exists, which is the thing that
    // matters: the link must reach a page the build emits.
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [dim("family", "rice-dish", "Rice dish")],
      names: [],
      places: [],
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.equal(by.family?.href, "/family/rice-dish/");
    // Not the plural, which is a 404.
    assert.notEqual(by.family?.href, "/families/rice-dish");
    // And it is the path the build emits: `family/<slug>/`.
    assert.match(String(by.family?.href), /^\/family\/[^/]+\/$/);
  });

  it("says 'Not yet classified' for a family the dish does not have", () => {
    // D21-6: a dish with no FORM family shows "Not yet classified" in
    // its facts row -- NOT "No evidence".
    //
    // "No evidence" is about SOURING (the dish was checked and the
    // value was not found). "Not yet classified" is about EDITORIAL
    // WORK that has not happened: nobody has assigned the dish a
    // shape yet. The other rows still say "No evidence".
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [],
      places: [],
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.equal(by.family?.value, DISH_FACT_UNCLASSIFIED);
    assert.equal(by.servedAs?.value, DISH_FACT_MISSING);
    assert.equal(by.associatedWith?.value, DISH_FACT_MISSING);
  });

  it("keeps a row with no value rather than dropping it", () => {
    // A dropped row reads as silence; "No evidence" reads as a state.
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [],
      places: [],
    });
    assert.equal(rows.length, DISH_FACT_KEYS.length);
  });

  it("reads the associated place, its kind and its evidence state", () => {
    const places: DishPlaceAssociation[] = [
      {
        slug: "greece",
        name: "Greece",
        relationship: "established_tradition",
        status: "unevidenced",
      },
    ];
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [],
      places,
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.equal(by.associatedWith?.value, "Greece · Established tradition");
    assert.equal(by.associatedWith?.href, "/place/greece");
    assert.equal(by.associatedWith?.evidence, "Unevidenced");
  });

  it("joins the other names with commas", () => {
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [nm("Moussaka"), nm("Musaca", "es"), nm("Mousakas", "en")],
      places: [],
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.equal(by.alsoCalled?.value, "Musaca, Mousakas");
  });

  it("never invents a value", () => {
    // Every value on the table must be traceable to the input.
    const dims = [dim("family", "casserole", "Casserole")];
    const names = [nm("Mousakas", "en")];
    const places: DishPlaceAssociation[] = [
      { slug: "greece", name: "Greece", relationship: "established_tradition" },
    ];
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: dims,
      names,
      places,
    });
    const allowed = new Set([
      "Casserole",
      "Mousakas",
      "Greece · Established tradition",
      DISH_FACT_MISSING,
    ]);
    for (const row of rows) {
      assert.ok(
        allowed.has(row.value),
        `${row.key} = ${row.value} came from nowhere`,
      );
    }
  });
  describe("the relationship kind, in words", () => {
    it("spells out the API's machine key", () => {
      const rows = buildDishFacts({
        canonicalName: "Moussaka",
        dimensions: [],
        names: [],
        places: [
          {
            slug: "greece",
            name: "Greece",
            relationship: "established_tradition",
          },
        ],
      });
      const by = Object.fromEntries(rows.map((r) => [r.key, r]));
      assert.equal(by.associatedWith?.value, "Greece · Established tradition");
    });

    it("reads the migration's own label as what it actually is", () => {
      // "legacy_unreviewed" is NOT a relationship kind. It means the row
      // came from the old places & traditions list and no source supports
      // it. Printing the raw key would put a sentinel on the page.
      const rows = buildDishFacts({
        canonicalName: "Moussaka",
        dimensions: [],
        names: [],
        places: [
          { slug: "greece", name: "Greece", relationship: "legacy_unreviewed" },
        ],
      });
      const by = Object.fromEntries(rows.map((r) => [r.key, r]));
      assert.equal(by.associatedWith?.value, "Greece · Unverified association");
      assert.ok(
        !by.associatedWith?.value.includes("legacy_unreviewed"),
        "the machine sentinel leaked onto the page",
      );
    });

    it("shows an unknown kind rather than hiding it", () => {
      const rows = buildDishFacts({
        canonicalName: "Moussaka",
        dimensions: [],
        names: [],
        places: [
          { slug: "greece", name: "Greece", relationship: "some_new_kind" },
        ],
      });
      const by = Object.fromEntries(rows.map((r) => [r.key, r]));
      assert.equal(by.associatedWith?.value, "Greece · some new kind");
    });
  });
});
