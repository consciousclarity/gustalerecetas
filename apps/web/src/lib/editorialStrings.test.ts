import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ABOUT_SABI,
  ABOUT_TITLE,
  CONTRIBUTE_SABI,
  CONTRIBUTE_STEPS,
  NOT_FOUND_SABI,
  NOT_FOUND_TITLE,
  SABI_WILL_SAY,
  SABI_WONT_SAY,
} from "./editorialStrings.ts";

describe("editorialStrings — WP-V4 Step 7 contracts", () => {
  it("keeps Sabi lines within SABI.md rules (<= 25 words, no exclamation marks)", () => {
    for (const line of [ABOUT_SABI, CONTRIBUTE_SABI, NOT_FOUND_SABI]) {
      assert.ok(!line.includes("!"), `Sabi line must not use !: ${line}`);
      const words = line.trim().split(/\s+/).length;
      assert.ok(words <= 25, `Sabi line too long (${words} words): ${line}`);
    }
  });

  it("matches PAGES.md headlines and copy", () => {
    assert.equal(ABOUT_TITLE, "An atlas that shows its working.");
    assert.equal(NOT_FOUND_TITLE, "This page isn't on the map.");
    assert.equal(
      NOT_FOUND_SABI,
      "I flew too far. Let's go back to somewhere we know.",
    );
    assert.equal(CONTRIBUTE_STEPS.length, 3);
    assert.ok(SABI_WILL_SAY.length >= 3);
    assert.ok(SABI_WONT_SAY.length >= 3);
  });
});
