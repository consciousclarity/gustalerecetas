/**
 * SEARCH DEMAND — which dishes readers look for, counted.
 *
 * The count decides which missing dish is researched next. It answers
 * "how often was this word searched on this day", and nothing else.
 *
 * PRIVACY
 * -------
 * Nothing about the reader is stored: no account, no address, no
 * session, no time of day. The table has no column for any of it (see
 * db/migrations/0083_search_demand.sql). A reader's address is used in
 * memory only, to keep one person from counting a word many times, and
 * it is gone when the process restarts.
 *
 * WHAT COUNTS AS "WE HAVE IT"
 * ---------------------------
 * The search is generous on purpose: "lasagna" returns Laksa, because
 * the words look a little alike. For a reader that is a harmless extra
 * row. For the count it would hide the gap completely. So the count
 * does not ask "were there results?" but "does one of them FIT?" --
 * see `searchOutcome`.
 */

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import { TtlCache } from "./nearby/cache.js";

export type SearchOutcome = "good" | "weak" | "none";

export const MAX_TERM_LENGTH = 60;
const MAX_WORDS = 6;
/** A phone number, a card, a postcode with a house number. */
const MAX_DIGITS = 4;

/**
 * The form a search word is counted in, or `null` when it is not
 * counted at all.
 */
export function normalizeTerm(raw: string): string | null {
  const term = raw
    .normalize("NFC")
    .toLowerCase()
    .replace(/\p{Cc}|\p{Cf}/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}]+$/gu, "")
    .trim();
  const length = [...term].length;
  // Two letters say something in Chinese or Japanese and nothing in Latin.
  const minimum =
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(
      term,
    )
      ? 2
      : 3;
  if (length < minimum || term.length > MAX_TERM_LENGTH) return null;
  if (!/\p{L}/u.test(term)) return null;
  // The raw text is checked, so trimming cannot disguise an address.
  if (raw.includes("@") || /https?:|www\.|\/\/|[<>{}\\]/i.test(raw))
    return null;
  if (/\p{L}\.\p{L}{2,}(?:$|[\s/])/u.test(term)) return null;
  if ((term.match(/\p{N}/gu) ?? []).length > MAX_DIGITS) return null;
  if (term.split(" ").length > MAX_WORDS) return null;
  return term;
}

/** Lower case, without accents or punctuation: "Phở bò" -> "pho bo". */
export function foldForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/ł/g, "l")
    .replace(/ø/g, "o")
    .replace(/ß/g, "ss")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function trigrams(value: string): Set<string> {
  const out = new Set<string>();
  for (const word of value.split(" ")) {
    const padded = `  ${word} `;
    for (let i = 0; i + 3 <= padded.length; i += 1) {
      out.add(padded.slice(i, i + 3));
    }
  }
  return out;
}

function similarity(a: string, b: string): number {
  const x = trigrams(a);
  const y = trigrams(b);
  let shared = 0;
  for (const t of x) if (y.has(t)) shared += 1;
  const total = x.size + y.size - shared;
  return total === 0 ? 0 : shared / total;
}

/** A spelling mistake passes ("rameen"), another dish does not. */
const TYPO_FLOOR = 0.5;

/** Does this NAME fit what the reader typed? */
export function nameFits(query: string, name: string): boolean {
  const q = foldForMatch(query);
  const n = foldForMatch(name);
  if (!q || !n) return false;
  if (` ${n}`.includes(` ${q}`)) return true;
  // Scripts written without spaces: any position is a word start.
  if (/[^\p{Script=Latin}\p{N} ]/u.test(q) && n.includes(q)) return true;
  if (q.replaceAll(" ", "") === n.replaceAll(" ", "")) return true;
  return similarity(q, n) >= TYPO_FLOOR;
}

export interface OutcomeGroup {
  type: string;
  results: readonly { name: string; score: number; matchedOn?: string }[];
}

/**
 * The score a place, family, cuisine or flavour match reaches when the
 * field STARTS with the query (0.9, 0.8, 0.8 and 0.75 in
 * routes/search.ts). Below it the field only looks similar.
 */
const FIELD_MATCH_FLOOR = 0.75;
const FIELD_MATCHES = new Set(["place", "family", "cuisine", "flavor"]);

/** What the search page could offer for a query. */
export function searchOutcome(
  query: string,
  groups: readonly OutcomeGroup[],
): SearchOutcome {
  let any = false;
  for (const group of groups) {
    for (const hit of group.results) {
      any = true;
      if (nameFits(query, hit.name)) return "good";
      if (hit.matchedOn === "other-name") return "good";
      if (
        group.type === "dish" &&
        hit.matchedOn !== undefined &&
        FIELD_MATCHES.has(hit.matchedOn) &&
        hit.score >= FIELD_MATCH_FLOOR
      ) {
        return "good";
      }
    }
  }
  return any ? "weak" : "none";
}

/** The page language as two letters; anything else counts as English. */
export function normalizeLocale(raw: string | undefined): string {
  const two = (raw ?? "").toLowerCase().slice(0, 2);
  return /^[a-z]{2}$/.test(two) ? two : "en";
}

// ─── One person, one word, one day ──────────────────────────────────────

const DAY_MS = 24 * 3600 * 1000;
let seen = new TtlCache<true>(20_000, DAY_MS);

/** For tests: forget who counted what. */
export function resetSearchDemandState(): void {
  seen = new TtlCache<true>(20_000, DAY_MS);
  lastPurge = 0;
}

export type DemandKind = "search" | "request";

/** The day a count belongs to. The mark and the row must use the same. */
function dayOf(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** True the first time an address counts this word in a day. */
export function firstToday(
  address: string,
  kind: DemandKind,
  term: string,
  now: number = Date.now(),
): boolean {
  const key = `${dayOf(now)}|${kind}|${address}|${term}`;
  if (seen.has(key)) return false;
  seen.set(key, true);
  return true;
}

/** Take a mark back when the count could not be saved. */
export function forgetToday(
  address: string,
  kind: DemandKind,
  term: string,
  now: number = Date.now(),
): void {
  seen.set(`${dayOf(now)}|${kind}|${address}|${term}`, true, -1);
}

// ─── The table ──────────────────────────────────────────────────────────

/**
 * The most different words one day may hold. A script that sends
 * thousands of made-up words fills this and stops; words already in the
 * day keep counting.
 */
export const MAX_NEW_TERMS_PER_DAY = 3000;

/**
 * Count one search or one request. Returns false when the day is full.
 * Throws when the table is not there yet, or the database is not
 * reachable; the route decides what the reader is told.
 */
export async function recordDemand(entry: {
  term: string;
  locale: string;
  kind: DemandKind;
  outcome: SearchOutcome;
}): Promise<boolean> {
  const day = dayOf(Date.now());
  const searches = entry.kind === "search" ? 1 : 0;
  const requests = entry.kind === "request" ? 1 : 0;
  const rows = (await db.execute(sql`
    INSERT INTO public.search_demand AS d
      (term, locale, day, searches, requests, outcome)
    SELECT ${entry.term}, ${entry.locale}, ${day}::date,
           ${searches}::int, ${requests}::int, ${entry.outcome}
     WHERE (SELECT count(*) FROM public.search_demand
             WHERE day = ${day}::date) < ${MAX_NEW_TERMS_PER_DAY}
        OR EXISTS (SELECT 1 FROM public.search_demand
             WHERE term = ${entry.term} AND locale = ${entry.locale}
               AND day = ${day}::date)
    ON CONFLICT (term, locale, day) DO UPDATE
      SET searches = d.searches + EXCLUDED.searches,
          requests = d.requests + EXCLUDED.requests,
          outcome = EXCLUDED.outcome
    RETURNING d.term
  `)) as unknown as { term: string }[];
  return rows.length > 0;
}

let lastPurge = 0;

/**
 * Delete what is no longer needed, at most once a day.
 *
 * A word nobody repeated is not demand, and it is the word most likely
 * to be somebody's name typed into the wrong box. It goes after 30
 * days. Everything goes after 400.
 */
export async function purgeSearchDemand(
  now: number = Date.now(),
): Promise<boolean> {
  if (now - lastPurge < DAY_MS) return false;
  lastPurge = now;
  await db.execute(sql`
    DELETE FROM public.search_demand d
     WHERE d.day < CURRENT_DATE - 400
        OR (d.day < CURRENT_DATE - 30
            AND (SELECT sum(x.searches + x.requests)
                   FROM public.search_demand x
                  WHERE x.term = d.term) < 2)
  `);
  return true;
}

export interface DemandRow {
  term: string;
  searches: number;
  requests: number;
  days: number;
  lastDay: string;
  locales: string[];
  outcome: SearchOutcome;
  /** A dish that carries this word as one of its names, if there is one. */
  dishSlug: string | null;
  dishStatus: string | null;
}

/** A request is a decision, a search is a look: it weighs three times. */
export const REQUEST_WEIGHT = 3;

/** The words of the last `days` days, the most wanted first. */
export async function listDemand(options: {
  days: number;
  missingOnly: boolean;
  limit: number;
}): Promise<DemandRow[]> {
  const rows = (await db.execute(sql`
    WITH totals AS (
      SELECT term,
             sum(searches)::int AS searches,
             sum(requests)::int AS requests,
             count(DISTINCT day)::int AS days,
             max(day)::text AS last_day,
             array_agg(DISTINCT locale ORDER BY locale) AS locales,
             (array_agg(outcome ORDER BY day DESC, searches DESC))[1] AS outcome
        FROM public.search_demand
       WHERE day > CURRENT_DATE - ${options.days}::int
       GROUP BY term
    )
    SELECT t.*, k.slug AS dish_slug, k.status AS dish_status
      FROM totals t
      LEFT JOIN LATERAL (
        SELECT d.slug, d.status::text AS status
          FROM dishes d
         WHERE lower(d.canonical_name) = t.term
            OR EXISTS (SELECT 1 FROM dish_names n
                        WHERE n.dish_id = d.id AND lower(n.name) = t.term)
         ORDER BY (d.status = 'published') DESC, d.slug
         LIMIT 1
      ) k ON true
     WHERE ${options.missingOnly} = false OR t.outcome <> 'good'
     ORDER BY t.searches + ${REQUEST_WEIGHT}::int * t.requests DESC,
              t.last_day DESC, t.term
     LIMIT ${options.limit}
  `)) as unknown as {
    term: string;
    searches: number;
    requests: number;
    days: number;
    last_day: string;
    locales: string[];
    outcome: SearchOutcome;
    dish_slug: string | null;
    dish_status: string | null;
  }[];
  return rows.map((r) => ({
    term: r.term,
    searches: Number(r.searches),
    requests: Number(r.requests),
    days: Number(r.days),
    lastDay: r.last_day,
    locales: r.locales,
    outcome: r.outcome,
    dishSlug: r.dish_slug,
    dishStatus: r.dish_status,
  }));
}

/** One search is a look. Two searches, or one request, are a wish. */
export const MIN_WANTED_POINTS = 2;

export interface WantedDish {
  slug: string;
  name: string;
  /** `draft` means: the dish has no public page yet. */
  status: "published" | "draft";
  hasRecipe: boolean;
  searches: number;
  requests: number;
  days: number;
  lastDay: string;
  points: number;
}

export interface WantedList {
  dishes: WantedDish[];
  /** Wanted words that no dish carries. Only their number, never the words. */
  wordsWithoutDish: number;
}

/**
 * Two spellings of one name get the same key. The name goes through the
 * same clean-up as the reader's word, or "Dolma (plat)" would never meet
 * the stored "dolma (plat". Latin letters also lose their accents, so
 * "pho" finds "Phở". Other scripts keep their marks: there they are
 * letters, and without them different words look alike.
 */
function nameKey(value: string): string | null {
  const term = normalizeTerm(value);
  if (term === null) return null;
  const folded = foldForMatch(term);
  return /^[\p{Script=Latin}\p{N} ]+$/u.test(folded) ? folded : term;
}

interface CatalogueName {
  slug: string;
  canonical: string;
  name: string;
  status: "published" | "draft";
  hasRecipe: boolean;
}

/**
 * The names a reader's word may match.
 *
 * Any signed-in reader can create a draft with a name of their own, and
 * nobody has read it yet. So a draft is only in here when it was made,
 * and last changed, by an import, a migration or an editor.
 */
async function catalogueNames(): Promise<CatalogueName[]> {
  const rows = (await db.execute(sql`
    WITH trusted AS (
      SELECT id FROM public."user" WHERE role IN ('moderator', 'admin')
    ), known AS (
      SELECT d.id, d.slug, d.canonical_name, d.status::text AS status
        FROM dishes d
       WHERE d.status = 'published'
          OR (d.status = 'draft'
              AND (d.created_by IS NULL OR d.created_by = 'wikidata-derived'
                   OR d.created_by LIKE 'gus-%'
                   OR d.created_by IN (SELECT id FROM trusted))
              AND (d.last_edited_by IS NULL
                   OR d.last_edited_by = 'wikidata-derived'
                   OR d.last_edited_by LIKE 'gus-%'
                   OR d.last_edited_by IN (SELECT id FROM trusted)))
    )
    SELECT k.slug, k.canonical_name AS canonical, n.name, k.status,
           EXISTS (SELECT 1 FROM public.recipe_published r
                    WHERE r.dish_id = k.id) AS "hasRecipe"
      FROM known k
      CROSS JOIN LATERAL (
        SELECT k.canonical_name AS name
        UNION
        SELECT x.name FROM dish_names x WHERE x.dish_id = k.id
      ) n
     ORDER BY (k.status = 'published') DESC,
              (n.name = k.canonical_name) DESC, k.slug
  `)) as unknown as CatalogueName[];
  return rows;
}

/**
 * The dishes readers look for, for the research runs.
 *
 * This list is PUBLIC, so it never repeats what a reader typed. A word
 * only counts when it is a name of a dish we know, and then the list
 * says our name for it. All other words stay in the admin's list.
 */
export async function listWantedDishes(days: number): Promise<WantedList> {
  const words = (await db.execute(sql`
    SELECT term, day::text AS day, sum(searches)::int AS searches,
           sum(requests)::int AS requests
      FROM public.search_demand
     WHERE day > CURRENT_DATE - ${days}::int
     GROUP BY term, day
  `)) as unknown as {
    term: string;
    day: string;
    searches: number;
    requests: number;
  }[];
  if (words.length === 0) return { dishes: [], wordsWithoutDish: 0 };

  // The first name wins: a page before a draft, a main name before others.
  const byKey = new Map<string, CatalogueName>();
  for (const row of await catalogueNames()) {
    const key = nameKey(row.name);
    if (key !== null && !byKey.has(key)) byKey.set(key, row);
  }

  interface Total {
    dish: CatalogueName | null;
    searches: number;
    requests: number;
    days: Set<string>;
  }
  const totals = new Map<string, Total>();
  for (const word of words) {
    const dish = byKey.get(nameKey(word.term) ?? word.term) ?? null;
    const id = dish ? `dish ${dish.slug}` : `word ${word.term}`;
    const total = totals.get(id) ?? {
      dish,
      searches: 0,
      requests: 0,
      days: new Set<string>(),
    };
    total.searches += Number(word.searches);
    total.requests += Number(word.requests);
    total.days.add(word.day);
    totals.set(id, total);
  }

  const dishes: WantedDish[] = [];
  let wordsWithoutDish = 0;
  for (const total of totals.values()) {
    const points = total.searches + REQUEST_WEIGHT * total.requests;
    if (points < MIN_WANTED_POINTS) continue;
    if (total.dish === null) {
      wordsWithoutDish += 1;
      continue;
    }
    dishes.push({
      slug: total.dish.slug,
      name: total.dish.canonical,
      status: total.dish.status,
      hasRecipe: total.dish.hasRecipe,
      searches: total.searches,
      requests: total.requests,
      days: total.days.size,
      lastDay: [...total.days].sort().at(-1) ?? "",
      points,
    });
  }
  dishes.sort(
    (a, b) =>
      b.points - a.points ||
      b.lastDay.localeCompare(a.lastDay) ||
      a.slug.localeCompare(b.slug),
  );
  return { dishes, wordsWithoutDish };
}

/** Postgres's "this table does not exist". */
export function isMissingTable(err: unknown): boolean {
  let e = err as { code?: string; cause?: unknown } | undefined;
  for (let i = 0; e && i < 5; i += 1) {
    if (e.code === "42P01") return true;
    e = e.cause as typeof e;
  }
  return false;
}
