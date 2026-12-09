import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DishIngredient } from "../types/dish.ts";
import {
  type AnatomyStackIngredient,
  anatomyStackGapNote,
  anatomyStackNote,
  buildAnatomyStack,
  LAYERS,
} from "./anatomyStack.ts";

/**
 * THE WHOLE TAXONOMY, AS IT IS ON LIVE.
 *
 * The 435 slugs of `ingredient_categories`, captured from the live table
 * on 2026-12-09 and written out here so the coverage test asserts
 * against the REAL vocabulary rather than against the mapping's own
 * idea of it.
 *
 * A test that derives its expectation from the code it is testing proves
 * nothing -- a mapping missing a category would simply define the
 * category list to exclude it. So the list is data, written down.
 *
 * 380 of these carry a FoodOn id and 55 are the project's own.
 */
const ALL_CATEGORY_SLUGS = new Set<string>([
  "abalones-winkles-conchs",
  "acesulfame-k",
  "additional-bread-products",
  "additional-not-listed-root-and-tuber-vegetables-excluding-starchy-and-sugar",
  "advantame",
  "adzuki-bean-sprouts",
  "alcoholic-sweet-sauce",
  "alfalfa-sprouts",
  "allium",
  "amphibians-and-reptiles",
  "animal-and-vegetable-fats-and-oils-and-primary-derivatives-thereof",
  "animal-fats-and-oils-processed-fat-from-animal-tissue",
  "antioxidant",
  "aril-spices",
  "aromatic-base",
  "aromatic-flowers",
  "aromatic-herbs",
  "artificial-food-colour",
  "asparagus-and-similar",
  "aspartame",
  "asses-mules-hinnies-carcase",
  "baked-milk-and-similar",
  "bamboo-shoots-and-similar",
  "bark-spices",
  "barley-sprouts",
  "basic-sweet-masses",
  "beans-with-pods-and-similar",
  "beef",
  "beetroots-and-similar",
  "berries-and-small-fruits",
  "beverage",
  "bird-nest-edible-part",
  "birds-fat-tissue",
  "birds-meat",
  "biscuits",
  "blended-fat-and-oils",
  "bovine-carcase",
  "bread",
  "bread-alternative",
  "breakfast-cereals-plain",
  "brined-cheese-feta-type-and-similar",
  "broccoli-and-similar",
  "broccoli-sprouts",
  "bromine",
  "broth",
  "brown-algae",
  "bud-spices",
  "butter",
  "buttermilk",
  "cakes",
  "calcium",
  "candied-or-sugar-preserved-vegetables",
  "candies-soft-and-hard",
  "canned-jarred-vegetables",
  "canned-meat",
  "canned-or-jarred-legumes",
  "canned-starchy-root-products",
  "cardoons-and-similar",
  "carnitine",
  "carotenoids",
  "carrots-and-similar",
  "cauliflowers-and-similar",
  "celeriacs-and-similar",
  "celeries-and-similar",
  "cereal-and-cereal-like-flours",
  "cereal-bars",
  "cereal-bran",
  "cereal-germ",
  "cereal-grains-and-cereal-like-grains",
  "cheese",
  "cheese-powder",
  "cheese-rind",
  "chicken",
  "chicken-carcase",
  "chickpea-sprouts",
  "chili",
  "chinese-chives-sprouts",
  "chocolate-and-chocolate-products",
  "chocolate-sauce",
  "choux-pastry",
  "chromium",
  "ciccioli-and-similar",
  "citrus",
  "citrus-fruits",
  "clams-cockles-arkshells",
  "cocoa-beverages",
  "cocoa-ingredients",
  "coconut",
  "coffee-beverages",
  "coffee-cocoa-tea-and-infusions",
  "coffee-imitate-beverages",
  "coffee-imitate-ingredients",
  "coffee-ingredients",
  "collagen",
  "common-bean-sprouts",
  "cooked-cured-or-seasoned-meat",
  "copper",
  "courgette-edible-flowers",
  "crabs-sea-spiders",
  "crackers-and-breadsticks",
  "cream-and-cream-products",
  "creatine-creatinine",
  "cresses",
  "crisp-bread",
  "cucurbits-fruiting-vegetables",
  "cured-pork-fat",
  "cyclamate",
  "daikon-sprouts",
  "dairy",
  "dairy-desserts-spoonable",
  "dairy-fats",
  "dairy-ice-creams-and-similar",
  "dairy-snacks",
  "deer-carcase",
  "dextrin",
  "diadromous-fish",
  "dough",
  "dried-fruit",
  "dried-herbs",
  "dried-starchy-roots-and-tuber-products",
  "dried-vegetables",
  "duck-carcase",
  "edible-casings",
  "egg",
  "egg-powder",
  "eggs-and-egg-products",
  "emulsifier",
  "enzymes-for-food-manufacture",
  "enzymes-for-fortification",
  "essences-and-extracts",
  "extracts",
  "extruded-pressed-or-puffed-bread",
  "fat",
  "fenugreek-sprouts",
  "fermented",
  "fermented-milk-products",
  "fermented-or-pickled-vegetables",
  "fish",
  "fish-liver",
  "fish-roe",
  "fish-seafood-amphibians-reptiles-and-invertebrates",
  "flavour-enhancer",
  "flavourings",
  "florence-fennels-and-similar",
  "flowers-or-parts-of-flower-used-as-spices-or-similar",
  "flowers-used-for-herbal-infusions",
  "fluorine",
  "fresh-raw-sausages",
  "fresh-uncured-cheese",
  "freshwater-crustaceans",
  "freshwater-fish",
  "freshwater-molluscs",
  "fruit",
  "fruit-and-fruit-products",
  "fruit-sauce",
  "fruit-spices",
  "fruit-vegetable-spreads-and-similar",
  "fudge-sauce",
  "fumigation",
  "fungi",
  "game",
  "garlic-and-similar",
  "gelatine",
  "generic-poultry-msm",
  "ginger-shoots",
  "globe-artichokes-and-similar",
  "gluten",
  "goat-carcase",
  "goose-carcase",
  "grain",
  "grains-and-grain-based-products",
  "gravy-ingredients",
  "green-algae",
  "groats",
  "hardened-egg-products",
  "head-brassica",
  "herb",
  "herbal-and-other-non-tea-infusions",
  "herbal-infusion-extracts-rpc-derivatives",
  "herbal-infusion-materials-from-leaves-and-herbs",
  "herbal-infusion-materials-generic",
  "home-preparation-aids",
  "honey",
  "horse-carcase",
  "horseradishes-and-similar",
  "hot-drinks-and-infusions-composite-ingredients",
  "hyaluronic-acid",
  "iodine",
  "iron",
  "jerusalem-artichokes-and-similar",
  "king-crabs-squat-lobsters",
  "kohlrabies-and-similar",
  "krill-planktonic-crustaceans",
  "leafy-brassica",
  "leafy-green",
  "leavened-bread-and-similar",
  "leeks-and-similar",
  "legume",
  "legumes-fresh-seeds-beans-peas-etc",
  "legumes-nuts-oilseeds-and-spices",
  "lentil-sprouts",
  "lentils-and-similar",
  "lettuces-and-salad-plants",
  "liquid",
  "liquid-egg-products",
  "live-microorganisms-for-food-production",
  "liver-based-spreadable-textured-specialities",
  "lobsters-spiny-rock-lobster",
  "luncheon-spiced-ham-type-tinned-meat",
  "magnesium",
  "maize-starch",
  "major-isolated-ingredients-additives-flavours-baking-and-processing-aids",
  "maltodextrin",
  "mammals-edible-offal-non-muscle-other-than-liver-and-kidney",
  "mammals-fat-tissue",
  "mammals-kidney",
  "mammals-liver",
  "mammals-meat",
  "mammals-msm",
  "mammals-or-birds-dried-meat",
  "mammals-other-slaughtering-products",
  "manganese",
  "margarines-and-similar",
  "marine-fish",
  "materials-for-infusions-or-hot-drinks-of-miscellaneous-origin",
  "meat",
  "meat-and-meat-products",
  "meat-based-spreadable-textured-specialities",
  "micro-phyte",
  "milk",
  "milk-and-dairy-concentrate",
  "milk-and-dairy-powders",
  "milk-and-dairy-products",
  "milk-protein",
  "millet-sprouts",
  "miscellaneous-fruits-generic",
  "miscellaneous-fruits-with-edible-peel",
  "miscellaneous-fruits-with-inedible-peel-large",
  "miscellaneous-fruits-with-inedible-peel-small",
  "miscellaneous-marine-crustaceans",
  "miscellaneous-marine-molluscs",
  "mixed-fresh-fat-tissue",
  "modified-starch",
  "molybdenum",
  "mosses-and-lichens",
  "muesli-and-similar-mixed-breakfast-cereals",
  "mung-bean-sprouts",
  "mussels",
  "mustard-sprouts",
  "natural-food-colour",
  "neo-hesperidine",
  "neotame",
  "noodle",
  "nut",
  "oat-starch",
  "octopus",
  "offal",
  "oil",
  "oil-fruits",
  "oilseeds",
  "omega-3-fatty-acids",
  "omega-6-fatty-acids",
  "onions-and-similar",
  "other-algae",
  "other-bulb-vegetables",
  "other-edible-apiculture-products",
  "other-edible-flowers",
  "other-fish-offal",
  "other-flowering-brassica-p",
  "other-fruiting-vegetables",
  "other-ingredients",
  "other-leafy-vegetables",
  "other-procaryotes-organisms",
  "other-processed-fruit-products-excluding-beverages",
  "other-regulated-additives",
  "other-stem-vegetables",
  "other-sweetening-ingredients",
  "oysters",
  "palm-hearts-and-similar",
  "parsley-roots-and-similar",
  "parsnips-and-similar",
  "pasta-and-similar-products",
  "paste",
  "pastry-based-on-laminated-dough",
  "peas-shoots-and-sprouts",
  "peas-with-pods-and-similar",
  "phosphorus",
  "phytosterols",
  "pickle",
  "pig-carcase",
  "pollen-residues-of-vegetal-pollens",
  "polydextrose",
  "polyphenols",
  "pome-fruits",
  "pork",
  "potassium",
  "potato-starch",
  "potatoes-and-similar",
  "poultry",
  "poultry-edible-offal-non-muscle-other-than-liver-and-kidney",
  "poultry-kidney",
  "poultry-liver",
  "poultry-other-slaughtering-products",
  "preservative",
  "preserved-or-partly-preserved-sausages",
  "primary-derivatives-from-nuts-and-similar-seeds",
  "processed-and-mixed-breakfast-cereals",
  "processed-cheese-and-spreads",
  "processed-or-preserved-fish-including-processed-offal",
  "processed-or-preserved-seafood",
  "processed-tomato-products",
  "processing-aids",
  "produce",
  "pulses-dried-legume-seeds",
  "rabbit-carcase",
  "radish-sprouts",
  "radishes-and-similar",
  "raising-agents",
  "ratites-carcase",
  "raw-cured-or-seasoned-meat",
  "raw-doughs-and-pre-mixes",
  "red-algae",
  "red-meat",
  "relishes",
  "rhubarbs-and-similar",
  "rice",
  "rice-sprouts",
  "rice-starch",
  "ripened-cheese",
  "roman-rocket-sprouts",
  "root-and-rhizome-spices",
  "root-vegetable",
  "roots-used-as-sugar-source",
  "roots-used-for-herbal-infusions",
  "royal-jelly",
  "rusk",
  "rye-starch",
  "saccharine",
  "salad-dressing",
  "salsifies-and-similar",
  "salt",
  "salted-vegetables",
  "sauce",
  "savoury",
  "savoury-sauce-dry-preparation",
  "savoury-sauces",
  "scallops-pectens",
  "sea-cucumbers",
  "sea-squirts",
  "sea-urchins",
  "seafood",
  "seasoning-sauces-and-condiments",
  "seasonings",
  "seed",
  "seed-spices",
  "selenium",
  "semolina",
  "shallots-and-similar",
  "sheep-carcase",
  "shellfish",
  "shortcrust-pies-tarts",
  "shrimp",
  "shrimps-and-prawns",
  "solanacea",
  "sour-cream-products",
  "soya-proteins",
  "soyabeans-sprouts",
  "spice",
  "spinach-type-leaves",
  "spring-onions-and-similar",
  "squids-cuttlefishes-octopuses",
  "stalks-canes-trunk-sap-or-similar-for-sugar",
  "starchy-roots-or-tubers-and-products-thereof-sugar-plants",
  "steviol-glucoside",
  "stock",
  "stock-cubes-or-granulate-bouillon-base",
  "stone-fruits",
  "sucralose",
  "sugar",
  "sugar-and-similar-confectionery-and-water-based-sweet-desserts",
  "sugars-mono-and-di-saccharides",
  "sunflower-shoots-and-sprouts",
  "swedes-and-similar",
  "sweet",
  "sweet-bars-and-other-formed-sweet-masses",
  "sweet-corn-and-similar",
  "sweetener",
  "syrups-molasses-and-other-syrups",
  "table-top-sweeteners-in-liquid-form",
  "table-top-sweeteners-in-powder-form",
  "table-top-sweeteners-in-tablets",
  "tapioca-starch",
  "taste-enhancing-rpc-extracts",
  "tea-beverages",
  "tea-leaves-derivatives-and-tea-ingredients",
  "terrestrial-invertebrates",
  "thaumatine",
  "tinned-bulk-sausages",
  "tree-nuts",
  "tropical-root-and-tuber-vegetables",
  "turkey-carcase",
  "turnips-and-similar",
  "unleavened-or-flat-bread-and-similar",
  "unspecified-hot-drink-ingredients",
  "various-pastry",
  "vegetable",
  "vegetable-fats-and-oils-edible",
  "vegetable-puree-or-paste",
  "vegetables-and-vegetable-products",
  "vinegar",
  "vitamin-a-retinol-carotenoids",
  "vitamin-b1-thiamine",
  "vitamin-b12-cyanocobalamin-hydroxocobalamin-methylcobalamin",
  "vitamin-b2-riboflavin",
  "vitamin-b3-niacin-niacinamide",
  "vitamin-b5-pantothenic-acid",
  "vitamin-b6-pyridoxine-pyridoxamine-pyridoxal",
  "vitamin-b7-biotin",
  "vitamin-b9-folic-acid-folinic-acid",
  "vitamin-c-ascorbic-acid",
  "vitamin-d-cholecalciferol",
  "vitamin-e-tocopherols-tocotrienols",
  "vitamin-k-phylloquinone-menaquinones",
  "water-based-desserts-spoonable",
  "water-based-ice-creams",
  "wheat-starch",
  "wheatgrass",
  "whey",
  "whey-protein",
  "white-meat",
  "whole-eggs",
  "wild-boar-carcase",
  "wrapper",
  "yeast-leavened-pastry",
  "zinc",
]);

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

  it("moves an optional AROMATIC out of the aromatics", () => {
    // The AROMATIC and SEASONING layers are different from the base
    // and the core: a dish whose only aromatic is an optional coriander
    // really has no aromatics it counts on, and saying so is honest.
    // So an optional aromatic moves, and the layer it leaves behind is
    // simply not rendered.
    const stack = buildAnatomyStack([
      ing("Coriander", "herb", { isOptional: true }),
      ing("Fish sauce", "fish", { isOptional: true }),
      ing("Rice noodles", "noodle"),
    ]);

    // The aromatics are gone -- the layer is not rendered at all.
    assert.equal(
      stack.layers.find((l) => l.number === "02"),
      undefined,
    );

    // And the coriander is in the finishing.
    const finishing = stack.layers.find((l) => l.number === "04");
    assert.ok(finishing, "there is no layer 04");
    assert.deepEqual(
      finishing.ingredients.map((i) => i.name),
      ["Coriander", "Fish sauce"],
    );
  });

  it("keeps a REQUIRED broth in the base layer even beside an optional one", () => {
    // An optional broth is still a broth. Moving the dish's own medium
    // into "Optional & Finishing" to fill a heading would put the
    // medium in the wrong layer -- and the medium is not a finishing.
    //
    // The guard asks whether the LAST ingredient of the layer is
    // optional. Here the base holds a required broth followed by an
    // optional cream, so the last one IS optional and the whole layer
    // keeps both -- the dish's broth does not move.
    const stack = buildAnatomyStack([
      ing("Coconut milk", "broth"),
      ing("Cream", "dairy", { isOptional: true }),
      ing("Rice noodles", "noodle"),
    ]);

    const base = stack.layers.find((l) => l.number === "01");
    assert.ok(base, "there is no layer 01");
    assert.deepEqual(
      base.ingredients.map((i) => i.name),
      ["Coconut milk", "Cream"],
    );
    // ...and the finishing does NOT hold the dish's broth.
    assert.equal(
      stack.layers.find((l) => l.number === "04"),
      undefined,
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

  // ── THE LAYER ASSIGNMENTS ───────────────────────────────────────────
  //
  // Each of these is a category a reader would expect in a particular
  // layer, and a reader who finds it somewhere else stops trusting the
  // layers. They are asserted BY NAME so a later refactor cannot move
  // one without the test saying so.

  it("puts the ALLIUMS in the aromatics, not the core", () => {
    // An onion in a moussaka is the aromatic base. The taxonomy files
    // it under vegetables because that is what it IS; a cook files it
    // under seasoning because that is what it DOES.
    for (const category of [
      "onions-and-similar",
      "garlic-and-similar",
      "shallots-and-similar",
      "spring-onions-and-similar",
      "other-bulb-vegetables",
      "leeks-and-similar",
    ]) {
      const stack = buildAnatomyStack([ing("Test", category)]);
      const layer = stack.layers[0];
      assert.equal(layer.number, "02", `${category} should be in layer 02`);
    }
  });

  it("puts the CITRUS and the PUNGENT RHIZOMES in the aromatics", () => {
    for (const category of [
      "citrus-fruits",
      "ginger-shoots",
      "horseradishes-and-similar",
    ]) {
      const stack = buildAnatomyStack([ing("Test", category)]);
      assert.equal(
        stack.layers[0].number,
        "02",
        `${category} should be in layer 02`,
      );
    }
  });

  it("puts the FLAVOURINGS, the ENHANCERS and the ESSENCES in the aromatics", () => {
    for (const category of [
      "flavourings",
      "flavour-enhancer",
      "essences-and-extracts",
      "processed-or-preserved-fish-including-processed-offal",
    ]) {
      const stack = buildAnatomyStack([ing("Test", category)]);
      assert.equal(
        stack.layers[0].number,
        "02",
        `${category} should be in layer 02`,
      );
    }
  });

  it("puts the project's own NUT and SEED in the core, with the tree nuts", () => {
    // The live parent links settle it: `nut` -> `tree-nuts` and
    // `seed` -> `oilseeds`, and both parents are already in the core.
    for (const category of ["nut", "seed", "tree-nuts", "oilseeds"]) {
      const stack = buildAnatomyStack([ing("Test", category)]);
      assert.equal(
        stack.layers[0].number,
        "03",
        `${category} should be in layer 03`,
      );
    }
  });

  it("puts EVERY cheese in the core, together", () => {
    // `cheese` has the live parent `ripened-cheese`, and the FoodOn
    // rows are all cheeses. Splitting them would put a dish's milk and
    // butter in one layer and its kefalotyri in another for no reason
    // a reader could infer from the name.
    for (const category of [
      "cheese",
      "cheese-powder",
      "cheese-rind",
      "fresh-uncured-cheese",
      "brined-cheese-feta-type-and-similar",
      "processed-cheese-and-spreads",
      "ripened-cheese",
    ]) {
      const stack = buildAnatomyStack([ing("Test", category)]);
      assert.equal(
        stack.layers[0].number,
        "03",
        `${category} should be in layer 03`,
      );
    }
  });

  it("puts the CANNED, DRIED and CANDIED vegetables in the core", () => {
    // A jar of sun-dried tomatoes is IN the dish, not a garnish on it.
    for (const category of [
      "canned-jarred-vegetables",
      "dried-vegetables",
      "candied-or-sugar-preserved-vegetables",
    ]) {
      const stack = buildAnatomyStack([ing("Test", category)]);
      assert.equal(
        stack.layers[0].number,
        "03",
        `${category} should be in layer 03`,
      );
    }
  });

  it("gives layer 04 NO categories of its own", () => {
    // "Optional & Finishing" is a place a DISH's optional ingredients
    // go. It is a runtime fact, not a category, so it has no slugs.
    assert.equal(LAYERS[3].slugs.size, 0);
  });

  it("does NOT render a CORE layer that holds only optional ingredients", () => {
    // THE FISH SAUCE CASE.
    //
    // On live the ingredient row `fish-sauce` carries the category
    // `fish` -- a raw-protein category -- so a fish sauce lands in the
    // core. The mapping cannot fix the category; the RENDERING can stop
    // pretending the category is a core.
    //
    // Without this rule, laksa showed "03 Core & Carrier -- the starch,
    // the grain, the protein" above a single OPTIONAL fish sauce: a
    // claim the dish's own data does not support.
    const stack = buildAnatomyStack([
      ing("Coconut milk", "coconut"),
      ing("Tamarind", "fruit-spices"),
      ing("Fish sauce", "fish", { isOptional: true }),
      ing("Tomato paste", "processed-tomato-products", { isOptional: true }),
    ]);

    assert.equal(
      stack.layers.find((l) => l.number === "03"),
      undefined,
      "the core must not be rendered for an all-optional core",
    );

    // And the optional ingredients are honestly in layer 04.
    // The tomato paste is the LAST ingredient of the base layer and is
    // optional, so the base keeps it (the base keeps its last
    // ingredient) and it stays in layer 01 -- where a paste belongs.
    const base = stack.layers.find((l) => l.number === "01");
    assert.ok(base, "there is no layer 01");
    assert.deepEqual(
      base.ingredients.map((i) => i.name),
      ["Coconut milk", "Tomato paste"],
    );

    // And the optional FISH SAUCE -- the one the live data mis-files
    // as a raw protein -- is in the finishing.
    const finishing = stack.layers.find((l) => l.number === "04");
    assert.ok(finishing, "there is no layer 04");
    assert.deepEqual(
      finishing.ingredients.map((i) => i.name),
      ["Fish sauce"],
    );
  });

  it("DOES render a core layer that holds a REQUIRED fish sauce", () => {
    // The same category, not optional -- and then the fish sauce IS
    // the dish's core and says so. tom-yum is this case.
    const stack = buildAnatomyStack([
      ing("Fish sauce", "fish"),
      ing("Garlic", "garlic-and-similar"),
      ing("Rice noodles", "noodle"),
    ]);

    const core = stack.layers.find((l) => l.number === "03");
    assert.ok(core, "there is no layer 03");
    assert.deepEqual(
      core.ingredients.map((i) => i.name),
      ["Fish sauce", "Rice noodles"],
    );
    // The fish sauce is REQUIRED, so it is the core and not a garnish.
    assert.equal(core.ingredients[0].isOptional, false);
  });

  it("puts ONION and GARLIC in the aromatics for a real dish", () => {
    // The regression the audit caught: moussaka-greek's onion and
    // garlic were in "Core & Carrier" beside the eggplant and the
    // minced lamb, which is not where a cook looks for them.
    const stack = buildAnatomyStack([
      ing("Eggplant", "solanacea"),
      ing("Onion", "onions-and-similar"),
      ing("Garlic", "garlic-and-similar"),
      ing("Milk", "milk"),
    ]);

    const aromatics = stack.layers.find((l) => l.number === "02");
    assert.ok(aromatics, "there is no layer 02");
    assert.deepEqual(
      aromatics.ingredients.map((i) => i.name),
      ["Onion", "Garlic"],
    );

    const core = stack.layers.find((l) => l.number === "03");
    assert.ok(core, "there is no layer 03");
    assert.deepEqual(
      core.ingredients.map((i) => i.name),
      ["Eggplant"],
    );
  });

  it("accepts the slugs as an ARRAY as well as a Set", () => {
    // The island boundary. A Set does not survive Astro's island
    // serialisation -- JSON has no Set -- so the island receives an
    // ARRAY. If only the Set form were accepted, the island's lookup
    // would answer "no" for every ingredient and every ingredient
    // would render as plain text: a page that looks right and is
    // wrong.
    //
    // So the array form must produce the SAME answer as the set form.
    const ingredients = [
      ing("Eggplant", "solanacea", { slug: "eggplant" }),
      ing("Onion", "onions-and-similar", { slug: "onion" }),
      ing("Milk", "milk", { slug: "milk" }),
    ];

    const fromSet = buildAnatomyStack(
      ingredients,
      new Set(["eggplant", "milk"]),
    );
    const fromArray = buildAnatomyStack(ingredients, ["eggplant", "milk"]);

    const flatten = (stack: ReturnType<typeof buildAnatomyStack>) =>
      [
        ...stack.layers.flatMap((l) => [...l.ingredients]),
        ...stack.ungrouped,
      ].map((i) => `${i.slug}:${i.hasPage}`);

    assert.deepEqual(flatten(fromArray), flatten(fromSet));
    // The order is the LAYERS' order -- the base, then the aromatics,
    // then the core -- and not the order the ingredients arrived in.
    assert.deepEqual(flatten(fromArray), [
      "milk:true",
      "onion:false",
      "eggplant:true",
    ]);
  });

  it("SAYS OUT LOUD which layer is missing, and why", () => {
    // The layers are numbered by their role, so a dish with no third
    // layer shows "01, 02, 04". A reader who does not know that reads
    // the gap as a mistake.
    const stack = buildAnatomyStack([
      ing("Coconut milk", "coconut"),
      ing("Tamarind", "fruit-spices"),
      ing("Fish sauce", "fish", { isOptional: true }),
    ]);

    const note = anatomyStackGapNote(stack.layers);
    assert.match(note, /Layer 03/);
    assert.match(note, /optional/);
  });

  it("says NOTHING when every layer is present", () => {
    const stack = buildAnatomyStack([
      ing("Coconut milk", "coconut"),
      ing("Tamarind", "fruit-spices"),
      ing("Rice noodles", "noodle"),
      ing("Parsley", "aromatic-herbs", { isOptional: true }),
    ]);

    assert.deepEqual(
      stack.layers.map((l) => l.number),
      ["01", "02", "03", "04"],
    );
    assert.equal(anatomyStackGapNote(stack.layers), "");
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

  it("maps EVERY category in the taxonomy, and each to exactly ONE layer", () => {
    // THE COVERAGE PROPERTY.
    //
    // The taxonomy is `ingredient_categories`: 435 rows, of which 380
    // carry a FoodOn id and 55 are the project's own. Every one of
    // them must land in exactly one layer, and NO slug may appear in
    // two.
    //
    // This test exists because the coverage was WRONG once and the
    // unit tests did not notice: the migration's pre-flight lists 54
    // project slugs, so a mapping built from that list missed
    // `vinegar` -- the 55th -- and the table says 435 rows where the
    // list says 434. Nothing failed. The gap showed up only when the
    // mapping was compared against the LIVE table.
    //
    // So the counts are asserted against the live numbers, and the
    // per-layer counts are asserted too: a slug that moved from one
    // layer to another is a change of meaning and must be deliberate.
    const taxonomy = ALL_CATEGORY_SLUGS;
    assert.equal(taxonomy.size, 435, "the taxonomy has 435 categories");

    const layerOf = new Map<string, string>();
    for (const layer of LAYERS) {
      for (const slug of layer.slugs) {
        assert.equal(
          layerOf.has(slug),
          false,
          `${slug} is in two layers: ${layerOf.get(slug)} and ${layer.number}`,
        );
        layerOf.set(slug, layer.number);
      }
    }

    // Every category is mapped.
    const unmapped = [...taxonomy].filter((slug) => !layerOf.has(slug));
    assert.deepEqual(
      unmapped,
      [],
      `${unmapped.length} categor(y/ies) are not mapped: ${unmapped.join(", ")}`,
    );

    // And nothing is mapped that is not in the taxonomy.
    const extra = [...layerOf.keys()].filter((slug) => !taxonomy.has(slug));
    assert.deepEqual(
      extra,
      [],
      `${extra.length} mapped slug(s) are not in the taxonomy: ${extra.join(", ")}`,
    );

    // The four layers, and their sizes.
    assert.deepEqual(
      LAYERS.map((l) => l.number),
      ["01", "02", "03", "04"],
    );
    assert.deepEqual(
      LAYERS.map((l) => l.slugs.size),
      [71, 50, 314, 0],
    );
    // Layer 04 has NO slugs: "Optional & Finishing" is a place a
    // DISH's optional ingredients go, which is a runtime fact, not a
    // category. It is filled by the optional-ingredient rule.
    assert.equal(LAYERS[3].slugs.size, 0);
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
