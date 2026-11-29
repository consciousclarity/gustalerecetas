/**
 * WHICH JOURNEY BEATS ARE PUBLIC.
 *
 * A journey beat is one CLAIM about a dish's movement: a place, a date,
 * a statement. Some beats were carried over from the pre-GUS-238 import
 * with no record behind them at all — no source, no locator, nothing a
 * reader could check. Those are the LEGACY CHAPTERS, and they do not
 * belong on a public page: a claim nobody has checked must not appear.
 *
 * THE RULE
 *
 * A beat is visible when it has a source AND a locator, and that source
 * is NOT a discovery-only reference work (S6 — Wikipedia, Wikidata).
 *
 * The owner's decision (2026-11-29) is `source_and_locator`, and it
 * carries the G2 rule from the atlas skill: "Wikipedia, in any language
 * edition, and Wikidata are never a source, a structure or a template."
 *
 * WHY BOTH PARTS
 *
 * 1. `source_and_locator`. A locator without a source is a stray
 *    pointer; a source without a locator is a claim the reader cannot
 *    check against a specific passage. The rule is that a published
 *    chapter names WHERE in the record the claim comes from.
 *
 * 2. The source must not be S6. G2 exists because a reference work is a
 *    POINTER to the primary record, not the record itself. A chapter
 *    whose only support is a Wikipedia article says "somebody wrote
 *    this on Wikipedia", which is a weaker and different claim than
 *    "this is what the 1888 newspaper said".
 *
 * MEASURED ON THE LIVE DATABASE (2026-11-29, read-only, 43 beats):
 *
 *   - 7 beats have BOTH a source and a locator — all seven are
 *     nasi-goreng, and all seven cite S1/S5 records.
 *   - 24 beats have a source and NO locator; every one of them cites an
 *     S6 (web) reference source — a Wikipedia article.
 *   - 12 beats have NEITHER.
 *   - 0 beats have a locator and no source.
 *
 * So the strict rule leaves exactly the 7 nasi-goreng chapters visible
 * and withholds the other 36. Twelve of the thirteen dishes that have a
 * History section lose it. **That is intended** (owner, 2026-11-29):
 * those chapters lose their History until their deep pass gives them a
 * real, located, non-Wikipedia source. The empty state says the history
 * is still being researched, so the gap is stated rather than implied.
 *
 * WHY A FUNCTION AND NOT A WHERE CLAUSE
 *
 * Because there are three public read paths over `dish_journey_beats`
 * (the dish page, the lineage page, and the source page), and a
 * dish page and a lineage page must never disagree about what exists.
 * A single predicate, used by all three, is what keeps them in step —
 * the same reason `atlas.ts` has one `visible_associations_for_dish`
 * for the association rules.
 *
 * The SQL-side half (`visibleBeatFilter`) is the Drizzle fragment for
 * the same predicate, for the query in `dishes.ts` that selects the
 * beats. The pure half (`isVisibleBeat`) is the same rule expressed
 * over a plain object, so the web layer can apply it without a
 * database.
 *
 * The two halves are kept in step by a parity test: see
 * `apps/api/test/legacy-chapter-filter.test.ts`.
 */

import { dishJourneyBeats, sources } from "@gustale/db";
import { and, isNotNull, type SQL, sql } from "drizzle-orm";

/**
 * Which beats the public sees.
 *
 * `source_only` — a beat is visible when it has a source. The old
 * default, kept so the rule can be compared against the strict one.
 *
 * `source_and_locator` — a beat is visible only when it has BOTH a
 * source and a locator, AND the source is not a discovery-only
 * reference work. **The default** — the owner's decision of 2026-11-29.
 */
export type BeatVisibilityRule = "source_only" | "source_and_locator";

/** The rule every public read path uses. */
export const BEAT_VISIBILITY_RULE: BeatVisibilityRule = "source_and_locator";

/**
 * The source classes that may NOT support a published chapter (G2).
 *
 * `S6` is the reference tier: "reference (Wikipedia, Wikidata, general
 * publications)". A beat supported only by S6 is citing the pointer
 * rather than the record.
 *
 * `S7` is "unverified (blogs, AI-generated, unattributed)" — a claim
 * backed by one of those has not been checked at all.
 */
export const NON_CITABLE_SOURCE_CLASSES = ["S6", "S7"] as const;

/**
 * The SQL filter for the SAME rule.
 *
 * Used by the dish-page query, so the rows that leave the database are
 * already the rows that are published.
 *
 * The `sources` table is LEFT JOINed by the caller, so the source class
 * is available here as `sources.sourceClass`. A beat whose source row
 * is missing, or whose source has no class, is NOT excluded by the
 * class test: the comparison is written so a NULL class does not
 * silently hide a beat that has a locator.
 */
export function visibleBeatFilter(
  rule: BeatVisibilityRule = BEAT_VISIBILITY_RULE,
): SQL | undefined {
  const hasSource = isNotNull(dishJourneyBeats.sourceId);
  if (rule === "source_only") {
    return hasSource;
  }
  return and(
    hasSource,
    isNotNull(dishJourneyBeats.locator),
    // G2: a discovery-only reference work is not a source. A NULL class
    // is NOT treated as S6 — `NOT IN` on NULL yields NULL, which would
    // drop the row — so the class test passes when the class is unknown
    // and the API's own provenance check handles that case.
    sql`(${sources.sourceClass} IS NULL OR ${sources.sourceClass} NOT IN ('S6','S7'))`,
  );
}

/**
 * The SAME rule as a pure predicate, for callers that already hold the
 * beats and must not re-query (the web layer, and the counting code
 * that decides the History section's empty state).
 */
export function isVisibleBeat(
  beat: {
    sourceId?: string | null;
    locator?: string | null;
    source?: { id: string; sourceClass?: string | null } | null;
  },
  rule: BeatVisibilityRule = BEAT_VISIBILITY_RULE,
): boolean {
  if (!beat.sourceId) return false;
  if (rule === "source_only") return true;
  // The strict rule needs the locator too.
  if (!beat.locator) return false;
  // G2: the source may not be a discovery-only reference work. The
  // class is read from whichever shape the caller holds — the API
  // holds `sourceId`/`locator`, the web holds the joined `source`.
  const sourceClass =
    beat.source?.sourceClass ??
    (beat as { sourceClass?: string | null }).sourceClass;
  if (
    sourceClass &&
    (NON_CITABLE_SOURCE_CLASSES as readonly string[]).includes(sourceClass)
  ) {
    return false;
  }
  return true;
}

/**
 * The beats that are visible, in the order given.
 */
export function visibleBeats<
  T extends {
    sourceId?: string | null;
    locator?: string | null;
    source?: { id: string; sourceClass?: string | null } | null;
  },
>(beats: T[], rule: BeatVisibilityRule = BEAT_VISIBILITY_RULE): T[] {
  return beats.filter((beat) => isVisibleBeat(beat, rule));
}

/**
 * How many beats were withheld.
 *
 * The point of this number is honesty about the gap: a reader is told
 * "we are still researching this", not left to assume the dish had no
 * history. The History section's empty state uses it.
 */
export function withheldCount(
  beats: {
    sourceId?: string | null;
    locator?: string | null;
    source?: { id: string; sourceClass?: string | null } | null;
  }[],
  rule: BeatVisibilityRule = BEAT_VISIBILITY_RULE,
): number {
  return beats.length - visibleBeats(beats, rule).length;
}
