/**
 * WHICH JOURNEY BEATS THE WEB RENDERS (GUS-243).
 *
 * The API already withholds the legacy chapters — the beats that have
 * no source, and therefore no record a reader could check. This module
 * is the SAME rule on the web side, for two reasons:
 *
 * 1. THE MOCK AND SNAPSHOT BUILDS. A static build is served from
 *    `src: mock` or `src: snapshot`, and neither path necessarily goes
 *    through the live API. A mock journey carries unsourced beats. If
 *    only the API filtered, the mock build would show chapters the
 *    live site hides, and the two would disagree.
 *
 * 2. THE SOURCE PAGE. A source page lists the beats that source
 *    supports. That list is built from the source's own beats, and a
 *    beat with no source is by definition not in it — but the rule is
 *    applied here too so the web cannot drift from the API by
 *    accident.
 *
 * The rule: a beat is rendered when it has a SOURCE.
 *
 * A beat with a source but no locator is still rendered, carrying the
 * Unverified chip the house already uses. A locator without a source
 * is not a citation and is not rendered either.
 *
 * The API's copy of this rule lives in
 * `apps/api/src/lib/legacy-chapter-filter.ts`. The two must not drift,
 * and `apps/api/test/legacy-chapter-filter.test.ts` asserts they
 * agree.
 */

/**
 * Which beats the public sees.
 *
 * `source_only` — a beat is visible when it has a source. The default.
 *
 * `source_and_locator` — a beat is visible only when it has BOTH a
 * source and a locator. Stricter, and measured to empty the History
 * section for 12 of the 13 dishes that have one. Not the default; the
 * owner has not chosen it.
 */
export type BeatVisibilityRule = "source_only" | "source_and_locator";

/** The rule every public read path uses. */
export const BEAT_VISIBILITY_RULE: BeatVisibilityRule = "source_only";

/** The minimum a beat must have to count as having a source. */
interface BeatWithSource {
  source: { id: string } | null;
}

/**
 * The SAME rule as a pure predicate.
 *
 * The web's `DishJourneyBeat` carries `source` (the joined source row),
 * not `sourceId`, so this reads `source`.
 */
export function isVisibleBeat(
  beat: BeatWithSource,
  rule: BeatVisibilityRule = BEAT_VISIBILITY_RULE,
): boolean {
  if (!beat.source) return false;
  if (rule === "source_only") return true;
  // The strict rule also needs the locator. The web's beat carries it
  // on the beat itself.
  const locator = (beat as { locator?: string | null }).locator;
  return Boolean(locator);
}

/**
 * The beats that are visible, in the order given.
 */
export function visibleBeats<T extends BeatWithSource>(
  beats: T[],
  rule: BeatVisibilityRule = BEAT_VISIBILITY_RULE,
): T[] {
  return beats.filter((beat) => isVisibleBeat(beat, rule));
}

/**
 * How many beats were withheld.
 */
export function withheldCount(
  beats: BeatWithSource[],
  rule: BeatVisibilityRule = BEAT_VISIBILITY_RULE,
): number {
  return beats.length - visibleBeats(beats, rule).length;
}
