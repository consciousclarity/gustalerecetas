import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  pgView,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { dishes } from "./dishes.js";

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
