import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type DemandRow,
  demandAsText,
  outcomeText,
} from "./searchDemandList.ts";

const row = (extra: Partial<DemandRow>): DemandRow => ({
  term: "lasagna",
  searches: 4,
  requests: 2,
  days: 3,
  lastDay: "2026-12-28",
  locales: ["de", "en"],
  outcome: "weak",
  dishSlug: null,
  dishStatus: null,
  ...extra,
});

describe("outcomeText", () => {
  it("says what the reader got", () => {
    assert.equal(outcomeText(row({})), "Only similar names");
    assert.equal(outcomeText(row({ outcome: "none" })), "Nothing");
  });

  it("tells a missing dish from one we have by now", () => {
    const known = { dishSlug: "lasagne", dishStatus: "published" };
    assert.equal(outcomeText(row(known)), "We have it now");
    assert.equal(
      outcomeText(row({ ...known, dishStatus: "draft" })),
      "A draft exists",
    );
  });
});

describe("demandAsText", () => {
  it("writes one line per word", () => {
    assert.equal(
      demandAsText([
        row({}),
        row({ term: "roti", dishSlug: "roti", dishStatus: "draft" }),
      ]),
      "lasagna (asked 2, searched 4, de/en)\nroti (asked 2, searched 4, de/en, draft: roti)",
    );
  });
});
