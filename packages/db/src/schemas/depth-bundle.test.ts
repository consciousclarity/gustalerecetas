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
});
