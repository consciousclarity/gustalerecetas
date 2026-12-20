import {
  db,
  dishes,
  dishJourneyBeats,
  dishJourneyGaps,
  dishJourneyMovements,
  dishLineages,
  dishNames,
  lineages,
  sources,
} from "@gustale/db";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { httpError } from "../errors.js";
import { slugParamSchema } from "../lib/dish-helpers.js";
import {
  isVisibleBeat,
  visibleBeatFilter,
} from "../lib/legacy-chapter-filter.js";

export function registerDishJourneyRoute(app: FastifyInstance): void {
  // GET /api/dishes/:slug/journey — ordered journey beats + optional sources.
  // Empty beats → 200 { beats: [] } (UI hides the section). Unknown slug → 404.
  app.get("/api/dishes/:slug/journey", async (request) => {
    const { slug } = slugParamSchema.parse(request.params);

    const src = await db
      .select({ id: dishes.id, status: dishes.status })
      .from(dishes)
      .where(eq(dishes.slug, slug))
      .limit(1);
    if (src.length === 0 || !src[0] || src[0].status !== "published") {
      throw httpError(404, "not_found", "Dish not found");
    }
    const dishId = src[0].id;

    const beatRows = await db
      .select({
        id: dishJourneyBeats.id,
        sequence: dishJourneyBeats.sequence,
        placeName: dishJourneyBeats.placeName,
        lat: dishJourneyBeats.lat,
        lng: dishJourneyBeats.lng,
        yearApprox: dishJourneyBeats.yearApprox,
        label: dishJourneyBeats.label,
        confidence: dishJourneyBeats.confidence,
        title: dishJourneyBeats.title,
        dateLabel: dishJourneyBeats.dateLabel,
        datePrecision: dishJourneyBeats.datePrecision,
        evidenceKind: dishJourneyBeats.evidenceKind,
        locator: dishJourneyBeats.locator,
        authors: dishJourneyBeats.authors,
        placeRole: dishJourneyBeats.placeRole,
        scopeNote: dishJourneyBeats.scopeNote,
        bounds: dishJourneyBeats.bounds,
        regions: dishJourneyBeats.regions,
        sourceId: sources.id,
        sourceTitle: sources.title,
        sourceUrl: sources.url,
        sourceCitationText: sources.citationText,
        sourceYear: sources.year,
        sourceReliability: sources.reliability,
        // The source CLASS (S1 primary ... S6 reference/Wikipedia). The
        // web needs it to apply the G2 rule (a reference work is not a
        // source) in the mock and snapshot builds, which do not go
        // through this API.
        sourceClass: sources.sourceClass,
      })
      .from(dishJourneyBeats)
      .leftJoin(sources, eq(dishJourneyBeats.sourceId, sources.id))
      .where(
        and(
          eq(dishJourneyBeats.dishId, dishId),
          // The legacy-chapter filter (GUS-243). A beat with no source
          // is a claim nobody has checked, and it does not go on a
          // public page. The count of what was withheld is returned
          // alongside, so the page can say the history is still being
          // researched instead of implying the dish had none.
          visibleBeatFilter(),
        ),
      )
      .orderBy(asc(dishJourneyBeats.sequence));

    // How many beats this dish has that the filter withheld. Counted
    // separately so the empty state can be honest about the gap.
    //
    // This counts everything the VISIBILITY RULE withheld, not just the
    // beats with no source: under `source_and_locator` a beat with a
    // Wikipedia source and no locator is withheld too. Counting only
    // the source-less beats would under-report the gap — on the live
    // data most withheld beats are the S6 ones.
    const allBeatRows = await db
      .select({
        id: dishJourneyBeats.id,
        sourceId: dishJourneyBeats.sourceId,
        locator: dishJourneyBeats.locator,
        sourceClass: sources.sourceClass,
      })
      .from(dishJourneyBeats)
      .leftJoin(sources, eq(dishJourneyBeats.sourceId, sources.id))
      .where(eq(dishJourneyBeats.dishId, dishId));

    const withheldCount = allBeatRows.filter((b) => !isVisibleBeat(b)).length;

    // ── Source-supported transmission edges (GUS-238) ──────────────────
    // A movement is returned ONLY when a row exists, and a row exists
    // ONLY when a historical record supports the claim. Chapter order
    // and map proximity never produce one.
    const movementRows = await db
      .select({
        id: dishJourneyMovements.id,
        fromBeatId: dishJourneyMovements.fromBeatId,
        toBeatId: dishJourneyMovements.toBeatId,
        label: dishJourneyMovements.label,
        confidence: dishJourneyMovements.confidence,
        sourceId: sources.id,
        sourceTitle: sources.title,
        sourceUrl: sources.url,
        sourceCitationText: sources.citationText,
        sourceYear: sources.year,
        sourceReliability: sources.reliability,
      })
      .from(dishJourneyMovements)
      .leftJoin(sources, eq(dishJourneyMovements.sourceId, sources.id))
      .where(eq(dishJourneyMovements.dishId, dishId));

    const lineageRows = await db
      .select({
        slug: lineages.slug,
        name: lineages.name,
        shortDescription: lineages.shortDescription,
        longDescription: lineages.longDescription,
        conceptSummary: lineages.conceptSummary,
        originSummary: lineages.originSummary,
        lineageConfidence: lineages.confidenceLevel,
        uncertaintyNote: lineages.uncertaintyNote,
        culturalPracticeNote: lineages.culturalPracticeNote,
        role: dishLineages.role,
        roleExplanation: dishLineages.explanation,
        changedElements: dishLineages.changedElements,
        sortOrder: dishLineages.sortOrder,
      })
      .from(dishLineages)
      .innerJoin(lineages, eq(dishLineages.lineageId, lineages.id))
      .where(eq(dishLineages.dishId, dishId))
      .orderBy(desc(dishLineages.sortOrder), asc(lineages.name));

    // Related published dishes in each lineage. These are real, published
    // members — not a curated list and not the current dish itself.
    // The dish's display name lives in `dish_names` (one row per
    // language), so the English primary name is joined for the label.
    const relatedDishRows = lineageRows.length
      ? await db
          .select({
            lineageSlug: lineages.slug,
            dishSlug: dishes.slug,
            dishName: dishNames.name,
            dishId: dishes.id,
          })
          .from(dishLineages)
          .innerJoin(lineages, eq(dishLineages.lineageId, lineages.id))
          .innerJoin(dishes, eq(dishLineages.dishId, dishes.id))
          .leftJoin(
            dishNames,
            and(
              eq(dishNames.dishId, dishes.id),
              eq(dishNames.language, "en"),
              eq(dishNames.isPrimary, true),
            ),
          )
          .where(
            and(
              inArray(
                lineages.slug,
                lineageRows.map((l) => l.slug),
              ),
              eq(dishes.status, "published"),
            ),
          )
      : [];

    // ── The gap line ───────────────────────────────────────────────────
    //
    // §4.6 asks the History section for a "What the records don't show
    // yet" box, and the box has three parts: the gap itself, "Searched:
    // ‹where› (‹when›)." and "Add a source →".
    //
    // `dish_journey_gaps` holds exactly that -- `gap`, `lookedWhere`,
    // `lookedWhen`, `contributionUrl` -- and NOTHING read it. So the
    // table existed and the page could not show the line.
    //
    // ONLY THE OPEN AND CONTRIBUTED GAPS ARE RETURNED. A CLOSED GAP IS
    // A GAP THAT WAS FILLED, and showing a filled gap as a hole in the
    // record would be wrong.
    const gapRows = await db
      .select({
        gap: dishJourneyGaps.gap,
        lookedWhere: dishJourneyGaps.lookedWhere,
        lookedWhen: dishJourneyGaps.lookedWhen,
        contributionUrl: dishJourneyGaps.contributionUrl,
        status: dishJourneyGaps.status,
      })
      .from(dishJourneyGaps)
      .where(
        and(
          eq(dishJourneyGaps.dishId, dishId),
          inArray(dishJourneyGaps.status, ["open", "contributed"]),
        ),
      )
      .orderBy(asc(dishJourneyGaps.createdAt))
      .limit(1);

    return {
      slug,
      // A dish with no chapters is a RESEARCH GAP, not a fetch failure.
      // The two must be distinguishable: "we have not verified a
      // chronology" is an editorial statement, "the API is down" is not.
      //
      // The status is computed from the VISIBLE beats. A dish whose
      // every beat was withheld by the legacy-chapter filter has no
      // published history, and the page must say so — which is what
      // `withheld` is for.
      status: beatRows.length > 0 ? ("history" as const) : ("gap" as const),
      // How many chapters exist but are not published. The page says
      // "N chapters are still being researched" rather than implying
      // the dish had no history at all.
      withheld: withheldCount,
      // The gap line, when there is one to show.
      //
      // `lookedWhen` is a DATE, and the page prints it as the year it
      // falls in -- the site says when the search happened, and a year
      // is the precision a reader can act on.
      gap: gapRows[0]
        ? {
            gap: gapRows[0].gap,
            lookedWhere: gapRows[0].lookedWhere,
            lookedWhen: gapRows[0].lookedWhen,
            contributionUrl: gapRows[0].contributionUrl,
          }
        : null,
      beats: beatRows.map((b) => ({
        id: b.id,
        sequence: b.sequence,
        placeName: b.placeName,
        lat: b.lat,
        lng: b.lng,
        yearApprox: b.yearApprox,
        label: b.label,
        confidence: b.confidence,
        title: b.title,
        dateLabel: b.dateLabel,
        datePrecision: b.datePrecision,
        evidenceKind: b.evidenceKind,
        locator: b.locator,
        authors: b.authors,
        placeRole: b.placeRole,
        scopeNote: b.scopeNote,
        bounds: (b.bounds as number[] | null) ?? [],
        regions: (b.regions as string[] | null) ?? [],
        source: b.sourceId
          ? {
              id: b.sourceId,
              title: b.sourceTitle,
              url: b.sourceUrl,
              citationText: b.sourceCitationText,
              year: b.sourceYear,
              reliability: b.sourceReliability,
              sourceClass: b.sourceClass,
            }
          : null,
      })),
      movements: movementRows.map((m) => ({
        id: m.id,
        fromBeatId: m.fromBeatId,
        toBeatId: m.toBeatId,
        label: m.label,
        confidence: m.confidence,
        source: m.sourceId
          ? {
              id: m.sourceId,
              title: m.sourceTitle,
              url: m.sourceUrl,
              citationText: m.sourceCitationText,
              year: m.sourceYear,
              reliability: m.sourceReliability,
            }
          : null,
      })),
      lineages: lineageRows.map((l) => ({
        slug: l.slug,
        name: l.name,
        shortDescription: l.shortDescription,
        longDescription: l.longDescription,
        conceptSummary: l.conceptSummary,
        originSummary: l.originSummary,
        confidenceLevel: l.lineageConfidence,
        uncertaintyNote: l.uncertaintyNote,
        culturalPracticeNote: l.culturalPracticeNote,
        role: l.role,
        roleExplanation: l.roleExplanation,
        changedElements: (l.changedElements as string[] | null) ?? [],
        sortOrder: l.sortOrder,
        relatedDishes: relatedDishRows
          .filter((r) => r.lineageSlug === l.slug && r.dishId !== dishId)
          .map((r) => ({
            slug: r.dishSlug,
            // Fall back to the canonical name when the dish has no English
            // primary name row, so a related-dish link is never blank.
            name: r.dishName ?? r.dishSlug,
            isCurrent: false,
          })),
      })),
    };
  });
}
