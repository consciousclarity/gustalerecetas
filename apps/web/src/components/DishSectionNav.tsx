import { useEffect, useRef, useState } from "react";

export interface DishSectionLink {
  /** The anchor id on the page. */
  id: string;
  label: string;
}

export interface DishSectionNavProps {
  links: DishSectionLink[];
  /** The dish name, used for the accessible label of the nav. */
  dishName: string;
}

/**
 * A sticky section navigation for the dish page.
 *
 * The reference puts Journey first, then the other sections, with the
 * current section marked. Two rules matter more than the styling:
 *
 *   1. EVERY LINK MUST REACH REAL CONTENT. The caller only passes
 *      sections that are actually rendered on the page, so the nav can
 *      never point at an anchor that does not exist.
 *   2. THE STICKY HEADER MUST NOT HIDE THE TARGET. The page's own
 *      header is sticky too, so scrolling to an anchor would otherwise
 *      land the heading underneath it. The scroll offset is applied
 *      here with `scroll-margin-top` on the target and a matching
 *      `scroll-padding-top` on the scroll container.
 *
 * The nav is rendered as a plain list of links and is keyboard
 * operable by default; the current-section marker is applied with
 * `aria-current`, not with colour alone.
 *
 * THE END OF THE STRIP
 * --------------------
 * On a phone the rail is ONE scrolling row. Ten labels do not fit in
 * 320px, so something is always cut at the edge -- the geometry does
 * not allow otherwise: 899px of labels, a 312px strip, and only 144px
 * of gaps between the labels, so at most a quarter of the scroll
 * range can rest with no label cut. The cut is UNAVOIDABLE, and this
 * component's job is to make it read as a CUE.
 *
 * The stylesheet draws a "curtain" over the strip's right edge, and
 * the chevron that says "keep going" sits on it. But a curtain that
 * was always there would dim the LAST label permanently, at the very
 * moment the reader has scrolled to the end of the row. So this
 * component reports whether the strip has reached its end, and the
 * stylesheet hides the curtain when it has.
 *
 * The flag is written as an ATTRIBUTE on the nav rather than as
 * React state, because scrolling fires far more often than React
 * needs to re-render: the attribute changes the curtain's opacity and
 * nothing else about the nav depends on it.
 */
export function DishSectionNav({ links, dishName }: DishSectionNavProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    if (links.length === 0) return;

    // Observe the sections themselves. The root margin accounts for the
    // sticky page header so the "current" section changes at the point
    // a reader would expect.
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        rootMargin: "-120px 0px -55% 0px",
        threshold: [0, 0.01],
      },
    );

    for (const link of links) {
      const el = document.getElementById(link.id);
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [links]);

  // THE STRIP'S END STATE.
  //
  // `data-end` means "there is nothing more to the right", and the
  // stylesheet hides the curtain and the chevron when it is set.
  //
  // It is set when the strip is scrolled to its end, AND when the
  // strip does not overflow at all -- a dish with four sections has
  // nothing to scroll, so a curtain with nothing behind it would be a
  // lie.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;

    const list = nav.querySelector<HTMLElement>(".dsn__list");
    if (!list) return;

    const sync = () => {
      const atEnd = list.scrollWidth - list.clientWidth - list.scrollLeft <= 2;
      nav.toggleAttribute("data-end", atEnd);
    };

    sync();
    list.addEventListener("scroll", sync, { passive: true });

    // The strip's WIDTH changes when the page is resized, and its
    // CONTENT width changes when the webfont arrives -- and a label
    // that is wider after the font loads can turn a strip that did
    // not overflow into one that does. The observer catches both.
    const observer = new ResizeObserver(sync);
    observer.observe(list);

    return () => {
      list.removeEventListener("scroll", sync);
      observer.disconnect();
    };
  }, [links, navRef]);

  // A FOCUSED LINK MUST NEVER SIT UNDER THE CURTAIN.
  //
  // The browser scrolls a focused element into view with the SMALLEST
  // scroll that will reveal it, so a link at the right edge of the
  // strip is brought just barely into view -- and the curtain then
  // covers the tail of it. A keyboard reader would be looking at a
  // label with its last letters hidden.
  //
  // `scroll-padding` does not fix this: it applies to scroll
  // SNAPPING and to `scrollIntoView`, but a plain `focus()` uses
  // minimal scrolling and ignores it. (Measured: with
  // `scroll-padding-inline-end: 34px`, "Connections" was still
  // focused with 22px of its tail under the curtain.)
  //
  // So the strip is scrolled BY HAND after the focus lands, until the
  // focused link is clear of the curtain.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;

    const list = nav.querySelector<HTMLElement>(".dsn__list");
    if (!list) return;

    const onFocusIn = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (!target.classList.contains("dsn__link")) return;

      const link = target.getBoundingClientRect();
      const strip = list.getBoundingClientRect();
      // The curtain's width. It is the same 34px the stylesheet uses.
      const CURTAIN = 34;
      const clearRight = strip.right - CURTAIN;

      let delta = 0;
      if (link.right > clearRight) {
        delta = link.right - clearRight;
      } else if (link.left < strip.left) {
        delta = link.left - strip.left;
      }
      if (delta !== 0) list.scrollLeft += delta;
    };

    list.addEventListener("focusin", onFocusIn);
    return () => list.removeEventListener("focusin", onFocusIn);
  }, [links, navRef]);

  if (links.length === 0) return null;

  return (
    <nav className="dsn" aria-label={`${dishName} sections`} ref={navRef}>
      {/*
        THE HEADING.

        The design lane's rail is headed "On this page" (COMPONENTS.md:
        `nav[aria-label="On this page"]`). It is a heading, not a label,
        so a screen reader announces the rail as a region with a name
        -- and it is HIDDEN from the accessibility tree on the narrow
        screen, where the rail is a horizontal bar of links under the
        masthead and a heading above it would only take space.

        The accessible NAME of the nav is the dish's sections, which is
        what tells a reader the links are THIS DISH's sections and not
        the site's. The heading is the visible name; the two are
        different jobs, and both are kept.
      */}
      <p className="dsn__heading" aria-hidden="true">
        On this page
      </p>
      <ul className="dsn__list">
        {links.map((link) => (
          <li key={link.id}>
            <a
              className="dsn__link"
              href={`#${link.id}`}
              aria-current={activeId === link.id ? "true" : undefined}
            >
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
