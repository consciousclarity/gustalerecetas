/**
 * THE JOURNEY'S RAIL -- the geometry and the position maths.
 *
 * WHY A PURE MODULE
 * -----------------
 *
 * The rail's position maths is the kind of thing that is easy to get
 * subtly wrong and hard to see: an off-by-one at the ends, a label
 * that says "1 of 0", a next button that is enabled when there is
 * nothing next. None of those throw. They just look wrong.
 *
 * So the maths lives HERE, with no React and no DOM, and the test
 * covers every edge: the first card, the last card, one card, no
 * cards at all.
 *
 * WHY THE RAIL EXISTS
 * --------------------
 *
 * The blueprint asks for a "contained horizontal scroll rail with
 * prev/next + position + keyboard nav on phones". The v2 pilot CSS
 * stacks the cards vertically on a phone instead, which is readable
 * but wasteful: a reader comparing "what this record is about" against
 * "where the record places it" has to scroll a long way between two
 * cards.
 *
 * The rail is CONTAINED. The page itself never scrolls sideways --
 * only the rail's own track does. That is a hard rule, and it is
 * asserted in the axe/overflow gate at 320px and 390px.
 */

/**
 * Where the reader is in the rail, and what the controls can do.
 */
export interface RailPosition {
  /**
   * The position indicator's text: "3 of 7".
   *
   * Empty when there is nothing to show -- a rail with no cards has
   * no position, and "1 of 0" would be a lie.
   */
  label: string;
  /** Whether the previous control can be pressed. */
  canPrev: boolean;
  /** Whether the next control can be pressed. */
  canNext: boolean;
  /**
   * The index the previous control moves to. Clamped: at the first
   * card it stays at the first card, so a press can never scroll the
   * reader off the end of the rail.
   */
  prevIndex: number;
  /** The index the next control moves to. Clamped, for the same reason. */
  nextIndex: number;
}

/**
 * THE POSITION MATHS.
 *
 * `index` is zero-based and is the card the reader is ON. `total` is
 * how many cards there are.
 *
 * The edges:
 *
 *   total 0  -- no cards. No label, no movement, nothing can be
 *               pressed. The rail is not rendered at all.
 *   total 1  -- one card. It is both the first and the last, so
 *               neither control can be pressed.
 *   index 0  -- at the start. The previous control is disabled.
 *   index n-1 -- at the end. The next control is disabled.
 *
 * An `index` outside the range is CLAMPED rather than trusted: a
 * stale index from a card that has just been removed must not put the
 * reader past the end of the rail.
 */
export function railPosition(index: number, total: number): RailPosition {
  if (total <= 0) {
    return {
      label: "",
      canPrev: false,
      canNext: false,
      prevIndex: 0,
      nextIndex: 0,
    };
  }

  const safe = clampIndex(index, total);
  const atStart = safe === 0;
  const atEnd = safe === total - 1;

  return {
    // The reader's position is ONE-BASED for display: "3 of 7" means
    // the third of seven, which is how people count. The maths stays
    // zero-based.
    label: `${safe + 1} of ${total}`,
    canPrev: !atStart,
    canNext: !atEnd,
    prevIndex: atStart ? safe : safe - 1,
    nextIndex: atEnd ? safe : safe + 1,
  };
}

/**
 * The index a key press should move to.
 *
 * The blueprint asks for keyboard navigation on the rail, and the
 * natural keys are the arrow keys: ArrowRight moves to the next card,
 * ArrowLeft to the previous one.
 *
 * Home and End jump to the ends, which is the convention every other
 * rail and carousel uses.
 *
 * A key that is not a navigation key returns `null`, so the caller
 * knows to leave the event alone. That matters: the rail is on a
 * dish page, and a page-level shortcut must not steal the arrow keys
 * from a reader who is scrolling the page.
 */
export function railKeyTarget(
  key: string,
  index: number,
  total: number,
): number | null {
  if (total <= 0) return null;
  const safe = clampIndex(index, total);

  switch (key) {
    /*
     * ONLY THE HORIZONTAL KEYS.
     *
     * The rail is horizontal, so ArrowLeft and ArrowRight belong to
     * it. ArrowUp and ArrowDown do NOT: they are the page's keys, and
     * a reader whose focus is on a card must still be able to scroll
     * the page up and down with them. Taking them would trap the
     * keyboard in the rail.
     */
    case "ArrowRight":
      return Math.min(safe + 1, total - 1);
    case "ArrowLeft":
      return Math.max(safe - 1, 0);
    case "Home":
      return 0;
    case "End":
      return total - 1;
    default:
      return null;
  }
}

/**
 * The index a key press moves to, or `null` when the key is not a
 * navigation key.
 *
 * `clampIndex` is the single place an index is made safe, so the two
 * functions above cannot drift apart on what "out of range" means.
 */
export function clampIndex(index: number, total: number): number {
  if (total <= 0) return 0;
  if (!Number.isFinite(index)) return 0;
  const whole = Math.trunc(index);
  if (whole < 0) return 0;
  if (whole > total - 1) return total - 1;
  return whole;
}

/**
 * THE COLUMNS PER ROW.
 *
 * The blueprint asks for three columns on a desktop, two on a tablet,
 * and the rail on a phone.
 *
 * The tablet case is NOT in the grid: the grid's `--djc-columns` is
 * set inline by the component and the CSS stacks the cards below
 * 1000px. So the column count is a pure function of the viewport
 * width here, and the component reads it from a media query.
 *
 * Why the numbers: three at 1280px gives a card about 380px wide,
 * which fits a map with a legible label. Two at 768px gives about
 * 360px. Below 720px the rail takes over and the count is one.
 */
export function columnsForWidth(width: number): 1 | 2 | 3 {
  if (width <= 0) return 3;
  if (width >= 1200) return 3;
  if (width >= 720) return 2;
  return 1;
}

/**
 * Whether the viewport is narrow enough for the RAIL.
 *
 * The rail replaces the grid on a phone. The breakpoint matches the
 * pilot CSS's own phone breakpoint (720px) so the CSS and the
 * component cannot disagree about which layout is in force.
 */
export function usesRail(width: number): boolean {
  return width > 0 && width < 720;
}
