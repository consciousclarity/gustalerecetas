/**
 * GET /api/dishes/:slug/nearby, end to end through Fastify, with the
 * database and both OpenStreetMap services faked.
 *
 * The database is faked (not the shared test database) because the
 * route reads only two things from it — the dish and its names — and
 * because what this file tests is the route's own behaviour: which
 * names it accepts, how it widens, what it caches, what it refuses,
 * and that it never asks upstream with a precise point.
 */

import Fastify, { type FastifyInstance } from "fastify";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("../src/env.js", () => ({
  env: {
    NEARBY_OVERPASS_URLS: [
      "https://overpass.test/api/interpreter",
      "https://overpass2.test/api/interpreter",
    ],
    NEARBY_NOMINATIM_URL: "https://nominatim.test/search",
    NEARBY_USER_AGENT: "Gustale/test",
    // No local copy by default, so these tests exercise Overpass; the
    // local-copy tests point this at a fixture.
    NEARBY_DATA_DIR: "/nonexistent/nearby/current",
  },
}));

const published = new Map([
  [
    "chongqing-hot-pot",
    {
      id: "d1",
      canonicalName: "Chongqing hot pot",
      names: [
        { name: "重庆火锅", script: "Hans", isPrimary: false },
        { name: "mala hot pot", script: "Latn", isPrimary: false },
        { name: "Chongqing Hot Pot", script: "Latn", isPrimary: false },
      ],
    },
  ],
]);
let lastSlug = "";

vi.mock("@gustale/db", () => {
  const column = (name: string) => ({ name });
  const dishes = {
    id: column("id"),
    slug: column("slug"),
    status: column("status"),
    canonicalName: column("canonical_name"),
  };
  const dishNames = {
    dishId: column("dish_id"),
    name: column("name"),
    script: column("script"),
    isPrimary: column("is_primary"),
  };
  const chain = (table: object) => {
    const rows = () => {
      const dish = published.get(lastSlug);
      if (table === dishes)
        return dish ? [{ id: dish.id, canonicalName: dish.canonicalName }] : [];
      return dish?.names ?? [];
    };
    // A thenable, because Drizzle's query builder is awaited directly.
    const q = {
      where: () => q,
      limit: () => Promise.resolve(rows()),
      // biome-ignore lint/suspicious/noThenProperty: mimics Drizzle's awaitable builder
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) =>
        Promise.resolve(rows()).then(ok, bad),
    };
    return q;
  };
  return {
    db: { select: () => ({ from: (t: object) => chain(t) }) },
    dishes,
    dishNames,
  };
});

vi.mock("drizzle-orm", () => ({
  and: (...xs: unknown[]) => xs,
  eq: (col: { name?: string }, value: unknown) => {
    if (col?.name === "slug") lastSlug = String(value);
    return [col, value];
  },
}));

const { registerDishNearbyRoute, resetNearbyState } = await import(
  "../src/routes/dishes-nearby.js"
);
const { resetGeocodeThrottle } = await import("../src/lib/nearby/nominatim.js");

let app: FastifyInstance;
let calls: { url: string; body: string }[] = [];
let overpassElements: unknown[] = [];

function fakeFetch(): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: String(init?.body ?? "") });
    if (url.startsWith("https://nominatim.test")) {
      const q = new URL(url).searchParams.get("q");
      if (q === "Nowhereville") return new Response("[]");
      return new Response(
        JSON.stringify([
          {
            lat: "29.5630",
            lon: "106.5516",
            display_name: "Yuzhong, Chongqing, China",
          },
        ]),
      );
    }
    return new Response(JSON.stringify({ elements: overpassElements }));
  }) as typeof fetch;
}

beforeAll(async () => {
  app = Fastify();
  registerDishNearbyRoute(app);
  await app.ready();
});

afterAll(async () => {
  await app.close();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  calls = [];
  overpassElements = [];
  resetNearbyState();
  resetGeocodeThrottle();
  vi.stubGlobal("fetch", fakeFetch());
});

const near = (n: number, name: string, extra: Record<string, string> = {}) => ({
  type: "node",
  id: n,
  lat: 29.56 + n * 0.001,
  lon: 106.55,
  tags: { name, ...extra },
});

describe("GET /api/dishes/:slug/nearby", () => {
  it("offers the dish's own names, primary first, de-duplicated", async () => {
    overpassElements = [
      near(1, "重庆火锅一号"),
      near(2, "Ah Hot Pot"),
      near(3, "Mala Hotpot"),
    ];
    const res = await app.inject({
      url: "/api/dishes/chongqing-hot-pot/nearby?lat=29.5634&lng=106.5512",
    });
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.terms.map((t: { label: string }) => t.label)).toEqual([
      "Chongqing hot pot",
      "重庆火锅",
      "mala hot pot",
    ]);
    expect(body.attribution).toMatch(/OpenStreetMap/);
  });

  it("never sends upstream a point finer than about a kilometre", async () => {
    overpassElements = [
      near(1, "重庆火锅"),
      near(2, "重庆火锅二"),
      near(3, "重庆火锅三"),
    ];
    const res = await app.inject({
      url: "/api/dishes/chongqing-hot-pot/nearby?lat=29.563412&lng=106.551287",
    });
    expect(res.json().center).toMatchObject({
      lat: 29.56,
      lng: 106.55,
      source: "point",
    });
    const sent = decodeURIComponent(calls[0]!.body);
    // The box is centred on the ROUNDED point.
    const box =
      /\[bbox:([^\]]+)\]/.exec(sent)?.[1]?.split(",").map(Number) ?? [];
    expect(box).toHaveLength(4);
    const [south = 0, west = 0, north = 0, east = 0] = box;
    expect((south + north) / 2).toBeCloseTo(29.56, 4);
    expect((west + east) / 2).toBeCloseTo(106.55, 4);
    expect(sent).not.toContain("29.5634");
  });

  it("ignores requested names that are not the dish's own", async () => {
    overpassElements = [near(1, "重庆火锅"), near(2, "x"), near(3, "y")];
    const res = await app.inject({
      url:
        "/api/dishes/chongqing-hot-pot/nearby?lat=29.56&lng=106.55&terms=" +
        encodeURIComponent("重庆火锅,pizza"),
    });
    expect(res.json().activeTerms).toEqual(["重庆火锅"]);
    expect(decodeURIComponent(calls[0]!.body)).not.toContain("pizza");
  });

  it("widens to 15 km once when fewer than three places turn up", async () => {
    overpassElements = [near(1, "重庆火锅")];
    const res = await app.inject({
      url: "/api/dishes/chongqing-hot-pot/nearby?lat=29.56&lng=106.55",
    });
    const body = res.json();
    expect(body.widened).toBe(true);
    expect(body.radiusMeters).toBe(15_000);
    expect(calls).toHaveLength(2);
  });

  it("answers a repeat from the cache, without asking upstream", async () => {
    overpassElements = [
      near(1, "重庆火锅"),
      near(2, "重庆火锅2"),
      near(3, "重庆火锅3"),
    ];
    const url = "/api/dishes/chongqing-hot-pot/nearby?lat=29.561&lng=106.552";
    await app.inject({ url });
    await app.inject({
      url: "/api/dishes/chongqing-hot-pot/nearby?lat=29.559&lng=106.548",
    });
    expect(calls).toHaveLength(1);
  });

  it("geocodes a typed place and says what it found", async () => {
    overpassElements = [
      near(1, "重庆火锅"),
      near(2, "重庆火锅2"),
      near(3, "重庆火锅3"),
    ];
    const res = await app.inject({
      url: "/api/dishes/chongqing-hot-pot/nearby?q=Yuzhong",
    });
    expect(res.json().center).toMatchObject({
      source: "place",
      label: "Yuzhong, Chongqing, China",
    });
    expect(calls[0]!.url).toContain("nominatim.test");
  });

  it("says plainly when a place cannot be found", async () => {
    const res = await app.inject({
      url: "/api/dishes/chongqing-hot-pot/nearby?q=Nowhereville",
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error).toBe("place_not_found");
  });

  it("falls through to the next Overpass server when the first fails", async () => {
    overpassElements = [
      near(1, "重庆火锅"),
      near(2, "重庆火锅2"),
      near(3, "重庆火锅3"),
    ];
    const inner = fakeFetch();
    vi.stubGlobal("fetch", (async (
      input: string | URL | Request,
      init?: RequestInit,
    ) => {
      if (String(input).startsWith("https://overpass.test")) {
        calls.push({ url: String(input), body: "" });
        return new Response("busy", { status: 504 });
      }
      return inner(input, init);
    }) as typeof fetch);
    const res = await app.inject({
      url: "/api/dishes/chongqing-hot-pot/nearby?lat=29.56&lng=106.55",
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().venues).toHaveLength(3);
    expect(calls.map((c) => new URL(c.url).host)).toEqual([
      "overpass.test",
      "overpass2.test",
    ]);
  });

  it("reports an upstream failure as a gateway error, not a crash", async () => {
    vi.stubGlobal(
      "fetch",
      (async () => new Response("busy", { status: 503 })) as typeof fetch,
    );
    const res = await app.inject({
      url: "/api/dishes/chongqing-hot-pot/nearby?lat=29.56&lng=106.55",
    });
    expect(res.statusCode).toBe(502);
    expect(res.json().error).toBe("upstream_unavailable");
  });

  it("refuses a request with neither a point nor a place", async () => {
    const res = await app.inject({
      url: "/api/dishes/chongqing-hot-pot/nearby",
    });
    expect(res.statusCode).toBe(400);
  });

  it("refuses an impossible point", async () => {
    const res = await app.inject({
      url: "/api/dishes/chongqing-hot-pot/nearby?lat=123&lng=10",
    });
    expect(res.statusCode).toBe(400);
  });

  it("returns 404 for a dish that is not published", async () => {
    const res = await app.inject({
      url: "/api/dishes/no-such-dish/nearby?lat=1&lng=1",
    });
    expect(res.statusCode).toBe(404);
  });

  it("does not let one address spend unlimited upstream lookups", async () => {
    overpassElements = [
      near(1, "重庆火锅"),
      near(2, "重庆火锅2"),
      near(3, "重庆火锅3"),
    ];
    let last = 200;
    for (let i = 0; i < 25; i++) {
      const res = await app.inject({
        url: `/api/dishes/chongqing-hot-pot/nearby?lat=${(10 + i).toFixed(2)}&lng=10`,
        remoteAddress: "203.0.113.9",
      });
      last = res.statusCode;
    }
    expect(last).toBe(429);
  });
});
