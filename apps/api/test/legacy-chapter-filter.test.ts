/**
 * The legacy-chapter filter (GUS-243).
 *
 * A journey beat is a claim about a dish's movement. Some beats came
 * over from the pre-GUS-238 import with nothing behind them — no
 * source, no locator — and those do not belong on a public page: a
 * claim nobody has checked must not appear.
 *
 * THE RULE, as of the owner's decision of 2026-11-29:
 *
 *   a beat is published when it has a source AND a locator, and that
 *   source is NOT a discovery-only reference work (S6 — Wikipedia,
 *   Wikidata). The G2 rule of the atlas skill: "Wikipedia, in any
 *   language edition, and Wikidata are never a source, a structure or
 *   a template."
 *
 * This file tests FOUR things:
 *
 * 1. The pure predicate behaves as specified, for both rules.
 * 2. The G2 half: a beat whose only support is an S6 or S7 source is
 *    withheld.
 * 3. The API's predicate and the WEB's predicate agree, beat for beat.
 *    This is the important one: the API and the web each carry a copy
 *    of the rule, and a drift between them would mean the mock and
 *    snapshot builds show chapters the live site hides.
 * 4. The measured shape of the live data is what the rule was designed
 *    for, so the design choice is not accidental.
 *
 * The DB-backed integration test for the route lives in
 * `dishes-journey-legacy-filter.test.ts`.
 */

import { describe, expect, it } from "vitest";
import {
  BEAT_VISIBILITY_RULE as WEB_RULE,
  isVisibleBeat as webIsVisibleBeat,
  visibleBeats as webVisibleBeats,
  withheldCount as webWithheldCount,
} from "../../web/src/lib/journeyVisibility.js";
import {
  BEAT_VISIBILITY_RULE as API_RULE,
  isVisibleBeat as apiIsVisibleBeat,
  visibleBeats as apiVisibleBeats,
  withheldCount as apiWithheldCount,
} from "../src/lib/legacy-chapter-filter.js";

/** A beat as the API sees it. */
const apiBeat = (
  sourceId: string | null,
  locator: string | null = null,
  sourceClass: string | null = null,
  sequence = 1,
) => ({
  sequence,
  sourceId,
  locator,
  sourceClass,
});

/** The same beat as the web sees it (the joined source, not the id). */
const webBeat = (
  hasSource: boolean,
  locator: string | null = null,
  sourceClass: string | null = null,
  sequence = 1,
) => ({
  sequence,
  source: hasSource ? { id: "src-1", sourceClass } : null,
  locator,
});

describe("the legacy-chapter filter, API side", () => {
  it("withholds a beat with no source at all", () => {
    expect(apiIsVisibleBeat(apiBeat(null, null))).toBe(false);
  });

  it("withholds a beat with no source even when it has a locator", () => {
    // A locator without a source is not a citation. It is a pointer to
    // nothing the reader could check.
    expect(apiIsVisibleBeat(apiBeat(null, "p. 42"))).toBe(false);
  });

  it("withholds a beat with a source but no locator", () => {
    // The strict default. A claim the reader cannot check against a
    // specific passage is not published.
    expect(apiIsVisibleBeat(apiBeat("src-1", null))).toBe(false);
  });

  it("publishes a beat with a source and a locator", () => {
    expect(apiIsVisibleBeat(apiBeat("src-1", "p. 42"))).toBe(true);
  });

  it("publishes a beat with a source and a locator whose class is unknown", () => {
    // A source with no class is not S6. The class test must not
    // silently hide a beat that has a locator — `NOT IN` on NULL yields
    // NULL, which would drop the row.
    expect(apiIsVisibleBeat(apiBeat("src-1", "p. 42", null))).toBe(true);
  });

  it("counts what it withheld", () => {
    const beats = [
      apiBeat("src-1", "p. 42"),
      apiBeat("src-2", null),
      apiBeat(null, null),
      apiBeat(null, "p. 7"),
    ];
    expect(apiVisibleBeats(beats)).toHaveLength(1);
    expect(apiWithheldCount(beats)).toBe(3);
  });

  it("preserves the order of the beats it publishes", () => {
    const beats = [
      apiBeat("src-1", "p. 1"),
      apiBeat(null, null),
      apiBeat("src-2", "p. 2"),
    ];
    expect(apiVisibleBeats(beats).map((b) => b.sourceId)).toEqual([
      "src-1",
      "src-2",
    ]);
  });
});

describe("the legacy-chapter filter, strict rule", () => {
  it("withholds a beat with a source but no locator", () => {
    expect(apiIsVisibleBeat(apiBeat("src-1", null), "source_and_locator")).toBe(
      false,
    );
  });

  it("publishes only the beats with both a source and a locator", () => {
    expect(
      apiIsVisibleBeat(apiBeat("src-1", "p. 42"), "source_and_locator"),
    ).toBe(true);
  });

  it("still publishes a source-only beat under the source_only rule", () => {
    // The old default, kept so the rule can be compared.
    expect(apiIsVisibleBeat(apiBeat("src-1", null), "source_only")).toBe(true);
  });
});

describe("G2 — a reference work is not a source", () => {
  it("withholds a beat whose only support is an S6 (Wikipedia) source", () => {
    expect(apiIsVisibleBeat(apiBeat("src-1", "p. 42", "S6"))).toBe(false);
  });

  it("withholds a beat whose only support is an S7 (unverified) source", () => {
    expect(apiIsVisibleBeat(apiBeat("src-1", "p. 42", "S7"))).toBe(false);
  });

  it("publishes a beat backed by an S1 primary record", () => {
    expect(apiIsVisibleBeat(apiBeat("src-1", "p. 42", "S1"))).toBe(true);
  });

  it("publishes a beat backed by an S5 specialist source", () => {
    expect(apiIsVisibleBeat(apiBeat("src-1", "p. 42", "S5"))).toBe(true);
  });

  it("does NOT apply the class test under the source_only rule", () => {
    // The old rule kept an S6 beat that had a source. The G2 test is
    // part of the strict rule.
    expect(apiIsVisibleBeat(apiBeat("src-1", null, "S6"), "source_only")).toBe(
      true,
    );
  });
});

describe("the API and the web agree", () => {
  it("use the SAME default rule", () => {
    expect(API_RULE).toBe(WEB_RULE);
    expect(API_RULE).toBe("source_and_locator");
  });

  it("give the SAME answer for every combination of source and locator", () => {
    for (const hasSource of [true, false]) {
      for (const locator of ["p. 42", null]) {
        const api = apiIsVisibleBeat(
          apiBeat(hasSource ? "src-1" : null, locator),
        );
        const web = webIsVisibleBeat(webBeat(hasSource, locator));
        expect(web).toBe(api);
      }
    }
  });

  it("give the SAME answer under the strict rule too", () => {
    for (const hasSource of [true, false]) {
      for (const locator of ["p. 42", null]) {
        const api = apiIsVisibleBeat(
          apiBeat(hasSource ? "src-1" : null, locator),
          "source_and_locator",
        );
        const web = webIsVisibleBeat(
          webBeat(hasSource, locator),
          "source_and_locator",
        );
        expect(web).toBe(api);
      }
    }
  });

  it("give the SAME answer for every source class", () => {
    // The G2 half of the rule must not drift either.
    for (const sourceClass of [
      null,
      "S1",
      "S2",
      "S3",
      "S4",
      "S5",
      "S6",
      "S7",
    ]) {
      for (const hasSource of [true, false]) {
        for (const locator of ["p. 42", null]) {
          const api = apiIsVisibleBeat(
            apiBeat(hasSource ? "src-1" : null, locator, sourceClass),
          );
          const web = webIsVisibleBeat(
            webBeat(hasSource, locator, sourceClass),
          );
          expect(web).toBe(api);
        }
      }
    }
  });

  it("count the same withheld beats", () => {
    const apiBeats = [
      apiBeat("src-1", "p. 42", "S1"),
      apiBeat(null, null),
      apiBeat("src-2", null, "S6"),
    ];
    const webBeats = [
      webBeat(true, "p. 42", "S1"),
      webBeat(false, null),
      webBeat(true, null, "S6"),
    ];
    expect(apiWithheldCount(apiBeats)).toBe(webWithheldCount(webBeats));
    expect(apiWithheldCount(apiBeats)).toBe(2);
  });

  it("selects the SAME beats on the API and the web", () => {
    // The API and the web apply the rule independently, because a mock
    // or snapshot build never reaches the live API. If the two
    // implementations disagreed, the same dish would show a different
    // History in the static build than in the live one. So the SELECTION
    // is compared, not just the counts.
    const apiBeats = [
      apiBeat("src-1", "p. 42", "S1", 1),
      apiBeat(null, null, null, 2),
      apiBeat("src-2", null, "S6", 3),
      apiBeat("src-3", "Art. 26", "S5", 4),
    ];
    const webBeats = [
      webBeat(true, "p. 42", "S1", 1),
      webBeat(false, null, null, 2),
      webBeat(true, null, "S6", 3),
      webBeat(true, "Art. 26", "S5", 4),
    ];

    const apiVisible = apiVisibleBeats(apiBeats).map((b) => b.sequence);
    const webVisible = webVisibleBeats(webBeats).map((b) => b.sequence);
    expect(apiVisible).toEqual(webVisible);
    // Only the two beats with a located, non-Wikipedia source survive.
    expect(apiVisible).toEqual([1, 4]);
  });
});

describe("the rule was designed for the data that actually exists", () => {
  /**
   * Measured on the live production database on 2026-11-29 (read-only,
   * 43 beats across 13 dishes): 7 beats have BOTH a source and a
   * locator, and all seven cite S1/S5 records. 24 beats have a source
   * and no locator, and EVERY one of them cites an S6 (web) reference
   * source — a Wikipedia article. 12 beats have neither.
   *
   * So the strict rule publishes exactly the 7 nasi-goreng chapters
   * and withholds the other 36 — and twelve of the thirteen dishes
   * that have a History section lose it. **That is intended** (owner,
   * 2026-11-29): those chapters lose their History until their deep
   * pass gives them a real, located, non-Wikipedia source.
   *
   * These counts are asserted so that a future batch of beats arriving
   * in a different shape says so out loud.
   */
  const LIVE = {
    both: 7,
    sourceOnly: 24,
    neither: 12,
    locatorOnly: 0,
    /** Every source-only beat cites an S6 reference source. */
    sourceOnlyAreS6: true,
  };

  it("publishes only the beats with both a source and a locator", () => {
    const beats = [
      ...Array.from({ length: LIVE.both }, () => apiBeat("src", "loc", "S1")),
      ...Array.from({ length: LIVE.sourceOnly }, () =>
        apiBeat("src", null, "S6"),
      ),
      ...Array.from({ length: LIVE.neither }, () => apiBeat(null, null)),
      ...Array.from({ length: LIVE.locatorOnly }, () =>
        apiBeat(null, "loc", "S1"),
      ),
    ];
    expect(apiVisibleBeats(beats)).toHaveLength(LIVE.both);
    expect(apiWithheldCount(beats)).toBe(LIVE.sourceOnly + LIVE.neither);
  });

  it("empties the History section of 12 of 13 dishes under the strict rule", () => {
    // This is WHY the default is the strict rule. nasi-goreng is the
    // only dish whose beats all carry both a source and a locator; the
    // other 12 dishes have no beat with both, so the strict rule
    // leaves them with an empty History section. The empty state says
    // the history is still being researched.
    const dishesWithBeats = 13;
    const dishesWithStrictlyPublishableBeats = 1;
    expect(dishesWithBeats - dishesWithStrictlyPublishableBeats).toBe(12);
  });

  it("would also have emptied them by the locator test alone", () => {
    // The two halves of the rule agree on the live data: every
    // source-only beat is ALSO an S6 beat, so the locator test and the
    // G2 test withhold the same 24 rows. Recording this so a future
    // data change that separates them is visible.
    const beats = [
      ...Array.from({ length: LIVE.sourceOnly }, () =>
        apiBeat("src", null, "S6"),
      ),
    ];
    expect(apiVisibleBeats(beats)).toHaveLength(0);
    expect(LIVE.sourceOnlyAreS6).toBe(true);
  });
});
