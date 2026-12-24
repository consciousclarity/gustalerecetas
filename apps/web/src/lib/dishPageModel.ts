/*
 * THE DISH PAGE'S DATA.
 *
 * One model, one template.
 *
 * The site had TWO dish pages: the English one at /dishes/<slug> and
 * the localised one at /<locale>/dishes/<slug>. They were different
 * pages, not the same page in two languages -- the localised one was
 * missing the map, the anatomy, the culture, the depth reader, the
 * history and the practice notes. A reader who arrived in Arabic got a
 * shorter, older page than a reader who arrived in English.
 *
 * So the data-building lives HERE, and both routes call it. The page
 * body is shared the same way (see components/DishPageBody.astro).
 *
 * WHAT THIS FILE IS
 *
 * Every fetch the dish page makes, and every value derived from them.
 * The code is MOVED from the page, not rewritten: the comments that
 * explain why each choice was made came with it, because they are the
 * record of what was decided and why, and a re-implementation would
 * quietly lose them.
 *
 * THREE STATES, AND THE DIFFERENCE MATTERS
 *
 * "not fetched" (null) and "fetched and empty" ([]) are different
 * statements. A failed relations fetch leaves `relations` null, and the
 * Connections block is not rendered at all -- an empty page is better
 * than a page that says "this dish is related to nothing" because the
 * request failed. A dish with no relations is [].
 *
 * ONLY A SUCCESSFUL FETCH MAY SAY "gap".
 *
 * The journey's state starts as "unavailable", not "gap". A rejected
 * fetch used to leave the page claiming there was no dated history --
 * a claim about the research that the failed fetch could not support.
 */
import type { JourneyBeat, JourneyMovement } from "../components/DishJourney";
import type { DishDetailResponse } from "../types/dish";
import type {
  AtlasResponse,
  DishJourneyLineage,
  DishJourneyResponse,
  RelatedDish,
} from "./api";
import {
  getDishAtlas,
  getDishDepth,
  getDishDetail,
  getDishJourney,
  getDishRelations,
} from "./api";
import { buildAbort, isApiNotFound } from "./buildFailure";
import type { DishDepthResponse } from "./dishDepth";
import { ownLanguageName } from "./dishFacts";
import { buildSectionLinks } from "./dishSections";
import { groupForRelationship } from "./dishWhereGroups";
import { buildDishChapters } from "./editorial/chapters.ts";
import { buildMadeWith } from "./editorial/madeWith.ts";
import { displayCopy, isDisplayCopy } from "./editorial/script.ts";
import { buildFindItNames } from "./fieldGuide";
import { getIngredientPageIndex } from "./ingredientPages";
import { plainLocator, stripCaptureKey } from "./journeyBibliography";
import { visibleBeats } from "./journeyVisibility";
import { buildPracticeSection } from "./practiceNotes";
import { getHubDishSummaries, getHubRecipes } from "./recipeHubData";
import type { RecipeSummary } from "./recipes";
import { placeSlug } from "./slug";
import { getSourcePageIndex } from "./sourcePages";

export function beatsForTheReader(beats: JourneyBeat[]): JourneyBeat[] {
  return beats.map((beat) => {
    const source = beat.source;
    const locator = plainLocator(beat.locator);
    const citationText = stripCaptureKey(source?.citationText);
    const title = stripCaptureKey(source?.title);
    return {
      ...beat,
      ...(locator ? { locator } : {}),
      ...(source
        ? {
            source: {
              ...source,
              ...(citationText ? { citationText } : {}),
              ...(title ? { title } : {}),
            },
          }
        : {}),
    };
  });
}

/**
 * THE COVER, AS A THUMBNAIL.
 *
 * §4.10: "with a cover first". So the candidate carries its cover,
 * and the ordering puts a covered dish ahead of an uncovered one.
 */
export function coverUrl(
  summary: { cover?: { publicUrl: string | null } | null } | undefined,
): string | null {
  return summary?.cover?.publicUrl ?? null;
}

export interface DishPageModelOptions {
  slug: string;
  apiBase?: string | undefined;
  language?: string | undefined;
  isGeo?: boolean;
}

export async function buildDishPageModel(options: DishPageModelOptions) {
  const { slug, apiBase, language, isGeo = true } = options;
  return build(slug, apiBase, language, isGeo);
}

async function build(
  slug: string,
  apiBase: string | undefined,
  language: string | undefined,
  isGeo: boolean,
) {
  // ── The Atlas dish's data (geo build only) ─────────────────────────────
  //
  // The recipes build does NOT need the Atlas's dish detail, the journey,
  // the map or the related dishes — and fetching them for 1,474 hubs would
  // double the build time for content the hub must not show anyway
  // (ADR-007-A1 §5.1: "No history, places, or families copied from the
  // Atlas").
  let data: DishDetailResponse | null = null;
  let atlasData: AtlasResponse | null = null;
  let notFound = false;
  let journeyBeats: JourneyBeat[] = [];
  /**
   * THE LINEAGE RECORDS.
   *
   * The API returns the FULL record -- the role, the explanation, the
   * confidence level, the uncertainty note -- because the journey's
   * lineage block needs all of it: the blueprint asks for "real, linked
   * Gustale lineage and family records" that "preserve direction,
   * uncertainty and citations".
   */
  let journeyLineages: DishJourneyLineage[] = [];
  /**
   * THE MOVEMENTS.
   *
   * They are claimed transmissions between two chapters, and each one
   * exists ONLY because a historical record supports it. A movement is
   * never inferred from chapter order, map proximity, a shared name, a
   * shared ingredient or a lineage link.
   *
   * They were fetched by the API all along and simply not read here.
   */
  let journeyMovements: JourneyMovement[] = [];

  /**
   * THE GAP LINE.
   *
   * §4.6: "What the records don't show yet" -- the gap, "Searched:
   * ‹where› (‹when›).", "Add a source →".
   *
   * It comes from the journey response, which carries the dish's open
   * gap rows: what the records do not show, where the search was done,
   * and when.
   *
   * It is NULL when the dish has no open gap -- and the box is then
   * absent, not empty. A gap box over nothing would promise a hole that
   * is not there.
   */
  let journeyGap: DishJourneyResponse["gap"] = null;

  /**
   * THE BEATS THE READER MAY SEE.
   *
   * The same rule the API applies, applied on the web side so the mock
   * and snapshot builds cannot show what the live site hides: a beat is
   * public only when it has a source AND a locator AND its source is
   * not a discovery-only reference work (G2 -- Wikipedia and Wikidata
   * are never a source).
   *
   * It is computed HERE, at the page level, because BOTH the journey
   * island and the static claim list need the same list. A second copy
   * of the rule would be a second answer to the same question.
   *
   * It is computed AFTER the fetch, because the beats arrive with it.
   */
  let visibleJourneyBeats: JourneyBeat[] = [];
  // The relations, for the Connections block. `null` means "not fetched",
  // which is DIFFERENT from `[]` — an empty array claims the dish has no
  // relations, and that is a claim.
  let relations: RelatedDish[] | null = null;
  // The journey's state: `history`, `gap` or `unavailable`. The History
  // section reads it, because "no journey records" and "the journey could
  // not be fetched" are different statements.
  /*
   * THE JOURNEY'S STATE.
   *
   * THREE states, and the difference between them matters:
   *
   *   "history"      the API answered and there are beats.
   *   "gap"          the API answered and there are NO BEATS. This is a
   *                  statement about the RESEARCH: nobody has verified
   *                  a chronology for this dish.
   *   "unavailable"  we do not know. The fetch failed, or the section is
   *                  switched off.
   *
   * It starts as "unavailable", NOT as "gap". A rejected fetch used to
   * leave the page claiming there was no dated history -- a claim about
   * the research that the failed fetch could not possibly support.
   */
  let journeyStatus: "history" | "gap" | "unavailable" = "unavailable";

  /**
   * THE BEATS AS THE READER'S ISLAND GETS THEM.
   *
   * The capture key is the site's internal name for a source. It is
   * useful to the site and it says NOTHING to a reader, so it is taken
   * out HERE, at the boundary, rather than at each place that prints a
   * source.
   *
   * Two reasons this is the right place:
   *
   * 1. The island's props are serialised into the page as JSON, so a
   *    key that was only hidden at the point of printing would still be
   *    in the page source. Cleaning it here means it is nowhere.
   *
   * 2. There is ONE rule, not one rule per rendering site. A source
   *    that is clean in the bibliography and dirty in the card is a
   *    source that leaks in one of the two places -- and that is exactly
   *    the bug this fixes.
   *
   * The LOCATOR keeps its words. Only the key goes: a locator is a
   * pointer into a source, and a quotation is not ours to edit.
   */
  // How many journey chapters exist but are not published (GUS-243). The
  // legacy-chapter filter withholds a beat with no located, non-Wikipedia
  // source. The count lets the History section say "this history is still
  // being researched" rather than implying the dish had none.
  let journeyWithheld = 0;
  // The depth reader's five sections.
  //
  // `null` means "not fetched"; an empty payload means "fetched, and
  // this dish has no depth rows". The reader renders nothing for
  // either, but the difference matters to the BUILD: a failed fetch is
  // a broken API and is logged, while a dish with no rows is a fact
  // about the content.
  let depth: DishDepthResponse | null = null;
  // The published recipes for this dish, for the Recipes block.
  //
  // The recipe FEED is fetched once for the whole build and grouped by
  // dish (lib/recipeHubData.ts), so this costs one request for the build
  // rather than one per page. There are zero published recipes today, so
  // the list is empty and the block renders its empty state.
  let hubRecipesForThisDish: RecipeSummary[] = [];

  if (isGeo) {
    try {
      data = await getDishDetail(slug, language ? { language } : {});
    } catch (err) {
      // A 404 means the dish does not exist: bake the not-found state and
      // carry on. That is a fact about the CONTENT.
      //
      // Anything else is a broken API. Baking a not-found page over it
      // would put a static file on disk that nginx serves with HTTP 200,
      // so a status-code check cannot see it and the deploy goes green
      // while the site serves not-found pages instead of dish pages.
      // So the build STOPS.
      //
      // The realistic cause is systematic -- a wrong column name or a
      // missing migration hits every dish -- so failing on the first one
      // saves the rest of the build.
      if (isApiNotFound(err)) {
        notFound = true;
      } else {
        throw buildAbort(`GET /api/dishes/${slug}`, err);
      }
    }

    if (data) {
      // A photograph taken from an archive can carry its uploader's file name
      // as its alternative text, in the uploader's language. That is not a
      // description an English reader can use, so the plain one stands.
      const { name } = data.dish;
      const spoken = data.locale ?? "en";
      data = {
        ...data,
        media: data.media.map((m) =>
          m.altText && !isDisplayCopy(m.altText, spoken)
            ? { ...m, altText: `${name}, a photograph of the dish` }
            : m,
        ),
      };

      // Fetch the optional sections together so associations are readable before hydration.
      const [atlas, journey, rel, depthResult] = await Promise.allSettled([
        getDishAtlas(data.dish.slug),
        getDishJourney(slug),
        getDishRelations(data.dish.slug),
        getDishDepth(slug),
      ]);
      if (atlas.status === "fulfilled") atlasData = atlas.value;
      // A dish with no depth rows is NOT a failure. The endpoint
      // answers 200 with empty sections, and the reader then renders
      // nothing. A FAILED fetch is logged and leaves `depth` null,
      // which renders the same thing -- but the log is how a broken
      // endpoint is told apart from a dish that has no depth yet.
      if (depthResult.status === "fulfilled") {
        depth = depthResult.value;
      } else {
        console.error(
          "[dishes/:slug] the depth fetch failed -- the depth sections will not render:",
          depthResult.reason,
        );
      }
      if (journey.status === "fulfilled") {
        journeyBeats = journey.value?.beats ?? [];
        journeyLineages = journey.value?.lineages ?? [];
        journeyGap = journey.value?.gap ?? null;
        journeyMovements = journey.value?.movements ?? [];
        visibleJourneyBeats = visibleBeats(journeyBeats);
        journeyWithheld = journey.value?.withheld ?? 0;
        /*
         * ONLY A SUCCESSFUL FETCH MAY SAY "gap".
         *
         * The API's own status is used when it gives one. When it does
         * not, the state is DERIVED from the beats: no beats means the
         * research has no chronology, which is a gap. But that
         * conclusion is only available once the fetch has succeeded.
         */
        journeyStatus =
          journey.value?.status ??
          (journeyBeats.length > 0 ? "history" : "gap");
      } else {
        /*
         * THE FETCH FAILED.
         *
         * So we say so. The section is not rendered, and the page does
         * not claim that the dish has no history -- because we do not
         * know that.
         */
        journeyStatus = "unavailable";
        console.error(
          "[dishes/:slug] the journey fetch failed -- the History section will not render:",
          journey.reason,
        );
      }
      // A failed relations fetch leaves `relations` null, and the
      // Connections block is then not rendered at all. An empty page is
      // better than a page that says "this dish is not related to
      // anything" because the request failed.
      if (rel.status === "fulfilled") {
        // The API groups the relations by type; the page wants one flat
        // list, and the grouping is re-derived on the client from the
        // relation type itself. Grouping twice would let the two disagree.
        relations = Object.values(rel.value?.relationsByType ?? {}).flat();
      }

      // The recipes for the Recipes block. The feed is memoised for the
      // whole build, so this does not add a request per page.
      //
      // The `apiBase` guard is the same one the hub block above has. It
      // was missing here, so a build with NO `PUBLIC_API_BASE` called
      // `getHubRecipes(undefined)`, and the fetch was made against the
      // string "undefined" -- a request to a URL that does not exist.
      // The catch swallowed it and the block rendered its empty state, so
      // the failure was invisible.
      if (!apiBase) {
        hubRecipesForThisDish = [];
      } else {
        try {
          const byDish = await getHubRecipes(apiBase);
          hubRecipesForThisDish = byDish.get(data.dish.slug) ?? [];
        } catch (err) {
          // A failed fetch must not fail the build. The Recipes block then
          // renders its empty state, which is where it starts anyway.
          console.error(
            "[dishes/:slug] the recipe feed fetch failed — the Recipes block will show its empty state:",
            err,
          );
        }
      }
    }

    if (!data && !notFound) notFound = true;
  }

  /* THE INGREDIENT PAGES THAT EXIST.
   *
   * The stack's ingredients link to `/ingredients/<slug>/`, and those
   * pages are PRE-RENDERED from the API's published ingredient list. So
   * a slug that is not in that list has no page, and a link to it is a
   * dead link.
   *
   * The list is fetched ONCE for the whole build and cached (see
   * lib/ingredientPages.ts), so this costs one request for the build
   * rather than one per dish page.
   *
   * A failed fetch leaves the set EMPTY, which means every ingredient
   * is rendered as plain text. That is the safe failure: an empty set
   * can never produce a dead link. */
  const ingredientPageIndex = await getIngredientPageIndex();
  const sourcePageIndex = await getSourcePageIndex();

  /* THE SAME LIST, IN THE FORM THE ISLAND CAN CARRY.
   *
   * A Set does not survive Astro's island serialisation -- JSON has no
   * Set, so the island would receive an object, the lookup would answer
   * "no" for every ingredient, and every ingredient would render as
   * plain text. The bug would look like a working page rather than
   * like a failure.
   *
   * So the ARRAY crosses the island boundary, and the server-rendered
   * path keeps the Set. Both are accepted by the component and the
   * helper, so neither caller has to care which one it has.
   *
   * The array is sorted, so the serialised props are stable between
   * builds -- an unsorted Set serialises in insertion order, which the
   * API happens to return alphabetically, but nothing guarantees that.
   */
  const ingredientPageSlugs = [...ingredientPageIndex].sort();

  // 404 status when slug isn't a real dish. This is the SEO-critical fix:
  // previously the SPA fallback returned 200 OK with the home page HTML for
  // /dishes/<slug>, which made every bad URL look like the same page to Google.

  /**
   * The place associations, in the shape the facts table reads.
   *
   * The facts table wants a place's NAME, the kind of association and the
   * evidence state. The atlas gives the relationship, the name and the
   * evidence status — so this is a rename, not a new claim.
   *
   * Only PLACE entities are used. A community or a practice is not a
   * place, and the row is labelled "Associated with", which means a
   * place.
   */
  /*
   * THE DEPTH SECTIONS' AVAILABILITY.
   *
   * Computed from the SAME payload the reader renders from, so the nav
   * and the page cannot disagree. A dish with no depth rows gets all
   * five flags false, and the nav offers none of the depth links.
   */
  const depthCulture =
    (depth?.culture.length ?? 0) > 0 || (data?.accompaniments?.length ?? 0) > 0;
  const depthVenues =
    (depth?.venues.today.length ?? 0) > 0 ||
    (depth?.venues.history.length ?? 0) > 0;
  const depthNames = (depth?.nameTrail.length ?? 0) > 0;
  const depthStories = (depth?.stories.length ?? 0) > 0;
  /* THE ANATOMY FLAG.
   *
   * The depth API returns an anatomy OBJECT for every dish --
   * { media: null, parts: [] } for the ones that have no anatomy.
   * So the object existing is not the signal; a drawing with parts
   * on it is.
   *
   * Both are needed. A drawing with no parts has nothing to mark,
   * and parts with no drawing have nothing to mark them ON. */
  const depthAnatomy =
    (depth?.anatomy.parts.length ?? 0) > 0 && depth?.anatomy.media != null;

  /* THE NAMES THE READER MAY SEARCH FOR.
   *
   * Three kinds, and the reader is told which is which: the dish's
   * own name, a documented alias, and a variant. Every name keeps
   * its own script and its accents -- a search for "Cafe de Hoi"
   * when the record says "Café de Hội" finds nothing.
   *
   * The native name is the one the dish carries at home, and it is
   * what the copy control offers, because that is the name the
   * reader will have to say at the table.
   */
  /* THE DISH'S OWN NAME IN ITS OWN SCRIPT.
   *
   * "重庆火锅" for Chongqing hot pot. This is what the copy control
   * offers, because that is the name a diner shows at the table -- at a
   * table in Chongqing, "Chongqing hot pot" is not what anyone says.
   *
   * It comes from the SHARED helper, not from a second copy of the
   * rules: the origin's language has to be established, and the name
   * has to be shown to be a name at home rather than an exonym. Both
   * of those decisions already exist, and a second copy of them would
   * be a second answer to the same question.
   */
  const findItOwnNativeName =
    ownLanguageName(
      data?.names ?? [],
      data?.dish?.name ?? "",
      data?.origin?.isoCode ?? null,
    )?.name ?? null;

  const findItNames = buildFindItNames(
    data?.dish?.name ?? "",
    data?.names ?? [],
    data?.variants ?? [],
    findItOwnNativeName,
  );

  /* PHASE D -- THE PRACTICE NOTES.
   *
   * The depth record carries the dish's preparations, its sensory
   * portrait, its "at the table" instructions, its kitchen questions,
   * its present-day contexts and its optional interactive study.
   *
   * `buildDishChapters` places all of them, questions with their answers
   * included. This section only carries the interactive study.
   *
   * The section is built by `buildPracticeSection`, which decides what
   * has earned its place. It is the SAME function the component uses, so
   * the page and the island cannot disagree about whether a comparison
   * exists. */
  const practiceSection = buildPracticeSection(depth?.practice?.notes);

  /*
   THE HISTORY SECTION'S DATA (DISH-PAGE.md §4.6).

   THE CHAPTERS THE READER SEES.

   `visibleJourneyBeats` is already filtered by the page -- a beat with
   no source, or a Wikipedia-only beat with no locator, is withheld,
   because a claim nobody can check does not go on a public page. So
   the section is built from the FILTERED list and never filters
   again.

   THE SOURCE NUMBERS.

   §4.6: "evidence label + `[n]` source, locator".

   The `[n]` is the site's mono source reference. The Sources SECTION
   does not number its list yet -- that is §4.11's work, in a later
   step -- so the number a chapter shows is the number of the source
   within the JOURNEY's own list: the sources the chapters cite, in the
   order the chapters cite them.

   That is a real number and it is stable: a reader who sees "[3]"
   under one chapter and "[3]" under another knows it is the same
   document. It is NOT the same number the Sources section will use
   when §4.11 lands, and the reference does not LINK to a
   `#source-3` anchor that does not exist -- a link to a missing anchor
   is a dead end for the reader and for the keyboard, and the site's
   own rule is that every link must reach real content.

   So the number is shown, and the title and the locator sit beside it,
   so the reader can identify the document without a link.
*/
  /*
   THE FOUR CHAPTERS.

   One call decides which chapter owns each record and which records are a
   second telling of the same fact. Everything below reads its result, so
   the timeline, the map, the numbers and the ledger cannot disagree.
   See editorial/chapters.ts.
*/
  // The depth record is served in English whatever locale was asked for, so
  // its copy is checked against the locale the API says it answered in.
  const copyLocale = data?.locale ?? "en";
  const chapters = buildDishChapters({
    dishName: data?.dish?.name ?? "",
    locale: copyLocale,
    countryName: data?.origin?.name ?? null,
    isoCode: data?.origin?.isoCode ?? null,
    summary:
      data?.divergence?.entityRole === "HOMONYM_HUB"
        ? null
        : (data?.divergence?.disambiguationSummary ?? null),
    about: data?.dish?.longDescription ?? null,
    sensory: data?.sensoryProfile ?? null,
    serving: data?.servingProfile ?? null,
    accompaniments: data?.accompaniments ?? [],
    places: (atlasData?.placesAndTraditions ?? [])
      .filter((a) => a.entityKind === "place" && a.name)
      .map((a) => ({ id: a.id, name: a.name ?? "", sources: a.sources ?? [] })),
    variants: (data?.divergence?.variants ?? []) as never,
    depth,
    beats: beatsForTheReader(visibleJourneyBeats),
    sources: data?.sources ?? [],
  });
  const historyBeats = chapters.chronicle.beats;

  /*
   PRODUCTION METADATA STAYS OUT OF THE PAGE.

   The API names the tool and model that drew a diagram. An island's props
   are serialised into the HTML, so passing the record through would publish
   them even though nothing prints them. The page needs one fact: whether
   the drawing is an AI-assisted diagram.
*/
  if (depth?.anatomy.media?.aiIllustration) {
    const { aiIllustration, ...media } = depth.anatomy.media;
    depth = {
      ...depth,
      anatomy: {
        ...depth.anatomy,
        media: {
          ...media,
          credit: null,
          aiIllustration: { scopeCaption: aiIllustration.scopeCaption },
        },
      },
    };
  }

  /** The header's pills: the core of the dish, by structural role. */
  const madeWith = buildMadeWith({
    dishName: data?.dish?.name ?? "",
    ingredients: data?.ingredients ?? [],
    parts: depthAnatomy ? (depth?.anatomy.parts ?? []) : [],
    variants: (data?.divergence?.variants ?? []) as never,
  });
  const regionalSlugs = new Set(madeWith.variantOnly.map((p) => p.slug));

  /*
  THE INGREDIENTS, IN THE SHAPE THE "WHAT'S IN IT" SECTION TAKES.

  The section needs the name, the slug, the taxonomy category and the
  optional flag -- and nothing else. In particular NOT the quantity:
  §4.4 says "never quantities", because a quantity is a recipe fact
  and this section is not a recipe.
*/
  const madeOfIngredients = (data?.ingredients ?? []).map((ingredient) => ({
    name: ingredient.name,
    slug: ingredient.slug,
    category: ingredient.category ?? null,
    isOptional: ingredient.isOptional === true,
    // An ingredient only one regional form uses says so in the list.
    role: regionalSlugs.has(ingredient.slug)
      ? ("regional_variation" as const)
      : ingredient.role,
    regionalScope: ingredient.regionalScope ?? null,
    components: ingredient.components,
  }));

  /*
   THE "CONTINUE EXPLORING" PATHS' CANDIDATES (§4.10).

   Four paths, each only when it returns something:
     Same thread · Same family · Shares a key ingredient ·
     Eaten in the same place.

   "Same family" comes from the dish's own family relations -- the
   ones the Connections column does NOT show, because a path may not
   repeat a dish the page already has.

   "Shares a key ingredient" comes from the shared-ingredient
   relations.

   "Eaten in the same place" comes from the dish's place: the other
   dishes the site's record puts there.

   The exclusion of what the page already shows happens in
   `DishStep5`, where the Variants and the Connections columns are
   known -- so the candidates here are just what the API knows.
*/
  /*
   THE DISH LIST.

   §4.10's paths need two things from it: the COVER -- so a dish with
   a photograph can lead its path -- and the dish's PLACE and FAMILY,
   which are what "Eaten in the same place" and "Same family" are
   built from.

   It is one fetch for the whole build, memoised, and the page already
   asks for it for the recipes hub.
*/
  const dishSummaries = await getHubDishSummaries(apiBase ?? "");

  /*
   THE STEP 5 DATA.

   `data` is null until the fetch settles, and the paths are built
   from it -- so they are computed inside the guard, where `data` is
   narrowed, and default to the EMPTY lists otherwise.

   The empty lists are not a placeholder: a dish whose detail fetch
   failed has no connections, no variants and no paths, and that is
   the truth the page already shows in every other section.
*/
  const dishSummary = data
    ? dishSummaries.get(data.dish.slug ?? "")
    : undefined;
  const dishPlaceName = dishSummary?.originName ?? data?.origin?.name ?? null;
  const dishFamilySlug = dishSummary?.familySlug ?? null;

  /*
   THE COVER, AS A THUMBNAIL.

   §4.10: "with a cover first". So the candidate carries its cover,
   and the ordering puts a covered dish ahead of an uncovered one.
*/
  function coverUrl(
    summary: { cover?: { publicUrl: string | null } | null } | undefined,
  ): string | null {
    return summary?.cover?.publicUrl ?? null;
  }

  /*
   "EATEN IN THE SAME PLACE".

   The other dishes the record puts in this dish's place.
*/
  const samePlaceDishes =
    dishPlaceName && data
      ? [...dishSummaries.values()]
          .filter(
            (summary) =>
              summary.slug !== data.dish.slug &&
              summary.originName === dishPlaceName,
          )
          .map((summary) => ({
            slug: summary.slug,
            name: summary.canonicalName,
            nativeName: null,
            placeName: dishPlaceName,
            thumbnail: coverUrl(summary),
          }))
      : [];

  /*
   "SAME FAMILY".

   The other dishes in this dish's classification.
*/
  const sameFamilyDishes =
    dishFamilySlug && data
      ? [...dishSummaries.values()]
          .filter(
            (summary) =>
              summary.slug !== data.dish.slug &&
              summary.familySlug === dishFamilySlug,
          )
          .map((summary) => ({
            slug: summary.slug,
            name: summary.canonicalName,
            nativeName: null,
            placeName: summary.originName ?? null,
            thumbnail: coverUrl(summary),
          }))
      : [];

  /*
   THE THREADS.

   §4.8's "Threads" -- a line of thinking the dish sits on. The API's
   own threads are not in the capture, so the threads come from the
   dish's family relations, where the family IS the thread: the line
   of thinking both dishes are examples of.

   And they are RESEMBLANCES -- the dishes share a shape, they do not
   descend from one another -- so each row carries the note about
   membership not being descent.
*/
  const dishThreads = (relations ?? [])
    .filter((relation) => relation.relationType === "family")
    .map((relation) => ({
      slug: relation.slug,
      name: relation.name,
      /*
        THE ROLE.

        "Family member" -- what the dish IS in this thread. And the
        thread is a RESEMBLANCE: the two dishes share a shape, they do
        not descend from one another. So the row carries the note
        about membership not being descent.

        The EXPLANATION is the relation's own reason -- the sentence
        that says why the two dishes are in the same family. It is
        what makes the row understandable, and it is cut at thirty
        words by the component.
    */
      role: "Family member",
      explanation: relation.reason ?? null,
      isResemblance: true,
    }));

  /*
   THE MAP'S POINTS AND LINES.

   §4.6: "Lines only for recorded movements."

   A point exists only for a chapter that HAS a position -- a chapter
   with no coordinates cannot be put on a map, and inventing one for it
   would be a claim about where the record is.

   And a line exists only where a movement row exists, which it does
   only when a historical record supports it. Chapter order and map
   proximity never produce one.
*/
  const journeyMapPoints = historyBeats
    .filter(
      (beat) => typeof beat.lat === "number" && typeof beat.lng === "number",
    )
    .map((beat, index) => ({
      id: beat.id,
      number: index + 1,
      placeName: displayCopy(beat.placeName, copyLocale) ?? "",
      lat: beat.lat,
      lng: beat.lng,
    }));

  const journeyMapLines = journeyMovements
    .filter((movement) => {
      const from = journeyMapPoints.find((p) => p.id === movement.fromBeatId);
      const to = journeyMapPoints.find((p) => p.id === movement.toBeatId);
      return Boolean(from && to);
    })
    .map((movement) => ({
      id: movement.id,
      fromId: movement.fromBeatId,
      toId: movement.toBeatId,
    }));

  /*
   THE PHONE'S SUMMARY LINE.

   §4.6: "the first 3 chapters, then 'Chapters 04–‹n›: ‹first place,
   year› to ‹last place, year› →'".

   The line names the FIRST of the remaining chapters and the LAST
   one, so the reader knows the shape of what they are not seeing --
   which is more useful than a bare count.
*/
  /*
   THE "ADD A SOURCE" LINK.

   COMPONENTS.md's `EmptyState`: the "Add it →" link goes to
   "/contribute?dish=<slug>&section=<id>". The query carries the dish
   and the SECTION, so the reader arrives with the thing they were
   reading already chosen.

   The contribute page does not read the query YET -- it is a plain
   page today. So the link goes to the page, which exists and is
   about contributing, and the query is the CONTRACT the design sets
   out. A link to a missing PAGE would be a dead end; a link to an
   existing page with a query it does not yet read is not.
*/
  const contributeHref = `/contribute?dish=${encodeURIComponent(
    data?.dish?.slug ?? "",
  )}&section=history`;

  /** "Singapore, 1912", in the page's own script. */
  const beatWhere = (beat: JourneyBeat | undefined) =>
    [
      displayCopy(beat?.placeName, copyLocale),
      displayCopy(beat?.dateLabel, copyLocale) ?? beat?.yearApprox,
    ]
      .filter(Boolean)
      .join(", ");
  const PHONE_CHAPTER_LIMIT = 3;
  const hiddenChapters = historyBeats.length - PHONE_CHAPTER_LIMIT;
  const journeySummary =
    hiddenChapters > 0
      ? `Records ${String(PHONE_CHAPTER_LIMIT + 1).padStart(2, "0")}–${String(historyBeats.length).padStart(2, "0")}: ${beatWhere(historyBeats[PHONE_CHAPTER_LIMIT])} to ${beatWhere(historyBeats[historyBeats.length - 1])} →`
      : null;

  /*
   THE COUNTRY'S STATUS COMES FROM THE PAGE'S OWN CLAIMS.

   The association row is `legacy_unreviewed` for nearly every dish, a value
   nobody updates when research arrives. When a Documented record on this
   page places the dish in its country, the row takes that status -- in the
   header AND in the places list, so the two cannot contradict each other.

   It is an association, never an origin: `documentedOriginAssociation`
   below still reads the atlas row alone, so this can never place the
   origin pin.
*/
  const rolledUp = (a: {
    name?: string | null;
    isoCode?: string | null;
    relationship: string;
  }) =>
    a.relationship === "legacy_unreviewed" &&
    chapters.country?.documented === true &&
    data?.origin != null &&
    (a.isoCode
      ? a.isoCode === data.origin.isoCode
      : a.name === data.origin.name);

  const atlasPlaces = (atlasData?.placesAndTraditions ?? [])
    .filter((a) => a.entityKind === "place" && a.name)
    .map((a) => ({
      name: a.name as string,
      relationship: rolledUp(a) ? undefined : a.relationship,
      status: rolledUp(a) ? "evidenced" : a.evidence?.status,
    }));

  /*
   THE PLACES, IN THE THREE GROUPS (DISH-PAGE.md §4.5).

   §4.5: "Groups: where the dish is at home → where it travelled (dashed
   mark) → unverified legacy."

   The grouping is decided by `groupForRelationship`, in one place, so
   the section and the map cannot disagree.

   THE EXPLANATION IS THE RECORD'S, NOT OURS.

   §4.5 asks for "explanation ≤ 25 words" -- what the association IS.
   The legacy associations carry no explanation (the API does not ship
   the migration's notes: they are sentences for whoever maintains the
   table), so those entries carry no explanation either, and the
   component enforces the word limit on the ones that do.
*/
  const wherePlaces = (atlasData?.placesAndTraditions ?? [])
    .filter((a) => a.entityKind === "place" && a.name)
    .map((a) => ({
      id: a.id,
      name: a.name as string,
      isoCode: a.isoCode,
      relationship: rolledUp(a) ? "documented_here" : a.relationship,
      group: rolledUp(a)
        ? ("own" as const)
        : groupForRelationship(a.relationship),
      evidenceStatus: rolledUp(a) ? "evidenced" : (a.evidence?.status ?? null),
      evidenceDispute: a.evidence?.dispute ?? null,
      reviewState: a.reviewState ?? null,
      // A place page lives at the slug of its NAME (`/places/indonesia`), the
      // same rule as the API's. The ISO code (`/places/id`) is a 404.
      href: `/places/${placeSlug(a.name as string)}`,
      numbers: chapters.placeNumbers[a.id] ?? [],
      explanation: rolledUp(a)
        ? `${chapters.country?.count} sourced ${chapters.country?.count === 1 ? "record" : "records"} on this page ${chapters.country?.count === 1 ? "places" : "place"} the dish here.`
        : (null as string | null),
    }));

  /*
   THE MAP'S PLACES.

   The map draws the associated places in teal, and it draws them as
   AREAS at the source's precision. The atlas payload carries the
   place's ISO code but not its geometry, so the map draws the ONE
   place the dish detail carries geometry for -- the origin -- and
   the list carries every place by name.

   That is the honest split: the map shows what has coordinates, the
   list shows what has a name. And it is why the map's fallback says
   "Every place is listed beside it" -- because it is true.
*/
  const mapPlaces = data?.origin
    ? [
        {
          name: data.origin.name,
          isoCode: data.origin.isoCode,
          lat: data.origin.lat,
          lng: data.origin.lng,
          entityType: data.origin.entityType,
        },
      ]
    : [];

  /*
   THE MAP'S VENUES.

   The venues are drawn as small ink squares. The depth record carries
   no coordinates for them, so they are not drawn -- the map draws
   what has a position, and the venues are named in the list.
*/
  const mapVenues: {
    id: string;
    name: string;
    lat: number | null;
    lng: number | null;
  }[] = [];

  /*
   THE ORIGIN PIN, ONLY WHEN THE RECORD DOCUMENTS IT.

   §4.5: "one origin pin only when the origin is Documented".

   THE PIN IS NOT FREE, AND THAT IS THE POINT. The dish's origin
   value is DISCOVERY data -- a Wikidata lookup, not a checked
   historical claim -- so it gets no pin on its own. The pin is for an
   origin the RECORD documents: an association whose own evidence
   state is `documented`.

   So the pin is looked up from the ATLAS's associations, by the
   place's own name and ISO code, and it appears only when one of
   them is documented. A dish whose origin is a discovery value gets a
   map with the place in it and NO pin -- which is the honest picture:
   the map can show where, but the record cannot say the dish began
   there.
*/
  const documentedOriginAssociation = (
    atlasData?.placesAndTraditions ?? []
  ).find(
    (a) =>
      a.entityKind === "place" &&
      a.evidence?.status === "documented" &&
      data?.origin &&
      (a.name === data.origin.name ||
        (a.isoCode != null && a.isoCode === data.origin.isoCode)),
  );

  const originPin =
    documentedOriginAssociation &&
    data?.origin &&
    typeof data.origin.lat === "number" &&
    typeof data.origin.lng === "number"
      ? { name: data.origin.name, lat: data.origin.lat, lng: data.origin.lng }
      : null;

  /* ── THE SECTION NAV'S LINKS ────────────────────────────────────────────
   *
   * The rail lives in `.dp-body__rail` directly after the first screen
   * (DISH-PAGE.md §3): vertical sticky column at ≥ 1200 px, horizontal
   * sticky bar under the masthead below 1200 px. Because `.dp-body` wraps
   * every section of the page body, the rail stays sticky for the entire
   * scroll at every viewport width. */
  const sectionLinks = data ? buildSectionLinks() : [];

  // A row is "related" when the matrix built it from a related_use or a
  // modern_adaptation note; everything else is a regional form. Saying
  // "28 forms" when 26 are regional and 2 are related hides the shape.
  const craftRows = chapters.craft.rows;
  const relatedRows = craftRows.filter(
    (r) => r.place === "Related form" || r.place === "Modern form",
  ).length;
  const firstScreenActionCounts = data
    ? {
        places: atlasPlaces.length,
        venues: depth?.venues.history.length ?? 0,
        recipes: hubRecipesForThisDish.length,
        chapters: historyBeats.length,
        forms: craftRows.length || data.variants.length,
        regionalForms: craftRows.length
          ? craftRows.length - relatedRows
          : data.variants.length,
        relatedForms: craftRows.length ? relatedRows : 0,
      }
    : undefined;

  return {
    data,
    atlasData,
    notFound,
    journeyBeats,
    journeyLineages,
    journeyMovements,
    journeyGap,
    visibleJourneyBeats,
    relations,
    journeyStatus,
    journeyWithheld,
    depth,
    hubRecipesForThisDish,
    ingredientPageIndex,
    ingredientPageSlugs,
    sourcePageIndex,
    madeOfIngredients,
    depthCulture,
    depthVenues,
    depthNames,
    depthStories,
    depthAnatomy,
    findItOwnNativeName,
    findItNames,
    practiceSection,
    chapters,
    madeWith: madeWith.pills,
    historyBeats,
    dishSummaries,
    dishSummary,
    dishPlaceName,
    dishFamilySlug,
    samePlaceDishes,
    sameFamilyDishes,
    dishThreads,
    journeyMapPoints,
    journeyMapLines,
    contributeHref,
    PHONE_CHAPTER_LIMIT,
    hiddenChapters,
    journeySummary,
    atlasPlaces,
    wherePlaces,
    mapPlaces,
    mapVenues,
    documentedOriginAssociation,
    originPin,
    sectionLinks,
    firstScreenActionCounts,
  };
}

export type DishPageModel = Awaited<ReturnType<typeof buildDishPageModel>>;
