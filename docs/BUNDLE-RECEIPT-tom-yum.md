# Bundle receipt — `tom-yum.depth`

The receipt for the live apply of the Tom Yum depth bundle, applied to
production on 2026-12-03 under the owner's explicit go.

## What was applied

| field | value |
|---|---|
| bundle | `docs/bundles/tom-yum.depth.yaml` |
| sha256 | `d5a9873c12d75513e8ff533a6a074c54f5a647fc470d52c3c44f5f88508f5cd3` |
| bundle key | `tom-yum.depth` |
| dish | `tom-yum` (`38faac1f-67f5-43c1-a2cb-77d702cb8068`) |
| importer | `gustale-import/1` |
| applied by | `gustale-import` |
| applied at | `2026-12-03 10:33:30.623088+00` |
| changes | **51 inserts, 0 updates, 0 deletes** |
| PR | #394 (merged `c95ca625528258a81465dd0ee1149e543d0a530d`, labelled `approved-live`) |

The bundle's sha256 was verified on the VPS checkout **after** the timer
delivered main, and it is byte-identical to the merged file in the
repository. The apply ran from `/home/gustale/gustale-rebuild-checkout`
at `c95ca625` — the checkout the `gustale-rebuild-web.timer` maintains —
so the code that applied the bundle is the code that was reviewed and
merged.

## The per-table deltas

| table | insert | update | delete |
|---|---|---|---|
| `dish_culture_items` | 10 | 0 | 0 |
| `dish_venues` | 5 | 0 | 0 |
| `dish_lineages` | 1 | 0 | 0 |
| `dish_ingredients` | 6 | 0 | 0 |
| `dish_dish_ingredient_categories` | 12 | 0 | 0 |
| `dish_journey_beats` | 4 | 0 | 0 |
| `dish_journey_movements` | 2 | 0 | 0 |
| `sources` | 11 | 0 | 0 |
| **total** | **51** | **0** | **0** |

These are the deltas the importer MEASURED against live, and they are
the same numbers the checked-in `scripts/live-declared-changes.txt`
binds to the sha256 above. The importer refuses a bundle whose
measured delta differs from the declared one, so the declaration was
the limit on what this apply could write.

**`dish_lineages` is +1, not +2, and the reason matters.** The bundle
carries TWO lineage rows. Live already held Tom Yum → `noodle-soup`
(`cousin` / `possible`), so the bundle carries that row verbatim and
it applies as a no-op; only `curry-spiced-stew` (`cousin` /
`parallel`) is an insert. A dish-scoped bundle that OMITS a row live
already holds is read by the importer as a DELETE, and it refuses. The
remedy was to carry the live row, not to delete it and not to bypass
the guard.

## The ledger row

`public.gus_bundles_applied` — row #2:

```
id                | 1ad10bca-30e5-4159-9422-462348f3d65e
bundle_sha256     | d5a9873c12d75513e8ff533a6a074c54f5a647fc470d52c3c44f5f88508f5cd3
bundle_key        | tom-yum.depth
dish_slug         | tom-yum
dish_id           | 38faac1f-67f5-43c1-a2cb-77d702cb8068
bundle_path       | docs/bundles/tom-yum.depth.yaml
importer_version  | gustale-import/1
applied_at        | 2026-12-03 10:33:30.623088+00
applied_by        | gustale-import
row_deltas        | {"sources": {"delete": 0, "insert": 11, "update": 0}, ... }
superseded_by     | (null)
```

The row's `row_deltas` are the importer's own record of what it wrote,
and they match the table above exactly. Row #1 is `laksa.depth`
(applied `2026-12-03 04:43:55 UTC`).

## The audit row

`public.edit_history` — one row, `action = bundle_apply`:

```
id          | cfcba194-8d56-4acb-9266-dae64074df63
target_type | dish
target_id   | 38faac1f-67f5-43c1-a2cb-77d702cb8068
action      | bundle_apply
comment     | bundle tom-yum.depth sha256 d5a9873c12d75513e8ff533a6a074c54f5a647fc470d52c3c44f5f88508f5cd3
created_at  | 2026-12-03 10:33:30.623088+00
```

Its `diff` carries every one of the 51 changes with the table, the
action and the natural key of each row.

## The independent read-back

Fresh `SELECT`s against production after the apply, with the agent's own
predicates — not the importer's own proofs:

| table | rows for `tom-yum` |
|---|---|
| `dish_culture_items` | 10 |
| `dish_venues` | 5 |
| `dish_lineages` | **2** (`noodle-soup` `cousin`/`possible`, `curry-spiced-stew` `cousin`/`parallel`) |
| `dish_ingredients` | 6 |
| `dish_dish_ingredient_categories` | 12 |
| `dish_journey_beats` | 4 |
| `dish_journey_movements` | 2 |
| distinct `sources` cited by those rows | 11 |

## The dry run, and the sameness gate

The dry run ran first and wrote nothing:

```
bundle:   tom-yum.depth
sha256:   d5a9873c12d75513e8ff533a6a074c54f5a647fc470d52c3c44f5f88508f5cd3
database: gustale
diff:     dish_culture_items +10 ~0 -0, ... sources +11 ~0 -0  (51 change(s))
DRY RUN: nothing was written. Re-run with --apply to write it.
```

The editorial-sameness check ran against the live corpus:

```
DUPLICATION CHECK: 25 claim(s) against 1438 published intros; body prose not checked.
```

The catalogue is not in the repository, so it was built on the VPS host
from the live public site with `scripts/build-sameness-catalogue.py`,
from the 1438 published slugs taken from the database. It produced
**1438 pages, 0 skipped** — the whole corpus. A partial catalogue would
make every sameness check pass vacuously, so the count is the evidence
that it is not partial. (The first build aborted at 852 pages on a
transient HTTP 503 and was re-run with a retry wrapper; a short
catalogue is a silent false pass, and it is worth the loop.)

## The idempotence proof

A second `--apply` of the same bytes:

```
diff:     no changes  (0 change(s))
NO-OP: the database already holds this bundle's state, so nothing was written
        -- no rows, no edit_history row and no ledger row.
```

`public.gus_bundles_applied` still holds exactly 2 rows, and
`edit_history` still holds exactly 1 `bundle_apply` row for this dish.
A zero-delta apply writes nothing — that is the pass condition, not a
failure to record itself.

## The production check

```
GET https://api.gustale.com/api/dishes/tom-yum/depth  ->  200
```

Sections returned: `dish`, `culture` (10), `venues` (`today` 0,
`history` 5), `nameTrail` (0), `stories` (0), `anatomy` (media null,
parts 0).

Two of those are empty and that is correct, not missing:

- `venues.today` is empty because the bundle's venues carry the roles
  `long_standing` and `early_recorded`, which the route puts in
  `history`. Nothing in the bundle claims a venue is currently
  operating, so nothing belongs in `today`.
- `anatomy.parts` is empty because Tom Yum has no anatomy rows. The
  graph data the bundle carries is ingredients, ingredient categories,
  lineages, journey beats and journey movements — not anatomy parts.

Every culture item carries its `citation` and `evidence` tier.

## The rollback

This apply is **additive**: 51 inserts, 0 updates, 0 deletes. No row
that existed before the apply was changed, so the rollback is the
inverse DELETE of the 51 rows the ledger names, and the `edit_history`
row carries the natural key of every one of them. Nothing was
overwritten, so there is no lost content to restore.

The pre-apply state is also reconstructible without the ledger: every
row's natural key is in the bundle, so re-running the importer against
a restored copy of the database reproduces the pre-apply state exactly.

## How this apply was authorised

- PR #394 carried the `approved-live` label and was merged to `main`
  by the owner (`c95ca625`, merged `2026-12-03T10:04:33Z`).
- The bundle's binding — `bundle:d5a9873c…` plus the eight per-table
  deltas — lives in the merged `scripts/live-declared-changes.txt`, and
  the importer consumed it: the measured delta had to equal the
  declared one, or the apply refused.
- The owner's explicit go for THIS apply was given at the console, on
  the strength of the measured 51-insert plan.
