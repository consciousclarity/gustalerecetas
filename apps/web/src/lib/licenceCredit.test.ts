import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPublishableLicenceUri, licenceCreditFor } from "./licenceCredit.ts";

const INSTITUTION = "Wereldmuseum Amsterdam (formerly Tropenmuseum)";
const BY_SA = "https://creativecommons.org/licenses/by-sa/3.0/";

describe("licenceCreditFor — the licence link is SAFE", () => {
  it("refuses to link a javascript: licence URI", () => {
    const r = licenceCreditFor({
      rightsStatement: "javascript:alert(1)",
      holdingInstitution: "Wereldmuseum Amsterdam",
      rightsCredit: "A photograph",
    });
    assert.ok(r);
    assert.equal(r.licenceUrl, null, "a javascript: URI must never be a link");
    assert.equal(r.licenceLabel, "javascript:alert(1)");
  });

  it("refuses to link a licence URI on another host", () => {
    const r = licenceCreditFor({
      rightsStatement: "https://evil.example/licenses/by-sa/3.0/",
      holdingInstitution: "Wereldmuseum Amsterdam",
      rightsCredit: "A photograph",
    });
    assert.ok(r);
    assert.equal(r.licenceUrl, null, "only creativecommons.org may be linked");
  });

  it("refuses to link a licence URI that does not exist", () => {
    const r = licenceCreditFor({
      rightsStatement: "https://creativecommons.org/licenses/by-sa/9.9/",
      holdingInstitution: "Wereldmuseum Amsterdam",
      rightsCredit: "A photograph",
    });
    assert.ok(r);
    assert.equal(r.licenceUrl, null);
  });

  it("refuses to link a licence URI over http", () => {
    const r = licenceCreditFor({
      rightsStatement: "http://creativecommons.org/licenses/by-sa/3.0/",
      holdingInstitution: "Wereldmuseum Amsterdam",
      rightsCredit: "A photograph",
    });
    assert.ok(r);
    assert.equal(r.licenceUrl, null);
  });

  it("refuses to link a javascript: source URL", () => {
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      sourceUrl: "javascript:alert(1)",
      holdingInstitution: "Wereldmuseum Amsterdam",
      rightsCredit: "A photograph",
    });
    assert.ok(r);
    assert.equal(
      r.sourceUrl,
      null,
      "a javascript: source must never be a link",
    );
  });

  it("links a real licence", () => {
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: "Wereldmuseum Amsterdam",
      rightsCredit: "A photograph",
    });
    assert.ok(r);
    assert.equal(r.licenceUrl, BY_SA);
  });
});

describe("licenceCreditFor — the institution is named EXACTLY", () => {
  it("does not let a SUBSTRING of the institution name suppress it", () => {
    // "Van Gogh Museum" has the head word "van". A credit naming "Evan"
    // or "Savanna" used to suppress the institution, because the match
    // was a plain substring test.
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: "Van Gogh Museum",
      rightsCredit: "Photograph by Evan Wright, 1953",
    });
    assert.ok(r);
    assert.match(r.credit, /Van Gogh Museum/);
  });

  it("does not let a place name suppress a PLACE-HEADED institution", () => {
    // "Amsterdam Museum" has the significant words ["amsterdam"]. The
    // place list used to apply only to the LATER words, so the head word
    // "amsterdam" was enough to suppress the institution.
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: "Amsterdam Museum",
      rightsCredit: "Photograph taken in Amsterdam, 1960",
    });
    assert.ok(r);
    assert.match(r.credit, /Amsterdam Museum/);
  });

  it("does not let a PLACE-HEADED institution be suppressed at all", () => {
    // The institution name IS a place name. Nothing in the credit can
    // prove it names the institution, so it is always appended.
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: "Amsterdam Museum",
      rightsCredit: "A photograph from 1960",
    });
    assert.ok(r);
    assert.match(r.credit, /Amsterdam Museum/);
  });

  it("matches an accented institution name", () => {
    // "Musée d'Orsay" used to be split into ["mus", "orsay"], so the head
    // word "mus" matched "museum". Accents are folded and words are kept
    // whole.
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: "Musée d'Orsay",
      rightsCredit: "Photograph, Musée d'Orsay, Paris",
    });
    assert.ok(r);
    // The institution is already named, so it is not appended twice.
    assert.equal(r.credit, "Photograph, Musée d'Orsay, Paris");
  });

  it('does not let the word "museum" satisfy a generic institution', () => {
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: "Het Scheepvaartmuseum",
      rightsCredit: "Photograph, Museum Boijmans",
    });
    assert.ok(r);
    assert.match(r.credit, /Het Scheepvaartmuseum/);
  });
});

describe("licenceCreditFor — the institution is always named", () => {
  it("appends the institution when the credit does not mention it", () => {
    const c = licenceCreditFor({
      rightsStatement: BY_SA,
      rightsCredit:
        "Portrait of a woman preparing nasi goreng in the kitchen, 1969",
      holdingInstitution: INSTITUTION,
    });
    assert.ok(c);
    assert.match(c.credit, /Wereldmuseum Amsterdam/);
  });

  it("does NOT append the institution twice when the credit already names it", () => {
    const c = licenceCreditFor({
      rightsStatement: BY_SA,
      rightsCredit: `Portrait of a woman preparing nasi goreng in the kitchen, 1969, ${INSTITUTION}`,
      holdingInstitution: INSTITUTION,
    });
    assert.ok(c);
    const occurrences = c.credit.split("Wereldmuseum Amsterdam").length - 1;
    assert.equal(
      occurrences,
      1,
      `expected exactly one mention, got ${c.credit}`,
    );
  });

  it("appends the holding institution when the credit names only the FORMER name", () => {
    // "Tropenmuseum" is the museum's former name. A credit naming it has
    // not named the HOLDING INSTITUTION -- Wereldmuseum Amsterdam -- so the
    // full name is appended. The licence requires attribution to the
    // current holder, and the record names it.
    const c = licenceCreditFor({
      rightsStatement: BY_SA,
      rightsCredit:
        "Portrait of a woman preparing nasi goreng in the kitchen, 1969, Tropenmuseum",
      holdingInstitution: INSTITUTION,
    });
    assert.ok(c);
    assert.ok(
      c.credit.includes(INSTITUTION),
      `the full holding institution must be shown, got ${c.credit}`,
    );
  });

  it("does NOT let a bare place name suppress the holding institution", () => {
    // "Amsterdam" is a city, not the archive. A credit that happens to say
    // "Amsterdam" has still not named Wereldmuseum, so the institution must
    // still be appended.
    const c = licenceCreditFor({
      rightsStatement: BY_SA,
      rightsCredit:
        "Portrait of a woman preparing nasi goreng in the kitchen, Amsterdam, 1969",
      holdingInstitution: INSTITUTION,
    });
    assert.ok(c);
    assert.match(c.credit, /Wereldmuseum Amsterdam/);
  });

  it("does NOT suppress an institution whose name is only stop words", () => {
    const c = licenceCreditFor({
      rightsStatement: BY_SA,
      rightsCredit:
        "Portrait of a woman preparing nasi goreng in the kitchen, 1969",
      holdingInstitution: "The Museum",
    });
    assert.ok(c);
    assert.match(c.credit, /The Museum/);
  });

  it("falls back to the institution alone when there is no credit line", () => {
    const c = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: INSTITUTION,
    });
    assert.ok(c);
    assert.equal(c.credit, INSTITUTION);
  });

  it("returns null for a row with no rights statement", () => {
    assert.equal(
      licenceCreditFor({
        rightsCredit: "some photo",
        holdingInstitution: INSTITUTION,
      }),
      null,
    );
  });

  it("produces a clickable CC licence label and URL", () => {
    const c = licenceCreditFor({ rightsStatement: BY_SA, rightsCredit: "x" });
    assert.ok(c);
    assert.equal(c.licenceLabel, "CC BY-SA 3.0");
    assert.equal(c.licenceUrl, BY_SA);
  });
});

/**
 * THE LICENCE PARSERS MUST AGREE.
 *
 * The API (apps/api/src/lib/cc-licence.ts) and the Atlas checker
 * (tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py) decide
 * whether a licence URI is real. This one decides whether the licence is
 * rendered as a LINK or as plain text.
 *
 * The cases below are the SAME table the API asserts in
 * apps/api/test/cc-licence-parity.test.ts and the Atlas checker asserts in
 * test-check-atlas-rights.py. If one implementation changes without the
 * others, one of the three tests fails.
 */
describe("the licence parsers must agree", () => {
  const AGREEMENT_CASES: Array<[string, boolean]> = [
    // real licences
    ["https://creativecommons.org/licenses/by-sa/3.0/", true],
    ["https://creativecommons.org/licenses/by-sa/4.0/", true],
    ["https://creativecommons.org/licenses/by/4.0/", true],
    ["https://creativecommons.org/publicdomain/mark/1.0/", true],
    ["https://creativecommons.org/publicdomain/zero/1.0/", true],
    ["https://www.creativecommons.org/licenses/by-sa/3.0/", true],
    // the DEED form: the human-readable licence page
    ["https://creativecommons.org/licenses/by-sa/3.0/deed.en", true],
    ["https://creativecommons.org/licenses/by-sa/4.0/deed.fr", true],
    ["https://creativecommons.org/publicdomain/zero/1.0/deed.en", true],
    // a deed in a language Creative Commons does not publish
    ["https://creativecommons.org/licenses/by-sa/3.0/deed.evil", false],
    // there is NO bare language form
    ["https://creativecommons.org/licenses/by-sa/3.0/de/", false],
    // rejections
    ["https://evil.example/licenses/by-sa/3.0/", false],
    ["http://creativecommons.org/licenses/by-sa/3.0/", false],
    ["https://creativecommons.org/licenses/by-sa/9.9/", false],
    ["https://creativecommons.org/licenses/sa/3.0/", false],
    ["https://notcreativecommons.org/licenses/by-sa/3.0/", false],
    ["https://creativecommons.org:8443/licenses/by-sa/3.0/", false],
  ];

  it("the web parser recognises exactly the real licences", () => {
    const failures: string[] = [];
    for (const [uri, recognised] of AGREEMENT_CASES) {
      const actual = isPublishableLicenceUri(uri);
      if (actual !== recognised) {
        failures.push(
          `${uri}: the web says ${actual}, the table says ${recognised}`,
        );
      }
    }
    assert.deepEqual(failures, []);
  });
});

/**
 * A surname or a common word in the CREDIT must not suppress the
 * institution.
 *
 * These were real bugs, each of which dropped the holding institution
 * from the visible attribution:
 */
describe("licenceCreditFor — a credit word that only coincides", () => {
  it("does not let a photographer's surname suppress the institution", () => {
    // "Smith" appears in the institution's name ("Smith Maritime
    // Museum") but here it is the PHOTOGRAPHER. The institution must
    // still be shown.
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: "Smith Maritime Museum",
      rightsCredit: "Photograph by Jane Smith",
    });
    assert.ok(r);
    assert.ok(
      r.credit.includes("Smith Maritime Museum"),
      `the institution must survive a coincidental surname, got: ${r.credit}`,
    );
  });

  it("does not let a common adjective suppress the institution", () => {
    // "maritime" is an ordinary adjective that appears in the name.
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: "Smith Maritime Museum",
      rightsCredit: "A maritime scene",
    });
    assert.ok(r);
    assert.ok(
      r.credit.includes("Smith Maritime Museum"),
      `the institution must survive a common adjective, got: ${r.credit}`,
    );
  });

  it("still recognises a credit that names the institution outright", () => {
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: "Smith Maritime Museum",
      rightsCredit: "Photograph by Jane Smith, Smith Maritime Museum",
    });
    assert.ok(r);
    // The institution is named once, not twice.
    const occurrences = r.credit.split("Smith Maritime Museum").length - 1;
    assert.equal(
      occurrences,
      1,
      `the institution must appear exactly once, got: ${r.credit}`,
    );
  });

  it("does not repeat the institution when the credit already names it", () => {
    // The real s18 credit names the institution's own name. The
    // institution must not be appended a second time.
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: INSTITUTION,
      rightsCredit:
        "Photograph by P. Massaro, 1969, TMnr 20000280, Wereldmuseum Amsterdam, CC BY-SA 3.0",
    });
    assert.ok(r);
    const occurrences = r.credit.split("Wereldmuseum Amsterdam").length - 1;
    assert.equal(
      occurrences,
      1,
      `the institution must appear exactly once, got: ${r.credit}`,
    );
  });

  it("appends the FULL institution when the credit names only a part of it", () => {
    // "Tropenmuseum" is a distinctive word of the institution, but a
    // reader must still see the institution the record names -- and the
    // record names "Wereldmuseum Amsterdam (formerly Tropenmuseum)".
    //
    // The visible attribution has to carry the HOLDING INSTITUTION. A
    // credit that says only "Tropenmuseum" names the museum's former
    // self; the current holder is the attribution that the licence
    // requires.
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: INSTITUTION,
      rightsCredit: "Photograph from the Tropenmuseum collection",
    });
    assert.ok(r);
    assert.ok(
      r.credit.includes(INSTITUTION),
      `the full institution must be shown, got: ${r.credit}`,
    );
  });
});

describe("licenceCreditFor — the declarations are shown", () => {
  it("shows the transformation that was applied", () => {
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: INSTITUTION,
      rightsCredit: "Photograph by P. Massaro, 1969",
      rightsTransformations: "resize",
    });
    assert.ok(r);
    assert.equal(r.transformationsLabel, "resized");
  });

  it("shows 'unchanged' when the bytes were republished unchanged", () => {
    // "none" is a POSITIVE claim about the derivative, and on a BY-SA
    // scan it is the claim the licence depends on. Hiding it would
    // leave a reader unable to tell "we did not touch it" from "we
    // did not say".
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: INSTITUTION,
      rightsCredit: "Photograph by P. Massaro, 1969",
      rightsTransformations: "none",
    });
    assert.ok(r);
    assert.equal(r.transformationsLabel, "unchanged");
  });

  it("says nothing about a transformation that was never declared", () => {
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: INSTITUTION,
      rightsCredit: "Photograph by P. Massaro, 1969",
    });
    assert.ok(r);
    assert.equal(r.transformationsLabel, null);
  });

  it("shows the share-alike obligation in the words it was recorded in", () => {
    // The column holds the OBLIGATION, in the words that have to
    // travel with the image.
    const obligation =
      "This image is licensed under CC BY-SA 3.0. Share alike: any adapted image must be licensed under the same terms.";
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: INSTITUTION,
      rightsCredit: "Photograph by P. Massaro, 1969",
      rightsShareAlike: obligation,
    });
    assert.ok(r);
    assert.equal(r.shareAlike, obligation);
  });

  it("expands the boolean shorthand into the standard sentence", () => {
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: INSTITUTION,
      rightsCredit: "Photograph by P. Massaro, 1969",
      rightsShareAlike: "true",
    });
    assert.ok(r);
    assert.ok(r.shareAlike);
    assert.match(r.shareAlike, /same terms/);
  });

  it("claims no obligation when the record says there is none", () => {
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: INSTITUTION,
      rightsCredit: "Photograph by P. Massaro, 1969",
      rightsShareAlike: "false",
    });
    assert.ok(r);
    assert.equal(r.shareAlike, null);
  });

  it("says nothing about a share-alike obligation that was never declared", () => {
    const r = licenceCreditFor({
      rightsStatement: BY_SA,
      holdingInstitution: INSTITUTION,
      rightsCredit: "Photograph by P. Massaro, 1969",
    });
    assert.ok(r);
    assert.equal(r.shareAlike, null);
  });
});
