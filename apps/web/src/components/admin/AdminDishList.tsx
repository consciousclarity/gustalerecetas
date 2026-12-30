/**
 * AdminDishList — Token-styled, paginated admin dish index.
 *
 * Uses the Gustale admin design system (`admin.css` `.a-*` classes and
 * design tokens — zero Tailwind classes). Supports status tabs, instant
 * tab filtering, search, URL query sync, and full pagination over
 * `GET /api/admin/dishes`.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type AdminDishesFilterState,
  type AdminDishStatusFilter,
  buildAdminDishesApiQuery,
  buildAdminDishesUrlSearch,
  computePagination,
  DEFAULT_PAGE_SIZE,
  DEFAULT_STATUS_FILTER,
  formatRelativeTime,
  PAGE_SIZE_OPTIONS,
  type PageSizeOption,
  parseAdminDishesUrlState,
  STATUS_TABS,
} from "../../lib/adminDishesPagination";
import { adminDishHref } from "../../lib/adminDishHref";
import type { AdminDishSummary } from "../../lib/api";

interface Props {
  initialDishes: AdminDishSummary[];
  initialTotal: number;
  apiBase: string;
}

type AuthErrorKind = "unauthenticated" | "forbidden";

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  published: "Published",
  archived: "Archived",
};

const INITIAL_FILTER_STATE: AdminDishesFilterState = {
  status: DEFAULT_STATUS_FILTER,
  q: "",
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
};

export function AdminDishList({ initialDishes, initialTotal, apiBase }: Props) {
  const [dishes, setDishes] = useState<AdminDishSummary[]>(initialDishes);
  const [total, setTotal] = useState(initialTotal);
  const [displayedState, setDisplayedState] =
    useState<AdminDishesFilterState>(INITIAL_FILTER_STATE);
  const [searchInput, setSearchInput] = useState("");
  const [loading, setLoading] = useState(initialDishes.length === 0);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(initialDishes.length > 0);
  const [error, setError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<AuthErrorKind | null>(null);

  const requestSeqRef = useRef(0);
  const lastRequestedRef = useRef<AdminDishesFilterState>(INITIAL_FILTER_STATE);
  const listTopRef = useRef<HTMLDivElement | null>(null);

  const fetchDishes = useCallback(
    async (
      next: AdminDishesFilterState,
      options: { syncUrl?: boolean; scrollToTop?: boolean } = {},
    ) => {
      const { syncUrl = true, scrollToTop = false } = options;
      const seq = ++requestSeqRef.current;
      lastRequestedRef.current = next;
      setLoading(true);
      setError(null);
      setAuthError(null);

      try {
        const qs = buildAdminDishesApiQuery(next);
        const res = await fetch(`${apiBase}/api/admin/dishes?${qs}`, {
          credentials: "include",
        });
        if (seq !== requestSeqRef.current) return;

        if (res.status === 401) {
          setAuthError("unauthenticated");
          setDishes([]);
          setTotal(0);
          return;
        }
        if (res.status === 403) {
          setAuthError("forbidden");
          setDishes([]);
          setTotal(0);
          return;
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          dishes: AdminDishSummary[];
          total: number;
        };
        if (seq !== requestSeqRef.current) return;

        const maxPage = Math.max(1, Math.ceil(data.total / next.pageSize));
        if (next.page > maxPage) {
          const clamped: AdminDishesFilterState = { ...next, page: maxPage };
          void fetchDishes(clamped, { syncUrl: true, scrollToTop });
          return;
        }

        // Commit rows, total, active filter/page, and URL together so the
        // count and filter never get ahead of the rendered rows while loading.
        setDishes(data.dishes);
        setTotal(data.total);
        setDisplayedState(next);
        setHasLoadedOnce(true);

        if (syncUrl && typeof window !== "undefined") {
          const urlQs = buildAdminDishesUrlSearch(next);
          const nextUrl = `${window.location.pathname}${urlQs}`;
          if (
            nextUrl !== `${window.location.pathname}${window.location.search}`
          ) {
            window.history.replaceState(null, "", nextUrl);
          }
        }

        if (scrollToTop && listTopRef.current) {
          const reduced =
            typeof window !== "undefined" &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          listTopRef.current.scrollIntoView({
            behavior: reduced ? "auto" : "smooth",
            block: "start",
          });
        }
      } catch (e) {
        if (seq !== requestSeqRef.current) return;
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [apiBase],
  );

  // Hydrate initial filter state from URL query params on mount and fetch.
  useEffect(() => {
    const initial =
      typeof window !== "undefined"
        ? parseAdminDishesUrlState(window.location.search)
        : INITIAL_FILTER_STATE;

    setSearchInput(initial.q);

    if (
      initialDishes.length === 0 ||
      initial.status !== "" ||
      initial.q !== "" ||
      initial.page !== 1
    ) {
      void fetchDishes(initial, { syncUrl: false });
    } else {
      setDisplayedState(initial);
    }
  }, [fetchDishes, initialDishes.length]);

  const {
    status: statusFilter,
    q: appliedQuery,
    page,
    pageSize,
  } = displayedState;

  function handleStatusTab(nextStatus: AdminDishStatusFilter) {
    void fetchDishes(
      {
        status: nextStatus,
        q: searchInput.trim(),
        page: 1,
        pageSize,
      },
      { syncUrl: true },
    );
  }

  function handleSearchSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    void fetchDishes(
      {
        status: statusFilter,
        q: searchInput.trim(),
        page: 1,
        pageSize,
      },
      { syncUrl: true },
    );
  }

  function handleClearSearch() {
    setSearchInput("");
    void fetchDishes(
      {
        status: statusFilter,
        q: "",
        page: 1,
        pageSize,
      },
      { syncUrl: true },
    );
  }

  function handlePageSizeChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const nextSize = Number.parseInt(e.target.value, 10) as PageSizeOption;
    void fetchDishes(
      {
        status: statusFilter,
        q: appliedQuery,
        page: 1,
        pageSize: nextSize,
      },
      { syncUrl: true },
    );
  }

  function handlePageChange(nextPage: number) {
    void fetchDishes(
      {
        status: statusFilter,
        q: appliedQuery,
        page: nextPage,
        pageSize,
      },
      { syncUrl: true, scrollToTop: true },
    );
  }

  const pagination = computePagination(total, page, pageSize);
  const statusWord =
    statusFilter === ""
      ? ""
      : `${STATUS_LABELS[statusFilter]?.toLowerCase() ?? statusFilter} `;

  return (
    <div className="a-dishes" ref={listTopRef}>
      <div className="a-dishes-bar">
        <fieldset
          className="a-dishes-tabs"
          aria-label="Filter dishes by status"
        >
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.value || "all"}
                type="button"
                className={`a-dishes-tab${active ? " is-active" : ""}`}
                aria-pressed={active}
                onClick={() => handleStatusTab(tab.value)}
                disabled={loading}
              >
                {tab.label}
              </button>
            );
          })}
        </fieldset>

        <form className="a-dishes-search" onSubmit={handleSearchSubmit}>
          <input
            type="search"
            className="a-dishes-search__input"
            placeholder="Search name, slug, or description…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Search dishes"
          />
          <button
            type="submit"
            className="a-btn a-btn--accent"
            disabled={loading}
          >
            {loading ? "Loading…" : "Search"}
          </button>
          {(searchInput || appliedQuery) && (
            <button
              type="button"
              className="a-btn a-btn--ghost"
              onClick={handleClearSearch}
              disabled={loading}
            >
              Clear
            </button>
          )}
        </form>
      </div>

      <div className="a-dishes-meta">
        <p className="a-dishes-meta__count" aria-live="polite">
          {loading && !hasLoadedOnce
            ? "Loading dishes…"
            : total === 0
              ? `No ${statusWord}dishes found`
              : `Showing ${pagination.rangeStart.toLocaleString()}–${pagination.rangeEnd.toLocaleString()} of ${total.toLocaleString()} ${statusWord}${total === 1 ? "dish" : "dishes"}`}
          {hasLoadedOnce && appliedQuery ? ` matching “${appliedQuery}”` : ""}
        </p>

        <label className="a-dishes-meta__size">
          <span>Per page</span>
          <select
            value={pageSize}
            onChange={handlePageSizeChange}
            disabled={loading}
            aria-label="Dishes per page"
          >
            {PAGE_SIZE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </label>
      </div>

      {authError === "unauthenticated" && (
        <div className="a-empty a-empty--error" role="alert">
          <div className="a-empty__icon" aria-hidden="true">
            !
          </div>
          <h3>Admin sign-in required</h3>
          <p>
            Sign in with an admin account, then reload this page to browse and
            edit dishes.
          </p>
          <a href="/login" className="a-btn a-btn--accent">
            Sign in
          </a>
        </div>
      )}

      {authError === "forbidden" && (
        <div className="a-empty a-empty--error" role="alert">
          <div className="a-empty__icon" aria-hidden="true">
            !
          </div>
          <h3>Admin access required</h3>
          <p>
            This account does not have the admin role needed to manage dishes.
          </p>
        </div>
      )}

      {error && !authError && (
        <div className="a-empty a-empty--error" role="alert">
          <div className="a-empty__icon" aria-hidden="true">
            !
          </div>
          <h3>Could not load dishes</h3>
          <p>{error}</p>
          <button
            type="button"
            className="a-btn a-btn--ghost"
            onClick={() =>
              void fetchDishes(lastRequestedRef.current, { syncUrl: false })
            }
          >
            Try again
          </button>
        </div>
      )}

      {!authError && !error && loading && !hasLoadedOnce && (
        <div
          className="a-skel"
          role="status"
          aria-busy="true"
          aria-label="Loading dishes"
        >
          <div className="a-skel-bar" />
          <div className="a-skel-bar" />
          <div className="a-skel-bar" />
          <div className="a-skel-bar" />
          <div className="a-skel-bar" />
          <div className="a-skel-bar" />
        </div>
      )}

      {!authError &&
        !error &&
        hasLoadedOnce &&
        dishes.length === 0 &&
        !loading && (
          <div className="a-empty">
            <h3>No dishes match your filters</h3>
            <p>
              {appliedQuery
                ? `No ${statusWord}dishes matched “${appliedQuery}”.`
                : `There are no ${statusWord}dishes right now.`}
            </p>
            <div className="a-dishes-empty-actions">
              {appliedQuery && (
                <button
                  type="button"
                  className="a-btn a-btn--ghost"
                  onClick={handleClearSearch}
                >
                  Clear search
                </button>
              )}
              {statusFilter !== "" && (
                <button
                  type="button"
                  className="a-btn a-btn--accent"
                  onClick={() => handleStatusTab("")}
                >
                  Show all statuses
                </button>
              )}
            </div>
          </div>
        )}

      {!authError && !error && dishes.length > 0 && (
        <div
          className={`a-dishes-list${loading ? " is-loading" : ""}`}
          aria-busy={loading}
        >
          <div className="a-dishes-head" aria-hidden="true">
            <span>Dish</span>
            <span>Origin</span>
            <span>Status</span>
            <span className="a-dishes-num">Views</span>
            <span className="a-dishes-num">Updated</span>
            <span />
          </div>

          {dishes.map((d) => {
            const badgeClass =
              d.status === "published"
                ? "a-badge--published"
                : d.status === "draft"
                  ? "a-badge--draft"
                  : "a-badge--archived";
            return (
              <a
                key={d.id}
                href={adminDishHref(d.slug, d.status)}
                className="a-dishes-row"
              >
                <div className="a-dishes-main">
                  <div className="a-dishes-title">
                    <span className="a-dishes-name">{d.canonicalName}</span>
                    <span className="a-dishes-slug">{d.slug}</span>
                  </div>
                  {d.shortDescription && (
                    <p className="a-dishes-desc">{d.shortDescription}</p>
                  )}
                </div>

                <div className="a-dishes-origin">
                  {d.originName ?? <span className="a-dishes-muted">—</span>}
                </div>

                <div className="a-dishes-status">
                  <span className={`a-badge ${badgeClass}`}>
                    <span className="a-badge__dot" aria-hidden="true" />
                    {STATUS_LABELS[d.status] ?? d.status}
                  </span>
                </div>

                <div className="a-dishes-views a-dishes-num">
                  {d.viewCount.toLocaleString()}
                </div>

                <div
                  className="a-dishes-updated a-dishes-num"
                  title={d.updatedAt}
                >
                  {formatRelativeTime(d.updatedAt)}
                </div>

                <span className="a-recent__chev" aria-hidden="true">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </span>
              </a>
            );
          })}
        </div>
      )}

      {!authError && !error && total > 0 && pagination.totalPages > 1 && (
        <nav className="a-dishes-pager" aria-label="Dish list pagination">
          <div className="a-dishes-pager__group">
            {pagination.totalPages > 2 && (
              <button
                type="button"
                className="a-btn a-btn--ghost"
                onClick={() => handlePageChange(1)}
                disabled={loading || !pagination.hasPrev}
              >
                First
              </button>
            )}
            <button
              type="button"
              className="a-btn a-btn--ghost"
              onClick={() => handlePageChange(pagination.page - 1)}
              disabled={loading || !pagination.hasPrev}
            >
              Previous
            </button>
          </div>

          <span className="a-dishes-pager__info">
            Page {pagination.page} of {pagination.totalPages}
          </span>

          <div className="a-dishes-pager__group">
            <button
              type="button"
              className="a-btn a-btn--ghost"
              onClick={() => handlePageChange(pagination.page + 1)}
              disabled={loading || !pagination.hasNext}
            >
              Next
            </button>
            {pagination.totalPages > 2 && (
              <button
                type="button"
                className="a-btn a-btn--ghost"
                onClick={() => handlePageChange(pagination.totalPages)}
                disabled={loading || !pagination.hasNext}
              >
                Last
              </button>
            )}
          </div>
        </nav>
      )}
    </div>
  );
}
