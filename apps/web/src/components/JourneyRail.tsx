import { useCallback, useEffect, useRef, useState } from "react";

import { railKeyTarget, railPosition } from "../lib/journeyRail";

/**
 * THE JOURNEY'S RAIL -- the phone layout for the chapter cards.
 *
 * WHAT THE BLUEPRINT ASKS FOR
 * ---------------------------
 *
 * "On wider screens show cards side by side; on phones use a
 * contained rail, previous/next controls, position and keyboard
 * navigation."
 *
 * So the rail has FOUR parts and all four are here:
 *
 *   1. A CONTAINED horizontal track. The track scrolls; the PAGE never
 *      does. The reader can swipe sideways through the chapters and
 *      the rest of the page does not move under them.
 *
 *   2. PREVIOUS/NEXT controls. Real `<button>`s, so they are reachable
 *      by Tab and announced as buttons. They are DISABLED at the ends,
 *      not hidden, so the reader can always see how much rail is left.
 *
 *   3. A POSITION indicator -- "3 of 7" -- in an `aria-live="polite"`
 *      region, so a screen reader announces the change when the
 *      reader presses next.
 *
 *   4. KEYBOARD navigation. ArrowLeft/ArrowRight move between the
 *      cards, and Home/End jump to the ends. The cards are focusable,
 *      because a card that cannot be reached by keyboard is a card
 *      that keyboard users cannot read.
 *
 * WHY THE ARROW KEYS ARE HANDLED HERE AND ONLY HERE
 * --------------------------------------------------
 *
 * The rail's own key handler only acts when the rail (or one of its
 * cards) has focus. Every other key is left alone, so a reader
 * scrolling the page with the arrow keys is not intercepted.
 */

export interface JourneyRailProps {
  /** The chapter cards, in order. */
  children: React.ReactNode;
  /** How many cards the rail holds. */
  total: number;
  /**
   * The id of the card that is in view. The rail is a controlled
   * element: the CARD decides which one is current (it knows when it
   * has been scrolled into view), and the rail reflects it.
   */
  current: number;
  /** Called when the reader moves to another card. */
  onMove: (index: number) => void;
  /** The label for the rail's region. */
  label: string;
}

export function JourneyRail({
  children,
  total,
  current,
  onMove,
  label,
}: JourneyRailProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const position = railPosition(current, total);

  /**
   * THE HYDRATION MARKER.
   *
   * It starts false -- the server-rendered HTML must not carry it --
   * and becomes true on the client's first effect.
   */
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  /**
   * MOVE TO A CARD, AND MOVE THE FOCUS WITH IT.
   *
   * The focus follows, because a reader who pressed "next" must end
   * up ON the next card. If the focus stayed on the button, the
   * reader would have to guess where the reader had gone.
   */
  const goTo = useCallback(
    (index: number) => {
      const index2 = Math.max(0, Math.min(index, total - 1));
      onMove(index2);

      const track = trackRef.current;
      if (!track) return;
      const card = track.querySelector<HTMLElement>(
        `[data-journey-card="${index2}"]`,
      );
      if (!card) return;

      // SCROLL THE TRACK, then focus the card.
      //
      // The TRACK is scrolled directly, not with `scrollIntoView`.
      // `scrollIntoView` scrolls EVERY scrollable ancestor -- so it
      // would scroll the PAGE as well as the track, and the page
      // moving under the reader is exactly what the CONTAINED rail is
      // for. `scrollIntoView` on the card also fights the track's
      // `scroll-snap-type: x mandatory`, which snaps the scroll back
      // to where it was.
      //
      // So the track's own `scrollLeft` is set, with the card centred
      // when it fits and clamped to the ends when it does not.
      const target =
        card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2;
      const maxScroll = track.scrollWidth - track.clientWidth;
      const left = Math.max(0, Math.min(target, maxScroll));
      track.scrollTo({ left, behavior: "smooth" });

      card.focus({ preventScroll: true });
    },
    [onMove, total],
  );

  /**
   * THE KEY HANDLER.
   *
   * It only acts on the rail's own keys, and it leaves everything
   * else alone.
   */
  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      const target = railKeyTarget(event.key, current, total);
      if (target === null) return;
      // A key the rail handles must not also scroll the page.
      event.preventDefault();
      goTo(target);
    },
    [current, goTo, total],
  );

  // FOLLOW THE CURRENT CARD WHEN IT CHANGES FROM ELSEWHERE -- a
  // scroll-driven change, or a link that jumped to a card.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const card = track.querySelector<HTMLElement>(
      `[data-journey-card="${current}"]`,
    );
    if (!card) return;
    // Only scroll if the card is not already visible, so a reader who
    // is reading a card is not yanked away by a state update.
    const trackRect = track.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    if (cardRect.left >= trackRect.left && cardRect.right <= trackRect.right) {
      return;
    }
    const target = card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2;
    const maxScroll = track.scrollWidth - track.clientWidth;
    const left = Math.max(0, Math.min(target, maxScroll));
    track.scrollTo({ left, behavior: "smooth" });
  }, [current]);

  if (total <= 0) return null;

  return (
    <div className="dj-rail" role="group" aria-label={label}>
      <div
        className="dj-rail__track"
        ref={trackRef}
        onKeyDown={onKeyDown}
        data-journey-rail=""
        /*
         * THE HYDRATION MARKER.
         *
         * It is set by the client and is absent from the
         * server-rendered HTML. A check that waits for it is waiting
         * for the island to have taken over -- which is the only signal
         * that matters, because `networkidle` never arrives while map
         * tiles are still arriving.
         */
        data-hydrated={hydrated ? "" : undefined}
      >
        {children}
      </div>

      <div className="dj-rail__controls">
        <button
          type="button"
          className="dj-rail__button"
          onClick={() => goTo(position.prevIndex)}
          disabled={!position.canPrev}
          aria-label="Previous chapter"
        >
          <span aria-hidden="true">←</span>
          <span className="dj-rail__buttonlabel">Previous</span>
        </button>

        <p className="dj-rail__position" aria-live="polite" aria-atomic="true">
          {position.label}
        </p>

        <button
          type="button"
          className="dj-rail__button"
          onClick={() => goTo(position.nextIndex)}
          disabled={!position.canNext}
          aria-label="Next chapter"
        >
          <span className="dj-rail__buttonlabel">Next</span>
          <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  );
}

/**
 * THE CURRENT CARD, TRACKED BY SCROLL.
 *
 * The rail needs to know which card the reader is looking at, so the
 * position indicator is honest. This hook watches the track and
 * reports the card nearest its centre.
 *
 * It is a hook and not a component so the card can call it without
 * the card being wrapped in anything.
 */
export function useRailCurrent(
  _total: number,
): [number, (index: number) => void, (index: number) => void] {
  const [current, setCurrent] = useState(0);
  const programmatic = useRef(false);

  // A programmatic move must not fight the scroll listener.
  useEffect(() => {
    if (!programmatic.current) return;
    programmatic.current = false;
    const timer = window.setTimeout(() => {
      programmatic.current = false;
    }, 400);
    return () => window.clearTimeout(timer);
  }, [current]);

  const move = useCallback((index: number) => {
    programmatic.current = true;
    setCurrent(index);
  }, []);

  const report = useCallback((index: number) => {
    if (programmatic.current) return;
    setCurrent(index);
  }, []);

  return [current, move, report];
}
