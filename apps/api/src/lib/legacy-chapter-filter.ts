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
 * A beat is visible when it has a SOURCE. That is the whole rule.
 *
 * Why not "a source AND a locator"? Because a locator without a source
 * is not a citation — it is a stray pointer — and a source without a
 * locator is still a source the reader can open. Measured on the live
 * data (2026-11-29), the 43 published beats divide as:
 *
 *   - 7 beats have both a source and a locator (all nasi-goreng)
 *   - 24 beats have a source and no locator
 *   - 12 beats have NEITHER
 *   - 0 beats have a locator and no source
 *
 * So a strict source-AND-locator rule would empty the History section
 * for 12 of the 13 dishes that have one, and leave only nasi-goreng
 * with a chronology. The source-only beats are the ones that carry
 * real, citable claims ("Hamburg steak — seasoned minced beef — is
 * known in Germany"), and they are rendered with the Unverified chip
 * the house already uses. Dropping them would hide the best material
 * the catalogue has and leave readers with an empty section, which is
 * a worse lie than a labelled claim.
 *
 * The strict rule is one constant away. Change SOURCE_ONLY to
 * SOURCE_AND_LOCATOR below and every public read path changes with it,
 * because every read path goes through this module.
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

import { and, isNotNull, type SQL } from "drizzle-orm";
import { dishJourneyBeats } from "@gustale/db";

/**
 * Which beats the public sees.
 *
 * `source_only` — a beat is visible when it has a source. The default,
 * and the reason see the module comment.
 *
 * `source_and_locator` — a beat is visible only when it has BOTH a
 * source and a locator. Stricter, and measured to empty the History
 * section for 12 of 13 dishes. Not the default; the owner has not
 * chosen it.
 */
export type BeatVisibilityRule = "source_only" | "source_and_locator";

/** The rule every public read path uses. */
export const BEAT_VISIBILITY_RULE: BeatVisibilityRule = "source_only";

/**
 * The SQL filter for the SAME rule.
 *
 * Used by the dish-page query, so the rows that leave the database are
 * already the rows that are published.
 */
export function visibleBeatFilter(
  rule: BeatVisibilityRule = BEAT_VISIBILITY_RULE,
): SQL | undefined {
  const hasSource = isNotNull(dishJourneyBeats.sourceId);
  if (rule === "source_only") {
    return hasSource;
  }
  return and(hasSource, isNotNull(dishJourneyBeats.locator));
}

/**
 * The SAME rule as a pure predicate, for callers that already hold the
 * beats and must not re-query (the web layer, and the counting code
 * that decides the History section's empty state).
 */
export function isVisibleBeat(
  beat: { sourceId?: string | null; locator?: string | null },
  rule: BeatVisibilityRule = BEAT_VISIBILITY_RULE,
): boolean {
  if (!beat.sourceId) return false;
  if (rule === "source_only") return true;
  return Boolean(beat.locator);
}

/**
 * The beats that are visible, in the order given.
 */
export function visibleBeats<T extends { sourceId?: string | null; locator?: string | null }>(
  beats: T[],
  rule: BeatVisibilityRule = BEAT_VISIBILITY_RULE,
): T[] {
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
  beats: { sourceId?: string | null; locator?: string | null }[],
  rule: BeatVisibilityRule = BEAT_VISIBILITY_RULE,
): number {
  return beats.length - visibleBeats(beats, rule).length;
}
