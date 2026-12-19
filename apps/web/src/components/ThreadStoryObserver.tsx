/**
 * THE STORY'S READER — the island that watches where the reader is in
 * the thread and says which step they are at (docs/design/PAGES.md
 * "## Thread /history/<slug> — the scroll story").
 *
 * WHAT IT DOES
 * -------------
 *
 * The steps are the SERVER's: every step, every dish, every place is
 * in the HTML, and this island does not fetch anything. It watches
 * the steps the server rendered and reports which one the reader has
 * reached.
 *
 * IT NEVER MOVES A NODE.
 *
 * The observer only ever changes a CLASS and an ARIA attribute. The
 * reading order is the DOM order, and it is the order the server
 * wrote: the header, the steps, the list. A page that reorders itself
 * as the reader scrolls is a page whose reading order is a guess.
 *
 * THE ACTIVE STEP
 * ----------------
 *
 * The active step is marked three ways, so it is never carried by
 * colour alone:
 *
 *   - `aria-current="step"` on the step's own heading link;
 *   - a class on the step, which grows its mark;
 *   - and the MAP's mark, which grows and fills.
 *
 * REDUCED MOTION
 * --------------
 *
 * Under `prefers-reduced-motion: reduce` the observer still runs and
 * the active step still changes -- that is a STATE change, not an
 * animation. What it does NOT do is scroll anything, and what the
 * map does not do is fly.
 */

import { useEffect, useRef } from "react";

/**
 * THE EVENT THE READER AND THE MAP SHARE.
 *
 * The same name the map island listens for.
 */
export const THREAD_ACTIVE_EVENT = "thread:step-active";

/**
 * HOW FAR INTO THE VIEWPORT A STEP MUST BE TO COUNT AS READ.
 *
 * The band is a band, not a line: a step is "read" when it is
 * anywhere in the middle of the viewport. A line would make the
 * active step flicker as the reader scrolls, which is the one
 * behaviour a scroll story must not have.
 */
const ROOT_MARGIN = "-35% 0px -35% 0px";

export interface ThreadStoryObserverProps {
  /** The container the steps live in. */
  containerId: string;
}

export default function ThreadStoryObserver({
  containerId,
}: ThreadStoryObserverProps) {
  // The observer is held in a ref, so the effect that creates it runs
  // ONCE and the cleanup can remove it.
  const observerRef = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    const container = document.getElementById(containerId);
    if (!container) return;
    const steps = Array.from(
      container.querySelectorAll<HTMLElement>("[data-thread-step]"),
    );
    if (steps.length === 0) return;

    /*
       THE REDUCED-MOTION CHECK.

       It is read ONCE, when the observer is made. A reader who
       changes their system's preference while the page is open gets
       the new behaviour on the next load, which is the same promise
       the site's other media queries make.
    */
    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    /*
       THE ACTIVE STEP, AND THE ONE THAT WAS ACTIVE.

       The observer fires for every step as it enters and leaves, so
       the active step is recomputed from the step that is MOST
       visible -- not from the last event, which can arrive out of
       order.
    */
    let activeNumber: number | null = null;

    const visible = new Map<number, number>();

    const setActive = (number: number | null) => {
      if (number === activeNumber) return;
      activeNumber = number;
      for (const step of steps) {
        const stepNumber = Number(step.getAttribute("data-thread-step"));
        const isActive = stepNumber === number;
        step.classList.toggle("thread-step--active", isActive);
        const link = step.querySelector<HTMLElement>("[data-thread-step-link]");
        if (link) {
          if (isActive) {
            link.setAttribute("aria-current", "step");
          } else {
            link.removeAttribute("aria-current");
          }
        }
      }
      // THE MAP IS TOLD.
      //
      // A `CustomEvent` on the document, because two islands cannot
      // pass a callback between them.
      document.dispatchEvent(
        new CustomEvent(THREAD_ACTIVE_EVENT, {
          detail: { number },
        }),
      );
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const step = entry.target as HTMLElement;
          const stepNumber = Number(step.getAttribute("data-thread-step"));
          if (!Number.isFinite(stepNumber)) continue;
          if (entry.isIntersecting) {
            visible.set(stepNumber, entry.intersectionRatio);
          } else {
            visible.delete(stepNumber);
          }
        }
        if (visible.size === 0) {
          // NOTHING IS IN THE BAND.
          //
          // The reader is between two steps -- at the top of the
          // story, or past its end. The FIRST step stays active
          // rather than the active step going blank, because a page
          // that loses its highlight while the reader scrolls is a
          // page that cannot be followed.
          setActive(
            steps[0] ? Number(steps[0].getAttribute("data-thread-step")) : null,
          );
          return;
        }
        let best = activeNumber;
        let bestRatio = -1;
        for (const [stepNumber, ratio] of visible) {
          if (ratio > bestRatio) {
            best = stepNumber;
            bestRatio = ratio;
          }
        }
        setActive(best);
      },
      { rootMargin: ROOT_MARGIN, threshold: [0, 0.25, 0.5, 0.75, 1] },
    );

    for (const step of steps) observer.observe(step);
    observerRef.current = observer;

    /*
       THE FIRST STEP IS ACTIVE FROM THE START.

       So the map has a filled mark before the reader scrolls, and the
       page's first step reads as the one being told.
    */
    const first = steps[0];
    if (first) {
      setActive(Number(first.getAttribute("data-thread-step")));
    }

    if (reducedMotion) {
      // The observer still runs. The DIFFERENCE under reduced motion
      // is that nothing is scrolled and nothing is animated -- and
      // this attribute is what the CSS keys off for the camera and
      // the flight.
      document.documentElement.setAttribute("data-reduced-motion", "reduce");
    }

    return () => {
      observer.disconnect();
      observerRef.current = null;
      document.documentElement.removeAttribute("data-reduced-motion");
    };
  }, [containerId]);

  return null;
}
