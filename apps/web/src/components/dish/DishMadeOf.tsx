/**
 * DISHMADEOF — the "What's in it" section (DISH-PAGE.md §4.4).
 *
 *     **With a plate:** figure (7fr) beside a numbered legend (5fr);
 *     below 900 px figure full width, legend under it.
 *     Markers sit at `x_pct`/`y_pct` (anatomy number style). Selecting
 *     a marker or a legend row highlights both (`data-active`; the row
 *     gets `aria-current="true"` and an `--accent-soft` ground). Esc
 *     clears. Works without hover and, as anchors, without JS. Legend
 *     rows link to the ingredient page and show `[n]` when cited.
 *     Caption: "‹what the drawing shows› · Illustration".
 *     **Ingredients:** H3 "Also in it" (only what is not in the legend)
 *     or, without a plate, H3 "Ingredients"; H3 "Prepared components".
 *     2 columns, links, "optional" in `--sub`, never quantities.
 *     **Without a plate** the ingredients are grouped into the four
 *     Tier-2 layers (Base & medium · Aromatics & seasoning · Core &
 *     carrier · Optional & finishing); a layer with nothing in it is
 *     not rendered.
 *
 * WHY THIS IS A NEW COMPONENT.
 *
 * `DishAnatomyExplorer.tsx` already renders the plate, the markers,
 * the legend and the detail panel -- and it does it well: the markers
 * are real buttons, the positions are percentages so they survive a
 * resize, and it holds the markers back until the image's geometry is
 * known so nothing ever jumps.
 *
 * So this component does NOT rebuild the explorer. The explorer
 * already renders the figure AND the numbered legend together -- they
 * are one unit, and the markers are the legend's other half.
 *
 * So this component renders the LISTS §4.4 asks for: the "Also in it"
 * list (only what the legend does not already name), the "Prepared
 * components" list, and the four Tier-2 layers for a dish with no
 * plate. The page mounts the explorer beside it, untouched.
 *
 * THE THREE LISTS, AND WHY THEY ARE THREE.
 *
 *   * "Also in it" -- the ingredients the LEGEND does not already
 *     name. Repeating them would put the same word on the page twice
 *     under two headings, and a reader cannot tell whether the two
 *     are the same claim.
 *   * "Prepared components" -- the parts that are themselves things
 *     (a stock, a paste, a dough). They are not ingredients of the
 *     dish in the same sense; they are made beforehand.
 *   * The Tier-2 layers -- for a dish with NO plate, so the reader
 *     gets the structure a plate would have shown.
 *
 * "optional" is in `--sub`, and there are NEVER quantities: a
 * quantity is a recipe fact, and this section is not a recipe.
 */

import {
  type AnatomyStack,
  type AnatomyStackIngredient,
  buildAnatomyStack,
  type IngredientPageIndex,
} from "../../lib/anatomyStack";
import type { DepthAnatomy } from "../../lib/dishDepth";
import type { IngredientComponent } from "../../types/dish";
import { Badge } from "../depthCitation";

/** One ingredient as this component needs it. */
export interface MadeOfIngredient {
  readonly name: string;
  readonly slug: string;
  readonly category?: string | null;
  readonly isOptional?: boolean;
  /** Structural role (migration 0076). */
  readonly role?: "core" | "supporting" | "optional" | "regional_variation";
  /** Regional scope when role is regional_variation or region-specific. */
  readonly regionalScope?: string | null;
  /** Breakdown of a compound ingredient (paste, sauce, broth). */
  readonly components?: readonly IngredientComponent[];
  /** Whether the ingredient is a prepared component (a stock, a paste). */
  readonly isPrepared?: boolean;
  /** The number the legend cites this ingredient as. */
  readonly legendNumber?: number | null;
}

export interface DishMadeOfProps {
  /** The dish's ingredients. */
  ingredients: readonly MadeOfIngredient[];
  /** The anatomy, when the dish has a plate. */
  anatomy?: DepthAnatomy | null;
  /** The slugs that have an ingredient page. */
  knownIngredientSlugs?: IngredientPageIndex;
}

/*
   THE INGREDIENT LINK.

   A link only when the ingredient page EXISTS. The ingredient pages
   are pre-rendered from the API's ingredient list, so a slug that is
   not in that list has no page, and linking to it is a dead link.
   The name is still shown -- the ingredient is in the dish whether or
   not it has a page of its own.
*/
function IngredientLink({
  ingredient,
  hasPage,
  role,
  regionalScope,
}: {
  ingredient: AnatomyStackIngredient;
  hasPage: boolean;
  role?: MadeOfIngredient["role"];
  regionalScope?: string | null;
}) {
  const qualifier =
    role === "regional_variation"
      ? regionalScope
        ? `regional (${regionalScope})`
        : "regional variation"
      : ingredient.isOptional || role === "optional"
        ? "optional"
        : regionalScope
          ? regionalScope
          : null;

  const label = (
    <>
      {ingredient.name}
      {qualifier ? (
        <span className="dp-made__optional">{qualifier}</span>
      ) : null}
    </>
  );
  if (!hasPage) {
    return <span className="dp-made__ingredient">{label}</span>;
  }
  return (
    <a
      className="dp-made__ingredient"
      href={`/ingredients/${ingredient.slug}/`}
    >
      {label}
    </a>
  );
}

function CompoundBreakdown({
  components,
  known,
}: {
  components?: readonly IngredientComponent[];
  known: ReadonlySet<string>;
}) {
  if (!components || components.length === 0) return null;
  const firstEvidence = components[0]?.evidence ?? "unverified";
  return (
    <div className="dp-made__components">
      <span className="dp-made__components-label">Made from:</span>{" "}
      {components.map((comp, idx) => (
        <span key={comp.ingredientId} className="dp-made__component-item">
          {idx > 0 ? ", " : ""}
          {known.has(comp.slug) ? (
            <a
              className="dp-made__component-link"
              href={`/ingredients/${comp.slug}/`}
            >
              {comp.name}
            </a>
          ) : (
            comp.name
          )}
          {comp.isOptional ? (
            <span className="dp-made__optional">optional</span>
          ) : null}
        </span>
      ))}
      <span className="dp-made__components-badge">
        <Badge evidence={firstEvidence} />
      </span>
    </div>
  );
}

/*
   ONE LIST OF INGREDIENTS.

   Two columns, per §4.4. The columns are a `<ul>` with two columns
   on a wide screen and one on a narrow one; the "optional" marker is
   `--sub`, and there is never a quantity.
*/
function IngredientList({
  ingredients,
  known,
}: {
  ingredients: readonly MadeOfIngredient[];
  known: ReadonlySet<string>;
}) {
  if (ingredients.length === 0) return null;
  return (
    <ul className="dp-made__list">
      {ingredients.map((ingredient) => (
        <li key={ingredient.slug} className="dp-made__cell">
          <IngredientLink
            ingredient={{
              name: ingredient.name,
              slug: ingredient.slug,
              isOptional: ingredient.isOptional === true,
              hasPage: true,
            }}
            hasPage={known.has(ingredient.slug)}
            role={ingredient.role}
            regionalScope={ingredient.regionalScope}
          />
          <CompoundBreakdown components={ingredient.components} known={known} />
        </li>
      ))}
    </ul>
  );
}

/*
   THE FOUR TIER-2 LAYERS.

   "Without a plate the ingredients are grouped into the four Tier-2
   layers (Base & medium · Aromatics & seasoning · Core & carrier ·
   Optional & finishing); a layer with nothing in it is not rendered."

   `buildAnatomyStack` already does the grouping and already drops
   the empty layers, so this component does not re-implement the
   taxonomy: it renders what the stack says.
*/
function TierTwoLayers({
  stack,
  known,
  metaBySlug,
}: {
  stack: AnatomyStack;
  known: ReadonlySet<string>;
  metaBySlug: ReadonlyMap<string, MadeOfIngredient>;
}) {
  if (stack.layers.length === 0) return null;
  return (
    <div className="dp-made__layers">
      {stack.layers.map((layer) => (
        <section key={layer.number} className="dp-made__layer">
          <h4 className="dp-made__layer-title">
            <span className="dp-made__layer-number">{layer.number}</span>
            {layer.title}
          </h4>
          <p className="dp-made__layer-blurb">{layer.blurb}</p>
          <ul className="dp-made__list">
            {layer.ingredients.map((ingredient) => {
              const meta = metaBySlug.get(ingredient.slug);
              return (
                <li key={ingredient.slug} className="dp-made__cell">
                  <IngredientLink
                    ingredient={ingredient}
                    hasPage={known.has(ingredient.slug)}
                    role={meta?.role}
                    regionalScope={meta?.regionalScope}
                  />
                  <CompoundBreakdown
                    components={meta?.components}
                    known={known}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function DishMadeOf({
  ingredients,
  anatomy,
  knownIngredientSlugs,
}: DishMadeOfProps) {
  /*
     DOES THE DISH HAVE A PLATE?

     The SAME rule the page uses to mount the drawing (`depthAnatomy`
     in dishPageModel): a drawing AND at least one part on it. A
     drawing whose parts are all still in review comes back as
     { media, parts: [] }; the page does not show it, so this section
     must not act as if it were there -- otherwise it hid the Tier-2
     layers and the dish showed almost none of its ingredients.
  */
  const hasPlate = Boolean(anatomy?.media) && (anatomy?.parts?.length ?? 0) > 0;

  /*
     THE PAGES THAT EXIST.

     The ingredient pages are pre-rendered from the API's ingredient
     list, so a slug that is not in that list has no page, and a link
     to it is a dead link. The name is still shown either way: the
     ingredient is in the dish whether or not it has a page of its
     own.
  */
  const knownSet = new Set<string>(
    knownIngredientSlugs
      ? Array.isArray(knownIngredientSlugs)
        ? knownIngredientSlugs
        : [...knownIngredientSlugs]
      : [],
  );

  /*
     "ALSO IN IT" -- ONLY WHAT IS NOT IN THE LEGEND.

     The legend names the parts the plate shows. An ingredient that is
     also a legend entry would be printed twice on the page, once
     under the figure and once under "Also in it", and the reader
     cannot tell whether the two are the same claim or two.

     So the two lists are disjoint: the legend's numbers are on the
     ingredients the plate names, and "Also in it" is what is left.
  */
  const legendSlugs = new Set(
    (anatomy?.parts ?? [])
      .map((part) => part.componentRef)
      .filter(
        (ref): ref is string => typeof ref === "string" && ref.length > 0,
      ),
  );

  /*
     THE TAXONOMY, ONCE.

     `buildAnatomyStack` partitions the ingredients into the four
     Tier-2 layers using the site's own taxonomy -- the same one the
     baseline stack and the coverage test use. So the layers, the
     prepared components and the ordinary ingredients all come out
     of ONE call, and this component never re-derives the taxonomy.

     THE PREPARED COMPONENTS ARE LAYER 01.

     "Base & Medium -- the liquid, the fat and the dairy the dish is
     built in" -- a stock, a paste, a sauce, a fat. Those are the
     things that were MADE BEFORE the dish. The other three layers
     are the things that go INTO it: the aromatics, the core, the
     finishing.

     So "Prepared components" is layer 01, and it is not a second
     taxonomy -- it is the same partition read one way.
  */
  const stack = buildAnatomyStack(
    ingredients.map((ingredient) => ({
      name: ingredient.name,
      slug: ingredient.slug,
      category: ingredient.category ?? null,
      isOptional: ingredient.isOptional === true,
    })) as never,
    knownIngredientSlugs,
  );

  const baseLayer = stack.layers.find((layer) => layer.number === "01");
  const prepared = (baseLayer?.ingredients ?? []).filter(
    (item) => !legendSlugs.has(item.slug),
  );

  const preparedSet = new Set(prepared.map((item) => item.slug));

  /*
     THE TIERS AND THE ORDINARY LIST MUST NOT OVERLAP.

     §4.4 says "Also in it (only what is not in the legend)". The same
     rule has to hold for the tiers: a dish with NO plate gets its
     ingredients in the four Tier-2 layers, and the list under the
     heading must be what the layers did not already name.

     It did not, at first: the "Ingredients" list repeated every
     ingredient the layers had just shown, so the page printed the
     same twenty names twice, under two headings, and a reader could
     not tell whether the two were the same claim or two. The review
     screenshot caught it -- which is what the screenshot is for.

     So the ordinary list is what the tiers did not claim: not the
     base layer (the prepared components), not the legend's parts, and
     not the other tiers.
  */
  // Only when the layers are SHOWN. With a plate they are not, and excluding
  // them anyway hid every ingredient the drawing does not number: laksa's
  // tamarind, tom yum's garlic and onion.
  const tierSlugs = new Set(
    hasPlate
      ? []
      : stack.layers.flatMap((layer) =>
          layer.ingredients.map((item) => item.slug),
        ),
  );

  const ordinary = ingredients.filter(
    (ingredient) =>
      !preparedSet.has(ingredient.slug) &&
      !legendSlugs.has(ingredient.slug) &&
      !tierSlugs.has(ingredient.slug),
  );

  const metaBySlug = new Map(ingredients.map((i) => [i.slug, i]));

  return (
    <div className="dp-made">
      {!hasPlate ? (
        <TierTwoLayers stack={stack} known={knownSet} metaBySlug={metaBySlug} />
      ) : null}

      {hasPlate && ordinary.length > 0 ? (
        <section className="dp-made__block">
          <h4 className="dp-made__heading">Also in it</h4>
          <IngredientList ingredients={ordinary} known={knownSet} />
        </section>
      ) : null}

      {!hasPlate && ordinary.length > 0 ? (
        <section className="dp-made__block">
          {/*
            THE HEADING IS "INGREDIENTS" ONLY WHEN THERE IS SOMETHING
            THE TIERS DID NOT CLAIM.

            §4.4: 'H3 "Also in it" (only what is not in the legend) or,
            without a plate, H3 "Ingredients"'.

            So the heading exists to introduce the list, and the list
            is what the layers did not already show. When the layers
            accounted for every ingredient there is nothing for the
            heading to introduce, and an empty "Ingredients" heading
            under four tiers that just listed them all is a heading
            that promises a list that is not there.
          */}
          <h4 className="dp-made__heading">Ingredients</h4>
          <IngredientList ingredients={ordinary} known={knownSet} />
        </section>
      ) : null}

      {/*
        "PREPARED COMPONENTS" ONLY BESIDE A PLATE.

        Without a plate, the prepared components ARE layer 01 of the
        Tier-2 layers rendered above (see "THE PREPARED COMPONENTS ARE
        LAYER 01"), with the same "Made from:" breakdown. Listing
        them again under their own H3 printed the béchamel twice in
        one section. With a plate there are no layers, so the list is
        the only place they appear.
      */}
      {hasPlate && prepared.length > 0 ? (
        <section className="dp-made__block">
          <h4 className="dp-made__heading">Prepared components</h4>
          <ul className="dp-made__list">
            {prepared.map((item) => {
              const meta = metaBySlug.get(item.slug);
              return (
                <li key={item.slug} className="dp-made__cell">
                  <IngredientLink
                    ingredient={item}
                    hasPage={knownSet.has(item.slug)}
                    role={meta?.role}
                    regionalScope={meta?.regionalScope}
                  />
                  <CompoundBreakdown
                    components={meta?.components}
                    known={knownSet}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export default DishMadeOf;
