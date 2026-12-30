import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  adminDishHref,
  adminDraftHref,
  slugFromSearch,
} from "./adminDishHref.ts";

describe("adminDishHref", () => {
  it("sends a published dish to its own page", () => {
    assert.equal(
      adminDishHref("pizza-margherita", "published"),
      "/admin/dishes/pizza-margherita",
    );
  });

  it("sends a draft and an archived dish to the page that exists", () => {
    for (const status of ["draft", "archived"]) {
      assert.equal(
        adminDishHref("kurume-ramen", status),
        "/admin/draft/?slug=kurume-ramen",
      );
    }
  });
});

describe("slugFromSearch", () => {
  it("reads back what adminDraftHref wrote", () => {
    const href = adminDraftHref("kurume-ramen");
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
