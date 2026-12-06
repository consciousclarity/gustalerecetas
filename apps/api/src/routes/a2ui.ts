/**
 * Fastify 5 A2UI v1.0 routes for Gustale.
 *
 * Endpoints (register static-before-parametric in `apps/api/src/server.ts`):
 *   - `GET  /api/a2ui/catalog` — publishes `catalog.v1.json` schema contract
 *   - `POST /api/a2ui/stream`  — streams `createSurface` -> `updateDataModel`
 *                                -> `updateComponents` -> `done` over SSE
 *
 * Zero impact on existing routes, zero DB writes, zero CORS surprises
 * (clients call same-origin `/api/a2ui/*` via Caddy).
 */

import type { FastifyInstance } from "fastify";
import { GUSTALE_A2UI_CATALOG } from "../lib/a2ui/catalog.js";
import {
  type PlanSurfaceOptions,
  planA2UISurface,
} from "../lib/a2ui/planner.js";
import {
  type A2UIExplorationDataModel,
  type A2UIStreamRequest,
  type A2UIWireEnvelope,
  GUSTALE_A2UI_CATALOG_ID,
  GUSTALE_A2UI_PROTOCOL_VERSION,
  streamRequestSchema,
} from "../lib/a2ui/protocol.js";
import { assertNoResearchFurniture } from "../lib/a2ui/sanitize.js";

export interface A2UIRouteOptions {
  grounder?: (input: A2UIStreamRequest) => Promise<A2UIExplorationDataModel>;
  plannerOptions?: PlanSurfaceOptions;
}

function writeSseEnvelope(
  stream: NodeJS.WritableStream,
  envelope: A2UIWireEnvelope,
): void {
  stream.write(`data: ${JSON.stringify(envelope)}\n\n`);
}

export function registerA2UIRoutes(
  app: FastifyInstance,
  options?: A2UIRouteOptions,
): void {
  // Authoritative A2UI v1.0 catalog document (bundled via TS for Docker `dist/`)
  app.get("/api/a2ui/catalog", async (_request, reply) => {
    return reply
      .header("Cache-Control", "public, max-age=3600")
      .type("application/schema+json; charset=utf-8")
      .send(GUSTALE_A2UI_CATALOG);
  });

  // Streaming A2UI surface endpoint (SSE framing with JSON envelopes)
  app.post("/api/a2ui/stream", async (request, reply) => {
    const parsed = streamRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "invalid_request",
        details: parsed.error.flatten(),
      });
    }

    const input = parsed.data;
    const controller = new AbortController();
    // Listen on `reply.raw` (not `request.raw`): in Node HTTP servers,
    // `request.raw` emits `close` as soon as the POST body finishes reading,
    // which would abort the stream before the first SSE frame is written.
    reply.raw.on("close", () => {
      if (!reply.raw.writableEnded) controller.abort();
    });

    // Resolve default Drizzle/PostGIS grounder lazily so route unit tests can
    // inject a deterministic fixture grounder without requiring DATABASE_URL.
    const ground =
      options?.grounder ??
      (await import("../lib/a2ui/grounder.js")).buildGroundedExploration;

    // Ground BEFORE hijacking the stream so 400/404 validation errors return
    // clean HTTP status codes rather than mid-stream SSE failures.
    const dataModel = await ground(input);
    assertNoResearchFurniture(dataModel);

    const planned = await planA2UISurface(input, dataModel, controller.signal, {
      ...options?.plannerOptions,
      onFallback: (reason) => {
        app.log.warn(
          { surfaceId: input.surfaceId, reason },
          "a2ui MiniMax planner fell back to deterministic surface",
        );
        options?.plannerOptions?.onFallback?.(reason);
      },
    });
    assertNoResearchFurniture(planned.components);

    // Preserve any headers set by @fastify/cors / @fastify/helmet
    const headers: Record<string, string | string[] | number> = {};
    for (const [key, value] of Object.entries(reply.getHeaders())) {
      if (value !== undefined) headers[key] = value;
    }
    headers["Content-Type"] = "text/event-stream; charset=utf-8";
    headers["Cache-Control"] = "no-cache, no-transform";
    headers.Connection = "keep-alive";
    headers["X-Accel-Buffering"] = "no";

    reply.hijack();
    reply.raw.writeHead(200, headers);

    try {
      if (!controller.signal.aborted) {
        writeSseEnvelope(reply.raw, {
          createSurface: {
            surfaceId: input.surfaceId,
            catalogId: GUSTALE_A2UI_CATALOG_ID,
            protocolVersion: GUSTALE_A2UI_PROTOCOL_VERSION,
            locale: input.locale,
          },
        });
      }

      if (!controller.signal.aborted) {
        writeSseEnvelope(reply.raw, {
          updateDataModel: {
            surfaceId: input.surfaceId,
            path: "/",
            value: dataModel,
          },
        });
      }

      if (!controller.signal.aborted) {
        writeSseEnvelope(reply.raw, {
          updateComponents: {
            surfaceId: input.surfaceId,
            rootId: planned.rootId,
            components: planned.components,
          },
        });
      }

      if (!controller.signal.aborted) {
        writeSseEnvelope(reply.raw, {
          done: {
            surfaceId: input.surfaceId,
            plannerMode: planned.plannerMode,
          },
        });
      }
    } catch (err) {
      app.log.error(
        { err, surfaceId: input.surfaceId },
        "a2ui SSE write error",
      );
      if (!controller.signal.aborted) {
        writeSseEnvelope(reply.raw, {
          error: {
            surfaceId: input.surfaceId,
            code: "stream_failed",
            message: "Unable to complete this atlas surface.",
          },
        });
      }
    } finally {
      reply.raw.end();
    }
  });
}
