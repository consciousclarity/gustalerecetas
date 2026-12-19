/**
 * The SOURCES of a dish, as ONE list (docs/design/DISH-PAGE.md §4.11).
 *
 * WHY ONE LIST
 * -------------
 *
 * §4.6 says a history chapter shows "evidence label + `[n]` source",
 * and §4.11 says the sources section is an `<ol>` whose entries carry
 * `id="source-‹n›"`. So the `[n]` a chapter shows and the `[n]` a
 * source row shows MUST be the same number, or the citation points
 * at the wrong document.
 *
 * That means the list is built ONCE, and BOTH sides read from it.
 *
 * AND THE LIST IS THE UNION.
 *
 * A dish has two kinds of source:
 *
 *   * the dish's own `sources` -- the Wikipedia reference, the
 *     ingredient sources, the claims sources; and
 *   * the SOURCES ITS CHAPTERS CITE -- the NHB report behind a
 *     chapter, the academic paper behind another.
 *
 * The chapters' sources are the ones a reader checks when they doubt
 * a chapter, so they belong in the list. And a chapter's source that
 * is NOT in the list is a citation to nothing.
 *
 * So the list is the union, ordered:
 *
 *   1. the dish's own sources, in their own order -- they come first
 *      because they are what the page is about; then
 *   2. the chapters' sources, in the order the chapters cite them.
 *
 * A document in both appears ONCE, keyed by its `sourceId`. Two
 * citation rows pointing at one document are one document, and a
 * reader who counts the entries has to land on the same number the
 * chapter's citation shows.
 *
 * THE NUMBERING IS THE SAME FUNCTION
 * ----------------------------------
 *
 * `numberSources` is used by the sources list AND by the history
 * chapters. Two independent numberings would differ the moment a
 * source were added, and a citation that points at the wrong document
 * is a silent, unfixable error.
 */
import type { DishCitation, SourceClass } from "../types/dish";

/**
 * The source a chapter cites.
 *
 * The journey's beats carry a source with a `sourceId` -- the
 * DOCUMENT's id -- and the dish's own sources carry one too. So they
 * can be matched, and one document is one row.
 */
export interface ChapterSourceLike {
  id?: string | null;
  sourceId?: string | null;
  title?: string | null;
  url?: string | null;
  year?: string | number | null;
  /**
   * THE CHAPTER'S PLACE IN THE JOURNEY.
   *
   * It is the chapter's NUMBER, and the sources row's back-link uses
   * it to build the anchor the link lands on: `chapter-‹n›`.
   */
  sequence?: number | null;
  /**
   * THE CHAPTER'S OWN TITLE.
   *
   * It is what the reader recognises the claim by, so it is what the
   * "Supports:" back-link says. The chapter's `label` is a
   * paragraph, and a row that carries a paragraph is a wall.
   */
  chapterTitle?: string | null;
  /**
   * The tier.
   *
   * A STRING and not the `SourceClass` union, because the journey's
   * beat sources type it as a string: the API may send a tier the web
   * does not know yet, and the tier words are looked up in a map
   * that falls back to "Unclassified" for one it does not know.
   */
  sourceClass?: string | null;
  location?: string | null;
  citationText?: string | null;
}

/**
 * THE SOURCE'S KEY.
 *
 * The DOCUMENT's id -- `sourceId` -- and not the citation row's `id`.
 *
 * Two citation rows may point at one document, and a reader looking at
 * `[3]` expects to find that document, not one of two rows that
 * happen to share it.
 */
export function sourceKey(source: {
  sourceId?: string | null;
  id?: string | null;
}): string | null {
  return source.sourceId ?? source.id ?? null;
}

/**
 * A TIER, IF IT IS ONE THE SITE KNOWS.
 *
 * The API may send a tier the web has no words for, and a tier with no
 * words would have to be rendered as something. So an unknown tier
 * becomes NO tier, and the row says "Unclassified" -- which is the
 * truth: the site does not know what kind of document this is.
 */
export function toSourceClass(
  tier: string | null | undefined,
): SourceClass | null {
  if (!tier) return null;
  const known: SourceClass[] = ["S1", "S2", "S3", "S4", "S5", "S6", "S7"];
  return known.includes(tier as SourceClass) ? (tier as SourceClass) : null;
}

/**
 * A YEAR, AS A NUMBER.
 *
 * The dish's own sources carry `year` as a number and the chapters'
 * sources carry it as a string, so it is normalised here rather than
 * at each use.
 */
export function toYear(
  year: string | number | null | undefined,
): number | null {
  if (year == null) return null;
  const parsed = typeof year === "number" ? year : Number.parseInt(year, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * THE LOCATORS, BY SOURCE KEY.
 *
 * §4.11's source row shows "locators used" -- and a source that backs
 * three chapters has THREE locators, one per claim. The beat carries
 * its own locator, so the locators are collected from the beats as
 * the list is built.
 */
export function locatorsBySource(
  beats: {
    source?: ChapterSourceLike | null;
    locator?: string | null;
  }[],
): Record<string, string[]> {
  const locators: Record<string, string[]> = {};
  for (const beat of beats) {
    if (!beat.source || !beat.locator) continue;
    const key = sourceKey(beat.source);
    if (!key) continue;
    const list = locators[key] ?? [];
    if (!list.includes(beat.locator)) list.push(beat.locator);
    locators[key] = list;
  }
  return locators;
}

/**
 * BUILD THE DISH'S ONE SOURCE LIST.
 *
 * The dish's own sources first, then the chapters' sources in the
 * order the chapters cite them. A document in both appears once.
 */
export function buildSourceList(
  dishSources: DishCitation[],
  chapterSources: ChapterSourceLike[],
): DishCitation[] {
  const byKey = new Map<string, DishCitation>();
  const order: string[] = [];

  for (const source of dishSources) {
    const key = sourceKey(source);
    if (!key) continue;
    if (byKey.has(key)) continue;
    byKey.set(key, source);
    order.push(key);
  }

  for (const source of chapterSources) {
    const key = sourceKey(source);
    if (!key) continue;
    if (byKey.has(key)) continue;
    /*
        A CHAPTER'S SOURCE, PROMOTED TO A ROW.

        It is the same shape as a dish source -- a document, with a
        title, a year, a locator and a host -- so it can be numbered
        and anchored and linked to like any other.
    */
    byKey.set(key, {
      id: source.id ?? key,
      sourceId: key,
      title: source.title ?? source.citationText ?? null,
      sourceType: source.citationText ?? "Source",
      sourceClass: toSourceClass(source.sourceClass),
      publisher: null,
      url: source.url ?? null,
      year: toYear(source.year),
      location: source.location ?? null,
      claimText: null,
      citationText: source.citationText ?? source.title ?? null,
      addedAt: "",
      authors: null,
      language: null,
      reliability: null,
    });
    order.push(key);
  }

  return order
    .map((key) => byKey.get(key))
    .filter((source): source is DishCitation => Boolean(source));
}

/**
 * THE NUMBERS, BY SOURCE KEY.
 *
 * §4.11: `id="source-‹n›"`, and §4.6's chapter shows `[n]`.
 *
 * Computed ONCE from the list's own order, so the two agree.
 */
export function numberSources(sources: DishCitation[]): Record<string, number> {
  const numbers: Record<string, number> = {};
  for (const source of sources) {
    const key = sourceKey(source);
    if (key && !(key in numbers)) {
      numbers[key] = Object.keys(numbers).length + 1;
    }
  }
  return numbers;
}

/**
 * A SOURCE'S ANCHOR.
 *
 * `source-‹n›` -- the id the chapter's `[n]` links to.
 */
export function sourceAnchorId(number: number): string {
  return `source-${number}`;
}

/**
 * THE CLAIMS A SOURCE BACKS.
 *
 * §4.11: "`Supports:` back-links to the claims".
 *
 * A source that backs three chapters backs three claims, and the row
 * links to each of them -- so the reader can go from the source to the
 * claim and back.
 *
 * THE LINK IS THE CHAPTER'S ANCHOR.
 *
 * The chapters are anchored `chapter-‹n›`, in the chapters' own
 * order. So the back-link is a fragment link to that anchor, and it
 * does not need the source's number: it needs the chapter's.
 *
 * AND THE CLAIM TEXT IS THE CHAPTER'S TITLE.
 *
 * "Supports: The wharf pots of the late Qing" -- the title is what
 * the chapter is called, which is what the reader recognises. The
 * chapter's `label` is a paragraph, and a row that carries a
 * paragraph is a wall.
 */
export interface ClaimBackLink {
  /** The chapter's anchor id. */
  anchor: string;
  /** The chapter's title -- what the reader recognises it by. */
  title: string;
}

export function claimsBySource(
  beats: ChapterSourceLike[],
): Record<string, ClaimBackLink[]> {
  const claims: Record<string, ClaimBackLink[]> = {};

  for (const beat of beats) {
    const key = sourceKey(beat);
    if (!key) continue;
    const list = claims[key] ?? [];
    /*
        A CHAPTER APPEARS ONCE.

        Two beats may cite the same source, and they are two different
        claims -- so each is listed. But the same beat twice is one
        claim, and listing it twice would make the row repeat itself.
    */
    if (beat.sequence == null) continue;
    const anchor = chapterAnchorId(beat.sequence);
    if (list.some((claim) => claim.anchor === anchor)) continue;
    list.push({ anchor, title: beat.chapterTitle ?? beat.title ?? "" });
    claims[key] = list;
  }

  return claims;
}

/**
 * A CHAPTER'S ANCHOR.
 *
 * `chapter-‹n›` -- the id the sources row's back-link lands on.
 */
export function chapterAnchorId(sequence: number): string {
  return `chapter-${sequence}`;
}

/**
 * THE NUMBER A CHAPTER SHOWS.
 *
 * By the source's DOCUMENT id, so the chapter and the sources list
 * agree. `null` when the chapter's source is not in the list, and the
 * chapter then shows no number rather than a number that points at
 * nothing.
 */
export function chapterSourceNumber(
  chapterSource: ChapterSourceLike | null | undefined,
  numbers: Record<string, number>,
): number | null {
  if (!chapterSource) return null;
  const key = sourceKey(chapterSource);
  if (!key) return null;
  return numbers[key] ?? null;
}
