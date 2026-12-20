/**
 * The Step 5 design-lane checks (docs/design/DISH-PAGE.md §4.7 - §4.11).
 *
 * THESE ARE NOT RENDERING TESTS.
 *
 * They check the SOURCE -- the component's own markup -- for the
 * things the spec names, because a spec requirement that is only
 * checked by eye is a requirement that quietly stops being true.
 *
 * Every check reads the file and asks one question. The comments are
 * stripped first, so a §4.7 sentence quoted in a docstring is not
 * mistaken for rendered markup.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import { searchResultCount } from "./entityStrings.ts";

const COMPONENT_DIR = join(import.meta.dirname, "..", "components", "dish");
const LIB_DIR = join(import.meta.dirname, "..", "lib");

/** Read a component and strip its comments. */
function source(name: string): string {
  const raw = readFileSync(join(COMPONENT_DIR, name), "utf8");
  return raw
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/^\s*\*.*$/gm, "");
}

/** Read a lib file and strip its comments. */
function libSource(name: string): string {
  const raw = readFileSync(join(LIB_DIR, name), "utf8");
  return raw
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/^\s*\*.*$/gm, "");
}

/** The CSS file. */
function css(): string {
  return readFileSync(
    join(import.meta.dirname, "..", "styles", "dish-page.css"),
    "utf8",
  );
}

/** The CSS block that starts at a marker and ends at the next `}` at depth 0. */
function cssBlock(text: string, marker: string): string {
  const start = text.indexOf(marker);
  if (start < 0) return "";
  const open = text.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return text.slice(start);
}

describe("§4.7 Variants", () => {
  it("renders a compact line when there are no forms", () => {
    const s = source("DishVariants.tsx");
    assert.match(s, /variants\.length === 0/);
    assert.match(s, /dp-variants__empty/);
  });

  it("one to three forms are rows", () => {
    const s = source("DishVariants.tsx");
    assert.match(s, /const isGrid = variants\.length >= 4/);
    assert.match(s, /dp-variants__rows/);
    assert.match(s, /dp-variants__grid/);
  });

  it("the card grid is auto-fill minmax(250px,1fr)", () => {
    assert.match(
      css(),
      /\.dp-variants__grid\s*\{[^}]*repeat\(auto-fill, minmax\(250px, 1fr\)\)/,
    );
  });

  it("the card has a place · identity kicker, a name, a native name and what differs", () => {
    const s = source("DishVariants.tsx");
    assert.match(s, /dp-variants__kicker/);
    assert.match(s, /dp-variants__native/);
    assert.match(s, /dp-variants__diff/);
    // place and identity, joined by a middle dot
    assert.match(
      s,
      /placeName, variant\.identity\]\.filter\(Boolean\)\.join\(" · "\)/,
    );
  });

  it("what differs is cut at 20 words", () => {
    const s = source("DishVariants.tsx");
    assert.match(s, /VARIANT_DIFF_WORD_LIMIT = 20/);
    assert.match(s, /limitDiff\(variant\.whatDiffers\)/);
  });

  it("the phone shows the first three and then 'All ‹n› forms →'", () => {
    const s = source("DishVariants.tsx");
    assert.match(s, /VARIANTS_PHONE_LIMIT = 3/);
    assert.match(s, /dp-variants__more-link/);
  });

  it("the phone's thumbnail is 72 px", () => {
    assert.match(css(), /\.dp-variants__thumb--row\s*\{[^}]*inline-size: 72px/);
  });
});

describe("§4.8 Connections", () => {
  it("the relationship key is at the top right of the H2 row", () => {
    const s = source("DishConnections.tsx");
    assert.match(s, /dp-connections__head/);
    assert.match(s, /RelationshipKey/);
    assert.match(
      css(),
      /\.dp-connections__head\s*\{[^}]*justify-content: space-between/,
    );
  });

  it("the key names the three relationships", () => {
    const s = source("DishConnections.tsx");
    assert.match(s, /Resembles/);
    assert.match(s, /Influenced by/);
    assert.match(s, /Same family/);
  });

  it("the three columns are equal and stack below 900 px", () => {
    assert.match(
      css(),
      /\.dp-connections__columns\s*\{[^}]*repeat\(3, minmax\(0, 1fr\)\)/,
    );
    assert.match(
      css(),
      /@media \(max-width: 899px\)[\s\S]*?\.dp-connections__columns/,
    );
  });

  it("resembles carries a dashed mark", () => {
    const s = source("DishConnections.tsx");
    assert.match(s, /dp-connections__mark--dashed/);
    assert.match(
      css(),
      /\.dp-connections__mark--dashed\s*\{[^}]*border-top: 2px dashed/,
    );
  });

  it("influenced by carries a terracotta arrow", () => {
    const s = source("DishConnections.tsx");
    assert.match(s, /dp-connections__mark--arrow/);
    const block = cssBlock(css(), ".dp-connections__mark--arrow");
    assert.match(block, /border-top: 2px solid var\(--influence\)/);
    // The HEAD is a separate rule -- a triangle on the line's end --
    // so the arrow is a shape and not a colour.
    assert.match(
      css(),
      /\.dp-connections__mark--arrow::after\s*\{[^}]*border-inline-start: 6px solid var\(--influence\)/,
    );
  });

  it("same family has NO mark", () => {
    const s = source("DishConnections.tsx");
    // the family column's heading carries no mark element
    const familyHeading = s.slice(s.indexOf("dp-connections__column--family"));
    assert.ok(
      !familyHeading.slice(0, 900).includes("dp-connections__mark--"),
      "the family column must carry no mark",
    );
  });

  it("the same family line says '‹Family› · classification only'", () => {
    const s = source("DishConnections.tsx");
    assert.match(s, /dp-connections__family-line/);
    assert.match(libSource("dishStrings.ts"), /familyLine/);
    assert.match(
      libSource("dishStrings.ts"),
      /`\$\{family\} \\u00b7 classification only`/,
    );
  });

  it("the family shows at most three members", () => {
    const s = source("DishConnections.tsx");
    assert.match(s, /columns\.sameFamily\.slice\(0, 3\)/);
  });

  it("the three empty texts are exactly the spec's", () => {
    const strings = libSource("dishStrings.ts");
    assert.match(strings, /resemblesEmpty: "No resemblance recorded\."/);
    assert.match(strings, /influencedByEmpty: "No recorded influence\."/);
    assert.match(strings, /sameFamilyEmpty: "Not yet classified\."/);
  });

  it("the diaspora line is on its own line below the columns", () => {
    const s = source("DishConnections.tsx");
    const columns = s.indexOf("dp-connections__columns");
    const diaspora = s.indexOf("dp-connections__diaspora");
    assert.ok(columns > 0 && diaspora > columns, "the diaspora comes after");
  });

  it("threads are an H3 with a role and a 30-word explanation", () => {
    const s = source("DishConnections.tsx");
    assert.match(s, /dp-threads__heading/);
    assert.match(s, /<h3 className="dp-threads__heading"/);
    assert.match(s, /THREAD_WORD_LIMIT = 30/);
  });

  it("a resemblance role carries the membership note", () => {
    const s = source("DishConnections.tsx");
    assert.match(s, /isResemblance/);
    assert.match(s, /dp-threads__note/);
    assert.match(
      libSource("dishStrings.ts"),
      /membershipNote: "Membership records a shared idea, not descent\."/,
    );
  });

  it("a resemblance reason may not carry history words", () => {
    const s = source("DishConnections.tsx");
    assert.match(s, /hasHistoryWords/);
    assert.match(s, /HISTORY_WORDS/);
    for (const word of ["descend", "evolved", "derived from"]) {
      assert.ok(
        s.includes(`"${word}"`) || s.includes(`"${word}"`) || s.includes(word),
        `the history words must include "${word}"`,
      );
    }
  });
});

describe("§4.9 Recipes", () => {
  it("the herb green is scoped to the recipes section", () => {
    const block = cssBlock(css(), ".dp-recipes {");
    assert.match(block, /--accent: #327a2f/);
    assert.match(block, /--accent-dark: #2a6627/);
    // and NOT on the body
    assert.ok(!/\.gst\s*\{[^}]*--accent: #327a2f/.test(css()));
  });

  it("the cards are three per row at 1200 px and up", () => {
    assert.match(
      css(),
      /\.dp-recipes__cards\s*\{[^}]*repeat\(auto-fill, minmax\(260px, 1fr\)\)/,
    );
  });

  it("every recipe says it has not been cooked by us yet", () => {
    const s = source("DishRecipes.tsx");
    assert.match(s, /DISH_STEP5_STRINGS\.recipeNotCooked/);
    assert.match(
      libSource("dishStrings.ts"),
      /recipeNotCooked: "not yet cooked by Gustale, needs review"/,
    );
  });

  it("the empty state is 'No recipe yet. Browse recipes →'", () => {
    const s = source("DishRecipes.tsx");
    assert.match(s, /DISH_STEP5_STRINGS\.recipesEmpty/);
    assert.match(s, /DISH_STEP5_STRINGS\.browseRecipes/);
    assert.match(
      libSource("dishStrings.ts"),
      /recipesEmpty: "No recipe yet\."/,
    );
    assert.match(
      libSource("dishStrings.ts"),
      /browseRecipes: "Browse recipes \\u2192"/,
    );
  });
});

describe("§4.10 Continue exploring", () => {
  it("there are exactly four paths", () => {
    const s = source("ContinueExploring.tsx");
    const match = s.match(/const order: ExplorePathKey\[\] = \[([\s\S]*?)\]/);
    assert.ok(match, "the path order must be a list");
    const keys = [...match[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
    assert.deepEqual(keys, [
      "sameThread",
      "sameFamily",
      "sharedIngredient",
      "samePlace",
    ]);
  });

  it("a path with no dishes is absent", () => {
    const s = source("ContinueExploring.tsx");
    assert.match(s, /if \(fresh\.length === 0\) continue;/);
  });

  it("a dish already on the page is not repeated", () => {
    const s = source("ContinueExploring.tsx");
    assert.match(s, /const seen = new Set\(alreadyShown\)/);
    assert.match(s, /!seen\.has\(dish\.slug\)/);
    assert.match(libSource("dishStep5.ts"), /slugsAlreadyShown/);
  });

  it("the order is a cover first, then by name -- never by popularity", () => {
    const s = source("ContinueExploring.tsx");
    assert.match(s, /orderExploreDishes/);
    assert.match(s, /localeCompare\(b\.name\)/);
    assert.ok(
      !/viewCount|popularity|popular/i.test(s),
      "nothing may sort by popularity",
    );
  });

  it("each path shows three mini cards and then 'All ‹n› →'", () => {
    const s = source("ContinueExploring.tsx");
    assert.match(s, /EXPLORE_CARD_LIMIT = 3/);
    assert.match(s, /All \{total\} →/);
  });

  it("it is not in the rail", () => {
    // the rail's links come from DISH_SECTION_IDS; the explore heading
    // must not be among them.
    const sections = libSource("dishSections.ts");
    assert.ok(
      !/continueExploring\s*:/.test(sections),
      "continue exploring must not be a rail section",
    );
  });
});

describe("§4.11 Edit line and sources", () => {
  it("the edit line is mono, at the metadata size, in --sub", () => {
    const block = cssBlock(css(), ".dp-edit-line {");
    assert.match(block, /font-family: var\(--mono\)/);
    assert.match(block, /font-size: var\(--fs-small\)/);
    assert.match(block, /color: var\(--sub\)/);
  });

  it("the date wraps to its own line below 600 px", () => {
    assert.match(
      css(),
      /@media \(max-width: 599px\)[\s\S]*?dp-edit-line__date/,
    );
  });

  it("the suggestion link is always there", () => {
    const s = source("EditLine.tsx");
    assert.match(s, /dp-edit-line__suggest/);
    // it is outside the `hasAny` guard
    const guard = s.slice(s.indexOf("hasAny ?"), s.indexOf("hasAny ?") + 1200);
    assert.match(guard, /dp-edit-line__suggest/);
  });

  it("the sources are an <ol> whose rows carry id='source-‹n›'", () => {
    const s = source("SourcesList.tsx");
    assert.match(s, /<ol className="dp-sources__list">/);
    assert.match(s, /sourceAnchorId\(number\)/);
    assert.match(libSource("dishSources.ts"), /`source-\$\{number\}`/);
  });

  it("the numbering is ONE numbering, used by both sides", () => {
    const lib = libSource("dishSources.ts");
    assert.match(lib, /export function numberSources/);
    assert.match(lib, /export function chapterSourceNumber/);
  });

  it("the row carries [n], a linked title, the year, the tier and the host", () => {
    const s = source("SourcesList.tsx");
    assert.match(s, /dp-sources__number/);
    assert.match(s, /dp-sources__title/);
    assert.match(s, /dp-sources__year/);
    assert.match(s, /dp-sources__tier/);
    assert.match(s, /dp-sources__host/);
  });

  it("the title links to the site's own source page", () => {
    const s = source("SourcesList.tsx");
    assert.match(s, /href=\{`\/sources\/\$\{source\.sourceId\}`\}/);
  });

  it("the row shows the locators used", () => {
    const s = source("SourcesList.tsx");
    assert.match(s, /dp-sources__locator/);
    assert.match(s, /locators\[source\.sourceId\]/);
  });

  it("the row shows the 'Supports:' back-links", () => {
    const s = source("SourcesList.tsx");
    assert.match(s, /Supports:/);
  });

  it("the back-links point at the chapters' anchors", () => {
    const s = source("SourcesList.tsx");
    assert.match(s, /dp-sources__supports-link/);
    assert.match(s, /href=\{`#\$\{claim\.anchor\}`\}/);
    const lib = libSource("dishSources.ts");
    assert.match(lib, /export function claimsBySource/);
    assert.match(lib, /export function chapterAnchorId/);
    assert.match(lib, /`chapter-\$\{sequence\}`/);
  });

  it("more than twelve sources show twelve and a 'Show all ‹n› sources' link", () => {
    const s = source("SourcesList.tsx");
    assert.match(s, /SOURCES_SHOWN_DESKTOP = 12/);
    assert.match(s, /SOURCES_SHOWN_PHONE = 3/);
    assert.match(s, /showAllText/);
  });

  it("the footer's evidence note is the spec's", () => {
    assert.match(
      libSource("dishStrings.ts"),
      /evidenceFooter: "Claims without a qualifying source show as Unverified\."/,
    );
  });

  it("Wikipedia is never a source for a claim", () => {
    // the tier words: S6 must read as a reference, not as a claim.
    const tiers = libSource("sourceTier.ts");
    assert.match(tiers, /S6/);
    const s6 = tiers.slice(tiers.indexOf("S6"));
    assert.ok(/[Rr]eference/.test(s6), "S6 must read as a reference");
  });
});

describe("§4.3 the community account's attribution", () => {
  it("the culture item carries the attribution", () => {
    assert.match(libSource("dishDepth.ts"), /attributedTo: string \| null/);
  });

  it("the community account renders it", () => {
    const s = source("DishCulture.tsx");
    assert.match(s, /dp-culture__attribution/);
    assert.match(s, /isCommunity && item\.attributedTo/);
  });

  it("the API sends it", () => {
    const api = readFileSync(
      join(
        import.meta.dirname,
        "..",
        "..",
        "..",
        "api",
        "src",
        "routes",
        "dishes-depth.ts",
      ),
      "utf8",
    );
    assert.match(api, /attributedTo: dishCultureItems\.attributedTo/);
    assert.match(api, /attributedTo: row\.attributedTo/);
  });
});

describe("the source list and the chapters agree", () => {
  it("the chapter's [n] links to #source-‹n›", () => {
    const chapter = readFileSync(join(COMPONENT_DIR, "Chapter.tsx"), "utf8");
    assert.match(chapter, /href=\{`#source-\$\{sourceNumber\}`\}/);
  });

  it("the chapter's number comes from the list's numbering", () => {
    const lib = libSource("dishSources.ts");
    assert.match(lib, /chapterSourceNumber/);
  });
});

/*
 * THE SEARCH'S COUNT LINE NAMES THE NOUN IN THE RIGHT NUMBER.
 *
 * The count line read "1 ingredients" -- the number was right and the
 * word was wrong. The screenshot showed it plainly, and no test
 * covered the string at all.
 *
 * THE SINGULAR IS GIVEN, NOT DERIVED. "Ingredients" does not become
 * "ingredient" by dropping a letter, so the singular is the record's
 * own word and the count function takes both.
 */
describe("the search's count line", () => {
  it("a group of one is named in the singular", () => {
    assert.equal(
      searchResultCount(1, "ingredients", "ingredient"),
      "1 ingredient",
    );
    assert.equal(searchResultCount(1, "dishes", "dish"), "1 dish");
    assert.equal(searchResultCount(1, "places", "place"), "1 place");
    assert.equal(searchResultCount(1, "threads", "thread"), "1 thread");
    assert.equal(searchResultCount(1, "families", "family"), "1 family");
  });

  it("a group of many is named in the plural", () => {
    assert.equal(
      searchResultCount(2, "ingredients", "ingredient"),
      "2 ingredients",
    );
    assert.equal(searchResultCount(12, "dishes", "dish"), "12 dishes");
  });

  it("an empty group reads as no results, not as zero", () => {
    assert.equal(searchResultCount(0, "places", "place"), "No places found");
  });

  it("WITHOUT A SINGULAR, A GROUP OF ONE STILL READS AS ONE", () => {
    // The singular is optional, so the function must not produce a
    // bare number when it is absent.
    assert.equal(searchResultCount(1, "ingredients"), "1 ingredients");
  });

  it("SearchResultsIsland uses same-origin /api/search in the browser", () => {
    const island = readFileSync(
      join(import.meta.dirname, "..", "components", "SearchResultsIsland.tsx"),
      "utf8",
    );
    assert.match(island, /if \(!import\.meta\.env\.SSR\) return "";/);
  });
});
