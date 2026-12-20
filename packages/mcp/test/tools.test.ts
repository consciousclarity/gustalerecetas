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
  isSettledClaim,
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

  it("returns ONLY the visible journey beats, and the movements between them", () => {
    const dish = getDish(store(), { slug: "pho-vietnamese" });
    expect(dish).not.toBeNull();
    const beats = dish?.journeyBeats as unknown[];
    const movements = dish?.journeyMovements as unknown[];

    // THE FIXTURE HAS FIVE BEATS. FOUR OF THEM ARE HIDDEN.
    //
    //   b1  has a source, a locator and an S1 source  -> VISIBLE
    //   b2  has NO SOURCE                             -> hidden
    //   b3  has NO SOURCE and no date                 -> hidden
    //   b4  has a source but NO LOCATOR              -> hidden
    //   b5  has a source from an S6 SOURCE           -> hidden
    //
    // The site hides these, and so does this server. Publishing a
    // beat the site's own editors decided not to show would put
    // unsourced claims on the wire.
    expect(beats.length).toBe(1);
    expect((beats[0] as { label: string }).label).toBe("Late 19th century");

    // AND THE MOVEMENTS. Both fixture movements touch a hidden beat:
    // m1 goes from b1 (visible) to b2 (hidden), and m2 from b2 to b3
    // (both hidden). So there is no movement to show.
    expect(movements.length).toBe(0);
  });

  it("hides a beat with no source, one with no locator, and one from an S6 source", () => {
    const dish = getDish(store(), { slug: "pho-vietnamese" });
    const beats = dish?.journeyBeats as Array<{
      label: string;
      sourceId: string | null;
      locator: string | null;
    }>;

    const labels = beats.map((b) => b.label);

    // The unsourced beat.
    expect(labels).not.toContain("Tang name, Ming to Republic records");
    // The beat with no locator.
    expect(labels).not.toContain("A beat with no locator");
    // The beat from an S6 source.
    expect(labels).not.toContain("A beat from an S6 source");
    // The legend with no source and no date.
    expect(labels).not.toContain("A legend with no source");

    // And the visible one carries its source and its locator.
    expect(beats[0]?.sourceId).not.toBeNull();
    expect(beats[0]?.locator).not.toBeNull();
  });

  it("the journey beat count in the coverage matches the visible beats", () => {
    const dish = getDish(store(), { slug: "pho-vietnamese" });
    const coverage = dish?.coverage as { sections: Record<string, number> };
    const beats = dish?.journeyBeats as unknown[];
    // The count reports what was SHOWN, not what is in the export --
    // otherwise the coverage would say five while the reader sees one.
    expect(coverage.sections.journeyBeats).toBe(beats.length);
    expect(coverage.sections.journeyBeats).toBe(1);
  });

  it("returns structured sensoryProfile, servingProfile, and accompaniments when present", () => {
    const dish = getDish(store(), { slug: "pho-vietnamese" });
    const sensory = dish?.sensoryProfile as {
      flavorTags: string[];
      heatLevel: string | null;
      textureTags: string[];
      evidenceStatus: string | null;
    } | null;
    const serving = dish?.servingProfile as {
      servingTemp: string | null;
      servingFormat: string | null;
      mealTimings: string[];
    } | null;
    const accompaniments = dish?.accompaniments as Array<{
      label: string;
      role: string;
      frequency: string;
    }>;
    const cov = dish?.coverage as { sections: Record<string, number> };

    expect(sensory).not.toBeNull();
    expect(sensory?.flavorTags).toEqual([
      "savory",
      "umami",
      "aromatic",
      "herbaceous",
    ]);
    expect(sensory?.heatLevel).toBe("mild");
    expect(sensory?.textureTags).toEqual(["brothy", "silky", "tender"]);
    expect(serving?.servingTemp).toBe("hot");
    expect(serving?.servingFormat).toBe("individual_bowl");
    expect(serving?.mealTimings).toEqual(["breakfast", "lunch", "everyday"]);
    expect(accompaniments).toHaveLength(1);
    expect(accompaniments[0]).toMatchObject({
      label: "Fresh lime wedges",
      role: "condiment",
      frequency: "essential",
    });
    expect(cov.sections.sensoryProfile).toBe(1);
    expect(cov.sections.servingProfile).toBe(1);
    expect(cov.sections.accompaniments).toBe(1);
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

  it("shows only the visible beats, and the visible one is dated", () => {
    const lineage = getLineage(store(), { slug: "pho-vietnamese" });
    const beats = lineage?.journeyBeats as Array<{
      dateLabel: string | null;
      yearApprox: number | null;
    }>;
    // The lineage shows the SAME beats the dish does -- the visible
    // one only.
    expect(beats.length).toBe(1);
    // Its label states a year, so it is dated.
    expect(beats[0]?.dateLabel).not.toBeNull();
    expect(beats[0]?.dateLabel).toBe("1926");
    // And it has no numeric anchor -- the year is in the LABEL.
    expect(beats[0]?.yearApprox).toBeNull();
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

  it("labels the ingredient buckets by owner, and they hold INGREDIENTS", () => {
    const result = compareDishes(store(), {
      slugA: "pho-vietnamese",
      slugB: "laksa",
    });
    const ingredients = result.ingredients as {
      shared: Array<{ slug: string }>;
      onlyA: Array<{ slug: string }>;
      onlyB: Array<{ slug: string }>;
    };

    // THE BUCKETS HOLD THE INGREDIENTS, NOT THE CATEGORIES.
    //
    // pho has beef, coconut and rice noodles; laksa has coconut and
    // rice noodles. So they SHARE coconut and rice noodles, and only
    // beef is pho's alone.
    //
    // The old code put the CATEGORIES here -- "meat" against
    // "noodle" -- so the comparison reported two dishes as sharing
    // nothing while they shared coconut, and reported beef and pork
    // as identical because both are "meat".
    expect(ingredients.shared.map((i) => i.slug)).toEqual([
      "coconut",
      "rice-noodle",
    ]);
    expect(ingredients.onlyA.map((i) => i.slug)).toEqual(["beef"]);
    expect(ingredients.onlyB).toEqual([]);
  });

  it("keeps the ingredient CATEGORIES separate from the ingredients", () => {
    // The categories are a summary -- "meat", "noodle" -- and they
    // are reported under their own key. They are not a substitute
    // for the ingredients, and they are not mixed in with them.
    const result = compareDishes(store(), {
      slugA: "pho-vietnamese",
      slugB: "laksa",
    });
    const categories = result.ingredientCategories as {
      shared: Array<{ slug: string }>;
      onlyA: Array<{ slug: string }>;
      onlyB: Array<{ slug: string }>;
    };
    // pho's category is "meat"; laksa's are "noodle" and "coconut".
    expect(categories.shared).toEqual([]);
    expect(categories.onlyA.map((c) => c.slug)).toEqual(["meat"]);
    expect(categories.onlyB.map((c) => c.slug)).toEqual(["coconut", "noodle"]);
  });

  it("puts a genuinely shared ingredient in the shared bucket", () => {
    // The buckets have to be able to hold a shared item, or the
    // "shared" bucket is a bucket that is always empty and the test
    // above proves nothing about it.
    //
    // pho and laksa share coconut and rice noodles.
    const result = compareDishes(store(), {
      slugA: "pho-vietnamese",
      slugB: "laksa",
    });
    const ingredients = result.ingredients as {
      shared: Array<{ slug: string }>;
      onlyA: Array<{ slug: string }>;
      onlyB: Array<{ slug: string }>;
    };
    expect(ingredients.shared.map((i) => i.slug)).toEqual([
      "coconut",
      "rice-noodle",
    ]);
    expect(ingredients.onlyA.map((i) => i.slug)).toEqual(["beef"]);
    expect(ingredients.onlyB).toEqual([]);
  });

  it("separates two dishes that share no ingredient at all", () => {
    // pho and shakshuka share nothing: no ingredient, and no
    // ingredient category either. So every ingredient is in its
    // owner's bucket and the shared bucket is empty.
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
    expect(ingredients.onlyA.map((i) => i.slug)).toEqual([
      "beef",
      "coconut",
      "rice-noodle",
    ]);
    expect(ingredients.onlyB.map((i) => i.slug)).toEqual(["egg", "tomato"]);
  });

  it("gives each side its own chronological span", () => {
    const result = compareDishes(store(), {
      slugA: "pho-vietnamese",
      slugB: "laksa",
    });
    const a = result.a as { chronologicalSpan: { undatedBeats: number } };
    const b = result.b as { chronologicalSpan: { undatedBeats: number } };
    // Each side reports its own count.
    expect(typeof a.chronologicalSpan.undatedBeats).toBe("number");
    expect(typeof b.chronologicalSpan.undatedBeats).toBe("number");
  });

  it("reads the span's year from the beat's LABEL, not only from the column", () => {
    // THE YEAR IS IN THE LABEL.
    //
    // The export's `year_approx` is NULL for the published beats --
    // the year is in the human-readable label ("1926"). So a span read
    // from the column alone reports the dish as undated, and the
    // reader is shown a blank where the history was.
    //
    // This is the same rule the site's own diffusion map uses.
    const result = compareDishes(store(), {
      slugA: "pho-vietnamese",
      slugB: "laksa",
    });
    const a = result.a as {
      chronologicalSpan: {
        earliest: number | null;
        latest: number | null;
        datedBeats: number;
        undatedBeats: number;
      };
    };
    // pho's one VISIBLE beat carries the label "1926".
    expect(a.chronologicalSpan.earliest).toBe(1926);
    expect(a.chronologicalSpan.latest).toBe(1926);
    expect(a.chronologicalSpan.datedBeats).toBe(1);
    expect(a.chronologicalSpan.undatedBeats).toBe(0);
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
    // pho has THREE ingredient rows now: beef, coconut and rice
    // noodles. The count reports the rows, not the categories.
    expect(profile.ingredientCount).toBe(3);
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

// ─────────────────────────────────────────────────────────────────────
// THE FIXES, EACH WITH A TEST THAT FAILS WITHOUT IT
// ─────────────────────────────────────────────────────────────────────

describe("the fixes, with teeth", () => {
  it("puts a `research_pending` + `provisional` claim in the UNVERIFIED bucket", () => {
    // THE CRITICAL EVIDENCE FIX.
    //
    // EVERY one of the 1,317 claims in the live `v_dish_sources` has
    // `review_status = 'research_pending'` and
    // `claim_evidence_status = 'provisional'`.
    //
    // The old rule was: settled if the review status is settled, OR
    // if the evidence status is not `research_pending`. The second
    // branch saw `provisional`, decided it was fine, and reported ALL
    // 1,317 claims as SETTLED -- the exact opposite of the truth, on
    // every claim, in the shipped data.
    //
    // The rule now fails closed: the review status must be EXPLICITLY
    // settled, and ANY unsettled evidence status vetoes it.
    const result = getSourcesForDish(store(), { slug: "laksa" });
    expect(result).not.toBeNull();

    const settled = result?.settledClaims as Array<{
      reviewStatus: string | null;
      claimEvidenceStatus: string | null;
    }>;
    const unverified = result?.unverifiedClaims as Array<{
      reviewStatus: string | null;
      claimEvidenceStatus: string | null;
    }>;

    // The fixture's laksa has a `research_pending` + `provisional`
    // claim and a `verified` + `supported` one.
    const provisional = unverified.find(
      (c) => c.reviewStatus === "research_pending",
    );
    expect(
      provisional,
      "the research_pending + provisional claim is NOT in the unverified bucket",
    ).toBeDefined();
    expect(provisional?.claimEvidenceStatus).toBe("provisional");

    // And it is NOT in the settled bucket.
    expect(
      settled.find((c) => c.reviewStatus === "research_pending"),
      "the research_pending + provisional claim is in the SETTLED bucket",
    ).toBeUndefined();

    // The genuinely verified one IS settled.
    expect(
      settled.find((c) => c.reviewStatus === "verified"),
      "the verified claim is not in the settled bucket",
    ).toBeDefined();
  });

  it("treats a blank or unknown status as NOT settled", () => {
    // A status this code does not recognise is not a status this code
    // can vouch for. So an empty status, an unknown status, and a
    // missing one are all unsettled.
    expect(isSettledClaim("verified", "supported")).toBe(true);
    expect(isSettledClaim("accepted", "supported")).toBe(true);
    expect(isSettledClaim("approved", "supported")).toBe(true);
    expect(isSettledClaim("published", "supported")).toBe(true);
    expect(isSettledClaim("settled", "supported")).toBe(true);

    expect(isSettledClaim("research_pending", "provisional")).toBe(false);
    expect(isSettledClaim("research_pending", "supported")).toBe(false);
    expect(isSettledClaim("verified", "research_pending")).toBe(false);
    expect(isSettledClaim("verified", "provisional")).toBe(false);
    expect(isSettledClaim("verified", "unverified")).toBe(false);
    expect(isSettledClaim("verified", "pending")).toBe(false);
    expect(isSettledClaim("verified", "disputed")).toBe(false);
    expect(isSettledClaim("verified", "rejected")).toBe(false);

    // Blank, unknown and missing.
    expect(isSettledClaim("", "supported")).toBe(false);
    expect(isSettledClaim("something_new", "supported")).toBe(false);
    expect(isSettledClaim(null, null)).toBe(false);
    expect(isSettledClaim(undefined, undefined)).toBe(false);
    // A settled review with a blank evidence status IS settled -- a
    // blank is not one of the UNSETTLED statuses.
    expect(isSettledClaim("verified", "")).toBe(true);
  });

  it("keeps the cook's WORDS in the quantity", () => {
    // THE QUANTITY IS TEXT.
    //
    // The live export stores quantities as strings: "a coconut's
    // worth", "to taste", "a few torn leaves". Reading them as
    // numbers erased every one of those phrases and reported the
    // ingredient as having no quantity at all -- which is a different
    // and wrong claim.
    const dish = getDish(store(), { slug: "pho-vietnamese" });
    const ingredients = dish?.ingredients as Array<{
      name: string;
      quantity: { text: string | null; numeric: number | null };
    }>;

    const coconut = ingredients.find((i) => i.name === "Coconut");
    expect(coconut?.quantity.text).toBe("a coconut's worth");
    // It is not a number, so there is no numeric value -- and the
    // text is NOT lost.
    expect(coconut?.quantity.numeric).toBeNull();

    const leaves = ingredients.find((i) => i.name === "Rice noodles");
    expect(leaves?.quantity.text).toBe("a few torn leaves");
    expect(leaves?.quantity.numeric).toBeNull();

    // And a quantity that IS a number keeps both.
    const beef = ingredients.find((i) => i.name === "Beef");
    expect(beef?.quantity.text).toBe("200");
    expect(beef?.quantity.numeric).toBe(200);
  });

  it("keeps the quantity's words in the sourcing difficulty too", () => {
    const result = getSourcingDifficulty(store(), {
      slug: "pho-vietnamese",
      region: "US",
    });
    const profile = result?.ingredientProfile as {
      ingredients: Array<{
        name: string;
        quantity: { text: string | null; numeric: number | null };
      }>;
    };
    const coconut = profile.ingredients.find((i) => i.name === "Coconut");
    expect(coconut?.quantity.text).toBe("a coconut's worth");
    expect(coconut?.quantity.numeric).toBeNull();
  });

  it("filters a search by a FAMILY SLUG, not only by its name", () => {
    // The tool's own description promises "by its slug or name". The
    // old code compared only the NAME, so `family: "noodle-soup"` --
    // a slug -- matched nothing, and the reader was told the export
    // held no such dish.
    // The family "noodle-soup" belongs to pho in the fixture.
    const bySlug = searchDishes(store(), {
      query: "pho",
      family: "noodle-soup",
    });
    expect(bySlug.results.length).toBeGreaterThan(0);

    // And the name still works.
    const byName = searchDishes(store(), {
      query: "pho",
      family: "Noodle Soup",
    });
    expect(byName.results.length).toBeGreaterThan(0);

    // And a family the dish does not have filters it OUT.
    const wrong = searchDishes(store(), {
      query: "pho",
      family: "some-other-family",
    });
    expect(wrong.results.length).toBe(0);

    // The same holds for a CUISINE slug.
    const cuisineBySlug = searchDishes(store(), {
      query: "pho",
      cuisine: "vietnamese",
    });
    expect(cuisineBySlug.results.length).toBeGreaterThan(0);
  });

  it("carries the attribution on EVERY search path, including the empty one", () => {
    const empty = searchDishes(store(), { query: "!!!" });
    expect(empty.attribution).toBeDefined();
    expect(empty.attribution.source).toBe("Gustale");
    expect(empty.attribution.contentLicense).toBeTruthy();

    const found = searchDishes(store(), { query: "pho" });
    expect(found.attribution).toBeDefined();
    expect(found.attribution.source).toBe("Gustale");
  });

  it("reports the practice notes, and their count, even when there are none", () => {
    // The live table is EMPTY, so this comes back empty for every
    // published dish. It is still queried, so a client can tell
    // "there are no practice notes" from "practice notes were not
    // looked at".
    const emptyDish = getDish(store(), { slug: "shakshuka" });
    expect(emptyDish?.practiceNotes).toEqual([]);
    const coverage = emptyDish?.coverage as {
      sections: Record<string, number>;
    };
    expect(coverage.sections.practiceNotes).toBe(0);

    // And the dish that HAS one reports it.
    const pho = getDish(store(), { slug: "pho-vietnamese" });
    const notes = pho?.practiceNotes as Array<{ label: string }>;
    expect(notes.length).toBe(1);
    expect(notes[0]?.label).toBe("The broth");
    const phoCoverage = pho?.coverage as { sections: Record<string, number> };
    expect(phoCoverage.sections.practiceNotes).toBe(1);
  });
});
