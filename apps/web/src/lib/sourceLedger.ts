/**
 * Open the ledger when a link points into it.
 *
 * A citation goes to `#source-3`, which sits inside a closed `<details>`.
 * Current browsers open it themselves; this covers the older ones, and the
 * case where the page is loaded with the fragment already in the address.
 */
export function openTarget(doc: Document, hash: string): boolean {
  if (!/^#[\w-]+$/.test(hash)) return false;
  const target = doc.getElementById(hash.slice(1));
  const closed = target?.closest("details:not([open])");
  if (!target || !closed) return false;
  closed.setAttribute("open", "");
  target.scrollIntoView();
  return true;
}

export function watchLedger(win: Window): void {
  const open = () => openTarget(win.document, win.location.hash);
  win.addEventListener("hashchange", open);
  // A second click on the same number changes no hash, so listen to clicks.
  win.document.addEventListener("click", (event) => {
    const link = (event.target as Element | null)?.closest?.(
      'a[href^="#source-"]',
    );
    if (link) openTarget(win.document, link.getAttribute("href") ?? "");
  });
  open();
}
