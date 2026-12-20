/**
 * The queries: one place where every SQL statement lives, so the
 * schema-parity guard has a single list to check.
 *
 * EVERY SQL STRING IN THIS PACKAGE IS IN THIS FILE.
 * ------------------------------------------------
 * The schema-parity test walks `SQL_STATEMENTS` and asserts that
 * every table, view and column they name exists in a SQLite database
 * produced by the Open Data v1 exporter. A query that drifts from the
 * schema therefore fails a test rather than failing at a reader's
 * request.
 *
 * NO STRING IS INTERPOLATED INTO SQL FROM A CALLER'S INPUT. The only
 * interpolated values are the ones this file builds itself --
 * placeholders, limits and offsets, which are numbers -- and the FTS5
 * match expression, which goes through `ftsQuery` and is bound as a
 * PARAMETER.
 */
import type { DatabaseSync } from "node:sqlite";

/** A row, as SQLite gives it back. */
export type Row = Record<string, unknown>;

/**
 * THE JOURNEY-BEAT VISIBILITY RULE.
 *
 * A journey beat is SHOWN only when all three hold:
 *
 *   1. it has a source (`b.source_id IS NOT NULL`);
 *   2. that source has a locator (`b.locator` is not empty) -- the
 *      locator is what a reader can go and check;
 *   3. the source is not of class S6 or S7.
 *
 * This is the SITE'S rule, and the MCP server has to publish the same
 * beats the site publishes. The live export has 33 hidden beats out of
 * 72: 19 with no locator, and 14 with no source at all.
 *
 * A beat that fails the rule is not "unsourced" -- it is UNPUBLISHED,
 * and publishing it here would put evidence on the wire that the
 * site's own editors decided not to show.
 *
 * The fragment is used by every query that reads a beat or a movement,
 * so there is ONE rule and not five copies of it.
 */
export const BEAT_VISIBILITY_SQL = `
  b.source_id IS NOT NULL
  AND b.locator IS NOT NULL
  AND TRIM(b.locator) <> ''
  AND (s.source_class IS NULL OR s.source_class NOT IN ('S6', 'S7'))
`;

/**
 * THE MOVEMENT VISIBILITY RULE.
 *
 * A movement is shown only when BOTH of its beats are shown. A
 * movement whose destination is hidden is itself hidden: it would
 * otherwise point at a beat the reader cannot see.
 *
 * So the movement query joins the beats twice, once for the origin and
 * once for the destination, and applies the visibility rule to each.
 */
export const MOVEMENT_VISIBILITY_SQL = `
  fb.source_id IS NOT NULL
  AND fb.locator IS NOT NULL
  AND TRIM(fb.locator) <> ''
  AND (fs.source_class IS NULL OR fs.source_class NOT IN ('S6', 'S7'))
  AND tb.source_id IS NOT NULL
  AND tb.locator IS NOT NULL
  AND TRIM(tb.locator) <> ''
  AND (ts.source_class IS NULL OR ts.source_class NOT IN ('S6', 'S7'))
`;

/** Check whether a table exists in the opened SQLite database. */
export function hasTable(db: DatabaseSync, tableName: string): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName) as { name?: string } | undefined;
  return row?.name !== undefined;
}

/** Read every row. */
export function all(
  db: DatabaseSync,
  sql: string,
  params: unknown[] = [],
): Row[] {
  return db.prepare(sql).all(...(params as never[])) as Row[];
}

/** Read one row, or null. */
export function one(
  db: DatabaseSync,
  sql: string,
  params: unknown[] = [],
): Row | null {
  const row = db.prepare(sql).get(...(params as never[]));
  return (row as Row | undefined) ?? null;
}

/** Read a single scalar. */
export function scalar(
  db: DatabaseSync,
  sql: string,
  params: unknown[] = [],
): unknown {
  const row = db.prepare(sql).get(...(params as never[])) as
    | Record<string, unknown>
    | undefined;
  if (!row) return undefined;
  const keys = Object.keys(row);
  return keys.length > 0 ? row[keys[0] as string] : undefined;
}

/** Read a single text scalar, or null. */
export function scalarText(
  db: DatabaseSync,
  sql: string,
  params: unknown[] = [],
): string | null {
  const value = scalar(db, sql, params);
  return value === null || value === undefined ? null : String(value);
}

/**
 * THE FTS5 MATCH EXPRESSION.
 *
 * FTS5's query syntax is not SQL's, and a user's text is not
 * necessarily a valid FTS5 query. The characters that mean something
 * to FTS5 are:
 *
 *   " (phrase)   - (NOT)      * (prefix)      : (column filter)
 *   ( )          OR           AND           NEAR
 *
 * A query of `pho -vietnamese` is not "pho, excluding vietnamese":
 * it is a syntax error, and an unhandled one is a failed tool call
 * with a stack trace in it.
 *
 * So the input is turned into a PHRASE QUERY: every term is quoted,
 * which makes FTS5 treat it as a literal string rather than as
 * syntax, and the terms are joined with AND. A term that is only
 * punctuation is dropped.
 *
 * The quoting doubles any embedded double quote, which is how FTS5
 * escapes one inside a phrase.
 */
export function ftsQuery(raw: string): string {
  // THE TERMS, IN ORDER.
  //
  // A QUOTED PHRASE IS ONE TERM. The user who types "beef noodle"
  // wants those two words together, not two separate terms joined by
  // AND -- and FTS5's phrase syntax is exactly `"beef noodle"`.
  //
  // Everything else is a word, and a word may carry a stray quote --
  // which is STRIPPED, because a quote inside a word is not valid
  // FTS5 syntax in any useful form. The two options are "search for
  // ab" and "return an unterminated phrase error", and only one of
  // them is an answer.
  //
  // So the splitter is:
  //   1. a quoted phrase, taken whole;
  //   2. otherwise, a run of letters, digits and marks -- which keeps
  //      a Vietnamese or Japanese name intact.
  const terms: string[] = [];
  let rest = raw;

  while (rest.length > 0) {
    const phrase = /^"([^"]*)"/.exec(rest);
    if (phrase) {
      const inner = phrase[1]?.trim() ?? "";
      if (inner !== "") terms.push(inner);
      rest = rest.slice(phrase[0].length);
      continue;
    }

    const word = /^[\p{L}\p{N}\p{M}']+/u.exec(rest);
    if (word) {
      const cleaned = word[0].replace(/["']/g, "").trim();
      if (cleaned !== "") terms.push(cleaned);
      rest = rest.slice(word[0].length);
      continue;
    }

    // A stray quote or any other punctuation: skip it.
    rest = rest.slice(1);
  }

  if (terms.length === 0) {
    return "";
  }

  return terms.map((t) => `"${t.replace(/"/g, '""')}"`).join(" AND ");
}

/**
 * Every SQL statement in this package, with the tables, views and
 * columns they name.
 *
 * The schema-parity guard checks these against a real exported
 * database. A statement that names a table that is not there fails
 * the guard.
 */
export interface SqlStatement {
  readonly id: string;
  readonly sql: string;
  readonly tables: readonly string[];
  readonly views: readonly string[];
  readonly columns: readonly string[];
}

/**
 * EVERY SQL STATEMENT, BY NAME.
 *
 * The tools run THESE STRINGS -- not copies of them. That is the
 * whole point: the schema-parity guard walks this record and asserts
 * that every table, view and column each statement names exists in a
 * real exported database. If the tools ran their own copies of the
 * SQL, the guard would be checking strings nobody runs.
 */
export const SQL = {
  search_dishes: {
    id: "search_dishes",
    // THE JOIN IS ON THE SLUG, NOT ON dish_fts.rowid = dishes.id.
    //
    // `dishes.id` is a UUID and `dish_fts.rowid` is an INTEGER, so
    // joining them matches NOTHING -- the search silently returned
    // zero results for every query, including "pho", while the FTS
    // index itself was perfectly good.
    //
    // `dish_fts` carries the slug as its first column precisely so
    // this join is possible. It is also a UNIQUE INDEX on
    // dishes(slug), so the join is one row to one.
    sql: `SELECT d.slug AS slug, d.canonical_name AS canonical_name,
                 d.short_description AS short_description,
                 bm25(dish_fts) AS rank
          FROM dish_fts
          JOIN dishes d ON d.slug = dish_fts.slug
          WHERE dish_fts MATCH ?
          ORDER BY rank
          LIMIT ?`,
    tables: ["dish_fts", "dishes"],
    views: [],
    // `rank` is the BM25 score -- a COMPUTED value, so it is
    // declared by its alias and the schema check skips it: there is
    // no `rank` column in the database, and there should not be.
    columns: ["slug", "canonical_name", "short_description", "rank"],
  },
  get_dish_core: {
    id: "get_dish_core",
    sql: `SELECT d.id AS id, d.slug AS slug, d.canonical_name AS canonical_name,
                 d.short_description AS short_description,
                 d.long_description AS long_description,
                 d.content_type AS content_type,
                 d.origin_geo_id AS origin_geo_id,
                 d.origin_date_earliest AS origin_date_earliest,
                 d.origin_date_latest AS origin_date_latest
          FROM dishes d WHERE d.slug = ?`,
    tables: ["dishes"],
    views: [],
    columns: [
      "id",
      "slug",
      "canonical_name",
      "short_description",
      "long_description",
      "content_type",
      "origin_geo_id",
      "origin_date_earliest",
      "origin_date_latest",
    ],
  },
  get_dish_names: {
    id: "get_dish_names",
    sql: `SELECT n.language AS language, n.script AS script, n.name AS name,
                 n.kind AS kind, n.is_primary AS is_primary, n.source AS source
          FROM dish_names n JOIN dishes d ON d.id = n.dish_id
          WHERE d.slug = ?
          ORDER BY n.is_primary DESC, n.language`,
    tables: ["dish_names", "dishes"],
    views: [],
    columns: ["language", "script", "name", "kind", "is_primary", "source"],
  },
  get_dish_cuisines: {
    id: "get_dish_cuisines",
    sql: `SELECT v.cuisine_slug AS slug, v.cuisine_name AS name, v.is_primary AS is_primary
          FROM v_dish_cuisine v WHERE v.dish_slug = ?
          ORDER BY v.is_primary DESC, v.cuisine_name`,
    tables: [],
    views: ["v_dish_cuisine"],
    columns: ["cuisine_slug", "cuisine_name", "is_primary"],
  },
  get_dish_families: {
    id: "get_dish_families",
    sql: `SELECT v.family_slug AS slug, v.family_name AS name, v.is_primary AS is_primary
          FROM v_dish_family v WHERE v.dish_slug = ?
          ORDER BY v.is_primary DESC, v.family_name`,
    tables: [],
    views: ["v_dish_family"],
    columns: ["family_slug", "family_name", "is_primary"],
  },
  get_dish_categories: {
    id: "get_dish_categories",
    sql: `SELECT c.slug AS slug, c.name AS name, c.kind AS kind,
                 dc.is_primary AS is_primary
          FROM dish_categories dc
          JOIN dishes d ON d.id = dc.dish_id
          JOIN categories c ON c.id = dc.category_id
          WHERE d.slug = ?
          ORDER BY dc.is_primary DESC, c.name`,
    tables: ["dish_categories", "dishes", "categories"],
    views: [],
    columns: ["slug", "name", "kind", "is_primary"],
  },
  get_dish_ingredient_categories: {
    id: "get_dish_ingredient_categories",
    sql: `SELECT ic.slug AS slug, ic.name AS name
          FROM dish_ingredient_categories dic
          JOIN dishes d ON d.id = dic.dish_id
          JOIN ingredient_categories ic ON ic.id = dic.ingredient_category_id
          WHERE d.slug = ?
          ORDER BY ic.name`,
    tables: ["dish_ingredient_categories", "dishes", "ingredient_categories"],
    views: [],
    columns: ["slug", "name"],
  },
  get_dish_place_associations: {
    id: "get_dish_place_associations",
    sql: `SELECT pa.relationship_type AS relationship_type,
                 pa.entity_kind AS entity_kind, pa.entity_id AS entity_id,
                 pa.explanation AS explanation, pa.qualifiers AS qualifiers,
                 pa.evidence_status AS evidence_status,
                 pa.dispute_state AS dispute_state, pa.review_state AS review_state,
                 pa.publication_state AS publication_state
          FROM dish_place_associations pa
          JOIN dishes d ON d.id = pa.dish_id
          WHERE d.slug = ?
          ORDER BY pa.relationship_type`,
    tables: ["dish_place_associations", "dishes"],
    views: [],
    columns: [
      "relationship_type",
      "entity_kind",
      "entity_id",
      "explanation",
      "qualifiers",
      "evidence_status",
      "dispute_state",
      "review_state",
      "publication_state",
    ],
  },
  get_dish_ingredients: {
    id: "get_dish_ingredients",
    sql: `SELECT i.canonical_name AS name, i.slug AS ingredient_slug,
                 i.category AS category, i.status AS status,
                 di.quantity AS quantity, di.unit AS unit,
                 di.is_optional AS is_optional,
                 di.preparation_note AS preparation_note
          FROM dish_ingredients di
          JOIN dishes d ON d.id = di.dish_id
          JOIN ingredients i ON i.id = di.ingredient_id
          WHERE d.slug = ?
          ORDER BY di.position, i.canonical_name`,
    tables: ["dish_ingredients", "dishes", "ingredients"],
    views: [],
    columns: [
      "canonical_name",
      "slug",
      "category",
      "status",
      "quantity",
      "unit",
      "is_optional",
      "preparation_note",
    ],
  },
  get_dish_anatomy_parts: {
    id: "get_dish_anatomy_parts",
    sql: `SELECT a.number AS number, a.component_ref AS component_ref,
                 a.x_pct AS x_pct, a.y_pct AS y_pct,
                 a.label AS label, a.what_it_does AS what_it_does,
                 a.review_state AS review_state
          FROM dish_anatomy_parts a
          JOIN dishes d ON d.id = a.dish_id
          WHERE d.slug = ?
          ORDER BY a.number`,
    tables: ["dish_anatomy_parts", "dishes"],
    views: [],
    columns: [
      "number",
      "component_ref",
      "x_pct",
      "y_pct",
      "label",
      "what_it_does",
      "review_state",
    ],
  },
  get_dish_culture_items: {
    id: "get_dish_culture_items",
    sql: `SELECT c.kind AS kind, c.place_label AS place_label,
                 c.period_label AS period_label, c.label AS label,
                 c.scope_note AS scope_note, c.evidence_kind AS evidence_kind,
                 c.confidence AS confidence, c.source_id AS source_id,
                 c.source_locator AS source_locator,
                 c.source_language AS source_language,
                 c.attributed_to AS attributed_to
          FROM dish_culture_items c
          JOIN dishes d ON d.id = c.dish_id
          WHERE d.slug = ?
          ORDER BY c.kind`,
    tables: ["dish_culture_items", "dishes"],
    views: [],
    columns: [
      "kind",
      "place_label",
      "period_label",
      "label",
      "scope_note",
      "evidence_kind",
      "confidence",
      "source_id",
      "source_locator",
      "source_language",
      "attributed_to",
    ],
  },
  get_dish_venues: {
    id: "get_dish_venues",
    sql: `SELECT v.name AS name, v.name_gloss AS name_gloss,
                 v.place_label AS place_label, v.role AS role,
                 v.years_label AS years_label, v.status AS status,
                 v.confidence AS confidence, v.source_id AS source_id,
                 v.source_locator AS source_locator
          FROM dish_venues v
          JOIN dishes d ON d.id = v.dish_id
          WHERE d.slug = ?
          ORDER BY v.name`,
    tables: ["dish_venues", "dishes"],
    views: [],
    columns: [
      "name",
      "name_gloss",
      "place_label",
      "role",
      "years_label",
      "status",
      "confidence",
      "source_id",
      "source_locator",
    ],
  },
  get_dish_journey_beats: {
    id: "get_dish_journey_beats",
    // THE VISIBILITY RULE IS APPLIED HERE.
    //
    // The `sources` join is what makes the rule expressible: the
    // rule needs the source's CLASS, not just its id.
    sql: `SELECT b.id AS id, b.sequence AS sequence, b.place_name AS place_name,
                 b.lat AS lat, b.lng AS lng, b.year_approx AS year_approx,
                 b.label AS label, b.date_label AS date_label,
                 b.date_precision AS date_precision,
                 b.evidence_kind AS evidence_kind, b.confidence AS confidence,
                 b.source_id AS source_id, b.locator AS locator,
                 b.title AS title, b.authors AS authors,
                 b.place_role AS place_role, b.scope_note AS scope_note
          FROM dish_journey_beats b
          JOIN dishes d ON d.id = b.dish_id
          LEFT JOIN sources s ON s.id = b.source_id
          WHERE d.slug = ? AND ${BEAT_VISIBILITY_SQL}
          ORDER BY b.sequence`,
    tables: ["dish_journey_beats", "dishes", "sources"],
    views: [],
    columns: [
      "id",
      "sequence",
      "place_name",
      "lat",
      "lng",
      "year_approx",
      "label",
      "date_label",
      "date_precision",
      "evidence_kind",
      "confidence",
      "source_id",
      "locator",
      "title",
      "authors",
      "place_role",
      "scope_note",
    ],
  },
  get_dish_journey_movements: {
    id: "get_dish_journey_movements",
    // BOTH BEATS MUST BE VISIBLE.
    //
    // A movement whose destination is hidden is itself hidden: it
    // would otherwise point the reader at a beat they cannot see.
    sql: `SELECT m.id AS id, m.from_beat_id AS from_beat_id,
                 m.to_beat_id AS to_beat_id, m.label AS label,
                 m.confidence AS confidence, m.source_id AS source_id
          FROM dish_journey_movements m
          JOIN dishes d ON d.id = m.dish_id
          JOIN dish_journey_beats fb ON fb.id = m.from_beat_id
          LEFT JOIN sources fs ON fs.id = fb.source_id
          JOIN dish_journey_beats tb ON tb.id = m.to_beat_id
          LEFT JOIN sources ts ON ts.id = tb.source_id
          WHERE d.slug = ? AND ${MOVEMENT_VISIBILITY_SQL}
          ORDER BY m.id`,
    tables: [
      "dish_journey_movements",
      "dishes",
      "dish_journey_beats",
      "sources",
    ],
    views: [],
    columns: [
      "id",
      "from_beat_id",
      "to_beat_id",
      "label",
      "confidence",
      "source_id",
    ],
  },
  get_dish_media: {
    id: "get_dish_media",
    sql: `SELECT v.media_path AS media_path, v.license AS license,
                 v.normalized_license AS normalized_license,
                 v.credit AS credit, v.alt_text AS alt_text,
                 v.width AS width, v.height AS height, v.mime_type AS mime_type
          FROM v_dish_media v WHERE v.dish_slug = ?`,
    tables: [],
    views: ["v_dish_media"],
    columns: [
      "media_path",
      "license",
      "normalized_license",
      "credit",
      "alt_text",
      "width",
      "height",
      "mime_type",
    ],
  },
  get_lineage_entries: {
    id: "get_lineage_entries",
    sql: `SELECT v.lineage_slug AS lineage_slug, v.lineage_name AS lineage_name,
                 v.role AS role, v.explanation AS explanation,
                 v.changed_elements AS changed_elements,
                 v.confidence_level AS confidence_level
          FROM v_dish_lineage v WHERE v.dish_slug = ?
          ORDER BY v.lineage_name`,
    tables: [],
    views: ["v_dish_lineage"],
    columns: [
      "lineage_slug",
      "lineage_name",
      "role",
      "explanation",
      "changed_elements",
      "confidence_level",
    ],
  },
  get_lineage_relations_both: {
    id: "get_lineage_relations_both",
    // EVERY relation of one dish, in BOTH directions.
    //
    // A relation has a from-dish and a to-dish, and either end may be
    // the dish being asked about. So the query matches the dish on
    // either side and reports which side it was on.
    //
    // The old code reused the COMPARISON's query -- which asks for a
    // PAIR of dishes -- and passed the dish's own id twice. A dish is
    // not its own other side, so the query matched nothing and the
    // lineage reported no relations at all.
    sql: `SELECT r.from_dish_id AS from_dish_id, r.to_dish_id AS to_dish_id,
                 r.relation_type AS relation_type,
                 r.is_symmetric AS is_symmetric, r.strength AS strength,
                 r.status AS status
          FROM dish_relations r
          WHERE r.from_dish_id = ? OR r.to_dish_id = ?`,
    tables: ["dish_relations"],
    views: [],
    columns: [
      "from_dish_id",
      "to_dish_id",
      "relation_type",
      "is_symmetric",
      "strength",
      "status",
    ],
  },
  compare_relations: {
    id: "compare_relations",
    sql: `SELECT r.from_dish_id AS from_dish_id, r.to_dish_id AS to_dish_id,
                 r.relation_type AS relation_type, r.is_symmetric AS is_symmetric,
                 r.strength AS strength, r.status AS status
          FROM dish_relations r
          WHERE (r.from_dish_id = ? AND r.to_dish_id = ?)
             OR (r.from_dish_id = ? AND r.to_dish_id = ?)`,
    tables: ["dish_relations"],
    views: [],
    columns: [
      "from_dish_id",
      "to_dish_id",
      "relation_type",
      "is_symmetric",
      "strength",
      "status",
    ],
  },
  compare_ingredients: {
    id: "compare_ingredients",
    // The dish's INGREDIENTS -- the ingredient rows, not the
    // categories.
    //
    // The categories are a summary ("meat", "noodle"), and the
    // ingredients are the thing itself ("beef", "rice noodles"). A
    // comparison that reported only the categories would tell a
    // reader that two dishes share "meat" and never say they share
    // beef.
    sql: `SELECT i.slug AS slug, i.canonical_name AS name, i.category AS category
          FROM dish_ingredients di
          JOIN dishes d ON d.id = di.dish_id
          JOIN ingredients i ON i.id = di.ingredient_id
          WHERE d.slug = ?
          ORDER BY di.position, i.canonical_name`,
    tables: ["dish_ingredients", "dishes", "ingredients"],
    views: [],
    columns: ["slug", "canonical_name", "category"],
  },
  get_sources_view: {
    id: "get_sources_view",
    sql: `SELECT v.statement_id AS statement_id, v.review_status AS review_status,
                 v.claim_evidence_status AS claim_evidence_status,
                 v.claim_text AS claim_text, v.source_id AS source_id,
                 v.source_title AS source_title, v.source_authors AS source_authors,
                 v.source_year AS source_year, v.source_publisher AS source_publisher,
                 v.source_url AS source_url, v.source_doi AS source_doi,
                 v.source_type AS source_type, v.stance AS stance,
                 v.locator AS locator, v.excerpt AS excerpt
          FROM v_dish_sources v WHERE v.dish_slug = ?`,
    tables: [],
    views: ["v_dish_sources"],
    columns: [
      "statement_id",
      "review_status",
      "claim_evidence_status",
      "claim_text",
      "source_id",
      "source_title",
      "source_authors",
      "source_year",
      "source_publisher",
      "source_url",
      "source_doi",
      "source_type",
      "stance",
      "locator",
      "excerpt",
    ],
  },
  get_sources_citations: {
    id: "get_sources_citations",
    sql: `SELECT c.claim_text AS claim_text, c.location AS location,
                 s.title AS source_title, s.authors AS source_authors,
                 s.year AS source_year, s.publisher AS source_publisher,
                 s.url AS source_url, s.doi AS source_doi,
                 s.source_type AS source_type, s.reliability AS reliability,
                 s.source_class AS source_class
          FROM citations c
          JOIN dishes d ON d.id = c.dish_id
          LEFT JOIN sources s ON s.id = c.source_id
          WHERE d.slug = ?`,
    tables: ["citations", "dishes", "sources"],
    views: [],
    columns: [
      "claim_text",
      "location",
      "title",
      "authors",
      "year",
      "publisher",
      "url",
      "doi",
      "source_type",
      "reliability",
      "source_class",
    ],
  },
  get_dish_practice_notes: {
    id: "get_dish_practice_notes",
    // The practice notes: how the dish is actually made at the table.
    //
    // The live table is EMPTY (0 rows), so this query returns nothing
    // for every published dish today. It is still queried, so that a
    // client can tell "there are no practice notes" from "practice
    // notes were not looked at" -- and so the day the table fills,
    // the answer is already there.
    sql: `SELECT pn.id AS id, pn.kind AS kind, pn.sequence AS sequence,
                 pn.dimension AS dimension, pn.label AS label,
                 pn.label_local AS label_local,
                 pn.what_changes AS what_changes,
                 pn.how_achieved AS how_achieved,
                 pn.what_is_perceived AS what_is_perceived,
                 pn.sensory_text AS sensory_text,
                 pn.instruction_text AS instruction_text,
                 pn.question_text AS question_text,
                 pn.answer_text AS answer_text,
                 pn.country AS country, pn.region AS region,
                 pn.context_kind AS context_kind,
                 pn.difference AS difference,
                 pn.study_kind AS study_kind, pn.study_payload AS study_payload,
                 pn.media_id AS media_id, pn.scope_caption AS scope_caption,
                 pn.alt_text AS alt_text,
                 pn.source_id AS source_id, pn.locator AS locator,
                 pn.scope_note AS scope_note
          FROM dish_practice_notes pn
          JOIN dishes d ON d.id = pn.dish_id
          WHERE d.slug = ?
          ORDER BY pn.sequence, pn.id`,
    tables: ["dish_practice_notes", "dishes"],
    views: [],
    columns: [
      "id",
      "kind",
      "sequence",
      "dimension",
      "label",
      "label_local",
      "what_changes",
      "how_achieved",
      "what_is_perceived",
      "sensory_text",
      "instruction_text",
      "question_text",
      "answer_text",
      "country",
      "region",
      "context_kind",
      "difference",
      "study_kind",
      "study_payload",
      "media_id",
      "scope_caption",
      "alt_text",
      "source_id",
      "locator",
      "scope_note",
    ],
  },
  get_dish_sensory_profile: {
    id: "get_dish_sensory_profile",
    sql: `SELECT sp.flavor_tags AS flavor_tags, sp.heat_level AS heat_level,
                 sp.texture_tags AS texture_tags,
                 sp.evidence_status AS evidence_status,
                 sp.disputed AS disputed, sp.source_id AS source_id,
                 sp.locator AS locator, sp.scope_note AS scope_note
          FROM dish_sensory_profiles sp
          JOIN dishes d ON d.id = sp.dish_id
          WHERE d.slug = ?`,
    tables: ["dish_sensory_profiles", "dishes"],
    views: [],
    columns: [
      "flavor_tags",
      "heat_level",
      "texture_tags",
      "evidence_status",
      "disputed",
      "source_id",
      "locator",
      "scope_note",
    ],
  },
  get_dish_serving_profile: {
    id: "get_dish_serving_profile",
    sql: `SELECT sv.serving_temp AS serving_temp,
                 sv.serving_format AS serving_format,
                 sv.meal_timings AS meal_timings,
                 sv.seasonality AS seasonality,
                 sv.prep_time_min AS prep_time_min,
                 sv.prep_time_max AS prep_time_max,
                 sv.cook_time_min AS cook_time_min,
                 sv.cook_time_max AS cook_time_max,
                 sv.evidence_status AS evidence_status,
                 sv.disputed AS disputed, sv.source_id AS source_id,
                 sv.locator AS locator, sv.scope_note AS scope_note
          FROM dish_serving_profiles sv
          JOIN dishes d ON d.id = sv.dish_id
          WHERE d.slug = ?`,
    tables: ["dish_serving_profiles", "dishes"],
    views: [],
    columns: [
      "serving_temp",
      "serving_format",
      "meal_timings",
      "seasonality",
      "prep_time_min",
      "prep_time_max",
      "cook_time_min",
      "cook_time_max",
      "evidence_status",
      "disputed",
      "source_id",
      "locator",
      "scope_note",
    ],
  },
  get_dish_accompaniments: {
    id: "get_dish_accompaniments",
    sql: `SELECT da.id AS id, da.label AS label, da.label_local AS label_local,
                 da.role AS role, da.frequency AS frequency,
                 da.region_note AS region_note, da.explanation AS explanation,
                 da.sequence AS sequence,
                 da.paired_dish_id AS paired_dish_id,
                 da.paired_ingredient_id AS paired_ingredient_id,
                 da.evidence_status AS evidence_status,
                 da.disputed AS disputed, da.source_id AS source_id,
                 da.locator AS locator, da.scope_note AS scope_note
          FROM dish_accompaniments da
          JOIN dishes d ON d.id = da.dish_id
          WHERE d.slug = ?
          ORDER BY da.role, da.sequence, da.label`,
    tables: ["dish_accompaniments", "dishes"],
    views: [],
    columns: [
      "id",
      "label",
      "label_local",
      "role",
      "frequency",
      "region_note",
      "explanation",
      "sequence",
      "paired_dish_id",
      "paired_ingredient_id",
      "evidence_status",
      "disputed",
      "source_id",
      "locator",
      "scope_note",
    ],
  },
  search_dishes_categories: {
    id: "search_dishes_categories",
    // The search's category filter. It is not the same statement as
    // get_dish_categories -- this one has no ORDER BY, because it is
    // a membership test and not a display.
    sql: `SELECT c.slug AS slug, c.name AS name
          FROM dish_categories dc
          JOIN dishes d ON d.id = dc.dish_id
          JOIN categories c ON c.id = dc.category_id
          WHERE d.slug = ?`,
    tables: ["dish_categories", "dishes", "categories"],
    views: [],
    columns: ["slug", "name"],
  },
  search_dishes_cuisine_slugs: {
    id: "search_dishes_cuisine_slugs",
    // The cuisines AND families of ONE dish, for the search's
    // results. The filter matches on either the slug or the name,
    // because a reader asks for "noodle-soup" as readily as for
    // "Noodle Soup".
    sql: `SELECT v.cuisine_slug AS slug, v.cuisine_name AS name
          FROM v_dish_cuisine v WHERE v.dish_slug = ?`,
    views: ["v_dish_cuisine"],
    tables: [],
    columns: ["cuisine_slug", "cuisine_name"],
  },
  search_dishes_family_slugs: {
    id: "search_dishes_family_slugs",
    sql: `SELECT v.family_slug AS slug, v.family_name AS name
          FROM v_dish_family v WHERE v.dish_slug = ?`,
    views: ["v_dish_family"],
    tables: [],
    columns: ["family_slug", "family_name"],
  },
  compare_citation_counts: {
    id: "compare_citation_counts",
    // How many citations each side has.
    //
    // A comparison that reported only the shared and the separate
    // ingredients would say nothing about how WELL EVIDENCED each
    // side is. The count is the honest answer: it is a count, not a
    // quality score.
    sql: `SELECT COUNT(*) AS citation_count
          FROM claim_citations cc
          JOIN statements st ON st.id = cc.statement_id
          JOIN dishes d ON d.id = st.dish_id
          WHERE d.slug = ?`,
    tables: ["claim_citations", "statements", "dishes"],
    views: [],
    // The statement reads a COUNT, and the alias is `citation_count`.
    // A count has no source column, so the declaration names the
    // alias -- which is what the guard's own rule says to do for a
    // computed value.
    columns: ["citation_count"],
  },
  get_lineage_journey_beats: {
    id: "get_lineage_journey_beats",
    // The lineage tool's beats: fewer columns than get_dish's, and
    // the SAME visibility rule.
    sql: `SELECT b.id AS id, b.sequence AS sequence, b.place_name AS place_name,
                 b.lat AS lat, b.lng AS lng, b.year_approx AS year_approx,
                 b.label AS label, b.date_label AS date_label,
                 b.date_precision AS date_precision,
                 b.evidence_kind AS evidence_kind,
                 b.confidence AS confidence, b.source_id AS source_id,
                 b.locator AS locator
          FROM dish_journey_beats b
          JOIN dishes d ON d.id = b.dish_id
          LEFT JOIN sources s ON s.id = b.source_id
          WHERE d.slug = ? AND ${BEAT_VISIBILITY_SQL}
          ORDER BY b.sequence`,
    tables: ["dish_journey_beats", "dishes", "sources"],
    views: [],
    columns: [
      "id",
      "sequence",
      "place_name",
      "lat",
      "lng",
      "year_approx",
      "label",
      "date_label",
      "date_precision",
      "evidence_kind",
      "confidence",
      "source_id",
      "locator",
    ],
  },
  get_dish_media_ai_statements: {
    id: "get_dish_media_ai_statements",
    // The rights statement of each image, with its AI flag.
    sql: `SELECT m.media_path AS media_path,
                 m.is_ai_illustration AS is_ai_illustration,
                 m.rights_statement AS rights_statement
          FROM media_attachments ma
          JOIN dishes d ON d.id = ma.dish_id
          JOIN media m ON m.id = ma.media_id
          WHERE d.slug = ?`,
    tables: ["media_attachments", "dishes", "media"],
    views: [],
    columns: ["media_path", "is_ai_illustration", "rights_statement"],
  },
  compare_ingredient_categories_for_dish: {
    id: "compare_ingredient_categories_for_dish",
    sql: `SELECT ic.slug AS slug, ic.name AS name
          FROM dish_ingredient_categories dic
          JOIN dishes d ON d.id = dic.dish_id
          JOIN ingredient_categories ic ON ic.id = dic.ingredient_category_id
          WHERE d.slug = ?
          ORDER BY ic.name`,
    tables: ["dish_ingredient_categories", "dishes", "ingredient_categories"],
    views: [],
    columns: ["slug", "name"],
  },
  compare_categories_for_dish: {
    id: "compare_categories_for_dish",
    sql: `SELECT c.slug AS slug, c.name AS name
          FROM dish_categories dc
          JOIN dishes d ON d.id = dc.dish_id
          JOIN categories c ON c.id = dc.category_id
          WHERE d.slug = ?
          ORDER BY c.name`,
    tables: ["dish_categories", "dishes", "categories"],
    views: [],
    columns: ["slug", "name"],
  },
  compare_span_beat_years: {
    id: "compare_span_beat_years",
    sql: `SELECT b.year_approx AS year_approx, b.date_label AS date_label
          FROM dish_journey_beats b
          JOIN dishes d ON d.id = b.dish_id
          LEFT JOIN sources s ON s.id = b.source_id
          WHERE d.slug = ? AND ${BEAT_VISIBILITY_SQL}`,
    tables: ["dish_journey_beats", "dishes", "sources"],
    views: [],
    columns: ["year_approx", "date_label"],
  },
  get_sourcing_difficulty_ingredient_rows: {
    id: "get_sourcing_difficulty_ingredient_rows",
    sql: `SELECT i.canonical_name AS name, i.slug AS ingredient_slug,
                 i.category AS category, i.status AS status,
                 i.ubiquitous AS ubiquitous, i.origin_geo_id AS origin_geo_id,
                 di.quantity AS quantity, di.unit AS unit,
                 di.is_optional AS is_optional
          FROM dish_ingredients di
          JOIN dishes d ON d.id = di.dish_id
          JOIN ingredients i ON i.id = di.ingredient_id
          WHERE d.slug = ?
          ORDER BY di.position`,
    tables: ["dish_ingredients", "dishes", "ingredients"],
    views: [],
    columns: [
      "canonical_name",
      "slug",
      "category",
      "status",
      "ubiquitous",
      "origin_geo_id",
      "quantity",
      "unit",
      "is_optional",
    ],
  },
  table_exists: {
    id: "table_exists",
    // Whether a table is in the export at all.
    //
    // The sourcing tool uses it to check for the availability table,
    // which Open Data v1 does NOT publish. Asking the export
    // directly is better than assuming: if a later export adds it,
    // the tool starts using it without a code change.
    sql: `SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`,
    tables: [],
    views: [],
    columns: ["name"],
  },
  get_sources_beat_sources: {
    id: "get_sources_beat_sources",
    sql: `SELECT b.sequence AS sequence, b.place_name AS place_name,
                 b.date_label AS date_label, b.date_precision AS date_precision,
                 b.year_approx AS year_approx, b.evidence_kind AS evidence_kind,
                 b.locator AS locator, b.source_id AS source_id,
                 s.title AS source_title, s.authors AS source_authors,
                 s.year AS source_year, s.publisher AS source_publisher,
                 s.url AS source_url, s.doi AS source_doi,
                 s.source_type AS source_type, s.reliability AS reliability,
                 s.source_class AS source_class
          FROM dish_journey_beats b
          JOIN dishes d ON d.id = b.dish_id
          LEFT JOIN sources s ON s.id = b.source_id
          WHERE d.slug = ? AND ${BEAT_VISIBILITY_SQL}
          ORDER BY b.sequence`,
    tables: ["dish_journey_beats", "dishes", "sources"],
    views: [],
    columns: [
      "sequence",
      "place_name",
      "date_label",
      "date_precision",
      "year_approx",
      "evidence_kind",
      "locator",
      "source_id",
      "title",
      "authors",
      "year",
      "publisher",
      "url",
      "doi",
      "source_type",
      "reliability",
      "source_class",
    ],
  },
};

/** Every statement, as a list. The schema-parity guard walks this. */
export const SQL_STATEMENTS: readonly SqlStatement[] = Object.values(SQL);
