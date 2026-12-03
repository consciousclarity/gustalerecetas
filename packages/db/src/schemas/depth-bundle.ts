/**
 * The DISH DEPTH BUNDLE schema.
 *
 * A bundle is a DECLARATIVE file (YAML) that carries one dish's whole
 * depth record: its sources, its culture items, its venues, their
 * translations. It is applied by `scripts/gustale-import`, which
 * validates it, diffs it against the CURRENT state of the database,
 * and -- only with `--apply` -- writes it as ONE transaction.
 *
 * WHY A SCHEMA AT ALL, AND WHY STRICT
 *
 * The bundle is written by a research agent and read by a program that
 * writes to a live database. A typo in a key name must be a REFUSAL,
 * not a silently ignored field: a bundle that says `place_lable` would
 * otherwise apply cleanly and write nothing at all, and the failure
 * would look like "the importer is broken" instead of "the file is
 * wrong". So every object is `.strict()`: an unknown key is an error.
 *
 * THE TWO RULES THAT ARE NOT EXPRESSIBLE IN A SCHEMA
 *
 * These are enforced by `scripts/gustale-import` and by the bundle
 * validator, because they need the DATABASE:
 *
 *   1. Every `source.id` must resolve to a source the bundle declares
 *      or to one that already exists on the target database.
 *   2. Every source a claim relies on must be of a USABLE tier. S6
 *      (Wikipedia) and S7 (unverified) may corroborate but never
 *      stand alone.
 *
 * They are stated here because the schema is where a reader looks for
 * "what makes a bundle valid", and a rule that is not mentioned here
 * looks like a rule that does not exist.
 *
 * THE LOCATOR RULE
 *
 * Every claim carries a `locator`: the precise place in the source
 * where the claim comes from -- a paragraph, a sentence, a quoted
 * phrase. It is NOT optional and it may not be empty. A bundle that
 * says "this source says this" without saying WHERE is not evidence,
 * it is a rumour, and a rumour is exactly what a depth record must
 * not contain.
 *
 * @see scripts/gustale-import -- the importer that reads this.
 * @see db/migrations/0073_bundles_applied_ledger.sql -- the ledger.
 */

import { z } from "zod";

/**
 * The UUIDv5 namespace for SOURCE ids.
 *
 * A source's id is DERIVED, never chosen: it is
 * `uuidv5(NAMESPACE, <the bare source key>)`. So `s01-difangzhi`
 * always has the same id, on every machine, forever. That is what
 * makes a bundle portable between databases and what makes a second
 * apply a no-op instead of a duplicate.
 *
 * The namespace is FIXED and must never be regenerated. It was
 * derived once, deliberately, and it is recorded here so that a
 * regenerated UUID namespace cannot silently orphan every source row.
 */
export const SOURCE_UUID_NAMESPACE = "6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607";

/** The source tiers that may CARRY a claim on their own. */
export const USABLE_SOURCE_CLASSES = ["S1", "S2", "S3", "S4", "S5"] as const;

/** The source tiers that may only CORROBORATE. */
export const CORROBORATING_SOURCE_CLASSES = ["S6", "S7"] as const;

export const sourceClassSchema = z.enum([
  "S1",
  "S2",
  "S3",
  "S4",
  "S5",
  "S6",
  "S7",
]);

/**
 * A locator: WHERE in the source the claim is.
 *
 * Non-empty, and not whitespace. It is a free string because the
 * shapes differ per source: a paragraph, a sentence, a panel heading,
 * a quoted phrase with its opening characters.
 */
const locatorSchema = z
  .string()
  .min(1, "a locator is required: say WHERE in the source the claim is")
  .refine((s) => s.trim().length > 0, {
    message: "a locator may not be blank",
  });

/**
 * The source tiers a bundle may set.
 *
 * A bundle may set a tier it KNOWS. It may not set S6 or S7 on a
 * source it is claiming something from: S6 is Wikipedia and S7 is
 * unverified, and neither may carry a claim.
 */
const declaredSourceClassSchema = z
  .enum(["S1", "S2", "S3", "S4", "S5"])
  .or(z.literal("S6"))
  .or(z.literal("S7"));

/**
 * A SOURCE the bundle declares.
 *
 * The `id` is the DERIVED uuidv5 of the `key`. The importer recomputes
 * it and refuses the bundle if they disagree, so a hand-edited id
 * cannot point one source at another source's row.
 */
export const bundleSourceSchema = z
  .object({
    /**
     * The bare key, e.g. `s01-difangzhi`. This is the source's
     * identity across edits, and the string the uuidv5 is computed
     * from. It is BARE: not `source:s01-difangzhi`. The prefix is
     * part of the derivation, not the key.
     */
    key: z
      .string()
      .min(1)
      .regex(
        /^[a-z0-9][a-z0-9-]*$/,
        "a source key is lower-case letters, digits and dashes",
      ),
    /**
     * The derived uuid. Checked against `key` by the importer.
     */
    id: z.string().uuid(),
    source_type: z.string().min(1),
    title: z.string().min(1),
    url: z.string().url().optional(),
    year: z.number().int().optional(),
    language: z.string().min(1).default("zh"),
    citation_text: z.string().min(1).optional(),
    /**
     * The tier. A bundle may only set a USABLE tier on a source it
     * claims from; a corroborating source is left at its existing tier
     * (or S6, the default for a source it does not yet classify).
     */
    source_class: declaredSourceClassSchema.optional(),
  })
  .strict();

/**
 * A CULTURE ITEM: one practice, one moment, one place.
 *
 * This is the "depth" of a dish: the things a dish page says that a
 * dish NAME cannot. It is deliberately SMALL: a culture item is one
 * claim with a source and a locator, not an essay.
 */
export const bundleCultureItemSchema = z
  .object({
    /**
     * The item's own key within the bundle. It is the bundle's
     * reference to this row, and it is how the importer's output
     * names it. It is NOT a database id: the row's real id is
     * resolved from the database, by the natural key below.
     */
    key: z
      .string()
      .min(1)
      .regex(
        /^[a-z0-9][a-z0-9-]*$/,
        "a culture item key is lower-case letters, digits and dashes",
      ),
    kind: z.string().min(1),
    /**
     * The item's CANONICAL key -- `culture:<n>` -- when it has one.
     *
     * A bundle's own `key` names the row WITHIN the bundle, and the
     * order of a bundle's items is the author's, not the database's.
     * But a row that already exists in the database has an id that
     * some earlier apply decided, and a bundle that is meant to
     * REPRODUCE that row must reproduce its id too, or it writes a
     * second copy of the same claim.
     *
     * So a bundle may carry the canonical key of the row it means,
     * and the importer derives the row's id from it --
     * `uuidv5(NAMESPACE, <the canonical key>)` -- exactly as a
     * source's id is derived from its key. The id is then a function
     * of the KEY, not a constant pasted into the bundle, so the
     * bundle stays portable and a second apply is a no-op.
     *
     * It is optional: a bundle whose items are all NEW may leave it
     * out, and the importer will then create the row with a fresh
     * id.
     */
    canonical_key: z
      .string()
      .min(1)
      .regex(
        /^culture:\d+$/,
        "a culture item's canonical key is `culture:` followed by a number",
      )
      .optional(),
    place_label: z.string().min(1).optional(),
    period_label: z.string().min(1).optional(),
    label: z.string().min(1),
    scope_note: z.string().min(1).optional(),
    evidence_kind: z.string().min(1).optional(),
    confidence: z.string().min(1).optional(),
    source: z.string().min(1),
    locator: locatorSchema,
    source_language: z.string().min(1).optional(),
    attributed_to: z.string().min(1).optional(),
    /**
     * The translations of THIS item.
     */
    translations: z
      .array(
        z
          .object({
            locale: z.string().min(1),
            label: z.string().min(1),
            scope_note: z.string().min(1).optional(),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();

/**
 * A VENUE: a place, a shop, a room where the dish was eaten.
 */
export const bundleVenueSchema = z
  .object({
    key: z
      .string()
      .min(1)
      .regex(
        /^[a-z0-9][a-z0-9-]*$/,
        "a venue key is lower-case letters, digits and dashes",
      ),
    name: z.string().min(1),
    /**
     * The venue's CANONICAL key -- `venue:<n>` -- when it has one.
     *
     * The same rule as a culture item's canonical key, and for the
     * same reason: a bundle that reproduces a venue which already
     * exists must reproduce its id, and the id is derived from this
     * key rather than pasted in as a constant.
     */
    canonical_key: z
      .string()
      .min(1)
      .regex(
        /^venue:\d+$/,
        "a venue's canonical key is `venue:` followed by a number",
      )
      .optional(),
    name_gloss: z.string().min(1).optional(),
    place_label: z.string().min(1),
    role: z.string().min(1),
    years_label: z.string().min(1).optional(),
    status: z.string().min(1).optional(),
    confidence: z.string().min(1).optional(),
    source: z.string().min(1),
    locator: locatorSchema,
    /**
     * A venue's status may be set by a DIFFERENT source than the one
     * that establishes the venue. When it is, that source is named
     * here -- and the importer refuses a status whose source is not
     * one the bundle declares.
     */
    status_source: z.string().min(1).optional(),
    status_checked_at: z.string().datetime().optional(),
    translations: z
      .array(
        z
          .object({
            locale: z.string().min(1),
            name: z.string().min(1),
            name_gloss: z.string().min(1).optional(),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();

/**
 * The WHOLE BUNDLE.
 *
 * `bundle_key` is the bundle's identity ACROSS EDITS: it does not
 * change when the content does. The slug is mutable, so the key is
 * not derived from it.
 */
export const depthBundleSchema = z
  .object({
    /**
     * The format version. A bundle that does not declare one is
     * refused, because an unversioned format cannot be migrated.
     */
    format_version: z.literal(1),
    /**
     * The bundle's identity across edits.
     */
    bundle_key: z
      .string()
      .min(1)
      .regex(
        /^[a-z0-9][a-z0-9._-]*$/,
        "a bundle key is lower-case letters, digits, dots, dashes and underscores",
      ),
    /**
     * The dish this bundle is about.
     */
    dish: z
      .object({
        slug: z
          .string()
          .min(1)
          .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "a slug is lower-case and dashed"),
        name: z.string().min(1).optional(),
      })
      .strict(),
    /**
     * The sources this bundle declares. A claim may only cite a
     * source that is declared here or that already exists on the
     * target database.
     */
    sources: z.array(bundleSourceSchema).default([]),
    culture_items: z.array(bundleCultureItemSchema).default([]),
    venues: z.array(bundleVenueSchema).default([]),
  })
  .strict()
  // At least one row, or the bundle declares nothing and its apply is
  // a no-op that looks like an import.
  .refine((b) => b.culture_items.length > 0 || b.venues.length > 0, {
    message: "a bundle declares at least one culture item or venue",
  })
  // The bundle's own keys are unique. Two rows with one key have no
  // order and no identity, and a diff over them is undefined.
  .refine(
    (b) =>
      new Set(b.culture_items.map((c) => c.key)).size ===
      b.culture_items.length,
    { message: "the culture item keys are not unique" },
  )
  .refine((b) => new Set(b.venues.map((v) => v.key)).size === b.venues.length, {
    message: "the venue keys are not unique",
  })
  .refine(
    (b) => new Set(b.sources.map((s) => s.key)).size === b.sources.length,
    { message: "the source keys are not unique" },
  )
  // A translation's locale is unique within its parent, because
  // (culture_item_id, locale) and (venue_id, locale) are the
  // database's natural keys.
  .refine(
    (b) =>
      b.culture_items.every(
        (c) =>
          new Set(c.translations.map((t) => t.locale)).size ===
          c.translations.length,
      ),
    { message: "a culture item has two translations for the same locale" },
  )
  .refine(
    (b) =>
      b.venues.every(
        (v) =>
          new Set(v.translations.map((t) => t.locale)).size ===
          v.translations.length,
      ),
    { message: "a venue has two translations for the same locale" },
  );

export type DepthBundle = z.infer<typeof depthBundleSchema>;
export type BundleSource = z.infer<typeof bundleSourceSchema>;
export type BundleCultureItem = z.infer<typeof bundleCultureItemSchema>;
export type BundleVenue = z.infer<typeof bundleVenueSchema>;
