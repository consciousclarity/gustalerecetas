/**
 * The admin's recipe routes: a draft can be read and is not public, and
 * nobody publishes without the right to.
 *
 * The successful publish needs a publish credential, which the application
 * role cannot issue (0041, 0042). scripts/test_recipe_owner_publish.sql proves
 * it as the migration role.
 */
import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as authModule from "../src/auth.js";
import { buildServer } from "../src/server.js";

const getSession = vi.spyOn(authModule.auth.api, "getSession");
const USER = "admin-recipes-test";
const TOKEN = "admin-recipes-test-token";
const SLUG = "the-admin-recipes-test";
const RECIPE = "f1000000-0000-0000-0000-000000000001";
const INGREDIENT = "f1000000-0000-0000-0000-000000000002";
const STEP_1 = "f1000000-0000-0000-0000-000000000003";
const STEP_2 = "f1000000-0000-0000-0000-000000000004";
const DISH = "f1000000-0000-0000-0000-000000000005";

function as(role: "admin" | "contributor" | null): void {
  getSession.mockResolvedValue(
    (role
      ? {
          user: {
            id: USER,
            email: "admin-recipes@example.invalid",
            name: "Admin Recipes",
            emailVerified: true,
            role,
          },
          session: { id: USER, userId: USER, token: TOKEN },
        }
      : null) as never,
  );
}

let app: FastifyInstance;

async function clean() {
  await db.execute(sql`DELETE FROM public.recipes WHERE id = ${RECIPE}`);
  await db.execute(
    sql`DELETE FROM public.ingredients WHERE id = ${INGREDIENT}`,
  );
  await db.execute(sql`DELETE FROM public.dishes WHERE id = ${DISH}`);
  await db.execute(sql`DELETE FROM "user" WHERE id = ${USER}`);
}

beforeAll(async () => {
  app = await buildServer();
  await clean();
  await db.execute(sql`
    INSERT INTO "user" (id, name, email, role)
    VALUES (${USER}, 'Admin Recipes', 'admin-recipes@example.invalid', 'admin')`);
  await db.execute(sql`
    INSERT INTO session (id, expires_at, token, user_id)
    VALUES (${USER}, now() + interval '1 hour', ${TOKEN}, ${USER})`);
  await db.execute(sql`
    INSERT INTO public.dishes (id, slug, canonical_name, status)
    VALUES (${DISH}, 'the-admin-recipes-dish', 'the admin recipes dish', 'published')`);
  await db.execute(sql`
    INSERT INTO public.ingredients (id, slug, canonical_name, status)
    VALUES (${INGREDIENT}, 'the-admin-recipes-rice', 'the admin recipes rice', 'draft')`);
  await db.execute(sql`
    INSERT INTO public.recipes (id, dish_id, slug, title, servings)
    VALUES (${RECIPE}, ${DISH}, ${SLUG}, 'the admin recipes test', 4)`);
  await db.execute(sql`
    INSERT INTO public.recipe_ingredients (recipe_id, ingredient_id, quantity, unit, position)
    VALUES (${RECIPE}, ${INGREDIENT}, '400', 'g', 1)`);
  // Two steps with an original each: impossible before 0086.
  await db.execute(sql`
    INSERT INTO public.recipe_sentences (id, recipe_id, field, locale, position, text, is_original)
    VALUES (${STEP_1}, ${RECIPE}, 'step', 'es', 1, 'uno', true),
           (${STEP_2}, ${RECIPE}, 'step', 'es', 2, 'dos', true)`);
});

afterAll(async () => {
  await clean();
  getSession.mockRestore();
  await app.close();
});

const get = (url: string) => app.inject({ method: "GET", url });
const publish = () =>
  app.inject({
    method: "POST",
    url: `/api/admin/recipes/${SLUG}/publish`,
    headers: { cookie: "session=test" },
  });

describe("the admin's recipes", () => {
  it("are closed to a visitor and to a contributor", async () => {
    as(null);
    expect((await get("/api/admin/recipes")).statusCode).toBe(401);
    expect((await publish()).statusCode).toBe(401);
    as("contributor");
    expect((await get(`/api/admin/recipes/${SLUG}`)).statusCode).toBe(403);
    expect((await publish()).statusCode).toBe(403);
  });

  it("show a draft to an admin, while the public route says 404", async () => {
    as("admin");
    const list = (await get("/api/admin/recipes")).json();
    const row = list.recipes.find((r: { slug: string }) => r.slug === SLUG);
    expect(row.isLive).toBe(false);
    expect((await get(`/api/recipes/${SLUG}`)).statusCode).toBe(404);
  });

  it("show every ingredient, also one without a page of its own", async () => {
    as("admin");
    const { recipe } = (await get(`/api/admin/recipes/${SLUG}`)).json();
    expect(recipe.ingredients).toHaveLength(1);
    expect(recipe.ingredients[0].ingredient).toEqual({
      slug: "the-admin-recipes-rice",
      name: "the admin recipes rice",
      hasPage: false,
      // A draft ingredient: its description stays with its draft page.
      shortDescription: null,
      categoryName: null,
    });
    expect(recipe.sentences.map((s: { text: string }) => s.text)).toEqual([
      "uno",
      "dos",
    ]);
  });

  it("refuse to publish, say why, and change nothing", async () => {
    as("admin");
    const res = await publish();
    expect(res.statusCode).toBe(409);
    expect(res.json().message).toContain("would still not be visible");
    const rows = (await db.execute(sql`
      SELECT status, review_state FROM public.recipes WHERE id = ${RECIPE}
    `)) as unknown as { status: string; review_state: string }[];
    expect(rows[0]).toEqual({ status: "draft", review_state: "unreviewed" });
  });

  it("answer 404 for a recipe that does not exist", async () => {
    as("admin");
    expect((await get("/api/admin/recipes/no-such-recipe")).statusCode).toBe(
      404,
    );
  });
});
