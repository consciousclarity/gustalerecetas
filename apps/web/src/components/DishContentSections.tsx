/**
 * THE CONTENT SECTIONS — the dish page, in the mockup's order.
 *
 * WHY THIS IS A SEPARATE COMPONENT FROM `DishDetail`
 *
 * Because the blueprint's dish page reads in ONE order:
 *
 *     Where it belongs → History → Connections → Variants →
 *     Ingredients + Recipes → Sources
 *
 * and "Where it belongs" is the map, which is its own lazy island. If
 * the overview island (`DishDetail`) also owned the sections that come
 * AFTER the map, the map would have to be inside it — and then the map
 * would ship in the overview's JavaScript bundle instead of being
 * fetched when it scrolls into view.
 *
 * So the two are split by what they are, not by where they sit:
 *
 *   - `DishDetail` is the OVERVIEW island: cover, breadcrumb, title,
 *     the facts table, the section nav. It hydrates on load.
 *   - `DishContentSections` is the BODY: the sections, rendered to
 *     static HTML by the server. It costs no JavaScript at all.
 *   - the map stays its own `client:visible` island, between them.
 *
 * The page assembles them in the order the blueprint sets out.
 *
 * WHY THE SECTIONS ARE STATIC
 *
 * Because a section that claims something has to be the same for every
 * reader, and a section that needs no JavaScript cannot be half-loaded
 * when a reader arrives. Everything here renders on the server from the
 * data the build already fetched.
 */

import type { IngredientPageIndex } from "../lib/anatomyStack";
import type {
  DishJourneyBeat,
  DishJourneyLineage,
  DishJourneyMovement,
} from "../lib/api";
import type { RelationLike } from "../lib/dishConnections";
import { allColumns, buildConnectionColumns } from "../lib/dishConnections";
import type { DishDepthResponse } from "../lib/dishDepth";
import { hasDivergenceCards } from "../lib/dishDivergence";
import { DISH_SECTION_IDS } from "../lib/dishSections";
import { DISH_EMPTY_LINES, DISH_SECTION_KICKERS } from "../lib/dishStrings";
import { stripCaptureKey } from "../lib/journeyBibliography";
import { visibleBeats } from "../lib/journeyVisibility";
import { preparedComponents } from "../lib/preparedComponents";
import type { RecipeSummary } from "../lib/recipes";
import { sourceTierWords } from "../lib/sourceTier";
import type {
  DishCategory,
  DishCitation,
  DishDetailCore,
  DishIngredient,
  DishVariant,
} from "../types/dish";
import { DishDepthHistorySubsections } from "./DishDepthReader";
import { DishHistory } from "./DishHistory";
import { DishRecipesBlock } from "./DishRecipesBlock";
import DishDivergenceCards from "./dish/DishDivergenceCards";
import DishMadeOf from "./dish/DishMadeOf";
import {
  ConnectionsBody,
  ExploreBody,
  RecipesBody,
  SourcesBody,
  useStep5Data,
  VariantsBody,
} from "./dish/DishStep5";
import EmptyStateShell from "./dish/EmptyStateShell";
import SectionShell from "./dish/SectionShell";

export interface DishContentSectionsProps {
  dish: DishDetailCore;
  /** The dish's relations, grouped by kind. */
  relations?: RelationLike[] | null;
  variants?: DishVariant[];
  ingredients?: DishIngredient[];
  /**
   * The ingredient slugs that have an ingredient page.
   *
   * A slug that is not in this list has no page, so a link to it is a
   * dead link -- and the "What's in it" list links only to the pages
   * that exist. The name is shown either way: the ingredient is in the
   * dish whether or not it has a page of its own.
   */
  knownIngredientSlugs?: IngredientPageIndex;
  sources?: DishCitation[];
  /**
   * THE LOCATORS, BY SOURCE KEY.
   *
   * §4.11's source row shows "locators used", and the locator rides
   * with the beat, not with the source -- so a source that backs
   * three chapters carries three locators.
   */
  sourceLocators?: Record<string, string[]>;
  /** The claims each source backs -- the "Supports:" back-links. */
  sourceClaims?: Record<string, { anchor: string; title: string }[]>;
  categories?: DishCategory[];
  recipes?: RecipeSummary[];
  /**
   * THE DISH'S THREADS.
   *
   * §4.8's "Threads" -- a line of thinking the dish sits on, and the
   * dish's role in it.
   */
  threads?: {
    slug: string;
    name: string;
    role?: string | null;
    explanation?: string | null;
    isResemblance?: boolean;
  }[];
  /** The dishes the "Same thread" path can offer. */
  sameThreadDishes?: import("./dish/ContinueExploring").ExploreDish[];
  /** The dishes the "Same family" path can offer. */
  sameFamilyDishes?: import("./dish/ContinueExploring").ExploreDish[];
  /** The dishes the "Eaten in the same place" path can offer. */
  samePlaceDishes?: import("./dish/ContinueExploring").ExploreDish[];
  /** The dish's family slug -- §4.8's "‹Family›". */
  familySlug?: string | null;
  /** The edit line's editor, count and date. */
  editedBy?: string | null;
  editCount?: number | null;
  updatedOn?: string | null;
  /** The suggestion link's href. */
  suggestHref?: string;
  /** The evidence page's href. */
  evidenceHref?: string;
  /** The "All ‹n› forms" link's href. */
  allFormsHref?: string;
  /** The "Browse recipes" link's href. */
  browseRecipesHref?: string;
  /** The "Browse recipes" link's text. */
  browseRecipesText?: string;
  journeyBeats?: DishJourneyBeat[];
  journeyMovements?: DishJourneyMovement[];
  /**
   * The lineage records the journey's map cards link to.
   *
   * They are the dish's REAL, published lineage entities, and they
   * belong immediately after the journey's maps -- the blueprint asks
   * for "real, linked Gustale lineage and family records" below the
   * cards.
   */
  journeyLineages?: DishJourneyLineage[];
  /** The journey's state: `history`, `gap` or `unavailable`. */
  journeyStatus?: "history" | "gap" | "unavailable";
  /**
   * How many chapters exist but are not published (GUS-243).
   *
   * The page uses it to say the history is still being researched,
   * rather than implying the dish had none.
   */
  journeyWithheld?: number;
  /** True when the dish is published but its claims are not evidenced. */
  unevidenced?: boolean;
  /**
   * The researched depth of the dish, when it has any.
   *
   * The Name trail and the Stories are about the dish's history, so
   * they render INSIDE the History section, under its heading and
   * under its chapters. See `DishHistory`.
   *
   * WHY THE DATA AND NOT THE MARKUP
   *
   * This component is rendered from an Astro page. Astro renders a
   * React component that carries no `client:` directive by calling
   * renderToStaticMarkup on it, and that call cannot serialise a
   * React ELEMENT passed in as a prop: the element is an opaque
   * object to it, and the page fails to render with
   *
   *     Objects are not valid as a React child
   *
   * So the Astro page passes the DATA, and this component renders the
   * subsections itself. The boundary between Astro and React carries
   * values, never components.
   */
  depth?: DishDepthResponse | null;
  /** Culinary Polysemy & Geographic Divergence (migration 0077) */
  divergence?: import("../types/dish").DishDivergencePayload | null;
  /**
   * WHETHER THE JOURNEY IS PRESENTED AS MAP CARDS.
   *
   * It is a BOOLEAN, not an element, because the cards have to
   * hydrate and a static React tree cannot hold a hydrating island.
   *
   * The History section is therefore rendered by the Astro page as its
   * OWN island -- `DishJourneyIsland` -- and this component renders
   * only the sections around it. This component's claim list is the
   * FALLBACK: it renders when the journey island is not mounted, so
   * the section is never empty.
   *
   * The boundary between Astro and React carries values, never
   * components. That is not a style preference: `renderToStaticMarkup`
   * cannot serialise a React element passed in as a prop, and the
   * page fails to render with "Objects are not valid as a React
   * child".
   */
  journeyAsCards?: boolean;
}

export function DishContentSections({
  dish,
  relations = null,
  variants = [],
  ingredients = [],
  knownIngredientSlugs = [],
  sources = [],
  sourceLocators = {},
  sourceClaims = {},
  recipes = [],
  threads = [],
  sameThreadDishes = [],
  sameFamilyDishes = [],
  samePlaceDishes = [],
  familySlug = null,
  suggestHref = "/contribute",
  evidenceHref = "/evidence",
  allFormsHref = "/variants",
  browseRecipesHref = "/recipes",
  browseRecipesText = "Browse recipes →",
  journeyBeats = [],
  journeyMovements = [],
  journeyLineages = [],
  journeyStatus = "gap",
  journeyWithheld = 0,
  unevidenced = false,
  depth = null,
  divergence = null,
  journeyAsCards = false,
}: DishContentSectionsProps) {
  /*
     THE STEP 5 DATA.

     HOISTED TO THE TOP OF THE COMPONENT.

     It was computed inside an IIFE in the JSX, which put a hook in a
     nested function -- React's rules of hooks say a hook is called
     unconditionally from the top level of a component, and Biome's
     `useHookAtTopLevel` rule says the same thing. It happened to work,
     because the call was unconditional; but "happened to work" is not
     the standard.

     So the data is computed here, at the top, and the sections below
     read it.
  */
  const step5 = useStep5Data({
    relations,
    variants,
    sources,
    recipes,
    threads,
    sameThreadDishes,
    sameFamilyDishes,
    samePlaceDishes,
    familySlug,
  });

  /*
    THE INGREDIENTS, IN THE SHAPE "WHAT'S IN IT" TAKES.

    The name, the slug, the taxonomy category and the optional flag --
    and nothing else. In particular NOT the quantity: §4.4 says "never
    quantities", because a quantity is a recipe fact and this section
    is not a recipe.
  */
  const madeOfIngredients = ingredients.map((ingredient) => ({
    name: ingredient.name,
    slug: ingredient.slug,
    category: ingredient.category ?? null,
    isOptional: ingredient.isOptional === true,
    role: ingredient.role,
    regionalScope: ingredient.regionalScope ?? null,
    components: ingredient.components,
  }));
  // ── History ─────────────────────────────────────────────────────────────
  //
  // The journey beats, as claim rows. A beat with no source still gets a
  // row, and the row carries an Unverified chip — because a claim that
  // nobody has checked must not appear, but a reader looking for the
  // history must be told that it is missing and why.
  //
  // GUS-243, the legacy-chapter filter: a beat with no source AND no
  // locator, or whose only source is a reference work (G2 — Wikipedia
  // is not a source), is withheld. It is not rendered with a chip,
  // because there is nothing to attach the chip to and nothing the
  // reader could check. The API already withholds them; this is the
  // same rule on the web side, so the mock and snapshot builds cannot
  // show what the live site hides.
  const visibleJourneyBeats = visibleBeats(journeyBeats);
  const hasHistory =
    journeyStatus === "history" && visibleJourneyBeats.length > 0;

  // ── Connections ─────────────────────────────────────────────────────────
  // ALL THREE COLUMNS, always (D21-11).
  //
  // This used to be `populatedColumns(...)`, and the section was then
  // skipped entirely when the result was empty. The blueprint asks for
  // "the three Connections columns (Resembles · Influenced by · Same
  // family), each with a short empty state when it has no data" --
  // so the columns are always there, and each one says what it has.
  const connectionColumns = allColumns(buildConnectionColumns(relations ?? []));

  // ── Variants ────────────────────────────────────────────────────────────
  const hasVariants = variants.length > 0;

  // ── Ingredients + Recipes ───────────────────────────────────────────────
  const hasIngredients = ingredients.length > 0;

  // THE INGREDIENTS, SPLIT BY KIND (the second review, D21-10).
  //
  // "Ingredients: no quantities ("500 Béchamel sauce"), and a prepared
  // component is listed once (D21-10)."
  //
  // The page printed the béchamel TWICE -- once in the main ingredient
  // list and once under "Prepared components" -- and the second copy
  // carried a QUANTITY ("500 g Béchamel sauce"), which is how an
  // ingredient list turns into half a recipe.
  //
  // So:
  //
  //   1. NO QUANTITIES anywhere in the ingredient lists. A dish page
  //      says what a dish is made of; the quantity belongs to the
  //      recipe, which has its own section.
  //
  //   2. EACH INGREDIENT APPEARS ONCE. A prepared component is a
  //      KIND of ingredient, not a second ingredient, so it is listed
  //      ONLY under "Prepared components" and is taken OUT of the main
  //      list. The main list holds the raw ingredients; the prepared
  //      list holds the ones that are themselves made.
  //
  // Both lists are the SAME list, partitioned -- never a copy. A dish
  // with no prepared components simply has no second list, and the
  // heading does not appear.
  const components = preparedComponents(ingredients);
  const componentIds = new Set(components.map((c) => c.ingredientId));
  const plainIngredients = ingredients.filter(
    (ing) => !componentIds.has(ing.ingredientId),
  );

  // ── Sources ─────────────────────────────────────────────────────────────
  const hasSources = sources.length > 0;

  // THE EDIT LINE'S THREE PARTS (the second review, D21-8).
  //
  // "Edited by Alejandro · N edits · last updated YYYY-MM-DD"
  //
  // Each part is taken from the record and is OMITTED when the record
  // does not carry it. The date is always there -- it is the one thing
  // every record has -- and the name and the count are printed only
  // when they are real. An entry with no editor is not "edited by
  // anyone", and saying so would be a false claim.
  const editedBy = dish.lastEditedBy?.displayName?.trim() || null;
  const editCount = typeof dish.editCount === "number" ? dish.editCount : null;
  const updatedOn = dish.updatedAt
    ? new Date(dish.updatedAt).toISOString().slice(0, 10)
    : null;

  return (
    <>
      {/* ─── History ──────────────────────────────────────────────────── */}
      <section className="dish-content__section dish-history-block">
        {/*
          THE HISTORY SECTION.

          When the journey is presented as MAP CARDS, the section is
          rendered by the Astro page as its OWN island -- so the cards
          can hydrate -- and this component renders NOTHING here. The
          island owns the heading, the id and the empty state.

          When it is not, this component renders the claim list, which
          is the pre-Phase-B presentation and the fallback for a dish
          whose journey the page could not supply.
        */}
        {/*
          THE HISTORY SECTION IS RENDERED BY THE ASTRO PAGE.

          WP-V3 Step 4 moved it out of this component: the section now
          holds claims in the server HTML, with the journey map beside
          them, and the map is a HYDRATING ISLAND.

          And an island cannot be a child of a static React tree -- it
          fails the page's render with "Objects are not valid as a
          React child". So the page renders the section and the map as
          SIBLINGS, and this component renders NEITHER.

          So the old claim-row list and the old name-trail and stories
          subsections are gone from here -- otherwise the page would
          carry TWO History sections, and the id `history-heading`
          twice, and the rail's link would land on the first of them.
        */}
        {null}
      </section>

      {/* ─── Ingredients ─────────────────────────────────────────────── */}
      {/* The mockup puts Ingredients and Recipes in ONE horizontal row.
          WP-V3 Step 5 moves Recipes OUT of the pair: §4.9 gives
          Recipes its own herb-green theme scoped to its section, and a
          section that tints its own background cannot sit in a row with
          a section that does not. */}
      {/* ─── Ingredients ─────────────────────────────────────────────── */}
      {/*
          THE INGREDIENTS, ON THEIR OWN.

          The mockup put Ingredients and Recipes in ONE horizontal row,
          and they were siblings in a two-column grid.

          WP-V3 Step 5 takes Recipes OUT of that row, because §4.9
          gives Recipes a herb-green theme SCOPED TO ITS SECTION. A
          section that tints its own background cannot sit in a row
          with a section that does not: the grid would put a green
          panel beside a cream one and the two would read as different
          pages rather than as two sections of one page.

          So the pair grid goes, and Ingredients stands on its own.
      */}
      <div className="dish-content__pair">
        <SectionShell
          id={DISH_SECTION_IDS.ingredients}
          title="What's in it"
          kicker={DISH_SECTION_KICKERS.whatsInIt}
          density={hasIngredients ? "rich" : "empty"}
          className="dish-content__section dish-ingredients-block"
        >
          {/*
            THE DESIGN LANE'S "WHAT'S IN IT".

            WP-V3 Step 2 replaces this section's BODY with
            `DishMadeOf`, which is DISH-PAGE.md §4.4:

              * "Also in it" -- the ingredients the legend does not
                already name, so no name is printed twice on the page;
              * "Prepared components" -- the things the dish is built
                FROM that are themselves made;
              * and, for a dish with NO plate, the four Tier-2 layers
                (Base & medium · Aromatics & seasoning · Core &
                carrier · Optional & finishing), with an empty layer
                not rendered at all.

            THE OLD BODY WAS RIGHT AND THE OLD SHAPE WAS NOT.

            It listed the ingredients and the prepared components
            already, with no quantities and no duplicates -- the
            decisions the comments below record are still the
            decisions. What it did not do was follow the design: the
            lists were the site's old `.ing-list` / `.ing` / `.qty`
            boxes, not §4.4's two columns, and there was no layer
            structure for a dish with no plate.

            So the DECISIONS stay and the SHAPE changes, and the
            decisions are now in `DishMadeOf` -- where the reason for
            each one is written next to it.

            The prepared components come out of the same taxonomy
            (`buildAnatomyStack`), so "a prepared component" means
            one thing on the whole page.
          */}
          {hasIngredients ? (
            <DishMadeOf
              anatomy={depth?.anatomy ?? null}
              ingredients={madeOfIngredients}
              knownIngredientSlugs={knownIngredientSlugs}
            />
          ) : (
            <EmptyStateShell text={DISH_EMPTY_LINES.whatsInIt.text} />
          )}
        </SectionShell>
      </div>

      {/* ─── Step 5: Connections, Variants, Recipes, exploring, Sources ─ */}
      {/*
          THE STEP 5 SECTIONS.

          §4.8 Connections · §4.7 Variants · §4.9 Recipes ·
          §4.10 Continue exploring · §4.11 Edit line and Sources.

          THE SHELLS ARE HERE AND THE BODIES ARE IN `dish/DishStep5`.

          Because the heading owns the section's id, and the id is used
          ONCE -- in the file that renders the shell. The bodies hold
          the CONTENT and the decisions; the shells hold the heading,
          the id and the kicker.

          AND THE DATA IS COMPUTED ONCE, HERE.

          The five sections are ONE decision, and a rule crosses them: a
          dish is never shown twice. The Variants show some forms, the
          Connections columns show some relations, and "Continue
          exploring" must show NEITHER again -- so the exclusion is
          computed once, from the same data the sections render.
      */}
      <>
        {/* ─── Connections ─────────────────────────────────────────── */}
        <SectionShell
          id={DISH_SECTION_IDS.connections}
          title="Connections"
          kicker={DISH_SECTION_KICKERS.connections}
          className="dish-content__section dish-connections-block"
        >
          {/*
                  THE LEDE IS GONE.

                  The old lede said "Each column is a different kind of
                  relationship." That is a true sentence, and §4.8 says
                  the RELATIONSHIP KEY is the thing that says it -- at
                  the top right of the H2 row, beside the heading,
                  where a reader sees the three marks explained before
                  they meet them.

                  So the key replaces the lede rather than joining it.
                  Two sentences saying the same thing is a section that
                  explains itself twice.
              */}
          <ConnectionsBody
            data={step5}
            headingId={DISH_SECTION_IDS.connections}
          />
        </SectionShell>

        {/* ─── Variants ────────────────────────────────────────────── */}
        <SectionShell
          id={DISH_SECTION_IDS.variants}
          title="Variants"
          kicker={DISH_SECTION_KICKERS.variants}
          density={
            step5.variantEntries.length > 0 || hasDivergenceCards(divergence)
              ? "rich"
              : "empty"
          }
          className="dish-content__section dish-variants-block"
        >
          {hasDivergenceCards(divergence) ? (
            <DishDivergenceCards divergence={divergence} />
          ) : null}
          <VariantsBody
            data={step5}
            headingId={DISH_SECTION_IDS.variants}
            allFormsHref={allFormsHref}
          />
        </SectionShell>

        {/*
            ─── Recipes ───────────────────────────────────────────────

            THE HERB GREEN IS ON THE SECTION, NOT ON THE BODY.

            §4.9: "Herb-green theme scoped to this section." The theme
            overrides `--accent` and `--accent-dark`, and those tokens
            colour the section's HEADING -- the kicker rule and the
            title's underline -- as well as the body.

            A theme declared on the body alone would colour one link
            and nothing else, which is not a theme. So the class that
            carries the tokens goes on the shell, which IS the section.
        */}
        <SectionShell
          id={DISH_SECTION_IDS.recipes}
          title="Recipes"
          kicker={DISH_SECTION_KICKERS.recipes}
          /* §5: a section with no data takes the compact form -- the
             body already prints the one line ("No recipe yet. Browse
             recipes →"), so only the shell was still full size. */
          density={step5.recipes.length > 0 ? "rich" : "empty"}
          className="dish-content__section dish-recipes-block dp-recipes"
        >
          <RecipesBody
            data={step5}
            headingId={DISH_SECTION_IDS.recipes}
            browseHref={browseRecipesHref}
          />
        </SectionShell>

        {/* ─── Continue exploring ───────────────────────────────────── */}
        {/*
                "Continue exploring" is NOT in the rail (§4.10).

                It is not a section OF this page -- it is a set of ways
                out of it. So it renders after the sections, and the
                rail does not list it, and no heading id reaches it
                from the rail. Its heading id is NOT in
                `DISH_SECTION_IDS`, so the rail cannot link to it.
            */}
        <ExploreBody data={step5} headingId="continue-exploring-heading" />

        {/* ─── Sources ─────────────────────────────────────────────── */}
        <SectionShell
          id={DISH_SECTION_IDS.sources}
          title="Sources"
          kicker={DISH_SECTION_KICKERS.sources}
          density={sources.length > 0 ? "rich" : "empty"}
          className="dish-content__section dish-sources-block"
        >
          <SourcesBody
            data={step5}
            sources={sources}
            sourceLocators={sourceLocators}
            sourceClaims={sourceClaims}
            editedBy={editedBy}
            editCount={editCount}
            updatedOn={updatedOn}
            suggestHref={suggestHref}
            evidenceHref={evidenceHref}
          />
        </SectionShell>
      </>
    </>
  );
}

export default DishContentSections;
