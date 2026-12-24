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
import {
  dishAccompanimentSchema,
  dishIngredientRoleSchema,
  dishSensoryProfileSchema,
  dishServingProfileSchema,
} from "./spectrum.js";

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
 * The CULTURE ITEM's KIND -- the closed vocabulary the database
 * enforces with a CHECK constraint on `dish_culture_items.kind`.
 *
 * A bundle may not add to this list. The list is the platform's, and
 * a bundle that needs a kind the platform does not have says so in
 * prose instead of inventing a value the database will refuse.
 */
export const cultureItemKindSchema = z.enum([
  "occasion",
  "serving",
  "eating",
  "making",
  "meaning",
  "naming",
  "community_account",
]);

/**
 * The VENUE's ROLE -- the closed vocabulary the database enforces with
 * a CHECK constraint on `dish_venues.role`.
 */
export const venueRoleSchema = z.enum([
  "credited_with",
  "early_recorded",
  "long_standing",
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
 * THE DIVERGENCE AXES (migration 0077) -- what a regional form changes,
 * in the structured vocabulary the page's forms table reads.
 *
 * The database column is `dish_practice_notes.divergence_axes` (jsonb,
 * NOT NULL, default `{}`), and the reader selects a form ONLY when the
 * axes are not empty:
 *
 *   WHERE n.kind = 'preparation'
 *     AND n.dimension = 'regional_style'
 *     AND n.divergence_axes <> '{}'::jsonb
 *
 * So an axis key that is not one of these seven would be written and
 * never read. The object is `.strict()` for that reason: an unknown
 * key is a refusal, not a silent no-op.
 *
 * The keys mirror `DishDivergenceAxes` in apps/web/src/types/dish.ts.
 */
const axisText = z
  .string()
  .min(1, "an axis value may not be empty")
  .refine((s) => s.trim().length > 0, {
    message: "an axis value may not be blank",
  });

const divergenceAxesSchema = z
  .object({
    geographic_granularity: axisText.optional(),
    cooking_method: axisText.optional(),
    structure_assembly: axisText.optional(),
    base_thickener: axisText.optional(),
    fat_sweetener_acid: axisText.optional(),
    protein_grain_nut: axisText.optional(),
    orthographic_variants: z.array(axisText).optional(),
  })
  .strict();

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
    /**
     * The item's KIND -- the closed vocabulary the DATABASE enforces.
     *
     * `dish_culture_items.kind` has a CHECK constraint, so a kind
     * outside this list is refused by the WRITE, not by the parser:
     * the bundle parses, the plan is built, and only the insert
     * fails. That is a bad way to learn that a bundle is wrong, so
     * the schema refuses it here too, with a sentence about the
     * bundle.
     *
     * `occasion`  -- the moment in the dish's life: when it is eaten.
     * `serving`   -- how it is made and how it is served.
     * `eating`    -- how it is eaten, at the table.
     * `making`    -- how it is made, and how it travelled.
     * `meaning`   -- what the dish IS, and where it belongs.
     * `naming`    -- what the dish is CALLED.
     * `community_account` -- the community's own account of the dish.
     */
    kind: cultureItemKindSchema,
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
    /**
     * The venue's ROLE -- the closed vocabulary the DATABASE enforces.
     *
     * `dish_venues.role` has a CHECK constraint, so a role outside
     * this list is refused by the WRITE and not by the parser. The
     * three values say three different things: the place is credited
     * WITH the dish, it is where the dish was EARLY RECORDED, or it
     * is a LONG-STANDING presence. Anything more specific than that
     * belongs in `years_label` and `name_gloss`, which are free text.
     */
    role: venueRoleSchema,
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
 * THE LINEAGE ROLE VOCABULARY.
 *
 * `dish_lineages.role` has NO SQL CHECK constraint: the database
 * accepts any text. This list is therefore the ONLY enforcement, and
 * the importer checks against it too -- so a bundle that names a role
 * outside this list is refused with a sentence about the bundle, not
 * written as a row nobody can explain later.
 *
 * @see packages/db/src/schema/index.ts -- `dishLineageRole`, the
 * TypeScript-side source of this list.
 */
export const dishLineageRoleSchema = z.enum([
  "ancestor",
  "descendant",
  "cousin",
  "regional_variant",
  "adaptation",
  "fusion",
  "technique_relative",
  "parallel_evolution",
  "uncertain",
]);

/**
 * The CONFIDENCE vocabulary.
 *
 * `dish_lineages.confidence_level` has no SQL CHECK either; the
 * journey tables' CHECK uses the same four values, so this is one
 * vocabulary for the whole platform.
 */
export const confidenceLevelSchema = z.enum([
  "documented",
  "likely",
  "possible",
  "parallel",
]);

/** The confidence vocabulary the JOURNEY tables enforce in SQL. */
export const journeyConfidenceSchema = z.enum([
  "documented",
  "likely",
  "possible",
  "parallel",
]);

export const journeyDatePrecisionSchema = z.enum([
  "exact",
  "circa",
  "range",
  "century",
  "decade",
  "bce",
  "ce",
  "unknown",
]);

export const journeyEvidenceKindSchema = z.enum([
  "primary_record",
  "scholarly_interpretation",
  "reported_account",
  "reference_work",
  "archival_record",
  "comparison",
]);

export const journeyPlaceRoleSchema = z.enum([
  "attestation",
  "preparation_context",
  "adaptation",
  "reception",
  "circulation",
  "regional_identity",
]);

/**
 * The WHAT-CHANGED vocabulary.
 *
 * This is the axis the Diffusion Map filters on: a beat that records
 * a change to the `ingredient` is a claim that the INGREDIENT
 * travelled, with a place, a date and a source. It is not a claim
 * that the dish contains that ingredient.
 */
export const journeyChangedElementSchema = z.enum([
  "ingredient",
  "spice_profile",
  "cooking_method",
  "shape",
  "filling",
  "dough",
  "grain",
  "preservation_method",
  "serving_context",
  "religious_rule",
  "local_availability",
  "cooking_fat",
  "wrapper",
  "fermentation_time",
]);

/**
 * A LINEAGE LINK: the dish's relation to a shared food lineage.
 *
 * The lineage is named by its SLUG, not its id. The slug is the
 * platform-wide vocabulary's own identity, and it is what a research
 * agent can read and check. The importer resolves the slug against
 * the `lineages` table, and REFUSES the bundle if the slug is not
 * there -- creating a shared vocabulary row is a global editorial act
 * and does not belong inside one dish's bundle.
 */
export const bundleLineageSchema = z
  .object({
    key: z
      .string()
      .min(1)
      .regex(
        /^[a-z0-9][a-z0-9-]*$/,
        "a lineage link key is lower-case letters, digits and dashes",
      ),
    /**
     * The lineage's slug in the `lineages` vocabulary.
     */
    lineage: z
      .string()
      .min(1)
      .regex(
        /^[a-z0-9][a-z0-9-]*$/,
        "a lineage slug is lower-case letters, digits and dashes",
      ),
    /**
     * The relation's ROLE. This is the distinction `/compare` renders:
     * a `cousin` must never look like an `ancestor`.
     */
    role: dishLineageRoleSchema,
    /**
     * How well the relation is documented.
     */
    confidence_level: confidenceLevelSchema.optional(),
    /**
     * What changed between the lineage and this dish, as a list of
     * short strings. It is JSONB in the database.
     */
    changed_elements: z.array(z.string().min(1)).default([]),
    /**
     * A sentence about the relation. This is where the editorial
     * argument goes -- the part a reader actually reads.
     */
    explanation: z.string().min(1).optional(),
    /**
     * The order the lineages are shown in. Lower comes first.
     */
    sort_order: z.number().int().optional(),
  })
  .strict();

/**
 * An INGREDIENT LINK: the dish and one ingredient from the catalogue.
 *
 * The ingredient is named by its slug, for the same reason a lineage
 * is: the slug is the vocabulary's identity. The importer resolves it
 * against `ingredients` and refuses the bundle if the slug is absent.
 */
export const bundleIngredientSchema = z
  .object({
    key: z
      .string()
      .min(1)
      .regex(
        /^[a-z0-9][a-z0-9-]*$/,
        "an ingredient link key is lower-case letters, digits and dashes",
      ),
    /**
     * The ingredient's slug in the `ingredients` catalogue.
     */
    ingredient: z
      .string()
      .min(1)
      .regex(
        /^[a-z0-9][a-z0-9-]*$/,
        "an ingredient slug is lower-case letters, digits and dashes",
      ),
    /**
     * The order the ingredients are shown in. Lower comes first.
     */
    position: z.number().int().optional(),
    /**
     * How much. It is TEXT, deliberately: "2½", "a handful" and
     * "to taste" are real quantities, and a numeric column would
     * throw the meaning away.
     */
    quantity: z.string().min(1).optional(),
    unit: z.string().min(1).optional(),
    is_optional: z.boolean().optional(),
    role: dishIngredientRoleSchema.optional(),
    regional_scope: z.string().min(1).optional(),
    preparation_note: z.string().min(1).optional(),
  })
  .strict();

/**
 * An INGREDIENT CATEGORY link: the dish and one leaf category.
 *
 * Only LEAF categories belong here; the parents are derived. That is
 * a convention, not a constraint, and the importer does not enforce
 * it -- but a bundle that names a parent category produces a row the
 * reader cannot place.
 */
export const bundleIngredientCategorySchema = z
  .object({
    key: z
      .string()
      .min(1)
      .regex(
        /^[a-z0-9][a-z0-9-]*$/,
        "an ingredient category key is lower-case letters, digits and dashes",
      ),
    /**
     * The category's slug in the `ingredient_categories` vocabulary.
     */
    category: z
      .string()
      .min(1)
      .regex(
        /^[a-z0-9][a-z0-9-]*$/,
        "an ingredient category slug is lower-case letters, digits and dashes",
      ),
    /**
     * How the link was established: `preparation`,
     * `description-derived` or `article-derived`.
     */
    provenance: z
      .enum(["preparation", "description-derived", "article-derived"])
      .optional(),
    /**
     * Whether the link is live. `article-derived` requires
     * `provisional`, and the database's trigger enforces that.
     */
    status: z.enum(["active", "provisional"]).optional(),
  })
  .strict()
  /**
   * The pairing the database's trigger enforces: `article-derived`
   * requires `provisional`.
   *
   * It is checked here as well, because a trigger error at apply time
   * reads like a database defect and names no field of the bundle.
   *
   * An OMITTED `status` is not an escape: the column is NOT NULL
   * with the default 'active', and the trigger refuses
   * 'article-derived' with anything but 'provisional'. So the
   * omission is a refusal at the database, and the bundle is
   * refused here first, where the message can name the field.
   */
  .refine(
    (v) => v.provenance !== "article-derived" || v.status === "provisional",
    {
      message:
        "an ingredient category link with the provenance 'article-derived' requires the status 'provisional'",
      path: ["status"],
    },
  );

/**
 * A JOURNEY BEAT: one attested moment in the dish's story.
 *
 * The beat has an author-chosen `key`, and the row's id is DERIVED
 * from it (`uuidv5(NAMESPACE, "journey-beat:<dish>:<key>")`). That
 * matters because the database's own unique constraint is
 * (dish_id, sequence) and `sequence` is POSITIONAL: keying on it
 * would make re-ordering the story rewrite every beat. Here, the
 * beat's identity is stable and its position is data.
 */
export const bundleJourneyBeatSchema = z
  .object({
    key: z
      .string()
      .min(1)
      .regex(
        /^[a-z0-9][a-z0-9-]*$/,
        "a journey beat key is lower-case letters, digits and dashes",
      ),
    /**
     * The place this beat happened at.
     */
    place_name: z.string().min(1),
    /**
     * Where on the map. Both coordinates or neither: a beat with only
     * one of them cannot be drawn.
     */
    lat: z.number().optional(),
    lng: z.number().optional(),
    /**
     * When, approximately. The year is an INTEGER; the label and the
     * precision say how precise it is.
     */
    year_approx: z.number().int().optional(),
    /**
     * The label the beat carries on the page. Short.
     */
    label: z.string().min(1),
    /**
     * A title, when the beat has one.
     */
    title: z.string().min(1).optional(),
    /**
     * How well the beat is attested.
     */
    confidence: journeyConfidenceSchema,
    /**
     * The source key this beat rests on.
     */
    source: z.string().min(1),
    /**
     * WHERE in the source. Required for the same reason it is
     * required everywhere else: a claim with no locator is a rumour.
     */
    locator: locatorSchema,
    /**
     * The source's authors, when the beat names them.
     */
    authors: z.string().min(1).optional(),
    /**
     * How precise the date is.
     */
    date_precision: journeyDatePrecisionSchema.optional(),
    /**
     * A human-readable date, when the year alone is not enough.
     */
    date_label: z.string().min(1).optional(),
    /**
     * What KIND of evidence this is.
     */
    evidence_kind: journeyEvidenceKindSchema.optional(),
    /**
     * What this beat is FOR: the dish is attested here, prepared
     * here, adapted here, received here, circulating here, or this
     * place is its regional identity.
     */
    place_role: journeyPlaceRoleSchema.optional(),
    /**
     * What the source does NOT establish.
     */
    scope_note: z.string().min(1).optional(),
    /**
     * WHAT CHANGED at this beat. This is the axis the Diffusion Map
     * filters on.
     */
    changed_element: journeyChangedElementSchema.optional(),
    changed_from: z.string().min(1).optional(),
    changed_to: z.string().min(1).optional(),
    /**
     * The bounding box of the place, as a JSON array. It is JSONB in
     * the database.
     */
    bounds: z.array(z.number()).default([]),
    /**
     * The regions the place covers, as a JSON array. It is JSONB in
     * the database.
     */
    regions: z.array(z.string()).default([]),
  })
  .strict()
  // Both coordinates or neither: a beat with only a latitude cannot
  // be drawn on a map, and the database would take it.
  .refine((b) => (b.lat === undefined) === (b.lng === undefined), {
    message: "a journey beat carries both lat and lng, or neither",
  })
  // The database's own CHECK: `changed_from` and `changed_to` are
  // both set or both null.
  .refine(
    (b) => (b.changed_from === undefined) === (b.changed_to === undefined),
    {
      message:
        "a journey beat sets both changed_from and changed_to, or neither",
    },
  );

/**
 * A JOURNEY MOVEMENT: the move from one beat to the next.
 *
 * The endpoints are named by BEAT KEY, not by beat id, and the
 * importer resolves them to the derived beat ids. So a movement can
 * be written in the same file as the beats it joins, and the bundle
 * stays free of database ids.
 *
 * The movement's OWN id is derived from its `key`, the same way a
 * beat's is: `uuidv5(NAMESPACE, "journey-movement:<dish>:<key>")`.
 *
 * That is not decoration. `dish_journey_movements` has NO unique
 * constraint on (dish_id, from_beat_id, to_beat_id) -- only a
 * primary key on `id`. So the endpoints are not the row's identity
 * in the database's terms, and a movement that keyed on them would
 * write a SECOND row for the same move on the second apply.
 */
export const bundleJourneyMovementSchema = z
  .object({
    key: z
      .string()
      .min(1)
      .regex(
        /^[a-z0-9][a-z0-9-]*$/,
        "a journey movement key is lower-case letters, digits and dashes",
      ),
    /**
     * The beat the move starts at, by its key.
     */
    from: z.string().min(1),
    /**
     * The beat the move ends at, by its key.
     */
    to: z.string().min(1),
    /**
     * What the move is called on the page.
     */
    label: z.string().min(1),
    /**
     * How well the move is attested.
     */
    confidence: journeyConfidenceSchema,
    /**
     * The source key this movement rests on.
     */
    source: z.string().min(1),
    // NOTE: no `locator`, and no `source_language`.
    //
    // `dish_journey_movements` has only `id`, `dish_id`, the two
    // endpoints, `label`, `confidence` and `source_id`. So a bundle
    // may not carry a locator for a movement: it would look like
    // evidence and be dropped on the floor, which is worse than
    // refusing it. The SOURCE carries the locator instead.
  })
  .strict()
  // The database's own CHECK: `from_beat_id <> to_beat_id`.
  .refine((b) => b.from !== b.to, {
    message: "a journey movement's from and to are different beats",
  });

/**
 * The WHOLE BUNDLE.
 *
 * `bundle_key` is the bundle's identity ACROSS EDITS: it does not
 * change when the content does. The slug is mutable, so the key is
 * not derived from it.
 */
/**
 * PHASE D -- THE PRACTICE NOTES.
 *
 * What the dish is PREPARED like, what it tastes like, what you do AT
 * THE TABLE, what you ASK a kitchen, and where it sits in the world
 * today.
 *
 * ONE SECTION, SEVEN KINDS. The content is heterogeneous but has one
 * shape: a named thing, what it changes, how the cook achieves it, what
 * the diner perceives, and where it is evidenced. That is true of a
 * regional style, of a vessel, of an ordering method and of a
 * present-day context alike -- so it is one keyed list with a `kind`
 * discriminator, the same pattern `journey_beats` uses.
 *
 * THE COMPARISON'S HONESTY RULE. The blueprint's own rule is that "a
 * comparison earns its place if at least two documented examples
 * differ on a named dimension". So a `preparation` note MUST carry a
 * `dimension` and MUST say what changes -- and the reader renders the
 * comparison only when two notes share one dimension. A comparison of
 * two forms that differ in nothing is a list of facts pretending to be
 * a comparison, and this schema refuses to author one.
 *
 * THE OPTIONAL STUDY. A study is used "only if a reader can learn
 * something by operating it", so it carries its own payload and the
 * component refuses to render a study whose payload does not have the
 * shape its kind needs.
 */
export const bundlePracticeNoteSchema = z
  .object({
    /**
     * The note's stable identity. The importer keys on it, so a note
     * keeps its row when the bundle is re-imported.
     */
    key: z
      .string()
      .min(1)
      .regex(
        /^[a-z0-9][a-z0-9-]*$/,
        "a practice note key is lower-case letters, digits and dashes",
      ),
    /**
     * WHICH KIND OF NOTE THIS IS.
     */
    kind: z.enum([
      "preparation",
      "sensory",
      "at_the_table",
      "question",
      "present_day",
      "study",
      "component_link",
    ]),
    /**
     * The order among notes of the SAME kind.
     */
    sequence: z.number().int().positive().default(1),
    /**
     * THE COMPARISON AXIS. Required for `preparation`.
     */
    dimension: z
      .enum([
        "regional_style",
        "cooking_technique",
        "vessel",
        "ordering_method",
        "modern_adaptation",
        "component_dish",
        "related_use",
      ])
      .optional(),
    /**
     * The note's own name.
     */
    label: z.string().min(1),
    /**
     * The name as the local language writes it, when it differs.
     */
    label_local: z.string().min(1).optional(),
    /**
     * WHAT CHANGES: the concrete difference, in the reader's terms.
     */
    what_changes: z.string().min(1).optional(),
    /**
     * HOW THE COOK ACHIEVES IT.
     */
    how_achieved: z.string().min(1).optional(),
    /**
     * WHAT THE DINER PERCEIVES.
     */
    what_is_perceived: z.string().min(1).optional(),
    /**
     * THE SENSORY PORTRAIT (kind='sensory').
     */
    sensory_text: z.string().min(1).optional(),
    /**
     * THE "AT THE TABLE" INSTRUCTIONS (kind='at_the_table').
     */
    instruction_text: z.string().min(1).optional(),
    /**
     * A PRACTICAL QUESTION FOR A KITCHEN (kind='question').
     */
    question_text: z.string().min(1).optional(),
    /**
     * What the question establishes, or the answer.
     */
    answer_text: z.string().min(1).optional(),
    /**
     * PRESENT-DAY CONTEXT (kind='present_day').
     */
    country: z.string().min(1).optional(),
    region: z.string().min(1).optional(),
    /**
     * HOW FAR THIS CONTEXT IS FROM THE LOCAL TRADITION.
     */
    context_kind: z
      .enum([
        "local_tradition",
        "adoption",
        "documented_reception",
        "individual_interpretation",
      ])
      .optional(),
    /**
     * What actually differs, for THIS context.
     */
    difference: z.string().min(1).optional(),
    /**
     * AN OPTIONAL INTERACTIVE STUDY (kind='study').
     */
    study_kind: z
      .enum([
        "before_after_preservation",
        "first_bite_chooser",
        "ordering_guide",
      ])
      .optional(),
    /**
     * The study's own payload: the options, the steps, the answers.
     */
    study_payload: z.record(z.string(), z.unknown()).default({}),
    /**
     * THE OPTIONAL IMAGE FOR THIS NOTE, with its own scope and
     * provenance. It is NOT the dish's main illustration.
     */
    media_key: z.string().min(1).optional(),
    /**
     * The plain-language scope sentence for THIS image.
     */
    scope_caption: z.string().min(1).optional(),
    /**
     * This image's own alt text.
     */
    alt_text: z.string().min(1).optional(),
    /**
     * The source key this note rests on.
     */
    source: z.string().min(1).optional(),
    /**
     * WHERE in the source. A claim with no locator is a rumour.
     */
    locator: locatorSchema.optional(),
    /**
     * What the source does NOT establish.
     */
    scope_note: z.string().min(1).optional(),
    /**
     * THE DIVERGENCE AXES (migration 0077) -- what this form changes.
     *
     * Only a `preparation` note on the `regional_style` dimension is
     * read as a form by the page (see `readDishDivergence`), so the
     * axes are refused anywhere else: a note that carries axes the
     * reader never selects would look written and never appear.
     */
    divergence_axes: divergenceAxesSchema.optional(),
    /**
     * THE PLACE THIS FORM BELONGS TO, as a `geo_entities.id`.
     *
     * Optional, and independent of the free-text `country` / `region`:
     * the reader shows the text, and the id is what a map can resolve.
     */
    geo_entity_id: z.string().uuid().optional(),
    /**
     * THE DISH THIS FORM IS ALSO, as a `dishes.id`.
     *
     * Optional. It is the link the forms table uses to send a reader to
     * a form that has its own page; a form without one stays a row.
     */
    target_dish_id: z.string().uuid().optional(),
    /**
     * THE ROW'S CANONICAL KEY, when the note means a row that already
     * exists under an id this bundle could not otherwise derive.
     *
     * The default id is `uuid5(namespace, "practice-note:<slug>:<key>")`,
     * so a dish whose slug was retired cannot reproduce its own rows:
     * the ids change, the diff plans deletes, and the importer refuses
     * deletes. A note may therefore name the key its row was created
     * under, and the id is derived from THAT -- the same shape culture
     * items and venues already use.
     */
    canonical_key: z
      .string()
      .regex(
        /^practice-note:[a-z0-9-]+:[a-z0-9-]+$/,
        "a canonical key reads practice-note:<dish-slug>:<note-key>",
      )
      .optional(),
  })
  .strict()
  .superRefine((n, ctx) => {
    // AXES ONLY WHERE THE READER READS THEM.
    if (
      n.divergence_axes &&
      !(n.kind === "preparation" && n.dimension === "regional_style")
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["divergence_axes"],
        message:
          "divergence_axes belongs to a preparation note on the regional_style dimension -- that is the only shape the page's forms table reads, so axes anywhere else would be written and never shown",
      });
    }
    // A COMPARISON HAS A DIMENSION. Without one it cannot be compared.
    if (n.kind === "preparation" && !n.dimension) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dimension"],
        message:
          "a preparation note must name the dimension it differs on -- a comparison with no axis is a list of facts",
      });
    }
    // A COMPARISON SAYS WHAT CHANGES.
    if (n.kind === "preparation" && !n.what_changes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["what_changes"],
        message:
          "a preparation note must say what changes -- that is the whole point of the module",
      });
    }
    // A PRESENT-DAY CONTEXT HAS A KIND AND A PLACE.
    if (n.kind === "present_day" && !n.context_kind) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["context_kind"],
        message:
          "a present-day context must say how far it is from the local tradition",
      });
    }
    if (n.kind === "present_day" && !n.country && !n.region) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["country"],
        message:
          "a present-day context must have a place -- a context with no place is a generalisation",
      });
    }
    // A STUDY HAS A KIND.
    if (n.kind === "study" && !n.study_kind) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["study_kind"],
        message: "a study must name the kind of study it is",
      });
    }
    // A QUESTION IS A QUESTION.
    if (n.kind === "question" && !n.question_text) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["question_text"],
        message: "a question note must carry the question",
      });
    }
    // A SENSORY NOTE SAYS SOMETHING.
    if (n.kind === "sensory" && !n.sensory_text) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sensory_text"],
        message: "a sensory note must carry the portrait",
      });
    }
    // AN AT-THE-TABLE NOTE INSTRUCTS.
    if (n.kind === "at_the_table" && !n.instruction_text) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["instruction_text"],
        message: "an at-the-table note must carry the instruction",
      });
    }
  });

export const depthBundleSchema = z
  .object({
    /**
     * The format version. A bundle that does not declare one is
     * refused, because an unversioned format cannot be migrated.
     *
     * It is still 1 after the depth blocks were added, because the
     * new blocks are OPTIONAL and the existing ones mean exactly what
     * they meant before. A version bump would force every existing
     * bundle to be rewritten, and a bundle's bytes are bound by
     * sha256 in `scripts/live-declared-changes.txt` -- so a rewrite
     * would invalidate a review that was already given.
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
    /**
     * The dish's lineage links.
     */
    lineages: z.array(bundleLineageSchema).default([]),
    /**
     * The dish's ingredient links.
     */
    ingredients: z.array(bundleIngredientSchema).default([]),
    /**
     * The dish's ingredient category links.
     */
    ingredient_categories: z.array(bundleIngredientCategorySchema).default([]),
    /**
     * The dish's journey beats, in order.
     */
    journey_beats: z.array(bundleJourneyBeatSchema).default([]),
    /**
     * The dish's journey movements.
     */
    journey_movements: z.array(bundleJourneyMovementSchema).default([]),
    /**
     * PHASE D. The dish's preparations, its sensory portrait, its "at
     * the table" instructions, its kitchen questions, its present-day
     * contexts and its optional interactive study.
     *
     * It DEFAULTS TO EMPTY, which is what keeps every existing bundle
     * 0-delta idempotent: a bundle that declares no practice note
     * produces no diff for the table, because the diff is computed
     * from the bundle's own keys.
     */
    practice_notes: z.array(bundlePracticeNoteSchema).default([]),
    /**
     * DISH DATA SPECTRUM (migration 0076). Optional structured sensory
     * profile, serving profile, and dish accompaniments ("served with").
     * Defaulting to empty/undefined keeps every existing bundle 0-delta.
     */
    sensory_profile: dishSensoryProfileSchema.optional(),
    serving_profile: dishServingProfileSchema.optional(),
    accompaniments: z.array(dishAccompanimentSchema).default([]),
  })
  .strict()
  // At least one row, or the bundle declares nothing and its apply is
  // a no-op that looks like an import.
  .refine(
    (b) =>
      b.culture_items.length > 0 ||
      b.venues.length > 0 ||
      b.lineages.length > 0 ||
      b.ingredients.length > 0 ||
      b.ingredient_categories.length > 0 ||
      b.journey_beats.length > 0 ||
      b.journey_movements.length > 0 ||
      b.practice_notes.length > 0 ||
      b.sensory_profile !== undefined ||
      b.serving_profile !== undefined ||
      b.accompaniments.length > 0,
    {
      message: "a bundle declares at least one row",
    },
  )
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
  .refine(
    (b) => new Set(b.lineages.map((l) => l.key)).size === b.lineages.length,
    { message: "the lineage link keys are not unique" },
  )
  .refine(
    (b) =>
      new Set(b.ingredients.map((i) => i.key)).size === b.ingredients.length,
    { message: "the ingredient link keys are not unique" },
  )
  .refine(
    (b) =>
      new Set(b.ingredient_categories.map((c) => c.key)).size ===
      b.ingredient_categories.length,
    { message: "the ingredient category keys are not unique" },
  )
  .refine(
    (b) =>
      new Set(b.practice_notes.map((n) => n.key)).size ===
      b.practice_notes.length,
    { message: "the practice note keys are not unique" },
  )
  .refine(
    (b) =>
      new Set(b.accompaniments.map((a) => a.key)).size ===
      b.accompaniments.length,
    { message: "the accompaniment keys are not unique" },
  )
  // The (kind, dimension, sequence) triple orders the notes and is
  // unique in the database. Two notes claiming the same place have no
  // defined order, so the bundle refuses to declare them.
  //
  // THE DIMENSION IS PART OF THE PLACE because the comparison orders
  // the notes WITHIN a dimension. A dish may hold a vessel number 1
  // AND a regional-style number 1 at the same time -- bibimbap does
  // exactly that -- so a place of (kind, sequence) would refuse two
  // notes that are perfectly distinct, and the comparison would be
  // impossible to author.
  .refine(
    (b) =>
      new Set(
        b.practice_notes.map(
          (n) => `${n.kind}:${n.dimension ?? ""}:${n.sequence}`,
        ),
      ).size === b.practice_notes.length,
    {
      message:
        "two practice notes claim the same place in the same kind on the same dimension",
    },
  )
  .refine(
    (b) =>
      new Set(b.journey_beats.map((j) => j.key)).size ===
      b.journey_beats.length,
    { message: "the journey beat keys are not unique" },
  )
  .refine(
    (b) =>
      new Set(b.journey_movements.map((j) => j.key)).size ===
      b.journey_movements.length,
    { message: "the journey movement keys are not unique" },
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
  )
  // A movement's endpoints must name beats the bundle declares. A
  // movement that points at a beat nobody wrote is a claim with no
  // anchor, and the importer would have to guess which beat it meant.
  .refine(
    (b) => {
      const beatKeys = new Set(b.journey_beats.map((j) => j.key));
      return b.journey_movements.every(
        (m) => beatKeys.has(m.from) && beatKeys.has(m.to),
      );
    },
    { message: "a journey movement names a beat the bundle does not declare" },
  )
  // A (from, to) pair identifies a movement. Two movements with the
  // same pair have no identity.
  .refine(
    (b) =>
      new Set(b.journey_movements.map((m) => `${m.from}->${m.to}`)).size ===
      b.journey_movements.length,
    { message: "two journey movements share the same from/to pair" },
  );

export type DepthBundle = z.infer<typeof depthBundleSchema>;
export type BundleSource = z.infer<typeof bundleSourceSchema>;
export type BundleCultureItem = z.infer<typeof bundleCultureItemSchema>;
export type BundleVenue = z.infer<typeof bundleVenueSchema>;
