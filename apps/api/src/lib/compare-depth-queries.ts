import {
  db,
  dishAnatomyParts,
  dishCultureItems,
  dishCultureItemTranslations,
  dishJourneyBeats,
  dishJourneyMovements,
  dishLineages,
  dishRelations,
  dishVenues,
  dishVenueTranslations,
  lineages,
  relationTypes,
  sources,
} from "@gustale/db";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  asStringArray,
  CLASSIFICATION_RELATIONS,
  type CompareAnatomyPart,
  type CompareCitation,
  type CompareCultureItem,
  type CompareJourneyBeat,
  type CompareJourneyMovement,
  type CompareLineageEntry,
  type CompareRelationEntry,
  type CompareVenue,
  readerCitation,
} from "./compare-types.js";
import { depthEvidenceLabel } from "./depth-tier.js";

export async function loadCompareCulture(dishIds: string[]) {
  // ── Culture ───────────────────────────────────────────────────────
  const cultureRows = await db
    .select({
      id: dishCultureItems.id,
      dishId: dishCultureItems.dishId,
      kind: dishCultureItems.kind,
      placeLabel: dishCultureItems.placeLabel,
      periodLabel: dishCultureItems.periodLabel,
      label: dishCultureItems.label,
      scopeNote: dishCultureItems.scopeNote,
      confidence: dishCultureItems.confidence,
      sourceId: dishCultureItems.sourceId,
      sourceTitle: sources.title,
      sourcePublisher: sources.publisher,
      sourceYear: sources.year,
      sourceUrl: sources.url,
      sourceClass: sources.sourceClass,
    })
    .from(dishCultureItems)
    .innerJoin(sources, eq(dishCultureItems.sourceId, sources.id))
    .where(inArray(dishCultureItems.dishId, dishIds))
    .orderBy(asc(dishCultureItems.createdAt));

  // The English translation wins over the base row's text — the same
  // rule the depth route uses.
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
        inArray(dishCultureItems.dishId, dishIds),
        eq(dishCultureItemTranslations.locale, "en"),
      ),
    );
  const cultureTranslationById = new Map(
    cultureTranslations.map((t) => [t.cultureItemId, t]),
  );

  const cultureByDish = new Map<string, CompareCultureItem[]>();
  const cultureSourceByDish = new Map<string, Set<string>>();
  for (const row of cultureRows) {
    const tr = cultureTranslationById.get(row.id);
    const item: CompareCultureItem = {
      id: row.id,
      kind: row.kind,
      placeLabel: row.placeLabel,
      periodLabel: row.periodLabel,
      label: tr?.label ?? row.label,
      scopeNote: tr?.scopeNote ?? row.scopeNote,
      confidence: row.confidence,
      citation: readerCitation({
        title: row.sourceTitle,
        publisher: row.sourcePublisher,
        year: row.sourceYear,
        url: row.sourceUrl,
        sourceClass: row.sourceClass,
      }),
      evidence: depthEvidenceLabel({ sourceClass: row.sourceClass }),
    };
    const list = cultureByDish.get(row.dishId) ?? [];
    list.push(item);
    cultureByDish.set(row.dishId, list);
    const sourceSet = cultureSourceByDish.get(row.dishId) ?? new Set<string>();
    sourceSet.add(row.sourceId);
    cultureSourceByDish.set(row.dishId, sourceSet);
  }

  return {
    cultureRows,
    cultureTranslationById,
    cultureByDish,
    cultureSourceByDish,
  };
}

export async function loadCompareVenues(dishIds: string[]) {
  // ── Venues ────────────────────────────────────────────────────────
  //
  // THE STORED `confidence` COLUMN IS NOT SELECTED, AND THAT IS
  // DELIBERATE.
  //
  // `dish_venues.confidence` was added by migration gus-246, and that
  // migration EARLY-RETURNS when the database does not carry the
  // dish `chongqing-hot-pot` -- which is the case for the CI-shaped
  // fixture database. So a CI-shaped database has the depth tables
  // but NOT this column, and a `.select({ confidence:
  // dishVenues.confidence })` is a PARSE-TIME reference to a column
  // that does not exist there: the query fails at parse time, not at
  // row time, and the route answers 500 for every comparison.
  //
  // It would be a false memory of the schema to read a column that
  // only some databases have.
  //
  // And it would be a false answer. The house rule (see
  // `apps/api/src/lib/depth-tier.ts`) is that the badge the reader
  // sees is COMPUTED from the source's class -- S1/S2 is Documented,
  // S3-S5 is Likely, S6/S7 is Unverified -- not read from a stored
  // column. The stored column is the editor's word; the computed
  // tier is the reader's checkable fact, and the computed tier is
  // what this route already reports as `evidence`.
  //
  // So the venue's `confidence` IS its computed evidence tier, and
  // the stored column is not consulted at all. One definition, one
  // vocabulary, and no schema dependency that only some databases
  // satisfy.
  const venueRows = await db
    .select({
      id: dishVenues.id,
      dishId: dishVenues.dishId,
      name: dishVenues.name,
      nameGloss: dishVenues.nameGloss,
      placeLabel: dishVenues.placeLabel,
      role: dishVenues.role,
      yearsLabel: dishVenues.yearsLabel,
      status: dishVenues.status,
      statusCheckedAt: dishVenues.statusCheckedAt,
      sourceId: dishVenues.sourceId,
      sourceTitle: sources.title,
      sourcePublisher: sources.publisher,
      sourceYear: sources.year,
      sourceUrl: sources.url,
      sourceClass: sources.sourceClass,
    })
    .from(dishVenues)
    .innerJoin(sources, eq(dishVenues.sourceId, sources.id))
    .where(inArray(dishVenues.dishId, dishIds))
    .orderBy(asc(dishVenues.createdAt));

  const venueTranslations = await db
    .select({
      venueId: dishVenueTranslations.venueId,
      name: dishVenueTranslations.name,
    })
    .from(dishVenueTranslations)
    .innerJoin(dishVenues, eq(dishVenueTranslations.venueId, dishVenues.id))
    .where(
      and(
        inArray(dishVenues.dishId, dishIds),
        eq(dishVenueTranslations.locale, "en"),
      ),
    );
  const venueTranslationById = new Map(
    venueTranslations.map((t) => [t.venueId, t]),
  );

  const venuesByDish = new Map<string, CompareVenue[]>();
  for (const row of venueRows) {
    const tr = venueTranslationById.get(row.id);
    const venue: CompareVenue = {
      id: row.id,
      name: tr?.name ?? row.name,
      nameGloss: row.nameGloss,
      placeLabel: row.placeLabel,
      role: row.role,
      yearsLabel: row.yearsLabel,
      status: row.status,
      statusCheckedAt:
        row.statusCheckedAt instanceof Date
          ? row.statusCheckedAt.toISOString()
          : (row.statusCheckedAt ?? null),
      // The venue's confidence IS its computed evidence tier -- see
      // the note above the venue SELECT for why the stored column is
      // neither selected nor consulted.
      confidence: depthEvidenceLabel({ sourceClass: row.sourceClass }),
      citation: readerCitation({
        title: row.sourceTitle,
        publisher: row.sourcePublisher,
        year: row.sourceYear,
        url: row.sourceUrl,
        sourceClass: row.sourceClass,
      }),
      evidence: depthEvidenceLabel({ sourceClass: row.sourceClass }),
    };
    const list = venuesByDish.get(row.dishId) ?? [];
    list.push(venue);
    venuesByDish.set(row.dishId, list);
  }

  return venuesByDish;
}

export async function loadCompareJourney(dishIds: string[]) {
  // ── Journey ───────────────────────────────────────────────────────
  //
  // A journey beat IS a chapter: it has a sequence, a place, a date
  // label and a label that explains the chapter. The date AS
  // DISPLAYED is `date_label` ("1810", "c. 1810", "1930s") — the
  // source's own precision — and `year_approx` stays the machine
  // anchor. The reader gets the displayed one.
  const beatRows = await db
    .select({
      id: dishJourneyBeats.id,
      dishId: dishJourneyBeats.dishId,
      sequence: dishJourneyBeats.sequence,
      placeName: dishJourneyBeats.placeName,
      label: dishJourneyBeats.label,
      title: dishJourneyBeats.title,
      dateLabel: dishJourneyBeats.dateLabel,
      yearApprox: dishJourneyBeats.yearApprox,
      scopeNote: dishJourneyBeats.scopeNote,
      confidence: dishJourneyBeats.confidence,
      sourceId: dishJourneyBeats.sourceId,
      sourceTitle: sources.title,
      sourcePublisher: sources.publisher,
      sourceYear: sources.year,
      sourceUrl: sources.url,
      sourceClass: sources.sourceClass,
    })
    .from(dishJourneyBeats)
    .leftJoin(sources, eq(dishJourneyBeats.sourceId, sources.id))
    .where(inArray(dishJourneyBeats.dishId, dishIds))
    .orderBy(asc(dishJourneyBeats.sequence), asc(dishJourneyBeats.id));

  // A movement is a TRAVEL between two beats of the same dish: it
  // names the route, not a place. `from_beat_id` and `to_beat_id`
  // point at the two chapters it connects.
  const movementRows = await db
    .select({
      id: dishJourneyMovements.id,
      dishId: dishJourneyMovements.dishId,
      label: dishJourneyMovements.label,
      confidence: dishJourneyMovements.confidence,
      sourceId: dishJourneyMovements.sourceId,
      sourceTitle: sources.title,
      sourcePublisher: sources.publisher,
      sourceYear: sources.year,
      sourceUrl: sources.url,
      sourceClass: sources.sourceClass,
    })
    .from(dishJourneyMovements)
    .leftJoin(sources, eq(dishJourneyMovements.sourceId, sources.id))
    .where(inArray(dishJourneyMovements.dishId, dishIds))
    .orderBy(asc(dishJourneyMovements.id));

  const beatsByDish = new Map<string, CompareJourneyBeat[]>();
  for (const row of beatRows) {
    const beat: CompareJourneyBeat = {
      id: row.id,
      sequence: row.sequence,
      placeName: row.placeName,
      label: row.label,
      title: row.title,
      dateLabel: row.dateLabel,
      yearApprox: row.yearApprox,
      scopeNote: row.scopeNote,
      confidence: row.confidence,
      citation: row.sourceId
        ? readerCitation({
            title: row.sourceTitle,
            publisher: row.sourcePublisher,
            year: row.sourceYear,
            url: row.sourceUrl,
            sourceClass: row.sourceClass,
          })
        : null,
      evidence: row.sourceId
        ? depthEvidenceLabel({ sourceClass: row.sourceClass })
        : null,
    };
    const list = beatsByDish.get(row.dishId) ?? [];
    list.push(beat);
    beatsByDish.set(row.dishId, list);
  }

  const movementsByDish = new Map<string, CompareJourneyMovement[]>();
  for (const row of movementRows) {
    const movement: CompareJourneyMovement = {
      id: row.id,
      label: row.label,
      confidence: row.confidence,
      citation: row.sourceId
        ? readerCitation({
            title: row.sourceTitle,
            publisher: row.sourcePublisher,
            year: row.sourceYear,
            url: row.sourceUrl,
            sourceClass: row.sourceClass,
          })
        : null,
      evidence: row.sourceId
        ? depthEvidenceLabel({ sourceClass: row.sourceClass })
        : null,
    };
    const list = movementsByDish.get(row.dishId) ?? [];
    list.push(movement);
    movementsByDish.set(row.dishId, list);
  }

  return { beatsByDish, movementsByDish };
}

export async function loadCompareAnatomy(dishIds: string[]) {
  // ── Anatomy ───────────────────────────────────────────────────────
  //
  // The anatomy's own words live in columns a migration added, and a
  // database that has not had that migration applied has them NULL.
  // The depth route asks information_schema first for exactly this
  // reason — a query that names a missing column takes the whole
  // route down. This route does the same.
  const anatomyHasWords = await db
    .execute(sql`
      SELECT COUNT(*)::int AS n FROM information_schema.columns
       WHERE table_name = 'dish_anatomy_parts'
         AND column_name IN ('label', 'what_it_does')
    `)
    .then((r) => {
      const rows = r as unknown as Array<{ n: number }>;
      return (rows[0]?.n ?? 0) === 2;
    });

  //
  // THE WORD COLUMNS ARE SELECTED ONLY WHEN THEY EXIST.
  //
  // The probe above decides whether to ASK for them; it is not
  // enough to null the values out afterwards. Naming a column that
  // the database does not have is a PARSE-TIME failure: Postgres
  // rejects the statement before it reads a single row, so the whole
  // route answers 500 -- including the culture, the ingredients, the
  // lineage, everything that IS ready. This is the same trap the
  // depth route documents, and the same remedy: the select spreads
  // the word columns in only when the probe found them.
  const anatomyRows = await db
    .select({
      id: dishAnatomyParts.id,
      dishId: dishAnatomyParts.dishId,
      number: dishAnatomyParts.number,
      componentRef: dishAnatomyParts.componentRef,
      ...(anatomyHasWords ? { label: dishAnatomyParts.label } : {}),
      ...(anatomyHasWords ? { whatItDoes: dishAnatomyParts.whatItDoes } : {}),
      xPct: dishAnatomyParts.xPct,
      yPct: dishAnatomyParts.yPct,
    })
    .from(dishAnatomyParts)
    .where(inArray(dishAnatomyParts.dishId, dishIds))
    .orderBy(asc(dishAnatomyParts.number));

  const anatomyByDish = new Map<string, CompareAnatomyPart[]>();
  for (const row of anatomyRows) {
    const part: CompareAnatomyPart = {
      id: row.id,
      number: row.number,
      // The word columns are not in the select at all on a database
      // that does not have them, so the read has to be guarded too.
      label: anatomyHasWords
        ? ((row as { label?: string | null }).label ?? null)
        : null,
      whatItDoes: anatomyHasWords
        ? ((row as { whatItDoes?: string | null }).whatItDoes ?? null)
        : null,
      xPct: Number(row.xPct),
      yPct: Number(row.yPct),
    };
    const list = anatomyByDish.get(row.dishId) ?? [];
    list.push(part);
    anatomyByDish.set(row.dishId, list);
  }

  return anatomyByDish;
}

export async function loadCompareLineages(
  dishIds: string[],
  dishAId: string,
  dishBId: string,
  cultureSourceByDish: Map<string, Set<string>>,
) {
  // ── Lineages ──────────────────────────────────────────────────────
  const lineageRows = await db
    .select({
      dishId: dishLineages.dishId,
      lineageId: dishLineages.lineageId,
      lineageSlug: lineages.slug,
      lineageName: lineages.name,
      lineageShortDescription: lineages.shortDescription,
      role: dishLineages.role,
      confidenceLevel: dishLineages.confidenceLevel,
      changedElements: dishLineages.changedElements,
      explanation: dishLineages.explanation,
    })
    .from(dishLineages)
    .innerJoin(lineages, eq(dishLineages.lineageId, lineages.id))
    .where(inArray(dishLineages.dishId, dishIds))
    .orderBy(asc(lineages.name));

  const lineageByDish = new Map<string, typeof lineageRows>();
  for (const row of lineageRows) {
    const list = lineageByDish.get(row.dishId) ?? [];
    list.push(row);
    lineageByDish.set(row.dishId, list);
  }

  // A lineage row has no source id, so its CITATION comes from the
  // source that backs the culture/venue rows of the same dish. The
  // editorial claim and its evidence travel together through a
  // bundle, so the source that supports the dish's claims is the
  // source that supports the lineage row. When there is no such
  // source, the claim is returned WITHOUT a badge rather than with a
  // borrowed one.
  const sourceIdByDish = new Map<string, string | null>();
  for (const [dishId, sourceIds] of cultureSourceByDish) {
    const first = [...sourceIds][0] ?? null;
    sourceIdByDish.set(dishId, first);
  }

  const citationRowsForLineages = [...sourceIdByDish.values()].filter(
    (id): id is string => !!id,
  );
  const lineageSourceRows = citationRowsForLineages.length
    ? await db
        .select({
          id: sources.id,
          title: sources.title,
          publisher: sources.publisher,
          year: sources.year,
          url: sources.url,
          sourceClass: sources.sourceClass,
        })
        .from(sources)
        .where(inArray(sources.id, citationRowsForLineages))
    : [];
  const lineageSourceById = new Map(lineageSourceRows.map((s) => [s.id, s]));

  const lineageByConcept = new Map<string, CompareLineageEntry>();

  const conceptsA = lineageByDish.get(dishAId) ?? [];
  const conceptsB = lineageByDish.get(dishBId) ?? [];
  const conceptsBById = new Map(conceptsB.map((l) => [l.lineageId, l]));

  // The citation is built PER SIDE, from that side's own sources.
  // Building one citation for the entry and printing it under both
  // claims would mean showing A's source as evidence for a claim
  // only B made.
  const citationFor = (
    dishId: string,
  ): {
    citation: CompareCitation | null;
    evidence: string | null;
  } => {
    const sourceId = sourceIdByDish.get(dishId) ?? null;
    const src = sourceId ? lineageSourceById.get(sourceId) : undefined;
    return {
      citation: src
        ? readerCitation({
            title: src.title,
            publisher: src.publisher,
            year: src.year,
            url: src.url,
            sourceClass: src.sourceClass,
          })
        : null,
      evidence: src
        ? depthEvidenceLabel({ sourceClass: src.sourceClass })
        : null,
    };
  };

  const citationA = citationFor(dishAId);
  const citationB = citationFor(dishBId);

  for (const la of conceptsA) {
    const lb = conceptsBById.get(la.lineageId);

    // A concept that ONLY one side has is not a comparison. It
    // says nothing about how the two dishes relate, and letting it
    // into the verdict buckets would let a dish's private ancestry
    // decide the verdict for a pair it has no claim about -- and
    // then swapping the two dishes could change the answer.
    //
    // So an entry exists only when BOTH sides are on the concept.
    if (!lb) continue;

    lineageByConcept.set(la.lineageId, {
      lineageSlug: la.lineageSlug,
      lineageName: la.lineageName,
      lineageShortDescription: la.lineageShortDescription,
      roleA: la.role,
      confidenceA: la.confidenceLevel,
      changedElementsA: asStringArray(la.changedElements),
      explanationA: la.explanation,
      roleB: lb.role,
      confidenceB: lb.confidenceLevel,
      changedElementsB: asStringArray(lb.changedElements),
      explanationB: lb.explanation,
      citationA: citationA.citation,
      evidenceA: citationA.evidence,
      citationB: citationB.citation,
      evidenceB: citationB.evidence,
    });
  }

  return lineageByConcept;
}

export async function loadCompareRelations(
  dishIds: string[],
  dishAId: string,
  dishBId: string,
) {
  // ── Relations ─────────────────────────────────────────────────────
  const relationRows = await db
    .select({
      fromDishId: dishRelations.fromDishId,
      toDishId: dishRelations.toDishId,
      relationType: dishRelations.relationType,
      relationName: relationTypes.name,
      reason: dishRelations.reason,
      isSymmetric: dishRelations.isSymmetric,
      strength: dishRelations.strength,
      status: dishRelations.status,
    })
    .from(dishRelations)
    .leftJoin(relationTypes, eq(dishRelations.relationTypeId, relationTypes.id))
    .where(
      and(
        inArray(dishRelations.fromDishId, dishIds),
        inArray(dishRelations.toDishId, dishIds),
      ),
    );

  const relations: CompareRelationEntry[] = [];
  for (const row of relationRows) {
    // A relation between A and B in either direction counts, and the
    // payload is always A→B oriented.
    const isAB =
      (row.fromDishId === dishAId && row.toDishId === dishBId) ||
      (row.fromDishId === dishBId && row.toDishId === dishAId);
    if (!isAB) continue;
    // A quarantined relation is excluded from the public view
    // everywhere else in the app, so it is excluded here too.
    if (row.status === "quarantined") continue;

    // The direction is reported, not flattened.
    //
    // The schema allows a relation of a type in either direction
    // between the same pair, so "A influenced B" and "B influenced A"
    // can both come back. The payload used to drop the endpoints, so
    // the two arrived as two identical-looking rows -- and the UI
    // keyed on the relation type, so React saw a duplicate key and
    // the reader could not tell which dish influenced which.
    //
    // The direction is "a" when the row starts at A. For a
    // SYMMETRIC relation there is no direction to report, and both
    // orientations would be the same fact, so it is always "a" and
    // the row is emitted once.
    const direction: "a" | "b" =
      row.isSymmetric || row.fromDishId === dishAId ? "a" : "b";

    relations.push({
      relationType: row.relationType,
      relationName: row.relationName,
      reason: row.reason,
      isSymmetric: row.isSymmetric,
      strength: row.strength,
      classification: CLASSIFICATION_RELATIONS.has(row.relationType),
      direction,
      // The id carries the direction, so the two directions of one
      // relation type get DIFFERENT keys, and it carries the type,
      // so one fact is not rendered twice under two names.
      id: `${row.relationType}:${direction}`,
    });
  }

  // A symmetric relation is ONE fact, so it is emitted once however
  // many rows happen to describe it.
  const seenRelationIds = new Set<string>();
  const dedupedRelations = relations.filter((rel) => {
    if (rel.isSymmetric) {
      if (seenRelationIds.has(rel.id)) return false;
      seenRelationIds.add(rel.id);
    }
    return true;
  });

  relations.length = 0;
  relations.push(...dedupedRelations);
  relations.sort(
    (x, y) =>
      x.relationType.localeCompare(y.relationType) ||
      x.direction.localeCompare(y.direction),
  );
  return relations;
}
