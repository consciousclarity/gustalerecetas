import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace"])
    .default("info"),
  DATABASE_URL: z.string().url(),
  CORS_ORIGIN: z.string().default("http://localhost:4321"),
  SESSION_SECRET: z.string().min(32),
  MINIO_ENDPOINT: z.string().url().default("http://127.0.0.1:9000"),
  MINIO_ACCESS_KEY: z.string(),
  MINIO_SECRET_KEY: z.string(),
  MINIO_BUCKET_PUBLIC: z.string().default("gustale-public"),
  MINIO_BUCKET_PRIVATE: z.string().default("gustale-media"),

  // ===================================================================
  // THE AI ILLUSTRATION PIPELINE (Phase C)
  // ===================================================================
  //
  // MiniMax `image-01`, used to generate editorial illustrations of a
  // dish's preparation.
  //
  // The key is OPTIONAL, and that is deliberate. The API must start, and
  // every non-illustration route must work, on a machine that has no
  // MiniMax key at all -- the illustration feature is one feature, and a
  // missing key must not take the site down.
  //
  // So the key is read where it is used, and a missing key becomes a
  // CLEAN error the editor can read, rather than a crash at boot. The
  // admin route that generates an illustration is the only thing that
  // ever looks at it.
  //
  // It is SERVER-SIDE ONLY. It is never sent to the browser, never
  // echoed in a response, and never written to the database.
  MINIMAX_API_KEY: z.string().optional(),

  // Whether the illustration pipeline may call a REAL provider.
  //
  // It defaults to FALSE, so a developer machine -- and CI -- can never
  // spend money by accident. The CI suite mocks the transport entirely,
  // and this flag is the second lock on the same door: even if a test
  // reached the real adapter, it would refuse.
  //
  // It is set to TRUE only where a real generation is intended.
  MINIMAX_LIVE_GENERATION: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),

  // Opt-in Stage 2 A2UI natural-language synthesis via MiniMax text API.
  // Defaults to FALSE so CI and dev stay deterministic at $0 LLM spend.
  A2UI_LIVE_PLANNER: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  MINIMAX_TEXT_MODEL: z.string().default("MiniMax-Text-01"),

  // Opt-in Vision Auto-Annotation for approved anatomy plates (Phase C).
  // Server-side only; defaults to FALSE so CI and dev stay deterministic at $0 spend.
  GEMINI_API_KEY: z.string().optional(),
  VISION_ANNOTATE_MODEL: z.string().default("gemini-3.5-flash-lite"),
  VISION_LIVE_ANNOTATION: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),

  // "Find it near you" — the nearby-place lookup on dish pages.
  //
  // Both are OpenStreetMap's public services by default. They are
  // shared and free, with usage policies (an identifying User-Agent,
  // at most one geocode a second, no heavy use), which the route keeps
  // by caching and by its own rate limit. Point these at a private
  // instance if traffic ever outgrows the public ones.
  //
  // Overpass is asked in order, falling through to the next server when
  // one is slow or down (see lib/nearby/overpass.ts). A comma-separated
  // list; NEARBY_OVERPASS_URL, if set, goes first.
  NEARBY_OVERPASS_URLS: z
    .string()
    .default(
      [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
      ].join(","),
    )
    .transform((v) =>
      v
        .split(",")
        .map((u) => u.trim())
        .filter((u) => /^https:\/\//.test(u)),
    ),
  NEARBY_OVERPASS_URL: z.string().url().optional(),
  NEARBY_NOMINATIM_URL: z
    .string()
    .url()
    .default("https://nominatim.openstreetmap.org/search"),
  NEARBY_USER_AGENT: z
    .string()
    .min(8)
    .default("Gustale/1.0 (+https://gustale.com; find-it-near-you)"),
  // The local copy of OSM's eating places (lib/nearby/localData.ts).
  // The deploy mounts the host's /srv/gustale-nearby read-only at
  // /data/nearby; `current` is a symlink to the newest release. When the
  // directory is missing or empty, the lookup falls back to Overpass.
  NEARBY_DATA_DIR: z.string().default("/data/nearby/current"),

  // Better-auth
  // Production: https://gustale.com. Dev: http://localhost:4000. Must NOT have a trailing slash.
  BETTER_AUTH_URL: z.string().url().default("http://localhost:4000"),
  // The WebAuthn RP ID.
  //
  // It was DERIVED from BETTER_AUTH_URL's hostname, which made it
  // `api.gustale.com` in production. That is a SIBLING of
  // `gustale.com`, not a suffix of it, so a passkey registered under
  // it could not be used on the site's own pages -- and the value
  // changed silently if BETTER_AUTH_URL ever changed.
  //
  // `gustale.com` is the registrable domain of the whole tree, so one
  // RP ID covers every host under it: `gustale.com` itself and
  // `api.gustale.com`.
  //
  // It is explicit now, not derived. Any host on a DIFFERENT
  // registrable domain would not accept a passkey scoped to
  // `gustale.com`, because WebAuthn requires the RP ID to be the
  // caller's effective domain or a registrable-domain suffix of it.
  //
  // The value was changed on 2026-11-14 with ZERO passkeys registered
  // (the table had 0 rows), so no credential was stranded. Changing it
  // later is a ONE-WAY operation: the RP ID is hashed into the
  // credential, so every existing passkey would have to be re-enrolled.
  PASSKEY_RP_ID: z.string().default("gustale.com"),
  // 32+ random chars; used to sign session cookies and CSRF tokens.
  BETTER_AUTH_SECRET: z.string().min(32),
  // Google OAuth (optional — provider is only enabled when both are set)
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  // Resend for magic links (optional — magic links are disabled when missing)
  RESEND_API_KEY: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error(
    "Invalid environment variables:",
    parsed.error.flatten().fieldErrors,
  );
  process.exit(1);
}

export const env: Env = parsed.data;
