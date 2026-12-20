/**
 * Stage 3 — Authenticated A2UI Contributor Draft Copilot routes.
 *
 *   - `GET  /api/a2ui/draft-catalog` — publishes the draft-copilot v1 catalog
 *   - `POST /api/a2ui/draft-assist`  — strictly authenticated via
 *     `app.requireUser(request)` (HTTP 401 for anonymous requests). Performs
 *     ZERO database writes and returns a validated A2UI Draft Review surface
 *     (deterministic by default, with opt-in MiniMax refinement when
 *     `A2UI_LIVE_PLANNER=true`).
 */

import type { FastifyInstance } from "fastify";
import { GUSTALE_DRAFT_A2UI_CATALOG } from "../lib/a2ui/draft-catalog.js";
import {
  type DraftAssistRequest,
  type DraftAssistResponse,
  draftAssistRequestSchema,
} from "../lib/a2ui/draft-copilot.js";
import {
  type PlanDraftSurfaceOptions,
  planDraftA2UISurface,
} from "../lib/a2ui/draft-planner.js";
import { assertNoResearchFurniture } from "../lib/a2ui/sanitize.js";

export interface A2UIDraftRouteOptions {
  grounder?: (input: DraftAssistRequest) => Promise<DraftAssistResponse>;
  plannerOptions?: PlanDraftSurfaceOptions;
}

export function registerA2UIDraftRoutes(
  app: FastifyInstance,
  options?: A2UIDraftRouteOptions,
): void {
  // Authoritative Stage 3 Draft Copilot A2UI v1.0 catalog
  app.get("/api/a2ui/draft-catalog", async (_request, reply) => {
    return reply
      .header("Cache-Control", "public, max-age=3600")
      .type("application/schema+json; charset=utf-8")
      .send(GUSTALE_DRAFT_A2UI_CATALOG);
  });

  app.post("/api/a2ui/draft-assist", async (request, reply) => {
    // Strictly require a signed-in Better-auth user (matches POST /api/dishes)
    await app.requireUser(request);

    const parsed = draftAssistRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "invalid_request",
        details: parsed.error.flatten(),
      });
    }

    const ground =
      options?.grounder ??
      (await import("../lib/a2ui/draft-grounder.js"))
        .groundAndBuildDraftSurface;

    const baseSurface = await ground(parsed.data);
    assertNoResearchFurniture(baseSurface);

    const plannedSurface = await planDraftA2UISurface(
      parsed.data,
      baseSurface,
      undefined,
      {
        ...options?.plannerOptions,
        onFallback: (reason) => {
          app.log.warn(
            { surfaceId: baseSurface.surface.surfaceId, reason },
            "a2ui MiniMax draft planner fell back to deterministic surface",
          );
          options?.plannerOptions?.onFallback?.(reason);
        },
      },
    );
    assertNoResearchFurniture(plannedSurface);

    return reply.code(200).send(plannedSurface);
  });
}
