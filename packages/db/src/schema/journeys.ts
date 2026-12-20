import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { dishes } from "./dishes.js";
import type { ChangedElement } from "./relations.js";
import { sources } from "./sources.js";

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
