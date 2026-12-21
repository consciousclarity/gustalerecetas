import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { dishes } from "./dishes.js";
import { geoEntities } from "./geography.js";
import { sources } from "./sources.js";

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
    geoEntityId: uuid("geo_entity_id").references(() => geoEntities.id, {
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
    geoEntityId: uuid("geo_entity_id").references(() => geoEntities.id, {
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
