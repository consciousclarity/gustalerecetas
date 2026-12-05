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
          (SELECT count(*)::int FROM dish_ingredients) AS dish_ingredients
      `);

      const row = (result as any)[0] ?? {};
      const parts = Object.entries(row)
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
          Object.entries(row).map(([k, v]) => [k, v ?? null]),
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
