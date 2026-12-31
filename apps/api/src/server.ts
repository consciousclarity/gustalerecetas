import { pathToFileURL } from "node:url";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import Fastify, { type FastifyInstance } from "fastify";
// Side-effect import: registers the FastifyRequest augmentation (request.parts(),
// request.file()) declared in @fastify/multipart's types/index.d.ts. Without
// this import, TS sees the augmentation as orphaned and the route files get
// "Property 'parts' does not exist on FastifyRequest".
import "@fastify/multipart";
import multipart from "@fastify/multipart";
import sensible from "@fastify/sensible";
import { closeDb } from "@gustale/db";
import { env } from "./env.js";
import { registerErrorHandler } from "./errors.js";
import { ensureBuckets, MediaStorageError } from "./lib/minio.js";
import betterAuthPlugin from "./plugins/auth.js";
import authContextPlugin from "./plugins/auth-context.js";
import { registerA2UIRoutes } from "./routes/a2ui.js";
import { registerA2UIDraftRoutes } from "./routes/a2ui-draft.js";
import { registerAdminDishRoutes } from "./routes/admin-dishes.js";
import { registerAdminIllustrationRoutes } from "./routes/admin-illustrations.js";
import { registerAdminRecipeRoutes } from "./routes/admin-recipes.js";
import { registerAtlasRoutes } from "./routes/atlas.js";
import { registerAtlasConnectionsRoute } from "./routes/atlas-connections.js";
import { registerAtlasCountRoutes } from "./routes/atlas-counts.js";
import { registerAtlasPlacesRoute } from "./routes/atlas-places.js";
import { registerCompareRoutes } from "./routes/compare.js";
import { registerContentVersionRoutes } from "./routes/content-version.js";
import { registerDashboardRoutes } from "./routes/dashboard.js";
import { registerDishRoutes } from "./routes/dishes.js";
import { registerDishDepthRoutes } from "./routes/dishes-depth.js";
import { registerDishMediaRoutes } from "./routes/dishes-media.js";
import { registerDishNearbyRoute } from "./routes/dishes-nearby.js";
import { registerDishWriteRoutes } from "./routes/dishes-write.js";
import { registerHealthRoutes } from "./routes/health.js";
import { registerIngredientRoutes } from "./routes/ingredients.js";
import { registerLineageRoutes } from "./routes/lineages.js";
import { registerMediaRoutes } from "./routes/media.js";
import { registerPlaceRoutes } from "./routes/places.js";
import { registerRecipeRoutes } from "./routes/recipes.js";
import { registerSearchRoutes } from "./routes/search.js";
import { registerSourceRoutes } from "./routes/sources.js";
import { registerTaxonomyRoutes } from "./routes/taxonomy.js";
import { registerTaxonomyFamilyRoutes } from "./routes/taxonomy-family.js";
import { registerTranslationReviewRoutes } from "./routes/translation-review.js";

export async function buildServer(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      transport:
        env.NODE_ENV === "development"
          ? {
              target: "pino-pretty",
              options: { translateTime: "HH:MM:ss.l", ignore: "pid,hostname" },
            }
          : undefined,
    },
    trustProxy: true,
    requestIdHeader: "x-request-id",
    requestIdLogLabel: "reqId",
  });

  // Plugins
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, {
    origin: env.CORS_ORIGIN === "*" ? true : env.CORS_ORIGIN.split(","),
    credentials: true,
    // @fastify/cors v11 defaults to the CORS-safelisted methods only
    // (GET, HEAD, POST). The write routes use PUT/PATCH/DELETE, so list
    // them explicitly — this is the v10 default, unchanged behaviour.
    methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE"],
  });
  await app.register(sensible);
  // Multipart for media upload. attachFieldsToBody:false keeps the
  // request.parts() async-iterator API we use in routes/media.ts.
  // attachBodyToFields would be the modern API but the async iterator
  // gives us streaming control, which matters once we lift the 20 MB cap.
  await app.register(multipart, {
    attachFieldsToBody: false,
    limits: {
      fileSize: 20 * 1024 * 1024, // 20 MB — must match MAX_BYTES in routes/media.ts
      files: 1, // single file per upload
    },
  });

  // Auth (better-auth) — mounted at /api/auth/*
  await app.register(betterAuthPlugin);

  // Auth context — resolves request.user and exposes requireRole helper.
  // Must be registered AFTER better-auth (since it calls auth.api.getSession).
  await app.register(authContextPlugin);

  // Error handler
  registerErrorHandler(app);

  // Ensure MinIO buckets exist before accepting traffic. Idempotent.
  // Logged as a warning on failure so the server still boots (degraded
  // mode: routes will return 500 on media ops until the operator fixes
  // MinIO).
  //
  // ONE FAILURE IS NOT DEGRADED MODE. A bucket that cannot be reached is a
  // temporary problem: the media routes return 500 and the site works
  // otherwise. A PRIVATE bucket that grants ANONYMOUS access is not a
  // problem to be tolerated -- every archival master would be downloadable
  // by anyone, with no credit line, and the API would keep serving it as
  // if nothing were wrong. That one stops the process.
  await ensureBuckets().catch((err) => {
    if (
      err instanceof MediaStorageError &&
      err.code === "private_bucket_is_public"
    ) {
      app.log.error(
        { err },
        "REFUSING TO START: the private media bucket is anonymously readable. " +
          "Archival masters must never be reachable without a signed URL.",
      );
      throw err;
    }
    app.log.warn(
      { err },
      "ensureBuckets failed at boot; media routes will return 500 until MinIO is reachable",
    );
  });

  // Routes — register static-before-parametric (P27).
  registerHealthRoutes(app);
  // THE CONTENT VERSION. The rebuild timer and the snapshot fetcher
  // both ask the API what changed. This is that answer.
  registerContentVersionRoutes(app);
  registerDishRoutes(app);
  registerDishDepthRoutes(app);
  // The comparison route: one payload for both dishes, so the reader
  // can put two of them side by side. Registered next to the depth
  // route because it reads the same depth tables.
  registerCompareRoutes(app);
  // A2UI v1.0 explorer routes (static-before-parametric): GET /api/a2ui/catalog
  // and POST /api/a2ui/stream. Additive Stage 1 deterministic composer.
  registerA2UIRoutes(app);
  registerA2UIDraftRoutes(app);
  registerDishWriteRoutes(app);
  // The atlas view: the THREE CONCEPTS, separately (ADR-004). It is
  // ADDITIVE — `GET /api/dishes/:slug` keeps its shape, because the
  // SSG build and the web client consume it.
  registerAtlasRoutes(app);
  // The DEFINED counts — the catalogue's, each one saying what it
  // counts. ADR-004's F7: the homepage's four numbers were computed
  // from the legacy taxonomy and labelled a technique "lineages".
  registerAtlasCountRoutes(app);
  registerAtlasConnectionsRoute(app);
  // The atlas's PLACES, in one payload: each place with its centroid,
  // its evidence state and its families. One request for the whole
  // page -- the per-place read would be one request per place.
  registerAtlasPlacesRoute(app);
  // The PLACE page's data: the dishes associated with a place, grouped
  // by relationship type (P4).
  registerPlaceRoutes(app);
  // The FAMILY page's taxonomy: the dimension, the definition, the
  // inclusion criteria, and the note that classification does not imply
  // ancestry (P4).
  registerTaxonomyFamilyRoutes(app);
  registerTranslationReviewRoutes(app);
  registerAdminDishRoutes(app);
  // The AI ILLUSTRATION PIPELINE (Phase C). Admin-only: a contributor
  // cannot generate, approve, reject, roll back or annotate an
  // illustration. None of it is on a reader's path.
  await app.register(registerAdminIllustrationRoutes);
  registerAdminRecipeRoutes(app);
  registerTaxonomyRoutes(app);
  registerLineageRoutes(app);
  await app.register(registerIngredientRoutes);
  // The RECIPES: the feed, the hub and the recipe page (ADR-007-A1
  // §5). Every one of them reads `recipe_published` — the view, not
  // the table — so the publish gate is in ONE place and cannot be
  // forgotten on one route.
  await app.register(registerRecipeRoutes);
  // The two new route groups are FastifyPluginAsync — await their register
  // so any errors during plugin init (e.g. multipart schema) surface here
  // rather than as a 500 on the first request.
  await app.register(registerMediaRoutes);
  await app.register(registerDishMediaRoutes);
  registerDashboardRoutes(app);
  registerSearchRoutes(app);
  // "Find it near you" on dish pages: places near a point, from
  // OpenStreetMap. Calls two shared public services, so it carries its
  // own cache and rate limit and does not log the reader's position.
  registerDishNearbyRoute(app);
  registerSourceRoutes(app);

  // Graceful shutdown
  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, "shutting down");
    try {
      await app.close();
      await closeDb();
    } catch (err) {
      app.log.error({ err }, "error during shutdown");
    }
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));

  return app;
}

// pathToFileURL normalizes Windows paths (D:\... → file:///D:/...) so this
// check works on both macOS/Linux and Windows.
const isMain =
  process.argv[1] != null &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  buildServer()
    .then((app) => app.listen({ host: env.HOST, port: env.PORT }))
    .then((address) => {
      // eslint-disable-next-line no-console
      console.log(`Gustale API listening at ${address}`);
    })
    .catch((err) => {
      // eslint-disable-next-line no-console
      console.error("Failed to start server:", err);
      process.exit(1);
    });
}
