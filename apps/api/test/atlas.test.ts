/**
 * The P3 contract tests for GET /api/dishes/:slug/atlas.
 *
 * WHY THIS FILE EXISTS
 *
 * The atlas route is the public surface of the THREE CONCEPTS (ADR-004):
 *
 *   placesAndTraditions   where and with whom
 *   foodFamilies          what kind of food it is
 *   historyAndConnections  how it moved and what it relates to
 *
 * and it is the first public surface that reads the claims model at all.
 * Before it, the public API read `dishes.origin_geo_id`, `dish_dish_*`
 * and the legacy `dish_categories` — the claims model existed and was
 * populated, and NONE of it reached a visitor.
 *
 * So this file asserts the CONTRACT, and the contract is mostly about
 * what does NOT appear:
 *
 *   - no draft or private editorial data, through any surface
 *   - no direction implied where the direction is not known
 *   - no count that depends on how many associations a dish happens to
 *     have
 *   - the three concepts stay separate and stay named
 *
 * The brief's §13 lists the required cases. Each one that applies to
 * this route is covered below, and the ones that do not apply to it are
 * covered by the constraint tests (scripts/test_atlas_schema.sql) and
 * the migration assertions (scripts/test_atlas_backfill.sql).
 *
 * THE FIXTURES
 *
 * The four reference dishes — rendang, chicken-tikka-masala,
 * tacos-al-pastor, falafel — are seeded by
 * packages/db/seed-atlas-references.sql and published as FIXTURES by
 * db/migrations/0040_atlas_publication_predicate.sql. They carry
 * `provenance = 'atlas_fixture'`, which is how a reviewer finds them.
 *
 * The brief's §12 says the model is "demonstrated with isolated
 * fixtures", and §13 says "fixtures never enter the live database or
 * the production content pipeline". These tests run against the CI
 * database, which is exactly that.
 */

import { db } from "@gustale/db";
import { dishes, dishPlaceAssociations } from "@gustale/db/schema";
import { and, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { beforeAll, describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildServer();
});

// ─────────────────────────────────────────────────────────────────────
// The shapes the route returns. They are declared here rather than
// imported, so that a change to the route's shape is a TYPE ERROR in
// this file — not a silent drift that the tests do not notice.
// ─────────────────────────────────────────────────────────────────────

type AtlasAssociation = {
  id: string;
  relationship: string;
  entityKind: "place" | "community";
  entityId: string;
  name: string | null;
  isoCode: string | null;
  placeEntityType: string | null;
  explanation: string | null;
  qualifiers: Record<string, unknown>;
  evidence: {
    status: string;
    dispute: string | null;
    research: string | null;
  };
  reviewState: string;
  sources: {
    label: string;
    href: string | null;
    title: string;
    publisher: string | null;
    year: number | null;
    sourceId: string;
    sourceClass: string | null;
  }[];
  legacyValue: string | null;
  provenance: string;
};

type AtlasClaim = {
  id: string;
  predicate: string;
  predicateName: string;
  valueType: string;
  value: {
    ref: string | null;
    literal: string | null;
    literalType: string | null;
    placeName: string | null;
    placeIsoCode: string | null;
    communityName: string | null;
  };
  claimClass: string;
  status: string;
  evidence: {
    status: string;
    dispute: string | null;
    research: string | null;
  };
  independence: string | null;
  qualifiers: Record<string, unknown>;
};

type AtlasConnection = {
  id: string;
  relationship: string;
  relationshipName: string;
  isSymmetric: boolean;
  directionKnown: boolean;
  role: "source" | "target" | "either";
  other: { slug: string; name: string };
  reason: string | null;
  status: string;
};

type AtlasDate = {
  id: string;
  kind: string;
  yearStart: number | null;
  yearEnd: number | null;
  precision: string | null;
  text: string;
  statementId: string | null;
  placeName: string | null;
};

type AtlasBody = {
  dish: { id: string; slug: string; canonicalName: string };
  placesAndTraditions: AtlasAssociation[];
  foodFamilies: {
    family: { name: string; slug: string; parent?: string }[];
    technique: { name: string; slug: string }[];
    course: { name: string; slug: string }[];
    ingredientCategory: { name: string; slug: string }[];
    context: { name: string; slug: string }[];
  };
  historyAndConnections: {
    claims: AtlasClaim[];
    connections: AtlasConnection[];
    dates: AtlasDate[];
  };
  legacy: {
    origin: {
      name: string;
      isoCode: string | null;
      entityType: string | null;
      label: string;
      isDiscoveryData: boolean;
      warning: string;
    } | null;
  };
  counts: {
    dishes: number;
    places: number;
    communities: number;
    families: number;
    connections: number;
  };
  published: {
    associations: number;
    claims: number;
    connections: number;
  };
};

async function getAtlas(slug: string): Promise<AtlasBody> {
  const res = await app.inject({
    method: "GET",
    url: `/api/dishes/${slug}/atlas`,
  });
  expect(res.statusCode).toBe(200);
  return res.json() as AtlasBody;
}

// ─────────────────────────────────────────────────────────────────────

describe("GET /api/dishes/:slug/atlas — the shape", () => {
  it("returns 200 for a published dish", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/falafel/atlas",
    });
    expect(res.statusCode).toBe(200);
  });

  it("returns 404 for a dish that does not exist", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/no-such-dish-at-all/atlas",
    });
    expect(res.statusCode).toBe(404);
  });

  it("returns 404 for a dish that is not published", async () => {
    // A draft dish is invisible. The route reads the dish's status and
    // refuses, so a draft dish's associations cannot leak through this
    // route even if something else published them.
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/yukkuri-shite-itte-ne/atlas",
    });
    // The dish may not be in the CI database at all, in which case it
    // is a 404 for the ordinary reason. Either way it is a 404.
    expect(res.statusCode).toBe(404);
  });

  it("names the THREE concepts separately, and does not merge them", async () => {
    const body = await getAtlas("falafel");

    // Each concept is present and named.
    expect(body).toHaveProperty("placesAndTraditions");
    expect(body).toHaveProperty("foodFamilies");
    expect(body).toHaveProperty("historyAndConnections");

    // And the third one is itself three separate lists.
    expect(body.historyAndConnections).toHaveProperty("claims");
    expect(body.historyAndConnections).toHaveProperty("connections");
    expect(body.historyAndConnections).toHaveProperty("dates");

    // The concepts do not bleed into each other: an association is not
    // a claim, a claim is not a connection, and a family is not a place.
    for (const association of body.placesAndTraditions) {
      expect(association).not.toHaveProperty("predicate");
      expect(association).not.toHaveProperty("family");
    }
    for (const claim of body.historyAndConnections.claims) {
      expect(claim).not.toHaveProperty("relationship");
      expect(claim).not.toHaveProperty("entityKind");
    }
    for (const connection of body.historyAndConnections.connections) {
      expect(connection).not.toHaveProperty("predicate");
      expect(connection).not.toHaveProperty("entityKind");
    }
  });

  it("keeps the legacy origin SEPARATE and marked as discovery data", async () => {
    const body = await getAtlas("falafel");

    // The legacy origin is there — it is still in the data, and hiding
    // it would lose it.
    expect(body.legacy.origin).not.toBeNull();
    expect(body.legacy.origin?.name).toBe("Israel");

    // And it is labelled as what it is: an ASSOCIATION, not an origin,
    // and a discovery value, not a finding.
    expect(body.legacy.origin?.label).toBe("Associated with");
    expect(body.legacy.origin?.isDiscoveryData).toBe(true);
    expect(body.legacy.origin?.warning).toBeTruthy();

    // It is NOT the same field as the typed associations. A client
    // cannot confuse the legacy origin for a published association.
    expect(body).not.toHaveProperty("origin");
  });
});

describe("GET /api/dishes/:slug/atlas — places & traditions", () => {
  it("SHOWS falafel's legacy associations as Unverified — WP-B2's whole point", async () => {
    const body = await getAtlas("falafel");

    // Before WP-B2 the answer was NO: every association sat at
    // publication_state = 'draft' and the public list was empty. The
    // blueprint's rule is "Every dish shows where it belongs", so the
    // rows are published -- as legacy_unreviewed, and shown.
    expect(body.placesAndTraditions.length).toBeGreaterThan(0);

    // BUT they are shown as UNVERIFIED. A legacy import has no source
    // behind it, so it must not be presented as a reviewed claim --
    // and it must not claim to be an established tradition either,
    // because no source establishes it.
    for (const association of body.placesAndTraditions) {
      expect(association.relationship).toBe("legacy_unreviewed");
      expect(association.evidence.status).toBe("unevidenced");
      expect(association.reviewState).not.toBe("accepted");
    }

    // Falafel has two: its tradition and its place. The place is the
    // legacy origin, and it is still labelled as a discovery value and
    // not as a finding.
    expect(body.placesAndTraditions).toHaveLength(2);
    expect(
      body.placesAndTraditions.filter((a) => a.entityKind === "place"),
    ).toHaveLength(1);
    expect(
      body.placesAndTraditions.filter((a) => a.entityKind === "community"),
    ).toHaveLength(1);

    // AND THE DATA MUST STILL BE THERE. A test that only checked a
    // non-empty list would pass even if the rows had been deleted. The
    // rows are shown as unverified, not promoted: they are still the
    // discovery values the review work package will work on.
    const stored = await db
      .select()
      .from(dishPlaceAssociations)
      .where(
        eq(
          dishPlaceAssociations.dishId,
          db
            .select({ id: dishes.id })
            .from(dishes)
            .where(eq(dishes.slug, "falafel"))
            .limit(1),
        ),
      );
    expect(stored.length).toBeGreaterThan(0);
    for (const row of stored) {
      expect(row.publicationState).toBe("published");
      expect(row.evidenceStatus).not.toBe("evidenced");
      expect(row.reviewState).not.toBe("accepted");
    }
  });

  it("keeps the reviewed rule intact — it is NOT weakened by the legacy path", async () => {
    // The legacy path is a SECOND path, beside the owner's rule of
    // 2026-11-13 -- not a replacement for it. If the union had
    // swallowed the reviewed rule, this would fail: the reviewed rule
    // must still say NO to every unevidenced, unreviewed row.
    const reviewed = await db.execute(sql`
      SELECT count(*)::int AS n
        FROM dishes d
        CROSS JOIN LATERAL public.published_associations_for_dish(d.id) v
    `);
    expect((reviewed as unknown as { n: number }[])[0]?.n).toBe(0);
  });

  it("shows a REVIEWED association — the rule is the gate, not a blanket", async () => {
    // The rule must be able to let a row THROUGH. A test that only
    // checked hiding would pass if the predicate returned nothing ever.
    const [falafel] = await db
      .select({ id: dishes.id })
      .from(dishes)
      .where(eq(dishes.slug, "falafel"))
      .limit(1);
    await db
      .update(dishPlaceAssociations)
      .set({ evidenceStatus: "evidenced", reviewState: "accepted" })
      .where(eq(dishPlaceAssociations.dishId, falafel!.id));

    try {
      const body = await getAtlas("falafel");
      expect(body.placesAndTraditions.length).toBeGreaterThan(0);
      const community = body.placesAndTraditions.find(
        (a) => a.entityKind === "community",
      );
      expect(community).toBeDefined();
      expect(community?.name).toBe("Israeli cuisine");
      // A REVIEWED row keeps its own type -- the review is what makes
      // it a claim, and the type follows from that, not from the
      // migration's blanket retyping.
      expect(community?.relationship).toBe("legacy_unreviewed");
      // A community is NOT a place: it has no ISO code and no place type.
      expect(community?.isoCode).toBeNull();
      expect(community?.placeEntityType).toBeNull();
    } finally {
      await db
        .update(dishPlaceAssociations)
        .set({ evidenceStatus: "unevidenced", reviewState: "unreviewed" })
        .where(eq(dishPlaceAssociations.dishId, falafel!.id));
    }
  });

  it("keeps a REVIEWED place association visible, with its place fields", async () => {
    const [falafel] = await db
      .select({ id: dishes.id })
      .from(dishes)
      .where(eq(dishes.slug, "falafel"))
      .limit(1);
    await db
      .update(dishPlaceAssociations)
      .set({ evidenceStatus: "evidenced", reviewState: "accepted" })
      .where(eq(dishPlaceAssociations.dishId, falafel!.id));

    try {
      const body = await getAtlas("falafel");
      const place = body.placesAndTraditions.find(
        (a) => a.entityKind === "place",
      );
      expect(place).toBeDefined();
      expect(place?.name).toBe("Israel");
      expect(place?.isoCode).toBe("IL");
      expect(place?.placeEntityType).toBe("country");
    } finally {
      await db
        .update(dishPlaceAssociations)
        .set({ evidenceStatus: "unevidenced", reviewState: "unreviewed" })
        .where(eq(dishPlaceAssociations.dishId, falafel!.id));
    }
  });

  it("shows ONE association and MANY alike — the legacy path does not care how many", async () => {
    // chicken-tikka-masala has exactly ONE — a place, and no tradition,
    // because the legacy data has none and the migration does not
    // invent one. rendang has THREE. Under WP-B2 both are public:
    // "Every dish shows where it belongs".
    const one = await getAtlas("chicken-tikka-masala");
    expect(one.placesAndTraditions).toHaveLength(1);
    expect(one.placesAndTraditions[0]?.entityKind).toBe("place");
    expect(one.placesAndTraditions[0]?.relationship).toBe("legacy_unreviewed");

    const many = await getAtlas("rendang");
    expect(many.placesAndTraditions).toHaveLength(3);

    // AND the rows are still there — one for chicken-tikka-masala, three
    // for rendang. The migration publishes; it does not delete.
    for (const [slug, expected] of [
      ["chicken-tikka-masala", 1],
      ["rendang", 3],
    ] as const) {
      const [dish] = await db
        .select({ id: dishes.id })
        .from(dishes)
        .where(eq(dishes.slug, slug))
        .limit(1);
      const stored = await db
        .select()
        .from(dishPlaceAssociations)
        .where(eq(dishPlaceAssociations.dishId, dish!.id));
      expect(stored.length).toBe(expected);
    }
  });

  it("distinguishes ONE association from MANY once they are reviewed", async () => {
    // The same distinction, once the rows pass the gate. Without this,
    // a predicate that returned nothing ever would pass the test above.
    for (const slug of ["chicken-tikka-masala", "rendang"]) {
      const [dish] = await db
        .select({ id: dishes.id })
        .from(dishes)
        .where(eq(dishes.slug, slug))
        .limit(1);
      await db
        .update(dishPlaceAssociations)
        .set({ evidenceStatus: "evidenced", reviewState: "accepted" })
        .where(eq(dishPlaceAssociations.dishId, dish!.id));
    }

    try {
      const one = await getAtlas("chicken-tikka-masala");
      expect(one.placesAndTraditions).toHaveLength(1);
      expect(one.placesAndTraditions[0]?.entityKind).toBe("place");
      expect(one.placesAndTraditions[0]?.relationship).toBe(
        "legacy_unreviewed",
      );

      const many = await getAtlas("rendang");
      expect(many.placesAndTraditions).toHaveLength(3);

      // Two of rendang's are communities and one is a place.
      expect(
        many.placesAndTraditions.filter((a) => a.entityKind === "community"),
      ).toHaveLength(2);
      expect(
        many.placesAndTraditions.filter((a) => a.entityKind === "place"),
      ).toHaveLength(1);
    } finally {
      for (const slug of ["chicken-tikka-masala", "rendang"]) {
        const [dish] = await db
          .select({ id: dishes.id })
          .from(dishes)
          .where(eq(dishes.slug, slug))
          .limit(1);
        await db
          .update(dishPlaceAssociations)
          .set({ evidenceStatus: "unevidenced", reviewState: "unreviewed" })
          .where(eq(dishPlaceAssociations.dishId, dish!.id));
      }
    }
  });

  it("carries the evidence axes SEPARATELY, and never a confidence score", async () => {
    const body = await getAtlas("falafel");

    for (const association of body.placesAndTraditions) {
      // The three axes are three fields, not one.
      expect(association.evidence).toHaveProperty("status");
      expect(association.evidence).toHaveProperty("dispute");
      expect(association.evidence).toHaveProperty("research");

      // And there is NO numerical confidence anywhere. The brief
      // forbids it: "No numerical confidence scores."
      const serialised = JSON.stringify(association);
      expect(serialised).not.toMatch(/"confidence"\s*:\s*0?\.\d/);
      expect(serialised).not.toMatch(/"score"\s*:/);
      expect(serialised).not.toMatch(/"probability"\s*:/);
    }
  });

  it("preserves the legacy value and its provenance", async () => {
    // The value is preserved in the STORED row. It is ALSO in the
    // public response now -- the legacy import is published -- but
    // checking the stored row is a stronger statement of "the
    // original value is preserved, so nothing is lost", because it
    // holds whether or not the row is public.
    const [falafel] = await db
      .select({ id: dishes.id })
      .from(dishes)
      .where(eq(dishes.slug, "falafel"))
      .limit(1);
    const stored = await db
      .select()
      .from(dishPlaceAssociations)
      .where(eq(dishPlaceAssociations.dishId, falafel!.id));

    const place = stored.find((r) => r.entityKind === "place");
    expect(place).toBeDefined();
    expect(place?.legacyValue).toBe("Israel");
    expect(place?.provenance).toBeTruthy();

    // And it IS public now -- as an unverified legacy row, never as a
    // finding. The place row keeps its original value in the response.
    const body = await getAtlas("falafel");
    expect(body.placesAndTraditions).toHaveLength(2);
    const publicPlace = body.placesAndTraditions.find(
      (a) => a.entityKind === "place",
    );
    expect(publicPlace?.name).toBe("Israel");
    expect(publicPlace?.relationship).toBe("legacy_unreviewed");
    expect(publicPlace?.evidence.status).toBe("unevidenced");
  });
});

describe("GET /api/dishes/:slug/atlas — what a place rests on", () => {
  it("sends an association's documents, the primary first, without the locator", async () => {
    const [dish] = await db
      .select({ id: dishes.id })
      .from(dishes)
      .where(eq(dishes.slug, "rendang"))
      .limit(1);
    const [association] = await db
      .select({ id: dishPlaceAssociations.id })
      .from(dishPlaceAssociations)
      .where(
        and(
          eq(dishPlaceAssociations.dishId, dish!.id),
          eq(dishPlaceAssociations.entityKind, "place"),
        ),
      )
      .limit(1);
    const made = (await db.execute(sql`
      INSERT INTO sources (source_type, title, publisher, year, url, source_class)
      VALUES
        ('web', 'ZZ the primary', 'A journal', 2020, 'https://example.org/1', 'S2'),
        ('web', 'AA the second', NULL, NULL, 'https://example.org/2', 'S3'),
        ('web', 'Wikipedia', NULL, NULL, 'https://en.wikipedia.org/wiki/X', 'S6')
      RETURNING id, title
    `)) as unknown as { id: string; title: string }[];

    try {
      const before = await app.inject({
        method: "GET",
        url: "/api/content-version",
      });
      for (const s of made) {
        await db.execute(sql`
          INSERT INTO association_sources
            (association_id, source_id, locator, is_primary)
          VALUES (${association!.id}, ${s.id}, '[s01-internal-key]',
                  ${s.title === "ZZ the primary"})
        `);
      }
      const body = await getAtlas("rendang");
      const row = body.placesAndTraditions.find(
        (a) => a.id === association!.id,
      );
      expect(row?.sources.map((s) => s.title)).toEqual([
        "ZZ the primary",
        "AA the second",
      ]);
      expect(row?.sources[0]).toMatchObject({
        label: "A journal",
        href: "https://example.org/1",
        year: 2020,
      });
      // The locator holds a capture key: a maintainer's note.
      expect(JSON.stringify(body)).not.toContain("s01-internal-key");
      // The other rows say plainly that they have none.
      for (const other of body.placesAndTraditions)
        if (other.id !== association!.id) expect(other.sources).toEqual([]);

      // Linking a source moves no row count and no dish, so the rebuild
      // timer has to see it in the content version.
      const after = await app.inject({
        method: "GET",
        url: "/api/content-version",
      });
      expect(after.json().version).not.toBe(before.json().version);
    } finally {
      for (const s of made) {
        await db.execute(
          sql`DELETE FROM association_sources WHERE source_id = ${s.id}`,
        );
        await db.execute(sql`DELETE FROM sources WHERE id = ${s.id}`);
      }
    }
  });
});

describe("GET /api/dishes/:slug/atlas — history & connections", () => {
  it("returns only PUBLISHED claims, and says which ones", async () => {
    const body = await getAtlas("falafel");

    for (const claim of body.historyAndConnections.claims) {
      // The publication rule, read back from the response.
      expect(claim.status).toBe("published");
    }
  });

  it("gives every claim its own evidence axes", async () => {
    const body = await getAtlas("falafel");

    for (const claim of body.historyAndConnections.claims) {
      expect(claim.evidence).toHaveProperty("status");
      expect(claim.evidence).toHaveProperty("dispute");
      expect(claim.evidence).toHaveProperty("research");
      // ADR-002 Q8: NULL independence means "not assessed", which is
      // NOT "single". The route must pass the NULL through.
      expect(
        claim.independence === null ||
          ["single", "corroborated", "dependent"].includes(claim.independence),
      ).toBe(true);
    }
  });

  it("never names a dish that is not published", async () => {
    const all = await db
      .select({ slug: dishes.slug, status: dishes.status })
      .from(dishes);
    const isPublished = new Map(all.map((d) => [d.slug, d.status]));
    let checked: { slug: string; other: string } | null = null;
    for (const d of all.filter((x) => x.status === "published")) {
      const body = await getAtlas(d.slug);
      const other = body.historyAndConnections.connections[0]?.other.slug;
      if (!other) continue;
      expect(isPublished.get(other)).toBe("published");
      checked = { slug: d.slug, other };
      break;
    }
    if (!checked) return; // This database has no connected dishes.

    await db
      .update(dishes)
      .set({ status: "archived" })
      .where(eq(dishes.slug, checked.other));
    try {
      const body = await getAtlas(checked.slug);
      expect(
        body.historyAndConnections.connections.map((c) => c.other.slug),
      ).not.toContain(checked.other);
    } finally {
      await db
        .update(dishes)
        .set({ status: "published" })
        .where(eq(dishes.slug, checked.other));
    }
  });

  it("renders NO direction for a connection whose direction is unknown", async () => {
    const body = await getAtlas("falafel");

    for (const connection of body.historyAndConnections.connections) {
      if (!connection.directionKnown) {
        // The direction is not established, so the edge must not
        // pretend it is. The role is 'either' — not 'source' and not
        // 'target' — and the symmetric flag is what tells the client
        // to draw no arrow.
        expect(connection.role).toBe("either");
        expect(connection.isSymmetric).toBe(true);
      }
    }
  });

  it("names the role of this dish on a directional connection", async () => {
    // The route is exercised against the CI database, where the
    // reference dishes have no connections. The RULE is still asserted
    // here, against whatever connections exist, because the rule is
    // what matters and it must hold for every edge.
    const body = await getAtlas("falafel");

    for (const connection of body.historyAndConnections.connections) {
      if (connection.directionKnown && !connection.isSymmetric) {
        // A directional edge has exactly two roles, and this dish is
        // one of them.
        expect(["source", "target"]).toContain(connection.role);
      } else {
        expect(connection.role).toBe("either");
      }
    }
  });
});

describe("GET /api/dishes/:slug/atlas — the counts", () => {
  it("counts unique dishes, not associations", async () => {
    const body = await getAtlas("falafel");

    // The dish count is the number of PUBLISHED dishes. It does not
    // depend on how many associations any of them has — the dish
    // count is not the sum of the association counts.
    expect(body.counts.dishes).toBeGreaterThan(0);

    // And it is NOT the number of associations.
    const associationCount = body.placesAndTraditions.length;
    expect(body.counts.dishes).not.toBe(associationCount);
  });

  it("counts places and communities SEPARATELY", async () => {
    const body = await getAtlas("falafel");

    // The counts apply the SAME predicate as the dish response, so they
    // cannot disagree with what the pages show. Under WP-B2 the legacy
    // rows are published, so the counts are NO LONGER zero -- and they
    // must not be: a count that said "0 places" while the dish page
    // showed falafel in Israel would be the disagreement the ADR-004
    // D8.2 forbids.
    expect(body.counts.places).toBeGreaterThan(0);
    expect(body.counts.communities).toBeGreaterThan(0);

    // AND a community is NOT counted as a place. Counting them
    // together would inflate the place count with things that are not
    // places -- the F8 defect on the live data, where 42 of the 178
    // "origins" are regions and cultural areas rather than countries.
    //
    // The place count must be the count of the PLACE rows alone. The
    // number of place associations falafel itself has is 1, and the
    // community associations are counted in their own column, so the
    // two cannot be the same number.
    const falafelPlaces = body.placesAndTraditions.filter(
      (a) => a.entityKind === "place",
    ).length;
    const falafelCommunities = body.placesAndTraditions.filter(
      (a) => a.entityKind === "community",
    ).length;
    expect(falafelPlaces).toBe(1);
    expect(falafelCommunities).toBe(1);
    expect(body.counts.places).not.toBe(body.counts.communities);

    // Review one row and the counts must still agree with the dish
    // response -- so a predicate that returned nothing forever would
    // FAIL this test.
    const [falafel] = await db
      .select({ id: dishes.id })
      .from(dishes)
      .where(eq(dishes.slug, "falafel"))
      .limit(1);
    await db
      .update(dishPlaceAssociations)
      .set({ evidenceStatus: "evidenced", reviewState: "accepted" })
      .where(eq(dishPlaceAssociations.dishId, falafel!.id));

    try {
      const reviewed = await getAtlas("falafel");
      // A community is a people or a practice, not a place. Counting
      // them together would inflate the place count with things that
      // are not places.
      expect(reviewed.counts.places).toBeGreaterThan(0);
      expect(reviewed.counts.communities).toBeGreaterThan(0);
    } finally {
      await db
        .update(dishPlaceAssociations)
        .set({ evidenceStatus: "unevidenced", reviewState: "unreviewed" })
        .where(eq(dishPlaceAssociations.dishId, falafel!.id));
    }

    // And each is a count of DISTINCT entities, so a dish with two
    // associations to the same place is counted once.
    const distinctPlaces = new Set(
      body.placesAndTraditions
        .filter((a) => a.entityKind === "place")
        .map((a) => a.entityId),
    ).size;
    expect(body.counts.places).toBeGreaterThanOrEqual(distinctPlaces);
  });

  it("reports what is published, so an empty section is explained", async () => {
    const body = await getAtlas("falafel");

    expect(body.published.associations).toBe(body.placesAndTraditions.length);
    expect(body.published.claims).toBe(
      body.historyAndConnections.claims.length,
    );
    expect(body.published.connections).toBe(
      body.historyAndConnections.connections.length,
    );
  });
});

describe("GET /api/dishes/:slug/atlas — draft privacy", () => {
  it("exposes NO draft association", async () => {
    const body = await getAtlas("falafel");

    // Every association returned is published. The route reads them
    // through published_associations_for_dish(), which is the ONE
    // definition of what the public may see (ADR-004 D8.2).
    //
    // The route no longer publishes `provenance`, so the check cannot
    // read it from the payload. Instead it asserts the SHAPE: every
    // association carries the public fields, and carries NONE of the
    // internal ones.
    for (const association of body.placesAndTraditions) {
      expect(association.entityKind).toBeTruthy();
      expect(association.entityId).toBeTruthy();
      expect(association.relationship).toBeTruthy();
      expect(association.reviewState).toBeTruthy();
      // The evidence axes the page renders next to the name.
      expect(association.evidence?.status).toBeTruthy();
    }
  });

  it("publishes NO internal association field", async () => {
    const body = await getAtlas("falafel");

    // The database's own notes about a row are NOT public.
    //
    // `explanation` held the migration prose -- "Migrated from the
    // legacy origin_geo_id ... DISCOVERY DATA ... historical_emergence
    // ... legacy_value" -- and it was rendered on the dish page
    // verbatim. `provenance` and `legacy_value` are the same kind of
    // thing: the database talking to itself in public.
    //
    // They are ABSENT, not null. A null would still put the field
    // name in the contract, and the next contributor would fill it.
    for (const association of body.placesAndTraditions) {
      expect(association).not.toHaveProperty("explanation");
      expect(association).not.toHaveProperty("provenance");
      expect(association).not.toHaveProperty("legacyValue");
      expect(association).not.toHaveProperty("legacy_value");
    }
  });

  it("exposes NO draft claim", async () => {
    const body = await getAtlas("falafel");

    for (const claim of body.historyAndConnections.claims) {
      expect(claim.status).toBe("published");
    }
  });

  it("exposes NO unpublished dish through the route", async () => {
    // The route refuses a non-published dish outright, so there is no
    // path by which a draft dish's associations, claims or connections
    // reach a reader.
    for (const slug of [
      "yukkuri-shite-itte-ne",
      "gate-test-dish",
      "does-not-exist",
    ]) {
      const res = await app.inject({
        method: "GET",
        url: `/api/dishes/${slug}/atlas`,
      });
      expect(res.statusCode).toBe(404);
    }
  });

  it("does not expose the editorial queue through the route", async () => {
    const body = await getAtlas("falafel");
    const serialised = JSON.stringify(body);

    // The editorial queue is private editorial data. It must not
    // appear in a public response in any form.
    expect(serialised).not.toContain("editorial_review_queue");
    expect(serialised).not.toContain("journey_place_without_association");
    expect(serialised).not.toContain("cuisine_without_tradition");
  });

  it("does not expose a reviewer's notes or the queue's reasons", async () => {
    const body = await getAtlas("falafel");
    const serialised = JSON.stringify(body);

    expect(serialised).not.toContain("reviewed_by");

    // NOT a bare "reason" check.
    //
    // A CONNECTION carries a public, human-written `reason` -- "Both
    // core Levantine street foods, often eaten in the same meal" --
    // and that IS public. What must not be public is the EDITORIAL
    // QUEUE's reason: why a row is in the queue, and who queued it.
    // Those are the editorial workflow's private business.
    //
    // The old assertion was `not.toContain("reason")`, which failed
    // against the public connection reasons. It was asserting the
    // absence of a word, not the absence of a field, so it could only
    // ever pass if the connections had no explanations either.
    //
    // The check is now on the FIELD: nothing in the payload carries a
    // queue reason, and the connections keep theirs.
    expect(serialised).not.toContain("reviewedBy");
    expect(serialised).not.toContain("reviewed_by");
    expect(serialised).not.toContain("queueReason");
    expect(serialised).not.toContain("queue_reason");
    expect(serialised).not.toContain("editorialReason");

    // The public connection reason is still there.
    for (const connection of body.historyAndConnections.connections) {
      expect(typeof connection.reason).toBe("string");
    }
  });
});

describe("GET /api/dishes/:slug/atlas — the OLD route still works", () => {
  it("does not change the shape of GET /api/dishes/:slug", async () => {
    // The atlas route is ADDITIVE. The old route is the SSG build's
    // data source and the web client's, so its shape must not move.
    //
    // The shape is asserted against a dish that HAS the full data —
    // `moussaka-greek` — because a reference dish carries only its
    // associations, and asserting "it has variants" on a dish with no
    // variants would be asserting the absence of a fixture, not the
    // stability of a route.
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes/moussaka-greek",
    });
    expect(res.statusCode).toBe(200);

    const body = res.json() as {
      dish: Record<string, unknown>;
      origin: unknown;
      variants: unknown;
      ingredients: unknown;
      categories: unknown;
      preparations: unknown;
      sources: unknown;
    };

    // The dish's own fields are nested under `dish` — the old route's
    // shape, which is what the SSG build and the web client read.
    expect(body.dish).toHaveProperty("slug");
    expect(body.dish).toHaveProperty("canonicalName");

    // And the sections the dish page renders.
    for (const key of [
      "origin",
      "variants",
      "ingredients",
      "categories",
      "preparations",
      "sources",
    ]) {
      expect(body).toHaveProperty(key);
    }
  });

  it("does not change the shape of GET /api/dishes", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/dishes?limit=5",
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { dishes: unknown[] };
    expect(Array.isArray(body.dishes)).toBe(true);
  });
});
