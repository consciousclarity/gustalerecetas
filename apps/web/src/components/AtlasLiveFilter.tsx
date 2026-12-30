import { useEffect, useMemo, useRef, useState } from "react";

import {
  type AtlasLiveFilterData,
  type AtlasLiveState,
  applyAtlasFilter,
  atlasQueryString,
  atlasStateFromQuery,
  evidenceValueFromChecked,
  NO_EVIDENCE,
} from "../lib/atlasLiveFilter.ts";
import { placeCountText } from "../lib/atlasPageModel.ts";

/**
 * THE ATLAS'S LIVE FILTER.
 *
 * A small island that filters the place rows the SERVER already
 * rendered. It fetches nothing.
 *
 * IT FETCHES NOTHING
 * -------------------
 *
 * The page's HTML carries every place, and every row is in the
 * document, so the island's only job is to show and hide rows that
 * are already there.
 *
 * WHY THAT MATTERS:
 *
 *   - The page is CRAWLABLE: every place is in the markup, so a
 *     crawler walks the atlas without running a script.
 *
 *   - The page works with JavaScript OFF: the server rendered every
 *     place, and the filter bar is a plain `GET` form, so submitting
 *     it asks the server for the filtered list.
 *
 *   - There is NO N+1: the island makes no request at all.
 *
 * WHAT THE ISLAND OWNS, AND WHAT IT DOES NOT
 * -------------------------------------------
 *
 * It owns the BEHAVIOUR: the live count, the show-and-hide of the
 * rows, and the URL. It does NOT own the markup: the search field,
 * the family select and the evidence checkboxes are the server's,
 * inside the server's `GET` form, and the island finds them by their
 * `name`.
 *
 * That is why the form still works with JavaScript off: the island
 * ADDS behaviour to a form that already works without it.
 */
interface Props {
  /** The places the server rendered, with the data the filter needs. */
  data: AtlasLiveFilterData;
  /** The state the server rendered with. */
  initial: AtlasLiveState;
}

export default function AtlasLiveFilter({ data, initial }: Props) {
  /*
     THE STATE STARTS WHERE THE URL SAYS.

     A reader who follows a link to `/atlas?q=tur` expects the page
     to open filtered. So the island's FIRST state is read from the
     URL -- not from a prop, and not from an empty object.

     This also fixes an ORDERING trap: the effect that writes the URL
     runs on mount, and if the state were still empty it would
     REPLACE the URL with a bare `/atlas` before the effect that
     READS the URL ever ran. The query would be gone, and the page
     would open unfiltered.
  */
  // Whether the URL has been READ. The write waits for it.
  const urlRead = useRef(false);
  const [state, setState] = useState<AtlasLiveState>(() =>
    typeof location === "undefined"
      ? initial
      : atlasStateFromQuery(location.search),
  );

  const filtered = useMemo(
    () => applyAtlasFilter(data.places, state),
    [data.places, state],
  );
  const count = filtered.length;

  /**
   * THE URL.
   *
   * The island writes the state into the address bar with
   * `replaceState`, so the reader's BACK button goes back to the page
   * they came from rather than through every keystroke of a search.
   */
  useEffect(() => {
    /*
       THE URL IS WRITTEN, BUT NOT BEFORE IT IS READ.

       The state now starts from the URL, so the first write is the
       URL's own state -- a no-op in practice -- and the reader who
       arrived with a query keeps it.

       A `ref` says whether the URL has been READ yet, so the write
       never happens before the read. Without it, a slow first paint
       would replace `/atlas?q=tur` with `/atlas`.
    */
    if (!urlRead.current) return;
    const sp = new URLSearchParams(atlasQueryString(state));
    // Preserve spatial-temporal params owned by AtlasEraRibbon plus any hash.
    const currentSp = new URLSearchParams(location.search);
    const era = currentSp.get("era");
    const journey = currentSp.get("journey");
    if (era) sp.set("era", era);
    if (journey) sp.set("journey", journey);
    const qs = sp.toString();
    const nextUrl = `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`;
    const currentUrl = `${location.pathname}${location.search}${location.hash}`;
    if (nextUrl !== currentUrl) {
      history.replaceState(null, "", nextUrl);
    }
  }, [state]);

  /**
   * THE ROWS.
   *
   * The island hides the rows that do not match and shows the ones
   * that do. It does not CREATE rows: every row in the document was
   * rendered by the server, and the DOM order -- the reading order --
   * never changes.
   */
  useEffect(() => {
    // THE LIST IS FOUND BY ITS MARKER, not by a ref: the list is the
    // SERVER's markup, and a ref would mean the island had to own it.
    const list = document.querySelector<HTMLElement>("[data-atlas-places]");
    if (!list) return;
    const rows = Array.from(
      list.querySelectorAll<HTMLElement>("[data-atlas-place]"),
    );
    const wanted = new Set(filtered.map((place) => place.id));
    for (const row of rows) {
      const id = row.getAttribute("data-atlas-place");
      row.hidden = !(id != null && wanted.has(id));
    }
    const empty = document.querySelector<HTMLElement>("[data-atlas-empty]");
    if (empty) empty.hidden = count > 0;
    const countEl = document.querySelector<HTMLElement>("[data-atlas-count]");
    if (countEl) {
      // The MODEL's wording, so the server's count and the island's
      // count are the same words.
      countEl.textContent = placeCountText(count, isFiltered(state));
    }

    /*
       THE LIST'S HEADING.

       "Every place" is true of the UNFILTERED page and false of a
       filtered one, so the heading changes with the filter — and says
       what is now on the page.
    */
    const heading = document.querySelector<HTMLElement>(
      "[data-atlas-places-heading]",
    );
    if (heading) {
      heading.textContent = isFiltered(state)
        ? "Matching places"
        : "Every place";
    }

    /*
       THE MAP FOLLOWS THE LIST.

       The map and the list are one page, and a reader who filters the
       list expects the map to narrow too — otherwise the map is
       showing places the page says are not there.

       So the filter tells the map which places survive, through the
       same DOCUMENT event the map uses to report a selection. The
       map owns what it draws; the filter owns which places the
       reader is looking at. Neither owns the other.
    */
    document.dispatchEvent(
      new CustomEvent("atlas:places-filtered", {
        detail: { placeIds: filtered.map((place) => place.id) },
      }),
    );
  }, [filtered, count]);

  /**
   * THE CONTROLS.
   *
   * The island finds the server's form by its marker and listens to
   * it, so the markup stays the server's and the island only adds
   * behaviour.
   */
  useEffect(() => {
    const form = document.querySelector<HTMLFormElement>("[data-atlas-form]");
    if (!form) return;

    const onInput = (event: Event) => {
      const target = event.target as HTMLInputElement | HTMLSelectElement;
      if (target.name === "q") {
        setState((prev) => ({ ...prev, q: target.value }));
      }
    };
    const onChange = (event: Event) => {
      const target = event.target as HTMLSelectElement | HTMLInputElement;
      if (target.name === "family") {
        setState((prev) => ({ ...prev, family: target.value }));
      } else if (target.name === "flavor") {
        setState((prev) => ({ ...prev, flavor: target.value }));
      } else if (target.name === "heat") {
        setState((prev) => ({ ...prev, heat: target.value }));
      } else if (target.name === "divergence") {
        setState((prev) => ({ ...prev, divergence: target.value }));
      }
    };
    const readEvidenceFromForm = (): string => {
      const boxes = Array.from(
        form.querySelectorAll<HTMLInputElement>('input[name="evidence"]'),
      );
      if (boxes.length === 0) return "";
      const checked = boxes
        .filter((box) => box.checked)
        .map((box) => box.value);
      return evidenceValueFromChecked(checked, boxes.length);
    };

    const onToggle = (event: Event) => {
      const target = event.target as HTMLInputElement;
      if (target.name !== "evidence") return;
      const evidence = readEvidenceFromForm();
      setState((prev) => ({ ...prev, evidence }));
    };

    const onSubmit = (event: Event) => {
      event.preventDefault();
      const qEl = form.querySelector<HTMLInputElement>('[name="q"]');
      const familyEl = form.querySelector<HTMLSelectElement>('[name="family"]');
      const flavorEl = form.querySelector<HTMLSelectElement>('[name="flavor"]');
      const heatEl = form.querySelector<HTMLSelectElement>('[name="heat"]');
      const divergenceEl = form.querySelector<HTMLSelectElement>(
        '[name="divergence"]',
      );
      setState((prev) => ({
        ...prev,
        q: qEl?.value ?? prev.q,
        family: familyEl?.value ?? prev.family,
        flavor: flavorEl?.value ?? prev.flavor ?? "",
        heat: heatEl?.value ?? prev.heat ?? "",
        divergence: divergenceEl?.value ?? prev.divergence ?? "",
        evidence: readEvidenceFromForm(),
      }));
    };

    const onLayersChanged = (event: Event) => {
      const detail = (
        event as CustomEvent<{ layers: AtlasLiveState["layers"] }>
      ).detail;
      if (!Array.isArray(detail?.layers)) return;
      setState((prev) => ({ ...prev, layers: detail.layers }));
    };

    form.addEventListener("input", onInput);
    form.addEventListener("change", onChange);
    form.addEventListener("change", onToggle);
    form.addEventListener("submit", onSubmit);
    document.addEventListener("atlas:layers-changed", onLayersChanged);
    return () => {
      form.removeEventListener("input", onInput);
      form.removeEventListener("change", onChange);
      form.removeEventListener("change", onToggle);
      form.removeEventListener("submit", onSubmit);
      document.removeEventListener("atlas:layers-changed", onLayersChanged);
    };
  }, []);

  /**
   * THE STATE THE URL CARRIES.
   *
   * A reader who arrives with a link gets that link's view. The
   * island starts from the URL, and the server's rendered state is
   * the fallback when the URL says nothing.
   */
  useEffect(() => {
    if (typeof location === "undefined") return;
    const fromUrl = atlasStateFromQuery(location.search);
    urlRead.current = true;
    if (
      fromUrl.q !== state.q ||
      fromUrl.family !== state.family ||
      fromUrl.evidence !== state.evidence ||
      (fromUrl.flavor ?? "") !== (state.flavor ?? "") ||
      (fromUrl.heat ?? "") !== (state.heat ?? "") ||
      (fromUrl.divergence ?? "") !== (state.divergence ?? "")
    ) {
      setState(fromUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
     THE CONTROLS SHOW THE STATE.

     The form's fields are the SERVER's markup, and the island owns
     the state. So when the state comes from the URL -- a reader who
     followed a link to `/atlas?q=tur` -- the field must SHOW it, or
     the page says one thing and the box says another.

     The fields are set by their own `name`, so the island does not
     have to own them, and the value is set only when it differs --
     setting a value on every render would fight the reader's cursor.
  */
  useEffect(() => {
    const search = document.querySelector<HTMLInputElement>('[name="q"]');
    if (search && search.value !== state.q) search.value = state.q;
    const family = document.querySelector<HTMLSelectElement>('[name="family"]');
    if (family && family.value !== state.family) family.value = state.family;
    const flavor = document.querySelector<HTMLSelectElement>('[name="flavor"]');
    if (flavor && flavor.value !== (state.flavor ?? "")) {
      flavor.value = state.flavor ?? "";
    }
    const heat = document.querySelector<HTMLSelectElement>('[name="heat"]');
    if (heat && heat.value !== (state.heat ?? "")) {
      heat.value = state.heat ?? "";
    }
    const divergence = document.querySelector<HTMLSelectElement>(
      '[name="divergence"]',
    );
    if (divergence && divergence.value !== (state.divergence ?? "")) {
      divergence.value = state.divergence ?? "";
    }
    if (state.flavor || state.heat || state.divergence) {
      const disclosure = document.querySelector<HTMLDetailsElement>(
        "[data-atlas-taste-disclosure]",
      );
      if (disclosure && !disclosure.open) disclosure.open = true;
    }
    const evidenceBoxes = Array.from(
      document.querySelectorAll<HTMLInputElement>('input[name="evidence"]'),
    );
    if (evidenceBoxes.length > 0) {
      const selected =
        state.evidence === ""
          ? null
          : state.evidence === NO_EVIDENCE
            ? new Set<string>()
            : new Set(
                state.evidence
                  .split(",")
                  .map((part) => part.trim().toLowerCase())
                  .filter((part) => part.length > 0),
              );
      for (const box of evidenceBoxes) {
        const wantChecked =
          selected === null || selected.has(box.value.toLowerCase());
        if (box.checked !== wantChecked) box.checked = wantChecked;
      }
    }
  }, [
    state.q,
    state.family,
    state.evidence,
    state.flavor,
    state.heat,
    state.divergence,
  ]);

  /*
     THE ISLAND RENDERS NOTHING.

     It has no markup of its own: the form, the list and the count
     are the server's, and the island only shows and hides rows
     already in the document. So this returns null -- there is
     nothing for it to draw, and nothing for it to hide.
  */
  return null;
}

/**
 * IS THE READER FILTERING?
 *
 * The count says what it counts: with a filter it is the filtered
 * set's, and the wording says so; without one it is the catalogue's.
 */
function isFiltered(state: AtlasLiveState): boolean {
  return (
    state.q.trim().length > 0 ||
    state.family.trim().length > 0 ||
    state.evidence.trim().length > 0 ||
    (state.flavor ?? "").trim().length > 0 ||
    (state.heat ?? "").trim().length > 0 ||
    (state.divergence ?? "").trim().length > 0
  );
}
