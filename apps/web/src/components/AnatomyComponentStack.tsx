/**
 * THE TIER-2 COMPONENT STACK — the shared component.
 *
 * ONE component, TWO callers:
 *
 *   - `pages/dishes/[slug].astro`, for a dish with no anatomy at all;
 *   - `DishAnatomyExplorer.tsx`'s `AnatomyBaseline`, for a dish whose
 *     anatomy island found no drawing.
 *
 * They are the same fallback and they are the same page section, so
 * they are the same markup. Before this, the .astro path rendered a
 * heading and a paragraph and a row of pills, and the .tsx path
 * rendered a different heading and a different paragraph and a
 * different row of pills -- so a dish that fell back through one path
 * looked different from a dish that fell back through the other, and
 * the two notes said different things.
 *
 * NO HYDRATION JS
 * ---------------
 * This is a React component that renders STATIC HTML. It is used in an
 * `.astro` file with no `client:` directive, so Astro renders it to
 * HTML at build time and ships NO JavaScript for it. That matters:
 * the fallback is what the 1,400+ dishes without a plate get, and
 * making the most common case on the page the one that ships the most
 * JavaScript would be exactly backwards.
 *
 * The island caller (`DishAnatomyExplorer`) already ships JavaScript
 * for the INTERACTIVE anatomy, so rendering this component inside it
 * costs nothing extra.
 *
 * THE ICONS
 * ---------
 * Each layer carries a small botanical SVG mark. They are decorative:
 * they are `aria-hidden="true"`, because the layer's number and title
 * already say what the layer is, and a decorative mark read aloud is
 * noise. The stroke is 1.35px because that is the site's hairline
 * weight -- a heavier stroke turns an etching into an icon.
 */

import type { ReactElement } from "react";
import {
  type AnatomyLayer,
  type AnatomyStack,
  anatomyStackGapNote,
  anatomyStackNote,
  buildAnatomyStack,
  type IngredientPageIndex,
} from "../lib/anatomyStack.js";
import type { DishIngredient } from "../types/dish.js";

export interface AnatomyComponentStackProps {
  /** The dish's ingredients, in the dish's own order. */
  ingredients: readonly DishIngredient[];
  /**
   * The ingredient slugs that have an ingredient page.
   *
   * The ingredient pages are pre-rendered from the API's ingredient
   * list, so a slug that is not in it has no page. Pass the list and
   * the ingredients link; omit it and they are plain text, which is
   * better than a dead link.
   *
   * A `ReadonlySet` OR a plain `readonly string[]` -- see
   * `IngredientPageIndex` for why both are accepted. The array form
   * is what survives Astro's island serialisation.
   */
  knownIngredientSlugs?: IngredientPageIndex;
  /** The dish's name, for the note. */
  dishName: string;
  /** Whether the dish has a depth bundle (history, culture, sources). */
  hasDepthBundle?: boolean;
  /** The section heading. */
  heading: string;
}

/**
 * THE LAYER MARKS.
 *
 * Four small botanical marks, one per layer, drawn on a 24-unit grid
 * with a 1.35-unit stroke. They are the "botanical etching" half of
 * the site's visual direction, at the smallest size the site uses.
 */
const LAYER_MARKS: Record<string, ReactElement> = {
  "01": (
    // A vessel: the medium the dish is in.
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.35}
      strokeLinecap="round"
      strokeLinejoin="round"
      role="presentation"
    >
      <path d="M4.5 9.5h15c0 5.2-3.1 9-7.5 9s-7.5-3.8-7.5-9Z" />
      <path d="M3.5 9.5h17" />
      <path d="M9.5 6.2c0-1 .8-1.6 1.8-2.2" />
      <path d="M13.5 6.4c0-1.2 1-1.8 2-2.4" />
    </svg>
  ),
  "02": (
    // A sprig: the herbs and the aromatics.
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.35}
      strokeLinecap="round"
      strokeLinejoin="round"
      role="presentation"
    >
      <path d="M12 20.5V9.2" />
      <path d="M12 12.2c-3 0-5-1.6-5-4.3 3 0 5 1.6 5 4.3Z" />
      <path d="M12 14.4c3 0 5-1.6 5-4.3-3 0-5 1.6-5 4.3Z" />
    </svg>
  ),
  "03": (
    // A grain ear: the core the dish is made of.
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.35}
      strokeLinecap="round"
      strokeLinejoin="round"
      role="presentation"
    >
      <path d="M12 20.5V11" />
      <path d="M12 13.4c-2.6-1-4-3-4-5.8 2.7.8 4 2.8 4 5.8Z" />
      <path d="M12 13.4c2.6-1 4-3 4-5.8-2.7.8-4 2.8-4 5.8Z" />
      <path d="M12 9.2c-1.6-1.2-2.2-2.8-1.8-4.9 2 .8 2.6 2.4 1.8 4.9Z" />
    </svg>
  ),
  "04": (
    // A leaf: the finishing.
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.35}
      strokeLinecap="round"
      strokeLinejoin="round"
      role="presentation"
    >
      <path d="M19 5.5c0 7-4.6 11.5-11 11.5-.9 0-1.7-.1-2.5-.3C6 12.4 10.3 7 19 5.5Z" />
      <path d="M5.5 19.5c2.4-4.4 6-7.4 10.5-9.5" />
    </svg>
  ),
};

/**
 * THE COMPONENT STACK.
 *
 * It renders, in order:
 *
 *   1. the section heading;
 *   2. the editorial note -- one line, saying what is and is not
 *      there;
 *   3. the layers, each with its number, its title, its mark and its
 *      ingredients;
 *   4. the ungrouped plate, when the taxonomy did not describe
 *      everything.
 *
 * The note is rendered by the caller, not by this component, because
 * the caller knows whether the dish has a depth bundle and this
 * component does not. But the stack itself is the same either way.
 */
export function AnatomyComponentStack({
  ingredients,
  knownIngredientSlugs,
  dishName,
  hasDepthBundle = false,
  heading,
}: AnatomyComponentStackProps) {
  const stack: AnatomyStack = buildAnatomyStack(
    ingredients,
    knownIngredientSlugs,
  );
  const gapNote = anatomyStackGapNote(stack.layers);

  if (stack.empty) {
    // Nothing to show. The section still renders, because an empty
    // section is a smaller lie than no section: the reader is told
    // the plate has not been drawn, which is true.
    return (
      <section
        className="dish-content__section depth-section depth-section--anatomy field-guide-baseline"
        aria-labelledby="field-guide-baseline-heading"
      >
        <h2
          id="field-guide-baseline-heading"
          className="field-guide-baseline__heading"
        >
          {heading}
        </h2>
        <p className="field-guide-baseline__note">
          {anatomyStackNote(dishName, hasDepthBundle)}
        </p>
      </section>
    );
  }

  return (
    <section
      className="dish-content__section depth-section depth-section--anatomy field-guide-baseline field-guide-baseline--stack"
      aria-labelledby="field-guide-baseline-heading"
    >
      <h2
        id="field-guide-baseline-heading"
        className="field-guide-baseline__heading"
      >
        {heading}
      </h2>
      <p className="field-guide-baseline__note">
        {anatomyStackNote(dishName, hasDepthBundle)}
      </p>

      {stack.layers.length > 0 ? (
        <ol className="field-guide-stack">
          {stack.layers.map((layer) => (
            <Layer key={layer.number} layer={layer} />
          ))}
        </ol>
      ) : null}

      {/* THE GAP, SAID OUT LOUD.
          The layers are numbered by their role, so a dish with no
          third layer shows "01, 02, 04". Without this the gap reads
          as a mistake. With it, it reads as a fact about the dish. */}
      {gapNote ? (
        <p className="field-guide-stack__gap-note">{gapNote}</p>
      ) : null}

      {stack.ungrouped.length > 0 ? (
        <div className="field-guide-stack__ungrouped">
          <h3 className="field-guide-stack__ungrouped-heading">
            <span
              className="field-guide-stack__ungrouped-number"
              aria-hidden="true"
            >
              —
            </span>
            What else it is made of
          </h3>
          <p className="field-guide-stack__ungrouped-note">
            The ingredient taxonomy does not say what role these play, so they
            are listed as they are rather than given a layer.
          </p>
          <IngredientList ingredients={stack.ungrouped} />
        </div>
      ) : null}
    </section>
  );
}

/** One layer: its number, its mark, its title, its blurb, its items. */
function Layer({ layer }: { layer: AnatomyLayer }) {
  return (
    <li className="field-guide-stack__layer" data-layer={layer.number}>
      <div className="field-guide-stack__layer-head">
        <span className="field-guide-stack__mark" aria-hidden="true">
          {LAYER_MARKS[layer.number]}
        </span>
        <span className="field-guide-stack__number">{layer.number}</span>
        <h3 className="field-guide-stack__title">{layer.title}</h3>
      </div>
      <p className="field-guide-stack__blurb">{layer.blurb}</p>
      <IngredientList ingredients={layer.ingredients} />
    </li>
  );
}

/**
 * THE INGREDIENTS OF A LAYER.
 *
 * An ingredient links to its own page ONLY when that page exists. A
 * link to a page that was never rendered is a dead link, and the
 * ingredient pages are pre-rendered from the API's list -- so the
 * caller passes that list in and the component decides.
 */
function IngredientList({
  ingredients,
}: {
  ingredients: readonly {
    name: string;
    slug: string;
    isOptional: boolean;
    hasPage: boolean;
  }[];
}) {
  return (
    <ul className="field-guide-stack__list">
      {ingredients.map((ingredient) => (
        <li
          key={`${ingredient.slug}-${ingredient.name}`}
          className="field-guide-stack__item"
        >
          {ingredient.hasPage ? (
            <a
              className="field-guide-stack__link"
              href={`/ingredients/${ingredient.slug}/`}
            >
              {ingredient.name}
            </a>
          ) : (
            <span className="field-guide-stack__plain">{ingredient.name}</span>
          )}
          {ingredient.isOptional ? (
            <span className="field-guide-stack__optional">optional</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
