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
  /** The secondary line: what the row does NOT establish. */
  scopeNote: string | null;
  /** The editor's tier. The BADGE comes from `evidence`. */
  confidence: string | null;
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
  /** The citation the venue rests on. */
  citation: DepthCitation;
  /** The badge, computed from the source class. */
  evidence: DepthEvidence;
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
}

/** The anatomy section: the drawing and its numbered parts. */
export interface DepthAnatomy {
  media: DepthAnatomyMedia | null;
  parts: DepthAnatomyPart[];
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
