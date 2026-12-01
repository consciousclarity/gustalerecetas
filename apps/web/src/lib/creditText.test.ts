import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { creditAlreadyNamesLicence, stripUrls } from "./creditText.ts";

describe("stripUrls — the credit as text", () => {
  it("drops a parenthesised URL and keeps the name", () => {
    const credit =
      "Michael Hays (https://www.flickr.com/photos/15154907@N06) — Flickr " +
      "(https://www.flickr.com/photos/15154907@N06/1753760108) via " +
      "Wikimedia Commons (https://commons.wikimedia.org/wiki/File%3AChicken_tikka_masala.jpg)";

    const out = stripUrls(credit);

    assert.ok(!out.includes("http"), "no URL survives");
    assert.ok(!out.includes("flickr.com"), "no host survives");
    assert.ok(out.includes("Michael Hays"), "the photographer's name survives");
    assert.ok(out.includes("Flickr"), "the source name survives");
    assert.ok(out.includes("Wikimedia Commons"), "the host name survives");
  });

  it("keeps a credit with no URL exactly as it was", () => {
    const credit = "Photograph by a member of the public, CC BY 4.0";
    assert.equal(stripUrls(credit), credit);
  });

  it("drops a bare URL that is not in parentheses", () => {
    const out = stripUrls("From https://example.com/photo.jpg");
    assert.ok(!out.includes("example.com"));
    assert.ok(out.includes("From"));
  });

  it("leaves no doubled separator behind", () => {
    const out = stripUrls(
      "Michael Hays (https://example.com/a) — Wikimedia (https://example.com/b)",
    );
    assert.ok(!out.includes("— —"), "the em dash is not doubled");
    assert.ok(!/\s{2,}/.test(out), "no run of whitespace is left behind");
  });

  it("is empty-safe and idempotent", () => {
    assert.equal(stripUrls(""), "");
    const once = stripUrls("A (https://example.com) — B");
    assert.equal(stripUrls(once), once);
  });

  it("leaves the caption short enough for a phone", () => {
    // The real defect: this credit was 240 characters and 553px wide at
    // a 390px viewport. The names alone are what a reader needs.
    const credit =
      "Michael Hays (https://www.flickr.com/photos/15154907@N06) — Flickr " +
      "(https://www.flickr.com/photos/15154907@N06/1753760108) via " +
      "Wikimedia Commons (https://commons.wikimedia.org/wiki/File%3AChicken_tikka_masala_%28cropped%29.jpg)";
    const out = stripUrls(credit);
    assert.ok(out.length < 100, `the credit is ${out.length} characters`);
    assert.ok(out.length < credit.length / 2);
  });
});

describe("creditAlreadyNamesLicence — the licence is said ONCE", () => {
  it("sees the same licence written two ways", () => {
    // The real case: the caption read
    //   "Dieter Mueller via Wikimedia Commons, CC BY-SA 3.0  CC-BY-SA-3.0"
    assert.equal(
      creditAlreadyNamesLicence(
        "Dieter Mueller via Wikimedia Commons, CC BY-SA 3.0",
        "CC-BY-SA-3.0",
      ),
      true,
    );
  });

  it("does NOT treat a version-less credit as naming a versioned licence", () => {
    // "CC BY-SA" is not "CC BY-SA 3.0". A credit that names the
    // licence but not its VERSION has not named this licence, so the
    // licence field still has something to say.
    assert.equal(
      creditAlreadyNamesLicence("Photograph, CC BY-SA", "CC BY-SA 3.0"),
      false,
    );
  });

  it("does NOT confuse two different licences", () => {
    assert.equal(
      creditAlreadyNamesLicence("Photograph, CC BY 4.0", "CC-BY-SA-3.0"),
      false,
    );
    assert.equal(
      creditAlreadyNamesLicence("Photograph, CC BY-SA 4.0", "CC-BY-SA-3.0"),
      false,
    );
  });

  it("does not mistake one licence for a longer one", () => {
    // "ccby" is a prefix of "ccbysa30" -- but "CC BY" is not
    // "CC BY-SA", so a substring test on the raw text would be wrong
    // in the other direction.
    assert.equal(
      creditAlreadyNamesLicence("Photograph, CC BY", "CC-BY-SA-3.0"),
      false,
    );
  });

  it("is empty-safe", () => {
    assert.equal(creditAlreadyNamesLicence(null, "CC-BY-SA-3.0"), false);
    assert.equal(creditAlreadyNamesLicence("Some credit", null), false);
    assert.equal(creditAlreadyNamesLicence(null, null), false);
    assert.equal(creditAlreadyNamesLicence("", ""), false);
  });
});
