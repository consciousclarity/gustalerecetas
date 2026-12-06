# Phase D — the practice modules: the comparison, the table, and the study

**Branch:** `feat/phase-d-practice-notes-d2`
**Base:** `main`
**Status:** for review. Nothing is live. Migration 0075 is NOT applied, and the
shakshuka bundle is bound but NOT published.

These three shots are the evidence for the two things a reviewer cannot read
from the diff: that the COMPARISON reads, and that the optional STUDY renders.

They were taken against the LOCAL preview stack (`astro dev` on
`127.0.0.1:4331`, the API on `127.0.0.1:8746`, the scratch database
`gustale_preview_phased`) — never against the live site.

---

## `shakshuka-practice-1280.png` — the comparison

![The shakshuka comparison](shakshuka-practice-1280.png)

The comparison, on shakshuka's **cooking technique** axis, with two forms:

- **Eggs set in the sauce** (selected)
- **Eggs served alongside**

Each carries what changes, how it is done, and what the diner notices; then
the sensory note, the at-the-table note, and where the dish sits today
(Morocco, Israel).

Note the clearance above the heading: the site's header is `position: sticky`
and 69px tall, so a module scrolled to the very top of the viewport is *under*
the header. The capture script measures the header and adds its height to the
padding, and it FAILS if the module starts under it.

---

## `beyaynetu-study-1280.png` — the interactive study

![The beyaynetu first-bite chooser](beyaynetu-study-1280.png)

The interactive one, and the one that had to be shot: **"Where would you
start?"** — *the injera alone*, *the tibs*, *the vegetables*.

This is the only study shape that RESPONDS, and a screenshot of a static
page cannot show that. So the shot script focuses on the study CARD rather
than on the chooser inside it: the chooser's own prompt sits BELOW the
card's first line, and focusing on the chooser alone scrolls that line up
under the sticky header. The study gate proves the behaviour — 22 checks,
including that clicking an option marks exactly that one, that clicking it
again takes the answer back, and that no answer is shown before the reader
chooses — but the shot has to SHOW the widget, because the widget is the
point.

---

## `century-egg-tofu-study-1280.png` — the study

![The century egg and tofu study](century-egg-tofu-study-1280.png)

The optional study, and it is a study and not a paragraph: *"What preservation
does to an egg"* — a fresh egg and a preserved one, side by side.

A dish MAY have a study. A dish may not. When there is no study, the module is
absent, not empty.

---

## `nasi-padang-study-1280.png` — the study, in another shape

![The nasi padang study](nasi-padang-study-1280.png)

The same module, a different payload: *"How the order works"* — **hidang**
(the display), **pesan** (the ordered plate), and **bungkus** (the takeaway),
which is the ordering-method vocabulary from the blueprint.

The two studies are different shapes on purpose. A study that always renders
the same way is a paragraph with a border.

---

## How the shots are taken

`scripts/hermes/phase-d-shots.mjs`. Three rules, each one learned by getting
it wrong:

1. **The Astro dev toolbar is removed from the DOM.** Not hidden with CSS — it
   is a floating control over the content, and in a review screenshot it reads
   as a piece of the site.

2. **The scroll is taken, the page settles, and the scroll is taken again.**
   The page grows while the islands hydrate, so a scroll taken against the
   pre-hydration height lands in the wrong place.

3. **The shot is CHECKED, not assumed.** The script measures whether the module
   is fully in frame, and FAILS if it is not. A screenshot of the wrong section
   is worse than no screenshot, because it is believed — the first attempt
   scrolled to the study and captured the History section, and nothing about it
   looked broken.

Regenerate them with:

```bash
BASE_URL=http://127.0.0.1:4331 node scripts/hermes/phase-d-shots.mjs
```
