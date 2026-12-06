/**
 * THE EDITORIAL PROMPT BUILDER.
 *
 * The suite needs no database, no MinIO and no network: it is pure text
 * and pure hashing.
 *
 * It exists because the prompt is the EDITORIAL DECISION. If a change to
 * the builder can drop the "no text" line, or can make a reordering of
 * the component list cost a MiniMax call, then the change is not a
 * refactor -- it costs money and it can ship a picture with a watermark
 * in it. This suite is the thing that catches it.
 */

import { describe, expect, it } from "vitest";
import {
  buildEditorialPrompt,
  canonicalizeBrief,
  hashBrief,
  hashPrompt,
  type IllustrationBrief,
  IMAGE_AFFECTING_BRIEF_FIELDS,
  NO_TEXT_INSTRUCTION,
} from "../src/lib/illustration-prompt.js";

const BRIEF: IllustrationBrief = {
  preparation: "Hainanese chicken rice, Singapore",
  servingMoment:
    "at the table, before the first spoonful, cut into four pieces",
  vessel: "a shallow white ceramic plate",
  angle: "directly overhead, flat lay",
  visibleComponents: [
    "poached chicken, sliced",
    "fragrant rice",
    "a halved boiled egg",
    "cucumber slices",
    "chilli slices",
    "dark soy sauce",
  ],
  exclusions: ["chopsticks", "hands", "a restaurant interior", "any text"],
  scopeCaption:
    "An illustration of chicken rice as it is served in Singapore. It shows the parts of the dish, not its history.",
  aspectRatio: "1:1",
};

describe("the editorial prompt", () => {
  it("names the preparation and the locality", () => {
    const prompt = buildEditorialPrompt(BRIEF);
    expect(prompt).toContain("Hainanese chicken rice, Singapore");
  });

  it("names the serving moment, the vessel and the viewpoint", () => {
    const prompt = buildEditorialPrompt(BRIEF);
    expect(prompt).toContain("before the first spoonful");
    expect(prompt).toContain("a shallow white ceramic plate");
    expect(prompt).toContain("directly overhead, flat lay");
  });

  it("asks for natural daylight", () => {
    expect(buildEditorialPrompt(BRIEF)).toContain("Natural daylight");
  });

  it("puts each visible component on its own line", () => {
    const prompt = buildEditorialPrompt(BRIEF);
    for (const component of BRIEF.visibleComponents) {
      expect(prompt).toContain(`- ${component}`);
    }
  });

  it("asks for the components to be clearly separated", () => {
    expect(buildEditorialPrompt(BRIEF)).toContain("clearly separated");
  });

  it("says the picture is a SINGLE ISOLATED SUBJECT, not a photograph of a meal", () => {
    // THE FIRST REAL GENERATION PROVED THIS MATTERS.
    //
    // A photograph-like laksa came back with a spoon in the bowl, a
    // hand holding it, a second bowl and two side dishes -- all of
    // which the editor had excluded. The model had not ignored the
    // instruction; the instruction had lost to the food-photograph
    // prior.
    //
    // So the prompt now states what the picture IS -- one isolated
    // subject on an empty surface, composed like a diagram -- before
    // it names the excluded things.
    const prompt = buildEditorialPrompt(BRIEF);
    expect(prompt).toContain("single, isolated subject");
    expect(prompt).toContain("not like a photograph of a meal");
    expect(prompt).toContain("no other dish");
    expect(prompt).toContain("no utensil of any kind");
    expect(prompt).toContain("no person");
  });

  it("lists every exclusion", () => {
    const prompt = buildEditorialPrompt(BRIEF);
    for (const exclusion of BRIEF.exclusions) {
      expect(prompt).toContain(`- ${exclusion}`);
    }
  });

  it("ALWAYS ends with the no-text instruction", () => {
    // Not "usually". ALWAYS. A picture with a stray numeral in it looks
    // like evidence, and a picture with a watermark in it is a licence
    // problem.
    expect(
      buildEditorialPrompt(BRIEF).trimEnd().endsWith(NO_TEXT_INSTRUCTION),
    ).toBe(true);
  });

  it("keeps the no-text instruction in a brief with nothing else in it", () => {
    const empty: IllustrationBrief = {
      preparation: "Plain rice",
      servingMoment: "served",
      vessel: "a bowl",
      angle: "overhead",
      visibleComponents: [],
      exclusions: [],
      scopeCaption: "",
      aspectRatio: "1:1",
    };
    expect(buildEditorialPrompt(empty)).toContain(NO_TEXT_INSTRUCTION);
  });

  it("omits the component and exclusion sections when they are empty", () => {
    const empty: IllustrationBrief = {
      ...BRIEF,
      visibleComponents: [],
      exclusions: [],
    };
    const prompt = buildEditorialPrompt(empty);
    expect(prompt).not.toContain("clearly separated");
    expect(prompt).toContain(NO_TEXT_INSTRUCTION);
  });

  it("trims the brief's strings", () => {
    const padded: IllustrationBrief = {
      ...BRIEF,
      preparation: "  Hainanese chicken rice  ",
      vessel: "   a plate   ",
    };
    const prompt = buildEditorialPrompt(padded);
    expect(prompt).toContain(
      "An editorial food illustration of Hainanese chicken rice.",
    );
    expect(prompt).toContain("It is served in a plate.");
  });
});

describe("the brief's canonical form", () => {
  it("holds exactly the image-affecting fields", () => {
    const canonical = canonicalizeBrief(BRIEF);
    expect(Object.keys(canonical).sort()).toEqual(
      [...IMAGE_AFFECTING_BRIEF_FIELDS].sort(),
    );
  });

  it("EXCLUDES the scope caption, because a caption is not an image input", () => {
    // Re-captioning an approved illustration must never cost a
    // regeneration.
    const canonical = canonicalizeBrief(BRIEF);
    expect("scopeCaption" in canonical).toBe(false);
  });

  it("sorts the two lists, so reordering cannot cost a call", () => {
    const reordered: IllustrationBrief = {
      ...BRIEF,
      visibleComponents: [...BRIEF.visibleComponents].reverse(),
      exclusions: [...BRIEF.exclusions].reverse(),
    };
    expect(canonicalizeBrief(reordered)).toEqual(canonicalizeBrief(BRIEF));
  });

  it("drops empty entries from the lists", () => {
    const withBlanks: IllustrationBrief = {
      ...BRIEF,
      visibleComponents: ["rice", "", "   ", "chilli"],
    };
    expect(canonicalizeBrief(withBlanks).visibleComponents).toEqual([
      "chilli",
      "rice",
    ]);
  });

  it("de-duplicates repeated entries", () => {
    const repeated: IllustrationBrief = {
      ...BRIEF,
      visibleComponents: ["rice", "rice", "chilli"],
    };
    expect(canonicalizeBrief(repeated).visibleComponents).toEqual([
      "chilli",
      "rice",
    ]);
  });
});

describe("the brief's hash", () => {
  it("is a sha256 hex", async () => {
    expect(await hashBrief(BRIEF)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("is the SAME for a reordered brief -- so a reorder costs no call", async () => {
    const reordered: IllustrationBrief = {
      ...BRIEF,
      visibleComponents: [...BRIEF.visibleComponents].reverse(),
      exclusions: [...BRIEF.exclusions].reverse(),
    };
    expect(await hashBrief(reordered)).toBe(await hashBrief(BRIEF));
  });

  it("is the SAME when only the scope caption changes", async () => {
    const recaptioned: IllustrationBrief = {
      ...BRIEF,
      scopeCaption: "A completely different caption.",
    };
    expect(await hashBrief(recaptioned)).toBe(await hashBrief(BRIEF));
  });

  it("DIFFERS when a component changes -- so a real edit DOES cost a call", async () => {
    const changed: IllustrationBrief = {
      ...BRIEF,
      visibleComponents: [...BRIEF.visibleComponents, "a sprig of mint"],
    };
    expect(await hashBrief(changed)).not.toBe(await hashBrief(BRIEF));
  });

  it("DIFFERS when the aspect ratio changes", async () => {
    const changed: IllustrationBrief = { ...BRIEF, aspectRatio: "16:9" };
    expect(await hashBrief(changed)).not.toBe(await hashBrief(BRIEF));
  });

  it("DIFFERS when the exclusions change", async () => {
    const changed: IllustrationBrief = {
      ...BRIEF,
      exclusions: [...BRIEF.exclusions, "a napkin"],
    };
    expect(await hashBrief(changed)).not.toBe(await hashBrief(BRIEF));
  });

  it("DIFFERS when the angle changes", async () => {
    const changed: IllustrationBrief = {
      ...BRIEF,
      angle: "three-quarter view",
    };
    expect(await hashBrief(changed)).not.toBe(await hashBrief(BRIEF));
  });
});

describe("the prompt's hash", () => {
  it("is a sha256 hex", async () => {
    expect(await hashPrompt(buildEditorialPrompt(BRIEF))).toMatch(
      /^[0-9a-f]{64}$/,
    );
  });

  it("is the SAME for the same prompt", async () => {
    const a = await hashPrompt(buildEditorialPrompt(BRIEF));
    const b = await hashPrompt(buildEditorialPrompt(BRIEF));
    expect(a).toBe(b);
  });

  it("DIFFERS for a different prompt", async () => {
    const a = await hashPrompt(buildEditorialPrompt(BRIEF));
    const b = await hashPrompt(
      buildEditorialPrompt({ ...BRIEF, angle: "three-quarter view" }),
    );
    expect(a).not.toBe(b);
  });
});
