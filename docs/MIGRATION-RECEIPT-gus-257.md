# MIGRATION RECEIPT — gus-257-vanguard-100-catalogue

**APPLIED TO LIVE AND VERIFIED.** This receipt records the artefact, the
rehearsal, the apply and the read-back verification. The apply was
performed through the same gated path as its predecessors, and every
number below was measured on live afterwards with read-only queries.

## THE ARTEFACT

| | |
|---|---|
| Migration | `db/migrations/gus-257-vanguard-100-catalogue.sql` |
| sha256 | `44f98cad7d0b4d94c7452a04170386525648a23a52dfb3da73ce56ce555a4848` |
| Ledger row | `gus-257-vanguard-100-catalogue` — applied 2026-12-14 13:41:38 UTC |
| Ledger note | `Applied live via apply-migration-live.sh (PR #488)` |
| PR | #488, merged as `ae505e1b` |

The sha256 was verified in three places, and all three agree:

| where | value |
|---|---|
| the file on `main` | `44f98cad7d0b4d94c7452a04170386525648a23a52dfb3da73ce56ce555a4848` |
| the ledger row on live | `44f98cad7d0b4d94c7452a04170386525648a23a52dfb3da73ce56ce555a4848` |
| the declaration binding | `44f98cad7d0b4d94c7452a04170386525648a23a52dfb3da73ce56ce555a4848` |

## WHAT THE CHANGE DID

The published catalogue was narrowed to a curated hundred. Every
published row that is not one of the hundred was demoted from
`published` to `draft`.

**Nothing was deleted.** The migration is one UPDATE, in one
transaction, and it moves exactly two columns on exactly the rows it
names — `status` and `updated_at`. Every other column on every other
row is untouched, and the row counts do not move. The rows are not
smaller after the migration; they are the same rows, published
differently.

`draft` rather than `archived` is deliberate. `archived` is the
duplicate-merge's vocabulary: it means the slug is retired and will
never come back. None of these rows are wrong — they are complete,
good rows that are simply not the hundred — and `draft` keeps them one
edit away from being published again when the editorial set grows.

## THE PRODUCTION CHECK

The checks below were run against the live database with read-only
queries after the apply, and are what this receipt's claim rests on.

### The counts on live

| status | rows |
|---|---|
| `published` | **100** |
| `draft` | **1327** |
| `archived` | **48** |
| **total** | **1475** |

The row count did not move: 1,327 rows changed status and none was
added or removed.

### The hundred, and nothing outside it

The hundred were read from the live table by slug, against the approved
list:

| check | result |
|---|---|
| hundred present on live | **100 of 100** |
| hundred that are `published` | **100** |
| hundred that are **not** `published` | **0** |
| published rows **outside** the hundred | **0** |

So the published catalogue on live is exactly the hundred, and every one
of the hundred is published.

### The archived rows are untouched

48 rows carry `archived`. The migration's predicate requires
`status = 'published'`, so an archived row cannot match it, and the
count of archived rows is the same 48 it was before the apply. Those
rows are the retired duplicates from the earlier merges, and they are
not this migration's business.

### The ledger, verified in both directions

The ledger is keyed by the migration's name rather than by a numeric id,
so "row 76" is established by the ledger's own chronology — the
seventy-sixth row ordered by apply time — and not by an assumption.

| | |
|---|---|
| ledger rows | **76** |
| row 76 | `gus-257-vanguard-100-catalogue` |
| row 75 | `gus-256-dish-duplicate-merges-phase2` |
| row 74 | `gus-255-ai-illustration-flag-backfill` |

* one file → one row: exactly **1** ledger row carries the name
  `gus-257-vanguard-100-catalogue`;
* one row → one file: exactly **1** ledger row anywhere in the ledger
  carries the sha256 `44f98cad…4848`;
* the row's note names the pull request it was applied through, and that
  pull request is merged.

The repository's own ledger checker was run against live — the same
checker the CI runs, over the same wire protocol — and it **PASSED**:
every migration file has exactly one ledger row with the same number
and checksum, and every ledger row has exactly one migration file. Its
report names the pair explicitly:

```
OK    gus-256-dish-duplicate-merges-phase2  e3358811e28f7f4f...
OK    gus-257-vanguard-100-catalogue  44f98cad7d0b4d94...
```

### The public API now serves exactly the hundred

| request | result |
|---|---|
| `GET /api/dishes?status=published` | **200**, total **100** |
| `GET /api/dishes` (no status) | **200**, total **100** |
| `GET /api/dishes?status=draft` | **400** |
| `GET /api/dishes?status=archived` | **400** |

The two 400s are the public list refusing a status filter it does not
serve. The list is anonymous and serves published dishes and nothing
else, so `draft` and `archived` are refused rather than honoured as a
filter — the list cannot be used to enumerate what the catalogue has
withdrawn. Administrators have their own route, which keeps its own
status filter, and it is unaffected.

Spot-checked dish rows. The demoted slugs were read from live's own
`draft` set, so their 404 means **withdrawn**, not **absent**:

| slug | on live | live API |
|---|---|---|
| `10-won-bread` (demoted) | `draft` | **404** |
| `3-in-1-fast-food-dish` (demoted) | `draft` | **404** |
| `zurcher-geschnetzeltes` (demoted) | `draft` | **404** |
| `zuccotto` (demoted) | `draft` | **404** |
| `kofta` (demoted) | `draft` | **404** |
| `adobo-filipino` (one of the hundred) | `published` | **200** |
| `bakso` (one of the hundred) | `published` | **200** |
| `kimchi-jjigae` (one of the hundred) | `published` | **200** |
| `shakshuka` (one of the hundred) | `published` | **200** |
| `xiaolongbao` (one of the hundred) | `published` | **200** |

The demoted slugs are 404 on the API, exactly as a withdrawn row
should be.

### The export is the hundred, and its privacy scan still passes

The Open Data v1 export was re-verified against live with the live
database, using the repository's own verifier and the live connection
string, so the published-set comparison actually ran rather than being
skipped:

```
manifest: 1.0.0, build b4de6dc4e261
fingerprint: b4de6dc4e261ef88ff75ad3c916e00beeaa733105efa76555a373d933d4e2720
verified 45 file checksums
sqlite: 53 tables and views
sqlite: 100 distinct dish slugs
live: 100 published, 1375 not published; exported set matches exactly
sqlite: 3 place associations, all evidenced
sqlite: v_dish_sources has 25 row(s)
sqlite: v_dish_lineage has 41 row(s)
sqlite: v_dish_cuisine has 99 row(s)
sqlite: v_dish_media has 99 row(s)
jsonld: 100 nodes
jsonld: every @id is on https://gustale.com/
jsonld: no forbidden column name is a key
manifest: 0 media credit(s) contain an email address
sqlite: every exported source_id resolves to an exported source

ALL CHECKS PASS
```

The export carries the hundred and nothing else, and its published set
matches live's published set **exactly** — 100 on both sides.

### The host is healthy

The production health check reports **healthy — 0 FAIL, 0 WARN**:

| check | result |
|---|---|
| disk usage | PASS, 41% full |
| deploy drift | PASS, **5 artefacts in sync** |
| the Open Data export timer | PASS, armed, last run exited 0 |
| the public Open Data URLs | PASS, including the pinned build `b4de6dc4e261` |
| the backup | PASS, last SUCCESS 12h ago |
| the hindsight bind | PASS, loopback only |
| the web port | PASS, loopback only |

The deploy-drift check that failed when the previous receipt was
written now passes with all five artefacts in sync.

## THE STATIC SITE HAS NOT REBUILT YET — AND THAT IS RECORDED HERE

**This is the one thing the apply did not finish, and it is stated
rather than waited for.**

The site is a static build of a live API snapshot, so a database change
reaches the reader only when the rebuild publishes a new image. At the
time of this receipt:

| surface | state |
|---|---|
| the live API | **narrowed** — 100 published, the rest 404 |
| the Open Data export | **narrowed** — build `b4de6dc4e261`, 100 slugs |
| the served **sitemap** | **still the old catalogue** — 1,427 dish URLs |
| the served **dish pages** | **still the old build** — a demoted slug answers 200 on the web while the API answers 404 |

The served sitemap still lists 1,427 dish URLs, and a demoted dish's
web page still returns 200. The static site is one build behind.

**The rebuild is scheduled and will happen on its own; nothing was
forced.** The rebuild timer compares the site's content version against
the one its last successful build recorded, and rebuilds when they
differ. The two differ, in exactly one component:

| component | last build recorded | live now |
|---|---|---|
| `dishes_updated` | `2026-11-27 01:05:12` | `2026-12-14 13:41:37` |

That component moved **because of this migration** — it is the
`updated_at = now()` on the demoted rows, which the migration set
deliberately so the version would move on its own rather than waiting
for an unrelated write. The rebuild timer is armed and its next tick
was scheduled, so the narrowing will reach the served site on that
tick.

**What this receipt does not claim:** that the served site already
carries the hundred. It does not, yet. The database and the export do;
the static pages will, after the timer's next tick publishes a build.

## THE REHEARSAL

Before the apply, the migration was rehearsed against a **restored
copy of live**, on a disposable cluster on its own port, with zero
touches to live. Four runs:

| run | shape | result |
|---|---|---|
| 1 | the full live shape | **1,327 rows demoted**, 4 proofs passed |
| 2 | the same shape again | **0 rows demoted**, 4 proofs passed — the idempotence claim |
| 3 | the CI fixture shape | **skipped cleanly**, nothing written |
| 4 | a broken premise | **refused**, nothing written |

A per-table diff was taken across **29 tables** before and after, and
the row-count delta was **zero in every one of them** — so the one
trigger on `public.dishes`, which fires on every UPDATE of that table,
moves no rows anywhere. That trigger was proven **live** in the
rehearsal database before the migration was trusted: it refused the
write it is written to refuse, and it passed the migration's
status-only UPDATE.

The guard was proven by what it prevents. A migration without the
presence check would demote the CI fixture's own published rows —
`dolma`, `gazpacho`, `hummus`, `kuksi` and `luwombo` — which are
published in that fixture and are not among the hundred. With the
guard, all five stay published and the fixture is untouched.

The declared delta is bound to the migration's own sha256:

```
44f98cad7d0b4d94c7452a04170386525648a23a52dfb3da73ce56ce555a4848  dishes +0
```

`dishes +0` is the honest shape of the change: the rows are not
smaller after the migration, so the count must not move.

## WHAT THE RECEIPT DOES NOT CLAIM

* **The apply's own report is the owner's account of the apply.** The
  ledger row, the sha and the counts above were read back from live
  independently.
* **The served pages are not yet narrowed**, and the receipt says so
  in the section above rather than implying the apply reached the
  reader.
