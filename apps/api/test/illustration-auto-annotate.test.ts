/**
 * Unit tests for Vision auto-annotation prompt building, response parsing,
 * and fail-closed env gating (zero network / zero paid API calls).
 */

import { describe, expect, it } from "vitest";
import {
  autoAnnotateIllustration,
  buildAutoAnnotatePrompt,
  parseVisionAnnotations,
  resolveGeminiVisionEndpoints,
} from "../src/lib/illustration-auto-annotate.js";

describe("buildAutoAnnotatePrompt", () => {
  it("grounds the prompt in dish name, native names, scope caption, and known ingredients", () => {
    const prompt = buildAutoAnnotatePrompt({
      canonicalName: "Laksa",
      slug: "laksa",
      nativeNames: ["Laksa Lemak", "叻沙"],
      shortDescription: "Spicy Peranakan coconut noodle soup.",
      scopeCaption: "Illustrates a Singapore coconut-milk Laksa Lemak bowl.",
      ingredients: [
        { name: "Coconut milk", slug: "coconut-milk", role: "base" },
        { name: "Rice noodles", slug: "rice-noodles", role: "carrier" },
      ],
    });
    expect(prompt).toContain("Laksa");
    expect(prompt).toContain("Laksa Lemak");
    expect(prompt).toContain("coconut-milk");
    expect(prompt).toContain("rice-noodles");
    expect(prompt).toContain("xPct");
    expect(prompt).toContain("whatItDoes");
    // The model copied the dish's name onto a part, because the prompt
    // listed the dish's names as "Native / local names".
    expect(prompt).toContain("Names of the WHOLE DISH, never of one part");
  });
});

describe("parseVisionAnnotations", () => {
  it("drops a part name that is the dish's own name, in any script or case", () => {
    const part = (label: string, labelZh: string) => ({
      xPct: 10,
      yPct: 10,
      label,
      labelZh,
      whatItDoes: "Carries the bowl.",
    });
    const markers = [
      part("Coconut broth", "لاكسا"),
      part("Noodles", " LAKSA "),
      part("Laksa leaf", "Daun kesum"),
    ];
    const parts = parseVisionAnnotations(JSON.stringify({ markers }), [
      "Laksa",
      "لاكسا",
    ]);
    expect(parts.map((p) => p.labelZh)).toEqual([null, null, "Daun kesum"]);
  });

  it("parses markdown-fenced JSON, clamps coordinates, normalizes componentRef, and renumbers sequentially", () => {
    const raw = `\`\`\`json
{
  "markers": [
    {
      "number": 5,
      "xPct": 1.2,
      "yPct": 99.4,
      "label": "Tiger prawns",
      "labelZh": "Udang",
      "whatItDoes": "Adds sweet shellfish richness to the coconut broth.",
      "componentRef": "Tiger Prawns!"
    },
    {
      "xPct": 50.126,
      "yPct": 44.5,
      "label": "Laksa leaf",
      "labelZh": "Daun kesum",
      "whatItDoes": "Provides bright citrusy herbal aroma on top."
    }
  ]
}
\`\`\``;
    const out = parseVisionAnnotations(raw);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({
      number: 1,
      xPct: 4,
      yPct: 96,
      label: "Tiger prawns",
      labelZh: "Udang",
      whatItDoes: "Adds sweet shellfish richness to the coconut broth.",
      componentRef: "tiger-prawns",
      citationId: null,
    });
    expect(out[1]).toEqual({
      number: 2,
      xPct: 50.13,
      yPct: 44.5,
      label: "Laksa leaf",
      labelZh: "Daun kesum",
      whatItDoes: "Provides bright citrusy herbal aroma on top.",
      componentRef: "laksa-leaf",
      citationId: null,
    });
  });

  it("accepts a bare JSON array and stringified numbers cleanly", () => {
    const raw = `Here are the markers:\n[{"xPct":"42.5","yPct":"61.2","label":"Saffron broth","labelZh":"Bouillon au safran","whatItDoes":"Carries the saffron and fennel aroma.","componentRef":null}]`;
    const out = parseVisionAnnotations(raw);
    expect(out).toHaveLength(1);
    expect(out[0]).toEqual({
      number: 1,
      xPct: 42.5,
      yPct: 61.2,
      label: "Saffron broth",
      labelZh: "Bouillon au safran",
      whatItDoes: "Carries the saffron and fennel aroma.",
      componentRef: "saffron-broth",
      citationId: null,
    });
  });

  it("rescales 0-1000 Gemini normalized coordinates to 0-100 percentages and tolerates number: 0", () => {
    const raw = JSON.stringify({
      markers: [
        {
          number: 0,
          xPct: 450,
          yPct: 620,
          label: "Lemongrass stalk",
          labelZh: "ตะไคร้",
          whatItDoes: "Infuses citrusy fragrance into the clear broth.",
          componentRef: "lemongrass",
        },
      ],
    });
    const out = parseVisionAnnotations(raw);
    expect(out).toHaveLength(1);
    expect(out[0]).toEqual({
      number: 1,
      xPct: 45,
      yPct: 62,
      label: "Lemongrass stalk",
      labelZh: "ตะไคร้",
      whatItDoes: "Infuses citrusy fragrance into the clear broth.",
      componentRef: "lemongrass",
      citationId: null,
    });
  });

  it("rejects malformed JSON cleanly", () => {
    expect(() => parseVisionAnnotations("not json")).toThrow(
      /did not return valid JSON/i,
    );
  });

  it("rejects empty marker lists cleanly", () => {
    expect(() =>
      parseVisionAnnotations(JSON.stringify({ markers: [] })),
    ).toThrow(/expected markers schema/i);
  });
});

describe("resolveGeminiVisionEndpoints", () => {
  it("tries AI Studio first and falls back to Vertex AI Express for AQ. auth keys", () => {
    expect(
      resolveGeminiVisionEndpoints("gemini-2.5-flash", "AQ.example-token"),
    ).toEqual([
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      "https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent",
    ]);
  });

  it("uses only AI Studio for legacy AIza keys", () => {
    expect(
      resolveGeminiVisionEndpoints("gemini-2.5-flash", "AIzaSyExample"),
    ).toEqual([
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    ]);
  });
});

describe("autoAnnotateIllustration", () => {
  it("fails closed with 503 when live annotation is disabled or key is missing", async () => {
    await expect(
      autoAnnotateIllustration({
        dishId: "00000000-0000-0000-0000-000000000001",
        dishSlug: "laksa",
        mediaId: "00000000-0000-0000-0000-000000000002",
        apiKey: undefined,
        model: "gemini-2.5-flash",
        liveAnnotationAllowed: false,
      }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: "vision_not_configured",
    });
  });
});
