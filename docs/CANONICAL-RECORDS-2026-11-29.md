# Canonical records: `hamburger` and `ramen`

**Status:** a recommendation, awaiting the owner's decision.
**Measured:** 2026-11-29, against the live database (`gustale` on the prod
VPS) and the live pages on `gustale.com`. Every figure below is a
measurement, not an inference.

---

## 1. The finding

**There is no canonical record for either dish.** Five published pages
compete for two dishes, and every one of them declares **itself**
canonical:

| Slug | Live page | Its own `<link rel="canonical">` |
|---|---|---|
| `hamburger` | HTTP 200 | `https://gustale.com/dishes/hamburger` |
| `hamburger-american` | HTTP 200 | `https://gustale.com/dishes/hamburger-american` |
| `ramen` | HTTP 200 | `https://gustale.com/dishes/ramen` |
| `ramen-japanese` | HTTP 200 | `https://gustale.com/dishes/ramen-japanese` |
| `kagoshima-ramen` | HTTP 200 | `https://gustale.com/dishes/kagoshima-ramen` |

A page that self-canonicals is the site's way of saying "this is the one
real page for this dish". Five pages each say that about two dishes, so
the statement is true nowhere. A search engine is being told that
`hamburger` and `hamburger-american` are two different dishes, and both
are right.

## 2. What the records actually hold

```
slug                  status    pool_a_batch  sentence_managed  desc_len  beats
hamburger             published      5             false            417        0
hamburger-american    published      -             true               0        3
ramen                 published     11             false            376        0
ramen-japanese        published      -             true               0        0
kagoshima-ramen       published      6             false              0        0
```

The two lowercase records are the only ones with a `long_description`, and
they are the only two that show the **"About this dish"** section on the
live page. The other three have an empty `long_description` but still
publish an intro, because their intros live in `description_sentences`.

### The relations are the opposite way round

This is the part that changes the recommendation. The records with the
**empty** description are the ones carrying the structured content:

| Attached to | `dish_names` | `dish_categories` | `dish_dish_techniques` | `dish_preparations` | `dish_journey_beats` | `description_sentences` | `dish_lineages` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `hamburger` | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| `hamburger-american` | **16** | **2** | **2** | **1** | **3** | **2** | 0 |
| `ramen` | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| `ramen-japanese` | **21** | **3** | **2** | **1** | 0 | **1** | **1** |
| `kagoshima-ramen` | 1 | 0 | 0 | 0 | 0 | 0 | 0 |

So the record that *reads* as complete (`hamburger`, with its 417-character
description) is nearly bare, and the record that *looks* empty
(`hamburger-american`, `long_description = ''`) holds 16 names, 2
categories, 2 techniques, a preparation, a lineage and the whole history.

### `hamburger-american`'s three history chapters

```
seq  place              year  has source
1    Hamburg            1800  yes
2    United States      1900  yes
3    Global fast food   1955  NO
```

That is real, sourced history: the dish's European origin, its American
form, and its industrialisation. The third chapter has no source and is
**withheld** by the visibility filter in PR #353 — which is why it must be
preserved in the consolidation and not dropped.

## 3. The recommendation

**Canonical: `hamburger` and `ramen`.**

The reasoning is about the *URL*, not about which record holds more data:

1. **The slug a reader would guess.** `gustale.com/dishes/hamburger` and
   `gustale.com/dishes/ramen` are the URLs someone types. `hamburger-american`
   is not a dish a reader would look for — "American hamburger" is a
   *variant* of the hamburger, not a different dish. The same applies to
   `ramen-japanese`: Japanese ramen is *ramen*. This is exactly the rule
   the work order states — **every dish is its own page** — and these
   three extra records break it.

2. **The lowercase pair is the pair the site's own seed data calls
   canonical.** `pool_a_batch` is the schema's own documented marker:

   > The frozen Pool A publication batch this dish belongs to (1-14), or
   > NULL for a dish that is not part of Pool A.
   > — `packages/db/src/schema/index.ts`

   `hamburger` (5), `ramen` (11) and `kagoshima-ramen` (6) are all Pool A
   dishes. **`hamburger-american` and `ramen-japanese` have
   `pool_a_batch = NULL`** — they are not Pool A records at all. They also
   carry `sentence_managed = true`, which the three Pool A records do not:
   they are the machine-generated pool-A output of a sentence pipeline, and
   they were never the hand-curated page.

3. **`kagoshima-ramen` is a regional variant, and it is a genuine dish
   name.** It is not a duplicate of `ramen` in the way `ramen-japanese` is.
   It has its own description (a slightly cloudy tonkotsu broth with
   chicken stock and dried sardine) and its own page. **It should keep
   its own page** — the work order's rule cuts both ways: a real regional
   dish is its own page.

## 4. What the consolidation must move

**Into `hamburger`:** the 16 names, 2 categories, 2 techniques, 1
preparation and the 3 journey beats from `hamburger-american`, plus its 2
description sentences (which are already the *live* intro of the
`hamburger-american` page). The 3rd beat (Global fast food, 1955) stays
in the data and is withheld for want of a source.

**Into `ramen`:** the 21 names, 3 categories, 2 techniques, 1 preparation,
1 lineage and 1 description sentence from `ramen-japanese`.

**`kagoshima-ramen`:** keeps its own page. Its `pool_a_batch = 6` and
`long_description` stay where they are.

**Then** `hamburger-american` and `ramen-japanese` stop publishing and
their URLs redirect to the canonical page.

## 5. The part that does not exist yet

**There is no redirect mechanism in the codebase.** Every dish page
self-canonicals by its own slug:

```
apps/web/src/pages/dishes/[slug].astro
  const alternates = hreflangAlternates(slug as string, SITE_LOCALES, siteOrigin);
```

There is no `dish_redirects` table, no `merged_into` column, and no
redirect route in the API or the web. So consolidation is **two** pieces
of work, not one:

1. **Move the content** — the relations above, from the losing record to
   the canonical one.
2. **Make the old URLs redirect** — and this needs a mechanism that does
   not exist. The simplest honest version is a small table of
   `from_slug → to_slug` plus a 301 in the dish route and in the static
   build.

**If the redirects are not built, consolidation must not happen.** Merging
the records without the redirects would break every inbound link to
`/dishes/hamburger-american` and `/dishes/ramen-japanese` with a 404.
That is worse than the duplicate pages, because a duplicate page is a
ranking problem and a broken URL is a lost reader.

## 6. What is NOT decided here

* **The mechanism** for the redirect: a new table plus a 301, or a static
  redirect map in the build. A design call.
* **The 1955 chapter.** It is unsourced. It can be kept and withheld
  (the status quo under PR #353), or a source can be found for it. That
  is a research task, not a decision.
* **Whether `hamburger-american` should survive as a page.** The
  recommendation is that it should not. If the owner would rather keep it
  — for the "American hamburger" variant, which is a real thing a reader
  might want — then `hamburger` is the canonical record and
  `hamburger-american` becomes a **variant page** with its own canonical
  pointing at `hamburger` and a link from it. That is defensible. It is
  not what the work order's "every dish is its own page" asks for, and it
  is not what is recommended here.

## 7. How this was measured

Read-only queries against the live `gustale` database through the approved
remote mechanism, plus `curl` against the live pages. Nothing was written.
The queries are in `.hermes/` (never committed) and the figures above are
reproducible from them.

The one thing not verified from the database: the exact provenance of the
`hamburger-american` and `ramen-japanese` records — which pipeline
created them, and when. The reading above (they are machine-generated
sentence-pipeline output, not Pool A dishes) is consistent with
`pool_a_batch IS NULL`, `sentence_managed = true` and the absence of a
`long_description`, but the pipeline that created them was not traced.
