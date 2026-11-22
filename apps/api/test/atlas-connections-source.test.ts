/**
 * The contract tests for GET /api/atlas/connections — the source filter.
 *
 * WHY THIS FILE EXISTS
 *
 * The atlas's filter rail has a switch: "Only claims with a source".
 * It filters the connections the map draws, so a reader can ask the
 * map to show only the connections that have published evidence
 * behind them.
 *
 * That switch needs a per-connection answer to "is there a source
 * behind this?", and the answer is NOT obvious from the schema:
 *
 *   - `dish_relations` has NO source column. The relation table
 *     cannot say why a claim holds.
 *   - `statements.subject_type` is CHECK-constrained to
 *     ('dish','place','recipe'). A statement — and therefore a
 *     citation — CANNOT be attached to a relation row.
 *
 * So the source is looked for on the DISHES the connection joins:
 * either endpoint dish has a claim with a citation, or a journey
 * chapter that names a source.
 *
 * AND THE HONEST LIMIT OF THE ANSWER
 *
 * `hasSource: true` does NOT mean "a source states this
 * transmission". It means "an editor asserted this connection, and at
 * least one of the two dishes has published evidence behind it".
 * Those are different claims. A relation row that records WHY it
 * holds is what the schema cannot yet express.
 *
 * WHY THIS FILE BUILDS ITS OWN RELATIONS
 *
 * The test database is a FIXTURE database, not a copy of production.
 * It holds seven published dishes and NO relations at all — so a test
 * that only read what was there would pass without testing anything.
 *
 * The two relations below are built on purpose:
 *
 *   - one between two dishes that HAVE evidence  -> hasSource: true
 *   - one between two dishes that have NO evidence -> hasSource: false
 *
 * Without the second one the filter has nothing to filter, and a
 * filter that cannot filter is a filter nobody has tested.
 */

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

let app: FastifyInstance;

/** The two relations this file creates, and the ids it creates them with. */
const created: string[] = [];

/**
 * A dish that HAS published evidence behind it.
 *
 * The four atlas reference dishes with cited statements are
 * chicken-tikka-masala, falafel, rendang and tacos-al-pastor; vindaloo
 * has journey chapters that name a source. Any of them qualifies.
 */
const SOURCED = ["falafel", "rendang"];

/**
 * Two published dishes with NO evidence behind them.
 *
 * gazpacho and moussaka-greek are published and carry neither a
 * cited statement nor a journey chapter with a source.
 */
const UNSOURCED = ["gazpacho", "moussaka-greek"];

beforeAll(async () => {
  app = await buildServer();
});

afterAll(async () => {
  if (created.length === 0) return;
  // The ids are deleted one by one: a UUID array parameter would need
  // a driver-specific array type, and there are never more than a
  // handful of them.
  for (const id of created) {
    await db.execute(
      sql`DELETE FROM public.dish_relations WHERE id = ${id}::uuid`,
    );
  }
});

async function dishId(slug: string): Promise<string> {
  const rows = (await db.execute(
    sql`SELECT id::text AS id FROM dishes WHERE slug = ${slug} AND status = 'published'`,
  )) as unknown as { id: string }[];
  expect(
    rows.length,
    `the dish "${slug}" is published in the test database`,
  ).toBe(1);
  return rows[0].id;
}

async function relationTypeId(slug: string): Promise<string> {
  const rows = (await db.execute(
    sql`SELECT id::text AS id FROM relation_types WHERE slug = ${slug}`,
  )) as unknown as { id: string }[];
  expect(rows.length, `the relation type "${slug}" exists`).toBe(1);
  return rows[0].id;
}

/**
 * Create a relation between two dishes and return its id.
 *
 * `similar_form` is used because it is symmetric and carries no
 * direction claim — a connection the map draws, with no history
 * attached, which is exactly what the source filter is about.
 */
async function createRelation(slugA: string, slugB: string): Promise<string> {
  const [idA, idB, typeId] = await Promise.all([
    dishId(slugA),
    dishId(slugB),
    relationTypeId("similar_form"),
  ]);
  // A symmetric relation has a CANONICAL direction: the database
  // trigger refuses `from_dish_id >= to_dish_id`. The ids are sorted
  // here so the fixture does not depend on which slug happens to sort
  // first.
  const [fromId, toId] = [idA, idB].sort();
  const rows = (await db.execute(
    sql`
      INSERT INTO public.dish_relations
        (from_dish_id, to_dish_id, relation_type, relation_type_id,
         is_symmetric, direction_known, status, strength)
      VALUES (${fromId}::uuid, ${toId}::uuid, 'similar_form', ${typeId}::uuid,
              true, true, 'active', 3)
      ON CONFLICT (from_dish_id, to_dish_id, relation_type)
      DO UPDATE SET status = 'active'
      RETURNING id::text AS id
    `,
  )) as unknown as { id: string }[];
  created.push(rows[0].id);
  return rows[0].id;
}

type Connection = {
  id: string;
  relationship: string;
  hasSource: boolean;
  from: { slug: string };
  to: { slug: string };
};

type ConnectionsResponse = {
  connections: Connection[];
  byRelationship: Record<string, number>;
  count: number;
};

async function getConnections(query = ""): Promise<ConnectionsResponse> {
  const res = await app.inject({
    method: "GET",
    url: `/api/atlas/connections${query}`,
  });
  expect(res.statusCode).toBe(200);
  return res.json() as ConnectionsResponse;
}

describe("GET /api/atlas/connections — the source flag", () => {
  let sourcedId: string;
  let unsourcedId: string;

  beforeAll(async () => {
    sourcedId = await createRelation(SOURCED[0], SOURCED[1]);
    unsourcedId = await createRelation(UNSOURCED[0], UNSOURCED[1]);
  });

  it("answers the question for EVERY connection it returns", async () => {
    const body = await getConnections();
    expect(body.connections.length).toBeGreaterThan(0);
    for (const c of body.connections) {
      expect(typeof c.hasSource).toBe("boolean");
    }
  });

  it("flags a connection whose endpoint dish has evidence", async () => {
    const body = await getConnections();
    const c = body.connections.find((x) => x.id === sourcedId);
    expect(c, "the sourced relation is served").toBeDefined();
    expect(c?.hasSource).toBe(true);
  });

  it("does NOT flag a connection whose endpoint dishes have no evidence", async () => {
    const body = await getConnections();
    const c = body.connections.find((x) => x.id === unsourcedId);
    expect(c, "the unsourced relation is served").toBeDefined();
    expect(c?.hasSource).toBe(false);
  });
});

describe("GET /api/atlas/connections — the source filter", () => {
  beforeAll(async () => {
    await createRelation(SOURCED[0], SOURCED[1]);
    await createRelation(UNSOURCED[0], UNSOURCED[1]);
  });

  it("returns ONLY connections that carry the flag", async () => {
    const filtered = await getConnections("?sourceOnly=true");
    expect(filtered.connections.length).toBeGreaterThan(0);
    for (const c of filtered.connections) {
      expect(c.hasSource).toBe(true);
    }
  });

  it("DROPS the connection with no evidence behind it", async () => {
    // The whole point of the switch: an unsourced connection is not
    // drawn when the reader asks for sourced claims only.
    const all = await getConnections();
    const filtered = await getConnections("?sourceOnly=true");

    const unsourced = all.connections.filter((c) => !c.hasSource);
    expect(
      unsourced.length,
      "the fixture includes a connection with no evidence",
    ).toBeGreaterThan(0);

    for (const c of unsourced) {
      expect(
        filtered.connections.find((x) => x.id === c.id),
        `the unsourced connection ${c.id} survived the filter`,
      ).toBeUndefined();
    }
  });

  it("KEEPS the connection with evidence behind it", async () => {
    const filtered = await getConnections("?sourceOnly=true");
    const sourced = filtered.connections.filter((c) => c.hasSource);
    expect(sourced.length).toBeGreaterThan(0);
  });

  it("does not return MORE than the unfiltered set", async () => {
    const all = await getConnections();
    const filtered = await getConnections("?sourceOnly=true");
    expect(filtered.count).toBeLessThanOrEqual(all.count);
    expect(filtered.count).toBeLessThan(all.count);
  });

  it("does not change the connection set when the flag is absent", async () => {
    // The flag is additive. A reader who never touches the switch
    // sees exactly what they saw before it existed.
    const body = await getConnections();
    expect(body.count).toBe(body.connections.length);
  });
});

describe("GET /api/atlas/connections — the flag matches the evidence", () => {
  it("computes the flag from the evidence, not from its own output", async () => {
    const body = await getConnections();

    const rows = (await db.execute(sql`
      SELECT dr.id::text AS id,
             EXISTS (
               SELECT 1
                 FROM statements s
                 JOIN claim_citations cc ON cc.statement_id = s.id
                WHERE s.subject_type = 'dish'
                  AND s.subject_id IN (dr.from_dish_id, dr.to_dish_id)
             )
             OR EXISTS (
               SELECT 1
                 FROM dish_journey_beats b
                WHERE b.source_id IS NOT NULL
                  AND b.dish_id IN (dr.from_dish_id, dr.to_dish_id)
             ) AS has_source
        FROM public.dish_relations dr
        JOIN relation_types rt ON rt.id = dr.relation_type_id
        JOIN dishes from_dish ON from_dish.id = dr.from_dish_id
        JOIN dishes to_dish ON to_dish.id = dr.to_dish_id
       WHERE dr.status = 'active'
         AND from_dish.status = 'published'
         AND to_dish.status = 'published'
    `)) as unknown as { id: string; has_source: boolean }[];

    const expected = new Map(rows.map((r) => [r.id, r.has_source]));
    expect(expected.size).toBeGreaterThan(0);

    for (const c of body.connections) {
      if (expected.has(c.id)) {
        expect(c.hasSource).toBe(expected.get(c.id));
      }
    }
  });
});
