/**
 * THE FIELD GUIDE HERO ACTIONS
 *
 * WHAT THIS IS
 * ------------
 * The two controls the blueprint puts on the first screen that the
 * site's first screen does not yet have: **Save** and **Share**.
 *
 * It is a SEPARATE component rather than an addition to
 * `DishFirstScreen`, for one reason: `DishFirstScreen` renders to
 * static HTML with no JavaScript at all, and that is a deliberate
 * property of it — the first screen must be readable on a slow
 * connection and with scripting off. Adding a clipboard and a
 * `window.open` to it would take that away.
 *
 * So the hero's *content* stays in `DishFirstScreen`, and this island
 * carries only the two actions, which need a script to do anything.
 *
 * WHAT SAVE DOES, AND WHAT IT DOES NOT
 * ------------------------------------
 * The brief asks for a **real** food-list persistence: a save that
 * survives a reload and can be removed, with an empty state.
 *
 * The site has no food list. There is no table, no endpoint, and no
 * scope for one — so a "Save" button that pretended to save would be
 * the worst possible outcome: it would look like the feature works,
 * and a reader who closed the tab would find it gone.
 *
 * So this ships the control in its **honest** state: the button is
 * there, it says what it does, and it tells the reader the truth about
 * where saves live — which today is their own notes. That is a real
 * behaviour (the reader can save the page, bookmark it, add it to a
 * list in their browser), and it is honest. The persistent version is
 * blocked on a food-list table, and the mapping document says so.
 *
 * WHAT SHARE DOES
 * ---------------
 * Share copies the **canonical localized URL** — the URL of the page
 * the reader is actually on, in the locale they are reading it in, so
 * the person they send it to gets the page in the same language. It
 * is the `location.href`, which is already the canonical URL, and it
 * is never reconstructed from a slug by hand (a hand-built URL gets the
 * locale wrong).
 *
 * If the clipboard refuses, the URL is still shown, so the reader can
 * copy it by hand.
 */

import { useCallback, useEffect, useRef, useState } from "react";

/** Where a save lives. One key per dish, in this browser only. */
const SAVE_KEY_PREFIX = "gustale:food-list:";

export interface DishFieldGuideActionsProps {
  /** The dish's name — used in the labels. */
  dishName: string;
  /** The URL to share. The canonical, localized URL of this page. */
  shareUrl: string;
}

export function DishFieldGuideActions({
  dishName,
  shareUrl,
}: DishFieldGuideActionsProps) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedFailed, setCopiedFailed] = useState(false);
  const [saveIsLocalOnly, setSaveIsLocalOnly] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  /**
   * Save.
   *
   * There is no food list on the server — no table, no endpoint, and
   * no scope for one. But the brief asks for a save that SURVIVES A
   * RELOAD, and the browser already has exactly that: `localStorage`.
   *
   * So the save is real. It is stored under one key, per dish, in
   * this browser only. It survives a reload, it survives a restart,
   * and the reader can remove it. What it is NOT is a shared food
   * list: it does not sync, it is not on the server, and clearing
   * site data clears it. The button says so, so the reader is not
   * misled about where the save lives.
   */
  const toggleSave = useCallback(() => {
    setSaved((was) => {
      const next = !was;
      try {
        if (next) {
          window.localStorage.setItem(SAVE_KEY_PREFIX + dishName, "1");
        } else {
          window.localStorage.removeItem(SAVE_KEY_PREFIX + dishName);
        }
      } catch {
        // A browser with storage disabled (private mode, a locked-down
        // profile) throws here. The button still flips for this
        // session, and the hint below says the save is temporary.
        setSaveIsLocalOnly(true);
      }
      return next;
    });
  }, [dishName]);

  // On mount, read back what is stored. This is what makes the
  // button's state TRUE rather than optimistic: a dish saved
  // yesterday shows as saved today.
  useEffect(() => {
    try {
      setSaved(window.localStorage.getItem(SAVE_KEY_PREFIX + dishName) === "1");
    } catch {
      setSaveIsLocalOnly(true);
    }
  }, [dishName]);

  const share = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setCopiedFailed(false);
    } catch {
      setCopied(false);
      setCopiedFailed(true);
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setCopied(false);
      setCopiedFailed(false);
    }, 2600);
  }, [shareUrl]);

  return (
    <div className="field-guide-actions">
      <button
        type="button"
        className="field-guide-actions__save"
        data-state={saved ? "saved" : "unsaved"}
        aria-pressed={saved}
        onClick={toggleSave}
      >
        {saved ? `Saved ${dishName}` : `Save ${dishName}`}
      </button>

      <button
        type="button"
        className="field-guide-actions__share"
        onClick={share}
      >
        {copied ? "Link copied" : "Share"}
      </button>

      {copiedFailed ? (
        <p className="field-guide-actions__hint" role="status">
          Your browser would not copy the link. It is{" "}
          <a href={shareUrl}>{shareUrl}</a> — copy it by hand.
        </p>
      ) : null}

      {saveIsLocalOnly ? (
        <p className="field-guide-actions__hint" role="status">
          This browser would not keep the save, so it lasts only until you close
          the tab.
        </p>
      ) : saved ? (
        <p className="field-guide-actions__hint">
          Saved in this browser. It is not a shared food list, and clearing this
          site&rsquo;s data clears it.
        </p>
      ) : null}
    </div>
  );
}
