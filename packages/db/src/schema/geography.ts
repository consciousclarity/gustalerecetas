import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { geometry } from "./custom-types.js";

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
