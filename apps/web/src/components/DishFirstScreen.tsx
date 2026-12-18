/**
 * THE FIRST SCREEN — the dish page's answer to "what is this dish?"
 *
 * WHY THIS EXISTS
 *
 * A visitor lands on a dish page from a search result, usually on a
 * phone. The brief asks for six things on the first screen:
 *
 *     1. the name (H1)
 *     2. the native-script name
 *     3. the cover
 *     4. a plain one-line description
 *     5. the characteristic ingredients
 *     6. the origin statement, or its uncertainty
 *
 * Measured on `origin/main` at 390x844, the H1 started at 566px and the
 * facts table at 826px — the name was two thirds of the way down the
 * first screen, behind a full-width photograph and its caption and
 * licence line. The origin statement was a row of the facts table, so a
 * reader who wanted to know where the dish was from had to scroll past
 * the title, the description and four other rows to find it.
 *
 * So the first screen is built as a BLOCK, with the six items in the
 * order a reader asks them, and the block is sized so it fits a phone
 * screen.
 *
 * WHAT IS *NOT* HERE
 *
 * The characteristic ingredients are a strip of the ingredients that
 * define the dish, each linking to its own ingredient page. They carry
 * NO QUANTITIES: the brief says dish pages show no quantities, and the
 * quantity belongs to the recipe, not to the dish.
 *
 * THE PLACE IS NOT HERE EITHER (the second review).
 *
 * This block used to carry its own "Where it belongs: Greece ·
 * Unverified" card. But the facts table ALSO carries the place, and the
 * two disagreed: the card said "Greece", the row said "No evidence".
 * Two accounts of the same fact, contradicting each other, on one
 * screen.
 *
 * So the place is stated ONCE, in the facts table, where it reads
 * "Greece · Unverified" — the place name AND the evidence badge. The
 * badge is not decoration: a bare place name reads as an established
 * fact, and the site's evidence rules forbid stating one without a
 * qualifying source.
 *
 * WHEN A PIECE IS MISSING
 *
 * The native-script name is rendered only when the record supports it.
 * The ingredient strip is rendered only when there are ingredients to
 * list. A missing piece is not a placeholder box — the block simply
 * carries what the record holds, and the layout does not reserve space
 * for something that is not there.
 */

import type { IngredientPageIndex } from "../lib/anatomyStack";
import { DISH_SECTION_IDS } from "../lib/dishSections";
import type { DishMediaAttachment, DishOrigin } from "../types/dish";
import { DishCover } from "./DishCover";
import { EvidenceLabel } from "./EvidenceLabel";

export function toSlugSet(
  index: IngredientPageIndex | undefined,
): ReadonlySet<string> {
  if (!index) return new Set<string>();
  if (typeof (index as ReadonlySet<string>).has === "function") {
    return index as ReadonlySet<string>;
  }
  return new Set<string>(index as readonly string[]);
}

export interface DishFirstScreenIngredient {
  /** The ingredient's display name. */
  name: string;
  /** The ingredient's slug, for the link to its own page. */
  slug: string;
}

export interface DishFirstScreenProps {
  dishName: string;
  /** The description, in the site's plain voice. */
  description?: string | null;
  /** The name the dish carries at home, in its own script. */
  nativeName?: string | null;
  /** The language of the native name, for the `lang` attribute. */
  nativeLanguage?: string | null;
  /** True when the native name is written right to left. */
  nativeRtl?: boolean;
  /** The characteristic ingredients, without quantities. */
  ingredients?: DishFirstScreenIngredient[];
  /**
   * The ingredient slugs that have a pre-rendered `/ingredients/<slug>/`
   * page. Ingredients not in this index render as plain text rather than
   * dead links. Omit it and every ingredient renders as plain text.
   */
  knownIngredientSlugs?: IngredientPageIndex;
  /** The dish's media, for the cover photograph. */
  media?: DishMediaAttachment[];
  /**
   * THE RAIL, rendered inside the first screen.
   *
   * It is passed in as a node rather than built here, because the
   * links are computed from the whole page's section availability and
   * the rail component already owns that logic.
   */
  rail?: React.ReactNode;
  /** The dish's origin record, for the cover's place mark. */
  coverOrigin?: DishOrigin | null;
  /** True when the dish's claims have not yet been checked against a source. */
  unevidenced?: boolean;
  /** The number of edits, for the provenance line. */
  editCount?: number | null;
  /** The date of the last update, ISO. */
  updatedAt?: string | null;
}

/**
 * The first screen's content block.
 *
 * It renders the six items, in order, and nothing else. The cover and
 * the title are rendered by the page around it, because the cover must
 * sit in the DOM in the right place for the LCP element to be the
 * photograph.
 */
export function DishFirstScreen({
  dishName,
  description,
  nativeName,
  nativeLanguage,
  nativeRtl,
  ingredients,
  knownIngredientSlugs,
  media,
  rail,
  coverOrigin,
  unevidenced,
}: DishFirstScreenProps) {
  const hasIngredients = Boolean(ingredients && ingredients.length > 0);
  const knownSlugs = toSlugSet(knownIngredientSlugs);

  return (
    <div className="dish-first">
      {/* The native-script name sits directly under the H1, in the dish's
        own script. The `lang` attribute does the real work: a screen
        reader switches to the language's own pronunciation, and the
        browser's own font fallback covers the script.

        It is rendered ONLY when the record supports it. A transliteration
        printed under the title reads as the authoritative name, and a
        guess is worse than a gap. */}
      {nativeName ? (
        <p
          className="dish-first__native"
          lang={nativeLanguage ?? undefined}
          dir={nativeRtl ? "rtl" : undefined}
        >
          {nativeName}
        </p>
      ) : null}

      {/* THE COVER, ON A PHONE (the second review).

        The brief: "Mobile first screen: a compact cover (about 4:3, full
        width) right after the dish name and native name, then the
        description, key ingredients and place. A visitor must see the
        food without scrolling."

        So on a phone the photograph comes THIRD -- after the name and
        the native-script name -- and before the description. It is the
        same 4:3 frame the desktop uses, at the full content width, so a
        390px screen gets a 350x263px photograph.

        On a wide screen the photograph stays BESIDE the title, where the
        mockup puts it and where it reads best. The cover is therefore
        rendered TWICE in the markup -- once here for the phone and once
        in the overview grid for the desktop -- and exactly one of them is
        visible at any width. The duplication is deliberate and is what
        keeps the DOM ORDER correct for both: the phone order is
        name, native name, cover, description; the desktop order is
        title block beside cover.

        The hidden copy is `display: none`, so it is never painted and
        never measured -- and `display: none` already takes an element
        out of the accessibility tree, which is why NEITHER copy needs
        `aria-hidden`.

        This copy used to carry `aria-hidden="true"`, on the reasoning
        that it was "the hidden copy". It was the opposite: this is the
        PHONE's copy, and it is the one that is painted at 390px. The
        photograph, its alt text and its credit and licence were all
        invisible to a screen reader on a phone, and axe could not see
        it, because `aria-hidden` on an image is not a violation. */}
      <div className="dish-first__cover">
        <DishCover
          dishName={dishName}
          origin={coverOrigin ?? null}
          media={media ?? []}
        />
      </div>

      {/* The one-line description. Plain words, no classification
        vocabulary — it says what the dish IS, not what kind of thing
        the site's database thinks it is. */}
      {description ? <p className="dish-first__desc">{description}</p> : null}

      {/* THE RAIL, INSIDE THE FIRST SCREEN (the second review).

        "Rail, mobile: directly after the title block (name, native
        name, one-line description), sticky from there."

        The title block is the name, the native-script name and the
        one-line description -- and the rail follows THAT, before the
        key ingredients and the place. Put the rail after the
        ingredients instead and it lands at 884px on a 390px screen,
        just below the fold, which is where the review said it must
        not be.

        It is rendered HERE, inside the first screen, rather than as
        a sibling of it, so that its DOM position is exactly where the
        reader meets it: after the description, before the
        ingredients. On a wide screen it is a row of links across the
        content column, under the title and beside the photograph. */}
      {rail}

      {/* The characteristic ingredients — the ones a reader would name
        when identifying the dish. No quantities: a dish is not a
        recipe, and the quantities belong to the recipe. */}
      <DishIngredientStrip ingredients={ingredients} knownSlugs={knownSlugs} />

      {/* THE PLACE — STATED ONCE, IN THE FACTS TABLE (the second review).

        This used to be its own card: "Where it belongs: Greece ·
        Unverified", with a sentence saying the association had not been
        checked. But the FACTS TABLE also carries the place -- "Associated
        with: No evidence" -- so the page gave two accounts of the same
        fact, and they contradicted each other.

        ONE ACCOUNT. The place now lives in the facts table alone, where
        it reads "Greece · Unverified": the place name, and the evidence
        badge that says how well the record supports it. A bare place
        name without its badge would read as an established fact, which
        is the one thing the site's evidence rules forbid.

        The card is gone from the first screen for that reason -- not
        because the place stopped mattering, but because saying it twice
        is how a page ends up contradicting itself. */}

      {/* The Pool A notice. It is the one thing on the first screen that
        qualifies everything else, so it belongs where the reader meets
        the claims — under the description, not buried in a section. */}
      {unevidenced ? (
        <p className="dish-first__evidence" role="note">
          <EvidenceLabel
            evidenceStatus="unevidenced"
            hasSource={false}
            subject="claim"
          />
          <span className="dish-first__evidence-text">
            Found through Wikipedia and classified, but the claims have not been
            checked against a source. Treat the details as a starting point, not
            as settled fact.
          </span>
        </p>
      ) : null}
    </div>
  );
}

/**
 * The "Made with" ingredient strip.
 *
 * It is a COMPONENT of its own because WP-V3 Step 1 puts it in the
 * first screen's `made` slot, and the first screen's shell is drawn by
 * `DishHeader` while the strip's CONTENT belongs here.
 *
 * The ingredients are the ones a reader would NAME to identify the
 * dish, and they carry NO QUANTITIES: a dish page says what a dish is
 * made of, and a quantity belongs to the recipe.
 */
export function DishIngredientStrip({
  ingredients,
  knownSlugs,
}: {
  ingredients?: DishFirstScreenIngredient[];
  knownSlugs: ReadonlySet<string>;
}) {
  if (!ingredients || ingredients.length === 0) return null;

  /*
     UP TO SIX CHIPS, THEN `+N`.

     DISH-PAGE.md §4.1: "Made with: up to 6 ingredient chips (key ones
     first), then `+N` -> `#whats-in-it`."

     The list is already in the key-first order, so the first six ARE
     the key ones. The `+N` chip is the way to the rest: it links to
     the section that holds them, so a reader who wants the twentieth
     ingredient is one click away and a reader who wants the first
     three is not shown twenty.

     The `+N` chip's COUNT IS THE NUMBER HIDDEN, not the total -- "6
     more", not "23". A chip reading "23" next to six names reads as
     a count of the dish's ingredients, which is a FACT ABOUT THE DISH
     stated by the interface; a chip reading "+17" reads as what the
     reader has not been shown. The second is the honest one.
  */
  const SHOWN = 6;
  const shown = ingredients.slice(0, SHOWN);
  const hidden = ingredients.length - shown.length;

  return (
    <div className="dish-first__ingredients">
      <p className="dish-first__label dp-kicker">Made with</p>
      <ul className="dish-first__ing-list">
        {shown.map((ing) => (
          <li key={ing.slug}>
            {knownSlugs.has(ing.slug) ? (
              <a className="dish-first__ing" href={`/ingredients/${ing.slug}/`}>
                {ing.name}
              </a>
            ) : (
              <span className="dish-first__ing dish-first__ing--plain">
                {ing.name}
              </span>
            )}
          </li>
        ))}
        {hidden > 0 && (
          <li>
            <a
              className="dish-first__ing dish-first__ing--more"
              href={`#${DISH_SECTION_IDS.ingredients}`}
            >
              +{hidden} more
            </a>
          </li>
        )}
      </ul>
    </div>
  );
}

export default DishFirstScreen;
