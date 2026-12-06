/**
 * Pure domain logic for Gustale A2UI surfaces (zero DB dependency).
 *
 * Kept separate from `grounder.ts` so unit and Fastify SSE route tests run
 * without requiring a live Postgres connection or `DATABASE_URL`.
 */

import { depthEvidenceLabel } from "../depth-tier.js";
import type {
  A2UIPairLineageClaim,
  A2UIPairVerdict,
  A2UIRelationEdge,
  A2UIVocabularyMatrixRow,
  EvidenceTier,
  VerdictKind,
} from "./protocol.js";

export const DESCENT_ROLES = new Set([
  "ancestor",
  "descendant",
  "regional_variant",
  "adaptation",
  "fusion",
  "diaspora_adaptation",
  "trade_route_spread",
  "colonial_spread",
]);

export const PARALLEL_ROLES = new Set([
  "cousin",
  "parallel_evolution",
  "technique_relative",
  "ingredient_relative",
  "possible_influence",
]);

export const CLASSIFICATION_RELATIONS = new Set(["family"]);

export const VERDICT_RANK: Record<VerdictKind, number> = {
  documented_lineage: 5,
  parallel: 4,
  shared_concept: 3,
  family_only: 2,
  unconnected: 1,
};

/**
 * ISO 3166-1 alpha-2 country code -> authentic origin base language codes.
 *
 * Used by `selectAuthenticNativeName` so translated rows in `dish_names`
 * (e.g. Hindi or Arabic translations of Laksa or Tom Yum stored with the
 * default `kind = 'endonym'`) are never mislabelled as a dish's native name.
 */
const ISO_ORIGIN_LANGUAGES: Record<string, readonly string[]> = {
  AE: ["ar"],
  AF: ["fa", "ps"],
  AM: ["hy"],
  AZ: ["az"],
  BD: ["bn"],
  BG: ["bg"],
  BY: ["be", "ru"],
  CN: ["zh"],
  CY: ["el", "tr"],
  DZ: ["ar"],
  EG: ["ar"],
  ER: ["ti", "ar"],
  ET: ["am", "ti"],
  GE: ["ka"],
  GR: ["el"],
  HK: ["zh"],
  ID: ["id", "jv"],
  IL: ["he", "ar"],
  IN: ["hi", "ta", "te", "bn", "kn", "ml", "mr", "gu", "pa", "ur"],
  IQ: ["ar", "ku"],
  IR: ["fa"],
  JO: ["ar"],
  JP: ["ja"],
  KG: ["ky", "ru"],
  KH: ["km"],
  KP: ["ko"],
  KR: ["ko"],
  KZ: ["kk", "ru"],
  LA: ["lo"],
  LB: ["ar"],
  LK: ["si", "ta"],
  MA: ["ar"],
  MK: ["mk"],
  MM: ["my"],
  MN: ["mn"],
  MO: ["zh"],
  MY: ["ms", "zh", "ta"],
  NP: ["ne"],
  OM: ["ar"],
  PK: ["ur", "pa"],
  PS: ["ar"],
  QA: ["ar"],
  RS: ["sr"],
  RU: ["ru"],
  SA: ["ar"],
  SG: ["ms", "zh", "ta"],
  SY: ["ar"],
  TH: ["th"],
  TJ: ["tg", "fa"],
  TN: ["ar"],
  TR: ["tr"],
  TW: ["zh"],
  UA: ["uk"],
  UZ: ["uz"],
  VN: ["vi"],
  YE: ["ar"],
};

const QUERY_STOP_WORDS = new Set([
  "a",
  "about",
  "across",
  "all",
  "an",
  "and",
  "are",
  "between",
  "by",
  "compare",
  "comparison",
  "dish",
  "dishes",
  "do",
  "explore",
  "find",
  "food",
  "foods",
  "for",
  "from",
  "how",
  "in",
  "is",
  "it",
  "like",
  "me",
  "of",
  "on",
  "or",
  "related",
  "show",
  "similar",
  "that",
  "the",
  "their",
  "to",
  "vs",
  "what",
  "which",
  "with",
]);

export function toEvidenceTier(sourceClass: string | null): EvidenceTier {
  const tier = depthEvidenceLabel({ sourceClass });
  if (
    tier === "documented" ||
    tier === "likely" ||
    tier === "disputed" ||
    tier === "unverified"
  ) {
    return tier;
  }
  return "unverified";
}

function baseLanguage(lang: string | null | undefined): string {
  if (!lang) return "";
  return lang.trim().toLowerCase().split(/[-_]/)[0] ?? "";
}

function isLatinOnly(name: string, script: string | null): boolean {
  const s = (script ?? "").toLowerCase();
  if (s === "latin" || s === "latn") return true;
  return /^[a-z0-9 .,'’\-()&/\u00C0-\u024F\u1E00-\u1EFF]+$/i.test(name);
}

/**
 * Pick an authentic non-Latin native name for a dish, filtering out
 * unrelated-language translations stored in `dish_names`.
 */
export function selectAuthenticNativeName(
  nameRows: ReadonlyArray<{
    name: string;
    language: string | null;
    script: string | null;
    kind: string | null;
    isPrimary: boolean;
  }>,
  placeIsoCodes: ReadonlyArray<string | null>,
): string | null {
  const nonLatinEndonyms = nameRows.filter(
    (row) => row.kind === "endonym" && !isLatinOnly(row.name, row.script),
  );
  if (nonLatinEndonyms.length === 0) return null;

  const allowedLangs = new Set<string>();
  for (const iso of placeIsoCodes) {
    if (!iso) continue;
    const langs = ISO_ORIGIN_LANGUAGES[iso.trim().toUpperCase()];
    if (langs) {
      for (const l of langs) allowedLangs.add(l);
    }
  }

  // When the dish has ISO-coded place associations, require language alignment
  // so Hindi/Arabic translations on Thai/Malay/Singaporean dishes never win.
  if (allowedLangs.size > 0) {
    const matched = nonLatinEndonyms.filter((row) =>
      allowedLangs.has(baseLanguage(row.language)),
    );
    if (matched.length === 0) return null;
    const primary = matched.find((row) => row.isPrimary);
    return (primary ?? matched[0])?.name ?? null;
  }

  // Fallback when no ISO code exists on the dish: only trust a single
  // unambiguous primary non-Latin endonym (avoid picking arbitrarily among
  // bulk-imported multi-language translation rows).
  const primaryNonLatin = nonLatinEndonyms.filter((row) => row.isPrimary);
  if (primaryNonLatin.length === 1) {
    return primaryNonLatin[0]?.name ?? null;
  }
  if (nonLatinEndonyms.length === 1) {
    return nonLatinEndonyms[0]?.name ?? null;
  }
  return null;
}

/**
 * Extract meaningful search tokens from a natural-language atlas query
 * (preserving Unicode scripts such as CJK, Thai, Arabic, Greek, Devanagari).
 */
export function extractQueryTokens(query: string): string[] {
  const normalized = query
    .trim()
    .toLowerCase()
    .replace(/[.,;:!?()[\]{}"'“”‘’/\\]+/g, " ");
  const raw = normalized.split(/\s+/).filter(Boolean);
  const tokens: string[] = [];
  for (const word of raw) {
    if (word.length < 2) continue;
    if (QUERY_STOP_WORDS.has(word)) continue;
    if (!tokens.includes(word)) tokens.push(word);
  }
  return tokens.slice(0, 8);
}

export function classifyPairVerdict(input: {
  dishA: { slug: string; name: string };
  dishB: { slug: string; name: string };
  sharedLineages: A2UIPairLineageClaim[];
  relationsBetweenPair: A2UIRelationEdge[];
}): A2UIPairVerdict {
  const { dishA, dishB, sharedLineages, relationsBetweenPair } = input;
  const pairKey = `${dishA.slug}::${dishB.slug}`;

  const hasDescent = sharedLineages.some(
    (entry) =>
      (entry.roleA !== null && DESCENT_ROLES.has(entry.roleA)) ||
      (entry.roleB !== null && DESCENT_ROLES.has(entry.roleB)),
  );
  const hasParallel = sharedLineages.some(
    (entry) =>
      (entry.roleA !== null && PARALLEL_ROLES.has(entry.roleA)) ||
      (entry.roleB !== null && PARALLEL_ROLES.has(entry.roleB)),
  );

  if (hasDescent) {
    return {
      pairKey,
      dishASlug: dishA.slug,
      dishAName: dishA.name,
      dishBSlug: dishB.slug,
      dishBName: dishB.name,
      kind: "documented_lineage",
      summary: `${dishA.name} and ${dishB.name} share a recorded lineage concept with an asserted descent or adaptation role.`,
      sharedLineages,
    };
  }

  if (hasParallel) {
    return {
      pairKey,
      dishASlug: dishA.slug,
      dishAName: dishA.name,
      dishBSlug: dishB.slug,
      dishBName: dishB.name,
      kind: "parallel",
      summary: `${dishA.name} and ${dishB.name} share a lineage concept as parallel cousins without a claimed descent path.`,
      sharedLineages,
    };
  }

  if (sharedLineages.length > 0) {
    return {
      pairKey,
      dishASlug: dishA.slug,
      dishAName: dishA.name,
      dishBSlug: dishB.slug,
      dishBName: dishB.name,
      kind: "shared_concept",
      summary: `${dishA.name} and ${dishB.name} appear under the same culinary concept, but no descent relationship is claimed.`,
      sharedLineages,
    };
  }

  const nonClassification = relationsBetweenPair.filter(
    (r) => !r.classification,
  );
  if (nonClassification.length > 0) {
    return {
      pairKey,
      dishASlug: dishA.slug,
      dishAName: dishA.name,
      dishBSlug: dishB.slug,
      dishBName: dishB.name,
      kind: "parallel",
      summary: `${dishA.name} and ${dishB.name} carry a recorded ${nonClassification[0]?.relationName ?? nonClassification[0]?.relationType} link in the atlas.`,
      sharedLineages: [],
    };
  }

  if (relationsBetweenPair.length > 0) {
    return {
      pairKey,
      dishASlug: dishA.slug,
      dishAName: dishA.name,
      dishBSlug: dishB.slug,
      dishBName: dishB.name,
      kind: "family_only",
      summary: `${dishA.name} and ${dishB.name} share a form classification only; no historical transmission is recorded.`,
      sharedLineages: [],
    };
  }

  return {
    pairKey,
    dishASlug: dishA.slug,
    dishAName: dishA.name,
    dishBSlug: dishB.slug,
    dishBName: dishB.name,
    kind: "unconnected",
    summary: `No lineage or recorded relation connects ${dishA.name} and ${dishB.name} in Gustale yet.`,
    sharedLineages: [],
  };
}

export function buildVocabularyMatrix(
  dishSlugs: string[],
  itemsBySlug: Map<string, Array<{ id: string; slug: string; name: string }>>,
): A2UIVocabularyMatrixRow[] {
  const byId = new Map<
    string,
    { id: string; slug: string; name: string; dishSet: Set<string> }
  >();

  for (const dishSlug of dishSlugs) {
    const items = itemsBySlug.get(dishSlug) ?? [];
    for (const item of items) {
      let bucket = byId.get(item.id);
      if (!bucket) {
        bucket = {
          id: item.id,
          slug: item.slug,
          name: item.name,
          dishSet: new Set<string>(),
        };
        byId.set(item.id, bucket);
      }
      bucket.dishSet.add(dishSlug);
    }
  }

  const total = dishSlugs.length;
  return [...byId.values()]
    .map((entry) => {
      const ordered = dishSlugs.filter((s) => entry.dishSet.has(s));
      return {
        id: entry.id,
        slug: entry.slug,
        name: entry.name,
        dishSlugs: ordered,
        sharedByAll: total > 1 && ordered.length === total,
        sharedCount: ordered.length,
      };
    })
    .sort((a, b) => {
      if (b.sharedCount !== a.sharedCount) return b.sharedCount - a.sharedCount;
      return a.name.localeCompare(b.name);
    });
}
