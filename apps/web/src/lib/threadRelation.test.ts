import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

/**
 * WP-C4 (D21-5) — the thread's public wording.
 *
 * THE RULE (the blueprint, section 6, "Influence"):
 *
 *   "Influence needs a source that states the transmission. Without
 *   one the link is Resembles, or stays in the thread's 'tentative'
 *   list."
 *
 * So a link between a thread and a dish is only ever "Influenced" when
 * the evidence establishes a DIRECTION. A link that asserts similarity
 * is "Resembles", and it carries a reason. Everything else is
 * tentative.
 *
 * The API computes this (`threadRelationFor` in
 * apps/api/src/routes/lineages.ts) and the mock computes the same
 * thing (apps/web/scripts/mock-api.mjs). This file pins the rule for
 * the WEB side: the page must show the relation word, and the word
 * must never be a bare role the reader has to decode.
 */

const HERE = dirname(fileURLToPath(import.meta.url));

function readSource(...parts: string[]): string {
  return readFileSync(join(HERE, ...parts), "utf-8");
}

/**
 * The roles that assert SIMILARITY — no arrow, ever.
 *
 * These mirror the API's SIMILARITY_ROLES. The mock has a third copy
 * in apps/web/scripts/mock-api.mjs.
 */
const SIMILARITY_ROLES = [
  "cousin",
  "technique_relative",
  "ingredient_relative",
  "parallel_evolution",
];

/**
 * The roles that assert a DIRECTION.
 *
 * Only these may be "Influenced", and only when the confidence says
 * the transmission is established.
 */
const DIRECTIONAL_ROLES = [
  "ancestor",
  "descendant",
  "regional_variant",
  "adaptation",
  "fusion",
  "diaspora_adaptation",
  "trade_route_spread",
  "colonial_spread",
  "migration",
  "possible_influence",
];

interface Relation {
  kind: "influenced" | "resembles" | "tentative";
  label: string;
  reason: string | null;
}

/** The web-side mirror of the API's `threadRelationFor`. */
function threadRelation(role: string, confidence: string): Relation {
  if (SIMILARITY_ROLES.includes(role)) {
    return {
      kind: "resembles",
      label: "Resembles",
      reason:
        confidence === "parallel_evolution" ? "parallel development" : null,
    };
  }
  if (
    DIRECTIONAL_ROLES.includes(role) &&
    (confidence === "documented" || confidence === "likely")
  ) {
    return { kind: "influenced", label: "Influenced", reason: null };
  }
  return { kind: "tentative", label: "Possibly related", reason: null };
}

describe("threadRelation — the Influenced / Resembles rule", () => {
  it("calls a documented directional link Influenced", () => {
    const r = threadRelation("regional_variant", "documented");
    assert.equal(r.kind, "influenced");
    assert.equal(r.label, "Influenced");
  });

  it("calls a cousin link Resembles even when it is well documented", () => {
    const r = threadRelation("cousin", "documented");
    assert.equal(r.kind, "resembles");
    assert.equal(r.label, "Resembles");
  });

  it("gives a parallel-evolution link the blueprint's reason", () => {
    const r = threadRelation("parallel_evolution", "parallel_evolution");
    assert.equal(r.kind, "resembles");
    assert.equal(r.reason, "parallel development");
  });

  it("never calls a similarity role Influenced, at ANY confidence", () => {
    for (const role of SIMILARITY_ROLES) {
      for (const confidence of [
        "documented",
        "likely",
        "probable",
        "possible",
        "uncertain",
      ]) {
        const r = threadRelation(role, confidence);
        assert.notEqual(
          r.kind,
          "influenced",
          `${role}/${confidence} must not be Influenced`,
        );
      }
    }
  });

  it("keeps a weak directional link tentative", () => {
    for (const confidence of ["probable", "possible", "uncertain"]) {
      const r = threadRelation("regional_variant", confidence);
      assert.equal(r.kind, "tentative", `${confidence} must be tentative`);
    }
  });

  it("does not call an unknown role Influenced", () => {
    const r = threadRelation("some_role_added_later", "documented");
    assert.notEqual(r.kind, "influenced");
  });
});

describe("the thread page's visible copy", () => {
  const page = readSource("..", "pages", "history", "[slug].astro");

  it("says Thread, not Lineage, in the reader-facing strings", () => {
    // The eyebrow, the browser title and the closing link.
    assert.match(page, /Thread · <span/);
    assert.match(page, /— Thread — Gustale/);
    assert.match(page, /href="\/history" class="btn-outline">← All threads/);

    // The OLD public word must be gone from the reader-visible copy.
    assert.doesNotMatch(page, /— Lineage — Gustale/);
    assert.doesNotMatch(page, /All lineages/);
  });

  it("shows the relation word on every dish, not just the role", () => {
    assert.match(page, /ld-dish__rel--\$\{d\.relation\.kind\}/);
    assert.match(page, /\{d\.relation\.label\}/);
  });

  it("shows the source, or says plainly that there is none", () => {
    assert.match(page, /ld-claim__source--missing/);
    assert.match(page, /No source attached yet/);
  });
});
