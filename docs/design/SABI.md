# Sabi — Gustale's guide

**Status:** approved by Alejandro, 2026-12-17 (direction 2, "museum with a heart").
**Renders:** `reference/v2-*.jpg`. The current drawing is a stand-in until the AI plates exist.

Sabi is a barn swallow. Swallows migrate and come back, the way dishes travel and stay. Sabi makes the
atlas feel accompanied and human **without touching its credibility**.

## 1. What Sabi may do — only these two jobs

| Job | Where | Example |
|---|---|---|
| **Guide the way** | homepage, section intros, thread pages, search with no results, Add a dish, 404 | "Scroll the thread with me. I'll stop wherever a source does." |
| **Admit what's unknown** | empty sections, gap lines, missing journeys, unverified places, uncooked recipes | "I haven't found a source for how eggplant travelled yet." |

## 2. What Sabi never does

- Never states a fact: no date, place, origin, ingredient, number or ranking. Facts live in the record, with labels.
- Never speaks inside a claim block, an evidence label, a source, a fact row or a caption.
- Never jokes about a culture, compares cuisines, or flatters the reader.
- Never more than one Sabi on a screen; never animated in a loop; never over a claim.

This is the **only** exception to ATLAS-STYLE's "no I/we" rule (see `docs/ATLAS-STYLE.md`).

## 3. Voice

- First person, warm and plain. One or two sentences, **≤ 25 words**.
- No exclamation marks; ATLAS-STYLE banned words still apply.
- Every Sabi line is an **interface string** in `lib/dishStrings.ts` (or the page's strings file), translated with the
  page. Sabi lines are never stored as dish content.
- **Gap lines:** the gap text stays in the record voice, written by the content lane. The interface frames it with a
  fixed Sabi line ("Not found yet:" style) and shows Sabi beside it. A per-gap Sabi phrasing would need a new field:
  propose it, don't migrate it.

Good: "No stories recorded yet. If you've heard one, I'd love to know where it was written down."
Good: "Most of these are still Unverified. No source is attached yet, so I can't call it a finding."
**Never:** "Nasi goreng was invented in Java in the 1800s!" (a fact, an origin claim, an exclamation mark)

## 4. How Sabi looks on the page (`SabiNote`, see COMPONENTS.md)

- Text: the handwritten face **Kalam** (`--font-hand`), colour `--sabi` (#2f4858, 8.5:1 on `--bg`), 18–21 px.
- The drawing sits beside the line: 34–44 px next to a short line, 52–58 px in a note, up to 240 px in a hero or 404.
- On the ink band (dark ground) the text uses `--sabi-on-ink` (#e7dcc6).
- The logo carries a small Sabi mark (36 px desktop, 30 px phone) beside the wordmark.
- Alt text: "Sabi the swallow", or empty when decorative (the logo mark, a repeated note).

## 5. Poses (one plate each)

1. In flight — the default mark and most notes
2. Perched on a bowl's rim — About, heroes
3. Looking at a folded map — empty states
4. Carrying a thread in its beak — thread pages
5. Resting, head tucked — 404 and long waits

## 6. How the drawings are made (AI, locked style)

Same house style as the anatomy plates (archival monograph, #463). Generated through the existing Phase C
illustration pipeline, with this locked prompt (484 characters, under MiniMax's 1,500 limit):

> A barn swallow (Hirundo rustica) drawn as an archival culinary monograph plate: fine charcoal-ink editorial
> linework, restrained true-to-life natural-pigment washes (deep blue-black back, rust throat, cream belly), a plain
> matte warm-parchment ground (#f6f1e7) with a generous quiet margin. Single isolated subject, three-quarter view.
> Pose: ‹pose›. No border, banner, seal or lettering; no other animals, no people, no food unless the pose names it.
> No text of any kind in the image.

**Vision check** by an agent that didn't write the brief: rejects text, extra animals, people, wrong colours, or a
style that doesn't match the anatomy plates. Up to 3 regenerations, then review by Alejandro. Each approved pose is
exported as WebP (and a transparent PNG for the small marks), named `sabi-<pose>`.

**Spot illustrations** (a kenduri table, a pot of rice, an etched globe…) follow the same prompt pattern and checks.
They are decoration, credited "Illustration", and never evidence.
