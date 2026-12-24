/**
 * Pure state, URL-sync, and pagination helpers for `/admin/dishes`.
 *
 * Kept free of React and DOM globals so pagination clamping, URL parsing,
 * and API query construction are unit-tested directly under `node --test`.
 */

export type AdminDishStatusFilter = "" | "published" | "draft" | "archived";

export const DEFAULT_STATUS_FILTER: AdminDishStatusFilter = "published";

export const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;
export type PageSizeOption = (typeof PAGE_SIZE_OPTIONS)[number];
export const DEFAULT_PAGE_SIZE: PageSizeOption = 50;

export const STATUS_TABS: ReadonlyArray<{
  value: AdminDishStatusFilter;
  label: string;
}> = [
  { value: "published", label: "Published" },
  { value: "draft", label: "Drafts" },
  { value: "archived", label: "Archived" },
  { value: "", label: "All" },
];

export interface AdminDishesFilterState {
  status: AdminDishStatusFilter;
  q: string;
  page: number;
  pageSize: PageSizeOption;
}

export interface PaginationWindow {
  page: number;
  totalPages: number;
  offset: number;
  rangeStart: number;
  rangeEnd: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export function computePagination(
  total: number,
  requestedPage: number,
  pageSize: number,
): PaginationWindow {
  const safeTotal = Math.max(0, Math.floor(total));
  const safeSize = Math.max(1, Math.floor(pageSize));
  const totalPages = Math.max(1, Math.ceil(safeTotal / safeSize));
  const page = Math.min(Math.max(1, Math.floor(requestedPage)), totalPages);
  const offset = (page - 1) * safeSize;
  const rangeStart = safeTotal === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(safeTotal, offset + safeSize);

  return {
    page,
    totalPages,
    offset,
    rangeStart,
    rangeEnd,
    hasPrev: page > 1,
    hasNext: page < totalPages,
  };
}

function isValidPageSize(n: number): n is PageSizeOption {
  return (PAGE_SIZE_OPTIONS as readonly number[]).includes(n);
}

export function parseAdminDishesUrlState(
  search: string,
): AdminDishesFilterState {
  const params = new URLSearchParams(search);
  const rawStatus = params.get("status");
  let status: AdminDishStatusFilter = DEFAULT_STATUS_FILTER;
  if (rawStatus === "all") {
    status = "";
  } else if (
    rawStatus === "published" ||
    rawStatus === "draft" ||
    rawStatus === "archived"
  ) {
    status = rawStatus;
  }

  const q = (params.get("q") ?? "").trim();

  const rawPage = Number.parseInt(params.get("page") ?? "1", 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;

  const rawLimit = Number.parseInt(params.get("limit") ?? "", 10);
  const pageSize: PageSizeOption = isValidPageSize(rawLimit)
    ? rawLimit
    : DEFAULT_PAGE_SIZE;

  return { status, q, page, pageSize };
}

export function buildAdminDishesUrlSearch(
  state: AdminDishesFilterState,
): string {
  const params = new URLSearchParams();
  if (state.status === "") {
    params.set("status", "all");
  } else if (state.status !== DEFAULT_STATUS_FILTER) {
    params.set("status", state.status);
  }
  const trimmedQ = state.q.trim();
  if (trimmedQ) {
    params.set("q", trimmedQ);
  }
  if (state.page > 1) {
    params.set("page", String(state.page));
  }
  if (state.pageSize !== DEFAULT_PAGE_SIZE) {
    params.set("limit", String(state.pageSize));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function buildAdminDishesApiQuery(
  state: AdminDishesFilterState,
): string {
  const params = new URLSearchParams();
  params.set("limit", String(state.pageSize));
  const offset = (Math.max(1, state.page) - 1) * state.pageSize;
  if (offset > 0) {
    params.set("offset", String(offset));
  }
  if (state.status) {
    params.set("status", state.status);
  }
  const trimmedQ = state.q.trim();
  if (trimmedQ) {
    params.set("q", trimmedQ);
  }
  return params.toString();
}

export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "—";
  const ms = Math.max(0, nowMs - then);
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  const mo = Math.floor(day / 30);
  if (mo < 12) return `${mo}mo ago`;
  return `${Math.floor(mo / 12)}y ago`;
}
