import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  clampIndex,
  columnsForWidth,
  railKeyTarget,
  railPosition,
  usesRail,
} from "./journeyRail.ts";

describe("the journey's rail", () => {
  describe("railPosition", () => {
    it("has no label and no movement when there are no cards", () => {
      const p = railPosition(0, 0);
      assert.equal(p.label, "");
      assert.equal(p.canPrev, false);
      assert.equal(p.canNext, false);
      assert.equal(p.prevIndex, 0);
      assert.equal(p.nextIndex, 0);
    });

    it("says '1 of 1' when there is exactly one card", () => {
      const p = railPosition(0, 1);
      assert.equal(p.label, "1 of 1");
      assert.equal(p.canPrev, false);
      assert.equal(p.canNext, false);
      // Both controls are DISABLED at the ends, so they stay put.
      assert.equal(p.prevIndex, 0);
      assert.equal(p.nextIndex, 0);
    });

    it("disables the previous control at the first card", () => {
      const p = railPosition(0, 7);
      assert.equal(p.label, "1 of 7");
      assert.equal(p.canPrev, false);
      assert.equal(p.canNext, true);
      // Clamped: a press at the start cannot move before it.
      assert.equal(p.prevIndex, 0);
      assert.equal(p.nextIndex, 1);
    });

    it("disables the next control at the last card", () => {
      const p = railPosition(6, 7);
      assert.equal(p.label, "7 of 7");
      assert.equal(p.canPrev, true);
      assert.equal(p.canNext, false);
      assert.equal(p.prevIndex, 5);
      assert.equal(p.nextIndex, 6);
    });

    it("enables both controls in the middle", () => {
      const p = railPosition(2, 7);
      assert.equal(p.label, "3 of 7");
      assert.equal(p.canPrev, true);
      assert.equal(p.canNext, true);
      assert.equal(p.prevIndex, 1);
      assert.equal(p.nextIndex, 3);
    });

    it("clamps an index past the end", () => {
      const p = railPosition(99, 7);
      assert.equal(p.label, "7 of 7");
      assert.equal(p.canNext, false);
      assert.equal(p.prevIndex, 5);
    });

    it("clamps a negative index", () => {
      const p = railPosition(-3, 7);
      assert.equal(p.label, "1 of 7");
      assert.equal(p.canPrev, false);
    });

    it("does not trust a non-finite index", () => {
      const p = railPosition(Number.NaN, 7);
      assert.equal(p.label, "1 of 7");
    });

    it("counts from one, because readers count from one", () => {
      // The maths is zero-based; the label is one-based.
      assert.equal(railPosition(0, 3).label, "1 of 3");
      assert.equal(railPosition(1, 3).label, "2 of 3");
      assert.equal(railPosition(2, 3).label, "3 of 3");
    });
  });

  describe("railKeyTarget", () => {
    it("moves right and left", () => {
      assert.equal(railKeyTarget("ArrowRight", 0, 7), 1);
      assert.equal(railKeyTarget("ArrowLeft", 3, 7), 2);
    });

    it("leaves the vertical arrow keys to the page", () => {
      /*
       * THE VERTICAL KEYS BELONG TO THE PAGE.
       *
       * The rail is HORIZONTAL. A reader whose focus is on a card must
       * still be able to scroll the page up and down with the arrow
       * keys -- that is what the arrow keys do everywhere else on a
       * page. Taking them would trap the keyboard in the rail.
       *
       * `null` means "not a key the rail handles", and the component
       * then does not call `preventDefault`, so the page scrolls.
       */
      assert.equal(railKeyTarget("ArrowDown", 0, 7), null);
      assert.equal(railKeyTarget("ArrowUp", 3, 7), null);
    });

    it("jumps to the ends with Home and End", () => {
      assert.equal(railKeyTarget("Home", 4, 7), 0);
      assert.equal(railKeyTarget("End", 2, 7), 6);
    });

    it("stays at the ends rather than running off them", () => {
      assert.equal(railKeyTarget("ArrowLeft", 0, 7), 0);
      assert.equal(railKeyTarget("ArrowRight", 6, 7), 6);
    });

    it("ignores a key that is not a navigation key", () => {
      // The rail is on a dish page. A page-level shortcut must not
      // steal the arrow keys from a reader who is scrolling the page.
      assert.equal(railKeyTarget("Tab", 0, 7), null);
      assert.equal(railKeyTarget("a", 0, 7), null);
      assert.equal(railKeyTarget("Enter", 0, 7), null);
      assert.equal(railKeyTarget(" ", 0, 7), null);
    });

    it("does nothing when there are no cards", () => {
      assert.equal(railKeyTarget("ArrowRight", 0, 0), null);
    });
  });

  describe("clampIndex", () => {
    it("keeps an index in range", () => {
      assert.equal(clampIndex(3, 7), 3);
    });
    it("clamps both ends", () => {
      assert.equal(clampIndex(-1, 7), 0);
      assert.equal(clampIndex(7, 7), 6);
    });
    it("is zero when there is nothing to index", () => {
      assert.equal(clampIndex(3, 0), 0);
    });
    it("truncates a fractional index", () => {
      assert.equal(clampIndex(2.7, 7), 2);
    });
  });

  describe("columnsForWidth", () => {
    it("gives three columns on a desktop", () => {
      assert.equal(columnsForWidth(1280), 3);
      assert.equal(columnsForWidth(1920), 3);
    });

    it("gives two columns on a tablet", () => {
      assert.equal(columnsForWidth(768), 2);
      assert.equal(columnsForWidth(1024), 2);
    });

    it("gives one column on a phone", () => {
      assert.equal(columnsForWidth(390), 1);
      assert.equal(columnsForWidth(320), 1);
    });
  });

  describe("usesRail", () => {
    it("uses the rail on a phone", () => {
      assert.equal(usesRail(320), true);
      assert.equal(usesRail(390), true);
      assert.equal(usesRail(719), true);
    });

    it("does not use the rail above the phone breakpoint", () => {
      // The breakpoint matches the pilot CSS's own phone breakpoint
      // (720px), so the CSS and the component cannot disagree.
      assert.equal(usesRail(720), false);
      assert.equal(usesRail(768), false);
      assert.equal(usesRail(1280), false);
    });
  });
});
