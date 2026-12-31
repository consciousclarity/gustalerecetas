import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { geoEntities } from "./geography.js";
import { sources } from "./sources.js";

// =====================================================================
// INGREDIENTS
// =====================================================================

// The ingredient-category vocabulary.
//
// THIS IS THE 435-ROW `ingredient_categories` TABLE -- option A, the
// owner's decision (Gate 0 of docs/RECIPES-INGREDIENT-BACKFILL-PLAN.md).
// The 12-value union that used to live here (grain, vegetable, fruit,
// meat, fish, dairy, spice, herb, oil, sweetener, beverage, other) was a
// leftover of the pre-FoodOn era and is GONE.
//
// The list below is the table's `slug` column, in slug order. It is
// generated from the table itself, not hand-maintained, and the
// `ingredients.category` foreign key (migration 0054) is what keeps the
// two in step: a category that is not in this list cannot be stored.
//
// `other` DOES NOT EXIST. The owner was explicit: "No 'other' bucket: an
// ingredient without a fitting category goes to my review queue." The
// FoodOn class `other-ingredients` is a different thing -- it is a class
// of food material, not a catch-all for a curator who could not decide.
//
// The 435 rows are the union of two sources:
//   * 380 rows with a FoodOn identifier (FOODON:nnnnnnnn), and
//   * 55 project rows with no FoodOn identifier (e.g. `beef`, `bread`,
//     `cheese`, `salt`, `spice`), which are the project's own slugs.
//
// The 41 rows that have a parent form a two-level tree: a FoodOn class
// (e.g. `whole-eggs`) with the project's own slugs beneath it (e.g.
// `egg`). The parent's slug is the category to store when the specific
// class is not itself a row.
export const ingredientCategory = [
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
  "lentils-and-similar",
  "lentil-sprouts",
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
  "potatoes-and-similar",
  "potato-starch",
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
  "radishes-and-similar",
  "radish-sprouts",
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
  "roots-used-as-sugar-source",
  "roots-used-for-herbal-infusions",
  "root-vegetable",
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
  "seafood",
  "seasonings",
  "seasoning-sauces-and-condiments",
  "sea-squirts",
  "sea-urchins",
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
  "soyabeans-sprouts",
  "soya-proteins",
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
  "vitamin-b12-cyanocobalamin-hydroxocobalamin-methylcobalamin",
  "vitamin-b1-thiamine",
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
  "wheatgrass",
  "wheat-starch",
  "whey",
  "whey-protein",
  "white-meat",
  "whole-eggs",
  "wild-boar-carcase",
  "wrapper",
  "yeast-leavened-pastry",
  "zinc",
] as const;
export type IngredientCategory = (typeof ingredientCategory)[number];

// The vocabulary TABLE. It has existed in the database since migration
// 0020 (the GUS-242 seed) and `gus-014-118-dimensions.sql` (the 55
// project rows), but it was never represented in the Drizzle schema -- so
// the TypeScript union and the database disagreed, and nothing in the
// application could tell.
//
// It is declared here so that:
//   * `ingredients.category` can carry a real foreign key to it (0054),
//   * the API can join to it for the category NAME rather than shipping a
//     slug with no label, and
//   * the vocabulary is visible in ONE place instead of three.
//
// `slug` is the identity the application uses, and it is UNIQUE in the
// database (`ingredient_categories_slug_key`), which is what lets the
// foreign key point at it.
export const ingredientCategories = pgTable(
  "ingredient_categories",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    // The self-referencing parent. 41 of the 435 rows have one.
    parentId: uuid("parent_id").references((): any => ingredientCategories.id),
    description: text("description"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // The FoodOn identifier. 380 rows carry one; the 55 project rows do
    // not. UNIQUE where not null, in the database.
    foodonId: text("foodon_id"),
    wikidataId: text("wikidata_id"),
  },
  (t) => ({
    // Both indexes are PARTIAL in the database, and they are partial
    // here too -- a plain unique index on `foodon_id` would be a
    // DIFFERENT index, because 55 rows have NULL there and PostgreSQL
    // treats NULLs as distinct in a unique index. The partial form is
    // what "unique where not null" means.
    foodonIdx: uniqueIndex("ingredient_categories_foodon_id_key")
      .on(t.foodonId)
      .where(sql`${t.foodonId} is not null`),
    wikidataIdx: index("ingredient_categories_wikidata_id_idx")
      .on(t.wikidataId)
      .where(sql`${t.wikidataId} is not null`),
  }),
);

export const ingredientKind = [
  "biological_taxon",
  "prepared_component",
  "mineral_or_additive",
] as const;
export type IngredientKind = (typeof ingredientKind)[number];

export const ingredientAllergen = [
  "gluten",
  "crustaceans",
  "eggs",
  "fish",
  "peanuts",
  "soybeans",
  "milk",
  "tree_nuts",
  "celery",
  "mustard",
  "sesame",
  "sulphites",
  "lupin",
  "molluscs",
] as const;
export type IngredientAllergen = (typeof ingredientAllergen)[number];

export const ingredientFunctionalRole = [
  "emulsifier",
  "thickener",
  "acidulant",
  "leavening",
  "fermented_base",
  "aromatic",
  "fat_medium",
  "sweetener",
  "umami_source",
  "humectant",
  "seasoning",
  "binder",
  "preservative",
] as const;
export type IngredientFunctionalRole =
  (typeof ingredientFunctionalRole)[number];

export const ingredients = pgTable("ingredients", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  canonicalName: text("canonical_name").notNull(),
  slug: text("slug").notNull().unique(),
  scientificName: text("scientific_name"),
  // Ontology kind (migration 0084): distinguishes raw biological taxa
  // from prepared/compound components (sauces, pastes, broths) and
  // minerals/additives so non-biological items never print
  // "Scientific name: No evidence".
  ingredientKind: text("ingredient_kind").$type<IngredientKind>(),
  allergens: text("allergens")
    .array()
    .$type<IngredientAllergen[]>()
    .notNull()
    .default(sql`'{}'::text[]`),
  functionalRoles: text("functional_roles")
    .array()
    .$type<IngredientFunctionalRole[]>()
    .notNull()
    .default(sql`'{}'::text[]`),
  // The category is a SLUG from `ingredient_categories` -- option A.
  //
  // The foreign key is migration 0054: it makes the vocabulary
  // enforceable rather than merely documented, and it is what
  // replaced the 12-value union this column used to carry.
  //
  // `ON UPDATE CASCADE` follows a category rename; `ON DELETE SET
  // NULL` detaches the ingredient rather than deleting it, because
  // an ingredient whose category disappeared still exists -- it
  // just has no category, and NULL means "not yet categorised".
  category: text("category")
    .$type<IngredientCategory>()
    .references(() => ingredientCategories.slug, {
      onUpdate: "cascade",
      onDelete: "set null",
    }),
  shortDescription: text("short_description"),
  longDescription: text("long_description"),
  domesticationDateEarliest: integer("domestication_date_earliest"),
  domesticationDateLatest: integer("domestication_date_latest"),
  originGeoId: uuid("origin_geo_id").references(() => geoEntities.id),
  imageId: uuid("image_id"),
  // Is this a staple? Without this, salt and water make EVERY recipe
  // Unknown (ADR-008 Decision 8). A staple counts as burden 0
  // everywhere UNLESS a country row says otherwise.
  ubiquitous: boolean("ubiquitous").notNull().default(false),
  status: text("status").notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  // `text` (not `uuid`) so that better-auth user IDs (opaque strings) can be
  // stored without an explicit cast. Seed UUIDs are valid text strings so the
  // migration is lossless.
  createdBy: text("created_by"),
  lastEditedBy: text("last_edited_by"),
});

// ───────────────────────────────────────────────────────────────────────────
// ingredient_aliases -- migration 0061
//
// A RETIRED ingredient slug that must keep resolving, mapped to the
// canonical ingredient. It is the mechanism behind the béchamel merge:
// `bechamel-sauce` and `bechamel` are the same ingredient under two
// slugs, and `bechamel-sauce` has a live public URL, so the old slug
// is retired rather than deleted.
//
// GUS-104 ("intelligent ingredient normalization") needs this table,
// and every future duplicate needs it -- so it is general, not a
// one-off for béchamel.
// ───────────────────────────────────────────────────────────────────────────
export const ingredientAliases = pgTable("ingredient_aliases", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  // The SUPERSEDED slug. It is not a row in `ingredients` -- it is a
  // pointer to the canonical row.
  aliasSlug: text("alias_slug").notNull().unique(),
  // The canonical ingredient the alias resolves to.
  ingredientId: uuid("ingredient_id")
    .notNull()
    .references(() => ingredients.id, { onDelete: "cascade" }),
  // Why the alias exists, for example: the béchamel duplicate.
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * THE RESEARCHED PAGE OF AN INGREDIENT -- migration 0085.
 *
 * One checked document per ingredient, shown as a whole. Its shape is the
 * contract in `apps/api/src/lib/ingredient-page-schema.ts`.
 */
export const ingredientPages = pgTable("ingredient_pages", {
  ingredientId: uuid("ingredient_id")
    .primaryKey()
    .references(() => ingredients.id, { onDelete: "cascade" }),
  content: jsonb("content").notNull(),
  /** The day of the second reading. */
  checkedOn: date("checked_on").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const ingredientVariants = pgTable("ingredient_variants", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  ingredientId: uuid("ingredient_id")
    .notNull()
    .references(() => ingredients.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  primaryGeoId: uuid("primary_geo_id").references(() => geoEntities.id),
  characteristics: jsonb("characteristics"),
  imageId: uuid("image_id"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const ingredientTranslations = pgTable(
  "ingredient_translations",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    ingredientId: uuid("ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "cascade" }),
    language: text("language").notNull(),
    name: text("name").notNull(),
    shortDescription: text("short_description"),
    longDescription: text("long_description"),
  },
  (t) => ({
    ingredientLanguageUnique: unique(
      "ingredient_translations_ingredient_id_language_unique",
    ).on(t.ingredientId, t.language),
  }),
);

// ───────────────────────────────────────────────────────────────────────────
// ingredient_components -- migration 0076
//
// Component breakdown for compound ingredients (spice pastes, sauces,
// broths, doughs) linking a parent ingredient to its constituent
// ingredients with evidence provenance.
// ───────────────────────────────────────────────────────────────────────────
export const ingredientComponents = pgTable(
  "ingredient_components",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    parentIngredientId: uuid("parent_ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "cascade" }),
    componentIngredientId: uuid("component_ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "cascade" }),
    isOptional: boolean("is_optional").notNull().default(false),
    position: integer("position").notNull().default(0),
    note: text("note"),
    evidenceStatus: text("evidence_status")
      .$type<"documented" | "likely" | "disputed" | "unverified">()
      .notNull()
      .default("unverified"),
    disputed: boolean("disputed").notNull().default(false),
    sourceId: uuid("source_id").references(() => sources.id, {
      onDelete: "set null",
    }),
    locator: text("locator"),
    scopeNote: text("scope_note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    notSelfCheck: check(
      "ingredient_components_not_self_check",
      sql`${t.parentIngredientId} <> ${t.componentIngredientId}`,
    ),
    evidenceStatusCheck: check(
      "ingredient_components_evidence_status_check",
      sql`${t.evidenceStatus} IN ('documented', 'likely', 'disputed', 'unverified')`,
    ),
    pairKey: unique("ingredient_components_pair_key").on(
      t.parentIngredientId,
      t.componentIngredientId,
    ),
    parentIdx: index("ingredient_components_parent_idx").on(
      t.parentIngredientId,
      t.position,
    ),
    componentIdx: index("ingredient_components_component_idx").on(
      t.componentIngredientId,
    ),
  }),
);
