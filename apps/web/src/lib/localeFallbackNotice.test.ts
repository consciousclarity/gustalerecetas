/**
 * THE ENGLISH-FALLBACK NOTICE.
 *
 * The ADR says: when a reader asks for a dish page in their language
 * and the dish has no translation there, the page says SO -- it does
 * not swap the content silently.
 *
 * So the notice has two halves, and both are checked here:
 *
 *   1. THE CONDITION. The notice shows when the locale the API SERVED
 *      is not the locale that was ASKED for, and the one served is
 *      English. Any other difference -- a dish that exists in French
 *      and was asked for in German, say -- is a different case and the
 *      API reports it with its own pair.
 *
 *   2. THE WIRING. The localised route must read that pair, and the
 *      body it renders must carry the notice. This is asserted
 *      against the SOURCE, because the condition itself is a
 *      comparison of two fields and a source assertion is the honest
 *      way to hold the shape of the decision.
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(HERE, "..", rel), "utf8");

const LOCALE_PAGE = read("components/DishLocalePage.astro");
const MODEL = read("lib/dishPageModel.ts");
const MOCK = read("../scripts/mock-api.mjs");

describe("the English-fallback notice", () => {
  it("the localised route reads the locale the API SERVED and the one it was ASKED for", () => {
    assert.match(
      LOCALE_PAGE,
      /data\.requestedLocale\s*!==\s*data\.locale/,
      "the notice's condition must compare the served locale with the requested one",
    );
    assert.match(
      LOCALE_PAGE,
      /data\.locale\s*===\s*"en"/,
      "the notice is for a page served in English, and only for that",
    );
  });

  it("the notice is rendered when the condition holds", () => {
    assert.match(
      LOCALE_PAGE,
      /servedEnglish\s*&&\s*\(/,
      "the notice must be conditional on the served locale",
    );
    assert.match(
      LOCALE_PAGE,
      /gst-locale-notice/,
      "the notice must have a class the stylesheet can find",
    );
    assert.match(
      LOCALE_PAGE,
      /role="status"/,
      "the notice must be announced, not only seen",
    );
  });

  it("the notice says the page is being shown in English", () => {
    assert.match(
      LOCALE_PAGE,
      /shown in English/,
      "the notice must say what the reader is looking at",
    );
  });

  it("the model asks the API for the dish in the reader's language", () => {
    assert.match(
      MODEL,
      /language/,
      "the model must pass the locale to the API",
    );
    assert.match(
      LOCALE_PAGE,
      /buildDishPageModel\(\{[\s\S]*?language:\s*locale/,
      "the localised route must ask for the dish in ITS locale",
    );
  });

  it("the mock answers a locale-aware request the way the API does", () => {
    // The mock must report BOTH locales, or the notice can never fire
    // against a mock build -- and a locale page that silently serves
    // English is exactly what the ADR forbids.
    assert.match(
      MOCK,
      /requestedLocale/,
      "the mock must report the locale that was asked for",
    );
    assert.match(
      MOCK,
      /locale/,
      "the mock must report the locale that was served",
    );
    assert.match(
      MOCK,
      /hasTranslatedProse/,
      "the mock must require translated prose, not only a translated name",
    );
  });

  it("an untranslated locale page gets noindex and leaves every hreflang set", () => {
    assert.match(
      LOCALE_PAGE,
      /noindex=\{servedEnglish\}/,
      "an untranslated locale page must pass noindex={servedEnglish} to Layout",
    );
    assert.match(
      LOCALE_PAGE,
      /servedEnglish\s*\?\s*\[\]\s*:\s*hreflangAlternates/,
      "an untranslated locale page must emit no hreflang alternates",
    );
  });
});
