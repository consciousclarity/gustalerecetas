import type { FastifyInstance } from "fastify";
import { registerDishDetailRoute } from "./dishes-detail.js";
import { registerDishDiscoveryRoutes } from "./dishes-discovery.js";
import { registerDishJourneyRoute } from "./dishes-journey.js";
import { registerDishListRoute } from "./dishes-list.js";
import { registerDishMapRoute } from "./dishes-map.js";
import { registerDishRelationsRoute } from "./dishes-relations.js";

/**
 * Register all read-only dish endpoints in canonical Fastify routing order:
 * static paths (/api/dishes, /api/dishes/map) before dynamic (/api/dishes/:slug).
 */
export function registerDishRoutes(app: FastifyInstance): void {
  registerDishListRoute(app);
  registerDishMapRoute(app);
  registerDishDetailRoute(app);
  registerDishDiscoveryRoutes(app);
  registerDishRelationsRoute(app);
  registerDishJourneyRoute(app);
}
