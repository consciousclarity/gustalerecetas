import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  type BibliographyBeat,
  buildBibliography,
  citationLabel,
  citationMarker,
  hostFromUrl,
  plainLocator,
  stripCaptureKey,
} from "./journeyBibliography.ts";

/** A source, with the fields a beat carries. */
function source(
  id: string,
  over: Partial<BibliographyBeat["source"]> = {},
): NonNullable<BibliographyBeat["source"]> {
  return {
    id,
    title: `the title of ${id}`,
    url: `https://example.org/${id}`,
    citationText: null,
    year: 1900,
    sourceClass: "S2",
    ...over,
  };
}

function beat(
  id: string,
  src: BibliographyBeat["source"],
  locator: string | null = "p. 12",
): BibliographyBeat {
  return { id, source: src, locator, authors: null };
}

/** A stand-in for the site's own tier words. */
const tier = (c: string | null | undefined) =>
  c === "S1" ? "Primary historical" : c === "S2" ? "Scholarly" : "Other";

describe("the journey's bibliography", () => {
  describe("buildBibliography", () => {
    it("numbers the sources from one, in the beats' own order", () => {
      const a = source("s1");
      const b = source("s2");
      const bib = buildBibliography([beat("b1", a), beat("b2", b)], tier);

      assert.equal(bib.items.length, 2);
      assert.equal(bib.items[0].number, 1);
      assert.equal(bib.items[1].number, 2);
      assert.equal(bib.items[0].sourceId, "s1");
      assert.equal(bib.items[1].sourceId, "s2");
    });

    it("gives a source ONE number, however many beats use it", () => {
      const a = source("s1");
      const b = source("s2");
      const bib = buildBibliography(
        [beat("b1", a), beat("b2", b), beat("b3", a)],
        tier,
      );

      // Three beats, TWO sources.
      assert.equal(bib.items.length, 2);
      assert.equal(bib.numbersBySourceId.s1, 1);
      assert.equal(bib.numbersBySourceId.s2, 2);
    });

    it("is STABLE -- the same beats give the same numbers", () => {
      const a = source("s1");
      const b = source("s2");
      const beats = [beat("b1", a), beat("b2", b)];
      const first = buildBibliography(beats, tier);
      const second = buildBibliography(beats, tier);
      assert.deepEqual(
        first.items.map((i) => i.number),
        second.items.map((i) => i.number),
      );
      assert.deepEqual(
        first.items.map((i) => i.sourceId),
        second.items.map((i) => i.sourceId),
      );
    });

    it("skips a beat with no source", () => {
      const a = source("s1");
      const bib = buildBibliography([beat("b1", null), beat("b2", a)], tier);
      assert.equal(bib.items.length, 1);
      assert.equal(bib.items[0].sourceId, "s1");
      // The numbering does not skip a number for the sourceless beat.
      assert.equal(bib.items[0].number, 1);
    });

    it("groups by source class, in class order", () => {
      const primary = source("s1", { sourceClass: "S1" });
      const scholarly = source("s2", { sourceClass: "S2" });
      const bib = buildBibliography(
        [beat("b1", scholarly), beat("b2", primary)],
        tier,
      );

      assert.equal(bib.groups.length, 2);
      // S1 first, even though the S2 beat came first in the journey.
      assert.equal(bib.groups[0].key, "S1");
      assert.equal(bib.groups[0].label, "Primary historical");
      assert.equal(bib.groups[1].key, "S2");
    });

    it("puts a source with no class in its own group, last", () => {
      const known = source("s1", { sourceClass: "S1" });
      const unknown = source("s2", { sourceClass: null });
      const bib = buildBibliography(
        [beat("b1", unknown), beat("b2", known)],
        tier,
      );

      assert.equal(bib.groups.length, 2);
      assert.equal(bib.groups[0].key, "S1");
      assert.equal(bib.groups[1].key, "unclassified");
      assert.equal(bib.groups[1].label, "Not classified");
    });

    it("uses the site's own words for the class", () => {
      const bib = buildBibliography(
        [beat("b1", source("s1", { sourceClass: "S3" }))],
        tier,
      );
      assert.equal(bib.groups[0].label, tier("S3"));
    });

    it("gives every item an anchor the inline citation can target", () => {
      const a = source("s1");
      const b = source("s2");
      const bib = buildBibliography([beat("b1", a), beat("b2", b)], tier);
      assert.equal(bib.items[0].anchorId, "bib-1");
      assert.equal(bib.items[1].anchorId, "bib-2");
    });

    it("keeps the locator, the year and the authors on the item", () => {
      const bib = buildBibliography(
        [
          {
            id: "b1",
            source: source("s1"),
            locator: "p. 12",
            authors: "A. Author",
          },
        ],
        tier,
      );
      assert.equal(bib.items[0].locator, "p. 12");
      assert.equal(bib.items[0].year, 1900);
      assert.equal(bib.items[0].authors, "A. Author");
    });

    it("is empty, and not broken, with no beats", () => {
      const bib = buildBibliography([], tier);
      assert.equal(bib.items.length, 0);
      assert.equal(bib.groups.length, 0);
      assert.deepEqual(bib.numbersBySourceId, {});
    });
  });

  describe("citationLabel", () => {
    it("prefers the citation text", () => {
      assert.equal(
        citationLabel({
          title: "A Title",
          url: "https://example.org/x",
          citationText: "The Bibliographic String",
        }),
        "The Bibliographic String",
      );
    });

    it("falls back to the title", () => {
      assert.equal(
        citationLabel({
          title: "A Title",
          url: "https://example.org/x",
          citationText: null,
        }),
        "A Title",
      );
    });

    it("falls back to the HOST, never the raw URL", () => {
      const label = citationLabel({
        title: null,
        url: "https://www.example.org/some/deep/path?q=1",
        citationText: null,
      });
      assert.equal(label, "example.org");
      assert.ok(!label.includes("/"));
      assert.ok(!label.includes("?"));
    });

    it("says 'Source' when there is nothing at all", () => {
      assert.equal(
        citationLabel({ title: null, url: null, citationText: null }),
        "Source",
      );
    });

    it("ignores a blank citation text", () => {
      assert.equal(
        citationLabel({
          title: "A Title",
          url: null,
          citationText: "   ",
        }),
        "A Title",
      );
    });
  });

  describe("hostFromUrl", () => {
    it("drops the www", () => {
      assert.equal(hostFromUrl("https://www.example.org/x"), "example.org");
    });
    it("is null for an unparseable URL", () => {
      assert.equal(hostFromUrl("not a url"), null);
    });
    it("is null for nothing", () => {
      assert.equal(hostFromUrl(null), null);
      assert.equal(hostFromUrl(undefined), null);
    });
  });

  describe("the capture key", () => {
    /*
     * THE RULE.
     *
     * A source's `citationText` carries the capture key -- the id the
     * research pass used to find the source again -- in front of the
     * name:
     *
     *     [s03-achard-dictionnaire-provence-1785] Dictionnaire de la
     *     Provence...
     *
     * The key is internal bookkeeping. It must never reach a reader's
     * face: it says "this came out of a spreadsheet" and it tells the
     * reader nothing they can use.
     */

    it("strips the key and keeps the name", () => {
      assert.equal(
        stripCaptureKey(
          "[s03-achard-dictionnaire-provence-1785] Dictionnaire de la Provence",
        ),
        "Dictionnaire de la Provence",
      );
    });

    it("keeps a string that has no key", () => {
      assert.equal(
        stripCaptureKey("Dictionnaire de la Provence"),
        "Dictionnaire de la Provence",
      );
    });

    it("keeps a string that is ONLY a key", () => {
      // Reduced to an empty string it would be worse than the key:
      // the label would say nothing at all.
      assert.equal(stripCaptureKey("[s03-achard]"), "[s03-achard]");
    });

    it("is empty for null and undefined", () => {
      assert.equal(stripCaptureKey(null), "");
      assert.equal(stripCaptureKey(undefined), "");
    });

    it("does not strip a bracket that is not at the start", () => {
      assert.equal(
        stripCaptureKey("Dictionnaire [tome I] de la Provence"),
        "Dictionnaire [tome I] de la Provence",
      );
    });

    it("is used by the citation label", () => {
      assert.equal(
        citationLabel({
          title: "Dictionnaire de la Provence",
          url: "https://archive.org/details/x",
          citationText: "[s03-achard] Dictionnaire de la Provence",
        }),
        "Dictionnaire de la Provence",
      );
    });

    it("falls back to the title when the citation is only a key", () => {
      assert.equal(
        citationLabel({
          title: "Dictionnaire de la Provence",
          url: null,
          citationText: "[s03-achard]",
        }),
        "Dictionnaire de la Provence",
      );
    });
  });

  describe("the locator", () => {
    /*
     * A locator is a quotation, and the research notes carry Markdown
     * emphasis in it. The bibliography prints locators as plain text,
     * so the asterisks were showing up literally on the page.
     */

    it("removes bold markers", () => {
      assert.equal(
        plainLocator("elle est signee par **17** restaurateurs"),
        "elle est signee par 17 restaurateurs",
      );
    });

    it("removes italic markers", () => {
      assert.equal(
        plainLocator("un *bouill-a baisse* rare"),
        "un bouill-a baisse rare",
      );
    });

    it("removes code markers", () => {
      assert.equal(
        plainLocator("la mention `bouill a baisse`"),
        "la mention bouill a baisse",
      );
    });

    it("keeps the WORDS exactly", () => {
      // A quotation is not ours to edit. Only the emphasis goes.
      assert.equal(
        plainLocator("**17** restaurateurs de Marseille, Cassis et Martigues"),
        "17 restaurateurs de Marseille, Cassis et Martigues",
      );
    });

    it("leaves a plain locator alone", () => {
      assert.equal(
        plainLocator("Seul connaisseur du plus ancien manuscrit"),
        "Seul connaisseur du plus ancien manuscrit",
      );
    });

    it("removes a BARE capture key inside the prose", () => {
      /*
       * A LOCATOR NAMES THE SOURCES THAT CORROBORATE IT.
       *
       * The live Chongqing locator reads: "pp.63-65, citing the 1949
       * primary record. Corroborated by s09-cng-lanyong and, for the
       * wharf labour, s23-technium-wan-dechsubha p.713."
       *
       * Those are capture keys -- the site's internal names for the
       * other sources. A reader has no way to look them up, so they
       * are noise at best, and they make the citation look broken
       * rather than careful.
       */
      assert.equal(
        plainLocator(
          "pp.63-65, citing the 1949 primary record. Corroborated by s09-cng-lanyong and, for the wharf labour, s23-technium-wan-dechsubha p.713.",
        ),
        "pp.63-65, citing the 1949 primary record, for the wharf labour, p.713.",
      );
    });

    it("removes a bare capture key and tidies the punctuation", () => {
      assert.equal(
        plainLocator("the 井字格 sentence in s02-cqcb-linwenyu."),
        "the 井字格 sentence in.",
      );
    });

    it("keeps a year that is not a key", () => {
      // "s02" alone is not a key -- a key is a slug of WORDS.
      assert.equal(
        plainLocator("cited in s02 of the collection, 1949."),
        "cited in s02 of the collection, 1949.",
      );
    });

    it("is empty for null", () => {
      assert.equal(plainLocator(null), "");
    });
  });

  describe("citationMarker", () => {
    it("gives the inline citation the source's number", () => {
      const a = source("s1");
      const b = source("s2");
      const bib = buildBibliography([beat("b1", a), beat("b2", b)], tier);

      const marker = citationMarker(bib, beat("b1", a));
      assert.ok(marker);
      assert.equal(marker.number, 1);
      assert.equal(marker.marker, "[1]");
      assert.equal(marker.anchorId, "bib-1");
    });

    it("gives the SAME number to a second beat using the same source", () => {
      const a = source("s1");
      const b = source("s2");
      const bib = buildBibliography([beat("b1", a), beat("b2", b)], tier);

      const marker = citationMarker(bib, beat("b3", a));
      assert.ok(marker);
      assert.equal(marker.marker, "[1]");
    });

    it("is null for a beat with no source", () => {
      const bib = buildBibliography([], tier);
      assert.equal(citationMarker(bib, beat("b1", null)), null);
    });

    it("is null for a source the bibliography does not know", () => {
      const bib = buildBibliography([beat("b1", source("s1"))], tier);
      assert.equal(citationMarker(bib, beat("b9", source("s9"))), null);
    });
  });
});
