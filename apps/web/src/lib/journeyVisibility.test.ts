/**
 * The legacy-chapter filter, on the web side (GUS-243).
 *
 * The API already withholds the legacy chapters — the beats with no
 * source. The web keeps its own copy of the rule so the mock and
 * snapshot builds cannot show what the live site hides.
 *
 * The API-side parity test (`apps/api/test/legacy-chapter-filter.test.ts`)
 * asserts the two copies agree. This file tests the web copy's own
 * behaviour.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BEAT_VISIBILITY_RULE,
  isVisibleBeat,
  visibleBeats,
  withheldCount,
} from "./journeyVisibility.ts";

const beat = (hasSource: boolean, locator: string | null = null) => ({
  source: hasSource ? { id: "src-1" } : null,
  locator,
});

describe("the legacy-chapter filter, web side", () => {
  it("defaults to source-only", () => {
    assert.equal(BEAT_VISIBILITY_RULE, "source_only");
  });

  it("withholds a beat with no source", () => {
    assert.equal(isVisibleBeat(beat(false)), false);
  });

  it("withholds a beat with no source even when it has a locator", () => {
    assert.equal(isVisibleBeat(beat(false, "p. 42")), false);
  });

  it("publishes a beat with a source and no locator", () => {
    assert.equal(isVisibleBeat(beat(true)), true);
  });

  it("publishes a beat with a source and a locator", () => {
    assert.equal(isVisibleBeat(beat(true, "p. 42")), true);
  });

  it("counts what it withheld", () => {
    const beats = [
      beat(true, "p. 42"),
      beat(true),
      beat(false),
      beat(false, "p. 7"),
    ];
    assert.equal(visibleBeats(beats).length, 2);
    assert.equal(withheldCount(beats), 2);
  });

  it("preserves the order of the beats it publishes", () => {
    const beats = [beat(true), beat(false), beat(true)];
    assert.deepEqual(
      visibleBeats(beats).map((b) => b.source?.id),
      ["src-1", "src-1"],
    );
  });

  it("under the strict rule, withholds a beat with a source but no locator", () => {
    assert.equal(isVisibleBeat(beat(true), "source_and_locator"), false);
    assert.equal(
      isVisibleBeat(beat(true, "p. 42"), "source_and_locator"),
      true,
    );
  });
});
