/**
 * THE SEARCH RESULTS — the island that fetches and renders the grouped
 * results (docs/design/PAGES.md "## Search /search?q=").
 *
 * WHY AN ISLAND, AND WHAT THE READER GETS WITHOUT IT
 * ---------------------------------------------------
 *
 * A `?q=` cannot vary the HTML of a STATIC build: nginx serves
 * `dist/` with `try_files $uri $uri/index.html =404`, and a query
 * string is not part of `$uri` -- so `/search?q=ramen` and `/search`
 * are the SAME BYTES. There is no file for "the results for ramen".
 *
 * So the page is built ONCE, and the island fetches the results. The
 * reader WITHOUT JavaScript gets the form, the explanation and Sabi's
 * line -- which is honest: they can SEARCH, they just cannot see the
 * results without JavaScript. The site's own convention is the same
 * shape (the dishes list's filter island): the island ADDS behaviour
 * to a form that already works without it.
 *
 * THE CHIPS ARE LINKS, NOT BUTTONS
 * --------------------------------
 *
 * `/search?q=…&type=dish` is a URL. So the reader can copy it, the
 * crawler can follow it, and the keyboard reaches it. The island only
 * ADDS the counts and the highlight -- it does not own the filter.
 *
 * THE COUNTS LIVE HERE, NOT IN THE PAGE
 * -------------------------------------
 *
 * The page is built once, so it does not know the counts -- they come
 * from the API's response. So the chips are RENDERED BY THE ISLAND,
 * and the page carries a no-JavaScript list of the same links WITHOUT
 * counts, so a reader without JavaScript still has the filters.
 *
 * A COUNT IS NEVER INVENTED. A chip whose count is unknown shows the
 * label alone -- never a "0".
 *
 * THE HIGHLIGHT IS A `<mark>`
 * ---------------------------
 *
 * The spec asks for the match highlighted with `--accent-soft`. It is
 * a `<mark>` as well as a tint, so a reader who cannot see the colour
 * still hears the highlighted word.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import {
  highlightMatch,
  type SearchGroup,
  type SearchHit,
  searchGroups,
  searchTotal,
} from "../lib/entityModel";
import {
  SEARCH_GROUP_EMPTY,
  SEARCH_GROUP_LABELS,
  SEARCH_GROUP_LABELS_SINGULAR,
  SEARCH_GROUP_ORDER,
  SEARCH_MATCH_LABELS,
  SEARCH_RESULTS_HEADING,
  searchResultCount,
} from "../lib/entityStrings";
import {
  offersRequest,
  reportSearch,
  type SearchOutcome,
} from "../lib/searchDemand";
import { AskForDish } from "./AskForDish";

export interface SearchResultsIslandProps {
  /**
   * The query the reader asked for.
   *
   * IT IS THE BUILD-TIME VALUE, AND ON A STATIC BUILD IT IS EMPTY.
   * The island reads the browser's URL for the real one -- see
   * `urlParam` below.
   */
  query: string;
  /** The group the reader narrowed to, if any. */
  type?: string;
  /** The copy for the three states. */
  loadingText: string;
  failedText: string;
  nothingFoundText: string;
  sabiNothingFoundText: string;
  /** Sabi's line for a reader who has not asked for anything. */
  sabiNoQueryText: string;
}

interface SearchPayload {
  query: string;
  took_ms: number;
  groups: SearchGroup[];
  outcome?: SearchOutcome;
}

/**
 * THE API'S BASE, matching `lib/api.ts`.
 *
 * In the browser, always return `""` so `/api/search` hits the SAME ORIGIN
 * (Caddy in production, Astro dev proxy in dev, and the axe gate's static
 * proxy in CI). Baking `PUBLIC_API_BASE` into browser fetches causes the
 * client to call a dead build-time mock port or bypass same-origin routing.
 */
function apiBase(): string {
  if (!import.meta.env.SSR) return "";
  const raw = import.meta.env.PUBLIC_API_BASE ?? "";
  return raw.replace(/\/$/, "");
}

/**
 * THE QUERY THE READER ACTUALLY ASKED FOR.
 *
 * THE PAGE'S OWN `Astro.url` IS EMPTY AT BUILD TIME.
 *
 * The site is a STATIC build: nginx serves `dist/` with `try_files`,
 * and a query string is not part of the file path. So `/search?q=eggplant`
 * and `/search` are the SAME BYTES, and the page's frontmatter sees no
 * query at all.
 *
 * The first build of this island shipped the page's empty query to the
 * island as a PROP, so the island fetched nothing and the page showed
 * no results -- on EVERY query. The axe gate said "never rendered
 * .search-group__title" and the browser probe showed ZERO requests to
 * `/api/search`: the island never asked.
 *
 * So the query is read from the BROWSER'S URL, which is the only
 * place it exists at runtime. The page's prop is the FALLBACK -- it
 * is the right answer when the page is rendered on a server that
 * knows the query, and the empty string otherwise.
 */
function urlParam(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const value = new URLSearchParams(window.location.search).get(name);
  return value ?? fallback;
}

export default function SearchResultsIsland({
  query,
  type,
  loadingText,
  failedText,
  nothingFoundText,
  sabiNothingFoundText,
  sabiNoQueryText,
}: SearchResultsIslandProps) {
  const [payload, setPayload] = useState<SearchPayload | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">(
    "idle",
  );
  /*
     THE REQUEST'S OWN ID.

     A reader who types quickly fires several requests, and they can
     come back out of order -- so the island remembers which request it
     is waiting for and ignores the others.
  */
  const requestIdRef = useRef(0);

  const fetchResults = useCallback((theQuery: string, theType?: string) => {
    const trimmed = theQuery.trim();
    if (trimmed.length < 2) {
      setPayload(null);
      setStatus("idle");
      return;
    }
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setStatus("loading");

    const params = new URLSearchParams({ q: trimmed, limit: "8" });
    if (theType) params.set("type", theType);

    void fetch(`${apiBase()}/api/search?${params.toString()}`)
      .then((res) => {
        if (!res.ok) throw new Error(`the search returned ${res.status}`);
        return res.json() as Promise<SearchPayload>;
      })
      .then((json) => {
        if (requestIdRef.current !== requestId) return;
        setPayload(json);
        setStatus("ready");
        // The reader pressed Search, so this word is finished. Narrowing
        // it to one type is the same search, not a second one.
        if (!theType) reportSearch(trimmed);
      })
      .catch(() => {
        if (requestIdRef.current !== requestId) return;
        setStatus("error");
      });
  }, []);

  /*
     THE LIVE QUERY AND THE LIVE TYPE.

     Both come from the BROWSER'S URL, not from the page's props -- the
     page's props are the build-time values, and on a static build they
     are the empty string.

     They are read in a `useState` INITIALISER, so they are read ONCE
     per mount and then held: the island must not re-read the URL on
     every render, because a re-read would fight the reader's own
     navigation.
  */
  const [liveQuery] = useState(() => urlParam("q", query));
  const [liveType] = useState(() => urlParam("type", type ?? "") || undefined);

  /*
     THE FIELD SHOWS THE READER'S QUERY.

     The field is OUTSIDE the island -- it is the page's own markup, so
     a static build renders it empty (the build has no query). But a
     reader who arrives at `/search?q=eggplant` expects to see what
     they typed, and a field that says "Ramen, Indonesia, eggplant…"
     under a search that is already running is a page that has lost
     the reader's question.

     So the island fills the field in. It is the island's own field by
     `id`, and the fill happens ONCE -- the reader's own typing must
     not be overwritten.
  */
  useEffect(() => {
    if (!liveQuery) return;
    const field = document.getElementById("search-query");
    if (!(field instanceof HTMLInputElement)) return;
    if (field.value) return;
    field.value = liveQuery;
  }, [liveQuery]);

  useEffect(() => {
    fetchResults(liveQuery, liveType);
  }, [fetchResults, liveQuery, liveType]);

  /*
     THE GROUPS.

     The `type` narrows the RESULTS, but the CHIPS carry every group's
     count -- so a reader who narrows to dishes can still see that
     there are places too. The chips are therefore rendered from
     EVERY group, and only the results are narrowed.
  */
  const allGroups = searchGroups(payload);
  const shownGroups = liveType
    ? allGroups.filter((group) => group.type === liveType)
    : allGroups;
  const total = searchTotal(shownGroups);
  const ask = offersRequest(payload?.outcome) ? (
    <AskForDish query={liveQuery.trim()} />
  ) : null;

  const chips = (
    <SearchChips
      query={liveQuery}
      type={liveType}
      groups={payload ? allGroups : null}
    />
  );

  if (status === "idle") {
    /*
       THE READER HAS NOT ASKED FOR ANYTHING.

       The island knows this -- it read the query from the browser's
       URL -- so the line is the NO-QUERY line, not the loading one.
       And this is where the line lives: the page used to print it
       behind `query.length < 2`, and on a static build the page's
       query is empty on EVERY page, so it printed on every page --
       including the ones where the reader had asked for something.
    */
    return (
      <div>
        {chips}
        <p className="search-group__empty" role="status">
          {sabiNoQueryText}
        </p>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div>
        {chips}
        <p className="search-group__empty" role="status">
          {failedText}
        </p>
      </div>
    );
  }

  if (status === "loading") {
    return (
      <div>
        {chips}
        <p className="search-group__empty" role="status">
          {loadingText}
        </p>
      </div>
    );
  }

  if (total === 0) {
    return (
      <div>
        {chips}
        <section className="search-group">
          <h2 className="search-group__title">{SEARCH_RESULTS_HEADING}</h2>
          <p className="search-group__empty">{nothingFoundText}</p>
          <p className="dp-sabi__line">{sabiNothingFoundText}</p>
          {ask}
        </section>
      </div>
    );
  }

  return (
    <div>
      {chips}
      {ask}
      {shownGroups.map((group) => (
        <SearchGroupBlock key={group.type} group={group} query={query} />
      ))}
    </div>
  );
}

/**
 * THE CHIPS.
 *
 * Each chip is a LINK with its COUNT. The count is the group's `total`
 * -- the number of rows that matched -- and it is only shown once the
 * API has answered: a chip whose count is unknown shows the label
 * alone, never a "0".
 */
function SearchChips({
  query,
  type,
  groups,
}: {
  query: string;
  type?: string;
  groups: SearchGroup[] | null;
}) {
  const byType = new Map((groups ?? []).map((g) => [g.type, g]));
  const allTotal = groups ? searchTotal(groups) : null;

  return (
    <ul className="search-chips">
      <li className="search-chips__item">
        <a
          className="search-chips__link"
          href={`/search?q=${encodeURIComponent(query)}`}
          aria-current={type ? undefined : "true"}
        >
          <span>{SEARCH_GROUP_LABELS.all}</span>
          {allTotal !== null && (
            <span className="search-chips__count">{allTotal}</span>
          )}
        </a>
      </li>
      {SEARCH_GROUP_ORDER.map((chipType) => {
        const group = byType.get(chipType);
        return (
          <li className="search-chips__item" key={chipType}>
            <a
              className="search-chips__link"
              href={`/search?q=${encodeURIComponent(query)}&type=${chipType}`}
              aria-current={chipType === type ? "true" : undefined}
            >
              <span>
                {group && group.total === 1
                  ? SEARCH_GROUP_LABELS_SINGULAR[chipType]
                  : SEARCH_GROUP_LABELS[chipType]}
              </span>
              {group && (
                <span className="search-chips__count">{group.total}</span>
              )}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * ONE GROUP.
 *
 * The group's heading carries its COUNT, and an empty group carries
 * Sabi's suggestion for that group -- because "no threads" and "no
 * places" are different gaps, and one line in four places would be
 * noise.
 */
function SearchGroupBlock({
  group,
  query,
}: {
  group: SearchGroup;
  query: string;
}) {
  const label = SEARCH_GROUP_LABELS[group.type] ?? group.type;
  /*
     THE SINGULAR IS THE RECORD'S OWN WORD.

     The count line names the noun, so a group of ONE ingredient reads
     "1 ingredient" and a group of TWO reads "2 ingredients". The
     singular is not derived from the plural -- see `searchResultCount`.
  */
  const singularLabel = SEARCH_GROUP_LABELS_SINGULAR[group.type];

  return (
    <section
      className="search-group"
      aria-labelledby={`search-group-${group.type}`}
    >
      <header className="search-group__head">
        <h2 className="search-group__title" id={`search-group-${group.type}`}>
          {label}
        </h2>
        <span className="search-group__count">
          {searchResultCount(
            group.total,
            label.toLowerCase(),
            singularLabel?.toLowerCase(),
          )}
        </span>
      </header>

      {group.results.length === 0 ? (
        <p className="search-group__empty">
          {SEARCH_GROUP_EMPTY[group.type] ??
            "Nothing in the catalogue matches that yet."}
        </p>
      ) : (
        <ul className="search-results">
          {group.results.map((hit) => (
            <li
              className="search-results__item"
              key={`${group.type}-${hit.slug}`}
            >
              <SearchResultRow hit={hit} query={query} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * ONE RESULT.
 *
 * The name, with the match marked; and WHY it matched, when it matched
 * something other than its name -- a reader who searched a PLACE and
 * sees an unfamiliar dish needs to know why it is in the list.
 */
function SearchResultRow({ hit, query }: { hit: SearchHit; query: string }) {
  const parts = highlightMatch(hit.name, query);
  const matchedOn =
    hit.matchedOn && hit.matchedOn !== "name"
      ? SEARCH_MATCH_LABELS[hit.matchedOn]
      : undefined;

  return (
    <a className="search-result" href={hit.href}>
      <span className="search-result__name">
        {parts.map((part, index) =>
          part.matched ? (
            <mark key={index}>{part.text}</mark>
          ) : (
            <span key={index}>{part.text}</span>
          ),
        )}
      </span>
      {matchedOn && <span className="search-result__matched">{matchedOn}</span>}
      {hit.shortDescription && (
        <span className="search-result__description">
          {hit.shortDescription}
        </span>
      )}
    </a>
  );
}
