/**
 * The VARIANTS section (docs/design/DISH-PAGE.md §4.7).
 *
 * §4.7: "n = 0 compact line · 1–3 rows (name · place · what differs
 * ≤ 20 words · label · identity tag) · ≥ 4 card grid
 * (`auto-fill minmax(250px,1fr)`): kicker `‹place› · ‹identity›`, name
 * (Instrument Serif 28 px), native name, what differs, label. Phone:
 * `row` cards (72 px thumbnail), first 3, then "All ‹n› forms →"."
 *
 * THE THREE DENSITIES ARE THREE LAYOUTS
 * --------------------------------------
 *
 * Zero forms is a LINE. One to three forms are ROWS. Four or more are
 * a CARD GRID. That is the spec's rule and it is a good one: a card
 * grid of two cards is two cards with a lot of air around them, and a
 * row of eight is eight rows the reader has to scroll through.
 *
 * So the component asks the count, and the count picks the layout.
 * That decision is made ONCE, here, and not by the caller's CSS.
 *
 * THE WORD BUDGETS
 * ----------------
 *
 * "what differs ≤ 20 words" -- a VARIANT differs from the parent in
 * one or two particulars, and a paragraph of difference is a different
 * dish. So the sentence is cut at twenty words, with the ellipsis, so
 * a truncated sentence cannot read as a whole thought.
 */
import type { ReactNode } from "react";

import { DISH_STEP5_STRINGS } from "../../lib/dishStrings";

/**
 * THE VARIANT'S WORD BUDGET.
 *
 * §4.7: "what differs ≤ 20 words".
 */
export const VARIANT_DIFF_WORD_LIMIT = 20;

/**
 * CUT A SENTENCE AT THE BUDGET, WITH A VISIBLE ELLIPSIS.
 */
export function limitDiff(
  text: string,
  limit = VARIANT_DIFF_WORD_LIMIT,
): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= limit) return text.trim();
  return `${words.slice(0, limit).join(" ")}…`;
}

/** One form of the dish. */
export interface DishVariantEntry {
  /** The form's slug. */
  slug: string;
  /** The form's name. */
  name: string;
  /** The form's name in its own script. */
  nativeName?: string | null;
  /** Where the form belongs. */
  placeName?: string | null;
  /**
   * THE IDENTITY.
   *
   * What the form IS -- a regional variant, a named style, a
   * preparation. It goes in the kicker beside the place, because
   * together they say WHERE and WHAT, and a place alone does not
   * distinguish two forms of the same dish in the same town.
   */
  identity?: string | null;
  /** What is different about it, in a sentence. */
  whatDiffers?: string | null;
  /** The evidence label for the claim that it is a distinct form. */
  label?: ReactNode;
  /**
   * The form's cover, as a URL.
   *
   * A URL and not a React node, because the variants are built in the
   * Astro page's frontmatter -- TypeScript, not JSX -- and the
   * component renders the `<img>` itself.
   */
  thumbnail?: string | null;
}

export interface DishVariantsProps {
  /** The forms of the dish. */
  variants: DishVariantEntry[];
  /**
   * The section's heading.
   *
   * OPTIONAL: on the dish page the section shell owns the H2 and the
   * id, and this component renders the body. Two H2s with one id
   * would put the id in the document twice.
   */
  heading?: string;
  /** The heading's anchor id. */
  headingId: string;
  /** The compact empty line. */
  emptyText: string;
  /** The "All ‹n› forms →" link's href. */
  allFormsHref: string;
  /** The "All ‹n› forms →" link's text. */
  allFormsText: string;
}

/**
 * THE PHONE'S OWN COUNT.
 *
 * §4.7: "Phone: `row` cards (72 px thumbnail), first 3, then "All ‹n›
 * forms →"."
 *
 * So the phone shows THREE, whatever the desktop grid shows.
 */
export const VARIANTS_PHONE_LIMIT = 3;

export default function DishVariants({
  variants,
  heading,
  headingId,
  emptyText,
  allFormsHref,
  allFormsText,
}: DishVariantsProps) {
  /*
     THE COMPACT LINE.

     n = 0. A section with a heading and one line under it, because
     the section does not vanish -- a reader who cannot see that a
     dish has no other forms will read the rest of the page as a
     complete picture of the dish.
  */
  if (variants.length === 0) {
    return (
      <div className="dp-variants">
        {heading ? (
          <h3 className="dp-variants__heading" id={headingId}>
            {heading}
          </h3>
        ) : null}
        <p className="dp-variants__empty">{emptyText}</p>
      </div>
    );
  }

  /*
     THE DENSITY DECIDES THE LAYOUT.

     One to three are ROWS; four or more are a CARD GRID.
  */
  const isGrid = variants.length >= 4;

  return (
    <div className="dp-variants">
      {heading ? (
        <h3 className="dp-variants__heading" id={headingId}>
          {heading}
        </h3>
      ) : null}

      {isGrid ? (
        <>
          <ul className="dp-variants__grid">
            {variants.map((variant) => (
              <VariantCard key={variant.slug} variant={variant} />
            ))}
          </ul>
        </>
      ) : (
        <ul className="dp-variants__rows">
          {variants.map((variant) => (
            <VariantRow key={variant.slug} variant={variant} />
          ))}
        </ul>
      )}

      {/*
          THE PHONE'S OWN COUNT.

          The CSS shows only the first three on a phone; the rest are
          in the DOM so the "All ‹n› forms" link has something to
          point at and a reader with a wide screen sees them all.
      */}
      {variants.length > VARIANTS_PHONE_LIMIT ? (
        <p className="dp-variants__more">
          <a className="dp-variants__more-link" href={allFormsHref}>
            {allFormsText}
          </a>
        </p>
      ) : null}
    </div>
  );
}

/**
 * THE CARD, FOR FOUR OR MORE FORMS.
 *
 * COMPONENTS.md's `VariantCard`: "`standard`-style card with kicker
 * `‹place› · ‹identity›`, name, native name, what differs, label."
 *
 * The name is Instrument Serif at 28 px -- the display face at the
 * size §4.7 names.
 */
function VariantCard({ variant }: { variant: DishVariantEntry }) {
  return (
    <li className="dp-variants__card">
      {variant.thumbnail ? (
        <div className="dp-variants__thumb dp-variants__thumb--card">
          <img
            className="dp-variants__image"
            src={variant.thumbnail}
            alt=""
            loading="lazy"
          />
        </div>
      ) : null}

      {/*
          THE KICKER: PLACE · IDENTITY.

          The two things that tell one form from another, and the
          order the spec gives them.
      */}
      {variant.placeName || variant.identity ? (
        <p className="dp-variants__kicker">
          {[variant.placeName, variant.identity].filter(Boolean).join(" · ")}
        </p>
      ) : null}

      <h4 className="dp-variants__name">
        <a className="dp-variants__name-link" href={`/dishes/${variant.slug}`}>
          {variant.name}
        </a>
      </h4>

      {variant.nativeName ? (
        <p className="dp-variants__native">{variant.nativeName}</p>
      ) : null}

      {variant.whatDiffers ? (
        <p className="dp-variants__diff">{limitDiff(variant.whatDiffers)}</p>
      ) : null}

      {variant.label ? (
        <div className="dp-variants__foot">{variant.label}</div>
      ) : null}
    </li>
  );
}

/**
 * THE ROW, FOR ONE TO THREE FORMS.
 *
 * §4.7: "1–3 rows (name · place · what differs ≤ 20 words · label ·
 * identity tag)".
 *
 * A row, not a card: three forms do not need three boxes, and the
 * site's own rule is that sections are separated by a hairline rather
 * than by boxes.
 */
function VariantRow({ variant }: { variant: DishVariantEntry }) {
  return (
    <li className="dp-variants__row">
      {variant.thumbnail ? (
        <div className="dp-variants__thumb dp-variants__thumb--row">
          <img
            className="dp-variants__image"
            src={variant.thumbnail}
            alt=""
            loading="lazy"
          />
        </div>
      ) : null}

      <div className="dp-variants__row-body">
        <h4 className="dp-variants__name">
          <a
            className="dp-variants__name-link"
            href={`/dishes/${variant.slug}`}
          >
            {variant.name}
          </a>
          {variant.nativeName ? (
            <span className="dp-variants__native">{variant.nativeName}</span>
          ) : null}
        </h4>

        {variant.placeName || variant.identity ? (
          <p className="dp-variants__kicker">
            {[variant.placeName, variant.identity].filter(Boolean).join(" · ")}
          </p>
        ) : null}

        {variant.whatDiffers ? (
          <p className="dp-variants__diff">{limitDiff(variant.whatDiffers)}</p>
        ) : null}

        {variant.label ? (
          <div className="dp-variants__foot">{variant.label}</div>
        ) : null}
      </div>
    </li>
  );
}

/**
 * THE EMPTY LINE, IN THE SPEC'S WORDS.
 *
 * §7's table gives Sabi's line for the variants section, and §5's
 * table gives the plain one. This is the plain one.
 */
export const VARIANTS_EMPTY_LINE = DISH_STEP5_STRINGS.variantsEmpty;
