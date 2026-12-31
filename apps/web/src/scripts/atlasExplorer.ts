/**
 * THE ATLAS IN THE BROWSER — docs/design/PAGES.md "## Atlas /atlas".
 *
 * The page works before this script runs: every country with a dish is a
 * link to its own page. The script adds the zoom, the panel, the search
 * and the second view, "A dish through time".
 *
 * The page's own data is read from `#atlas-data`. Nothing is fetched, and
 * every word from the catalogue is set as text, never as markup.
 */

import type {
  AtlasCountry,
  AtlasJourney,
  AtlasLink,
  AtlasModel,
} from "../lib/atlasModel";
import {
  ATLAS_LEDE,
  ATLAS_LEDE_TIME,
  ATLAS_NO_MATCH,
  ATLAS_NOT_ON_MAP,
  ATLAS_VERSIONS_HEADING,
} from "../lib/atlasStrings";
import {
  type Box,
  boxAround,
  dishCountText,
  type Frame,
  groupClose,
  MAX_SCALE,
  markText,
  matchRank,
  onScreen,
  type Point,
  shadeOf,
  type View,
  viewOf,
  worldView,
} from "../lib/atlasView";

type Mode = "place" | "time";
type BrowserCountry = Omit<AtlasCountry, "outline">;
type BrowserModel = Omit<AtlasModel, "countries" | "land"> & {
  countries: BrowserCountry[];
};

const SVG = "http://www.w3.org/2000/svg";

function byId<T extends Element = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`the atlas page has no #${id}`);
  return found as unknown as T;
}

/** An element with its class, its text and its children. */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  content: string | (Node | null)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (typeof content === "string") node.textContent = content;
  else node.append(...content.filter((c): c is Node => c !== null));
  return node;
}

function svgEl(tag: string, attributes: Record<string, string | number>) {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, String(value));
  }
  return node;
}

function link(to: AtlasLink, className = "atlas-link"): HTMLAnchorElement {
  const a = el("a", className, to.name);
  a.href = to.href;
  return a;
}

function start() {
  const data = JSON.parse(
    byId("atlas-data").textContent ?? "{}",
  ) as BrowserModel;
  const root = byId("atlas");
  const map = byId<SVGSVGElement>("atlas-map");
  const marks = byId<SVGGElement>("atlas-marks");
  const panel = byId("atlas-panel");
  const tip = byId("atlas-tip");
  const world = byId<HTMLButtonElement>("atlas-world");
  const search = byId<HTMLInputElement>("atlas-q");
  const results = byId<HTMLUListElement>("atlas-results");
  const family = byId<HTMLSelectElement>("atlas-family");
  const clear = byId<HTMLButtonElement>("atlas-clear");
  const journeySelect = byId<HTMLSelectElement>("atlas-journey");
  const lede = byId("atlas-lede");

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = matchMedia("(max-width: 899px)");

  const byIso = new Map(data.countries.map((c) => [c.iso, c]));
  const links = new Map<string, SVGAElement>();
  for (const node of map.querySelectorAll<SVGAElement>(
    "a[data-atlas-country]",
  )) {
    links.set(node.dataset.atlasCountry ?? "", node);
  }

  let mode: Mode = "place";
  let selected: BrowserCountry | null = null;
  let journey: AtlasJourney | null = null;
  let current = -1;
  let animation = 0;
  let dragged = false;

  const frame = (): Frame => ({
    width: map.clientWidth,
    height: map.clientHeight,
    covered: !panel.hidden && !narrow.matches ? panel.offsetWidth : 0,
  });
  let view: View = worldView(frame());

  // ─── What the filter leaves ───────────────────────────────────────────

  const wanted = (slug: string) =>
    !family.value || data.dishes[slug]?.family === family.value;
  const dishesOf = (country: BrowserCountry) =>
    country.dishes.filter((d) => wanted(d.slug));

  // ─── Drawing ──────────────────────────────────────────────────────────

  function placeMark(mark: Element, point: Point) {
    mark.setAttribute(
      "transform",
      `translate(${point[0]} ${point[1]}) scale(${1 / view.k})`,
    );
  }

  const markPoints = new Map<Element, Point>();

  function paint(settled: boolean) {
    const { width, height } = frame();
    if (width === 0 || height === 0) return;
    map.setAttribute(
      "viewBox",
      [
        view.x - width / 2 / view.k,
        view.y - height / 2 / view.k,
        width / view.k,
        height / view.k,
      ].join(" "),
    );
    map.style.setProperty("--atlas-px", String(1 / view.k));
    if (settled) drawMarks();
    else for (const [mark, point] of markPoints) placeMark(mark, point);
  }

  function moveTo(target: View) {
    cancelAnimationFrame(animation);
    tip.hidden = true;
    if (calm.matches) {
      view = target;
      paint(true);
      return;
    }
    const from = { ...view };
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min((now - began) / 500, 1);
      const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      view = {
        k: from.k * (target.k / from.k) ** eased,
        x: from.x + (target.x - from.x) * eased,
        y: from.y + (target.y - from.y) * eased,
      };
      paint(t === 1);
      if (t < 1) animation = requestAnimationFrame(step);
    };
    animation = requestAnimationFrame(step);
  }

  /** Marks never cover each other: the larger one stays, the other waits for a closer zoom. */
  function drawMarks() {
    marks.replaceChildren();
    markPoints.clear();
    const shown = frame();
    const taken: { x: number; y: number; w: number; h: number }[] = [];
    const claim = (x: number, y: number, w: number, h: number) => {
      if (
        taken.some(
          (t) => Math.abs(t.x - x) < t.w + w && Math.abs(t.y - y) < t.h + h,
        )
      ) {
        return false;
      }
      taken.push({ x, y, w, h });
      return true;
    };
    // The buttons on the map cover what lies under them.
    const corner = map.getBoundingClientRect();
    for (const control of root.querySelectorAll<HTMLElement>(
      ".atlas-zoom, .atlas-world",
    )) {
      const box = control.getBoundingClientRect();
      if (box.width === 0) continue;
      claim(
        box.left - corner.left + box.width / 2,
        box.top - corner.top + box.height / 2,
        box.width / 2,
        box.height / 2,
      );
    }
    const add = (className: string, point: Point, children: Element[]) => {
      const mark = svgEl("g", { class: className });
      mark.append(...children);
      markPoints.set(mark, point);
      placeMark(mark, point);
      marks.append(mark);
      return mark;
    };
    const words = (className: string, text: string, x: number, end = false) => {
      const node = svgEl("text", {
        class: className,
        x,
        y: 5,
        "text-anchor": end ? "end" : "start",
      });
      node.textContent = text;
      return node;
    };

    if (mode === "place") {
      const pins = new Map(
        (selected ? data.pins : [])
          .filter((p) => p.iso === selected?.iso && p.dishes.some(wanted))
          .map((pin) => [pin.name, pin]),
      );
      // Every dot first, so no name is written over one.
      for (const pin of pins.values()) {
        const [x, y] = onScreen(pin.point, view, shown);
        taken.push({ x, y, w: 6, h: 6 });
      }
      for (const pin of pins.values()) {
        const [x, y] = onScreen(pin.point, view, shown);
        const half = pin.name.length * 4.2;
        add("atlas-pin", pin.point, [
          svgEl("circle", { r: 6 }),
          ...(claim(x + 12 + half, y, half, 9)
            ? [words("atlas-map__label", pin.name, 12)]
            : []),
        ]);
      }
      const radius = narrow.matches ? 11 : 13;
      const counted = data.countries
        .map((country) => ({ country, count: dishesOf(country).length }))
        .filter((c) => c.count > 0 && c.country !== selected)
        .sort((a, b) => b.count - a.count);
      for (const { country, count } of counted) {
        const [x, y] = onScreen(country.point, view, shown);
        if (!claim(x, y, radius, radius)) continue;
        const number = svgEl("text", { class: "atlas-badge__number", y: 4 });
        number.textContent = String(count);
        const badge = add("atlas-badge", country.point, [
          svgEl("circle", { r: radius }),
          number,
        ]);
        badge.addEventListener("click", () => {
          if (!dragged) pick(country);
        });
        badge.addEventListener("pointerenter", () => showTip(country));
        badge.addEventListener("pointerleave", hideTip);
      }
      return;
    }

    if (!journey) return;
    const { records } = journey;
    const groups = groupClose(records, view.k);
    const halfOf = (members: number[]) =>
      Math.max(14, markText(members).length * 4 + 6);
    for (const { point, members } of groups) {
      const [x, y] = onScreen(point, view, shown);
      taken.push({ x, y, w: halfOf(members), h: 14 });
    }
    for (const { point, members } of groups) {
      const isCurrent = members.includes(current);
      const text = markText(members);
      const half = halfOf(members);
      const names = new Set(members.map((i) => records[i]?.place ?? ""));
      const place = [...names].filter(Boolean).slice(0, 2).join(", ");
      const [x, y] = onScreen(point, view, shown);
      const long = place.length * 8;
      const flips =
        x + half + 12 + long > shown.width - shown.covered && x > long + half;
      const middle = x + (flips ? -1 : 1) * (half + 14 + long / 2);
      const number = svgEl("text", { class: "atlas-step__number", y: 4 });
      number.textContent = text;
      const mark = add(
        isCurrent ? "atlas-step is-current" : "atlas-step",
        point,
        [
          svgEl("rect", {
            x: -half,
            y: -14,
            width: half * 2,
            height: 28,
            rx: 14,
          }),
          number,
          ...(place && claim(middle, y, long / 2 + 5, 9)
            ? [
                words(
                  "atlas-map__label",
                  place,
                  flips ? -half - 7 : half + 7,
                  flips,
                ),
              ]
            : []),
        ],
      );
      mark.addEventListener("click", () => {
        const next = members[(members.indexOf(current) + 1) % members.length];
        if (!dragged && next !== undefined) showRecord(next, true);
      });
    }
  }

  function shade() {
    for (const country of data.countries) {
      const node = links.get(country.iso);
      if (!node) continue;
      const count = mode === "place" ? dishesOf(country).length : 0;
      node.dataset.shade = String(shadeOf(count));
      node.classList.toggle("is-selected", country === selected);
      node.setAttribute(
        "aria-label",
        `${country.name}, ${dishCountText(count)}`,
      );
      // A country the filter empties is not a stop for the keyboard.
      if (count > 0) node.removeAttribute("tabindex");
      else node.setAttribute("tabindex", "-1");
    }
  }

  /** The keyboard reaches a country the zoom or the panel hides. */
  function bringIntoView(country: BrowserCountry) {
    const shown = frame();
    const [x, y] = onScreen(country.point, view, shown);
    const free = shown.width - shown.covered;
    if (x > 20 && x < free - 20 && y > 20 && y < shown.height - 20) return;
    cancelAnimationFrame(animation);
    view = {
      k: view.k,
      x: country.point[0] + shown.covered / 2 / view.k,
      y: country.point[1],
    };
    paint(true);
  }

  function showTip(country: BrowserCountry) {
    const count = dishesOf(country).length;
    if (narrow.matches || mode !== "place" || dragged || count === 0) return;
    const [x, y] = onScreen(country.point, view, frame());
    tip.textContent = `${country.name}: ${dishCountText(count)}`;
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
    tip.hidden = false;
  }
  function hideTip() {
    tip.hidden = true;
  }

  // ─── The address ──────────────────────────────────────────────────────

  function remember(how: "push" | "replace") {
    const query = new URLSearchParams();
    if (mode === "time" && journey) query.set("journey", journey.slug);
    if (mode === "place") {
      if (family.value) query.set("family", family.value);
      if (selected) query.set("place", selected.iso.toLowerCase());
    }
    const text = query.toString();
    const url = text ? `${location.pathname}?${text}` : location.pathname;
    if (url === location.pathname + location.search) return;
    if (how === "push") history.pushState(null, "", url);
    else history.replaceState(null, "", url);
  }

  function readAddress() {
    const query = new URLSearchParams(location.search);
    const wantedJourney = query.get("journey");
    if (
      wantedJourney &&
      data.journeys.some((item) => item.slug === wantedJourney)
    ) {
      setMode("time");
      openJourney(wantedJourney);
      return;
    }
    if (mode !== "place") setMode("place");
    const value = query.get("family") ?? "";
    family.value = data.families.some((f) => f.value === value) ? value : "";
    const country = byIso.get((query.get("place") ?? "").toUpperCase());
    if (country && dishesOf(country).length > 0) openCountry(country);
    else closePanel();
    clear.hidden = !family.value && !search.value;
  }

  // ─── The country ──────────────────────────────────────────────────────

  const margin = () => (narrow.matches ? 32 : 72);

  function closeButton(): HTMLButtonElement {
    const button = el("button", "atlas-panel__close", "×");
    button.type = "button";
    button.setAttribute("aria-label", "Close");
    button.addEventListener("click", () => {
      const from = selected;
      closePanel();
      remember("push");
      if (from) links.get(from.iso)?.focus({ preventScroll: true });
    });
    return button;
  }

  function heading(text: string): HTMLHeadingElement {
    const node = el("h2", "atlas-panel__name", text);
    node.tabIndex = -1;
    return node;
  }

  function fillCountry(country: BrowserCountry) {
    const rows = dishesOf(country).map((entry) => {
      const dish = data.dishes[entry.slug];
      const from = el("p", "atlas-panel__meta", "From ");
      entry.regions.forEach((region, i) => {
        if (i > 0) from.append(" and ");
        from.append(link(region));
      });
      const row = el("li", "atlas-panel__row", [
        link(
          { name: dish?.name ?? entry.slug, href: `/dishes/${entry.slug}` },
          "atlas-panel__dish",
        ),
        dish?.text ? el("p", "atlas-panel__text", dish.text) : null,
        entry.regions.length > 0 ? from : null,
        entry.label ? el("p", "atlas-panel__meta", entry.label) : null,
      ]);
      row.dataset.dish = entry.slug;
      return row;
    });
    const versions = data.versions
      .filter((v) => v.iso === country.iso && wanted(v.dish))
      .map((version) =>
        el("li", "atlas-panel__row", [
          el("p", "atlas-panel__version", version.label),
          version.text ? el("p", "atlas-panel__text", version.text) : null,
        ]),
      );
    const kind = family.value
      ? ` · ${data.families.find((f) => f.value === family.value)?.label ?? ""}`
      : "";
    panel.replaceChildren(
      closeButton(),
      heading(country.name),
      el("p", "atlas-panel__count", `${dishCountText(rows.length)}${kind}`),
      el("ul", "atlas-panel__list", rows),
      ...(versions.length > 0
        ? [
            el("h3", "atlas-panel__heading", ATLAS_VERSIONS_HEADING),
            el("ul", "atlas-panel__list", versions),
          ]
        : []),
      el("p", "atlas-panel__more", [
        link({ name: `More about ${country.name}`, href: country.href }),
      ]),
    );
  }

  function openCountry(country: BrowserCountry) {
    selected = country;
    fillCountry(country);
    panel.hidden = false;
    panel.scrollTop = 0;
    world.hidden = false;
    hideTip();
    shade();
    moveTo(viewOf(country.box, frame(), margin()));
  }

  function pick(country: BrowserCountry, dish?: string) {
    openCountry(country);
    remember("push");
    root.scrollIntoView({
      block: "nearest",
      behavior: calm.matches ? "auto" : "smooth",
    });
    panel
      .querySelector<HTMLElement>(".atlas-panel__name")
      ?.focus({ preventScroll: true });
    if (!dish) return;
    const row = panel.querySelector<HTMLElement>(
      `[data-dish="${CSS.escape(dish)}"]`,
    );
    if (!row) return;
    row.classList.add("is-found");
    if (narrow.matches) row.scrollIntoView({ block: "center" });
    else panel.scrollTop = row.offsetTop - panel.clientHeight / 3;
  }

  function closePanel() {
    selected = null;
    panel.hidden = true;
    world.hidden = true;
    shade();
    moveTo(worldView(frame()));
  }

  // ─── The search ───────────────────────────────────────────────────────

  /** The chosen type of dish stays, unless it would hide what was found. */
  function openFound(country: BrowserCountry, dish?: string) {
    if (dish ? !wanted(dish) : dishesOf(country).length === 0) {
      family.value = "";
    }
    pick(country, dish);
  }

  function closeResults() {
    results.hidden = true;
    search.setAttribute("aria-expanded", "false");
  }

  function suggest() {
    const text = search.value;
    clear.hidden = !family.value && !text;
    if (!text.trim()) {
      closeResults();
      return;
    }
    const found: {
      rank: number;
      name: string;
      note: string;
      open: () => void;
    }[] = [];
    for (const country of data.countries) {
      const count = dishesOf(country).length || country.dishes.length;
      const ranks = [country.name, country.localName ?? ""]
        .map((name) => matchRank(name, text))
        .filter((rank) => rank !== null);
      if (ranks.length > 0) {
        found.push({
          rank: Math.min(...ranks),
          name: country.name,
          note: dishCountText(count),
          open: () => openFound(country),
        });
      }
      const regions = new Map(
        country.dishes.flatMap((d) => d.regions).map((r) => [r.name, r]),
      );
      for (const region of regions.values()) {
        const rank = matchRank(region.name, text);
        if (rank !== null) {
          found.push({
            rank,
            name: region.name,
            note: `region, ${country.name}`,
            open: () => openFound(country),
          });
        }
      }
    }
    for (const [slug, dish] of Object.entries(data.dishes)) {
      const rank = matchRank(dish.name, text);
      const homes = data.countries.filter((c) =>
        c.dishes.some((d) => d.slug === slug),
      );
      const first = homes[0];
      if (rank === null || !first) continue;
      found.push({
        rank: rank + 0.5,
        name: dish.name,
        note:
          homes
            .slice(0, 2)
            .map((c) => c.name)
            .join(", ") + (homes.length > 2 ? " and more" : ""),
        open: () => openFound(first, slug),
      });
    }
    found.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, "en"));
    results.replaceChildren(
      ...found.slice(0, 8).map((item) => {
        const button = el("button", "atlas-find__result", [
          el("span", "", item.name),
          el("span", "atlas-find__note", item.note),
        ]);
        button.type = "button";
        button.addEventListener("click", () => {
          search.value = item.name;
          clear.hidden = false;
          closeResults();
          item.open();
        });
        return el("li", "", [button]);
      }),
      ...(found.length === 0
        ? [el("li", "atlas-find__none", ATLAS_NO_MATCH)]
        : []),
    );
    results.hidden = false;
    search.setAttribute("aria-expanded", "true");
  }

  // ─── A dish through time ──────────────────────────────────────────────

  function openJourney(slug: string) {
    const chosen = data.journeys.find((item) => item.slug === slug);
    if (!chosen) return;
    journey = chosen;
    current = -1;
    journeySelect.value = slug;
    const rows = chosen.records.map((record, i) => {
      const button = el("button", "atlas-record__button", [
        el("span", "atlas-record__number", String(i + 1)),
        el("span", "atlas-record__head", [
          el(
            "span",
            "atlas-record__when",
            [record.date ?? "No date", record.place]
              .filter(Boolean)
              .join(" · "),
          ),
          el("span", "atlas-record__title", record.title),
        ]),
      ]);
      button.type = "button";
      button.addEventListener("click", () => showRecord(i, false));
      const source = el("p", "atlas-panel__meta", "Source: ");
      if (record.source?.url) {
        const a = link({ name: record.source.title, href: record.source.url });
        a.rel = "noopener";
        source.append(a);
      } else if (record.source) source.append(record.source.title);
      return el(
        "li",
        record.point ? "atlas-record" : "atlas-record atlas-record--unplaced",
        [
          button,
          el("div", "atlas-record__body", [
            record.text ? el("p", "atlas-panel__text", record.text) : null,
            record.label ? el("p", "atlas-panel__meta", record.label) : null,
            record.point
              ? null
              : el("p", "atlas-panel__meta", ATLAS_NOT_ON_MAP),
            record.source ? source : null,
          ]),
        ],
      );
    });
    panel.replaceChildren(
      heading(chosen.name),
      el("p", "atlas-panel__count", [
        document.createTextNode(`${chosen.records.length} dated records. `),
        link({ name: "Open the dish page", href: `/dishes/${chosen.slug}` }),
      ]),
      el("ol", "atlas-panel__list", rows),
    );
    panel.hidden = false;
    panel.scrollTop = 0;
    moveTo(viewOf(journeyBox(chosen), frame(), margin()));
  }

  function journeyBox(chosen: AtlasJourney): Box {
    return boxAround(chosen.records.flatMap((r) => (r.point ? [r.point] : [])));
  }

  function showRecord(index: number, fromMap: boolean) {
    current = index;
    panel.querySelectorAll<HTMLElement>(".atlas-record").forEach((row, i) => {
      row.classList.toggle("is-current", i === index);
      if (i === index && fromMap && !narrow.matches) {
        panel.scrollTo({
          top: row.offsetTop - 80,
          behavior: calm.matches ? "auto" : "smooth",
        });
      }
    });
    drawMarks();
  }

  function setMode(next: Mode) {
    mode = next;
    root.dataset.mode = next;
    for (const button of root.querySelectorAll<HTMLButtonElement>(
      "[data-atlas-mode]",
    )) {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.atlasMode === next),
      );
    }
    lede.textContent = next === "place" ? ATLAS_LEDE : ATLAS_LEDE_TIME;
    selected = null;
    world.hidden = true;
    closeResults();
    shade();
  }

  // ─── The controls ─────────────────────────────────────────────────────

  for (const button of root.querySelectorAll<HTMLButtonElement>(
    "[data-atlas-mode]",
  )) {
    button.addEventListener("click", () => {
      const next = button.dataset.atlasMode as Mode;
      if (next === mode) return;
      setMode(next);
      if (next === "time") {
        openJourney(journey?.slug ?? journeySelect.value);
      } else closePanel();
      remember("push");
    });
  }
  journeySelect.addEventListener("change", () => {
    openJourney(journeySelect.value);
    remember("replace");
  });
  family.addEventListener("change", () => {
    search.value = "";
    clear.hidden = !family.value;
    closePanel();
    remember("replace");
  });
  clear.addEventListener("click", () => {
    family.value = "";
    search.value = "";
    clear.hidden = true;
    closeResults();
    closePanel();
    remember("push");
    search.focus();
  });
  search.addEventListener("input", suggest);
  search.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeResults();
    if (event.key === "Enter") {
      event.preventDefault();
      results.querySelector("button")?.click();
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      results.querySelector("button")?.focus();
    }
  });
  results.addEventListener("keydown", (event) => {
    const buttons = [...results.querySelectorAll("button")];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Escape") {
      closeResults();
      search.focus();
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const next = at + (event.key === "ArrowDown" ? 1 : -1);
    if (next < 0) search.focus();
    else buttons[next]?.focus();
  });
  document.addEventListener("click", (event) => {
    if (!(event.target as Element).closest(".atlas-find")) closeResults();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && selected && results.hidden) {
      const from = selected;
      closePanel();
      remember("push");
      links.get(from.iso)?.focus({ preventScroll: true });
    }
  });
  window.addEventListener("popstate", readAddress);

  // ─── Moving the map ───────────────────────────────────────────────────

  for (const [iso, node] of links) {
    const country = byIso.get(iso);
    if (!country) continue;
    node.addEventListener("click", (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      if (mode === "place" && !dragged && dishesOf(country).length > 0) {
        pick(country);
      }
    });
    node.addEventListener("dragstart", (event) => event.preventDefault());
    node.addEventListener("pointerenter", () => showTip(country));
    node.addEventListener("pointerleave", hideTip);
    node.addEventListener("focus", () => {
      if (node.matches(":focus-visible")) bringIntoView(country);
      showTip(country);
    });
    node.addEventListener("blur", hideTip);
  }

  function zoomBy(factor: number, animate = true) {
    const whole = worldView(frame());
    const k = Math.min(MAX_SCALE * 1.5, view.k * factor);
    const target = k <= whole.k * 1.01 ? whole : { ...view, k };
    world.hidden = mode !== "place" || (!selected && target === whole);
    if (animate) moveTo(target);
    else {
      view = target;
      paint(true);
    }
  }
  byId("atlas-zoom-in").addEventListener("click", () => zoomBy(1.8));
  byId("atlas-zoom-out").addEventListener("click", () => zoomBy(1 / 1.8));
  world.addEventListener("click", () => {
    closePanel();
    remember("push");
  });

  // Dragging moves the map. One finger up or down still scrolls the page
  // (`touch-action: pan-y`), and two fingers zoom.
  const pointers = new Map<number, Point>();
  let grabbed: { x: number; y: number; view: View; spread: number } | null =
    null;
  const middle = (): Point => {
    const all = [...pointers.values()];
    return [
      all.reduce((sum, p) => sum + p[0], 0) / all.length,
      all.reduce((sum, p) => sum + p[1], 0) / all.length,
    ];
  };
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
  };
  const grab = () => {
    if (pointers.size === 0) {
      grabbed = null;
      return;
    }
    const [x, y] = middle();
    grabbed = { x, y, view: { ...view }, spread: spread() };
  };
  map.addEventListener("pointerdown", (event) => {
    if (pointers.size === 0) dragged = false;
    pointers.set(event.pointerId, [event.clientX, event.clientY]);
    cancelAnimationFrame(animation);
    grab();
  });
  window.addEventListener("pointermove", (event) => {
    if (!grabbed || !pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, [event.clientX, event.clientY]);
    const [x, y] = middle();
    const apart = spread();
    if (Math.hypot(x - grabbed.x, y - grabbed.y) > 5 || apart > 0) {
      dragged = true;
    }
    if (!dragged) return;
    hideTip();
    map.classList.add("is-dragged");
    const whole = worldView(frame()).k;
    const k =
      apart && grabbed.spread
        ? Math.max(
            whole,
            Math.min(
              MAX_SCALE * 1.5,
              (grabbed.view.k * apart) / grabbed.spread,
            ),
          )
        : grabbed.view.k;
    view = {
      k,
      x: grabbed.view.x - (x - grabbed.x) / k,
      y: grabbed.view.y - (y - grabbed.y) / k,
    };
    world.hidden = mode !== "place";
    paint(false);
  });
  const release = (event: PointerEvent) => {
    if (!pointers.delete(event.pointerId)) return;
    map.classList.remove("is-dragged");
    if (dragged) paint(true);
    grab();
  };
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  // A trackpad pinch arrives as a wheel with Ctrl. A plain wheel scrolls.
  map.addEventListener(
    "wheel",
    (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      zoomBy(Math.exp(-event.deltaY / 120), false);
    },
    { passive: false },
  );

  let width = map.clientWidth;
  new ResizeObserver(() => {
    if (map.clientWidth === width) return;
    width = map.clientWidth;
    if (selected) view = viewOf(selected.box, frame(), margin());
    else if (mode === "time" && journey) {
      view = viewOf(journeyBox(journey), frame(), margin());
    } else view = worldView(frame());
    paint(true);
  }).observe(map);

  // ─── The first screen ─────────────────────────────────────────────────

  const text = new URLSearchParams(location.search).get("q");
  if (text) search.value = text;
  root.dataset.ready = "true";
  if (location.search) readAddress();
  else {
    shade();
    paint(true);
  }
  if (text && !selected) suggest();
}

start();
