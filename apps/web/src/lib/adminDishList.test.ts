import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAdminDishesApiQuery,
  buildAdminDishesUrlSearch,
  computePagination,
  DEFAULT_PAGE_SIZE,
  DEFAULT_STATUS_FILTER,
  formatRelativeTime,
  parseAdminDishesUrlState,
} from "./adminDishesPagination.ts";

describe("computePagination", () => {
  it("computes first, middle, and last page windows accurately", () => {
    assert.deepEqual(computePagination(1479, 1, 50), {
      page: 1,
      totalPages: 30,
      offset: 0,
      rangeStart: 1,
      rangeEnd: 50,
      hasPrev: false,
      hasNext: true,
    });

    assert.deepEqual(computePagination(1479, 30, 50), {
      page: 30,
      totalPages: 30,
      offset: 1450,
      rangeStart: 1451,
      rangeEnd: 1479,
      hasPrev: true,
      hasNext: false,
    });
  });

  it("clamps out-of-range page numbers and handles zero results", () => {
    assert.equal(computePagination(105, 99, 50).page, 3);
    assert.equal(computePagination(105, 0, 50).page, 1);
    assert.deepEqual(computePagination(0, 2, 50), {
      page: 1,
      totalPages: 1,
      offset: 0,
      rangeStart: 0,
      rangeEnd: 0,
      hasPrev: false,
      hasNext: false,
    });
  });
});

describe("URL state parsing and serialization", () => {
  it("defaults to published status, page 1, and default page size", () => {
    assert.deepEqual(parseAdminDishesUrlState(""), {
      status: DEFAULT_STATUS_FILTER,
      q: "",
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
    });
  });

  it("parses explicit status=all, search query, page, and valid page size", () => {
    assert.deepEqual(
      parseAdminDishesUrlState("?status=all&q=ramen&page=3&limit=100"),
      {
        status: "",
        q: "ramen",
        page: 3,
        pageSize: 100,
      },
    );
  });

  it("falls back safely on invalid status, page, or limit params", () => {
    assert.deepEqual(
      parseAdminDishesUrlState("?status=bogus&page=-5&limit=999"),
      {
        status: "published",
        q: "",
        page: 1,
        pageSize: 50,
      },
    );
  });

  it("omits default values when building URL search string", () => {
    assert.equal(
      buildAdminDishesUrlSearch({
        status: "published",
        q: "",
        page: 1,
        pageSize: 50,
      }),
      "",
    );

    assert.equal(
      buildAdminDishesUrlSearch({
        status: "",
        q: " laksa ",
        page: 2,
        pageSize: 25,
      }),
      "?status=all&q=laksa&page=2&limit=25",
    );
  });
});

describe("buildAdminDishesApiQuery", () => {
  it("builds limit, offset, status, and q query parameters", () => {
    assert.equal(
      buildAdminDishesApiQuery({
        status: "published",
        q: "",
        page: 1,
        pageSize: 50,
      }),
      "limit=50&status=published",
    );

    assert.equal(
      buildAdminDishesApiQuery({
        status: "",
        q: "bouillabaisse",
        page: 3,
        pageSize: 25,
      }),
      "limit=25&offset=50&q=bouillabaisse",
    );
  });
});

describe("formatRelativeTime", () => {
  it("formats recent and older timestamps cleanly", () => {
    const now = Date.UTC(2026, 11, 24, 12, 0, 0);
    assert.equal(formatRelativeTime("2026-12-24T11:59:30Z", now), "just now");
    assert.equal(formatRelativeTime("2026-12-24T11:53:00Z", now), "7m ago");
    assert.equal(formatRelativeTime("2026-12-24T09:00:00Z", now), "3h ago");
    assert.equal(formatRelativeTime("2026-12-15T12:00:00Z", now), "9d ago");
    assert.equal(formatRelativeTime("not-a-date", now), "—");
  });
});
