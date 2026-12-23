/**
 * Section — the shell every dish-page section uses (docs/design/
 * COMPONENTS.md, "Layout pieces"; DISH-PAGE.md §3 and §5).
 *
 * WHAT IT IS
 * ----------
 *
 * A `<section>` with the `id` on its H2, and a `density` that comes
 * from `sectionDensity()`:
 *
 *   - `rich` / `sparse`: kicker, H2 at `--fs-display-2`, lede, content;
 *     a hairline rule on top; `padding-block: var(--section-pad)`.
 *   - `empty`: the compact form (§5) — no kicker, H2 at
 *     `--fs-display-3` in a narrow column, the empty line beside it,
 *     `padding-block: var(--space-5)`.
 *
 * FIXED ORDER, VARIABLE DEPTH
 * ---------------------------
 *
 * A section never moves and never disappears (DESIGN.md §2). Its DEPTH
 * follows its data: a section with nothing in it shows one compact
 * line, and it still shows it. So the shell is always rendered and
 * only its form changes.
 *
 * THE H2 CARRIES THE ID
 * ---------------------
 *
 * The `id` goes on the H2, not on the `<section>`. The rail's links
 * point at it, and a deep link must land on the HEADING -- so the
 * heading is what gets the focus outline and what a screen reader
 * announces. The `<section>` carries `aria-labelledby` pointing at the
 * same id, so the region is named by its heading and not by its own
 * id.
 *
 * THE INKED RULE
 * --------------
 *
 * Direction 2 puts a hand-inked terracotta stroke under every H2
 * (§7). It is a BACKGROUND on the heading, so it is decorative by
 * construction: it carries no text, so it needs no `aria-hidden`.
 */
import type { ReactNode } from "react";

export type SectionDensity = "empty" | "sparse" | "rich";

export interface SectionProps {
  /** The anchor id. It goes on the H2. */
  id: string;
  /** The section's heading. */
  title: string;
  /** 2 for a section of the page, 3 for a part of a chapter. */
  level?: 2 | 3;
  /** The mono caps kicker above the H2. */
  kicker?: string;
  /** The lede under the H2. */
  lede?: string;
  /** The section's depth. */
  density?: SectionDensity;
  /** The section's content. */
  children?: ReactNode;
  /**
   * Content that goes ABOVE the section's heading.
   *
   * The Sources section carries the edit line there, and it has to be
   * there (DISH-PAGE.md §4.11: "Edit line (mono 12px `--sub`, full
   * width)" and the section table's row for Sources reads "edit line
   * above"). The line says who last touched the entry and when -- it
   * is the reader's answer to "can I trust this?", asked just before
   * they look at what backs the claims, so it sits directly above the
   * source list rather than at the foot of the page.
   */
  above?: ReactNode;
  /**
   * Extra classes for the section.
   *
   * The page's own stylesheets still carry their own class names on
   * these sections, and those classes carry the CONTENT's layout (a
   * two-column grid for the ingredients and the recipes, and so on).
   * This shell does not take those over: it owns the section's frame,
   * the type and the rhythm, and the page keeps the content's layout.
   */
  className?: string;
}

export default function SectionShell({
  id,
  title,
  level = 2,
  kicker,
  lede,
  density = "rich",
  children,
  above,
  className,
}: SectionProps) {
  const empty = density === "empty";
  const Heading = level === 3 ? "h3" : "h2";

  return (
    <section
      className={["dp-section", `dp-section--${density}`, className]
        .filter(Boolean)
        .join(" ")}
      aria-labelledby={id}
    >
      {above}
      {!empty && kicker && <p className="dp-kicker">{kicker}</p>}
      <Heading
        id={id}
        className={
          level === 3 ? "dp-part__title" : "dp-section__title dp-ink-rule"
        }
      >
        {title}
      </Heading>
      {!empty && lede && <p className="dp-lede">{lede}</p>}
      <div className="dp-section__body">{children}</div>
    </section>
  );
}
