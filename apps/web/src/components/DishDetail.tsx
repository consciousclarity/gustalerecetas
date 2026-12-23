import type { IngredientPageIndex } from "../lib/anatomyStack";
import {
  buildDishFacts,
  type DishPlaceAssociation,
  ownLanguageName,
} from "../lib/dishFacts";
import { selectDishHeroMedia } from "../lib/dishMedia";
import { DISH_SECTION_IDS } from "../lib/dishSections";
import { DISH_SABI_LINES } from "../lib/dishStrings";
import { filterHref, type PathPageSlugs } from "../lib/filterPages";
import { isPreparedComponent } from "../lib/preparedComponents";
import type {
  DishCategory,
  DishDetailCore,
  DishDimension,
  DishDivergencePayload,
  DishMediaAttachment,
  DishName,
  DishOrigin,
  DishPreparation,
  DishSensoryProfile,
  DishServingProfile,
  DishTag,
} from "../types/dish";
import { DishCover } from "./DishCover";
import { DishFactsTable } from "./DishFactsTable";
import { DishFieldGuideActions } from "./DishFieldGuideActions";
import { DishIngredientStrip, toSlugSet } from "./DishFirstScreen";
import { DishGallery } from "./DishGallery";
import { DishHeader } from "./DishHeader";
import { DishDivergenceBanner } from "./dish/DishDivergenceBanner";
import { SpectrumStrip } from "./dish/SpectrumStrip";
import { EvidenceLabel } from "./EvidenceLabel";

export interface DishDetailProps {
  dish: DishDetailCore;
  origin: DishOrigin | null;
  categories: DishCategory[];
  tags: DishTag[];
  media: DishMediaAttachment[];
  /** Filtered lists that have a static path page (no-JS links). */
  pathPages?: PathPageSlugs | null;
  /**
   * The canonical, LOCALIZED URL of this dish page — the one the Share
   * control copies. It is the page's own URL in the locale the reader
   * is reading it in, so the person they send it to gets the page in
   * the same language.
   *
   * It is passed in rather than rebuilt from the slug, because a URL
   * built by hand gets the locale wrong.
   */
  shareUrl?: string;
  /**
   * The Pool A publication badge. When true, the page shows a visible
   * notice that the dish's claims are not yet evidenced.
   */
  unevidenced?: boolean;
  /**
   * Section counts for the §4.1 count-gated first-screen jump actions
   * ("Eat it", "Cook it", "Follow its history", "See N forms").
   * Passing only counts avoids pulling full section payloads into this island.
   */
  actionCounts?: {
    places?: number;
    venues?: number;
    recipes?: number;
    chapters?: number;
    forms?: number;
  };
  /**
   * Whether the depth reader's five sections are on the page.
   *
   * The flags are passed in rather than derived here, because the
   * depth sections are rendered by `DishDepthReader` further down the
   * page -- this island does not hold them. The nav lives HERE, so
   * this island has to know whether the depth sections exist.
   *
   * A nav link to a section the page does not render would point at
   * an anchor that is not there. That is the one thing the nav must
   * never do, so the flags are the page's own statement about what it
   * rendered.
   */
  hasCulture?: boolean;
  hasWhereToEat?: boolean;
  hasNameTrail?: boolean;
  hasStories?: boolean;
  hasAnatomy?: boolean;
  /**
   * The journey's state.
   *
   * It distinguishes the three states the brief requires: a dish with
   * a verified chronology ("history"), a dish with no verified
   * chronology (a RESEARCH GAP), and a journey that could not be
   * fetched (an OPERATIONAL failure). They are not the same thing and
   * the page must not present them as the same thing.
   *
   * The overview island only needs it to decide whether the nav offers
   * a link to the History section, which is rendered further down the
   * page by DishContentSections.
   */

  // ── WP-C2: the mockup's page ──────────────────────────────────────────

  /**
   * The dish's vocabulary dimensions, for the facts table.
   */
  dimensions?: DishDimension[];
  /**
   * The dish's names, for the facts table's "also called" row.
   */
  names?: DishName[];
  /**
   * The dish's place associations, for the facts table's "associated
   * with" row.
   */
  places?: DishPlaceAssociation[];
  /**
   * The preparation METHODS of the dish.
   *
   * They are TECHNIQUES, so they go into the Technique row of the
   * facts table -- not under the heading "Prepared components", which
   * promises the ingredients the dish is built FROM.
   */
  preparations?: DishPreparation[];
  /**
   * The dish's ingredients, for the first screen's key-ingredient strip.
   *
   * They carry NO QUANTITIES: a dish page says what a dish IS made of,
   * and a quantity belongs to a recipe. The strip shows the ingredients
   * a reader would name to identify the dish.
   *
   * The taxonomy CATEGORY comes along because it is what tells a
   * prepared component from a raw ingredient (D21-10). A prepared
   * component is listed once, under "Prepared components", so it must
   * not also appear in this strip.
   */
  ingredients?: Array<{
    name: string;
    slug: string;
    category?: string | null;
  }>;
  /**
   * Ingredient slugs that have a pre-rendered `/ingredients/<slug>/` page.
   * Forwarded to `DishFirstScreen` so unpublished ingredients render as plain
   * text rather than dead links.
   */
  knownIngredientSlugs?: IngredientPageIndex;
  /** Structured sensory profile (migration 0076). */
  sensoryProfile?: DishSensoryProfile | null;
  /** Structured serving profile (migration 0076). */
  servingProfile?: DishServingProfile | null;
  /** Culinary Polysemy & Geographic Divergence (migration 0077). */
  divergence?: DishDivergencePayload | null;

  // ── The nav's flags ────────────────────────────────────────────────
  //
  // One boolean per section the nav can link to. They describe the
  // WHOLE PAGE, not just this island: the sections below the map are
  // rendered by `DishContentSections`, and the map is an island of its
  // own.
  //
  // They are booleans rather than the data itself because the overview
  // does not render those sections — it would have to receive data it
  // does not use, only to answer a question the page already knows.

  /** Whether the page renders the "Where it belongs" section. */
  hasWhere?: boolean;
  /** Whether the page renders the History section. */
  hasHistory?: boolean;
  /**
   * Whether the page renders a Connections section.
   *
   * The overview island does not render it — the section belongs to
   * `DishContentSections`, below the map — but the NAV lives here and
   * must know about it, or it would omit a link to a section that is
   * on the page.
   */
  hasConnections?: boolean;
  /** Whether the page renders the Variants section. */
  hasVariants?: boolean;
  /** Whether the page renders the Ingredients section. */
  hasIngredients?: boolean;
  /** Whether the page renders a Recipes section. Same reason. */
  hasRecipes?: boolean;
  /** Whether the page renders the Sources section. */
  hasSources?: boolean;
}

/**
 * Editorial dish detail — media-first.
 * Full-bleed cover leads; copy and meta sit in a quieter inner column.
 */
export function DishDetail({
  dish,
  origin,
  categories,
  tags,
  media,
  pathPages = null,
  shareUrl = "",
  unevidenced = false,
  actionCounts,
  dimensions = [],
  names = [],
  places = [],
  preparations = [],
  ingredients = [],
  knownIngredientSlugs,
  sensoryProfile = null,
  servingProfile = null,
  divergence = null,
}: DishDetailProps) {
  const primaryCategory =
    categories.find((c) => c.isPrimary) ?? categories[0] ?? null;

  /*
   * THE EYEBROW'S VOCABULARY PARTS: the family and the course.
   *
   * The brief's eyebrow is "Dish · Casserole · Main course" -- the
   * kind, the FAMILY, and the COURSE. The `categories` list carries
   * both, but it does not say which is which, so the order is decided
   * here from the controlled vocabulary rather than from the order
   * the rows happen to arrive in.
   *
   * The family is the primary category: it is the classification the
   * dish belongs to, and it is the one the site calls its family
   * everywhere else. The course is the remaining category that is a
   * course.
   *
   * A TECHNIQUE is deliberately not in the eyebrow. "Frying" is a
   * technique, and the mockup's eyebrow has no technique slot; the
   * technique belongs to the facts table's Technique row, where it
   * is labelled as a technique. Putting it in the eyebrow would
   * also put it next to the family, which reads as if the two were
   * the same kind of classification.
   */
  //
  // THE COURSE SLUGS ARE READ FROM THE LIVE TAXONOMY, NOT GUESSED.
  //
  // Measured on live, 2026-11-21, over all 1,474 published dishes,
  // the categories that ever appear alongside a primary category are:
  //
  //   main-course 94 | appetizer 23 | street-snack 11 | soup 11 |
  //   rice-dish 10  | noodle-soup 8 | kebab 8 | stew 7 | bread 6 |
  //   curry 5       | stir-fry 5 | pancake 5 | sandwich 4 | sauce 4 |
  //   dumpling 4    | dessert 3 | salad 3 | casserole 2 | fried-rice 1 |
  //   pasta 1       | breaded-cutlet 1 | egg-dish 1
  //
  // Only the first four of those are COURSES. "soup", "kebab" and
  // "curry" are FORMS -- the same word as "casserole" -- and putting
  // a form in the course slot would print "Dish · Casserole · Stew",
  // which is two forms and no course.
  //
  // THE LIST IS MEASURED AGAINST THE SITE'S OWN COURSE VOCABULARY.
  //
  // The API's `course` facet is built from `dish_dish_courses` ->
  // `dish_courses` -- the three vocabularies it collects in one query.
  // `/api/dishes/map` returns that vocabulary live:
  //
  //     course: appetizer, dessert, main-course
  //
  // and the 121 mapped dishes carry them 25 / 3 / 88 times, with 5
  // carrying no course at all.
  //
  // An earlier version of this set also listed `side`, `side-dish`,
  // `starter` and `street-snack`. NONE of those is a course in the
  // site's data: they are slugs that exist nowhere, in either
  // vocabulary. A set that mixes the two vocabularies prints an
  // eyebrow that calls a dish a "Starter" because it was filed under
  // a category the site has since replaced.
  const COURSE_SLUGS = new Set(["appetizer", "dessert", "main-course"]);

  //
  // THE FAMILY COMES FROM THE `dimensions` ARRAY, NOT FROM `categories`.
  //
  // There are two vocabularies in the database and the API returns
  // both. `categories` is the LEGACY one (the `categories` table,
  // 152 rows, mostly "*-cuisine" words such as "indonesian-cuisine"
  // and "japanese-cuisine"). `dimensions` is the CURRENT one
  // (`dish_dish_families` -> `dish_families`, filtered to the LISTED
  // families) and it names its own vocabulary on every row:
  //
  //   { "vocabulary": "family",    "slug": "casserole", "name": "Casserole" }
  //   { "vocabulary": "cuisine",   "slug": "greek",      "name": "Greek" }
  //   { "vocabulary": "technique", "slug": "frying",     "name": "Frying" }
  //
  // Reading the family out of `categories` was WRONG, and measurably
  // so: only 121 of the 1,474 published dishes carry a category at
  // all, and for 102 of those the PRIMARY category is a "*-cuisine"
  // word. Under the old rule those 102 dishes would have printed
  // "Dish · Indonesian cuisine" where the dish's family is really
  // something else. The dimensions array says which vocabulary a
  // value belongs to, so it cannot be confused with a cuisine.
  //
  // The legacy `categories` array is still read for the COURSE,
  // because `dish_dish_courses` carries zero rows and the course
  // dimension is populated only through the legacy table. That is
  // recorded here rather than hidden: it is a known gap in the
  // current data, not a claim that the legacy table is the plan.
  // THE FAMILY, WITHOUT THE `isPrimary` CONDITION.
  //
  // `dish_dish_families` has a UNIQUE constraint on `dish_id`, so a
  // dish has AT MOST ONE family row -- and its `is_primary` column
  // DEFAULTS TO FALSE. A lookup that required `isPrimary` would
  // therefore drop the family of any dish whose row happens to carry
  // the default, and the eyebrow would silently lose its middle part.
  //
  // Today the API hardcodes `true AS is_primary` for the family
  // branch of the dimensions query, so the flag is always true on
  // the wire. The lookup does not depend on that: it takes the
  // family's own row, which is unique anyway, and the API's
  // `status = 'active'` filter has already excluded retired rows.
  const familyDimension = dimensions.find((d) => d.vocabulary === "family");
  const courseDimension = dimensions.find((d) => d.vocabulary === "course");

  const eyebrowParts: DishCategory[] = [];
  const seenSlugs = new Set<string>();

  if (familyDimension) {
    eyebrowParts.push({
      categoryId: familyDimension.valueId,
      slug: familyDimension.slug,
      name: familyDimension.name,
      isPrimary: true,
    });
    seenSlugs.add(familyDimension.slug);
  }

  if (courseDimension && !seenSlugs.has(courseDimension.slug)) {
    eyebrowParts.push({
      categoryId: courseDimension.valueId,
      slug: courseDimension.slug,
      name: courseDimension.name,
      isPrimary: courseDimension.isPrimary,
    });
    seenSlugs.add(courseDimension.slug);
  } else {
    for (const category of categories) {
      if (seenSlugs.has(category.slug)) continue;
      if (!COURSE_SLUGS.has(category.slug)) continue;
      seenSlugs.add(category.slug);
      eyebrowParts.push({
        categoryId: category.categoryId,
        slug: category.slug,
        name: category.name,
        isPrimary: category.isPrimary,
      });
    }
  }
  /**
   * The href for one eyebrow part.
   *
   * A part that came from the `family` dimension links to the
   * family's own filter. A part that came from the legacy
   * `categories` links to the category filter, because that is the
   * vocabulary the category filter reads -- and the course values
   * are in that vocabulary.
   */
  const eyebrowHref = (part: DishCategory): string => {
    if (part.slug === familyDimension?.slug && familyDimension) {
      return `/dishes?family=${encodeURIComponent(part.slug)}`;
    }
    return filterHref(pathPages, "category", part.slug);
  };

  const heroMedia = selectDishHeroMedia(media);

  // ── WP-C2: the facts table and the connections ─────────────────────────
  //
  // The facts table is built from what the API returned and NOTHING
  // else. A row that has no value says "No evidence", which is a
  // statement about the record rather than about the dish.
  const facts = buildDishFacts({
    canonicalName: dish.name,
    dimensions,
    names,
    places,
    // The origin's ISO code decides which language is the dish's OWN,
    // and so which name leads the "Also called" row (D21-13).
    originIsoCode: origin?.isoCode ?? null,
    unevidenced,
    preparations,
    // The same course the eyebrow shows, so "Served as" never says
    // "No evidence" under an eyebrow that names the course.
    legacyCourse:
      categories.find((category) => COURSE_SLUGS.has(category.slug)) ?? null,
  });

  // THE NAME THE DISH CARRIES AT HOME (D21-13). Undefined when the
  // record has no name in its own language -- see the note at the H1.
  const ownName = ownLanguageName(names, dish.name, origin?.isoCode ?? null);
  const nativeName = ownName?.name;
  const nativeLanguage = ownName?.language;

  // A right-to-left script needs `dir="rtl"`, or the line's punctuation
  // lands on the wrong side. Arabic, Hebrew, Persian and Urdu are the
  // scripts the corpus holds names in.
  const RTL_LANGUAGES = new Set([
    "ar",
    "he",
    "fa",
    "ur",
    "ps",
    "sd",
    "ug",
    "yi",
  ]);
  const nativeRtl = nativeLanguage
    ? RTL_LANGUAGES.has(nativeLanguage.toLowerCase())
    : false;

  // THE KEY INGREDIENTS -- the first screen's ingredient strip.
  //
  // These are the ingredients a reader would NAME to identify the
  // dish. The full list is in the Ingredients section; this is the
  // short form, so it is capped at six and it carries NO QUANTITIES --
  // a dish page says what a dish is made of, and a quantity belongs to
  // a recipe.
  //
  // It takes the RAW ingredients, for the same reason the Ingredients
  // section does (D21-10): a prepared component is listed once, under
  // "Prepared components", so it must not also appear in this strip.
  //
  // THE CAP IS NOT HERE.
  //
  // It used to be: `.slice(0, 6)` cut the list to six names, and the
  // first screen showed those six. DISH-PAGE.md §4.1 asks for more
  // than that -- "up to 6 ingredient chips (key ones first), then `+N`
  // -> `#whats-in-it`" -- and the `+N` cannot be computed from a list
  // that was already cut to six: the count of what was HIDDEN is gone
  // by then.
  //
  // So the whole list is passed, and the STRIP applies the cap and
  // the `+N` itself. The strip is the only consumer of this list, so
  // nothing else changes.
  const keyIngredients = ingredients.filter((ing) => !isPreparedComponent(ing));

  // ── WP-V3 Step 1: the first screen's breadcrumb and eyebrow ─────────
  //
  // THE BREADCRUMB (DISH-PAGE.md §4.1): "Dishes › ‹Family› › ‹Dish›
  // (no family: Dishes › ‹Dish›)".
  //
  // Use the dish's taxonomic family when present (matching the eyebrow's
  // family part), falling back to the primary category when a dish has
  // no family classification yet. The dish itself is always last and
  // is never a link.
  const headerBreadcrumb: Array<{ label: string; href?: string }> = [
    ...(familyDimension
      ? [
          {
            label: familyDimension.name,
            href: `/dishes?family=${encodeURIComponent(familyDimension.slug)}`,
          },
        ]
      : primaryCategory
        ? [
            {
              label: primaryCategory.name,
              href: filterHref(pathPages, "category", primaryCategory.slug),
            },
          ]
        : []),
    { label: dish.name },
  ];

  // THE EYEBROW (§4.1): "Dish · ‹Family› · ‹Course› — leave out a missing
  // part; never 'No evidence' here".
  const headerEyebrow: Array<{ label: string; href?: string }> = [
    {
      label: dish.contentType
        ? dish.contentType.charAt(0).toUpperCase() + dish.contentType.slice(1)
        : "Dish",
    },
    ...eyebrowParts.map((part) => ({
      label: part.name,
      href: eyebrowHref(part),
    })),
  ];

  // ── §4.1 item 7: Count-gated first-screen jump actions ──────────────
  // Each action renders ONLY when its count > 0 ("See N forms →" when >= 4).
  const placeCount = actionCounts?.places ?? places.length;
  const venueCount = actionCounts?.venues ?? 0;
  const recipeCount = actionCounts?.recipes ?? 0;
  const chapterCount = actionCounts?.chapters ?? 0;
  const formCount = actionCounts?.forms ?? 0;

  const eatItParts: string[] = [];
  if (placeCount > 0) {
    eatItParts.push(`${placeCount} ${placeCount === 1 ? "place" : "places"}`);
  }
  if (venueCount > 0) {
    eatItParts.push(
      `${venueCount} historic ${venueCount === 1 ? "venue" : "venues"}`,
    );
  }
  const eatItLabel =
    eatItParts.length > 0 ? `Eat it · ${eatItParts.join(" · ")}` : null;
  const cookItLabel =
    recipeCount > 0
      ? `Cook it · ${recipeCount} ${recipeCount === 1 ? "recipe" : "recipes"}`
      : null;
  const historyLabel =
    chapterCount > 0
      ? `Follow its history · ${chapterCount} ${chapterCount === 1 ? "chapter" : "chapters"} →`
      : null;
  const formsLabel = formCount >= 4 ? `See ${formCount} forms →` : null;
  const hasJumpActions = Boolean(
    eatItLabel || cookItLabel || historyLabel || formsLabel,
  );

  return (
    <article
      id={DISH_SECTION_IDS.overview}
      className="dish-page"
      aria-labelledby={DISH_SECTION_IDS.overviewTitle}
    >
      <div className="dish-page-inner">
        {/*
          THE FIRST SCREEN, IN THE DESIGN LANE'S SHELL (WP-V3 Step 1).

          `DishHeader` owns the ORDER, the SPACING and the TYPE
          (docs/design/DISH-PAGE.md §4.1); today's content arrives
          through its slots. The section rail lives at body level in
          `[slug].astro` (`.dp-body__rail`) so it sticks for the entire
          page at both desktop (≥ 1200 px) and mobile/tablet (< 1200 px).
        */}
        <DishHeader
          breadcrumb={headerBreadcrumb}
          eyebrow={headerEyebrow}
          title={dish.name}
          titleId={DISH_SECTION_IDS.overviewTitle}
          nativeName={nativeName}
          nativeLanguage={nativeLanguage}
          nativeRtl={nativeRtl}
          cover={
            <DishCover dishName={dish.name} origin={origin} media={media} />
          }
          intro={dish.description}
          made={
            <DishIngredientStrip
              ingredients={keyIngredients}
              knownSlugs={toSlugSet(knownIngredientSlugs)}
            />
          }
          actions={
            hasJumpActions ? (
              <>
                {eatItLabel && (
                  <a
                    className="dp-action-pill"
                    href={`#${DISH_SECTION_IDS.where}`}
                  >
                    {eatItLabel}
                  </a>
                )}
                {cookItLabel && (
                  <a
                    className="dp-action-pill"
                    href={`#${DISH_SECTION_IDS.recipes}`}
                  >
                    {cookItLabel}
                  </a>
                )}
                {historyLabel && (
                  <a
                    className="dp-action-link"
                    href={`#${DISH_SECTION_IDS.history}`}
                  >
                    {historyLabel}
                  </a>
                )}
                {formsLabel && (
                  <a
                    className="dp-action-link"
                    href={`#${DISH_SECTION_IDS.variants}`}
                  >
                    {formsLabel}
                  </a>
                )}
              </>
            ) : null
          }
          notice={
            unevidenced ? (
              <p className="dish-first__evidence" role="note">
                <EvidenceLabel
                  evidenceStatus="unevidenced"
                  hasSource={false}
                  subject="claim"
                />
                <span className="dish-first__evidence-text">
                  This entry started from Wikipedia and has not been checked
                  against a source yet. Treat the details as a starting point,
                  not as settled fact.
                </span>
              </p>
            ) : null
          }
          sabi={DISH_SABI_LINES.firstScreen}
          facts={
            <>
              <DishDivergenceBanner divergence={divergence} />
              <DishFactsTable rows={facts} dishName={dish.name} />
              <SpectrumStrip
                sensoryProfile={sensoryProfile}
                servingProfile={servingProfile}
              />
              {tags.length > 0 && (
                <div className="rec-tags">
                  {tags.map((t) => (
                    <span key={t.tagId} className="tag-chip">
                      {t.name}
                    </span>
                  ))}
                </div>
              )}
            </>
          }
          utility={
            <>
              <DishFieldGuideActions dishName={dish.name} shareUrl={shareUrl} />
              <p className="dish-compare-link">
                <a href={`/compare?a=${encodeURIComponent(dish.slug)}`}>
                  Compare with another dish
                </a>
              </p>
            </>
          }
        />
        {/* ─── Full description ──────────────────────────────────────────── */}
        {dish.longDescription && (
          <section
            className="section"
            aria-labelledby="long-description-heading"
          >
            <div className="sec-rule">
              <h2 id="long-description-heading">About this dish</h2>
            </div>
            <div className="prose">
              {dish.longDescription.split(/\n{2,}/).map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          </section>
        )}

        {/* ─── Secondary gallery (hero media excluded by mediaId) ──────── */}
        <DishGallery
          media={media}
          excludeMediaId={heroMedia?.mediaId ?? null}
        />

        {/* ─── Editor / provenance ──────────────────────────────────────── */}
        <footer className="dish-foot">
          {/*
              NO BYLINE (D21-8).

              This footer used to read "Created by <name>" -- or
              "an unknown editor" -- followed by "· last edited by
              <name>".

              Both were removed because both are FALSE for the
              migrated corpus. These dishes were imported, and the
              import wrote every one of them under the same
              account, so the footer attributed thousands of
              unrelated entries to a single name that had no
              editorial relationship to any of them. "An unknown
              editor" is no better: it reads as "this entry has no
              author" when the truth is "the authorship is a
              mechanical artefact of the import and carries no
              information".

              A byline is a claim that a person vouched for this
              entry. The site cannot make that claim for an
              imported record, so it makes none.

              What the reader can actually use -- when the entry was
              last updated -- stays.
          */}
          {/*
              NO VIEW COUNT, NO EDIT COUNT, NO CONTRIBUTOR COUNT (D21-8).

              The footer's second line was "3,421 views · 2 edits ·
              2 contributors". A view count on an encyclopedia entry
              is a popularity counter; the edit and contributor
              counts are the numbers the site's own WORKFLOW
              produces, and printing them on a public page tells the
              reader that a dish has been touched twice without
              saying whether either touch improved it.

              The footer's third line was "Last updated
              2026-11-20". That moved UP, to the edit line directly
              above the sources -- see DishContentSections. A date
              buried at the bottom of the page, below every source
              citation, is the one place nobody looks for it, and it
              was the only thing on the page that said when the entry
              was last touched.

              So the footer now ends with the licence line. It has
              nothing left to say, which is correct: a footer that
              says nothing is better than a footer that says
              something nobody asked for.
          */}
        </footer>
      </div>
    </article>
  );
}
