import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  pgView,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { dishes, statements } from "./dishes.js";
import { geoEntities } from "./geography.js";
import { ingredients } from "./ingredients.js";
import { sources } from "./sources.js";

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
