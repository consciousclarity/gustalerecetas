import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as authSchema from "./schema/auth.js";
import * as allSchema from "./schema/index.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

// Singleton postgres client + drizzle wrapper.
// One process, one pool, one schema reference.
const client = postgres(connectionString, {
  max: 10,
  idle_timeout: 30,
  connect_timeout: 10,
});

/**
 * Drizzle's `drizzle({ schema })` option expects ONLY pgTable objects. It chokes on
 * enum value arrays (userRole, categorySource, etc.) and type-only exports because
 * it calls `Object.getPrototypeOf(value).constructor` on every value during
 * relation extraction, which throws on plain objects.
 *
 * We filter the namespace down to actual pgTable instances by checking for the
 * `drizzle:BaseName` symbol that pgTable stamps on every table.
 */
const DRIZZLE_BASE_NAME = Symbol.for("drizzle:BaseName");
const isDrizzleTable = (
  v: unknown,
): v is { readonly [DRIZZLE_BASE_NAME]: string } =>
  !!v && typeof v === "object" && DRIZZLE_BASE_NAME in v;

const schema = Object.fromEntries(
  [...Object.entries(allSchema), ...Object.entries(authSchema)].filter(
    ([, v]) => isDrizzleTable(v),
  ),
);

export const db = drizzle(client, { schema });
export type DB = typeof db;

export async function closeDb(): Promise<void> {
  await client.end();
}

/**
 * The names of the columns of `public.media` that carry a row's
 * provenance.
 *
 * This runs on the RAW client, not through `db.execute`, for two
 * reasons:
 *
 *   1. It must be able to run BEFORE anything else has used the
 *      connection, and it must not be confused with an application
 *      query. A test that mocks `db.execute` still gets a truthful
 *      answer here.
 *   2. It is a CAPABILITY PROBE, not a query about the data. It asks
 *      the database what shape it is in, which is a different question
 *      from any the application asks.
 */
export async function mediaProvenanceColumns(): Promise<string[]> {
  const result = await client.unsafe(`
    SELECT column_name
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'media'
       AND column_name IN (
         'rights_statement', 'source_url', 'holding_institution',
         'rights_credit', 'rights_transformations', 'rights_share_alike'
       )
  `);
  return (result as unknown as Array<{ column_name: string }>).map(
    (r) => r.column_name,
  );
}

export * from "./schema/auth.js";
export * from "./schema/index.js";
export * from "./schemas/divergence.js";
export * from "./schemas/spectrum.js";
export { schema };
