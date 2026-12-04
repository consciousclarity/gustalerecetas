# Bundle receipt — `pho-vietnamese`

Ledger row **#3** in `public.gus_bundles_applied`.

| | |
|---|---|
| **Dish** | `pho-vietnamese` (`ed87c09c-fb03-4c2c-af75-0f3835321923`) |
| **Bundle** | `docs/bundles/pho-vietnamese.depth.yaml` |
| **Bundle key** | `pho-vietnamese.depth` |
| **Bundle SHA-256** | `3b90f80153006deab8b72f411af9f7df2335855834bd1f2eb0f83ca1416f0e89` |
| **Importer** | `gustale-import/1` |
| **Applied at** | `2026-12-04 05:24:03.016915+00` |
| **Applied by** | `gustale-import` |
| **Carried by** | commit `42ce4ae` — *feat(pho): the researched depth bundle for pho-vietnamese, and the migration that clears the seeded beats (#400)* |
| **Approved by** | owner `approved-live` label on PR #400, plus an explicit go for this apply |
| **Where it ran** | the VPS, through the guard's three signals |

## The change

**60 inserts, 1 update, 0 deletes**, in **one transaction**.

| table | insert | update | delete |
|---|---|---|---|
| `dish_dish_ingredient_categories` | 16 | 0 | 0 |
| `sources` | 13 | 0 | 0 |
| `dish_culture_items` | 10 | 0 | 0 |
| `dish_venues` | 6 | 0 | 0 |
| `dish_ingredients` | 6 | 0 | 0 |
| `dish_journey_beats` | 6 | 0 | 0 |
| `dish_journey_movements` | 2 | 0 | 0 |
| `dish_lineages` | 0 | **1** | 0 |

The one update is the `noodle-soup` lineage. The live row already carried a
lineage whose explanation asserted the **Chinese-noodle origin as
`documented`**; the bundle replaces that explanation with one that names the
four rival accounts and picks none of them, and drops the confidence to
`uncertain` / `possible`. The lineage is an UPDATE, not an insert, so the
live row's identity is preserved.

**Nothing was deleted.** The importer refuses a bundle that deletes a row,
and this one does not.

## The lineage, as it now reads

> The origin of the name phở is contested, as is the dish's early lineage.
> One account links the name to Cantonese **ngưu nhục phấn**, a
> beef-and-rice-noodle soup. Another hears the French *feu*, meaning fire, in
> **pot-au-feu**, a beef stew. A Vietnamese folk account traces the dish to
> **xáo trâu**, a water-buffalo stew. A fourth account places its beginnings
> among **Hà Nội street vendors** and links the name to their calls. Early
> twentieth-century street trade is attested, and **all four origin accounts
> remain open**.

Confidence `uncertain`, role `possible`, changed element `ingredient`. No
unproven winner is picked.

## Why ten culture items

The ceiling is ten and the bundle shipped exactly ten. The research pool was
curated down from 21 sources; the bundle declares **13 sources**, and every
one is cited by a row that ships — an uncited declared source would become a
live row no page references.

**The north/south geography.** The brief asked for both the northern
(*phở Bắc*) and southern (*phở Nam*) geography, and the first version of
the bundle answered only half of it: the south appeared as migration, and
the bundle never said what phở Nam *is*. Two sources now carry it:

- `s09-tuoitre-michelin-pho-bac-pho-nam` — the Michelin Guide's account, via
  Tuổi Trẻ: a Hà Nội bowl is bánh phở dẹt, a clear broth, and either
  chicken or thinly sliced beef, never both; in Sài Gòn the same dish
  carries beef balls and herbs, and the broth is thicker and sweeter.
- `s10-tphcm-chinhphu-pho-sai-gon-truong-phai-vi-bac-nam-hoa` — the
  Government Newspaper's account: the southern condiment set, the finer
  denser southern noodle, and the evidence that the line is **permeable**.

So the page says what the evidence supports: **phở Nam is not a separate
dish with a separate origin — it is northern phở with a southern palate
applied to it.**

The ten-item ceiling was held by **replacing** one item, not by exceeding it:
`pho-vietnamese-slicing-to-order` (the *tay dao*, or knife hand) folded into
the scope note of `pho-vietnamese-clear-broth`, next to the simmer it belongs
to. Phở Cụ Chiêu is also a venue in this bundle, so the shop is still fully
represented.

## What the research does not support, and the bundle does not claim

- **Not UNESCO-inscribed.** Phở was recognised as **national** intangible
  cultural heritage in 2024 (Decision 2328/QĐ-BVHTTDL, 09/08/2024). A
  UNESCO dossier is in *preparation*. The last journey beat says exactly
  that.
- **Not a nineteenth-century dish.** One official source asserts phở
  appeared "đầu thế kỷ XIX"; the documentary evidence dates it 1907–1915. The
  bundle follows the evidence.
- **No `phở nắm` and no `bánh trôi`** — no source was found for either.
- **No lemongrass in the northern bowl** — *sả* is attested in the southern
  set only.

## The guards

1. **The bundle binding** — `scripts/live-declared-changes.txt` records this
   digest and these exact per-table deltas. The importer refuses any other
   delta.
2. **The live-approval gate** — the owner's `approved-live` label on PR #400.
3. **The guard's three signals** — `scripts/gustale-import` is on the
   allowlist (read from the call stack), `GUSTALE_LIVE_DB_ALLOW=1` was set,
   and `GUSTALE_LIVE_PURPOSE` named this exact script.

Plus the two runtime prerequisites: `GUSTALE_PG_CONTAINER=shared-postgres`
(the live container) and `GUSTALE_SAMENESS_CATALOGUE=/home/gustale/gustale-catalogue.jsonl`
— **1,438 pages**, the whole published corpus, which is the count that proves
the catalogue is not a partial scrape.

## The dry run, then the apply

The dry run wrote nothing and printed the full diff. The apply then wrote
**60 changes in one transaction** and the ledger row.

**The second apply was a true zero-delta no-op:**

```
diff:     no changes  (0 change(s))
NO-OP: the database already holds this bundle's state, so nothing was written
        -- no rows, no edit_history row and no ledger row.
```

## Verified afterwards

| | value |
|---|---|
| `gus_bundles_applied` rows | **3** (laksa, tom-yum, pho-vietnamese) |
| `pho-vietnamese` ledger row | `bundle_key=pho-vietnamese.depth`, sha `3b90f8015300…` |
| `pho-vietnamese` journey beats | 6 |
| `pho-vietnamese` culture items | 10 |
| `pho-vietnamese` venues | 6 |
| `pho-vietnamese` lineages | 1 |
| `pho-vietnamese` ingredients | 6 |
| `pho-vietnamese` ingredient categories | 16 |
| `pho-vietnamese` journey movements | 2 |

Totals moved by exactly the delta: `sources` 1535 → 1548, `dish_culture_items`
27 → 37, `dish_venues` 11 → 17, `dish_ingredients` 33 → 39,
`dish_dish_ingredient_categories` 25 → 41, `dish_journey_movements` 5 → 7,
`dish_lineages` 49 → 49 (the update), `edit_history` 1741 → 1742.

## The live site

```
GET /api/dishes/pho-vietnamese/depth        HTTP 200 | 11,463 bytes
GET /api/dishes/pho-vietnamese/journey      HTTP 200 | 10,810 bytes | 6 beats, 2 movements
GET /api/compare?a=pho-vietnamese&b=laksa    HTTP 200 | 37,974 bytes
```

**Zero research-key leaks** in any of them. All ten culture items and all six
venues carry a citation with a real href.

`https://gustale.com/dishes/pho-vietnamese` renders the History section with
all six beats, the Culture section with all ten cards, "Where to eat it" with
all six venues, and a "Key ingredients" section. The compare page shows the
**Parallel evolution** verdict with owner-labelled **ONLY IN PHỞ / SHARED /
ONLY IN LAKSA** buckets. Zero broken images, zero external images.

### The snapshot cache and the second rebuild

The **first** web rebuild served the **old** seeded beats, and the History
section rendered its empty state. The cause was the snapshot's persistent
cache: it is stamped with the dish row's `updatedAt`, and a bundle apply
changes the *beats* without touching the dish row — so the cache could not
see the change. The fetcher has a documented `--no-cache` switch for exactly
this case (*"the API's response VALUES change in a way the cache's stamp
cannot see"*), and the rebuild was re-run with
`GUSTALE_SNAPSHOT_NO_CACHE=1`.

The second rebuild's snapshot grew from 10,447,721 to 10,500,275 bytes, the
sitemap grew from 1,760 to **1,764 URLs**, and the page grew from 77,314 to
89,085 bytes with the History section populated.

**A bundle apply on the VPS should be followed by a rebuild with
`GUSTALE_SNAPSHOT_NO_CACHE=1`.** The default rebuild will silently keep the
stale values.
