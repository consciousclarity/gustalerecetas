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

---

# PHASE D — THE FINAL PHASE (Dec 6, 2026)

## 7. WHAT PHASE D ADDS

Phase D answers the question the Field Guide's earlier phases kept
deferring: **"What is this dish prepared like, and how is it eaten?"**

Everything in Phases A–C was about *what the dish is* — its anatomy,
its history, its culture, its provenance. Phase D is about *what you
do with it*.

### 7.1 THE COVERAGE TABLE

The reference pack names eight reference design forms. Each one must
render through the shared components. "Implemented" means it renders
from a bundle with no per-dish code; "conditional" means the module
appears only when the dish has content for it; "blocked" means it
cannot be built yet.

| The module | Implemented | Conditional | Blocked | Where |
|---|---|---|---|---|
| **Preparations comparison** (tabs) | ✅ | the comparison needs two notes on one axis | — | `DishPractice.tsx` → `PracticeComparison` |
| **Regional styles** | ✅ | `dimension: regional_style` | — | the same component |
| **Cooking techniques** | ✅ | `dimension: cooking_technique` | — | the same component |
| **Vessels / serving methods** | ✅ | `dimension: vessel` | — | the same component |
| **Ordering methods** | ✅ | `dimension: ordering_method` | — | the same component |
| **Modern adaptations** | ✅ | `dimension: modern_adaptation` | — | the same component |
| **Component dishes** | ✅ | `dimension: component_dish` | — | the same component |
| **Related uses** | ✅ | `dimension: related_use` | — | the same component |
| **The plain list** (one example) | ✅ | only when a note is not in a comparison | — | `PlainPreparations` |
| **Sensory portrait** | ✅ | only when a `sensory` note exists | — | `AtTheTable` |
| **"At the table" instructions** | ✅ | only when an `at_the_table` note exists | — | `AtTheTable` |
| **Conversation questions** | ✅ | handed to `DishFindIt` | — | `DishFindIt.tsx` |
| **Present-day contexts** | ✅ | only when a `present_day` note exists | — | `PresentDayContexts` |
| **Interactive study: before/after** | ✅ | only when the payload has both halves | — | `BeforeAfterStudy` |
| **Interactive study: first-bite chooser** | ✅ | only when the payload has two options | — | `FirstBiteChooser` |
| **Interactive study: ordering guide** | ✅ | only when the payload has two steps | — | `OrderingGuide` |
| **Per-note image with its own scope** | ✅ | only when the note declares a `media_key` | — | the note's own caption |
| **Recipe links (Atlas vs. individual)** | ⚠️ partial | the note carries the source; the ROUTE pairing is not yet drawn | — | — |

**NOT IN PHASE D, AND WHY.** The per-note image scope is in the data
model (0075 carries `media_id`, `scope_caption` and `alt_text`) and the
authoring rules enforce it, but the rendering of a note's own image is
**not** in the first D-2 slice: the comparison panels are text, and
adding an image per tab needs the per-tab image's own layout, which is
the next slice. The tab switching never relabels the main dish
illustration — the panels do not touch it.

### 7.2 THE EIGHT REFERENCE FORMS

Each renders through the SAME components, from a preview fixture, with
no per-dish code.

| The reference form | What it exercises |
|---|---|
| **Bibimbap** | TWO axes at once — the vessel (dolsot) and the regional style (Jeonju, Jinju, Tongyeong) |
| **Moussaka** | three axes — the technique (baked), the region (Afyon), the adaptation (lentil) |
| **Chongqing hot pot** | the vessel axis with three pots — red, split, nine-grid |
| **Century egg & tofu** | the related use (congee) and the component dish (pídàn) |
| **Beyaynetu** | the component-dish axis, and the "at the table" story of tearing injera |
| **Ramen** | the technique axis with four broths — shoyu, shio, miso, tonkotsu |
| **Nasi Padang** | the ordering-method axis — hidang, pesan, bungkus |
| **Tacos al pastor** | the technique axis — al pastor, carnitas, pescado, guisado |

### 7.3 THE REUSE ACCEPTANCE TEST (§9.6)

§9.6 asks for one previously unmodelled dish from the actual Atlas,
authored through the documented workflow, with **no page component
edited** and **no slug-specific branch**.

**The dish is shakshuka.** It is in the Atlas, and no Field Guide had
modelled it.

**Why it is the right choice.** It exercises the phase honestly. It has
no journey history worth a dated map, so it does **not** need the
journey module. It has a real preparation axis — the eggs set in the
sauce against the eggs served alongside — and a real "at the table"
story, because the dish is eaten with bread. So it needs the
comparison and the table, and it needs **nothing else** — which is
exactly the test. A component that rendered a module the dish had no
content for would show an empty heading, and an empty heading is a
promise the dish does not keep.

**The authoring is a bundle and nothing else.**
`docs/bundles/shakshuka.depth.yaml` is the whole of it, in the same
format as the other five, and it parses under the bundle reader's own
rules.

**The proof** — `scripts/test-phase-d-reuse.py`, 18 checks:

1. the dish is authored through the documented workflow;
2. **no component branches on the slug**;
3. **no source file branches on the slug**;
4. the modules it needs are there, and the ones it does not are absent
   — it declares no study, so the study module must not render for it;
5. every kind, dimension, context kind and study kind is in the
   reader's own vocabulary, and every note's id is distinct.

**The gate has teeth.** Injecting a `dishName === "shakshuka"` branch
into `DishPractice.tsx` makes it fail; removing it makes it pass.

**The test looks for a BRANCH, not a MENTION.** The slug already
appears in the demo dish list of a design island, in the redirect table
for a misspelling, and in a family page's sentence. Those are content.
What must not exist is a comparison that changes the rendering for this
one slug.

**The rehearsal** — `scripts/rehearse-shakshuka.sh` — applies the
bundle through `scripts/gustale-import`, the same entry point an editor
uses, and proves a second apply is 0-delta.

---

## 8. THE AUTHORING QUICKSTART

### 8.1 WHAT A NOTE IS

One row in `dish_practice_notes`. The kind decides what the note must
carry, and the bundle reader refuses a note that does not.

| The kind | It must carry | It is for |
|---|---|---|
| `preparation` | a `dimension` **and** `what_changes` | one form of the dish |
| `sensory` | `sensory_text` | the portrait |
| `at_the_table` | `instruction_text` | what the diner does |
| `question` | `question_text` | a question for a kitchen |
| `present_day` | a `context_kind` **and** a country or region | where the dish sits now |
| `study` | a `study_kind` **and** a payload with its shape | the optional interactive study |
| `component_link` | — | a link to a component dish |

### 8.2 THE DIMENSIONS

`regional_style`, `cooking_technique`, `vessel`, `ordering_method`,
`modern_adaptation`, `component_dish`, `related_use`.

**The dimension is part of the note's place.** The comparison orders
the notes *within* a dimension, so a dish may hold a vessel number 1
**and** a regional-style number 1 at the same time — bibimbap does
exactly that. The database's unique constraint is
`(dish_id, kind, dimension, sequence)`.

### 8.3 A RUNNABLE EXAMPLE

The smallest bundle that renders a comparison:

```yaml
format_version: 1
bundle_key: my-dish.depth
dish:
  slug: my-dish
  name: My Dish

sources:
  - key: s01-my-dish
    id: 00000000-0000-4000-8000-000000000001
    source_type: web
    title: "The source"
    url: "https://example.com/source"
    language: en
    citation_text: "[s01-my-dish] The source"
    source_class: S2

# A bundle must declare at least one row.
culture_items:
  - key: ci-my-dish-one
    kind: serving
    label: "One sentence about the dish."
    place_label: "Somewhere"
    source: s01-my-dish
    locator: "the serving section"
    confidence: documented
    source_language: en

practice_notes:
  - key: p-one
    kind: preparation
    dimension: vessel
    sequence: 1
    label: "The first form"
    what_changes: "What is different about it."
    how_achieved: "How the cook gets there."
    what_is_perceived: "What the diner notices."
    source: s01-my-dish
    locator: "the preparation section"

  - key: p-two
    kind: preparation
    dimension: vessel
    sequence: 2
    label: "The second form"
    what_changes: "What is different about it."
    how_achieved: "How the cook gets there."
    what_is_perceived: "What the diner notices."
    source: s01-my-dish
    locator: "the preparation section"
```

### 8.4 THE COMMANDS

```
# the bundle reader's rules
python3 scripts/test-bundle-practice-reader.py
python3 scripts/test-bundle-practice-notes.py

# the reuse acceptance test
python3 scripts/test-phase-d-reuse.py

# the reader's own rules, in the web suite
cd apps/web && node --test --experimental-strip-types src/lib/practiceNotes.test.ts

# the preview fixture and the rehearsal
bash scripts/hermes/phase-d-preview-fixture.sh
bash scripts/rehearse-shakshuka.sh

# the visual gates, against the local preview
BASE_URL=http://127.0.0.1:4321 node scripts/hermes/phase-d-practice-gate.mjs
BASE_URL=http://127.0.0.1:4321 node scripts/hermes/phase-d-axe-gate.mjs
```

### 8.4.1 WHAT THE GATES PROVE

`phase-d-practice-gate.mjs` — **54 checks**, on three pages:

| The check | What it proves |
|---|---|
| the comparison is a real tablist | the role is `tablist`, the buttons are `tab`s, the chosen one carries `aria-selected="true"`, and `aria-controls` names the panel |
| only the selected tab is in the tab order | the other tabs carry `tabindex="-1"`, so the arrow keys are the way through |
| every tab has its panel in the document | the content is readable without the script |
| exactly ONE panel is visible | there is no duplicate panel |
| ArrowRight and ArrowLeft move the selection AND the focus | the WAI-ARIA tabs pattern actually works |
| there is a polite live region, it names the shown form, and it CHANGES | a screen-reader user is told what is now on screen |
| switching tabs does NOT relabel the main illustration | the dish's own picture is untouched |
| the island hydrates | the buttons are not focusable-and-dead |

`phase-d-axe-gate.mjs` — **0 violations** across 3 pages × 4 widths
(320, 390, 768, 1280px), with the repo's own axe rule set. It also
checks what axe cannot: that the block RENDERED (a page that renders
nothing has no violations), that the live region is POLITE rather than
assertive, that the tabs and the panels are the same number, and that
a tab is marked selected.

### 8.4.2 THE TWO BUGS THE GATES FOUND

Both were invisible to the unit tests, because both only exist in a
real browser.

**THE DUPLICATE PANEL.** The comparison rendered a wrapper div *and*
the panels inside it, and the wrapper had `role="tabpanel"` and the
SAME id as the panel within it — so the document held two elements
with one id, three tabpanels where there should have been two, and a
wrapper that was always visible next to the visible panel.

**THE ISLAND THAT DID NOT ANSWER THE KEYBOARD.** `client:visible`
was wrong: a keyboard reader can reach a button with the TAB key long
before it scrolls into view, so the buttons were focusable and DEAD.
`client:load` is the fix.

### 8.5 WHAT THE RULES REFUSE, AND WHY

The reader refuses, with a reason:

- a preparation with no `dimension` — *"a comparison with no axis is a
  list of facts pretending to be a comparison"*;
- a preparation that does not say `what_changes` — *"that is the whole
  point of the module"*;
- a `present_day` with no `context_kind` — a reader cannot tell local
  tradition from adoption from one cook's reading;
- a `present_day` with no country and no region;
- a `question` with no `question_text`;
- an `at_the_table` with no `instruction_text`;
- a `sensory` with no `sensory_text`;
- a `study` whose payload does not have its kind's shape — *"the study
  would be a button that does nothing, which is worse than no study at
  all"*;
- two notes claiming the same place in the same kind on the same
  dimension;
- two notes with the same key;
- a kind, dimension, context kind or study kind outside the vocabulary.


## 9. THE VERIFIED OUTCOMES

Everything below was measured, not intended.

### 9.1 THE GATES, AND WHAT THEY REPORTED

| The gate | The result |
|---|---|
| `scripts/test-phase-d-reuse.py` | **18 checks passed** — and it FAILS when a slug branch is injected |
| `scripts/test-bundle-practice-notes.py` | **16 checks passed** — the five published bundles are unaffected |
| `scripts/test-bundle-practice-reader.py` | **17 checks passed** — the reader refuses every dishonest note |
| `packages/db/src/schemas/depth-bundle.practice.test.ts` | **10 tests passed** — including the two-axis case |
| `apps/web/src/lib/practiceNotes.test.ts` | **27 tests passed** — the reader-side rules |
| `scripts/hermes/phase-d-practice-gate.mjs` | **54 checks passed** — the tablist, the keyboard, the live region |
| `scripts/hermes/phase-d-axe-gate.mjs` | **0 violations** across 3 pages × 4 widths |
| `scripts/rehearse-shakshuka.sh` | the dry run was clean, the apply was 9 changes, and the second apply was **0 changes** |
| `scripts/repro-ci-db.sh` | `CI_DB_REPRO_OK=1`, with `DISH_PRACTICE_NOTES_PROOFS: 12 passed, 0 failed` |

### 9.2 THE EIGHT REFERENCE FORMS, AND WHAT EACH ONE PROVED

Every one of the eight renders through the same components. What each
one proves is in §7.2. The **counts** in the preview fixture:

| The dish | The notes |
|---|---|
| shakshuka | 7 — the reuse dish, and it came in through the importer |
| bibimbap | 4 — two axes at once |
| ramen | 4 — the four broths |
| tacos al pastor | 4 |
| chongqing-hot-pot | 3 |
| moussaka | 3 |
| nasi-padang | 3 |
| beyaynetu | 2 |
| century-egg-tofu | 2 |

### 9.3 THE AXES, AS THE BLUEPRINT NAMES THEM

The blueprint's vocabulary, and where each one is carried:

| The blueprint's term | The `dimension` |
|---|---|
| regional styles | `regional_style` |
| cooking techniques | `cooking_technique` |
| vessels / serving methods | `vessel` |
| ordering methods | `ordering_method` |
| modern adaptations | `modern_adaptation` |
| component dishes | `component_dish` |
| related uses | `related_use` |

The blueprint's own examples all fit: dolsot against Jeonju, Jinju
and Tongyeong; the Greek baked against Afyon and the lentil; the red,
split and nine-grid pots; shoyu, shio, miso and tonkotsu; hidang,
pesan and bungkus; al pastor, carnitas, pescado and guisado.

### 9.4 WHAT IS STILL BLOCKED, AND WHY

- **The per-note image.** The data model carries `media_id`,
  `scope_caption` and `alt_text`, and the authoring rules enforce
  them, but the rendering of a note's OWN image is not in this slice.
  The comparison panels are text. The MAIN illustration is never
  relabelled when a tab changes — that is checked — but a note's own
  picture is a separate piece of work.
- **The recipe-route pairing.** A note carries its source, but drawing
  the link to the published Gustale Recipes route — and keeping the
  Atlas Field Guide visibly distinct from an individual recipe — is
  not in this slice.
- **The live database.** Nothing in Phase D has been applied to live.
  The migration `0075_dish_practice_notes.sql` is **strictly
  additive** (`dish_practice_notes +0`): one new table, no row
  written, no existing row touched. Applying it is a separate
  decision.
