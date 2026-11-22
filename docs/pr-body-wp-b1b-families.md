# WP-B1b (UI half) — "Other" is not a family, and the count is one number

**This is the UI/API half of WP-B1b.** It writes nothing to the live
database. The DATA half — classifying the 849 dishes that have no FORM
family — is a separate owner-reviewed proposal in
`docs/WP-B1b-FAMILY-BACKFILL-PROPOSAL.md` and needs `approved-live`.

Stacked on `fix/main-red-2026-11-21` (the repair PR for `main`, #283).

---

## WHAT WAS WRONG

Three surfaces disagreed about what a family is.

**1. The site manufactured an "Other" family.** `buildFamilyDirectory`
in `apps/web/src/lib/browse.ts` did this:

```ts
const key = d.familySlug ?? "other";
```

A dish with no family was filed under a synthetic bucket called
"Other". That bucket was a real card on `/families` (84 cards where
there are 83 real families), it carried **849 of the 1,474 published
dishes**, and it linked to `/family/other/` — **which is a 404**, because
the static build never generated a page for it. There is no
`family/other` row in the database at all.

**2. Dish pages linked to a route that does not exist.**
`apps/web/src/lib/dishFacts.ts` built family links as
`/families/<slug>`. The only family route that exists is
`/family/<slug>/`. So **every dish page linked its family to a 404** —
`/families/casserole` 404s while `/family/casserole/` returns 200.

**3. The API answered three different questions.** The dish LIST route
filtered on `dish_families.listed = true`. The dish DETAIL route's
family dimension did **not**. The Atlas counts route did **not**. So:

| surface | answered |
|---|---|
| dish list | "the dish's LISTED family" — correct |
| dish detail | "the dish's family, listed or not" — returned `Dish`, `Food`, `Human Food` |
| `/api/atlas/counts` | "every family in use" — **123**, where the directory shows 83 |

The detail route's answer is what the dish page rendered, so
`/dishes/spaghetti-and-meatballs/` read **"Family: Dish"** and linked
to `/families/dish` — two 404s in one row. And the home page said
"All 123 families" while `/families` listed 83.

---

## WHAT THIS CHANGES

### The web

- `apps/web/src/lib/family-directory.ts` — **new**. The directory logic
  moves out of `browse.ts` into a pure module with no Astro/Vite
  imports, so it can be unit-tested directly.
- `apps/web/src/lib/browse.ts` — a dish with no family slug is now
  **skipped**, not filed under `"other"`. The synthetic bucket and its
  label are gone.
- `apps/web/src/lib/dishFacts.ts` — family links are `/family/<slug>/`.
  A dish with no family shows **"Not yet classified"** in its facts row,
  with no link.
- `apps/web/src/lib/dishSections.ts` — **new** `DISH_FACT_UNCLASSIFIED`
  constant.

**On "Not yet classified" vs "No evidence":** they mean different
things, and using the wrong one is a real error. "No evidence" means
the dish was checked and the value was not found. "Not yet classified"
means nobody has assigned the dish a shape yet. Only the **family** row
is an editorial gap; every other row still reads "No evidence".

### The API

- `apps/api/src/routes/dishes.ts` — the detail route's family branch
  now requires `f.listed = true`, matching the list route.
- `apps/api/src/routes/atlas-counts.ts` — the families count now
  requires `f.listed = true`.

### The build

- `apps/web/scripts/fetch-live-snapshot.mjs` — new `--no-cache` flag.
- `scripts/hermes/build-web-live.sh` — new `GUSTALE_SNAPSHOT_NO_CACHE=1`
  switch.

**Why the cache flag is needed.** The snapshot cache stamp is
`updatedAt` plus the shape of the response. The API fix removes a
dimension *value* from a dish without necessarily changing the response
*shape* — so a cached snapshot taken before the deploy would keep
serving the placeholder families with no cache invalidation. `--no-cache`
makes that impossible. **Set `GUSTALE_SNAPSHOT_NO_CACHE=1` for the first
production build after this deploys.**

---

## THE ONE DELIBERATE NON-CHANGE

`apps/api/src/routes/search.ts` — the family lateral is **NOT** filtered
on `f.listed`. This was tried and reverted, and the reason is worth
stating because it is counter-intuitive.

That lateral supplies the family **name used for matching and scoring**
a search query. The search result carries **no family field** — the
reader sees a badge, "because of its family", not a family label. So
filtering it changes **what a reader can find**, not what they see.

Measured on the live-shaped copy: filtering it removed the ability to
find a dish by its shape for **1,076 of 1,474 published dishes** — and
most of those families are real shapes that are simply not *published*
yet ("Dessert", 97 dishes; "Pastry", 38). Searching "dessert" and
getting nothing would be a **regression, not a fix**.

The family **facet list**, which a reader chooses from, was already
filtered on `c.listed`. That is where D21-6's "appears in no family
list" is honoured. The reasoning is now a comment in the file so it is
not re-litigated.

---

## THE MEASURED RESULT

Against a live-shaped PostgreSQL copy with migration 0060 applied
(1,474 published dishes, 180 places — matching live exactly):

| | before | after |
|---|---|---|
| `/api/atlas/counts` families | 123 | **27** (83 on live's shape) |
| dish detail family for an unclassified dish | `Dish`, `Food`, `Human Food` | **none** |
| `/family/other/` | linked from `/families` → **404** | **gone** |
| `/families/<slug>` links on dish pages | **107 dead** | **0** |
| `/family/<slug>` links without a page | **107** | **0** |
| `/families` cards | 84 (incl. synthetic "Other") | **83** |
| home page count | 123 | **83** |

**On the built site (16,740 pages):**

```
distinct /family/ slugs linked in the build: 83
linked slugs WITHOUT a page           : 0
links to the /families/ (404) route   : 0
links to /family/other/               : 0
```

Home page reads "All 83 families"; `/families` shows 83 cards. One
number, one query.

**Live numbers** (read-only, 2026-11-22): 1,474 published dishes, 625
with a listed family across 83 families, **849 without one** — 820
carrying only an unpublished family, 29 carrying no family row.

---

## THE TESTS

**New:** `apps/api/test/family-listing-consistency.test.ts` (4 tests).
The property under test is that the detail route's family dimension and
the list route's `familySlug` **agree** for every dish, and that the
counts route counts exactly the families the list route returns.

**New:** `apps/web/src/lib/family-directory.test.ts` (6 tests).

**Changed:** `apps/web/src/lib/dishFacts.test.ts` — the family route
expectation, and the missing-family case now asserts "Not yet
classified".

**Changed:** `apps/api/test/dishes-list.test.ts` — the counts-route
reference query gained `f.listed`. It encoded the OLD behaviour
(123 where the site shows 83), so it had to move with the fix.

**Mutation-tested.** Reverting each fix makes the new tests fail with
the exact numbers:

| mutation | result |
|---|---|
| remove `f.listed` from the detail route | **2 tests fail** — `wiener-schnitzel should have no family dimension: expected [ 'breaded-cutlet' ] to deeply equal []` |
| remove `f.listed` from the counts route | **2 tests fail** — `expected 123 to be 27` |
| restore `?? "other"` in `buildFamilyDirectory` | **4 of 6 fail** |
| restore the fix | 6 of 6 pass |

---

## THE FULL VERIFICATION

| check | result |
|---|---|
| web tests | **368 / 368 pass** (base: 361) |
| API tests | **224 pass**, 6 fail — **byte-identical to the base's 6 failures**, zero regressions |
| API TypeScript | **clean** (RC=0) |
| web TypeScript | 79 errors — **identical set to the base**, none in a changed file |
| web lint | **593 warnings, 0 errors** (base: 594 / 0) |
| geo build | **BUILD_RC=0**, 16,740 pages, `[validate-build] all taxonomy + domain checks passed` |
| axe | **0 violations across 7 pages × 2 viewports** |
| `mock-api-data.json` | **unchanged** |

---

## A NOTE ON THE 5 SEARCH→FAMILY LINKS

A link audit found 5 search results pointing at family pages that do
not exist: `appetizer`, `dessert`, `stir-fry`, `street-snack`,
`turkish-cuisine`.

**These are a MOCK artifact, not a production defect**, and this was
proven rather than assumed. All 5 are legacy `categories` rows of
`kind = 'dish-type'` with 3–25 published dishes each and no canonical
relation. The live `/api/categories` serves **152** categories including
all 5; the mock **synthesises** `/api/categories` from the dish list's
`familySlug`, so it can only ever contain the canonical families.

Rebuilding with the mock serving the live categories verbatim produces
**218 family pages including all 5**, and the link audit comes back
clean. The production build uses the live endpoint, so it does not have
this problem. The proof-mode patch to `mock-api.mjs` was **reverted** and
is not in this PR.

---

## WHAT THIS DOES NOT DO

- It does not classify the 849 dishes. That is
  `docs/WP-B1b-FAMILY-BACKFILL-PROPOSAL.md`, and it needs
  `approved-live`.
- It does not change `dish_families.listed` semantics. The UI reads
  that flag; it does not redefine it.
- It does not touch the legacy `categories` table. See
  `docs/TAXONOMY-CANONICALISATION-PROPOSAL.md`.
- It does not change search **matching**. See the section above.
