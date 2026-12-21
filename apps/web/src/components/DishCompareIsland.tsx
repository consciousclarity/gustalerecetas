/**
 * THE COMPARISON ISLAND — two dishes, side by side.
 *
 * WHY A CLIENT ISLAND AND NOT A SERVER RENDER
 * -------------------------------------------
 * The page is STATIC (`output: 'static'`), like every other page in
 * this app. But a comparison is addressed by a QUERY STRING: the
 * reader picks two dishes and the URL becomes `?a=laksa&b=tom-yum`.
 * A static page cannot know its query string at build time — and
 * there is nothing to build, because there are ~1,400 published
 * dishes and every PAIR of them is a possible comparison. Building
 * 1,400² static pages is not an option.
 *
 * So the island reads the query string, fetches one payload, and
 * renders. The page shell is static (the heading, the quick-picks,
 * the selectors are all in the HTML); the comparison itself is
 * hydrated.
 *
 * WHY ONE FETCH AND NOT TWO
 * --------------------------
 * The server does the joining. The client never decides what a
 * "shared ingredient" is — it renders what the server already decided
 * is shared. If the client did the join, the definition would live in
 * two places, and the two places would drift.
 *
 * WHY THE VERDICT IS RENDERED FIVE DIFFERENT WAYS
 * -----------------------------------------------
 * Because "related" is not one thing. A documented descent, a parallel
 * evolution, a shared lineage concept with no descent claimed, a
 * family classification and an outright absence of any relationship
 * are five different statements, and a reader who sees them all
 * rendered the same way learns nothing. The `kind` discriminator in
 * the payload drives which treatment each one gets.
 *
 * THE URL IS THE STATE
 * --------------------
 * The comparison lives in `?a=<slug>&b=<slug>`. Every interaction
 * updates the URL through `history.replaceState`, so the reader can
 * share the comparison, bookmark it, and hit the back button. The
 * island reads the URL on mount, and the URL is the single source of
 * truth — the React state is a cache of it, never a parallel truth.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { divergenceTierLabel } from "../lib/dishDivergence";
import type { EvidenceInput } from "../lib/evidenceLabel";
import { EvidenceLabel } from "./EvidenceLabel";

// ─── The contract, mirrored from the API ───────────────────────────────
//
// These types mirror `apps/api/src/routes/compare.ts`. They are
// written out rather than imported because the API package is not a
// dependency of the web app, and a shared types package for one route
// is more machinery than the route warrants.

export interface CompareCitation {
  title: string | null;
  publisher: string | null;
  year: number | null;
  url: string | null;
  evidence: string | null;
}

export interface CompareCover {
  url: string;
  altText: string | null;
  credit: string | null;
  license: string | null;
}

export interface CompareSummary {
  slug: string;
  name: string;
  nativeName: string | null;
  shortDescription: string | null;
  family: string | null;
  originLocation: string | null;
  originDateEarliest: number | null;
  originDateLatest: number | null;
  places: Array<{ name: string; slug: string | null; kind: string | null }>;
  cover: CompareCover | null;
  depthAvailable: boolean;
}

export interface CompareCultureItem {
  id: string;
  kind: string | null;
  placeLabel: string | null;
  periodLabel: string | null;
  label: string;
  scopeNote: string | null;
  confidence: string | null;
  citation: CompareCitation | null;
  evidence: string | null;
}

export interface CompareVenue {
  id: string;
  name: string;
  nameGloss: string | null;
  placeLabel: string | null;
  role: string | null;
  yearsLabel: string | null;
  status: string | null;
  statusCheckedAt: string | null;
  confidence: string | null;
  citation: CompareCitation | null;
  evidence: string | null;
}

export interface CompareJourneyBeat {
  id: string;
  sequence: number;
  placeName: string;
  label: string;
  title: string | null;
  dateLabel: string | null;
  yearApprox: number | null;
  scopeNote: string | null;
  confidence: string | null;
  citation: CompareCitation | null;
  evidence: string | null;
}

export interface CompareJourneyMovement {
  id: string;
  label: string;
  confidence: string | null;
  citation: CompareCitation | null;
  evidence: string | null;
}

export interface CompareAnatomyPart {
  id: string;
  number: number;
  label: string | null;
  whatItDoes: string | null;
  xPct: number;
  yPct: number;
}

export interface CompareSourceStats {
  total: number;
  byEvidence: Record<string, number>;
}

export interface CompareDepth {
  culture: CompareCultureItem[];
  venues: CompareVenue[];
  journey: { beats: CompareJourneyBeat[]; movements: CompareJourneyMovement[] };
  anatomy: CompareAnatomyPart[];
  sourceStats: CompareSourceStats;
}

export interface CompareVocabularyItem {
  id: string;
  slug: string;
  name: string;
  note: string | null;
}

export interface CompareDiff {
  shared: CompareVocabularyItem[];
  uniqueToA: CompareVocabularyItem[];
  uniqueToB: CompareVocabularyItem[];
}

export interface CompareLineageEntry {
  lineageSlug: string;
  lineageName: string;
  lineageShortDescription: string | null;
  roleA: string | null;
  confidenceA: string | null;
  changedElementsA: string[];
  explanationA: string | null;
  roleB: string | null;
  confidenceB: string | null;
  changedElementsB: string[];
  explanationB: string | null;
  // The citation is PER SIDE: each side makes its own claim about the
  // shared lineage, so each side carries its own evidence. A single
  // citation on the entry would be printed under both claims, and
  // would vouch for a claim it says nothing about.
  citationA: CompareCitation | null;
  evidenceA: string | null;
  citationB: CompareCitation | null;
  evidenceB: string | null;
}

export interface CompareRelationEntry {
  relationType: string;
  relationName: string | null;
  reason: string | null;
  isSymmetric: boolean;
  strength: number;
  classification: boolean;
  /** Which dish the relation starts from, in the payload's A/B terms. */
  direction: "a" | "b";
  /** A stable identity for this relation, so the UI can key it. */
  id: string;
}

export type CompareVerdictKind =
  | "documented_lineage"
  | "parallel"
  | "shared_concept"
  | "family_only"
  | "unconnected";

export interface CompareVerdict {
  kind: CompareVerdictKind;
  summary: string;
  documentedLineage: CompareLineageEntry[];
  parallel: CompareLineageEntry[];
  sharedConcept: CompareLineageEntry[];
  relations: CompareRelationEntry[];
}

export interface CompareDivergenceSide {
  tier: 1 | 2 | 3 | 4 | null;
  entityRole: "CANONICAL" | "HUB" | "VARIANT" | "HOMONYM_HUB";
  disambiguationSummary: string | null;
  evidence: "documented" | "likely" | "disputed" | "unverified";
}

export interface CompareDivergence {
  relationship: "lexical_homonym" | "divergent_relatives" | "independent_tiers";
  note: string | null;
  evidence: "documented" | "likely" | "disputed" | "unverified";
  a: CompareDivergenceSide;
  b: CompareDivergenceSide;
}

export interface CompareResponse {
  a: CompareSummary;
  b: CompareSummary;
  verdict: CompareVerdict;
  divergence?: CompareDivergence | null;
  ingredients: { a: CompareDiff; b: CompareDiff };
  categories: { a: CompareDiff; b: CompareDiff };
  depth: { a: CompareDepth; b: CompareDepth };
  overlap: {
    ingredients: string[];
    categories: string[];
    culture: Array<{ label: string; sourceId: string | null }>;
    journey: Array<{ label: string; dateLabel: string | null }>;
  };
}

// ─── The verdict's presentation ───────────────────────────────────────
//
// The five kinds, each with its own label, its own mark and its own
// explanation. The label is what the reader reads; the mark is the
// shape that carries the meaning when the colour does not.

const VERDICT_TREATMENT: Record<
  CompareVerdictKind,
  { label: string; mark: string; blurb: string; className: string }
> = {
  documented_lineage: {
    label: "Documented lineage",
    mark: "descends",
    blurb:
      "The Atlas records a descent between these two dishes: one is documented as coming out of the other, or out of the same tradition with a recorded route.",
    className: "compare-verdict--documented",
  },
  parallel: {
    label: "Parallel evolution",
    mark: "parallel",
    blurb:
      "These two dishes belong to the same tradition, but nothing in the Atlas claims one came from the other. They arrived at something similar on their own.",
    className: "compare-verdict--parallel",
  },
  shared_concept: {
    label: "Shared lineage, no descent claimed",
    mark: "shared",
    blurb:
      "These two dishes sit on the same lineage, but the Atlas records no descent between them.",
    className: "compare-verdict--shared",
  },
  family_only: {
    label: "Same family",
    mark: "family",
    blurb:
      "These two dishes are linked by a classification or a likeness — not by a shared history.",
    className: "compare-verdict--family",
  },
  unconnected: {
    label: "No connection recorded",
    mark: "none",
    blurb:
      "The Atlas holds no relationship between these two dishes. They may still share ingredients — that is a comparison of parts, not of history.",
    className: "compare-verdict--none",
  },
};

// ─── The lineage role, in reader words ─────────────────────────────────
//
// `dish_lineages.role` is a controlled vocabulary of fourteen values.
// A reader does not want "diaspora_adaptation" — but they DO want to
// know that the dishes are related by adaptation rather than by
// descent, because that is the difference between the two verdicts.

const ROLE_WORDS: Record<string, string> = {
  ancestor: "an ancestor of",
  descendant: "a descendant of",
  regional_variant: "a regional variant of",
  adaptation: "an adaptation of",
  fusion: "a fusion of",
  diaspora_adaptation: "a diaspora adaptation of",
  trade_route_spread: "a trade-route spread of",
  colonial_spread: "a colonial spread of",
  cousin: "a cousin of",
  parallel_evolution: "a parallel evolution of",
  technique_relative: "a technique relative of",
  ingredient_relative: "an ingredient relative of",
  possible_influence: "possibly influenced by",
  uncertain: "uncertainly related to",
};

function roleWords(role: string | null): string {
  if (!role) return "related to";
  return ROLE_WORDS[role] ?? "related to";
}

/**
 * A reader-facing evidence badge for a LINEAGE CONFIDENCE.
 *
 * WHY THE SLOT MATTERS
 * --------------------
 * The lineage's `confidenceLevel` has its own vocabulary --
 * `documented`, `likely`, `probable`, `possible`, `uncertain`,
 * `parallel_evolution` -- and the shared mapper has a map for exactly
 * that scale, under `confidenceLevel`.
 *
 * It does NOT belong in `evidenceStatus`, which is the
 * source-of-truth vocabulary (`evidenced`, `provisional`,
 * `research_pending`, `unevidenced`). Those are different scales
 * with different words, and a value from one scale means nothing in
 * the other: `documented` is a lineage confidence, and there is no
 * `documented` in the evidence-status map, so the badge would fall
 * through to "Unverified" -- telling the reader that a documented
 * lineage is unverified.
 *
 * So each tier goes in the slot its own scale defines.
 */
function TierBadge({ tier }: { tier: string | null }) {
  if (!tier) return null;
  const input: EvidenceInput = { confidenceLevel: tier } as EvidenceInput;
  return <EvidenceLabel subject="claim" {...input} />;
}

/**
 * A reader-facing evidence badge for a SOURCE-BACKED tier.
 *
 * The API already resolved this tier through the site's own source
 * classes, so it is a final public label -- `documented`, `likely`,
 * `unverified`, `disputed` -- and not a value from any of the input
 * scales. Pushing it back through the mapper as an `evidenceStatus`
 * would look for `evidenced`/`provisional` and find neither, so the
 * badge would read "Unverified" for a source the API has already
 * called documented.
 *
 * So the resolved tier is rendered directly, with the same words and
 * the same CSS class the shared mapper would have produced for it.
 */
function SourceTierBadge({ tier }: { tier: string | null }) {
  if (!tier) return null;
  return <EvidenceLabel subject="claim" resolvedTier={tier} />;
}

/** The citation line under a claim. */
function CitationLine({ citation }: { citation: CompareCitation | null }) {
  if (!citation) return null;
  const label = [citation.title, citation.publisher, citation.year]
    .filter(Boolean)
    .join(", ");
  if (!label) return null;
  return citation.url ? (
    <a
      className="compare-citation"
      href={citation.url}
      rel="noreferrer noopener"
      target="_blank"
    >
      {label}
    </a>
  ) : (
    <span className="compare-citation">{label}</span>
  );
}

// ─── The dish summary column ───────────────────────────────────────────

function DishColumn({
  summary,
  side,
}: {
  summary: CompareSummary;
  side: "a" | "b";
}) {
  return (
    <article className={`compare-dish compare-dish--${side}`}>
      <header className="compare-dish__head">
        {summary.cover ? (
          <img
            className="compare-dish__cover"
            src={summary.cover.url}
            alt={summary.cover.altText ?? summary.name}
            loading="lazy"
            decoding="async"
          />
        ) : null}
        <div className="compare-dish__heading">
          <h3 className="compare-dish__name">
            <a href={`/dishes/${summary.slug}`}>{summary.name}</a>
          </h3>
          {summary.nativeName ? (
            <p className="compare-dish__native">{summary.nativeName}</p>
          ) : null}
        </div>
      </header>

      <dl className="compare-dish__facts">
        {summary.family ? (
          <div>
            <dt>Family</dt>
            <dd>{summary.family}</dd>
          </div>
        ) : null}
        {summary.originLocation ? (
          <div>
            <dt>Origin</dt>
            <dd>{summary.originLocation}</dd>
          </div>
        ) : null}
        {summary.originDateEarliest ? (
          <div>
            <dt>First attested</dt>
            <dd>
              {summary.originDateEarliest}
              {summary.originDateLatest &&
              summary.originDateLatest !== summary.originDateEarliest
                ? `–${summary.originDateLatest}`
                : ""}
            </dd>
          </div>
        ) : null}
        {summary.places.length > 0 ? (
          <div>
            <dt>Places</dt>
            <dd>{summary.places.map((p) => p.name).join(" · ")}</dd>
          </div>
        ) : null}
      </dl>

      {summary.shortDescription ? (
        <p className="compare-dish__blurb">{summary.shortDescription}</p>
      ) : null}

      <p className="compare-dish__depth">
        {summary.depthAvailable ? "Depth published" : "No depth published yet"}
      </p>

      {summary.cover?.credit ? (
        <p className="compare-dish__credit">
          Cover: {summary.cover.credit}
          {summary.cover.license ? ` (${summary.cover.license})` : ""}
        </p>
      ) : null}
    </article>
  );
}

// ─── The diff ──────────────────────────────────────────────────────────

function DiffList({
  items,
  emptyText,
  publishedTotal,
}: {
  items: CompareVocabularyItem[];
  emptyText: string;
  /**
   * How many entries the dish has in this vocabulary in TOTAL --
   * its uniques plus the shared ones.
   *
   * This is what separates two very different empty states that
   * otherwise read the same:
   *
   *   - The dish HAS a published list, and every entry of it is in
   *     the other dish too. "No ingredients unique to this dish" is
   *     the honest sentence, and it is a finding.
   *
   *   - The dish has NO published list at all. Then "no ingredients
   *     unique to this dish" is a FALSE sentence: it implies the dish
   *     has ingredients and that the other dish has them all. The
   *     honest sentence is "No ingredients published for this dish
   *     yet" -- which is a different fact, and a more useful one,
   *     because it tells the reader what is MISSING rather than what
   *     is absent.
   *
   * A comparison that says "no unique ingredients" for a dish whose
   * ingredients were never published is quietly wrong, and it is wrong
   * in the direction that makes the catalogue look more complete than
   * it is.
   */
  publishedTotal?: number;
}) {
  if (items.length === 0) {
    return (
      <p className="compare-diff__empty">
        {publishedTotal === 0
          ? "No entries published for this dish yet."
          : emptyText}
      </p>
    );
  }
  return (
    <ul className="compare-diff__list">
      {items.map((item) => (
        <li key={item.id} className="compare-diff__item">
          <span className="compare-diff__name">{item.name}</span>
          {item.note ? (
            <span className="compare-diff__note">{item.note}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

// ─── The island ────────────────────────────────────────────────────────

export interface DishCompareIslandProps {
  /** The slugs of every published dish, for the selectors. */
  catalogue: Array<{ slug: string; name: string }>;
  /** The three curated flagship comparisons. */
  quickPicks: Array<{ a: string; b: string; label: string }>;
  /** The slug the page was opened for, if any (`?a=`). */
  initialA?: string;
  /** The slug the page was opened for, if any (`?b=`). */
  initialB?: string;
}

type LoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; data: CompareResponse }
  | { status: "error"; message: string };

export function DishCompareIsland({
  catalogue,
  quickPicks,
  initialA,
  initialB,
}: DishCompareIslandProps) {
  const [slugA, setSlugA] = useState<string>(initialA ?? "");
  const [slugB, setSlugB] = useState<string>(initialB ?? "");
  const [state, setState] = useState<LoadState>({ status: "idle" });
  // The requested pair, which is not always the selected pair: the
  // fetch is keyed on it, so a response for a stale pair is discarded
  // rather than rendered against the current selection.
  const requestKey = `${slugA}|${slugB}`;
  const lastRequest = useRef<string>("");

  const catalogueBySlug = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of catalogue) map.set(entry.slug, entry.name);
    return map;
  }, [catalogue]);

  const nameFor = useCallback(
    (slug: string): string => catalogueBySlug.get(slug) ?? slug,
    [catalogueBySlug],
  );

  // ── Read the URL, then keep it in step ─────────────────────────────
  //
  // The URL is the state. On mount the island reads `?a=` and `?b=`;
  // afterwards every change writes them back.

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrlA = params.get("a") ?? "";
    const fromUrlB = params.get("b") ?? "";
    if (fromUrlA) setSlugA(fromUrlA);
    if (fromUrlB) setSlugB(fromUrlB);
    // Only on mount: later changes are ours.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pushUrl = useCallback((nextA: string, nextB: string) => {
    const params = new URLSearchParams(window.location.search);
    if (nextA) params.set("a", nextA);
    else params.delete("a");
    if (nextB) params.set("b", nextB);
    else params.delete("b");
    const query = params.toString();
    const url = query
      ? `${window.location.pathname}?${query}`
      : window.location.pathname;
    window.history.replaceState(null, "", url);
  }, []);

  const choose = useCallback(
    (nextA: string, nextB: string) => {
      setSlugA(nextA);
      setSlugB(nextB);
      pushUrl(nextA, nextB);
    },
    [pushUrl],
  );

  // ── Fetch ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!slugA || !slugB || slugA === slugB) {
      // Going idle RELEASES the key. If the key were kept, then
      // clearing a picker and choosing the SAME pair again would hit
      // the "already requested" guard below, skip the fetch, and
      // leave the reader on an empty page -- with the picker
      // showing a pair that was never loaded. The guard exists to
      // avoid a duplicate request, not to make a request
      // unreachable.
      lastRequest.current = "";
      setState({ status: "idle" });
      return;
    }
    const key = `${slugA}|${slugB}`;
    if (lastRequest.current === key) return;
    lastRequest.current = key;

    const controller = new AbortController();
    setState({ status: "loading" });

    const run = async () => {
      try {
        const res = await fetch(
          `/api/compare?a=${encodeURIComponent(slugA)}&b=${encodeURIComponent(slugB)}`,
          { signal: controller.signal },
        );
        if (res.status === 404) {
          // The stale check matters here too: an error from a request
          // the reader has already moved on from must not overwrite
          // the newer result.
          if (lastRequest.current !== key) return;
          setState({
            status: "error",
            message:
              "One of those dishes is not in the Atlas yet. Pick another pair.",
          });
          return;
        }
        if (!res.ok) {
          if (lastRequest.current !== key) return;
          setState({
            status: "error",
            message: "The comparison could not be loaded. Try again shortly.",
          });
          return;
        }
        const data = (await res.json()) as CompareResponse;
        if (lastRequest.current === key) {
          setState({ status: "ready", data });
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        if (lastRequest.current !== key) return;
        setState({
          status: "error",
          message: "The comparison could not be loaded. Try again shortly.",
        });
      }
    };

    void run();
    return () => controller.abort();
  }, [slugA, slugB]);

  const data = state.status === "ready" ? state.data : null;

  // ── Render ─────────────────────────────────────────────────────────
  return (
    <div className="compare">
      {/* ── The pickers ─────────────────────────────────────────────── */}
      <section className="compare-picker" aria-label="Choose two dishes">
        <div className="compare-picker__quick">
          <h2 className="compare-picker__heading">Start with a pairing</h2>
          <ul className="compare-picker__list">
            {quickPicks.map((pick) => {
              const active = pick.a === slugA && pick.b === slugB;
              return (
                <li key={`${pick.a}|${pick.b}`}>
                  <button
                    type="button"
                    className={`compare-quick${active ? " is-active" : ""}`}
                    aria-pressed={active}
                    onClick={() => choose(pick.a, pick.b)}
                  >
                    {pick.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="compare-picker__custom">
          <h2 className="compare-picker__heading">Or choose your own</h2>
          <div className="compare-picker__row">
            <label className="compare-field">
              <span className="compare-field__label">First dish</span>
              <select
                className="compare-field__select"
                value={slugA}
                onChange={(e) => choose(e.target.value, slugB)}
              >
                <option value="">Choose a dish…</option>
                {catalogue.map((entry) => (
                  <option key={entry.slug} value={entry.slug}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </label>

            <span className="compare-picker__vs" aria-hidden="true">
              vs
            </span>

            <label className="compare-field">
              <span className="compare-field__label">Second dish</span>
              <select
                className="compare-field__select"
                value={slugB}
                onChange={(e) => choose(slugA, e.target.value)}
              >
                <option value="">Choose a dish…</option>
                {catalogue.map((entry) => (
                  <option key={entry.slug} value={entry.slug}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {slugA && slugB && slugA === slugB ? (
            <p className="compare-picker__warning" role="status">
              Pick two different dishes to compare.
            </p>
          ) : null}
        </div>
      </section>

      {/* ── The result ──────────────────────────────────────────────── */}
      <section className="compare-result" aria-live="polite">
        {state.status === "idle" ? (
          <p className="compare-result__idle">
            Choose two dishes above to see how they differ.
          </p>
        ) : null}

        {state.status === "loading" ? (
          <p className="compare-result__loading">Loading the comparison…</p>
        ) : null}

        {state.status === "error" ? (
          <p className="compare-result__error" role="alert">
            {state.message}
          </p>
        ) : null}

        {data ? (
          <>
            {/* ── The verdict ───────────────────────────────────────── */}
            <section
              className={`compare-verdict ${VERDICT_TREATMENT[data.verdict.kind].className}`}
              aria-labelledby="compare-verdict-heading"
            >
              <p className="compare-verdict__mark">
                <span className="compare-verdict__mark-text">
                  {VERDICT_TREATMENT[data.verdict.kind].mark}
                </span>
              </p>
              <h2
                className="compare-verdict__heading"
                id="compare-verdict-heading"
              >
                {VERDICT_TREATMENT[data.verdict.kind].label}
              </h2>
              <p className="compare-verdict__summary">{data.verdict.summary}</p>
              <p className="compare-verdict__blurb">
                {VERDICT_TREATMENT[data.verdict.kind].blurb}
              </p>

              {data.verdict.documentedLineage.length > 0 ? (
                <div className="compare-verdict__group">
                  <h3 className="compare-verdict__group-heading">
                    Documented lineage
                  </h3>
                  {data.verdict.documentedLineage.map((entry) => (
                    <LineageCard key={entry.lineageSlug} entry={entry} />
                  ))}
                </div>
              ) : null}

              {data.verdict.parallel.length > 0 ? (
                <div className="compare-verdict__group">
                  <h3 className="compare-verdict__group-heading">
                    Parallel — no descent recorded
                  </h3>
                  {data.verdict.parallel.map((entry) => (
                    <LineageCard key={entry.lineageSlug} entry={entry} />
                  ))}
                </div>
              ) : null}

              {data.verdict.sharedConcept.length > 0 ? (
                <div className="compare-verdict__group">
                  <h3 className="compare-verdict__group-heading">
                    Shared lineage, no descent claimed
                  </h3>
                  {data.verdict.sharedConcept.map((entry) => (
                    <LineageCard key={entry.lineageSlug} entry={entry} />
                  ))}
                </div>
              ) : null}

              {data.verdict.relations.length > 0 ? (
                <div className="compare-verdict__group">
                  <h3 className="compare-verdict__group-heading">
                    Recorded links
                  </h3>
                  <ul className="compare-relations">
                    {data.verdict.relations.map((rel) => (
                      <li key={rel.id} className="compare-relation">
                        <span className="compare-relation__type">
                          {/*
                           * A DIRECTIONAL relation says who starts it.
                           * "A influenced B" and "B influenced A" are
                           * different facts, and a list that shows the
                           * type alone leaves the reader to guess
                           * which one they are reading -- so the
                           * starting dish is named.
                           */}
                          {!rel.isSymmetric ? (
                            <span className="compare-relation__direction">
                              {rel.direction === "a"
                                ? data.a.name
                                : data.b.name}
                            </span>
                          ) : null}
                          {rel.relationName ?? rel.relationType}
                          {rel.classification ? (
                            <span className="compare-relation__tag">
                              classification
                            </span>
                          ) : null}
                        </span>
                        {rel.reason ? (
                          <span className="compare-relation__reason">
                            {rel.reason}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>

            {/* ── Divergence & polysemy context (0077 / 0078) ───────── */}
            {data.divergence ? (
              <section
                className={`compare-divergence compare-divergence--${data.divergence.relationship}`}
                aria-labelledby="compare-divergence-heading"
              >
                <div className="compare-divergence__head">
                  <p className="compare-divergence__kicker">
                    {data.divergence.relationship === "lexical_homonym"
                      ? "False-friend warning · Lexical homonyms"
                      : data.divergence.relationship === "divergent_relatives"
                        ? "Regional divergence · Shared root"
                        : "Regional divergence profile"}
                  </p>
                  <EvidenceLabel
                    subject="claim"
                    resolvedTier={data.divergence.evidence}
                  />
                </div>
                <h2
                  className="compare-divergence__heading"
                  id="compare-divergence-heading"
                >
                  {data.divergence.relationship === "lexical_homonym"
                    ? `${data.a.name} and ${data.b.name} share a name, not a preparation`
                    : data.divergence.relationship === "divergent_relatives"
                      ? `How ${data.a.name} and ${data.b.name} diverged across regions`
                      : "How each dish varies regionally"}
                </h2>
                {data.divergence.note ? (
                  <p className="compare-divergence__note">
                    {data.divergence.note}
                  </p>
                ) : null}
                <div className="compare-divergence__sides">
                  {(
                    [
                      { name: data.a.name, side: data.divergence.a },
                      { name: data.b.name, side: data.divergence.b },
                    ] as const
                  ).map(({ name, side }) => {
                    const tierText = divergenceTierLabel(side.tier);
                    if (!tierText && !side.disambiguationSummary) return null;
                    return (
                      <div key={name} className="compare-divergence__side">
                        <div className="compare-divergence__side-head">
                          <strong className="compare-divergence__side-name">
                            {name}
                          </strong>
                          {tierText ? (
                            <span className="compare-divergence__tier">
                              {tierText}
                            </span>
                          ) : null}
                        </div>
                        {side.disambiguationSummary ? (
                          <p className="compare-divergence__summary">
                            {side.disambiguationSummary}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* ── The two dishes ─────────────────────────────────────── */}
            <section className="compare-columns" aria-label="The two dishes">
              <DishColumn summary={data.a} side="a" />
              <DishColumn summary={data.b} side="b" />
            </section>

            {/* ── Ingredients and categories ─────────────────────────── */}
            <section
              className="compare-diff"
              aria-labelledby="compare-diff-heading"
            >
              <h2
                className="compare-section__heading"
                id="compare-diff-heading"
              >
                Ingredients and categories
              </h2>

              <div className="compare-columns">
                <div className="compare-diff__side">
                  <h3 className="compare-diff__side-heading">
                    Only in {data.a.name}
                  </h3>
                  <DiffList
                    items={data.ingredients.a.uniqueToA}
                    emptyText="No ingredients unique to this dish."
                    publishedTotal={
                      data.ingredients.a.uniqueToA.length +
                      data.ingredients.a.shared.length
                    }
                  />
                  <h4 className="compare-diff__subheading">Categories</h4>
                  <DiffList
                    items={data.categories.a.uniqueToA}
                    emptyText="No categories unique to this dish."
                    publishedTotal={
                      data.categories.a.uniqueToA.length +
                      data.categories.a.shared.length
                    }
                  />
                </div>

                <div className="compare-diff__side compare-diff__side--shared">
                  <h3 className="compare-diff__side-heading">Shared</h3>
                  <DiffList
                    items={data.ingredients.a.shared}
                    emptyText="No ingredients in common."
                    publishedTotal={
                      data.ingredients.a.shared.length +
                      data.ingredients.a.uniqueToA.length +
                      data.ingredients.b.uniqueToB.length
                    }
                  />
                  <h4 className="compare-diff__subheading">Categories</h4>
                  <DiffList
                    items={data.categories.a.shared}
                    emptyText="No categories in common."
                    publishedTotal={
                      data.categories.a.shared.length +
                      data.categories.a.uniqueToA.length +
                      data.categories.b.uniqueToB.length
                    }
                  />
                </div>

                <div className="compare-diff__side">
                  <h3 className="compare-diff__side-heading">
                    Only in {data.b.name}
                  </h3>
                  <DiffList
                    items={data.ingredients.b.uniqueToB}
                    emptyText="No ingredients unique to this dish."
                    publishedTotal={
                      data.ingredients.b.uniqueToB.length +
                      data.ingredients.b.shared.length
                    }
                  />
                  <h4 className="compare-diff__subheading">Categories</h4>
                  <DiffList
                    items={data.categories.b.uniqueToB}
                    emptyText="No categories unique to this dish."
                    publishedTotal={
                      data.categories.b.uniqueToB.length +
                      data.categories.b.shared.length
                    }
                  />
                </div>
              </div>
            </section>

            {/* ── Depth ──────────────────────────────────────────────── */}
            <section
              className="compare-depth"
              aria-labelledby="compare-depth-heading"
            >
              <h2
                className="compare-section__heading"
                id="compare-depth-heading"
              >
                Depth, side by side
              </h2>

              <div className="compare-columns">
                <DepthColumn depth={data.depth.a} name={data.a.name} />
                <DepthColumn depth={data.depth.b} name={data.b.name} />
              </div>
            </section>
          </>
        ) : null}
      </section>
    </div>
  );
}

/** One lineage claim, rendered from both ends. */
function LineageCard({ entry }: { entry: CompareLineageEntry }) {
  return (
    <article className="compare-lineage">
      <h4 className="compare-lineage__name">{entry.lineageName}</h4>
      {entry.lineageShortDescription ? (
        <p className="compare-lineage__desc">{entry.lineageShortDescription}</p>
      ) : null}
      <ul className="compare-lineage__sides">
        <li className="compare-lineage__side">
          <span className="compare-lineage__role">
            {roleWords(entry.roleA)}
          </span>
          {entry.confidenceA ? <TierBadge tier={entry.confidenceA} /> : null}
          {entry.changedElementsA.length > 0 ? (
            <span className="compare-lineage__changed">
              Changed: {entry.changedElementsA.join(", ")}
            </span>
          ) : null}
          {entry.explanationA ? (
            <p className="compare-lineage__explanation">{entry.explanationA}</p>
          ) : null}
        </li>
        <li className="compare-lineage__side">
          <span className="compare-lineage__role">
            {roleWords(entry.roleB)}
          </span>
          {entry.confidenceB ? <TierBadge tier={entry.confidenceB} /> : null}
          {entry.changedElementsB.length > 0 ? (
            <span className="compare-lineage__changed">
              Changed: {entry.changedElementsB.join(", ")}
            </span>
          ) : null}
          {entry.explanationB ? (
            <p className="compare-lineage__explanation">{entry.explanationB}</p>
          ) : null}
        </li>
      </ul>
      {/*
       * The citation sits under the side that MADE the claim, and
       * under no other. A source that backs A's reading of a lineage
       * says nothing about B's reading of it, and printing it as if
       * it did would let the page vouch for a claim it has no
       * evidence for. When a side has no source of its own, that side
       * shows the claim with no badge -- a missing citation is never
       * filled in with the other side's.
       */}
      <p className="compare-lineage__citation">
        <CitationLine citation={entry.citationA} />
        {entry.evidenceA ? <SourceTierBadge tier={entry.evidenceA} /> : null}
      </p>
      <p className="compare-lineage__citation">
        <CitationLine citation={entry.citationB} />
        {entry.evidenceB ? <SourceTierBadge tier={entry.evidenceB} /> : null}
      </p>
    </article>
  );
}

/** One dish's depth, in the site's editorial order. */
function DepthColumn({ depth, name }: { depth: CompareDepth; name: string }) {
  const empty = depth.culture.length === 0 && depth.venues.length === 0;

  return (
    <div className="compare-depth__side">
      <h3 className="compare-depth__heading">{name}</h3>

      {depth.sourceStats.total > 0 ? (
        <p className="compare-depth__sources">
          {depth.sourceStats.total} source
          {depth.sourceStats.total === 1 ? "" : "s"}
          {Object.keys(depth.sourceStats.byEvidence).length > 0
            ? ` · ${Object.entries(depth.sourceStats.byEvidence)
                .map(([tier, n]) => `${n} ${tier}`)
                .join(" · ")}`
            : ""}
        </p>
      ) : null}

      {depth.anatomy.length > 0 ? (
        <div className="compare-depth__block">
          <h4 className="compare-depth__subheading">Anatomy</h4>
          <ol className="compare-anatomy">
            {depth.anatomy.map((part) => (
              <li key={part.id} className="compare-anatomy__part">
                <span className="compare-anatomy__number">{part.number}</span>
                <span className="compare-anatomy__label">
                  {part.label ?? "—"}
                </span>
                {part.whatItDoes ? (
                  <span className="compare-anatomy__what">
                    {part.whatItDoes}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {depth.culture.length > 0 ? (
        <div className="compare-depth__block">
          <h4 className="compare-depth__subheading">Culture</h4>
          <ul className="compare-culture">
            {depth.culture.map((item) => (
              <li key={item.id} className="compare-culture__item">
                <p className="compare-culture__label">{item.label}</p>
                {item.scopeNote ? (
                  <p className="compare-culture__scope">{item.scopeNote}</p>
                ) : null}
                <p className="compare-culture__meta">
                  {item.evidence ? (
                    <SourceTierBadge tier={item.evidence} />
                  ) : null}
                  <CitationLine citation={item.citation} />
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {depth.venues.length > 0 ? (
        <div className="compare-depth__block">
          <h4 className="compare-depth__subheading">Where it is served</h4>
          <ul className="compare-venues">
            {depth.venues.map((venue) => (
              <li key={venue.id} className="compare-venue">
                <p className="compare-venue__name">
                  {venue.name}
                  {venue.nameGloss ? (
                    <span className="compare-venue__gloss">
                      {venue.nameGloss}
                    </span>
                  ) : null}
                </p>
                <p className="compare-venue__meta">
                  {venue.placeLabel ? (
                    <span className="compare-venue__place">
                      {venue.placeLabel}
                    </span>
                  ) : null}
                  {venue.yearsLabel ? (
                    <span className="compare-venue__years">
                      {venue.yearsLabel}
                    </span>
                  ) : null}
                  {venue.status ? (
                    <span className="compare-venue__status">
                      {venue.status}
                    </span>
                  ) : null}
                  {venue.evidence ? (
                    <SourceTierBadge tier={venue.evidence} />
                  ) : null}
                </p>
                <p className="compare-venue__meta">
                  <CitationLine citation={venue.citation} />
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {depth.journey.beats.length > 0 ? (
        <div className="compare-depth__block">
          <h4 className="compare-depth__subheading">Journey</h4>
          <ol className="compare-journey">
            {depth.journey.beats.map((beat) => (
              <li key={beat.id} className="compare-journey__beat">
                <span className="compare-journey__date">
                  {beat.dateLabel ?? "—"}
                </span>
                <span className="compare-journey__label">{beat.label}</span>
                {beat.scopeNote ? (
                  <span className="compare-journey__scope">
                    {beat.scopeNote}
                  </span>
                ) : null}
                {beat.evidence ? (
                  <SourceTierBadge tier={beat.evidence} />
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {empty ? (
        <p className="compare-depth__empty">
          No depth published for this dish yet.
        </p>
      ) : null}
    </div>
  );
}

export default DishCompareIsland;
