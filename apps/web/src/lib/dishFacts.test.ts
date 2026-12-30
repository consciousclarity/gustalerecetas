import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  alsoCalledNames,
  buildDishFacts,
  type DishDimension,
  type DishName,
  type DishPlaceAssociation,
  ownLanguage,
  ownLanguageName,
  primaryDimension,
} from "./dishFacts.ts";
import {
  DISH_FACT_KEYS,
  DISH_FACT_MISSING,
  DISH_FACT_UNCLASSIFIED,
} from "./dishSections.ts";

/** The script each language is normally written in, mirroring the
 *  table in dishFacts.ts. A fixture written in the wrong script is not
 *  a name at home, and the helper must not promote it. */
const NATIVE_SCRIPT_OF: Record<string, string> = {
  ar: "Arab",
  he: "Hebr",
  ja: "Jpan",
  zh: "Hans",
  hi: "Deva",
  el: "Grek",
  ko: "Kore",
  th: "Thai",
};

const dim = (
  vocabulary: string,
  slug: string,
  name: string,
  isPrimary = true,
): DishDimension => ({
  vocabulary,
  valueId: `${vocabulary}-${slug}`,
  slug,
  name,
  isPrimary,
});

const nm = (
  name: string,
  language = "en",
  kind = "endonym",
  isPrimary = false,
  script = "Latn",
): DishName => ({
  language,
  script,
  name,
  kind,
  isPrimary,
});

describe("primaryDimension", () => {
  it("finds the primary value of a vocabulary", () => {
    const dims = [
      dim("family", "casserole", "Casserole"),
      dim("technique", "frying", "Frying"),
    ];
    assert.equal(primaryDimension(dims, "family")?.name, "Casserole");
  });

  it("ignores a non-primary value when a primary one exists", () => {
    const dims = [
      dim("family", "stew", "Stew", false),
      dim("family", "casserole", "Casserole", true),
    ];
    assert.equal(primaryDimension(dims, "family")?.slug, "casserole");
  });

  it("returns undefined for a vocabulary the dish does not have", () => {
    assert.equal(primaryDimension([], "family"), undefined);
  });
});

describe("the dish's own language comes first (D21-13)", () => {
  // The real shape of a live record: the bulk import copied the dish
  // into a fixed ten-language block and marked EVERY row an endonym,
  // including "Moussaka" in German and French. The `kind` field is
  // therefore worthless -- "Moussaka" in German is not an endonym of
  // anything. The SCRIPT is what can be trusted, because it is a
  // property of the string itself.
  const names: DishName[] = [
    nm("مسقعة", "ar", "endonym", true, "Arab"),
    nm("ムサカ", "ja", "endonym", true, "Jpan"),
    nm("Musaca", "es", "endonym", true, "Latn"),
    nm("μουσακάς", "el", "endonym", true, "Grek"),
  ];

  it("leads with the name in the origin country's language", () => {
    // The blueprint's complaint: the Greek name was missing while
    // Arabic, Hindi, Japanese and Chinese were shown. When the name
    // IS there, it must lead.
    const out = alsoCalledNames(names, "Moussaka", "GR");
    assert.equal(out[0], "μουσακάς");
  });

  it("keeps the rest of the names after it", () => {
    const out = alsoCalledNames(names, "Moussaka", "GR");
    assert.equal(out.length, 4);
    assert.ok(out.includes("Musaca"));
    assert.ok(out.includes("ムサカ"));
  });

  it("keeps the API order when the dish has no name in its own language", () => {
    // The data gap the blueprint names: no Greek name on the record.
    // The row must not reorder on a guess.
    const withoutGreek = names.filter((n) => n.language !== "el");
    const out = alsoCalledNames(withoutGreek, "Moussaka", "GR");
    assert.deepEqual(out, ["مسقعة", "ムサカ", "Musaca"]);
  });

  it("keeps the API order when the country has no mapping", () => {
    const out = alsoCalledNames(names, "Moussaka", "ZZ");
    assert.deepEqual(out, ["مسقعة", "ムサカ", "Musaca", "μουσακάς"]);
  });

  it("keeps the API order when there is no origin country", () => {
    const out = alsoCalledNames(names, "Moussaka", null);
    assert.deepEqual(out, ["مسقعة", "ムサカ", "Musaca", "μουσακάς"]);
  });

  it("does NOT promote a name written in the Latin script for a Greek dish", () => {
    // A romanization of the Greek name, written in Latin letters, is
    // not a name at home. The row therefore keeps the API's order
    // instead of promoting it -- but the point is that no own-language
    // name is claimed.
    const romanizationOnly = [
      nm("مسقعة", "ar", "endonym", true, "Arab"),
      nm("Moussaka (el)", "el", "endonym", true, "Latn"),
    ];
    assert.equal(ownLanguage(romanizationOnly, "GR"), undefined);
    assert.equal(
      ownLanguageName(romanizationOnly, "Moussaka", "GR"),
      undefined,
    );
    // The API order stands: the row is not reordered on a guess.
    assert.deepEqual(alsoCalledNames(romanizationOnly, "Moussaka", "GR"), [
      "مسقعة",
      "Moussaka (el)",
    ]);
  });

  it("reads the country out of a region's code", () => {
    const names = [
      {
        language: "ja",
        script: "Jpan",
        name: "久留米ラーメン",
        kind: "endonym",
        isPrimary: true,
      },
    ];
    assert.equal(
      ownLanguageName(names, "Kurume ramen", "JP-40")?.name,
      "久留米ラーメン",
    );
  });

  it("does NOT promote a name from the bulk-import set", () => {
    // A Hindi dish whose record carries a Hindi name in the Latin
    // script: `hi` is in the bulk set, so a Latin-script Hindi name
    // cannot be shown to be a name at home.
    const latinHindi = [
      nm("Dosa", "hi", "endonym", true, "Latn"),
      nm("ムサカ", "ja", "endonym", true, "Jpan"),
    ];
    const out = alsoCalledNames(latinHindi, "Dosa", "IN");
    assert.equal(out[0], "ムサカ");
    assert.ok(!out.includes("Dosa"));
  });

  it("does NOT promote a name written in another language's script", () => {
    // A Vietnamese dish carries a Vietnamese name in CHINESE script --
    // a Chinese rendering of it, not a Vietnamese name.
    const chineseScriptVietnamese = [
      nm("餅麵", "vi", "endonym", false, "Hans"),
      nm("bánh mì", "vi", "endonym", true, "Latn"),
    ];
    const own = ownLanguageName(chineseScriptVietnamese, "Bánh mì", "VN");
    // The Latin-script Vietnamese name is the canonical name, so
    // there is nothing to print under the H1.
    assert.equal(own, undefined);
  });

  it("promotes a name from OUTSIDE the bulk-import set", () => {
    // Italian is not one of the ten copied languages, so a genuine
    // Italian name was recorded rather than imported.
    const own = ownLanguageName(
      [nm("Pasta cacio e pepe", "it", "endonym", true, "Latn")],
      "Cacio e pepe",
      "IT",
    );
    assert.deepEqual(own, {
      name: "Pasta cacio e pepe",
      language: "it",
      script: "Latn",
    });
  });

  it("promotes a non-Latin name only in that language's own script", () => {
    const own = ownLanguageName(
      [nm("寿司", "ja", "endonym", true, "Jpan")],
      "Sushi",
      "JP",
    );
    assert.deepEqual(own, { name: "寿司", language: "ja", script: "Jpan" });
  });

  it("maps the languages the corpus needs", () => {
    const cases: Array<[string, string]> = [
      ["GR", "el"],
      ["TR", "tr"],
      ["IT", "it"],
      ["IL", "he"],
      ["TH", "th"],
      ["VN", "vi"],
      ["PH", "tl"],
      ["IN", "hi"],
      ["CN", "zh"],
      ["JP", "ja"],
    ];
    for (const [iso, language] of cases) {
      // The fixture must be written in the language's OWN script: a
      // name in Greek letters written in the Latin script is a
      // romanization, and a romanization is not a name at home.
      const own = ownLanguage(
        [
          {
            ...nm(`x-${language}`, language),
            script: NATIVE_SCRIPT_OF[language] ?? "Latn",
            isPrimary: true,
          },
        ],
        iso,
      );
      assert.equal(own, language, `${iso} should map to ${language}`);
    }
  });
});

describe("the native-script name under the H1 (D21-13)", () => {
  it("returns the name in the dish's own language and script", () => {
    const own = ownLanguageName(
      [
        {
          language: "ja",
          script: "Jpan",
          name: "ムサカ",
          kind: "endonym",
          isPrimary: true,
        },
        {
          language: "el",
          script: "Grek",
          name: "μουσακάς",
          kind: "endonym",
          isPrimary: true,
        },
      ],
      "Moussaka",
      "GR",
    );
    assert.deepEqual(own, {
      name: "μουσακάς",
      language: "el",
      script: "Grek",
    });
  });

  it("returns nothing when the record has no name in its own language", () => {
    const own = ownLanguageName(
      [
        {
          language: "ja",
          script: "Jpan",
          name: "ムサカ",
          kind: "endonym",
          isPrimary: true,
        },
      ],
      "Moussaka",
      "GR",
    );
    assert.equal(own, undefined);
  });

  it("returns nothing when the own-language name IS the canonical name", () => {
    // Printing it under the H1 would only repeat the title.
    const own = ownLanguageName(
      [
        {
          language: "el",
          script: "Grek",
          name: "Moussaka",
          kind: "endonym",
          isPrimary: true,
        },
      ],
      "Moussaka",
      "GR",
    );
    assert.equal(own, undefined);
  });

  it("prefers the primary name of that language", () => {
    const own = ownLanguageName(
      [
        {
          language: "el",
          script: "Grek",
          name: "μουσακάδα",
          kind: "endonym",
          isPrimary: false,
        },
        {
          language: "el",
          script: "Grek",
          name: "μουσακάς",
          kind: "endonym",
          isPrimary: true,
        },
      ],
      "Moussaka",
      "GR",
    );
    assert.equal(own?.name, "μουσακάς");
  });
});

describe("alsoCalledNames", () => {
  it("drops the dish's own canonical name", () => {
    // "Moussaka; Moussaka" is noise.
    const out = alsoCalledNames([nm("Moussaka")], "Moussaka");
    assert.deepEqual(out, []);
  });

  it("keeps the other names", () => {
    const out = alsoCalledNames(
      [nm("Moussaka"), nm("Musaca", "es"), nm("Mousakas", "en")],
      "Moussaka",
    );
    assert.deepEqual(out, ["Musaca", "Mousakas"]);
  });

  it("drops a duplicate that differs only in case", () => {
    const out = alsoCalledNames([nm("Musaca", "es"), nm("musaca", "fr")], "X");
    assert.deepEqual(out, ["Musaca"]);
  });
});

describe("buildDishFacts", () => {
  it("builds every row in the mockup's order", () => {
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [],
      places: [],
    });
    assert.deepEqual(
      rows.map((r) => r.key),
      [...DISH_FACT_KEYS],
    );
  });

  it("reads the family, serving and technique from the dimensions", () => {
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [
        dim("family", "casserole", "Casserole"),
        dim("serving", "main-course", "Main course"),
        dim("technique", "frying", "Frying"),
      ],
      names: [],
      places: [],
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.equal(by.family?.value, "Casserole");
    assert.equal(by.servedAs?.value, "Main course");
    assert.equal(by.technique?.value, "Frying");
  });

  it("does not show a kind of food as a technique", () => {
    // falafel, live on 2026-12-30: no technique recorded, and the row said
    // "Small plates & preserves".
    const row = (methodName: string, methodSlug: string) =>
      buildDishFacts({
        canonicalName: "Falafel",
        dimensions: [],
        names: [],
        places: [],
        preparations: [{ methodName, methodSlug }],
      }).find((r) => r.key === "technique")?.value;
    assert.equal(row("Small plates & preserves", "salad"), DISH_FACT_MISSING);
    assert.equal(row("Bread & dough", "bread"), DISH_FACT_MISSING);
    // A bucket that does name a way of cooking still helps.
    assert.equal(row("Grilled & skewered", "kebab"), "Grilled & skewered");
  });

  it("links a family to its page but leaves a technique as plain text", () => {
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [
        dim("family", "casserole", "Casserole"),
        dim("technique", "frying", "Frying"),
      ],
      names: [],
      places: [],
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    // PLURAL, with the trailing slash: `/families/casserole/`.
    //
    // WP-V4 Step 5 builds `pages/families/[slug].astro`, so the plural
    // is the family page and the singular 301s to it. This used to
    // assert the SINGULAR, which pinned the link at the old route --
    // and before that it asserted the plural, which pinned the BUG:
    // the plural detail page did not exist, so every dish with a
    // family linked a 404.
    assert.equal(by.family?.href, "/families/casserole/");
    assert.equal(by.technique?.href, undefined);
  });

  it("uses the SAME url shape as the families directory", () => {
    // Two places build this link: the dish facts table (here) and the
    // families directory (`familyDetailHref` in `browse.ts`). They must
    // agree, or one of them is a dead link.
    //
    // `browse.ts` cannot be imported into a test -- it imports
    // `./api`, which reads `import.meta.env`, an Astro/Vite virtual
    // that plain Node cannot resolve. So the shape is compared against
    // the page route that actually exists, which is the thing that
    // matters: the link must reach a page the build emits.
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [dim("family", "rice-dish", "Rice dish")],
      names: [],
      places: [],
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.equal(by.family?.href, "/families/rice-dish/");
    // And it is the path the build emits: `families/<slug>/`.
    assert.match(String(by.family?.href), /^\/families\/[^/]+\/$/);
  });

  it("says 'Not yet classified' for a family the dish does not have", () => {
    // D21-6: a dish with no FORM family shows "Not yet classified" in
    // its facts row -- NOT "No evidence".
    //
    // "No evidence" is about SOURING (the dish was checked and the
    // value was not found). "Not yet classified" is about EDITORIAL
    // WORK that has not happened: nobody has assigned the dish a
    // shape yet. The other rows still say "No evidence".
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [],
      places: [],
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.equal(by.family?.value, DISH_FACT_UNCLASSIFIED);
    assert.equal(by.servedAs?.value, DISH_FACT_MISSING);
    assert.equal(by.associatedWith?.value, DISH_FACT_MISSING);
  });

  it("keeps a row with no value rather than dropping it", () => {
    // A dropped row reads as silence; "No evidence" reads as a state.
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [],
      places: [],
    });
    assert.equal(rows.length, DISH_FACT_KEYS.length);
  });

  it("reads the associated place, its kind and its evidence state", () => {
    // The place must be EVIDENCED to be stated. The row used to take
    // whichever place came first -- often an unevidenced legacy row --
    // so the table could print a place the site cannot state.
    const places: DishPlaceAssociation[] = [
      {
        slug: "greece",
        name: "Greece",
        relationship: "established_tradition",
        status: "evidenced",
      },
    ];
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [],
      places,
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.equal(by.associatedWith?.value, "Greece · Established tradition");
    assert.equal(by.associatedWith?.href, "/place/greece");
    // Documented is the baseline, so it is quiet. Only exceptions are loud.
    assert.equal(by.associatedWith?.evidence, undefined);
  });

  it("states an unevidenced place WITH its badge, rather than hiding it", () => {
    // This row used to print "No evidence" for an unevidenced place.
    //
    // That was two different statements, and the second one was wrong.
    // "No evidence" means the RECORD HOLDS NO PLACE for this dish -- it
    // is what the row says when there is no place to name at all. An
    // unevidenced place is a different thing: the record DOES hold the
    // place, and what it does not hold is a source for it.
    //
    // Printing "No evidence" there made the page say "we know nothing
    // about where this dish belongs" when the truth was "we know where
    // it belongs, and no source supports it yet" -- and it threw the
    // place away, so the reader could not even see WHICH place the
    // claim was about.
    //
    // The shipped design states the place WITH its evidence badge:
    // "Greece · Established tradition", badged "Unverified". The badge
    // is a claim ABOUT THE RECORD, not a sentence asserting a fact, so
    // naming the place alongside it is honest.
    //
    // The kind is kept here because "Established tradition" says
    // something the badge does not: it is the KIND of association.
    // "Unverified association" would have said only what the badge
    // already says.
    const places: DishPlaceAssociation[] = [
      {
        slug: "greece",
        name: "Greece",
        relationship: "established_tradition",
        status: "unevidenced",
      },
    ];
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [],
      places,
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.equal(by.associatedWith?.value, "Greece · Established tradition");
    // And the badge says the record is not sourced.
    assert.equal(by.associatedWith?.evidence, "Unverified");
    assert.equal(by.associatedWith?.href, "/place/greece");
  });

  it("says No evidence when the record holds NO place at all", () => {
    // This is what "No evidence" is FOR: the row has nothing to name.
    // The place row above is the other case -- a place the record
    // holds, but cannot source.
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [],
      places: [],
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.equal(by.associatedWith?.value, DISH_FACT_MISSING);
    assert.equal(by.associatedWith?.evidence, undefined);
  });

  it("skips a place that cannot be stated and takes the next one", () => {
    // The order the API returns is not the order of merit. An
    // unevidenced row first must not shadow an evidenced row behind it.
    const places: DishPlaceAssociation[] = [
      {
        slug: "a",
        name: "A",
        relationship: "established_tradition",
        status: "unevidenced",
      },
      {
        slug: "b",
        name: "B",
        relationship: "established_tradition",
        status: "evidenced",
      },
    ];
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [],
      places,
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.equal(by.associatedWith?.value, "B · Established tradition");
    assert.equal(by.associatedWith?.href, "/place/b");
  });

  it("uses the public label vocabulary, not the raw status", () => {
    // The row used to capitalise the raw status, which printed
    // "Research_pending" -- underscore and all -- to a reader.
    const places: DishPlaceAssociation[] = [
      {
        slug: "greece",
        name: "Greece",
        relationship: "established_tradition",
        status: "provisional",
      },
    ];
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [],
      places,
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.ok(
      !by.associatedWith?.evidence?.includes("_"),
      "the raw status leaked into the badge",
    );
  });

  it("joins the other names with commas", () => {
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [nm("Moussaka"), nm("Musaca", "es"), nm("Mousakas", "en")],
      places: [],
    });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    assert.equal(by.alsoCalled?.value, "Musaca, Mousakas");
  });

  it("never invents a value", () => {
    // Every value on the table must be traceable to the input.
    const dims = [dim("family", "casserole", "Casserole")];
    const names = [nm("Mousakas", "en")];
    const places: DishPlaceAssociation[] = [
      {
        slug: "greece",
        name: "Greece",
        relationship: "established_tradition",
        status: "evidenced",
      },
    ];
    const rows = buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: dims,
      names,
      places,
    });
    const allowed = new Set([
      "Casserole",
      "Mousakas",
      "Greece · Established tradition",
      DISH_FACT_MISSING,
    ]);
    for (const row of rows) {
      assert.ok(
        allowed.has(row.value),
        `${row.key} = ${row.value} came from nowhere`,
      );
    }
  });
  describe("the relationship kind, in words", () => {
    it("spells out the API's machine key", () => {
      const rows = buildDishFacts({
        canonicalName: "Moussaka",
        dimensions: [],
        names: [],
        places: [
          {
            slug: "greece",
            name: "Greece",
            relationship: "established_tradition",
            status: "evidenced",
          },
        ],
      });
      const by = Object.fromEntries(rows.map((r) => [r.key, r]));
      assert.equal(by.associatedWith?.value, "Greece · Established tradition");
    });

    it("reads the migration's own label as what it actually is", () => {
      // "legacy_unreviewed" is NOT a relationship kind. It means the row
      // came from the old places & traditions list and no source supports
      // it. Printing the raw key would put a sentinel on the page.
      //
      // The shipped design goes one step further. It does not print
      // "Unverified association" either: that phrase says exactly what
      // the evidence badge already says, so the row said "unverified"
      // twice, in two vocabularies, in two styles.
      //
      // So for THIS kind the badge word moves into the VALUE and the
      // badge itself is dropped -- one account of the evidence, not two.
      // The value carries the evidence word; the badge is absent
      // because the value already carries it.
      const rows = buildDishFacts({
        canonicalName: "Moussaka",
        dimensions: [],
        names: [],
        places: [
          {
            slug: "greece",
            name: "Greece",
            relationship: "legacy_unreviewed",
            status: "evidenced",
          },
        ],
      });
      const by = Object.fromEntries(rows.map((r) => [r.key, r]));
      assert.equal(by.associatedWith?.value, "Greece · Documented");
      assert.ok(
        !by.associatedWith?.value.includes("legacy_unreviewed"),
        "the machine sentinel leaked onto the page",
      );
      // The evidence word is in the value, so it is not in the badge
      // too: the page says "Documented" once.
      assert.equal(by.associatedWith?.evidence, undefined);
    });

    it("shows an unknown kind rather than hiding it", () => {
      const rows = buildDishFacts({
        canonicalName: "Moussaka",
        dimensions: [],
        names: [],
        places: [
          {
            slug: "greece",
            name: "Greece",
            relationship: "some_new_kind",
            status: "evidenced",
          },
        ],
      });
      const by = Object.fromEntries(rows.map((r) => [r.key, r]));
      assert.equal(by.associatedWith?.value, "Greece · some new kind");
    });
  });
});

describe("Served as never contradicts the eyebrow", () => {
  // The eyebrow reads "Dish · Casserole · Main course" from a non-primary
  // course dimension or the legacy course category. The facts row used
  // to read only PRIMARY dimensions, so it said "No evidence" two lines
  // under an eyebrow that named the course.
  const served = (input: Partial<Parameters<typeof buildDishFacts>[0]>) =>
    buildDishFacts({
      canonicalName: "Moussaka",
      dimensions: [],
      names: [],
      places: [],
      ...input,
    }).find((row) => row.key === "servedAs")?.value;

  it("reads a course dimension that is not marked primary", () => {
    assert.equal(
      served({
        dimensions: [dim("course", "main-course", "Main course", false)],
      }),
      "Main course",
    );
  });

  it("falls back to the legacy course category, as the eyebrow does", () => {
    assert.equal(
      served({ legacyCourse: { name: "Main course" } }),
      "Main course",
    );
  });

  it("still says No evidence when nothing names the course", () => {
    assert.equal(served({ legacyCourse: null }), DISH_FACT_MISSING);
  });

  it("prefers a recorded serving value over the legacy course", () => {
    assert.equal(
      served({
        dimensions: [dim("serving", "meze", "Meze")],
        legacyCourse: { name: "Main course" },
      }),
      "Meze",
    );
  });
});
