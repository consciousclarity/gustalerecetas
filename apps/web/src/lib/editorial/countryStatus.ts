/**
 * THE COUNTRY'S STATUS, FROM THE DISH'S OWN CLAIMS.
 *
 * The header read a static column, `legacy_unreviewed`, that nobody updated
 * as research arrived. Tom Yum said "Thailand · Unverified" above ten
 * documented Thai records and a UNESCO inscription.
 *
 * So the status is computed. A country is documented when a Documented claim
 * on this page places the dish there.
 *
 * WHAT THIS DOES NOT SAY. "Associated with" is not "invented in". A record
 * that the dish was ADOPTED or RECEIVED somewhere does not count, because it
 * says the dish came from elsewhere, and nothing here moves the map's origin
 * pin.
 */
import type { DishDepthResponse } from "../dishDepth.ts";
import { registersIn } from "./facts.ts";

/** Beat roles that say the dish came here from somewhere else. */
const ARRIVED = new Set(["reception", "adaptation"]);

export interface CountryBeat {
  id: string;
  placeName: string | null;
  label?: string | null;
  title?: string | null;
  confidence: string | null;
  placeRole?: string | null;
  source: { title?: string | null } | null;
}

export interface CountrySupport {
  documented: boolean;
  /** How many records on this page rest there. */
  count: number;
  claimIds: string[];
}

const LANGUAGES = [
  "en",
  "es",
  "fr",
  "de",
  "it",
  "pt",
  "id",
  "ms",
  "th",
  "zh",
  "ja",
  "ko",
  "vi",
  "ar",
  "hi",
  "tr",
  "el",
];

/** The country's names, in the languages our sources are written in. */
export function countryNames(isoCode: string, name?: string | null): string[] {
  const names = new Set<string>();
  if (name) names.add(name);
  for (const language of LANGUAGES) {
    try {
      const n = new Intl.DisplayNames([language], { type: "region" }).of(
        isoCode,
      );
      if (n && n !== isoCode) names.add(n);
    } catch {
      // An ISO code Intl does not know has only the name we were given.
    }
  }
  return [...names];
}

function mentions(text: string | null | undefined, names: readonly string[]) {
  if (!text) return false;
  const hay = text.toLocaleLowerCase();
  return names.some((name) => {
    const needle = name.toLocaleLowerCase();
    let at = hay.indexOf(needle);
    while (at >= 0) {
      // Scripts without spaces have no word boundary to check.
      if (!/\p{Script=Latin}/u.test(needle)) return true;
      const before = hay[at - 1] ?? " ";
      const after = hay[at + needle.length] ?? " ";
      if (!/\p{L}/u.test(before) && !/\p{L}/u.test(after)) return true;
      at = hay.indexOf(needle, at + 1);
    }
    return false;
  });
}

export function countrySupport(input: {
  isoCode: string | null | undefined;
  name: string;
  depth: Pick<DishDepthResponse, "culture" | "practice"> | null;
  beats: readonly CountryBeat[];
}): CountrySupport {
  const names = input.isoCode
    ? countryNames(input.isoCode, input.name)
    : [input.name];
  const claimIds: string[] = [];

  for (const item of input.depth?.culture ?? []) {
    if (item.evidence === "documented" && mentions(item.placeLabel, names)) {
      claimIds.push(item.id);
    }
  }
  for (const beat of input.beats) {
    if (
      beat.confidence === "documented" &&
      beat.source &&
      !ARRIVED.has(beat.placeRole ?? "") &&
      mentions(beat.placeName, names)
    ) {
      claimIds.push(beat.id);
    }
  }
  // An entry in an official register, recorded for this country. The
  // context kind says what the note is about, not how good its source is.
  for (const note of input.depth?.practice?.notes ?? []) {
    if (
      note.kind === "present_day" &&
      note.contextKind === "documented_reception" &&
      note.evidence === "documented" &&
      mentions(note.country, names) &&
      registersIn(`${note.label}. ${note.difference ?? ""}`).length > 0
    ) {
      claimIds.push(note.id);
    }
  }
  return { documented: claimIds.length > 0, count: claimIds.length, claimIds };
}
