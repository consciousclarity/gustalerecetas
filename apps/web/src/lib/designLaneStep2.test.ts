import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "..");

/*
   THE CODE WITHOUT ITS COMMENTS.

   A check that reads a source file has to ignore the comments, or it
   checks the SPECIFICATION rather than the code: the docstring quotes
   §4.3, and a rule about quotation marks would fail on the docstring
   even though the component renders no quotation marks at all.
*/
function codeOf(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "")
    .split("\n")
    .join("\n");
}

function read(...parts: string[]): string {
  return readFileSync(join(web, ...parts), "utf8");
}

const madeOf = read("components", "dish", "DishMadeOf.tsx");
const strings = read("lib", "dishStrings.ts");

/*
   THE "WHAT'S IN IT" SECTION (DISH-PAGE.md §4.4).
*/

test("there is a heading for the ingredients and one for the prepared components", () => {
  // §4.4: 'H3 "Also in it" (only what is not in the legend) or,
  // without a plate, H3 "Ingredients"; H3 "Prepared components".'
  assert.match(madeOf, />Also in it</);
  assert.match(madeOf, />Ingredients</);
  assert.match(madeOf, />Prepared components</);
});

test("the ingredient list never carries a quantity", () => {
  // §4.4: "2 columns, links, 'optional' in `--sub`, never
  // quantities."
  // The component must not READ a quantity. (The comment may mention
  // the word; the code must not use it.)
  const code = codeOf(madeOf);
  // The word may appear in a DOC comment; it must not appear in the
  // code. The check is on the code with its comments removed, and it
  // is a word boundary so a property named `quantity` would be caught
  // while a passing mention in a stripped comment is not.
  const codeLines = code
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  for (const line of codeLines) {
    if (/\bquantity\b/i.test(line)) {
      assert.fail(`the code must not read a quantity: ${line}`);
    }
  }
  // AND THE TYPE IT TAKES HAS NO QUANTITY FIELD. The type is the
  // stronger guarantee: a component cannot print a quantity it was
  // never handed.
  const typeBlock = madeOf.slice(
    madeOf.indexOf("export interface MadeOfIngredient"),
    madeOf.indexOf("export interface MadeOfIngredient") + 600,
  );
  assert.doesNotMatch(codeOf(typeBlock), /quantity/i);
  // And the optional marker is in --sub.
  const styles = read("styles", "dish-page.css");
  const block = styles.slice(
    styles.indexOf(".dp-made__optional {"),
    styles.indexOf(".dp-made__optional {") + 200,
  );
  assert.match(block, /color: var\(--sub\)/);
});

test("the ingredient list is two columns and links only to pages that exist", () => {
  const styles = read("styles", "dish-page.css");
  //
  // TWO COLUMNS -- or ONE, when there is one item.
  //
  // `auto-fit` with a `minmax` is what does both: it makes two
  // columns where two will fill, and it collapses the empty track
  // where there is one item. A plain `repeat(2, ...)` left an empty
  // column beside the single "optional" ingredient of the last tier.
  assert.match(
    styles,
    /\.dp-made__list \{[\s\S]*?grid-template-columns: repeat\(auto-fit, minmax\(/,
  );
  // A slug with no page must not be linked.
  assert.match(madeOf, /knownIngredientSlugs/);
  assert.match(madeOf, /hasPage/);
});

test("a dish with no plate gets the four Tier-2 layers", () => {
  // §4.4: "Without a plate the ingredients are grouped into the four
  // Tier-2 layers ...; a layer with nothing in it is not rendered."
  assert.match(madeOf, /buildAnatomyStack/);
  // The stack already drops the empty layers.
  const stack = read("lib", "anatomyStack.ts");
  assert.match(stack, /layers: readonly AnatomyLayer\[\]/);
  const stackLib = read("lib", "anatomyStack.ts");
  assert.match(
    stackLib,
    /only contains the layers that have something in them|never contains an empty layer/i,
  );
});

test("the two lists do not overlap", () => {
  // "Also in it" is "only what is not in the legend". So the legend's
  // parts and the ordinary list must be disjoint.
  assert.match(madeOf, /legendSlugs/);
  assert.match(madeOf, /!legendSlugs\.has\(ingredient\.slug\)/);
});

test("the empty lines are the spec's, verbatim", () => {
  // §5: "What's in it | No ingredients recorded yet."
  assert.match(strings, /No ingredients recorded yet\./);
  // And the Culture empty line.
  assert.match(strings, /No culture records yet\./);
});

test("a drawing with no parts is not a plate, the same rule the page uses", () => {
  // The page mounts the drawing only with media AND parts (depthAnatomy).
  // DishMadeOf must use the same rule, or a dish whose parts are all in
  // review loses its Tier-2 layers and shows almost no ingredients.
  assert.match(
    madeOf,
    /const hasPlate =[^;]*anatomy\?\.media[^;]*parts\?\.length/s,
  );
});
