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
