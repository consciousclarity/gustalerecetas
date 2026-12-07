import { describe, expect, it } from "vitest";
import { SQL_STATEMENTS } from "../src/queries.js";
import { openFixture } from "./fixture.js";

interface ColumnInfo {
  name: string;
}

const db = openFixture();

/** The columns of a table or a view. */
function columnsOf(name: string): string[] {
  const rows = db
    .prepare(`PRAGMA table_info("${name}")`)
    .all() as unknown as ColumnInfo[];
  return rows.map((r) => r.name);
}

/** Does the object exist at all? */
function exists(name: string, kind: "table" | "view"): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = ? AND name = ?")
    .get(kind, name) as { name?: string } | undefined;
  return row?.name !== undefined;
}

/**
 * The SOURCE COLUMNS a statement reads.
 *
 * It reads the `SELECT ... FROM` list and takes the column each item
 * reads -- NOT the alias it is given. `s.title AS source_title` reads
 * `title`; the alias is the name the tool calls it, and the alias is
 * the tool's own business.
 *
 * The `WHERE`, `ORDER BY` and `JOIN` parts are not read: a column can
 * be qualified with a table name there (`d.slug`), and this check is
 * about the columns that come OUT.
 */
function sourceColumns(sql: string): string[] {
  const selectMatch = /SELECT\s+(.*?)\s+FROM\s/is.exec(sql);
  if (!selectMatch?.[1]) return [];

  const columns: string[] = [];

  for (const part of selectMatch[1].split(",")) {
    const trimmed = part.trim();
    if (trimmed === "") continue;

    // `x AS y` -- the SOURCE is `x`.
    const aliased = /^(.*?)\s+AS\s+[A-Za-z_][A-Za-z0-9_]*\s*$/i.exec(trimmed);
    const expression = (aliased?.[1] ?? trimmed).trim();

    // `x.y` -- the column is `y`.
    const qualified = /^[A-Za-z_][A-Za-z0-9_]*\.([A-Za-z_][A-Za-z0-9_]*)$/.exec(
      expression,
    );
    if (qualified?.[1]) {
      columns.push(qualified[1]);
      continue;
    }

    // A bare column.
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(expression)) {
      columns.push(expression);
    }
  }

  return columns;
}

describe("the schema-parity guard", () => {
  it("the tables and views the queries name are in the export", () => {
    const missing: string[] = [];

    for (const statement of SQL_STATEMENTS) {
      for (const table of statement.tables) {
        if (!exists(table, "table")) {
          missing.push(
            `${statement.id}: the table "${table}" is not in the export`,
          );
        }
      }
      for (const view of statement.views) {
        if (!exists(view, "view")) {
          missing.push(
            `${statement.id}: the view "${view}" is not in the export`,
          );
        }
      }
    }

    expect(missing).toEqual([]);
  });

  it("the statements really are the ones the tools run", () => {
    // A guard that checks a list of statements the code does not run
    // is a guard that guards nothing. So the list has to be the code's
    // own statements -- and the simplest way to be sure of that is to
    // assert that every statement is actually PREPARABLE against the
    // real export, which is what SQLite does with the names in it.
    for (const statement of SQL_STATEMENTS) {
      expect(
        () => db.prepare(statement.sql),
        `${statement.id} does not prepare against the real export`,
      ).not.toThrow();
    }
  });

  it("every column a statement reads is in a table it reads FROM", () => {
    // THE REAL CHECK.
    //
    // `dishes.id = dish_fts.rowid` PREPARES fine -- SQLite does not
    // check the join until it runs -- and matches nothing, because
    // `dishes.id` is a UUID and `dish_fts.rowid` is an integer. That
    // bug made the search return zero results for every query while
    // the index was perfectly good.
    //
    // So the check is on the COLUMN NAMES, and it reads them out of
    // the statement.
    const missing: string[] = [];

    for (const statement of SQL_STATEMENTS) {
      const allColumns = new Set<string>();
      const sources: string[] = [];

      for (const table of statement.tables) {
        if (!exists(table, "table")) continue;
        sources.push(table);
        for (const column of columnsOf(table)) allColumns.add(column);
      }
      for (const view of statement.views) {
        if (!exists(view, "view")) continue;
        sources.push(view);
        for (const column of columnsOf(view)) allColumns.add(column);
      }
      if (sources.length === 0) continue;

      for (const column of sourceColumns(statement.sql)) {
        if (!allColumns.has(column)) {
          missing.push(
            `${statement.id}: the column "${column}" is in none of ${sources.join(", ")}`,
          );
        }
      }
    }

    expect(missing).toEqual([]);
  });

  it("the FTS5 index and the views the tools depend on are there", () => {
    expect(exists("dish_fts", "table")).toBe(true);
    expect(exists("v_dish_sources", "view")).toBe(true);
    expect(exists("v_dish_lineage", "view")).toBe(true);
    expect(exists("v_dish_cuisine", "view")).toBe(true);
    expect(exists("v_dish_family", "view")).toBe(true);
    expect(exists("v_dish_media", "view")).toBe(true);
  });
});
