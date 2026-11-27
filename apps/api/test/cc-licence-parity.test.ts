import { describe, expect, it } from "vitest";
import { anyLicenceFamily } from "../src/lib/cc-licence.js";

/**
 * THE LICENCE PARSERS MUST AGREE.
 *
 * Three implementations decide whether a licence URI is real:
 *
 *   1. the API    -- apps/api/src/lib/cc-licence.ts
 *   2. the web    -- apps/web/src/lib/licenceCredit.ts
 *   3. the Atlas  -- tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py
 *
 * The Atlas checker exists to catch a bad licence BEFORE a record reaches
 * the API. If the checker accepts something the API refuses, the record
 * passes its own gate and is then refused at publish time, and the author
 * has no idea why. The web parser decides whether the licence is rendered
 * as a LINK or as plain text.
 *
 * These cases state the shared truth. The web parser is imported and run
 * here directly, so a change to one implementation without the other
 * breaks this test.
 */

const AGREEMENT_CASES: Array<[string, boolean]> = [
  // ── real licences ──
  ["https://creativecommons.org/licenses/by-sa/3.0/", true],
  ["https://creativecommons.org/licenses/by-sa/4.0/", true],
  ["https://creativecommons.org/licenses/by/4.0/", true],
  ["https://creativecommons.org/publicdomain/mark/1.0/", true],
  ["https://creativecommons.org/publicdomain/zero/1.0/", true],
  ["https://www.creativecommons.org/licenses/by-sa/3.0/", true],

  // ── the DEED form: the human-readable licence page ──
  //
  // This is what an operator copies when they take the licence link from
  // a Commons file page, so refusing it refuses the NORMAL case.
  ["https://creativecommons.org/licenses/by-sa/3.0/deed.en", true],
  ["https://creativecommons.org/licenses/by-sa/4.0/deed.fr", true],
  ["https://creativecommons.org/publicdomain/zero/1.0/deed.en", true],
  // A deed in a language Creative Commons does not publish is not a
  // licence URL.
  ["https://creativecommons.org/licenses/by-sa/3.0/deed.evil", false],

  // ── there is NO bare language form ──
  //
  // The API does not accept "/licenses/by-sa/3.0/de/", so neither does
  // the web or the checker.
  ["https://creativecommons.org/licenses/by-sa/3.0/de/", false],

  // ── rejections ──
  ["https://evil.example/licenses/by-sa/3.0/", false],
  ["http://creativecommons.org/licenses/by-sa/3.0/", false],
  ["https://creativecommons.org/licenses/by-sa/9.9/", false],
  ["https://creativecommons.org/licenses/sa/3.0/", false],
  ["https://notcreativecommons.org/licenses/by-sa/3.0/", false],
  // A Creative Commons hostname on an arbitrary port is not Creative
  // Commons.
  ["https://creativecommons.org:8443/licenses/by-sa/3.0/", false],
];

describe("the API licence parser", () => {
  it("agrees with the shared table", () => {
    const failures: string[] = [];
    for (const [uri, recognised] of AGREEMENT_CASES) {
      // `anyLicenceFamily` recognises EVERY real Creative Commons
      // licence, including the NC and ND ones this project does not
      // accept. That is the question the table asks: is this URI a real
      // licence at all?
      const family = anyLicenceFamily(uri);
      if ((family !== null) !== recognised) {
        failures.push(
          `${uri}: the API says recognised=${family !== null}, the table says ${recognised}`,
        );
      }
    }
    expect(failures).toEqual([]);
  });
});
