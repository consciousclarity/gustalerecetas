/**
 * The depth reader's response, as the web side sees it.
 *
 * These types are the CONTRACT with `apps/api/src/routes/dishes-depth.ts`.
 * They are declared here rather than imported so the web bundle does
 * not pull the API's server code in.
 *
 * WHAT IS DELIBERATELY NOT HERE
 * ------------------------------
 * The response carries no `note`, no `source_locator` and no
 * `citation_text`. Those are in the database and are research
 * furniture: a note about how a name form was derived, a pointer into
 * a capture, and the research's own bibliographic string. A type that
 * omits them is the first place the rule is enforced on the web side.
 */

/**
 * The four labels, and no others.
 *
 * The badge is computed from the source class on the API side -- see
 * `apps/api/src/lib/depth-tier.ts`. The web side only renders it.
 */
export type DepthEvidence = "documented" | "likely" | "disputed" | "unverified";

/** The badge text, in the house's capitalisation. */
export const DEPTH_EVIDENCE_TEXT: Record<DepthEvidence, string> = {
  documented: "Documented",
  likely: "Likely",
  disputed: "Disputed",
  unverified: "Unverified",
};

/**
 * A citation, as the reader sees it.
 *
 * `label` is the PUBLISHER or the TITLE -- never the URL. The URL is
 * the `href`, and it is only ever visible as a link target, never as
 * the text a reader reads.
 */
export interface DepthCitation {
  /** The publisher, or the title when there is no publisher. */
  label: string;
  /** Where the link goes. The raw URL, as an href. */
  href: string | null;
  /** The work's title. */
  title: string;
  /** The publisher's name. */
  publisher: string | null;
  /** The year of publication, when known. */
  year: number | null;
}

/** One row of the Culture section. */
export interface DepthCultureItem {
  id: string;
  /** The kind of the row: eating, serving, custom. */
  kind: string;
  /** The place the row is about, when it is about a place. */
  placeLabel: string | null;
  /** The period the row is about, when it is about a period. */
  periodLabel: string | null;
  /** The row, as a plain sentence about the dish. */
  label: string;
  /**
   * WHO TELLS THE ACCOUNT.
   *
   * §4.3: the community account ends "— ‹attributed to›, ‹source›".
   * The account is one person's telling, and a paraphrase of it with
   * no name on it is an unattributed claim.
   *
   * It is on the CULTURE item and not only on the story, because the
   * community account IS a culture row -- it is a row of kind
   * "community" -- and it is the one row whose teller matters most.
   */
  attributedTo: string | null;
  /** The secondary line: what the row does NOT establish. */
  scopeNote: string | null;
  /** The editor's tier. The BADGE comes from `evidence`. */
  confidence: string | null;
  /** The row in the dish's own language, when `label` is a translation. */
  original?: { text: string; scopeNote?: string | null } | null;
  /** The citation the row rests on. */
  citation: DepthCitation;
  /** The badge, computed from the source class. */
  evidence: DepthEvidence;
}

/** One venue card. */
export interface DepthVenue {
  id: string;
  /** The venue's name. */
  name: string;
  /** The secondary line about the venue. */
  nameGloss: string | null;
  /** The place the venue is in. */
  placeLabel: string | null;
  /** The venue's role in the dish's story. */
  role: string;
  /** The years, when the row carries them. */
  yearsLabel: string | null;
  /**
   * The status, ALWAYS. A venue with no status carries
   * "status not checked" rather than an empty string, because the
   * owner asked for every card to show its status.
   */
  status: string;
  /** When the status was checked. */
  statusCheckedAt: string | null;
  /** The editor's tier. */
  confidence: string | null;
  /** The name, place and years in the source's language, when translated. */
  original?: { text: string } | null;
  /** The citation the venue rests on. */
  citation: DepthCitation;
  /** The badge, computed from the source class. */
  evidence: DepthEvidence;
}

/* ── THE LANGUAGE LABEL ──────────────────────────────────────────────────
 *
 * A READER SEES A LANGUAGE NAME, NOT A CODE.
 *
 * The row carries the code the database uses -- "zh", "en" -- because a
 * code is what a machine joins on and what a font lookup needs. A code
 * on the page is research furniture: "zh" tells a reader nothing they
 * did not already know, and it reads like a field value rather than a
 * language.
 *
 * So the code is translated here, at the edge, and the page shows
 * "Chinese" and "English". The map is deliberately small and
 * deliberately EXPLICIT: a code that is not in the map falls through
 * to the code itself rather than to a guess, because a wrong language
 * name is worse than an honest code.
 *
 * This is the reader's own map and not the house's `locales.ts`: that
 * module is about which locales the SITE serves, and this is about what
 * a name in the trail is written in. A dish's name can be in a language
 * the site has no page for.
 */
const LANGUAGE_LABELS: Record<string, string> = {
  zh: "Chinese",
  en: "English",
  ja: "Japanese",
  ko: "Korean",
  yue: "Cantonese",
  de: "German",
  es: "Spanish",
  fr: "French",
  it: "Italian",
  pt: "Portuguese",
  nl: "Dutch",
  ru: "Russian",
  ar: "Arabic",
  fa: "Persian",
  hi: "Hindi",
  bn: "Bengali",
  ta: "Tamil",
  te: "Telugu",
  th: "Thai",
  vi: "Vietnamese",
  id: "Indonesian",
  tl: "Tagalog",
  ms: "Malay",
  tr: "Turkish",
  el: "Greek",
  he: "Hebrew",
  la: "Latin",
};

/**
 * The language a name is written in, as a reader sees it.
 *
 * A code with no label in the map is returned as the code, so the
 * reader still sees something honest.
 */
export function languageLabel(code: string | null): string | null {
  if (!code) return null;
  const key = code.trim().toLowerCase();
  if (!key) return null;
  return LANGUAGE_LABELS[key] ?? code;
}

/** One name in the trail. */
export interface DepthNameForm {
  id: string;
  /** The name, in the script it was recorded in. */
  name: string;
  /** The language the name is in. */
  language: string | null;
  /** WHEN the form was in use, as a plain period. */
  dateLabel: string | null;
  /** The citation the name rests on. */
  citation: DepthCitation;
  /** The badge, computed from the source class. */
  evidence: DepthEvidence;
}

/** One account of how the dish came to be. */
export interface DepthStory {
  id: string;
  /** The account, in plain words. */
  claim: string;
  /** True when the accounts conflict and no winner is picked. */
  disputed: boolean;
  /** Who tells it. */
  attributedTo: string | null;
  /** The citation the account rests on. */
  citation: DepthCitation;
  /** The badge. A disputed account is "Disputed" whatever its class. */
  evidence: DepthEvidence;
}

/** One numbered part of the anatomy drawing. */
export interface DepthAnatomyPart {
  id: string;
  /** The number on the drawing. */
  number: number;
  /** The component the part belongs to. */
  componentRef: string;
  /** The marker as the reader sees it. */
  label: string;
  /** The Chinese term the marker carries. */
  labelZh: string | null;
  /** One line on what the part does. */
  whatItDoes: string | null;
  /** Where the marker sits, as a percentage of the drawing's width. */
  xPct: number;
  /** Where the marker sits, as a percentage of the drawing's height. */
  yPct: number;
  /** The citation the part rests on. */
  citation: DepthCitation | null;
  /** The badge, computed from the source class. */
  evidence: DepthEvidence;
}

/** The anatomy drawing itself. */
export interface DepthAnatomyMedia {
  /** Where the image is served from. */
  url: string;
  mimeType: string | null;
  width: number | null;
  height: number | null;
  /** The alternative text. */
  altText: string | null;
  /** Who made it. */
  credit: string | null;
  /** The licence it is under. */
  license: string | null;
  /**
   * THE AI-ILLUSTRATION PROVENANCE.
   *
   * Present ONLY when the picture is an AI-generated illustration. It
   * is ABSENT -- not null -- for a hand-authored drawing or a
   * photograph, so the web side tests for its presence rather than for
   * a flag.
   */
  aiIllustration?: {
    /** Production metadata. The page model removes it; never print it. */
    provider?: string | null;
    model?: string | null;
    generatedAt?: string | null;
    /** The plain-language scope sentence. */
    scopeCaption: string | null;
  };
}

/** The anatomy section: the drawing and its numbered parts. */
export interface DepthAnatomy {
  media: DepthAnatomyMedia | null;
  parts: DepthAnatomyPart[];
}

/**
 * PHASE D -- ONE PRACTICE NOTE.
 *
 * The shape comes from the API's `dish_practice_notes` table. The
 * fields that are always there are the ones every kind of note has;
 * the rest are present only for the kinds that use them, and the
 * reader decides which to draw.
 */
export interface DepthPracticeNote {
  id: string;
  /** Which kind of note this is. */
  kind: string;
  /** The note's position within its kind. */
  sequence: number;
  /** The comparison axis, for a preparation. */
  dimension: string | null;
  /** The note's own name. */
  label: string;
  /** The name as the local language writes it. */
  labelLocal: string | null;
  /** WHAT CHANGES -- the concrete difference, for a preparation. */
  whatChanges: string | null;
  /** HOW THE COOK ACHIEVES IT. */
  howAchieved: string | null;
  /** SOURCED FOOD-SCIENCE PROCESS MECHANISM (migration 0084). */
  mechanismText?: string | null;
  /** WHAT THE DINER PERCEIVES. */
  whatIsPerceived: string | null;
  /** The sensory portrait. */
  sensoryText: string | null;
  /** The "at the table" instructions. */
  instructionText: string | null;
  /** A practical question for a kitchen. */
  questionText: string | null;
  /** What the question establishes, or the answer. */
  answerText: string | null;
  /** The country, for a present-day context. */
  country: string | null;
  /** The region, for a present-day context. */
  region: string | null;
  /** How far the context is from the local tradition. */
  contextKind: string | null;
  /** What actually differs, for this context. */
  difference: string | null;
  /** Which kind of interactive study this is. */
  studyKind: string | null;
  /** The study's own payload. */
  studyPayload: unknown;
  /** The plain-language scope sentence for this note's image. */
  scopeCaption: string | null;
  /** This note's own image alt text. */
  altText: string | null;
  /** The document this note rests on, when the API sends it. */
  citation?: DepthCitation | null;
  /** The badge for that document. */
  evidence?: DepthEvidence;
  /** What the source does NOT establish. */
  scopeNote: string | null;
}

/** The whole depth response. */
export interface DishDepthResponse {
  dish: { id: string; slug: string };
  culture: DepthCultureItem[];
  venues: {
    /** The venues a reader can eat at today. */
    today: DepthVenue[];
    /** The venues in the dish's history. */
    history: DepthVenue[];
  };
  nameTrail: DepthNameForm[];
  stories: DepthStory[];
  anatomy: DepthAnatomy;
  /**
   * PHASE D -- the practice notes.
   *
   * The dish's preparations, its sensory portrait, its "at the table"
   * instructions, its kitchen questions, its present-day contexts and
   * its optional interactive study.
   *
   * It is ALWAYS present, and it is EMPTY on a database where
   * migration 0075 has not been applied -- the route asks for the
   * table rather than assuming it. So the web code never has to ask
   * whether the section exists, only whether it has anything in it.
   */
  practice: { notes: DepthPracticeNote[] };
}

/**
 * Whether the response has any content at all.
 *
 * The dish page uses this to decide whether the depth sections render
 * at all. A dish with no depth rows gets no depth nav and no depth
 * sections -- there is nothing there to point at.
 */
export function hasDepthContent(depth: DishDepthResponse | null): boolean {
  if (!depth) return false;
  return (
    depth.culture.length > 0 ||
    depth.venues.today.length > 0 ||
    depth.venues.history.length > 0 ||
    depth.nameTrail.length > 0 ||
    depth.stories.length > 0 ||
    depth.anatomy.parts.length > 0
  );
}
