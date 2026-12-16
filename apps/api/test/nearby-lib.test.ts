/**
 * The nearby lookup's pure parts: rounding, matching, the Overpass
 * query, venue classification, the cache and the limiter. No database
 * and no network — the upstream services are faked.
 */

import { describe, expect, it } from "vitest";
import { TtlCache, WindowLimiter } from "../src/lib/nearby/cache.js";
import {
  haversineMeters,
  ROUNDING_SLACK_M,
  roundPoint,
} from "../src/lib/nearby/geo.js";
import { geocode, resetGeocodeThrottle } from "../src/lib/nearby/nominatim.js";
import {
  boundingBox,
  buildOverpassQuery,
  type Candidate,
  classifyCandidates,
  endpointOrder,
  fetchOverpass,
  fetchOverpassWithFallback,
  type OverpassElement,
  parseVenues,
  resetOverpassHealth,
  UpstreamError,
} from "../src/lib/nearby/overpass.js";
import {
  CURATED_CUISINES,
  cuisinePattern,
  cuisinesForDish,
  deriveCuisines,
  isSearchableLabel,
  labelPattern,
  namesPattern,
  patternToRegExp,
} from "../src/lib/nearby/terms.js";

describe("geo", () => {
  it("rounds a point to two decimals, about a kilometre", () => {
    expect(roundPoint({ lat: 29.563_123, lng: 106.551_987 })).toEqual({
      lat: 29.56,
      lng: 106.55,
    });
  });

  it("measures a known distance", () => {
    // Paris (Notre-Dame) to London (Charing Cross): about 344 km.
    const d = haversineMeters(
      { lat: 48.853, lng: 2.3499 },
      { lat: 51.5074, lng: -0.1278 },
    );
    expect(d / 1000).toBeGreaterThan(340);
    expect(d / 1000).toBeLessThan(348);
  });

  it("widens the search by at least the worst rounding error", () => {
    const exact = { lat: 10.005, lng: 10.005 };
    const err = haversineMeters(exact, { lat: 10.0, lng: 10.0 });
    expect(ROUNDING_SLACK_M).toBeGreaterThanOrEqual(Math.ceil(err));
  });
});

describe("terms", () => {
  it("keeps two-character Chinese names and drops two-letter Latin ones", () => {
    expect(isSearchableLabel("火锅")).toBe(true);
    expect(isSearchableLabel("Pi")).toBe(false);
    expect(isSearchableLabel("pho")).toBe(true);
  });

  it("matches spacing and hyphen variants of a name", () => {
    const re = patternToRegExp(labelPattern("hot pot"));
    expect(re.test("Golden Hotpot")).toBe(true);
    expect(re.test("Hot-Pot House")).toBe(true);
    expect(re.test("HOT POT")).toBe(true);
    expect(re.test("Hotel Potsdam")).toBe(false);
  });

  it("finds a name in its own script", () => {
    const re = patternToRegExp(
      namesPattern(["Chongqing hot pot", "重庆火锅"])!,
    );
    expect(re.test("小天鹅重庆火锅")).toBe(true);
  });

  it("never lets a name break out of the query it is quoted in", () => {
    const p = labelPattern('Bob\'s "best" (pho) \\ ]');
    expect(p.includes('"')).toBe(false);
    expect(p.includes("\\")).toBe(false);
    expect(p.includes("]")).toBe(p.includes("[ -]"));
  });

  it("derives the dish itself from a name that is a cuisine value", () => {
    expect(deriveCuisines(["Ramen"])).toEqual({
      exact: ["ramen"],
      cuisine: [],
    });
  });

  it("derives only the family from a name that ends in one", () => {
    expect(deriveCuisines(["Chongqing hot pot", "mala hot pot"])).toEqual({
      exact: [],
      cuisine: ["hot_pot"],
    });
  });

  it("does not turn a country word into a cuisine match", () => {
    expect(deriveCuisines(["Greek salad", "Moussaka"])).toEqual({
      exact: [],
      cuisine: [],
    });
  });

  it("uses the curated table and keeps exact and cuisine apart", () => {
    expect(cuisinesForDish("hamburger-american", ["Hamburger"])).toEqual({
      exact: ["burger"],
      cuisine: ["american"],
    });
    expect(cuisinesForDish("ramen-japanese", ["Ramen"])).toEqual({
      exact: ["ramen"],
      cuisine: ["japanese"],
    });
    expect(
      cuisinesForDish("chongqing-hot-pot", ["Chongqing hot pot"]).cuisine,
    ).toEqual(["hot_pot", "sichuan", "chongqing"]);
  });

  it("reads a plural food type as the singular value", () => {
    expect(deriveCuisines(["Dumplings"])).toEqual({
      exact: ["dumpling"],
      cuisine: [],
    });
    expect(deriveCuisines(["Dan dan noodles", "club sandwiches"])).toEqual({
      exact: [],
      cuisine: ["noodle", "sandwich"],
    });
    // Values that already end in "s" stay as they are.
    expect(deriveCuisines(["Gyros", "Fish and chips"]).exact).toEqual([
      "gyros",
      "fish_and_chips",
    ]);
  });

  it("does not read a food type at the START of a name", () => {
    // A sushi bar is not where a sushi burrito is made.
    expect(deriveCuisines(["Sushi burrito", "Pizza Margherita"])).toEqual({
      exact: [],
      cuisine: [],
    });
    // The pizzas are linked by hand instead.
    expect(cuisinesForDish("pizza-margherita", ["Pizza Margherita"])).toEqual({
      exact: [],
      cuisine: ["pizza"],
    });
  });

  it("matches a cuisine value only as a whole entry", () => {
    const re = new RegExp(cuisinePattern(["hot_pot"])!, "i");
    expect(re.test("chinese;hot_pot")).toBe(true);
    expect(re.test("hot_pot")).toBe(true);
    expect(re.test("not_hot_pot_really")).toBe(false);
  });
});

describe("overpass", () => {
  const base = {
    center: { lat: 29.56, lng: 106.55 },
    radiusMeters: 10_000,
    namePattern: namesPattern(["Chongqing hot pot", "重庆火锅"]),
    exactCuisines: [] as string[],
    regionalCuisines: ["hot_pot", "sichuan"],
  };

  it("asks inside the circle's box, by exact amenity values", () => {
    const ql = buildOverpassQuery(base) ?? "";
    expect(ql).toMatch(
      /^\[out:json\]\[timeout:20\]\[bbox:29\.47\d*,106\.44\d*,29\.64\d*,106\.65\d*\];/,
    );
    expect(ql).toContain('nw[amenity=restaurant]["name"~"');
    expect(ql).toContain('nw[amenity=fast_food]["cuisine"~"');
    expect(ql).toContain("out center tags 150;");
    // A regular expression on the amenity VALUE cannot use the tag
    // index and made the first version take 30–45 s live.
    expect(ql).not.toContain('["amenity"~');
    expect(ql).not.toContain("nwr");
  });

  it("widens the box in longitude away from the equator", () => {
    const [s, w, n, e] = boundingBox({ lat: 60, lng: 10 }, 10_000);
    expect(n - s).toBeCloseTo(0.1797, 3);
    expect(e - w).toBeCloseTo(0.3593, 3);
  });

  it("asks nothing when there is nothing to match", () => {
    expect(
      buildOverpassQuery({ ...base, namePattern: null, regionalCuisines: [] }),
    ).toBeNull();
  });

  it("classifies, measures, drops strays and de-duplicates", () => {
    const elements: OverpassElement[] = [
      // Name match, 1 km away.
      {
        type: "node",
        id: 1,
        lat: 29.569,
        lon: 106.55,
        tags: { name: "老码头重庆火锅", "addr:street": "解放碑" },
      },
      // The same place mapped again as a building, 20 m away.
      {
        type: "way",
        id: 2,
        center: { lat: 29.5692, lon: 106.5501 },
        tags: { name: "老码头重庆火锅" },
      },
      // Family match by cuisine tag, 0.5 km away.
      {
        type: "node",
        id: 3,
        lat: 29.5645,
        lon: 106.55,
        tags: { name: "Spicy Corner", cuisine: "chinese;hot_pot" },
      },
      // Neither: Overpass sent it, but it matches nothing.
      {
        type: "node",
        id: 4,
        lat: 29.561,
        lon: 106.55,
        tags: { name: "Noodle Bar", cuisine: "noodle" },
      },
      // No name at all.
      {
        type: "node",
        id: 5,
        lat: 29.561,
        lon: 106.55,
        tags: { cuisine: "hot_pot" },
      },
      // Out of range: about 55 km away.
      {
        type: "node",
        id: 6,
        lat: 30.06,
        lon: 106.55,
        tags: { name: "重庆火锅 far" },
      },
    ];
    const venues = parseVenues(elements, base);
    expect(venues.map((v) => v.id)).toEqual(["osm:node/3", "osm:node/1"]);
    expect(venues[0]).toMatchObject({
      tier: "cuisine_match",
      matchedOn: { kind: "cuisine", value: "hot_pot" },
    });
    expect(venues[1]).toMatchObject({
      tier: "exact_match",
      matchedOn: { kind: "name", value: "重庆火锅" },
      address: "解放碑",
      osmUrl: "https://www.openstreetmap.org/node/1",
    });
  });

  it("de-duplicates thousands of cuisine matches quickly", () => {
    // Tokyo-sized: 6,000 japanese places, every tenth one mapped twice
    // (node + building, 10 m apart) under the same name.
    const candidates: Candidate[] = [];
    for (let i = 0; i < 6000; i++) {
      const lat = 29.56 + (i % 80) * 0.0004;
      const lng = 106.55 + Math.floor(i / 80) * 0.0004;
      const one = {
        kind: "node" as const,
        id: i,
        name: `Place ${i}`,
        otherNames: [],
        lat,
        lng,
        cuisine: ["sichuan"],
        address: null,
      };
      candidates.push(one);
      if (i % 10 === 0) {
        candidates.push({ ...one, kind: "way", lat: lat + 0.00009 });
      }
    }
    const started = performance.now();
    const venues = classifyCandidates(candidates, {
      ...base,
      namePattern: null,
    });
    const ms = performance.now() - started;
    expect(venues).toHaveLength(6000);
    expect(new Set(venues.map((v) => v.name)).size).toBe(6000);
    // Was several seconds with the pairwise check.
    expect(ms).toBeLessThan(1000);
  });

  it("tries the next server when one times out, then remembers it", async () => {
    resetOverpassHealth();
    const hosts: string[] = [];
    const flaky: typeof fetch = (input, init) => {
      const host = new URL(String(input)).host;
      hosts.push(host);
      if (host === "a.test") {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new Error("aborted")),
          );
        });
      }
      return Promise.resolve(new Response(JSON.stringify({ elements: [] })));
    };
    const endpoints = ["https://a.test/api", "https://b.test/api"];
    await fetchOverpassWithFallback("x", {
      userAgent: "t",
      endpoints,
      perEndpointTimeoutMs: 1_200,
      fetchImpl: flaky,
    });
    expect(hosts).toEqual(["a.test", "b.test"]);
    // The slow server now goes to the back of the line.
    expect(endpointOrder(endpoints)).toEqual([
      "https://b.test/api",
      "https://a.test/api",
    ]);
  });

  it("reports a timeout when no server answers in time", async () => {
    resetOverpassHealth();
    const hang: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new Error("aborted")),
        );
      });
    await expect(
      fetchOverpassWithFallback("x", {
        userAgent: "t",
        endpoints: ["https://a.test/api", "https://b.test/api"],
        perEndpointTimeoutMs: 1_100,
        budgetMs: 2_500,
        fetchImpl: hang,
      }),
    ).rejects.toMatchObject({ reason: "timeout" });
  });

  it("reports a timeout as a timeout", async () => {
    const hang: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new Error("aborted")),
        );
      });
    await expect(
      fetchOverpass("x", { userAgent: "test", timeoutMs: 20, fetchImpl: hang }),
    ).rejects.toMatchObject({ reason: "timeout" });
  });

  it("reports an error status as an upstream error", async () => {
    const busy: typeof fetch = async () =>
      new Response("busy", { status: 429 });
    const err = await fetchOverpass("x", {
      userAgent: "test",
      fetchImpl: busy,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(UpstreamError);
    expect(err.reason).toBe("http");
  });

  it("sends an identifying User-Agent", async () => {
    let ua: string | null = null;
    const capture: typeof fetch = async (_url, init) => {
      ua = new Headers(init?.headers).get("user-agent");
      return new Response(JSON.stringify({ elements: [] }));
    };
    await fetchOverpass("x", {
      userAgent: "Gustale/1.0 test",
      fetchImpl: capture,
    });
    expect(ua).toBe("Gustale/1.0 test");
  });
});

describe("nominatim", () => {
  it("returns the first hit with a short label", async () => {
    resetGeocodeThrottle();
    const ok: typeof fetch = async () =>
      new Response(
        JSON.stringify([
          {
            lat: "43.2965",
            lon: "5.3698",
            display_name: "Marseille, Bouches-du-Rhône, Provence, France",
          },
        ]),
      );
    await expect(
      geocode("Marseille", { userAgent: "t", fetchImpl: ok }),
    ).resolves.toEqual({
      lat: 43.2965,
      lng: 5.3698,
      label: "Marseille, Bouches-du-Rhône, Provence",
    });
  });

  it("returns null when nothing is found", async () => {
    resetGeocodeThrottle();
    const none: typeof fetch = async () => new Response("[]");
    await expect(
      geocode("Nowhereville", { userAgent: "t", fetchImpl: none }),
    ).resolves.toBeNull();
  });

  it("spaces requests at least a second apart", async () => {
    resetGeocodeThrottle();
    const times: number[] = [];
    const stamp: typeof fetch = async () => {
      times.push(Date.now());
      return new Response("[]");
    };
    await Promise.all([
      geocode("a", { userAgent: "t", fetchImpl: stamp }),
      geocode("b", { userAgent: "t", fetchImpl: stamp }),
    ]);

    // THE GAP IS BETWEEN CONSECUTIVE REQUESTS, IN THE ORDER THEY WERE
    // ACTUALLY MADE.
    //
    // The old assertion compared `times[1]` with `times[0]` -- the two
    // ENTRIES OF AN ARRAY, in the order they were pushed. That is not
    // the same thing as "the first request" and "the second request",
    // because the throttle's queue is module-level and SHARED across
    // the whole file: a call that was started second can be granted
    // its turn FIRST, if an earlier call is still holding the queue.
    //
    // The result was a NEGATIVE gap -- the second request measured as
    // having happened more than a second BEFORE the first -- which is
    // not a timing flake but an INVERSION, and it failed roughly one
    // run in twelve.
    //
    // Sorting the times and taking the differences measures what the
    // rule actually says: no two requests to Nominatim are less than a
    // second apart. It is true whichever order they were granted in.
    const sorted = [...times].sort((a, b) => a - b);
    expect(sorted.length).toBe(2);
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i]! - sorted[i - 1]!).toBeGreaterThanOrEqual(1000);
    }
  });
});

describe("cache and limiter", () => {
  it("expires entries and keeps a cached null", () => {
    let t = 0;
    const cache = new TtlCache<string | null>(10, 100, () => t);
    cache.set("a", null);
    expect(cache.has("a")).toBe(true);
    t = 101;
    expect(cache.has("a")).toBe(false);
  });

  it("evicts the least recently used entry", () => {
    const cache = new TtlCache<number>(2, 1000);
    cache.set("a", 1);
    cache.set("b", 2);
    cache.get("a");
    cache.set("c", 3);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe(1);
  });

  it("refuses past the limit and opens again after the window", () => {
    let t = 0;
    const limiter = new WindowLimiter(2, 1000, () => t);
    expect(limiter.take("ip").ok).toBe(true);
    expect(limiter.take("ip").ok).toBe(true);
    const third = limiter.take("ip");
    expect(third.ok).toBe(false);
    expect(limiter.take("other").ok).toBe(true);
    t = 1000;
    expect(limiter.take("ip").ok).toBe(true);
  });
});

describe("CURATED_CUISINES (the reviewed research)", () => {
  const entries = Object.entries(CURATED_CUISINES);

  it("uses plain OSM cuisine values, never both exact and cuisine", () => {
    // A floor against the table being emptied by accident, not a count.
    expect(entries.length).toBeGreaterThanOrEqual(70);
    for (const [slug, { exact = [], cuisine = [] }] of entries) {
      for (const tag of [...exact, ...cuisine]) {
        expect(tag, slug).toMatch(/^[a-z][a-z0-9_]*$/);
      }
      expect(
        exact.filter((t) => cuisine.includes(t)),
        slug,
      ).toEqual([]);
    }
  });

  it("never links a menu category: those match places that do not serve the dish", () => {
    // From the 2026-12-15 review: "breakfast" would send menemen to every
    // breakfast café, "bubble_tea" halo-halo to every bubble-tea shop,
    // and OSM's "curry" is mostly Japanese curry houses.
    const tooBroad = new Set([
      "bakery",
      "breakfast",
      "bubble_tea",
      "cake",
      "chicken",
      "curry",
      "dessert",
      "fast_food",
      "fish",
      "grill",
      "ice_cream",
      "noodle",
      "pasta",
      "pastry",
      "rice",
      "salad",
      "seafood",
      "snack",
      "soup",
      "steak_house",
      "vegetarian",
      "south_american",
      "african",
    ]);
    for (const [slug, { cuisine = [] }] of entries) {
      expect(
        cuisine.filter((t) => tooBroad.has(t)),
        slug,
      ).toEqual([]);
    }
  });

  it("links a dish to the narrow kitchen that really serves it", () => {
    expect(cuisinesForDish("masala-dosa", ["Masala dosa"])).toEqual({
      exact: [],
      cuisine: ["south_indian"],
    });
    expect(
      cuisinesForDish("butter-chicken", ["Butter chicken"]).cuisine,
    ).toEqual(["north_indian", "punjabi", "mughlai", "indian"]);
    expect(cuisinesForDish("congee", ["Congee"])).toEqual({
      exact: ["congee"],
      cuisine: ["cantonese"],
    });
    expect(cuisinesForDish("peking-duck", ["Peking duck"])).toEqual({
      exact: ["peking_duck"],
      cuisine: ["beijing"],
    });
  });
});
