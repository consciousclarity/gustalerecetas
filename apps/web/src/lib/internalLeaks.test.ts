import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { internalLeakIn } from "../../scripts/internal-leaks.mjs";

const PROPS =
  '<astro-island props="{&quot;places&quot;:[1,[[0,{&quot;name&quot;:[0,&quot;France&quot;],&quot;relationship&quot;:[0,&quot;historical_emergence&quot;],&quot;status&quot;:[0,&quot;evidenced&quot;]}]]]}"></astro-island>';

describe("internalLeakIn", () => {
  it("lets the relationship type through as a value in island props", () => {
    assert.equal(internalLeakIn(PROPS), null);
  });

  it("still finds the word when a reader would see it", () => {
    assert.equal(
      internalLeakIn(`${PROPS}<p>France: historical_emergence</p>`),
      "historical_emergence",
    );
  });

  it("still finds the note of the legacy import, in text and in props", () => {
    const note =
      "It is not promoted to historical_emergence because no qualifying source supports that specific claim.";
    assert.equal(internalLeakIn(`<p>${note}</p>`), "historical_emergence");
    assert.equal(
      internalLeakIn(
        `<astro-island props="{&quot;explanation&quot;:[0,&quot;${note}&quot;]}">`,
      ),
      "historical_emergence",
    );
  });

  it("still finds every other internal word", () => {
    for (const term of ["origin_geo_id", "legacy_value", "DISCOVERY DATA"]) {
      assert.equal(internalLeakIn(`${PROPS}<p>${term}</p>`), term);
    }
  });
});
