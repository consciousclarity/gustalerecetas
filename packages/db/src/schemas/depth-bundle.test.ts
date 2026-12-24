import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { depthBundleSchema, SOURCE_UUID_NAMESPACE } from "./depth-bundle.js";

/**
 * The same uuidv5 the importer uses, so the test asserts the DERIVATION
 * rather than a hard-coded id that would only be checked against itself.
 *
 * RFC 4122 v5 is `sha1(namespace_bytes || name_bytes)` with the
 * version and variant bits set. There is NO separator byte: the
 * `0x00` separator belongs to v3, and adding one silently produces a
 * different -- but still well-formed -- uuid.
 */
function uuidv5(namespace: string, name: string): string {
  const ns = Buffer.from(namespace.replace(/-/g, ""), "hex");
  const nameBytes = Buffer.from(name, "utf8");
  const hash = createHash("sha1").update(ns).update(nameBytes).digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const h = hash.subarray(0, 16).toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * The FIRST culture item of a bundle under test.
 *
 * `noUncheckedIndexedAccess` says `items[0]` may be undefined, because
 * in general it may be -- an empty array. These tests all take a
 * bundle that HAS one, so the helper says so once, in one place,
 * instead of every test repeating a non-null assertion.
 */
function firstItem(
  b: ReturnType<typeof baseBundle>,
): (typeof b.culture_items)[number] {
  const item = b.culture_items[0];
  if (item === undefined) {
    throw new Error("the bundle under test has no culture items");
  }
  return item;
}

function baseBundle(over: Record<string, unknown> = {}) {
  return {
    format_version: 1,
    bundle_key: "dish.chongqing-hot-pot",
    dish: { slug: "chongqing-hot-pot", name: "Chongqing hot pot" },
    sources: [
      {
        key: "s01-difangzhi",
        id: uuidv5(SOURCE_UUID_NAMESPACE, "s01-difangzhi"),
        source_type: "web",
        title: "Chongqing intangible heritage: Chongqing hot pot",
      },
    ],
    culture_items: [
      {
        key: "ci-01",
        kind: "serving",
        label: "At the stall the diner cooked their own slices.",
        source: "s01-difangzhi",
        locator: "the paragraph beginning 毛肚火锅起源于清末民初",
        translations: [
          {
            locale: "en",
            label: "At the stall the diner cooked their own slices.",
          },
        ],
      },
    ],
    venues: [],
    ...over,
  };
}

describe("the depth bundle schema", () => {
  it("accepts a well-formed bundle", () => {
    const r = depthBundleSchema.safeParse(baseBundle());
    expect(r.success).toBe(true);
  });

  it("REJECTS a culture item's kind outside the DATABASE's vocabulary", () => {
    // `dish_culture_items.kind` has a CHECK constraint, so a kind
    // outside the list is refused by the WRITE -- after the bundle
    // parsed, the plan was built, and the diff was printed. The
    // schema refuses it here instead, where the message can name the
    // field.
    const b = baseBundle();
    firstItem(b).kind = "record" as never;
    expect(depthBundleSchema.safeParse(b).success).toBe(false);
  });

  it("ACCEPTS every kind the database allows", () => {
    for (const kind of [
      "occasion",
      "serving",
      "eating",
      "making",
      "meaning",
      "naming",
      "community_account",
    ]) {
      const b = baseBundle();
      firstItem(b).kind = kind as never;
      expect(depthBundleSchema.safeParse(b).success).toBe(true);
    }
  });

  it("REJECTS a venue's role outside the DATABASE's vocabulary", () => {
    const b = baseBundle({
      venues: [
        {
          key: "v-01",
          name: "Marine Parade Laksa",
          place_label: "Marine Parade, Singapore",
          role: "hawker stall where laksa was sold",
          source: "s01-difangzhi",
          locator: "the paragraph about the 1963 stall",
        },
      ],
    });
    expect(depthBundleSchema.safeParse(b).success).toBe(false);
  });

  it("ACCEPTS every venue role the database allows", () => {
    for (const role of ["credited_with", "early_recorded", "long_standing"]) {
      const b = baseBundle({
        venues: [
          {
            key: "v-01",
            name: "Marine Parade Laksa",
            place_label: "Marine Parade, Singapore",
            role,
            source: "s01-difangzhi",
            locator: "the paragraph about the 1963 stall",
          },
        ],
      });
      expect(depthBundleSchema.safeParse(b).success).toBe(true);
    }
  });

  it("REJECTS an unknown key -- a typo must not be ignored", () => {
    const r = depthBundleSchema.safeParse(
      baseBundle({ dish: { slug: "x", name_lable: "typo" } }),
    );
    expect(r.success).toBe(false);
  });

  it("REJECTS an unknown key inside a culture item", () => {
    const b = baseBundle();
    (firstItem(b) as Record<string, unknown>).place_lable = "typo";
    expect(depthBundleSchema.safeParse(b).success).toBe(false);
  });

  it("REJECTS a blank locator", () => {
    const b = baseBundle();
    firstItem(b).locator = "   ";
    expect(depthBundleSchema.safeParse(b).success).toBe(false);
  });

  it("REJECTS a missing locator", () => {
    const b = baseBundle();
    delete (firstItem(b) as Record<string, unknown>).locator;
    expect(depthBundleSchema.safeParse(b).success).toBe(false);
  });

  it("REJECTS two culture items with the same key", () => {
    const b = baseBundle();
    b.culture_items.push({ ...firstItem(b) });
    expect(depthBundleSchema.safeParse(b).success).toBe(false);
  });

  it("REJECTS two translations for the same locale", () => {
    const b = baseBundle();
    firstItem(b).translations.push({ locale: "en", label: "again" });
    expect(depthBundleSchema.safeParse(b).success).toBe(false);
  });

  it("REJECTS a bundle that declares nothing", () => {
    const b = baseBundle({ culture_items: [], venues: [] });
    expect(depthBundleSchema.safeParse(b).success).toBe(false);
  });

  it("REJECTS a wrong format_version", () => {
    expect(
      depthBundleSchema.safeParse(baseBundle({ format_version: 2 })).success,
    ).toBe(false);
  });

  it("REJECTS a bundle_key that is not stable-shaped", () => {
    expect(
      depthBundleSchema.safeParse(baseBundle({ bundle_key: "Not A Key" }))
        .success,
    ).toBe(false);
  });

  it("the source namespace is the agreed one", () => {
    expect(SOURCE_UUID_NAMESPACE).toBe("6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607");
  });

  it("ACCEPTS a culture item's canonical key", () => {
    const b = baseBundle();
    (firstItem(b) as Record<string, unknown>).canonical_key = "culture:3";
    expect(depthBundleSchema.safeParse(b).success).toBe(true);
  });

  it("REJECTS a malformed culture item canonical key", () => {
    for (const bad of ["culture:", "culture:x", "venue:3", "3", "culture:3a"]) {
      const b = baseBundle();
      (firstItem(b) as Record<string, unknown>).canonical_key = bad;
      expect(depthBundleSchema.safeParse(b).success).toBe(false);
    }
  });

  it("REJECTS a malformed venue canonical key", () => {
    for (const bad of ["venue:", "culture:3", "venue:x"]) {
      const b = baseBundle({
        venues: [
          {
            key: "v-01",
            name: "A hot-pot house",
            place_label: "Chongqing",
            role: "the original shop",
            source: "s01-difangzhi",
            locator: "the third paragraph",
            canonical_key: bad,
          },
        ],
      });
      expect(depthBundleSchema.safeParse(b).success).toBe(false);
    }
  });

  it("derives the pilot's culture item id from the canonical key", () => {
    // The id is DERIVED from the key, so the bundle stays portable:
    // the same bundle on another machine writes the same row id.
    expect(uuidv5(SOURCE_UUID_NAMESPACE, "culture:3")).toBe(
      "6fcc81ee-9e07-510a-ae75-7f356a424ada",
    );
    expect(uuidv5(SOURCE_UUID_NAMESPACE, "venue:3")).toBe(
      "e1d1ff2b-6cd2-501a-94c9-73b13b93bb54",
    );
  });

  it("derives the agreed source id for s01-difangzhi", () => {
    expect(uuidv5(SOURCE_UUID_NAMESPACE, "s01-difangzhi")).toBe(
      "1c8032bc-a727-50d1-b00e-ecabfd53b7a7",
    );
  });

  // ── the DEPTH blocks ──────────────────────────────────────────────
  //
  // The five blocks a bundle carries from Dish #2 onward: the
  // lineage, the ingredients, the ingredient categories, the journey
  // beats and the journey movements.

  it("accepts a bundle carrying all five depth blocks", () => {
    const b = baseBundle({
      lineages: [
        {
          key: "l01-lineage",
          lineage: "noodle-soup",
          role: "regional_variant",
          explanation: "A regional variant of the noodle soup lineage.",
          changed_elements: ["spice_profile"],
          confidence_level: "likely",
          sort_order: 1,
        },
      ],
      ingredients: [
        {
          key: "i01-ingredient",
          ingredient: "coconut-milk",
          position: 1,
          quantity: "200",
          unit: "g",
          is_optional: false,
          preparation_note: "Chopped.",
        },
      ],
      ingredient_categories: [
        {
          key: "c01-category",
          category: "noodle-soup",
          provenance: "preparation",
          status: "active",
        },
      ],
      journey_beats: [
        {
          key: "b01-first",
          place_name: "The first place",
          lat: 1.5,
          lng: 103.5,
          year_approx: 1900,
          label: "The first attested moment",
          confidence: "likely",
          source: "s01-difangzhi",
          locator: "the first paragraph",
          title: "A probe title",
          date_label: "c. 1900",
          date_precision: "circa",
          evidence_kind: "reference_work",
          place_role: "attestation",
          bounds: [1, 2, 103, 104],
          regions: ["SG"],
        },
      ],
      journey_movements: [
        {
          key: "m01-movement",
          from: "b01-first",
          to: "b01-second",
          label: "The move",
          confidence: "likely",
          source: "s01-difangzhi",
        },
      ],
    });
    const r = depthBundleSchema.safeParse(b);
    // The movement names a beat the bundle does not declare, so the
    // BUNDLE refuses it -- the check is a bundle-level refine, so
    // the issue's path is the bundle's, not the movement's.
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toMatch(
      /a journey movement names a beat the bundle does not declare/,
    );
  });

  it("ACCEPTS all five depth blocks when the movement's beats exist", () => {
    const b = baseBundle({
      lineages: [
        {
          key: "l01-lineage",
          lineage: "noodle-soup",
          role: "regional_variant",
          explanation: "A regional variant of the noodle soup lineage.",
          changed_elements: ["spice_profile"],
          confidence_level: "likely",
          sort_order: 1,
        },
      ],
      ingredients: [
        {
          key: "i01-ingredient",
          ingredient: "coconut-milk",
          position: 1,
          quantity: "200",
          unit: "g",
          is_optional: false,
          preparation_note: "Chopped.",
        },
      ],
      ingredient_categories: [
        {
          key: "c01-category",
          category: "noodle-soup",
          provenance: "preparation",
          status: "active",
        },
      ],
      journey_beats: [
        {
          key: "b01-first",
          place_name: "The first place",
          lat: 1.5,
          lng: 103.5,
          year_approx: 1900,
          label: "The first attested moment",
          confidence: "likely",
          source: "s01-difangzhi",
          locator: "the first paragraph",
          title: "A probe title",
          date_label: "c. 1900",
          date_precision: "circa",
          evidence_kind: "reference_work",
          place_role: "attestation",
          bounds: [1, 2, 103, 104],
          regions: ["SG"],
        },
        {
          key: "b02-second",
          place_name: "The second place",
          label: "The second attested moment",
          confidence: "possible",
          source: "s01-difangzhi",
          locator: "the second paragraph",
        },
      ],
      journey_movements: [
        {
          key: "m01-movement",
          from: "b01-first",
          to: "b02-second",
          label: "The move",
          confidence: "likely",
          source: "s01-difangzhi",
        },
      ],
    });
    const r = depthBundleSchema.safeParse(b);
    expect(r.success).toBe(true);
  });

  it("REJECTS a journey movement whose from and to are the same beat", () => {
    const b = baseBundle({
      journey_beats: [
        {
          key: "b01-first",
          place_name: "The first place",
          label: "A moment",
          confidence: "likely",
          source: "s01-difangzhi",
          locator: "the first paragraph",
        },
      ],
      journey_movements: [
        {
          key: "m01-movement",
          from: "b01-first",
          to: "b01-first",
          label: "The move",
          confidence: "likely",
          source: "s01-difangzhi",
        },
      ],
    });
    expect(depthBundleSchema.safeParse(b).success).toBe(false);
  });

  it("REJECTS an 'article-derived' category link with no status", () => {
    // The column is NOT NULL with the default 'active', and the
    // trigger refuses 'article-derived' with anything but
    // 'provisional'. An OMITTED status is therefore a refusal -- so
    // the schema refuses it here, where the message names the field.
    const b = baseBundle({
      ingredient_categories: [
        {
          key: "c01-category",
          category: "noodle-soup",
          provenance: "article-derived",
        },
      ],
    });
    const r = depthBundleSchema.safeParse(b);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toMatch(/provisional/);
  });

  it("ACCEPTS an 'article-derived' category link WITH 'provisional'", () => {
    const b = baseBundle({
      ingredient_categories: [
        {
          key: "c01-category",
          category: "noodle-soup",
          provenance: "article-derived",
          status: "provisional",
        },
      ],
    });
    expect(depthBundleSchema.safeParse(b).success).toBe(true);
  });

  it("derives the journey beat id from the dish and the key", () => {
    // The derivation is what makes the second apply a no-op rather
    // than a duplicate row.
    expect(uuidv5(SOURCE_UUID_NAMESPACE, "journey-beat:laksa:b01-first")).toBe(
      "facf8d61-e9e1-5b93-92f4-57b12f3a11d5",
    );
    expect(
      uuidv5(SOURCE_UUID_NAMESPACE, "journey-movement:laksa:m01-movement"),
    ).toBe("d528499f-bdae-585d-92e6-0db87f2ee3ea");
  });
});

describe("a practice note's divergence axes (0077)", () => {
  const form = (over: Record<string, unknown> = {}) => ({
    key: "p-form",
    kind: "preparation",
    sequence: 1,
    dimension: "regional_style",
    label: "Kitakata",
    what_changes: "Thick, flat, curly aged noodles in a clear soup.",
    source: "s01-difangzhi",
    locator: "the passage the claim comes from",
    ...over,
  });

  it("ACCEPTS a form with axes, a place id and a target dish id", () => {
    const b = baseBundle({
      practice_notes: [
        form({
          divergence_axes: {
            geographic_granularity: "city",
            base_thickener: "clear pork and dried-sardine soup",
            orthographic_variants: ["喜多方ラーメン"],
          },
          geo_entity_id: "4f6aeb4a-e8ef-443d-94d4-2f59dbff9f44",
          target_dish_id: "66da6495-25f7-4f85-bc99-68f9b822a239",
        }),
      ],
    });
    const r = depthBundleSchema.safeParse(b);
    expect(r.success).toBe(true);
  });

  it("ACCEPTS a note with no axes at all (the 0-delta shape)", () => {
    const b = baseBundle({
      practice_notes: [form({ dimension: "cooking_technique" })],
    });
    expect(depthBundleSchema.safeParse(b).success).toBe(true);
  });

  it("REJECTS an axis key the reader never reads", () => {
    const b = baseBundle({
      practice_notes: [form({ divergence_axes: { made_up_axis: "city" } })],
    });
    expect(depthBundleSchema.safeParse(b).success).toBe(false);
  });

  it("REJECTS axes on a note the forms table never selects", () => {
    const b = baseBundle({
      practice_notes: [
        form({
          kind: "sensory",
          dimension: undefined,
          what_changes: undefined,
          sensory_text: "A portrait.",
          divergence_axes: { base_thickener: "a broth" },
        }),
      ],
    });
    const r = depthBundleSchema.safeParse(b);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toMatch(/regional_style/);
  });

  it("REJECTS a place id that is not a UUID", () => {
    const b = baseBundle({
      practice_notes: [form({ geo_entity_id: "kitakata" })],
    });
    expect(depthBundleSchema.safeParse(b).success).toBe(false);
  });

  it("REJECTS a blank axis value", () => {
    const b = baseBundle({
      practice_notes: [form({ divergence_axes: { base_thickener: "   " } })],
    });
    expect(depthBundleSchema.safeParse(b).success).toBe(false);
  });
});

describe("a practice note's canonical key", () => {
  const note = (over: Record<string, unknown> = {}) => ({
    key: "p-form",
    kind: "preparation",
    sequence: 1,
    dimension: "regional_style",
    label: "A form",
    what_changes: "What changes.",
    source: "s01-difangzhi",
    locator: "the passage",
    ...over,
  });

  it("ACCEPTS a canonical key naming the slug the row was created under", () => {
    const b = baseBundle({
      practice_notes: [
        note({
          canonical_key:
            "practice-note:ramen-japanese:p-ramen-sapporo-miso-and-tonkotsu",
        }),
      ],
    });
    expect(depthBundleSchema.safeParse(b).success).toBe(true);
  });

  it("ACCEPTS a note with no canonical key", () => {
    const b = baseBundle({ practice_notes: [note()] });
    expect(depthBundleSchema.safeParse(b).success).toBe(true);
  });

  it("REJECTS a canonical key that is not practice-note:<slug>:<key>", () => {
    for (const bad of [
      "practice-note:ramen",
      "culture:12",
      "ramen-japanese:p-x",
    ]) {
      const b = baseBundle({ practice_notes: [note({ canonical_key: bad })] });
      expect(depthBundleSchema.safeParse(b).success).toBe(false);
    }
  });
});
