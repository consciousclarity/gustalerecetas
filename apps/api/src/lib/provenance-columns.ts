/**
 * The six-field "is this an archival scan" test, in SQL that works on a
 * database at ANY migration level.
 *
 * THE PROBLEM
 *
 * `media` gains two declaration columns in migration 0072:
 *
 *   rights_transformations  -- what was done to the scan's bytes
 *   rights_share_alike      -- the licence's share-alike obligation
 *
 * The other four provenance columns (`rights_statement`, `source_url`,
 * `holding_institution`, `rights_credit`) arrived in migration 0070.
 *
 * The rule is that a row is an archival scan when ANY of the SIX
 * fields carries a value. A row marked by a declaration alone is still
 * a scan -- the declaration is part of the provenance, not an extra on
 * top of it.
 *
 * So a SQL predicate that names the two declaration columns is a
 * PARSE ERROR on a database that has not run 0072: Postgres resolves
 * a column reference at parse time, even inside a CASE branch that is
 * never taken. One missing column takes the whole dish list down.
 *
 * THE OWNER'S ORDER
 *
 * The runbook's rule is "migrate the database first, then rebuild the
 * web". A rebuild is not atomic with a migrate, though, and a rollback
 * to the previous code must not take the site down. So the predicate
 * below names only the columns THIS database actually has.
 *
 * WHAT IS NOT LOST
 *
 * On a database without 0072, a row can carry only the four base
 * fields, and those four still classify it. A row marked by a
 * declaration alone cannot exist there -- the declaration column does
 * not exist to be written. So the fallback loses nothing.
 *
 * THE TWO DEFINITIONS AGREE
 *
 * The predicate is stated here and, separately, as the database
 * function `public.gus_media_is_archival_scan` created by migration
 * 0072. Migration 0072 PROVES they agree: it asserts, for every row
 * in the media table, that this predicate and the database function
 * give the same answer. If they ever drift, the migration fails rather
 * than the site.
 */

import { sql } from "drizzle-orm";
import { mediaProvenanceColumns } from "@gustale/db";

/** The four provenance columns, present from migration 0070 onward. */
export const BASE_PROVENANCE_COLUMNS = [
  "rights_statement",
  "source_url",
  "holding_institution",
  "rights_credit",
] as const;

/** The two declaration columns, added by migration 0072. */
export const DECLARATION_COLUMNS = [
  "rights_transformations",
  "rights_share_alike",
] as const;

export type ProvenanceColumns = string[];

/**
 * The whitespace characters that count as "no value".
 *
 * The SAME class the database function `public.gus_media_field_has_content`
 * uses (migration 0072). It covers the ASCII whitespace and the Unicode
 * spaces, because JavaScript's `String.prototype.trim()` covers both and
 * Postgres' `[[:space:]]` does not include U+00A0 in the C locale.
 */
const WHITESPACE_CLASS =
  "[\\t\\n\\v\\f\\r[:space:]\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]";

let cached: ProvenanceColumns | null = null;

/**
 * The provenance columns this database actually has.
 *
 * Cached: the answer cannot change while the process runs (a migration
 * is applied by a separate process, and the API is restarted after one).
 */
export async function provenanceColumns(): Promise<ProvenanceColumns> {
  if (cached) return cached;
  let names: string[] = [];
  try {
    names = await mediaProvenanceColumns();
  } catch {
    // The probe could not run. That happens in a unit test that mocks
    // `db.execute`, and it could happen if the database is not
    // reachable at all. Either way the answer we can still give is the
    // SIX-field form: every column that any migration can have added.
    // If the database really lacks one of them, the query fails loudly
    // with the column name -- which is a better failure than quietly
    // reading fewer columns than the rule requires.
    names = [...BASE_PROVENANCE_COLUMNS, ...DECLARATION_COLUMNS];
  }
  cached = names;
  return names;
}

/**
 * Forget the cached probe. Only for tests.
 */
export function resetProvenanceColumnCache(): void {
  cached = null;
}

/**
 * The "is this an archival scan" test, as a SQL fragment that is TRUE
 * for a NON-scan.
 *
 * `alias` is the table alias the fragment is used under (for example
 * "m"). It is written into the SQL, so it must be a literal the
 * caller controls -- it is never user input.
 *
 * The whitespace test matches JavaScript's `String.prototype.trim()`:
 * a value of only spaces, tabs or newlines is not a value. Postgres's
 * `btrim(x)` removes only spaces, so a tab-only value would count as
 * a value here and not in the TypeScript classifier -- and not in the
 * database function either, which strips the full set. The two must
 * agree, so `btrim` is not used here.
 *
 * The character class below is the SAME one the database function uses
 * (migration 0072, `public.gus_media_field_has_content`). It is
 * written out rather than shared because the database function does
 * not exist on a database that has not run 0072 -- and this predicate
 * has to work on one.
 */
export async function notArchivalScanPredicate(
  alias: string,
): Promise<string> {
  const columns = await provenanceColumns();
  const present = new Set(columns);
  const fields = [...BASE_PROVENANCE_COLUMNS, ...DECLARATION_COLUMNS].filter(
    (c) => present.has(c),
  );
  if (fields.length === 0) {
    // A database with no provenance columns at all has no scans. Nothing
    // is excluded, and nothing can be wrong.
    return "TRUE";
  }
  const tests = fields
    .map(
      (c) =>
        `(${alias}.${c} IS NOT NULL AND regexp_replace(` +
        `${alias}.${c}, '${WHITESPACE_CLASS}', '', 'g') <> '')`,
    )
    .join(" OR ");
  return `NOT (${tests})`;
}

/**
 * The same test, as a Drizzle SQL fragment ready to interpolate into a
 * `sql` template.
 */
export async function notArchivalScanSql(
  alias: string,
): Promise<ReturnType<typeof sql>> {
  return sql.raw(await notArchivalScanPredicate(alias));
}
