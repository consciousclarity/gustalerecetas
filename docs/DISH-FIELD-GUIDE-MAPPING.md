# THE GUSTALE DISH FIELD GUIDE — DEC 4, 2026

## Phase A: what the blueprint asked for, and what `main` already has

This is the mapping the blueprint asks for in its first section, written
against `main` on **Dec 4, 2026** — not against the reference pack's
Nov 12 audit, which predates the depth-bundle work, the anatomy
shippings, and the single-domain consolidation.

The short version: **the Field Guide is not a new stack.** Every table
the blueprint names already exists, every API it calls already exists,
and two of its four headline features (the anatomy and the culture
prose) are already live on five dishes. Phase A is the shell that
makes them legible, plus the two pieces that genuinely do not exist
yet: the interactive numbered photo and the "find the dish" block.

---

## 1. THE BLUEPRINT'S CONTRACT, AGAINST `main`

### 1.1 The data the blueprint names

| The blueprint's table | On `main` today | Where |
|---|---|---|
| `dish_anatomy_parts` | **EXISTS** — `number`, `label`, `label_zh`, `what_it_does`, `x_pct`, `y_pct`, plus citation and evidence columns | `packages/db/src/schemas/` |
| `media` | **EXISTS** — the drawing is a media row; the anatomy points at one | `media` table, `dish_anatomy_parts.media_id` |
| `dish_journey_beats` | **EXISTS** — the dated history, with movements | `dish_journey_beats`, `dish_journey_movements` |
| `dish_culture_items` | **EXISTS** — the culture prose, with kind and source | `dish_culture_items` |
| `dish_venues` | **EXISTS** — the verified venues, today and historical | `dish_venues` |
| `dish_lineages` | **EXISTS** — the lineage graph | `dish_lineages` |
| `dish_ingredients` | **EXISTS** — with the category links | `dish_ingredients`, `dish_dish_ingredient_categories` |
| `sources` | **EXISTS** — the bibliography | `sources` |

**Nothing in the blueprint's data model is missing.** That is the
single most important finding of the mapping, and it is why the plan
is an extension rather than a rebuild.

### 1.2 The APIs the blueprint calls

| The blueprint's call | On `main` today | Note |
|---|---|---|
| `/api/dishes/:slug` | **EXISTS** | the dish record, names, description |
| `/api/dishes/:slug/depth` | **EXISTS** | returns anatomy (media + parts with `xPct`/`yPct`), culture, venues, name trail, stories |
| `/api/dishes/:slug/journey` | **EXISTS** | the dated beats and movements |
| `/api/dishes/:slug/atlas` | **EXISTS** | the atlas projection |
| `/api/compare` | **EXISTS** | — |

**The blueprint's "interactive numbered photo" needs NO new endpoint.**
The depth response already carries the anatomy media and its parts with
percentage positions. The reference pack's `dish.schema.json` proposes
an `anatomy` object that `main` already delivers, under a different
name, in a different envelope.

### 1.3 The components the blueprint names

| The blueprint's component | On `main` today | Phase A's decision |
|---|---|---|
| Field Guide Hero | `DishDetail.tsx` (the hero block), `DishFieldGuideActions.tsx` | **EXTEND** — the hero stays; the Save/Share controls are added |
| Interactive Numbered Photo | `DishDepthReader.tsx` renders the anatomy statically | **NEW island** — `DishAnatomyExplorer.tsx` |
| Sticky Section Nav | `dishSections.ts` + the nav already in the page | **EXTEND** — anchors only for populated sections |
| "Find the dish" | — | **NEW** — `DishFindIt.tsx` |
| Journey map | `DishJourney.tsx` | **UNCHANGED in Phase A** — Phase B |
| Bibliography / Evidence & limits | the depth reader's citations | **UNCHANGED in Phase A** — Phase B |
| Server-side illustration | — | **Phase C** — probe only in Phase A |

### 1.4 The publishing workflow

The blueprint assumes content comes from JSON files. On `main` it does
not: content comes from **depth bundles** — `docs/bundles/*.depth.yaml`,
validated by `packages/db/src/schemas/depth-bundle.ts` and applied by
`scripts/gustale-import`, which writes to `public.gus_bundles_applied`.

**This is the mapping's most consequential finding.** A JSON-driven
Field Guide would fork the publishing workflow that already exists,
works, and is audited (`scripts/check-bundle-locators.py`,
`scripts/check-reader-text-leaks.py`, the two-rehearsal rule, the
declaration file `scripts/live-declared-changes.txt`). The Field Guide
therefore **reads the bundle's output** and never the bundle's input.

---

## 2. WHAT ALREADY EXISTS vs. WHAT IS NEW

### 2.1 Already on `main` — Phase A only makes it visible

- The anatomy parts, with their positions, on five live dishes.
- The culture prose, the venues, the name trail, the stories — on the
  same five dishes, and only those five.
- The dated journey, with movements.
- The bibliography and the per-claim citations.
- The section nav and the depth reader's five sections.
- The design tokens: warm paper, dark ink, terracotta, olive, Instrument
  Serif, Work Sans. **The blueprint's palette is the site's palette.**
  Phase A introduces no new colour and no new typeface.

### 2.2 The genuinely new work

| # | The piece | Why it is new | Phase |
|---|---|---|---|
| 1 | The interactive numbered photo | The anatomy parts exist; nothing lets a reader *choose* one | **A** |
| 2 | The "find the dish" block | Nothing maps a dish name to a place | **A** |
| 3 | The hero's Save / Share | The hero exists; persistence and a canonical share link do not | **A** |
| 4 | The sticky nav's active state | The nav exists and jumps; it does not track the scroll | **A** |
| 5 | The dated journey map cards | The journey data exists; the map does not | **B** |
| 6 | The grouped bibliography, "Evidence & limits" | The citations exist; the grouping does not | **B** |
| 7 | The server-side illustration job | — | **C** — the probe says the credential works (see 5) |
| 8 | The click-to-annotate coordinate editor | — | **C** |
| 9 | Preparations/variations comparison tabs | The variants exist; the tabs do not | **D** |

---

## 3. THE COVERAGE TABLE

Every reference form in the pack, against what Phase A can actually
render.

| The reference form | Its anatomy? | Its data on `main`? | Phase A renders | Phase |
|---|---|---|---|---|
| Bibimbap | yes (the pack's own SVG) | **NO** — not a dish here | as a **preview fixture** only | A |
| Chongqing hot pot | yes | **YES** — live, 8 parts, 1600×1000 | the real thing | A |
| Moussaka | yes | no | the baseline (no anatomy) | A |
| Century egg & tofu | yes | no | the baseline | A |
| Beyaynetu | yes | no | the baseline | A |
| Ramen | yes | no (the canonical is `ramen`, but it has no anatomy) | the baseline | A |
| Nasi Padang | yes | no | the baseline | A |
| Tacos al pastor | yes | no | the baseline | A |
| — | — | laksa, tom-yum, phở, bouillabaisse (depth, no anatomy) | the baseline | A |
| — | — | the other ~1,430 dishes | the baseline | A |

**The Bibimbap fixture is a fixture, not a dish.** The blueprint asks for
a labeled Bibimbap preview, and the pack supplies the drawing. But
Bibimbap is not a dish in this encyclopedia, and Phase A does not
invent one. The fixture exists to prove the explorer works on a
drawing whose geometry differs from Chongqing's — a different aspect
ratio, so the letterbox arithmetic is actually exercised. It is not
published, and no claim from it reaches a reader.

---

## 4. THE DESIGN DECISIONS THAT ARE NOT OBVIOUS

### 4.1 The markers are percentages of the DRAWING, not of the element

A drawing placed in a container is letterboxed: the container's shape
and the image's shape differ, and the image sits inside it. A marker at
"35% across" therefore has to mean 35% of the **image**, not 35% of
the container. Get it wrong and the markers are correct at exactly one
window size and drift everywhere else.

So the explorer measures the image's own content box at runtime and
folds the marker position into it. The arithmetic lives in
`apps/web/src/lib/fieldGuide.ts` and is tested there — this is the one
piece of the explorer that can be wrong without anybody noticing by
eye, so it is the one piece with tests.

**The markers are DOM elements over the drawing, never burned into the
pixels.** A burned-in marker cannot be selected, cannot be read by a
screen reader, and cannot be restyled.

### 4.1b THE DRAWING'S OWN MARKERS WIN OVER THE STORED ONES

**THE DEFECT.** The Chongqing anatomy showed the number **3 twice**: once on
the drawing, and once on a marker 70 pixels above it. It looked like a
rendering bug and it was not. It was two sources of truth about the same
thing, disagreeing.

Seven of the anatomy's eight markers sit on the drawing's own numbered dots
**to the pixel**. The eighth does not:

| The part | The drawing's dot | The stored `yPct` | The drift |
|---|---|---|---|
| 1 The pot | 317, 410 | 19.81%, 41.0% | 0px |
| 2 Grid walls | 468, 330 | 29.25%, 33.0% | 0px |
| **3 The cells** | **560, 440** | **35%, 51.0%** | **70px** |
| 4 Holes and one broth | 652, 576 | 40.75%, 57.6% | 0px |
| 5 Stove below the pot | 331.2, 651.6 | 20.7%, 65.16% | 0px |
| 6 Table opening | 771.2, 720 | 48.2%, 72.0% | 0px |
| 7 Oil dish | 1300, 156 | 81.25%, 15.6% | 1px |
| 8 Plates of raw slices | 1374, 658 | 85.88%, 65.8% | 1px |

The stored value was right about the **feature** -- "the cells" really is the
3x3 grid in the middle of the pot -- but it pointed at the middle of the
grid rather than at the dot the drawing has always printed there.

**WHY THE DRAWING WINS.** The drawing is what the reader is looking AT. A
marker that points at the wrong feature is not a stale coordinate; it is a
wrong answer to the reader's question.

And the drawing is not opaque. This one **publishes its own markers**, in
machine-readable attributes on each marker group:

```html
<g class="marker" data-number="3" data-x="560" data-y="440">
```

It was authored to be read by a program. So when a drawing publishes its
markers, those are the authoritative list; the stored percentages are the
fallback for the drawings that publish nothing. A photograph, or an SVG
without markers, behaves exactly as before.

**WHAT IT DOES NOT DO.** It changes no stored data and rewrites no drawing.
It reads the drawing the browser has already loaded and prefers the
drawing's own numbers.

**WHY IT IS READ AT RUNTIME.** The drawing is served from the object store
and can be replaced without a deploy. A baked position would need the page
rebuilt and redeployed for every redraw, and the page and the drawing could
then disagree for longer than one page load.

**THE MEASUREMENT.** All eight markers now land on the drawing's own dots,
with a drift of 0 to 1 pixels. Before, part 3 was 70 pixels out. The
duplicate number is gone, and every marker sits on the feature it names.

**THE FOLLOW-UP.** The stored `y_pct` for part 3 is still 51% in the
database. The page no longer uses it, but the data should still be
corrected -- a fix to `dish_anatomy_parts` for `chongqing-hot-pot`, part 3,
`y_pct` 51 -> 44. It is a live write and Phase A does not make one, so it is
queued.

### 4.2 The anatomy explorer is a React island; the page is not

The dish page is an Astro page. The explorer is stateful — a
selection, a dialog, a live region — so it is a React island. It
hydrates on the client. **The no-JS path still renders the whole
anatomy**: the parts are in the legend, the legend is a list of the
numbered parts, and the detail panel renders the first part's text in
the HTML. JavaScript makes it interactive; it is not what makes it
readable.

### 4.3 The scope dialog is a `<dialog>`, not a div with a role

`showModal()` gives focus trapping, Escape, and the backdrop for free,
and it is a real element for a screen reader. The explorer's "Image &
scope" button opens it, and focus returns to the button on close.

### 4.4 "Find the dish" never asks for a location

The blueprint's flow allows a geolocation prompt. Phase A does not use
one, deliberately:

- a location prompt is a permission dialog for something the reader
  already knows — they are looking for a dish in a city they are in;
- a denied permission must not break the block, so the city field has
  to work by hand anyway;
- so the prompt would add a permission the block does not need and a
  failure mode it must handle regardless.

The city field is always manual, always works, and the search is
`URLSearchParams`-built so that `Café de Hội` and `Cafe & Co` survive
intact. The block states **what will be searched and where it will
open** before the reader presses the button, and it shows a link
fallback if the new tab is blocked. **It never invents a restaurant, a
coordinate, or a review.**

### 4.5 The Field Guide does not replace the journey map or the venues

The blueprint's "Find the dish" is a *present-tense* act: find this
dish where I am, now. The journey map is *past-tense*: how it got here.
The venues are *verified places that cook it*. These are different
claims and they are kept visually and verbally apart. A venue row is
evidence-backed and can be cited; a search result is not, and is never
presented as one.

### 4.6 The baseline is a sentence, not an empty frame

For the ~1,430 dishes with no anatomy, the block renders the dish's
own description and its ingredient list. Not a broken frame, not a
"coming soon" placeholder: the reader gets the dish's description and
the ingredients, which is the same information the depth section
would have carried.

**The signal for "has anatomy" is a drawing with parts, not an anatomy
object.** The depth API answers `/api/dishes/:slug/depth` with an
`anatomy` object for *every* dish — `{ media: null, parts: [] }` for
the ones that have none. So the object existing is not the signal. A
drawing with parts on it is:

```ts
const depthAnatomy =
  (depth?.anatomy.parts.length ?? 0) > 0 && depth?.anatomy.media != null;
```

Both halves are needed. A drawing with no parts has nothing to mark,
and parts with no drawing have nothing to mark them on.

**The baseline tells the two cases apart, honestly, with no
slug-specific branch.** A dish with a depth bundle has history,
culture and sources, so the note says so and points at them. A dish
with no depth bundle at all has only its ingredients, so the note says
that is where it starts. The SAME element serves all of them, so
laksa, tom-yum, phở, bouillabaisse, moussaka and the other ~1,430
dishes are treated identically.

### 4.7 The markers are buttons only where they can be compliant

This is the part of Phase A that took the most care, and the finding
is worth writing down because it is arithmetic, not a style choice.

**WCAG 2.2 SC 2.5.8 (Target Size, Minimum)** passes a target if it is
24x24, *or* if it has 24px of clear space around it. A target that
**overlaps** another target does not have 24px of clear space, so it
has to be 24x24 itself — and if two of them overlap, neither is.

So a pair of interactive markers needs their centres at least
**the target's own size + 24px** apart. A pair of 24px targets 24px
apart have their centres 24px apart and the clear space between them
is zero: they touch.

Now the drawing. The Chongqing anatomy is 1600x1000 — **not square** —
and on a 320px screen it renders 280x176. Eight markers in that space
cannot each have 24px of clear space. The tightest cluster (parts 3
and 4) needs 48px between centres and the drawing offers 47.5px even
after every marker has been pushed as far as the allowance allows.
**That is arithmetic, and no amount of pushing fixes it.**

So the plan has three answers, and it picks between them by asking the
geometry rather than by guessing at a width:

| The geometry allows | What the markers are | The target |
|---|---|---|
| 44px targets, separated | buttons | 44px |
| only the 24px minimum, separated | buttons | 24px |
| neither | **indicators** — not buttons | n/a |

On a phone the third case applies, and the markers are drawn as plain
indicators with `pointer-events: none` and no tab stop, while **the
legend beside the drawing carries the interaction**. A 20px dot that
looks like a button but is not one is worse than no dot at all. The
reader still gets every part, named and numbered, in the legend — and
the drawing gets to be a drawing.

The separation itself is a relaxation, not a single greedy pass:
pushing one pair apart can push a marker into another pair, so it keeps
going over the pairs and only pushes the ones still too close, by the
amount they still need, minus what those two markers have already
been pushed. The allowance is checked against the **total** movement
of each marker, not per pass. That is the difference between a marker
that is nudged and a marker that is flung.

**And the drawing has to be wide enough for the answer to be the good
one.** With a 1.15fr/1fr split the drawing got 620px of the content
column at 1280px — not enough for 44px targets — so the markers fell
back to the 24px minimum on a screen that had room for more. The split
is now 1.8fr/1fr above 900px, which gives the drawing about 760px.

### 4.8 THE VARIANT TRAP — `PUBLIC_DOMAIN=geo` IS REQUIRED

The site is ONE site with two **variants**, selected by `PUBLIC_DOMAIN`:
`geo` and `recipes`. `resolveGustaleDomain()` returns `"recipes"` for
anything it does not recognise, **including an unset variable**.

And the Field Guide lives in the geo variant: the anatomy explorer is
mounted inside the `isGeo` branch of `/dishes/[slug].astro`. So a
preview started without `PUBLIC_DOMAIN=geo` serves the recipes
variant, where the dish page has no anatomy, no depth reader and no
baseline.

**This failure is silent.** HTTP 200. No console errors. Every check
passes — by rendering nothing at all. The page title even says
`Laksa — recipes — Gustale` instead of `Laksa — Gustale`, which is
the only visible tell.

Two things now prevent it:

1. The preview script sets `PUBLIC_DOMAIN=geo` explicitly, and says
   why in a comment.
2. **The axe gate refuses to pass by rendering nothing.** It asserts
   that the markers actually rendered for an anatomy dish, and that
   the baseline actually rendered for a non-anatomy dish, and it says
   what to check if they did not.

This is the same shape as the site's own `static-build-baked-wrong-page`
and `static-build-admin-auth-trap` lessons: a check that passes
because the thing it checks is absent is worse than no check.

---

## 5. WHAT IS DELIBERATELY NOT IN PHASE A

- **No new table, no new API route, no new column.** The anatomy's
  `x_pct`/`y_pct` already carry the positions.
- **No new design token.** The palette is the site's.
- **No publishing-workflow change.** The bundles are the source; the
  Field Guide reads their output.
- **No live write, no merge, no deploy.** Phase A is a feature branch
  and a draft PR.
- **No claim from the reference pack.** Every word in the blueprint's
  prototype copy is treated as a design reference. Nothing from it is
  published.

---

## 5. THE MINIMAX IMAGE PROBE — WHAT PHASE C NEEDS

The brief asks Phase A to find out whether the MiniMax account we
already have supports server-side image generation, so that Phase C is
not planned against a guess. **Read-only: one minimal request per
model name, nothing stored, no production asset generated.**

**The answer: it works, with the credential we already have.**

| The question | The answer |
|---|---|
| Does the account support server-side image generation? | **Yes** |
| Which endpoint? | `POST https://api.minimax.io/v1/image_generation` |
| Which model? | `image-01` |
| Which credential? | **`MINIMAX_API_KEY`, which is already set.** The OAuth token works on the same endpoint. No new credential, no new plan, no upgrade. |
| Which aspect ratios? | `1:1`, `4:3`, `3:4`, `16:9`, `9:16`, `3:2`, `2:3`, `21:9` — **all eight tested and accepted** |
| Where does the image land? | A signed `hailuo-image-algeng-data-us.oss-us-east-1.aliyuncs.com` URL, with an `Expires` — so Phase C must **fetch it immediately** and store the derivative rather than keeping the URL |

Two things that look like answers and are not:

- **`GET /v1/models` does not list any image model.** The list is the
  text models (`MiniMax-M4`, `MiniMax-M3`, …). The image endpoint has
  its own model registry, so "no image model in the list" is not
  evidence against it. The probe that counts is the request.
- **`MiniMax-H3-Image` and `MiniMax-H3-Image-Highspeed` are rejected
  by this endpoint** ("unsupported model"). They are the names for the
  **OpenAI-shaped** `/v1/images/generations` endpoint — and that
  endpoint does not exist on this account: it answers 400 with
  "unknown model". So the platform endpoint and the `image-01` model
  name are the pairing that works. **Do not use the OpenAI-shaped
  shape in Phase C.**

`prompt_optimizer: false` together with `subject_reference` is
rejected by the endpoint; `aspect_ratio` alone is fine.

**What Phase C still has to decide**, and the probe does not answer
them: the prompt template, the illustration's house style, how the
coordinate editor's clicks map to the image's own box (the same
`xPct`/`yPct` contract the anatomy already uses), the MinIO
versioned derivative naming, and the invalidation on asset
replacement.

---

## 6. THE COMMANDS THAT PROVE IT

```
# the focused suites
cd apps/web && node --test --experimental-strip-types src/lib/fieldGuide.test.ts
cd apps/web && node --test --experimental-strip-types src/lib/markerSeparation.test.ts
cd apps/web && node --test --experimental-strip-types src/lib/anatomyHeading.test.ts

# the whole web suite: 599 tests
cd apps/web && pnpm test

# the type check and the lint
cd apps/web && pnpm exec tsc --noEmit
pnpm lint

# the build
cd apps/web && PUBLIC_API_BASE=https://api.gustale.com PUBLIC_DOMAIN=geo pnpm exec astro build
```

**The axe gate**, against the local preview. It needs
`PUBLIC_DOMAIN=geo` (see 4.8), and it needs the Chromium libraries on
the library path:

```
export LD_LIBRARY_PATH="$HOME/.local/chromium-libs:$LD_LIBRARY_PATH"
cd /home/alex/projects/gustale.com
BASE_URL=http://127.0.0.1:4321 node scripts/hermes/phase-a-axe-gate.mjs
```

It runs axe-core at 320, 390, 768 and 1280px, on an anatomy dish
(`chongqing-hot-pot`) and a non-anatomy live dish (`laksa`), and it
checks four things axe cannot: that the interactive markers are
compliant targets, that the indicators are NOT in the tab order, that
the legend's buttons are focusable and carry `aria-pressed`, and that
the detail panel is a live region.

**The screenshots**:

```
cd /home/alex/projects/gustale.com
node scripts/hermes/phase-a-shots.mjs
```

They scroll to the anatomy (or the baseline) rather than shooting the
top of the page, because the top of the page is the title block and
the thing under review is further down.
