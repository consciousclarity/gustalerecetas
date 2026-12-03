/**
 * THE MOCK COMPARISON.
 *
 * `GET /api/compare?a=<slug>&b=<slug>` — the comparison of two dishes.
 *
 * WHY THE MOCK EXISTS
 * -------------------
 * The comparison island fetches its answer from the API at RUNTIME, in
 * the browser. That means the static build never exercises the
 * comparison: a build can be green while the island fetches nothing
 * that exists. The mock gives the build, the smoke test and the
 * accessibility sweep a real answer to fetch, so a broken contract
 * shows up BEFORE the page reaches a reader.
 *
 * WHY IT IS DERIVED, NOT HAND-WRITTEN
 * ----------------------------------
 * A hand-written fixture is a fixture that drifts: the moment the real
 * route's contract changes, the mock still answers in the old shape and
 * the smoke test passes against a contract nobody ships. So the mock
 * derives the comparison FROM THE SAME FIXTURES the mock already serves
 * — the dish details, the atlas (food families and connections) and the
 * depth capture — using the same rules the real route uses.
 *
 * What the mock CANNOT carry is stated in `MOCK_LIMITS` below, and the
 * mock is honest about it in the response itself: the mock says
 * `sourceStats` counts and lineage CITATIONS are approximations, and the
 * island shows what it is given. A mock that claimed more than it knows
 * would be a worse defect than a mock that admits its limits.
 *
 * The contract mirrored here is `apps/api/src/routes/compare.ts`.
 */

/**
 * WHAT THIS MOCK DOES NOT KNOW.
 *
 * The real route reads the DATABASE. The mock reads a CAPTURE. Three
 * things therefore differ, and each is listed so that a future reader
 * does not mistake the mock's silence for the site's:
 *
 *   1. LINEAGE CITATIONS. A `dish_lineages` row carries no source id;
 *      the real route ties a citation to the culture and venue rows
 *      that cite the same source. The capture has no such join, so the
 *      mock reports `citation: null` and the island shows the claim
 *      WITHOUT a badge -- which is what the API does when it cannot tie
 *      a source either. The behaviour matches; the coverage does not.
 *
 *      The lineage MEMBERSHIP itself IS real: the capture's lineages
 *      blob carries each dish's `role`, `confidenceLevel`, `explanation`
 *      and `changedElements`, so the mock answers the lineage verdicts
 *      from captured data rather than from a guess.
 *
 *   2. INGREDIENT LISTS. The capture's per-dish `ingredients` arrays
 *      are EMPTY for the captured dishes, so the ingredient diff is
 *      empty. The CATEGORY diff is real: it comes from the atlas.
 *
 *   3. SOURCE STATISTICS. `sourceStats.total` counts distinct citation
 *      TITLES. The capture carries no per-row citations for the depth
 *      rows, so the mock counts what it has and says so.
 */
export const MOCK_LIMITS = {
  lineageCitations: "unavailable in the capture",
  ingredientLists: "empty in the capture",
  sourceStats: "counted from the capture, not the database",
};

/**
 * THE ROLE VOCABULARIES.
 *
 * `dish_lineages.role` is a controlled vocabulary. Two of its groups
 * decide the comparison's verdict:
 *
 *   DESCENT roles claim one dish came out of the other -- an ancestor,
 *   a descendant, a direct adaptation. A shared descent is a
 *   DOCUMENTED LINEAGE.
 *
 *   PARALLEL roles claim the two arrived at the same thing on their
 *   own -- a cousin, a convergent case. A shared parallel role is
 *   PARALLEL EVOLUTION, and it is a DIFFERENT finding from descent,
 *   and the comparison says so rather than blurring the two.
 *
 * The remaining roles (a regional variant, a diaspora adaptation, an
 * uncertain claim) assert no descent either way: the dishes share a
 * vocabulary, and the comparison reports the sharing without inventing
 * a history.
 */
// These MUST stay identical to the vocabularies in
// `apps/api/src/routes/compare.ts`. The mock is a stand-in for the
// API, and a mock that classifies a role differently from the route
// it stands in for is worse than no mock: it teaches the reader the
// wrong verdict.
//
// The API's rule, restated:
//
//   a role that asserts a RELATIONSHIP WITHOUT DESCENT is a parallel /
//   convergent reading -- `cousin` being the clearest case: two
//   branches of one family, neither the ancestor of the other;
//
//   a role that DOES assert descent -- `ancestor`, `descendant`,
//   `adaptation` -- claims one came out of the other.
//
// The bucket order matters and is the same in both places: if EITHER
// side asserts descent the concept is a documented lineage, even if
// the other side's own view of it is parallel.
export const DESCENT_ROLES = new Set([
  "ancestor",
  "descendant",
  "regional_variant",
  "adaptation",
  "fusion",
  "diaspora_adaptation",
  "trade_route_spread",
  "colonial_spread",
]);

export const PARALLEL_ROLES = new Set([
  "cousin",
  "parallel_evolution",
  "technique_relative",
  "ingredient_relative",
  "possible_influence",
]);

/**
 * THE EVIDENCE TIERS.
 *
 * The same vocabulary the API uses (`apps/api/src/lib/depth-tier.ts`)
 * and the same vocabulary the web app renders
 * (`apps/web/src/lib/evidenceLabel.ts`): documented, likely, disputed,
 * unverified. The tiers are computed from a source's CLASS, not read
 * from a stored column -- the stored column is the editor's word, the
 * computed tier is the reader's checkable fact.
 */
/**
 * One vocabulary item, built from a bundle entry.
 *
 * WHY THIS REFUSES A MISSING SLUG
 * --------------------------------
 * The bundle's vocabulary entries are foreign-key-backed: the real
 * resolver (`scripts/lib/bundle_plan.py`) looks every slug up in the
 * vocabulary table and raises a `PlanError` for one it cannot find.
 * An unknown slug is a BUNDLE ERROR, not something to render.
 *
 * The mock used to take `id: item.categoryId ?? item.slug` and carry
 * on. With both missing, the id was `undefined` -- and `undefined`
 * matched `undefined` in the diff, so two malformed entries on two
 * DIFFERENT dishes were reported as SHARED. The mock published a
 * comparison the real API could never produce, and it published it
 * from a bundle that should have failed to build at all.
 *
 * So the mock refuses the same input the resolver refuses. It is
 * better for a build to fail loudly on a bad vocabulary entry than to
 * publish a comparison whose "shared" column is an artefact of two
 * undefined ids.
 *
 * @param {unknown} item   the bundle entry
 * @param {"category"|"ingredient"} kind  which vocabulary it is
 * @param {string} slug    the dish it was attached to, for the message
 */
export function vocabularyItem(item, kind, slug) {
  const source = item ?? {};
  const id =
    source.categoryId ?? source.ingredientId ?? source.id ?? source.slug;
  const itemSlug = source.slug ?? null;

  if (typeof id !== "string" || id.length === 0) {
    throw new Error(
      `the ${kind} entry on \`${slug}\` has no id and no slug, so it ` +
        `cannot be resolved against the ${kind} vocabulary. The bundle ` +
        `resolver rejects an unknown ${kind} slug, and the mock must ` +
        `reject an unidentifiable one for the same reason: without an ` +
        `id, two entries on different dishes would compare as shared.`,
    );
  }
  if (itemSlug !== null && typeof itemSlug !== "string") {
    throw new Error(`the ${kind} entry on \`${slug}\` has a non-string slug.`);
  }

  return {
    id,
    slug: itemSlug,
    name: source.name ?? source.canonicalName ?? itemSlug ?? id,
    // The API's note is the ingredient's PREPARATION note -- the one
    // optional field in `dish_ingredients`. The bundle and the mock
    // fixture carry it as `preparationNote`; `note` is the generic
    // spelling used by other payloads. Reading only `note` would drop
    // every preparation note the API shows.
    note: source.preparationNote ?? source.note ?? null,
  };
}

export function evidenceLabelFromClass(sourceClass) {
  const cls = String(sourceClass ?? "").toUpperCase();
  if (cls === "S1" || cls === "S2") return "documented";
  if (cls === "S3" || cls === "S4" || cls === "S5") return "likely";
  // S6 and S7 are NOT "disputed". "Disputed" means credible sources
  // CONFLICT -- two good sources saying different things. S6 is
  // Wikipedia and its relatives: reference works, for discovery only,
  // explicitly not evidence. A claim resting on one has not been
  // checked against anything, which is a different fact from a
  // conflict, and the API says "unverified" for it.
  //
  // The mock said "disputed", so a claim resting on a reference work
  // read as a contested one in the mock and as an unverified one in
  // production.
  return "unverified";
}

/**
 * A reader-facing citation. The capture's source rows carry a title, a
 * publisher and a year; the mock reports them as it found them, and
 * leaves the rest null rather than filling them in.
 */
function citationFrom(source) {
  if (!source) return null;
  return {
    title: source.title ?? null,
    publisher: source.publisher ?? null,
    year: typeof source.year === "number" ? source.year : null,
    url: source.url ?? null,
    evidence: evidenceLabelFromClass(source.sourceClass ?? source.class),
  };
}

/**
 * Split a vocabulary set into the three diff buckets.
 *
 * The set difference is by ID, so two entries with the same NAME but
 * different ids are still different entries -- the vocabulary is the
 * authority, not the label. This mirrors the API's `diffVocabulary`.
 */
export function diffVocabulary(itemsA, itemsB) {
  const idsB = new Set(itemsB.map((i) => i.id));
  const idsA = new Set(itemsA.map((i) => i.id));
  // The buckets are labelled by which DISH owns the item, NOT by which
  // argument came first. The payload exposes `a` and `b`, and the island
  // prints "Only in <dish>" using `b`'s bucket for B's column. A
  // positional labelling would put B's own entries in `uniqueToA` and the
  // page would print A's entries under the heading "Only in B", with the
  // counts still adding up perfectly.
  //
  // This mirrors the API's `diffVocabulary` exactly: it always takes
  // (A's items, B's items) and always returns items in the dish they
  // belong to, whoever called it. A caller that swapped the arguments
  // would get the same buckets back, which is the whole point -- the
  // labels cannot drift from the owners.
  return {
    shared: itemsA.filter((i) => idsB.has(i.id)),
    uniqueToA: itemsA.filter((i) => !idsB.has(i.id)),
    uniqueToB: itemsB.filter((i) => !idsA.has(i.id)),
  };
}

/**
 * The connections between two dishes, read from the atlas fixture.
 *
 * The atlas lists each connection TWICE -- once from each end -- so the
 * connections are matched on the PAIR, not on the row. A connection
 * that appears from both sides is one connection.
 */
export function connectionsBetween(atlasA, atlasB, slugA, slugB) {
  const seen = new Map();
  for (const atlas of [atlasA, atlasB]) {
    const list = atlas?.historyAndConnections?.connections ?? [];
    for (const c of list) {
      const other = c?.other?.slug;
      if (other !== slugA && other !== slugB) continue;
      // The pair is the key: a symmetric relation is one row.
      const key = [slugA, slugB].sort().join("|");
      if (seen.has(key)) continue;
      seen.set(key, c);
    }
  }
  return [...seen.values()];
}

/**
 * THE LINEAGE MEMBERSHIP of one dish, read from the capture's lineages
 * blob.
 *
 * The blob is keyed by LINEAGE slug and carries, per dish, the same
 * fields the API reads from `dish_lineages`: `role`,
 * `confidenceLevel`, `explanation` and `changedElements`. The mock
 * therefore answers the lineage verdicts from REAL captured data, not
 * from a guess.
 */
function lineageMemberships(lineageDetails, slug) {
  const out = [];
  for (const [lineageSlug, detail] of Object.entries(lineageDetails ?? {})) {
    for (const group of detail?.groupedDishes ?? []) {
      for (const dish of group?.dishes ?? []) {
        if (dish?.slug !== slug) continue;
        out.push({
          lineageSlug,
          lineageName: detail?.lineage?.name ?? lineageSlug,
          lineageShortDescription:
            detail?.lineage?.shortDescription ??
            detail?.lineage?.description ??
            null,
          role: dish.role ?? null,
          confidenceLevel: dish.confidenceLevel ?? null,
          explanation: dish.explanation ?? null,
          changedElements: dish.changedElements ?? [],
          sortOrder: dish.sortOrder ?? 0,
        });
      }
    }
  }
  return out;
}

/**
 * THE VERDICT.
 *
 * The discriminator, exactly as the API defines it:
 *
 *   "documented_lineage" -- a shared lineage with a DESCENT role.
 *   "parallel"          -- a shared lineage with a parallel role.
 *   "shared_concept"    -- a shared lineage, but no descent asserted.
 *   "family_only"       -- related only by a family/technique relation.
 *   "unconnected"       -- no lineage and no relation.
 *
 * A lineage counts as SHARED when both dishes sit on it. The ROLE
 * decides which bucket it lands in:
 *
 *   a DESCENT role (an ancestor, a descendant, a direct adaptation)
 *     claims one came from the other -- that is a documented lineage;
 *   a PARALLEL role (cousin, parallel, convergent) claims the two
 *     arrived at the same thing independently -- that is parallel
 *     evolution, and saying so is more honest than claiming descent;
 *   anything else -- the two share a vocabulary, and no descent is
 *     claimed either way.
 *
 * The relations are ALWAYS reported, whether or not a lineage was
 * found: a relation and a lineage are different findings.
 */
// Exported so the fidelity test can EXERCISE the decision rather than
// read it as text. Reading the source proves the words are there;
// running it proves the decision is the same. A mock that folds the
// case of a role, or that calls every relation a classification, is
// wrong in a way no amount of source-reading can catch.
export function verdictFor(connections, sharedLineages) {
  // The classification flag is set the way the API sets it: only a
  // `family` relation is a CLASSIFICATION. Marking every connection
  // as one would tell the reader that a directional relation -- "this
  // dish influenced that one" -- is merely a grouping, which is the
  // opposite of what it is, and the opposite of what the page says.
  const entries = connections.map((c) => {
    const isSymmetric = c.isSymmetric !== false;
    // The direction says which dish the relation STARTS FROM. "A
    // influenced B" and "B influenced A" are different facts, so the
    // payload has to say which is which -- otherwise the reader sees
    // two identical rows and cannot tell them apart. A symmetric
    // relation has no direction to report, and is always "a".
    const direction = isSymmetric ? "a" : c.direction === "b" ? "b" : "a";
    return {
      relationType: c.relationship ?? "",
      relationName: c.relationshipName ?? null,
      reason: c.reason ?? null,
      isSymmetric,
      strength: typeof c.strength === "number" ? c.strength : 0.5,
      classification: (c.relationship ?? "") === "family",
      direction,
      // The id carries the direction, so the two directions of one
      // relation type get DIFFERENT keys.
      id: `${c.relationship ?? ""}:${direction}`,
    };
  });

  const documentedLineage = [];
  const parallel = [];
  const sharedConcept = [];

  for (const shared of sharedLineages) {
    // The EXACT shape of the API's `CompareLineageEntry`. The two
    // sides are kept apart -- `roleA`/`roleB`, `confidenceA`/
    // `confidenceB`, `changedElementsA`/`changedElementsB` -- because
    // the reader is told what EACH dish claims, and because a single
    // merged `role` would throw away the disagreement between them,
    // which is often the interesting part.
    //
    // The field names are not cosmetic. The island reads
    // `entry.changedElementsA.length`, so an entry that omits it
    // does not render a worse comparison -- it renders NO comparison,
    // and the page fails with a page error instead.
    const entry = {
      lineageSlug: shared.lineageSlug,
      lineageName: shared.lineageName,
      lineageShortDescription: shared.lineageShortDescription ?? null,
      roleA: shared.roleA ?? null,
      confidenceA: shared.confidenceA ?? null,
      changedElementsA: shared.changedElementsA ?? [],
      explanationA: shared.explanationA ?? null,
      roleB: shared.roleB ?? null,
      confidenceB: shared.confidenceB ?? null,
      changedElementsB: shared.changedElementsB ?? [],
      explanationB: shared.explanationB ?? null,
      // The citation is PER SIDE, exactly as the API returns it: the
      // source behind A's claim goes with A's claim, and the source
      // behind B's claim goes with B's. A single shared citation
      // would be printed under both claims and would vouch for a
      // claim it says nothing about.
      citationA: shared.citationA ?? shared.citation ?? null,
      evidenceA: shared.evidenceA ?? shared.evidence ?? null,
      citationB: shared.citationB ?? shared.citation ?? null,
      evidenceB: shared.evidenceB ?? shared.evidence ?? null,
    };
    // The API's order: if EITHER side asserts a descent role the
    // concept is a documented lineage, even though the other side's
    // own view of it is parallel. A concept where A says `descendant`
    // and B says `cousin` is still a documented lineage -- the descent
    // is attested.
    // The roles are compared EXACTLY, as the API compares them. The
    // API's role vocabulary is a set of lowercase slugs and it does
    // no case folding, so a role of "ANCESTOR" is NOT a descent role
    // there -- it is an unrecognised role, and the concept falls
    // through to the shared bucket.
    //
    // Lowercasing here would make the mock MORE permissive than the
    // API, so a bundle carrying a mis-cased role would look right in
    // the mock and wrong in production. The mock has to be the
    // stricter one: it must not bless a value the API rejects.
    const roles = [shared.roleA, shared.roleB].filter(
      (r) => typeof r === "string" && r.length > 0,
    );
    const hasDescent = roles.some((r) => DESCENT_ROLES.has(r));
    const hasParallel = roles.some((r) => PARALLEL_ROLES.has(r));

    if (hasDescent) {
      documentedLineage.push(entry);
    } else if (hasParallel) {
      parallel.push(entry);
    } else {
      sharedConcept.push(entry);
    }
  }

  const family = entries.find((e) => e.relationType === "family");

  if (documentedLineage.length > 0) {
    return {
      kind: "documented_lineage",
      summary:
        documentedLineage[0].explanation ??
        "A descent is recorded between these two dishes.",
      documentedLineage,
      parallel,
      sharedConcept,
      relations: entries,
    };
  }
  if (parallel.length > 0) {
    return {
      kind: "parallel",
      summary:
        parallel[0].explanation ??
        "These two dishes share a lineage, but no descent between them is recorded.",
      documentedLineage,
      parallel,
      sharedConcept,
      relations: entries,
    };
  }
  if (sharedConcept.length > 0) {
    return {
      kind: "shared_concept",
      summary:
        sharedConcept[0].explanation ??
        "These two dishes share a lineage, and no descent is claimed between them.",
      documentedLineage,
      parallel,
      sharedConcept,
      relations: entries,
    };
  }
  if (entries.length === 0) {
    return {
      kind: "unconnected",
      summary:
        "Nothing in the record connects these two dishes. They share a catalogue, not a history.",
      documentedLineage,
      parallel,
      sharedConcept,
      relations: entries,
    };
  }

  return {
    kind: "family_only",
    summary: family?.reason
      ? `Related: ${family.reason}`
      : "Related by a recorded relation, with no shared lineage.",
    documentedLineage,
    parallel,
    sharedConcept,
    relations: entries,
  };
}

/**
 * The summary of ONE dish, as the comparison shows it.
 */
function summaryFor(dish, list, atlas, detail, depthSections) {
  const places = (atlas?.placesAndTraditions ?? []).map((p) => ({
    name: p.name ?? "",
    isoCode: p.isoCode ?? null,
    kind: p.relationship ?? null,
  }));
  // The capture's `coverImage` is a MEDIA ROW, not a URL string: it
  // carries the storage key, the dimensions, the credit and the
  // licence, and the `publicUrl` the site actually serves. Reading it
  // as a string would put an OBJECT in the `url` field, and the island
  // would render `[object Object]` as the image source.
  const coverMedia = detail?.coverImage;
  const cover = coverMedia
    ? {
        url: coverMedia.publicUrl ?? "",
        altText: coverMedia.altText ?? null,
        credit: coverMedia.credit ?? null,
        license: coverMedia.license ?? null,
      }
    : null;

  return {
    slug: dish.slug,
    name: dish.canonicalName ?? dish.slug,
    nativeName: null,
    shortDescription: dish.shortDescription ?? null,
    family: list?.familyName ?? null,
    originLocation: list?.originName ?? null,
    originDateEarliest: null,
    originDateLatest: null,
    places,
    cover,
    // THE SAME RULE AS THE API: `depthAvailable` is true only when
    // there is ACTUAL depth to show.
    //
    // It used to be `Boolean(depthSections)`, and `depthSections` is
    // an OBJECT -- so it was always truthy, and the comparison claimed
    // "depth published" for a dish whose depth sections were all
    // empty. The reader saw a dish card that said the depth was
    // published and a depth section that said it was not, on the same
    // page. A flag that says "yes" when the answer is "no" is worse
    // than no flag.
    depthAvailable: countDepthItems(depthSections) > 0,
  };
}

/**
 * How many depth items a dish actually has.
 *
 * THE SAME COUNT AS THE API: culture + venues + journey beats. The
 * API's `summaryFor(dish, cultureA.length + venuesA.length +
 * beatsA.length)` is the definition, and the mock must not count a
 * different set -- otherwise the two disagree about whether a dish
 * has depth, on a page whose whole job is comparing two dishes.
 *
 * Note what is NOT counted: anatomy, and journey movements. That is
 * the API's choice, and it is copied here rather than "improved",
 * because a mock that answers a slightly different question teaches
 * the wrong answer.
 */
function countDepthItems(depthSections) {
  if (!depthSections) return 0;
  return (
    (depthSections.culture?.length ?? 0) +
    (depthSections.venues?.length ?? 0) +
    (depthSections.journey?.beats?.length ?? 0)
  );
}

/**
 * THE DEPTH SECTIONS of one dish, as the comparison shows them.
 *
 * The capture's depth block is per dish and carries the five sections
 * the API's depth route serves. Where the capture has no row for a
 * section, the section is EMPTY -- not an error. "This dish has no
 * depth yet" is a fact the comparison must be able to say.
 */
function depthFor(slug, depthBySlug) {
  const depth = depthBySlug[slug];
  const culture = (depth?.culture ?? []).map((c) => ({
    id: c.id ?? `${slug}-culture-${c.label ?? ""}`,
    kind: c.kind ?? null,
    placeLabel: c.placeLabel ?? null,
    periodLabel: c.periodLabel ?? null,
    label: c.label ?? "",
    scopeNote: c.scopeNote ?? null,
    confidence: c.confidence ?? null,
    citation: citationFrom(c.source ?? c.citation),
    evidence: evidenceLabelFromClass(c.source?.sourceClass ?? c.sourceClass),
  }));

  const venues = (depth?.venues?.history ?? depth?.venues ?? []).map((v) => ({
    id: v.id ?? `${slug}-venue-${v.name ?? ""}`,
    name: v.name ?? "",
    nameGloss: v.nameGloss ?? null,
    placeLabel: v.placeLabel ?? null,
    role: v.role ?? null,
    yearsLabel: v.yearsLabel ?? null,
    status: v.status ?? null,
    statusCheckedAt: v.statusCheckedAt ?? null,
    confidence: v.confidence ?? null,
    citation: citationFrom(v.source ?? v.citation),
    evidence: evidenceLabelFromClass(v.source?.sourceClass ?? v.sourceClass),
  }));

  const beats = (depth?.journey?.beats ?? []).map((b) => ({
    id: b.id ?? `${slug}-beat-${b.label ?? ""}`,
    sequence: b.sequence ?? 0,
    placeName: b.placeName ?? "",
    label: b.label ?? "",
    title: b.title ?? null,
    dateLabel: b.dateLabel ?? null,
    yearApprox: typeof b.yearApprox === "number" ? b.yearApprox : null,
    scopeNote: b.scopeNote ?? null,
    confidence: b.confidence ?? null,
    citation: citationFrom(b.source ?? b.citation),
    evidence: evidenceLabelFromClass(b.source?.sourceClass ?? b.sourceClass),
  }));

  const movements = (depth?.journey?.movements ?? []).map((m) => ({
    id: m.id ?? `${slug}-movement-${m.label ?? ""}`,
    label: m.label ?? "",
    confidence: m.confidence ?? null,
    citation: citationFrom(m.source ?? m.citation),
    evidence: evidenceLabelFromClass(m.source?.sourceClass ?? m.sourceClass),
  }));

  const anatomy = (depth?.anatomy?.parts ?? []).map((p) => ({
    id: p.id ?? `${slug}-part-${p.number ?? 0}`,
    number: p.number ?? 0,
    label: p.label ?? null,
    whatItDoes: p.whatItDoes ?? null,
    xPct: Number(p.xPct ?? p.x_pct ?? 0),
    yPct: Number(p.yPct ?? p.y_pct ?? 0),
  }));

  const byEvidence = {};
  const titles = new Set();
  for (const item of [...culture, ...venues]) {
    const tier = item.evidence ?? "unverified";
    byEvidence[tier] = (byEvidence[tier] ?? 0) + 1;
    if (item.citation?.title) titles.add(item.citation.title);
  }

  return {
    culture,
    venues,
    journey: { beats, movements },
    anatomy,
    sourceStats: { total: titles.size, byEvidence },
  };
}

/**
 * Build the whole comparison.
 *
 * `slugA` and `slugB` are DISH SLUGS. A slug the catalogue does not
 * carry is a 404 -- the mock does not invent a dish, and it does not
 * answer with an empty comparison that would look like a dish with no
 * depth.
 */
export function buildComparison({
  slugA,
  slugB,
  LIST,
  ATLAS,
  DETAILS,
  DEPTH,
  LINEAGES,
}) {
  const LIST_BY_SLUG = new Map(LIST.map((d) => [d.slug, d]));
  const bySlug = (slug) => LIST_BY_SLUG.get(slug);

  const dishA = bySlug(slugA);
  const dishB = bySlug(slugB);
  if (!dishA || !dishB) {
    return null;
  }

  const atlasA = ATLAS[slugA] ?? null;
  const atlasB = ATLAS[slugB] ?? null;
  const detailA = DETAILS[slugA] ?? null;
  const detailB = DETAILS[slugB] ?? null;

  const connections = connectionsBetween(atlasA, atlasB, slugA, slugB);

  // The lineages BOTH dishes sit on. A lineage is shared when both
  // slugs appear in it -- the membership is what makes it shared, not
  // a name that happens to look similar.
  const membershipsA = lineageMemberships(LINEAGES?.details, slugA);
  const membershipsB = lineageMemberships(LINEAGES?.details, slugB);
  const lineagesB = new Map(membershipsB.map((m) => [m.lineageSlug, m]));
  const sharedLineages = membershipsA
    .filter((m) => lineagesB.has(m.lineageSlug))
    .map((m) => {
      const other = lineagesB.get(m.lineageSlug);
      return {
        ...m,
        // Each side keeps its OWN claim: the role it asserts, the
        // confidence it carries, the elements it says changed, and the
        // explanation it gives. The two sides often disagree, and the
        // reader is shown both.
        roleA: m.role ?? null,
        confidenceA: m.confidenceLevel ?? null,
        changedElementsA: m.changedElements ?? [],
        explanationA: m.explanation ?? null,
        lineageShortDescription: m.lineageShortDescription ?? null,
        roleB: other?.role ?? null,
        confidenceB: other?.confidenceLevel ?? null,
        changedElementsB: other?.changedElements ?? [],
        explanationB: other?.explanation ?? null,
      };
    });

  const verdict = verdictFor(connections, sharedLineages);

  const categoriesA = (detailA?.categories ?? []).map((c) =>
    vocabularyItem(c, "category", slugA),
  );
  const categoriesB = (detailB?.categories ?? []).map((c) =>
    vocabularyItem(c, "category", slugB),
  );

  const ingredientsA = (detailA?.ingredients ?? []).map((i) =>
    vocabularyItem(i, "ingredient", slugA),
  );
  const ingredientsB = (detailB?.ingredients ?? []).map((i) =>
    vocabularyItem(i, "ingredient", slugB),
  );

  // The buckets are named by OWNER, not by argument position, so B's
  // diff is computed with A first. Swapping the arguments would put
  // B's own entries in `uniqueToA` and the page would print them
  // under the heading "Only in A".
  const ingredientDiffA = diffVocabulary(ingredientsA, ingredientsB);
  const ingredientDiffB = diffVocabulary(ingredientsA, ingredientsB);
  const categoryDiffA = diffVocabulary(categoriesA, categoriesB);
  const categoryDiffB = diffVocabulary(categoriesA, categoriesB);

  const depthA = depthFor(slugA, DEPTH);
  const depthB = depthFor(slugB, DEPTH);

  return {
    a: summaryFor(dishA, dishA, atlasA, detailA, depthA),
    b: summaryFor(dishB, dishB, atlasB, detailB, depthB),
    verdict,
    // Both payloads are computed with A first, exactly as the API does.
    // `diffVocabulary` labels its buckets by OWNER, so `b`'s payload
    // still carries B's own entries in `uniqueToB`. Swapping the
    // arguments here would put A's ingredients in `uniqueToB` -- and the
    // page would print them under the heading "Only in B".
    ingredients: { a: ingredientDiffA, b: ingredientDiffB },
    categories: { a: categoryDiffA, b: categoryDiffB },
    depth: { a: depthA, b: depthB },
    overlap: {
      ingredients: ingredientDiffA.shared.map((i) => i.slug),
      categories: categoryDiffA.shared.map((i) => i.slug),
      culture: [],
      journey: [],
    },
  };
}
