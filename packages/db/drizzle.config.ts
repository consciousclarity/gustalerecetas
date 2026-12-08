import { defineConfig } from "drizzle-kit";

// DATABASE_URL IS REQUIRED.
//
// There used to be a fallback here:
//
//     "postgresql://app:<password>@127.0.0.1:5433/gustale"
//
// That was a real credential for a real role on the LIVE cluster,
// committed to a PUBLIC repository -- so it was readable by anyone
// who cloned it, and it stayed readable in the git history long after
// the file itself was fixed. The role's password was rotated when the
// leak was found; the fallback is not coming back.
//
// drizzle-kit does NOT auto-load .env, so DATABASE_URL has to be in
// the environment. The canonical local value lives in apps/api/.env;
// export it before running:
//
//     set -a; . apps/api/.env; set +a
//     pnpm --filter @gustale/db run generate
//
// CI and the nightly workflow set it at the workflow level.
//
// If it is missing, this config FAILS LOUDLY. It does not pick a
// database for you: a config that silently chooses a target is how a
// diagnostic ends up pointed at production.
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL is required by packages/db/drizzle.config.ts. " +
      "The canonical local value is in apps/api/.env -- export it first " +
      "(set -a; . apps/api/.env; set +a).",
  );
}

export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: databaseUrl,
  },
  // Don't try to introspect — we're generating fresh from schema.
  verbose: true,
  strict: true,
});
