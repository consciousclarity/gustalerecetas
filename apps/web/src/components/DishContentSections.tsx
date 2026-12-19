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
import { DishConnections } from "./DishConnections";
import { DishDepthHistorySubsections } from "./DishDepthReader";
import { DishHistory } from "./DishHistory";
import { DishRecipesBlock } from "./DishRecipesBlock";
import DishMadeOf from "./dish/DishMadeOf";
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
  categories?: DishCategory[];
  recipes?: RecipeSummary[];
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
  recipes = [],
  journeyBeats = [],
  journeyMovements = [],
  journeyLineages = [],
  journeyStatus = "gap",
  journeyWithheld = 0,
  unevidenced = false,
  depth = null,
  journeyAsCards = false,
}: DishContentSectionsProps) {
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

      {/* ─── Connections ──────────────────────────────────────────────── */}
      {/* ─── Connections ──────────────────────────────────────────────── */}
      {/*
        THE CONNECTIONS SECTION, WITH ITS EMPTY STATES (D21-11).

        The section used to disappear when the dish had no relations
        the three columns could use. A reader landing on a dish with
        no connections then saw no Connections heading at all, and
        could not tell whether the site had none or had not looked.

        The blueprint asks for all three columns -- Resembles,
        Influenced by, Same family -- each with a short empty state.
        The three are kept together for a second reason: they make
        different claims, and a reader who sees only one of them
        cannot tell which kind of connection the site is claiming.
      */}
      <SectionShell
        id={DISH_SECTION_IDS.connections}
        title="Connections"
        kicker={DISH_SECTION_KICKERS.connections}
        className="dish-content__section dish-connections-block"
      >
        <p className="dish-connections-block__lede">
          Each column is a different kind of relationship. A likeness is not a
          shared history, and a family is a classification rather than a link
          between two dishes.
        </p>
        <DishConnections columns={connectionColumns} dishName={dish.name} />
      </SectionShell>

      {/* ─── Variants ─────────────────────────────────────────────────── */}
      {/*
        THE VARIANTS SECTION, WITH ITS EMPTY STATE (D21-11).

        The section used to render ONLY when the dish had variants. A
        dish with none simply had no Variants heading at all, so a
        reader could not tell whether the site had no variants for
        this dish or had not looked.

        The brief asks for "a section with an empty state", and
        ATLAS_STYLE is the reason: "The facts table never pads. An
        empty row shows 'No evidence' ... That is an honest state, so
        don't fill a row just to avoid it." A section that vanishes is
        the same failure in a different costume -- the reader is left
        guessing.

        So the section always renders, and when there is nothing in it
        it says so in the site's own words.
      */}
      <SectionShell
        id={DISH_SECTION_IDS.variants}
        title="Variants"
        kicker={DISH_SECTION_KICKERS.variants}
        density={hasVariants ? "rich" : "empty"}
        className="dish-content__section dish-variants-block"
      >
        {hasVariants ? (
          <>
            <p className="dish-variants-block__lede">
              Named forms of the same dish, told differently across regions and
              traditions.
            </p>
            <div className="world-list">
              {variants.map((v) => (
                <a key={v.id} href={`/dishes/${v.slug}`} className="world-item">
                  <span className="pin" />
                  <span className="wnm">{v.name}</span>
                  <span className="wrg">
                    {v.creatorName ?? v.description ?? ""}
                  </span>
                </a>
              ))}
            </div>
          </>
        ) : (
          <EmptyStateShell text={DISH_EMPTY_LINES.variants.text} />
        )}
      </SectionShell>

      {/* ─── Ingredients + Recipes, side by side ─────────────────────── */}
      {/* The mockup puts these two headings in ONE horizontal row. The
          grid does it: the two sections are siblings in a two-column
          grid, and on a narrow screen they stack. */}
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

        <SectionShell
          id={DISH_SECTION_IDS.recipes}
          title="Recipes"
          kicker={DISH_SECTION_KICKERS.recipes}
          className="dish-content__section dish-recipes-block"
        >
          <DishRecipesBlock recipes={recipes} dishName={dish.name} />
        </SectionShell>
      </div>

      {/* ─── Sources ──────────────────────────────────────────────────── */}
      {/*
        THE SOURCES SECTION ALWAYS RENDERS.

        The same rule as the Variants section, and for the same
        reason: a dish with NO sources is the single most important
        gap on the page, and it was the one gap that vanished
        instead of being shown. A reader who cannot see that a
        dish has no sources will read the page's other claims as
        sourced.

        So the heading is always there, and an unsourced dish says
        so in the site's own words.
      */}
      <SectionShell
        id={DISH_SECTION_IDS.sources}
        title="Sources"
        kicker={DISH_SECTION_KICKERS.sources}
        density={hasSources ? "rich" : "empty"}
        className="dish-content__section dish-sources-block"
        above={
          <p className="dish-edit-line">
            {editedBy ? (
              <span className="dish-edit-line__editor">
                Edited by {editedBy}
              </span>
            ) : null}
            {editedBy && editCount !== null ? (
              <span className="dish-edit-line__sep" aria-hidden="true">
                {" · "}
              </span>
            ) : null}
            {editCount !== null ? (
              <span className="dish-edit-line__count">
                {editCount} {editCount === 1 ? "edit" : "edits"}
              </span>
            ) : null}
            {(editedBy || editCount !== null) && (
              <span className="dish-edit-line__sep" aria-hidden="true">
                {" · "}
              </span>
            )}
            <span className="dish-edit-line__date">
              last updated {updatedOn}
            </span>
          </p>
        }
      >
        {/* THE EDIT LINE, DIRECTLY ABOVE THE SOURCES (D21-8).

        "Last updated" used to sit in the FOOTER, at the very bottom of
        the page, below the sources. That is the one place on the page
        where nobody looks for it, and it made the only thing a reader
        can use about the entry's history the hardest thing to find.

        So it moves up, to the line that says who last touched this
        page -- and it says the WHOLE thing in one line:

            Edited by Alejandro · 3 edits · last updated 2026-11-28

        The editor's name comes from `lastEditedBy`, and the edit count
        from the record's own counter. Both are omitted rather than
        guessed when the record does not carry them: a line that said
        "Edited by an unknown editor" would be a false claim, and an
        entry that has never been edited is not "edited by" anyone.

        It is ONE line, above the source list, because that is where
        the reader is when they ask "can I trust this?" -- they have
        just read the claims and are about to look for what backs
        them.
        */}
        {hasSources ? (
          <>
            <ol className="src-list">
              {sources.map((s) => (
                <li key={s.id} className="src">
                  {/*
                    THE TIER, IN PUBLIC WORDS (D21-12).

                    The brief: "show each source's tier in public
                    words. A Wikipedia entry reads 'Reference ·
                    supports the definition only'."

                    The tier is shown BEFORE the source's title,
                    because the tier is what the reader needs in
                    order to read the title: it says what kind of
                    document this is, and therefore how much the
                    citation is worth.
                */}
                  <span className="src__tier">
                    {sourceTierWords(s.sourceClass)}
                  </span>
                  {/*
                   * THE SOURCE'S NAME.
                   *
                   * The title is preferred, then the citation text.
                   *
                   * Whichever is used, the CAPTURE KEY is taken out
                   * first: it is the site's internal name for the
                   * source, it says nothing to a reader, and on the
                   * live Chongqing dish the citation text CARRIES IT
                   * -- so it was being printed.
                   *
                   * The title is null for those sources, which is
                   * exactly why the citation text was reached at all.
                   */}
                  <span className="src__title">
                    {stripCaptureKey(s.title) ||
                      stripCaptureKey(s.citationText) ||
                      s.sourceType}
                  </span>
                  {s.url && (
                    <a className="src__link" href={s.url}>
                      {s.url}
                    </a>
                  )}
                  {s.claimText && (
                    <span className="src__note">Supports: {s.claimText}</span>
                  )}
                </li>
              ))}
            </ol>
            {/*
              THE NOTE BELOW THE LIST.

              The brief asks for exactly this line, below the list:
              "Claims without a qualifying source show as Unverified."

              It is shown ALWAYS, not only for an unevidenced dish.
              It is the reader's key to the rest of the page: it
              tells them what the word "Unverified" means when they
              meet it on a facts row or an association. Leaving it
              off the other pages makes it a note about this one
              dish rather than an explanation of the site's
              vocabulary.
          */}
            <p className="dish-sources-block__note">
              Claims without a qualifying source show as Unverified.
            </p>
          </>
        ) : (
          <EmptyStateShell text="No sources recorded yet." />
        )}
      </SectionShell>
    </>
  );
}

export default DishContentSections;
