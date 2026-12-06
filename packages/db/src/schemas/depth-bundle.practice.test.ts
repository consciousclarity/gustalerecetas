import { describe, expect, it } from "vitest";
import { depthBundleSchema } from "./depth-bundle.js";

/**
 * PHASE D -- THE PRACTICE NOTES.
 *
 * The bundle's new section carries the dish's preparations, its sensory
 * portrait, its "at the table" instructions, its kitchen questions, its
 * present-day contexts and its optional interactive study.
 *
 * Three things are proved here:
 *
 * 1. THE SECTION IS OPTIONAL. A bundle with no practice note still
 *    validates, and still parses to an EMPTY practice_notes array. That
 *    is what keeps every existing bundle 0-delta idempotent.
 *
 * 2. THE COMPARISON'S HONESTY RULE IS ENFORCED AT AUTHORING TIME. A
 *    preparation note with no dimension, or with no statement of what
 *    changes, is REJECTED -- so the reader is never handed a comparison
 *    that compares nothing.
 *
 * The 0-DELTA GUARANTEE for the five PUBLISHED bundles is proved in
 * scripts/test-bundle-practice-notes.py, because the bundles are YAML
 * and the repo reads them with Python -- the importer's own language.
 */
describe("the depth bundle schema -- the practice notes", () => {
  const baseNote = {
    key: "p-dolsot",
    kind: "preparation",
    dimension: "vessel",
    sequence: 1,
    label: "Dolsot bibimbap",
    label_local: "돌솥비빔밥",
    what_changes: "The rice is served in a heated stone bowl.",
    how_achieved: "The bowl is heated over a flame before the rice goes in.",
    what_is_perceived: "The rice crusts at the bottom and stays hot.",
    source: "s01-difangzhi",
    locator: "the paragraph on the dolsot",
  };

  it("ACCEPTS a well-formed practice note", () => {
    const r = depthBundleSchema.safeParse({
      format_version: 1,
      bundle_key: "dish.bibimbap",
      dish: { slug: "bibimbap", name: "Bibimbap" },
      sources: [
        {
          key: "s01-difangzhi",
          id: "11111111-1111-4111-8111-111111111111",
          source_type: "web",
          title: "A source",
        },
      ],
      culture_items: [
        {
          key: "ci-01",
          kind: "serving",
          label: "A culture item.",
          source: "s01-difangzhi",
          locator: "a locator",
        },
      ],
      practice_notes: [baseNote],
    });
    expect(r.success).toBe(true);
  });

  it("the section is OPTIONAL -- a bundle with no practice note still parses", () => {
    const r = depthBundleSchema.safeParse({
      format_version: 1,
      bundle_key: "dish.chongqing-hot-pot",
      dish: { slug: "chongqing-hot-pot", name: "Chongqing hot pot" },
      sources: [
        {
          key: "s01-difangzhi",
          id: "11111111-1111-4111-8111-111111111111",
          source_type: "web",
          title: "A source",
        },
      ],
      culture_items: [
        {
          key: "ci-01",
          kind: "serving",
          label: "A culture item.",
          source: "s01-difangzhi",
          locator: "a locator",
        },
      ],
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.practice_notes).toEqual([]);
    }
  });

  it("REJECTS a preparation note with NO dimension -- a comparison with no axis is a list of facts", () => {
    const r = depthBundleSchema.safeParse({
      format_version: 1,
      bundle_key: "dish.bibimbap",
      dish: { slug: "bibimbap", name: "Bibimbap" },
      sources: [
        {
          key: "s01",
          id: "11111111-1111-4111-8111-111111111111",
          source_type: "web",
          title: "A source",
        },
      ],
      culture_items: [
        {
          key: "ci-01",
          kind: "serving",
          label: "A culture item.",
          source: "s01",
          locator: "a locator",
        },
      ],
      practice_notes: [{ ...baseNote, dimension: undefined }],
    });
    expect(r.success).toBe(false);
  });

  it("REJECTS a preparation note that does NOT say what changes", () => {
    const r = depthBundleSchema.safeParse({
      format_version: 1,
      bundle_key: "dish.bibimbap",
      dish: { slug: "bibimbap", name: "Bibimbap" },
      sources: [
        {
          key: "s01",
          id: "11111111-1111-4111-8111-111111111111",
          source_type: "web",
          title: "A source",
        },
      ],
      culture_items: [
        {
          key: "ci-01",
          kind: "serving",
          label: "A culture item.",
          source: "s01",
          locator: "a locator",
        },
      ],
      practice_notes: [{ ...baseNote, what_changes: undefined }],
    });
    expect(r.success).toBe(false);
  });

  it("REJECTS a present-day context with no PLACE -- a context with no place is a generalisation", () => {
    const r = depthBundleSchema.safeParse({
      format_version: 1,
      bundle_key: "dish.bibimbap",
      dish: { slug: "bibimbap", name: "Bibimbap" },
      sources: [
        {
          key: "s01",
          id: "11111111-1111-4111-8111-111111111111",
          source_type: "web",
          title: "A source",
        },
      ],
      culture_items: [
        {
          key: "ci-01",
          kind: "serving",
          label: "A culture item.",
          source: "s01",
          locator: "a locator",
        },
      ],
      practice_notes: [
        {
          key: "ctx-01",
          kind: "present_day",
          context_kind: "adoption",
          label: "In the United States",
        },
      ],
    });
    expect(r.success).toBe(false);
  });

  it("REJECTS a study with no KIND", () => {
    const r = depthBundleSchema.safeParse({
      format_version: 1,
      bundle_key: "dish.bibimbap",
      dish: { slug: "bibimbap", name: "Bibimbap" },
      sources: [
        {
          key: "s01",
          id: "11111111-1111-4111-8111-111111111111",
          source_type: "web",
          title: "A source",
        },
      ],
      culture_items: [
        {
          key: "ci-01",
          kind: "serving",
          label: "A culture item.",
          source: "s01",
          locator: "a locator",
        },
      ],
      practice_notes: [
        {
          key: "st-01",
          kind: "study",
          label: "A study",
        },
      ],
    });
    expect(r.success).toBe(false);
  });

  it("REJECTS two notes claiming the SAME place in the same kind", () => {
    const r = depthBundleSchema.safeParse({
      format_version: 1,
      bundle_key: "dish.bibimbap",
      dish: { slug: "bibimbap", name: "Bibimbap" },
      sources: [
        {
          key: "s01",
          id: "11111111-1111-4111-8111-111111111111",
          source_type: "web",
          title: "A source",
        },
      ],
      culture_items: [
        {
          key: "ci-01",
          kind: "serving",
          label: "A culture item.",
          source: "s01",
          locator: "a locator",
        },
      ],
      practice_notes: [
        baseNote,
        { ...baseNote, key: "p-other" },
      ],
    });
    expect(r.success).toBe(false);
  });

  it("REJECTS a duplicate note key", () => {
    const r = depthBundleSchema.safeParse({
      format_version: 1,
      bundle_key: "dish.bibimbap",
      dish: { slug: "bibimbap", name: "Bibimbap" },
      sources: [
        {
          key: "s01",
          id: "11111111-1111-4111-8111-111111111111",
          source_type: "web",
          title: "A source",
        },
      ],
      culture_items: [
        {
          key: "ci-01",
          kind: "serving",
          label: "A culture item.",
          source: "s01",
          locator: "a locator",
        },
      ],
      practice_notes: [baseNote, { ...baseNote, sequence: 2 }],
    });
    expect(r.success).toBe(false);
  });

  it("ALLOWS the same place in the same kind on a DIFFERENT dimension", () => {
    //
    // THE DIMENSION IS PART OF A NOTE'S PLACE.
    //
    // The comparison orders the notes WITHIN a dimension, so a dish
    // may hold a vessel number 1 AND a regional-style number 1 at the
    // same time -- bibimbap does exactly that, with its dolsot and its
    // Jeonju style. A schema that refused this would make the
    // comparison impossible to author.
    const r = depthBundleSchema.safeParse({
      format_version: 1,
      bundle_key: "dish.bibimbap",
      dish: { slug: "bibimbap", name: "Bibimbap" },
      sources: [
        {
          key: "s01",
          id: "11111111-1111-4111-8111-111111111111",
          source_type: "web",
          title: "A source",
        },
      ],
      culture_items: [
        {
          key: "ci-01",
          kind: "serving",
          label: "A culture item.",
          source: "s01",
          locator: "a locator",
        },
      ],
      practice_notes: [
        { ...baseNote, key: "p-vessel", dimension: "vessel", sequence: 1 },
        {
          ...baseNote,
          key: "p-style",
          dimension: "regional_style",
          sequence: 1,
        },
      ],
    });
    expect(r.success).toBe(true);
  });

  it("REJECTS the same place in the same kind on the SAME dimension", () => {
    const r = depthBundleSchema.safeParse({
      format_version: 1,
      bundle_key: "dish.bibimbap",
      dish: { slug: "bibimbap", name: "Bibimbap" },
      sources: [
        {
          key: "s01",
          id: "11111111-1111-4111-8111-111111111111",
          source_type: "web",
          title: "A source",
        },
      ],
      culture_items: [
        {
          key: "ci-01",
          kind: "serving",
          label: "A culture item.",
          source: "s01",
          locator: "a locator",
        },
      ],
      practice_notes: [
        { ...baseNote, key: "p-a", dimension: "vessel", sequence: 1 },
        { ...baseNote, key: "p-b", dimension: "vessel", sequence: 1 },
      ],
    });
    expect(r.success).toBe(false);
  });

});
