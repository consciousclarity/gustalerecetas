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
import {
  buildComparison,
  evidenceLabelFromClass,
  verdictFor,
} from "../../scripts/mock-compare.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
/** The repo root, from this file at apps/web/src/lib/. */
const REPO = join(HERE, "..", "..", "..", "..");

const ROUTE = join(REPO, "apps", "api", "src", "routes", "compare.ts");
const COMPARE_TYPES = join(
  REPO,
  "apps",
  "api",
  "src",
  "lib",
  "compare-types.ts",
);
const MOCK = join(REPO, "apps", "web", "scripts", "mock-compare.mjs");

const routeSource = `${readFileSync(ROUTE, "utf8")}\n${readFileSync(COMPARE_TYPES, "utf8")}`;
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
  citationA: unknown;
  evidenceA: string | null;
  citationB: unknown;
  evidenceB: string | null;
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
      // The citation is PER SIDE. Each side makes its own claim and
      // needs its own evidence, so a single shared `citation` would be
      // printed under both claims and would vouch for a claim it says
      // nothing about.
      "citationA",
      "evidenceA",
      "citationB",
      "evidenceB",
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

    // THE OWNER, NOT THE POSITION.
    //
    // This assertion used to be the mirror -- "the first dish's unique
    // ingredient is also the second dish's unique ingredient" -- and it
    // was TRUE only while the mock's `diffVocabulary` labelled its
    // buckets by ARGUMENT POSITION. Under that labelling the island's
    // "Only in B" column printed the FIRST dish's ingredients, which is
    // the defect the API test
    // `puts each side's own ingredients in that side's column` pins.
    //
    // The buckets are labelled by OWNER, exactly as the API labels them:
    // an ingredient that belongs to the first dish is in the first
    // dish's `uniqueToA` bucket and in NEITHER of the second dish's
    // buckets. The API's own test says this in as many words:
    // `ingredients.b.uniqueToB` holds B's own ingredient and never
    // A's.
    const bUniqueSlugs = new Set(
      comparison.ingredients.b.uniqueToB.map((i) => i.slug),
    );
    assert.ok(
      !bUniqueSlugs.has(egg.slug),
      "the first dish's own ingredient appeared in the SECOND dish's " +
        "'Only in B' column. The buckets are labelled by argument " +
        "position instead of by owner, so the page prints the first " +
        "dish's ingredients under the second dish's heading.",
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

  // ─────────────────────────────────────────────────────────────
  // BEHAVIOURAL FIDELITY
  //
  // Everything above reads the two implementations as TEXT. Reading
  // proves the words are present; it does not prove the DECISION is
  // the same.
  //
  // The bugs that reached review were exactly of this kind: the mock
  // folded the case of a role (`ANCESTOR` -> `ancestor`), so it
  // recognised a descent the API would not; and it marked every
  // connection as a classification, so a directional relation read as
  // a grouping. Neither bug is visible in the source text -- the
  // vocabulary sets were identical, the words were all there -- and
  // neither was caught, because the assertions were about which words
  // appeared rather than about what the code DID with them.
  //
  // So these tests RUN the mock's decision and assert the result.
  // ─────────────────────────────────────────────────────────────

  it("does not recognise a mis-cased role as a descent", () => {
    // The API compares roles EXACTLY: `DESCENT_ROLES.has(role)`. Its
    // vocabulary is lowercase slugs, so `ANCESTOR` is not in it.
    //
    // The mock used to lowercase the roles first, which made it
    // MORE PERMISSIVE than the API: a bundle carrying `ANCESTOR`
    // would be published as a documented lineage in the preview and
    // come back as a mere shared concept in production.
    //
    // The mock has to be the stricter one. It must not bless a value
    // the API rejects.
    const verdict = verdictFor(
      [],
      [
        {
          lineageSlug: "x",
          lineageName: "X",
          lineageShortDescription: null,
          roleA: "ANCESTOR",
          roleB: null,
          confidenceA: null,
          changedElementsA: [],
          explanationA: null,
        },
      ],
    );

    assert.equal(
      verdict.documentedLineage.length,
      0,
      "the mock recognised `ANCESTOR` as a descent role, but the API " +
        "compares roles exactly and would not",
    );
    assert.equal(verdict.kind, "shared_concept");
  });

  it("calls only a `family` relation a classification", () => {
    // `classification` means "this is a grouping, not a relationship
    // claim". A directional relation -- "this dish influenced that
    // one" -- is the opposite: it IS a claim about a relationship.
    //
    // The API sets the flag from `CLASSIFICATION_RELATIONS`, which
    // holds `family` alone. The mock set it to `true` for every
    // connection, so in the preview every relation read as a
    // grouping, including the directional ones the page otherwise
    // takes care to describe.
    const verdict = verdictFor(
      [
        {
          relationship: "influenced",
          relationshipName: "influenced",
          reason: null,
          isSymmetric: false,
          strength: 0.6,
        },
      ],
      [],
    );

    assert.equal(
      verdict.relations[0].classification,
      false,
      "a directional relation was marked as a classification; the API " +
        "calls only `family` one",
    );
  });

  it("resolves a reference-work source to unverified, not disputed", () => {
    // "Disputed" means credible sources CONFLICT. S6 is Wikipedia and
    // its relatives -- reference works, for discovery, explicitly not
    // evidence. A claim resting on one has not been checked against
    // anything, which is a different fact, and the API says
    // "unverified" for it.
    //
    // The mock said "disputed", so the same claim read as contested
    // in the preview and as unchecked in production.
    assert.equal(evidenceLabelFromClass("S6"), "unverified");
    assert.equal(evidenceLabelFromClass("S1"), "documented");
    assert.equal(evidenceLabelFromClass("S4"), "likely");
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

// ═══════════════════════════════════════════════════════════════════════
// THE REVIEW REGRESSIONS, ON THE MOCK SIDE
// ═══════════════════════════════════════════════════════════════════════

describe("compare: the mock refuses what the API refuses", () => {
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

  function buildWith(slugA: string, slugB: string, details: unknown): unknown {
    return buildComparison({
      slugA,
      slugB,
      LIST: DATA.list,
      ATLAS: DATA.atlas,
      DETAILS: details,
      DEPTH: DATA.depth ?? {},
      LINEAGES,
    });
  }

  it("4. refuses a vocabulary entry with neither an id nor a slug", () => {
    // The bundle's vocabulary entries are foreign-key-backed: the
    // real resolver (`scripts/lib/bundle_plan.py`) looks every slug up
    // in the vocabulary table and raises a `PlanError` for one it
    // cannot find.
    //
    // The mock used to take `id: item.categoryId ?? item.slug` and
    // carry on. With both missing, the id was `undefined` -- and
    // `undefined` matched `undefined` in the diff, so two malformed
    // entries on two DIFFERENT dishes were reported as SHARED. The
    // mock published a comparison the real API could never produce,
    // from a bundle that should have failed to build at all.
    //
    // So the mock refuses the same input the resolver refuses.
    const broken = structuredClone(DATA.details) as Record<
      string,
      { ingredients?: unknown[]; categories?: unknown[] }
    >;
    const dish = broken["tom-yum"];
    assert.ok(dish, "the tom-yum fixture is missing");

    // An ingredient with no ingredientId AND no slug.
    dish.ingredients = [
      { position: 0, quantity: "1", unit: null, name: "Broken" },
    ];

    assert.throws(
      () => buildWith("tom-yum", "laksa", broken),
      /has no id and no slug/,
      "the mock must REFUSE an unidentifiable vocabulary entry, exactly " +
        "as the bundle resolver refuses an unknown slug. Without this, " +
        "two malformed entries on two dishes compare as shared.",
    );
  });

  it("4b. refuses a vocabulary entry with an empty-string id", () => {
    const broken = structuredClone(DATA.details) as Record<
      string,
      { ingredients?: unknown[] }
    >;
    const dish = broken["tom-yum"];
    assert.ok(dish, "the tom-yum fixture is missing");
    dish.ingredients = [
      { ingredientId: "", slug: "", name: "Broken", position: 0 },
    ];

    assert.throws(
      () => buildWith("tom-yum", "laksa", broken),
      /has no id and no slug/,
      "an empty id is not an id",
    );
  });

  it("4c. accepts a well-formed entry and keeps its preparation note", () => {
    // The API's note is the ingredient's PREPARATION note, read from
    // `dish_ingredients.preparation_note`. The mock read only `note`,
    // so it dropped every preparation note the API shows.
    const shaped = structuredClone(DATA.details) as Record<
      string,
      { ingredients?: unknown[] }
    >;
    const dish = shaped["tom-yum"];
    assert.ok(dish, "the tom-yum fixture is missing");
    dish.ingredients = [
      {
        ingredientId: "11111111-1111-1111-1111-111111111111",
        slug: "zz-fixture-ingredient",
        name: "A fixture ingredient",
        preparationNote: "chopped fine",
        position: 0,
      },
    ];

    const comparison = buildWith("tom-yum", "laksa", shaped) as {
      ingredients: { a: { uniqueToA: Array<{ note: string | null }> } };
    };
    assert.ok(comparison, "the mock produced no comparison");
    const item = comparison.ingredients.a.uniqueToA.find(
      (i) => i.note === "chopped fine",
    );
    assert.ok(item, "the mock must carry the preparation note the API carries");
  });
});

describe("compare: the diff buckets are labelled by OWNER", () => {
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

  it("puts each side's own ingredients in that side's column", () => {
    // THE DEFECT THIS PINS.
    //
    // The mock's `diffVocabulary` labelled its buckets by ARGUMENT
    // POSITION, so `diffVocabulary(ingredientsB, ingredientsA)` filled
    // `uniqueToB` with A's ingredients -- and the island prints
    // `data.ingredients.b.uniqueToB` under the heading "Only in B".
    // The counts still added up perfectly, so nothing looked broken.
    //
    // The API's version labels the buckets by OWNER: it always takes
    // (A's items, B's items) and returns items in the dish they belong
    // to, whoever called it. The mock must do the same, or the built
    // page disagrees with the live page about whose ingredient is whose.
    const details = structuredClone(DATA.details) as Record<
      string,
      { ingredients?: unknown[] }
    >;

    // Give tom-yum an ingredient that laksa does not have.
    const tom = details["tom-yum"];
    const laksa = details["laksa"];
    assert.ok(tom && laksa, "the fixture slugs are wrong");

    const onlyTom = {
      ingredientId: "22222222-2222-2222-2222-222222222222",
      slug: "zz-only-in-tom",
      name: "Only in tom",
      position: 0,
    };
    tom.ingredients = [...(tom.ingredients ?? []), onlyTom];

    const comparison = buildComparison({
      slugA: "tom-yum",
      slugB: "laksa",
      LIST: DATA.list,
      ATLAS: DATA.atlas,
      DETAILS: details,
      DEPTH: DATA.depth ?? {},
      LINEAGES,
    }) as {
      ingredients: {
        a: { uniqueToA: Array<{ slug: string }> };
        b: { uniqueToB: Array<{ slug: string }> };
      };
    };
    assert.ok(comparison, "the mock produced no comparison");

    const aSide = comparison.ingredients.a.uniqueToA.map((i) => i.slug);
    const bSide = comparison.ingredients.b.uniqueToB.map((i) => i.slug);

    // The ingredient is ONLY in tom, so it must be in A's column and
    // must NOT be in B's.
    assert.ok(
      aSide.includes("zz-only-in-tom"),
      "an ingredient only in the first dish must be in the first " +
        "dish's 'unique' column",
    );
    assert.ok(
      !bSide.includes("zz-only-in-tom"),
      "the first dish's own ingredient appeared in the SECOND dish's " +
        "'Only in B' column -- the buckets are labelled by argument " +
        "position instead of by owner",
    );
  });

  it("gives both sides' payloads the same shared bucket", () => {
    // The API computes `ingredientDiffA` and `ingredientDiffB` from the
    // SAME owner-labelled call, so the shared bucket is identical on
    // both sides. If the mock computed B's by swapping the arguments,
    // the two would still agree here -- but the moment the function is
    // owner-labelled they must agree EXACTLY, or the island's shared
    // row count and its "Only in" counts would not add up.
    const comparison = buildComparison({
      slugA: "tom-yum",
      slugB: "laksa",
      LIST: DATA.list,
      ATLAS: DATA.atlas,
      DETAILS: DATA.details,
      DEPTH: DATA.depth ?? {},
      LINEAGES,
    }) as {
      ingredients: {
        a: { shared: Array<{ id: string }> };
        b: { shared: Array<{ id: string }> };
      };
      categories: {
        a: { shared: Array<{ id: string }> };
        b: { shared: Array<{ id: string }> };
      };
    };
    assert.ok(comparison, "the mock produced no comparison");

    assert.deepEqual(
      comparison.ingredients.a.shared.map((i) => i.id),
      comparison.ingredients.b.shared.map((i) => i.id),
      "the two sides' shared ingredients must be the same set",
    );
    assert.deepEqual(
      comparison.categories.a.shared.map((i) => i.id),
      comparison.categories.b.shared.map((i) => i.id),
      "the two sides' shared categories must be the same set",
    );
  });
});
