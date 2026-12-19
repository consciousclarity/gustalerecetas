import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { GUSTALE_DRAFT_A2UI_CATALOG } from "../src/lib/a2ui/draft-catalog.js";
import {
  buildDraftA2UISurface,
  extractCandidateClaims,
  extractSourceUrls,
  extractYearRange,
  slugifyDishName,
} from "../src/lib/a2ui/draft-copilot.js";
import { planDraftA2UISurface } from "../src/lib/a2ui/draft-planner.js";
import { registerA2UIDraftRoutes } from "../src/routes/a2ui-draft.js";

describe("Stage 3 A2UI draft-copilot pure helpers", () => {
  it("slugifies diacritics cleanly and extracts years/centuries and source URLs", () => {
    expect(slugifyDishName("Phở Bò Hà Nội")).toBe("pho-bo-ha-noi");
    expect(
      extractYearRange("Attested in 16th century Malay texts and 1938 press."),
    ).toEqual({
      earliest: 1500,
      latest: 1938,
    });
    expect(extractYearRange("Popular in the 1930s.")).toEqual({
      earliest: 1930,
      latest: 1939,
    });
    expect(
      extractSourceUrls(
        "See https://example.org/rendang-history. and https://commons.wikimedia.org/wiki/File:Rendang.jpg",
      ),
    ).toEqual([
      "https://example.org/rendang-history",
      "https://commons.wikimedia.org/wiki/File:Rendang.jpg",
    ]);
  });

  it("keeps all extracted claims strictly unverified and flags duplicate slugs", () => {
    const claims = extractCandidateClaims(
      "Rendang Minangkabau is slow-braised beef in coconut milk from Padang. Attested in 16th century chronicles.",
      [],
    );
    expect(claims.length).toBeGreaterThanOrEqual(2);
    expect(claims.every((c) => c.evidence === "unverified")).toBe(true);

    const surface = buildDraftA2UISurface({
      request: {
        dishName: "Laksa",
        notes: "Laksa is a spicy Peranakan noodle soup from Singapore.",
        locale: "en",
      },
      duplicates: [
        {
          slug: "laksa",
          name: "Laksa",
          shortDescription: "Existing published entry",
          exactSlugMatch: true,
        },
      ],
      geoCandidates: [
        {
          id: "geo-sg",
          name: "Singapore",
          isoCode: "SG",
          entityType: "country",
          lat: 1.3521,
          lng: 103.8198,
        },
      ],
    });

    expect(surface.dataModel.slugAvailable).toBe(false);
    expect(surface.dataModel.proposed.origin).toMatchObject({
      placeName: "Singapore",
      lat: 1.3521,
      lng: 103.8198,
    });
    expect(
      surface.components.some((c) => c.type === "DuplicateCheckCard"),
    ).toBe(true);
    expect(surface.components.some((c) => c.type === "GeoCandidateCard")).toBe(
      true,
    );
  });
});

describe("POST /api/a2ui/draft-assist authentication & contract", () => {
  it("refuses anonymous callers with HTTP 401", async () => {
    const app = Fastify();
    app.decorate("requireUser", async () => {
      const err = new Error("Authentication required") as Error & {
        statusCode: number;
      };
      err.statusCode = 401;
      throw err;
    });
    registerA2UIDraftRoutes(app, {
      grounder: async (request) =>
        buildDraftA2UISurface({ request, duplicates: [], geoCandidates: [] }),
    });

    const res = await app.inject({
      method: "POST",
      url: "/api/a2ui/draft-assist",
      payload: { notes: "Rendang Minangkabau from Padang, Indonesia." },
    });
    expect(res.statusCode).toBe(401);
    await app.close();
  });

  it("returns a structured A2UI draft surface for authenticated users and rejects invalid payloads", async () => {
    const app = Fastify();
    app.decorate("requireUser", async () => ({
      id: "user-1",
      email: "editor@gustale.com",
      name: "Editor",
      emailVerified: true,
      role: "contributor" as const,
      displayName: "Editor",
    }));
    registerA2UIDraftRoutes(app, {
      grounder: async (request) =>
        buildDraftA2UISurface({
          request,
          duplicates: [],
          geoCandidates: [
            {
              id: "geo-padang",
              name: "Padang",
              isoCode: "ID",
              entityType: "city",
              lat: -0.9471,
              lng: 100.4172,
            },
          ],
        }),
    });

    const badRes = await app.inject({
      method: "POST",
      url: "/api/a2ui/draft-assist",
      payload: { notes: "hi" }, // < min 5
    });
    expect(badRes.statusCode).toBe(400);

    const okRes = await app.inject({
      method: "POST",
      url: "/api/a2ui/draft-assist",
      payload: {
        dishName: "Rendang Minangkabau",
        notes:
          "Rendang Minangkabau is slow-braised caramelized beef in coconut milk from Padang, attested in 16th century texts.",
      },
    });
    expect(okRes.statusCode).toBe(200);
    const body = okRes.json();
    expect(body.surface.surfaceId).toBe("dish-draft-copilot");
    expect(body.dataModel.proposed).toMatchObject({
      canonicalName: "Rendang Minangkabau",
      slug: "rendang-minangkabau",
      originDateEarliest: 1500,
      originDateLatest: 1599,
    });
    expect(body.dataModel.proposed.origin.placeName).toBe("Padang");
    expect(body.surface.plannerMode).toBe("deterministic");
    await app.close();
  });

  it("publishes the authoritative Stage 3 draft catalog at GET /api/a2ui/draft-catalog", async () => {
    const app = Fastify();
    app.decorate("requireUser", async () => {
      throw new Error("should not be called");
    });
    registerA2UIDraftRoutes(app);

    const res = await app.inject({
      method: "GET",
      url: "/api/a2ui/draft-catalog",
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("application/schema+json");
    const body = res.json();
    expect(body.catalogId).toBe(GUSTALE_DRAFT_A2UI_CATALOG.catalogId);
    expect(Object.keys(body.components).sort()).toEqual([
      "ClaimChecklistCard",
      "DraftFieldCard",
      "DuplicateCheckCard",
      "GeoCandidateCard",
      "Stack",
    ]);
    await app.close();
  });
});

describe("Stage 3 opt-in MiniMax draft planner", () => {
  it("refines summary and claims when livePlanner is enabled while forcing unverified evidence and preserving PostGIS origin", async () => {
    const request = {
      dishName: "Rendang Minangkabau",
      notes:
        "Rendang Minangkabau is slow-braised beef in coconut milk from Padang, attested in 16th century texts. https://example.org/rendang",
      locale: "en",
    };
    const base = buildDraftA2UISurface({
      request,
      duplicates: [],
      geoCandidates: [
        {
          id: "geo-padang",
          name: "Padang",
          isoCode: "ID",
          entityType: "city",
          lat: -0.9471,
          lng: 100.4172,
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
                  shortDescription:
                    "Slow-braised Minangkabau beef dish cooked down in spiced coconut milk from Padang.",
                  claims: [
                    "Rendang Minangkabau originates in the Padang region of West Sumatra.",
                    "Attested in 16th-century Malay textual traditions.",
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const planned = await planDraftA2UISurface(request, base, undefined, {
      livePlanner: true,
      apiKey: "test-secret-key",
      fetchImpl: mockFetch,
    });

    expect(planned.surface.plannerMode).toBe("llm");
    expect(planned.dataModel.proposed.shortDescription).toContain(
      "Minangkabau beef dish",
    );
    expect(planned.dataModel.proposed.origin).toEqual(
      base.dataModel.proposed.origin,
    );
    expect(planned.dataModel.claims).toHaveLength(2);
    expect(
      planned.dataModel.claims.every((c) => c.evidence === "unverified"),
    ).toBe(true);
  });

  it("falls back cleanly to deterministic mode and redacts apiKey on failure", async () => {
    const request = {
      dishName: "Rendang",
      notes: "Rendang is slow-braised beef in coconut milk from Padang.",
      locale: "en",
    };
    const base = buildDraftA2UISurface({
      request,
      duplicates: [],
      geoCandidates: [],
    });

    let fallbackReason = "";
    const failingFetch: typeof fetch = async () => {
      throw new Error("network failed with key test-secret-key-999");
    };

    const planned = await planDraftA2UISurface(request, base, undefined, {
      livePlanner: true,
      apiKey: "test-secret-key-999",
      fetchImpl: failingFetch,
      onFallback: (reason) => {
        fallbackReason = reason;
      },
    });

    expect(planned.surface.plannerMode).toBe("deterministic");
    expect(fallbackReason).toContain("[REDACTED]");
    expect(fallbackReason).not.toContain("test-secret-key-999");
  });
});
