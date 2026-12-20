/**
 * DishHeader — the dish page's FIRST SCREEN (docs/design/DISH-PAGE.md §4.1).
 *
 * WHAT THIS IS
 * ------------
 *
 * The shell the first screen is drawn in, in the order §4.1 sets out:
 *
 *   1. Breadcrumb: Dishes › ‹Family› › ‹Dish› (no family: Dishes › ‹Dish›).
 *   2. Eyebrow: `Dish · ‹Family› · ‹Course›` — leave out a missing part;
 *      never "No evidence" here.
 *   3. H1, then the NATIVE NAME in its own script (`lang`, `dir`).
 *   4. Cover (3:2, LCP, `fetchpriority=high`, rendered once) with caption.
 *   5. Intro (`--fs-lede`).
 *   6. **Made with:** up to 6 ingredient chips, then `+N` → `#whats-in-it`.
 *   7. **Actions**, each only when its count > 0.
 *   8. **Facts** `<dl>`, always all five rows.
 *
 * And, per §7, one Sabi guide line between the actions and the facts.
 *
 * WHY IT IS A SHELL AND NOT A REWRITE
 * -----------------------------------
 *
 * WP-V3 Step 1 is the FIRST screen, the rail and the section shells
 * "with today's content inside them" (DISH-PAGE.md §6). So this
 * component owns the ORDER, the SPACING and the TYPE, and the CONTENT
 * arrives through props from the components that already render it.
 *
 * That is the whole point of "one template per page type": the dish
 * does not get a component of its own, the PAGE does. A new dish
 * inherits the design the moment it is published, because there is
 * nothing dish-specific in here to inherit.
 *
 * THE ORDER IS THE DOM ORDER
 * --------------------------
 *
 * §4.1's first line is "DOM order is reading order". So the elements
 * are rendered in the order above, and the CSS only changes the LAYOUT
 * at a width -- it never reorders the DOM with `order:` or
 * `flex-direction: row-reverse`. A reader using a screen reader, or at
 * 200% zoom, or in RTL, meets the same sequence.
 *
 * THE RAIL IS PASSED IN, NOT BUILT HERE
 * -------------------------------------
 *
 * The rail's links are computed from the WHOLE PAGE's section
 * availability, and the rail component owns that logic
 * (`lib/dishSections.ts`). So it is passed in as a node.
 */

import type { ReactNode } from "react";

import { DISH_SABI_LINES } from "../lib/dishStrings";

export interface DishHeaderBreadcrumb {
  label: string;
  href?: string;
}

export interface DishHeaderEyebrowPart {
  label: string;
  href?: string;
}

export interface DishHeaderProps {
  /** The breadcrumb trail, after "Dishes". The dish itself is last. */
  breadcrumb?: DishHeaderBreadcrumb[];
  /** The eyebrow's parts: the kind, the family, the course. */
  eyebrow?: DishHeaderEyebrowPart[];
  /** The dish's name — the H1. */
  title: string;
  /** The id of the H1, so the page can point at it. */
  titleId?: string;
  /** The native-script name, when the record supports one. */
  nativeName?: string | null;
  /** The BCP-47 tag of the native name, for `lang`. */
  nativeLanguage?: string | null;
  /** True when the native name reads right to left. */
  nativeRtl?: boolean;
  /** The cover photograph. The LCP element. */
  cover?: ReactNode;
  /** The intro paragraph. */
  intro?: string | null;
  /** The rail. */
  rail?: ReactNode;
  /** The "Made with" ingredient chips. */
  made?: ReactNode;
  /** The action pills. */
  actions?: ReactNode;
  /** The facts table. */
  facts?: ReactNode;
  /** Quiet utility actions (Save, Share, Compare) kept distinct from §4.1 jump actions. */
  utility?: ReactNode;
  /**
   * THE POOL-A NOTICE.
   *
   * It is the one thing on the first screen that qualifies everything
   * else -- "Found through Wikipedia and classified, but the claims
   * have not been checked against a source" -- so it belongs where the
   * reader meets the claims, under the intro and not buried in a
   * section.
   *
   * It is an EVIDENCE statement, so it is inline and it keeps its
   * evidence label (DESIGN.md §2: "Evidence beside the claim").
   */
  notice?: ReactNode;
  /** Sabi's guide line for this screen (§7). */
  sabi?: string | null;
  /** True when the dish has just been published (§7). */
  newlyAdded?: boolean;
}

/**
 * The first screen.
 *
 * The cover is a SLOT, not a prop that renders an <img>: the cover's
 * markup belongs to the component that owns the photograph (its
 * caption, its credit, its srcset), and the shell must not own it.
 * What the shell owns is the PLACE it sits in — beside the title on a
 * wide screen, under the native name on a narrow one — and that is a
 * grid decision, made in CSS, so the DOM does not have to change.
 */
export function DishHeader({
  breadcrumb = [],
  eyebrow = [],
  title,
  titleId,
  nativeName,
  nativeLanguage,
  nativeRtl = false,
  cover,
  intro,
  rail,
  made,
  actions,
  facts,
  utility,
  notice,
  sabi = null,
  newlyAdded = false,
}: DishHeaderProps) {
  return (
    <div className="dp-header">
      {/* ─── 1. Breadcrumb ─────────────────────────────────────────── */}
      {breadcrumb.length > 0 && (
        <nav className="dp-header__crumb" aria-label="Breadcrumb">
          <ol className="dp-header__crumb-list">
            <li>
              <a href="/dishes">Dishes</a>
            </li>
            {breadcrumb.map((crumb, i) => {
              const isLast = i === breadcrumb.length - 1;
              return (
                <li key={`${crumb.label}-${i}`}>
                  <span className="dp-header__crumb-sep" aria-hidden="true">
                    ›
                  </span>
                  {!isLast && crumb.href ? (
                    <a href={crumb.href}>{crumb.label}</a>
                  ) : isLast ? (
                    <span aria-current="page">{crumb.label}</span>
                  ) : (
                    <span>{crumb.label}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      )}

      {/* ─── 2. Eyebrow: Dish · ‹Family› · ‹Course› ────────────────── */}
      {eyebrow.length > 0 && (
        <p className="dp-header__eyebrow">
          {eyebrow.map((part, i) => (
            <span key={`${part.label}-${i}`}>
              {i > 0 && (
                <span className="dp-header__eyebrow-sep" aria-hidden="true">
                  {" · "}
                </span>
              )}
              {part.href ? <a href={part.href}>{part.label}</a> : part.label}
            </span>
          ))}
        </p>
      )}

      {/* ─── 3. H1, then the native name in its own script ─────────── */}
      <h1 id={titleId} className="dp-header__title">
        {title}
      </h1>

      {/*
        THE NATIVE NAME, in its own script.

        The `lang` attribute does the real work: a screen reader
        switches to the language's own pronunciation, and the browser's
        own font fallback covers the script.

        It renders ONLY when the record supports it. A transliteration
        printed under the title reads as the authoritative name, and a
        guess is worse than a gap.
      */}
      {nativeName && (
        <p
          className="dp-header__native"
          lang={nativeLanguage ?? undefined}
          dir={nativeRtl ? "rtl" : undefined}
        >
          {nativeName}
        </p>
      )}

      {/* ─── 4. The cover ──────────────────────────────────────────── */}
      {cover && <div className="dp-header__cover">{cover}</div>}

      {/*
        A NEWLY ADDED DISH gets Sabi above the intro (§7). The line
        says the page is young; it says nothing about the dish itself.
        One Sabi per screen region (SABI.md §2), so this replaces the
        ordinary guide line on newly added dishes.
      */}
      {newlyAdded && (
        <div className="dp-header__new">
          <SabiLine text={DISH_SABI_LINES.newlyAdded} />
        </div>
      )}

      {/* ─── 5. The intro ──────────────────────────────────────────── */}
      {intro && <p className="dp-header__intro dp-lede">{intro}</p>}

      {/* ─── The rail. It sits under the title block, before the
             ingredients, because that is where the reader meets it. ── */}
      {rail && <div className="dp-header__rail">{rail}</div>}

      {/* ─── 6. Made with ─────────────────────────────────────────── */}
      {made && <div className="dp-header__made">{made}</div>}

      {/* ─── 7. The actions ───────────────────────────────────────── */}
      {actions && <div className="dp-header__actions">{actions}</div>}

      {/*
        THE SABI GUIDE LINE (§7).

        It goes BETWEEN the actions and the facts: it guides the
        reader into the page, and the facts are the table that follows.

        It is a GUIDE line, so it points at what the page offers. It
        never states a fact about the dish.
      */}
      {sabi && !newlyAdded && <SabiLine text={sabi} />}

      {/* THE POOL-A NOTICE. It qualifies everything above it. */}
      {notice && <div className="dp-header__notice">{notice}</div>}

      {/* ─── 8. The facts. Always all five rows. ───────────────────── */}
      {facts && <div className="dp-header__facts">{facts}</div>}

      {/* ─── Quiet utility bar (Save, Share, Compare) ──────────────── */}
      {utility && <div className="dp-header__utility">{utility}</div>}
    </div>
  );
}

/**
 * Sabi's line on the first screen.
 *
 * It is drawn here rather than imported from the Astro `SabiNote`
 * because the first screen is a React island, and an Astro component
 * cannot be rendered inside one.
 *
 * SO THE MARKUP IS DUPLICATED -- and it must stay in step with
 * `components/dish/SabiNote.astro`. The duplication is the cost of
 * the island; the alternative is turning the first screen into static
 * HTML, and the first screen carries the rail, which needs the
 * scroll-spy.
 *
 * The two things that make it Sabi are the face and the colour:
 * `--font-hand` (Kalam) and `--sabi` (ink-blue). The drawing is
 * decorative, so its alt text is empty -- the LINE beside it carries
 * the meaning, and an image with alt text would say the same thing
 * twice.
 */
function SabiLine({ text }: { text: string }) {
  return (
    <div className="dp-sabi dp-sabi--md">
      <img
        className="dp-sabi__bird"
        src="/assets/sabi-perched.webp"
        alt=""
        width="96"
        height="96"
        loading="lazy"
        decoding="async"
      />
      <p className="dp-sabi__line">{text}</p>
    </div>
  );
}

export default DishHeader;

/**
 * The Sabi line the first screen uses when the caller does not choose
 * one.
 *
 * It is exported so the page can pick between the "newly added" line
 * and the ordinary guide line without duplicating the string.
 */
export const FIRST_SCREEN_SABI = DISH_SABI_LINES.firstScreen;
