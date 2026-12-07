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

/**
 * A tool's input schema, as JSON Schema.
 *
 * WHY THIS EXISTS
 * ---------------
 * The MCP wire format carries JSON Schema. A zod object is NOT JSON
 * Schema: serialising one emits zod's own internals --
 *
 *     { "def": { "type": "object", "shape": { "query": { "def": {
 *       "type": "string", "checks": [{}] } } } } }
 *
 * -- which a client cannot read. Claude Desktop, Cursor and Antigravity
 * all look for `type`, `properties` and `required`, and a tool whose
 * schema has none of them cannot be called: the client cannot tell
 * what arguments to send.
 *
 * The low-level `Server.setRequestHandler` does NOT convert for you.
 * `McpServer` does, because it takes the zod schema and converts it
 * on the way out -- but this server uses the low-level server, so the
 * conversion has to be explicit.
 *
 * So `z.toJSONSchema` does it here, once, and the result is what
 * goes on the wire.
 */
export function toJsonSchema(schema: (typeof TOOL_SCHEMAS)[ToolName]): {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
} {
  const json = z.toJSONSchema(schema, { io: "input" }) as Record<
    string,
    unknown
  >;

  // The `$schema` key is the DIALECT the schema is written in. It is
  // legal, but it is noise on a tool definition -- and a client that
  // does not expect it treats the whole object as unknown. So it goes,
  // and `type`, `properties` and `required` sit cleanly at the top.
  const { $schema: _dialect, ...rest } = json;

  const result = rest as {
    type?: string;
    properties?: Record<string, unknown>;
    required?: string[];
  };

  return {
    type: "object",
    properties: result.properties ?? {},
    ...(result.required && result.required.length > 0
      ? { required: result.required }
      : {}),
  };
}

/** Every tool's JSON Schema, by name. */
export const TOOL_JSON_SCHEMAS = {
  search_dishes: toJsonSchema(searchDishesSchema),
  get_dish: toJsonSchema(getDishSchema),
  get_lineage: toJsonSchema(getLineageSchema),
  compare_dishes: toJsonSchema(compareDishesSchema),
  get_sources_for_dish: toJsonSchema(getSourcesForDishSchema),
  get_sourcing_difficulty: toJsonSchema(getSourcingDifficultySchema),
} as const;
