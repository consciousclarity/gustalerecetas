---
name: gustale-design
description: Gustale's approved visual design and page structure. Load before any task that changes how gustale.com looks or is laid out (apps/web styles, layouts, components, a new page or section), and before writing content that must fit a dish-page section (culture items, anatomy parts, venues, chapters, variants), so the content matches the section's shape and limits.
version: 1.0.0
platforms: [linux]
metadata:
  hermes:
    tags: [gustale, design, web, layout]
    category: gustale
---

# Gustale design

The design is fixed and approved (2026-12-17). It lives in the gustale repo, not in this
skill, so there is one copy. In the repo checkout, read:

| What | Path |
|---|---|
| Principles, authority order, lanes, definition of done | `docs/design/DESIGN.md` |
| The dish page, section by section, every empty state | `docs/design/DISH-PAGE.md` |
| Every other page | `docs/design/PAGES.md` |
| Sabi the swallow, the guide | `docs/design/SABI.md` |
| Building blocks | `docs/design/COMPONENTS.md` |
| Colours, fonts, sizes, spaces | `docs/design/tokens.json` |
| Renders of the approved canvas | `docs/design/reference/` |

## Rules for Hermes

1. **You are in the content lane.** Never edit `apps/web/src/styles/`, layout or page
   components, `astro.config`, web dependencies or `docs/design/`. If your content needs a
   design change, write the request in your PR body and tell Alejandro.
2. **Write content to the section's shape** (DISH-PAGE.md §4): culture label ≤ 40 words,
   chapter label ≤ 45 words, chapter title ≤ 8 words, variant "what differs" ≤ 20 words,
   resemblance reason ≤ 20 words, thread explanation ≤ 30 words, place explanation ≤ 25
   words, intro 35–70 words. Anatomy parts only from sourced components; no text or numbers
   in the plate image.
3. **Never pad a section to look full.** Empty sections have designed empty states; a thin
   dish is correct, invented filler is not.
4. **Sabi** speaks only in interface strings, never in content you write. Your records, gap lines and claims stay in
   ATLAS-STYLE's voice (third person, no "I"). When asked to generate Sabi or spot illustrations, use the locked prompt
   in SABI.md §6 and its vision check.
5. A dish never gets its own styling. If a dish "needs" a special layout, that is a design
   proposal for Alejandro, not a change you make.
