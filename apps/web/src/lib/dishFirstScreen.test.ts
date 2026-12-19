import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_SRC = join(HERE, "..");

function readSrc(relPath: string): string {
  return readFileSync(join(WEB_SRC, relPath), "utf8");
}

describe("DishFirstScreen unpublished ingredient links (#493)", () => {
  it("gates /ingredients/<slug>/ links in DishFirstScreen on knownIngredientSlugs", () => {
    const source = readSrc("components/DishFirstScreen.tsx");
    assert.match(
      source,
      /knownIngredientSlugs\?:\s*IngredientPageIndex/,
      "DishFirstScreenProps must accept knownIngredientSlugs",
    );
    assert.match(
      source,
      /knownSlugs\.has\(ing\.slug\)/,
      "DishFirstScreen must check knownSlugs.has(ing.slug) before linking",
    );
    assert.match(
      source,
      /dish-first__ing--plain/,
      "DishFirstScreen must render unpublished ingredients as plain text spans",
    );
  });

  it("forwards knownIngredientSlugs through DishDetail to the ingredient strip", () => {
    const source = readSrc("components/DishDetail.tsx");
    assert.match(
      source,
      /knownIngredientSlugs\?:\s*IngredientPageIndex/,
      "DishDetailProps must accept knownIngredientSlugs",
    );
    // WP-V3 Step 1 moved the strip out of DishFirstScreen into
    // DishIngredientStrip, so the shell could take it in a slot. The
    // invariant is unchanged -- the island still receives the index and
    // still gates every link on it -- so the test follows the name.
    assert.match(
      source,
      /knownSlugs=\{toSlugSet\(knownIngredientSlugs\)\}/,
      "DishDetail must forward knownIngredientSlugs to the ingredient strip",
    );
    // AND the strip is still inside the island, not in the page's
    // static HTML: a static strip would carry the ingredient list for
    // every dish on the page in the HTML.
    assert.match(
      source,
      /<DishIngredientStrip/,
      "the overview island must render the ingredient strip itself",
    );
  });

  it("passes serialisable ingredientPageSlugs into DishDetail on both dish page templates", () => {
    // Both dish routes render the SAME body, and the body gets the
    // slugs from the SAME model. So the ingredient list is loaded once,
    // in the model, and passed once, in the body.
    const model = readSrc("lib/dishPageModel.ts");
    const body = readSrc("components/DishPageBody.astro");
    const defaultPage = readSrc("pages/dishes/[slug].astro");
    const localePage = readSrc("components/DishLocalePage.astro");

    // The model loads the index and sorts it into the ARRAY the island
    // can carry -- a Set does not survive Astro's island serialisation.
    assert.match(
      model,
      /getIngredientPageIndex/,
      "lib/dishPageModel.ts must load getIngredientPageIndex()",
    );
    assert.match(
      model,
      /ingredientPageSlugs = \[\.\.\.ingredientPageIndex\]\.sort\(\)/,
      "lib/dishPageModel.ts must pass the slugs as a sorted array, not a Set",
    );
    // And the body passes them to the island.
    assert.match(
      body,
      /<DishDetail[\s\S]*?knownIngredientSlugs=\{ingredientPageSlugs\}/,
      "components/DishPageBody.astro must pass ingredientPageSlugs to DishDetail",
    );
    // And BOTH routes render that body -- which is the whole point of
    // the shared template: the localised page gets the slugs too,
    // because it is the same page.
    for (const [name, src] of [
      ["pages/dishes/[slug].astro", defaultPage],
      ["components/DishLocalePage.astro", localePage],
    ]) {
      assert.match(
        src,
        /<DishPageBody/,
        `${name} must render the shared DishPageBody`,
      );
    }
  });

  it("scopes .dish-first__ing hover highlight to anchor tags only", () => {
    const css = readSrc("styles/global.css");
    assert.match(
      css,
      /a\.dish-first__ing:hover\s*\{/,
      "plain-text ingredient pills must not get link hover styles",
    );
  });
});
