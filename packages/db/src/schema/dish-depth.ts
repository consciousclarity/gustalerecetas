import { sql } from "drizzle-orm";
import {
  boolean,
  check,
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
import { ingredients } from "./ingredients.js";
import { media } from "./media.js";
import { citations, sources } from "./sources.js";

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
    /** The place and period in this locale (migration 0080). */
    placeLabel: text("place_label"),
    periodLabel: text("period_label"),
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
    /** The place and years in this locale (migration 0080). */
    placeLabel: text("place_label"),
    yearsLabel: text("years_label"),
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
    // SOURCED FOOD-SCIENCE PROCESS MECHANISM (migration 0084).
    // Explains how the physical or chemical transformation works (e.g.
    // osmosis, emulsion breaking, starch gelatinization), only when
    // backed by the note's cited source.
    mechanismText: text("mechanism_text"),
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
    // Structured geographic divergence axes (migration 0077)
    divergenceAxes: jsonb("divergence_axes")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    geoEntityId: uuid("geo_entity_id").references(() => geoEntities.id, {
      onDelete: "set null",
    }),
    targetDishId: uuid("target_dish_id").references(() => dishes.id, {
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

// =====================================================================
// DISH DATA SPECTRUM — sensory, serving & accompaniments (migration 0076)
// =====================================================================

export const spectrumEvidenceStatus = [
  "documented",
  "likely",
  "disputed",
  "unverified",
] as const;
export type SpectrumEvidenceStatus = (typeof spectrumEvidenceStatus)[number];

export const flavorTag = [
  "savory",
  "umami",
  "spicy",
  "smoky",
  "tangy",
  "sour",
  "herbaceous",
  "aromatic",
  "sweet",
  "bitter",
  "fermented",
  "rich",
  "garlicky",
  "nutty",
  "earthy",
  "salty",
  "numbing",
  "floral",
  "citrusy",
  "briny",
] as const;
export type FlavorTag = (typeof flavorTag)[number];

export const heatLevel = [
  "none",
  "mild",
  "medium",
  "hot",
  "very_hot",
  "regional_spectrum",
] as const;
export type HeatLevel = (typeof heatLevel)[number];

export const textureTag = [
  "crispy",
  "crunchy",
  "brothy",
  "tender",
  "chewy",
  "creamy",
  "silky",
  "flaky",
  "soft",
  "juicy",
  "velvety",
  "gelatinous",
  "sticky",
  "airy",
  "grainy",
  "charred",
  "hearty",
  "slippery",
] as const;
export type TextureTag = (typeof textureTag)[number];

export const servingTemp = [
  "hot",
  "warm",
  "room_temp",
  "cold",
  "varies",
] as const;
export type ServingTemp = (typeof servingTemp)[number];

export const servingFormat = [
  "individual_bowl",
  "plated_individual",
  "shared_platter",
  "communal_pot",
  "handheld",
  "skewered",
  "wrapped",
  "cup_or_glass",
  "varies",
] as const;
export type ServingFormat = (typeof servingFormat)[number];

export const mealTiming = [
  "breakfast",
  "lunch",
  "dinner",
  "snack",
  "street_food",
  "late_night",
  "everyday",
  "festive",
  "ceremonial",
  "anytime",
] as const;
export type MealTiming = (typeof mealTiming)[number];

export const seasonality = [
  "year_round",
  "winter",
  "summer",
  "spring",
  "autumn",
  "monsoon",
  "harvest",
  "festival_specific",
] as const;
export type Seasonality = (typeof seasonality)[number];

export const accompanimentRole = [
  "side",
  "condiment",
  "carrier",
  "beverage",
  "garnish",
] as const;
export type AccompanimentRole = (typeof accompanimentRole)[number];

export const accompanimentFrequency = [
  "essential",
  "typical",
  "regional",
  "optional",
] as const;
export type AccompanimentFrequency = (typeof accompanimentFrequency)[number];

export const dishSensoryProfiles = pgTable(
  "dish_sensory_profiles",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .unique()
      .references(() => dishes.id, { onDelete: "cascade" }),
    flavorTags: text("flavor_tags")
      .array()
      .$type<FlavorTag[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    heatLevel: text("heat_level").$type<HeatLevel>(),
    textureTags: text("texture_tags")
      .array()
      .$type<TextureTag[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    evidenceStatus: text("evidence_status")
      .$type<SpectrumEvidenceStatus>()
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
    heatLevelCheck: check(
      "dish_sensory_profiles_heat_level_check",
      sql`${t.heatLevel} IS NULL OR ${t.heatLevel} IN ('none', 'mild', 'medium', 'hot', 'very_hot', 'regional_spectrum')`,
    ),
    evidenceStatusCheck: check(
      "dish_sensory_profiles_evidence_status_check",
      sql`${t.evidenceStatus} IN ('documented', 'likely', 'disputed', 'unverified')`,
    ),
  }),
);

export const dishServingProfiles = pgTable(
  "dish_serving_profiles",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .unique()
      .references(() => dishes.id, { onDelete: "cascade" }),
    servingTemp: text("serving_temp").$type<ServingTemp>(),
    servingFormat: text("serving_format").$type<ServingFormat>(),
    mealTimings: text("meal_timings")
      .array()
      .$type<MealTiming[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    seasonality: text("seasonality").$type<Seasonality>(),
    prepTimeMin: integer("prep_time_min"),
    prepTimeMax: integer("prep_time_max"),
    cookTimeMin: integer("cook_time_min"),
    cookTimeMax: integer("cook_time_max"),
    evidenceStatus: text("evidence_status")
      .$type<SpectrumEvidenceStatus>()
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
    tempCheck: check(
      "dish_serving_profiles_temp_check",
      sql`${t.servingTemp} IS NULL OR ${t.servingTemp} IN ('hot', 'warm', 'room_temp', 'cold', 'varies')`,
    ),
    formatCheck: check(
      "dish_serving_profiles_format_check",
      sql`${t.servingFormat} IS NULL OR ${t.servingFormat} IN ('individual_bowl', 'plated_individual', 'shared_platter', 'communal_pot', 'handheld', 'skewered', 'wrapped', 'cup_or_glass', 'varies')`,
    ),
    seasonalityCheck: check(
      "dish_serving_profiles_seasonality_check",
      sql`${t.seasonality} IS NULL OR ${t.seasonality} IN ('year_round', 'winter', 'summer', 'spring', 'autumn', 'monsoon', 'harvest', 'festival_specific')`,
    ),
    evidenceStatusCheck: check(
      "dish_serving_profiles_evidence_status_check",
      sql`${t.evidenceStatus} IN ('documented', 'likely', 'disputed', 'unverified')`,
    ),
  }),
);

export const dishAccompaniments = pgTable(
  "dish_accompaniments",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    pairedDishId: uuid("paired_dish_id").references(() => dishes.id, {
      onDelete: "set null",
    }),
    pairedIngredientId: uuid("paired_ingredient_id").references(
      () => ingredients.id,
      { onDelete: "set null" },
    ),
    label: text("label").notNull(),
    labelLocal: text("label_local"),
    role: text("role").$type<AccompanimentRole>().notNull(),
    frequency: text("frequency")
      .$type<AccompanimentFrequency>()
      .notNull()
      .default("typical"),
    regionNote: text("region_note"),
    explanation: text("explanation"),
    sequence: integer("sequence").notNull().default(1),
    evidenceStatus: text("evidence_status")
      .$type<SpectrumEvidenceStatus>()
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
    roleCheck: check(
      "dish_accompaniments_role_check",
      sql`${t.role} IN ('side', 'condiment', 'carrier', 'beverage', 'garnish')`,
    ),
    frequencyCheck: check(
      "dish_accompaniments_frequency_check",
      sql`${t.frequency} IN ('essential', 'typical', 'regional', 'optional')`,
    ),
    sequencePositiveCheck: check(
      "dish_accompaniments_sequence_positive_check",
      sql`${t.sequence} >= 1`,
    ),
    notSelfDishCheck: check(
      "dish_accompaniments_not_self_dish_check",
      sql`${t.pairedDishId} IS NULL OR ${t.pairedDishId} <> ${t.dishId}`,
    ),
    evidenceStatusCheck: check(
      "dish_accompaniments_evidence_status_check",
      sql`${t.evidenceStatus} IN ('documented', 'likely', 'disputed', 'unverified')`,
    ),
    dishRoleLabelKey: unique("dish_accompaniments_dish_role_label_key").on(
      t.dishId,
      t.role,
      t.label,
    ),
    dishSeqIdx: index("dish_accompaniments_dish_seq_idx").on(
      t.dishId,
      t.role,
      t.sequence,
    ),
    pairedDishIdx: index("dish_accompaniments_paired_dish_idx")
      .on(t.pairedDishId)
      .where(sql`${t.pairedDishId} IS NOT NULL`),
    pairedIngredientIdx: index("dish_accompaniments_paired_ingredient_idx")
      .on(t.pairedIngredientId)
      .where(sql`${t.pairedIngredientId} IS NOT NULL`),
  }),
);
