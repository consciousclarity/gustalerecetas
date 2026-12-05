import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { dishNameInProse } from "./dishNameInProse.ts";

/* ── THE NAME AS IT READS IN A SENTENCE ────────────────────────────────
 *
 * A dish's name is stored as the dish's OWN name, and for most dishes
 * that is a lowercase word: "moussaka", "agnolotti", "appam".
 *
 * That is correct as a NAME. But a name dropped into the middle of an
 * English sentence reads wrong -- "No historical journey is available
 * for moussaka yet" -- and that is what the Phase B screenshots
 * showed.
 *
 * These tests pin the smallest change that fixes the sentence without
 * touching how the dish is named anywhere else.
 * ──────────────────────────────────────────────────────────────────── */

describe("dishNameInProse", () => {
  it("capitalises the first letter of a lowercase dish name", () => {
    assert.equal(dishNameInProse("moussaka"), "Moussaka");
    assert.equal(dishNameInProse("agnolotti"), "Agnolotti");
    assert.equal(dishNameInProse("appam"), "Appam");
  });

  it("leaves a name that is already capitalised alone", () => {
    assert.equal(dishNameInProse("Bouillabaisse"), "Bouillabaisse");
    assert.equal(dishNameInProse("Bibimbap"), "Bibimbap");
  });

  it("capitalises ONLY the first letter", () => {
    // The dish is "alphabet soup", not "Alphabet Soup".
    assert.equal(dishNameInProse("alphabet soup"), "Alphabet soup");
    assert.equal(dishNameInProse("cacio e pepe"), "Cacio e pepe");
  });

  it("leaves a name that starts with a digit alone", () => {
    assert.equal(dishNameInProse("5 spice"), "5 spice");
    assert.equal(dishNameInProse("7 spice"), "7 spice");
  });

  it("capitalises a name whose first letter is accented", () => {
    assert.equal(dishNameInProse("ćevapčići"), "Ćevapčići");
    assert.equal(dishNameInProse("café au lait"), "Café au lait");
    assert.equal(dishNameInProse("äkuplegung"), "Äkuplegung");
  });

  it("handles an empty or blank name without throwing", () => {
    assert.equal(dishNameInProse(""), "");
    assert.equal(dishNameInProse("   "), "");
  });

  it("trims the name before capitalising", () => {
    assert.equal(dishNameInProse("  moussaka  "), "Moussaka");
  });

  it("does not touch a name that begins with punctuation", () => {
    assert.equal(dishNameInProse("-moussaka"), "-moussaka");
    assert.equal(dishNameInProse("'moussaka"), "'moussaka");
  });
});
