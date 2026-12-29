import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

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
// SEARCH DEMAND
// =====================================================================
//
// What readers search for, counted per word, page language and day, so
// the most wanted missing dishes are researched first. It holds nothing
// about the reader, and it must stay that way: see
// db/migrations/0083_search_demand.sql, whose first proof fails when a
// column is added.

export const searchDemand = pgTable(
  "search_demand",
  {
    term: text("term").notNull(),
    locale: text("locale").notNull().default("en"),
    day: date("day").notNull().default(sql`CURRENT_DATE`),
    searches: integer("searches").notNull().default(0),
    requests: integer("requests").notNull().default(0),
    outcome: text("outcome").$type<"good" | "weak" | "none">().notNull(),
  },
  (t) => ({
    pk: primaryKey({
      name: "search_demand_pkey",
      columns: [t.term, t.locale, t.day],
    }),
    dayIdx: index("search_demand_day_idx").on(t.day),
  }),
);
