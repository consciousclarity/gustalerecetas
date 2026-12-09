import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DishIngredient } from "../types/dish.ts";
import {
  type AnatomyStackIngredient,
  anatomyStackNote,
  buildAnatomyStack,
} from "./anatomyStack.ts";

/* ── THE TIER-2 COMPONENT STACK ───────────────────────────────────────
 *
 * The stack is the fallback for the 1,400+ dishes that have no drawn
 * anatomy plate. It groups a dish's own ingredients into the layers a
 * plate would have shown them in.
 *
 * Three properties matter and each of them is a way the stack could
 * lie to the reader:
 *
 *   - it must never render a layer with nothing in it;
 *   - it must never invent a role for an ingredient the taxonomy does
 *     not describe;
 *   - and it must never name a dish, because a fallback that
 *     special-cases three dishes is wrong for the other 1,400.
 */

/** A dish ingredient, with the fields the stack reads. */
function ing(
  name: string,
  category: string | null,
  opts: { isOptional?: boolean; slug?: string } = {},
): DishIngredient {
  return {
    ingredientId: `id-${name}`,
    position: 0,
    quantity: null,
    unit: null,
    isOptional: opts.isOptional === true,
    preparationNote: null,
    name,
    slug: opts.slug ?? name.toLowerCase().replace(/\s+/g, "-"),
    category,
  };
}

describe("buildAnatomyStack", () => {
  it("groups the ingredients into the four layers", () => {
    const stack = buildAnatomyStack([
      ing("Coconut milk", "broth"),
      ing("Lemongrass", "aromatic-base"),
      ing("Rice noodles", "noodle"),
      ing("Coriander", "herb", { isOptional: true }),
    ]);

    const numbers = stack.layers.map((l) => l.number);
    assert.deepEqual(numbers, ["01", "02", "03", "04"]);
    assert.equal(stack.layers[0].title, "Base & Medium");
    assert.equal(stack.layers[1].title, "Aromatics & Seasoning");
    assert.equal(stack.layers[2].title, "Core & Carrier");
    assert.equal(stack.layers[3].title, "Optional & Finishing");
  });

  it("NEVER renders an empty layer", () => {
    // The rule: a layer with nothing in it is not rendered at all. An
    // empty "02 · Aromatics & Seasoning" heading on a dish with no
    // aromatics is a claim the dish's own data does not support.
    const stack = buildAnatomyStack([ing("Rice noodles", "noodle")]);

    assert.equal(stack.layers.length, 1);
    assert.equal(stack.layers[0].number, "03");
    for (const layer of stack.layers) {
      assert.ok(layer.ingredients.length > 0, "a rendered layer is empty");
    }
  });

  it("keeps the layers' OWN numbers when one is skipped", () => {
    // The gap is honest: it says layer 02 is empty without saying
    // anything false about it. The numbers are the layers' numbers,
    // not their positions.
    const stack = buildAnatomyStack([
      ing("Coconut milk", "broth"),
      ing("Rice noodles", "noodle"),
    ]);
    assert.deepEqual(
      stack.layers.map((l) => l.number),
      ["01", "03"],
    );
  });

  it("puts an ingredient whose category is unknown in the UNGROUPED plate", () => {
    // The rule: it is not guessed at. An ingredient the taxonomy does
    // not describe is listed plainly, not given an invented role.
    const stack = buildAnatomyStack([
      ing("Coconut milk", "broth"),
      ing("Mystery thing", "a-category-nobody-knows"),
    ]);

    assert.equal(stack.layers.length, 1);
    assert.equal(stack.ungrouped.length, 1);
    assert.equal(stack.ungrouped[0].name, "Mystery thing");
    assert.equal(stack.total, 2);
  });

  it("puts an ingredient with NO category in the ungrouped plate", () => {
    // A payload without a category is not an error -- it is a dish
    // whose ingredients carry no taxonomy.
    const stack = buildAnatomyStack([
      ing("Coconut milk", "broth"),
      ing("Uncategorised", null),
    ]);
    assert.equal(stack.ungrouped.length, 1);
    assert.equal(stack.ungrouped[0].name, "Uncategorised");
  });

  it("renders a clean UNGROUPED plate when NO ingredient has a category", () => {
    // The rule: no layers, no invented roles -- just the list.
    const stack = buildAnatomyStack([ing("Salt", null), ing("Water", null)]);

    assert.equal(stack.layers.length, 0);
    assert.equal(stack.ungrouped.length, 2);
    assert.equal(stack.total, 2);
    assert.equal(stack.empty, false);
  });

  it("is EMPTY for a dish with no ingredients at all", () => {
    const stack = buildAnatomyStack([]);
    assert.equal(stack.empty, true);
    assert.equal(stack.total, 0);
    assert.equal(stack.layers.length, 0);
    assert.equal(stack.ungrouped.length, 0);
  });

  it("keeps the dish's own ingredient ORDER inside a layer", () => {
    // The order is the dish's, not the taxonomy's: the position column
    // is the order the cook wrote them in.
    const stack = buildAnatomyStack([
      ing("Coconut milk", "broth"),
      ing("Fish sauce", "sauce"),
      ing("Water", "liquid"),
    ]);
    assert.deepEqual(
      stack.layers[0].ingredients.map((i) => i.name),
      ["Coconut milk", "Fish sauce", "Water"],
    );
  });

  it("moves an OPTIONAL ingredient into layer 04 when layer 04 is empty", () => {
    // The rule: an optional ingredient is one the dish can do
    // without, and that is what layer 04 is for.
    const stack = buildAnatomyStack([
      ing("Coconut milk", "broth"),
      ing("Rice noodles", "noodle"),
      ing("Coriander", "herb", { isOptional: true }),
    ]);

    const finishing = stack.layers.find((l) => l.number === "04");
    assert.ok(finishing, "there is no layer 04");
    assert.deepEqual(
      finishing.ingredients.map((i) => i.name),
      ["Coriander"],
    );
    // ...and it is no longer in the aromatics.
    const aromatics = stack.layers.find((l) => l.number === "02");
    assert.equal(aromatics, undefined);
  });

  it("does NOT move an optional ingredient when layer 04 already has one", () => {
    // The move is an OFFER, not a command. A dish that already has a
    // finishing keeps its aromatics where the taxonomy put them.
    const stack = buildAnatomyStack([
      ing("Coriander", "herb", { isOptional: true }),
      ing("Dried shrimp", "dried-vegetables", { isOptional: true }),
    ]);

    const aromatics = stack.layers.find((l) => l.number === "02");
    assert.ok(aromatics, "there is no layer 02");
    assert.deepEqual(
      aromatics.ingredients.map((i) => i.name),
      ["Coriander"],
    );
  });

  it("keeps an optional BROTH in the base layer", () => {
    // An optional broth is still a broth. Moving it to "Optional &
    // Finishing" to fill a heading would put the dish's own medium in
    // the wrong layer -- and the dish's medium is not a finishing.
    const stack = buildAnatomyStack([
      ing("Coconut milk", "broth", { isOptional: true }),
      ing("Rice noodles", "noodle"),
    ]);

    const base = stack.layers.find((l) => l.number === "01");
    assert.ok(base, "there is no layer 01");
    assert.deepEqual(
      base.ingredients.map((i) => i.name),
      ["Coconut milk"],
    );
  });

  it("links an ingredient ONLY when its page exists", () => {
    // The rule: a link to a page that does not exist is a dead link.
    const known = new Set(["coconut-milk"]);
    const stack = buildAnatomyStack(
      [ing("Coconut milk", "broth"), ing("Fish sauce", "sauce")],
      known,
    );

    const base = stack.layers[0].ingredients;
    assert.equal(base[0].hasPage, true);
    assert.equal(base[1].hasPage, false);
  });

  it("links NOTHING when the caller supplies no page index", () => {
    // A caller that does not know the ingredient list must not emit
    // dead links. Everything is plain text.
    const stack = buildAnatomyStack([ing("Coconut milk", "broth")]);
    assert.equal(stack.layers[0].ingredients[0].hasPage, false);
  });

  it("emits a link ONLY for a slug the page index contains, across a whole dish", () => {
    // The single-ingredient case above is easy. This is the shape that
    // actually bites: a real dish with twenty ingredients, of which the
    // index knows FOUR. Nineteen of them must be plain text, and the
    // four must be links.
    //
    // The invariant is stated as a PROPERTY over the whole dish rather
    // than as four assertions, because a property is what a future
    // change to the grouping could break: if the grouping ever moved an
    // ingredient into a bucket that ignored the index, a per-ingredient
    // assertion would still pass while the page grew a dead link.
    const known = new Set(["eggplant", "lamb-mince", "tomato", "bechamel"]);
    const stack = buildAnatomyStack(
      [
        ing("Eggplant", "solanacea", { slug: "eggplant" }),
        ing("Lamb, minced", "mammals-meat", { slug: "lamb-mince" }),
        ing("Tomato", "produce", { slug: "tomato" }),
        ing("Béchamel sauce", "sauce", { slug: "bechamel" }),
        ing("Onion", "onions-and-similar", { slug: "onion" }),
        ing("Garlic", "garlic-and-similar", { slug: "garlic" }),
        ing("Potato", "potatoes-and-similar", { slug: "potato" }),
        ing("Milk", "milk", { slug: "milk" }),
        ing("Butter", "dairy", { slug: "butter" }),
        ing("Olive oil", "vegetable-fats-and-oils-edible", {
          slug: "vegetable-fats-and-oils-edible",
        }),
      ],
      known,
    );

    const every: AnatomyStackIngredient[] = [
      ...stack.layers.flatMap((l) => [...l.ingredients]),
      ...stack.ungrouped,
    ];

    // Every ingredient is placed, and none is lost.
    assert.equal(every.length, 10);

    // THE PROPERTY: an ingredient is linked if and only if the index
    // knows its slug. Nothing else decides.
    for (const item of every) {
      assert.equal(
        item.hasPage,
        known.has(item.slug),
        `${item.name} (${item.slug}) hasPage disagrees with the page index`,
      );
    }

    // And the counts are what the live data says they are.
    assert.equal(every.filter((i) => i.hasPage).length, 4);
    assert.equal(every.filter((i) => !i.hasPage).length, 6);
  });

  it("carries the optional flag through to the rendered ingredient", () => {
    const stack = buildAnatomyStack([
      ing("Coriander", "herb", { isOptional: true }),
      ing("Rice noodles", "noodle"),
    ]);
    const all: AnatomyStackIngredient[] = [
      ...stack.layers.flatMap((l) => [...l.ingredients]),
      ...stack.ungrouped,
    ];
    const coriander = all.find((i) => i.name === "Coriander");
    assert.ok(coriander);
    assert.equal(coriander.isOptional, true);
  });

  it("reads the DEEP FoodOn taxonomy as well as the project's own", () => {
    // Both vocabularies are live in the database, so both must work.
    const deep = buildAnatomyStack([
      ing("Savoury sauce", "savoury-sauces"),
      ing("Aromatic herbs", "aromatic-herbs"),
      ing("Solanacea", "solanacea"),
    ]);
    assert.deepEqual(
      deep.layers.map((l) => l.number),
      ["01", "02", "03"],
    );

    const shallow = buildAnatomyStack([
      ing("Savoury sauce", "sauce"),
      ing("Aromatic herbs", "herb"),
      ing("Solanacea", "produce"),
    ]);
    assert.deepEqual(
      shallow.layers.map((l) => l.number),
      ["01", "02", "03"],
    );
  });

  it("does not care about case or padding in the category", () => {
    // The value comes from a database column a hand-edit could have
    // padded.
    const stack = buildAnatomyStack([ing("Coconut milk", "  BROTH  ")]);
    assert.equal(stack.layers.length, 1);
    assert.equal(stack.layers[0].number, "01");
  });

  it("names NO dish", () => {
    // The rule: there is no slug anywhere in this module, and there
    // must never be one.
    const stack = buildAnatomyStack([
      ing("Coconut milk", "broth"),
      ing("Rice noodles", "noodle"),
    ]);
    const rendered = JSON.stringify(stack);
    for (const slug of [
      "laksa",
      "chongqing-hot-pot",
      "bibimbap",
      "moussaka",
      "ramen",
    ]) {
      assert.ok(!rendered.includes(slug), `the stack names ${slug}`);
    }
  });

  it("is deterministic -- the same ingredients give the same stack", () => {
    const ingredients = [
      ing("Coconut milk", "broth"),
      ing("Lemongrass", "aromatic-base"),
      ing("Rice noodles", "noodle"),
    ];
    assert.deepEqual(
      buildAnatomyStack(ingredients),
      buildAnatomyStack(ingredients),
    );
  });
});

describe("anatomyStackNote", () => {
  it("says the plate has not been drawn, and names the dish", () => {
    const note = anatomyStackNote("Laksa", false);
    assert.ok(note.includes("Laksa"));
    assert.ok(note.includes("not been drawn"));
  });

  it("points at the depth bundle when the dish has one", () => {
    const note = anatomyStackNote("Laksa", true);
    assert.ok(note.includes("history"));
    assert.ok(note.includes("sources"));
  });

  it("says the Field Guide has only the ingredients when it has no bundle", () => {
    const note = anatomyStackNote("Laksa", false);
    assert.ok(note.includes("ingredients"));
    assert.ok(!note.includes("Its history"));
  });

  it("is one line", () => {
    // A note that wraps into a paragraph is a note that is too loud.
    const note = anatomyStackNote("Laksa", false);
    assert.equal(note.includes("\n"), false);
  });

  it("falls back to a generic phrase when the dish has no name", () => {
    const note = anatomyStackNote("", false);
    assert.ok(note.includes("this dish"));
  });
});
