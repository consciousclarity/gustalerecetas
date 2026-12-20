import { db, dishIngredients, dishNames, ingredients } from "@gustale/db";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { mediaPublicUrl } from "../routes/media.js";
import { publishedRenditionCandidates } from "./archival-scan.js";
import type { CompareCover, CompareVocabularyItem } from "./compare-types.js";

export async function loadCompareNames(dishIds: string[]) {
  // ── Names ─────────────────────────────────────────────────────────
  // The native name is a NAME ROW, not a column on the dish, and a
  // dish has several. The endonym is the row whose `kind` is
  // 'endonym' — the dish's own name in its own script.
  const nameRows = await db
    .select({
      dishId: dishNames.dishId,
      name: dishNames.name,
      script: dishNames.script,
      kind: dishNames.kind,
      isPrimary: dishNames.isPrimary,
    })
    .from(dishNames)
    .where(inArray(dishNames.dishId, dishIds))
    .orderBy(asc(dishNames.isPrimary));

  const nativeNameByDish = new Map<string, string | null>();
  // The DISPLAY name — the name the reader sees in the heading. It is
  // the primary name row for the requested locale, falling back to
  // the dish's canonical name. The rule is the dish route's rule
  // (`primaryName?.name ?? canonicalName`), so a dish's name reads
  // identically on its own page and in a comparison.
  const displayNameByDish = new Map<string, string>();
  for (const row of nameRows) {
    if (!displayNameByDish.has(row.dishId)) {
      displayNameByDish.set(row.dishId, row.name);
    }
  }
  // The PRIMARY name wins over the first one seen — but only for the
  // dish it belongs to, so the preference is resolved per dish and
  // not across the pair.
  for (const row of nameRows) {
    if (row.isPrimary) {
      displayNameByDish.set(row.dishId, row.name);
    }
  }
  for (const row of nameRows) {
    if (nativeNameByDish.has(row.dishId)) continue;
    // An endonym is the dish's own name. If the row is Latin-script
    // anyway (many endonyms are romanised), it is not the native
    // spelling, so the field stays null rather than duplicating
    // `name`.
    const script = (row.script ?? "").toLowerCase();
    const isLatin =
      script === "" ||
      script === "latin" ||
      script === "latn" ||
      row.kind !== "endonym" ||
      /^[a-z0-9 .,'’\-()&/]+$/i.test(row.name);
    if (!isLatin) {
      nativeNameByDish.set(row.dishId, row.name);
    }
  }

  return { nativeNameByDish, displayNameByDish };
}

export async function loadCompareFamilies(dishIds: string[]) {
  // ── Family ────────────────────────────────────────────────────────
  // The family is a VOCABULARY dimension, joined through the generic
  // `dish_dish_families` table, which mirrors the ingredient-category
  // join. There is no exported drizzle table for it, so it is read
  // with raw SQL — exactly as `dishes.ts` reads it for its family
  // filter.
  //
  // NOTE THE SEPARATOR IN `sql.join(..., sql`, `)`. It is not
  // decoration. `sql.join` with no separator CONCATENATES the
  // fragments, and a fragment that ends in a cast makes the result
  // read as one type name: `$1::uuid$2::uuid`, which Postgres
  // rejects with `type "uuid$2" does not exist`. The error names a
  // type, so it reads like a schema problem rather than a
  // concatenation problem. The same applies to the place, media and
  // ingredient-category joins below.
  //
  // THE SELECTED `dish_id` IS THE DISH, NOT THE FAMILY.
  // -------------------------------------------------
  // `dish_dish_families.value_id` points at the FAMILY row. The
  // query used to select it under the name `dish_id`, and the
  // summary map was then keyed by that column -- so every entry was
  // filed under the family's id instead of the dish's, and
  // `familyByDish.get(dishId)` found nothing for any real dish.
  //
  // The result was a silent absence: a dish with an active family
  // link was reported as having no family at all, which reads as
  // "the Atlas has no family for this dish" when the truth is that
  // the link is there. The join itself was always right
  // (`fam.id = f.value_id`); only the column that came back was
  // mislabelled.
  const familyRows = (await db.execute(sql`
      SELECT f.dish_id AS dish_id, fam.slug, fam.name
        FROM dish_dish_families f
        JOIN dish_families fam ON fam.id = f.value_id
       WHERE f.dish_id IN (${sql.join(
         dishIds.map((id) => sql`${id}::uuid`),
         sql`, `,
       )})
         AND f.status = 'active'
       ORDER BY fam.name
    `)) as unknown as Array<{
    dish_id: string;
    slug: string;
    name: string;
  }>;

  const familyByDish = new Map<string, string | null>();
  for (const row of familyRows) {
    // The primary family wins; the rest are alternative
    // classifications of the same dish.
    if (!familyByDish.has(row.dish_id)) {
      familyByDish.set(row.dish_id, row.name);
    }
  }

  return familyByDish;
}

export async function loadComparePlaces(dishIds: string[]) {
  // ── Places ────────────────────────────────────────────────────────
  // `dish_place_associations` points at a geo entity through
  // `entity_id` and says what KIND of association it is through
  // `relationship_type`. Only the place's own name and the kind of
  // association are reader-facing; the provenance and the evidence
  // axes stay behind the API.
  //
  // `geo_entities` has NO `slug` column -- a geo entity is identified
  // by `iso_code` where it has one, and its `entity_type` says what
  // KIND of place it is. A place's slug would be a reader-facing URL
  // segment, and the geo vocabulary does not carry one, so the place
  // is identified here by its NAME and its KIND, which is what the
  // reader is shown.
  const placeRows = (await db.execute(sql`
      SELECT p.dish_id, g.name, g.iso_code, g.entity_type,
             p.relationship_type, p.entity_kind
        FROM dish_place_associations p
        JOIN geo_entities g ON g.id = p.entity_id
       WHERE p.dish_id IN (${sql.join(
         dishIds.map((id) => sql`${id}::uuid`),
         sql`, `,
       )})
         AND p.publication_state = 'published'
       ORDER BY g.name
    `)) as unknown as Array<{
    dish_id: string;
    name: string;
    iso_code: string | null;
    entity_type: string | null;
    relationship_type: string | null;
    entity_kind: string | null;
  }>;

  const placesByDish = new Map<
    string,
    Array<{ name: string; isoCode: string | null; kind: string | null }>
  >();
  for (const row of placeRows) {
    const list = placesByDish.get(row.dish_id) ?? [];
    list.push({
      name: row.name,
      isoCode: row.iso_code,
      kind: row.relationship_type,
    });
    placesByDish.set(row.dish_id, list);
  }

  return placesByDish;
}

export async function loadCompareCovers(dishIds: string[]) {
  // ── Cover media ───────────────────────────────────────────────────
  //
  // THE COVER URL MUST BE A PUBLIC RENDITION.
  // ----------------------------------------
  // The master JPG (`unattached/<uuid>.jpg`) is PRIVATE and is not
  // proxied at `/media/*`, so a URL built from it is a broken image.
  //
  // The query used to select the raw `storage_key` and build the URL
  // straight from it, so a dish whose first cover row pointed at a
  // private master produced a link that 404s in the browser. It also
  // ordered only by dish id and took the first row, so a private
  // master could win over a public rendition attached to the same
  // dish.
  //
  // The media route already knows how to answer "what is the public
  // URL for this row": take the largest PUBLISHED rendition, and
  // fall back to the storage key only when it is already in the
  // public namespace. That helper lives in `routes/media.ts` as
  // `pickPublicUrl`, and it is kept local there to avoid a circular
  // import -- so the same rule is applied here, over the same
  // shared candidate list, rather than a second guess at it.
  const coverRows = (await db.execute(sql`
      SELECT ma.target_id AS dish_id, m.storage_key, m.variants,
             m.alt_text, m.credit, m.license
        FROM media_attachments ma
        JOIN media m ON m.id = ma.media_id
       WHERE ma.target_type = 'dish'
         AND ma.role = 'cover'
         AND ma.target_id IN (${sql.join(
           dishIds.map((id) => sql`${id}::uuid`),
           sql`, `,
         )})
       ORDER BY ma.target_id
    `)) as unknown as Array<{
    dish_id: string;
    storage_key: string;
    variants: Record<string, string> | null;
    alt_text: string | null;
    credit: string | null;
    license: string | null;
  }>;

  const coverByDish = new Map<string, CompareCover>();
  for (const row of coverRows) {
    if (coverByDish.has(row.dish_id)) continue;

    const candidates = publishedRenditionCandidates({
      variants: row.variants,
    });
    const firstCandidate = candidates[0];
    const url = firstCandidate
      ? mediaPublicUrl(firstCandidate.key)
      : row.storage_key.startsWith("dishes/")
        ? mediaPublicUrl(row.storage_key)
        : null;

    // A dish with a cover that has NO public rendition gets no
    // cover. An absent cover is honest; a link to a private object
    // is a broken image.
    if (!url) continue;

    coverByDish.set(row.dish_id, {
      url,
      altText: row.alt_text,
      credit: row.credit,
      license: row.license,
    });
  }

  return coverByDish;
}

export async function loadCompareIngredientsAndCategories(dishIds: string[]) {
  // ── Ingredients ───────────────────────────────────────────────────
  const ingredientRows = await db
    .select({
      dishId: dishIngredients.dishId,
      id: ingredients.id,
      slug: ingredients.slug,
      // The ingredient's display name is its CANONICAL name; the
      // human-readable names live in the ingredient's translation
      // rows, which the dish page reads separately.
      name: ingredients.canonicalName,
      preparationNote: dishIngredients.preparationNote,
    })
    .from(dishIngredients)
    .innerJoin(ingredients, eq(dishIngredients.ingredientId, ingredients.id))
    .where(inArray(dishIngredients.dishId, dishIds))
    .orderBy(asc(ingredients.canonicalName));

  const ingredientsByDish = new Map<string, CompareVocabularyItem[]>();
  for (const row of ingredientRows) {
    const item: CompareVocabularyItem = {
      id: row.id,
      slug: row.slug,
      name: row.name,
      note: row.preparationNote,
    };
    const list = ingredientsByDish.get(row.dishId) ?? [];
    // A dish may list the same ingredient in several variant forms
    // (the natural key is dish + ingredient + variant). The diff is
    // about the INGREDIENT, so the variants collapse to one entry.
    if (!list.some((i) => i.id === item.id)) {
      list.push(item);
    }
    ingredientsByDish.set(row.dishId, list);
  }

  // ── Ingredient categories ─────────────────────────────────────────
  //
  // `dish_dish_ingredient_categories` has NO exported drizzle table:
  // the join is a generic `value_id` table shared by every
  // vocabulary dimension. So it is read with raw SQL, exactly as
  // `dishes.ts` and `atlas.ts` already read it.
  const categoryRows = (await db.execute(sql`
      SELECT j.dish_id, c.id, c.slug, c.name
        FROM dish_dish_ingredient_categories j
        JOIN ingredient_categories c ON c.id = j.value_id
       WHERE j.dish_id IN (${sql.join(
         dishIds.map((id) => sql`${id}::uuid`),
         sql`, `,
       )})
         AND j.status = 'active'
       ORDER BY c.name
    `)) as unknown as Array<{
    dish_id: string;
    id: string;
    slug: string;
    name: string;
  }>;

  const categoriesByDish = new Map<string, CompareVocabularyItem[]>();
  for (const row of categoryRows) {
    const item: CompareVocabularyItem = {
      id: row.id,
      slug: row.slug,
      name: row.name,
      note: null,
    };
    const list = categoriesByDish.get(row.dish_id) ?? [];
    if (!list.some((i) => i.id === item.id)) {
      list.push(item);
    }
    categoriesByDish.set(row.dish_id, list);
  }

  return { ingredientsByDish, categoriesByDish };
}
