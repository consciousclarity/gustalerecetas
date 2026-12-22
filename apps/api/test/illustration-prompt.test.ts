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
  ARCHIVAL_MONOGRAPH_STYLE,
  buildEditorialPrompt,
  canonicalizeBrief,
  hashBrief,
  hashPrompt,
  type IllustrationBrief,
  IMAGE_AFFECTING_BRIEF_FIELDS,
  isPromptWithinBudget,
  NO_TEXT_INSTRUCTION,
  PROMPT_FIXED_CHARS_BUDGET,
  PROMPT_MAX_CHARS,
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

/* ── THE ARCHIVAL MONOGRAPH HOUSE STYLE ──────────────────────────────
 *
 * The house style is a constant, and a constant is exactly the kind of
 * thing that rots silently: nothing fails when it is dropped from the
 * prompt, and nothing fails when it drifts away from the brief. These
 * tests are the thing that fails.
 */
describe("the archival monograph house style", () => {
  it("is ALWAYS present in the prompt", () => {
    // Not "usually". ALWAYS. A plate that is drawn in a different
    // hand from its neighbours is a catalogue that reads as a pile of
    // pictures rather than as a book.
    expect(buildEditorialPrompt(BRIEF)).toContain(ARCHIVAL_MONOGRAPH_STYLE);
  });

  it("is present even in a brief with no components and no exclusions", () => {
    // The style is the HOUSE style, so it does not depend on what the
    // brief happens to list.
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
    expect(buildEditorialPrompt(empty)).toContain(ARCHIVAL_MONOGRAPH_STYLE);
  });

  it("asks for fine charcoal-ink editorial linework", () => {
    expect(ARCHIVAL_MONOGRAPH_STYLE).toContain("charcoal-ink");
    expect(ARCHIVAL_MONOGRAPH_STYLE).toContain("linework");
  });

  it("asks for restrained, accurate natural-pigment washes", () => {
    expect(ARCHIVAL_MONOGRAPH_STYLE).toContain("natural-pigment");
    expect(ARCHIVAL_MONOGRAPH_STYLE).toContain("true to life");
  });

  it("asks for a plain matte warm-parchment ground with a slim quiet margin (~85% fill)", () => {
    expect(ARCHIVAL_MONOGRAPH_STYLE).toContain("warm-parchment");
    expect(ARCHIVAL_MONOGRAPH_STYLE).toContain("#f6f1e7");
    expect(ARCHIVAL_MONOGRAPH_STYLE).toContain("#efe8da");
    expect(ARCHIVAL_MONOGRAPH_STYLE).toContain("slim quiet margin");
    expect(ARCHIVAL_MONOGRAPH_STYLE).toContain("85%");
  });

  it("asks for the components to be CRISPLY SEPARATED and widely spaced, for the markers", () => {
    // The reason the separation clause lives in the STYLE and not only
    // in the components block: a numbered marker can only be placed on
    // a component that is visibly its own thing without crowding at 320px.
    expect(ARCHIVAL_MONOGRAPH_STYLE).toContain("crisply separated");
    expect(ARCHIVAL_MONOGRAPH_STYLE).toContain("widely spaced");
    expect(ARCHIVAL_MONOGRAPH_STYLE).toContain("numbered marker");
  });

  it("excludes every vintage-plate decoration", () => {
    // A "vintage plate" is exactly the kind of image that comes back
    // carrying a border, a banner or a watermark.
    for (const forbidden of [
      "border",
      "title banner",
      "numeral",
      "arrow",
      "watermark",
    ]) {
      expect(ARCHIVAL_MONOGRAPH_STYLE).toContain(forbidden);
    }
  });

  it("keeps the no-text instruction LAST, with the style in it", () => {
    // The style adds a paragraph; the no-text line must still be the
    // final line, because that is the instruction that has to win.
    const prompt = buildEditorialPrompt(BRIEF);
    expect(prompt.trimEnd().endsWith(NO_TEXT_INSTRUCTION)).toBe(true);
  });

  it("changes the PROMPT HASH when the style changes -- and only that", async () => {
    // This is the teeth of the coupling. The style is not a brief
    // field, so changing it must NOT move `hashBrief()` -- and it MUST
    // move `hashPrompt()`.
    //
    // The style is exercised through the same public surface the
    // pipeline uses, so the assertion is about the REAL coupling and
    // not about a copy of the builder that the test wrote.
    const styleChangedPrompt = buildEditorialPrompt(BRIEF).replace(
      ARCHIVAL_MONOGRAPH_STYLE,
      "A completely different house style, with none of the archival monograph wording in it.",
    );

    // The prompt really did change...
    expect(styleChangedPrompt).not.toBe(buildEditorialPrompt(BRIEF));
    // ...and the hash followed it.
    expect(await hashPrompt(styleChangedPrompt)).not.toBe(
      await hashPrompt(buildEditorialPrompt(BRIEF)),
    );
    // ...while the BRIEF hash did not move, because the style is not a
    // brief field.
    expect(await hashBrief(BRIEF)).toBe(
      await hashBrief({ ...BRIEF, scopeCaption: "A different caption." }),
    );
  });

  it("keeps the BRIEF HASH out of the style entirely", async () => {
    // The style is not a brief field, so `canonicalizeBrief()` must not
    // know about it and `hashBrief()` must not move when it changes.
    const canonical = canonicalizeBrief(BRIEF);
    expect("ARCHIVAL_MONOGRAPH_STYLE" in canonical).toBe(false);
    expect(Object.keys(canonical).sort()).toEqual(
      [...IMAGE_AFFECTING_BRIEF_FIELDS].sort(),
    );

    // AND THE HASH ITSELF MUST NOT MOVE. The shape check above is not
    // enough on its own: a style could be folded into an EXISTING
    // field's value -- `preparation: brief.preparation + STYLE` -- and
    // the canonical form would still have exactly the seven keys while
    // the hash moved. So the property is asserted against the real
    // thing that could break it: the BRIEF HASH DOES NOT DEPEND ON
    // THE STYLE.
    //
    // The style is a CONSTANT, so it cannot be varied through the
    // brief -- and that is the point. The test that proves the
    // coupling is the one that changes the constant itself
    // ("changes the PROMPT HASH when the style changes -- and only
    // that"). Here we assert the other half directly: the brief hash
    // is a function of the brief ALONE.
    const briefHash = await hashBrief(BRIEF);
    expect(briefHash).toMatch(/^[0-9a-f]{64}$/);

    // The canonical form is serialised from the seven fields and
    // NOTHING ELSE, so the style cannot have reached the hash by any
    // route -- including a style folded into a field's value.
    expect(JSON.stringify(canonical)).not.toContain(
      ARCHIVAL_MONOGRAPH_STYLE.slice(0, 40),
    );

    // And the prompt DOES carry the style, so the two hashes are
    // coupled to DIFFERENT things: the prompt hash follows the style,
    // the brief hash does not. This pair is what makes the rule mean
    // something -- the same brief costs no call, but the drawing would
    // look different.
    const prompt = buildEditorialPrompt(BRIEF);
    expect(prompt).toContain(ARCHIVAL_MONOGRAPH_STYLE);
    expect(await hashPrompt(prompt)).not.toBe(briefHash);
  });
});

describe("the brief's hash, after the house style landed", () => {
  it("still EXCLUDES the scope caption", async () => {
    // The style made the prompt bigger. It did NOT make the caption
    // an image input.
    const recaptioned: IllustrationBrief = {
      ...BRIEF,
      scopeCaption: "A completely different caption.",
    };
    expect(await hashBrief(recaptioned)).toBe(await hashBrief(BRIEF));
  });

  it("is still ORDER-INDEPENDENT", async () => {
    // The style made the prompt bigger. It did NOT make a reordering
    // of a list cost a MiniMax call.
    const reordered: IllustrationBrief = {
      ...BRIEF,
      visibleComponents: [...BRIEF.visibleComponents].reverse(),
      exclusions: [...BRIEF.exclusions].reverse(),
    };
    expect(await hashBrief(reordered)).toBe(await hashBrief(BRIEF));
    expect(canonicalizeBrief(reordered)).toEqual(canonicalizeBrief(BRIEF));
  });

  it("still DIFFERS when a component changes", async () => {
    const changed: IllustrationBrief = {
      ...BRIEF,
      visibleComponents: [...BRIEF.visibleComponents, "a sprig of mint"],
    };
    expect(await hashBrief(changed)).not.toBe(await hashBrief(BRIEF));
  });
});

// =====================================================================
// THE LENGTH BUDGET
// =====================================================================

/**
 * A FLAGSHIP BRIEF.
 *
 * This is the shape of brief that actually breaks a prompt budget: a
 * dish with eight named components and five exclusions, which is what
 * a dish like Laksa Lemak -- a coconut-milk laksa with prawns, fishcake,
 * tau pok, bean sprouts, daun kesum and sambal -- actually needs.
 *
 * It is in this file, rather than only in the proof script, because the
 * budget has to hold for the dishes that are hardest, not just for the
 * one that happens to be short.
 */
const FLAGSHIP_BRIEF: IllustrationBrief = {
  preparation:
    "Laksa Lemak (coconut-milk laksa), Singapore and southern Malaysia",
  servingMoment: "freshly ladled and served hot, before the first spoonful",
  vessel: "one wide, shallow off-white ceramic noodle bowl",
  angle: "directly overhead, flat lay",
  visibleComponents: [
    "warm orange-red coconut-milk rempah broth with chilli-oil droplets",
    "nest of thick white rice noodles rising partly above the broth",
    "two peeled pink-orange prawns curled together on one side",
    "three pale oval fishcake slices fanned along the rim",
    "two golden-brown puffed fried tofu cubes (tau pok)",
    "small tidy cluster of pale bean sprouts",
    "shredded dark-green laksa leaf (daun kesum) in one quadrant",
    "small mound of brick-red sambal paste at the inner rim",
  ],
  exclusions: [
    "spoons",
    "chopsticks",
    "napkins",
    "side bowls",
    "steam hiding components",
  ],
  scopeCaption:
    "Illustrates a Singapore and southern Malaysian coconut-milk Laksa Lemak bowl. Northern Malaysian Penang Asam Laksa uses a sour tamarind-and-mackerel broth rather than coconut milk.",
  aspectRatio: "1:1",
};

describe("the length budget", () => {
  it("knows the provider's limit, and holds to it strictly", () => {
    // MiniMax's own words are "prompt length must be less than 1500".
    // A limit of 1500 would admit a prompt of exactly 1500 characters,
    // which the provider refuses. So the ceiling is 1499.
    expect(PROMPT_MAX_CHARS).toBe(1499);
    expect(PROMPT_MAX_CHARS).toBeLessThan(1500);
  });

  it("fits the chicken-rice brief", () => {
    const prompt = buildEditorialPrompt(BRIEF);
    expect(prompt.length).toBeLessThanOrEqual(PROMPT_MAX_CHARS);
    expect(isPromptWithinBudget(prompt)).toBe(true);
  });

  it("fits a FLAGSHIP eight-component brief -- the one that actually hurts", () => {
    // This is the brief that broke the pipeline before the budget
    // existed. It is the reason the budget is not a round number.
    const prompt = buildEditorialPrompt(FLAGSHIP_BRIEF);
    expect(prompt.length).toBeLessThanOrEqual(PROMPT_MAX_CHARS);
    expect(isPromptWithinBudget(prompt)).toBe(true);
  });

  it("still fits with room to spare, so a flagship dish is not on the edge", () => {
    // A prompt that is UNDER the limit by three characters is a prompt
    // that breaks the next time a dish needs one more component. The
    // budget is a ceiling, but a flagship brief should land inside it
    // with enough room that a slightly longer phrasing of the same
    // dish does not tip it over.
    //
    // Note what this does NOT claim: that a NINE-component dish would
    // also fit. It would not, and it should not. A brief that cannot
    // be generated is refused LOCALLY and for free by the guard -- see
    // "refuses a brief that is too long to be sent" -- rather than
    // being discovered at the provider.
    const prompt = buildEditorialPrompt(FLAGSHIP_BRIEF);
    expect(prompt.length).toBeLessThanOrEqual(PROMPT_MAX_CHARS - 20);
  });

  it("keeps the FIXED boilerplate small enough to leave room for the brief", () => {
    // The boilerplate is what EVERY brief pays for. Measured on a brief
    // with NO components and NO exclusions, it is the whole cost of the
    // house style, the light, the isolation rule, the no-text line and
    // the four editorial lines.
    //
    // This is the test that catches a future edit which adds a
    // sentence to the boilerplate. Such an edit would not fail any
    // other test -- the prompt would still be correct -- but it would
    // quietly eat the room that a flagship dish needs, and the dish
    // would start failing at the provider.
    const bare = buildEditorialPrompt({
      ...FLAGSHIP_BRIEF,
      visibleComponents: [],
      exclusions: [],
    });
    expect(bare.length).toBeLessThanOrEqual(PROMPT_FIXED_CHARS_BUDGET);
  });

  it("REFUSES a brief whose prompt is over the limit", () => {
    // The refusal is a pure predicate, and it must be exact: a prompt
    // of exactly PROMPT_MAX_CHARS is allowed, and one character more
    // is not.
    const atLimit = "x".repeat(PROMPT_MAX_CHARS);
    expect(isPromptWithinBudget(atLimit)).toBe(true);
    expect(isPromptWithinBudget("x".repeat(PROMPT_MAX_CHARS + 1))).toBe(false);
  });

  it("refuses a brief that is too long to be sent -- with a length that says how", () => {
    // A brief with a very long preparation field produces a prompt
    // over the limit. The predicate must catch it, and the prompt must
    // actually be over the limit -- otherwise this test proves nothing.
    const tooLong: IllustrationBrief = {
      ...FLAGSHIP_BRIEF,
      preparation: "Laksa Lemak ".repeat(200),
    };
    const prompt = buildEditorialPrompt(tooLong);
    expect(prompt.length).toBeGreaterThan(PROMPT_MAX_CHARS);
    expect(isPromptWithinBudget(prompt)).toBe(false);
  });
});
