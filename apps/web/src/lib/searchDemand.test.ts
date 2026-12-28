import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mayCount, offersRequest, SearchReporter } from "./searchDemand.ts";

function reporter() {
  const sent: string[] = [];
  return { sent, r: new SearchReporter((q) => sent.push(q), 1000) };
}

describe("SearchReporter", () => {
  it("sends the finished word, not its beginnings", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { sent, r } = reporter();
    for (const q of ["las", "lasag", "lasagna"]) {
      r.typed(q);
      r.settled(q);
      t.mock.timers.tick(300);
    }
    assert.deepEqual(sent, []);
    t.mock.timers.tick(1000);
    assert.deepEqual(sent, ["lasagna"]);
  });

  it("does not count the letters while a word is deleted", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { sent, r } = reporter();
    r.settled("lasagna");
    for (const q of ["lasagn", "lasa", "la", ""]) {
      r.typed(q);
      r.settled(q);
      t.mock.timers.tick(300);
    }
    t.mock.timers.tick(5000);
    assert.deepEqual(sent, ["lasagna"]);
  });

  it("counts the first word when the reader starts another", () => {
    const { sent, r } = reporter();
    r.settled("sushi");
    r.typed("pho");
    assert.deepEqual(sent, ["sushi"]);
    r.settled("pho");
    r.flush();
    assert.deepEqual(sent, ["sushi", "pho"]);
  });

  it("counts at once when a result is opened, and only once", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { sent, r } = reporter();
    r.settled("Ramen ");
    r.flush();
    r.flush();
    r.settled("ramen");
    t.mock.timers.tick(5000);
    assert.deepEqual(sent, ["ramen"]);
  });
});

describe("mayCount", () => {
  it("respects a browser that asks not to be tracked", () => {
    assert.equal(mayCount({}), true);
    assert.equal(mayCount({ globalPrivacyControl: true }), false);
    assert.equal(mayCount({ doNotTrack: "1" }), false);
    assert.equal(mayCount(null), false);
  });
});

describe("offersRequest", () => {
  it("offers only when the server said that nothing fits", () => {
    assert.equal(offersRequest("none"), true);
    assert.equal(offersRequest("weak"), true);
    assert.equal(offersRequest("good"), false);
    assert.equal(offersRequest(undefined), false);
  });
});
