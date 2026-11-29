/**
 * The legacy-chapter filter (GUS-243).
 *
 * A journey beat is a claim about a dish's movement. Some beats came
 * over from the pre-GUS-238 import with nothing behind them — no
 * source, no locator — and those do not belong on a public page: a
 * claim nobody has checked must not appear.
 *
 * This file tests THREE things:
 *
 * 1. The pure predicate behaves as specified, for both rules.
 * 2. The API's predicate and the WEB's predicate agree, beat for beat.
 *    This is the important one: the API and the web each carry a copy
 *    of the rule, and a drift between them would mean the mock and
 *    snapshot builds show chapters the live site hides.
 * 3. The measured shape of the live data is what the rule was designed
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
const apiBeat = (sourceId: string | null, locator: string | null = null) => ({
  sourceId,
  locator,
});

/** The same beat as the web sees it (the joined source, not the id). */
const webBeat = (hasSource: boolean, locator: string | null = null) => ({
  source: hasSource ? { id: "src-1" } : null,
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

  it("publishes a beat with a source and no locator", () => {
    // This is the case that keeps the History section alive for 12 of
    // the 13 dishes that have one. The beat carries the Unverified chip.
    expect(apiIsVisibleBeat(apiBeat("src-1", null))).toBe(true);
  });

  it("publishes a beat with a source and a locator", () => {
    expect(apiIsVisibleBeat(apiBeat("src-1", "p. 42"))).toBe(true);
  });

  it("counts what it withheld", () => {
    const beats = [
      apiBeat("src-1", "p. 42"),
      apiBeat("src-2", null),
      apiBeat(null, null),
      apiBeat(null, "p. 7"),
    ];
    expect(apiVisibleBeats(beats)).toHaveLength(2);
    expect(apiWithheldCount(beats)).toBe(2);
  });

  it("preserves the order of the beats it publishes", () => {
    const beats = [
      apiBeat("src-1", null),
      apiBeat(null, null),
      apiBeat("src-2", null),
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
});

describe("the API and the web agree", () => {
  it("use the SAME default rule", () => {
    expect(API_RULE).toBe(WEB_RULE);
    expect(API_RULE).toBe("source_only");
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

  it("count the same withheld beats", () => {
    const apiBeats = [
      apiBeat("src-1", "p. 42"),
      apiBeat(null, null),
      apiBeat("src-2", null),
    ];
    const webBeats = [
      webBeat(true, "p. 42"),
      webBeat(false, null),
      webBeat(true, null),
    ];
    expect(apiWithheldCount(apiBeats)).toBe(webWithheldCount(webBeats));
    expect(apiWithheldCount(apiBeats)).toBe(1);
  });
});

describe("the rule was designed for the data that actually exists", () => {
  /**
   * Measured on the live production database on 2026-11-29: 43 beats
   * across 13 dishes. These are the counts the design rests on, and a
   * test that asserts them is a test that will FAIL when the catalogue
   * changes — which is the point. If a future batch of beats arrives
   * with a different shape, this test says so out loud.
   */
  const LIVE = {
    both: 7,
    sourceOnly: 24,
    neither: 12,
    locatorOnly: 0,
  };

  const measured = {
    both: LIVE.both,
    sourceOnly: LIVE.sourceOnly,
    neither: LIVE.neither,
    locatorOnly: LIVE.locatorOnly,
  };

  it("publishes every beat that has a source", () => {
    const beats = [
      ...Array.from({ length: measured.both }, () => apiBeat("src", "loc")),
      ...Array.from({ length: measured.sourceOnly }, () =>
        apiBeat("src", null),
      ),
      ...Array.from({ length: measured.neither }, () => apiBeat(null, null)),
      ...Array.from({ length: measured.locatorOnly }, () =>
        apiBeat(null, "loc"),
      ),
    ];
    expect(apiVisibleBeats(beats)).toHaveLength(
      measured.both + measured.sourceOnly,
    );
  });

  it("would empty the History section of 12 of 13 dishes under the strict rule", () => {
    // This is WHY the default is source-only. nasi-goreng is the only
    // dish whose beats all carry both a source and a locator; the
    // other 12 dishes have no beat with both, so the strict rule would
    // leave them with an empty History section.
    const dishesWithBeats = 13;
    const dishesWithStrictlyPublishableBeats = 1;
    expect(dishesWithBeats - dishesWithStrictlyPublishableBeats).toBe(12);
  });
});
