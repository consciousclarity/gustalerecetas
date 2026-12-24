# Migration receipt — gus-260, falafel and shakshuka places

**Applied:** 2026-12-24 · **By:** Hermes (VPS lane) · **PR:** #603, merged with `approved-live`
**File:** `db/migrations/gus-260-falafel-shakshuka-places.sql`
**sha256 as applied:** `ca5aabbf901a66bcd9100c41c36ca166d9166b507fba1e08eb007b1fed24717a`

## What it does

Withdraws four unsourced Israel associations for falafel and shakshuka, adds six
sourced associations with one citation each and three sources, removes falafel's
"Israeli cuisine" category link, moves the origin pins, and marks the
self-citing "Field Guide reference pack" source S7.

## The procedure

| Step | Result |
|---|---|
| 1. Backup | The automated backup service reported `Result=success`, `ExecMainStatus=0`, last run 2026-12-24 09:12. An independent `pg_dump -Fc` rollback dump was taken: **5,004,236 bytes**, sha256 `b899fe025f994870a1c7fe70b9f3cf3c876cf010d3172626084d2d045b92daec`. |
| 2. Dry run | Run against live inside a transaction that rolled back, because the gate's copy database could not be created: the dedicated test Postgres' only superuser is not reachable from this account, and the local Postgres has no PostGIS, so a restored copy cannot be built. The migration's own proofs passed and the gate's count check passed on live's real shape. |
| 2b. Second run | The body was applied twice inside one rolled-back transaction. Run 1 measured `association_sources +6, dish_categories -1, dish_place_associations +6, sources +3`; **run 2 measured no change at all**, and the proofs passed again. |
| 3. Apply | Transactional, `ON_ERROR_STOP=1`, over the loopback psql path (the docker gate is unavailable to this account). `GUS260_FALAFEL_SHAKSHUKA_PLACES_PROOFS: 4 passed, 0 failed`, and `the count check passed: 117 table(s) checked, 7 declared change(s) verified`. Committed. |
| 4. Independent counts | Read back on a separate connection. 117 tables before and after. |
| 5. Ledger row | Written by the procedure, not by the migration (Rule 1a). |
| 6. Receipt | This file. |
| 7. Production check | The content version moved with the apply; the rebuild timer rebuilds the site on its next tick. |

## The independent counts

| Table | Before | After | Declared |
|---|---|---|---|
| `dish_place_associations` | 2700 | 2706 | +6 |
| `association_sources` | 12 | 18 | +6 |
| `sources` | 1729 | 1732 | +3 |
| `dish_categories` | 339 | 338 | −1 |
| `dishes` | 1479 | 1479 | +0 |
| `dish_dish_cuisines` | 1460 | 1460 | +0 |
| `description_sentences` | 339 | 339 | +0 |

Every other table is unchanged except two that move on their own: `rate_limit`
(a live counter) and `gus_migrations_applied` (+1, the ledger row this procedure
wrote). No fixture row exists before or after (`0`).

## The ledger

```sql
INSERT INTO public.gus_migrations_applied (name, applied_at, applied_by, sha256, note)
VALUES ('gus-260-falafel-shakshuka-places', now(), 'Hermes',
        'ca5aabbf901a66bcd9100c41c36ca166d9166b507fba1e08eb007b1fed24717a', '…');
```

`scripts/check-live-ledger.py` reports **one finding, and it is not about this
migration**: `0080_editorial_scope_and_locale.sql` is merged and has no ledger row,
because it has not been applied. See the note below.

## Not applied: 0080

`db/migrations/0080_editorial_scope_and_locale.sql` was rehearsed the same way and
**the gate refuses it**: it changes four table counts and declares none.

| Table | Before | After | Declared |
|---|---|---|---|
| `gus_0080_changes` | 0 | 59 | — |
| `dish_dish_techniques` | 179 | 185 | — |
| `dish_venue_translations` | 4 | 9 | — |
| `dish_culture_item_translations` | 7 | 17 | — |

Its own proofs pass (`EDITORIAL_SCOPE_0080_PROOFS: 4 passed, 0 failed`), and its
"techniques retired" list is, for **published** dishes, exactly the seven expected:
`tom-yum`, `soto-ayam`, `rawon` (braising, stewing), `congee` (steaming),
`banh-mi` (baking, kneading), `masala-dosa` and `halo-halo` (baking). The list also
carries four **draft** dishes — `borscht`, `choripan`, `japchae` and `sinigang` —
which are not published and therefore not in the owner's stop condition.

To apply it, `scripts/live-declared-changes.txt` needs a block bound to its sha256
`7d7ce127f9246f76b9b92518510ce7c5fb11ed71e6c2a8eeb838b553fb4b2199` carrying the
four deltas above. That file is a gated path, so the declaration needs its own
pull request and the owner's `approved-live` label.
