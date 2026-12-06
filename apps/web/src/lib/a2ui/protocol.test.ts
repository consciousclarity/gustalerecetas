import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parseExploreUrlParams,
  parseSseEnvelope,
  resolvePointer,
} from "./protocol.ts";

describe("A2UI web protocol helpers", () => {
  it("resolves nested @path JSON pointers safely and returns undefined for missing paths", () => {
    const model = {
      dishes: {
        laksa: { name: "Laksa", family: "Noodle Soup" },
      },
      verdict: { overallKind: "parallel" },
    };

    assert.equal(
      resolvePointer(model, { "@path": "/dishes/laksa/name" }),
      "Laksa",
    );
    assert.equal(
      resolvePointer(model, { "@path": "/verdict/overallKind" }),
      "parallel",
    );
    assert.equal(
      resolvePointer(model, { "@path": "/dishes/unknown/name" }),
      undefined,
    );
    assert.equal(resolvePointer(model, "Literal string"), "Literal string");
  });

  it("parses SSE data frames and ignores empty/comment keepalive frames", () => {
    assert.equal(parseSseEnvelope(": keepalive"), null);
    assert.equal(parseSseEnvelope("   "), null);

    const parsed = parseSseEnvelope(
      'data: {"done":{"surfaceId":"explore-main","plannerMode":"deterministic"}}',
    );
    assert.deepEqual(parsed, {
      done: { surfaceId: "explore-main", plannerMode: "deterministic" },
    });
  });

  it("parses and caps ?dishes= URL params to 4 unique slugs", () => {
    const parsed = parseExploreUrlParams(
      "?dishes=laksa,tom-yum,laksa,chongqing-hot-pot,pho-vietnamese,bouillabaisse&sourced=1&q=broths",
    );
    assert.deepEqual(parsed, {
      slugs: ["laksa", "tom-yum", "chongqing-hot-pot", "pho-vietnamese"],
      onlySourced: true,
      query: "broths",
    });
  });
});
