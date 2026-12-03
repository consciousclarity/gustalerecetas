/**
 * THE COMPARISON'S TWO MINDS.
 *
 * `/compare` has two implementations of the same decision:
 *
 *   1. `apps/api/src/routes/compare.ts` -- the real one. It reads
 *      `dish_lineages` and `dish_relations` from the database and
 *      decides what the relationship between two dishes IS.
 *
 *   2. `apps/web/scripts/mock-compare.mjs` -- the mock. It stands in for
 *      the route during a local build, where there is no database.
 *
 * THE RISK THIS FILE EXISTS TO CLOSE
 *
 * A reader who loads the built site sees the MOCK's answer. A reader
 * who loads the live site sees the ROUTE's answer. If the two
 * implementations disagree about a role, then the site tells a reader
 * one thing on the preview and another thing in production -- and the
 * preview is what gets reviewed and approved.
 *
 * The disagreement does not have to be a crash. It can be a vocabulary
 * that drifted by one word: the route reads `cousin` as a parallel role
 * and the mock does not, so the mock says "family only" where the
 * route says "parallel evolution". Both look like working software.
 * Nothing fails. The site is simply wrong in one of its two lives.
 *
 * So this test reads BOTH sources and asserts they agree on the two
 * things that decide a verdict:
 *
 *   1. THE ROLE VOCABULARIES -- which roles assert DESCENT and which
 *      assert a PARALLEL reading.
 *
 *   2. THE BUCKET ORDER -- that either side's descent role wins over
 *      either side's parallel role, in both implementations.
 *
 * It also asserts the live-verified ground truth: that the shipped
 * roles actually appear in the production vocabulary. A role that the
 * route handles but the live database never uses is dead code; a role
 * the live database uses but the route does not handle is a silent
 * misclassification, and this is how that gets caught.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { buildComparison } from "../../scripts/mock-compare.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
/** The repo root, from this file at apps/web/src/lib/. */
const REPO = join(HERE, "..", "..", "..", "..");

const ROUTE = join(REPO, "apps", "api", "src", "routes", "compare.ts");
const MOCK = join(REPO, "apps", "web", "scripts", "mock-compare.mjs");

const routeSource = readFileSync(ROUTE, "utf8");
const mockSource = readFileSync(MOCK, "utf8");

/**
 * The shapes this file asserts on, written out locally.
 *
 * They mirror the island's `CompareLineageEntry` / `CompareVerdict`
 * / `CompareResponse` interfaces. Writing them out HERE, rather than
 * importing them from the island, is deliberate: the island's
 * interfaces are TypeScript in a `.tsx` file, and this test runs under
 * `node --test --experimental-strip-types` against a plain `.mjs`
 * mock. A local copy keeps the test independent of the component's
 * build, and -- more importantly -- it means the test is asserting
 * against a STATED contract. If the island changes a field name, the
 * island stops compiling, and this test then fails too, and the two
 * failures point at the same rename.
 */
type MockLineageEntry = {
  lineageSlug: string;
  lineageName: string;
  lineageShortDescription: string | null;
  roleA: string | null;
  confidenceA: string | null;
  changedElementsA: string[];
  explanationA: string | null;
  roleB: string | null;
  confidenceB: string | null;
  changedElementsB: string[];
  explanationB: string | null;
  citation: unknown;
  evidence: string | null;
  [field: string]: unknown;
};

type MockRelationEntry = {
  relationType: string;
  relationName: string | null;
  reason: string | null;
  isSymmetric: boolean;
  strength: number;
  classification: boolean;
  [field: string]: unknown;
};

type MockVocabularyItem = {
  id: string;
  slug: string;
  name: string;
  note: string | null;
  [field: string]: unknown;
};

type MockDiff = {
  shared: MockVocabularyItem[];
  uniqueToA: MockVocabularyItem[];
  uniqueToB: MockVocabularyItem[];
};

type MockComparison = {
  verdict: {
    documentedLineage: MockLineageEntry[];
    parallel: MockLineageEntry[];
    sharedConcept: MockLineageEntry[];
    relations: MockRelationEntry[];
  };
  ingredients: { a: MockDiff; b: MockDiff };
  categories: { a: MockDiff; b: MockDiff };
};

/**
 * The quoted members of a role Set, read out of a source file.
 *
 * The sources are TypeScript and JavaScript, so the Set literal is
 * text. Reading it as text and comparing the two texts is the honest
 * check: it does not depend on either file being importable, and it
 * fails LOUDLY if the shape of the declaration changes.
 */
function roleSetFrom(source: string, name: string): string[] {
  const marker = new RegExp(`const ${name} = new Set\\(\\[`);
  const start = source.search(marker);
  assert.notEqual(
    start,
    -1,
    `could not find \`const ${name} = new Set([\` in the source`,
  );
  const open = source.indexOf("[", start);
  const close = source.indexOf("]", open);
  assert.notEqual(close, -1, `could not find the end of \`${name}\``);

  const body = source.slice(open + 1, close);
  const members = [...body.matchAll(/["']([^"']+)["']/g)].map((m) => m[1]);

  assert.ok(
    members.length > 0,
    `\${${name}} parsed to an empty set -- the declaration shape changed`,
  );
  return members.sort();
}

describe("compare: the route and the mock must agree", () => {
  it("share the identical DESCENT role vocabulary", () => {
    const route = roleSetFrom(routeSource, "DESCENT_ROLES");
    const mock = roleSetFrom(mockSource, "DESCENT_ROLES");

    assert.deepEqual(
      mock,
      route,
      `the mock's DESCENT roles drifted from the route's.\n` +
        `  route only: ${route.filter((r) => !mock.includes(r)).join(", ")}\n` +
        `  mock only:  ${mock.filter((r) => !route.includes(r)).join(", ")}`,
    );
  });

  it("share the identical PARALLEL role vocabulary", () => {
    const route = roleSetFrom(routeSource, "PARALLEL_ROLES");
    const mock = roleSetFrom(mockSource, "PARALLEL_ROLES");

    assert.deepEqual(
      mock,
      route,
      `the mock's PARALLEL roles drifted from the route's.\n` +
        `  route only: ${route.filter((r) => !mock.includes(r)).join(", ")}\n` +
        `  mock only:  ${mock.filter((r) => !route.includes(r)).join(", ")}`,
    );
  });

  it("put DESCENT ahead of PARALLEL in both implementations", () => {
    // The rule: if EITHER side asserts a descent role, the concept is a
    // documented lineage -- even when the other side's own view of it
    // is parallel. So in both files the descent test must be
    // evaluated BEFORE the parallel test.
    for (const [label, source] of [
      ["route", routeSource],
      ["mock", mockSource],
    ] as const) {
      const descent = source.search(
        /hasDescent|roles\.some\(\(r\) => DESCENT_ROLES/,
      );
      const parallel = source.search(
        /hasParallel|roles\.some\(\(r\) => PARALLEL_ROLES/,
      );

      assert.notEqual(descent, -1, `${label}: no descent test found`);
      assert.notEqual(parallel, -1, `${label}: no parallel test found`);
      assert.ok(
        descent < parallel,
        `${label}: the parallel test is evaluated before the descent test, ` +
          `so a parallel side could claim a concept the descent side owns`,
      );
    }
  });

  it("treat a descent role as winning over a parallel role in both", () => {
    // Both implementations must test descent FIRST and branch on it
    // FIRST -- a descendant role must not be swallowed by the
    // parallel branch.
    for (const [label, source] of [
      ["route", routeSource],
      ["mock", mockSource],
    ] as const) {
      const descentBranch = source.search(
        /if \(hasDescent\) \{[\s\S]{0,80}?documentedLineage\.push/,
      );
      assert.notEqual(
        descentBranch,
        -1,
        `${label}: the descent branch does not push to documentedLineage first`,
      );
    }
  });
});

/**
 * THE NESTED SHAPES.
 *
 * The top-level response was audited key by key, and it passed -- and
 * the page still crashed. The reason is that the top level is the
 * SHALLOWEST part of the contract: the entries inside
 * `verdict.documentedLineage` carry their own field names, and those
 * are what the island reads.
 *
 * A lineage entry that named its fields `role` and `changedElements`
 * instead of `roleA` and `changedElementsA` is not a slightly
 * different payload. The island does
 * `entry.changedElementsA.length`, so the field is `undefined` and
 * the read throws -- the page renders NOTHING, with a page error
 * rather than a comparison.
 *
 * So this block checks the SHAPE of the entries, not just the shape of
 * the envelope. It builds a comparison from the real capture and
 * asserts that every entry carries every field the island's
 * interfaces declare, and that the fields which must be ARRAYS are
 * arrays -- because `undefined.length` is the specific failure.
 */
describe("compare: the mock's nested entries match the island's shapes", () => {
  const DATA = JSON.parse(
    readFileSync(
      join(REPO, "apps", "web", "scripts", "mock-api-data.json"),
      "utf8",
    ),
  );
  const LINEAGES = JSON.parse(
    readFileSync(
      join(REPO, "apps", "web", "scripts", "mock-api-lineages.json"),
      "utf8",
    ),
  );

  /**
   * Build a comparison, insisting that one was actually produced.
   *
   * `buildComparison` returns `null` for an unknown slug -- the mock
   * does not invent a dish, and it does not answer with an empty
   * comparison that would look like a dish with no depth. So a `null`
   * here means the FIXTURE is wrong, not that the comparison is
   * optional, and it must not slip past as "no entries to check".
   */
  function build(slugA: string, slugB: string): MockComparison {
    const comparison = buildComparison({
      slugA,
      slugB,
      LIST: DATA.list,
      ATLAS: DATA.atlas,
      DETAILS: DATA.details,
      DEPTH: DATA.depth ?? {},
      LINEAGES,
    });
    assert.ok(
      comparison,
      `the mock returned no comparison for ${slugA} vs ${slugB} -- the ` +
        `fixture slugs are wrong, and this test would prove nothing`,
    );
    return comparison;
  }

  /** Every entry the mock emits for a lineage, across all three buckets. */
  function lineageEntries(comparison: MockComparison): MockLineageEntry[] {
    return [
      ...comparison.verdict.documentedLineage,
      ...comparison.verdict.parallel,
      ...comparison.verdict.sharedConcept,
    ];
  }

  it("gives every lineage entry the fields the island reads", () => {
    // tom-yum and pad-thai SHARE the `noodle-soup` lineage, so this
    // pair produces real lineage entries -- which is the point.
    const comparison = build("tom-yum", "pad-thai");

    const entries = lineageEntries(comparison);
    assert.ok(
      entries.length > 0,
      "the fixture pair produced no lineage entries, so this test " +
        "would prove nothing",
    );

    const REQUIRED = [
      "lineageSlug",
      "lineageName",
      "lineageShortDescription",
      "roleA",
      "confidenceA",
      "changedElementsA",
      "explanationA",
      "roleB",
      "confidenceB",
      "changedElementsB",
      "explanationB",
      "citation",
      "evidence",
    ];

    for (const entry of entries) {
      for (const field of REQUIRED) {
        assert.ok(
          field in entry,
          `a lineage entry is missing \`${field}\` -- the island reads ` +
            `that field directly, and a missing one is a blank page, ` +
            `not a degraded one`,
        );
      }

      // The two that must be ARRAYS. `entry.changedElementsA.length`
      // is the exact expression that crashed.
      for (const field of ["changedElementsA", "changedElementsB"]) {
        assert.ok(
          Array.isArray(entry[field]),
          `\`${field}\` must be an array, not ${typeof entry[field]} -- ` +
            `the island reads .length on it`,
        );
      }
    }
  });

  it("keeps the two sides' claims apart", () => {
    // A single merged `role` would throw away the disagreement
    // between the two dishes, which is usually the interesting part:
    // one dish says `cousin`, the other says `regional_variant`.
    const comparison = build("tom-yum", "pad-thai");

    const entry = lineageEntries(comparison)[0];
    assert.ok(
      "roleA" in entry && "roleB" in entry,
      "the entry does not keep the two sides' roles apart",
    );
    assert.ok(
      !("role" in entry) || entry.role == null,
      "the entry still carries a merged `role`, which would lose the " +
        "disagreement between the two dishes",
    );
  });

  it("gives every relation entry the fields the island reads", () => {
    const comparison = build("tom-yum", "laksa");

    const relations = comparison.verdict.relations;
    assert.ok(relations.length > 0, "no relation entries to check");

    for (const relation of relations) {
      for (const field of [
        "relationType",
        "relationName",
        "reason",
        "isSymmetric",
        "strength",
        "classification",
      ]) {
        assert.ok(
          field in relation,
          `a relation entry is missing \`${field}\``,
        );
      }
    }
  });

  it("counts depth availability the way the API counts it", () => {
    // The API decides `depthAvailable` from
    //   `cultureA.length + venuesA.length + beatsA.length`
    // and the mock must count the SAME three things. If the mock
    // counted the anatomy or the journey movements as well, the two
    // would disagree about whether a dish has depth -- on the one
    // page whose entire subject is whether two dishes have depth.
    //
    // This is a SOURCE check, not a fixture check, because the
    // capture carries no depth rows at all: a runtime assertion here
    // would be vacuously true.
    const apiCount = routeSource.match(/summaryFor\(dishA,\s*([^)]*)\)/)?.[1];
    assert.ok(
      apiCount,
      "the API's depth count expression was not found -- the route " +
        "changed shape and this test needs to follow it",
    );

    // The API counts culture, venues and beats.
    assert.ok(
      /cultureA\.length/.test(apiCount),
      "the API no longer counts culture rows toward depth availability",
    );
    assert.ok(
      /venuesA\.length/.test(apiCount),
      "the API no longer counts venues toward depth availability",
    );
    assert.ok(
      /beatsA\.length/.test(apiCount),
      "the API no longer counts journey beats toward depth availability",
    );

    // And the mock counts exactly those three, and nothing else.
    const mockCount = mockSource.match(
      /function countDepthItems\([\s\S]*?\n}/,
    )?.[0];
    assert.ok(mockCount, "the mock's depth count was not found");

    for (const counted of ["culture", "venues", "beats"]) {
      assert.ok(
        mockCount.includes(counted),
        `the mock no longer counts ${counted} toward depth availability`,
      );
    }
    assert.ok(
      !mockCount.includes("movements"),
      "the mock counts journey movements toward depth availability, " +
        "which the API does not",
    );
    assert.ok(
      !mockCount.includes("anatomy"),
      "the mock counts anatomy toward depth availability, which the " +
        "API does not",
    );
  });

  it("splits ingredients into shared and unique, the way the API does", () => {
    // The capture has only ONE dish with ingredients -- moussaka --
    // so a two-dish ingredient comparison cannot be driven from it
    // directly. But the DIFF is the part that can be wrong, and it can
    // be checked against a second ingredient list built for the test.
    //
    // What is being checked: that an ingredient present in both lists
    // is reported as SHARED, one present in only one list is reported
    // as UNIQUE to that side, and that the two sides' views are
    // MIRRORED -- the same pair seen from B ends, so "only in A" on A's
    // side is "only in B" on B's side.
    //
    // The mirroring matters: it is the check that catches a diff that
    // always reports the first dish's uniques on both sides, which
    // would make the comparison lie about half of its own content.
    const moussaka = DATA.details["moussaka-greek"];
    assert.ok(
      moussaka?.ingredients?.length > 0,
      "the capture no longer has moussaka's ingredients, so this test " +
        "would prove nothing",
    );

    const egg = moussaka.ingredients.find(
      (i: { name: string }) => i.name === "Eggplant",
    );
    const onion = moussaka.ingredients.find(
      (i: { name: string }) => i.name === "Onion",
    );
    assert.ok(egg && onion, "moussaka's fixture ingredients changed");

    const comparison = build("moussaka-greek", "tom-yum");
    const aSide = comparison.ingredients.a;

    // Eggplant and onion are in moussaka and (in this fixture) not in
    // tom yum, so they must be UNIQUE to A -- never shared.
    const uniqueSlugs = new Set(aSide.uniqueToA.map((i) => i.slug));
    const sharedSlugs = new Set(aSide.shared.map((i) => i.slug));

    assert.ok(egg.slug, "the fixture ingredient has no slug");
    assert.ok(
      uniqueSlugs.has(egg.slug),
      "eggplant is only in moussaka, so it must be reported as unique " +
        "to the first dish",
    );
    assert.ok(
      !sharedSlugs.has(egg.slug),
      "eggplant was reported as shared, but the second dish does not " +
        "have it",
    );

    // The MIRROR: on the second dish's side, the same ingredients are
    // "unique to B".
    const bUniqueSlugs = new Set(
      comparison.ingredients.b.uniqueToB.map((i) => i.slug),
    );
    assert.ok(
      bUniqueSlugs.has(egg.slug),
      "the second dish's side does not mirror the first: an ingredient " +
        "that is only in the first dish must be 'unique to the second' " +
        "when read from the second's side",
    );
  });

  it("gives every vocabulary item the fields the island reads", () => {
    const comparison = build("tom-yum", "laksa");

    for (const side of ["a", "b"] as const) {
      for (const kind of ["ingredients", "categories"] as const) {
        for (const bucket of ["shared", "uniqueToA", "uniqueToB"] as const) {
          for (const item of comparison[kind][side][bucket]) {
            for (const field of ["id", "slug", "name", "note"]) {
              assert.ok(
                field in item,
                `a ${kind}.${side}.${bucket} item is missing \`${field}\``,
              );
            }
          }
        }
      }
    }
  });
});

describe("compare: the shipped role vocabulary covers the live roles", () => {
  /**
   * The roles the PRODUCTION database actually uses on the lineages
   * the comparison cares about.
   *
   * Read out of the live database on 2026-12-03:
   *
   *   curry-spiced-stew -- cousin, parallel_evolution, regional_variant, uncertain
   *   noodle-soup        -- adaptation, cousin, fusion, regional_variant
   *
   * A role the live data uses but neither implementation recognises is
   * a silent misclassification: it would fall through to the
   * "shared concept" bucket, which says "no descent is claimed" for a
   * lineage that in fact DOES record descent.
   *
   * `uncertain` is the interesting one. It is in neither vocabulary,
   * and that is CORRECT: `uncertain` asserts nothing -- not descent,
   * not a parallel reading -- so it belongs with the shared-concept
   * bucket, which is the honest place for it.
   */
  const LIVE_ROLES = [
    "adaptation",
    "cousin",
    "fusion",
    "parallel_evolution",
    "regional_variant",
    "uncertain",
  ];

  it("recognises every live role, or leaves it honestly unclassified", () => {
    const descent = new Set(roleSetFrom(routeSource, "DESCENT_ROLES"));
    const parallel = new Set(roleSetFrom(routeSource, "PARALLEL_ROLES"));

    for (const role of LIVE_ROLES) {
      const classified = descent.has(role) || parallel.has(role);
      if (role === "uncertain") {
        // Asserted explicitly: `uncertain` must NOT be treated as
        // descent, because the live data pairs it with `cousin` on the
        // SAME concept, and treating it as descent would turn a
        // parallel-evolution finding into a documented one.
        assert.ok(
          !descent.has(role),
          "`uncertain` must not be a descent role: it asserts nothing",
        );
        assert.ok(
          !parallel.has(role),
          "`uncertain` must not be a parallel role: it asserts nothing",
        );
        continue;
      }

      assert.ok(
        classified,
        `the live role \`${role}\` is in neither vocabulary, so it would ` +
          `fall into the shared-concept bucket and report "no descent is ` +
          `claimed" for a lineage that does record one`,
      );
    }
  });

  it("keeps `cousin` out of the descent vocabulary in both files", () => {
    // `cousin` is the case the whole parallel-evolution distinction
    // rests on: two branches of one family, neither the ancestor of the
    // other. If it were a descent role, the comparison would claim one
    // dish came out of the other -- the exact false claim the feature
    // exists to avoid.
    for (const [label, source] of [
      ["route", routeSource],
      ["mock", mockSource],
    ] as const) {
      const descent = roleSetFrom(source, "DESCENT_ROLES");
      assert.ok(
        !descent.includes("cousin"),
        `${label}: \`cousin\` is in the descent vocabulary`,
      );
    }
  });
});
