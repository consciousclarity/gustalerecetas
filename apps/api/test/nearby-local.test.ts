/**
 * The local copy of OSM's eating places (lib/nearby/localData.ts) and
 * the route's use of it. The fixture is written here in the same layout
 * scripts/nearby/build_eateries.py writes (and that script's own tests
 * check the Python side of the format).
 */

import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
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

type Row = [
  string,
  number,
  number,
  number,
  string,
  string,
  string[],
  string[],
  string | null,
];

const TILE = 0.25;
const tileKey = (lat: number, lng: number) =>
  `${Math.floor(lat / TILE)}:${Math.floor(lng / TILE)}`;

/** Write a release directory in the builder's layout. */
function writeRelease(
  dir: string,
  rows: Row[],
  built = "2026-12-01T00:00:00Z",
): void {
  mkdirSync(dir, { recursive: true });
  const byTile = new Map<string, Row[]>();
  for (const row of rows) {
    const key = tileKey(row[2], row[3]);
    byTile.set(key, [...(byTile.get(key) ?? []), row]);
  }
  const blobs: Buffer[] = [];
  const tiles: Record<string, [number, number, number]> = {};
  let offset = 0;
  for (const [key, tileRows] of [...byTile].sort()) {
    const blob = gzipSync(Buffer.from(JSON.stringify(tileRows)));
    tiles[key] = [offset, blob.length, tileRows.length];
    blobs.push(blob);
    offset += blob.length;
  }
  writeFileSync(path.join(dir, "eateries.bin"), Buffer.concat(blobs));
  writeFileSync(
    path.join(dir, "index.json"),
    JSON.stringify({
      format: 1,
      tileDeg: TILE,
      count: rows.length,
      built,
      attribution: "© OpenStreetMap contributors, ODbL 1.0",
      tiles,
    }),
  );
}

const CHONGQING: Row[] = [
  [
    "n",
    1,
    29.561,
    106.551,
    "restaurant",
    "老码头重庆火锅",
    ["Lao Ma Tou Chongqing Hot Pot"],
    ["hot_pot"],
    "解放碑 8",
  ],
  [
    "n",
    2,
    29.565,
    106.556,
    "restaurant",
    "海底捞",
    [],
    ["hot_pot", "chinese"],
    null,
  ],
  [
    "w",
    3,
    29.57,
    106.56,
    "restaurant",
    "Sichuan Kitchen",
    ["四川厨房"],
    ["sichuan"],
    null,
  ],
  ["n", 4, 29.562, 106.552, "cafe", "Starbucks", [], ["coffee_shop"], null],
  // In the next tile north: still within 5 km.
  ["n", 5, 29.752, 106.55, "restaurant", "Far Hot Pot", [], [], null],
  // Far away: Paris.
  [
    "n",
    6,
    48.86,
    2.35,
    "restaurant",
    "Chongqing Hot Pot Paris",
    [],
    ["hot_pot"],
    null,
  ],
];

const root = mkdtempSync(path.join(tmpdir(), "nearby-"));

vi.mock("../src/env.js", () => ({
  env: {
    NEARBY_OVERPASS_URLS: ["https://overpass.test/api/interpreter"],
    NEARBY_NOMINATIM_URL: "https://nominatim.test/search",
    NEARBY_USER_AGENT: "Gustale/test",
    NEARBY_DATA_DIR: "",
  },
}));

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
  const rows = (table: object) =>
    table === dishes
      ? [{ id: "d1", canonicalName: "Chongqing hot pot" }]
      : [{ name: "重庆火锅", script: "Hans", isPrimary: false }];
  const chain = (table: object) => {
    const q = {
      where: () => q,
      limit: () => Promise.resolve(rows(table)),
      // biome-ignore lint/suspicious/noThenProperty: mimics Drizzle's awaitable builder
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) =>
        Promise.resolve(rows(table)).then(ok, bad),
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
  eq: (...xs: unknown[]) => xs,
}));

const { env } = await import("../src/env.js");
const { LocalPlaces, wrapColumn } = await import(
  "../src/lib/nearby/localData.js"
);
const { registerDishNearbyRoute, resetNearbyState } = await import(
  "../src/routes/dishes-nearby.js"
);

let app: FastifyInstance;
let fetchCalls = 0;

beforeAll(async () => {
  writeRelease(path.join(root, "releases", "r1"), CHONGQING);
  symlinkSync(path.join("releases", "r1"), path.join(root, "current"));
  app = Fastify();
  registerDishNearbyRoute(app);
  await app.ready();
});

afterAll(async () => {
  await app.close();
  rmSync(root, { recursive: true, force: true });
  vi.unstubAllGlobals();
});

beforeEach(() => {
  fetchCalls = 0;
  vi.stubGlobal("fetch", (async () => {
    fetchCalls += 1;
    return new Response(JSON.stringify({ elements: [] }));
  }) as typeof fetch);
  (env as { NEARBY_DATA_DIR: string }).NEARBY_DATA_DIR = path.join(
    root,
    "current",
  );
  resetNearbyState();
});

describe("LocalPlaces", () => {
  it("reads only the tiles around the circle", async () => {
    const places = new LocalPlaces(path.join(root, "current"));
    const found = await places.candidatesNear(
      { lat: 29.56, lng: 106.55 },
      25_000,
    );
    const ids = (found ?? []).map((c) => c.id).sort();
    expect(ids).toEqual([1, 2, 3, 4, 5]);
    expect(places.status()).toMatchObject({
      available: true,
      count: 6,
      release: "r1",
    });
  });

  it("says there is no data when the directory is missing", async () => {
    const places = new LocalPlaces(path.join(root, "nope"));
    expect(await places.candidatesNear({ lat: 0, lng: 0 }, 1000)).toBeNull();
    expect(places.status().available).toBe(false);
  });

  it("picks up a new release when the symlink is flipped", async () => {
    let t = 0;
    const dir = mkdtempSync(path.join(tmpdir(), "nearby-swap-"));
    writeRelease(path.join(dir, "releases", "a"), [CHONGQING[0] as Row]);
    writeRelease(
      path.join(dir, "releases", "b"),
      CHONGQING.slice(0, 2),
      "2027-01-01T00:00:00Z",
    );
    symlinkSync(path.join("releases", "a"), path.join(dir, "current"));
    const places = new LocalPlaces(path.join(dir, "current"), () => t);
    expect(
      (await places.candidatesNear({ lat: 29.56, lng: 106.55 }, 2000))?.length,
    ).toBe(1);

    rmSync(path.join(dir, "current"));
    symlinkSync(path.join("releases", "b"), path.join(dir, "current"));
    // Not re-checked within the minute...
    expect(
      (await places.candidatesNear({ lat: 29.56, lng: 106.55 }, 2000))?.length,
    ).toBe(1);
    // ...and picked up after it.
    t = 61_000;
    expect(
      (await places.candidatesNear({ lat: 29.56, lng: 106.55 }, 2000))?.length,
    ).toBe(2);
    expect(places.status()).toMatchObject({
      release: "b",
      built: "2027-01-01T00:00:00Z",
    });
    rmSync(dir, { recursive: true, force: true });
  });

  it("wraps tile columns across the antimeridian", () => {
    // 180° east is stored as -180°.
    expect(wrapColumn(720, 0.25)).toBe(-720);
    expect(wrapColumn(-721, 0.25)).toBe(719);
    expect(wrapColumn(10, 0.25)).toBe(10);
  });
});

describe("the route with a local copy", () => {
  it("answers from the local copy, without asking Overpass", async () => {
    const res = await app.inject({
      url: "/api/dishes/chongqing-hot-pot/nearby?lat=29.56&lng=106.55",
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.source).toBe("local");
    expect(fetchCalls).toBe(0);
    const byName = Object.fromEntries(
      body.venues.map(
        (v: { name: string; tier: string; matchedOn: unknown }) => [v.name, v],
      ),
    );
    // A name match in its own script.
    expect(byName["老码头重庆火锅"]).toMatchObject({
      tier: "exact_match",
      matchedOn: { kind: "name" },
    });
    // Family and regional cuisine tags.
    expect(byName["海底捞"]).toMatchObject({
      tier: "cuisine_match",
      matchedOn: { value: "hot_pot" },
    });
    expect(byName["Sichuan Kitchen"]).toMatchObject({
      tier: "cuisine_match",
      matchedOn: { value: "sichuan" },
    });
    // A café with no matching name or tag is not shown.
    expect(byName.Starbucks).toBeUndefined();
    // Paris is not near Chongqing.
    expect(byName["Chongqing Hot Pot Paris"]).toBeUndefined();
  });

  it("finds a name in a place's other names, and shows its own name", async () => {
    const res = await app.inject({
      url: `/api/dishes/chongqing-hot-pot/nearby?lat=29.56&lng=106.55&terms=${encodeURIComponent("Chongqing hot pot")}`,
    });
    const venue = res
      .json()
      .venues.find((v: { name: string }) => v.name === "老码头重庆火锅");
    expect(venue).toMatchObject({
      tier: "exact_match",
      matchedOn: { kind: "name", value: "Chongqing Hot Pot" },
    });
  });

  it("falls back to Overpass when there is no local copy", async () => {
    (env as { NEARBY_DATA_DIR: string }).NEARBY_DATA_DIR = path.join(
      root,
      "missing",
    );
    resetNearbyState();
    const res = await app.inject({
      url: "/api/dishes/chongqing-hot-pot/nearby?lat=29.56&lng=106.55",
    });
    expect(res.json().source).toBe("overpass");
    expect(fetchCalls).toBeGreaterThan(0);
  });
});
