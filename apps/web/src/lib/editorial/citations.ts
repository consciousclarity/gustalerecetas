/**
 * ONE NUMBER PER DOCUMENT, FOR THE WHOLE PAGE.
 *
 * Only the history chapters had numbered sources. Culture items, venues,
 * the flavour profile and the side dishes each printed their own source
 * title and badge, so the Sources section listed 4 of laksa's 14 documents.
 *
 * Every claim on the page now registers its source here and gets a number.
 * The superscript, the margin note, the chapter's phone drawer and the ledger
 * all read the same list.
 */

export interface CitationInput {
  title?: string | null;
  label?: string | null;
  url?: string | null;
  href?: string | null;
  year?: string | number | null;
  publisher?: string | null;
  sourceId?: string | null;
  sourceClass?: string | null;
}

export interface LedgerNote {
  /** The claim's anchor on the page. */
  anchor: string;
  /** What the reader calls the claim. */
  claim: string;
  /** What the record does not establish. */
  limit?: string | null;
  /** The words of the source, in its own language. */
  original?: { text: string; language: string; lang?: string } | null;
}

export interface LedgerEntry {
  number: number;
  key: string;
  title: string;
  url: string | null;
  year: string | null;
  publisher: string | null;
  sourceId: string | null;
  sourceClass: string | null;
  locators: string[];
  notes: LedgerNote[];
}

export type Evidence = "documented" | "likely" | "disputed" | "unverified";

/** What a claim on the page carries. */
export interface Cited {
  number: number | null;
  evidence: Evidence;
}

const normaliseUrl = (url: string) =>
  url
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/[#?].*$/, "")
    .replace(/\/+$/, "");

/** Parameters that say where a click came from, not which document it is. */
const TRACKING = /^(utm_|fbclid|gclid|mc_|ref$|share$)/i;

/**
 * The document's key: where it is, or what it is called.
 *
 * The query stays. On many archives it IS the document: two Korea.net
 * articles differ only in `?articleId=`.
 */
export function documentKey(source: CitationInput): string | null {
  const url = source.url ?? source.href;
  if (url?.trim()) {
    const query = (url.split("#")[0]?.split("?")[1] ?? "")
      .split("&")
      .filter((p) => p && !TRACKING.test(p))
      .sort()
      .join("&");
    return `url:${normaliseUrl(url)}${query ? `?${query}` : ""}`;
  }
  const title = (source.title ?? source.label)?.trim().toLowerCase();
  return title ? `title:${title}` : null;
}

export class SourceLedger {
  private readonly byKey = new Map<string, LedgerEntry>();

  /** Register a source and return its number. A second call finds the first. */
  cite(
    source: CitationInput | null | undefined,
    use?: { note?: LedgerNote; locator?: string | null },
  ): number | null {
    if (!source) return null;
    const key = documentKey(source);
    if (!key) return null;
    let entry = this.byKey.get(key);
    if (!entry) {
      entry = {
        number: this.byKey.size + 1,
        key,
        title: (source.title ?? source.label ?? "Source").trim(),
        url: source.url ?? source.href ?? null,
        year: source.year == null ? null : String(source.year),
        publisher: source.publisher ?? null,
        sourceId: source.sourceId ?? null,
        sourceClass: source.sourceClass ?? null,
        locators: [],
        notes: [],
      };
      this.byKey.set(key, entry);
    } else {
      // The history rows know the tier and the id; the culture rows do not.
      entry.sourceId ??= source.sourceId ?? null;
      entry.sourceClass ??= source.sourceClass ?? null;
      entry.year ??= source.year == null ? null : String(source.year);
    }
    if (use?.locator && !entry.locators.includes(use.locator))
      entry.locators.push(use.locator);
    // Two instructions can sit under one anchor. Each is its own claim.
    const { note } = use ?? {};
    if (
      note &&
      !entry.notes.some(
        (n) => n.anchor === note.anchor && n.claim === note.claim,
      )
    )
      entry.notes.push(note);
    return entry.number;
  }

  entries(): LedgerEntry[] {
    return [...this.byKey.values()];
  }
}

/**
 * QUIET BASELINE, LOUD EXCEPTIONS.
 *
 * A documented or likely claim shows its number and nothing else. The label
 * is for the reader who has to be warned.
 */
export type ExceptionBadge = "Disputed" | "Oral tradition" | "Unverified";

export function exceptionBadge(input: {
  evidence: string | null | undefined;
  oral?: boolean;
}): ExceptionBadge | null {
  if (input.evidence === "disputed") return "Disputed";
  if (input.oral) return "Oral tradition";
  if (input.evidence === "documented" || input.evidence === "likely")
    return null;
  return "Unverified";
}

/** Text that says it is a legend, a family story or a telling. */
export const isOralTradition = (text: string | null | undefined): boolean =>
  /\b(legends?|folklore|folk ?tale|as told by|oral (?:account|tradition|history)|is said to|palace story|family story|stories (?:say|tell))\b/i.test(
    text ?? "",
  );
