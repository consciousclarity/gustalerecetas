import { readFileSync } from "node:fs";
import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { GUSTALE_A2UI_CATALOG } from "../src/lib/a2ui/catalog.js";
import {
  buildVocabularyMatrix,
  classifyPairVerdict,
  extractQueryTokens,
  selectAuthenticNativeName,
} from "../src/lib/a2ui/logic.js";
import { redactMiniMaxKey } from "../src/lib/a2ui/minimax-planner.js";
import {
  buildDeterministicSurface,
  planA2UISurface,
} from "../src/lib/a2ui/planner.js";
import {
  type A2UIExplorationDataModel,
  allowedComponentTypeSchema,
  GUSTALE_A2UI_CATALOG_ID,
  GUSTALE_A2UI_PROTOCOL_VERSION,
} from "../src/lib/a2ui/protocol.js";
import {
  assertNoResearchFurniture,
  ResearchFurnitureLeakError,
} from "../src/lib/a2ui/sanitize.js";
import { registerA2UIRoutes } from "../src/routes/a2ui.js";

const catalog = JSON.parse(
  readFileSync(
    new URL("../src/lib/a2ui/catalog.v1.json", import.meta.url),
    "utf8",
  ),
) as {
  catalogId: string;
  protocolVersion: string;
  components: Record<string, unknown>;
};

function makeFixtureModel(
  overrides?: Partial<A2UIExplorationDataModel>,
): A2UIExplorationDataModel {
  return {
    query: null,
    locale: "en",
    onlySourced: true,
    selectedSlugs: ["laksa", "tom-yum"],
    dishes: {
      laksa: {
        slug: "laksa",
        name: "Laksa",
        nativeName: null,
        shortDescription: "Spicy noodle soup.",
        family: "Noodle Soup",
        originDateEarliest: null,
        originDateLatest: null,
        places: [{ name: "Singapore", isoCode: "SG", kind: "origin" }],
        cover: null,
        lat: 1.35,
        lng: 103.82,
        depthAvailable: true,
        beatCount: 0,
        cultureCount: 10,
        venueCount: 5,
      },
      "tom-yum": {
        slug: "tom-yum",
        name: "Tom Yum",
        nativeName: "ต้มยำ",
        shortDescription: "Hot and sour Thai soup.",
        family: "Soup",
        originDateEarliest: null,
        originDateLatest: null,
        places: [{ name: "Thailand", isoCode: "TH", kind: "origin" }],
        cover: null,
        lat: 13.75,
        lng: 100.5,
        depthAvailable: true,
        beatCount: 0,
        cultureCount: 10,
        venueCount: 5,
      },
    },
    verdict: {
      overallKind: "parallel",
      headline: "Shared broth tradition without claimed descent.",
      pairs: [],
    },
    edges: [],
    matrix: {
      dishSlugs: ["laksa", "tom-yum"],
      dishNames: { laksa: "Laksa", "tom-yum": "Tom Yum" },
      ingredients: [],
      categories: [
        {
          id: "cat-1",
          slug: "chili",
          name: "Chili",
          dishSlugs: ["laksa", "tom-yum"],
          sharedByAll: true,
          sharedCount: 2,
        },
      ],
    },
    journey: { beats: [], movements: [] },
    viewport: {
      pins: [
        {
          dishSlug: "laksa",
          dishName: "Laksa",
          placeLabel: "Singapore",
          lat: 1.35,
          lng: 103.82,
          depthAvailable: true,
        },
      ],
      arcs: [],
      unmappedDishes: [],
    },
    sources: [],
    gaps: [],
    ...overrides,
  };
}

describe("A2UI v1.0 catalog & protocol alignment", () => {
  it("keeps catalog.ts in exact sync with catalog.v1.json and protocol.ts", () => {
    expect(GUSTALE_A2UI_CATALOG).toEqual(catalog);
    expect(catalog.catalogId).toBe(GUSTALE_A2UI_CATALOG_ID);
    expect(catalog.protocolVersion).toBe(GUSTALE_A2UI_PROTOCOL_VERSION);

    const schemaTypes = Object.keys(catalog.components).sort();
    const zodTypes = [...allowedComponentTypeSchema.options].sort();
    expect(schemaTypes).toEqual(zodTypes);
  });
});

describe("assertNoResearchFurniture (fail-closed reader guard)", () => {
  it("accepts clean reader-facing A2UI payloads", () => {
    expect(() =>
      assertNoResearchFurniture({
        title: "Laksa & Tom Yum",
        cover: "https://gustale.com/media/dishes/laksa-1200.webp",
        summary: "Parallel hot-and-sour and spiced-broth traditions.",
      }),
    ).not.toThrow();
  });

  it("rejects internal source keys, private unattached media, and migration text", () => {
    expect(() =>
      assertNoResearchFurniture({ note: "Attested in Bangkok (s08)" }),
    ).toThrow(ResearchFurnitureLeakError);

    expect(() =>
      assertNoResearchFurniture({
        url: "/media/unattached/634ae2e8-38d2-4f95-a111-1234567890ab.jpg",
      }),
    ).toThrow(ResearchFurnitureLeakError);

    expect(() =>
      assertNoResearchFurniture({
        explanation: "Migrated from the legacy origin_geo_id for <cuisine>",
      }),
    ).toThrow(ResearchFurnitureLeakError);
  });
});

describe("classifyPairVerdict (5-way editorial honesty)", () => {
  const laksa = { slug: "laksa", name: "Laksa" };
  const tomYum = { slug: "tom-yum", name: "Tom Yum" };

  it("classifies cousin/parallel roles as parallel without flattening into descent", () => {
    const verdict = classifyPairVerdict({
      dishA: laksa,
      dishB: tomYum,
      sharedLineages: [
        {
          lineageSlug: "curry-spiced-stew",
          lineageName: "Curry and Spiced Stew",
          lineageShortDescription: null,
          dishASlug: "laksa",
          dishAName: "Laksa",
          roleA: "cousin",
          confidenceA: "likely",
          explanationA: "Spiced aromatic broth tradition.",
          evidenceA: "documented",
          citationIdA: "src-laksa",
          dishBSlug: "tom-yum",
          dishBName: "Tom Yum",
          roleB: "cousin",
          confidenceB: "parallel",
          explanationB: "Hot-and-sour herb soup rather than a curry.",
          evidenceB: null,
          citationIdB: null,
        },
      ],
      relationsBetweenPair: [],
    });

    expect(verdict.kind).toBe("parallel");
    // Per-side citation stays null on B when B has no source of its own
    expect(verdict.sharedLineages[0]?.citationIdA).toBe("src-laksa");
    expect(verdict.sharedLineages[0]?.citationIdB).toBeNull();
  });

  it("distinguishes documented_lineage, family_only, and unconnected", () => {
    const documented = classifyPairVerdict({
      dishA: laksa,
      dishB: tomYum,
      sharedLineages: [
        {
          lineageSlug: "noodle-soup",
          lineageName: "Noodle Soup",
          lineageShortDescription: null,
          dishASlug: "laksa",
          dishAName: "Laksa",
          roleA: "regional_variant",
          confidenceA: "documented",
          explanationA: null,
          evidenceA: "documented",
          citationIdA: "src-1",
          dishBSlug: "tom-yum",
          dishBName: "Tom Yum",
          roleB: "cousin",
          confidenceB: "possible",
          explanationB: null,
          evidenceB: "likely",
          citationIdB: "src-2",
        },
      ],
      relationsBetweenPair: [],
    });
    expect(documented.kind).toBe("documented_lineage");

    const familyOnly = classifyPairVerdict({
      dishA: laksa,
      dishB: tomYum,
      sharedLineages: [],
      relationsBetweenPair: [
        {
          id: "family:laksa:tom-yum",
          fromSlug: "laksa",
          fromName: "Laksa",
          toSlug: "tom-yum",
          toName: "Tom Yum",
          relationType: "family",
          relationName: "Same family",
          reason: null,
          isSymmetric: true,
          classification: true,
          hasSource: false,
        },
      ],
    });
    expect(familyOnly.kind).toBe("family_only");

    const unconnected = classifyPairVerdict({
      dishA: laksa,
      dishB: tomYum,
      sharedLineages: [],
      relationsBetweenPair: [],
    });
    expect(unconnected.kind).toBe("unconnected");
  });
});

describe("buildVocabularyMatrix (2-4 dish overlap)", () => {
  it("ranks items shared by all dishes ahead of partial and unique items", () => {
    const slugs = ["chongqing-hot-pot", "laksa", "tom-yum"];
    const map = new Map([
      [
        "chongqing-hot-pot",
        [
          { id: "1", slug: "chili", name: "Chili" },
          { id: "2", slug: "sichuan-pepper", name: "Sichuan pepper" },
        ],
      ],
      [
        "laksa",
        [
          { id: "1", slug: "chili", name: "Chili" },
          { id: "3", slug: "fish-sauce", name: "Fish sauce" },
        ],
      ],
      [
        "tom-yum",
        [
          { id: "1", slug: "chili", name: "Chili" },
          { id: "3", slug: "fish-sauce", name: "Fish sauce" },
        ],
      ],
    ]);

    const rows = buildVocabularyMatrix(slugs, map);
    expect(rows[0]).toMatchObject({
      slug: "chili",
      sharedByAll: true,
      sharedCount: 3,
    });
    expect(rows[1]).toMatchObject({
      slug: "fish-sauce",
      sharedByAll: false,
      sharedCount: 2,
    });
    expect(rows[2]).toMatchObject({
      slug: "sichuan-pepper",
      sharedByAll: false,
      sharedCount: 1,
    });
  });
});

describe("buildDeterministicSurface & Fastify A2UI SSE routes", () => {
  it("composes a valid A2UI component tree omitting empty sections", () => {
    const planned = buildDeterministicSurface(makeFixtureModel());
    expect(planned.rootId).toBe("root");
    expect(planned.plannerMode).toBe("deterministic");
    expect(planned.components.some((c) => c.type === "ConnectionStrip")).toBe(
      false,
    );
    expect(planned.components.some((c) => c.type === "JourneyBeatStrip")).toBe(
      false,
    );
    expect(
      planned.components.some((c) => c.type === "IngredientDiffMatrix"),
    ).toBe(true);
  });

  it("serves GET /api/a2ui/catalog, streams valid SSE frames, and rejects malformed/leaking payloads", async () => {
    const app = Fastify();
    registerA2UIRoutes(app, {
      grounder: async () => makeFixtureModel(),
    });

    const catRes = await app.inject({
      method: "GET",
      url: "/api/a2ui/catalog",
    });
    expect(catRes.statusCode).toBe(200);
    expect(catRes.json().catalogId).toBe(GUSTALE_A2UI_CATALOG_ID);

    const badRes = await app.inject({
      method: "POST",
      url: "/api/a2ui/stream",
      payload: { dishSlugs: ["a", "b", "c", "d", "e"] }, // > max 4
    });
    expect(badRes.statusCode).toBe(400);

    const streamRes = await app.inject({
      method: "POST",
      url: "/api/a2ui/stream",
      payload: { dishSlugs: ["laksa", "tom-yum"], onlySourced: true },
    });
    expect(streamRes.statusCode).toBe(200);
    expect(streamRes.headers["content-type"]).toContain("text/event-stream");

    const envelopes = streamRes.body
      .split("\n\n")
      .map((frame) => frame.trim())
      .filter((frame) => frame.startsWith("data:"))
      .map((frame) => JSON.parse(frame.slice(5).trim()));

    expect(envelopes).toHaveLength(4);
    expect(envelopes[0]).toHaveProperty(
      "createSurface.catalogId",
      GUSTALE_A2UI_CATALOG_ID,
    );
    expect(envelopes[1]).toHaveProperty("updateDataModel.path", "/");
    expect(envelopes[2]).toHaveProperty("updateComponents.rootId", "root");
    expect(envelopes[3]).toEqual({
      done: { surfaceId: "explore-main", plannerMode: "deterministic" },
    });

    await app.close();

    // Verify fail-closed refusal when a grounder emits research furniture
    const leakingApp = Fastify();
    registerA2UIRoutes(leakingApp, {
      grounder: async () =>
        makeFixtureModel({
          verdict: {
            overallKind: "parallel",
            headline: "Leaked internal marker (s08)",
            pairs: [],
          },
        }),
    });
    const leakRes = await leakingApp.inject({
      method: "POST",
      url: "/api/a2ui/stream",
      payload: { dishSlugs: ["laksa", "tom-yum"] },
    });
    expect(leakRes.statusCode).toBe(500);
    await leakingApp.close();
  });

  it("streams all SSE envelopes over a real Node HTTP socket without premature close", async () => {
    const app = Fastify();
    registerA2UIRoutes(app, {
      grounder: async () => makeFixtureModel(),
    });
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    try {
      const res = await fetch(`${address}/api/a2ui/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dishSlugs: ["laksa", "tom-yum"] }),
      });
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/event-stream");
      const text = await res.text();
      const envelopes = text
        .split("\n\n")
        .map((frame) => frame.trim())
        .filter((frame) => frame.startsWith("data:"))
        .map((frame) => JSON.parse(frame.slice(5).trim()));
      expect(envelopes).toHaveLength(4);
      expect(envelopes[0]).toHaveProperty("createSurface");
      expect(envelopes[1]).toHaveProperty("updateDataModel");
      expect(envelopes[2]).toHaveProperty("updateComponents");
      expect(envelopes[3]).toHaveProperty("done.plannerMode", "deterministic");
    } finally {
      await app.close();
    }
  });
});

describe("selectAuthenticNativeName (origin-language endonym filter)", () => {
  it("picks Thai for Thailand and ignores bulk Arabic/Hindi translations", () => {
    const picked = selectAuthenticNativeName(
      [
        {
          name: "توم يم",
          language: "ar",
          script: "Arab",
          kind: "endonym",
          isPrimary: false,
        },
        {
          name: "ต้มยำ",
          language: "th",
          script: "Thai",
          kind: "endonym",
          isPrimary: false,
        },
      ],
      ["TH"],
    );
    expect(picked).toBe("ต้มยำ");
  });

  it("returns null rather than Hindi for Singaporean Laksa when no origin non-Latin row exists", () => {
    const picked = selectAuthenticNativeName(
      [
        {
          name: "लक्सा स्टॉक",
          language: "hi",
          script: "Deva",
          kind: "endonym",
          isPrimary: false,
        },
      ],
      ["SG"],
    );
    expect(picked).toBeNull();
  });

  it("picks Simplified Chinese for Chongqing Hot Pot (CN)", () => {
    const picked = selectAuthenticNativeName(
      [
        {
          name: "重庆火锅",
          language: "zh-Hans",
          script: "Hans",
          kind: "endonym",
          isPrimary: true,
        },
      ],
      ["CN"],
    );
    expect(picked).toBe("重庆火锅");
  });
});

describe("extractQueryTokens", () => {
  it("strips stop words while keeping meaningful Unicode & Latin terms", () => {
    expect(
      extractQueryTokens(
        "Compare sour soups with tamarind or lime in Thailand!",
      ),
    ).toEqual(["sour", "soups", "tamarind", "lime", "thailand"]);
    expect(extractQueryTokens("重庆火锅 vs ต้มยำ")).toEqual([
      "重庆火锅",
      "ต้มยำ",
    ]);
  });
});

describe("Stage 2 MiniMax planner (mocked transport, strict grounding)", () => {
  it("upgrades SynthesisNote to ai_synthesis, drops hallucinated citations, and reorders allowed sections", async () => {
    const model = makeFixtureModel({
      sources: [
        {
          id: "src-real-1",
          title: "Verified Archive",
          publisher: "NHB",
          year: 2019,
          url: null,
          evidence: "documented",
        },
      ],
    });

    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  synthesisBody:
                    "Both soups share aromatic chili profiles while keeping distinct acid and stock traditions.",
                  citedSourceIds: ["src-real-1", "src-hallucinated-999"],
                  sectionOrder: ["ingredient-matrix", "geo-pins"],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const planned = await planA2UISurface(
      {
        surfaceId: "explore-main",
        locale: "en",
        mode: "explore",
        query: "How do Laksa and Tom Yum compare on ingredients?",
        dishSlugs: ["laksa", "tom-yum"],
        onlySourced: false,
      },
      model,
      undefined,
      {
        livePlanner: true,
        apiKey: "sk-test-secret-key",
        fetchImpl: mockFetch,
      },
    );

    expect(planned.plannerMode).toBe("llm");
    const synthesis = planned.components.find((c) => c.id === "synthesis");
    expect(synthesis?.props).toMatchObject({
      mode: "ai_synthesis",
      citedSourceIds: ["src-real-1"],
    });
    const root = planned.components.find((c) => c.id === "root");
    const order = root?.props.children as string[];
    expect(order.indexOf("ingredient-matrix")).toBeLessThan(
      order.indexOf("geo-pins"),
    );
  });

  it("falls back cleanly to deterministic mode on MiniMax HTTP error or research-furniture leak and redacts API key", async () => {
    const fallbackReasons: string[] = [];
    const secret = "sk-super-secret-minimax-key";

    const failingFetch: typeof fetch = async () => {
      throw new Error(`upstream rejected ${secret}`);
    };

    const planned = await planA2UISurface(
      {
        surfaceId: "explore-main",
        locale: "en",
        mode: "explore",
        query: "Compare Laksa and Tom Yum",
        dishSlugs: ["laksa", "tom-yum"],
        onlySourced: false,
      },
      makeFixtureModel(),
      undefined,
      {
        livePlanner: true,
        apiKey: secret,
        fetchImpl: failingFetch,
        onFallback: (reason) => fallbackReasons.push(reason),
      },
    );

    expect(planned.plannerMode).toBe("deterministic");
    expect(fallbackReasons[0]).not.toContain(secret);
    expect(fallbackReasons[0]).toContain("[REDACTED]");
    expect(redactMiniMaxKey(`bad ${secret}`, secret)).toBe("bad [REDACTED]");
  });
});
