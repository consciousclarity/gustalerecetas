import {
  categories,
  citations,
  db,
  descriptionSentences,
  descriptionSentenceTranslations,
  dishCategories,
  dishes,
  dishIngredients,
  dishNames,
  dishPreparations,
  dishTags,
  dishVariants,
  geoEntities,
  ingredients,
  media,
  mediaAttachments,
  preparationMethods,
  preparationMethodTranslations,
  sources,
  statements,
  tags,
  users,
} from "@gustale/db";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { httpError } from "../errors.js";
import { isArchivalScan } from "../lib/archival-scan.js";
import {
  listDishSlugRedirects,
  probeDivergenceCapabilities,
  readDishDivergence,
  resolveDishSlugRedirect,
} from "../lib/dish-divergence.js";
import {
  bumpViewCount,
  extractLatLng,
  mapVariantsToUrls,
  pickPublicUrl,
  slugParamSchema,
} from "../lib/dish-helpers.js";
import {
  probeSpectrumCapabilities,
  readDishSpectrum,
  readIngredientComponentsMap,
} from "../lib/dish-spectrum.js";
import {
  fetchVocabularyLabels,
  resolveLocale,
} from "../lib/vocabulary-labels.js";

export function registerDishDetailRoute(app: FastifyInstance): void {
  // List all active 1-hop DB-backed dish slug redirects (migration 0077).
  app.get("/api/redirects/dishes", async () => {
    const caps = await probeDivergenceCapabilities();
    const redirects = await listDishSlugRedirects(caps);
    return { redirects };
  });

  // Get one dish by slug (with variants, ingredients, translations,
  // preparations, sources, media, origin geometry, editors)
  app.get("/api/dishes/:slug", async (request, reply) => {
    const { slug } = slugParamSchema.parse(request.params);
    const query = request.query as { language?: string };
    const language = query.language ?? "en";
    // The locale for the vocabulary labels. `language` is what the
    // caller asked for; `locale` is the one we can actually serve, and
    // it falls back to English - the ADR's "English fallback with
    // notice", which the client shows when `locale` is not `language`.
    const locale = resolveLocale(language);

    const divergenceCaps = await probeDivergenceCapabilities();

    const baseSelect = {
      id: dishes.id,
      canonicalName: dishes.canonicalName,
      slug: dishes.slug,
      shortDescription: dishes.shortDescription,
      longDescription: dishes.longDescription,
      originGeoId: dishes.originGeoId,
      originLocation: dishes.originLocation,
      originDateEarliest: dishes.originDateEarliest,
      originDateLatest: dishes.originDateLatest,
      status: dishes.status,
      contentType: dishes.contentType,
      poolABatch: dishes.poolABatch,
      viewCount: dishes.viewCount,
      editCount: dishes.editCount,
      contributorCount: dishes.contributorCount,
      createdAt: dishes.createdAt,
      updatedAt: dishes.updatedAt,
      createdBy: dishes.createdBy,
      lastEditedBy: dishes.lastEditedBy,
    };

    const dish = divergenceCaps.hasDishDivergenceColumns
      ? await db
          .select({
            ...baseSelect,
            divergenceTier: dishes.divergenceTier,
            entityRole: dishes.entityRole,
            modelingPattern: dishes.modelingPattern,
            disambiguationSummary: dishes.disambiguationSummary,
            divergenceEvidenceStatus: dishes.divergenceEvidenceStatus,
          })
          .from(dishes)
          .where(eq(dishes.slug, slug))
          .limit(1)
      : (
          await db
            .select(baseSelect)
            .from(dishes)
            .where(eq(dishes.slug, slug))
            .limit(1)
        ).map((row) => ({
          ...row,
          divergenceTier: null,
          entityRole: "CANONICAL" as const,
          modelingPattern: null,
          disambiguationSummary: null,
          divergenceEvidenceStatus: "unevidenced" as const,
        }));

    const dishRow = dish[0];

    // A1: missing, draft, or archived slugs check DB-backed 1-hop redirects
    // before returning 404.
    if (dishRow?.status !== "published") {
      const redirect = await resolveDishSlugRedirect(slug, divergenceCaps);
      if (redirect) {
        const qs = query.language
          ? `?language=${encodeURIComponent(query.language)}`
          : "";
        return reply
          .code(redirect.httpStatus)
          .header("location", `/api/dishes/${redirect.toSlug}${qs}`)
          .send({
            redirect: true,
            fromSlug: redirect.fromSlug,
            toSlug: redirect.toSlug,
            httpStatus: redirect.httpStatus,
            reason: redirect.reason,
          });
      }
      throw httpError(404, "not_found", "Dish not found");
    }

    // Fire-and-forget: bump view count after the read.
    bumpViewCount(dishRow.id);

    const spectrumCaps = await probeSpectrumCapabilities();

    // ADR-003 layer 2 — the dish's names.
    //
    // The PRIMARY name for the requested locale is the canonical name
    // for that locale, so it wins over the legacy dish_translations
    // name, which ADR-002 deprecates in favour of this table.
    //
    // All the names come back too, not just the primary: a dish can
    // have several names in one language (an endonym and a
    // romanization), and the UI shows the alternatives.
    const names = spectrumCaps.hasDishNameRegion
      ? await db
          .select({
            language: dishNames.language,
            script: dishNames.script,
            name: dishNames.name,
            kind: dishNames.kind,
            isPrimary: dishNames.isPrimary,
            regionLabel: dishNames.regionLabel,
          })
          .from(dishNames)
          .where(eq(dishNames.dishId, dishRow.id))
      : (
          await db
            .select({
              language: dishNames.language,
              script: dishNames.script,
              name: dishNames.name,
              kind: dishNames.kind,
              isPrimary: dishNames.isPrimary,
            })
            .from(dishNames)
            .where(eq(dishNames.dishId, dishRow.id))
        ).map((n) => ({ ...n, regionLabel: null as string | null }));

    // The languages the dish has a name in. Computed ONCE and used
    // for both `availableNameLanguages` and `availableLanguages`.
    const nameLanguages = [...new Set(names.map((n) => n.language))].sort();

    const namesForLocale = names.filter((n) => n.language === locale);
    const primaryName =
      namesForLocale.find((n) => n.isPrimary) ?? namesForLocale[0] ?? null;

    // Variants
    const variants = await db
      .select()
      .from(dishVariants)
      .where(eq(dishVariants.parentDishId, dishRow.id));

    // Ingredients
    const dishIngsRaw = spectrumCaps.hasIngredientRole
      ? await db
          .select({
            ingredientId: dishIngredients.ingredientId,
            position: dishIngredients.position,
            quantity: dishIngredients.quantity,
            unit: dishIngredients.unit,
            isOptional: dishIngredients.isOptional,
            role: dishIngredients.role,
            regionalScope: dishIngredients.regionalScope,
            preparationNote: dishIngredients.preparationNote,
            name: ingredients.canonicalName,
            slug: ingredients.slug,
            category: ingredients.category,
          })
          .from(dishIngredients)
          .innerJoin(
            ingredients,
            eq(dishIngredients.ingredientId, ingredients.id),
          )
          .where(eq(dishIngredients.dishId, dishRow.id))
          .orderBy(dishIngredients.position)
      : (
          await db
            .select({
              ingredientId: dishIngredients.ingredientId,
              position: dishIngredients.position,
              quantity: dishIngredients.quantity,
              unit: dishIngredients.unit,
              isOptional: dishIngredients.isOptional,
              preparationNote: dishIngredients.preparationNote,
              name: ingredients.canonicalName,
              slug: ingredients.slug,
              category: ingredients.category,
            })
            .from(dishIngredients)
            .innerJoin(
              ingredients,
              eq(dishIngredients.ingredientId, ingredients.id),
            )
            .where(eq(dishIngredients.dishId, dishRow.id))
            .orderBy(dishIngredients.position)
        ).map((ing) => ({
          ...ing,
          role: (ing.isOptional ? "optional" : "core") as
            | "core"
            | "supporting"
            | "optional"
            | "regional_variation",
          regionalScope: null as string | null,
        }));

    const ingredientComponentsMap = await readIngredientComponentsMap(
      dishIngsRaw.map((i) => i.ingredientId),
      spectrumCaps.hasIngredientComponents,
    );

    const dishIngs = dishIngsRaw.map((ing) => {
      const components = ingredientComponentsMap.get(ing.ingredientId);
      return components && components.length > 0 ? { ...ing, components } : ing;
    });

    // Categories
    const dishCats = await db
      .select({
        categoryId: dishCategories.categoryId,
        name: categories.name,
        slug: categories.slug,
        isPrimary: dishCategories.isPrimary,
      })
      .from(dishCategories)
      .innerJoin(categories, eq(dishCategories.categoryId, categories.id))
      .where(eq(dishCategories.dishId, dishRow.id));

    // Tags
    const dishTagRows = await db
      .select({
        tagId: dishTags.tagId,
        name: tags.name,
        slug: tags.slug,
      })
      .from(dishTags)
      .innerJoin(tags, eq(dishTags.tagId, tags.id))
      .where(eq(dishTags.dishId, dishRow.id));

    // Preparations: join with methods, plus translations for the requested language
    const dishPreps = await db
      .select({
        id: dishPreparations.id,
        methodId: dishPreparations.methodId,
        methodName: preparationMethods.name,
        methodSlug: preparationMethods.slug,
        steps: dishPreparations.steps,
        durationMinutes: dishPreparations.durationMinutes,
        difficulty: dishPreparations.difficulty,
        sequenceOrder: dishPreparations.sequenceOrder,
      })
      .from(dishPreparations)
      .innerJoin(
        preparationMethods,
        eq(dishPreparations.methodId, preparationMethods.id),
      )
      .where(eq(dishPreparations.dishId, dishRow.id))
      .orderBy(dishPreparations.sequenceOrder);

    // Fetch method translations for the requested language in one shot
    let methodTranslations: Array<{
      methodId: string;
      language: string;
      name: string;
      description: string | null;
    }> = [];
    if (dishPreps.length > 0) {
      const methodIds = dishPreps.map((p) => p.methodId);
      methodTranslations = await db
        .select()
        .from(preparationMethodTranslations)
        .where(
          and(
            inArray(preparationMethodTranslations.methodId, methodIds),
            eq(preparationMethodTranslations.language, language),
          ),
        );
    }
    const methodTranslationById = new Map(
      methodTranslations.map((m) => [m.methodId, m]),
    );

    // Sources / citations: for each citation on this dish, fetch the source.
    const dishCitations = await db
      .select({
        id: citations.id,
        claimText: citations.claimText,
        location: citations.location,
        addedAt: citations.addedAt,
        sourceId: citations.sourceId,
        sourceType: sources.sourceType,
        // The source CLASS is the tier -- S1 (primary historical) ...
        // S7 (unverified). The public page shows it in public words
        // ("Reference", "Primary source"), so it has to travel with
        // the citation. D21-12.
        sourceClass: sources.sourceClass,
        title: sources.title,
        authors: sources.authors,
        year: sources.year,
        publisher: sources.publisher,
        url: sources.url,
        citationText: sources.citationText,
        language: sources.language,
        reliability: sources.reliability,
      })
      .from(citations)
      .innerJoin(sources, eq(citations.sourceId, sources.id))
      .where(eq(citations.targetId, dishRow.id));

    // Media: gallery + cover image via media_attachments
    const dishMedia = await db
      .select({
        attachmentId: mediaAttachments.id,
        role: mediaAttachments.role,
        position: mediaAttachments.position,
        attachedAt: mediaAttachments.attachedAt,
        mediaId: media.id,
        storageKey: media.storageKey,
        mimeType: media.mimeType,
        byteSize: media.byteSize,
        width: media.width,
        height: media.height,
        altText: media.altText,
        credit: media.credit,
        license: media.license,
        // The rights provenance of an ARCHIVAL SCAN (migration 0070). All four
        // are null for a cover: a cover is not a scan. When they are set, the
        // public page shows the credit line with a link to the licence URI.
        rightsStatement: media.rightsStatement,
        sourceUrl: media.sourceUrl,
        holdingInstitution: media.holdingInstitution,
        rightsCredit: media.rightsCredit,
        // The BY-SA declarations (migration 0072): which transformation was
        // applied to the scan, and its share-alike obligation. The public
        // credit links the licence URI, so these two are carried for the
        // record rather than rendered separately.
        //
        rightsTransformations: media.rightsTransformations,
        rightsShareAlike: media.rightsShareAlike,
        variants: media.variants,
        uploadedAt: media.uploadedAt,
      })
      .from(mediaAttachments)
      .innerJoin(media, eq(mediaAttachments.mediaId, media.id))
      .where(eq(mediaAttachments.targetId, dishRow.id))
      .orderBy(mediaAttachments.position);

    // Cover image: prefer role='cover', else first gallery item.
    //
    // AN ARCHIVAL SCAN IS NEVER THE COVER. The cover is rendered in a 4:3
    // frame with `object-fit: cover`, which crops. A scan is shown
    // unmodified or not at all, so promoting one here would crop it
    // without any declaration of that transformation -- and the crop would
    // happen even though every attachment said "gallery", because this
    // fallback is exactly where a gallery-only scan becomes the cover.
    //
    // The attachment route refuses `role: 'cover'` for a scan; this is the
    // other half of that rule.
    //
    // An EXPLICIT cover attachment is filtered too. A scan attached as
    // `role='cover'` by a seed script, a Python script, or a row that
    // predates the database trigger would otherwise be returned here as
    // the cover, and the web crops it in its 4:3 frame. The attachment
    // route refuses such an attach and the trigger on media_attachments
    // blocks it, but the READER must not depend on those -- a row
    // inserted before the trigger existed is still in the table.
    const coverImage =
      dishMedia.find((m) => m.role === "cover" && !isArchivalScan(m)) ??
      dishMedia.find((m) => m.role === "gallery" && !isArchivalScan(m)) ??
      null;

    // Augment each media row with the same-origin public URL (and a
    // variants map keyed by nominal width). The dish page is build-time
    // SSG, so we want the URLs baked into the HTML — the front-end
    // doesn't need to call /signed-url for published media.
    //
    // `variants` is `{"<width>": "<storageKey>"}` on the row; we expose
    // it as `variantsUrls: {"<width>": "/media/<key>"}` for the front-end.
    //
    // The row's `publicUrl` is the *fallback* for `<img src>` (used by
    // browsers that don't understand srcset, and for the OG/Twitter
    // meta tags). It must be a real, same-origin URL that 200s. The
    // master storageKey typically points to the private `gustale-media`
    // bucket (which is NOT proxied at /media/*), so we use the largest
    // variant URL instead. If no variants are set, the row must be
    // either a public-bucket storageKey or it will 404 — we do not
    // silently expose private-bucket keys via /media.
    const shapedMedia = dishMedia.map((m) => ({
      ...m,
      publicUrl: pickPublicUrl(m.storageKey, m.variants),
      variantsUrls: mapVariantsToUrls(m.variants),
    }));
    const shapedCoverImage = coverImage
      ? {
          ...coverImage,
          publicUrl: pickPublicUrl(coverImage.storageKey, coverImage.variants),
          variantsUrls: mapVariantsToUrls(coverImage.variants),
        }
      : null;

    // Origin geo: entity + lat/lng from PostGIS
    let origin: {
      id: string;
      name: string;
      localName: string | null;
      isoCode: string | null;
      entityType: string;
      lat: number | null;
      lng: number | null;
    } | null = null;
    if (dishRow.originGeoId) {
      const geo = await db
        .select()
        .from(geoEntities)
        .where(eq(geoEntities.id, dishRow.originGeoId))
        .limit(1);
      if (geo[0]) {
        const latLng = await extractLatLng(
          "dishes",
          "origin_location",
          dishRow.id,
        );
        origin = {
          id: geo[0].id,
          name: geo[0].name,
          localName: geo[0].localName,
          isoCode: geo[0].isoCode,
          entityType: geo[0].entityType,
          lat: latLng?.lat ?? null,
          lng: latLng?.lng ?? null,
        };
      }
    } else if (dishRow.originLocation) {
      // Geometry might exist even without an entity FK (e.g. hand-pinned dish)
      const latLng = await extractLatLng(
        "dishes",
        "origin_location",
        dishRow.id,
      );
      if (latLng) {
        origin = {
          id: "",
          name: "",
          localName: null,
          isoCode: null,
          entityType: "point",
          lat: latLng.lat,
          lng: latLng.lng,
        };
      }
    }

    // Editors: createdBy + lastEditedBy → user objects (denormalised for the page)
    // Note: the domain `users` table (Gustale's plural) doesn't have an `image`
    // column — that's only on better-auth's `user` (singular). We just expose
    // the identity columns we have.
    const editorIds = [dishRow.createdBy, dishRow.lastEditedBy].filter(
      (v): v is string => v != null,
    );
    let editors: Array<{
      id: string;
      displayName: string;
      role: string;
    }> = [];
    if (editorIds.length > 0) {
      const editorRows = await db
        .select({
          id: users.id,
          displayName: users.displayName,
          role: users.role,
        })
        .from(users)
        .where(inArray(users.id, editorIds));
      editors = editorRows;
    }
    const createdBy = editors.find((u) => u.id === dishRow.createdBy) ?? null;
    const lastEditedBy =
      editors.find((u) => u.id === dishRow.lastEditedBy) ?? null;

    // -----------------------------------------------------------------
    // The vocabulary dimensions, with their translated labels.
    //
    // ADR-003 layer 1: every controlled-vocabulary label is translated
    // once per locale, so a dish page shows its dimension names in the
    // reader's language. The English label lives in the dimension's own
    // table; the translation lives in vocabulary_labels.
    //
    // The six dimension join tables share a shape (dish_id, value_id,
    // is_primary, status), so they are read as one query rather than
    // six.
    // -----------------------------------------------------------------
    // -----------------------------------------------------------------
    // ONLY A LISTED FAMILY IS RETURNED BY THE FAMILY BRANCH.
    //
    // The family branch of this query had no "f.listed" filter, so it
    // was the ONE family read in this file that could still surface an
    // unlisted placeholder. MEASURED ON LIVE, 2026-11-22: the LIST
    // route returns familySlug: null for a dish whose only family is
    // unlisted, while this DETAIL route returned the placeholder
    // dimension family/dish for the same dish. The dish page then
    // rendered "Family: Dish" linking to /families/dish, which is a
    // 404.
    //
    // The asymmetry was the bug: a dish's family must not depend on
    // which route asks. Three other queries in this file already
    // filter on f.listed (the list route's family_slug LATERAL, the
    // map facets, and the atlas connections); this one was missed.
    //
    // With the filter, an unclassified dish has no family dimension,
    // and the facts row reads "Not yet classified" (D21-6) instead of
    // naming a bucket that does not exist.
    // -----------------------------------------------------------------
    const dimensionRows = await db.execute(sql`
      SELECT 'family'::text              AS vocabulary, f.id AS value_id, f.slug, f.name,
             true AS is_primary
        FROM dish_dish_families j
        JOIN dish_families f ON f.id = j.value_id
       WHERE j.dish_id = ${dishRow.id} AND j.status = 'active'
         AND f.listed
      UNION ALL
      SELECT 'cuisine'::text             , c.id, c.slug, c.name, j.is_primary
        FROM dish_dish_cuisines j
        JOIN dish_cuisines c ON c.id = j.value_id
       WHERE j.dish_id = ${dishRow.id} AND j.status = 'active'
      UNION ALL
      SELECT 'course'::text              , c.id, c.slug, c.name, j.is_primary
        FROM dish_dish_courses j
        JOIN dish_courses c ON c.id = j.value_id
       WHERE j.dish_id = ${dishRow.id} AND j.status = 'active'
      UNION ALL
      SELECT 'technique'::text           , t.id, t.slug, t.name, true
        FROM dish_dish_techniques j
        JOIN dish_techniques t ON t.id = j.value_id
       WHERE j.dish_id = ${dishRow.id} AND j.status = 'active'
      UNION ALL
      SELECT 'tradition'::text           , t.id, t.slug, t.name, true
        FROM dish_dish_traditions j
        JOIN dish_traditions t ON t.id = j.value_id
       WHERE j.dish_id = ${dishRow.id} AND j.status = 'active'
      UNION ALL
      SELECT 'context'::text             , c.id, c.slug, c.name, true
        FROM dish_dish_contexts j
        JOIN dish_contexts c ON c.id = j.value_id
       WHERE j.dish_id = ${dishRow.id} AND j.status = 'active'
      UNION ALL
      SELECT 'ingredient_category'::text , i.id, i.slug, i.name, true
        FROM dish_dish_ingredient_categories j
        JOIN ingredient_categories i ON i.id = j.value_id
       WHERE j.dish_id = ${dishRow.id} AND j.status = 'active'
      ORDER BY vocabulary, slug
    `);

    const dimensionRowsRaw = dimensionRows as unknown as Array<{
      vocabulary: string;
      value_id: string;
      slug: string;
      name: string;
      is_primary: boolean;
    }>;

    // One label query per vocabulary, in the requested locale. The
    // English label is the dimension's own name, so a missing
    // translation falls back to it.
    const dimensionsByVocabulary = new Map<string, typeof dimensionRowsRaw>();
    for (const row of dimensionRowsRaw) {
      const list = dimensionsByVocabulary.get(row.vocabulary) ?? [];
      list.push(row);
      dimensionsByVocabulary.set(row.vocabulary, list);
    }

    const dimensionLabels = new Map<string, Map<string, string>>();
    for (const [vocabulary, rows] of dimensionsByVocabulary) {
      const labels = await fetchVocabularyLabels(
        vocabulary,
        rows.map((r) => r.value_id),
        locale,
      );
      dimensionLabels.set(vocabulary, labels);
    }

    const dimensions = dimensionRowsRaw.map((row) => ({
      vocabulary: row.vocabulary,
      valueId: row.value_id,
      slug: row.slug,
      name: dimensionLabels.get(row.vocabulary)?.get(row.value_id) ?? row.name,
      isPrimary: row.is_primary,
    }));

    // The dimensions that are explicitly unset, so the UI can say
    // "no evidence" rather than showing nothing.
    const unsetRows = await db.execute(sql`
      SELECT dimension, reason FROM dish_dimension_unset
       WHERE dish_id = ${dishRow.id}
    `);

    // The evidence status — the Pool A publication badge.
    //
    // A dish is UNEVIDENCED when it has statements and NONE of them
    // has reached `verified`. The Pool A dishes each carry one
    // statement whose only citation is an S6 (discovery-only) source,
    // so they are all `research_pending`: classified, discoverable,
    // published — and not yet evidenced.
    //
    // The badge is derived, never stored, so it cannot drift from the
    // statements. A dish with NO statements at all (the 121 legacy
    // published dishes, which predate the claims model) is NOT
    // unevidenced — they carry the legacy `citations` rows instead,
    // and showing a badge on them would be a false claim.
    const statementRows = await db
      .select({ status: statements.status })
      .from(statements)
      .where(
        and(
          eq(statements.subjectType, "dish"),
          eq(statements.subjectId, dishRow.id),
        ),
      );

    const verifiedCount = statementRows.filter(
      (s) => s.status === "verified" || s.status === "published",
    ).length;
    const unevidenced = statementRows.length > 0 && verifiedCount === 0;
    // ADR-003 layer 3b — the prose.
    //
    // The description is stored as SENTENCES, and each sentence is
    // translated individually. The English sentence is canonical; the
    // translation references it, so it inherits the source's claim
    // anchors without copying them.
    //
    // The response carries BOTH:
    //   - `description`, the text to render (the translation, or the
    //     English sentence when there is no translation, or the whole
    //     English description when the sentences are not available);
    //   - `descriptionSentences`, the sentence list, so a client can
    //     show which part is machine-translated and which is
    //     reviewed.
    //
    // `machineTranslated` is true when any sentence being shown is
    // not reviewed — the ADR's "machine-translated" badge.
    const englishSentences = await db
      .select()
      .from(descriptionSentences)
      .where(
        and(
          eq(descriptionSentences.dishId, dishRow.id),
          eq(descriptionSentences.locale, "en"),
        ),
      )
      .orderBy(
        asc(descriptionSentences.field),
        asc(descriptionSentences.position),
      );

    const englishShortIds = englishSentences
      .filter((s) => s.field === "short")
      .map((s) => s.id);

    const allShortTranslations =
      englishShortIds.length > 0
        ? await db
            .select({
              sourceSentenceId:
                descriptionSentenceTranslations.sourceSentenceId,
              locale: descriptionSentenceTranslations.locale,
              isStale: descriptionSentenceTranslations.isStale,
            })
            .from(descriptionSentenceTranslations)
            .where(
              and(
                inArray(
                  descriptionSentenceTranslations.sourceSentenceId,
                  englishShortIds,
                ),
                eq(descriptionSentenceTranslations.isStale, false),
              ),
            )
        : [];

    const translatedCountsByLocale = new Map<string, Set<string>>();
    for (const row of allShortTranslations) {
      if (row.locale === "en") continue;
      let set = translatedCountsByLocale.get(row.locale);
      if (!set) {
        set = new Set();
        translatedCountsByLocale.set(row.locale, set);
      }
      set.add(row.sourceSentenceId);
    }

    const translatedLocales = [
      "en",
      ...[...translatedCountsByLocale.entries()]
        .filter(([, ids]) => ids.size === englishShortIds.length)
        .map(([loc]) => loc)
        .sort(),
    ];

    const sentenceTranslations =
      englishSentences.length > 0 && locale !== "en"
        ? await db
            .select()
            .from(descriptionSentenceTranslations)
            .where(
              and(
                inArray(
                  descriptionSentenceTranslations.sourceSentenceId,
                  englishSentences.map((s) => s.id),
                ),
                eq(descriptionSentenceTranslations.locale, locale),
              ),
            )
        : [];

    const translationBySentence = new Map(
      sentenceTranslations.map((t) => [t.sourceSentenceId, t]),
    );

    const proseSentences: Array<{
      id: string;
      field: "short" | "long";
      position: number;
      text: string;
      status: "draft" | "machine" | "reviewed";
      isStale: boolean;
      machineTranslated: boolean;
    }> = [];

    let translatedShortCount = 0;

    for (const sentence of englishSentences) {
      const translation = translationBySentence.get(sentence.id);
      const useTranslation =
        translation !== undefined && locale !== "en" && !translation.isStale;
      if (useTranslation && sentence.field === "short") {
        translatedShortCount++;
      }

      proseSentences.push({
        id: sentence.id,
        field: sentence.field as "short" | "long",
        position: sentence.position,
        text: useTranslation ? translation.text : sentence.text,
        status: (useTranslation ? translation.status : "reviewed") as
          | "draft"
          | "machine"
          | "reviewed",
        isStale: translation?.isStale ?? false,
        // The badge: anything that is not reviewed is machine
        // translated, from the reader's point of view.
        machineTranslated: useTranslation && translation.status !== "reviewed",
      });
    }

    const shortSentences = proseSentences.filter((x) => x.field === "short");
    // A page counts as translated only when its main text is in that
    // language. A translated name alone is not enough.
    const hasTranslatedProse =
      locale === "en" ||
      (shortSentences.length > 0 &&
        translatedShortCount === shortSentences.length);
    const servedLocale = hasTranslatedProse ? locale : "en";
    //
    // GUS-239: the legacy `dish_translations.description` fallback is
    // gone. The sentences ARE the description — and they were already
    // byte-identical to it: all 121 published dishes had a legacy
    // description that was exactly the concatenation of their 'short'
    // sentences. Verified before the fallback was removed, not after.
    const proseDescription =
      shortSentences.length > 0
        ? shortSentences.map((x) => x.text).join("")
        : dishRow.shortDescription;

    const unsetDimensions = (
      unsetRows as unknown as Array<{ dimension: string; reason: string }>
    ).map((r) => ({ dimension: r.dimension, reason: r.reason }));

    const [spectrum, divergence] = await Promise.all([
      readDishSpectrum(dishRow.id, spectrumCaps),
      readDishDivergence(dishRow.id, dishRow, divergenceCaps),
    ]);

    return {
      dish: {
        ...dishRow,
        // GUS-239: the legacy `dish_translations.name` fallback is
        // gone. `dish_names` is the name source, and every published
        // dish has at least one row in it.
        name: primaryName?.name ?? dishRow.canonicalName,
        description: proseDescription,
        // ADR-003 layer 3b — the sentence-level prose.
        descriptionSentences: proseSentences,
        // The ADR's badge: the prose is machine-translated unless
        // every sentence being shown has been reviewed.
        machineTranslated: proseSentences.some((x) => x.machineTranslated),
        createdBy,
        lastEditedBy,
      },
      origin,
      variants,
      ingredients: dishIngs,
      categories: dishCats,
      tags: dishTagRows,
      dimensions,
      unsetDimensions,
      // Dish Data Spectrum (migration 0076) — flat siblings per CLAUDE.md.
      sensoryProfile: spectrum.sensoryProfile,
      servingProfile: spectrum.servingProfile,
      accompaniments: spectrum.accompaniments,
      // Culinary Polysemy & Geographic Divergence (migration 0077)
      divergence,
      // The Pool A publication badge: this dish is published but none
      // of its statements is verified, so the page must say so.
      unevidenced,
      evidence: {
        statementCount: statementRows.length,
        verifiedCount,
      },
      // Every name the dish has, in every language, with its kind and
      // script. The client picks the one to show; the API has already
      // chosen the primary for the requested locale.
      names: names.map((n) => ({
        language: n.language,
        script: n.script,
        name: n.name,
        kind: n.kind,
        isPrimary: n.isPrimary,
        regionLabel: n.regionLabel ?? null,
      })),
      // The languages the dish has a name in, so the UI can offer a
      // language switcher.
      availableNameLanguages: nameLanguages,
      preparations: dishPreps.map((p) => ({
        id: p.id,
        methodId: p.methodId,
        methodSlug: p.methodSlug,
        methodName: methodTranslationById.get(p.methodId)?.name ?? p.methodName,
        steps: p.steps,
        durationMinutes: p.durationMinutes,
        difficulty: p.difficulty,
        sequenceOrder: p.sequenceOrder,
      })),
      sources: dishCitations,
      media: shapedMedia,
      coverImage: shapedCoverImage,
      // GUS-239: the legacy table's language list is gone. The
      // languages a dish has are the languages its NAMES are in —
      // which is the same list as `availableNameLanguages` above.
      // The key is kept because it is part of the published API
      // contract; the value is now derived from the same source.
      availableLanguages: nameLanguages,
      // The locale actually served for the main text, and the one that
      // was asked for. When they differ, the client shows the
      // English-fallback notice and marks the page noindex.
      locale: servedLocale,
      requestedLocale: language,
      translatedLocales,
    };
  });
}
