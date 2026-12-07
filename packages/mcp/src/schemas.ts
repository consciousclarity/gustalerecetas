/**
 * The tool schemas, as zod objects.
 *
 * They live in their own file so the server can both REGISTER them
 * with the SDK and PARSE arguments with them -- the same schema, so
 * what the client is told it may send and what is actually accepted
 * cannot drift apart.
 */
import { z } from "zod";

export const searchDishesSchema = z.object({
  query: z.string().min(1).describe("What to search for."),
  cuisine: z
    .string()
    .optional()
    .describe("Narrow to dishes in this cuisine, by its slug or name."),
  family: z
    .string()
    .optional()
    .describe("Narrow to dishes in this family, by its slug or name."),
  category: z
    .string()
    .optional()
    .describe("Narrow to dishes in this category, by its slug."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .describe("How many results to return. Defaults to 10, maximum 50."),
});

export const getDishSchema = z.object({
  slug: z.string().min(1).describe("The dish's slug, e.g. 'laksa'."),
});

export const getLineageSchema = z.object({
  slug: z.string().min(1).describe("The dish's slug."),
});

export const compareDishesSchema = z.object({
  slugA: z.string().min(1).describe("The first dish's slug."),
  slugB: z.string().min(1).describe("The second dish's slug."),
});

export const getSourcesForDishSchema = z.object({
  slug: z.string().min(1).describe("The dish's slug."),
  includeUnverified: z
    .boolean()
    .optional()
    .describe(
      "Include the claims that are still being researched. Defaults to false.",
    ),
});

export const getSourcingDifficultySchema = z.object({
  slug: z.string().min(1).describe("The dish's slug."),
  region: z
    .string()
    .optional()
    .describe("The region to assess, e.g. 'Southeast Asia'."),
  countryCode: z
    .string()
    .optional()
    .describe("The ISO country code to assess, e.g. 'US'."),
});

/** Every tool's schema, by name. */
export const TOOL_SCHEMAS = {
  search_dishes: searchDishesSchema,
  get_dish: getDishSchema,
  get_lineage: getLineageSchema,
  compare_dishes: compareDishesSchema,
  get_sources_for_dish: getSourcesForDishSchema,
  get_sourcing_difficulty: getSourcingDifficultySchema,
} as const;

/** The tool names. */
export type ToolName = keyof typeof TOOL_SCHEMAS;
