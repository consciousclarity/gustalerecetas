# The dish section nav on a phone — screenshots

PR #444. The dish page's sticky section nav ("the rail") at 390 px and
320 px, from the **dev server** against the live API, with the Astro dev
toolbar **removed from the DOM** — not hidden with CSS, which would still
let it cast a shadow into the capture.

Every shot is the rail's own row, cropped at the strip's **clip edge**,
which is 16 px past the nav's own right edge (the strip bleeds by exactly
`--space-4`). The "full" shots are the whole row, for context.

The before/after pair is taken from the **same page and the same server**,
with the only difference being the curtain: the "before" shot has the
curtain's stylesheet removed. So the pair is a real before/after, not two
captures taken under different conditions.

## The defect

At 390 px the reader saw:

```
OVERVIEW | WHERE IT BELONGS | ANATOMY | CULTURE | W
```

— the fifth label, "Where to eat it", reduced to a single capital **W**,
chopped at full opacity against flat paper. At 320 px it was "Culture"
reduced to a single **C**.

A 3x pixel zoom confirmed it: the last glyph sat there at the same colour
as the other labels, with no fade, no gradient, no chevron, no ellipsis and
no scrollbar anywhere near it.

## The fix

A **curtain** over the strip's right edge — 16 px of gradient, then solid
paper — with a terracotta chevron on the solid part. The solid end
**completely covers** the cut label (measured grey ink at the cut: 0), and
the 16 px of fade is exactly the slack between the last complete label and
the cut one, so the fade never touches a complete word.

The curtain hides at the end of the strip, so the last label is never
permanently dimmed.

## `rail-before-390.png` — 390 px, before

"CULTURE" ends complete, and then a lone **W**, chopped at the edge. No
fade, no gradient, no chevron, no scrollbar: the row simply ends in an
abrupt hard clip.

## `rail-after-390.png` — 390 px, after

"CULTURE" is complete and at full contrast, and the terracotta chevron
sits at the edge on the curtain's solid part. The chopped "W" is gone.

## `rail-before-320.png` — 320 px, before

"ANATOMY" ends complete, and then a lone **C**, chopped at the edge. The
underline of the cut label runs straight into the boundary, which shows
the content continues past it — but nothing says so.

## `rail-after-320.png` — 320 px, after

"ANATOMY" is complete and at full contrast, and the chevron is at the edge.

## `rail-end-390.png` and `rail-end-320.png` — the end of the strip

The strip scrolled all the way to the right. The curtain is **gone**, so
the last label, "Sources", is readable in full. A curtain that was always
there would dim the last label forever, at the moment the reader has
scrolled all the way to the end and wants to read it.

## `rail-before-390-full.png` and `rail-after-390-full.png` — the whole row

The full rail row at 390 px, for context.

## What these shots were for

The screenshot script (`apps/web/../scripts/hermes/rail-shots.mjs`) does
not only photograph — it takes the pair from one page, so the two shots
differ by exactly the change under review.

The **gate** (`scripts/hermes/rail-edge-gate.mjs`) does not only
photograph either. It asserts against the **rendered pixels**: the cut
label's ink must be zero, the last complete label's ink must be full, the
chevron must be visible, the cue must vanish at the end of the strip,
every link must be reachable by keyboard, and the document must not scroll
sideways. It fails when it measures nothing, and its regression mode
removes the curtain's stylesheet and requires the gate to fail — which is
how the gate proves it has teeth.
