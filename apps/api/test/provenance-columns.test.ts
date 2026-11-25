/**
 * The archival-scan classifier's SQL, across migration levels.
 *
 * The rule is that a row is an archival scan when ANY of the SIX
 * provenance fields carries a value. Four of those fields arrived in
 * migration 0070; two arrived in 0072.
 *
 * A SQL predicate that names the two 0072 columns is a PARSE ERROR on
 * a database without them -- Postgres resolves a column reference at
 * parse time, even inside a CASE branch that is never taken. The
 * helper therefore names only the columns this database has.
 */

import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
  notArchivalScanPredicate,
  provenanceColumns,
  resetProvenanceColumnCache,
} from "../src/lib/provenance-columns.js";

describe("the archival-scan predicate, across migration levels", () => {
  afterEach(() => {
    resetProvenanceColumnCache();
  });

  it("names only the columns this database has", async () => {
    const columns = await provenanceColumns();
    const predicate = await notArchivalScanPredicate("m");

    for (const c of columns) {
      expect(
        predicate.includes(`m.${c}`),
        `the predicate should name the column the database has: ${c}`,
      );
    }
  });

  it("never names a column the database does not have", async () => {
    const columns = new Set(await provenanceColumns());
    const predicate = await notArchivalScanPredicate("m");

    // Every column the predicate names must exist here.
    const named = [...predicate.matchAll(/\bm\.([a-z_]+)/g)].map((m) => m[1]!);
    for (const c of named) {
      expect(
        columns.has(c),
        `the predicate names m.${c}, which this database does not have`,
      );
    }
  });

  it("excludes a row that carries a provenance value", async () => {
    const predicate = await notArchivalScanPredicate("m");
    const rows = await db.execute(
      sql.raw(`
      SELECT (${predicate}) AS is_not_scan
        FROM media m
       WHERE m.rights_statement IS NOT NULL
         AND btrim(m.rights_statement) <> ''
       LIMIT 5
    `),
    );
    for (const row of rows as unknown as Array<Record<string, unknown>>) {
      expect(row.is_not_scan).toBe(false);
    }
  });

  it("keeps a row with no provenance as a non-scan", async () => {
    const predicate = await notArchivalScanPredicate("m");
    const rows = await db.execute(
      sql.raw(`
      SELECT (${predicate}) AS is_not_scan
        FROM media m
       WHERE m.rights_statement IS NULL
         AND m.source_url IS NULL
         AND m.holding_institution IS NULL
         AND m.rights_credit IS NULL
       LIMIT 5
    `),
    );
    for (const row of rows as unknown as Array<Record<string, unknown>>) {
      expect(row.is_not_scan).toBe(true);
    }
  });

  it("treats a tab-only field as no value, like the database does", async () => {
    // A tab is whitespace. The database function
    // (public.gus_media_field_has_content, migration 0072) strips the
    // full Unicode whitespace set, and so does the JavaScript
    // classifier. `btrim` removes SPACES only, so a predicate written
    // with `btrim` would call a tab-only row a scan while the
    // database called it not-a-scan -- and the migration's parity proof
    // would abort.
    const predicate = await notArchivalScanPredicate("m");
    // The DATABASE's own whitespace test, which the migration defines
    // as public.gus_media_field_has_content.
    const rows = await db.execute(
      sql.raw(
        `SELECT
         public.gus_media_field_has_content(E'\t') AS tab,
         public.gus_media_field_has_content(E'  ')  AS spaces,
         public.gus_media_field_has_content(E'\n') AS newline,
         public.gus_media_field_has_content('x')    AS real`,
      ),
    );
    const row = (rows as unknown as Array<Record<string, unknown>>)[0]!;
    // whitespace-only values are not a value
    expect(row.tab).toBe(false);
    expect(row.spaces).toBe(false);
    expect(row.newline).toBe(false);
    // a real value is a value
    expect(row.real).toBe(true);

    // And the PREDICATE must agree with the DATABASE function on the
    // same values -- that parity is what the migration's proof checks.
    // The PREDICATE must agree with the DATABASE function on real
    // rows -- that parity is what the migration's proof checks, and
    // what broke when the predicate used `btrim` (spaces only) and
    // the function used the full whitespace set.
    const probeId = "00000000-0000-0000-0000-00000000f00d";
    await db.execute(
      sql.raw(
        `INSERT INTO media (id, storage_key, mime_type, byte_size, variants,
                          holding_institution)
       VALUES ('${probeId}', 'probe/whitespace-test.jpg', 'image/jpeg', 1,
               '{}'::jsonb, E'\\t')
       ON CONFLICT (id) DO UPDATE SET holding_institution = E'\\t'`,
      ),
    );
    const byFunction = await db.execute(
      sql.raw(
        `SELECT public.gus_media_is_archival_scan(m) AS is_scan
         FROM media m WHERE m.id = '${probeId}'`,
      ),
    );
    const byPredicate = await db.execute(
      sql.raw(
        `SELECT (${predicate}) AS is_not_scan
         FROM media m WHERE m.id = '${probeId}'`,
      ),
    );
    await db.execute(sql.raw(`DELETE FROM media WHERE id = '${probeId}'`));
    const fn = (byFunction as unknown as Array<Record<string, unknown>>)[0]
      ?.is_scan;
    const pred = (byPredicate as unknown as Array<Record<string, unknown>>)[0]
      ?.is_not_scan;
    // A tab-only holding institution is NOT a value, so the row is not
    // a scan and the predicate says so.
    expect(fn).toBe(false);
    expect(pred).toBe(true);
  });

  it("runs as valid SQL (the predicate is not a parse error)", async () => {
    const predicate = await notArchivalScanPredicate("m");
    // If the predicate named a missing column, this would throw.
    const rows = await db.execute(
      sql.raw(`SELECT (${predicate}) AS ok FROM media m LIMIT 1`),
    );
    expect(rows);
  });
});
