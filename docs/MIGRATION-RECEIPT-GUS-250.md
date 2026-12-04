# Migration receipt — `gus-250-pho-vietnamese-seeded-journey-beats`

The migration that clears the **three seeded journey beats** on
`pho-vietnamese` and replaces them with the researched bundle's six.

| | |
|---|---|
| **Migration** | `db/migrations/gus-250-pho-vietnamese-seeded-journey-beats.sql` |
| **File SHA-256** | `a66bf7aeae756e6bf5e26bc4335b7a328474830c2cf8cd9d0536f01ea9ca372c` |
| **Bound as** | `a66bf7aeae756e6bf5e26bc4335b7a328474830c2cf8cd9d0536f01ea9ca372c` in `scripts/live-declared-changes.txt` |
| **Declared delta** | `dish_journey_beats -3` |
| **Dish** | `pho-vietnamese` (`ed87c09c-fb03-4c2c-af75-0f3835321923`) |
| **Carried by** | commit `42ce4ae` — *feat(pho): the researched depth bundle for pho-vietnamese, and the migration that clears the seeded beats (#400)* |
| **Approved by** | owner `approved-live` label on PR #400, plus an explicit go for this apply |
| **Where it ran** | the VPS, through `scripts/apply-migration-live.sh` |
| **Result** | `LIVE_MIGRATION_OK=1` |

## The change

**Three rows deleted, nothing else touched.**

The seed gave `pho-vietnamese` three journey beats built from Wikipedia
summaries — *"Phở emerges in the early 20th century around Hanoi"*, *"After
partition, southern phở grows sweeter"*, *"Refugee communities after 1975"*.
They had **no title and no locator**, which is what the migration's delete
predicate keys on:

```sql
WHERE b.title IS NULL AND b.locator IS NULL
```

The predicate is a **property**, not an id list. A seeded beat's id is
random, so an id list would have deleted nothing in CI and something
arbitrary on live.

## The guard refused the first apply — and it was right

The first run of `scripts/apply-migration-live.sh` **refused** the migration.
Live was not touched.

```
NOTICE:  gus-250: cleared 3 seeded journey beat(s) from pho-vietnamese.
NOTICE:  GUS250_PROOFS: 4 passed, 0 failed
ERROR:  the table dish_journey_beats changed count from 62 to 59
        (a delta of -3), and the migration declares no change for it.
```

The migration's body and all four of its proofs **passed on the rehearsal
copy**. The failure was the **binding**: the declaration named a sha256 the
file no longer had.

The migration was hardened *after* its declaration was written — a
`dish_journey_continues` FK guard was added and the skip marker was made
CI-safe — and the declaration's sha was never re-stamped. At `9c59fc8` the
file hashed to `e78c4bfa153fd814…` (what the declaration bound); the later
commit changed it to `a66bf7aeae756e6b…`.

**PR #401** re-stamped the one line. It is a `scripts/live-declared-changes.txt`
change, which is a **gated path**: the gate's own comment says *"Adding a line
to it licenses a change to live that the gate would otherwise refuse, so it is
part of the gate."* It therefore carries its own `approved-live` requirement,
and it was applied through a clean git checkout of that commit — not a
hand-copied file.

## Verified, independently

The migration's own proofs are not verification. Fresh queries, before and
after:

| | before | after |
|---|---|---|
| `pho-vietnamese` journey beats | 3 | **0** |
| seed-shaped (title AND locator NULL) | 3 | **0** |
| `dishes` | 1475 | 1475 |
| `sources` | 1535 | 1535 |
| `dish_culture_items` | 27 | 27 |
| `dish_venues` | 11 | 11 |
| `dish_lineages` | 49 | 49 |
| `dish_ingredients` | 33 | 33 |
| `dish_dish_ingredient_categories` | 25 | 25 |
| `dish_journey_movements` | 5 | 5 |
| `edit_history` | 1741 | 1741 |

The only table that moved is `dish_journey_beats`, by exactly the declared
`-3`. The gate's own diff confirmed it: *"IDENTICAL: every table count except
the declared ones is unchanged"*.

## The rollback point

| | |
|---|---|
| **Offsite backup** | `gustale_backup_20261204T045846Z.dump.gpg`, sha256 `b77bc9bb25bd433705c98aca6bb42a68fce21348958edeeaf3492ac5d3807df6` — uploaded 13:05:45 WITA |
| **Local dump** | `/home/gustale/backups/pre-gus250-pho-20261204T050804Z.dump` — 4,643,588 bytes, 1,839 archive entries, sha256 `2a929b2f79dda19361098f76f835fae2d7a7c5bfd8b044fe36bd9571391c8beb` |
| **Service** | `gustale-backup.service`, `Result=success`, `ExecMainStatus=0` |

The local dump was taken **after** the offsite backup and **before** the
apply, so it is the pre-migration state.

## The next migration must not collide

`gus-250` is now **taken**. PR #398's `gus-250-chongqing-hot-pot-scope-note-reader-text.sql`
collides with it and must be renumbered before it can merge — see PR #402.
