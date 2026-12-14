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

  it("forwards knownIngredientSlugs through DishDetail to DishFirstScreen", () => {
    const source = readSrc("components/DishDetail.tsx");
    assert.match(
      source,
      /knownIngredientSlugs\?:\s*IngredientPageIndex/,
      "DishDetailProps must accept knownIngredientSlugs",
    );
    assert.match(
      source,
      /knownIngredientSlugs=\{knownIngredientSlugs\}/,
      "DishDetail must forward knownIngredientSlugs to DishFirstScreen",
    );
  });

  it("passes serialisable ingredientPageSlugs into DishDetail on both dish page templates", () => {
    const defaultPage = readSrc("pages/dishes/[slug].astro");
    const localePage = readSrc("components/DishLocalePage.astro");

    assert.match(
      defaultPage,
      /<DishDetail[\s\S]*?knownIngredientSlugs=\{ingredientPageSlugs\}/,
      "pages/dishes/[slug].astro must pass ingredientPageSlugs to DishDetail",
    );
    assert.match(
      localePage,
      /getIngredientPageIndex/,
      "DishLocalePage.astro must load getIngredientPageIndex()",
    );
    assert.match(
      localePage,
      /<DishDetail[\s\S]*?knownIngredientSlugs=\{ingredientPageSlugs\}/,
      "DishLocalePage.astro must pass ingredientPageSlugs to DishDetail",
    );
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
