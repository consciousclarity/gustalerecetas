import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

// =====================================================================
// TAXONOMY
// =====================================================================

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
// CANONICAL DISH DIMENSIONS (GUS-014, 0051, 0058)
// =====================================================================

export const dishFamilyClass = [
  "FORM",
  "COURSE",
  "CUISINE",
  "CONTENT TYPE",
] as const;
export type DishFamilyClass = (typeof dishFamilyClass)[number];

export const dishFamilies = pgTable(
  "dish_families",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description"),
    familyClass: text("family_class").$type<DishFamilyClass>(),
    listed: boolean("listed").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    classCheck: check(
      "dish_families_class_check",
      sql`${t.familyClass} IS NULL OR ${t.familyClass} IN ('FORM', 'COURSE', 'CUISINE', 'CONTENT TYPE')`,
    ),
  }),
);

export const dishCuisines = pgTable("dish_cuisines", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const dishCourses = pgTable("dish_courses", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const dishTechniques = pgTable("dish_techniques", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const dishTraditions = pgTable("dish_traditions", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const dishContexts = pgTable("dish_contexts", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
