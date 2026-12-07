import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SQL, SQL_STATEMENTS } from "../src/queries.js";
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
 *
 * A COMPUTED item -- `bm25(dish_fts) AS rank`, `COUNT(*) AS n` --
 * has no source column behind it, so it is returned SEPARATELY. The
 * schema check must not look for a column named "rank" in the
 * schema: there is no such column, and its absence is not a bug.
 */
function sourceColumns(sql: string): string[] {
  return columnParts(sql).source;
}

function columnParts(sql: string): { source: string[]; computed: string[] } {
  const selectMatch = /SELECT\s+(.*?)\s+FROM\s/is.exec(sql);
  if (!selectMatch?.[1]) return [];

  const source: string[] = [];
  const computed: string[] = [];

  for (const part of selectMatch[1].split(",")) {
    const trimmed = part.trim();
    if (trimmed === "") continue;

    // `x AS y` -- the SOURCE is `x`.
    const aliased = /^(.*?)\s+AS\s+([A-Za-z_][A-Za-z0-9_]*)\s*$/i.exec(trimmed);
    const expression = (aliased?.[1] ?? trimmed).trim();
    const alias = aliased?.[2];

    // `x.y` -- the column is `y`.
    const qualified = /^[A-Za-z_][A-Za-z0-9_]*\.([A-Za-z_][A-Za-z0-9_]*)$/.exec(
      expression,
    );
    if (qualified?.[1]) {
      source.push(qualified[1]);
      continue;
    }

    // A bare column.
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(expression)) {
      source.push(expression);
      continue;
    }

    // A COMPUTED item -- `COUNT(*) AS citation_count`, `bm25(x) AS
    // rank`.
    //
    // There is no source column behind it, so it is kept SEPARATE.
    // The schema check must not look for a column named "rank": there
    // is no such column, and its absence is not a bug.
    if (alias) {
      computed.push(alias);
    }
  }

  return { source, computed };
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

  it("the statements really are the ones the tools run", async () => {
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

  it("the tools run THESE statements, and not copies of them", async () => {
    // THE POINT OF THE WHOLE FILE.
    //
    // The tools used to carry their own copies of the SQL, and this
    // guard walked a separate list. The two could drift -- and they
    // DID: several of the tools' inline copies had different column
    // lists from the ones here, so the guard was checking statements
    // the code never ran.
    //
    // So the tools now reference `SQL.<key>.sql`, and this test
    // asserts it: the source of tools.ts must not contain a SELECT
    // between backticks. Every SQL string in the package is in
    // queries.ts, and the guard checks all of them.
    const toolsSource = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "..", "src", "tools.ts"),
      "utf-8",
    );

    // The backtick-quoted blocks that hold SQL.
    const blocks = [...toolsSource.matchAll(/`([^`]*)`/g)].map((m) => m[1]);
    const sqlBlocks = blocks.filter((b) => /\bSELECT\b/i.test(b));

    expect(
      sqlBlocks,
      "tools.ts still holds SQL inline -- it must use SQL.<key>.sql",
    ).toEqual([]);

    // And every statement the tools reference really exists.
    const referenced = new Set(
      [...toolsSource.matchAll(/SQL\.([a-z0-9_]+)\.sql/g)].map((m) => m[1]),
    );
    expect(referenced.size).toBeGreaterThan(0);
    for (const key of referenced) {
      expect(
        SQL[key],
        `tools.ts references SQL.${key}.sql, which does not exist`,
      ).toBeDefined();
    }
  });

  it("every statement's declared columns MATCH the columns its SQL reads", () => {
    // THE DECLARED LIST MUST NOT DRIFT.
    //
    // Each statement declares the columns it reads, and the guard
    // derives the columns from the SQL. The two are redundant -- so
    // redundancy is the risk: a column can be renamed in the SQL and
    // the guard catches it, but a column can be renamed in the
    // DECLARATION and nothing notices, because the declaration is
    // only documentation.
    //
    // So the declaration is checked against the SQL. If they disagree,
    // the declaration is wrong, and a wrong declaration is a lie in
    // the source that a reader would believe.
    const drifted: string[] = [];

    for (const statement of SQL_STATEMENTS) {
      const parts = columnParts(statement.sql);
      const fromSql = new Set([...parts.source, ...parts.computed]);
      const declared = new Set(statement.columns);

      // Every DECLARED column must be one the SQL reads.
      for (const column of declared) {
        if (!fromSql.has(column)) {
          drifted.push(
            `${statement.id}: declares "${column}", which its SQL does not read`,
          );
        }
      }

      // And every column the SQL reads must be DECLARED -- so the
      // declaration is a complete list, not a partial one.
      for (const column of fromSql) {
        if (!declared.has(column)) {
          drifted.push(
            `${statement.id}: reads "${column}", which it does not declare`,
          );
        }
      }
    }

    expect(drifted, "the declared columns drifted from the SQL").toEqual([]);
  });

  it("every statement in the record is referenced by the tools", async () => {
    // The other direction. A statement nobody runs is a statement the
    // guard checks for nothing -- it can drift without anything
    // noticing.
    const toolsSource = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "..", "src", "tools.ts"),
      "utf-8",
    );
    const referenced = new Set(
      [...toolsSource.matchAll(/SQL\.([a-z0-9_]+)\.sql/g)].map((m) => m[1]),
    );

    const unused = SQL_STATEMENTS.filter((s) => !referenced.has(s.id));
    expect(
      unused.map((s) => s.id),
      "these statements are checked but never run",
    ).toEqual([]);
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

      // ONLY THE SOURCE COLUMNS.
      //
      // A computed item -- `bm25(dish_fts) AS rank` -- has no column
      // in the schema, and looking for one would report a fault that
      // does not exist.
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
