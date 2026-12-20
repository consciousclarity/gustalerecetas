import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

// =====================================================================
// IDENTITY
// =====================================================================

// =====================================================================
// Note on user FKs: better-auth is the source of truth for users
// (table: authSchema.user, singular). The legacy 'users' table (plural)
// is only used by seed data. We therefore do NOT add FK constraints
// from domain tables to users.id — the values are still stored as
// text for audit-trail purposes, but referential integrity is the
// responsibility of better-auth + the application layer.
// =====================================================================

export const userRole = ["user", "admin", "system"] as const;
export type WikiUserRole = (typeof userRole)[number];

export const users = pgTable("users", {
  // `text` (not uuid) so that FK columns referencing users.id can hold
  // better-auth's opaque user IDs (e.g. 'LRcxv8AuHTcEsN5I4Jo4YWUsENxFIDZx').
  // Seed uses a UUID string which is losslessly cast on insert.
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  passwordHash: text("password_hash"),
  displayName: text("display_name").notNull(),
  bio: text("bio"),
  location: text("location"),
  role: text("role").$type<WikiUserRole>().notNull().default("user"),
  language: text("language").notNull().default("en"),
  timezone: text("timezone"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  isSuspended: boolean("is_suspended").notNull().default(false),
  preferences: jsonb("preferences").notNull().default(sql`'{}'::jsonb`),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    userId: text("user_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    userAgent: text("user_agent"),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    userIdIdx: index("sessions_user_id_idx").on(t.userId),
    expiresAtIdx: index("sessions_expires_at_idx").on(t.expiresAt),
  }),
);
