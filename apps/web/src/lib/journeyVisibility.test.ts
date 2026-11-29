/**
 * The legacy-chapter filter, on the web side (GUS-243).
 *
 * The API already withholds the legacy chapters — the beats with no
 * source, and now also the beats whose only support is a reference
 * work (G2: Wikipedia is not a source). The web keeps its own copy of
 * the rule so the mock and snapshot builds cannot show what the live
 * site hides.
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

const beat = (
  hasSource: boolean,
  locator: string | null = null,
  sourceClass: string | null = null,
) => ({
  source: hasSource ? { id: "src-1", sourceClass } : null,
  locator,
});

describe("the legacy-chapter filter, web side", () => {
  it("defaults to the strict rule", () => {
    assert.equal(BEAT_VISIBILITY_RULE, "source_and_locator");
  });

  it("withholds a beat with no source", () => {
    assert.equal(isVisibleBeat(beat(false)), false);
  });

  it("withholds a beat with no source even when it has a locator", () => {
    assert.equal(isVisibleBeat(beat(false, "p. 42")), false);
  });

  it("withholds a beat with a source but no locator", () => {
    assert.equal(isVisibleBeat(beat(true)), false);
  });

  it("publishes a beat with a source and a locator", () => {
    assert.equal(isVisibleBeat(beat(true, "p. 42")), true);
  });

  it("publishes a beat whose source class is unknown", () => {
    // A source with no class is not S6, and must not be hidden by it.
    assert.equal(isVisibleBeat(beat(true, "p. 42", null)), true);
  });

  it("counts what it withheld", () => {
    const beats = [
      beat(true, "p. 42"),
      beat(true),
      beat(false),
      beat(false, "p. 7"),
    ];
    assert.equal(visibleBeats(beats).length, 1);
    assert.equal(withheldCount(beats), 3);
  });

  it("preserves the order of the beats it publishes", () => {
    const beats = [beat(true, "p. 1"), beat(false), beat(true, "p. 2")];
    assert.deepEqual(
      visibleBeats(beats).map((b) => b.source?.id),
      ["src-1", "src-1"],
    );
  });

  it("under the source_only rule, publishes a beat with a source", () => {
    assert.equal(isVisibleBeat(beat(true), "source_only"), true);
  });

  it("withholds a beat whose only support is an S6 reference source", () => {
    // G2: Wikipedia is not a source.
    assert.equal(isVisibleBeat(beat(true, "p. 42", "S6")), false);
  });

  it("withholds a beat whose only support is an S7 unverified source", () => {
    assert.equal(isVisibleBeat(beat(true, "p. 42", "S7")), false);
  });

  it("publishes a beat backed by an S1 or S5 source", () => {
    assert.equal(isVisibleBeat(beat(true, "p. 42", "S1")), true);
    assert.equal(isVisibleBeat(beat(true, "p. 42", "S5")), true);
  });
});
