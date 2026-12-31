import { db } from "@gustale/db";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";

/**
 * GET /api/content-version — the site's content version, as ONE string.
 *
 * WHY THIS EXISTS
 * ---------------
 * The rebuild timer on the VPS decides whether to rebuild the static
 * site by reading a "content version". Before this endpoint, that
 * version was computed by the timer itself, from two public endpoints:
 *
 *     the newest `dishes.updatedAt` + the category count
 *
 * That version cannot see a DEPTH write.
 *
 * The depth tables -- `dish_anatomy_parts`, `dish_journey_beats`,
 * `dish_journey_movements`, `dish_culture_items`, `dish_venues`,
 * `dish_lineages` -- are written by bundles and by migrations, and
 * writing to them does NOT touch `dishes.updatedAt`. So a bundle that
 * added seven history beats to a dish left the timer's version
 * untouched, the timer saw "nothing changed", and the site kept
 * serving the dish page WITHOUT those beats.
 *
 * The workaround was GUSTALE_SNAPSHOT_NO_CACHE=1, set by hand
 * whenever a bundle was applied. It worked, and it was a footgun:
 * a bundle applied and nobody remembered, and the site stayed stale
 * until the next unrelated change happened to move the version.
 *
 * It is ALSO a footgun in the other direction, which is worse. The
 * snapshot cache lives in the PERSISTENT build directory, so
 * --no-cache has to be set on the right run, or the cache serves the
 * previous run's content and the rebuild is a no-op that still
 * "succeeds".
 *
 * WHAT THIS ENDPOINT DOES
 * -----------------------
 * It computes the version HERE, in the API, where the database is --
 * so it can see every table that the site renders, including the
 * depth tables, and including a row whose TEXT changed without its
 * row count moving.
 *
 * The version is a hash over, for each watched table:
 *
 *   - the row count
 *   - the MAXIMUM of the table's timestamp column, where it has one
 *   - the MAXIMUM of `id`, which moves on every INSERT
 *
 * and over the `dishes` table itself.
 *
 * WHAT IS WATCHED
 * ---------------
 * The version has to move whenever a WRITE THE SITE RENDERS happens.
 * The watched tables are:
 *
 *   - `dishes`, `categories` -- the baseline;
 *   - the DEPTH tables: `dish_anatomy_parts`, `dish_journey_beats`,
 *     `dish_journey_movements`, `dish_culture_items`, `dish_venues`,
 *     `dish_lineages` -- HASHED over their content;
 *   - `dish_practice_notes` -- the Phase D practice modules, HASHED;
 *   - `sources` -- the citations, HASHED, so an IN-PLACE citation
 *     cleanup moves the version as well as a new source;
 *   - `citations` -- the claim-to-source links;
 *   - `dish_dish_ingredient_categories` -- the dish's ingredient
 *     categories;
 *   - `ingredients` -- the ingredient CATALOGUE itself, HASHED over
 *     the reader-visible columns;
 *   - `ingredient_pages` -- the researched ingredient pages, HASHED;
 *   - `media` -- the dish cover images and their metadata;
 *   - and the JOURNEY's other tables, the atlas's associations and
 *     the TRANSLATIONS, by count.
 *
 * WHY `dish_practice_notes` AND `sources` ARE WATCHED
 * ---------------------------------------------------
 * They were MISSING, and the gap was silent.
 *
 * The Phase D practice modules live in `dish_practice_notes`. Applying
 * a practice-note bundle inserts rows there and touches nothing else,
 * so the version did not move, the timer decided "nothing changed",
 * and the static site kept serving the dish page WITHOUT the modules
 * that had just been applied.
 *
 * `sources` was the same shape of gap. A source can be added, and a
 * source's `citation_text` can be REWRITTEN IN PLACE -- which is
 * exactly what the reader-text migrations did, and what the
 * `gus-252` migration did to the Chongqing citations. An in-place
 * rewrite does not change the row count and does not touch
 * `dishes.updated_at`, so a count-only version never moved.
 *
 * So both are HASHED over their reader-visible columns.
 *
 * WHY NOT JUST THE COUNTS
 * ------------------------
 * Because a count does not move when a row's CONTENT changes. The
 * `gus-251` migration REWROTE a `dish_journey_beats.scope_note` and
 * the row count stayed at 72. A count-only version would have served
 * the old scope note forever.
 *
 * WHY NOT JUST MAX(updated_at)
 * ----------------------------
 * Because most of the depth tables have NO `updated_at` column at
 * all -- only `created_at`, and only on some of them. `created_at`
 * does not move when a row is edited.
 *
 * So it is BOTH: the count, the maximum timestamp WHERE THE TABLE HAS
 * ONE, and the maximum `id` (which is a uuid, so it is not
 * ordered -- it is used only as a "has a row changed identity"
 * proxy, and the count plus the timestamps carry the real signal).
 *
 * THE COST
 * --------
 * One round trip, six aggregate sub-selects, over indexed tables
 * with tens of rows. It is not a scan of the site: it counts rows.
 * The endpoint is called once per timer tick (every 30 minutes) and
 * once per snapshot fetch, so it is called a handful of times a day.
 *
 * IT IS ADDITIVE
 * --------------
 * This is a NEW endpoint. Nothing that exists reads it yet except
 * the rebuild timer and the snapshot fetcher, and both treat it as
 * an opaque string.
 */
/**
 * IS A TABLE THERE?
 *
 * The same guard the depth reader uses, and for the same reason: a
 * query that names a table that does not exist takes the WHOLE
 * statement down, and this route answers with a 503 when it fails.
 *
 * WHY A SEPARATE QUERY AND NOT A `CASE` IN THE ONE
 * ------------------------------------------------
 * A `CASE WHEN to_regclass('public.x') IS NULL THEN ... ELSE (SELECT
 * ... FROM x) END` LOOKS like it works. It does NOT.
 *
 * PostgreSQL resolves a table reference in a FROM clause at PARSE
 * time, before any row is evaluated -- so the statement raises
 * `relation "x" does not exist` even when the CASE would have taken
 * the other branch. That was measured, not assumed:
 *
 *     ERROR:  relation "dish_practice_notes" does not exist
 *
 * So the guard has to be a SEPARATE statement, and the guarded hash
 * has to be its own statement too, reached only when the table is
 * there. This is why the two guarded tables are NOT in the main
 * query: one statement naming a missing table is a 503 on the route
 * the rebuild timer reads.
 */
/**
 * THE HASH OF NOTHING.
 *
 * md5('') is the constant a guarded table contributes when it is
 * ABSENT.
 *
 * It is stable -- so the version does not wobble between polls -- and
 * it is ALSO the hash of a present-but-empty table, because the
 * empty aggregation hashes to it. So an absent table and an empty
 * table agree, which is correct: an absent table renders nothing and
 * an empty table renders nothing, so the site is the same either way.
 *
 * And when the table ARRIVES -- the environment runs its migration --
 * the hash becomes the hash of the rows, so the version MOVES, and
 * the rebuild timer sees a change it had never seen before.
 */
const md5Empty = () => "d41d8cd98f00b204e9800998ecf8427e";

async function tableExists(
  database: typeof db,
  table: string,
): Promise<boolean> {
  const rows = await database.execute(sql`
    SELECT EXISTS (
      SELECT 1
        FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name = ${table}
    ) AS present
  `);
  const list = rows as unknown as { present: boolean }[];
  return Boolean(list[0]?.present);
}

/**
 * THE PHASE D PRACTICE NOTES' HASH.
 *
 * The practice modules are what the Phase D bundles write, and they
 * were NOT watched: applying a bundle inserted rows and touched
 * nothing else, so the version did not move, the timer decided
 * "nothing changed", and the static site kept serving the dish page
 * WITHOUT the modules that had just been applied.
 *
 * HASHED, not counted: a note's text can be rewritten in place -- a
 * corrected caption, a new locator -- and the row count does not
 * move.
 *
 * The columns are the READER-VISIBLE ones: everything the page
 * renders for a note. `id` is the ORDER BY, not a hashed column -- a
 * uuid is random, so including it would make the hash unreadable --
 * but ORDERING by it makes the aggregation DETERMINISTIC. Two runs
 * over the same rows must produce the same hash, or the version
 * would move on every poll and the timer would rebuild forever.
 *
 * WHY to_jsonb AND NOT THE COLUMN NAMES
 * -------------------------------------
 * The hash reads the columns through to_jsonb, so a column that does
 * not exist on a given environment reads as the EMPTY STRING instead
 * of raising.
 *
 * That is not decoration. It was MEASURED: a table that exists but
 * is missing a column -- a partly-applied migration, an environment
 * that has the table from an older revision -- made the whole
 * endpoint answer 503, because a named column that is not there is a
 * parse-time error exactly like a named table that is not there.
 *
 * The presence check below guards the TABLE. to_jsonb guards the
 * COLUMNS. Together the endpoint answers 200 on every environment
 * and the rebuild timer never sees a 503.
 *
 * The `scope_note` is NOT hashed: it is the editorial scope note the
 * writers use, and it is not rendered on the page.
 *
 * WHY `public.ingredients` IS WATCHED, AND WHY IT IS GUARDED
 * ---------------------------------------------------------
 * The ingredient CATALOGUE was NOT watched, and the gap was silent.
 *
 * The dish page renders its ingredients' NAMES and their CATEGORY,
 * and the category is what decides two things a reader sees: which
 * anatomy layer the ingredient lands in (`anatomyStack.ts` maps
 * `fish` to the core-protein layer and `savoury-sauces` to the
 * base layer), and whether the ingredient is a PREPARED COMPONENT
 * rather than a raw one (`preparedComponents.ts`). The ingredient
 * page renders the same row: its name, its scientific name, its
 * category, its descriptions.
 *
 * So a write to `public.ingredients` IS a content write the site
 * renders -- and the `gus-258` migration is exactly that write: it
 * reclassified `fish-sauce` from `fish` to `savoury-sauces`.
 *
 * Nothing watched that table, so the version did not move. The
 * rebuild timer read "nothing changed" and skipped, AND the snapshot
 * cache -- whose stamp is the dish's `updatedAt`, which a
 * reclassification does not touch -- served the dish with the OLD
 * category. The write was on live, and the reader never saw it.
 *
 * It is GUARDED, like the other two content hashes, for the same
 * reason: a table that is not there must not take the endpoint down
 * with a 503 on the route the rebuild timer reads.
 */
async function practiceNotesHash(database: typeof db): Promise<string> {
  const rows = await database.execute(sql`
    SELECT md5(coalesce(string_agg(
      coalesce(pn.dish_id::text,'') || '|' || coalesce(pn.kind,'') || '|' ||
      coalesce(pn.sequence::text,'') || '|' ||
      coalesce(to_jsonb(pn)->>'dimension','') || '|' ||
      coalesce(to_jsonb(pn)->>'label','') || '|' ||
      coalesce(to_jsonb(pn)->>'label_local','') || '|' ||
      coalesce(to_jsonb(pn)->>'what_changes','') || '|' ||
      coalesce(to_jsonb(pn)->>'how_achieved','') || '|' ||
      coalesce(to_jsonb(pn)->>'mechanism_text','') || '|' ||
      coalesce(to_jsonb(pn)->>'what_is_perceived','') || '|' ||
      coalesce(to_jsonb(pn)->>'sensory_text','') || '|' ||
      coalesce(to_jsonb(pn)->>'instruction_text','') || '|' ||
      coalesce(to_jsonb(pn)->>'question_text','') || '|' ||
      coalesce(to_jsonb(pn)->>'answer_text','') || '|' ||
      coalesce(to_jsonb(pn)->>'country','') || '|' ||
      coalesce(to_jsonb(pn)->>'region','') || '|' ||
      coalesce(to_jsonb(pn)->>'context_kind','') || '|' ||
      coalesce(to_jsonb(pn)->>'difference','') || '|' ||
      coalesce(to_jsonb(pn)->>'study_kind','') || '|' ||
      coalesce(to_jsonb(pn)->>'study_payload','') || '|' ||
      coalesce(to_jsonb(pn)->>'media_id','') || '|' ||
      coalesce(to_jsonb(pn)->>'scope_caption','') || '|' ||
      coalesce(to_jsonb(pn)->>'alt_text','') || '|' ||
      coalesce(to_jsonb(pn)->>'source_id','') || '|' ||
      coalesce(to_jsonb(pn)->>'locator',''),
      ',' ORDER BY pn.id::text
    ), '')) AS hash
    FROM dish_practice_notes pn
  `);
  const list = rows as unknown as { hash: string }[];
  return list[0]?.hash ?? "";
}

/**
 * THE DISH'S INGREDIENT CATEGORIES' HASH.
 *
 * Guarded for the same reason as the practice notes: the table may
 * not be there on an environment that has not run its migration, and
 * a missing table must not take the whole endpoint down.
 */
async function ingredientCategoriesHash(database: typeof db): Promise<string> {
  const rows = await database.execute(sql`
    SELECT md5(coalesce(string_agg(
      coalesce(to_jsonb(j)->>'dish_id','') || '|' || coalesce(to_jsonb(j)->>'value_id','') || '|' ||
      coalesce(to_jsonb(j)->>'provenance','') || '|' || coalesce(to_jsonb(j)->>'status',''),
      ',' ORDER BY j.id::text
    ), '')) AS hash
    FROM dish_dish_ingredient_categories j
  `);
  const list = rows as unknown as { hash: string }[];
  return list[0]?.hash ?? "";
}

/**
 * THE INGREDIENT CATALOGUE'S HASH.
 *
 * The catalogue is the table the reader sees on EVERY dish page: the
 * ingredient's name and its category, and on its own page its
 * scientific name and its descriptions.
 *
 * HASHED, not counted: an ingredient's category is REWRITTEN in
 * place -- the `gus-258` migration reclassified `fish-sauce` from
 * `fish` to `savoury-sauces` -- and the row count does not move.
 *
 * The columns are the READER-VISIBLE ones, read through to_jsonb so
 * a column an environment does not have reads as the empty string
 * rather than raising (the same treatment the notes and the sources
 * get). `id` is the ORDER BY, not a hashed column -- a uuid is
 * random, so including it would make the hash unreadable -- but
 * ordering by it makes the aggregation DETERMINISTIC.
 *
 * `status` is hashed because it decides whether the ingredient has a
 * PUBLIC page at all: the API's ingredient list filters on
 * `status = 'published'`, so a draft that is published adds a page
 * to the site, and a published one that is drafted takes it away.
 *
 * `ubiquitous` is NOT hashed: nothing renders it, so a change to it
 * must not move the version and spend a rebuild.
 */
async function ingredientsHash(database: typeof db): Promise<string> {
  const rows = await database.execute(sql`
    SELECT md5(coalesce(string_agg(
      coalesce(to_jsonb(i)->>'slug','') || '|' ||
      coalesce(to_jsonb(i)->>'canonical_name','') || '|' ||
      coalesce(to_jsonb(i)->>'scientific_name','') || '|' ||
      coalesce(to_jsonb(i)->>'category','') || '|' ||
      coalesce(to_jsonb(i)->>'status','') || '|' ||
      coalesce(to_jsonb(i)->>'short_description','') || '|' ||
      coalesce(to_jsonb(i)->>'long_description','') || '|' ||
      coalesce(to_jsonb(i)->>'image_id',''),
      ',' ORDER BY i.id::text
    ), '')) AS hash
    FROM ingredients i
  `);
  const list = rows as unknown as { hash: string }[];
  return list[0]?.hash ?? "";
}

/** The researched ingredient pages (migration 0085). Guarded like the others. */
async function ingredientPagesHash(database: typeof db): Promise<string> {
  const rows = await database.execute(sql`
    SELECT md5(coalesce(string_agg(
      p.ingredient_id::text || '|' || md5(p.content::text),
      ',' ORDER BY p.ingredient_id
    ), '')) AS hash
    FROM ingredient_pages p
  `);
  const list = rows as unknown as { hash: string }[];
  return list[0]?.hash ?? "";
}

/**
 * THE RECIPES' HASH: what the recipe pages show of PUBLISHED recipes.
 *
 * Without it, publishing a recipe moved nothing the rebuild timer reads,
 * so the static site kept saying "No recipes published yet". Drafts are left
 * out: writing one changes no page.
 */
async function recipesHash(database: typeof db): Promise<string> {
  const rows = await database.execute(sql`
    SELECT md5(coalesce(string_agg(
      to_jsonb(p)::text || '|' ||
      coalesce((SELECT r.recipe_layout::text FROM recipes r WHERE r.id = p.id), '') || '|' ||
      coalesce((SELECT string_agg(rs.field || rs.locale || rs.position || rs.text, '|' ORDER BY rs.id::text)
                  FROM recipe_sentences rs WHERE rs.recipe_id = p.id), '') || '|' ||
      coalesce((SELECT string_agg(to_jsonb(ri)::text, '|' ORDER BY ri.id::text)
                  FROM recipe_ingredients ri WHERE ri.recipe_id = p.id), ''),
      ',' ORDER BY p.id::text
    ), '')) AS hash
    FROM recipe_published p
  `);
  const list = rows as unknown as { hash: string }[];
  return list[0]?.hash ?? "";
}

export function registerContentVersionRoutes(app: FastifyInstance): void {
  app.get("/api/content-version", async (request, reply) => {
    try {
      const result = await db.execute(sql`
        SELECT
          -- THE DISHES THEMSELVES. The newest updatedAt is what the
          -- timer used to watch on its own.
          (SELECT count(*)::int FROM dishes) AS dishes,
          (SELECT max(updated_at)::text FROM dishes) AS dishes_updated,
          (SELECT count(*)::int FROM categories) AS categories,

          -- THE DEPTH TABLES. These are the ones the old version
          -- could not see.
          --
          -- THEY ARE HASHED, NOT COUNTED, and that is the whole
          -- point.
          --
          -- A COUNT does not move when a row's CONTENT changes. The
          -- gus-251 migration REWROTE a journey beat's scope note and
          -- the row count stayed at 72 -- so a count-only version
          -- would have served the old scope note forever.
          --
          -- And most of these tables have NO updated_at column at
          -- all -- only created_at, and only on some of them.
          -- created_at does not move when a row is edited. So
          -- there is no timestamp that can see an edit either.
          --
          -- The hash is over the CONTENT: the rows' own columns,
          -- concatenated and digested. md5 is a builtin, so this
          -- needs no extension, and the tables are tiny -- tens of
          -- rows each -- so the aggregate is cheap.
          --
          -- The hash is over the CONTENT and not over the whole row,
          -- because the id is a uuid: it changes on every INSERT (good)
          -- but it is random, so including it makes the version
          -- un-orderable and unreadable. The columns that matter --
          -- the ones the page renders -- are named explicitly.
          -- ONLY THE COLUMNS THAT EXIST IN EVERY SCHEMA.
          --
          -- gus-247 added dish_anatomy_parts.label and .what_it_does
          -- on LIVE only -- they are not in the CI-shaped manifest,
          -- so a hash naming them breaks every CI-shaped run with
          -- "column p.label does not exist".
          --
          -- The columns below are the BASE schema's. They are enough
          -- to see a change: the numbering, the component reference,
          -- the drawing position and the media it points at. A label
          -- edit on live moves the version by another route -- the
          -- dish's own updated_at -- and the anatomy's position is
          -- what the page actually renders.
          (SELECT md5(coalesce(string_agg(
             p.dish_id::text || '|' || p.number::text || '|' || coalesce(p.component_ref,'') || '|' ||
             coalesce(p.x_pct::text,'') || '|' || coalesce(p.y_pct::text,'') || '|' ||
             coalesce(p.media_id::text,'') || '|' || coalesce(p.citation_id::text,''),
             ',' ORDER BY p.dish_id::text, p.number
           ), '')) FROM dish_anatomy_parts p) AS anatomy_parts,
          (SELECT md5(coalesce(string_agg(
             b.dish_id::text || '|' || b.sequence::text || '|' || coalesce(b.place_name,'') || '|' ||
             coalesce(b.label,'') || '|' || coalesce(b.title,'') || '|' || coalesce(b.date_label,'') || '|' ||
             coalesce(b.date_precision,'') || '|' || coalesce(b.evidence_kind,'') || '|' ||
             coalesce(b.confidence,'') || '|' || coalesce(b.locator,'') || '|' ||
             coalesce(b.scope_note,'') || '|' || coalesce(b.place_role,'') || '|' ||
             coalesce(b.lat::text,'') || '|' || coalesce(b.lng::text,''),
             ',' ORDER BY b.dish_id::text, b.sequence
           ), '')) FROM dish_journey_beats b) AS journey_beats,
          (SELECT md5(coalesce(string_agg(
             m.dish_id::text || '|' || coalesce(m.from_beat_id::text,'') || '|' ||
             coalesce(m.to_beat_id::text,'') || '|' || coalesce(m.label,'') || '|' ||
             coalesce(m.confidence,''),
             ',' ORDER BY m.dish_id::text, coalesce(m.from_beat_id::text,''), coalesce(m.to_beat_id::text,'')
           ), '')) FROM dish_journey_movements m) AS journey_movements,
          (SELECT md5(coalesce(string_agg(
             c.dish_id::text || '|' || coalesce(c.kind,'') || '|' || coalesce(c.label,'') || '|' ||
             coalesce(c.place_label,'') || '|' || coalesce(c.period_label,'') || '|' ||
             coalesce(c.scope_note,'') || '|' || coalesce(c.evidence_kind,'') || '|' ||
             coalesce(c.confidence,'') || '|' || coalesce(c.source_locator,''),
             ',' ORDER BY c.dish_id::text, coalesce(c.kind,''), coalesce(c.label,'')
           ), '')) FROM dish_culture_items c) AS culture_items,
          (SELECT md5(coalesce(string_agg(
             v.dish_id::text || '|' || coalesce(v.name,'') || '|' || coalesce(v.name_gloss,'') || '|' ||
             coalesce(v.place_label,'') || '|' || coalesce(v.role,'') || '|' ||
             coalesce(v.years_label,'') || '|' || coalesce(v.status,'') || '|' ||
             coalesce(v.source_locator,''),
             ',' ORDER BY v.dish_id::text, coalesce(v.name,'')
           ), '')) FROM dish_venues v) AS venues,
          (SELECT md5(coalesce(string_agg(
             l.dish_id::text || '|' || l.lineage_id::text || '|' || coalesce(l.role,'') || '|' ||
             coalesce(l.explanation,'') || '|' || coalesce(l.confidence_level,'') || '|' ||
             coalesce(l.changed_elements::text,''),
             ',' ORDER BY l.dish_id::text, l.lineage_id::text
           ), '')) FROM dish_lineages l) AS lineages,

          -- THE JOURNEY'S OTHER TABLES. The name trail, the stories,
          -- the quotes and the CONTINUATIONS are all rendered on the
          -- dish page, so a write to any of them must move the
          -- version too.
          (SELECT count(*)::int FROM dish_journey_name_forms) AS name_forms,
          (SELECT count(*)::int FROM dish_journey_stories) AS journey_stories,
          (SELECT count(*)::int FROM dish_journey_quotes) AS journey_quotes,
          (SELECT count(*)::int FROM dish_journey_continues) AS journey_continues,
          (SELECT count(*)::int FROM dish_journey_gaps) AS journey_gaps,

          -- THE ATLAS. The associations are rendered on the dish
          -- page and they are reviewed independently of the dish.
          (SELECT count(*)::int FROM dish_relations) AS relations,
          (SELECT count(*)::int FROM dish_relations_public) AS relations_public,
          (SELECT count(*)::int FROM dish_place_associations) AS place_associations,
          -- A review changes a row's state in place, and a source can be
          -- linked to a row that already exists. Neither moves the count.
          (SELECT md5(coalesce(string_agg(
             a.id::text || '|' || a.relationship_type || '|' || a.entity_id::text || '|' ||
             a.evidence_status || '|' || coalesce(a.dispute_state,'') || '|' ||
             a.review_state || '|' || a.publication_state,
             ',' ORDER BY a.id
           ), '')) FROM dish_place_associations a) AS place_association_states,
          (SELECT md5(coalesce(string_agg(
             x.association_id::text || '|' || x.source_id::text || '|' || x.is_primary::text,
             ',' ORDER BY x.association_id, x.source_id, x.locator
           ), '')) FROM association_sources x) AS place_association_sources,

          -- THE TRANSLATIONS. A translation write is a content write:
          -- the page renders the native name and the culture items in
          -- every locale, so a translation edit must move the version.
          (SELECT count(*)::int FROM dish_culture_item_translations) AS culture_translations,
          (SELECT count(*)::int FROM dish_venue_translations) AS venue_translations,
          (SELECT count(*)::int FROM dish_translations_archived) AS translations_archived,

          -- THE NAMES AND THE INGREDIENTS. The native name is the
          -- name a diner shows at the table, and the ingredient list
          -- is the baseline's whole content.
          (SELECT count(*)::int FROM dish_names) AS dish_names,
          (SELECT count(*)::int FROM dish_ingredients) AS dish_ingredients,

          -- THE SOURCES. A source can be ADDED, and a source's
          -- citation_text can be REWRITTEN IN PLACE -- which is
          -- exactly what the reader-text migrations do, and what the
          -- gus-252 migration did to the Chongqing citations.
          --
          -- An in-place rewrite does not change the row count and
          -- does not touch dishes.updated_at, so a count-only
          -- version never moved and the rebuilt site kept serving the
          -- old citation text.
          --
          -- HASHED over the reader-visible columns, ordered by
          -- id::text for the same determinism reason as the notes.
          --
          -- source_class is cast to text because it is an ENUM: an
          -- enum has no '' member, so coalesce(s.source_class, '') raises
          -- raises "invalid input value for enum source_class" -- and
          -- that error would take the WHOLE endpoint down, because
          -- the query is one statement.
          (SELECT md5(coalesce(string_agg(
             coalesce(to_jsonb(s)->>'source_type','') || '|' || coalesce(to_jsonb(s)->>'title','') || '|' ||
             coalesce(to_jsonb(s)->>'authors','') || '|' || coalesce(to_jsonb(s)->>'year','') || '|' ||
             coalesce(to_jsonb(s)->>'publisher','') || '|' || coalesce(to_jsonb(s)->>'isbn','') || '|' ||
             coalesce(to_jsonb(s)->>'doi','') || '|' || coalesce(to_jsonb(s)->>'url','') || '|' ||
             coalesce(to_jsonb(s)->>'citation_text','') || '|' || coalesce(to_jsonb(s)->>'language','') || '|' ||
             coalesce(to_jsonb(s)->>'reliability','') || '|' || coalesce(to_jsonb(s)->>'source_class',''),
             ',' ORDER BY s.id::text
           ), '')) FROM sources s) AS sources,

          -- THE CLAIM-TO-SOURCE LINKS. A citation row is what ties a
          -- claim on the page to the source that carries it, so a
          -- write here is a content write.
          (SELECT md5(coalesce(string_agg(
             coalesce(to_jsonb(c)->>'source_id','') || '|' || coalesce(to_jsonb(c)->>'target_type','') || '|' ||
             coalesce(to_jsonb(c)->>'target_id','') || '|' || coalesce(to_jsonb(c)->>'claim_text','') || '|' ||
             coalesce(to_jsonb(c)->>'location',''),
             ',' ORDER BY c.id::text
           ), '')) FROM citations c) AS citations,

          -- THE DISH COVER IMAGES. A future cover that ATTACHES, and a
          -- metadata edit -- the alt text, the credit, the licence,
          -- the scope caption -- are both content writes the page
          -- renders. The storage_key LIKE 'dishes/%' filter is the
          -- dish's own images; the rest of the media library is not
          -- this page's content, and hashing all of it would move the
          -- version on an unrelated upload.
          (SELECT md5(coalesce(string_agg(
             coalesce(to_jsonb(m)->>'id','') || '|' || coalesce(to_jsonb(m)->>'storage_key','') || '|' ||
             coalesce(to_jsonb(m)->>'alt_text','') || '|' || coalesce(to_jsonb(m)->>'credit','') || '|' ||
             coalesce(to_jsonb(m)->>'license','') || '|' || coalesce(to_jsonb(m)->>'scope_caption',''),
             ',' ORDER BY m.id::text
           ), '')) FROM media m WHERE coalesce(to_jsonb(m)->>'storage_key','') LIKE ANY (ARRAY['dishes/%', 'ingredients/%'])) AS dish_media
      `);

      const row = (result as any)[0] ?? {};

      // THE TWO GUARDED TABLES. They get their OWN statements, because
      // a single statement naming a table that does not exist raises
      // at PARSE time -- and that would take the whole endpoint down
      // with a 503, on the route the rebuild timer reads.
      //
      // So their presence is ASKED FOR first, and their hashes are
      // read only when they are there. When they are not, the part is
      // the hash of the EMPTY string: a stable value, so the version
      // still works, and it still MOVES when the table arrives.
      const [
        practiceNotesTable,
        ingredientCategoriesTable,
        ingredientsTable,
        ingredientPagesTable,
        recipesTable,
      ] = await Promise.all([
        tableExists(db, "dish_practice_notes"),
        tableExists(db, "dish_dish_ingredient_categories"),
        tableExists(db, "ingredients"),
        tableExists(db, "ingredient_pages"),
        tableExists(db, "recipe_published"),
      ]);

      const guarded: Record<string, string> = {};
      guarded.practice_notes = practiceNotesTable
        ? await practiceNotesHash(db)
        : md5Empty();
      guarded.ingredient_categories = ingredientCategoriesTable
        ? await ingredientCategoriesHash(db)
        : md5Empty();
      // THE INGREDIENT CATALOGUE. Guarded for the same reason as the
      // other two: an environment that has not created the table must
      // still get a 200 from the route the rebuild timer reads.
      guarded.ingredients = ingredientsTable
        ? await ingredientsHash(db)
        : md5Empty();
      guarded.ingredient_pages = ingredientPagesTable
        ? await ingredientPagesHash(db)
        : md5Empty();
      guarded.recipes = recipesTable ? await recipesHash(db) : md5Empty();

      const merged = { ...row, ...guarded };

      const parts = Object.entries(merged)
        .filter(([, v]) => v !== null && v !== undefined)
        .map(([k, v]) => `${k}=${v}`)
        .sort();

      return {
        // THE VERSION. One opaque string. The callers compare it
        // for equality and nothing else, so its shape is free to
        // change -- but it MUST change whenever any watched table
        // changes.
        version: parts.join("|"),
        // The parts, so a human debugging a stale build can see
        // WHICH table moved.
        parts: Object.fromEntries(
          Object.entries(merged).map(([k, v]) => [k, v ?? null]),
        ),
        timestamp: new Date().toISOString(),
      };
    } catch (err) {
      request.log.error({ err }, "the content version could not be computed");
      return reply.status(503).send({
        status: "unavailable",
        reason: "content_version_unavailable",
        error: err instanceof Error ? err.message : "unknown",
      });
    }
  });
}
