/**
 * WP-C4 (D21-5) — thread contracts.
 *
 * Three contracts, all of them things a reader can see:
 *
 *  1. A thread with no published dish is HIDDEN from the list. The
 *     blueprint: "Hide the two threads with no dishes."
 *  2. A thread's claims carry their own evidence: a claim WITH a
 *     source exposes it; a claim WITHOUT one exposes nothing rather
 *     than an assertion with nothing behind it. This is Journey 4 —
 *     "Claim to evidence".
 *  3. "Influenced" only where a source exists, else "Resembles".
 *     The blueprint's editorial rule (section 6): "Influence needs a
 *     source that states the transmission. Without one the link is
 *     Resembles, or stays in the thread's 'tentative' list."
 */

import { describe, expect, it } from "vitest";
import { threadRelationFor } from "../src/routes/lineages.js";
import { buildServer } from "../src/server.js";

/**
 * The relation rule is a pure function, so it is tested directly.
 *
 * It takes TWO inputs from the edge: the confidence (is the
 * transmission established?) and the role (does the edge assert a
 * direction, or only a similarity?).
 */
describe("threadRelationFor — Influenced or Resembles", () => {
  it("calls a documented directional edge Influenced", () => {
    const r = threadRelationFor(
      "documented",
      "the route of the spice",
      "regional_variant",
    );
    expect(r.kind).toBe("influenced");
    expect(r.label).toBe("Influenced");
    expect(r.reason).toBe("the route of the spice");
  });

  it("calls a likely directional edge Influenced", () => {
    expect(
      threadRelationFor("likely", "a reasoned account", "ancestor").kind,
    ).toBe("influenced");
  });

  it("calls a cousin edge Resembles even when its confidence is weak", () => {
    // A cousin is a cousin. The blueprint's own group note calls it
    // "the 'similar shape, unclear historical link' cluster".
    const r = threadRelationFor(
      "possible",
      "Hungarian beef stew with paprika",
      "cousin",
    );
    expect(r.kind).toBe("resembles");
    expect(r.label).toBe("Resembles");
    expect(r.reason).toBe("Hungarian beef stew with paprika");
  });

  it("calls a parallel-evolution edge Resembles", () => {
    const r = threadRelationFor(
      "parallel_evolution",
      "Korean kimchi stew",
      "parallel_evolution",
    );
    expect(r.kind).toBe("resembles");
    expect(r.label).toBe("Resembles");
    expect(r.reason).toBe("Korean kimchi stew");
  });

  it("gives a parallel-evolution edge the blueprint's reason when the edge has none", () => {
    // Section 6, "Parallel invention": recorded as Resembles with
    // reason 'parallel development'.
    const r = threadRelationFor("parallel_evolution", null, "cousin");
    expect(r.kind).toBe("resembles");
    expect(r.reason).toBe("parallel development");
  });

  it("keeps a weakly-evidenced directional edge in the tentative list", () => {
    // "Without one the link is Resembles, OR STAYS IN THE THREAD'S
    // 'TENTATIVE' LIST." A directional edge that lacks a source is
    // tentative — it is never dressed up as a Resembles link.
    for (const conf of ["possible", "uncertain", null, undefined]) {
      expect(threadRelationFor(conf, "maybe", "regional_variant").kind).toBe(
        "tentative",
      );
    }
  });

  it("never calls an edge Influenced without an established confidence", () => {
    for (const conf of ["possible", "uncertain", "parallel_evolution", null]) {
      expect(threadRelationFor(conf, "maybe", "ancestor").kind).not.toBe(
        "influenced",
      );
    }
  });

  it("treats an unknown role as tentative, never as Influenced", () => {
    expect(threadRelationFor("documented", "maybe", "who_knows").kind).toBe(
      "tentative",
    );
    expect(threadRelationFor("documented", "maybe", null).kind).toBe(
      "tentative",
    );
  });
});

describe("WP-C4 thread contracts", () => {
  it("hides threads with no published dishes and shows threads with dishes", async () => {
    const app = await buildServer();
    const res = await app.inject({ method: "GET", url: "/api/lineages" });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.totalLineages).toBeGreaterThan(0);

    // EVERY thread the list returns has at least one dish in it. A
    // reader never lands on an empty page.
    for (const l of body.lineages) {
      expect(
        l.dishCount,
        `${l.slug} is listed but has no dishes`,
      ).toBeGreaterThan(0);
    }

    // The count the API reports is the count the list actually holds.
    expect(body.totalLineages).toBe(body.lineages.length);

    await app.close();
  });

  it("gives every claim either a source or no source at all — never a dangling one", async () => {
    const app = await buildServer();
    const list = await app.inject({ method: "GET", url: "/api/lineages" });
    const slugs = list
      .json()
      .lineages.map((l: { slug: string }) => l.slug) as string[];

    let claimsSeen = 0;
    let claimsWithSource = 0;

    for (const slug of slugs) {
      const res = await app.inject({
        method: "GET",
        url: `/api/lineages/${slug}`,
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();

      expect(Array.isArray(body.claims)).toBe(true);
      for (const c of body.claims) {
        claimsSeen++;
        // A claim is anchored to a dish the reader can reach.
        expect(typeof c.dish.slug).toBe("string");
        expect(c.dish.slug.length).toBeGreaterThan(0);
        // The evidence label is present on every claim.
        expect(typeof c.confidence).toBe("string");

        if (c.source) {
          claimsWithSource++;
          // A source that is shown is a source the reader can open.
          expect(typeof c.source.title).toBe("string");
          expect(c.source.title.length).toBeGreaterThan(0);
        }
      }
    }

    // The data has to actually be there for the contract to mean
    // anything. If a future dataset has no claims at all, the test
    // would pass vacuously.
    expect(claimsSeen).toBeGreaterThan(0);
    expect(claimsWithSource).toBeGreaterThan(0);

    await app.close();
  });

  it("never renders a Resembles link without a reason", async () => {
    const app = await buildServer();
    const list = await app.inject({ method: "GET", url: "/api/lineages" });
    const slugs = list
      .json()
      .lineages.map((l: { slug: string }) => l.slug) as string[];

    for (const slug of slugs) {
      const res = await app.inject({
        method: "GET",
        url: `/api/lineages/${slug}`,
      });
      const body = res.json();

      for (const group of body.groupedDishes) {
        for (const d of group.dishes) {
          const rel = d.relation;
          expect(rel).toBeDefined();
          expect(["influenced", "resembles", "tentative"]).toContain(rel.kind);
          // Section 5: "Resembles" with a one-line reason. A Resembles
          // link without a reason is not a link.
          if (rel.kind === "resembles") {
            expect(
              rel.reason,
              `${slug}/${d.slug} is Resembles with no reason`,
            ).toBeTruthy();
          }
        }
      }
    }

    await app.close();
  });
});

/**
 * WP-C4 — the LAST LEG of Journey 4.
 *
 * "Claim to evidence. Thread page, claim 4 'Curry reaches Japan
 * through British contact', evidence label and source, SOURCE PAGE,
 * other dishes and places that source supports."
 *
 * So a claim's source must be REACHABLE as a page, and that page must
 * say what the source supports. These contracts prove the chain is
 * walkable, not that it is pretty.
 */
describe("the source leg of Journey 4", () => {
  it("every claim's source id resolves to a source page", async () => {
    const app = await buildServer();
    const list = await app.inject({ method: "GET", url: "/api/lineages" });
    const slugs = list
      .json()
      .lineages.map((l: { slug: string }) => l.slug) as string[];

    let checked = 0;

    for (const slug of slugs) {
      const res = await app.inject({
        method: "GET",
        url: `/api/lineages/${slug}`,
      });
      const body = res.json();

      for (const c of body.claims as Array<{
        source: { id: string; title: string } | null;
      }>) {
        if (!c.source) continue;

        // The id is what the page link is built from.
        expect(typeof c.source.id, `${slug} claim source has no id`).toBe(
          "string",
        );
        expect(c.source.id.length).toBeGreaterThan(0);

        // And it resolves. A link to a source page that 404s is a
        // dead end, which is exactly what Journey 4 must not have.
        const src = await app.inject({
          method: "GET",
          url: `/api/sources/${c.source.id}`,
        });
        expect(src.statusCode, `source ${c.source.id} does not resolve`).toBe(
          200,
        );
        expect(src.json().source.id).toBe(c.source.id);
        checked++;
      }
    }

    // The data has to be there for the contract to mean anything.
    expect(checked).toBeGreaterThan(0);

    await app.close();
  });

  it("a source page says what it supports, and only published dishes", async () => {
    const app = await buildServer();
    const list = await app.inject({ method: "GET", url: "/api/sources" });
    expect(list.statusCode).toBe(200);

    const body = list.json();
    expect(typeof body.total).toBe("number");
    expect(Array.isArray(body.sources)).toBe(true);

    for (const s of body.sources as Array<{ id: string; title: string }>) {
      const res = await app.inject({
        method: "GET",
        url: `/api/sources/${s.id}`,
      });
      expect(res.statusCode).toBe(200);
      const detail = res.json();

      // The counts agree with the lists they count.
      expect(detail.totals.dishes).toBe(detail.supportedDishes.length);
      expect(detail.totals.places).toBe(detail.supportedPlaces.length);
      expect(detail.totals.claims).toBe(
        detail.supportedDishes.reduce(
          (n: number, d: { claims: unknown[] }) => n + d.claims.length,
          0,
        ),
      );

      // Every supported dish is a dish the reader can reach.
      for (const d of detail.supportedDishes as Array<{
        slug: string;
        claims: unknown[];
      }>) {
        expect(typeof d.slug).toBe("string");
        expect(d.slug.length).toBeGreaterThan(0);
        // A dish in the support list has at least one claim behind it.
        expect(d.claims.length).toBeGreaterThan(0);
      }

      // A place the reader can reach has a slug; one that has no geo
      // entity says so with a null slug rather than a broken link.
      for (const p of detail.supportedPlaces as Array<{
        name: string;
        slug: string | null;
        claimCount: number;
      }>) {
        expect(typeof p.name).toBe("string");
        expect(p.claimCount).toBeGreaterThan(0);
        if (p.slug !== null) {
          expect(p.slug.length).toBeGreaterThan(0);
        }
      }
    }

    await app.close();
  });

  it("a source that supports nothing published yet is a 200 with an empty list, not a 404", async () => {
    const app = await buildServer();
    const list = await app.inject({ method: "GET", url: "/api/sources" });
    const ids = list
      .json()
      .sources.map((s: { id: string }) => s.id) as string[];

    for (const id of ids) {
      const res = await app.inject({
        method: "GET",
        url: `/api/sources/${id}`,
      });
      // The source EXISTS. The empty list is the honest answer, and a
      // 404 would be a lie about the source's existence.
      expect(res.statusCode).toBe(200);
      expect(res.json().totals.claims).toBeGreaterThanOrEqual(0);
    }

    // A source id that does not exist IS a 404.
    const missing = await app.inject({
      method: "GET",
      url: "/api/sources/00000000-0000-0000-0000-000000000000",
    });
    expect(missing.statusCode).toBe(404);

    await app.close();
  });
});
