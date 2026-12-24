import { useEffect, useMemo, useRef, useState } from "react";
import {
  applyLiveFilter,
  applyLiveSort,
  type DishesLiveFilterData,
  type DishesLiveState,
} from "../lib/dishesLiveFilter";

/**
 * THE DISHES LIST'S LIVE FILTER.
 *
 * A small island that filters the cards the SERVER already rendered.
 *
 * IT FETCHES NOTHING.
 *
 * The page's HTML carries the whole catalogue, and every card is in
 * the document, so the island's only job is to show and hide cards
 * that are already there.
 *
 * WHY THAT MATTERS:
 *
 *   - The page is CRAWLABLE: every dish is in the markup, and every
 *     page of the list is a real file (`/dishes/page/2/`), so a
 *     crawler walks the catalogue without running a script.
 *
 *   - The page works with JavaScript OFF: the server rendered the
 *     whole catalogue, and the filter bar is a plain `GET` form, so
 *     submitting it asks the server for the filtered list.
 *
 *   - There is NO N+1: the island makes no request at all.
 *
 * WHAT THE ISLAND OWNS, AND WHAT IT DOES NOT
 * -----------------------------------------
 *
 * It owns the BEHAVIOUR: the live count, the show-and-hide of the
 * cards, and the URL. It does NOT own the markup: the search field,
 * the three selects and the sort are the server's, inside the
 * server's `GET` form, and the island finds them by their `name`.
 *
 * That is why the form still works with JavaScript off: the island
 * ADDS behaviour to a form that already works without it. It does
 * not replace it.
 *
 * THE SORT IS THE SERVER'S, AND THAT IS DELIBERATE
 * -------------------------------------------------
 *
 * "Recently updated" needs the server's order, and the server
 * prerenders it. So choosing it is a navigation, not a re-sort: the
 * island lets the form submit. A-Z is the order the cards are
 * already in, so it needs no round trip.
 */

interface Props {
  /** The dishes the server rendered, with the data the filter needs. */
  data: DishesLiveFilterData;
  /** The state the server rendered with. */
  initial: DishesLiveState;
}

export default function DishesLiveFilter({ data, initial }: Props) {
  const [state, setState] = useState<DishesLiveState>(initial);
  const [searchText, setSearchText] = useState(initial.q);
  // The address is read once, on mount (THE CONTROLS). Until then the
  // URL effect must not write: it runs first and would wipe `?q=`
  // before the read.
  const addressRead = useRef(false);

  const filtered = useMemo(
    () => applyLiveFilter(data.dishes, state),
    [data.dishes, state],
  );
  const sorted = useMemo(
    () => applyLiveSort(filtered, state.sort),
    [filtered, state.sort],
  );
  const count = sorted.length;

  /**
   * THE URL.
   *
   * The island writes the state into the address bar with
   * `replaceState`, so the reader's BACK button goes back to the page
   * they came from rather than through every keystroke of a search.
   */
  useEffect(() => {
    if (!addressRead.current) return;
    const sp = new URLSearchParams();
    if (state.q.trim()) sp.set("q", state.q.trim());
    if (state.family) sp.set("family", state.family);
    if (state.course) sp.set("course", state.course);
    if (state.place) sp.set("place", state.place);
    if (state.flavor) sp.set("flavor", state.flavor);
    if (state.heat) sp.set("heat", state.heat);
    if (state.temp) sp.set("temp", state.temp);
    if (state.timing) sp.set("timing", state.timing);
    if (state.sort !== "name_asc") sp.set("sort", state.sort);
    const qs = sp.toString();
    const url = qs ? `${location.pathname}?${qs}` : location.pathname;
    history.replaceState(null, "", url);
  }, [state]);

  /**
   * THE CARDS.
   *
   * The island hides the cards that do not match and shows the ones
   * that do. It does not CREATE cards: every card in the document was
   * rendered by the server, and the DOM order -- the reading order --
   * never changes.
   */
  useEffect(() => {
    // THE GRID IS FOUND BY ITS MARKER, not by a ref: the grid is the
    // SERVER's markup, and a ref would mean the island had to own it.
    const grid = document.querySelector<HTMLUListElement>("[data-dishes-grid]");
    if (!grid) return;
    const items = Array.from(
      grid.querySelectorAll<HTMLElement>("[data-dish-slug]"),
    );
    const filtered = Boolean(
      state.q.trim() ||
        state.family ||
        state.course ||
        state.place ||
        state.flavor ||
        state.heat ||
        state.temp ||
        state.timing,
    );
    // No filter: this page's cards, as the server laid them out.
    // A filter: every matching dish in the atlas, whichever page it
    // is on. The pagination only describes the unfiltered list.
    const wanted = new Set(
      filtered || !data.pageSlugs ? sorted.map((d) => d.slug) : data.pageSlugs,
    );
    // The page links AND the "Page 2 of 5" line: both describe the
    // unfiltered list, so both hide while a filter shows the atlas.
    for (const el of document.querySelectorAll<HTMLElement>(
      "[data-dishes-pagination]",
    )) {
      el.hidden = filtered;
    }

    for (const item of items) {
      const slug = item.getAttribute("data-dish-slug");
      item.hidden = !(slug != null && wanted.has(slug));
    }
    const empty = document.querySelector<HTMLElement>("[data-dishes-empty]");
    if (empty) empty.hidden = count > 0;
    /*
       THE COUNT -- AND WHAT IT COUNTS.

       With NO filter on, the count is the SERVER's: the whole
       catalogue ("100 dishes"). That is the number the design asks
       for, and the server knows it.

       With a filter on, the island's count is the number that MATCHES
       ON THIS PAGE -- and it says so, because the island can only see
       this page's cards. A bare "1 dish" would be a claim about the
       catalogue that the island cannot support: the one dish might
       be the only one on this page while more are on page 3.

       So the count always says WHAT it is a count OF. It never
       overstates what the reader can see.
    */
    const spectrumActiveCount = [
      state.flavor,
      state.heat,
      state.temp,
      state.timing,
    ].filter(Boolean).length;
    const badge = document.querySelector<HTMLElement>(
      "[data-dishes-spectrum-count]",
    );
    if (badge) {
      badge.textContent =
        spectrumActiveCount > 0 ? String(spectrumActiveCount) : "";
      badge.hidden = spectrumActiveCount === 0;
    }
    const counter = document.querySelector<HTMLElement>("[data-dishes-count]");
    if (counter) {
      counter.textContent =
        count === 0
          ? "No dishes match"
          : filtered
            ? `${count} ${count === 1 ? "dish" : "dishes"}`
            : (
                counter.getAttribute("data-dishes-total") ??
                counter.textContent ??
                ""
              ).trim();
    }
    const lede = document.querySelector<HTMLElement>("[data-dishes-lede]");
    if (lede) {
      lede.textContent =
        count === 0
          ? "No dishes match that."
          : filtered
            ? `${count} ${count === 1 ? "dish matches" : "dishes match"}.`
            : (
                lede.getAttribute("data-dishes-total-lede") ??
                lede.textContent ??
                ""
              ).trim();
    }
  }, [sorted, count, data.pageSlugs]);

  /**
   * THE CONTROLS.
   *
   * The search field and the three selects are the server's, inside
   * the server's `GET` form. The island listens to them and filters
   * in place -- and when JavaScript is off, they are a plain form
   * that submits to the server, which renders the filtered list.
   *
   * The two are the same controls with the same names and the same
   * values, so there is no way for them to disagree.
   */
  useEffect(() => {
    const form = document.querySelector<HTMLFormElement>("[data-dishes-form]");
    if (!form) return;

    const search = form.querySelector<HTMLInputElement>('input[name="q"]');

    /*
       THE ADDRESS IS THE STATE.

       The page is a static file, so the server never sees `?q=`: the
       island reads the address once, puts the values back into the
       fields, and filters. A shared link to `/dishes?q=rendang` and a
       search submitted with Enter both land on the results.
    */
    const params = new URLSearchParams(location.search);
    const fromUrl: Partial<DishesLiveState> = {};
    for (const key of [
      "family",
      "course",
      "place",
      "flavor",
      "heat",
      "temp",
      "timing",
    ] as const) {
      const value = params.get(key);
      if (value) {
        fromUrl[key] = value;
        const field = form.querySelector<HTMLSelectElement>(`[name="${key}"]`);
        if (field) field.value = value;
      }
    }
    const q = params.get("q");
    if (q) {
      fromUrl.q = q;
      if (search) search.value = q;
      setSearchText(q);
    }
    addressRead.current = true;
    // A new state object even when the address was empty, so the URL
    // effect runs once more now that it may write.
    setState((p) => ({ ...p, ...fromUrl }));

    /*
       ENTER DOES NOT RELOAD THE PAGE. With the island running, the
       results are already on screen, and a submit would reload the
       same static file and lose them. Only a sort the browser cannot
       do itself still navigates.
    */
    const sortField = form.querySelector<HTMLSelectElement>('[name="sort"]');
    const onSubmit = (e: Event) => {
      if (!sortField || sortField.value === "name_asc") {
        e.preventDefault();
        if (search) setState((p) => ({ ...p, q: search.value }));
      }
    };
    form.addEventListener("submit", onSubmit);

    const onSearch = () => {
      if (search) setSearchText(search.value);
    };
    search?.addEventListener("input", onSearch);

    const onSelect = (e: Event) => {
      const el = e.target as HTMLSelectElement;
      if (el.name === "family") setState((p) => ({ ...p, family: el.value }));
      if (el.name === "course") setState((p) => ({ ...p, course: el.value }));
      if (el.name === "place") setState((p) => ({ ...p, place: el.value }));
      if (el.name === "flavor") setState((p) => ({ ...p, flavor: el.value }));
      if (el.name === "heat") setState((p) => ({ ...p, heat: el.value }));
      if (el.name === "temp") setState((p) => ({ ...p, temp: el.value }));
      if (el.name === "timing") setState((p) => ({ ...p, timing: el.value }));
    };
    form.addEventListener("change", onSelect);

    return () => {
      search?.removeEventListener("input", onSearch);
      form.removeEventListener("change", onSelect);
      form.removeEventListener("submit", onSubmit);
    };
  }, []);

  /**
   * THE SEARCH IS DEBOUNCED.
   *
   * The cards are already in the document, so there is no request to
   * make -- but the URL is written on every keystroke, and a history
   * entry per keystroke would be unusable. So the state follows the
   * field by a beat.
   */
  useEffect(() => {
    const id = setTimeout(() => {
      setState((p) => (p.q === searchText ? p : { ...p, q: searchText }));
    }, 180);
    return () => clearTimeout(id);
  }, [searchText]);

  /*
     THE ISLAND'S MARKUP.

     Nothing. The island's whole output is its behaviour: it hides and
     shows the SERVER's cards and writes the URL. So it renders one
     marker element, which the design guard and the tests can find.
  */
  return (
    <span hidden data-dishes-live data-dishes-state={JSON.stringify(state)} />
  );
}
