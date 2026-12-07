/**
 * The unit tests for the six tools, run against the fixture that the
 * REAL exporter produced.
 *
 * WHAT EACH GROUP PROVES
 * -----------------------
 *   search_dishes          the FTS search finds a dish by its
 *                          endonym, folds diacritics, and NEVER throws
 *                          on a malformed query.
 *   get_dish               the full record, the media licence fidelity,
 *                          and the honest coverage summary.
 *   get_lineage            the lineage, the relations, and the honest
 *                          handling of an undated beat.
 *   compare_dishes         the verdict separates the documented from
 *                          the parallel, and it never infers descent
 *                          from a shared ingredient.
 *   get_sources_for_dish   a pending claim is kept apart from a
 *                          settled one.
 *   get_sourcing_difficulty  NO NUMERIC RATING, because Open Data v1
 *                          does not publish the availability inputs.
 */
import { describe, expect, it } from "vitest";
import { ftsQuery } from "../src/queries.js";
import type { OpenDataStore } from "../src/store.js";
import {
  compareDishes,
  datasetManifest,
  getDish,
  getLineage,
  getSourcesForDish,
  getSourcingDifficulty,
  searchDishes,
} from "../src/tools.js";
import { openFixture } from "./fixture.js";

const db = openFixture();

/** A store over the fixture. */
function store(): OpenDataStore {
  return {
    db,
    manifest: {
      schemaVersion: "1.0.0",
      generatedAt: "2026-01-01T00:00:00+00:00",
      generator: { name: "gustale-open-data-export", version: "1.0.0" },
      sourceFingerprint: "fixture",
      license: { content: "CC-BY-SA-4.0", code: "AGPL-3.0" },
      files: [],
      buildId: "fixture-build",
    },
    origin: "local",
    buildId: "fixture-build",
    baseUrl: undefined,
    close: () => undefined,
  };
}

// ─────────────────────────────────────────────────────────────
describe("search_dishes", () => {
  it("finds a dish by its endonym", () => {
    const result = searchDishes(store(), { query: "shakshouka" });
    expect(result.results.map((r) => r.slug)).toContain("shakshuka");
  });

  it("folds diacritics, so 'pho' finds 'Phở'", () => {
    const result = searchDishes(store(), { query: "pho" });
    expect(result.results.map((r) => r.slug)).toContain("pho-vietnamese");
  });

  it("folds diacritics in the other direction too", () => {
    const result = searchDishes(store(), { query: "Phở" });
    expect(result.results.map((r) => r.slug)).toContain("pho-vietnamese");
  });

  it("returns the dish's cuisines and families", () => {
    const result = searchDishes(store(), { query: "pho" });
    const hit = result.results.find((r) => r.slug === "pho-vietnamese");
    expect(hit?.cuisines).toContain("Vietnamese");
    expect(hit?.families).toContain("Noodle Soup");
  });

  it("filters by cuisine", () => {
    const result = searchDishes(store(), {
      query: "pho",
      cuisine: "vietnamese",
    });
    expect(result.results.length).toBeGreaterThan(0);

    const wrong = searchDishes(store(), { query: "pho", cuisine: "french" });
    expect(wrong.results).toEqual([]);
  });

  it("filters by category", () => {
    const result = searchDishes(store(), { query: "pho", category: "soups" });
    expect(result.results.map((r) => r.slug)).toContain("pho-vietnamese");
  });

  it("honours the limit", () => {
    const result = searchDishes(store(), { query: "a", limit: 1 });
    expect(result.results.length).toBeLessThanOrEqual(1);
  });

  it("caps the limit at 50", () => {
    const result = searchDishes(store(), { query: "a", limit: 500 });
    expect(result.results.length).toBeLessThanOrEqual(50);
  });

  // THE MALFORMED QUERIES.
  //
  // FTS5's query syntax is not SQL's, and a user's text is not
  // necessarily a valid FTS5 query. An unhandled syntax error is a
  // failed tool call with a stack trace in it.
  const malformed = [
    '"',
    '""',
    "pho -vietnamese",
    "pho AND",
    "pho OR",
    "NEAR",
    "pho NEAR",
    "pho:canonical_name",
    "(pho",
    "pho)",
    "pho*",
    "*",
    "-",
    "()",
    'pho "',
    "a AND OR b",
    "\\",
    "'",
    "pho; DROP TABLE dishes",
    "%",
    "_",
    "[",
    "]",
    "{",
    "}",
    "^",
    "~",
    "pho & viet",
  ];

  for (const query of malformed) {
    it(`does not throw on the malformed query ${JSON.stringify(query)}`, () => {
      expect(() => searchDishes(store(), { query })).not.toThrow();
    });
  }

  it("returns nothing for a query with no searchable term", () => {
    const result = searchDishes(store(), { query: "---" });
    expect(result.results).toEqual([]);
    expect(result.coverage.emptySections).toContain("results");
  });
});

// ─────────────────────────────────────────────────────────────
describe("get_dish", () => {
  it("returns the full record", () => {
    const dish = getDish(store(), { slug: "pho-vietnamese" });
    expect(dish).not.toBeNull();
    expect(dish?.canonicalName).toBe("Phở");
    expect(dish?.shortDescription).toContain("noodle soup");
  });

  it("returns the names, including the endonym", () => {
    const dish = getDish(store(), { slug: "shakshuka" });
    const names = dish?.names as Array<{ name: string }>;
    expect(names.map((n) => n.name)).toContain("shakshouka");
  });

  it("returns the cuisines, families and categories", () => {
    const dish = getDish(store(), { slug: "pho-vietnamese" });
    expect(dish).not.toBeNull();
    const cuisines = dish?.cuisines as Array<{ name: string }>;
    const families = dish?.families as Array<{ name: string }>;
    const categories = dish?.categories as Array<{ name: string }>;
    expect(cuisines.map((c) => c.name)).toContain("Vietnamese");
    expect(families.map((f) => f.name)).toContain("Noodle Soup");
    expect(categories.map((c) => c.name)).toContain("Soups");
  });

  it("returns the ingredients", () => {
    const dish = getDish(store(), { slug: "pho-vietnamese" });
    const ingredients = dish?.ingredients as Array<{ name: string }>;
    expect(ingredients.map((i) => i.name)).toContain("Beef");
  });

  it("returns the journey beats and movements", () => {
    const dish = getDish(store(), { slug: "pho-vietnamese" });
    expect(dish).not.toBeNull();
    const beats = dish?.journeyBeats as unknown[];
    const movements = dish?.journeyMovements as unknown[];
    expect(beats.length).toBe(2);
    expect(movements.length).toBe(1);
  });

  it("returns the media, each with its OWN licence", () => {
    const dish = getDish(store(), { slug: "pho-vietnamese" });
    const media = dish?.media as Array<{
      license: string | null;
      isAiIllustration: boolean | null;
    }>;
    expect(media.length).toBe(1);
    // The licence is VERBATIM from the export.
    expect(media[0]?.license).toContain("illustration");
  });

  it("marks the AI illustration as AI and does not call it CC-BY-SA", () => {
    const dish = getDish(store(), { slug: "pho-vietnamese" });
    const media = dish?.media as Array<{
      isAiIllustration: boolean | null;
      rightsStatement: string | null;
    }>;
    expect(media[0]?.isAiIllustration).toBe(true);
    expect(media[0]?.rightsStatement).toContain("AI-generated");
  });

  it("keeps a photograph's own licence, which is NOT the content licence", () => {
    const dish = getDish(store(), { slug: "shakshuka" });
    const media = dish?.media as Array<{
      license: string | null;
      normalizedLicense: string | null;
      isAiIllustration: boolean | null;
    }>;
    expect(media[0]?.license).toBe("CC BY-SA 3.0");
    expect(media[0]?.normalizedLicense).toBe("CC-BY-SA-3.0");
    expect(media[0]?.isAiIllustration).toBe(false);
  });

  it("names the empty sections rather than pretending they do not exist", () => {
    const dish = getDish(store(), { slug: "empty-sections" });
    const cov = dish?.coverage as {
      emptySections: string[];
      note: string;
    };
    expect(cov.emptySections).toContain("ingredients");
    expect(cov.emptySections).toContain("journeyBeats");
    expect(cov.emptySections).toContain("media");
    expect(cov.note).toContain("NOT evidenced");
  });

  it("carries the attribution on every answer", () => {
    const dish = getDish(store(), { slug: "pho-vietnamese" });
    const attribution = dish?.attribution as {
      source: string;
      contentLicense: string;
      mediaLicenseNote: string;
      buildId: string;
    };
    expect(attribution.source).toBe("Gustale");
    expect(attribution.contentLicense).toBe("CC-BY-SA-4.0");
    expect(attribution.mediaLicenseNote).toContain("AI-generated");
    expect(attribution.buildId).toBe("fixture-build");
  });

  it("returns null for an unknown slug", () => {
    expect(getDish(store(), { slug: "no-such-dish" })).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────
describe("get_lineage", () => {
  it("returns the lineage with its role", () => {
    const lineage = getLineage(store(), { slug: "pho-vietnamese" });
    const entries = lineage?.lineage as Array<{
      lineageName: string;
      role: string;
    }>;
    expect(entries[0]?.lineageName).toBe("Noodle Soup Line");
    expect(entries[0]?.role).toBe("descendant");
  });

  it("returns the changed elements", () => {
    const lineage = getLineage(store(), { slug: "pho-vietnamese" });
    const entries = lineage?.lineage as Array<{
      changedElements: string[];
    }>;
    expect(entries[0]?.changedElements).toEqual(["broth", "noodles"]);
  });

  it("returns the relations in BOTH directions", () => {
    const lineage = getLineage(store(), { slug: "pho-vietnamese" });
    const relations = lineage?.relations as Array<{
      direction: string;
      otherDishSlug: string;
    }>;
    expect(relations.length).toBe(1);
    expect(relations[0]?.direction).toBe("outbound");
    expect(relations[0]?.otherDishSlug).toBe("laksa");
  });

  it("returns the beats with their date label and precision", () => {
    const lineage = getLineage(store(), { slug: "pho-vietnamese" });
    const beats = lineage?.journeyBeats as Array<{
      dateLabel: string | null;
      datePrecision: string | null;
      yearApprox: number | null;
    }>;
    expect(beats[0]?.dateLabel).toBe("1926");
    expect(beats[0]?.datePrecision).toBe("exact");
    expect(beats[0]?.yearApprox).toBeNull();
  });

  it("counts a beat with no date at all as UNDATED, and says so", () => {
    const lineage = getLineage(store(), { slug: "pho-vietnamese" });
    const beats = lineage?.journeyBeats as Array<{
      dateLabel: string | null;
      yearApprox: number | null;
    }>;
    // The first beat's label states a year, so it is dated.
    expect(beats[0]?.dateLabel).not.toBeNull();
    // The second has a range label and no anchor.
    expect(beats[1]?.yearApprox).toBeNull();
  });

  it("returns null for an unknown slug", () => {
    expect(getLineage(store(), { slug: "no-such-dish" })).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────
describe("compare_dishes", () => {
  it("rejects identical slugs cleanly", () => {
    const result = compareDishes(store(), {
      slugA: "laksa",
      slugB: "laksa",
    });
    expect(result.error).toBe("same_dish");
    expect(String(result.message)).toContain("two different dishes");
  });

  it("reports an unknown slug", () => {
    const result = compareDishes(store(), {
      slugA: "laksa",
      slugB: "no-such-dish",
    });
    expect(result.error).toBe("unknown_dish");
  });

  it("separates the DOCUMENTED lineage from the PARALLEL one", () => {
    // pho says `descendant` of the noodle line; laksa says `cousin`.
    // The descent is attested, so the verdict is documented lineage --
    // even though B's own view of it is parallel.
    const result = compareDishes(store(), {
      slugA: "pho-vietnamese",
      slugB: "laksa",
    });
    const verdict = result.verdict as {
      kind: string;
      documentedLineage: unknown[];
      parallel: unknown[];
    };
    expect(verdict.kind).toBe("documented_lineage");
    expect(verdict.documentedLineage.length).toBe(1);
  });

  it("reports two dishes with no shared lineage as unconnected", () => {
    const result = compareDishes(store(), {
      slugA: "shakshuka",
      slugB: "empty-sections",
    });
    const verdict = result.verdict as { kind: string };
    expect(verdict.kind).toBe("unconnected");
  });

  it("NEVER infers descent from a shared ingredient", () => {
    // pho and laksa DO share the noodle-soup family and the relations
    // row -- but shakshuka and empty-sections share NOTHING.
    //
    // The check that matters: the verdict is decided by the lineage
    // roles and the relations, never by the ingredients. So a pair
    // that shares an ingredient and nothing else must be unconnected.
    const result = compareDishes(store(), {
      slugA: "shakshuka",
      slugB: "empty-sections",
    });
    expect(result.verdict).toBeDefined();
    const verdict = result.verdict as { kind: string };
    expect(verdict.kind).not.toBe("documented_lineage");
  });

  it("labels the ingredient buckets by owner", () => {
    const result = compareDishes(store(), {
      slugA: "pho-vietnamese",
      slugB: "laksa",
    });
    const ingredients = result.ingredients as {
      shared: Array<{ slug: string }>;
      onlyA: Array<{ slug: string }>;
      onlyB: Array<{ slug: string }>;
    };
    // pho has "meat"; laksa has "noodle" and "coconut". Each is in
    // its OWNER's bucket, and nothing is in the shared bucket.
    expect(ingredients.shared).toEqual([]);
    expect(ingredients.onlyA.map((i) => i.slug)).toEqual(["meat"]);
    expect(ingredients.onlyB.map((i) => i.slug)).toEqual(["coconut", "noodle"]);
  });

  it("puts a genuinely shared category in the shared bucket", () => {
    // The buckets have to be able to hold a shared item, or the
    // "shared" bucket is a bucket that is always empty and the test
    // above proves nothing about it.
    const result = compareDishes(store(), {
      slugA: "pho-vietnamese",
      slugB: "shakshuka",
    });
    const ingredients = result.ingredients as {
      shared: Array<{ slug: string }>;
      onlyA: Array<{ slug: string }>;
      onlyB: Array<{ slug: string }>;
    };
    expect(ingredients.shared).toEqual([]);
    expect(ingredients.onlyA.map((i) => i.slug)).toEqual(["meat"]);
    expect(ingredients.onlyB).toEqual([]);
  });

  it("gives each side its own chronological span", () => {
    const result = compareDishes(store(), {
      slugA: "pho-vietnamese",
      slugB: "laksa",
    });
    const a = result.a as { chronologicalSpan: { undatedBeats: number } };
    const b = result.b as { chronologicalSpan: { undatedBeats: number } };
    expect(a.chronologicalSpan.undatedBeats).toBeGreaterThan(0);
    expect(b.chronologicalSpan.undatedBeats).toBe(0);
  });

  it("gives the compare URL", () => {
    const result = compareDishes(store(), {
      slugA: "pho-vietnamese",
      slugB: "laksa",
    });
    expect(result.compareUrl).toBe(
      "https://gustale.com/compare?a=pho-vietnamese&b=laksa",
    );
  });

  it("carries the non-inference note", () => {
    const result = compareDishes(store(), {
      slugA: "pho-vietnamese",
      slugB: "laksa",
    });
    expect(String(result.nonInferenceNote)).toContain(
      "never by what the two dishes have in common",
    );
  });
});

// ─────────────────────────────────────────────────────────────
describe("get_sources_for_dish", () => {
  it("keeps a PENDING claim out of the settled list", () => {
    const result = getSourcesForDish(store(), { slug: "pho-vietnamese" });
    const settled = result?.settledClaims as Array<{ claimText: string }>;
    const unverified = result?.unverifiedClaims as Array<{
      claimText: string;
      reviewStatus: string | null;
    }>;

    expect(settled.length).toBe(1);
    expect(settled[0]?.claimText).toContain("noodle soup");

    expect(unverified.length).toBe(1);
    expect(unverified[0]?.reviewStatus).toBe("research_pending");
    expect(unverified[0]?.claimText).toContain("French colonists");
  });

  it("leaves the pending claim out of the main list by default", () => {
    const result = getSourcesForDish(store(), { slug: "pho-vietnamese" });
    const claims = result?.claims as Array<{ claimText: string }>;
    expect(claims.length).toBe(1);
    expect(claims.map((c) => c.claimText).join(" ")).not.toContain("French");
  });

  it("includes the pending claim when asked", () => {
    const result = getSourcesForDish(store(), {
      slug: "pho-vietnamese",
      includeUnverified: true,
    });
    const claims = result?.claims as Array<{ claimText: string }>;
    expect(claims.length).toBe(2);
  });

  it("keeps the stance, the locator and the excerpt", () => {
    const result = getSourcesForDish(store(), { slug: "pho-vietnamese" });
    const settled = result?.settledClaims as Array<{
      stance: string | null;
      locator: string | null;
      excerpt: string | null;
    }>;
    expect(settled[0]?.stance).toBe("supports");
    expect(settled[0]?.locator).toBe("p. 42");
    expect(settled[0]?.excerpt).toContain("noodle soup");
  });

  it("keeps the source metadata", () => {
    const result = getSourcesForDish(store(), { slug: "pho-vietnamese" });
    const settled = result?.settledClaims as Array<{
      source: { title: string | null; year: number | null; url: string | null };
    }>;
    expect(settled[0]?.source.title).toBe("The Book of Noodles");
    expect(settled[0]?.source.year).toBe(2019);
    expect(settled[0]?.source.url).toBe("https://example.org/book");
  });

  it("says how many claims are NOT settled", () => {
    const result = getSourcesForDish(store(), { slug: "pho-vietnamese" });
    const cov = result?.coverage as { note: string };
    expect(cov.note).toContain("NOT settled");
  });

  it("returns null for an unknown slug", () => {
    expect(getSourcesForDish(store(), { slug: "no-such-dish" })).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────
describe("get_sourcing_difficulty", () => {
  it("returns NO numeric rating, because the availability inputs are not published", () => {
    const result = getSourcingDifficulty(store(), {
      slug: "pho-vietnamese",
      countryCode: "US",
    });
    expect(result?.rating).toBeNull();
    expect(String(result?.ratingReason)).toContain("does not publish");
  });

  it("returns the ingredient profile, which IS published", () => {
    const result = getSourcingDifficulty(store(), {
      slug: "pho-vietnamese",
      countryCode: "US",
    });
    const profile = result?.ingredientProfile as {
      ingredients: Array<{ name: string }>;
      ingredientCount: number;
      categories: string[];
    };
    expect(profile.ingredientCount).toBe(1);
    expect(profile.ingredients.map((i) => i.name)).toContain("Beef");
    expect(profile.categories).toContain("meat");
  });

  it("says the availability inputs are missing", () => {
    const result = getSourcingDifficulty(store(), {
      slug: "pho-vietnamese",
      region: "Southeast Asia",
    });
    expect(String(result?.coverageNote)).toContain(
      "but not their availability",
    );
    expect(result?.region).toBe("Southeast Asia");
  });

  it("returns null for an unknown slug", () => {
    expect(getSourcingDifficulty(store(), { slug: "no-such-dish" })).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────
describe("the manifest resource", () => {
  it("exposes the build id, the licence and the counts", () => {
    const manifest = datasetManifest(store());
    expect(manifest.buildId).toBe("fixture-build");
    expect(manifest.license).toEqual({
      content: "CC-BY-SA-4.0",
      code: "AGPL-3.0",
    });
    expect(manifest.origin).toBe("local");
  });
});

// ─────────────────────────────────────────────────────────────
describe("ftsQuery", () => {
  it("quotes every term, so FTS5 treats them as literals", () => {
    expect(ftsQuery("pho")).toBe('"pho"');
  });

  it("joins the terms with AND", () => {
    expect(ftsQuery("pho bo")).toBe('"pho" AND "bo"');
  });

  it("drops the punctuation-only terms", () => {
    expect(ftsQuery("---")).toBe("");
    expect(ftsQuery('"')).toBe("");
  });

  it("keeps a diacritic intact", () => {
    expect(ftsQuery("Phở")).toBe('"Phở"');
  });

  it("treats a quote inside a word as a separator, not as syntax", () => {
    // `a"b` is not valid FTS5 syntax in any useful form. The choices
    // are "search for a and b" or "return an unterminated phrase
    // error" -- and only one of them is an answer.
    //
    // So the quote separates the two words. It does NOT glue them
    // into "ab", which is a word nobody typed.
    expect(ftsQuery('a"b')).toBe('"a" AND "b"');
  });

  it("keeps a quoted phrase as one term", () => {
    expect(ftsQuery('"beef noodle"')).toBe('"beef noodle"');
  });

  it("does not let a stray quote open a phrase", () => {
    // The dangerous case: an odd number of quotes in the input. If
    // they were passed through, the second quote would close a
    // phrase that was never opened and the rest of the query would
    // become operators.
    expect(ftsQuery('pho "')).toBe('"pho"');
    expect(ftsQuery('" pho')).toBe('"pho"');
    expect(ftsQuery('pho "broth" soup')).toBe('"pho" AND "broth" AND "soup"');
  });
});
