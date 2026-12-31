/**
 * THE DEPTH READER — the five sections of a dish's depth page.
 *
 * WHY THIS ROUTE EXISTS
 * ---------------------
 * The dish page already has a journey route. This one is different in
 * two ways that make it a separate route rather than another field on
 * the old one:
 *
 *  1. It serves FIVE sections that hang off different tables
 *     (`dish_culture_items`, `dish_venues`, `dish_journey_name_forms`,
 *     `dish_journey_stories`, `dish_anatomy_parts`), each with its own
 *     translations and its own citation shape.
 *
 *  2. It RESOLVES the things the reader must not compute: the venue
 *     split into "Eat it today" and "In its history", the evidence badge
 *     on every row, and the citation display fields.
 *
 * THE VENUE SPLIT
 * ---------------
 * The owner's rule, stated on 2026-11-30:
 *
 *     "Eat it today" covers open venues with "open as of <month year>",
 *     from evidence of the last 12 months.
 *     "In its history" covers historic venues, with "status not checked"
 *     or "closed <year>".
 *     Every card shows its status.
 *
 * So the split is by the STATUS the row carries, and a venue with no
 * status at all is not "today" -- a venue nobody has checked is a
 * history card that says so. The 12-month rule applies to the DATE on
 * the status, not to the row's own source: "Underground City" is
 * `open as of Aug 2026`, checked on 10 August 2026, so it is today's.
 * The museum's evidence is a 2015 visit, so it is history and its
 * status says `status not checked`.
 *
 * THE BADGE
 * ---------
 * The badge is COMPUTED from the source class by `depth-tier.ts`, not
 * read from a column. "Documented" only where an S1 or an S2 source
 * attests the row. The stored `confidence` is not consulted for the
 * label -- it is the editor's word, and the rule is the source class.
 *
 * WHAT THE READER NEVER SEES
 * --------------------------
 * The response deliberately omits four things that are in the database
 * and are research furniture rather than reader text:
 *
 *   - `dish_journey_name_forms.note` -- a note about the derivation,
 *     carrying source keys like `[s03-ccas-renminwang]`.
 *   - `source_locator` -- a pointer into a capture.
 *   - `sources.citation_text` -- the research's own bibliographic
 *     string, which carries the research key.
 *   - the raw source URL as link TEXT. The URL is still the link's
 *     href; what the reader SEES is the publisher or the title.
 *
 * Every one of those omissions is a rule the owner set, so each one is
 * marked below.
 */

import {
  anatomyIllustrationJobs,
  citations,
  db,
  dishAnatomyParts,
  dishCultureItems,
  dishCultureItemTranslations,
  dishes,
  dishJourneyNameForms,
  dishJourneyStories,
  dishVenues,
  dishVenueTranslations,
  media,
  sources,
} from "@gustale/db";
import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { httpError } from "../errors.js";
import {
  type DepthEvidenceLabel,
  depthEvidenceLabel,
} from "../lib/depth-tier.js";
import { mediaPublicUrl } from "./media.js";

const slugParamSchema = z.object({
  slug: z.string().min(1).max(200),
});

/**
 * How many months back a status date may be and still count as
 * "Eat it today".
 *
 * The owner said "from evidence of the last 12 months". A venue whose
 * status was checked 13 months ago is not a place a reader can eat at
 * today on the strength of that check, so it moves to the history side
 * and says so.
 */
const TODAY_WINDOW_MONTHS = 12;

/**
 * The months between two dates, as a whole number.
 *
 * `now` is passed in rather than read from the clock so the split is
 * TESTABLE: a test can hand it a fixed "now" and get a fixed answer.
 */
function monthsBetween(now: Date, then: Date): number {
  const years = now.getUTCFullYear() - then.getUTCFullYear();
  const months = now.getUTCMonth() - then.getUTCMonth();
  return years * 12 + months;
}

/**
 * Whether a venue belongs in "Eat it today".
 *
 * Three conditions, all of them necessary:
 *
 *  1. the status says it is open, and says WHEN -- `open as of <date>`;
 *  2. there is a date to check, on the status or the check itself;
 *  3. that date is within the last 12 months.
 *
 * A venue with `status not checked`, or `closed <year>`, or no status
 * at all, is a history card. So is a venue whose open date is stale.
 */
export function venueIsOpenToday(
  status: string | null | undefined,
  statusCheckedAt: Date | null | undefined,
  now: Date,
): boolean {
  if (!status) return false;

  // The status has to SAY it is open, and carry a date.
  const m = /^open as of\s+(.+)$/i.exec(status.trim());
  if (!m) return false;

  // The date can be on the status text or on the check. The text is
  // "open as of Aug 2026" -- a month and a year, not a full date --
  // so it is parsed leniently, and the check date is the fallback.
  let when: Date | null = null;

  const raw = m[1]?.trim();
  if (raw) {
    // "Aug 2026" / "August 2026" -> the first of that month.
    const monthYear = /^([A-Za-z]{3,9})\.?\s+(\d{4})$/.exec(raw);
    if (monthYear) {
      const month = monthYearNameToIndex(monthYear[1] ?? "");
      if (month !== null) {
        when = new Date(Date.UTC(Number(monthYear[2]), month, 1));
      }
    }
    if (!when) {
      // A full date, ISO or otherwise.
      const parsed = new Date(raw);
      if (!Number.isNaN(parsed.getTime())) when = parsed;
    }
  }

  if (!when && statusCheckedAt) {
    when = statusCheckedAt;
  }
  if (!when) return false;

  // Within the window. A date in the FUTURE is also within it -- a
  // status that says "open as of" a later month is still a current
  // claim, and the caller should not silently drop it.
  const age = monthsBetween(now, when);
  return age <= TODAY_WINDOW_MONTHS;
}

const MONTH_NAMES = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/** The zero-based month index for a month name, or null. */
function monthYearNameToIndex(name: string): number | null {
  const lower = name.trim().toLowerCase();
  const full = MONTH_NAMES.indexOf(lower);
  if (full >= 0) return full;
  const short = lower.slice(0, 3);
  const i = MONTH_NAMES.findIndex((m) => m.startsWith(short));
  return i >= 0 ? i : null;
}

/**
 * The citation as the reader sees it.
 *
 * THE LINK TEXT IS THE PUBLISHER OR THE TITLE, NEVER THE URL.
 * The owner's rule: "Links show the publisher or title, never the raw
 * URL." A URL in link text is a wall of noise and it hides which
 * publisher a claim came from, which is the thing the reader needs.
 * The URL is still the href.
 *
 * The publisher is preferred because it is the shortest thing that
 * identifies who published the work. The title is the fallback, for a
 * source with no publisher.
 */
export interface ReaderCitation {
  /** What the reader sees on the link. The publisher, or the title. */
  label: string;
  /** Where the link goes. The raw URL, as an href. */
  href: string | null;
  /** The work's title. */
  title: string;
  /** The publisher's name. */
  publisher: string | null;
  /** The year of publication, when it is known. */
  year: number | null;
}

/**
 * Build the citation for a source row.
 *
 * The label is the publisher, the title, or -- when the source has
 * neither -- the source's own type. Never the URL.
 */
export function readerCitation(src: {
  title: string | null;
  publisher: string | null;
  year: number | null;
  url: string | null;
}): ReaderCitation {
  const title = src.title ?? "";
  const publisher = src.publisher?.trim() ? src.publisher.trim() : null;
  const label = publisher ?? title;
  return {
    label: label || "Source",
    href: src.url ?? null,
    title,
    publisher,
    year: src.year ?? null,
  };
}

/** The rows the reader receives for one culture item. */
interface CultureRow {
  id: string;
  kind: string;
  placeLabel: string | null;
  periodLabel: string | null;
  label: string;
  scopeNote: string | null;
  confidence: string | null;
  /** The row in its own language, when the fields above are a translation. */
  original: { text: string; scopeNote: string | null } | null;
  citation: ReaderCitation;
  evidence: string;
}

/**
 * THE TRANSLATED PLACE, PERIOD AND YEARS.
 *
 * Migration 0080 adds `place_label` and `period_label` to the culture
 * translations and `place_label` and `years_label` to the venue
 * translations. Without them a translated claim still carried its place and
 * date in the original script.
 *
 * They are asked for, not assumed, for the reason `hasAnatomyWordColumns`
 * gives: this route must work on a database without the migration.
 */
async function readLabelTranslations(
  database: typeof db,
  dishId: string,
): Promise<{
  culture: Map<string, { place: string | null; period: string | null }>;
  venues: Map<string, { place: string | null; years: string | null }>;
}> {
  const empty = { culture: new Map(), venues: new Map() };
  const probe = (await database.execute(sql`
    SELECT count(*)::int AS n
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND (table_name, column_name) IN (
         ('dish_culture_item_translations', 'period_label'),
         ('dish_venue_translations', 'years_label')
       )
  `)) as unknown as { n: number }[];
  if (probe[0]?.n !== 2) return empty;

  const [culture, venues] = await Promise.all([
    database.execute(sql`
      SELECT t.culture_item_id::text AS id, t.place_label AS place,
             t.period_label AS period
        FROM public.dish_culture_item_translations t
        JOIN public.dish_culture_items i ON i.id = t.culture_item_id
       WHERE i.dish_id = ${dishId}::uuid AND t.locale = 'en'
    `),
    database.execute(sql`
      SELECT t.venue_id::text AS id, t.place_label AS place,
             t.years_label AS years
        FROM public.dish_venue_translations t
        JOIN public.dish_venues v ON v.id = t.venue_id
       WHERE v.dish_id = ${dishId}::uuid AND t.locale = 'en'
    `),
  ]);
  return {
    culture: new Map(
      (
        culture as unknown as {
          id: string;
          place: string | null;
          period: string | null;
        }[]
      ).map((r) => [r.id, r]),
    ),
    venues: new Map(
      (
        venues as unknown as {
          id: string;
          place: string | null;
          years: string | null;
        }[]
      ).map((r) => [r.id, r]),
    ),
  };
}

/**
 * WHETHER THE ANATOMY'S THREE WORD COLUMNS EXIST.
 *
 * `label`, `label_zh` and `what_it_does` are added to
 * `dish_anatomy_parts` by gus-247. The reader ships with gus-246, so
 * there are databases -- CI's, between the two merges -- where the
 * columns are not there.
 *
 * The alternative to asking is to fail. A route that reads a column
 * that may not exist returns 500 for the WHOLE response, and the other
 * four sections are perfectly good; a reader who came for the Culture
 * would get an error page because the anatomy is not ready.
 *
 * So the answer is looked up, once, from information_schema. The
 * columns are all added together by one ALTER TABLE, so one column
 * standing in for the three is enough to know.
 */
async function hasAnatomyWordColumns(database: typeof db): Promise<boolean> {
  const rows = await database.execute(sql`
    SELECT EXISTS (
      SELECT 1
        FROM information_schema.columns
       WHERE table_name = 'dish_anatomy_parts'
         AND column_name = 'label'
    ) AS present
  `);
  const list = rows as unknown as { present: boolean }[];
  return Boolean(list[0]?.present);
}

/**
 * IS THE ILLUSTRATION PIPELINE'S SCHEMA THERE?
 *
 * The same reasoning as `hasAnatomyWordColumns`, for the columns the
 * Phase C migration adds: `dish_anatomy_parts.review_state` and
 * `.asset_version`, and `media.asset_version`, `.scope_caption`,
 * `.provenance` and `.is_ai_illustration`.
 *
 * WHY IT MATTERS
 * --------------
 * The depth route is a READER's route, and it is the most-visited
 * route on the site. A query that names a column that does not exist
 * takes the WHOLE route down -- not just the anatomy section -- so a
 * database where migration 0074 has not been applied would return a
 * 500 for every reader on every dish.
 *
 * So the columns are ASKED FOR, not assumed. When they are not there,
 * the route behaves exactly as it did before Phase C: every part is
 * served (there is no version to mismatch), and the media carries no AI
 * provenance (there is none to carry).
 */
async function hasIllustrationColumns(database: typeof db): Promise<boolean> {
  const rows = await database.execute(sql`
    SELECT
      EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_name = 'dish_anatomy_parts' AND column_name = 'review_state'
      ) AS parts_state,
      EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_name = 'dish_anatomy_parts' AND column_name = 'asset_version'
      ) AS parts_version,
      EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_name = 'media' AND column_name = 'is_ai_illustration'
      ) AS media_flag,
      EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_name = 'media' AND column_name = 'provenance'
      ) AS media_provenance,
      to_regclass('public.anatomy_illustration_jobs') IS NOT NULL AS jobs_table
  `);
  const list = rows as unknown as {
    parts_state: boolean;
    parts_version: boolean;
    media_flag: boolean;
    media_provenance: boolean;
    jobs_table: boolean;
  }[];
  const row = list[0];
  return Boolean(
    row?.parts_state &&
      row?.parts_version &&
      row?.media_flag &&
      row?.media_provenance &&
      row?.jobs_table,
  );
}

/**
 * IS THE PHASE D SCHEMA THERE?
 *
 * The same reasoning as `hasIllustrationColumns`, for the table
 * migration 0075 creates: `dish_practice_notes`.
 *
 * WHY IT MATTERS
 * --------------
 * The depth route is a READER's route, and it is the most-visited
 * route on the site. A query that names a table that does not exist
 * takes the WHOLE route down -- not just the practice section -- so a
 * database where migration 0075 has not been applied would return a
 * 500 for every reader on every dish.
 *
 * So the table is ASKED FOR, not assumed. When it is not there, the
 * route behaves exactly as it did before Phase D: the `practice`
 * section is present and EMPTY, and every other section is untouched.
 *
 * This is what lets the application be merged and deployed BEFORE the
 * migration is applied, and what makes a rollback safe.
 */
async function hasPracticeNotesTable(database: typeof db): Promise<boolean> {
  const rows = await database.execute(sql`
    SELECT EXISTS (
      SELECT 1
        FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name = 'dish_practice_notes'
    ) AS present
  `);
  const list = rows as unknown as { present: boolean }[];
  return Boolean(list[0]?.present);
}

/**
 * THE PRACTICE NOTES -- PHASE D.
 *
 * The dish's preparations, its sensory portrait, its "at the table"
 * instructions, its kitchen questions, its present-day contexts and
 * its optional interactive study.
 *
 * They come back in ONE list, in the database's own order, because
 * they are one table. The READER groups them by kind -- the
 * comparison wants the preparations, the at-the-table block wants the
 * instructions -- and the reader is where the honest rules live:
 * whether a comparison has earned its place, whether a study has a
 * payload worth operating.
 *
 * The optional IMAGE of a note carries its own scope and provenance.
 * It is NOT the dish's main illustration: switching a comparison tab
 * must never relabel the main picture.
 *
 * THE SOURCE IS NAMED; ITS ROW IS NOT.
 *
 * The note's document is sent as a reader citation: title, publisher, year,
 * link. A note's `source_id` and `locator` are the same research furniture
 * the header of this file refuses everywhere else: a pointer into a
 * capture and the identifier of the row behind it. The reader is shown
 * what the note says and what it does not establish (`scope_note`);
 * it is never shown the furniture, and this response is a public
 * artefact -- the build captures it into the snapshot the site serves.
 *
 * So they are not selected at all. Omitting them at the SELECT rather
 * than deleting them from the row afterwards means no future caller of
 * `readPracticeNotes` can leak them by accident: the shape of this
 * function IS the shape of the response.
 */
type PracticeNoteRow = {
  id: string;
  kind: string;
  sequence: number;
  dimension: string | null;
  label: string;
  labelLocal: string | null;
  whatChanges: string | null;
  howAchieved: string | null;
  mechanismText: string | null;
  whatIsPerceived: string | null;
  sensoryText: string | null;
  instructionText: string | null;
  questionText: string | null;
  answerText: string | null;
  country: string | null;
  region: string | null;
  contextKind: string | null;
  difference: string | null;
  studyKind: string | null;
  studyPayload: unknown;
  scopeCaption: string | null;
  altText: string | null;
  scopeNote: string | null;
  /** The document, never the row behind it: no source id, no locator. */
  citation: ReaderCitation | null;
  evidence: DepthEvidenceLabel;
};

async function hasPracticeMechanismColumn(
  database: typeof db,
): Promise<boolean> {
  const rows = (await database.execute(sql`
    SELECT count(*)::int AS n
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'dish_practice_notes'
       AND column_name = 'mechanism_text'
  `)) as unknown as { n: number }[];
  return (rows[0]?.n ?? 0) === 1;
}

async function readPracticeNotes(
  database: typeof db,
  dishId: string,
): Promise<PracticeNoteRow[]> {
  const hasMechanism = await hasPracticeMechanismColumn(database);
  const mechanismSelect = hasMechanism
    ? sql`n.mechanism_text AS "mechanismText"`
    : sql`NULL::text AS "mechanismText"`;
  const rows = await database.execute(sql`
    SELECT
      n.id::text AS id,
      n.kind,
      n.sequence,
      n.dimension,
      n.label,
      n.label_local AS "labelLocal",
      n.what_changes AS "whatChanges",
      n.how_achieved AS "howAchieved",
      ${mechanismSelect},
      n.what_is_perceived AS "whatIsPerceived",
      n.sensory_text AS "sensoryText",
      n.instruction_text AS "instructionText",
      n.question_text AS "questionText",
      n.answer_text AS "answerText",
      n.country,
      n.region,
      n.context_kind AS "contextKind",
      n.difference,
      n.study_kind AS "studyKind",
      n.study_payload AS "studyPayload",
      n.scope_caption AS "scopeCaption",
      n.alt_text AS "altText",
      n.scope_note AS "scopeNote",
      s.title AS "sourceTitle",
      s.publisher AS "sourcePublisher",
      s.year AS "sourceYear",
      s.url AS "sourceUrl",
      s.source_class AS "sourceClass"
    FROM public.dish_practice_notes n
    LEFT JOIN public.sources s ON s.id = n.source_id
    WHERE n.dish_id = ${dishId}::uuid
    ORDER BY n.kind, n.sequence
  `);
  type Row = Omit<PracticeNoteRow, "citation" | "evidence"> & {
    sourceTitle: string | null;
    sourcePublisher: string | null;
    sourceYear: number | null;
    sourceUrl: string | null;
    sourceClass: string | null;
  };
  // The page numbers its sources, so a note has to say which document it
  // rests on. That is the same reader citation every other section sends.
  // The source's id and the locator stay out, as before.
  return (rows as unknown as Row[]).map(
    ({
      sourceTitle,
      sourcePublisher,
      sourceYear,
      sourceUrl,
      sourceClass,
      ...note
    }) => ({
      ...note,
      citation:
        sourceTitle || sourceUrl
          ? readerCitation({
              title: sourceTitle,
              publisher: sourcePublisher,
              year: sourceYear,
              url: sourceUrl,
            })
          : null,
      evidence: depthEvidenceLabel({ sourceClass }),
    }),
  );
}

/**
 * Register the depth reader route.
 */
export function registerDishDepthRoutes(app: FastifyInstance): void {
  // GET /api/dishes/:slug/depth — the five sections of a dish's depth
  // page. Unknown slug → 404. A dish with no depth rows → 200 with
  // empty sections, so the page can decide what to render.
  app.get("/api/dishes/:slug/depth", async (request) => {
    const { slug } = slugParamSchema.parse(request.params);

    const dishRows = await db
      .select({ id: dishes.id, status: dishes.status })
      .from(dishes)
      .where(eq(dishes.slug, slug))
      .limit(1);
    if (
      dishRows.length === 0 ||
      !dishRows[0] ||
      dishRows[0].status !== "published"
    ) {
      throw httpError(404, "not_found", "Dish not found");
    }
    const dishId = dishRows[0].id;

    // ── The source rows ──────────────────────────────────────────────────
    //
    // Every section's citation resolves to a source, and the source
    // class is what the badge is computed from. So the sources are read
    // once, keyed by id, and every section reads from that map.

    // ── Culture ──────────────────────────────────────────────────────────
    const cultureRows = await db
      .select({
        id: dishCultureItems.id,
        kind: dishCultureItems.kind,
        placeLabel: dishCultureItems.placeLabel,
        periodLabel: dishCultureItems.periodLabel,
        label: dishCultureItems.label,
        scopeNote: dishCultureItems.scopeNote,
        confidence: dishCultureItems.confidence,
        attributedTo: dishCultureItems.attributedTo,
        sourceId: dishCultureItems.sourceId,
        sourceTitle: sources.title,
        sourcePublisher: sources.publisher,
        sourceYear: sources.year,
        sourceUrl: sources.url,
        sourceClass: sources.sourceClass,
      })
      .from(dishCultureItems)
      .innerJoin(sources, eq(dishCultureItems.sourceId, sources.id))
      .where(eq(dishCultureItems.dishId, dishId))
      .orderBy(asc(dishCultureItems.createdAt));

    // The English translation wins over the base row's text. The base
    // row is the dish's own language, and the translation is the
    // English one -- so a translated label is what the English page
    // shows.
    const cultureTranslations = await db
      .select({
        cultureItemId: dishCultureItemTranslations.cultureItemId,
        label: dishCultureItemTranslations.label,
        scopeNote: dishCultureItemTranslations.scopeNote,
      })
      .from(dishCultureItemTranslations)
      .innerJoin(
        dishCultureItems,
        eq(dishCultureItemTranslations.cultureItemId, dishCultureItems.id),
      )
      .where(
        and(
          eq(dishCultureItems.dishId, dishId),
          eq(dishCultureItemTranslations.locale, "en"),
        ),
      );
    const cultureTranslationById = new Map(
      cultureTranslations.map((t) => [t.cultureItemId, t]),
    );

    const labels = await readLabelTranslations(db, dishId);

    const culture: CultureRow[] = cultureRows.map((row) => {
      const tr = cultureTranslationById.get(row.id);
      const trLabels = labels.culture.get(row.id);
      return {
        id: row.id,
        kind: row.kind,
        placeLabel: trLabels?.place ?? row.placeLabel,
        periodLabel: trLabels?.period ?? row.periodLabel,
        label: tr?.label ?? row.label,
        scopeNote: tr?.scopeNote ?? row.scopeNote,
        original:
          tr && tr.label !== row.label
            ? { text: row.label, scopeNote: row.scopeNote }
            : null,
        confidence: row.confidence,
        attributedTo: row.attributedTo,
        citation: readerCitation({
          title: row.sourceTitle,
          publisher: row.sourcePublisher,
          year: row.sourceYear,
          url: row.sourceUrl,
        }),
        evidence: depthEvidenceLabel({ sourceClass: row.sourceClass }),
      };
    });

    // ── Venues ───────────────────────────────────────────────────────────
    const venueRows = await db
      .select({
        id: dishVenues.id,
        name: dishVenues.name,
        nameGloss: dishVenues.nameGloss,
        placeLabel: dishVenues.placeLabel,
        role: dishVenues.role,
        yearsLabel: dishVenues.yearsLabel,
        status: dishVenues.status,
        statusCheckedAt: dishVenues.statusCheckedAt,
        confidence: dishVenues.confidence,
        sourceId: dishVenues.sourceId,
        sourceTitle: sources.title,
        sourcePublisher: sources.publisher,
        sourceYear: sources.year,
        sourceUrl: sources.url,
        sourceClass: sources.sourceClass,
      })
      .from(dishVenues)
      .innerJoin(sources, eq(dishVenues.sourceId, sources.id))
      .where(eq(dishVenues.dishId, dishId))
      .orderBy(asc(dishVenues.createdAt));

    const venueTranslations = await db
      .select({
        venueId: dishVenueTranslations.venueId,
        name: dishVenueTranslations.name,
        nameGloss: dishVenueTranslations.nameGloss,
      })
      .from(dishVenueTranslations)
      .innerJoin(dishVenues, eq(dishVenueTranslations.venueId, dishVenues.id))
      .where(
        and(
          eq(dishVenues.dishId, dishId),
          eq(dishVenueTranslations.locale, "en"),
        ),
      );
    const venueTranslationById = new Map(
      venueTranslations.map((t) => [t.venueId, t]),
    );

    // The clock is read ONCE, so every venue in one response is judged
    // against the same moment.
    const now = new Date();

    const venues = venueRows.map((row) => {
      const tr = venueTranslationById.get(row.id);
      const trLabels = labels.venues.get(row.id);
      const placeLabel = trLabels?.place ?? row.placeLabel;
      const yearsLabel = trLabels?.years ?? row.yearsLabel;
      const translated =
        placeLabel !== row.placeLabel || yearsLabel !== row.yearsLabel;
      return {
        id: row.id,
        name: tr?.name ?? row.name,
        nameGloss: tr?.nameGloss ?? row.nameGloss,
        placeLabel,
        role: row.role,
        yearsLabel,
        original: translated
          ? {
              text: [row.name, row.placeLabel, row.yearsLabel]
                .filter(Boolean)
                .join(" · "),
            }
          : null,
        // EVERY card shows its status. A venue with no status still
        // carries the string "status not checked" so the card is never
        // silent about it.
        status: row.status ?? "status not checked",
        statusCheckedAt: row.statusCheckedAt?.toISOString() ?? null,
        confidence: row.confidence,
        citation: readerCitation({
          title: row.sourceTitle,
          publisher: row.sourcePublisher,
          year: row.sourceYear,
          url: row.sourceUrl,
        }),
        evidence: depthEvidenceLabel({ sourceClass: row.sourceClass }),
      };
    });

    const venuesToday = venues.filter((v) =>
      venueIsOpenToday(
        v.status,
        v.statusCheckedAt ? new Date(v.statusCheckedAt) : null,
        now,
      ),
    );
    const venuesHistory = venues.filter((v) => !venuesToday.includes(v));

    // ── Name trail ───────────────────────────────────────────────────────
    //
    // The `note` column is NOT returned. It is the research's note about
    // the derivation and it carries source keys; the date label and the
    // name are what a reader needs.
    const nameRows = await db
      .select({
        id: dishJourneyNameForms.id,
        name: dishJourneyNameForms.name,
        language: dishJourneyNameForms.language,
        dateLabel: dishJourneyNameForms.dateLabel,
        sourceId: dishJourneyNameForms.sourceId,
        sourceTitle: sources.title,
        sourcePublisher: sources.publisher,
        sourceYear: sources.year,
        sourceUrl: sources.url,
        sourceClass: sources.sourceClass,
      })
      .from(dishJourneyNameForms)
      .innerJoin(sources, eq(dishJourneyNameForms.sourceId, sources.id))
      .where(eq(dishJourneyNameForms.dishId, dishId))
      .orderBy(asc(dishJourneyNameForms.createdAt));

    const nameTrail = nameRows.map((row) => ({
      id: row.id,
      name: row.name,
      language: row.language,
      dateLabel: row.dateLabel,
      citation: readerCitation({
        title: row.sourceTitle,
        publisher: row.sourcePublisher,
        year: row.sourceYear,
        url: row.sourceUrl,
      }),
      evidence: depthEvidenceLabel({ sourceClass: row.sourceClass }),
    }));

    // ── Stories ──────────────────────────────────────────────────────────
    const storyRows = await db
      .select({
        id: dishJourneyStories.id,
        claim: dishJourneyStories.claim,
        status: dishJourneyStories.status,
        attributedTo: dishJourneyStories.attributedTo,
        sourceId: dishJourneyStories.sourceId,
        sourceTitle: sources.title,
        sourcePublisher: sources.publisher,
        sourceYear: sources.year,
        sourceUrl: sources.url,
        sourceClass: sources.sourceClass,
      })
      .from(dishJourneyStories)
      .innerJoin(sources, eq(dishJourneyStories.sourceId, sources.id))
      .where(eq(dishJourneyStories.dishId, dishId))
      .orderBy(asc(dishJourneyStories.createdAt));

    const stories = storyRows.map((row) => ({
      id: row.id,
      claim: row.claim,
      // A disputed story shows every account and picks no winner.
      disputed: row.status === "disputed",
      attributedTo: row.attributedTo,
      citation: readerCitation({
        title: row.sourceTitle,
        publisher: row.sourcePublisher,
        year: row.sourceYear,
        url: row.sourceUrl,
      }),
      evidence: depthEvidenceLabel({
        sourceClass: row.sourceClass,
        disputed: row.status === "disputed",
      }),
    }));

    // ── Anatomy ──────────────────────────────────────────────────────────
    //
    // THE ANATOMY ARRIVES IN ITS OWN MIGRATION, AND THE READER MUST NOT
    // WAIT FOR IT.
    //
    // The three words -- label, label_zh, what_it_does -- are added by
    // gus-247. The reader ships with gus-246. So on a database where
    // gus-247 has not been applied, the query below would fail on the
    // missing column and the WHOLE route would return 500 -- taking the
    // other four sections down with it.
    //
    // That is not acceptable: the four sections that ARE ready must
    // render. So the query asks first whether the columns are there,
    // and if they are not, it reads the geometry only and renders the
    // markers without their words.
    //
    // The check is one cheap query on information_schema, and it is
    // made once per request rather than per row.
    const anatomyHasWords = await hasAnatomyWordColumns(db);
    // The Phase C columns are ASKED FOR, not assumed. See
    // `hasIllustrationColumns`: a missing column must not take the
    // reader's route down.
    const anatomyHasIllustration = await hasIllustrationColumns(db);
    // PHASE D. The same reasoning: on a database where migration 0075
    // has not been applied, the practice section is simply empty.
    const practiceTableExists = await hasPracticeNotesTable(db);

    const anatomyRows = await db
      .select({
        id: dishAnatomyParts.id,
        number: dishAnatomyParts.number,
        componentRef: dishAnatomyParts.componentRef,
        ...(anatomyHasWords ? { label: dishAnatomyParts.label } : {}),
        ...(anatomyHasWords ? { labelZh: dishAnatomyParts.labelZh } : {}),
        ...(anatomyHasWords ? { whatItDoes: dishAnatomyParts.whatItDoes } : {}),
        xPct: dishAnatomyParts.xPct,
        yPct: dishAnatomyParts.yPct,
        citationId: dishAnatomyParts.citationId,
        mediaId: dishAnatomyParts.mediaId,
        ...(anatomyHasIllustration
          ? { reviewState: dishAnatomyParts.reviewState }
          : {}),
        ...(anatomyHasIllustration
          ? { assetVersion: dishAnatomyParts.assetVersion }
          : {}),
      })
      .from(dishAnatomyParts)
      .where(eq(dishAnatomyParts.dishId, dishId))
      .orderBy(asc(dishAnatomyParts.number));

    // When the illustration job table is present, look up the dish's
    // currently approved drawing (`approved_media_id`, newest approval
    // first). That explicit approval always wins over older plates.
    const approvedJobRows = anatomyHasIllustration
      ? await db
          .select({ approvedMediaId: anatomyIllustrationJobs.approvedMediaId })
          .from(anatomyIllustrationJobs)
          .where(
            and(
              eq(anatomyIllustrationJobs.dishId, dishId),
              isNotNull(anatomyIllustrationJobs.approvedMediaId),
            ),
          )
          .orderBy(
            desc(anatomyIllustrationJobs.updatedAt),
            desc(anatomyIllustrationJobs.id),
          )
          .limit(1)
      : [];
    const approvedMediaId = approvedJobRows[0]?.approvedMediaId ?? null;

    // The anatomy drawing is ONE media row that the parts hang off.
    const mediaIds = [
      ...new Set([
        ...anatomyRows.map((r) => r.mediaId),
        ...(approvedMediaId ? [approvedMediaId] : []),
      ]),
    ];
    const mediaRows = mediaIds.length
      ? await db
          .select({
            id: media.id,
            storageKey: media.storageKey,
            mimeType: media.mimeType,
            width: media.width,
            height: media.height,
            altText: media.altText,
            credit: media.credit,
            license: media.license,
            ...(anatomyHasIllustration
              ? { assetVersion: media.assetVersion }
              : {}),
            ...(anatomyHasIllustration
              ? { scopeCaption: media.scopeCaption }
              : {}),
            ...(anatomyHasIllustration ? { provenance: media.provenance } : {}),
            ...(anatomyHasIllustration
              ? { isAiIllustration: media.isAiIllustration }
              : {}),
          })
          .from(media)
          .where(inArray(media.id, mediaIds))
          // THE ORDER IS EXPLICIT, and that is the point.
          //
          // The drawing used to be `mediaRows[0]` -- the FIRST row of
          // an unordered query. With one drawing per dish that is
          // harmless. With an AI illustration approved alongside a
          // hand-authored drawing it is NOT: the reader would get a
          // different picture depending on the query plan, and the
          // markers would belong to the other one.
          //
          // So the drawing is chosen DELIBERATELY:
          //
          //   1. an AI illustration that is APPROVED wins, because the
          //      approval is an explicit editorial decision;
          //   2. otherwise the OLDEST drawing wins, so the hand-
          //      authored one keeps serving and the approval of an
          //      illustration is what changes it.
          //
          // The tie-break is the media id, so the order is total and
          // the same dish always resolves to the same picture.
          .orderBy(asc(media.uploadedAt), asc(media.id))
      : [];

    // The part's citation. `dish_anatomy_parts.citation_id` holds ONE
    // citation, not a list -- a part that needs two sources carries the
    // one that supports it.
    const citationIds = [
      ...new Set(
        anatomyRows.map((r) => r.citationId).filter((c): c is string => !!c),
      ),
    ];
    const citationRows = citationIds.length
      ? await db
          .select({
            id: citations.id,
            sourceId: citations.sourceId,
            title: sources.title,
            publisher: sources.publisher,
            year: sources.year,
            url: sources.url,
            sourceClass: sources.sourceClass,
          })
          .from(citations)
          .innerJoin(sources, eq(citations.sourceId, sources.id))
          .where(inArray(citations.id, citationIds))
      : [];
    const citationById = new Map(citationRows.map((c) => [c.id, c]));

    // THE DRAWING THE READER SEES.
    //
    // 1. If an editorial approval exists in `anatomy_illustration_jobs`,
    //    its `approved_media_id` wins (so replacing an existing plate
    //    actually serves the new plate instead of the oldest one).
    // 2. Otherwise fall back to `mediaRows[0]` (oldest uploadedAt, id),
    //    preserving hand-authored drawings with no job row.
    const approvedMedia = approvedMediaId
      ? (mediaRows.find((m) => m.id === approvedMediaId) ?? null)
      : null;
    const readerMedia = approvedMedia ?? mediaRows[0] ?? null;

    // ── the parts that may be shown ──────────────────────────────────
    //
    // A part is shown when it belongs to `readerMedia` AND is confirmed
    // against it. Three things can exclude a part:
    //
    //   - `media_id !== readerMedia.id` -- belongs to a different plate;
    //   - `review_state = 'needs_review'` -- the picture was replaced
    //     and this part was never re-checked;
    //   - `asset_version` does not match the picture's -- this part WAS
    //     confirmed, but against a DIFFERENT picture.
    //
    // A part with NO `asset_version` on `readerMedia` is shown: it was
    // confirmed by the editorial process that hand-authored the drawing.
    const readerAssetVersion =
      anatomyHasIllustration && readerMedia
        ? ((readerMedia as { assetVersion?: string | null }).assetVersion ??
          null)
        : null;

    const visibleRows = anatomyRows.filter((row) => {
      if (readerMedia && row.mediaId !== readerMedia.id) return false;
      if (!anatomyHasIllustration) return true;
      const r = row as {
        reviewState?: string | null;
        assetVersion?: string | null;
      };
      // Flagged for re-confirmation: NOT shown.
      if (r.reviewState === "needs_review") return false;
      // Confirmed against a different picture: NOT shown.
      if (
        r.assetVersion &&
        readerAssetVersion &&
        r.assetVersion !== readerAssetVersion
      ) {
        return false;
      }
      return true;
    });

    const anatomy = {
      media: readerMedia
        ? {
            url: mediaPublicUrl(readerMedia.storageKey),
            mimeType: readerMedia.mimeType,
            width: readerMedia.width,
            height: readerMedia.height,
            altText: readerMedia.altText,
            // A generated picture's credit names the generator.
            credit: (readerMedia as { isAiIllustration?: boolean })
              .isAiIllustration
              ? null
              : readerMedia.credit,
            license: readerMedia.license,
            // The AI-ILLUSTRATION PROVENANCE.
            //
            // The reader is told, VISIBLY, that the picture is an
            // AI-generated illustration and not a photograph or a
            // hand-authored drawing. The explorer renders it in the
            // "Image & scope" dialog.
            //
            // It is omitted entirely -- not `null` -- for a picture
            // that is not an AI illustration, so the web side can test
            // for its presence rather than for a flag.
            ...(anatomyHasIllustration &&
            (readerMedia as { isAiIllustration?: boolean }).isAiIllustration
              ? {
                  // The tool, the model and the generation date are
                  // production metadata. They stay in the admin routes: a
                  // public response is public whether a page prints it or not.
                  aiIllustration: {
                    scopeCaption:
                      (readerMedia as { scopeCaption?: string | null })
                        .scopeCaption ?? null,
                  },
                }
              : {}),
          }
        : null,
      parts: visibleRows.map((row) => {
        const c = row.citationId ? citationById.get(row.citationId) : undefined;
        return {
          id: row.id,
          number: row.number,
          componentRef: row.componentRef,
          // The three words are null on a database where gus-247 has not
          // been applied. That is not an error: the reader renders the
          // marker's number and its geometry, and the words arrive with
          // the anatomy migration.
          label: anatomyHasWords ? (row.label ?? null) : null,
          labelZh: anatomyHasWords ? (row.labelZh ?? null) : null,
          whatItDoes: anatomyHasWords ? (row.whatItDoes ?? null) : null,
          xPct: Number(row.xPct),
          yPct: Number(row.yPct),
          citation: c
            ? readerCitation({
                title: c.title,
                publisher: c.publisher,
                year: c.year,
                url: c.url,
              })
            : null,
          evidence: c
            ? depthEvidenceLabel({ sourceClass: c.sourceClass })
            : "unverified",
        };
      }),
    };

    // PHASE D. The practice notes.
    //
    // They come back EMPTY when the table is not there -- which is
    // what the route did before Phase D, so a database that has not
    // run migration 0075 yet serves every reader exactly as it did.
    const practiceNotes = practiceTableExists
      ? await readPracticeNotes(db, dishId)
      : [];

    return {
      dish: { id: dishId, slug },
      culture,
      venues: { today: venuesToday, history: venuesHistory },
      nameTrail,
      stories,
      anatomy,
      practice: {
        notes: practiceNotes,
      },
    };
  });
}
