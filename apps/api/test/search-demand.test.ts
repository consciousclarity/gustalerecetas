/**
 * The search log: which dishes readers look for.
 *
 * What these tests protect, in order of importance:
 *
 *   1. Nothing about a reader is ever stored.
 *   2. "lasagna" counts as MISSING although the search shows Laksa.
 *   3. One person cannot push a word up the list.
 *   4. The reader is never told "saved" when nothing was saved.
 */

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { auth } from "../src/auth.js";
import {
  firstToday,
  foldForMatch,
  nameFits,
  normalizeLocale,
  normalizeTerm,
  purgeSearchDemand,
  resetSearchDemandState,
  searchOutcome,
} from "../src/lib/search-demand.js";
import { resetSearchDemand } from "../src/routes/search.js";
import { buildServer } from "../src/server.js";

const READER = "Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0";
/** Words no fixture dish carries. All rows with this prefix are ours. */
const P = "zqx";

describe("normalizeTerm", () => {
  it("folds case and spaces, and trims punctuation", () => {
    expect(normalizeTerm("  Pad   KRA pao!! ")).toBe("pad kra pao");
    expect(normalizeTerm("“Lasagna”")).toBe("lasagna");
  });

  it("keeps accents and other scripts", () => {
    expect(normalizeTerm("Phở bò")).toBe("phở bò");
    expect(normalizeTerm("ラーメン")).toBe("ラーメン");
    expect(normalizeTerm("寿司")).toBe("寿司");
    expect(normalizeTerm("ต้มยำ")).toBe("ต้มยำ");
    expect(normalizeTerm("बिरयानी")).toBe("बिरयानी");
  });

  it.each([
    ["an email address", "anna@example.com"],
    ["an email address in a sentence", "write to anna@example.com now"],
    ["a web address", "https://example.com/x"],
    ["a web address without a scheme", "example.com"],
    ["a phone number", "+41 79 555 01 23"],
    ["markup", "<script>alert"],
    ["digits only", "2024"],
    ["two Latin letters", "la"],
    ["a sentence", "what can i cook with rice and eggs tonight"],
    ["a very long word", "a".repeat(61)],
    ["nothing", "   "],
  ])("does not count %s", (_what, raw) => {
    expect(normalizeTerm(raw)).toBeNull();
  });
});

describe("nameFits", () => {
  it.each([
    ["ramen", "Ramen"],
    ["pho", "Phở"],
    ["gado gado", "Gado-gado"],
    ["masala", "Chicken tikka masala"],
    ["rameen", "Ramen"],
    ["寿司", "江戸前寿司"],
  ])("%s fits %s", (q, name) => {
    expect(nameFits(q, name)).toBe(true);
  });

  it.each([
    ["lasagna", "Laksa"],
    ["pad kra pao", "Pad thai"],
    ["pad kra pao", "Kung pao chicken"],
    ["nasi uduk", "Nasi padang"],
    // "ham" is inside the word, not at the start of one.
    ["men", "Ramen"],
  ])("%s does not fit %s", (q, name) => {
    expect(nameFits(q, name)).toBe(false);
  });

  it("folds accents without touching other scripts", () => {
    expect(foldForMatch("Crème brûlée")).toBe("creme brulee");
    expect(foldForMatch("ラーメン")).not.toBe("");
  });
});

describe("searchOutcome", () => {
  const dish = (name: string, matchedOn = "name", score = 0.3) => ({
    type: "dish",
    results: [{ name, matchedOn, score }],
  });

  it("is weak when the results only look similar", () => {
    expect(searchOutcome("lasagna", [dish("Laksa")])).toBe("weak");
  });

  it("is none when there is nothing", () => {
    expect(searchOutcome("okonomiyaki", [{ type: "dish", results: [] }])).toBe(
      "none",
    );
  });

  it("is good for a place that starts with the query", () => {
    expect(searchOutcome("japan", [dish("Sushi", "place", 0.9)])).toBe("good");
    expect(searchOutcome("japan", [dish("Sushi", "place", 0.4)])).toBe("weak");
  });

  it("is good for an ingredient of that name", () => {
    expect(
      searchOutcome("eggplant", [
        { type: "ingredient", results: [{ name: "Eggplant", score: 1 }] },
      ]),
    ).toBe("good");
  });
});

describe("normalizeLocale", () => {
  it("is two letters, English when unknown", () => {
    expect(normalizeLocale("de-CH")).toBe("de");
    expect(normalizeLocale(undefined)).toBe("en");
    expect(normalizeLocale("12")).toBe("en");
  });
});

describe("firstToday", () => {
  it("counts a word again on the next day, not only 24 hours later", () => {
    resetSearchDemandState();
    const evening = Date.UTC(2026, 11, 28, 23, 50);
    const morning = Date.UTC(2026, 11, 29, 6, 0);
    expect(firstToday("203.0.113.9", "search", "pho", evening)).toBe(true);
    expect(firstToday("203.0.113.9", "search", "pho", evening)).toBe(false);
    expect(firstToday("203.0.113.9", "search", "pho", morning)).toBe(true);
  });
});

describe("the routes", () => {
  let app: FastifyInstance;

  const wipe = () =>
    db.execute(
      sql`DELETE FROM public.search_demand WHERE term LIKE ${`${P}%`}`,
    );

  beforeAll(async () => {
    app = await buildServer();
  });
  beforeEach(async () => {
    resetSearchDemand();
    await wipe();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await wipe();
  });

  const post = (
    payload: Record<string, unknown>,
    ip = "203.0.113.7",
    agent = READER,
  ) =>
    app.inject({
      method: "POST",
      url: "/api/search/demand",
      headers: { "x-forwarded-for": ip, "user-agent": agent },
      payload,
    });

  const rows = async (term: string) =>
    (await db.execute(
      sql`SELECT * FROM public.search_demand WHERE term = ${term}`,
    )) as unknown as Record<string, unknown>[];

  it("stores the word, the day, the language and the counts — nothing else", async () => {
    const res = await post({ q: `${P} Stew`, kind: "search", locale: "de" });
    expect(res.json()).toEqual({ counted: true });
    const [row, ...more] = await rows(`${P} stew`);
    expect(more).toHaveLength(0);
    expect(Object.keys(row!).sort()).toEqual([
      "day",
      "locale",
      "outcome",
      "requests",
      "searches",
      "term",
    ]);
    expect(row).toMatchObject({ locale: "de", searches: 1, requests: 0 });
    expect(row!.outcome).not.toBe("good");
    expect(JSON.stringify(row)).not.toContain("203.0.113.7");
  });

  it("counts one person once a day, and two people twice", async () => {
    for (let i = 0; i < 5; i += 1) {
      const again = await post({ q: `${P} soup`, kind: "search" });
      expect(again.json()).toEqual({ counted: true });
    }
    await post({ q: `${P} soup`, kind: "search" }, "203.0.113.8");
    expect((await rows(`${P} soup`))[0]).toMatchObject({ searches: 2 });
  });

  it("counts a request apart from a search", async () => {
    await post({ q: `${P} pie`, kind: "search" });
    await post({ q: `${P} pie`, kind: "request" });
    expect((await rows(`${P} pie`))[0]).toMatchObject({
      searches: 1,
      requests: 1,
    });
  });

  it("does not count an address, a bot, or a missing browser", async () => {
    const mail = await post({ q: `${P}@example.com`, kind: "request" });
    expect(mail.json()).toEqual({ counted: false });
    const bot = await post(
      { q: `${P} bot`, kind: "search" },
      "203.0.113.9",
      "Mozilla/5.0 (compatible; Googlebot/2.1)",
    );
    expect(bot.json()).toEqual({ counted: false });
    expect(await rows(`${P} bot`)).toHaveLength(0);
  });

  it("stops one address that sends many words", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 42; i += 1) {
      const letter = String.fromCharCode(97 + (i % 26));
      const res = await post({
        q: `${P} ${letter}${i >= 26 ? "b" : "a"}x`,
        kind: "search",
      });
      codes.push(res.statusCode);
    }
    expect(codes.slice(0, 40).every((c) => c === 200)).toBe(true);
    expect(codes.slice(40)).toEqual([429, 429]);
  });

  it("refuses an unknown kind", async () => {
    const res = await post({ q: `${P} tart`, kind: "vote" });
    expect(res.statusCode).toBe(400);
  });

  it("tells the reader when the wish was NOT saved, and lets them retry", async () => {
    const real = db.execute.bind(db);
    const spy = vi
      .spyOn(db, "execute")
      .mockImplementation(((q: never) =>
        JSON.stringify(q, (_k, v) => (typeof v === "bigint" ? 0 : v)).includes(
          "INSERT INTO public.search_demand",
        )
          ? Promise.reject(
              Object.assign(new Error("no table"), { code: "42P01" }),
            )
          : real(q)) as never);
    const failed = await post({ q: `${P} bun`, kind: "request" });
    expect(failed.statusCode).toBe(503);
    spy.mockRestore();
    const retried = await post({ q: `${P} bun`, kind: "request" });
    expect(retried.json()).toEqual({ counted: true });
    expect((await rows(`${P} bun`))[0]).toMatchObject({ requests: 1 });
  });

  it("says in the search answer whether a result fits", async () => {
    const miss = await app.inject({ url: `/api/search?q=${P}qqq` });
    expect(miss.json().outcome).toBe("none");
    const narrowed = await app.inject({
      url: `/api/search?q=${P}qqq&type=dish`,
    });
    expect(narrowed.json()).not.toHaveProperty("outcome");
    const list = await app.inject({ url: "/api/dishes?limit=1" });
    const name = (list.json().items ?? list.json().dishes)[0].canonicalName;
    const hit = await app.inject({
      url: `/api/search?q=${encodeURIComponent(name)}`,
    });
    expect(hit.json().outcome).toBe("good");
  });

  it("finds a dish by another of its names, and does not call it missing", async () => {
    const [dish] = (await db.execute(
      sql`SELECT id, slug FROM dishes WHERE status = 'published' ORDER BY slug LIMIT 1`,
    )) as unknown as { id: string; slug: string }[];
    const other = `${P} grandmother name`;
    const get = async () =>
      (
        await app.inject({
          url: `/api/search?q=${encodeURIComponent(other.toUpperCase())}`,
        })
      ).json();
    expect((await get()).outcome).not.toBe("good");
    await db.execute(
      sql`INSERT INTO dish_names (dish_id, name, language) VALUES (${dish!.id}, ${other}, 'English')`,
    );
    try {
      const found = await get();
      expect(found.outcome).toBe("good");
      const first = found.groups.find(
        (g: { type: string }) => g.type === "dish",
      ).results[0];
      expect(first).toMatchObject({
        slug: dish!.slug,
        matchedOn: "other-name",
      });
    } finally {
      await db.execute(sql`DELETE FROM dish_names WHERE name = ${other}`);
    }
  });

  it("forgets rare words after 30 days and everything after 400", async () => {
    await db.execute(sql`
      INSERT INTO public.search_demand (term, day, searches, outcome) VALUES
        (${`${P} rare`}, CURRENT_DATE - 31, 1, 'none'),
        (${`${P} fresh`}, CURRENT_DATE - 5, 1, 'none'),
        (${`${P} wanted`}, CURRENT_DATE - 31, 2, 'none'),
        (${`${P} ancient`}, CURRENT_DATE - 401, 90, 'none')`);
    resetSearchDemandState();
    expect(await purgeSearchDemand()).toBe(true);
    expect(await purgeSearchDemand()).toBe(false);
    expect(await rows(`${P} rare`)).toHaveLength(0);
    expect(await rows(`${P} ancient`)).toHaveLength(0);
    expect(await rows(`${P} fresh`)).toHaveLength(1);
    expect(await rows(`${P} wanted`)).toHaveLength(1);
  });

  describe("the public list of wanted dishes", () => {
    const get = async (qs = "") =>
      await app.inject({ url: `/api/search/wanted?limit=200${qs}` });
    const ours = (body: { dishes: { slug: string }[] }) =>
      body.dishes.filter((d) => d.slug.startsWith(P));

    beforeEach(async () => {
      await db.execute(sql`
        INSERT INTO dishes (slug, canonical_name, status) VALUES
          (${`${P}-page`}, ${`${P} Page`}, 'published'),
          (${`${P}-draft`}, ${`${P} Draft`}, 'draft'),
          (${`${P}-gone`}, ${`${P} Gone`}, 'archived')`);
      await db.execute(sql`
        INSERT INTO dish_names (dish_id, name, language)
        SELECT id, ${`${P} Other`}, 'English' FROM dishes
         WHERE slug = ${`${P}-draft`}`);
    });
    afterEach(async () => {
      await db.execute(sql`DELETE FROM dishes WHERE slug LIKE ${`${P}-%`}`);
    });

    it("names our dishes and never what a reader typed", async () => {
      const before = (await get()).json().wordsWithoutDish;
      await db.execute(sql`
        INSERT INTO public.search_demand
          (term, locale, day, searches, requests, outcome) VALUES
          (${`${P} page`}, 'en', CURRENT_DATE, 3, 0, 'good'),
          (${`${P} draft`}, 'en', CURRENT_DATE, 1, 0, 'none'),
          (${`${P} other`}, 'de', CURRENT_DATE - 1, 0, 1, 'none'),
          (${`${P} gone`}, 'en', CURRENT_DATE, 9, 0, 'none'),
          (${`${P} jane doe`}, 'en', CURRENT_DATE, 9, 0, 'none')`);
      resetSearchDemand(); // the first answer is kept for ten minutes
      const res = await get();
      expect(res.statusCode).toBe(200);
      // Two names of one dish are one wish: 1 search and 1 request.
      expect(ours(res.json())).toMatchObject([
        {
          slug: `${P}-draft`,
          name: `${P} Draft`,
          status: "draft",
          hasRecipe: false,
          searches: 1,
          requests: 1,
          days: 2,
          points: 4,
        },
        { slug: `${P}-page`, status: "published", points: 3 },
      ]);
      expect(res.body).not.toContain("jane");
      expect(res.body).not.toContain("gone");
      expect(res.json().wordsWithoutDish).toBe(before + 2);
    });

    it("finds a name however its edges and accents are written", async () => {
      await db.execute(sql`
        INSERT INTO dish_names (dish_id, name, language)
        SELECT id, n, 'French' FROM dishes,
               unnest(ARRAY[${`${P} Dolma (plat)`}, ${`${P} Phở`}]) n
         WHERE slug = ${`${P}-page`}`);
      await post({ q: `${P} Dolma (plat)`, kind: "request" });
      await post({ q: `${P} pho`, kind: "request" });
      expect(ours((await get()).json())).toMatchObject([
        { slug: `${P}-page`, requests: 2, points: 6 },
      ]);
    });

    it("keeps the draft of a reader out until an editor has it", async () => {
      await db.execute(sql`
        UPDATE dishes SET created_by = 'someone' WHERE slug = ${`${P}-draft`}`);
      await db.execute(sql`
        INSERT INTO public.search_demand (term, day, requests, outcome)
        VALUES (${`${P} draft`}, CURRENT_DATE, 9, 'none')`);
      const res = await get();
      expect(ours(res.json())).toEqual([]);
      expect(res.body).not.toContain(`${P} Draft`);
    });

    it("leaves out a single search and an old one", async () => {
      await db.execute(sql`
        INSERT INTO public.search_demand
          (term, locale, day, searches, outcome) VALUES
          (${`${P} page`}, 'en', CURRENT_DATE, 1, 'good'),
          (${`${P} draft`}, 'en', CURRENT_DATE - 100, 50, 'none')`);
      expect(ours((await get()).json())).toEqual([]);
      expect(ours((await get("&days=365")).json())).toHaveLength(1);
    });

    it("refuses a period it does not know", async () => {
      expect((await get("&days=91")).statusCode).toBe(400);
    });
  });

  describe("the admin list", () => {
    const signIn = (role: string) =>
      vi.spyOn(auth.api, "getSession").mockResolvedValue({
        user: {
          id: "search-demand-test",
          email: "demand@example.test",
          name: "Demand",
          role,
        },
        session: { id: "s", userId: "search-demand-test" },
      } as never);

    it("is closed to everyone but an admin", async () => {
      const anonymous = await app.inject({ url: "/api/admin/search-demand" });
      expect(anonymous.statusCode).toBe(401);
      signIn("contributor");
      const contributor = await app.inject({
        url: "/api/admin/search-demand",
      });
      expect(contributor.statusCode).toBe(403);
    });

    it("puts the most wanted first, and a request weighs three searches", async () => {
      await db.execute(sql`
        INSERT INTO public.search_demand
          (term, locale, day, searches, requests, outcome) VALUES
          (${`${P} a`}, 'en', CURRENT_DATE, 4, 0, 'none'),
          (${`${P} b`}, 'en', CURRENT_DATE, 1, 1, 'weak'),
          (${`${P} b`}, 'de', CURRENT_DATE - 1, 1, 0, 'weak'),
          (${`${P} have`}, 'en', CURRENT_DATE, 50, 0, 'good'),
          (${`${P} old`}, 'en', CURRENT_DATE - 100, 50, 0, 'none')`);
      signIn("admin");
      const get = async (qs: string) =>
        (await app.inject({ url: `/api/admin/search-demand?limit=500&${qs}` }))
          .json()
          .rows.filter((r: { term: string }) => r.term.startsWith(P));
      const missing = await get("days=90");
      expect(missing.map((r: { term: string }) => r.term)).toEqual([
        `${P} b`,
        `${P} a`,
      ]);
      expect(missing[0]).toMatchObject({
        searches: 2,
        requests: 1,
        days: 2,
        locales: ["de", "en"],
        dishSlug: null,
      });
      const all = await get("days=90&missing=0");
      expect(all[0].term).toBe(`${P} have`);
    });
  });
});
