import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  pgView,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import * as authSchema from "./auth.js";
import { geometry } from "./custom-types.js";

// Re-export auth schema so callers can use `schema.user`, `schema.session`, etc.
export * from "./auth.js";
export { authSchema };

/**
 * Gustale — Drizzle schema
 * Mirrors the PostgreSQL schema loaded at db/schema.sql on the VPS.
 * Edit db/schema.sql first, then regenerate this file to match.
 */

// =====================================================================
// IDENTITY
// =====================================================================

// =====================================================================
// Note on user FKs: better-auth is the source of truth for users
// (table: authSchema.user, singular). The legacy 'users' table (plural)
// is only used by seed data. We therefore do NOT add FK constraints
// from domain tables to users.id — the values are still stored as
// text for audit-trail purposes, but referential integrity is the
// responsibility of better-auth + the application layer.
// =====================================================================

export const userRole = ["user", "admin", "system"] as const;
export type WikiUserRole = (typeof userRole)[number];

export const users = pgTable("users", {
  // `text` (not uuid) so that FK columns referencing users.id can hold
  // better-auth's opaque user IDs (e.g. 'LRcxv8AuHTcEsN5I4Jo4YWUsENxFIDZx').
  // Seed uses a UUID string which is losslessly cast on insert.
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  passwordHash: text("password_hash"),
  displayName: text("display_name").notNull(),
  bio: text("bio"),
  location: text("location"),
  role: text("role").$type<WikiUserRole>().notNull().default("user"),
  language: text("language").notNull().default("en"),
  timezone: text("timezone"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  isSuspended: boolean("is_suspended").notNull().default(false),
  preferences: jsonb("preferences").notNull().default(sql`'{}'::jsonb`),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    userId: text("user_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    userAgent: text("user_agent"),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    userIdIdx: index("sessions_user_id_idx").on(t.userId),
    expiresAtIdx: index("sessions_expires_at_idx").on(t.expiresAt),
  }),
);

// =====================================================================
// GEOGRAPHY
// =====================================================================

export const entityType = [
  "planet",
  "continent",
  "country",
  "region",
  "city",
] as const;
export type EntityType = (typeof entityType)[number];

export const geoEntities = pgTable(
  "geo_entities",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    isoCode: text("iso_code"),
    name: text("name").notNull(),
    localName: text("local_name"),
    entityType: text("entity_type").$type<EntityType>().notNull(),
    parentId: uuid("parent_id").references((): any => geoEntities.id),
    centroid: geometry("centroid", { srid: 4326 }),
    population: integer("population"),
    areaKm2: text("area_km2"),
    wikidataId: text("wikidata_id"),
    // --- GUS-242 resync (migration 0014) -------------------------------
    // 'active' | 'archived'. Archiving keeps the row resolvable, which a
    // `same_as_entity_id` link may need (AC and TA are both extras and
    // country twins).
    status: text("status").notNull().default("active"),
    // Where `name` came from. Required for rows with no Wikidata Q-id.
    nameSource: text("name_source"),
    // The ISO 3166-2 subdivision level.
    subdivisionType: text("subdivision_type"),
    // The ISO 3166 edition the code and name came from.
    isoVersion: text("iso_version"),
    // Wikidata P576 — date of dissolution. NULL = in existence.
    dissolved: timestamp("dissolved", { mode: "date" }),
    // Dual place (Option B): the country row that is the SAME real place
    // as this region row.
    sameAsEntityId: uuid("same_as_entity_id").references(
      (): any => geoEntities.id,
      {
        onDelete: "set null",
      },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    parentIdx: index("geo_entities_parent_id_idx").on(t.parentId),
    entityTypeIdx: index("geo_entities_entity_type_idx").on(t.entityType),
    statusIdx: index("geo_entities_status_idx").on(t.status),
    sameAsIdx: index("geo_entities_same_as_entity_id_idx").on(t.sameAsEntityId),
    // DB invariant (0009): null ok; otherwise WGS84 lon/lat in range.
    centroidBoundsCheck: check(
      "geo_entities_centroid_bounds_check",
      sql`${t.centroid} IS NULL OR (
        ST_X(${t.centroid}::geometry) >= -180 AND ST_X(${t.centroid}::geometry) <= 180
        AND ST_Y(${t.centroid}::geometry) >= -90 AND ST_Y(${t.centroid}::geometry) <= 90
        AND ST_SRID(${t.centroid}::geometry) = 4326
      )`,
    ),
    // An entity cannot be the same_as entity as itself.
    sameAsNotSelfCheck: check(
      "geo_entities_same_as_not_self_check",
      sql`${t.sameAsEntityId} IS NULL OR ${t.sameAsEntityId} <> ${t.id}`,
    ),
  }),
);

// =====================================================================
// TAXONOMY
// =====================================================================

// ── The per-language names of a geo entity ───────────────────────────
//
// This table EXISTS in the database -- it was created by
// db/migrations/gus-242-seed-country-names.sql -- but it was never
// added to the Drizzle schema, so the API's typed queries could not
// reach it. ADR-008 measured the gap and closes it here.
//
// Why it is needed: `geo_entities.local_name` is DEPRECATED and NULL by
// design, because a single column cannot hold a multilingual country
// (CH has 4 official languages, IN 20+, RU 26). The country picker in
// the sourcing rating needs the name in the PAGE's language, and 57 of
// the 259 countries have no non-English row yet -- so the reader falls
// back to `geo_entities.name`, which is English.
//
// The English name is NOT stored here: it already lives on
// `geo_entities.name`, and `geo_entity_names` is UNIQUE on
// (entity_id, language), so an 'en' row would collide with a later
// non-English insert for the same country.
export const geoEntityNames = pgTable(
  "geo_entity_names",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => geoEntities.id, { onDelete: "cascade" }),
    // A BCP-47 language code.
    language: text("language").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    entityLanguageKey: unique("geo_entity_names_entity_id_language_key").on(
      t.entityId,
      t.language,
    ),
  }),
);

export const categorySource = ["foodon", "wikidata", "custom"] as const;
export type CategorySource = (typeof categorySource)[number];

// What kind of category a row is.
//
// Cuisines and course-groups are both top-level (parentId = null), so depth
// alone cannot tell them apart — the `kind` discriminator does.
//
//   dish-type     the legacy flat dish-type set (Noodle soup, Stew, Curry…),
//                 kept for back-compat
//   cuisine       a national cuisine (Indonesian cuisine, Italian cuisine…)
//   family        a food family (Noodle soups, Dumplings…)
//   course-group  a top-level course group (Appetizer, Main course…)
//
// This column has been in the LIVE `gustale` database since 2026-06-25, but
// the migration that added it (`0004_dark_rockslide.sql`) was authored on the
// archived branch `feat-taxonomy-foundation` and never merged to `main`.
// Migration 0035 restores it to the committed chain; see
// `db/migrations/0035_categories_kind.sql` and the PR that carries it.
//
// The live column is `text NOT NULL DEFAULT 'dish-type'` with NO check
// constraint and NO index — these four values are a convention, not an
// enforced enum. The type below records the convention; the database does
// not enforce it, and this migration does not change that.
export const categoryKind = [
  "dish-type",
  "cuisine",
  "family",
  "course-group",
] as const;
export type CategoryKind = (typeof categoryKind)[number];

export const categories = pgTable("categories", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  parentId: uuid("parent_id").references((): any => categories.id),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  source: text("source").$type<CategorySource>().notNull().default("custom"),
  sourceId: text("source_id"),
  icon: text("icon"),
  displayOrder: integer("display_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  kind: text("kind").$type<CategoryKind>().notNull().default("dish-type"),
});

export const categoryTranslations = pgTable(
  "category_translations",
  {
    // Surrogate PK so Directus (and other admin tools) can manage this
    // collection. (category_id, language) remains unique.
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    language: text("language").notNull(),
    name: text("name").notNull(),
    description: text("description"),
  },
  (t) => ({
    categoryLanguageUnique: unique(
      "category_translations_category_id_language_unique",
    ).on(t.categoryId, t.language),
  }),
);

export const tags = pgTable("tags", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  name: text("name").notNull().unique(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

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

export const ingredients = pgTable("ingredients", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  canonicalName: text("canonical_name").notNull(),
  slug: text("slug").notNull().unique(),
  scientificName: text("scientific_name"),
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

// =====================================================================
// PREPARATION
// =====================================================================

export const preparationMethods = pgTable("preparation_methods", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  category: text("category"),
  description: text("description"),
  equipment: text("equipment").array(),
  temperatureMinC: text("temperature_min_c"),
  temperatureMaxC: text("temperature_max_c"),
  energyFootprint: text("energy_footprint"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const preparationMethodTranslations = pgTable(
  "preparation_method_translations",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    methodId: uuid("method_id")
      .notNull()
      .references(() => preparationMethods.id, { onDelete: "cascade" }),
    language: text("language").notNull(),
    name: text("name").notNull(),
    description: text("description"),
  },
  (t) => ({
    methodLanguageUnique: unique(
      "preparation_method_translations_method_id_language_unique",
    ).on(t.methodId, t.language),
  }),
);

// =====================================================================
// DISHES
// =====================================================================

export const dishStatus = ["draft", "published", "archived"] as const;
export type DishStatus = (typeof dishStatus)[number];

export const dishes = pgTable(
  "dishes",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    canonicalName: text("canonical_name").notNull(),
    slug: text("slug").notNull().unique(),
    shortDescription: text("short_description"),
    longDescription: text("long_description"),
    originGeoId: uuid("origin_geo_id").references(() => geoEntities.id),
    originLocation: geometry("origin_location", { srid: 4326 }),
    originDateEarliest: integer("origin_date_earliest"),
    originDateLatest: integer("origin_date_latest"),
    status: text("status").$type<DishStatus>().notNull().default("draft"),
    // `content_type` is an EXPLICIT EDITORIAL field: a human decided,
    // per dish, whether this record is a dish or a drink.
    //
    // It is deliberately NOT derived from the 'drink' family tag, and
    // there is no sync trigger. The two answer different questions,
    // and a derived field cannot be corrected: Pelamushi carries the
    // 'drink' family tag but is a Georgian dessert porridge, while
    // koldskal is tagged 'drink' and genuinely is a drink.
    //
    // See db/migrations/0049_content_type.sql.
    contentType: text("content_type")
      .$type<"dish" | "drink">()
      .notNull()
      .default("dish"),
    // The frozen Pool A publication batch this dish belongs to (1-14),
    // or NULL for a dish that is not part of Pool A. Assigned once by
    // slug order and never changed, so a batch's membership cannot
    // shift when another batch is published or when a new dish is
    // imported. See packages/db/drizzle/0015_pool_a_batch.sql.
    poolABatch: integer("pool_a_batch"),
    viewCount: integer("view_count").notNull().default(0),
    editCount: integer("edit_count").notNull().default(0),
    contributorCount: integer("contributor_count").notNull().default(0),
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
  },
  (t) => ({
    statusCheck: check(
      "dishes_status_check",
      sql`${t.status} IN ('draft', 'published', 'archived')`,
    ),
    originLocationBoundsCheck: check(
      "dishes_origin_location_bounds_check",
      sql`${t.originLocation} IS NULL OR (
        ST_X(${t.originLocation}::geometry) >= -180 AND ST_X(${t.originLocation}::geometry) <= 180
        AND ST_Y(${t.originLocation}::geometry) >= -90 AND ST_Y(${t.originLocation}::geometry) <= 90
        AND ST_SRID(${t.originLocation}::geometry) = 4326
      )`,
    ),
  }),
);

// GUS-239 (2026-10-29): the legacy `dish_translations` table is
// ARCHIVED — renamed to `dish_translations_archived`, with every row
// preserved. It is not in the schema because nothing reads it any
// more: the API serves the names from `dish_names` and the prose from
// `description_sentences`.
//
// The table still EXISTS in the database. The rename is what takes it
// out of the live schema; dropping it was explicitly not approved.
export const dishTranslationsArchived = pgTable(
  "dish_translations_archived",
  {
    // Surrogate PK for Directus (ADR-002 Phase 2b). Natural key retained.
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    language: text("language").notNull(),
    name: text("name").notNull(),
    description: text("description"),
  },
  (t) => ({
    naturalKey: unique("dish_translations_natural_key").on(
      t.dishId,
      t.language,
    ),
  }),
);

// ADR-003 layer 2 — the dish names.
//
// A dish can have several names in one language (an endonym, an
// exonym, a romanization) and one canonical name per language. The
// dishes table's canonical_name cannot express that, so this table
// holds the rest.
//
// The English name stays in dishes.canonical_name, so this table holds
// only the other languages.
//
// `script` is the ISO 15924 code (Latn, Cyrl, Arab, Hans, Hant, Jpan,
// Deva). It is stored explicitly because it drives font selection and
// romanization detection, and because a dish may be spelled in
// several scripts across languages. It is nullable because a name's
// script may genuinely be unknown.
//
// `kind` is constrained: 'endonym' | 'exonym' | 'romanization'.
// ADR-003 layer 3b — the description sentences, and their
// translations.
//
// The English description is stored as a LIST of sentences, and each
// sentence is translated individually. The translation REFERENCES the
// English sentence, so it inherits the source's claim anchors instead
// of copying them — the anchor text stays English, because it is a
// verbatim excerpt of the source.
//
// `sourceHash` is the hash of the ENGLISH SOURCE SENTENCE, so a
// change to that sentence invalidates exactly that translation and
// leaves the others alone.
//
// `status` is the machine: draft -> machine -> reviewed. `isStale` is
// an OVERLAY, not a status: a stale reviewed translation is still
// reviewed, it is just flagged as needing re-translation.
export const descriptionSentences = pgTable(
  "description_sentences",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    field: text("field").notNull(),
    locale: text("locale").notNull().default("en"),
    position: integer("position").notNull(),
    text: text("text").notNull(),
    sourceSentenceId: uuid("source_sentence_id"),
    anchorStatus: text("anchor_status").notNull().default("none"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    naturalKey: unique("description_sentences_unique").on(
      t.dishId,
      t.field,
      t.locale,
      t.position,
    ),
    dishIdx: index("description_sentences_dish_idx").on(
      t.dishId,
      t.field,
      t.locale,
      t.position,
    ),
  }),
);

// ─────────────────────────────────────────────────────────────────────
// ADR-002 — the claims model.
//
// The STRUCTURE is the claim (ADR-002 Q1): there is no authoritative
// text column on a statement. A reading is a separate, optional and
// explicitly NON-AUTHORITATIVE annotation.
//
// A statement is an INDEPENDENT entity (Q10): no owner, no dish_id.
// The subject reference is the only link from a statement to the
// world, so the same fact asserted by several dishes is ONE statement
// with several evidence chains.
//
// The status column is the Q12 lifecycle. It may only be changed
// through statement_set_status(), which checks the gates — the
// database refuses a direct UPDATE.
export const predicates = pgTable("predicates", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  valueKind: text("value_kind").notNull(),
  valueType: text("value_type"),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const statements = pgTable("statements", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  subjectType: text("subject_type").notNull(),
  subjectId: uuid("subject_id").notNull(),
  predicateId: uuid("predicate_id")
    .notNull()
    .references(() => predicates.id),
  valueType: text("value_type").notNull(),
  valueRef: uuid("value_ref"),
  valueLiteral: text("value_literal"),
  valueLiteralType: text("value_literal_type"),
  qualifiers: jsonb("qualifiers").notNull().default(sql`'{}'::jsonb`),
  claimClass: text("claim_class").notNull(),
  // The Q12 lifecycle: draft → research_pending → under_review →
  // verified → published, with disputed and needs_revision branches.
  // A direct UPDATE is refused by the database.
  status: text("status").notNull().default("draft"),
  // Q8: independence is STORED, tri-state, and never defaulted.
  // NULL means "not assessed", which is NOT the same as "single".
  independence: text("independence"),
  // ADR-004 D4: the three evidence axes, as SEPARATE columns.
  //
  // `status` above is the PUBLICATION/MODERATION state and `claimClass` is
  // the EPISTEMIC KIND of the claim; both keep their ADR-002 meanings and
  // the database still refuses a direct UPDATE of `status`. These three
  // are the axes ADR-004 adds, and they are deliberately not one field:
  //
  //   evidenceStatus   how well evidenced the claim is
  //   disputeState     whether competing accounts exist
  //   researchOutcome  what the research found
  //
  // `evidenced` is a PROJECT STATE — qualifying non-Wikipedia sources are
  // attached. It does NOT mean the claim is uncontested; that is
  // `disputeState`'s business.
  evidenceStatus: text("evidence_status")
    .$type<EvidenceStatus>()
    .notNull()
    .default("unevidenced"),
  disputeState: text("dispute_state").$type<DisputeState>(),
  researchOutcome: text("research_outcome").$type<ResearchOutcome>(),
  independenceCheckedAt: timestamp("independence_checked_at", {
    withTimezone: true,
  }),
  verifiedBy: text("verified_by"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  publishedBy: text("published_by"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const statementReadings = pgTable("statement_readings", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  statementId: uuid("statement_id")
    .notNull()
    .references(() => statements.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  locale: text("locale").notNull().default("en"),
  // 'plain' = generated from the structure; 'editorial' = hand-written.
  kind: text("kind").notNull().default("plain"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const claimCitations = pgTable("claim_citations", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  statementId: uuid("statement_id")
    .notNull()
    .references(() => statements.id, { onDelete: "cascade" }),
  sourceId: uuid("source_id")
    .notNull()
    .references(() => sources.id),
  // 'supports' | 'refutes' | 'context'. 'context' counts as NEITHER
  // support nor refutation.
  stance: text("stance").notNull(),
  locator: text("locator"),
  excerpt: text("excerpt"),
  revisionId: text("revision_id"),
  retrievedAt: timestamp("retrieved_at", { withTimezone: true }).notNull(),
  excerptValidated: boolean("excerpt_validated").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const sentenceClaims = pgTable("sentence_claims", {
  sentenceId: uuid("sentence_id")
    .notNull()
    .references(() => descriptionSentences.id, { onDelete: "cascade" }),
  statementId: uuid("statement_id")
    .notNull()
    .references(() => statements.id, { onDelete: "cascade" }),
  isPrimary: boolean("is_primary").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const statementStatusLog = pgTable("statement_status_log", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  statementId: uuid("statement_id")
    .notNull()
    .references(() => statements.id, { onDelete: "cascade" }),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  actor: text("actor").notNull(),
  gateOk: boolean("gate_ok").notNull().default(true),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const descriptionSentenceTranslations = pgTable(
  "description_sentence_translations",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    sourceSentenceId: uuid("source_sentence_id")
      .notNull()
      .references(() => descriptionSentences.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    text: text("text").notNull(),
    sourceHash: text("source_hash").notNull(),
    status: text("status").notNull().default("draft"),
    isStale: boolean("is_stale").notNull().default(false),
    translator: text("translator"),
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    proposedText: text("proposed_text"),
    proposedBy: text("proposed_by"),
    proposedAt: timestamp("proposed_at", { withTimezone: true }),
    proposalStatus: text("proposal_status"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    naturalKey: unique("description_sentence_translations_unique").on(
      t.sourceSentenceId,
      t.locale,
    ),
    sourceIdx: index("description_sentence_translations_source_idx").on(
      t.sourceSentenceId,
    ),
    localeIdx: index("description_sentence_translations_locale_idx").on(
      t.locale,
    ),
    staleIdx: index("description_sentence_translations_stale_idx").on(
      t.isStale,
      t.locale,
    ),
  }),
);

export const dishNames = pgTable(
  "dish_names",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    language: text("language").notNull(),
    script: text("script"),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("endonym"),
    isPrimary: boolean("is_primary").notNull().default(false),
    source: text("source"),
    sourceRef: text("source_ref"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    naturalKey: unique("dish_names_unique").on(
      t.dishId,
      t.language,
      t.script,
      t.name,
    ),
    dishLangIdx: index("dish_names_dish_lang_idx").on(t.dishId, t.language),
    langIdx: index("dish_names_lang_idx").on(t.language),
  }),
);

// ADR-003 layer 1 — the vocabulary labels.
//
// Every controlled-vocabulary label (families, cuisines, techniques,
// ingredients, traditions, contexts, predicates, places) is translated
// ONCE per locale, not per use. That makes every dish page
// multilingual in structure without touching dish content.
//
// The English label stays in each vocabulary's own base table, so this
// table holds only non-English locales. `language` rather than
// `locale` to match dishTranslations and the other translation tables;
// locale variants are valid BCP-47 ('es-MX', 'zh-Hans').
//
// `vocabulary` names the controlled vocabulary the label belongs to:
// family | technique | tradition | cuisine | context |
// ingredient_category | place | predicate | ingredient | category |
// preparation_method
//
// `is_primary` marks the one label to show when a value has several in
// one language (an endonym and a romanization, say).
export const vocabularyLabels = pgTable(
  "vocabulary_labels",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    vocabulary: text("vocabulary").notNull(),
    valueId: uuid("value_id").notNull(),
    language: text("language").notNull(),
    name: text("name").notNull(),
    isPrimary: boolean("is_primary").notNull().default(false),
    // 'wikidata' | 'project' | 'machine'
    source: text("source"),
    // the Wikidata QID the label came from, so it can be re-checked
    sourceRef: text("source_ref"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    naturalKey: unique("vocabulary_labels_unique").on(
      t.vocabulary,
      t.valueId,
      t.language,
    ),
    vocabLangIdx: index("vocabulary_labels_vocab_lang_idx").on(
      t.vocabulary,
      t.language,
    ),
    valueIdx: index("vocabulary_labels_value_idx").on(t.valueId),
  }),
);

// DEPRECATED — do not insert new rows. Regional variants are full `dishes`
// rows linked by `dish_relations` with relationType "regional-cousin"
// (see DISH_RELATIONS in seed-data.ts). Table retained until a dedicated
// drop migration; API read/write for legacy clients still exists.
export const dishVariants = pgTable(
  "dish_variants",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    parentDishId: uuid("parent_dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    regionGeoId: uuid("region_geo_id").references(() => geoEntities.id),
    regionLocation: geometry("region_location", { srid: 4326 }),
    creatorName: text("creator_name"),
    creatorDate: integer("creator_date"),
    status: text("status").$type<DishStatus>().notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    uniqueSlugPerParent: unique("dish_variants_parent_slug_unique").on(
      t.parentDishId,
      t.slug,
    ),
    statusCheck: check(
      "dish_variants_status_check",
      sql`${t.status} IN ('draft', 'published', 'archived')`,
    ),
    regionLocationBoundsCheck: check(
      "dish_variants_region_location_bounds_check",
      sql`${t.regionLocation} IS NULL OR (
        ST_X(${t.regionLocation}::geometry) >= -180 AND ST_X(${t.regionLocation}::geometry) <= 180
        AND ST_Y(${t.regionLocation}::geometry) >= -90 AND ST_Y(${t.regionLocation}::geometry) <= 90
        AND ST_SRID(${t.regionLocation}::geometry) = 4326
      )`,
    ),
  }),
);

export const dishIngredients = pgTable(
  "dish_ingredients",
  {
    // Surrogate PK for Directus (ADR-002 Amendment 2). Natural key retains
    // variant_id so a dish may list the same ingredient in multiple variant forms.
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    ingredientId: uuid("ingredient_id")
      .notNull()
      .references(() => ingredients.id),
    variantId: uuid("variant_id").references(() => ingredientVariants.id),
    position: integer("position").notNull().default(0),
    quantity: text("quantity"),
    unit: text("unit"),
    isOptional: boolean("is_optional").notNull().default(false),
    preparationNote: text("preparation_note"),
  },
  (t) => ({
    // DB constraint is UNIQUE NULLS NOT DISTINCT (see 0011). Drizzle's unique()
    // does not express NULLS NOT DISTINCT; migration is authoritative.
    naturalKey: unique("dish_ingredients_natural_key").on(
      t.dishId,
      t.ingredientId,
      t.variantId,
    ),
  }),
);

export const dishPreparations = pgTable("dish_preparations", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  dishId: uuid("dish_id")
    .notNull()
    .references(() => dishes.id, { onDelete: "cascade" }),
  methodId: uuid("method_id")
    .notNull()
    .references(() => preparationMethods.id),
  steps: text("steps"),
  durationMinutes: integer("duration_minutes"),
  difficulty: integer("difficulty"),
  sequenceOrder: integer("sequence_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const dishCategories = pgTable(
  "dish_categories",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    isPrimary: boolean("is_primary").notNull().default(false),
  },
  (t) => ({
    naturalKey: unique("dish_categories_natural_key").on(
      t.dishId,
      t.categoryId,
    ),
  }),
);

export const dishTags = pgTable(
  "dish_tags",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => ({
    naturalKey: unique("dish_tags_natural_key").on(t.dishId, t.tagId),
  }),
);

// =====================================================================
// DISH RELATIONS — the food-genealogy network.
// =====================================================================
//
// A single dish belongs to many implicit clusters (same region, same
// ingredient base, same cooking method, same historical lineage). The
// `dishRelations` table makes the most-curated of those clusters
// queryable, so a dish page can show "regional cousins", "shared-
// technique cousins", and so on without re-computing joins every render.
//
// Relation types (kept open-ended via the `text` column; we provide a
// typed enum in TypeScript and validate at the API boundary):
//   - family            → same food family (dumpling, noodle soup, etc.)
//   - regional-cousin   → neighboring-region variation
//   - diaspora          → diaspora adaptation
//   - shared-ingredient → shares a key ingredient base
//   - shared-method     → uses the same core cooking technique
//   - similar-serving   → served in similar contexts (street snack, etc.)
//   - ancestor          → historical ancestor or clear influence
//   - descendant        → historical descendant (the reverse direction)
//
// `strength` is a 1-5 editor-graded weight (5 = very strong, 1 = weak).
// It lets the UI sort relations within a type and lets curators push
// canonical anchors to the top.
export const dishRelationType = [
  "family",
  "regional-cousin",
  "diaspora",
  "shared-ingredient",
  "shared-method",
  "similar-serving",
  "ancestor",
  "descendant",
] as const;
export type DishRelationType = (typeof dishRelationType)[number];

// GUS-224 Option B: the relation_type vocabulary. A TABLE, not a CHECK enum,
// because `is_symmetric` is metadata and a vocabulary table can be extended
// without a schema migration.
export const relationTypes = pgTable("relation_types", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  isSymmetric: boolean("is_symmetric").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// The inverse rows dropped by GUS-224 Option B. Nothing is hard-deleted:
// the original row (same id) is kept here for provenance.
export const dishRelationsArchive = pgTable("dish_relations_archive", {
  id: uuid("id").primaryKey(),
  fromDishId: uuid("from_dish_id").notNull(),
  toDishId: uuid("to_dish_id").notNull(),
  relationType: text("relation_type").notNull(),
  reason: text("reason"),
  strength: integer("strength").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  archivedAt: timestamp("archived_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  archivedReason: text("archived_reason").notNull(),
});

export const dishRelations = pgTable(
  "dish_relations",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    fromDishId: uuid("from_dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    toDishId: uuid("to_dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    relationType: text("relation_type").$type<DishRelationType>().notNull(),
    // GUS-224 Option B: the relation_type vocabulary table is authoritative;
    // `relation_type` above is a denormalized mirror kept in sync by a DB
    // trigger, so existing readers and the UNIQUE(from,to,relation_type)
    // constraint keep working.
    relationTypeId: uuid("relation_type_id").references(() => relationTypes.id),
    // symmetric = the relation holds equally in both directions.
    // FALSE for directional types (ancestor, diaspora) — storing both
    // directions there would assert a contradiction.
    isSymmetric: boolean("is_symmetric").notNull().default(true),
    // ADR-004 D5: for `connection_proposed`, whether the DIRECTION of the
    // connection is known. When it is false, NO arrow is rendered — in the
    // page, in the graph, or in the API. An arrow asserts a direction the
    // data does not have.
    directionKnown: boolean("direction_known").notNull().default(true),
    // 'active' | 'quarantined'. Quarantined rows are excluded from the
    // public view; admins still see them with `quarantineNote`.
    status: text("status")
      .$type<"active" | "unverified" | "quarantined">()
      .notNull()
      .default("unverified"),
    quarantineNote: text("quarantine_note"),
    // Free-text reason shown to the user ("both share a fermented-cabbage base"
    // / "traded along the Silk Road" / "regional variation of the same dish").
    // Optional — some relations are obvious from the relation_type alone.
    reason: text("reason"),
    // 1-5 editor-graded strength. Higher = stronger / more canonical relation.
    strength: integer("strength").notNull().default(3),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    // Prevent exact duplicates (same direction + type). Reverse-direction
    // relations (A→B as family, B→A as family) are deliberately allowed —
    // they're symmetric by nature and the UI de-duplicates.
    fromTypeUnique: unique("dish_relations_from_to_type_unique").on(
      t.fromDishId,
      t.toDishId,
      t.relationType,
    ),
    fromIdx: index("dish_relations_from_idx").on(t.fromDishId),
    toIdx: index("dish_relations_to_idx").on(t.toDishId),
    typeIdx: index("dish_relations_type_idx").on(t.relationType),
    noSelfCheck: check(
      "dish_relations_no_self_check",
      sql`${t.fromDishId} <> ${t.toDishId}`,
    ),
  }),
);

// =====================================================================
// LINEAGES — dish ancestry, migration, transformation, and influence
// =====================================================================
//
// A lineage is the *story* of how a dish idea travels across regions,
// generations, and cultures. It is distinct from a family (which
// classifies by form: dumpling, flatbread, stew) and from a cuisine
// (which classifies by origin region). Lineages are *graph-shaped*:
//   - chains   (A → B → C, clear historical transmission)
//   - clusters (shared-technique cousins)
//   - cousins  (parallel evolution, no provable ancestor)
//   - fusions  (contact-zone hybrids: ports, diasporas, colonies)
//
// Fields kept as jsonb arrays so we can evolve the shape without
// migrations — historical_forces, techniques, base_ingredients,
// course_groups, related_families, representative_dishes, regions.
//
// `confidence_level` is a deliberate uncertainty knob. We do NOT
// pretend to know what we don't. Many relationships are "likely
// related" or "possible influence" rather than "descendant of".

export const confidenceLevel = [
  "documented",
  "likely",
  "probable",
  "possible",
  "uncertain",
  "parallel_evolution",
] as const;
export type ConfidenceLevel = (typeof confidenceLevel)[number];

export const historicalForce = [
  "migration",
  "trade_route",
  "empire",
  "colonization",
  "diaspora",
  "religious_exchange",
  "port_city_exchange",
  "agricultural_spread",
  "technological_change",
  "local_adaptation",
  "parallel_evolution",
  "cultural_exchange",
  "nomadic_pastoral",
  "war_and_displacement",
] as const;
export type HistoricalForce = (typeof historicalForce)[number];

export const lineages = pgTable(
  "lineages",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    shortDescription: text("short_description").notNull(),
    longDescription: text("long_description"),
    conceptSummary: text("concept_summary"),
    originSummary: text("origin_summary"),
    // jsonb arrays so the taxonomy can evolve without schema migrations
    originRegions: jsonb("origin_regions").notNull().default(sql`'[]'::jsonb`),
    relatedRegions: jsonb("related_regions")
      .notNull()
      .default(sql`'[]'::jsonb`),
    historicalForces: jsonb("historical_forces")
      .notNull()
      .default(sql`'[]'::jsonb`),
    primaryTechnique: text("primary_technique"),
    techniques: jsonb("techniques").notNull().default(sql`'[]'::jsonb`),
    baseIngredients: jsonb("base_ingredients")
      .notNull()
      .default(sql`'[]'::jsonb`),
    courseGroups: jsonb("course_groups").notNull().default(sql`'[]'::jsonb`),
    relatedFamilies: jsonb("related_families")
      .notNull()
      .default(sql`'[]'::jsonb`),
    representativeDishes: jsonb("representative_dishes")
      .notNull()
      .default(sql`'[]'::jsonb`),
    confidenceLevel: text("confidence_level")
      .$type<ConfidenceLevel>()
      .notNull()
      .default("likely"),
    uncertaintyNote: text("uncertainty_note"),
    culturalPracticeNote: text("cultural_practice_note"),
    // for future map work: lat/lng centroid of the origin region(s)
    routeHints: jsonb("route_hints").notNull().default(sql`'[]'::jsonb`),
    sourceNotes: text("source_notes"),
    displayOrder: integer("display_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    slugIdx: index("lineages_slug_idx").on(t.slug),
    displayIdx: index("lineages_display_order_idx").on(t.displayOrder),
  }),
);

// ─── Dish ↔ Lineage relationship ─────────────────────────────────────────
//
// Many-to-many with rich metadata. The `role` enum is the editorial
// claim: is this dish an ancestor of the lineage, a descendant, a
// regional variant, a diaspora adaptation, a parallel invention?
//
// We deliberately allow the SAME dish to map to multiple lineages
// (momo lives in the filled-dough lineage AND the noodle-soup-sibling
// cluster). The (dishId, lineageId) pair is unique; same dish can map
// twice with different roles via... no, actually we keep it strict:
// one row per (dish, lineage). If two roles apply, curators pick the
// most informative one and explain in `explanation`.

/**
 * The lineage roles the platform RECOGNISES.
 *
 * `dish_lineages.role` has NO SQL CHECK constraint, so the database
 * accepts any text, and this list is wider than what the corpus
 * contains: the five extra values (`diaspora_adaptation`,
 * `trade_route_spread`, `colonial_spread`, `ingredient_relative`,
 * `possible_influence`) are in the SEED vocabulary, where they are
 * used to describe a lineage's SPREAD rather than a dish's relation
 * to it.
 *
 * A BUNDLE is held to the narrower list -- the nine the corpus
 * contains -- because a bundle's `role` says how the dish relates to
 * the lineage, and that is what the table's own rows use. See
 * `packages/db/src/schemas/depth-bundle.ts` -- `dishLineageRoleSchema`.
 */
export const dishLineageRole = [
  "ancestor",
  "descendant",
  "cousin",
  "regional_variant",
  "adaptation",
  "fusion",
  "diaspora_adaptation",
  "trade_route_spread",
  "colonial_spread",
  "technique_relative",
  "ingredient_relative",
  "possible_influence",
  "parallel_evolution",
  "uncertain",
] as const;
export type DishLineageRole = (typeof dishLineageRole)[number];

export const changedElement = [
  "ingredient",
  "spice_profile",
  "cooking_method",
  "shape",
  "filling",
  "dough",
  "grain",
  "preservation_method",
  "serving_context",
  "religious_rule",
  "local_availability",
  "cooking_fat",
  "wrapper",
  "fermentation_time",
] as const;
export type ChangedElement = (typeof changedElement)[number];

export const dishLineages = pgTable(
  "dish_lineages",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    lineageId: uuid("lineage_id")
      .notNull()
      .references(() => lineages.id, { onDelete: "cascade" }),
    role: text("role").$type<DishLineageRole>().notNull(),
    explanation: text("explanation"),
    // array of what changed between an ancestor/relative and this dish
    changedElements: jsonb("changed_elements")
      .notNull()
      .default(sql`'[]'::jsonb`),
    confidenceLevel: text("confidence_level")
      .$type<ConfidenceLevel>()
      .notNull()
      .default("likely"),
    // 1-10 editorial sort weight: anchors first (10), then strong members (5-7),
    // then tentative ones (1-3). Lets the UI push canonical dishes to the top.
    sortOrder: integer("sort_order").notNull().default(5),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    naturalKey: unique("dish_lineages_natural_key").on(t.dishId, t.lineageId),
    lineageIdx: index("dish_lineages_lineage_idx").on(t.lineageId),
    roleIdx: index("dish_lineages_role_idx").on(t.role),
  }),
);

// =====================================================================
// SOURCES & CITATIONS
// =====================================================================

export const sourceType = [
  "book",
  "article",
  "web",
  "video",
  "audio",
  "archive",
  "personal_communication",
] as const;
export type SourceType = (typeof sourceType)[number];

export const sourceReliability = [
  "primary",
  "secondary",
  "tertiary",
  "speculative",
] as const;
export type SourceReliability = (typeof sourceReliability)[number];

/**
 * The source CLASS -- the tier (GUS-026 §3).
 *
 * S1 primary historical, S2 scholarly, S3 institutional,
 * S4 practitioner, S5 specialist, S6 reference (Wikipedia, Wikidata,
 * general publications), S7 unverified (blogs, AI-generated,
 * unattributed).
 *
 * S6 and S7 are DISCOVERY: they cannot be the sole basis for a
 * contested claim, and a Wikipedia citation supports a definition
 * only. The public page shows the tier in public words, so the class
 * has to travel with the citation.
 */
export const sourceClass = ["S1", "S2", "S3", "S4", "S5", "S6", "S7"] as const;
export type SourceClass = (typeof sourceClass)[number];

/**
 * THE `source_class` ENUM.
 *
 * `source_class` is a REAL Postgres enum type, not a text column.
 * Migration 0027 created it:
 *
 *     CREATE TYPE source_class AS ENUM ('S1', ... 'S7');
 *     ALTER TABLE sources ADD COLUMN source_class source_class;
 *
 * `information_schema.columns` confirms it: `data_type` is
 * USER-DEFINED and `udt_name` is `source_class`. A sibling column on
 * the same table, `source_type`, IS a plain `text` column -- so the
 * two are easy to confuse, and the difference matters.
 *
 * Declaring the column as `text()` would let Drizzle READ the value
 * (Postgres casts the enum to text on the wire) but it MISREPRESENTS
 * the database type: `drizzle-kit` would generate a migration that
 * tries to ALTER the column to text, which would drop the enum's
 * type safety and every CHECK that depends on it. Migration 0027's
 * own triggers and the S1-S5 "sufficient support" queries index on
 * the enum.
 *
 * So the column is declared as the enum it is.
 */
export const sourceClassEnum = pgEnum("source_class", sourceClass);

export const sources = pgTable("sources", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  sourceType: text("source_type").$type<SourceType>().notNull(),
  /**
   * The tier. Nullable, because a source with no class cannot support
   * a claim -- so an unclassified source says so in public rather than
   * being given a tier it does not have.
   *
   * The column was added in migration 0027, when the catalog held
   * 142 sources; the catalog has since grown to 1,486. The number is
   * not repeated here because it changes: the migration that added
   * the column carries the count that was true when it ran, and
   * `docs/briefs/atlas-baseline.md` carries the current one.
   */
  sourceClass: sourceClassEnum("source_class"),
  title: text("title").notNull(),
  authors: text("authors").array(),
  year: integer("year"),
  publisher: text("publisher"),
  isbn: text("isbn"),
  doi: text("doi"),
  url: text("url"),
  archiveName: text("archive_name"),
  archiveCatalogId: text("archive_catalog_id"),
  citationText: text("citation_text"),
  language: text("language").notNull().default("en"),
  reliability: text("reliability").$type<SourceReliability>(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  // `text` for the same reason as dishes.created_by — see comment there.
  createdBy: text("created_by"),
});

export const citations = pgTable("citations", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  sourceId: uuid("source_id")
    .notNull()
    .references(() => sources.id),
  targetType: text("target_type").notNull(),
  targetId: uuid("target_id").notNull(),
  claimText: text("claim_text"),
  location: text("location"),
  addedBy: text("added_by"),
  addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
});

// =====================================================================
// DISH JOURNEY BEATS — per-dish origin → adaptation timeline (P1-1)
// =====================================================================
//
// A short ordered path of places/moments for the dish detail Journey UI.
// Confidence is narrower than lineage `confidence_level`: documented /
// likely / possible / parallel. Hide the section when a dish has no rows.

export const journeyConfidence = [
  "documented",
  "likely",
  "possible",
  "parallel",
] as const;
export type JourneyConfidence = (typeof journeyConfidence)[number];

// ── Journey editorial vocabularies (GUS-238) ───────────────────────────
//
// The confidence enum above is NOT extended. Confidence answers "how sure
// are we"; these answer "what kind of record is this" and "what is the
// date's precision". Keeping them apart lets the badge wording change
// editorially without touching a constraint that other code reads.

/** How precisely the source dates the event. */
export const journeyDatePrecision = [
  "exact",
  "circa",
  "range",
  "century",
  "decade",
  "bce",
  "ce",
  "unknown",
] as const;
export type JourneyDatePrecision = (typeof journeyDatePrecision)[number];

/** The kind of record a chapter rests on. */
export const journeyEvidenceKind = [
  "primary_record",
  "scholarly_interpretation",
  "reported_account",
  "reference_work",
  "archival_record",
  "comparison",
] as const;
export type JourneyEvidenceKind = (typeof journeyEvidenceKind)[number];

/** The place's role in a chapter. Never a birthplace claim on its own. */
export const journeyPlaceRole = [
  "attestation",
  "preparation_context",
  "adaptation",
  "reception",
  "circulation",
  "regional_identity",
] as const;
export type JourneyPlaceRole = (typeof journeyPlaceRole)[number];

export const dishJourneyBeats = pgTable(
  "dish_journey_beats",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    sequence: integer("sequence").notNull(),
    placeName: text("place_name").notNull(),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    yearApprox: integer("year_approx"),
    label: text("label").notNull(),
    confidence: text("confidence").$type<JourneyConfidence>().notNull(),
    sourceId: uuid("source_id").references(() => sources.id, {
      onDelete: "set null",
    }),
    // ── Editorial fields of a historical chapter (GUS-238) ────────────
    // The chapter's own title, separate from `label` (the explanation).
    title: text("title"),
    // The date AS DISPLAYED: "1810", "c. 1810", "1810-1820",
    // "late 19th century", "1930s". `yearApprox` stays the machine
    // anchor; this carries the precision the source actually supports.
    dateLabel: text("date_label"),
    datePrecision: text("date_precision").$type<JourneyDatePrecision>(),
    // What sort of record this is — deliberately NOT the confidence
    // enum, which answers "how sure are we", not "what kind of source".
    evidenceKind: text("evidence_kind").$type<JourneyEvidenceKind>(),
    // Page / recipe number / section of the cited work.
    locator: text("locator"),
    // Authors of the cited work, when the citation record lacks them.
    authors: text("authors"),
    // The place's role in this chapter. NOT a birthplace claim.
    placeRole: text("place_role").$type<JourneyPlaceRole>(),
    // What the record establishes — and what it does not. Also carries
    // the inspection status (primary read directly, or reported).
    scopeNote: text("scope_note"),
    // Coarse framing for broad regional evidence: [w, s, e, n].
    bounds: jsonb("bounds")
      .$type<number[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // Named regions this chapter refers to.
    regions: jsonb("regions")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // ── "What changed" (GUS-243) ───────────────────────────────────────
    // What the record shows changed, from the EXISTING 14-value
    // `changedElement` vocabulary that the lineage members already
    // use. NULL means the chapter is an ATTESTATION: something was
    // recorded, nothing changed.
    changedElement: text("changed_element").$type<ChangedElement>(),
    // The state before the change and the state after it. Both or
    // neither — a half-stated direction is not a change.
    changedFrom: text("changed_from"),
    changedTo: text("changed_to"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    dishSeqUnique: unique("dish_journey_beats_dish_id_sequence_unique").on(
      t.dishId,
      t.sequence,
    ),
    // Already present since 0008 — kept authoritative in Drizzle.
    confidenceCheck: check(
      "dish_journey_beats_confidence_check",
      sql`${t.confidence} IN ('documented', 'likely', 'possible', 'parallel')`,
    ),
    sequencePositiveCheck: check(
      "dish_journey_beats_sequence_positive_check",
      sql`${t.sequence} >= 1`,
    ),
    // GUS-238 — the new editorial vocabularies are constrained too, so a
    // typo in an import can never write a value the UI cannot render.
    datePrecisionCheck: check(
      "dish_journey_beats_date_precision_check",
      sql`${t.datePrecision} IS NULL OR ${t.datePrecision} IN ('exact','circa','range','century','decade','bce','ce','unknown')`,
    ),
    evidenceKindCheck: check(
      "dish_journey_beats_evidence_kind_check",
      sql`${t.evidenceKind} IS NULL OR ${t.evidenceKind} IN ('primary_record','scholarly_interpretation','reported_account','reference_work','archival_record','comparison')`,
    ),
    placeRoleCheck: check(
      "dish_journey_beats_place_role_check",
      sql`${t.placeRole} IS NULL OR ${t.placeRole} IN ('attestation','preparation_context','adaptation','reception','circulation','regional_identity')`,
    ),
    // GUS-243 — "what changed" is constrained to the EXISTING 14-value
    // `changedElement` vocabulary the lineage members already use, so
    // there is one vocabulary for the concept and not two.
    changedElementCheck: check(
      "dish_journey_beats_changed_element_check",
      sql`${t.changedElement} IS NULL OR ${t.changedElement} IN ('ingredient','spice_profile','cooking_method','shape','filling','dough','grain','preservation_method','serving_context','religious_rule','local_availability','cooking_fat','wrapper','fermentation_time')`,
    ),
    // A change has a direction, or it is not a change: both or neither.
    changedDirectionCheck: check(
      "dish_journey_beats_changed_direction_check",
      sql`(${t.changedFrom} IS NULL AND ${t.changedTo} IS NULL) OR (${t.changedFrom} IS NOT NULL AND ${t.changedTo} IS NOT NULL)`,
    ),
  }),
);

// ─── Dish ↔ Journey movement (GUS-238) ─────────────────────────────────
//
// One row = ONE claimed transmission between two chapters, carrying its
// own claim text, its own source and its own confidence.
//
// The point of this table is what it does NOT contain: there is no row
// for "these two chapters are adjacent", and no row is ever inferred
// from chapter order, map proximity, a shared name, a shared ingredient
// or a lineage link. A line appears on a map only because a row exists
// here, and a row exists only because a historical record supports it.

export const dishJourneyMovements = pgTable(
  "dish_journey_movements",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    fromBeatId: uuid("from_beat_id")
      .notNull()
      .references(() => dishJourneyBeats.id, { onDelete: "cascade" }),
    toBeatId: uuid("to_beat_id")
      .notNull()
      .references(() => dishJourneyBeats.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    confidence: text("confidence").$type<JourneyConfidence>().notNull(),
    sourceId: uuid("source_id").references(() => sources.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    dishIdx: index("dish_journey_movements_dish_idx").on(t.dishId),
    confidenceCheck: check(
      "dish_journey_movements_confidence_check",
      sql`${t.confidence} IN ('documented', 'likely', 'possible', 'parallel')`,
    ),
    distinctBeatsCheck: check(
      "dish_journey_movements_distinct_beats_check",
      sql`${t.fromBeatId} <> ${t.toBeatId}`,
    ),
  }),
);

// =====================================================================
// DISH DEPTH — culture, anatomy, venues (GUS-243)
// =====================================================================
//
// The three things a full-depth dish page answers beyond the journey:
// how the dish LIVES in a community, what it is made of (drawn), and
// where you can go and eat it.
//
// The design is in
// tools/hermes-skills/gustale-atlas-writer/references/DISH-DEPTH-STYLE.md.
// The shape is in db/migrations/gus-243-dish-depth-tables.sql.
//
// EVERYTHING HERE IS ADDITIVE AND NULLABLE. No existing row changes and
// no existing column is touched. The migration can be applied before a
// single writer has produced a culture item.
//
// A culture item and a venue BOTH carry a source. That is the same rule
// the journey filter applies to beats: a claim nobody has checked does
// not reach the public page.

// The seven kinds of culture item the standard fixes.
export const dishCultureKind = [
  "occasion",
  "serving",
  "eating",
  "making",
  "meaning",
  "naming",
  "community_account",
] as const;
export type DishCultureKind = (typeof dishCultureKind)[number];

export const dishCultureItems = pgTable(
  "dish_culture_items",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    kind: text("kind").$type<DishCultureKind>().notNull(),
    // The place or community the claim is scoped to. A claim with no
    // place is a generalisation about a people, which the standard
    // forbids -- so this is nullable in the database only because a
    // source may not name one, and the API refuses to publish such a row.
    placeLabel: text("place_label"),
    // Exactly as precise as the source: '1908', '1910s-1920s', 'c. 1810'.
    periodLabel: text("period_label"),
    label: text("label").notNull(),
    // What the source does NOT establish.
    scopeNote: text("scope_note"),
    evidenceKind: text("evidence_kind"),
    confidence: text("confidence"),
    // The source. NOT NULL, and ON DELETE RESTRICT: a culture item
    // without a source does not reach the page, and a source that a
    // culture item still cites may not be deleted out from under it.
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "restrict" }),
    // WHERE in the source the statement comes from. NOT NULL: a source
    // without a locator is not a citation the reader can check.
    sourceLocator: text("source_locator").notNull(),
    // The source's own language. The standard requires at least one
    // culture item on a source in the dish's own language before the
    // section is published.
    sourceLanguage: text("source_language"),
    // An attributed, paraphrased community voice. Never an invented person.
    attributedTo: text("attributed_to"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    dishIdx: index("dish_culture_items_dish_idx").on(t.dishId),
    dishKindIdx: index("dish_culture_items_dish_kind_idx").on(t.dishId, t.kind),
    kindCheck: check(
      "dish_culture_items_kind_check",
      sql`${t.kind} IN ('occasion','serving','eating','making','meaning','naming','community_account')`,
    ),
  }),
);

export const dishCultureItemTranslations = pgTable(
  "dish_culture_item_translations",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    cultureItemId: uuid("culture_item_id")
      .notNull()
      .references(() => dishCultureItems.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    label: text("label").notNull(),
    scopeNote: text("scope_note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    itemIdx: index("dish_culture_item_translations_item_idx").on(
      t.cultureItemId,
    ),
    itemLocaleUnique: unique(
      "dish_culture_item_translations_culture_item_id_locale_key",
    ).on(t.cultureItemId, t.locale),
  }),
);

// The three roles a venue can play in a dish's history.
export const dishVenueRole = [
  "credited_with",
  "early_recorded",
  "long_standing",
] as const;
export type DishVenueRole = (typeof dishVenueRole)[number];

export const dishVenues = pgTable(
  "dish_venues",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    // The venue's name in its original script.
    name: text("name").notNull(),
    // A gloss, for a name the reader will not recognise.
    nameGloss: text("name_gloss"),
    // The place the venue is in. NOT NULL: a venue with no place cannot be
    // found and cannot be checked.
    placeLabel: text("place_label").notNull(),
    role: text("role").$type<DishVenueRole>().notNull(),
    yearsLabel: text("years_label"),
    // The source that ties the venue to the dish. NOT NULL, and ON
    // DELETE RESTRICT: a venue without a source is an unsourced claim
    // about a real business, and a source that a venue still cites may
    // not be deleted out from under it.
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "restrict" }),
    // WHERE in the source the venue comes from. NOT NULL.
    sourceLocator: text("source_locator").notNull(),
    // 'open as of <date>', 'closed <year>', or 'status not checked'.
    // 'open as of <date>' only on a current primary source.
    status: text("status"),
    // The source for the status itself. This one stays NULLABLE and
    // stays ON DELETE SET NULL: the status check is a SECONDARY fact
    // about the venue, not the claim that ties it to the dish.
    statusSourceId: uuid("status_source_id").references(() => sources.id, {
      onDelete: "set null",
    }),
    statusCheckedAt: timestamp("status_checked_at", { withTimezone: true }),
    // The evidence tier of the venue row itself.
    //
    // The rule the owner set: 'documented' only where an S1 or an S2
    // source attests the row. The tier is stored rather than derived
    // because it is a JUDGEMENT about the row's sources, and a reader
    // asking "why is this Likely?" deserves the same answer every time.
    //
    // It mirrors dish_culture_items.confidence, so the reader has one
    // rule to apply rather than two.
    confidence: text("confidence"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    dishIdx: index("dish_venues_dish_idx").on(t.dishId),
    roleCheck: check(
      "dish_venues_role_check",
      sql`${t.role} IN ('credited_with','early_recorded','long_standing')`,
    ),
    confidenceCheck: check(
      "dish_venues_confidence_check",
      sql`${t.confidence} IS NULL OR ${t.confidence} IN ('documented','likely','unverified')`,
    ),
  }),
);

export const dishVenueTranslations = pgTable(
  "dish_venue_translations",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    venueId: uuid("venue_id")
      .notNull()
      .references(() => dishVenues.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    name: text("name").notNull(),
    nameGloss: text("name_gloss"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    venueIdx: index("dish_venue_translations_venue_idx").on(t.venueId),
    venueLocaleUnique: unique("dish_venue_translations_venue_id_locale_key").on(
      t.venueId,
      t.locale,
    ),
  }),
);

export const dishAnatomyParts = pgTable(
  "dish_anatomy_parts",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    // The marker's number, in the order the labels are listed.
    number: integer("number").notNull(),
    // The component. Only components from the record's sourced
    // ingredients and prepared components.
    componentRef: text("component_ref").notNull(),
    // The marker as the reader sees it: the English name, the Chinese
    // term it carries in the drawing, and one line on what the part
    // does. A numbered marker with no name is a diagram, not a
    // diagram that can be read.
    //
    // They are NULLABLE on purpose. The columns are added by a
    // migration that may not have been applied on every database yet,
    // and a NOT NULL column would make the ALTER TABLE fail on a
    // database that already has anatomy rows.
    //
    // The reader reads them ONLY when the columns are actually there:
    // it asks information_schema first, because the migration that
    // adds them may not have been applied yet, and a query that names
    // a missing column takes the WHOLE route down with it.
    label: text("label"),
    labelZh: text("label_zh"),
    whatItDoes: text("what_it_does"),
    // Percentage coordinates, so the marker is placed the same way at any
    // image size.
    xPct: numeric("x_pct", { precision: 5, scale: 2 }).notNull(),
    yPct: numeric("y_pct", { precision: 5, scale: 2 }).notNull(),
    citationId: uuid("citation_id").references(() => citations.id, {
      onDelete: "set null",
    }),
    /**
     * THE MEDIA'S `asset_version` AT THE MOMENT THIS PART WAS CONFIRMED.
     *
     * NULL on every part written before the illustration pipeline -- and
     * NULL MEANS APPROVED, because those parts were approved by the
     * editorial process that hand-authored the drawing. The alternative
     * is hiding the only live anatomy on the site.
     *
     * When it is set and it does NOT match its media's `asset_version`,
     * the part is STALE: it was confirmed against a DIFFERENT image and
     * must not be served.
     */
    assetVersion: text("asset_version"),
    /**
     * Has a reviewer confirmed this part against the CURRENT image?
     *
     *   NULL        -- approved (legacy; see above)
     *   'approved'  -- confirmed against this part's media
     *   'needs_review' -- the image was replaced, and this part's
     *                     coordinates have NOT been re-checked
     *
     * `needs_review` is set on the OLD parts when a new illustration is
     * approved. It is what stops a stale coordinate from rendering on
     * a new image.
     */
    reviewState: text("review_state").$type<
      "approved" | "needs_review" | null
    >(),
    /** Who re-confirmed this part. `text`, matching `edit_history.user_id`. */
    reviewedBy: text("reviewed_by"),
    /** When this part was last re-confirmed. */
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    dishIdx: index("dish_anatomy_parts_dish_idx").on(t.dishId),
    mediaIdx: index("dish_anatomy_parts_media_idx").on(t.mediaId),
    mediaNumberUnique: unique("dish_anatomy_parts_media_id_number_key").on(
      t.mediaId,
      t.number,
    ),
    // The depth route asks "which parts of this dish are still approved
    // for this image?" on every request, and the editor asks the same
    // question for the needs-review ones. The index covers it.
    reviewStateIdx: index("dish_anatomy_parts_review_state_idx").on(
      t.dishId,
      t.reviewState,
    ),
    // The review vocabulary is enforced by the DATABASE, not only by the
    // application. A typo in a review state is a part that the reader
    // path's filter would silently treat as "not approved" -- the part
    // would vanish with no error anywhere.
    reviewStateCheck: check(
      "dish_anatomy_parts_review_state_check",
      sql`${t.reviewState} IS NULL OR ${t.reviewState} IN ('approved','needs_review')`,
    ),
  }),
);

// =====================================================================
// THE JOURNEYS TABLES (GUS-243)
// =====================================================================
//
// The dish-depth tables above give a dish its CULTURE, ANATOMY and
// VENUES. These give its HISTORY the three things it could not hold:
// the dated trail of its name, the stories people tell about it, the
// line that says what the records do NOT show, the link to the next
// dish, and the one quotation a chapter may carry.
//
// The SPECIFICATION is
// .hermes/REPORTS/2026-11-28-JOURNEYS-PHASE0-BASELINE.md sections 5.1
// to 5.7 (branch docs/journeys-phase0-baseline, commit 3db8d913).
// They are in the SAME migration as the dish-depth tables because the
// owner ruled it so on 2026-11-29, and because both are the
// dish-DEEP structures behind one live-approval decision.

// ── The dated trail of a dish's name (Phase 0 §5.2) ───────────────────
//
// `dish_names` holds a name, a language and a script, but it has NO
// date column and no link to a journey beat. So the name trail cannot
// be dated, and a form cannot be tied to the record that witnesses it.
//
// A SIDE TABLE, because a name form is a per-language, per-date fact
// and the same form can recur. `dish_names` is not altered: names are
// review-only.
//
// `beatId` is what makes this a TRAIL rather than a list: each form
// points at the chapter that recorded it.
export const dishJourneyNameForms = pgTable(
  "dish_journey_name_forms",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    // The chapter that witnesses this form. NULL: the form is attested
    // by a source but not yet placed in the journey.
    beatId: uuid("beat_id").references(() => dishJourneyBeats.id, {
      onDelete: "set null",
    }),
    // The form itself, in the language and script it was recorded in.
    name: text("name").notNull(),
    language: text("language"),
    script: text("script"),
    // WHEN the form was in use, as the source states it.
    dateLabel: text("date_label"),
    datePrecision: text("date_precision"),
    // The record behind the form. The source is the attestation; the
    // locator is where in it. Both required (gus-244): a name form with
    // no record is a guess, and a cited source may not be deleted.
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "restrict" }),
    locator: text("locator").notNull(),
    // Anything the writer needs to say about the form.
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    dishIdx: index("dish_journey_name_forms_dish_idx").on(t.dishId),
    beatIdx: index("dish_journey_name_forms_beat_idx").on(t.beatId),
    // The same form may be recorded with different dates, so the date
    // is part of the key.
    formUnique: unique(
      "dish_journey_name_forms_dish_id_name_date_label_key",
    ).on(t.dishId, t.name, t.dateLabel),
  }),
);

// ── The attributed accounts people tell (Phase 0 §5.3) ────────────────
//
// Nothing in the schema distinguished an ATTRIBUTED ACCOUNT from a
// RECORD. `confidence` has no "disputed" value, and no field carried
// the attribution ("X's family says..."), which the standard requires.
//
// ONE STORY PER ROW, because the standard is explicit: where accounts
// conflict, the label is Disputed and EVERY account is shown. A single
// row could not hold two accounts.
export const journeyStoryStatus = ["told", "disputed"] as const;
export type JourneyStoryStatus = (typeof journeyStoryStatus)[number];

export const journeyAttributionKind = [
  "oral",
  "published",
  "secondary",
] as const;
export type JourneyAttributionKind = (typeof journeyAttributionKind)[number];

export const dishJourneyStories = pgTable(
  "dish_journey_stories",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    // The story, in the story-teller's terms.
    claim: text("claim").notNull(),
    // Who tells it: "X's family", "a 1920s guidebook".
    attributedTo: text("attributed_to"),
    // oral | published | secondary — how the account reaches us.
    attributionKind: text("attribution_kind").$type<JourneyAttributionKind>(),
    // told | disputed. 'disputed' means the accounts conflict and every
    // one of them is shown, with no winner.
    status: text("status")
      .notNull()
      .default("told")
      .$type<JourneyStoryStatus>(),
    // The record behind the account.
    // Required (gus-244): a story is an attributed account, so it needs
    // the record that carries it, and a cited source may not be deleted.
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "restrict" }),
    locator: text("locator").notNull(),
    // The chapter this story belongs under.
    beatId: uuid("beat_id").references(() => dishJourneyBeats.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    dishIdx: index("dish_journey_stories_dish_idx").on(t.dishId),
    beatIdx: index("dish_journey_stories_beat_idx").on(t.beatId),
    statusCheck: check(
      "dish_journey_stories_status_check",
      sql`${t.status} IN ('told','disputed')`,
    ),
    attributionKindCheck: check(
      "dish_journey_stories_attribution_kind_check",
      sql`${t.attributionKind} IS NULL OR ${t.attributionKind} IN ('oral','published','secondary')`,
    ),
  }),
);

// ── The gap line (Phase 0 §5.4) ───────────────────────────────────────
//
// There was NO gaps table anywhere in the schema: a search of
// information_schema for any column named like '%gap%' across the whole
// public schema returned zero rows. `agent.gaps` is a field in the
// Atlas RECORD JSON — the agent's working file — and not in the
// database. So the gap line, which the standard wants rendered on
// every journey, had nowhere to live.
//
// `lookedWhere` is what makes the line honest rather than a shrug: it
// says WHERE the records were searched, not merely that something is
// missing.
export const journeyGapStatus = ["open", "contributed", "closed"] as const;
export type JourneyGapStatus = (typeof journeyGapStatus)[number];

export const dishJourneyGaps = pgTable(
  "dish_journey_gaps",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    // What the records do not show.
    gap: text("gap").notNull(),
    // Where the search was done.
    lookedWhere: text("looked_where").notNull(),
    // When the search was done.
    lookedWhen: date("looked_when"),
    // open | contributed | closed.
    status: text("status").notNull().default("open").$type<JourneyGapStatus>(),
    // The "contribute a source" link.
    contributionUrl: text("contribution_url"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    dishIdx: index("dish_journey_gaps_dish_idx").on(t.dishId),
    statusCheck: check(
      "dish_journey_gaps_status_check",
      sql`${t.status} IN ('open','contributed','closed')`,
    ),
  }),
);

// ── The continue link (Phase 0 §5.5) ──────────────────────────────────
//
// `dish_journey_movements` links beat to beat WITHIN one dish. There
// was no way to link a chapter to ANOTHER DISH's History section.
//
// `dish_relations` is a DIFFERENT thing (resemblance/influence/variant
// between dishes) and reusing it would conflate "these two dishes are
// related" with "this chapter's record continues in that dish's
// journey", which are different claims with different evidence.
//
// THE ASYMMETRY WITH dish_journey_movements IS DELIBERATE. A
// continuation is a POINTER FOR THE READER, so it can point at a dish
// without a specific target beat. A movement is a CLAIM ABOUT
// TRANSMISSION, so it needs both ends and a source.
export const dishJourneyContinues = pgTable(
  "dish_journey_continues",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    // The chapter the reader is on.
    fromBeatId: uuid("from_beat_id")
      .notNull()
      .references(() => dishJourneyBeats.id, { onDelete: "cascade" }),
    // The dish whose History the chapter continues into.
    toDishId: uuid("to_dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    // The exact chapter, when the continuation is that specific.
    toBeatId: uuid("to_beat_id").references(() => dishJourneyBeats.id, {
      onDelete: "set null",
    }),
    // "continues in Ketchup → How it travelled".
    label: text("label"),
    // The record behind the continuation.
    sourceId: uuid("source_id").references(() => sources.id, {
      onDelete: "set null",
    }),
    locator: text("locator"),
    // The same four values the journey's confidence uses.
    confidence: text("confidence").$type<JourneyConfidence>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    fromBeatIdx: index("dish_journey_continues_from_beat_idx").on(t.fromBeatId),
    toDishIdx: index("dish_journey_continues_to_dish_idx").on(t.toDishId),
    confidenceCheck: check(
      "dish_journey_continues_confidence_check",
      sql`${t.confidence} IS NULL OR ${t.confidence} IN ('documented','likely','possible','parallel')`,
    ),
  }),
);

// ── The one quotation a chapter may carry (Phase 0 §5.6) ──────────────
//
// THE DECISION OF RECORD (owner, 2026-11-28):
//
//   * Sources allowed: PRIMARY RECORDS ONLY — cookbooks, menus,
//     registers, letters — PUBLISHED BEFORE 1900.
//   * If the author is named, they must have DIED MORE THAN 70 YEARS
//     AGO.
//   * Also allowed: records marked Public Domain Mark or CC0 by the
//     holding institution.
//   * NEVER: a modern book, article, paper, website or interview — not
//     even one line.
//   * Length: at most 25 WORDS per quote, and at most ONE quote per
//     chapter.
//   * Presentation: keep the original language and spelling; add a
//     short English gloss in our own words, plus title, year and page.
//   * Verification: read the quote OFF THE PAGE IMAGE, not just the
//     machine-read text, and string-match it against the captured text.
//     If it does not match, do not use it.
//   * Display: mark it visibly as a quote and credit the source.
//   * The verifier agent checks every quote.
//   * The originality check exempts marked quotes ONLY, nothing else.
//
// `sourceId` is NOT NULL and ON DELETE RESTRICT, unlike the other
// journeys tables: a quotation without a source is not a quotation, and
// a source row that a published quotation cites may not be deleted out
// from under it.
//
// `wordCount <= 25` is a CHECK so the budget cannot be exceeded by a
// writer who does not count.
//
// `verifiedAgainstImage` carries "read the quote off the page image"
// into the database.
//
// THE VERIFICATION CAVEAT, ON THE RECORD (Phase 0, 2026-11-28): the
// nasi goreng chapter 1 records that the OCR of that page image is
// corrupt, and chapter 4 that the OCR interleaves numbers and prices.
// A strict byte-match against the provider's OCR text would fail for
// exactly the archival pages the standard cares about. The workable
// reading — and the one to implement — is that the quote must match
// the PAGE IMAGE, read by eye or by an OCR pass over the image, and the
// string-match runs against THAT captured text, not against the
// provider's own text layer.
export const dishJourneyQuotes = pgTable(
  "dish_journey_quotes",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    // The chapter the quotation belongs to.
    beatId: uuid("beat_id")
      .notNull()
      .references(() => dishJourneyBeats.id, { onDelete: "cascade" }),
    // The record the quotation is taken from. NOT NULL, ON DELETE
    // RESTRICT: a published quotation must keep its source.
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "restrict" }),
    // The quotation, verbatim, in its original language and spelling.
    quoteText: text("quote_text").notNull(),
    // The word count, CHECKed. The 25-word budget is a rule of the
    // standard, so the database enforces it.
    wordCount: integer("word_count").notNull(),
    language: text("language"),
    // A short English gloss, in our own words.
    gloss: text("gloss"),
    // The title of the record.
    title: text("title"),
    // The year of the record.
    year: integer("year"),
    // The page, or the locator within the record.
    page: text("page"),
    // Public Domain Mark | CC0 | CC BY. The standard bans NC, ND and
    // BY-SA, and this column records what the holding institution
    // actually said.
    rightsStatement: text("rights_statement"),
    // Whether the quote was read off the page image and matched against
    // the captured text. False means it has NOT been verified that way.
    verifiedAgainstImage: boolean("verified_against_image")
      .notNull()
      .default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    // At most one quotation per chapter, enforced by the index.
    onePerBeat: unique("dish_journey_quotes_one_per_beat").on(t.beatId),
    sourceIdx: index("dish_journey_quotes_source_idx").on(t.sourceId),
    wordCountCheck: check(
      "dish_journey_quotes_word_count_check",
      sql`${t.wordCount} > 0 AND ${t.wordCount} <= 25`,
    ),
    yearCheck: check(
      "dish_journey_quotes_year_check",
      sql`${t.year} IS NULL OR ${t.year} < 1900`,
    ),
  }),
);

// =====================================================================
// THE ANATOMY ILLUSTRATION JOBS (Phase C)
// =====================================================================
//
// ONE ROW PER GENERATION ATTEMPT for one (dish, preparation, brief
// revision). The row IS the idempotency key: the UNIQUE constraint on
// (dish_id, preparation_key, brief_revision_hash) is what stops a retry,
// a double-click or a web rebuild from paying for a second identical
// MiniMax call.
//
// WHY A JOB GETS ITS OWN TABLE
// -----------------------------
// A failed generation has NO media row to hang state on, and the states
// that matter most to an editor are exactly the ones with no asset:
// "the quota was exhausted", "the API refused", "the editor rejected
// it". Putting the job on `media` would mean a failed attempt could not
// be recorded at all.
//
// IT IS NOT A ROW IN `gus_migrations_applied`
// ------------------------------------------
// That table is the index of the MIGRATION chain: one row per SQL file,
// written by the apply procedure. It is a RECORD, not a mechanism. This
// table is the opposite -- it is MECHANISM: the runner reads it to
// decide whether a brief has already been generated.
//
// `approved_media_id` IS THE READER'S ASSET
// ------------------------------------------
// It is changed ONLY by an explicit approval, never by a generation. That
// is what makes "a failed replacement retains the last approved asset"
// true BY CONSTRUCTION rather than by a careful code path.

export const anatomyIllustrationJobStatus = [
  "pending",
  "generating",
  "succeeded",
  "failed",
  "rejected",
  "superseded",
] as const;
export type AnatomyIllustrationJobStatus =
  (typeof anatomyIllustrationJobStatus)[number];

/**
 * THE BRIEF OF AN UPLOADED PLATE.
 *
 * A plate that was drawn OUTSIDE the pipeline does not have an
 * editorial brief in the prompt sense: there was no prompt to send.
 * What it has is a record of WHAT WAS UPLOADED and under which
 * preparation it was uploaded.
 *
 * It is a distinct shape rather than a partial `AnatomyIllustrationBrief`
 * because a partial brief would claim fields the editor never filled
 * in -- and a brief with empty required fields is a brief that says
 * something untrue.
 */
export interface AnatomyIllustrationUploadBrief {
  /** This plate was brought in, not generated here. */
  uploaded: true;
  /** The preparation of the dish it illustrates. */
  preparationKey: string;
  /** The plain-language scope sentence, if one was given. */
  scopeCaption: string;
  /** The aspect ratio the plate was made at. */
  aspectRatio: string;
}

/** The seven editorial fields of an illustration brief. */
export interface AnatomyIllustrationBrief {
  /** The precise preparation and locality. */
  preparation: string;
  /** The moment the dish is served. */
  servingMoment: string;
  /** The bowl, plate, basket or pan it is in. */
  vessel: string;
  /** The viewpoint -- overhead, three-quarter, from the side. */
  angle: string;
  /** What the reader can point at. */
  visibleComponents: string[];
  /** What must NOT appear. */
  exclusions: string[];
  /**
   * The plain-language scope sentence.
   *
   * It is NOT part of the brief's HASH: it is a caption, not an image
   * input, so re-captioning must not cost a regeneration.
   */
  scopeCaption: string;
  /** The aspect ratio MiniMax was asked for. */
  aspectRatio: string;
}

export const anatomyIllustrationJobs = pgTable(
  "anatomy_illustration_jobs",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    // The dish the illustration is FOR.
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    // WHICH preparation is being illustrated. A dish may have more than
    // one preparation illustrated over time, and each is its own stream.
    preparationKey: text("preparation_key").notNull(),
    // THE IDEMPOTENCY KEY. The sha256 of the canonical brief -- the
    // fields that change the IMAGE.
    briefRevisionHash: text("brief_revision_hash").notNull(),
    // THE BRIEF AS SUBMITTED. This is where an unsaved, not-yet-
    // generated brief lives: the job row is created by the brief save
    // with status 'pending', so the brief has a home from the moment
    // the editor types it.
    brief: jsonb("brief")
      .$type<AnatomyIllustrationBrief | AnatomyIllustrationUploadBrief>()
      .notNull(),
    // The job's state. 'succeeded' is the only state that means there
    // is an asset.
    status: text("status").$type<AnatomyIllustrationJobStatus>().notNull(),
    // The generation facts, recorded so a reader (and a future auditor)
    // can see exactly how the image was made.
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    // The EXACT prompt that was sent. It is the editorial decision, and
    // it must be reproducible and reviewable.
    prompt: text("prompt").notNull(),
    // The sha256 of the prompt, kept next to the prompt itself.
    promptRevision: text("prompt_revision").notNull(),
    // The aspect ratio MiniMax was asked for. It is part of the brief,
    // so it is part of the idempotency key.
    aspectRatio: text("aspect_ratio").notNull(),
    // The asset this job PRODUCED. NULL until the call succeeds.
    assetMediaId: uuid("asset_media_id").references(() => media.id, {
      onDelete: "set null",
    }),
    // The asset the READER SEES. Changed ONLY by an explicit approval.
    approvedMediaId: uuid("approved_media_id").references(() => media.id, {
      onDelete: "set null",
    }),
    // Why the last attempt failed. NULL on success.
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    // How many times a generation was ATTEMPTED for this brief.
    attemptCount: integer("attempt_count").notNull().default(0),
    // Who started the job.
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    // THE IDEMPOTENCY KEY. One job per (dish, preparation, brief
    // revision). This is a UNIQUE constraint and not a plain index,
    // because the runner RELIES on it: a second request for the same
    // brief must find the existing row rather than create a second one.
    idempotencyIdx: uniqueIndex("anatomy_illustration_jobs_idempotency_idx").on(
      t.dishId,
      t.preparationKey,
      t.briefRevisionHash,
    ),
    // The job's stream for one dish.
    dishIdx: index("anatomy_illustration_jobs_dish_idx").on(t.dishId),
    // The job's stream for one dish and preparation, newest first.
    streamIdx: index("anatomy_illustration_jobs_stream_idx").on(
      t.dishId,
      t.preparationKey,
      t.createdAt.desc(),
    ),
    // NO separate index on `approved_media_id`. The reader path looks an
    // approved asset up by `dish_id` and then filters on
    // `approved_media_id IS NOT NULL`, and `anatomy_illustration_jobs_dish_idx`
    // already covers that lookup. A second index over the same rows
    // would be a second thing the migration has to create and the schema
    // has to declare -- and a drift between the two is exactly the kind
    // of thing that only shows up in production.
  }),
);

// =====================================================================
// EDIT HISTORY
// =====================================================================

export const editAction = [
  "create",
  "update",
  "archive",
  "restore",
  "flag",
  "review",
] as const;
export type EditAction = (typeof editAction)[number];

export const editHistory = pgTable(
  "edit_history",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    userId: text("user_id"),
    targetType: text("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    action: text("action").$type<EditAction>().notNull(),
    diff: jsonb("diff"),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    targetIdx: index("edit_history_target_idx").on(t.targetType, t.targetId),
    userIdx: index("edit_history_user_idx").on(t.userId),
    createdIdx: index("edit_history_created_at_idx").on(t.createdAt),
  }),
);

// =====================================================================
// BUNDLE LEDGER
// =====================================================================
//
// The audit trail of DISH DEPTH BUNDLES that have been applied.
//
// A bundle is a declarative file (YAML) carrying the whole depth record
// of one dish: its sources, its journey, its anatomy, its venues, its
// places. `scripts/gustale-import` applies a bundle as ONE transaction,
// and this table records that it happened.
//
// It is deliberately NOT a row in `public.gus_migrations_applied`. That
// ledger is the index of the MIGRATION chain -- one row per SQL file,
// written by the apply procedure, with the file's checksum, and checked
// bidirectionally by `scripts/check-live-ledger.py`. A bundle is DATA,
// not a migration: it is applied many times over a dish's life, each
// time with its own content. Putting bundle rows in the migration
// ledger would break that check, because the ledger's rule is exactly
// one row per FILE and a bundle has no file in `db/migrations/`.
//
// ONE ROW PER APPLY, NOT ONE ROW PER CONTENT
// -----------------------------------------
// The obvious design -- `bundle_sha256` as the primary key -- is wrong,
// and it is worth recording why, because it looks right.
//
// With the hash as the key, "has this exact content ever been applied?"
// is one lookup. But the importer needs "IS THE DATABASE CURRENTLY AT
// THIS CONTENT?", and those are different questions. Content A applied,
// then edited to B and applied, then reverted to A: a hash-keyed ledger
// says "already applied, no-op" while the database is actually at B,
// and the revert silently never happens. And after a fix to the
// importer, the same bytes SHOULD be able to re-apply and produce
// different rows -- a hash primary key refuses to record that at all.
//
// So the key is a surrogate `id`: one row per APPLY. `bundleSha256` is
// an ordinary indexed column, and `bundleKey` is the bundle's identity
// ACROSS EDITS (it does not change when the content does). "The current
// state of this bundle" is the latest non-superseded successful apply
// for its `bundleKey`.
//
// The importer decides "is this a no-op?" by computing the dry-run
// delta against the CURRENT state and checking that every count is
// zero. `rowDeltas` is a SUMMARY of what an apply did; it is NOT that
// test.
//
// `dishSlug` and `dishId` are plain values with NO foreign key on
// purpose. A bundle can be applied before the dish row exists (the
// importer creates the dish if the bundle declares it), and
// `dishes.slug` is a MUTABLE column, so a renamed or merged dish must
// not stop the audit trail recording history.

export const bundlesApplied = pgTable(
  "gus_bundles_applied",
  {
    // ONE ROW PER APPLY. The surrogate key, deliberately NOT the content
    // hash: the same content may legitimately be applied again after an
    // intervening change (A -> B -> A), or after a fix to the importer.
    // A hash primary key would refuse to record the second apply.
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    // The content hash of the bundle file's bytes, lower-case hex. It is
    // indexed, because "has this exact content been applied?" is a
    // common question.
    bundleSha256: text("bundle_sha256").notNull(),
    // The bundle's identity ACROSS EDITS. It does not change when the
    // content does.
    bundleKey: text("bundle_key").notNull(),
    // The dish the bundle was applied to. The slug is the one the bundle
    // DECLARED; the id is the dish's uuid if it could be resolved.
    // NEITHER IS A FOREIGN KEY: the importer may create the dish in the
    // same transaction, and `dishes.slug` is a mutable column, so a
    // renamed or merged dish must not stop the audit trail recording.
    dishSlug: text("dish_slug").notNull(),
    dishId: uuid("dish_id"),
    // Where the bundle file was when it was applied. Informational only:
    // the same content is the same bundle wherever the file lives.
    bundlePath: text("bundle_path").notNull(),
    // The version of `scripts/gustale-import` that applied it.
    importerVersion: text("importer_version").notNull(),
    // When it was applied.
    appliedAt: timestamp("applied_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // Who applied it.
    appliedBy: text("applied_by").notNull(),
    // The PR that carried the bundle, when it was applied through one.
    prNumber: integer("pr_number"),
    // What the apply DID, as JSON: one entry per table, with
    // inserted/updated/deleted counts. This is a SUMMARY and it is NOT
    // the idempotence test -- a correct re-apply produces zero deltas,
    // which would not match the first apply's counts. The importer
    // decides "is this a no-op?" by computing the KEYED dry-run diff
    // against the CURRENT state. A COUNT is not enough: an apply can
    // rewrite rows without changing any count.
    rowDeltas: jsonb("row_deltas").notNull().default(sql`'{}'::jsonb`),
    // The apply that REPLACED this one, when a later apply of the same
    // `bundle_key` took over. The pointer runs OLD -> NEW: this row
    // holds the newer apply's `id`, and the newest apply holds NULL.
    // NULL for the latest apply.
    supersededBy: uuid("superseded_by"),
  },
  (t) => ({
    sha256Idx: index("gus_bundles_applied_sha256_idx").on(t.bundleSha256),
    bundleKeyIdx: index("gus_bundles_applied_bundle_key_idx").on(t.bundleKey),
    dishSlugIdx: index("gus_bundles_applied_dish_slug_idx").on(t.dishSlug),
    // The bundle's CURRENT state: the latest non-superseded apply for a
    // given bundle_key. A partial index, so it stays small.
    currentIdx: index("gus_bundles_applied_current_idx")
      .on(t.bundleKey)
      .where(sql`${t.supersededBy} is null`),
  }),
);

// =====================================================================
// COMMUNITY
// =====================================================================

export const watchList = pgTable(
  "watch_list",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    userId: text("user_id").notNull(),
    targetType: text("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    notifyOnEdit: boolean("notify_on_edit").notNull().default(true),
    addedAt: timestamp("added_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    naturalKey: unique("watch_list_natural_key").on(
      t.userId,
      t.targetType,
      t.targetId,
    ),
  }),
);

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    userId: text("user_id").notNull(),
    targetType: text("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    parentCommentId: uuid("parent_comment_id"),
    body: text("body").notNull(),
    isHidden: boolean("is_hidden").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    targetIdx: index("comments_target_idx").on(t.targetType, t.targetId),
  }),
);

export const contentPermissions = pgTable("content_permissions", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  userId: text("user_id").notNull(),
  targetType: text("target_type").notNull(),
  targetId: uuid("target_id").notNull(),
  canEdit: boolean("can_edit").notNull().default(false),
  canDelete: boolean("can_delete").notNull().default(false),
  canModerate: boolean("can_moderate").notNull().default(false),
  grantedBy: text("granted_by"),
  grantedAt: timestamp("granted_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const expertCredentials = pgTable("expert_credentials", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  userId: text("user_id").notNull(),
  field: text("field").notNull(),
  description: text("description").notNull(),
  evidenceUrl: text("evidence_url"),
  verifiedBy: text("verified_by"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// =====================================================================
// MEDIA
// =====================================================================

export const media = pgTable("media", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  storageKey: text("storage_key").notNull(),
  mimeType: text("mime_type").notNull(),
  byteSize: integer("byte_size").notNull(),
  width: integer("width"),
  height: integer("height"),
  durationSeconds: integer("duration_seconds"),
  altText: text("alt_text"),
  credit: text("credit"),
  license: text("license"),
  /**
   * The rights provenance of an ARCHIVAL SCAN.
   *
   * `credit` and `license` above cannot hold it: `license` is a free-text
   * label ("CC BY-SA 4.0", "Public domain") rather than a URI, and `credit`
   * is a sentence with the author, the work, the source and the institution
   * mashed into one string.
   *
   * RESEARCH-SOURCES.md §7 requires four distinct facts for a scan: the
   * rights URI, the item page, the holding institution, and the credit
   * line. These four columns are them. They are nullable, because a cover
   * is not an archival scan: the allowlist (Public Domain Mark 1.0, CC0 1.0,
   * CC BY and CC BY-SA, any version) and the banlist (NC, ND) are enforced by
   * the Atlas writer's `check_atlas.py`, which can tell a scan from a cover
   * -- a database CHECK cannot, and a CHECK would refuse the many covers
   * licensed CC BY-SA.
   *
   * BY-SA joined the allowlist on 2026-11-24 by the owner's ruling, on
   * condition that the scan is shown unmodified: resizing and format
   * conversion are allowed, cropping, retouching and overlays are not.
   */
  rightsStatement: text("rights_statement"),
  sourceUrl: text("source_url"),
  holdingInstitution: text("holding_institution"),
  rightsCredit: text("rights_credit"),
  /**
   * The transformations applied to a BY-SA scan, and its share-alike term.
   *
   * Migration 0070 added the four provenance facts but not these two. They
   * are what make a BY-SA scan lawful to show: the owner's ruling of
   * 2026-11-24 allows resizing and format conversion and refuses cropping,
   * retouching and overlays, so the site has to record WHICH of the allowed
   * transformations it performed. The share-alike obligation is the
   * condition of the licence and has to travel with the image, not live
   * only in the research record.
   *
   * `rights_transformations` is one of: `none`, `resize`,
   * `resize-and-format-conversion`, or `format-conversion` when the
   * source was re-encoded at the same dimensions. It is null for a scan that is not
   * BY-SA, and for a cover photograph (a cover is not a scan).
   */
  rightsTransformations: text("rights_transformations"),
  rightsShareAlike: text("rights_share_alike"),
  /**
   * Pre-rendered derivative variants for fast delivery.
   *
   * JSONB shape: `{"<width>": "<storageKey>"}`, e.g.
   *   `{"800": "dishes/foo/cover-800w.webp", "1536": "dishes/foo/cover-1536w.webp"}`
   *
   * The width string keys are nominal ("800", "1536") and used directly as
   * `<img srcset>` width descriptors by the front-end. Values are storage
   * keys in the `gustale-public` bucket (or `gustale-media` for pre-migration
   * rows — the route that resolves them does the bucket lookup).
   *
   * Rows without variants fall back to the `storageKey` field, which
   * represents the original (typically the master JPG).
   */
  variants: jsonb("variants")
    .$type<Record<string, string>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  /**
   * The DIGEST OF THE MASTER BYTES.
   *
   * For a normal asset this is NULL. For an AI ILLUSTRATION it is the
   * sha256 of the master file, and EVERY responsive derivative of that
   * master shares it -- so an annotation's `asset_version` names the
   * image it was measured against regardless of which width it was
   * measured on.
   *
   * It is what makes "this annotation was confirmed against a DIFFERENT
   * image" detectable. See `dish_anatomy_parts.asset_version`.
   */
  assetVersion: text("asset_version"),
  /**
   * The PLAIN-LANGUAGE SCOPE SENTENCE -- what this image shows and what
   * it does NOT establish.
   *
   * NULL for every asset that is not an AI illustration. For one, it is
   * the sentence the reader sees beside the picture, and it must say
   * that the picture is an illustration and not evidence for a
   * historical or venue claim.
   */
  scopeCaption: text("scope_caption"),
  /**
   * HOW AN AI ILLUSTRATION WAS MADE.
   *
   * NULL for every asset that is not an AI illustration -- so its
   * presence IS the "is this an AI illustration?" answer.
   *
   * Shape:
   *   {"provider":"minimax","model":"image-01","generatedAt":"2026-…",
   *    "promptRevision":"<sha256>","masterKey":"<minio key>","brief":{…}}
   *
   * `masterKey` is the PRIVATE-bucket key of the master. The master is
   * NOT the row's `storage_key`: that points at the largest PUBLIC
   * derivative, because the reader route builds `/media/<storage_key>`
   * and a private-bucket key there would 404 for every reader.
   */
  provenance: jsonb("provenance").$type<{
    provider: string;
    model: string;
    generatedAt: string;
    promptRevision: string;
    masterKey: string;
    brief?: Record<string, unknown>;
    /**
     * WHERE THE PLATE CAME FROM.
     *
     * "generated" (the default, absent) means a provider was asked
     * for it. "upload" means an editor uploaded a plate that was made
     * elsewhere. The two are told apart by this field so an auditor
     * can see which rows were drawn by a model and which were brought
     * in by hand.
     */
    source?: "generated" | "upload";
    /** When an uploaded plate was brought in. */
    uploadedAt?: string;
  } | null>(),
  /**
   * Is this asset an AI-GENERATED ILLUSTRATION?
   *
   * NOT the same as `credit` mentioning an AI, and NOT the same as
   * `provenance` being present -- this is the explicit flag the reader
   * path branches on. It defaults to false so every existing row is
   * false without being touched.
   */
  isAiIllustration: boolean("is_ai_illustration").notNull().default(false),
  uploadedBy: text("uploaded_by"),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const mediaAttachments = pgTable(
  "media_attachments",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    role: text("role").notNull().default("gallery"),
    position: integer("position").notNull().default(0),
    attachedAt: timestamp("attached_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    targetIdx: index("media_attachments_target_idx").on(
      t.targetType,
      t.targetId,
    ),
    // The archival-cover trigger on `media` looks attachments up by
    // (media_id, role). Without this index that lookup is a Seq Scan on
    // every UPDATE that changes a media row's scan-ness. The index is
    // created by db/migrations/0072_media_rights_declarations.sql; this
    // entry is the schema's side of the same fact.
    mediaRoleIdx: index("media_attachments_media_role_idx").on(
      t.mediaId,
      t.role,
    ),
  }),
);

// =====================================================================
// FOOD GEOGRAPHY (Phase 2A)
// =====================================================================
//
// A flexible, multi-faceted geography layer for dishes. Phase 2A is
// metadata-first: geometry is NOT stored in the database. Region polygons
// live in versioned GeoJSON files (e.g.
// apps/web/public/data/regions/the-levant.geojson) authored via the QGIS
// workflow documented at docs/gis-workflow.md.
//
// food_regions     → culinary / cultural / historical regions (polygons
//                    referenced by file path, not stored as PostGIS).
// dish_regions     → join table describing a dish's relationship to a
//                    region (origin, variation, diaspora, ...).
// dish_locations   → multiple, typed point locations per dish (origin,
//                    popularity, variation, ...).
// *_sources        → join tables to the existing `sources` table so
//                    citations remain first-class and reusable.
//
// Phase 2A deliberately does NOT enforce a partial unique index on
// `is_primary` per (dish, relationship_type) — that rule will live in
// service/admin logic in Phase 2D.

export const foodRegionType = [
  "culinary",
  "cultural",
  "geographic",
  "historical",
  "diaspora",
  "trade_route",
  "ingredient_zone",
] as const;
export type FoodRegionType = (typeof foodRegionType)[number];

export const foodRegionStatus = [
  "draft",
  "reviewed",
  "published",
  "deprecated",
] as const;
export type FoodRegionStatus = (typeof foodRegionStatus)[number];

export const foodRegions = pgTable(
  "food_regions",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    type: text("type").$type<FoodRegionType>().notNull(),
    status: text("status").$type<FoodRegionStatus>().notNull().default("draft"),
    description: text("description"),
    countryCodes: text("country_codes").array(),
    geojsonPath: text("geojson_path").notNull(),
    bbox: jsonb("bbox"),
    centroidLatitude: numeric("centroid_latitude"),
    centroidLongitude: numeric("centroid_longitude"),
    parentRegionId: uuid("parent_region_id").references(
      (): any => foodRegions.id,
      { onDelete: "set null" },
    ),
    confidence: integer("confidence"),
    sourceNotes: text("source_notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    typeIdx: index("food_regions_type_idx").on(t.type),
    statusIdx: index("food_regions_status_idx").on(t.status),
  }),
);

export const dishRegionRelationshipType = [
  "origin",
  "core_region",
  "variation_region",
  "popularity_region",
  "diaspora_region",
  "disputed_origin",
  "ingredient_origin",
  "historical_spread",
] as const;
export type DishRegionRelationshipType =
  (typeof dishRegionRelationshipType)[number];

export const dishRegions = pgTable(
  "dish_regions",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    regionId: uuid("region_id")
      .notNull()
      .references(() => foodRegions.id, { onDelete: "cascade" }),
    relationshipType: text("relationship_type")
      .$type<DishRegionRelationshipType>()
      .notNull(),
    confidence: integer("confidence"),
    isPrimary: boolean("is_primary").notNull().default(false),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    compositeUnique: unique("dish_regions_dish_region_type_unique").on(
      t.dishId,
      t.regionId,
      t.relationshipType,
    ),
    dishIdx: index("dish_regions_dish_id_idx").on(t.dishId),
    regionIdx: index("dish_regions_region_id_idx").on(t.regionId),
    typeIdx: index("dish_regions_relationship_type_idx").on(t.relationshipType),
  }),
);

export const dishLocationType = [
  "origin_point",
  "representative_point",
  "popularity_point",
  "variation_point",
  "diaspora_point",
  "market_point",
] as const;
export type DishLocationType = (typeof dishLocationType)[number];

export const dishLocations = pgTable(
  "dish_locations",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    locationType: text("location_type").$type<DishLocationType>().notNull(),
    latitude: numeric("latitude").notNull(),
    longitude: numeric("longitude").notNull(),
    label: text("label"),
    countryCode: text("country_code"),
    adminRegion: text("admin_region"),
    confidence: integer("confidence"),
    isPrimary: boolean("is_primary").notNull().default(false),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    dishIdx: index("dish_locations_dish_id_idx").on(t.dishId),
    typeIdx: index("dish_locations_location_type_idx").on(t.locationType),
    countryIdx: index("dish_locations_country_code_idx").on(t.countryCode),
  }),
);

// -- Source junction tables -------------------------------------------------
// Each links a record to the canonical `sources` table via composite primary
// keys. Cascade on delete matches the rest of the project (e.g.
// ingredientTranslations, mediaAttachments).

export const foodRegionSources = pgTable(
  "food_region_sources",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    regionId: uuid("region_id")
      .notNull()
      .references(() => foodRegions.id, { onDelete: "cascade" }),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
  },
  (t) => ({
    naturalKey: unique("food_region_sources_natural_key").on(
      t.regionId,
      t.sourceId,
    ),
  }),
);

export const dishRegionSources = pgTable(
  "dish_region_sources",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    regionId: uuid("region_id")
      .notNull()
      .references(() => foodRegions.id, { onDelete: "cascade" }),
    relationshipType: text("relationship_type")
      .$type<DishRegionRelationshipType>()
      .notNull(),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
  },
  (t) => ({
    naturalKey: unique("dish_region_sources_natural_key").on(
      t.dishId,
      t.regionId,
      t.relationshipType,
      t.sourceId,
    ),
    sourceIdx: index("dish_region_sources_source_id_idx").on(t.sourceId),
  }),
);

export const dishLocationSources = pgTable(
  "dish_location_sources",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    locationId: uuid("location_id")
      .notNull()
      .references(() => dishLocations.id, { onDelete: "cascade" }),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
  },
  (t) => ({
    naturalKey: unique("dish_location_sources_natural_key").on(
      t.locationId,
      t.sourceId,
    ),
  }),
);

// GUS-224 Option B — the derived relation views.
//
// dish_relations_symmetric emits each ACTIVE relation, plus its INVERSE for
// SYMMETRIC types only. For a directional type (ancestor, diaspora) the
// inverse is NOT a valid assertion — emitting it would recreate exactly the
// contradiction the Option B migration removed.
//
// dish_relations_public is the public read path: active rows only, with
// quarantined rows excluded.

const relationViewColumns = {
  sourceRowId: uuid("source_row_id").notNull(),
  fromDishId: uuid("from_dish_id").notNull(),
  toDishId: uuid("to_dish_id").notNull(),
  relationTypeId: uuid("relation_type_id").notNull(),
  relationType: text("relation_type").notNull(),
  isSymmetric: boolean("is_symmetric").notNull(),
  reason: text("reason"),
  strength: integer("strength").notNull(),
  status: text("status").notNull(),
  quarantineNote: text("quarantine_note"),
};

export const dishRelationsSymmetric = pgView(
  "dish_relations_symmetric",
  relationViewColumns,
).existing();

export const dishRelationsPublic = pgView(
  "dish_relations_public",
  relationViewColumns,
).existing();

// Admin view: active + quarantined rows, with the quarantine note.
// Quarantined rows are excluded from the PUBLIC view only.
export const dishRelationsAdmin = pgView(
  "dish_relations_admin",
  relationViewColumns,
).existing();

// =====================================================================
// ADR-004 — THE SHARED CULINARY ATLAS
// =====================================================================
//
// Three concepts, kept separate in storage, in the API, in the editor, in
// search, on the maps and in what the public is shown:
//
//   PLACES & TRADITIONS   dish_place_associations
//   FOOD FAMILIES         dish_families / dish_techniques / dish_courses /
//                         ingredient_categories / dish_contexts
//   HISTORY & CONNECTIONS statements / dish_relations / claim_dates
//
// The rule that decides every ambiguous case: association is not ownership,
// shared heritage is not shared invention, similarity is not descent, and
// earliest documentation is not a birthplace.

// ── The three evidence axes ───────────────────────────────────────────
//
// Deliberately THREE columns and not one overloaded field.
//
//   evidence_status   how well evidenced the claim is
//   dispute_state     whether competing accounts exist
//   research_outcome  what the research found
//
// `statements.status` (publication/moderation) and `statements.claim_class`
// (epistemic kind) keep their existing ADR-002 meanings, and the database
// still refuses a direct UPDATE of `status`.

export const evidenceStatus = [
  "unevidenced",
  "research_pending",
  "provisional",
  "evidenced",
] as const;
export type EvidenceStatus = (typeof evidenceStatus)[number];

export const disputeState = ["disputed", "unresolved"] as const;
export type DisputeState = (typeof disputeState)[number];

export const researchOutcome = ["completed", "inconclusive"] as const;
export type ResearchOutcome = (typeof researchOutcome)[number];

// ── D6: claim_dates ───────────────────────────────────────────────────
//
// A date qualifies a SPECIFIC claim, never a dish as a whole. The
// machine-readable value and the human-readable expression are both
// stored, because neither is derivable from the other: "before the
// thirteenth century" has no year, and "c. 1800" is not "1800".

export const claimDateKind = [
  "surviving_record",
  "proposed_emergence",
  "introduction",
  "adaptation",
] as const;
export type ClaimDateKind = (typeof claimDateKind)[number];

export const datePrecision = [
  "exact",
  "approximate",
  "bounded",
  "open",
] as const;
export type DatePrecision = (typeof datePrecision)[number];

export const claimDates = pgTable(
  "claim_dates",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    statementId: uuid("statement_id").references(() => statements.id, {
      onDelete: "cascade",
    }),
    dishId: uuid("dish_id").references(() => dishes.id, {
      onDelete: "cascade",
    }),
    dateKind: text("date_kind").$type<ClaimDateKind>().notNull(),
    yearStart: integer("year_start"),
    yearEnd: integer("year_end"),
    precision: text("precision").$type<DatePrecision>(),
    dateText: text("date_text").notNull(),
    placeId: uuid("place_id").references(() => geoEntities.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    statementIdx: index("claim_dates_statement_idx").on(t.statementId),
    dishIdx: index("claim_dates_dish_idx").on(t.dishId),
    placeIdx: index("claim_dates_place_idx").on(t.placeId),
    kindIdx: index("claim_dates_kind_idx").on(t.dateKind),
  }),
);

// ── D1/D3: dish_place_associations ────────────────────────────────────
//
// The six relationship types, and no others. `legacy_unreviewed` is
// MIGRATION ONLY — it exists so that a backfill never has to guess, and
// the editor never creates it.

export const placeAssociationType = [
  "historical_emergence",
  "established_tradition",
  "regional_adaptation",
  "later_introduction",
  "earliest_documentation",
  "legacy_unreviewed",
] as const;
export type PlaceAssociationType = (typeof placeAssociationType)[number];

export const placeEntityKind = ["place", "community"] as const;
export type PlaceEntityKind = (typeof placeEntityKind)[number];

export const associationReviewState = [
  "unreviewed",
  "in_review",
  "accepted",
  "rejected",
] as const;
export type AssociationReviewState = (typeof associationReviewState)[number];

export const associationPublicationState = [
  "draft",
  "published",
  "withdrawn",
] as const;
export type AssociationPublicationState =
  (typeof associationPublicationState)[number];

export const dishPlaceAssociations = pgTable(
  "dish_place_associations",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    relationshipType: text("relationship_type")
      .$type<PlaceAssociationType>()
      .notNull(),
    // A 'place' entity is a geo_entities row (a modern place, a historical
    // region, a cross-border area). A 'community' entity is a
    // dish_traditions row (a people, a culinary tradition). A community is
    // a group of people, NOT a place: it has no geometry and no ISO code.
    entityKind: text("entity_kind").$type<PlaceEntityKind>().notNull(),
    entityId: uuid("entity_id").notNull(),
    explanation: text("explanation"),
    qualifiers: jsonb("qualifiers").notNull().default(sql`'{}'::jsonb`),
    provenance: text("provenance").notNull().default("editorial"),
    // The original legacy value this row was derived from, preserved
    // verbatim — nothing is lost by the migration and everything is
    // reversible.
    legacyValue: text("legacy_value"),
    evidenceStatus: text("evidence_status")
      .$type<EvidenceStatus>()
      .notNull()
      .default("unevidenced"),
    disputeState: text("dispute_state").$type<DisputeState>(),
    researchOutcome: text("research_outcome").$type<ResearchOutcome>(),
    reviewState: text("review_state")
      .$type<AssociationReviewState>()
      .notNull()
      .default("unreviewed"),
    publicationState: text("publication_state")
      .$type<AssociationPublicationState>()
      .notNull()
      .default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    // The identity of an association: the dish, the relationship and the
    // entity. A second claim about the SAME association is a competing
    // statement, not a second row.
    identityUniq: unique("dpa_identity_uniq").on(
      t.dishId,
      t.relationshipType,
      t.entityKind,
      t.entityId,
    ),
    dishIdx: index("dpa_dish_idx").on(t.dishId),
    entityIdx: index("dpa_entity_idx").on(t.entityKind, t.entityId),
    typeIdx: index("dpa_type_idx").on(t.relationshipType),
    publicationIdx: index("dpa_publication_idx").on(t.publicationState),
    reviewIdx: index("dpa_review_idx").on(t.reviewState),
  }),
);

// ── D7: dish identity ─────────────────────────────────────────────────
//
// shared_dish          one preparation, two rows
// regional_variant     a named local form
// historically_related related by documented history, not identity
//
// Identifiers are preserved until editorial review resolves identity:
// nothing is merged by name, and nothing is split by national association.

export const dishIdentityKind = [
  "shared_dish",
  "regional_variant",
  "historically_related",
] as const;
export type DishIdentityKind = (typeof dishIdentityKind)[number];

export const dishIdentities = pgTable(
  "dish_identities",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    fromDishId: uuid("from_dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    toDishId: uuid("to_dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    identityKind: text("identity_kind").$type<DishIdentityKind>().notNull(),
    explanation: text("explanation"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    pairUniq: unique("dish_identities_pair_uniq").on(
      t.fromDishId,
      t.toDishId,
      t.identityKind,
    ),
    fromIdx: index("dish_identities_from_idx").on(t.fromDishId),
    toIdx: index("dish_identities_to_idx").on(t.toDishId),
  }),
);

// How two dish rows relate by NAME. `dish_names` carries the names
// themselves; this carries the link between two dishes when the same name
// denotes two of them (the US biscuit and the British biscuit).
export const dishNameRelationKind = [
  "alias",
  "translation",
  "transliteration",
] as const;
export type DishNameRelationKind = (typeof dishNameRelationKind)[number];

export const dishNameRelations = pgTable(
  "dish_name_relations",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    fromDishId: uuid("from_dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    toDishId: uuid("to_dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    relationKind: text("relation_kind").$type<DishNameRelationKind>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    pairUniq: unique("dish_name_relations_pair_uniq").on(
      t.fromDishId,
      t.toDishId,
      t.relationKind,
    ),
    fromIdx: index("dish_name_relations_from_idx").on(t.fromDishId),
    toIdx: index("dish_name_relations_to_idx").on(t.toDishId),
  }),
);

// ─────────────────────────────────────────────────────────────────────
// THE PUBLISH CREDENTIAL (migration 0038)
//
// The `verified` and `published` transitions on a statement require an
// actor that HOLDS one of these rows. The rule is POSITIVE and the
// default is DENY: an actor that is not in this table is refused,
// whatever it is called.
//
// Before 0038 the guard was a NAME check — an actor matching `%agent%`
// or `%hermes%` was refused — which passes every other name, and a
// published claim is visible to the public.
//
// `actor` is a `users.id`, so the credential is tied to an ACCOUNT and
// not to a free-text name anybody can type. There is deliberately no
// automated role: an automated process cannot be a human editor.
//
// The table starts EMPTY, so the gate is closed until a credential is
// issued deliberately.
// ─────────────────────────────────────────────────────────────────────

export const publishCredentialRole = ["editor", "publisher"] as const;
export type PublishCredentialRole = (typeof publishCredentialRole)[number];

export const publishCredential = pgTable(
  "publish_credential",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    // The `users.id` of the account that holds the credential. This is
    // the value `statement_set_status()` receives as `p_actor`.
    actor: text("actor").notNull(),
    // 'editor' may verify; 'publisher' may verify and publish.
    credentialRole: text("credential_role")
      .$type<PublishCredentialRole>()
      .notNull(),
    // A credential is not usable until it is verified. A row with a
    // NULL `verified_at` is an unverified claim to be an editor, and the
    // guard refuses to honour it.
    verifiedBy: text("verified_by"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    actorUniq: unique("publish_credential_actor_uniq").on(t.actor),
    roleIdx: index("publish_credential_role_idx").on(t.credentialRole),
  }),
);

// =====================================================================
// THE RECIPES (migration 0052, and 0053 for the published view)
// =====================================================================
//
// The recipes property's data model, per ADR-007 and ADR-007-A1 §8.
//
// WHAT IS HERE, AND WHERE IT CAME FROM
// -------------------------------------
// The TABLES are migration 0052's (PR #202, fixed by PR #203). This
// section is the TypeScript half of them — the Drizzle model that
// CLAUDE.md requires in BOTH places. 0052 wrote the SQL; this file
// mirrors it, column for column.
//
// THE RULES THIS SECTION ENCODES ARE NOT OPTIONAL, and they are the
// reason the schema is written the way it is:
//
//   * The CONFIDENCE is NOT a column on `recipes`. It is a COMPUTED
//     value with its own evidence, and it lives in `recipe_confidence`
//     (ADR-007-A1 §8.1). A column would invite it to be set by hand.
//
//   * `recipe_sentences` is LANGUAGE-FIRST: the original locale's
//     sentence has `source_sentence_id IS NULL` and `is_original = true`,
//     and every other locale points at it. This is the MIRROR IMAGE of
//     `description_sentences`, whose CHECK makes English the source
//     language — and that table is UNTOUCHED (ADR-007-A1 §4.3).
//
//   * `recipe_claims` is a SEPARATE table from `sentence_claims`, on
//     purpose: `sentence_claims.sentence_id` is FK-bound to
//     `description_sentences(id)`, and a recipe sentence is not a
//     description sentence (ADR-007, Option A).
//
//   * `statements` is SHARED between the Atlas and the recipes. The
//     scope rule that keeps a recipe claim from naming an Atlas
//     statement is enforced IN THE DATABASE (a trigger on
//     `recipe_claims`, a trigger on `statements`, and the
//     system-actor branch of `statement_set_status()`) — see
//     db/migrations/0052_recipes_schema.sql. Nothing in the TypeScript
//     layer enforces it, and nothing in the TypeScript layer may be
//     relied on to enforce it.
//
//   * The KILL SWITCH is a row in `recipe_settings`, read by
//     `recipe_auto_publish()` on EVERY invocation. It is not an
//     environment variable and not a code path, so flipping it takes
//     effect on the next call with no deploy.
//
// WHAT THE API MAY NOT DO (and this is why these tables are read-
// mostly from the API's point of view):
//
//   * It may not write `statements.status`. The ONLY way a statement's
//     status changes is `statement_set_status()`, which runs the
//     evidence gates and the publish-credential check.
//
//   * It may not write `recipes.status` to 'published' as a way of
//     publishing a recipe. The recipe becomes published because its
//     STATEMENTS are published — the direction of dependency ADR-007
//     already has, and the reason `statements_status_gate_trg` exists.
//
//   * It may not read the kill switch to decide whether to publish.
//     Only `recipe_auto_publish()` does that, and it checks the switch
//     FIRST, before the recipe is touched (ADR-007-A1 §7.1).

// ── The recipe ────────────────────────────────────────────────────────

export const recipeContentType = [
  "recipe",
  "variation",
  "technique",
  "base",
  "template",
] as const;
export type RecipeContentType = (typeof recipeContentType)[number];

export const recipeStatus = ["draft", "published", "archived"] as const;
export type RecipeStatus = (typeof recipeStatus)[number];

export const recipeReviewState = [
  "unreviewed",
  "in_review",
  "approved",
  "rejected",
] as const;
export type RecipeReviewState = (typeof recipeReviewState)[number];

export const recipes = pgTable(
  "recipes",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    // An EXPLICIT EDITORIAL field, with no sync trigger — the same
    // decision as `dishes.content_type` (ADR-007 Decision 6).
    contentType: text("content_type")
      .$type<RecipeContentType>()
      .notNull()
      .default("recipe"),
    servings: integer("servings"),
    prepMinutes: integer("prep_minutes"),
    cookMinutes: integer("cook_minutes"),
    difficulty: integer("difficulty"),
    // The EDITORIAL state. A recipe is 'published' when a human
    // published it through the review queue — NOT when the auto-publish
    // function ran. The auto-publish function publishes the recipe's
    // STATEMENTS; the recipe's own page is served when those
    // statements are published (see the `recipe_published` view below).
    status: text("status").$type<RecipeStatus>().notNull().default("draft"),
    // The pair `status`/`review_state` overlaps — a recipe can be
    // 'published' and 'rejected' — and ADR-007 keeps the split
    // because the dish tables already use this shape.
    reviewState: text("review_state")
      .$type<RecipeReviewState>()
      .notNull()
      .default("unreviewed"),
    // `text` (not `uuid`), for the same reason as `dishes.created_by`:
    // better-auth user ids are opaque strings.
    createdBy: text("created_by"),
    lastEditedBy: text("last_edited_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    isPrimary: boolean("is_primary").notNull().default(false),
    // D4 — the recipe content model. The timeline, the sections, the
    // per-step cue / dispute / cue_missing flags, the pieces, the total
    // time including rests, and the image briefs.
    //
    // NULLABLE, and it stays NULL until the writer fills it: a recipe
    // written before the D4 migration has no layout and is rendered from
    // the scalar columns above alone. That is why the migration does not
    // require a backfill.
    //
    // `jsonb` and not `json`: the page queries it by key, and `jsonb`
    // normalises key order and removes duplicate keys, so two layouts
    // that mean the same thing compare equal.
    //
    // There is NO TypeScript type here on purpose. The shape is the
    // recipe record schema's
    // (`tools/hermes-skills/gustale-recipe-writer/scripts/recipe-record.schema.json`),
    // and `check_recipe.py` checks it BEFORE a layout is ever written. A
    // TypeScript type would be a second copy of that schema, and it
    // would drift.
    recipeLayout: jsonb("recipe_layout"),
  },
  (t) => ({
    // The hub's list is "the dish's recipes", and the view filters on
    // `dish_id` and the editorial state, so the index carries both.
    dishStatusIdx: index("recipes_dish_status_idx").on(t.dishId, t.status),
    // The detail read: one recipe by slug. The UNIQUE constraint on
    // `slug` is the database's own index; this one is the migration's
    // (0053), for the view's lookup.
    slugIdx: index("recipes_slug_idx").on(t.slug),
  }),
);

// ── One row per ingredient line ───────────────────────────────────────

export const recipeIngredients = pgTable(
  "recipe_ingredients",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    // The ingredient is a SHARED Atlas row. There is deliberately no
    // per-recipe ingredients table (ADR-007, Decision 5).
    ingredientId: uuid("ingredient_id")
      .notNull()
      .references(() => ingredients.id),
    // Quantity and unit are TEXT, not numeric columns: "2½", "a
    // handful" and "to taste" are real quantities, and a numeric
    // column would throw the meaning away (ADR-007, Decision 5).
    quantity: text("quantity"),
    unit: text("unit"),
    isOptional: boolean("is_optional").notNull().default(false),
    preparationNote: text("preparation_note"),
    position: integer("position").notNull(),
    // ── ADR-008: the sourcing rating ──────────────────────────────────
    //
    // Is this ingredient what DEFINES the dish? An APPROXIMATE
    // substitute never rescues a key ingredient -- that is what this
    // flag means, and why it is a column and not a heuristic
    // (ADR-008 Decision 5). Default false: an existing row is not a key
    // ingredient until an editor says so.
    isKey: boolean("is_key").notNull().default(false),
    // Which forms of it this recipe accepts. NULL = any form. These are
    // FORMS (fresh, frozen, dried...), not VARIETIES -- `ingredient_
    // variants` already models varieties and is used by
    // `dish_ingredients.variant_id`, so the two axes stay separate
    // (ADR-008 §2 and §4).
    acceptedForms: text("accepted_forms").$type<SourcingForm[]>(),
    // minor or major. For a 'minor' line the price score is capped at
    // 1 -- without this, "a pinch of saffron" would price a whole
    // recipe out of reach (ADR-008 Decision 6).
    costWeight: text("cost_weight")
      .$type<SourcingCostWeight>()
      .notNull()
      .default("major"),
  },
  (t) => ({
    recipeIdx: index("recipe_ingredients_recipe_idx").on(t.recipeId),
  }),
);

// ── ADR-008: country-aware ingredient sourcing ─────────────────────────
//
// The "Sourcing" rating: how hard the ingredients are to get in the
// reader's country. It measures AVAILABILITY AND ACQUISITION COST only
// -- never cooking time, technique or step count. `recipes.difficulty`
// measures technique and is a separate value.
//
// The rating itself is NOT stored. It is COMPUTED on read by the pure
// function `rateSourcing`, so it cannot go stale. These tables hold the
// DATA it computes from.
//
// Migration: db/migrations/0055_sourcing_availability.sql

/** The forms of an ingredient a recipe can accept. */
export const sourcingForm = [
  "fresh",
  "frozen",
  "dried",
  "canned_or_packaged",
  "paste_or_concentrate",
  "extract",
  "homemade",
] as const;
export type SourcingForm = (typeof sourcingForm)[number];

/** How available a form is, in the reader's country. */
export const sourcingAvailability = [
  "common",
  "occasional",
  "seasonal",
  "specialty_only",
  "limited",
  "unavailable",
] as const;
export type SourcingAvailability = (typeof sourcingAvailability)[number];

/** How hard it is to acquire. */
export const sourcingEffort = ["low", "moderate", "high"] as const;
export type SourcingEffort = (typeof sourcingEffort)[number];

/** Where it is sold. */
export const sourcingChannel = [
  "supermarket",
  "market",
  "specialty",
  "online",
] as const;
export type SourcingChannel = (typeof sourcingChannel)[number];

/** How dependent the supply is on an import chain. */
export const sourcingImportDependency = [
  "local",
  "regional",
  "imported",
  "international_supply_chain",
] as const;
export type SourcingImportDependency =
  (typeof sourcingImportDependency)[number];

/**
 * The price band, compared with the LOCAL market -- never by currency
 * conversion.
 */
export const sourcingPriceBand = [
  "typical",
  "elevated",
  "high",
  "prohibitive",
  "unknown",
] as const;
export type SourcingPriceBand = (typeof sourcingPriceBand)[number];

/**
 * How well a substitute does the job. RECIPE-SPECIFIC: a cheese fine
 * in baked pasta may be wrong for fondue, so the global default can be
 * overridden per recipe line.
 */
export const sourcingSuitability = [
  "suitable",
  "approximate",
  "not_suitable",
] as const;
export type SourcingSuitability = (typeof sourcingSuitability)[number];

/**
 * The cost weight of a recipe line. For a 'minor' line the price score
 * is capped at 1.
 */
export const sourcingCostWeight = ["minor", "major"] as const;
export type SourcingCostWeight = (typeof sourcingCostWeight)[number];

export const ingredientAvailability = pgTable(
  "ingredient_availability",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    // The SHARED Atlas ingredient row (ADR-007 Decision 5). Availability
    // attaches to the ingredient, not to the recipe.
    ingredientId: uuid("ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "cascade" }),
    form: text("form").$type<SourcingForm>().notNull(),
    // Which product. "imported Gruyere AOP block" and "domestic
    // Emmental" are DIFFERENT products with DIFFERENT prices, so they
    // are separate rows.
    productCategory: text("product_category").notNull(),
    // The country. A region row is allowed ONLY with
    // `fallbackReliable = true` -- "Europe" is never one profile.
    geoEntityId: uuid("geo_entity_id")
      .notNull()
      .references(() => geoEntities.id, { onDelete: "cascade" }),
    availability: text("availability").$type<SourcingAvailability>().notNull(),
    sourcingEffort: text("sourcing_effort").$type<SourcingEffort>(),
    channel: text("channel").$type<SourcingChannel>(),
    season: text("season"),
    importDependency:
      text("import_dependency").$type<SourcingImportDependency>(),
    priceAmount: numeric("price_amount"),
    priceCurrency: text("price_currency"),
    priceUnit: text("price_unit"),
    priceBand: text("price_band").$type<SourcingPriceBand>(),
    priceBenchmark: text("price_benchmark"),
    notes: text("notes"),
    // NOT NULL: an availability row without a source is a claim about
    // the world with nothing behind it. The owner's ingredient table is
    // a LIST OF WHAT TO RESEARCH, not data.
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id),
    // Drives the 12-month price staleness rule (ADR-008 Decision 10).
    lastReviewed: date("last_reviewed").notNull(),
    // Only meaningful on a REGION row: may this row stand in for its
    // countries? Enforced by a trigger -- a country row may never be its
    // own fallback.
    fallbackReliable: boolean("fallback_reliable").notNull().default(false),
    status: text("status").notNull().default("draft"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    naturalKey: unique("ingredient_availability_key_idx").on(
      t.ingredientId,
      t.form,
      t.productCategory,
      t.geoEntityId,
    ),
    ingredientIdx: index("ingredient_availability_ingredient_idx").on(
      t.ingredientId,
    ),
    geoIdx: index("ingredient_availability_geo_idx").on(t.geoEntityId),
  }),
);

export const ingredientSubstitutes = pgTable(
  "ingredient_substitutes",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    ingredientId: uuid("ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "cascade" }),
    substituteIngredientId: uuid("substitute_ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "cascade" }),
    substituteForm: text("substitute_form").$type<SourcingForm>(),
    suitability: text("suitability").$type<SourcingSuitability>().notNull(),
    // For an APPROXIMATE substitute: what changes. TEXT, because
    // "changes the flavour" is not an enum.
    changeNote: text("change_note"),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id),
    status: text("status").notNull().default("draft"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    ingredientIdx: index("ingredient_substitutes_ingredient_idx").on(
      t.ingredientId,
    ),
  }),
);

export const recipeIngredientSubstitutes = pgTable(
  "recipe_ingredient_substitutes",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    // The line this overrides. SAME columns as the global default, so
    // the merge is trivial: the recipe row wins if it exists.
    recipeIngredientId: uuid("recipe_ingredient_id")
      .notNull()
      .references(() => recipeIngredients.id, { onDelete: "cascade" }),
    substituteIngredientId: uuid("substitute_ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "cascade" }),
    substituteForm: text("substitute_form").$type<SourcingForm>(),
    suitability: text("suitability").$type<SourcingSuitability>().notNull(),
    changeNote: text("change_note"),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id),
    status: text("status").notNull().default("draft"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    lineIdx: index("recipe_ingredient_substitutes_line_idx").on(
      t.recipeIngredientId,
    ),
  }),
);

// ── The recipe's own sentences, LANGUAGE-FIRST ────────────────────────

// The recipe sentence's ROLE. The first three are the original
// vocabulary (ADR-007-A1); the six that follow are D4's widening.
//
//   precondition  something that must be true before a step can start
//                 ("the sauce has cooled")
//   key_moment    the step where the dish changes character
//   failure       what goes wrong, and how it shows
//   variation     where accounts differ, and the version it describes
//   keeping       what makes the dish keep — a preservation fact
//   evidence      the sentence that carries the sourcing for a step
//
// The database CHECK carries the same nine values, widened by migration
// 0065. This array and that CHECK are two expressions of one vocabulary,
// so they are changed together — migration 0065 and this file.
export const recipeSentenceField = [
  "step",
  "note",
  "intro",
  "precondition",
  "key_moment",
  "failure",
  "variation",
  "keeping",
  "evidence",
] as const;
export type RecipeSentenceField = (typeof recipeSentenceField)[number];

export const recipeSentenceAnchorStatus = ["full", "partial", "none"] as const;
export type RecipeSentenceAnchorStatus =
  (typeof recipeSentenceAnchorStatus)[number];

export const recipeSentences = pgTable(
  "recipe_sentences",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    field: text("field").$type<RecipeSentenceField>().notNull().default("step"),
    locale: text("locale").notNull().default("en"),
    position: integer("position").notNull(),
    text: text("text").notNull(),
    // ON DELETE RESTRICT, not SET NULL: a translation's source must
    // not be deleted out from under it, and SET NULL would fail the
    // language-first CHECK with a confusing constraint error instead
    // of a clear foreign-key one.
    sourceSentenceId: uuid("source_sentence_id").references(
      (): any => recipeSentences.id,
      { onDelete: "restrict" },
    ),
    anchorStatus: text("anchor_status")
      .$type<RecipeSentenceAnchorStatus>()
      .notNull()
      .default("none"),
    // Exactly ONE row per recipe is the original (ADR-007-A1 §4.3).
    isOriginal: boolean("is_original").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    // The migration's index (0053): the view walks a recipe's sentences
    // twice -- once for the EXISTS, once for `published_at`.
    recipeIdx: index("recipe_sentences_recipe_idx").on(t.recipeId),
    // The locale-ordered read the API does when it serves one recipe's
    // text in one language.
    recipeLocaleIdx: index("recipe_sentences_recipe_locale_idx").on(
      t.recipeId,
      t.locale,
      t.position,
    ),
  }),
);

// ── The recipe-scoped claim link ──────────────────────────────────────
//
// NOT `sentence_claims`: that table's `sentence_id` is FK-bound to
// `description_sentences(id)`, and a recipe sentence is not a
// description sentence (ADR-007, Option A).
//
// The scope rule — a claim may only name a statement that is ABOUT
// this recipe — is enforced in the DATABASE by a trigger on
// `recipe_claims`, a trigger on `statements`, and the system-actor
// branch of `statement_set_status()`. This model does not enforce it
// and must not be relied on to.

export const recipeClaims = pgTable(
  "recipe_claims",
  {
    recipeSentenceId: uuid("recipe_sentence_id")
      .notNull()
      .references(() => recipeSentences.id, { onDelete: "cascade" }),
    statementId: uuid("statement_id")
      .notNull()
      .references(() => statements.id, { onDelete: "cascade" }),
    isPrimary: boolean("is_primary").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    // The table's PRIMARY KEY is the composite (recipe_sentence_id,
    // statement_id) in the database. The `sentenceClaims` table above
    // models the same shape the same way — a table-level unique on the
    // pair, and no `primaryKey()` call — because Drizzle's composite
    // primary key helper is not used anywhere in this file. The
    // migration is authoritative for the constraint itself.
    naturalKey: unique("recipe_claims_natural_key").on(
      t.recipeSentenceId,
      t.statementId,
    ),
    // The migration's index (0053): the view joins a sentence to its
    // claims.
    sentenceIdx: index("recipe_claims_sentence_idx").on(t.recipeSentenceId),
    statementIdx: index("recipe_claims_statement_idx").on(t.statementId),
  }),
);

// ── The recipe's title and description, per locale ─────────────────────

export const recipeTranslations = pgTable(
  "recipe_translations",
  {
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    // The recipe's own language is marked, per ADR-007-A1 §4.3.
    isOriginal: boolean("is_original").notNull().default(false),
  },
  (t) => ({
    pk: unique("recipe_translations_recipe_locale_uniq").on(
      t.recipeId,
      t.locale,
    ),
  }),
);

// ── The system actors ─────────────────────────────────────────────────
//
// A row here means: this identity is a SYSTEM ACTOR, not a person.
// It has NO login in "user", NO email, NO password, NO session and NO
// publish credential, and it may act ONLY inside the function that
// owns it (`recipe_auto_publish()`, SECURITY DEFINER).
//
// The `kind` CHECK admits only 'system', so this table can never hold
// a person (ADR-007-A1 §2.4).

export const serviceAccounts = pgTable(
  "service_accounts",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    // The actor string used as `statements.published_by` / `verified_by`,
    // e.g. 'system:auto-publish'.
    actor: text("actor").notNull().unique(),
    kind: text("kind").notNull().default("system"),
    purpose: text("purpose").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => ({
    actorIdx: unique("service_accounts_actor_uniq").on(t.actor),
  }),
);

// ── The recipes settings: the kill switch and the daily cap ───────────
//
// A SINGLE-ROW table, read by the auto-publish function on EVERY
// invocation, so flipping the switch takes effect on the next call —
// no restart, no deploy (ADR-007-A1 §7.1).
//
// The switch has THREE positions: 'enabled' / 'disabled' /
// 'enabled_with_cap'. `auto_publish_mode` is the AUTHORITATIVE switch
// and `auto_publishEnabled` is its boolean projection; a trigger in
// the database keeps the two in step so they cannot disagree.
//
// The initial value is 'disabled' — the switch ships OFF at launch,
// and the auto-publish path is dormant on arrival (ADR-007-A1 §7.1,
// §10 decision 4).

export const autoPublishMode = [
  "enabled",
  "disabled",
  "enabled_with_cap",
] as const;
export type AutoPublishMode = (typeof autoPublishMode)[number];

export const recipeSettings = pgTable("recipe_settings", {
  // `boolean PRIMARY KEY DEFAULT true CHECK (id)` — the single row.
  id: boolean("id").primaryKey().default(true),
  autoPublishEnabled: boolean("auto_publish_enabled").notNull().default(false),
  autoPublishMode: text("auto_publish_mode")
    .$type<AutoPublishMode>()
    .notNull()
    .default("disabled"),
  // 20 is the owner's number (ADR-007-A1 §7.2, §10 decision 5).
  autoPublishDailyCap: integer("auto_publish_daily_cap").notNull().default(20),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedBy: text("updated_by"),
});

// ── The COMPUTED confidence ───────────────────────────────────────────
//
// A table and not a column on `recipes`, because the confidence is
// computed from the rows and a column would invite it to be set by
// hand (ADR-007-A1 §8.1).
//
// `conditionsMet` holds EVERY failing condition, so a MEDIUM recipe
// says WHICH condition it failed — which is what the owner reviews
// (§8.3).

export const recipeConfidenceLevel = ["high", "medium", "low"] as const;
export type RecipeConfidenceLevel = (typeof recipeConfidenceLevel)[number];

export const recipeConfidence = pgTable("recipe_confidence", {
  recipeId: uuid("recipe_id")
    .primaryKey()
    .references(() => recipes.id, { onDelete: "cascade" }),
  level: text("level").$type<RecipeConfidenceLevel>().notNull().default("low"),
  conditionsMet: jsonb("conditions_met").notNull().default(sql`'{}'::jsonb`),
  independentSources: jsonb("independent_sources")
    .notNull()
    .default(sql`'[]'::jsonb`),
  sourceCount: integer("source_count").notNull().default(0),
  ingredientCount: integer("ingredient_count").notNull().default(0),
  sentenceCount: integer("sentence_count").notNull().default(0),
  computedAt: timestamp("computed_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  // A human may LOWER the level; nobody may raise it above the
  // computed one (§1.6).
  overrideLevel: text("override_level").$type<RecipeConfidenceLevel>(),
});

// ── The audit trail ───────────────────────────────────────────────────
//
// There is NO path by which a recipe becomes published without a row
// here (ADR-007-A1 §2.5). The actor is recorded as a
// `service_account_id` — a fact in the database — rather than an email
// a reader has to interpret.

export const recipePublishMode = ["auto", "manual"] as const;
export type RecipePublishMode = (typeof recipePublishMode)[number];

export const recipePublishLog = pgTable(
  "recipe_publish_log",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    confidence: text("confidence").notNull(),
    publishMode: text("publish_mode").$type<RecipePublishMode>().notNull(),
    conditionsMet: jsonb("conditions_met").notNull(),
    sources: jsonb("sources").notNull(),
    actor: text("actor").notNull(),
    serviceAccountId: uuid("service_account_id").references(
      () => serviceAccounts.id,
    ),
    killSwitchOn: boolean("kill_switch_on").notNull(),
    dailyCountAtPublish: integer("daily_count_at_publish").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    recipeIdx: index("recipe_publish_log_recipe_idx").on(t.recipeId),
    // The digest (§7.3) reads "everything that went live today", so the
    // day is the first sort key of the index that serves it.
    publishedIdx: index("recipe_publish_log_published_idx").on(t.publishedAt),
  }),
);

// ── The PUBLISHED view (migration 0053) ───────────────────────────────
//
// WHY A VIEW AND NOT A COLUMN
// --------------------------
// ADR-007-A1 §8.4 says the auto-publish function "does not update
// `recipes.status` directly. The recipe becomes published because its
// STATEMENTS are published". But the `recipe_publishable` view that
// 0052 created requires `r.status = 'published'` — and nothing sets
// it. So the recipe's PUBLISHED-ness and the recipe's EDITORIAL state
// are two different facts, and the first one was never stored.
//
// So the published-ness is DERIVED, here, and the API reads this view.
// `recipes.status` stays what it has always been: the editorial state
// a human sets through the review queue.
//
// The predicate is the same shape as 0052's `recipe_publishable`,
// with the editorial `status`/`review_state` pair REPLACED by the
// thing that actually means "this recipe is live": every one of its
// sentences carries a statement that is verified or published, and
// every statement is about THIS recipe.
//
// The scope clause is the important one. `statements` is SHARED, so a
// recipe's sentence could name an Atlas statement; the view requires
// `st.subject_type = 'recipe' AND st.subject_id = r.id`, so an Atlas
// statement can never make a recipe look published.

export const recipePublished = pgView("recipe_published", {
  id: uuid("id").notNull(),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  dishId: uuid("dish_id").notNull(),
  contentType: text("content_type").notNull(),
  servings: integer("servings"),
  prepMinutes: integer("prep_minutes"),
  cookMinutes: integer("cook_minutes"),
  // The EDITORIAL state. 'rejected' and 'archived' are excluded by
  // the view; the rest is reported.
  reviewState: text("review_state").notNull(),
  // The COMPUTED confidence, and NULL when the recipe has never been
  // through the publish path. NULL means "not computed", not "low".
  confidence: text("confidence"),
  // When the recipe went live: the moment its last statement reached
  // 'published'.
  publishedAt: timestamp("published_at", { withTimezone: true }),
}).existing();

// =====================================================================
// DISH PRACTICE NOTES (Phase D)
// =====================================================================
//
// WHAT THE DISH IS PREPARED LIKE, WHAT IT TASTES LIKE, WHAT YOU DO AT
// THE TABLE, WHAT YOU ASK A KITCHEN, AND WHERE IT SITS TODAY.
//
// ONE TABLE, NOT SEVEN. Phase D's content is heterogeneous but has one
// shape: a named thing, what it changes, how the cook achieves it, what
// the diner perceives, and where it is evidenced. That is true of a
// regional style, of a vessel, of an ordering method and of a
// present-day context alike -- so it is one table with a `kind`
// discriminator, the same pattern `dish_journey_beats` uses for its
// editorial vocabularies.
//
// Seven tables would mean seven importers, seven diffs, seven ledger
// lines and seven places for the reader path to go wrong. One table
// with a CONSTRAINED `kind` means the comparison is a query rather
// than a join, and adding a kind later is a CHECK change rather than a
// migration.
//
// The shape is in db/migrations/0075_dish_practice_notes.sql; the
// design is in
// docs/superpowers/specs/2026-12-06-dish-field-guide-phase-d-design.md.

// THE SEVEN KINDS OF NOTE.
export const dishPracticeNoteKind = [
  "preparation",
  "sensory",
  "at_the_table",
  "question",
  "present_day",
  "study",
  "component_link",
] as const;
export type DishPracticeNoteKind = (typeof dishPracticeNoteKind)[number];

// THE SEVEN COMPARISON DIMENSIONS.
//
// These are not invented: they are the axes the eight reference guides
// actually use. Dolsot is a VESSEL; Jeonju/Jinju/Tongyeong bibimbap are
// REGIONAL STYLES; shoyu/shio/miso/tonkotsu are COOKING TECHNIQUES;
// hidang/pesan/bungkus are ORDERING METHODS; the lentil moussaka is a
// MODERN ADAPTATION; pídàn is a COMPONENT DISH; pepper and congee are
// RELATED USES of the century egg.
export const dishPracticeDimension = [
  "regional_style",
  "cooking_technique",
  "vessel",
  "ordering_method",
  "modern_adaptation",
  "component_dish",
  "related_use",
] as const;
export type DishPracticeDimension = (typeof dishPracticeDimension)[number];

// HOW FAR A PRESENT-DAY CONTEXT IS FROM THE LOCAL TRADITION.
//
// The reader must be able to tell "this is how it is done here" from
// "this is how it was adopted here" from "this is what one cook does".
export const dishPracticeContextKind = [
  "local_tradition",
  "adoption",
  "documented_reception",
  "individual_interpretation",
] as const;
export type DishPracticeContextKind = (typeof dishPracticeContextKind)[number];

// THE OPTIONAL INTERACTIVE STUDIES.
//
// The reference pack's rule is that a study is used "only if a reader
// can learn something by operating it", so each of these is an
// operation, not a decoration.
export const dishPracticeStudyKind = [
  "before_after_preservation",
  "first_bite_chooser",
  "ordering_guide",
] as const;
export type DishPracticeStudyKind = (typeof dishPracticeStudyKind)[number];

export const dishPracticeNotes = pgTable(
  "dish_practice_notes",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    kind: text("kind").$type<DishPracticeNoteKind>().notNull(),
    // The order among notes of the SAME kind.
    sequence: integer("sequence").notNull().default(1),
    // THE COMPARISON AXIS. NULL for the kinds that are not comparisons.
    dimension: text("dimension").$type<DishPracticeDimension>(),
    label: text("label").notNull(),
    // The name as the local language writes it, when it differs.
    labelLocal: text("label_local"),
    // WHAT CHANGES: the concrete difference, in the reader's terms.
    whatChanges: text("what_changes"),
    // HOW THE COOK ACHIEVES IT.
    howAchieved: text("how_achieved"),
    // WHAT THE DINER PERCEIVES.
    whatIsPerceived: text("what_is_perceived"),
    // THE SENSORY PORTRAIT.
    sensoryText: text("sensory_text"),
    // THE "AT THE TABLE" INSTRUCTIONS.
    instructionText: text("instruction_text"),
    // A PRACTICAL QUESTION FOR A KITCHEN.
    questionText: text("question_text"),
    // What the question establishes, or the answer.
    answerText: text("answer_text"),
    // PRESENT-DAY CONTEXT.
    country: text("country"),
    region: text("region"),
    contextKind: text("context_kind").$type<DishPracticeContextKind>(),
    // What actually differs, for THIS context.
    difference: text("difference"),
    // AN OPTIONAL INTERACTIVE STUDY.
    studyKind: text("study_kind").$type<DishPracticeStudyKind>(),
    // The study's own payload: the options, the steps, the answers. The
    // component refuses to render a study whose payload does not have
    // the shape its kind needs.
    studyPayload: jsonb("study_payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    // THE OPTIONAL IMAGE FOR THIS NOTE.
    //
    // It is NOT the dish's main illustration: switching a comparison
    // tab must never relabel the main picture.
    mediaId: uuid("media_id").references(() => media.id, {
      onDelete: "set null",
    }),
    // The plain-language scope sentence for THIS image.
    scopeCaption: text("scope_caption"),
    // This image's own alt text.
    altText: text("alt_text"),
    // THE EVIDENCE.
    sourceId: uuid("source_id").references(() => sources.id, {
      onDelete: "set null",
    }),
    // Page / recipe number / section of the cited work.
    locator: text("locator"),
    // What the record establishes -- and what it does not.
    scopeNote: text("scope_note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    // The comparison reads a dish's notes of one kind, in order.
    dishKindIdx: index("dish_practice_notes_dish_kind_idx").on(
      t.dishId,
      t.kind,
      t.sequence,
    ),
    // The present-day contexts are read by place.
    contextIdx: index("dish_practice_notes_context_idx")
      .on(t.dishId, t.contextKind)
      .where(sql`${t.contextKind} IS NOT NULL`),
    // The optional studies are rare; a partial index keeps the index
    // small for the dishes that have none.
    studyIdx: index("dish_practice_notes_study_idx")
      .on(t.dishId)
      .where(sql`${t.kind} = 'study'`),
    // A COMPARISON HAS A DIMENSION. Without one it cannot be compared,
    // and a comparison with no axis is a list of facts pretending to be
    // a comparison.
    preparationNeedsDimensionCheck: check(
      "dish_practice_notes_preparation_needs_dimension_check",
      sql`${t.kind} <> 'preparation' OR ${t.dimension} IS NOT NULL`,
    ),
    // A COMPARISON SAYS WHAT CHANGES.
    preparationNeedsChangeCheck: check(
      "dish_practice_notes_preparation_needs_change_check",
      sql`${t.kind} <> 'preparation' OR ${t.whatChanges} IS NOT NULL`,
    ),
    // A PRESENT-DAY CONTEXT HAS A KIND AND A PLACE.
    presentDayNeedsKindCheck: check(
      "dish_practice_notes_present_day_needs_kind_check",
      sql`${t.kind} <> 'present_day' OR ${t.contextKind} IS NOT NULL`,
    ),
    presentDayNeedsPlaceCheck: check(
      "dish_practice_notes_present_day_needs_place_check",
      sql`${t.kind} <> 'present_day' OR (${t.country} IS NOT NULL OR ${t.region} IS NOT NULL)`,
    ),
    // A STUDY HAS A KIND.
    studyNeedsKindCheck: check(
      "dish_practice_notes_study_needs_kind_check",
      sql`${t.kind} <> 'study' OR ${t.studyKind} IS NOT NULL`,
    ),
    // A QUESTION IS A QUESTION.
    questionNeedsTextCheck: check(
      "dish_practice_notes_question_needs_text_check",
      sql`${t.kind} <> 'question' OR ${t.questionText} IS NOT NULL`,
    ),
    // The sequence is a position, not a negative number.
    sequencePositiveCheck: check(
      "dish_practice_notes_sequence_positive_check",
      sql`${t.sequence} >= 1`,
    ),
    // The order among notes of the same kind AND the same dimension is
    // unique, so an import cannot write two notes that claim the same
    // place in the comparison.
    //
    // THE DIMENSION IS PART OF THE KEY because the comparison orders
    // the notes WITHIN a dimension. A dish may hold a vessel number 1
    // AND a regional-style number 1 at the same time -- bibimbap does
    // exactly that -- so a key without the dimension would refuse two
    // notes that are perfectly distinct.
    dishKindDimensionSequenceKey: unique(
      "dish_practice_notes_dish_kind_dimension_sequence_key",
    ).on(t.dishId, t.kind, t.dimension, t.sequence),
  }),
);
