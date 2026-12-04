import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { anatomyHeading, DEFAULT_ANATOMY_HEADING } from "./anatomyHeading.ts";

/* ── THE ADAPTIVE HEADING ──────────────────────────────────────────────
 *
 * The blueprint wants a heading that names the vessel: "Inside this
 * bowl", "Around the pot", "On the platter", "Inside the layers".
 *
 * There is no column to put an editor's label in, so the heading is
 * derived from the drawing's own alt text. These tests pin the
 * derivation, and — just as important — pin that no DISH is named
 * anywhere in it.
 */
describe("anatomyHeading", () => {
  it("names the pot for a hot-pot drawing", () => {
    // The real Chongqing alt text, verbatim from the live API.
    const alt =
      "A top-down line diagram of a nine-cell Chongqing hot pot set into a table, with the stove below the pot opening, the oil dish and the plates of raw slices beside it, and eight numbered markers.";
    assert.equal(anatomyHeading(alt), "Around the pot");
  });

  it("names the bowl for a soup-bowl drawing", () => {
    assert.equal(
      anatomyHeading(
        "A line diagram of a noodle bowl with the broth and the noodles in layers.",
      ),
      "Inside this bowl",
    );
  });

  it("names the platter for a plate drawing", () => {
    assert.equal(
      anatomyHeading(
        "A drawing of the plate, with the slices arranged around the edge.",
      ),
      "On the platter",
    );
  });

  it("names the layers for a layered drawing", () => {
    assert.equal(
      anatomyHeading(
        "A cross-section of the layers of the dish, from the base upwards.",
      ),
      "Inside the layers",
    );
  });

  it("names the taco for a taco drawing", () => {
    assert.equal(
      anatomyHeading(
        "A drawing of the folded taco, with the filling in the middle.",
      ),
      "Inside this taco",
    );
  });

  it("falls back to 'Anatomy' when the alt text names no vessel", () => {
    assert.equal(
      anatomyHeading("A diagram of the components of the dish."),
      DEFAULT_ANATOMY_HEADING,
    );
  });

  it("falls back when there is no alt text at all", () => {
    assert.equal(anatomyHeading(null), DEFAULT_ANATOMY_HEADING);
    assert.equal(anatomyHeading(undefined), DEFAULT_ANATOMY_HEADING);
    assert.equal(anatomyHeading(""), DEFAULT_ANATOMY_HEADING);
    assert.equal(anatomyHeading("   "), DEFAULT_ANATOMY_HEADING);
  });

  it("prefers an editor's label over anything derived", () => {
    // When the record carries one, it is the site's own word for the
    // section, and it wins.
    assert.equal(
      anatomyHeading("A top-down diagram of a hot pot.", "Around the pot"),
      "Around the pot",
    );
    assert.equal(
      anatomyHeading(null, "Inside the layers"),
      "Inside the layers",
    );
  });

  it("does not treat an empty editor's label as an editor's label", () => {
    assert.equal(
      anatomyHeading("A drawing of a bowl.", "   "),
      "Inside this bowl",
    );
  });

  it("names no dish", () => {
    // The rule: no slug may be special-cased. The derivation reads
    // the drawing's alt text, so the same drawing gets the same
    // heading wherever it appears.
    const alt =
      "A top-down line diagram of a nine-cell Chongqing hot pot set into a table.";
    assert.equal(anatomyHeading(alt), "Around the pot");

    // The same words in a different dish's drawing give the same
    // heading -- because the function does not know what dish it is
    // in, and never could.
    const elsewhere = anatomyHeading(
      "A top-down line diagram of a nine-cell hot pot set into a table.",
    );
    assert.equal(elsewhere, "Around the pot");
  });

  it("prefers the more specific vessel", () => {
    // "soup bowl" is a bowl, but "hot pot" is a pot, and a pot is not
    // a bowl. The longer phrase is tested first.
    assert.equal(
      anatomyHeading("A drawing of the hot pot on the table."),
      "Around the pot",
    );
  });
});
