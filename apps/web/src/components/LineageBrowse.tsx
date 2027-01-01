import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  applyLineageFilter,
  browseStatusMessage,
  buildLineageQuery,
  clearLineageFilters,
  type LineageFilterState,
  lineageFilterChips,
  parseLineageFilters,
  recoveryLinks,
  removeLineageChip,
} from "../lib/browse";
import { currentDomain } from "../lib/domain";
import type { LineageSummary } from "../types/lineage";
import { EvidenceLabel } from "./EvidenceLabel";

/**
 * The filter dropdown's level names.
 *
 * These are the LEVELS, not the public evidence labels. A filter
 * option has to name the thing it filters by, so "Probable" and
 * "Uncertain" stay here as distinct options — a reader who filters by
 * "Uncertain" wants only the uncertain threads, and a public label
 * would collapse several levels into one.
 *
 * The BADGE on each card, though, is the shared `EvidenceLabel`, so
 * the card says "Likely" or "Unverified" while the filter still offers
 * the precise level.
 */
const CONFIDENCE_LABELS: Record<string, string> = {
  documented: "Documented",
  likely: "Likely related",
  probable: "Probable",
  possible: "Possible influence",
  uncertain: "Uncertain",
  parallel_evolution: "Parallel evolution",
};

const FORCE_LABELS: Record<string, string> = {
  migration: "Migration",
  trade_route: "Trade route",
  empire: "Empire",
  colonization: "Colonization",
  diaspora: "Diaspora",
  religious_exchange: "Religious exchange",
  port_city_exchange: "Port city exchange",
  agricultural_spread: "Agricultural spread",
  technological_change: "Technological change",
  local_adaptation: "Local adaptation",
  parallel_evolution: "Parallel evolution",
  cultural_exchange: "Cultural exchange",
  nomadic_pastoral: "Nomadic / pastoral",
  war_and_displacement: "War & displacement",
};

function labelFor(map: Record<string, string>, key: string): string {
  return (
    map[key] ??
    key
      .split("_")
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join(" ")
  );
}

function kebab(s: string): string {
  return s.toLowerCase().replace(/_/g, "-");
}

export interface LineageBrowseProps {
  lineages: LineageSummary[];
  regions: string[];
  techniques: string[];
  historicalForces: string[];
  confidenceLevels: string[];
}

export function LineageBrowse({
  lineages,
  regions,
  techniques,
  historicalForces,
  confidenceLevels,
}: LineageBrowseProps) {
  const domain = currentDomain();
  const reactId = useId().replace(/:/g, "");
  const filtersId = `lin-filters-${reactId}`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<LineageFilterState>(() => {
    if (typeof window === "undefined") return clearLineageFilters();
    return parseLineageFilters(new URLSearchParams(window.location.search));
  });

  const visible = useMemo(
    () => applyLineageFilter(lineages, state),
    [lineages, state],
  );
  const chips = lineageFilterChips(state);
  const recovery = recoveryLinks(domain);

  useEffect(() => {
    const qs = buildLineageQuery(state);
    const next = `${window.location.pathname}${qs}`;
    const cur = `${window.location.pathname}${window.location.search}`;
    if (next !== cur) window.history.pushState({ lineage: state }, "", next);
  }, [state]);

  useEffect(() => {
    const onPop = () =>
      setState(
        parseLineageFilters(new URLSearchParams(window.location.search)),
      );
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      const t = e.target;
      if (!(t instanceof Node)) return;
      if (panelRef.current?.contains(t) || triggerRef.current?.contains(t))
        return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [open]);

  const status = browseStatusMessage({
    loading: false,
    failed: false,
    count: visible.length,
    query: state.q || chips.map((c) => c.value).join(", "),
    noun: "route",
    nounPlural: "routes",
  });

  return (
    <div className="browse-shell">
      <div
        className="browse-toolbar browse-toolbar--island"
        data-browse-toolbar
      >
        <div className="browse-toolbar-row">
          <div className="browse-search">
            <label className="browse-search-sr" htmlFor="lin-browse-search">
              Search routes
            </label>
            <input
              id="lin-browse-search"
              type="search"
              className="browse-search-field"
              placeholder="Search routes, techniques, regions…"
              value={state.q}
              onChange={(e) => setState((s) => ({ ...s, q: e.target.value }))}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <p className="browse-count" aria-live="polite" aria-atomic="true">
            {status}
          </p>
          <button
            ref={triggerRef}
            type="button"
            className="browse-filters-btn"
            aria-controls={filtersId}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <span className="browse-filters-btn-label">Filters</span>
            <span aria-hidden="true">▾</span>
            {chips.filter((c) => c.stateKey !== "q").length > 0 && (
              <span className="browse-filters-btn-badge">
                {chips.filter((c) => c.stateKey !== "q").length}
              </span>
            )}
          </button>
          {chips.length > 0 && (
            <button
              type="button"
              className="browse-clear"
              onClick={() => setState(clearLineageFilters())}
            >
              Clear all
            </button>
          )}
        </div>

        {chips.length > 0 && (
          <ul className="browse-chips" aria-label="Active filters">
            {chips.map((chip) => (
              <li key={chip.key}>
                <button
                  type="button"
                  className="browse-chip"
                  onClick={() =>
                    setState((s) => removeLineageChip(s, chip.stateKey))
                  }
                >
                  {chip.label}
                  <span aria-hidden="true"> ×</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <div
          ref={panelRef}
          id={filtersId}
          className="browse-filters-panel"
          hidden={!open}
          role="region"
          aria-label="Advanced route filters"
        >
          <div className="browse-filter-grid">
            <label>
              Region
              <select
                value={state.region ?? ""}
                onChange={(e) =>
                  setState((s) => ({
                    ...s,
                    region: e.target.value || null,
                  }))
                }
              >
                <option value="">All regions</option>
                {regions.map((r) => (
                  <option key={r} value={kebab(r)}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Technique
              <select
                value={state.technique ?? ""}
                onChange={(e) =>
                  setState((s) => ({
                    ...s,
                    technique: e.target.value || null,
                  }))
                }
              >
                <option value="">All techniques</option>
                {techniques.map((t) => (
                  <option key={t} value={kebab(t)}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Historical force
              <select
                value={state.force ?? ""}
                onChange={(e) =>
                  setState((s) => ({
                    ...s,
                    force: e.target.value || null,
                  }))
                }
              >
                <option value="">All forces</option>
                {historicalForces.map((f) => (
                  <option key={f} value={kebab(f)}>
                    {labelFor(FORCE_LABELS, f)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Confidence
              <select
                value={state.confidence ?? ""}
                onChange={(e) =>
                  setState((s) => ({
                    ...s,
                    confidence: e.target.value || null,
                  }))
                }
              >
                <option value="">All levels</option>
                {confidenceLevels.map((c) => (
                  <option key={c} value={c}>
                    {CONFIDENCE_LABELS[c] ?? c}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>

      {visible.length === 0 && (
        <div className="browse-banner" role="status">
          <p>
            No routes match
            {state.q ? ` “${state.q}”` : " these filters"}.
          </p>
          <button
            type="button"
            className="btn-outline"
            onClick={() => setState(clearLineageFilters())}
          >
            Clear all
          </button>
          <ul className="browse-recovery">
            {recovery.primary.map((l) => (
              <li key={l.href}>
                <a href={l.href}>{l.label}</a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(() => {
        const renderCard = (lin: LineageSummary) => {
          const forceLabel = lin.historicalForces[0]
            ? labelFor(FORCE_LABELS, lin.historicalForces[0])
            : "Culinary route";
          return (
            <article key={lin.slug} className="lin-card">
              <header className="lin-card__head">
                <span className="lin-card__slug mono-sub">{forceLabel}</span>
                {/* THE EVIDENCE LABEL — the shared badge. This used to
                    print "Likely related", "Probable", "Possible
                    influence", "Uncertain" and "Parallel evolution" —
                    a fifth vocabulary, and the only one whose words
                    described the RELATIONSHIP rather than the evidence.

                    The filter dropdown above still lists the specific
                    levels, because a filter option has to name the
                    thing it filters by. The badge is about how well the
                    thread is supported. */}
                <EvidenceLabel
                  confidenceLevel={lin.confidenceLevel}
                  subject="route"
                />
              </header>
              <h2 className="lin-card__title">
                <a href={`/routes/${lin.slug}`}>{lin.name}</a>
              </h2>
              {lin.conceptSummary && (
                <p className="lin-card__concept">{lin.conceptSummary}</p>
              )}
              <div className="lin-card__meta">
                <span>
                  <b>{lin.dishCount}</b>{" "}
                  {lin.dishCount === 1 ? "dish" : "dishes"}
                </span>
              </div>
              {/* PR 2 — ONE LINK PER CARD.
                  This card had TWO links to the SAME url: the title
                  (<a href={/routes/slug}>{lin.name}</a>) and the
                  call-to-action ("Open the route →", same href). A
                  keyboard user tabbed twice to reach one page, and a
                  screen reader heard the destination twice.

                  The title link is the card's link. The call-to-action
                  is now a non-interactive affordance: the same arrow,
                  but not a link, so the card has exactly one. The
                  whole card is not a link — it holds a confidence badge,
                  a concept summary and a dish count, and making the
                  whole thing an <a> would swallow the badge's meaning
                  into the link text. */}
              <span className="lin-card__cta" aria-hidden="true">
                Open the route <span className="arr">→</span>
              </span>
            </article>
          );
        };

        const isFiltering = chips.length > 0;
        const featured = isFiltering
          ? visible
          : visible.filter((lin) => lin.dishCount >= 3);
        const early = isFiltering
          ? []
          : visible.filter((lin) => lin.dishCount < 3);

        return (
          <>
            {featured.length > 0 && (
              <section className="lin-grid" aria-live="polite">
                {featured.map(renderCard)}
              </section>
            )}
            {early.length > 0 && (
              <section
                className="lin-early"
                aria-labelledby="lin-early-heading"
              >
                <div className="lin-early__head">
                  <h2 id="lin-early-heading" className="lin-early__title">
                    Routes in progress
                  </h2>
                  <p className="lin-early__note">
                    Early routes with one or two documented dishes so far — more
                    connections are added as sources are checked.
                  </p>
                </div>
                <div className="lin-grid">{early.map(renderCard)}</div>
              </section>
            )}
          </>
        );
      })()}
    </div>
  );
}
