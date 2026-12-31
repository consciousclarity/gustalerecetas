# Gustale design — read this before you touch the web app

**Status:** approved by Alejandro, 2026-12-17: direction 2, "museum with a heart", guided by Sabi the swallow
(it builds on direction 1, "the editorial field atlas", which stays the structural base).
**Applies to:** every agent and person who changes how gustale.com looks or is laid out —
Claude, Antigravity, Hermes, Codex, or a human.
**Owner:** Alejandro. Changes to this folder need his approval (see "Changing the design").

This folder is the single source of truth for how Gustale looks. If code and this folder
disagree, this folder wins and the code is the bug.

| File | What it holds |
|---|---|
| `DESIGN.md` | This file: principles, the authority order, lanes, the definition of done |
| `tokens.json` | Every colour, font, size, space and radius, by CSS variable name |
| `DISH-PAGE.md` | The dish page: section order, layout at each width, every state, every empty-state line |
| `PAGES.md` | Every other page: home, dishes, atlas, thread story, search, ingredient, family, place, recipes, about, add a dish, 404 |
| `SABI.md` | Sabi the swallow: what Sabi may and may never say, how Sabi looks, the locked drawing prompt |
| `COMPONENTS.md` | The building blocks, their props and states, and their do's and don'ts |
| `reference/` | Renders of the approved canvas: `v2-*` is the current direction; the others are direction 1 |

The approved canvas itself is the Claude design artifact "Gustale redesign — direction 1"
(owner: Alejandro). The renders in `reference/` are taken from it.

---

## 1. The authority order

Four layers, each with one owner. A lower layer never overrides a higher one.

| # | Layer | Source of truth |
|---|---|---|
| 1 | **Words and voice** | `docs/ATLAS-STYLE.md`, `docs/RECIPE-STYLE.md` |
| 2 | **What is on a page, and in what order** | The 2026-11-15 blueprint (`gustale-state: docs/blueprint/2026-11-15/`) and the D21 decisions, as updated by the 2026-11-28 dish-depth decisions |
| 3 | **Which components build it** | `COMPONENTS.md` and `DISH-PAGE.md` §4 |
| 4 | **How it looks** | `tokens.json`, `COMPONENTS.md`, `DISH-PAGE.md` §3, `reference/` |

If something here seems to contradict layer 1 or 2, stop and ask Alejandro. Don't pick.

## 2. Principles

1. **One template per page type, never one page per dish.** Every dish, in every
   language, is drawn by the same template from API data. A new dish gets the design
   the moment it is published. **No dish ever gets its own CSS, layout or component.**
   Dishes differ only through their data.
2. **Fixed order, variable depth.** Every dish has the same sections in the same order.
   Each section has three designed states — `empty`, `sparse`, `rich` — chosen from the
   data by `sectionDensity()`. An empty section is one compact line; it never pads and
   it never disappears. A thin new dish must look calm, not broken (`reference/dish-sparse-*`).
3. **Evidence beside the claim.** Every block that makes a claim carries its evidence
   label (Documented · Likely · Disputed · Unverified) and its source inside the same block.
4. **Calm, editorial, credible.** A field guide from a good museum, not a food app.
   No effects, no gamification, no marketing. State of the art means precise type, a fast
   first screen, flawless keyboard and screen-reader behaviour, and maps that never trap
   the scroll.
5. **Tokens only.** No raw hex, px font size or font family in a component. Use the CSS
   variables in `tokens.json`. If you need a value that isn't there, that is a design
   change (§6).
6. **Mobile first, judged at two widths.** 390 px and 1440 px, always both.
7. **A museum with a heart.** The restraint of St. JOHN (space, plain type), the clarity of Tufte, the warmth of
   The Pudding on thread pages — and a guide, Sabi, who points the way and admits what isn't known but never states
   a fact (`SABI.md`). Warmth comes from Sabi, hand-inked accents and archival-ink drawings, never from looser claims.

## 3. The look in one paragraph

Warm cream ground (`--bg`), ink text, terracotta as the one Atlas accent and the only
filled button ("Add a dish"). Instrument Serif for display and section titles (weight 400
only — it has no bold), Work Sans for reading, IBM Plex Mono in small caps for kickers,
meta rows and labels. Sections are separated by a hairline rule, not boxes; cards are
flat (`--card`, 1px `--line`, no shadows). Three number systems that never mix: history
chapters are terracotta circles, anatomy parts are ink circles with a cream ring, sources
are mono `[n]`. Herb green appears only in the Recipes block.

Direction 2 adds: a short hand-inked terracotta stroke under every H2; more air (sections `padding-block` 80 px);
spot illustrations in the archival-ink style; and Sabi — a small swallow beside a line in the handwritten face Kalam
(`--font-hand`) in ink-blue (`--sabi`). Sabi appears in the logo and in guide and gap lines only.

## 4. Lanes: who may change what

| Lane | Who | May change | Must not change |
|---|---|---|---|
| **Design** | Alejandro, with Claude | `docs/design/`, `apps/web/src/styles/`, layout and page components, `astro.config`, web dependencies | content, migrations |
| **Content** | Hermes, Antigravity (and whoever covers the content lane) | bundles, captures, receipts, content migrations, recipes data | anything in `apps/web/src/styles/` or the layout components, and this folder |

A content PR that needs a design change stops and writes the request into its PR body
for the design lane. It never patches CSS to make its content fit.

## 5. Definition of done for any UI change

1. It follows `DISH-PAGE.md` / `COMPONENTS.md`, using tokens only.
2. **A parity table** in the PR body: every element touched, marked *matches*,
   *deviates (reason)* or *deferred (to PR #)* — D21-1.
3. **Screenshots at 390 px and 1440 px** of the rich fixture, a sparse fixture and the
   live page, in `docs/screenshots/<pr>/`.
4. `pnpm a11y:gate` passes; keyboard-only and 200% zoom checked; works with JS off.
5. No new colour, font, spacing value or component outside this folder.

## 6. Changing the design

The design changes only through this folder, in its own PR, approved by Alejandro.
To propose a change: describe it, show it (a canvas or screenshots), name what it
replaces, and update `tokens.json` / `COMPONENTS.md` / `DISH-PAGE.md` in the same PR.
Log it below.

## 7. Plan (WP-V — the visual system)

| Step | What | State |
|---|---|---|
| V0 | Full dish page redrawn on the blueprint's sections; approved | done 2026-12-17 |
| V1 | This folder, and the pointers for every agent (direction 1, then direction 2 and Sabi) | done (#520) |
| V2 | Foundations: tokens generated from `tokens.json`, the type tokens, self-hosted fonts, `Section` / `EmptyState` / `SabiNote` / `DishCard`, a guard that refuses raw values | done (#524) |
| V3 | The dish page, section by section, per `DISH-PAGE.md` §6 | done 2026-12-19 — six steps: the shell (#527), Culture (#530), Where it belongs (#532), History (#534), Variants → Sources (#536), and locale parity + cleanup + performance (#538) |
| V4 | Every other page per `PAGES.md` (home first, then dishes, atlas, thread story…) | done 2026-12-20 — seven steps: home & masthead (#541), dishes list (#544), atlas (#546), thread story (#547, #548), search/ingredient/family/place (#555), recipes (#556), about/evidence/contribute/404 (#558) |
| V-S | Sabi's five pose plates and the spot illustrations, through the Phase C pipeline with the locked prompt | done 2026-12-20 (#557) — 5 Sabi poses + 4 archival spot illustrations wired as WebP |
| V5 | Screenshot tests of the fixtures as a required check | |

## 8. Decisions log

| Date | Decision |
|---|---|
| 2026-11-15 | Blueprint and mockups approved (structure, evidence labels, relationship marks) |
| 2026-11-28 | Culture gets its own section near the top; "where to eat it" = sourced places + historic venues; the anatomy is a drawn cutaway with numbered labels added by the page; the cover stays a photo |
| 2026-12-10 | Anatomy plates use the archival monograph house style (#463) |
| 2026-12-17 | Direction 1 approved as the visual layer. Section names stay the blueprint's (Culture, What's in it, Where it belongs, History, Variants, Connections, Recipes, Sources). "Find it near you" sits inside Where it belongs, after the historic venues. The regional styles from the practice notes are shown as Variants cards. |
| 2026-12-17 | **Direction 2 approved**: museum with a heart; references St. JOHN, Tufte, The Pudding. Sabi the swallow is the guide; Sabi only guides and admits the unknown, never states a fact. Sabi's voice is the one exception to ATLAS-STYLE's "no I/we", in interface lines only. Sabi speaks in a handwritten face (Kalam). Drawings match the archival plates and are made by AI from a locked prompt. Evidence stays inline (no margin notes). Scroll stories on thread pages only. |
| 2026-12-17 | **V2 foundations.** `tokens.json` stays the source: "live" tokens are declared in `global.css` and a test fails if they drift; "planned" tokens are generated into `styles/tokens.css` by `scripts/design/build-tokens.mjs`. Fonts are self-hosted (`styles/brand-fonts.css`, `public/fonts/brand/`); the Google Fonts import is gone. The raw-value guard is a zero-dependency script (`scripts/design/check-design-css.mjs`) run inside the CI token test, in place of stylelint, so no workflow change was needed. It covers `dish-page.css` and `components/dish/`; older stylesheets join it as V3/V4 migrate them. |
| 2026-12-19 | **V3 complete — one dish template, two routes.** The site had TWO dish pages: the English one and the localised one, and they were different pages rather than the same page in two languages — the localised one was missing the map beside the place list, the anatomy, the culture, the depth reader, the nearby block, the practice notes, the history and the recipes. So the data moved into `lib/dishPageModel.ts` and the body into `components/DishPageBody.astro`, and both routes render it. What stays on the routes is what belongs to the route: the locale asked for, the URL the page is served at, the hreflang set, the canonical URL, and the notice that says the page is being shown in English because the dish has no translation. The §8 audit is measured, not asserted: `scripts/hermes/wp-v3-step8-audit.mjs` walks the whole module graph for the JS budget, checks the fonts, renders the page with JS off, measures the sideways scroll at 320 px and at 200% zoom, and measures the touch targets and the focus under the sticky bars. The JS budget is NOT met: the page loads 115.4 KB gzip against §8's 50 KB, and 64.2 KB of that is React DOM itself — the same 115.8 KB that `main` loads today, so this work did not make it worse. It is a real gap and it is recorded rather than hidden. The `--section-pad` token was used and never defined, so the desktop sections had no padding at all; it is defined now (44px on a phone, 80px on a desktop) and marked live. |

| 2026-12-19 | **V4 Step 1 — the home page and the shared masthead.** The home is the site's front door, and it was the last page still on the blueprint's V1 structure: a hero map, three thread cards, a two-column split and a legend, with 611 lines of inline CSS in the `.astro` file that the design guard could not see. It is now PAGES.md's five sections, in order — the hero, the thread band on ink, "Start with a dish", "Three ways in", the evidence strip — with the CSS in `styles/home.css` and the data in `lib/homePageModel.ts`. Three decisions are worth recording. (1) **The "Dish of the week" card shows ONE culture row**: its sentence AND its badge, read off the same object, so the front door cannot make a claim the record does not make. (2) **The navigation is FIVE sections** — Atlas, Dishes, Threads, Ingredients, Recipes — "History" is now "Threads" (the same `/history` page, the name the site already used everywhere else) and "Families" left the top level, because a family is a way IN and not a section. (3) **The phone menu is a full-screen sheet with search, quick results and the nav**: it used to be a two-mode drawer whose menu mode hid the search, so the sheet a reader opened by tapping the menu button had no search in it. The masthead also carries the Sabi mark (SABI.md §4), and the masthead's CSS moved out of an inline `<style>` block that held THIRTEEN raw values the guard was not checking. |

| 2026-12-19 | **V4 Step 2 — the dishes list, and the pages it needs to be crawlable.** The list is the catalogue's front door, and it was a 73-line Astro page wrapping a 615-line React island: the island fetched from the API at runtime, so the list worked only with JavaScript, and the URL's query string — the thing a reader shares and a crawler follows — was honoured by a script rather than by the page. It is now server-rendered: the whole catalogue is in the HTML, and the filters are a small island that shows and hides cards that are already in the document. Four decisions are worth recording. (1) **THE PAGINATION IS A PATH, NOT A QUERY STRING.** PAGES.md asks for "crawlable ?page=n" AND for the page to work with JavaScript off, and on a static site those two pull against each other: nginx serves `dist/` with `try_files $uri $uri/index.html =404`, and a query string is not part of `$uri`, so `/dishes?page=2` and `/dishes` are the SAME BYTES — there is no file for "page 2" and no server-side thing to read the query and choose one. A `?page=n` honoured only by a script is crawlable only for crawlers that run JavaScript, and it shows page one to a reader who does not. So the page's number lives in the PATH: `/dishes/page/2/` is a real file with its own HTML, five files and five different lists, and both halves of the requirement hold at once. The site's own `lib/filterPages.ts` says the same thing about the filtered lists — "A path page carries the filtered list in its HTML, so it works with JavaScript disabled" — and the site's filtered pages are built the same way, with `getStaticPaths`. This step follows the convention rather than inventing one, and the design's `?page=n` is honoured by the API and by the island's URL state. (2) **THE FILTERS ARE AN ISLAND THAT FETCHES NOTHING.** The filter bar is a plain `GET` form, so with JavaScript off it asks the server for the filtered list; the island ADDS behaviour to a form that already works without it, rather than replacing it. It makes no request, so there is no N+1, and every dish is in the markup for a crawler to find. (3) **THE COUNT SAYS WHAT IT COUNTS.** With no filter the count is the catalogue's — "100 dishes". With a filter it is the number on THIS PAGE, and it says so, because the island can only see this page's cards and a bare "1 dish" would be a claim about the catalogue it cannot support: the one bread may be the only bread on this page while more are on page 3. (4) **THE ROW CARDS ARE A CSS DECISION, NOT A BUILD DECISION.** The card is ONE card in the DOM and the width chooses its shape, because the build cannot know the reader's screen: two builds for one URL would mean two documents for one page, and PAGES.md's rule is that the DOM order is the reading order and CSS may change the LAYOUT BY WIDTH but never reorder the DOM. Three smaller things: the `-1px` sr-only label is fixed with `clip-path: inset(50%)` (the old pattern pushes the hidden box a pixel past the content edge in RIGHT-TO-LEFT, so the Arabic page scrolled sideways at 320 px); the touch targets are 44 px, because the page number is the one thing on the page a reader taps most; and the COURSE filter says so when it finds nothing — the site's eleven courses have no published dish, because the course assignments are all on drafts, and a reader who picks a course deserves to be told that this is a gap in the catalogue rather than an answer about food. |
| 2026-12-23 | **The dish page reads as four chapters.** Approved by Alejandro, 2026-12-23. It replaces three earlier decisions, on purpose. (1) "Section names stay the blueprint's" (2026-12-17): the body is now Essence & flavor, Craft & regional variants, Chronicle & standing, At the table & kinship, plus one ledger. (2) "Evidence stays inline (no margin notes)" (2026-12-17): sources are superscripts with margin notes on a wide screen and a drawer on a phone, and only Disputed, Oral tradition and Unverified carry a badge. (3) "Made with: up to 6 chips": now up to 8, by structural role. The reason: 68 of 105 pages repeated a heading, a dated event or an inscription, because each table drew its own section. The tables are unchanged; `lib/editorial/` is the view between them and the page, and `scripts/audit_dish_quality.ts` checks both. |
| 2026-12-24 | **The section is called Routes.** Approved by Alejandro. One name for the menu, the page title and the address: the menu said "Threads", the page said "History & connections" and the address was `/history`. "Route" is the atlas's own word — a dish idea travels along a route between places — and it does not promise a history the evidence cannot always back. `/history/*` and `/lineages/*` 301 straight to `/routes/*` (no chain); the evidence label says "This route."; an a2ui payload that still sends `subject: "thread"` is mapped to "route". File, CSS and API names stay internal and unchanged. |
| 2026-12-30 | **Two kinds of map pin, and every mark stands in its place.** Approved by Alejandro. A solid pin when a source names the town or region, a hollow ring when the sources name only the country. The dish page has no ring: its country is shaded whole, and one line under the map says "Country only". The marks no longer borrow the point of a dish: that had put Spain, Cuba and Venezuela on Lima and the United States on Hong Kong. The dish page's map now draws the places of its own list, not the stored origin country. |
| 2026-12-31 | **The atlas is one map with one instruction.** Approved by Alejandro from a clickable prototype: "yes build this but dont put all countries in one page as a list". It replaces the filter column, the four layer switches, the six-line key, the era buttons, the place card under the map and the list of every place. Choosing a country keeps the reader on the map and opens its dishes beside it, so a separate `/atlas/<country>` page (#715, #716) is not needed; `/places/<slug>` stays the country's own page. The hollow ring for "Country only" (2026-12-30) is not drawn here: the shaded country already says it. The map is an SVG in the HTML, so the page no longer loads MapLibre or map tiles. |
| 2026-12-31 | **The ingredient page is about the ingredient.** Approved by Alejandro from a clickable prototype. "How it travelled" showed the chapters of dishes that use the ingredient, 21 of them for garlic; it is now a map of the ingredient's own journey, from sources about the ingredient. Gone: the families row, "No evidence", the empty plate box, Sabi's opening line. New: a short text, names in their scripts, "In the kitchen", dish photos, the sources, and a drawing for every ingredient. |
