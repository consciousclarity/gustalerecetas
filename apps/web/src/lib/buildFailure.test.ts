import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildAbort, isApiNotFound } from "./buildFailure.ts";

describe("isApiNotFound", () => {
  it("is true only for a 404", () => {
    assert.equal(isApiNotFound({ status: 404 }), true);
  });

  it("is false for a 500", () => {
    assert.equal(isApiNotFound({ status: 500 }), false);
  });

  it("is false for a 400", () => {
    assert.equal(isApiNotFound({ status: 400 }), false);
  });

  it("is false for a plain Error", () => {
    assert.equal(isApiNotFound(new Error("boom")), false);
  });

  it("is false for null and undefined", () => {
    assert.equal(isApiNotFound(null), false);
    assert.equal(isApiNotFound(undefined), false);
  });

  it("is false for a string", () => {
    assert.equal(isApiNotFound("404"), false);
  });
});

describe("buildAbort", () => {
  it("names what failed and says why the build stops", () => {
    const err = buildAbort(
      "GET /api/dishes/nasi-goreng",
      new Error("column media.rights_transformations does not exist"),
    );
    assert.match(err.message, /\[build aborted\]/);
    assert.match(err.message, /GET \/api\/dishes\/nasi-goreng/);
    assert.match(
      err.message,
      /column media\.rights_transformations does not exist/,
    );
    // The message must say what the alternative would have been, because
    // the log is what a future reader has.
    assert.match(err.message, /not-found page/);
    assert.match(err.message, /HTTP 200/);
  });

  it("keeps the original error as the cause", () => {
    const original = new Error("upstream");
    const err = buildAbort("the published-dish list", original);
    assert.equal(err.cause, original);
  });

  it("survives a non-Error rejection", () => {
    const err = buildAbort("the published-dish list", "a bare string");
    assert.match(err.message, /a bare string/);
  });
});
