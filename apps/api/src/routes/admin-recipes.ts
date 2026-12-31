/**
 * Admin: read a recipe that is not public yet, and publish it.
 *
 *   GET  /api/admin/recipes                 every recipe, drafts first
 *   GET  /api/admin/recipes/:slug           one recipe, as the page will show it
 *   POST /api/admin/recipes/:slug/publish   put it on the site
 *
 * WHO MAY PUBLISH is not decided here. The route needs an admin, and then the
 * database asks for more: recipe_owner_publish() (0086) sends every statement
 * through statement_set_status() with the caller's own session, which needs a
 * verified publish credential (ADR-006) and a source behind every line. The
 * refusal is shown as it is, because it says what is missing.
 */

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { auth } from "../auth.js";
import { httpError } from "../errors.js";
import {
  readRecipeIngredients,
  readRecipeKitchenTested,
  readRecipeSentences,
  readRecipeSources,
} from "../lib/recipes/detail.js";

const slugParamSchema = z.object({ slug: z.string().min(1).max(200) });

interface AdminRecipeRow {
  id: string;
  slug: string;
  title: string;
  dish_slug: string;
  dish_name: string;
  servings: number | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  review_state: string;
  status: string;
  updated_at: string | Date;
  is_live: boolean;
  level: string;
}

function shape(row: AdminRecipeRow) {
  return {
    slug: row.slug,
    title: row.title,
    dish: { slug: row.dish_slug, name: row.dish_name },
    servings: row.servings,
    prepMinutes: row.prep_minutes,
    cookMinutes: row.cook_minutes,
    status: row.status,
    reviewState: row.review_state,
    updatedAt: new Date(row.updated_at).toISOString(),
    /** On the site now. Read from the same view the public routes read. */
    isLive: row.is_live,
    /** Computed now, from the rows. LOW cannot be published. */
    confidence: row.level as "high" | "medium" | "low",
  };
}

const SELECT = sql`
  SELECT r.id, r.slug, r.title, d.slug AS dish_slug, d.canonical_name AS dish_name,
         r.servings, r.prep_minutes, r.cook_minutes, r.review_state, r.status, r.updated_at,
         EXISTS (SELECT 1 FROM public.recipe_published p WHERE p.id = r.id) AS is_live,
         public.recipe_compute_confidence(r.id) ->> 'level' AS level
    FROM public.recipes r
    JOIN public.dishes d ON d.id = r.dish_id
`;

/** Postgres wraps the message; the reason is on the error or on its cause. */
function databaseReason(err: unknown): string | null {
  let e = err as { code?: string; message?: string; cause?: unknown } | null;
  while (e) {
    // P0001 is RAISE EXCEPTION: a sentence written to be read.
    if (e.code === "P0001" && e.message) return e.message;
    e = (e.cause ?? null) as typeof e;
  }
  return null;
}

export function registerAdminRecipeRoutes(app: FastifyInstance): void {
  app.get("/api/admin/recipes", async (request) => {
    await app.requireRole(request, "admin");
    const rows = (await db.execute(sql`
      ${SELECT} ORDER BY is_live ASC, r.updated_at DESC LIMIT 500
    `)) as unknown as AdminRecipeRow[];
    return { recipes: rows.map(shape) };
  });

  async function find(slug: string): Promise<AdminRecipeRow> {
    const rows = (await db.execute(sql`
      ${SELECT} WHERE r.slug = ${slug} LIMIT 1
    `)) as unknown as AdminRecipeRow[];
    const row = rows[0];
    if (!row) throw httpError(404, "not_found", `No recipe "${slug}"`);
    return row;
  }

  app.get("/api/admin/recipes/:slug", async (request, reply) => {
    await app.requireRole(request, "admin");
    const { slug } = slugParamSchema.parse(request.params);
    const row = await find(slug);
    const [sentences, ingredients, sources, kitchenTested] = await Promise.all([
      readRecipeSentences(row.id),
      readRecipeIngredients(row.id),
      readRecipeSources(row.id),
      readRecipeKitchenTested(row.id),
    ]);
    reply.header("Cache-Control", "private, no-store");
    return {
      recipe: { ...shape(row), sentences, ingredients },
      sources,
      kitchenTested,
    };
  });

  app.post("/api/admin/recipes/:slug/publish", async (request) => {
    await app.requireRole(request, "admin");
    const { slug } = slugParamSchema.parse(request.params);
    const row = await find(slug);
    if (row.is_live) {
      throw httpError(
        409,
        "already_published",
        "The recipe is already on the site",
      );
    }

    // The person's own session, not a name the request could make up.
    const headers = new Headers();
    if (request.headers.cookie) headers.set("cookie", request.headers.cookie);
    const session = await auth.api.getSession({ headers });
    const token = session?.session?.token;
    if (!token) {
      throw httpError(401, "unauthenticated", "Sign in again to publish");
    }

    try {
      // One transaction: every line is published, or none is.
      const rows = await db.transaction(
        async (tx) =>
          (await tx.execute(sql`
            SELECT public.recipe_owner_publish(${row.id}::uuid, ${token}) AS level
          `)) as unknown as { level: string }[],
      );
      return { slug, isLive: true, confidence: rows[0]?.level ?? null };
    } catch (err) {
      const reason = databaseReason(err);
      if (!reason) throw err;
      if (reason.includes("publish credential")) {
        throw httpError(
          403,
          "no_publish_credential",
          "Your account does not have the right to publish yet. It is given once, on the server (ADR-006).",
        );
      }
      throw httpError(409, "not_publishable", reason);
    }
  });
}
