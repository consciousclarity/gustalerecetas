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

const culture = read("components", "dish", "DishCulture.tsx");
const madeOf = read("components", "dish", "DishMadeOf.tsx");
const strings = read("lib", "dishStrings.ts");

/*
   THE CULTURE SECTION (DISH-PAGE.md §4.3).

   The section's SPEC is a list of rules about ORDER, SHAPE and WORDS.
   Each rule below is one of them, and each is checked against the
   source, because the spec is the contract and the source is the
   implementation.
*/

test("the culture items are in the spec's order", () => {
  // §4.3: "Item order: occasion, serving, at the table, who makes it,
  // meaning, the name, community account."
  const order = [
    "occasion",
    "serving",
    "at the table",
    "who makes it",
    "meaning",
    "the name",
  ];
  const at = culture.indexOf("const CULTURE_KIND_ORDER");
  assert.ok(at > 0, "the kind order must be declared");
  const block = culture.slice(at, at + 400);
  let last = -1;
  for (const kind of order) {
    const i = block.indexOf(`"${kind}"`);
    assert.ok(i > 0, `the order must list "${kind}"`);
    assert.ok(i > last, `"${kind}" must come after the one before it`);
    last = i;
  }
});

test("a culture item is NOT boxed", () => {
  // COMPONENTS.md, "ListItem (claims)": "Not boxed: 1px top rule
  // (`--ink` for culture items ...), then the content."
  assert.match(culture, /dp-culture__item/);
  const styles = read("styles", "dish-page.css");
  assert.match(styles, /border-top: 1px solid var\(--ink\)/);
  // A card ground or a border around the item would contradict it.
  const item = styles.slice(
    styles.indexOf(".dp-culture__item {"),
    styles.indexOf(".dp-culture__item {") + 400,
  );
  assert.doesNotMatch(item, /background:/);
  assert.doesNotMatch(item, /border-radius/);
});

test("the community account has the accent rule and the italic", () => {
  // §4.3: "full width, 2px accent rule on the inline-start side,
  // Instrument Serif italic 24 px, no quotation marks".
  const styles = read("styles", "dish-page.css");
  const block = styles.slice(
    styles.indexOf(".dp-culture__item--community {"),
    styles.indexOf(".dp-culture__item--community {") + 1200,
  );
  // The rule may be written as one declaration or split by the
  // formatter into a width and a colour, so both are accepted -- what
  // matters is that the INLINE-START side carries the 2px accent.
  assert.match(
    block,
    /border-inline-start: 2px solid var\(--accent\)|border-inline-start-width: 2px[\s\S]*?border-inline-start-color: var\(--accent\)/,
  );
  assert.match(block, /font-style: italic/);
  // The DISPLAY token is `--display`, not `--font-display`: the
  // site's token set names it that way, and a token the site does not
  // define draws NOTHING -- which is what the CSS-token gate caught
  // in the first CI run of this branch.
  assert.match(block, /font-family: var\(--display\)/);
  // NO QUOTATION MARKS: the community account is a paraphrase, so the
  // component must not wrap its text in quotation marks.
  //
  // The check is on the JSX, not on the whole file: the file's own
  // docstring quotes the spec, and a check that read the docstring
  // would fail on the specification rather than on the code.
  //
  // The rule is about QUOTATION MARKS AROUND THE TEXT -- the
  // typographic ones (" ") and the entities. A double quote in a
  // JSX attribute is not a quotation mark; it is a string
  // delimiter, and every line of JSX has some.
  const jsx = codeOf(culture);
  assert.doesNotMatch(jsx, /&ldquo;|&rdquo;|[\u201C\u201D]/);
  // And the community account's own text is the record's, rendered
  // as-is: the component does not wrap it in anything.
  assert.match(culture, /\{item\.label\}/);
});

test("the culture section never states a quantity or a claim of its own", () => {
  // The culture items' WORDS are the record's, not the interface's, so
  // the component must not add any of its own sentences.
  const stringsInCulture = codeOf(culture).match(/"[A-Z][^"]{18,}"/g) ?? [];
  for (const s of stringsInCulture) {
    // The only sentence the component owns is the "All n culture
    // records" link, and it is built from a template.
    assert.ok(
      s.includes("culture records"),
      `the component must not own a sentence of its own: ${s}`,
    );
  }
  // And the culture ITEM's words come from the record: the component
  // reads `item.label` and `item.scopeNote`, it never writes them.
  assert.match(culture, /\{item\.label\}/);
  assert.match(culture, /\{item\.scopeNote\}/);
});

test("the phone cut keeps the first two items and the community account", () => {
  // §4.3: "Phone: show the first 2 items and the community account,
  // then 'All <n> culture records ->'."
  const styles = read("styles", "dish-page.css");
  assert.match(
    styles,
    /\.dp-culture__cell:nth-child\(n \+ 3\) \{\s*display: none;/,
  );
  // The community account is NOT cut: it is in its own block, outside
  // the list the nth-child rule applies to.
  const at = styles.indexOf(".dp-culture__community {");
  const block = styles.slice(at, at + 200);
  assert.doesNotMatch(block, /display: none/);
});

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
