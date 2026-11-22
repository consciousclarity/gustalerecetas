# WP-B1b (data half) — classifying the 849 dishes that have no FORM family

**Status: proposal. Nothing has been written to the live database.**
**Requires: `approved-live` per write, and the owner's decision on the shape below.**

This is the DATA half of WP-B1b. The UI half is separate and ships
without touching the database: it stops the site manufacturing an
"Other" family, stops the dead `/family/other/` link, fixes the dead
`/families/<slug>` links on dish pages, and makes the family count one
number from one query. That half is in `docs/pr-body-wp-b1b-families.md`.

What the UI half CANNOT do is invent a family for a dish that has none.
849 of the 1,474 published dishes have no published FORM family. Until
somebody classifies them, they will read **"Not yet classified"** — which
is honest, and is what D21-6 asks for, but it is not a finished catalogue.

---

## THE RECOMMENDATION

**Publish the families that are already written, and classify the rest
by hand — do not create a second vocabulary to hold the leftovers.**

Concretely, in this order:

1. **Give a description to the real families that lack one, and list
   them.** Of the 40 unpublished rows the 820 dishes carry, **31 are
   genuine shapes with a perfectly good name and no description** —
   "Dessert", "Pastry", "Appetizer", "Snack", "Baked good". They hold
   **320 dishes**. Writing one sentence each and flipping `listed`
   would move 320 dishes out of "Not yet classified" **without
   classifying a single dish by hand.**

2. **Delete or re-file the handful that are genuinely placeholders.**
   `dish`, `food`, `human-food`, `cuisine`, `course`, `brand`,
   `food-brand`, `meal`, `drink` are not families — 9 rows carrying
   **500 dishes** between them. These dishes need a REAL family
   assigned, not a better-named placeholder.

3. **Assign the remainder by hand**, using the established vocabulary.
   After steps 1 and 2 this should be a short list, not a bulk job.

**Why not bulk-assign the placeholder rows to their nearest published
family?** Because that is how "Dish" and "Food" got there in the first
place. A dish assigned the family "Dish" has not been classified; it has
been given a label that says nothing, and 849 dishes carrying such a
label is a vocabulary problem dressed up as data entry. The recipe for
a useful catalogue is a short, honest "not yet classified" list that
somebody works through — not 849 rows that look finished.

---

## THE NUMBERS (live, 2026-11-22)

Measured against the live API, not a copy.

| | count |
|---|---|
| Published dishes | 1,474 |
| **With a published (listed) FORM family** | **625** |
| **Without one** | **849** |
| — of those, carrying only an unpublished family | 820 |
| — of those, carrying no family row at all | 29 |
| Families in the vocabulary | 306 |
| — published (`listed = true`) | 106 |
| — not published | 200 |
| Family rows actually in use on published dishes | 123 |
| — of those, published and reachable | 83 |
| — of those, placeholders or description-less | 40 |

### The 849, split three ways

| group | dishes | what it needs |
|---|---|---|
| Carries a **real but unpublished** family | 320 | one description each — a writing task |
| Carries a **placeholder** family (`dish`, `food`, `human-food`, `cuisine`, `course`, `brand`, `food-brand`, `meal`, `drink`) | 500 | a real family assigned, by hand |
| Carries **no family row at all** | 29 | a real family assigned, by hand |
| **total** | **849** | |

### The 849, grouped by the family they currently carry

820 of them carry exactly one family row, and that row is not published.
The 40 unpublished rows they carry, and how many dishes each holds:

| family | dishes | family | dishes |
|---|---|---|---|
| `dish` | 397 | `jajan-pasar` | 18 |
| `dessert` | 97 | `snack` | 11 |
| `food` | 55 | `kue` | 9 |
| `pastry` | 38 | `sweet-dish` | 9 |
| `confectionery` | 37 | `appetizer` | 7 |
| `human-food` | 28 | `drink` | 7 |
| `baked-good` | 22 | `finger-food` | 7 |
| `doughnut` | 6 | `sweetmeat` | 6 |
| `traditional-food` | 6 | `street-food` | 6 |
| `cuisine` | 5 | `culinary-speciality` | 5 |
| …and 24 more, each 1 to 5 dishes | | | |

The remaining **29** carry no family row at all.

---

## WHY THE COUNTS WILL MOVE ON THEIR OWN

The `listed` flag is not editorial judgement about a dish — it is
whether a family row has a **description**. A family with a description
is a shape a reader can be told about; a family without one is a label.

Migration 0059 added descriptions to 56 families, which is why the
figure moved from 1,105 unclassified to 849. **The cheapest
classification work available is writing descriptions**, and it does not
require touching a single dish.

The proposal is therefore mostly a writing task, not a data task. Step 1
above — describe and publish the ~30 real families — is the bulk of it.

---

## THE COURSE HALF

WP-B1b's scope also names **course**. The live counts show **3 courses in
use** across 1,474 dishes. That is not a course vocabulary; it is three
rows.

A dish's course is where it sits in a meal: starter, main, side,
dessert, snack, drink. It is a **five-dimension vocabulary that was
never populated**. Every dish currently sits in at most one of three
course rows, and the assignment is clearly not editorial — `dessert` is
a family, not a course.

Recommend: course is populated as a separate editorial pass, after the
family question is settled, because course and family are different
questions and the two interfere. A dish's family should not be what
decides its course.

---

## WHAT THIS PROPOSAL DOES NOT COVER

- **The 625 already-classified dishes.** They are not touched.
- **The `dish_categories` legacy table.** It is a flat mixed table
  (47 of its rows are cuisines) and it is the subject of
  `docs/TAXONOMY-CANONICALISATION-PROPOSAL.md`, not this one.
- **Any change to `dish_families.listed` semantics.** The UI half reads
  it; it does not redefine it.

---

## WHAT THE OWNER DECIDES

1. **The order.** The recommendation is descriptions first, then
   placeholders, then the remainder by hand. The alternative is to
   classify all 849 by hand first and publish nothing in between —
   slower, and the site shows "Not yet classified" for longer.

2. **The placeholders.** `dish`, `food`, `human-food` and `cuisine`
   should be **retired** (unlinked and unpublished) rather than
   re-pointed at a real family in bulk. Retiring them leaves the dishes
   correctly showing "Not yet classified" until each is assigned.

3. **Whether course is in scope now.** The recommendation is no — it is
   a separate pass.

4. **Whether the descriptions can be drafted by the agent.** 30 to 40
   one-sentence family descriptions is drafting work, and it could be
   prepared for review rather than written one at a time. It is
   editorial either way, so it would come back for approval.

---

## THE WRITE, WHEN IT IS APPROVED

Every write needs `approved-live`. The shape of the write:

- **Describing a family** — one `UPDATE dish_families SET description =
  …` per family, then `SET listed = true`. The `listed` flag is the
  gate, so the description and the flag go together.
- **Assigning a dish a family** — an `INSERT INTO dish_dish_families
  (dish_id, value_id, status, is_primary)` for the chosen family.
- **Retiring a placeholder** — unlink the rows that point at it and set
  `listed = false`. The row is kept, not deleted, so the history of a
  dish's old label is not lost.

The agent can prepare every one of these as a reviewable script. It
applies none of them without `approved-live`.

---

## THE MEASURED EFFECT, SO THE RESULT CAN BE CHECKED

After the work, the live numbers should read:

| | before | after |
|---|---|---|
| Published dishes | 1,474 | 1,474 |
| With a listed family | 625 | 625 + N |
| "Not yet classified" on a dish page | 849 | 849 − N |
| Families in the vocabulary | 123 | 123 + M |
| Home page family count | 83 | 83 + M |

And the site-wide invariants hold at every point:

- No dish page shows a family that is not listed.
- No dish page shows "Family: Dish", "Family: Food" or "Family: Human
  Food".
- Every `/family/<slug>/` link on a dish page resolves.
- The home page count, the `/families` card count and the search facet
  count are the same number.
