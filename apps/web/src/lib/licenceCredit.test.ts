import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { licenceCreditFor, licenceLabel } from "./licenceCredit.ts";

describe("licenceLabel — the licence name from a URI", () => {
  it("names a CC BY-SA licence with its version", () => {
    assert.equal(
      licenceLabel("https://creativecommons.org/licenses/by-sa/3.0/"),
      "CC BY-SA 3.0",
    );
  });

  it("names a CC BY licence with its version", () => {
    assert.equal(
      licenceLabel("https://creativecommons.org/licenses/by/4.0/"),
      "CC BY 4.0",
    );
  });

  it("keeps NC and ND in the name", () => {
    assert.equal(
      licenceLabel("https://creativecommons.org/licenses/by-nc-sa/4.0/"),
      "CC BY-NC-SA 4.0",
    );
    assert.equal(
      licenceLabel("https://creativecommons.org/licenses/by-nd/3.0/"),
      "CC BY-ND 3.0",
    );
  });

  it("names the Public Domain Mark and CC0", () => {
    assert.equal(
      licenceLabel("https://creativecommons.org/publicdomain/mark/1.0/"),
      "Public Domain Mark 1.0",
    );
    assert.equal(
      licenceLabel("https://creativecommons.org/publicdomain/zero/1.0/"),
      "CC0 1.0",
    );
  });

  it("tolerates a missing trailing slash", () => {
    assert.equal(
      licenceLabel("https://creativecommons.org/licenses/by-sa/3.0"),
      "CC BY-SA 3.0",
    );
  });
});

describe("licenceCreditFor — the credit next to the image", () => {
  it("returns null for a cover photograph (not a scan)", () => {
    assert.equal(licenceCreditFor({}), null);
    assert.equal(
      licenceCreditFor({
        rightsStatement: null,
        rightsCredit: null,
        sourceUrl: null,
        holdingInstitution: null,
      }),
      null,
    );
  });

  it("returns null when only the free-text credit is present", () => {
    // A cover has a `credit` and a `license` label but no rights statement.
    assert.equal(licenceCreditFor({ rightsCredit: "Some photographer" }), null);
  });

  it("builds the credit and the licence link from a scan", () => {
    const out = licenceCreditFor({
      rightsStatement: "https://creativecommons.org/licenses/by-sa/3.0/",
      rightsCredit:
        "Portrait of a woman preparing nasi goreng, P. Massaro, 1930s, Wereldmuseum Amsterdam",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
      holdingInstitution: "Wereldmuseum Amsterdam",
    });
    assert.ok(out);
    assert.equal(
      out?.licenceUrl,
      "https://creativecommons.org/licenses/by-sa/3.0/",
    );
    assert.equal(out?.licenceLabel, "CC BY-SA 3.0");
    assert.equal(out?.holdingInstitution, "Wereldmuseum Amsterdam");
    assert.equal(
      out?.sourceUrl,
      "https://commons.wikimedia.org/wiki/File:Example.jpg",
    );
  });

  it("falls back to the holding institution when there is no credit line", () => {
    const out = licenceCreditFor({
      rightsStatement: "https://creativecommons.org/publicdomain/mark/1.0/",
      holdingInstitution: "Wereldmuseum Amsterdam",
    });
    assert.equal(out?.credit, "Wereldmuseum Amsterdam");
  });
});
