/**
 * Stage 3 — Authenticated A2UI Contributor Draft Copilot route.
 *
 * `POST /api/a2ui/draft-assist`
 *   - Strictly authenticated via `app.requireUser(request)` (returns HTTP 401
 *     for anonymous requests).
 *   - Performs ZERO database writes — returns a validated A2UI Draft Review
 *     surface that populates `NewDishForm` for human review before standard
 *     `POST /api/dishes` submission.
 */

import type { FastifyInstance } from "fastify";
import {
  type DraftAssistRequest,
  type DraftAssistResponse,
  draftAssistRequestSchema,
} from "../lib/a2ui/draft-copilot.js";
import { assertNoResearchFurniture } from "../lib/a2ui/sanitize.js";

export interface A2UIDraftRouteOptions {
  grounder?: (input: DraftAssistRequest) => Promise<DraftAssistResponse>;
}

export function registerA2UIDraftRoutes(
  app: FastifyInstance,
  options?: A2UIDraftRouteOptions,
): void {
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

    const surface = await ground(parsed.data);
    assertNoResearchFurniture(surface);

    return reply.code(200).send(surface);
  });
}
