# Bundle receipt — `bouillabaisse.depth`

Marseille's fish pot, the **fifth deep cross-continental dish** on the
Atlas. The bundle carries the whole Horizon 1 graph: culture, venues,
ingredients and their categories, journey beats, journey movements, lineages,
and the bibliography that backs them.

| | |
|---|---|
| **Bundle** | `docs/bundles/bouillabaisse.depth.yaml` |
| **File SHA-256** | `6b163c66c1f749ef238f0576cac215e255db0aa8232e9da974a0264a8e594a7f` |
| **Bound as** | `bundle:6b163c66c1f749ef238f0576cac215e255db0aa8232e9da974a0264a8e594a7f` in `scripts/live-declared-changes.txt` (eight lines, one per table) |
| **Declared deltas** | 70 inserts, 0 updates, 0 deletes, **0 SQL migrations** |
| **Dish** | `bouillabaisse` (`f828cca2-32e7-4165-b946-cf208d470b76`), published |
| **Carried by** | PR #404 → `main` at `dd4eeb7` |
| **Approved by** | owner `approved-live` label on PR #404, plus an explicit go for this apply |
| **Where it ran** | the VPS, through `scripts/gustale-import --db gustale --apply` |
| **Ledger row** | `public.gus_bundles_applied` — `bouillabaisse.depth`, sha `6b163c66…`, `applied_by` `gustale-import` |

## No migration

This bundle is **entirely additive**. It creates no rows in any table the
migrations own, and it requires no schema change — the graph it writes is
the graph the schema already describes. The migration that shipped alongside
it in the same PR is `gus-251`, and that one belongs to `chongqing-hot-pot`,
not to this dish.

## The eight tables, and what each contributed

| Table | Inserts | Updates | Deletes | What it is |
|---|---:|---:|---:|---|
| `dish_culture_items` | 10 | 0 | 0 | the ten reader-grade culture notes |
| `dish_venues` | 6 | 0 | 0 | six Marseille rooms, with addresses |
| `dish_lineages` | 1 | 0 | 0 | the dish's place in the fish-soup family |
| `dish_ingredients` | 10 | 0 | 0 | saffron, olive oil, garlic, onion, tomato, parsley, bay leaf, black pepper, salt, egg |
| `dish_dish_ingredient_categories` | 20 | 0 | 0 | each ingredient, twice — its category and the provenance of that link |
| `dish_journey_beats` | 7 | 0 | 0 | the history, 1785 → 2026 |
| `dish_journey_movements` | 3 | 0 | 0 | what changed between beats, and how |
| `sources` | 13 | 0 | 0 | the bibliography the notes cite |
| **Total** | **70** | **0** | **0** | |

Every one of those figures was read back from live after the apply, not
inferred from the declaration. The ledger row's own `row_deltas` agrees
with the counts exactly.

## Verified, independently

**In the database**, per table, before → after:

| Table | before | after | delta |
|---|---:|---:|---:|
| `dish_culture_items` | 37 | 47 | +10 |
| `dish_venues` | 17 | 23 | +6 |
| `dish_lineages` | 49 | 50 | +1 |
| `dish_ingredients` | 39 | 49 | +10 |
| `dish_dish_ingredient_categories` | 41 | 61 | +20 |
| `dish_journey_beats` | 65 | 72 | +7 |
| `dish_journey_movements` | 7 | 10 | +3 |
| `sources` | 1548 | 1561 | +13 |

And, for the linkage — every row that should carry a source does:

```
the culture items with a source_id: 10   (of 10)
the venues with a source_id:        6   (of 6)
the beats with a source_id:         7   (of 7)
```

**At the API:**

```
GET https://api.gustale.com/api/dishes/bouillabaisse/depth
  -> HTTP 200, 11,871 bytes
  culture: 10 items    venues: {today: 0, history: 6}
  the research keys in the payload: NONE
```

**On the page**, `https://gustale.com/dishes/bouillabaisse` → HTTP 200,
80,779 bytes. The rendered document carries all ten culture notes with their
attributions and links (the 1900 Reboul recipe, the Marseille Tourism
account, the CNRTL etymology, the charter, the Michelin piece), the six
venues with their addresses, and the seven history beats:

| Year | Beat |
|---|---|
| 1785 | Achard's dictionary of Provence gives the name its first printed form |
| 1768 | A recipe of 1768 survives in the printer's archives at Aix |
| 1900 | Reboul's 1900 recipe fixes the ten-minute boil and the oil |
| 1920 | A fishing tavern opens at the last village of fishermen on the calanque road |
| 1967 | A 1967 broadcast takes the bouillabaisse out of the port and into the national imagination |
| 1980 | Seventeen restaurateurs fix the dish in a contract they keep |
| 2026 | The Goudes takes the world championship after the French title of 2025 |

## The second apply wrote nothing

The importer was run a second time, against the same live database:

```
diff:     no changes  (0 change(s))

NO-OP: the database already holds this bundle's state, so nothing was
written -- no rows, no edit_history row and no ledger row.
```

Read back after the second run: `gus_bundles_applied` still 4,
`edit_history` unchanged, `dish_culture_items` still 47, `sources` still
1561.

**Two consecutive runs, the second a zero-delta no-op** — that is the
idempotence proof, and it is the reason the bundle can be re-applied after
any future live change without duplicating rows.

## The two rehearsals that preceded it

The bundle was rehearsed twice on a **copy** of live, never on live itself:
a read-only production dump, copied out of `shared-postgres`, restored into
`gustale-test-postgres`, and the importer run against it.

- **Rehearsal 1** — `APPLIED: 70 change(s) in one transaction, and the ledger
  row was written.`
- **Rehearsal 2** — `diff: no changes (0 change(s))`

The copy matters: against an already-applied database the importer reports
the *delta* (`1 insert, 1 delete` for a bundle whose rows already exist),
not what a fresh apply does. Only a virgin copy of live yields the 70.

## The gates that ran before the apply

| Gate | Result |
|---|---|
| the bundle loader (schema, enums, key shapes) | 12/12 pass |
| the locator gate | 23/23 locators resolve in their own capture |
| the reader-text gate | 0 leaks in any bouillabaisse row |
| the sameness check | 0 errors, 0 warnings against 1,438 published pages |
| determinism | `6b163c66…` identical under `PYTHONHASHSEED` 0, 1, 42 |
| Biome | clean |

**The reader-text gate** runs against the whole database, so it also reports
the pre-existing `chongqing-hot-pot` leak. That leak is what `gus-251`
fixes, and it was fixed in the same round — see
`docs/MIGRATION-RECEIPT-GUS-251.md`.

## The web rebuild, and the cache gap

The rebuild was forced with `GUSTALE_SNAPSHOT_NO_CACHE=1`, through the
deployed script and the same lock the timer takes:

```
--- building ...gustale-web-geo:live-data-dd4eeb7-geo (PUBLIC_DOMAIN=geo, BUILD_DATA_SOURCE=snapshot) ---
=== gustale-rebuild-web OK at dd4eeb7 ===
  image: ghcr.io/consciousclarity/gustale.com/gustale-web-geo:live-data-dd4eeb7-geo
```

The post-deploy sitemap check passed: `gustale.com/sitemap-en.xml: 1772
URLs OK`.

### The gap this exposed — worth fixing, not remembering

The rebuild's content version is **`max(dishes.updatedAt) + category count`**.
A depth bundle changes the depth tables; it does **not** touch
`dishes.updatedAt`. So:

- the content version before the apply was
  `2026-11-27 01:05:12.154563+00|categories=152`
- the content version after the apply was **the same string**
- the state file held **the same string**

The timer would have decided *nothing changed* and skipped the rebuild. The
data was in the database and would never have reached the page.

**Two independent things had to give for the content to reach production:**

1. the **code** changed (`2eb21c7` → `dd4eeb7`), which the wrapper does
   notice;
2. the **snapshot cache** would still have served the old values, because its
   stamp is the dish's `updatedAt` plus the *shape* of the API's response,
   and neither can see a value-level change — hence `--no-cache`.

**The permanent fix is to make the snapshot's stamp see depth-table changes.**
`apps/web/scripts/fetch-live-snapshot.mjs` should stamp on something that
moves when a depth row changes — the depth payload's own content hash, or a
depth-specific version — rather than on `dishes.updatedAt` alone. Until then,
a depth-only change needs a forced rebuild with `GUSTALE_SNAPSHOT_NO_CACHE=1`.
That is a follow-up, not a blocker: it is recorded here rather than left as
tacit knowledge.

## Reproducing this receipt

```
# the ledger row
ssh -i ~/.ssh/gustale-cd/id_ed25519 root@62.72.7.218 \
  "docker exec -u postgres shared-postgres psql -U postgres -d gustale -x -c \
   \"SELECT bundle_key, bundle_sha256, dish_slug, row_deltas \
    FROM public.gus_bundles_applied WHERE bundle_key='bouillabaisse.depth'\""

# the depth API
curl -s https://api.gustale.com/api/dishes/bouillabaisse/depth | head -c 400

# the page
curl -s -o /dev/null -w '%{http_code}\n' https://gustale.com/dishes/bouillabaisse
```

The ledger row must print `6b163c66c1f749ef238f0576cac215e255db0aa8232e9da974a0264a8e594a7f`,
the depth API must return `culture` with 10 items, and the page must return
`200`.
