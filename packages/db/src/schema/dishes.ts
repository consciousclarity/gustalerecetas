import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { geometry } from "./custom-types.js";
import { geoEntities } from "./geography.js";
import {
  ingredientCategories,
  ingredients,
  ingredientVariants,
} from "./ingredients.js";
import type {
  DisputeState,
  EvidenceStatus,
  ResearchOutcome,
} from "./sources.js";
import { sources } from "./sources.js";
import {
  categories,
  dishContexts,
  dishCourses,
  dishCuisines,
  dishFamilies,
  dishTechniques,
  dishTraditions,
  preparationMethods,
  tags,
} from "./taxonomy.js";

// =====================================================================
// DISHES
// =====================================================================

export const dishStatus = ["draft", "published", "archived"] as const;
export type DishStatus = (typeof dishStatus)[number];

export const dishEntityRole = [
  "CANONICAL",
  "HUB",
  "VARIANT",
  "HOMONYM_HUB",
] as const;
export type DishEntityRole = (typeof dishEntityRole)[number];

export const dishModelingPattern = [
  "SINGLE_ENTITY_WITH_VARIANTS",
  "UMBRELLA_PARENT_WITH_CHILD_ENTITIES",
  "DISAMBIGUATION_HUB",
] as const;
export type DishModelingPattern = (typeof dishModelingPattern)[number];

export const dishDivergenceTier = [1, 2, 3, 4] as const;
export type DishDivergenceTier = (typeof dishDivergenceTier)[number];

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
    // Culinary Polysemy & Geographic Divergence (migration 0077)
    divergenceTier: smallint("divergence_tier").$type<DishDivergenceTier>(),
    entityRole: text("entity_role")
      .$type<DishEntityRole>()
      .notNull()
      .default("CANONICAL"),
    modelingPattern: text("modeling_pattern").$type<DishModelingPattern>(),
    disambiguationSummary: text("disambiguation_summary"),
    divergenceEvidenceStatus: text("divergence_evidence_status")
      .$type<EvidenceStatus>()
      .notNull()
      .default("unevidenced"),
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
    regionLabel: text("region_label"),
    regionGeoId: uuid("region_geo_id").references(() => geoEntities.id, {
      onDelete: "set null",
    }),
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
    regionGeoIdx: index("dish_names_region_geo_idx")
      .on(t.regionGeoId)
      .where(sql`${t.regionGeoId} IS NOT NULL`),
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

export const dishIngredientRole = [
  "core",
  "supporting",
  "optional",
  "regional_variation",
] as const;
export type DishIngredientRole = (typeof dishIngredientRole)[number];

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
    role: text("role").$type<DishIngredientRole>().notNull().default("core"),
    regionalScope: text("regional_scope"),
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
    roleCheck: check(
      "dish_ingredients_role_check",
      sql`${t.role} IN ('core', 'supporting', 'optional', 'regional_variation')`,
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
// CANONICAL DISH DIMENSION JOINS (GUS-014 / GUS-241)
// =====================================================================

export const dishDishFamilies = pgTable(
  "dish_dish_families",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    valueId: uuid("value_id")
      .notNull()
      .references(() => dishFamilies.id, { onDelete: "cascade" }),
    isPrimary: boolean("is_primary").notNull().default(false),
    provenance: text("provenance").notNull().default("preparation"),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    singlePerDish: unique("dish_dish_families_single").on(t.dishId),
  }),
);

export const dishDishCuisines = pgTable(
  "dish_dish_cuisines",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    valueId: uuid("value_id")
      .notNull()
      .references(() => dishCuisines.id, { onDelete: "cascade" }),
    isPrimary: boolean("is_primary").notNull().default(false),
    provenance: text("provenance").notNull().default("preparation"),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    singlePerDish: unique("dish_dish_cuisines_single").on(t.dishId),
  }),
);

export const dishDishCourses = pgTable(
  "dish_dish_courses",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    valueId: uuid("value_id")
      .notNull()
      .references(() => dishCourses.id, { onDelete: "cascade" }),
    isPrimary: boolean("is_primary").notNull().default(false),
    provenance: text("provenance").notNull().default("preparation"),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    singlePerDish: unique("dish_dish_courses_single").on(t.dishId),
  }),
);

export const dishDishTechniques = pgTable(
  "dish_dish_techniques",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    valueId: uuid("value_id")
      .notNull()
      .references(() => dishTechniques.id, { onDelete: "cascade" }),
    provenance: text("provenance").notNull().default("preparation"),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    pairKey: unique("dish_dish_techniques_dish_id_value_id_key").on(
      t.dishId,
      t.valueId,
    ),
  }),
);

export const dishDishTraditions = pgTable(
  "dish_dish_traditions",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    valueId: uuid("value_id")
      .notNull()
      .references(() => dishTraditions.id, { onDelete: "cascade" }),
    provenance: text("provenance").notNull().default("preparation"),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    pairKey: unique("dish_dish_traditions_dish_id_value_id_key").on(
      t.dishId,
      t.valueId,
    ),
  }),
);

export const dishDishContexts = pgTable(
  "dish_dish_contexts",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    valueId: uuid("value_id")
      .notNull()
      .references(() => dishContexts.id, { onDelete: "cascade" }),
    provenance: text("provenance").notNull().default("preparation"),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    pairKey: unique("dish_dish_contexts_dish_id_value_id_key").on(
      t.dishId,
      t.valueId,
    ),
  }),
);

export const dishDishIngredientCategories = pgTable(
  "dish_dish_ingredient_categories",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    valueId: uuid("value_id")
      .notNull()
      .references(() => ingredientCategories.id, { onDelete: "cascade" }),
    provenance: text("provenance").notNull().default("preparation"),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    pairKey: unique("dish_dish_ingredient_categories_dish_id_value_id_key").on(
      t.dishId,
      t.valueId,
    ),
  }),
);

export const dishDimensionUnset = pgTable(
  "dish_dimension_unset",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    dimension: text("dimension").notNull(),
    reason: text("reason").notNull(),
    note: text("note"),
    statementId: uuid("statement_id").references(() => statements.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    dishDimKey: unique("dish_dimension_unset_dish_id_dimension_key").on(
      t.dishId,
      t.dimension,
    ),
  }),
);

// =====================================================================
// DISH SLUG REDIRECTS (migration 0077)
// =====================================================================
// Database-backed 1-hop redirect map. A BEFORE INSERT OR UPDATE trigger
// flattens any multi-hop chain and rejects cycles.
export const dishSlugRedirects = pgTable(
  "dish_slug_redirects",
  {
    fromSlug: text("from_slug").primaryKey(),
    toSlug: text("to_slug").notNull(),
    httpStatus: smallint("http_status").notNull().default(301),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    toSlugIdx: index("dish_slug_redirects_to_slug_idx").on(t.toSlug),
    noSelfCheck: check(
      "dish_slug_redirects_no_self_check",
      sql`${t.fromSlug} <> ${t.toSlug}`,
    ),
    httpStatusCheck: check(
      "dish_slug_redirects_http_status_check",
      sql`${t.httpStatus} IN (301, 308)`,
    ),
  }),
);
