/**
 * The RECIPES section (docs/design/DISH-PAGE.md §4.9).
 *
 * §4.9: "Herb-green theme scoped to this section. Cards 3 per row ≥
 * 1200 px. Every recipe shows "not yet cooked by Gustale, needs
 * review" until confirmed. Empty: compact "No recipe yet. Browse
 * recipes →"."
 *
 * THE HERB GREEN IS SCOPED TO THE SECTION
 * ---------------------------------------
 *
 * DESIGN.md §3: "Herb green appears only in the Recipes block."
 *
 * And the token file says it again: `recipesTheme` is "Only inside the
 * Recipes block and recipe pages (recipes-island.css). Never on the
 * Atlas."
 *
 * So the green is declared ON THIS SECTION -- a `--accent` override
 * scoped to `.dp-recipes` -- and not on the body and not on the page.
 * A body-level override would tint the whole Atlas, which is exactly
 * what the token file forbids.
 *
 * EVERY RECIPE SAYS IT HAS NOT BEEN COOKED YET
 * ---------------------------------------------
 *
 * "not yet cooked by Gustale, needs review" -- on EVERY recipe, until
 * somebody has actually made it. That is not a disclaimer bolted on:
 * a recipe nobody has cooked is a set of instructions of unknown
 * quality, and the reader has to be told which one they are reading.
 *
 * THREE PER ROW AT 1200 PX AND UP
 * --------------------------------
 *
 * A recipe card carries an image, a title, a timing line and a note.
 * Two per row would make each card enormous; four would make the
 * titles wrap. Three is what the spec says.
 */

import { DISH_STEP5_STRINGS } from "../../lib/dishStrings";
import type { RecipeSummary } from "../../lib/recipes";

export interface DishRecipesProps {
  /** The dish's recipes. */
  recipes: RecipeSummary[];
  /**
   * The section's heading.
   *
   * OPTIONAL: on the dish page the section shell owns the H2 and the
   * id, and this component renders the body.
   */
  heading?: string;
  /** The heading's anchor id. */
  headingId: string;
  /** The "Browse recipes →" link's href. */
  browseHref: string;
}

export default function DishRecipes({
  recipes,
  heading,
  headingId,
  browseHref,
}: DishRecipesProps) {
  return (
    <div className="dp-recipes">
      {heading ? (
        <h2 className="dp-recipes__heading" id={headingId}>
          {heading}
        </h2>
      ) : null}

      {recipes.length === 0 ? (
        <p className="dp-recipes__empty">
          {/*
              THE EMPTY STATE.

              COMPACT -- one line and a link. §4.9: 'Empty: compact "No
              recipe yet. Browse recipes →"'.

              And it is the SPEC's words, not the old sentence: the old
              one said "The dish itself is documented above", which is a
              STATUS CLAIM about the dish, and a false one.
          */}
          {DISH_STEP5_STRINGS.recipesEmpty}{" "}
          <a className="dp-recipes__empty-link" href={browseHref}>
            {DISH_STEP5_STRINGS.browseRecipes}
          </a>
        </p>
      ) : (
        <ul className="dp-recipes__cards">
          {recipes.map((recipe) => (
            <li className="dp-recipes__card" key={recipe.id}>
              <h3 className="dp-recipes__title">
                <a
                  className="dp-recipes__title-link"
                  href={`/recipes/${recipe.slug}`}
                >
                  {recipe.title}
                </a>
              </h3>

              {recipe.servings != null || recipe.prepMinutes != null ? (
                <p className="dp-recipes__timing">
                  {[
                    recipe.servings != null
                      ? `Serves ${recipe.servings}`
                      : null,
                    recipe.prepMinutes != null
                      ? `${recipe.prepMinutes} min prep`
                      : null,
                    recipe.cookMinutes != null
                      ? `${recipe.cookMinutes} min cooking`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ) : null}

              {/*
                  THE LINE THAT IS ON EVERY RECIPE.

                  Until somebody has cooked it, this recipe is an
                  untested set of instructions -- and the reader has to
                  know which kind they are reading.
              */}
              <p className="dp-recipes__status">
                {DISH_STEP5_STRINGS.recipeNotCooked}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
