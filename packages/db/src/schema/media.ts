import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { dishes } from "./dishes.js";

// =====================================================================
// MEDIA
// =====================================================================

export const media = pgTable("media", {
  id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
  storageKey: text("storage_key").notNull(),
  mimeType: text("mime_type").notNull(),
  byteSize: integer("byte_size").notNull(),
  width: integer("width"),
  height: integer("height"),
  durationSeconds: integer("duration_seconds"),
  altText: text("alt_text"),
  credit: text("credit"),
  license: text("license"),
  /**
   * The rights provenance of an ARCHIVAL SCAN.
   *
   * `credit` and `license` above cannot hold it: `license` is a free-text
   * label ("CC BY-SA 4.0", "Public domain") rather than a URI, and `credit`
   * is a sentence with the author, the work, the source and the institution
   * mashed into one string.
   *
   * RESEARCH-SOURCES.md §7 requires four distinct facts for a scan: the
   * rights URI, the item page, the holding institution, and the credit
   * line. These four columns are them. They are nullable, because a cover
   * is not an archival scan: the allowlist (Public Domain Mark 1.0, CC0 1.0,
   * CC BY and CC BY-SA, any version) and the banlist (NC, ND) are enforced by
   * the Atlas writer's `check_atlas.py`, which can tell a scan from a cover
   * -- a database CHECK cannot, and a CHECK would refuse the many covers
   * licensed CC BY-SA.
   *
   * BY-SA joined the allowlist on 2026-11-24 by the owner's ruling, on
   * condition that the scan is shown unmodified: resizing and format
   * conversion are allowed, cropping, retouching and overlays are not.
   */
  rightsStatement: text("rights_statement"),
  sourceUrl: text("source_url"),
  holdingInstitution: text("holding_institution"),
  rightsCredit: text("rights_credit"),
  /**
   * The transformations applied to a BY-SA scan, and its share-alike term.
   *
   * Migration 0070 added the four provenance facts but not these two. They
   * are what make a BY-SA scan lawful to show: the owner's ruling of
   * 2026-11-24 allows resizing and format conversion and refuses cropping,
   * retouching and overlays, so the site has to record WHICH of the allowed
   * transformations it performed. The share-alike obligation is the
   * condition of the licence and has to travel with the image, not live
   * only in the research record.
   *
   * `rights_transformations` is one of: `none`, `resize`,
   * `resize-and-format-conversion`, or `format-conversion` when the
   * source was re-encoded at the same dimensions. It is null for a scan that is not
   * BY-SA, and for a cover photograph (a cover is not a scan).
   */
  rightsTransformations: text("rights_transformations"),
  rightsShareAlike: text("rights_share_alike"),
  /**
   * Pre-rendered derivative variants for fast delivery.
   *
   * JSONB shape: `{"<width>": "<storageKey>"}`, e.g.
   *   `{"800": "dishes/foo/cover-800w.webp", "1536": "dishes/foo/cover-1536w.webp"}`
   *
   * The width string keys are nominal ("800", "1536") and used directly as
   * `<img srcset>` width descriptors by the front-end. Values are storage
   * keys in the `gustale-public` bucket (or `gustale-media` for pre-migration
   * rows — the route that resolves them does the bucket lookup).
   *
   * Rows without variants fall back to the `storageKey` field, which
   * represents the original (typically the master JPG).
   */
  variants: jsonb("variants")
    .$type<Record<string, string>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  /**
   * The DIGEST OF THE MASTER BYTES.
   *
   * For a normal asset this is NULL. For an AI ILLUSTRATION it is the
   * sha256 of the master file, and EVERY responsive derivative of that
   * master shares it -- so an annotation's `asset_version` names the
   * image it was measured against regardless of which width it was
   * measured on.
   *
   * It is what makes "this annotation was confirmed against a DIFFERENT
   * image" detectable. See `dish_anatomy_parts.asset_version`.
   */
  assetVersion: text("asset_version"),
  /**
   * The PLAIN-LANGUAGE SCOPE SENTENCE -- what this image shows and what
   * it does NOT establish.
   *
   * NULL for every asset that is not an AI illustration. For one, it is
   * the sentence the reader sees beside the picture, and it must say
   * that the picture is an illustration and not evidence for a
   * historical or venue claim.
   */
  scopeCaption: text("scope_caption"),
  /**
   * HOW AN AI ILLUSTRATION WAS MADE.
   *
   * NULL for every asset that is not an AI illustration -- so its
   * presence IS the "is this an AI illustration?" answer.
   *
   * Shape:
   *   {"provider":"minimax","model":"image-01","generatedAt":"2026-…",
   *    "promptRevision":"<sha256>","masterKey":"<minio key>","brief":{…}}
   *
   * `masterKey` is the PRIVATE-bucket key of the master. The master is
   * NOT the row's `storage_key`: that points at the largest PUBLIC
   * derivative, because the reader route builds `/media/<storage_key>`
   * and a private-bucket key there would 404 for every reader.
   */
  provenance: jsonb("provenance").$type<{
    provider: string;
    model: string;
    generatedAt: string;
    promptRevision: string;
    masterKey: string;
    brief?: Record<string, unknown>;
    /**
     * WHERE THE PLATE CAME FROM.
     *
     * "generated" (the default, absent) means a provider was asked
     * for it. "upload" means an editor uploaded a plate that was made
     * elsewhere. The two are told apart by this field so an auditor
     * can see which rows were drawn by a model and which were brought
     * in by hand.
     */
    source?: "generated" | "upload";
    /** When an uploaded plate was brought in. */
    uploadedAt?: string;
  } | null>(),
  /**
   * Is this asset an AI-GENERATED ILLUSTRATION?
   *
   * NOT the same as `credit` mentioning an AI, and NOT the same as
   * `provenance` being present -- this is the explicit flag the reader
   * path branches on. It defaults to false so every existing row is
   * false without being touched.
   */
  isAiIllustration: boolean("is_ai_illustration").notNull().default(false),
  uploadedBy: text("uploaded_by"),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const mediaAttachments = pgTable(
  "media_attachments",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    role: text("role").notNull().default("gallery"),
    position: integer("position").notNull().default(0),
    attachedAt: timestamp("attached_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    targetIdx: index("media_attachments_target_idx").on(
      t.targetType,
      t.targetId,
    ),
    // The archival-cover trigger on `media` looks attachments up by
    // (media_id, role). Without this index that lookup is a Seq Scan on
    // every UPDATE that changes a media row's scan-ness. The index is
    // created by db/migrations/0072_media_rights_declarations.sql; this
    // entry is the schema's side of the same fact.
    mediaRoleIdx: index("media_attachments_media_role_idx").on(
      t.mediaId,
      t.role,
    ),
  }),
);

// =====================================================================
// THE ANATOMY ILLUSTRATION JOBS (Phase C)
// =====================================================================
//
// ONE ROW PER GENERATION ATTEMPT for one (dish, preparation, brief
// revision). The row IS the idempotency key: the UNIQUE constraint on
// (dish_id, preparation_key, brief_revision_hash) is what stops a retry,
// a double-click or a web rebuild from paying for a second identical
// MiniMax call.
//
// WHY A JOB GETS ITS OWN TABLE
// -----------------------------
// A failed generation has NO media row to hang state on, and the states
// that matter most to an editor are exactly the ones with no asset:
// "the quota was exhausted", "the API refused", "the editor rejected
// it". Putting the job on `media` would mean a failed attempt could not
// be recorded at all.
//
// IT IS NOT A ROW IN `gus_migrations_applied`
// ------------------------------------------
// That table is the index of the MIGRATION chain: one row per SQL file,
// written by the apply procedure. It is a RECORD, not a mechanism. This
// table is the opposite -- it is MECHANISM: the runner reads it to
// decide whether a brief has already been generated.
//
// `approved_media_id` IS THE READER'S ASSET
// ------------------------------------------
// It is changed ONLY by an explicit approval, never by a generation. That
// is what makes "a failed replacement retains the last approved asset"
// true BY CONSTRUCTION rather than by a careful code path.

export const anatomyIllustrationJobStatus = [
  "pending",
  "generating",
  "succeeded",
  "failed",
  "rejected",
  "superseded",
] as const;
export type AnatomyIllustrationJobStatus =
  (typeof anatomyIllustrationJobStatus)[number];

/**
 * THE BRIEF OF AN UPLOADED PLATE.
 *
 * A plate that was drawn OUTSIDE the pipeline does not have an
 * editorial brief in the prompt sense: there was no prompt to send.
 * What it has is a record of WHAT WAS UPLOADED and under which
 * preparation it was uploaded.
 *
 * It is a distinct shape rather than a partial `AnatomyIllustrationBrief`
 * because a partial brief would claim fields the editor never filled
 * in -- and a brief with empty required fields is a brief that says
 * something untrue.
 */
export interface AnatomyIllustrationUploadBrief {
  /** This plate was brought in, not generated here. */
  uploaded: true;
  /** The preparation of the dish it illustrates. */
  preparationKey: string;
  /** The plain-language scope sentence, if one was given. */
  scopeCaption: string;
  /** The aspect ratio the plate was made at. */
  aspectRatio: string;
}

/** The seven editorial fields of an illustration brief. */
export interface AnatomyIllustrationBrief {
  /** The precise preparation and locality. */
  preparation: string;
  /** The moment the dish is served. */
  servingMoment: string;
  /** The bowl, plate, basket or pan it is in. */
  vessel: string;
  /** The viewpoint -- overhead, three-quarter, from the side. */
  angle: string;
  /** What the reader can point at. */
  visibleComponents: string[];
  /** What must NOT appear. */
  exclusions: string[];
  /**
   * The plain-language scope sentence.
   *
   * It is NOT part of the brief's HASH: it is a caption, not an image
   * input, so re-captioning must not cost a regeneration.
   */
  scopeCaption: string;
  /** The aspect ratio MiniMax was asked for. */
  aspectRatio: string;
}

export const anatomyIllustrationJobs = pgTable(
  "anatomy_illustration_jobs",
  {
    id: uuid("id").primaryKey().default(sql`uuid_generate_v4()`),
    // The dish the illustration is FOR.
    dishId: uuid("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    // WHICH preparation is being illustrated. A dish may have more than
    // one preparation illustrated over time, and each is its own stream.
    preparationKey: text("preparation_key").notNull(),
    // THE IDEMPOTENCY KEY. The sha256 of the canonical brief -- the
    // fields that change the IMAGE.
    briefRevisionHash: text("brief_revision_hash").notNull(),
    // THE BRIEF AS SUBMITTED. This is where an unsaved, not-yet-
    // generated brief lives: the job row is created by the brief save
    // with status 'pending', so the brief has a home from the moment
    // the editor types it.
    brief: jsonb("brief")
      .$type<AnatomyIllustrationBrief | AnatomyIllustrationUploadBrief>()
      .notNull(),
    // The job's state. 'succeeded' is the only state that means there
    // is an asset.
    status: text("status").$type<AnatomyIllustrationJobStatus>().notNull(),
    // The generation facts, recorded so a reader (and a future auditor)
    // can see exactly how the image was made.
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    // The EXACT prompt that was sent. It is the editorial decision, and
    // it must be reproducible and reviewable.
    prompt: text("prompt").notNull(),
    // The sha256 of the prompt, kept next to the prompt itself.
    promptRevision: text("prompt_revision").notNull(),
    // The aspect ratio MiniMax was asked for. It is part of the brief,
    // so it is part of the idempotency key.
    aspectRatio: text("aspect_ratio").notNull(),
    // The asset this job PRODUCED. NULL until the call succeeds.
    assetMediaId: uuid("asset_media_id").references(() => media.id, {
      onDelete: "set null",
    }),
    // The asset the READER SEES. Changed ONLY by an explicit approval.
    approvedMediaId: uuid("approved_media_id").references(() => media.id, {
      onDelete: "set null",
    }),
    // Why the last attempt failed. NULL on success.
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    // How many times a generation was ATTEMPTED for this brief.
    attemptCount: integer("attempt_count").notNull().default(0),
    // Who started the job.
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    // THE IDEMPOTENCY KEY. One job per (dish, preparation, brief
    // revision). This is a UNIQUE constraint and not a plain index,
    // because the runner RELIES on it: a second request for the same
    // brief must find the existing row rather than create a second one.
    idempotencyIdx: uniqueIndex("anatomy_illustration_jobs_idempotency_idx").on(
      t.dishId,
      t.preparationKey,
      t.briefRevisionHash,
    ),
    // The job's stream for one dish.
    dishIdx: index("anatomy_illustration_jobs_dish_idx").on(t.dishId),
    // The job's stream for one dish and preparation, newest first.
    streamIdx: index("anatomy_illustration_jobs_stream_idx").on(
      t.dishId,
      t.preparationKey,
      t.createdAt.desc(),
    ),
    // NO separate index on `approved_media_id`. The reader path looks an
    // approved asset up by `dish_id` and then filters on
    // `approved_media_id IS NOT NULL`, and `anatomy_illustration_jobs_dish_idx`
    // already covers that lookup. A second index over the same rows
    // would be a second thing the migration has to create and the schema
    // has to declare -- and a drift between the two is exactly the kind
    // of thing that only shows up in production.
  }),
);
