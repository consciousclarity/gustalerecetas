import { describe, expect, it } from "vitest";
import { readKitchenTested } from "../src/lib/recipes/kitchenTested.js";

describe("readKitchenTested (recipe style v3, D7)", () => {
  it("reads a recorded cook as cooked, without the cook's name", () => {
    expect(
      readKitchenTested({
        status: "cooked",
        cooked_by: "Alejandro",
        cooked_on: "2026-12-20",
      }),
    ).toEqual({ status: "cooked", cookedOn: "2026-12-20" });
  });

  it("reads everything else as not yet cooked: the label errs towards review", () => {
    for (const value of [
      null,
      undefined,
      "cooked",
      {},
      { status: "not_cooked" },
      { status: "cooked" },
      { status: "cooked", cooked_on: "2026-12-20" },
      { status: "cooked", cooked_by: "Alejandro" },
      { status: "cooked", cooked_by: " ", cooked_on: "2026-12-20" },
      { status: "cooked", cooked_by: "Alejandro", cooked_on: "soon" },
    ]) {
      expect(readKitchenTested(value)).toEqual({
        status: "not_cooked",
        cookedOn: null,
      });
    }
  });
});
