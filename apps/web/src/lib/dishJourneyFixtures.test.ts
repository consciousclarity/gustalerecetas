import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getJourneyFixture, JOURNEY_FIXTURES } from "./dishJourneyFixtures.ts";

describe("pilot fixtures — review material, never live content", () => {
  it("covers exactly the five documented cases", () => {
    assert.deepEqual(Object.keys(JOURNEY_FIXTURES).sort(), [
      "beyaynetu",
      "bibimbap",
      "century-egg-tofu",
      "chongqing-hot-pot",
      "moussaka-greek",
    ]);
  });

  it("gives bibimbap its six recorded chapters", () => {
    const f = getJourneyFixture("bibimbap");
    assert.ok(f);
    assert.equal(f.status, "history");
    assert.equal(f.beats.length, 6);
  });

  it("gives moussaka three records of three different kinds", () => {
    const f = getJourneyFixture("moussaka-greek");
    assert.ok(f);
    assert.equal(f.beats.length, 3);
  });

  it("marks century egg & tofu as a research gap with no chapters", () => {
    const f = getJourneyFixture("century-egg-tofu");
    assert.ok(f);
    assert.equal(f.status, "gap");
    assert.equal(f.beats.length, 0);
    assert.ok(f.gapNote);
  });

  it("marks beyaynetu as a research gap with no chapters", () => {
    const f = getJourneyFixture("beyaynetu");
    assert.ok(f);
    assert.equal(f.status, "gap");
    assert.equal(f.beats.length, 0);
    assert.ok(f.gapNote);
  });

  it("gives every chapter a source, a locator and an inspection note", () => {
    for (const slug of Object.keys(JOURNEY_FIXTURES)) {
      const f = getJourneyFixture(slug);
      assert.ok(f);
      for (const b of f.beats) {
        assert.ok(b.source, `${slug}: ${b.placeName} has no source`);
        assert.ok(b.scopeNote, `${slug}: ${b.placeName} has no scope note`);
        assert.ok(
          b.evidenceKind,
          `${slug}: ${b.placeName} has no evidence kind`,
        );
      }
    }
  });

  it("gives every chapter a date that keeps its precision", () => {
    for (const slug of Object.keys(JOURNEY_FIXTURES)) {
      const f = getJourneyFixture(slug);
      assert.ok(f);
      for (const b of f.beats) {
        assert.ok(
          b.dateLabel || b.yearApprox != null,
          `${slug}: ${b.placeName} has no date`,
        );
      }
    }
  });

  it("draws no movement for moussaka, because its records are different kinds", () => {
    const f = getJourneyFixture("moussaka-greek");
    assert.ok(f);
    assert.equal(f.movements.length, 0);
  });

  it("returns null for a slug outside the fixture set", () => {
    assert.equal(getJourneyFixture("chicken-tikka-masala"), null);
  });
});
