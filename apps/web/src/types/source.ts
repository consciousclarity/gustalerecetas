// Mirrors apps/api/src/routes/sources.ts
//
// A SOURCE is what a claim rests on. The source page answers one
// question: "what does this source support?"
//
// This is the LAST LEG of Journey 4 (D21-5):
//
//   "Claim to evidence. Thread page, claim 4 'Curry reaches Japan
//    through British contact', evidence label and source, SOURCE PAGE,
//    other dishes and places that source supports."
//
// The thread page renders the claim, its evidence label and its
// source. The source page then shows every other dish and place that
// the same source backs, so a reader can follow the evidence rather
// than take it on trust.

export type SourceType =
  | "book"
  | "article"
  | "web"
  | "video"
  | "audio"
  | "archive"
  | "personal_communication";

export type SourceReliability =
  | "primary"
  | "secondary"
  | "tertiary"
  | "weak"
  | "unrated";

export interface SourceSummary {
  id: string;
  title: string;
  sourceType: SourceType;
  authors: string[];
  year: number | null;
  publisher: string | null;
  url: string | null;
  archiveName: string | null;
  archiveCatalogId: string | null;
  doi: string | null;
  isbn: string | null;
  citationText: string | null;
  language: string;
  reliability: SourceReliability | null;
  /** How many PUBLISHED dishes this source supports. */
  supportCount: number;
}

export interface SourceListResponse {
  total: number;
  sources: SourceSummary[];
}

/** One claim this source backs. */
export interface SupportedClaim {
  beatId: string;
  sequence: number;
  title: string | null;
  label: string;
  placeName: string;
  yearApprox: number | null;
  dateLabel: string | null;
  confidence: string;
  evidenceKind: string | null;
}

/** One dish this source backs, with the claims that back it. */
export interface SupportedDish {
  dishId: string;
  slug: string;
  name: string;
  claims: SupportedClaim[];
}

/** One place this source supports a claim about. */
export interface SupportedPlace {
  name: string;
  /** How many claims cite this place through this source. */
  claimCount: number;
  /** The place page's slug, or null when the place has no geo entity. */
  slug: string | null;
  geoEntityId: string | null;
}

export interface SourceDetailResponse {
  source: Omit<SourceSummary, "supportCount">;
  supportedDishes: SupportedDish[];
  supportedPlaces: SupportedPlace[];
  totals: {
    dishes: number;
    places: number;
    claims: number;
  };
}
