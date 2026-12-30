import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adminDishHref, slugFromSearch } from "./adminDishHref.ts";

describe("adminDishHref", () => {
  it("is one page for every dish, whatever its state", () => {
    // No status in the signature: a link that depends on it breaks the
    // moment a draft is published, until the next build.
    assert.equal(
      adminDishHref("kurume-ramen"),
      "/admin/dish/?slug=kurume-ramen",
    );
    assert.equal(adminDishHref.length, 1);
  });
});

describe("slugFromSearch", () => {
  it("reads back what adminDishHref wrote", () => {
    const href = adminDishHref("kurume-ramen");
    assert.equal(slugFromSearch(href.slice(href.indexOf("?"))), "kurume-ramen");
  });

  it("refuses anything that is not a slug", () => {
    for (const search of [
      "",
      "?slug=",
      "?slug=../admin/stats",
      "?slug=a%2Fb",
      "?slug=Kurume",
      "?slug=%3Cb%3E",
      `?slug=${"a".repeat(201)}`,
    ]) {
      assert.equal(slugFromSearch(search), null, search);
    }
  });
});
