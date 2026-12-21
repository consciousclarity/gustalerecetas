/**
 * Zod validation schemas for the Dish Data Spectrum (migration 0076).
 *
 * Every schema enforces the exact controlled vocabularies constrained in
 * `db/migrations/0076_dish_spectrum.sql` and preserves Gustale's
 * evidence-first invariant: claims may never claim `documented` without
 * a source, and time ranges must be ordered (`min <= max`).
 */

import { z } from "zod";
import {
  accompanimentFrequency,
  accompanimentRole,
  flavorTag,
  heatLevel,
  mealTiming,
  seasonality,
  servingFormat,
  servingTemp,
  spectrumEvidenceStatus,
  textureTag,
} from "../schema/dish-depth.js";
import { dishIngredientRole } from "../schema/dishes.js";

export const spectrumEvidenceStatusSchema = z.enum(spectrumEvidenceStatus);
export const flavorTagSchema = z.enum(flavorTag);
export const heatLevelSchema = z.enum(heatLevel);
export const textureTagSchema = z.enum(textureTag);
export const servingTempSchema = z.enum(servingTemp);
export const servingFormatSchema = z.enum(servingFormat);
export const mealTimingSchema = z.enum(mealTiming);
export const seasonalitySchema = z.enum(seasonality);
export const accompanimentRoleSchema = z.enum(accompanimentRole);
export const accompanimentFrequencySchema = z.enum(accompanimentFrequency);
export const dishIngredientRoleSchema = z.enum(dishIngredientRole);

const slugSchema = z
  .string()
  .min(1)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "must be a lower-case hyphenated slug");

export const dishSensoryProfileSchema = z
  .object({
    flavor_tags: z.array(flavorTagSchema).default([]),
    heat_level: heatLevelSchema.nullable().optional(),
    texture_tags: z.array(textureTagSchema).default([]),
    evidence_status: spectrumEvidenceStatusSchema.default("unverified"),
    disputed: z.boolean().default(false),
    source: z.string().min(1).nullable().optional(),
    locator: z.string().min(1).nullable().optional(),
    scope_note: z.string().min(1).nullable().optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      v.flavor_tags.length === 0 &&
      !v.heat_level &&
      v.texture_tags.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["flavor_tags"],
        message:
          "a sensory profile must declare at least one flavor tag, heat level, or texture tag",
      });
    }
    if (v.evidence_status === "documented" && !v.source) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["source"],
        message: "a documented sensory profile requires a source",
      });
    }
    if (v.source && (!v.locator || v.locator.trim().length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["locator"],
        message: "a sourced sensory profile requires a non-empty locator",
      });
    }
  });

export const dishServingProfileSchema = z
  .object({
    serving_temp: servingTempSchema.nullable().optional(),
    serving_format: servingFormatSchema.nullable().optional(),
    meal_timings: z.array(mealTimingSchema).default([]),
    seasonality: seasonalitySchema.nullable().optional(),
    prep_time_min: z.number().int().min(0).nullable().optional(),
    prep_time_max: z.number().int().min(0).nullable().optional(),
    cook_time_min: z.number().int().min(0).nullable().optional(),
    cook_time_max: z.number().int().min(0).nullable().optional(),
    evidence_status: spectrumEvidenceStatusSchema.default("unverified"),
    disputed: z.boolean().default(false),
    source: z.string().min(1).nullable().optional(),
    locator: z.string().min(1).nullable().optional(),
    scope_note: z.string().min(1).nullable().optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      v.prep_time_min != null &&
      v.prep_time_max != null &&
      v.prep_time_max < v.prep_time_min
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["prep_time_max"],
        message: "prep_time_max must be >= prep_time_min",
      });
    }
    if (
      v.cook_time_min != null &&
      v.cook_time_max != null &&
      v.cook_time_max < v.cook_time_min
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cook_time_max"],
        message: "cook_time_max must be >= cook_time_min",
      });
    }
    if (v.evidence_status === "documented" && !v.source) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["source"],
        message: "a documented serving profile requires a source",
      });
    }
    if (v.source && (!v.locator || v.locator.trim().length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["locator"],
        message: "a sourced serving profile requires a non-empty locator",
      });
    }
  });

export const dishAccompanimentSchema = z
  .object({
    key: z
      .string()
      .min(1)
      .regex(
        /^[a-z0-9][a-z0-9-]*$/,
        "an accompaniment key is lower-case letters, digits and dashes",
      ),
    label: z.string().min(1),
    label_local: z.string().min(1).nullable().optional(),
    role: accompanimentRoleSchema,
    frequency: accompanimentFrequencySchema.default("typical"),
    paired_dish_slug: slugSchema.nullable().optional(),
    paired_ingredient_slug: slugSchema.nullable().optional(),
    region_note: z.string().min(1).nullable().optional(),
    explanation: z.string().min(1).nullable().optional(),
    sequence: z.number().int().min(1).default(1),
    evidence_status: spectrumEvidenceStatusSchema.default("unverified"),
    disputed: z.boolean().default(false),
    source: z.string().min(1).nullable().optional(),
    locator: z.string().min(1).nullable().optional(),
    scope_note: z.string().min(1).nullable().optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.evidence_status === "documented" && !v.source) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["source"],
        message: "a documented accompaniment requires a source",
      });
    }
    if (v.source && (!v.locator || v.locator.trim().length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["locator"],
        message: "a sourced accompaniment requires a non-empty locator",
      });
    }
  });

export const ingredientComponentSchema = z
  .object({
    parent_ingredient_slug: slugSchema,
    component_ingredient_slug: slugSchema,
    is_optional: z.boolean().default(false),
    position: z.number().int().min(0).default(0),
    note: z.string().min(1).nullable().optional(),
    evidence_status: spectrumEvidenceStatusSchema.default("unverified"),
    disputed: z.boolean().default(false),
    source: z.string().min(1).nullable().optional(),
    locator: z.string().min(1).nullable().optional(),
    scope_note: z.string().min(1).nullable().optional(),
  })
  .strict()
  .refine((v) => v.parent_ingredient_slug !== v.component_ingredient_slug, {
    message: "an ingredient cannot be a component of itself",
    path: ["component_ingredient_slug"],
  });

export type DishSensoryProfileInput = z.infer<typeof dishSensoryProfileSchema>;
export type DishServingProfileInput = z.infer<typeof dishServingProfileSchema>;
export type DishAccompanimentInput = z.infer<typeof dishAccompanimentSchema>;
export type IngredientComponentInput = z.infer<
  typeof ingredientComponentSchema
>;
