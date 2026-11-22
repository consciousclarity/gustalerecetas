/**
 * THE ATLAS'S CONNECTION KINDS — the tests.
 *
 * What these tests protect
 * ------------------------
 *
 * The atlas's legend used to teach FOUR kinds from the drawing
 * grammar — "Same family", "Resemblance", "Descent", "Migration" — and
 * the rest of the site taught THREE: "Associated with", "Resembles",
 * "Influenced".
 *
 * A reader who had read the home page's key met a second,
 * contradictory vocabulary on the atlas. These tests are the contract
 * that stops that coming back:
 *
 *   1. The legend's labels ARE the site's labels — the same strings
 *      `RelationshipKey` renders. A test asserts it, because a
 *      hand-kept copy of the wording is a copy that drifts.
 *
 *   2. The legend counts only the connections the map DRAWS. Family
 *      rows are 47 of the 82 live connections and the map draws none
 *      of them, so a legend that counted them would claim 82
 *      connections for a map that shows 35.
 *
 *   3. "Influenced" covers BOTH drawing groups — descent and
 *      migration — so switching it off takes both line styles with it.
 *
 *   4. A relation type nobody classified is in NO kind. The safe
 *      answer: an unclassified edge must never join a kind by
 *      accident.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  ATLAS_CONNECTION_KIND_LABELS,
  ATLAS_CONNECTION_KINDS,
  countAtlasConnectionKinds,
  drawingGroupsForKind,
  drawnAtlasConnectionKinds,
  NEVER_COUNTED_RELATION_TYPES,
  totalAtlasConnections,
} from "./atlas-connection-kinds.ts";
import { NEVER_DRAWN } from "./atlas-filters.ts";
import { publicRelationshipKind } from "./public-relationship.ts";
import {
  type RelationshipKind,
  relationshipKindFor,
} from "./relationship-grammar.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const COMPONENTS = join(HERE, "..", "components");

/**
 * The live breakdown, exactly as the API returns it.
 *
 * This is a FIXTURE of the live shape, not a guess: 82 connections, 47
 * of them family rows. It is written out here rather than fetched, so
 * the test is deterministic and so the number the legend claims is
 * pinned to a number somebody can check against the API.
 */
const LIVE_BY_RELATIONSHIP: Record<string, number> = {
  family: 47,
  "shared-ingredient": 2,
  "similar-serving": 7,
  similar_form: 14,
  similar_technique: 12,
};

describe("the atlas's connection kinds — the vocabulary", () => {
  it("teaches the SAME three kinds the rest of the site teaches", () => {
    assert.deepEqual(ATLAS_CONNECTION_KINDS, [
      "associated",
      "resembles",
      "influenced",
    ]);
  });

  it("names them the way the home page's key names them", () => {
    // The home page's key is `RelationshipKey.tsx`. These are the
    // strings it renders, read out of the component itself — so the
    // two cannot drift apart without one of the two tests failing.
    const key = readFileSync(join(COMPONENTS, "RelationshipKey.tsx"), "utf-8");
    for (const label of Object.values(ATLAS_CONNECTION_KIND_LABELS)) {
      assert.ok(
        key.includes(`"${label}"`),
        `the home page's key does not use the label "${label}"`,
      );
    }
  });

  it("does not use the retired four-kind vocabulary anywhere", () => {
    const retired = ["Same family", "Resemblance", "Descent", "Migration"];
    for (const label of Object.values(ATLAS_CONNECTION_KIND_LABELS)) {
      for (const old of retired) {
        assert.notEqual(
          label,
          old,
          `the atlas still teaches the retired kind "${old}"`,
        );
      }
    }
  });
});

describe("the atlas's connection kinds — the counts", () => {
  it("counts only the connections the map can actually show", () => {
    const counts = countAtlasConnectionKinds(LIVE_BY_RELATIONSHIP);

    // 14 + 12 + 7 + 2 = 35 resemblance connections.
    assert.equal(counts.get("resembles"), 35);

    // The live data has no descent and no migration rows at all.
    assert.equal(counts.get("influenced"), 0);

    // Family rows are 47 of the 82, and the map draws none of them,
    // so they are not counted under "associated" either.
    assert.equal(counts.get("associated"), 0);
  });

  it("never counts a family row, which the map refuses to draw", () => {
    assert.ok(NEVER_COUNTED_RELATION_TYPES.includes("family"));
    const counts = countAtlasConnectionKinds({ family: 47 });
    for (const count of counts.values()) {
      assert.equal(count, 0, "a family row was counted as a connection");
    }
  });

  it("names `family` as the one kind the atlas refuses to draw", () => {
    // The counting rule and the drawing rule must name the SAME kind.
    // If they drifted, the legend would count something the map never
    // draws.
    assert.equal(NEVER_DRAWN, "family");
    assert.equal(NEVER_COUNTED_RELATION_TYPES[0], NEVER_DRAWN);
  });

  it("adds up to the number of connections the map shows, not the API's count", () => {
    // The API's own count is 82. The legend's list reaches 35.
    const apiCount = Object.values(LIVE_BY_RELATIONSHIP).reduce(
      (a, b) => a + b,
      0,
    );
    assert.equal(apiCount, 82);
    assert.equal(totalAtlasConnections(LIVE_BY_RELATIONSHIP), 35);
  });

  it("lists only the kinds the map draws", () => {
    // "Associated with" has no lines on the map, so it is not in the
    // key. The legend is the map's key.
    assert.deepEqual(drawnAtlasConnectionKinds(LIVE_BY_RELATIONSHIP), [
      "resembles",
    ]);
  });

  it("does not count a relation type nobody classified", () => {
    const counts = countAtlasConnectionKinds({
      connection_proposed: 3,
      similar_form: 14,
    });
    // `connection_proposed` has no established direction, so it is
    // not a resemblance and not an influence.
    assert.equal(counts.get("resembles"), 14);
    assert.equal(counts.get("influenced"), 0);
    assert.equal(counts.get("associated"), 0);
  });
});

describe("the atlas's connection kinds — the drawing groups", () => {
  it("puts both descent and migration under `Influenced`", () => {
    const groups = drawingGroupsForKind("influenced");
    assert.ok(groups.includes("descent"));
    assert.ok(groups.includes("migration"));
  });

  it("puts the resemblance group under `Resembles`", () => {
    assert.deepEqual(drawingGroupsForKind("resembles"), ["likeness"]);
  });

  it("agrees with the drawing grammar for every known relation type", () => {
    // The mapping is derived from the vocabulary, not hand-written. If
    // a relation type is classified into a public kind, the grammar
    // must be able to draw it — otherwise the legend would offer a
    // switch for a line the map cannot draw.
    const types = [
      "similar_form",
      "similar_technique",
      "similar-serving",
      "shared-ingredient",
      "ancestor",
      "developed_from",
      "adapted_from",
      "influenced_by",
      "diaspora",
      "regional_variant_of",
    ];
    for (const type of types) {
      const kind = publicRelationshipKind(type);
      assert.ok(kind, `${type} is not classified`);
      const groups = drawingGroupsForKind(kind);
      assert.ok(
        groups.includes(relationshipKindFor(type)),
        `${type} is in the kind "${kind}" but not in any of its drawing groups`,
      );
    }
  });

  it("never puts a family row in a group the map draws", () => {
    // "Associated with" is the family's public name, and the family
    // group is the one the map refuses to draw. So the kind has NO
    // drawing group at all — which is why the legend does not list
    // it, and why the rail says it is not drawn as lines.
    const groups = drawingGroupsForKind("associated");
    assert.deepEqual(groups, []);
    // The array is narrowed to `never[]` by the assertion above, so
    // the membership check is made on the declared type.
    const drawn: RelationshipKind[] = groups;
    assert.ok(!drawn.includes(NEVER_DRAWN));
  });
});

describe("the atlas's connection kinds — the component speaks them", () => {
  it("renders the legend's rows from the shared labels, not its own", () => {
    // The legend must not carry a second copy of the wording. It
    // reads the labels from `atlas-connection-kinds.ts`, so there is
    // one place to change and one place to be wrong.
    const legend = readFileSync(
      join(COMPONENTS, "RelationshipLegend.tsx"),
      "utf-8",
    );
    assert.ok(
      legend.includes("ATLAS_CONNECTION_KIND_LABELS"),
      "the legend does not read the shared labels",
    );
    assert.ok(
      legend.includes("drawnAtlasConnectionKinds"),
      "the legend does not list only the kinds the map draws",
    );
  });

  it("gives the filter rail the same three kinds", () => {
    const rail = readFileSync(join(COMPONENTS, "AtlasFilters.tsx"), "utf-8");
    for (const kind of ATLAS_CONNECTION_KINDS) {
      assert.ok(
        rail.includes(`"${kind}"`),
        `the filter rail does not offer the kind "${kind}"`,
      );
    }
  });
});

describe("the atlas's source switch — what it claims", () => {
  /**
   * The READER-FACING copy only.
   *
   * A test that greps the whole file would also match the code
   * comments, and a comment is allowed to use the old phrasing — it
   * is where the reasoning lives. So the strings are taken out of the
   * JSX: the `title=` attribute, the label's own text, and the hint
   * paragraph.
   */
  function readerFacingCopy(): string {
    const rail = readFileSync(join(COMPONENTS, "AtlasFilters.tsx"), "utf-8");
    // Everything the reader can see or hover: the title attribute, the
    // text inside a label, and the text inside a hint paragraph.
    const parts: string[] = [];
    const title = /title="([^"]*)"/g;
    for (const m of rail.matchAll(title)) parts.push(m[1]);
    const label = /<label[^>]*>([\s\S]*?)<\/label>/g;
    for (const m of rail.matchAll(label)) parts.push(m[1]);
    const hint = /atlas-filters__hint"[^>]*>([\s\S]*?)<\/p>/g;
    for (const m of rail.matchAll(hint)) parts.push(m[1]);
    return parts.join("\n");
  }

  it("does not tell the reader that a source backs the CONNECTION", () => {
    // The relation table cannot carry a source and a citation cannot
    // point at a relation, so the link between two dishes is never
    // itself sourced. What is sourced is the DISH.
    //
    // On the live data 11 of the 12 sourced connections have the
    // source on one side only. A label that says a source "backs" the
    // connection would be claiming something the data does not
    // support, and it would be read as exactly that.
    const copy = readerFacingCopy();
    const overclaims = [
      "a published source backs",
      "no published source backs",
      "the site's own assertion",
      "with published evidence behind them",
    ];
    for (const phrase of overclaims) {
      assert.ok(
        !copy.includes(phrase),
        `the filter rail still tells the reader "${phrase}", which overstates what the source flag proves`,
      );
    }
  });

  it("tells the reader that the source backs the DISH, not the link", () => {
    const copy = readerFacingCopy();
    assert.ok(
      copy.includes("at least one of the two dishes"),
      "the filter rail does not say WHICH dish the source is on",
    );
    assert.ok(
      copy.includes("not necessarily"),
      "the filter rail does not say that the source does not necessarily state the link",
    );
  });
});
