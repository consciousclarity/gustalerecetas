import assert from "node:assert/strict";
import { test } from "node:test";
import { publicScopeNote } from "./publicScopeNote.ts";

test("the pipeline's bundle note is not shown to a reader", () => {
  assert.equal(
    publicScopeNote("Derived from verified depth bundle (s06-gnto-mousaka)."),
    null,
  );
});

test("the seed-baseline note says what it means, with no source-class scale", () => {
  const typical = publicScopeNote(
    "Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.",
  );
  assert.equal(typical, "A typical range, not yet checked against a source.");
  const plain = publicScopeNote(
    "Editorial seed baseline — awaiting qualifying S1–S5 source.",
  );
  assert.equal(plain, "Not yet checked against a source.");
  for (const out of [typical, plain])
    assert.doesNotMatch(out ?? "", /S1|seed|baseline/);
});

test("an editor's own note passes through, and an empty one is null", () => {
  assert.equal(
    publicScopeNote("Penang hawker practice, 1990s onward."),
    "Penang hawker practice, 1990s onward.",
  );
  assert.equal(publicScopeNote("   "), null);
  assert.equal(publicScopeNote(null), null);
});
