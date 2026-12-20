import * as authSchema from "./auth.js";

/**
 * Gustale — Drizzle schema barrel.
 * Mirrors the PostgreSQL schema loaded at db/schema.sql on the VPS.
 * Edit db/schema.sql first, then update the corresponding domain module.
 */

export * from "./atlas.js";
// Re-export auth schema so callers can use `schema.user`, `schema.session`, etc.
export * from "./auth.js";
export * from "./community.js";
export * from "./dish-depth.js";
export * from "./dishes.js";
export * from "./food-geography.js";
export * from "./geography.js";
export * from "./identity.js";
export * from "./ingredients.js";
export * from "./journeys.js";
export * from "./media.js";
export * from "./recipes.js";
export * from "./relations.js";
export * from "./sources.js";
export * from "./taxonomy.js";
export { authSchema };
