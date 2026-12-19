/**
 * THE DISH PAGE'S STYLESHEETS TRAVEL WITH THE MARKUP.
 *
 * A REGRESSION TEST FOR A BUG THAT WAS ALREADY HERE.
 *
 * The dish page's CSS -- `dish-page.css`, `field-guide.css` and
 * MapLibre's own -- used to be imported by the ENGLISH route's
 * frontmatter, because the English route used to draw the dish.
 *
 * Step 6 moved the dish's markup into `components/DishPageBody.astro`
 * so that the localised route could render the SAME page. The CSS
 * stayed on the English route.
 *
 * The result: the localised dish page rendered the dish page's
 * markup with NONE of the dish page's CSS. The `dp-` building blocks
 * -- the first screen, the rail, the section shells -- had no rules.
 * The page was not broken enough to fail a test; it was a dish page
 * with its clothes off.
 *
 * It was found by the axe gate, and only because the gate was pointed
 * at a localised route: the "Save" button on the edit line measured
 * 21px tall where the English page measured 44px.
 *
 * So the rule is asserted here: the stylesheets are imported by the
 * component that draws the dish, and NOT by a route. A route that
 * renders the body gets the body's CSS.
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(HERE, "..", rel), "utf8");

const BODY = read("components/DishPageBody.astro");
const ENGLISH_ROUTE = read("pages/dishes/[slug].astro");
const LOCALE_PAGE = read("components/DishLocalePage.astro");

describe("the dish page's stylesheets", () => {
  it("the body imports the dish page's CSS, the field guide's and MapLibre's", () => {
    for (const sheet of [
      "../styles/dish-page.css",
      "../styles/field-guide.css",
      "maplibre-gl/dist/maplibre-gl.css",
    ]) {
      assert.ok(
        BODY.includes(sheet),
        `DishPageBody.astro must import ${sheet} -- it draws the dish`,
      );
    }
  });

  it("no ROUTE imports the dish page's CSS", () => {
    // The English route used to. If it does again, the localised
    // route -- which renders the same body -- loses the CSS.
    assert.ok(
      !/import\s+"[^"]*dish-page\.css"/.test(ENGLISH_ROUTE),
      "the English route must not import dish-page.css: the body draws the dish",
    );
    assert.ok(
      !/import\s+"[^"]*field-guide\.css"/.test(ENGLISH_ROUTE),
      "the English route must not import field-guide.css: the body draws the dish",
    );
  });

  it("the localised route does not import them either", () => {
    assert.ok(
      !/import\s+"[^"]*dish-page\.css"/.test(LOCALE_PAGE),
      "the localised route must not import dish-page.css either",
    );
  });
});
