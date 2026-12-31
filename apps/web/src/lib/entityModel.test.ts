import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import {
  evidenceRank,
  familyRelatedFamilies,
  familyThreads,
  formatAllergenLabel,
  formatFunctionalRoleLabel,
  highlightMatch,
  ingredientCategoryLabel,
  ingredientChapters,
  ingredientFamilies,
  ingredientIntro,
  ingredientKindLabel,
  ingredientShowsScientificName,
  type PlaceGroup,
  placeCounts,
  placeMapPoint,
  placeMostlyUnverified,
  placeRows,
  resolveIngredientKind,
  type SearchGroup,
  searchFoundAnything,
  searchGroups,
  searchTotal,
} from "./entityModel.ts";
import {
  FAMILY_FIXED_SENTENCE,
  FAMILY_SABI_NO_HISTORY,
  placeRowShowsRelationship,
  placeVenueRoleLabel,
} from "./entityStrings.ts";

/*
 * THESE TESTS READ NO SERVER.
 *
 * The CI's web-test job starts a Postgres and NOTHING else, so a test
 * that FETCHES passes on the author's machine and fails in CI. Every
 * test here is pure: a function over an object.
 */

test("the highlight splits the name around the query", () => {
  assert.deepEqual(highlightMatch("Manti", "man"), [
    { text: "Man", matched: true },
    { text: "ti", matched: false },
  ]);
});

test("prepared components like bechamel do not show Scientific name: No evidence", () => {
  const bechamel = {
    ingredientKind: null,
    scientificName: null,
    category: "sauce",
  };
  assert.equal(resolveIngredientKind(bechamel, 0), "prepared_component");
  assert.equal(ingredientShowsScientificName(bechamel, 0), false);
  assert.equal(ingredientKindLabel("prepared_component"), "Prepared component");

  const eggplant = {
    ingredientKind: null,
    scientificName: "Solanum melongena",
    category: "solanacea",
  };
  assert.equal(resolveIngredientKind(eggplant, 0), "biological_taxon");
  assert.equal(ingredientShowsScientificName(eggplant, 0), true);

  const salt = {
    ingredientKind: null,
    scientificName: null,
    category: "salt",
  };
  assert.equal(resolveIngredientKind(salt, 0), "mineral_or_additive");
  assert.equal(ingredientShowsScientificName(salt, 0), false);

  assert.equal(formatAllergenLabel("tree_nuts"), "Tree nuts");
  assert.equal(formatFunctionalRoleLabel("fermented_base"), "Fermented base");
});

test("the highlight keeps the record's own casing", () => {
  // The record's own "Ram" -- the reader's query casing is not imposed
  // on the name.
  const parts = highlightMatch("Ramen", "RAM");
  assert.equal(parts[0]?.text, "Ram");
  assert.equal(parts[0]?.matched, true);
  assert.equal(parts.map((p) => p.text).join(""), "Ramen");
});

test("the highlight marks a match in the MIDDLE of a name", () => {
  const parts = highlightMatch("Chicken Tikka Masala", "tikka");
  assert.equal(parts.filter((p) => p.matched).length, 1);
  assert.equal(parts.find((p) => p.matched)?.text, "Tikka");
});

test("the highlight keeps the text before and after the match", () => {
  const parts = highlightMatch("Chicken Tikka Masala", "tikka");
  assert.equal(parts.map((p) => p.text).join(""), "Chicken Tikka Masala");
});

test("an EMPTY query highlights nothing", () => {
  assert.deepEqual(highlightMatch("Manti", ""), [
    { text: "Manti", matched: false },
  ]);
});

test("a query that does not match highlights nothing", () => {
  assert.deepEqual(highlightMatch("Manti", "zzz"), [
    { text: "Manti", matched: false },
  ]);
});

test("the search's groups come back in the SPEC's order", () => {
  const groups = searchGroups({
    query: "x",
    took_ms: 1,
    groups: [
      { type: "family", total: 1, results: [] },
      { type: "dish", total: 2, results: [] },
      { type: "place", total: 3, results: [] },
      { type: "lineage", total: 4, results: [] },
      { type: "ingredient", total: 5, results: [] },
    ],
  });
  assert.deepEqual(
    groups.map((g) => g.type),
    ["dish", "ingredient", "place", "lineage", "family"],
  );
});

test("a group the API did not send is STILL a group, with a count of zero", () => {
  const groups = searchGroups({
    query: "x",
    took_ms: 1,
    groups: [{ type: "dish", total: 2, results: [] }],
  });
  assert.equal(groups.length, 5);
  const place = groups.find((g) => g.type === "place");
  assert.equal(place?.total, 0);
  assert.deepEqual(place?.results, []);
});

test("a NULL response is five empty groups, not a crash", () => {
  const groups = searchGroups(null);
  assert.equal(groups.length, 5);
  assert.equal(searchTotal(groups), 0);
  assert.equal(searchFoundAnything(groups), false);
});

test("the search's total sums every group", () => {
  const groups: SearchGroup[] = [
    { type: "dish", total: 2, results: [] },
    { type: "place", total: 3, results: [] },
  ];
  assert.equal(searchTotal(groups), 5);
  assert.equal(searchFoundAnything(groups), true);
});

test("the ingredient's intro is the long description, then the short one", () => {
  const base = {
    slug: "eggplant",
    canonicalName: "Eggplant",
    scientificName: null,
    category: null,
    shortDescription: null,
    longDescription: null,
  };
  assert.equal(ingredientIntro({ ...base, longDescription: "long" }), "long");
  assert.equal(
    ingredientIntro({ ...base, shortDescription: "short" }),
    "short",
  );
  assert.equal(ingredientIntro(base), null);
});

test("the ingredient's category reads as words, not a slug", () => {
  assert.equal(ingredientCategoryLabel("solanacea"), "solanacea");
  assert.equal(ingredientCategoryLabel("mammals-meat"), "mammals meat");
  assert.equal(ingredientCategoryLabel(null), null);
});

test("the ingredient's families count the DISHES of that ingredient", () => {
  const families = ingredientFamilies([
    { slug: "a", familySlug: "stew", familyName: "Stew" },
    { slug: "b", familySlug: "stew", familyName: "Stew" },
    { slug: "c", familySlug: "curry", familyName: "Curry" },
    { slug: "d", familySlug: null, familyName: null },
  ]);
  assert.equal(families.length, 2);
  assert.equal(families[0]?.slug, "stew");
  assert.equal(families[0]?.dishes, 2);
  assert.equal(families[1]?.slug, "curry");
});

test("the ingredient's families are ordered by count, then by name", () => {
  const families = ingredientFamilies([
    { slug: "a", familySlug: "z", familyName: "Zeta" },
    { slug: "b", familySlug: "a", familyName: "Alpha" },
    { slug: "c", familySlug: "a", familyName: "Alpha" },
  ]);
  assert.deepEqual(
    families.map((f) => f.slug),
    ["a", "z"],
  );
});

test("the ingredient's chapters follow the DISHES' order", () => {
  const chapters = new Map([
    [
      "b",
      [
        {
          dishSlug: "b",
          dishName: "B",
          title: "t",
          label: "l",
          placeName: "p",
          dateLabel: null,
          evidence: "documented",
          sourceNumber: null,
        },
      ],
    ],
    [
      "a",
      [
        {
          dishSlug: "a",
          dishName: "A",
          title: "t",
          label: "l",
          placeName: "p",
          dateLabel: null,
          evidence: "documented",
          sourceNumber: null,
        },
      ],
    ],
  ]);
  const out = ingredientChapters(
    [
      { dishSlug: "a", dishName: "A", isOptional: false, position: 0 },
      { dishSlug: "b", dishName: "B", isOptional: false, position: 1 },
    ],
    chapters,
  );
  assert.deepEqual(
    out.map((c) => c.dishSlug),
    ["a", "b"],
  );
});

test("an ingredient with NO chapters is an empty list, not a crash", () => {
  const out = ingredientChapters(
    [{ dishSlug: "a", dishName: "A", isOptional: false, position: 0 }],
    new Map(),
  );
  assert.deepEqual(out, []);
});

/*
 * THE RELATED FAMILIES COME FROM THE THREADS.
 *
 * The first implementation derived them from each dish's OTHER
 * taxonomy rows -- and that is EMPTY BY CONSTRUCTION: a dish carries
 * exactly one canonical family row, so the only family a
 * dumpling-family dish has IS the dumpling family, and after the
 * family excludes itself there was nothing left. The page rendered no
 * chips at all, on every family, and no test failed: an empty array is
 * a valid answer to "which families are related".
 *
 * The record's own vocabulary is `lineages.relatedFamilies` -- the
 * families a THREAD says it connects. These are the live values for
 * the dumpling family's two threads.
 */
test("a family's related families come from the THREADS that name it", () => {
  const related = familyRelatedFamilies("dumpling", [
    { slug: "stuffed-pasta", relatedFamilies: ["pasta", "dumpling"] },
    { slug: "filled-dough", relatedFamilies: ["dumpling", "pasta", "pancake"] },
  ]);
  assert.deepEqual(
    related.map((f) => f.slug),
    ["pasta", "pancake"],
  );
  // "pasta" is named by BOTH threads, so it counts two; "pancake" is
  // named by one.
  assert.equal(related.find((f) => f.slug === "pasta")?.dishes, 2);
  assert.equal(related.find((f) => f.slug === "pancake")?.dishes, 1);
});

test("a family is NOT related to itself", () => {
  const related = familyRelatedFamilies("dumpling", [
    { slug: "filled-dough", relatedFamilies: ["dumpling", "pasta"] },
  ]);
  assert.deepEqual(
    related.map((f) => f.slug),
    ["pasta"],
  );
});

/*
 * A THREAD THAT DOES NOT NAME THE FAMILY IS NOT ITS THREAD.
 *
 * Its related families are another thread's neighbours, not this
 * family's, and listing them would put families on this page that no
 * thread connecting them names.
 */
test("a thread that does not name the family contributes nothing", () => {
  const related = familyRelatedFamilies("dumpling", [
    { slug: "noodle-soup", relatedFamilies: ["noodle-soup", "pasta"] },
  ]);
  assert.deepEqual(related, []);
});

test("a family with no threads has no related families", () => {
  assert.deepEqual(familyRelatedFamilies("dumpling", []), []);
});

/*
 * THE THREADS ARE THE THREADS THAT NAME THE FAMILY.
 *
 * And the count is the THREAD'S OWN dish count -- how many dishes the
 * thread carries -- because that is what a reader choosing a thread
 * wants to know.
 */
test("a family's threads are the ones that name it", () => {
  const threads = familyThreads("dumpling", [
    {
      slug: "filled-dough",
      name: "Filled Dough Across Eurasia",
      relatedFamilies: ["dumpling", "pasta", "pancake"],
      dishCount: 4,
    },
    {
      slug: "stuffed-pasta",
      name: "Stuffed Pasta and Filled European Dough",
      relatedFamilies: ["pasta", "dumpling"],
      dishCount: 2,
    },
    {
      slug: "noodle-soup",
      name: "Noodle Soup Across Asia and Beyond",
      relatedFamilies: ["noodle-soup", "pasta"],
      dishCount: 5,
    },
  ]);
  assert.deepEqual(
    threads.map((t) => t.slug),
    ["filled-dough", "stuffed-pasta"],
  );
  assert.equal(threads[0].dishes, 4);
});

test("a family no thread names has no threads", () => {
  assert.deepEqual(
    familyThreads("dumpling", [
      {
        slug: "noodle-soup",
        name: "Noodle Soup",
        relatedFamilies: ["noodle-soup"],
        dishCount: 5,
      },
    ]),
    [],
  );
});

test("a place's rows are the DISTINCT dishes", () => {
  const groups: PlaceGroup[] = [
    {
      relationship: "origin",
      label: "Origin",
      dishes: [
        {
          slug: "a",
          canonicalName: "A",
          shortDescription: null,
          evidence: { status: "unevidenced", dispute: null, research: null },
        },
      ],
    },
    {
      relationship: "variant",
      label: "Variant",
      dishes: [
        {
          slug: "a",
          canonicalName: "A",
          shortDescription: null,
          evidence: { status: "unevidenced", dispute: null, research: null },
        },
        {
          slug: "b",
          canonicalName: "B",
          shortDescription: null,
          evidence: { status: "evidenced", dispute: null, research: null },
        },
      ],
    },
  ];
  const rows = placeRows(groups);
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((r) => r.slug),
    ["a", "b"],
  );
});

test("a dish in two groups keeps the STRONGEST evidence", () => {
  const groups: PlaceGroup[] = [
    {
      relationship: "origin",
      label: "Origin",
      dishes: [
        {
          slug: "a",
          canonicalName: "A",
          shortDescription: null,
          evidence: { status: "unevidenced", dispute: null, research: null },
        },
      ],
    },
    {
      relationship: "documented",
      label: "Documented",
      dishes: [
        {
          slug: "a",
          canonicalName: "A",
          shortDescription: null,
          evidence: { status: "evidenced", dispute: null, research: null },
        },
      ],
    },
  ];
  const rows = placeRows(groups);
  assert.equal(rows[0]?.evidence.status, "evidenced");
});

test("the evidence ranks put the stronger label first", () => {
  assert.ok(evidenceRank("documented") < evidenceRank("likely"));
  assert.ok(evidenceRank("likely") < evidenceRank("disputed"));
  assert.ok(evidenceRank("disputed") < evidenceRank("unevidenced"));
  assert.ok(evidenceRank("unevidenced") < evidenceRank("unknown-status"));
});

test("most unverified means MORE THAN HALF", () => {
  assert.equal(placeMostlyUnverified({ evidenced: 0, unevidenced: 3 }), true);
  assert.equal(placeMostlyUnverified({ evidenced: 3, unevidenced: 0 }), false);
  assert.equal(placeMostlyUnverified({ evidenced: 2, unevidenced: 2 }), false);
});

test("a place with NO associations is empty, not mostly unverified", () => {
  assert.equal(placeMostlyUnverified({ evidenced: 0, unevidenced: 0 }), false);
});

test("the place's counts are of associations, and the dish count is distinct", () => {
  const groups: PlaceGroup[] = [
    {
      relationship: "origin",
      label: "Origin",
      dishes: [
        {
          slug: "a",
          canonicalName: "A",
          shortDescription: null,
          evidence: { status: "evidenced", dispute: null, research: null },
        },
        {
          slug: "b",
          canonicalName: "B",
          shortDescription: null,
          evidence: { status: "unevidenced", dispute: null, research: null },
        },
      ],
    },
    {
      relationship: "variant",
      label: "Variant",
      dishes: [
        {
          slug: "a",
          canonicalName: "A",
          shortDescription: null,
          evidence: { status: "unevidenced", dispute: null, research: null },
        },
      ],
    },
  ];
  const counts = placeCounts(groups);
  assert.equal(counts.evidenced, 1);
  assert.equal(counts.unevidenced, 2);
  assert.equal(counts.dishCount, 2);
});

test("the place's map point is the PLACE's own coordinates", () => {
  assert.deepEqual(placeMapPoint({ lat: 1.5, lng: 2.5 }), {
    lat: 1.5,
    lng: 2.5,
  });
});

test("a place with NO coordinates has NO map point", () => {
  assert.equal(placeMapPoint({ lat: null, lng: null }), null);
  assert.equal(placeMapPoint({ lat: Number.NaN, lng: 2 }), null);
});

/*
 * THE STRINGS ARE THE INTERFACE'S, AND THEY OBEY SABI.md.
 */

const strings = readFileSync(
  join(import.meta.dirname, "entityStrings.ts"),
  "utf8",
);

test("every SABI line is first person and under 25 words", () => {
  // The lines that are SABI's: the ones that say "I" or "my".
  const sabiLines = [/"([^"]*)"/g];
  const found: string[] = [];
  for (const match of strings.matchAll(sabiLines[0]!)) {
    const value = match[1] ?? "";
    if (!/\b(I|my|me)\b/i.test(value)) continue;
    if (value.length < 8) continue;
    found.push(value);
  }
  assert.ok(found.length > 0, "the file has SABI lines to check");
  for (const line of found) {
    const words = line.trim().split(/\s+/).length;
    assert.ok(words <= 25, `Sabi's line is ${words} words: "${line}"`);
  }
});

test("no SABI line carries a digit", () => {
  const sabiLines = [...strings.matchAll(/"([^"]*)"/g)]
    .map((m) => m[1] ?? "")
    .filter((v) => /\b(I|my|me)\b/i.test(v) && v.length >= 8);
  for (const line of sabiLines) {
    assert.ok(!/\d/.test(line), `Sabi's line carries a digit: "${line}"`);
  }
});

test("no SABI line shouts", () => {
  const sabiLines = [...strings.matchAll(/"([^"]*)"/g)]
    .map((m) => m[1] ?? "")
    .filter((v) => /\b(I|my|me)\b/i.test(v) && v.length >= 8);
  for (const line of sabiLines) {
    assert.ok(!line.includes("!"), `Sabi's line shouts: "${line}"`);
  }
});

/*
 * THE MAP'S COLOURS ARE THE TOKENS' VALUES.
 *
 * The map's paint properties are not CSS, so they cannot be `var()`.
 * They are the same values the tokens carry -- and the test pins them
 * against `tokens.json`, so a token that moves does not leave the map
 * behind.
 *
 * This is the ATLAS map's rule, applied to the PLACE map. The place
 * map is the second map in the lane, and a rule that only the first
 * map obeys is a rule the second map does not know about.
 */

const tokens = JSON.parse(
  readFileSync(
    join(
      import.meta.dirname,
      "..",
      "..",
      "..",
      "..",
      "docs",
      "design",
      "tokens.json",
    ),
    "utf8",
  ),
) as {
  color?: Record<string, unknown>;
};

/** A token's value: it may be a plain string or an object with one. */
function tokenValue(token: unknown): string {
  if (typeof token === "string") return token;
  const value = (token as { value?: unknown })?.value;
  return typeof value === "string" ? value : "";
}

test("the place map's colours are the TOKENS' values", () => {
  const accent = tokenValue(tokens.color?.["--accent"]);
  const ink = tokenValue(tokens.color?.["--ink"]);
  const bg = tokenValue(tokens.color?.["--bg"]);
  assert.ok(accent && ink && bg, "the tokens carry the three colours");
  const map = readFileSync(
    join(import.meta.dirname, "..", "components", "PlaceMapIsland.tsx"),
    "utf8",
  );
  assert.match(map, new RegExp(`PLACE_MAP_ACCENT = "${accent}"`));
  assert.match(map, new RegExp(`PLACE_MAP_INK = "${ink}"`));
  assert.match(map, new RegExp(`PLACE_MAP_BG = "${bg}"`));
});

/*
 * THE NEW CSS HAS NO RAW VALUE.
 *
 * The design guard (`scripts/design/check-design-css.mjs`) is the gate
 * in CI, and it reads this stylesheet. But the gate is a SCRIPT and
 * this is a TEST: the gate lives outside the web package's test run,
 * and a test that reads the same file proves the rule where the rule
 * is exercised.
 */
test("the entities stylesheet has no raw colour, size or font-family", () => {
  const css = readFileSync(
    join(import.meta.dirname, "..", "styles", "entities.css"),
    "utf8",
  );
  // Over the CODE: the file's own comment says "no raw hex", and a
  // check over the whole file would match its own words.
  const code = css.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(code, /#[0-9a-fA-F]{3,8}\b/);
  assert.doesNotMatch(code, /rgba?\(/);
  assert.doesNotMatch(code, /hsla?\(/);
  for (const declaration of code.matchAll(
    /(font-family|font-size)\s*:\s*([^;}]+)/g,
  )) {
    assert.match(
      declaration[2]!.trim(),
      /^(var\(--[a-z0-9-]+\)|inherit)$/,
      `a raw font value: ${declaration[0]}`,
    );
  }
});

/*
 * THE FAMILY PAGE'S FIXED SENTENCE IS THE SPEC'S WORDS.
 *
 * PAGES.md gives it word for word, and it is the sentence that stops a
 * reader concluding that a family of dishes shares an origin. A
 * reworded version would still read well and would no longer be the
 * sentence the design approved.
 */
test("the family's fixed sentence is the SPEC's words", () => {
  assert.equal(
    FAMILY_FIXED_SENTENCE,
    "A family groups dishes by what they are. It says nothing about where they came from.",
  );
});

test("Sabi's family line is the SPEC's words", () => {
  assert.equal(
    FAMILY_SABI_NO_HISTORY,
    "Looking for history? Families don't carry any. Follow a route instead.",
  );
});

/*
 * THE VENUE'S ROLE IS READ AS ENGLISH.
 *
 * The record's roles are machine words -- `credited_with`,
 * `early_recorded`, `long_standing` -- and a reader who sees one
 * beside a restaurant's name learns nothing from it. So the three get
 * reader labels, and an unknown role is rendered from its own words
 * rather than as a slug.
 */
test("the venue's role reads as English", () => {
  assert.equal(placeVenueRoleLabel("credited_with"), "Credited with the dish");
  assert.equal(placeVenueRoleLabel("early_recorded"), "Earliest recorded here");
  assert.equal(placeVenueRoleLabel("long_standing"), "Long-standing");
  // An unknown role still reads as English.
  assert.equal(placeVenueRoleLabel("some_new_role"), "Some New Role");
  // And no role at all is no label, not an empty one.
  assert.equal(placeVenueRoleLabel(null), null);
});

/*
 * THE CATCH-ALL RELATIONSHIP IS NOT PRINTED ON EVERY ROW.
 *
 * `legacy_unreviewed` is the SET of rows carried over from the legacy
 * places list that no source supports. It is not one of the six
 * relationship types, so it says nothing about HOW a dish is connected
 * to the place -- and printing it beside twenty rows repeats a
 * catch-all label twenty times. The six REAL types are printed.
 */
test("the catch-all relationship is not printed on every row", () => {
  assert.equal(placeRowShowsRelationship("legacy_unreviewed"), false);
  assert.equal(placeRowShowsRelationship("origin"), true);
  assert.equal(placeRowShowsRelationship("recorded_movement"), true);
});
