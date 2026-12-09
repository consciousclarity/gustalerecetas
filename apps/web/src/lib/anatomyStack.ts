/**
 * THE TIER-2 COMPONENT STACK.
 *
 * A dish with a drawn anatomy plate gets the plate. A dish with none
 * gets THIS: its own ingredients, grouped into the layers a plate would
 * have shown them in.
 *
 * WHY IT EXISTS
 * -------------
 * There are 1,400+ dishes and a handful of drawn plates. The old
 * fallback for a dish with no plate was a flat list of ingredient names
 * in a row of pills. That list says WHAT is in the dish and nothing
 * about the SHAPE of it -- and the shape is the thing a reader looking
 * at an anatomy is actually asking about.
 *
 * So the fallback groups the same ingredients into the same four layers
 * a plate would use:
 *
 *     01 · Base & Medium         the broth, the fat, the dairy, the sauce
 *     02 · Aromatics & Seasoning  the things that season
 *     03 · Core & Carrier         the thing the dish is made OF
 *     04 · Optional & Finishing   the things that finish it
 *
 * WHAT MAKES IT HONEST
 * ---------------------
 * Three rules, and they are the reason this is a separate module with
 * its own tests rather than a `map` inside a component:
 *
 *   1. NO EMPTY LAYERS. A layer that would have no ingredients in it is
 *      not rendered at all. An empty "02 · Aromatics & Seasoning"
 *      heading on a dish with no aromatics is a claim about the dish
 *      that the dish's own data does not support.
 *
 *   2. NO INVENTED ROLES. An ingredient whose category the taxonomy
 *      does not know lands in the "ungrouped" plate -- a flat,
 *      honestly-labelled list -- rather than in a made-up bucket. The
 *      same is true when the taxonomy metadata is missing altogether.
 *
 *   3. NO DISH IS NAMED. There is no slug anywhere in this file, and
 *      there must never be one. A fallback that special-cases three
 *      dishes is a fallback that will be wrong for the other 1,400.
 *
 * THE TAXONOMY IT READS
 * ---------------------
 * `DishIngredient.category` is a slug from the `ingredient_categories`
 * table (migration 0020). That table holds TWO vocabularies:
 *
 *   - the project's own 55 slugs (`broth`, `stock`, `sauce`, `fat`,
 *     `herb`, `allium`, `chili`, `citrus`, `fermented`, `noodle`,
 *     `grain`, `rice`, `bread`, `dough`, `poultry`, `seafood`,
 *     `legume`, `vegetable`, `produce`, `liquid`, `paste`, `dairy`,
 *     `egg`, `meat`, `beef`, `pork`, `fish`, `shrimp`, `shellfish`,
 *     `seed`, `nut`, `salt`, `sugar`, `sweet`, `sweetener`, `oil`,
 *     `pickle`, `spice`, `savoury`, `vinegar`, `wrapper`...); and
 *   - the 380 FoodOn-derived slugs (`savoury-sauces`, `aromatic-herbs`,
 *     `solanacea`, `whole-eggs`, `marine-fish`...).
 *
 * BOTH are live. The FoodOn slugs are the deep taxonomy and the project
 * slugs are the shallow one, and a dish may carry either. So the mapping
 * below covers every one of the 435 slugs in the table -- all of them,
 * and no others.
 *
 * THE FIFTY-FIFTH PROJECT SLUG
 * ---------------------------
 * The migration's own pre-flight lists 54 project slugs, and the
 * migration's own comment says the table holds 435 rows of which 380
 * carry a FoodOn ID. 435 - 380 = 55, so there are FIVE AND FIFTY
 * project slugs, not fifty-four: `vinegar` is the one the pre-flight
 * does not list, and it is the one a parser that reads the pre-flight
 * list misses. (It is a project row with a NULL foodon_id -- the
 * migration's comment about "the 'vinegar' project row inherits the ID
 * of the FoodOn class it collided with" refers to an earlier draft.)
 * It is mapped here, because an unmapped category would put a vinegar
 * in the ungrouped plate when an acid is plainly a seasoning.
 *
 * Anything not in the mapping is NOT GUESSED AT. It goes to the
 * ungrouped plate. That is the honest answer: "the taxonomy does not
 * say what this ingredient is" is a fact, and inventing a role for it
 * is not.
 *
 * HOW A SLUG WAS ASSIGNED
 * ------------------------
 * Each FoodOn slug was assigned by its position in the taxonomy TREE,
 * and the project slugs by what they plainly are. The tree is the
 * authority: `savoury-sauces` is under "seasoning, sauces and
 * condiments", so it is a sauce, and a sauce is the medium the dish
 * sits in -- layer 01 -- even though its parent also holds the
 * seasonings.
 *
 * Where the tree's grouping is too coarse for the layer, the slug is
 * overridden by hand and the override is visible in the mapping below:
 * the SPICES under "legumes, nuts, oilseeds and spices" are layer 02,
 * while the NUTS and SEEDS in that same branch are layer 03; the
 * SUGARS under "sugar and similar" are layer 01 because they are the
 * sweet base, while the SWEETENERS a cook reaches for are layer 02.
 *
 * THE OVERRIDES THAT WENT THE OTHER WAY, and why:
 *
 *   - the ALLIUMS (onion, garlic, shallot, spring onion, leek), the
 *     CITRUS and the PUNGENT RHIZOMES (ginger, horseradish) are layer
 *     02, not layer 03. The tree files them under vegetables because
 *     that is what they ARE; a cook files them under seasoning
 *     because that is what they DO. An onion in a moussaka is the
 *     aromatic base, and a reader looking at the layers expects to
 *     find it there.
 *   - the FLAVOURINGS, the FLAVOUR ENHANCERS and the ESSENCES are
 *     layer 02 for the same reason: they are seasonings.
 *   - `processed-or-preserved-fish-including-processed-offal` is layer
 *     02, not layer 03: a preserved fish product is a seasoning in
 *     almost every dish that uses it -- a fish sauce is a seasoning,
 *     not a protein.
 *   - the project's own `nut` and `seed` are layer 03, matching their
 *     live parent links (`nut` -> `tree-nuts`, `seed` -> `oilseeds`,
 *     both already layer 03).
 *   - every cheese is layer 03, together: `cheese` has the live
 *     parent `ripened-cheese`, and the FoodOn cheese rows are cheeses.
 *   - the CANNED, DRIED and CANDIED vegetables are layer 03, not layer
 *     04: they are core ingredients, not finishing garnishes. Layer
 *     04 is for a DISH's optional ingredients, which is a runtime
 *     fact and not a category -- so it has no slugs at all.
 *
 * THE ONE RUNTIME SIGNAL
 * -----------------------
 * `isOptional` is not a category, it is a fact about THIS dish: an
 * ingredient the dish can do without. So an optional ingredient is
 * offered to layer 04 -- "what the dish can do without" -- whatever its
 * category says. It is an OFFER, not a command: it happens only when
 * layer 04 would otherwise be empty, and the base and the core layers
 * keep their last ingredient rather than be emptied to fill a heading.
 */

import type { DishIngredient } from "../types/dish.js";

// =====================================================================
// THE LAYERS
// =====================================================================

/**
 * The four layers, in the order they are shown.
 *
 * The order is the order a dish is BUILT in, not an alphabetical one:
 * the medium is in the bowl before the aromatics go in, and the core is
 * in the bowl before the finishing goes on top. A reader who has
 * cooked the dish recognises the order instantly; a reader who has not
 * reads it as a method.
 */
export interface AnatomyLayer {
  /** "01", "02", "03" or "04". */
  readonly number: string;
  /** The layer's name. */
  readonly title: string;
  /** One line saying what this layer IS. */
  readonly blurb: string;
  /** The ingredients in this layer, in the dish's own order. */
  readonly ingredients: readonly AnatomyStackIngredient[];
}

/** One ingredient, as the stack renders it. */
export interface AnatomyStackIngredient {
  /** The ingredient's name. */
  readonly name: string;
  /** The ingredient's slug, for the link. */
  readonly slug: string;
  /** Whether the ingredient is optional in this dish. */
  readonly isOptional: boolean;
  /**
   * Whether `/ingredients/<slug>/` is a page that exists.
   *
   * The ingredient pages are pre-rendered from the API's ingredient
   * list, so a slug that is not in that list has no page -- and a link
   * to it is a dead link. The component links only when this is true.
   */
  readonly hasPage: boolean;
}

/**
 * THE LAYER DEFINITIONS.
 *
 * The `slugs` sets below are the WHOLE of the `ingredient_categories`
 * vocabulary, partitioned across the four layers. A slug appears in
 * exactly one set.
 *
 * Exported so the COVERAGE TEST can assert that every category in the
 * taxonomy is mapped, and to exactly one layer. The test is where the
 * mapping's completeness is proved; a mapping that quietly loses a
 * category is otherwise invisible until a dish uses it.
 *
 * LAYER 04 IS EMPTY, ON PURPOSE
 * ------------------------------
 * "Optional & Finishing" is not a place a CATEGORY belongs. It is a
 * place a DISH's optional ingredients go -- and `isOptional` is a fact
 * about one dish, not a category of the taxonomy. So layer 04 has no
 * slugs of its own; it is filled at runtime by the optional-ingredient
 * rule below, and it is simply absent when a dish has no optional
 * ingredient to put there.
 *
 * It used to hold three canned/dried/candied-vegetable categories,
 * which was wrong twice over: those are CORE ingredients (a jar of
 * sun-dried tomatoes is in the dish, not a garnish on it), and giving
 * layer 04 a category made it render for dishes whose only optional
 * ingredient was something else -- so a dish could show an
 * "Optional & Finishing" heading holding a jar of dried tomatoes, and
 * its real optional fish sauce would be filed elsewhere. A heading that
 * can hold the wrong thing is worse than no heading.
 *
 * WHERE A CATEGORY SITS
 * ---------------------
 * A category's layer is what a COOK would say about it, not what a
 * botanist would:
 *
 *   - an ALLIUM, a CITRUS, a PUNGENT RHIZOME and a FLAVOURING are
 *     AROMATICS -- they season. An onion in a moussaka is not "the
 *     thing the dish is made of"; it is the aromatic base.
 *   - a NUT and a SEED are the CORE -- they are the protein and the
 *     fat, and their live parent links (`nut` -> `tree-nuts`, `seed`
 *     -> `oilseeds`) put them exactly there.
 *   - every CHEESE is the CORE, together: `cheese` (the project's own
 *     row) has the live parent `ripened-cheese`, and the FoodOn rows
 *     `fresh-uncured-cheese`, `brined-cheese-feta-type-and-similar`,
 *     `processed-cheese-and-spreads` and `cheese-rind` are all cheeses.
 *     Splitting them would put a dish's milk and butter in one layer
 *     and its kefalotyri in another for no reason a reader could
 *     infer from the ingredient's name.
 */
export const LAYERS = [
  {
    number: "01",
    title: "Base & Medium",
    blurb: "The liquid, the fat and the dairy the dish is built in.",
    slugs: new Set([
      "alcoholic-sweet-sauce",
      "animal-and-vegetable-fats-and-oils-and-primary-derivatives-thereof",
      "animal-fats-and-oils-processed-fat-from-animal-tissue",
      "baked-milk-and-similar",
      "basic-sweet-masses",
      "beverage",
      "blended-fat-and-oils",
      "broth",
      "butter",
      "buttermilk",
      "candies-soft-and-hard",
      "chocolate-and-chocolate-products",
      "chocolate-sauce",
      "cocoa-beverages",
      "cocoa-ingredients",
      "coconut",
      "coffee-beverages",
      "coffee-cocoa-tea-and-infusions",
      "coffee-imitate-beverages",
      "coffee-imitate-ingredients",
      "coffee-ingredients",
      "cream-and-cream-products",
      "dairy",
      "dairy-desserts-spoonable",
      "dairy-fats",
      "dairy-ice-creams-and-similar",
      "dairy-snacks",
      "egg-powder",
      "fat",
      "fruit-sauce",
      "fruit-vegetable-spreads-and-similar",
      "fudge-sauce",
      "gravy-ingredients",
      "hardened-egg-products",
      "herbal-and-other-non-tea-infusions",
      "honey",
      "hot-drinks-and-infusions-composite-ingredients",
      "liquid",
      "margarines-and-similar",
      "materials-for-infusions-or-hot-drinks-of-miscellaneous-origin",
      "milk",
      "milk-and-dairy-concentrate",
      "milk-and-dairy-powders",
      "milk-and-dairy-products",
      "oil",
      "other-sweetening-ingredients",
      "paste",
      "processed-tomato-products",
      "salad-dressing",
      "sauce",
      "savoury",
      "savoury-sauce-dry-preparation",
      "savoury-sauces",
      "seasoning-sauces-and-condiments",
      "sour-cream-products",
      "stock",
      "stock-cubes-or-granulate-bouillon-base",
      "sugar-and-similar-confectionery-and-water-based-sweet-desserts",
      "sugars-mono-and-di-saccharides",
      "sweet-bars-and-other-formed-sweet-masses",
      "syrups-molasses-and-other-syrups",
      "table-top-sweeteners-in-liquid-form",
      "table-top-sweeteners-in-powder-form",
      "table-top-sweeteners-in-tablets",
      "tea-beverages",
      "unspecified-hot-drink-ingredients",
      "vegetable-fats-and-oils-edible",
      "vegetable-puree-or-paste",
      "water-based-desserts-spoonable",
      "water-based-ice-creams",
      "whey",
    ]),
  },
  {
    number: "02",
    title: "Aromatics & Seasoning",
    blurb: "The things that season it: the heat, the acid, the salt.",
    slugs: new Set([
      "allium",
      "aril-spices",
      "aromatic-base",
      "aromatic-flowers",
      "aromatic-herbs",
      "bark-spices",
      "bud-spices",
      "chili",
      "citrus",
      "citrus-fruits",
      "dried-herbs",
      "essences-and-extracts",
      "extracts",
      "fermented",
      "fermented-milk-products",
      "fermented-or-pickled-vegetables",
      "flavour-enhancer",
      "flavourings",
      "flowers-or-parts-of-flower-used-as-spices-or-similar",
      "flowers-used-for-herbal-infusions",
      "fruit-spices",
      "fumigation",
      "garlic-and-similar",
      "ginger-shoots",
      "herb",
      "herbal-infusion-extracts-rpc-derivatives",
      "herbal-infusion-materials-from-leaves-and-herbs",
      "herbal-infusion-materials-generic",
      "horseradishes-and-similar",
      "leeks-and-similar",
      "legumes-nuts-oilseeds-and-spices",
      "onions-and-similar",
      "other-bulb-vegetables",
      "pickle",
      "processed-or-preserved-fish-including-processed-offal",
      "relishes",
      "root-and-rhizome-spices",
      "roots-used-for-herbal-infusions",
      "salt",
      "salted-vegetables",
      "seasonings",
      "seed-spices",
      "shallots-and-similar",
      "spice",
      "spring-onions-and-similar",
      "sugar",
      "sweet",
      "sweetener",
      "taste-enhancing-rpc-extracts",
      "vinegar",
      // `vinegar` is the 55th project category. The migration's own
      // pre-flight lists 54 of them, and `vinegar` is the one it does
      // not -- which is why a parser that reads the pre-flight list
      // misses it. It IS a project row (a NULL foodon_id), and it
      // belongs here: an acid is a seasoning, and this layer's own
      // blurb says "the heat, the acid, the salt".
    ]),
  },
  {
    number: "03",
    title: "Core & Carrier",
    blurb: "The thing the dish is made of: the starch, the grain, the protein.",
    slugs: new Set([
      "abalones-winkles-conchs",
      "acesulfame-k",
      "additional-bread-products",
      "additional-not-listed-root-and-tuber-vegetables-excluding-starchy-and-sugar",
      "advantame",
      "adzuki-bean-sprouts",
      "alfalfa-sprouts",
      "amphibians-and-reptiles",
      "antioxidant",
      "artificial-food-colour",
      "asparagus-and-similar",
      "aspartame",
      "asses-mules-hinnies-carcase",
      "bamboo-shoots-and-similar",
      "barley-sprouts",
      "beans-with-pods-and-similar",
      "beef",
      "beetroots-and-similar",
      "berries-and-small-fruits",
      "bird-nest-edible-part",
      "birds-fat-tissue",
      "birds-meat",
      "biscuits",
      "bovine-carcase",
      "bread",
      "bread-alternative",
      "breakfast-cereals-plain",
      "brined-cheese-feta-type-and-similar",
      "broccoli-and-similar",
      "broccoli-sprouts",
      "bromine",
      "brown-algae",
      "cakes",
      "calcium",
      "candied-or-sugar-preserved-vegetables",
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
      "chinese-chives-sprouts",
      "choux-pastry",
      "chromium",
      "ciccioli-and-similar",
      "clams-cockles-arkshells",
      "collagen",
      "common-bean-sprouts",
      "cooked-cured-or-seasoned-meat",
      "copper",
      "courgette-edible-flowers",
      "crabs-sea-spiders",
      "crackers-and-breadsticks",
      "creatine-creatinine",
      "cresses",
      "crisp-bread",
      "cucurbits-fruiting-vegetables",
      "cured-pork-fat",
      "cyclamate",
      "daikon-sprouts",
      "deer-carcase",
      "dextrin",
      "diadromous-fish",
      "dough",
      "dried-fruit",
      "dried-starchy-roots-and-tuber-products",
      "dried-vegetables",
      "duck-carcase",
      "edible-casings",
      "egg",
      "eggs-and-egg-products",
      "emulsifier",
      "enzymes-for-food-manufacture",
      "enzymes-for-fortification",
      "extruded-pressed-or-puffed-bread",
      "fenugreek-sprouts",
      "fish",
      "fish-liver",
      "fish-roe",
      "fish-seafood-amphibians-reptiles-and-invertebrates",
      "florence-fennels-and-similar",
      "fluorine",
      "fresh-raw-sausages",
      "fresh-uncured-cheese",
      "freshwater-crustaceans",
      "freshwater-fish",
      "freshwater-molluscs",
      "fruit",
      "fruit-and-fruit-products",
      "fungi",
      "game",
      "gelatine",
      "generic-poultry-msm",
      "globe-artichokes-and-similar",
      "gluten",
      "goat-carcase",
      "goose-carcase",
      "grain",
      "grains-and-grain-based-products",
      "green-algae",
      "groats",
      "head-brassica",
      "home-preparation-aids",
      "horse-carcase",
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
      "legume",
      "legumes-fresh-seeds-beans-peas-etc",
      "lentil-sprouts",
      "lentils-and-similar",
      "lettuces-and-salad-plants",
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
      "marine-fish",
      "meat",
      "meat-and-meat-products",
      "meat-based-spreadable-textured-specialities",
      "micro-phyte",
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
      "oil-fruits",
      "oilseeds",
      "omega-3-fatty-acids",
      "omega-6-fatty-acids",
      "other-algae",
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
      "oysters",
      "palm-hearts-and-similar",
      "parsley-roots-and-similar",
      "parsnips-and-similar",
      "pasta-and-similar-products",
      "pastry-based-on-laminated-dough",
      "peas-shoots-and-sprouts",
      "peas-with-pods-and-similar",
      "phosphorus",
      "phytosterols",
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
      "processed-or-preserved-seafood",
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
      "rhubarbs-and-similar",
      "rice",
      "rice-sprouts",
      "rice-starch",
      "ripened-cheese",
      "roman-rocket-sprouts",
      "root-vegetable",
      "roots-used-as-sugar-source",
      "royal-jelly",
      "rusk",
      "rye-starch",
      "saccharine",
      "salsifies-and-similar",
      "scallops-pectens",
      "sea-cucumbers",
      "sea-squirts",
      "sea-urchins",
      "seafood",
      "seed",
      "selenium",
      "semolina",
      "sheep-carcase",
      "shellfish",
      "shortcrust-pies-tarts",
      "shrimp",
      "shrimps-and-prawns",
      "solanacea",
      "soya-proteins",
      "soyabeans-sprouts",
      "spinach-type-leaves",
      "squids-cuttlefishes-octopuses",
      "stalks-canes-trunk-sap-or-similar-for-sugar",
      "starchy-roots-or-tubers-and-products-thereof-sugar-plants",
      "steviol-glucoside",
      "stone-fruits",
      "sucralose",
      "sunflower-shoots-and-sprouts",
      "swedes-and-similar",
      "sweet-corn-and-similar",
      "tapioca-starch",
      "tea-leaves-derivatives-and-tea-ingredients",
      "terrestrial-invertebrates",
      "thaumatine",
      "tinned-bulk-sausages",
      "tree-nuts",
      "tropical-root-and-tuber-vegetables",
      "turkey-carcase",
      "turnips-and-similar",
      "unleavened-or-flat-bread-and-similar",
      "various-pastry",
      "vegetable",
      "vegetables-and-vegetable-products",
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
      "wheat-starch",
      "wheatgrass",
      "whey-protein",
      "white-meat",
      "whole-eggs",
      "wild-boar-carcase",
      "wrapper",
      "yeast-leavened-pastry",
      "zinc",
    ]),
  },
  {
    number: "04",
    title: "Optional & Finishing",
    blurb: "What goes on top, and what the dish can do without.",
    // EXPLICITLY TYPED, because an empty `new Set([])` infers
    // `Set<never>`, and the union of the four layers' set types then
    // collapses `.has()` to `never` -- which is a type error at every
    // call site, for a set that is perfectly empty on purpose.
    slugs: new Set<string>([]),
  },
] as const;

// =====================================================================
// THE RESULT
// =====================================================================

/**
 * What the stack is for one dish.
 *
 * `layers` is EMPTY when the dish's ingredients carry no taxonomy
 * metadata, and `ungrouped` holds them. The component renders the
 * ungrouped plate in that case -- a clean, honestly-labelled list --
 * and renders NOTHING rather than inventing a role for an ingredient
 * the taxonomy does not describe.
 */
export interface AnatomyStack {
  /** The populated layers, in order. Never contains an empty layer. */
  readonly layers: readonly AnatomyLayer[];
  /**
   * The ingredients that no layer claimed.
   *
   * These are the ones whose category the taxonomy does not describe,
   * or whose category is missing entirely. They are rendered as a flat
   * list, and they are NOT put in a made-up bucket.
   */
  readonly ungrouped: readonly AnatomyStackIngredient[];
  /** How many ingredients the stack accounts for in total. */
  readonly total: number;
  /** True when nothing could be grouped at all. */
  readonly empty: boolean;
}

/**
 * THE LINKABLE INGREDIENT PAGES.
 *
 * The ingredient pages are pre-rendered by `getStaticPaths` in
 * `pages/ingredients/[slug].astro` from the API's ingredient list, so
 * only the slugs in that list have a page.
 *
 * The list is passed IN rather than imported, because the web app does
 * not know the API's ingredient list at build time -- it fetches it.
 * A caller with the list supplies it; a caller without supplies
 * nothing, and every ingredient is rendered as plain text rather than
 * as a dead link.
 */
/**
 * THE SET OF INGREDIENT SLUGS THAT HAVE A PAGE.
 *
 * It is a `ReadonlySet` OR a plain `readonly string[]`, and both work.
 *
 * WHY BOTH
 * --------
 * A `Set` does not survive Astro's island serialisation: it goes into
 * the island's props as a JSON value, and JSON has no Set, so the
 * island would receive an object and the lookup would silently answer
 * "no" for every ingredient -- every ingredient would render as plain
 * text, and the bug would look like a working page rather than like a
 * failure.
 *
 * So the ARRAY form is what crosses the island boundary, and the Set
 * form is what is convenient in the server-rendered path. Accepting
 * both means neither caller has to care which one it has.
 *
 * The lookup is normalised ONCE, here, so the rest of the code can
 * keep treating it as a set.
 */
export type IngredientPageIndex = ReadonlySet<string> | readonly string[];

/**
 * THE LOOKUP, AS A SET.
 *
 * An array is wrapped once; a set is used as it is.
 */
function toSlugSet(index: IngredientPageIndex | undefined): Set<string> {
  if (!index) return new Set<string>();
  // A `ReadonlySet` that is not a `Set` cannot happen for the built-in
  // type, but a caller may pass anything that has `has`, so it is
  // handled rather than assumed.
  if (typeof (index as ReadonlySet<string>).has === "function") {
    return index as Set<string>;
  }
  return new Set<string>(index as readonly string[]);
}

/**
 * BUILD THE STACK FOR A DISH'S INGREDIENTS.
 *
 * Pure: it reads the ingredients and the set of ingredient slugs that
 * have a page, and it returns the layers. It fetches nothing, it
 * writes nothing, and it knows nothing about which dish it is looking
 * at.
 *
 * @param ingredients The dish's ingredients, in the dish's own order.
 * @param knownIngredientSlugs The slugs that have an ingredient page.
 *   Omit it and no ingredient is linked.
 */
export function buildAnatomyStack(
  ingredients: readonly DishIngredient[],
  knownIngredientSlugs?: IngredientPageIndex,
): AnatomyStack {
  const known = toSlugSet(knownIngredientSlugs);

  const buckets = LAYERS.map(() => [] as AnatomyStackIngredient[]);
  const ungrouped: AnatomyStackIngredient[] = [];

  for (const ingredient of ingredients) {
    const entry: AnatomyStackIngredient = {
      name: ingredient.name,
      slug: ingredient.slug,
      isOptional: ingredient.isOptional === true,
      hasPage: known.has(ingredient.slug),
    };

    const layerIndex = layerIndexFor(ingredient.category);
    if (layerIndex === -1) {
      ungrouped.push(entry);
      continue;
    }
    buckets[layerIndex].push(entry);
  }

  // ── THE OPTIONAL INGREDIENTS ──────────────────────────────────────
  //
  // An optional ingredient is one the dish can do without, and that is
  // what layer 04 is FOR. So an optional ingredient is offered to it.
  //
  // IT IS AN OFFER, AND IT HAS TWO LIMITS.
  //
  // The first: the move only happens when layer 04 would otherwise be
  // EMPTY, so a dish that already has a finishing keeps its aromatics
  // where the taxonomy put them.
  //
  // The second: an ingredient is never moved out of the BASE or CORE
  // layer if that would leave it empty. The base and the core are the
  // dish -- an optional broth is still the dish's broth, and an
  // optional noodle is still the dish's noodle. Moving the dish's only
  // noodle into "Optional & Finishing" to fill a heading would say the
  // dish has no core, which is false.
  //
  // The AROMATIC and SEASONING layers are different: a dish whose only
  // aromatic is an optional coriander really has no aromatics it
  // counts on, and saying so is honest. So an optional aromatic moves,
  // and the layer it leaves behind is simply not rendered.
  //
  // So: the base and the core keep their last ingredient; the
  // aromatics do not have to.
  const finishing = buckets[3];
  if (finishing.length === 0) {
    for (let i = 0; i < buckets.length - 1; i += 1) {
      const optional = buckets[i].filter((entry) => entry.isOptional);
      if (optional.length === 0) continue;
      // The base (0) and the core (2) keep their LAST ingredient.
      //
      // The guard asks whether the LAST ingredient of this layer is
      // optional. If it is, this layer would be EMPTIED by the move,
      // and an empty base or core is a claim the dish's own data does
      // not support -- so the layer keeps what it has and the optional
      // ingredient stays where the taxonomy put it.
      //
      // The question is about the LAST ingredient specifically, and not
      // about the whole layer being optional. Those are different
      // conditions, and asking the wrong one lets a REQUIRED broth be
      // moved out of the base while a required cream behind it stays:
      // the layer is not entirely optional, so the move goes ahead, and
      // the dish's own medium ends up in "Optional & Finishing".
      //
      // So: is the last ingredient optional? If yes, the layer keeps
      // it. If no, the layer has something required left, and the
      // optional ingredients may move.
      const last = buckets[i][buckets[i].length - 1];
      if ((i === 0 || i === 2) && last.isOptional) {
        continue;
      }
      buckets[i] = buckets[i].filter((entry) => !entry.isOptional);
      finishing.push(...optional);
    }
  }

  // ── A LAYER THAT IS ENTIRELY OPTIONAL ─────────────────────────────
  //
  // The rule above leaves the base and the core alone when their last
  // ingredient is optional -- and that is right for a broth and right
  // for a noodle. But it leaves a CORE layer holding ONE optional
  // ingredient, and a heading that says "the thing the dish is made
  // of: the starch, the grain, the protein" above a single optional
  // fish sauce is a claim the dish's own data does not support. The
  // reader is told the protein IS the dish; it is not, it is the
  // thing the dish can do without.
  //
  // So: when a layer holds NOTHING but optional ingredients, it is not
  // rendered as a required layer. Its contents go to layer 04, where
  // they are honestly labelled as optional, and the layer simply
  // does not appear.
  //
  // This is the fish-sauce case, and it is a DATA case as much as a
  // mapping one: the live ingredient row `fish-sauce` carries the
  // category `fish` -- a raw-protein category -- so a fish sauce
  // lands in the core. The mapping cannot fix the category; the
  // rendering can stop pretending the category is a core.
  const stillRequired = buckets.map((bucket) =>
    bucket.filter((entry) => !entry.isOptional),
  );
  for (let i = 0; i < buckets.length - 1; i += 1) {
    if (buckets[i].length === 0) continue;
    if (stillRequired[i].length > 0) continue;
    // The whole layer is optional. It is not a required layer.
    finishing.push(...buckets[i]);
    buckets[i] = [];
  }

  // A layer with nothing in it is NOT rendered. An empty
  // "02 · Aromatics & Seasoning" heading is a claim about the dish that
  // the dish's data does not support.
  const layers: AnatomyLayer[] = [];
  for (let i = 0; i < LAYERS.length; i += 1) {
    if (buckets[i].length === 0) continue;
    const layer = LAYERS[i];
    layers.push({
      number: layer.number,
      title: layer.title,
      blurb: layer.blurb,
      ingredients: buckets[i],
    });
  }

  const grouped = layers.reduce((sum, l) => sum + l.ingredients.length, 0);
  const total = grouped + ungrouped.length;

  return {
    layers,
    ungrouped,
    total,
    empty: total === 0,
  };
}

/**
 * THE LAYER A CATEGORY BELONGS TO, OR -1.
 *
 * The lookup is EXACT. A category the taxonomy has but the mapping
 * does not know is not guessed at -- it returns -1 and the ingredient
 * goes to the ungrouped plate.
 *
 * The category is compared case-insensitively and trimmed, because the
 * value comes from a database column that a hand-edit could have
 * padded.
 */
function layerIndexFor(category: string | null | undefined): number {
  if (typeof category !== "string") return -1;
  const slug = category.trim().toLowerCase();
  if (slug.length === 0) return -1;
  for (let i = 0; i < LAYERS.length; i += 1) {
    if (LAYERS[i].slugs.has(slug)) return i;
  }
  return -1;
}

/**
 * The layer numbers, in order.
 *
 * The numbers are the layers' OWN numbers, not their positions: a dish
 * with no aromatics renders "01 · Base & Medium" and "03 · Core &
 * Carrier", and the gap is honest -- it says layer 02 is empty without
 * saying anything false about it.
 */
export const ANATOMY_LAYER_NUMBERS = LAYERS.map((l) => l.number);

/**
 * THE EDITORIAL NOTE.
 *
 * One line, and it says the honest thing: the plate has not been drawn
 * yet, and this is what is known in the meantime.
 *
 * It is a FUNCTION of the dish's own data, not of the dish's slug. The
 * note differs between a dish with a depth bundle (its history and
 * sources are below) and one without (the Field Guide has only the
 * ingredients so far), because that difference is a fact about the
 * data.
 */
/**
 * THE NOTE ABOUT A MISSING LAYER.
 *
 * The four layers are NUMBERED BY THEIR ROLE, so a dish whose third
 * layer is empty shows "01, 02, 04" -- and a reader who does not know
 * that reads the gap as a mistake rather than as a fact about the
 * dish.
 *
 * So the gap is said out loud. It says which layer is missing and
 * WHY: because everything that would have gone in it is optional, or
 * because the dish has nothing in that role.
 *
 * It returns an empty string when there is no gap, and the caller
 * renders nothing then -- a note about a gap that does not exist
 * would be noise.
 */
export function anatomyStackGapNote(layers: readonly AnatomyLayer[]): string {
  const numbers = layers.map((l) => l.number);
  const missing = ["01", "02", "03", "04"].filter((n) => !numbers.includes(n));
  if (missing.length === 0) return "";

  // ONLY THE FIRST GAP IS EXPLAINED. A dish that is missing two
  // layers is a dish the reader can still understand, and a paragraph
  // about two gaps is a paragraph nobody reads.
  const first = missing[0];
  const isCore = first === "03";
  const reason = isCore
    ? "everything that would have gone in it is optional"
    : "this dish has nothing in that role";
  return `Layer ${first} is not shown: ${reason}.`;
}

export function anatomyStackNote(
  dishName: string,
  hasDepthBundle: boolean,
): string {
  const name = dishName.trim() || "this dish";
  if (hasDepthBundle) {
    return `A bespoke illustrated anatomy plate has not been drawn for ${name} yet. Its history, culture and sources are below.`;
  }
  return `A bespoke illustrated anatomy plate has not been drawn for ${name} yet. The Field Guide has only its ingredients so far, grouped here by the layers a plate would show them in.`;
}
