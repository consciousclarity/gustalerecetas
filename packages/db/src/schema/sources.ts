import { sql } from "drizzle-orm";
import {
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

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

export const datePrecision = [
  "exact",
  "approximate",
  "bounded",
  "open",
] as const;
export type DatePrecision = (typeof datePrecision)[number];
