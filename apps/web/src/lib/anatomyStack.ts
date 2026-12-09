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
      "cheese",
      "cheese-powder",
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
      "dried-herbs",
      "extracts",
      "fermented",
      "fermented-milk-products",
      "fermented-or-pickled-vegetables",
      "flowers-or-parts-of-flower-used-as-spices-or-similar",
      "flowers-used-for-herbal-infusions",
      "fruit-spices",
      "fumigation",
      "herb",
      "herbal-infusion-extracts-rpc-derivatives",
      "herbal-infusion-materials-from-leaves-and-herbs",
      "herbal-infusion-materials-generic",
      "legumes-nuts-oilseeds-and-spices",
      "nut",
      "pickle",
      "relishes",
      "root-and-rhizome-spices",
      "roots-used-for-herbal-infusions",
      "salt",
      "salted-vegetables",
      "seasonings",
      "seed",
      "seed-spices",
      "spice",
      "sugar",
      "sweet",
      "sweetener",
      "taste-enhancing-rpc-extracts",
      // `vinegar` is the 55th project category. The migration's own
      // pre-flight lists 54 of them, and `vinegar` is the one it does
      // not -- which is why a parser that reads the pre-flight list
      // misses it. It IS a project row (a NULL foodon_id), and it
      // belongs here: an acid is a seasoning, and this layer's own
      // blurb says "the heat, the acid, the salt".
      "vinegar",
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
      "cheese-rind",
      "chicken",
      "chicken-carcase",
      "chickpea-sprouts",
      "chinese-chives-sprouts",
      "choux-pastry",
      "chromium",
      "ciccioli-and-similar",
      "citrus-fruits",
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
      "duck-carcase",
      "edible-casings",
      "egg",
      "eggs-and-egg-products",
      "emulsifier",
      "enzymes-for-food-manufacture",
      "enzymes-for-fortification",
      "essences-and-extracts",
      "extruded-pressed-or-puffed-bread",
      "fenugreek-sprouts",
      "fish",
      "fish-liver",
      "fish-roe",
      "fish-seafood-amphibians-reptiles-and-invertebrates",
      "flavour-enhancer",
      "flavourings",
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
      "green-algae",
      "groats",
      "head-brassica",
      "home-preparation-aids",
      "horse-carcase",
      "horseradishes-and-similar",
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
      "oat-starch",
      "octopus",
      "offal",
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
      "processed-or-preserved-fish-including-processed-offal",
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
      "selenium",
      "semolina",
      "shallots-and-similar",
      "sheep-carcase",
      "shellfish",
      "shortcrust-pies-tarts",
      "shrimp",
      "shrimps-and-prawns",
      "solanacea",
      "soya-proteins",
      "soyabeans-sprouts",
      "spinach-type-leaves",
      "spring-onions-and-similar",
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
    slugs: new Set([
      "candied-or-sugar-preserved-vegetables",
      "canned-jarred-vegetables",
      "dried-vegetables",
    ]),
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
export type IngredientPageIndex = ReadonlySet<string>;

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
  const known = knownIngredientSlugs ?? new Set<string>();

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
      // The base (0) and the core (2) keep their last ingredient.
      if ((i === 0 || i === 2) && optional.length >= buckets[i].length) {
        continue;
      }
      buckets[i] = buckets[i].filter((entry) => !entry.isOptional);
      finishing.push(...optional);
    }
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
