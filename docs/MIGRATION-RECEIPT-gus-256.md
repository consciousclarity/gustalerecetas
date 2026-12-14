# MIGRATION RECEIPT — gus-256-dish-duplicate-merges-phase2

**APPLIED TO LIVE AND VERIFIED.** This receipt records the artefact, the
rehearsal, the apply and the read-back verification. The apply was
performed through the same gated path as its predecessors, and every
number below was measured on live afterwards with read-only queries.

## THE ARTEFACT

| | |
|---|---|
| Migration | `db/migrations/gus-256-dish-duplicate-merges-phase2.sql` |
| sha256 | `e3358811e28f7f4fbffa48c60c9cb828539c8b54c9e1f687660c12e0e3f0af20` |
| Ledger row | `gus-256-dish-duplicate-merges-phase2` — applied 2026-12-14 12:01:32 UTC |
| Ledger note | `Applied live via apply-migration-live.sh (PR #480)` |
| PR | #480, merged as `8c6b6a3` |

The sha256 was verified in three places, and all three agree:

| where | value |
|---|---|
| the file on `main` | `e3358811e28f7f4fbffa48c60c9cb828539c8b54c9e1f687660c12e0e3f0af20` |
| the ledger row on live | `e3358811e28f7f4fbffa48c60c9cb828539c8b54c9e1f687660c12e0e3f0af20` |
| the declaration binding | `e3358811e28f7f4fbffa48c60c9cb828539c8b54c9e1f687660c12e0e3f0af20` |

## WHAT THE CHANGE DID

A second identity sweep, over the whole published catalogue rather than
over a hand-picked list, found eight more pairs of catalogue slugs that
are the same dish under two names. Each pair was merged into one
surviving record, and the retired row was **archived, not deleted**:

| retired slug | surviving slug |
|---|---|
| `ceviche` | `ceviche-peruvian` |
| `goulash` | `goulash-hungarian` |
| `hamburger` | `hamburger-american` |
| `moussaka` | `moussaka-greek` |
| `paella` | `paella-valenciana` |
| `ramen` | `ramen-japanese` |
| `tagine` | `tagine-moroccan` |
| `nasi-campur` | `nasi-campur-bali` |

The rules are the ones the first duplicate-merge migration set. The
survivor is the richer record; a dish has at most one cuisine and one
family, so where the survivor already carries one the retired row's is
dropped rather than merged; and four of the retired rows carried a
conflicting origin claim — the Kingdom of Hungary against Hungary, the
United States against Germany, Japan against China, Morocco against the
Maghreb — which was **dropped rather than moved**, so that no dish is
filed under an origin its own surviving record contradicts.

## THE PRODUCTION CHECK

The checks below were run against the live database with read-only
queries after the apply, and are what this receipt's claim rests on.

### The retired slugs are 404 on the API and 301 on the web — both are correct

The two surfaces answer differently, and both answers are right. The API
answers about a dish *record*, and the retired record is archived, so
there is nothing to serve. The web answers about a *page*, and the
retired page's job is now to send the reader to the dish that survived.

| retired slug | live API | live web page |
|---|---|---|
| `ceviche` | 404 | 301 → `/dishes/ceviche-peruvian` |
| `goulash` | 404 | 301 → `/dishes/goulash-hungarian` |
| `hamburger` | 404 | 301 → `/dishes/hamburger-american` |
| `moussaka` | 404 | 301 → `/dishes/moussaka-greek` |
| `paella` | 404 | 301 → `/dishes/paella-valenciana` |
| `ramen` | 404 | 301 → `/dishes/ramen-japanese` |
| `tagine` | 404 | 301 → `/dishes/tagine-moroccan` |
| `nasi-campur` | 404 | 301 → `/dishes/nasi-campur-bali` |

All eight redirects point at the surviving slug and at nothing else.

### The survivors are live

| surviving slug | live API | live web page |
|---|---|---|
| `ceviche-peruvian` | 200 | 200 |
| `goulash-hungarian` | 200 | 200 |
| `hamburger-american` | 200 | 200 |
| `moussaka-greek` | 200 | 200 |
| `paella-valenciana` | 200 | 200 |
| `ramen-japanese` | 200 | 200 |
| `tagine-moroccan` | 200 | 200 |
| `nasi-campur-bali` | 200 | 200 |

### The counts on live

| status | rows |
|---|---|
| `published` | **1427** |
| `archived` | **48** |
| `draft` | 0 |
| **total** | **1475** |

The row count did not move: the merge archived eight rows and deleted
none. Each of the eight retired slugs reads `archived` on live, and each
of the eight surviving slugs reads `published`.

### The ledger, verified in both directions

The ledger is keyed by the migration's name rather than by a numeric id,
so "row 75" is established by the ledger's own chronology — the
seventy-fifth row ordered by apply time — and not by an assumption.

| | |
|---|---|
| ledger rows | **75** |
| row 75 | `gus-256-dish-duplicate-merges-phase2` |
| row 74 | `gus-255-ai-illustration-flag-backfill` |
| row 73 | `gus-254-clean-media-credit-emails` |

* one file → one row: exactly **1** ledger row carries the name
  `gus-256-dish-duplicate-merges-phase2`;
* one row → one file: exactly **1** ledger row anywhere in the ledger
  carries the sha256 `e3358811…af20`;
* the row's note names the pull request it was applied through, and that
  pull request is merged.

The repository's own ledger checker was run against live — the same
checker the CI runs, over the same wire protocol — and it **PASSED**:
every migration file has exactly one ledger row with the same number and
checksum, and every ledger row has exactly one migration file. Its
report names the pair explicitly:

```
OK    gus-256-dish-duplicate-merges-phase2  e3358811e28f7f4f...
```

### The export is unchanged, and its privacy scan still passes

The Open Data v1 export was re-verified against live with the live
database, using the repository's own verifier and the live connection
string, so the published-set comparison actually ran rather than being
skipped:

```
manifest: 1.0.0, build 3c54c2e987eb
fingerprint: 3c54c2e987eb434d1b854fd7daa5599dea25e0c1c130f1c73ed2a04a59f5ca67
verified 45 file checksums
sqlite: 53 tables and views
sqlite: 1427 distinct dish slugs
live: 1427 published, 48 not published; exported set matches exactly
sqlite: 3 place associations, all evidenced
sqlite: v_dish_sources has 1312 row(s)
sqlite: v_dish_lineage has 50 row(s)
sqlite: v_dish_cuisine has 1423 row(s)
sqlite: v_dish_media has 1303 row(s)
jsonld: 1427 nodes
jsonld: every @id is on https://gustale.com/
jsonld: no forbidden column name is a key
manifest: 0 media credit(s) contain an email address
sqlite: every exported source_id resolves to an exported source

ALL CHECKS PASS
```

The export's build id is `3c54c2e987eb`, and its published set matches
live's published set **exactly** — 1427 on both sides, with the 48
archived rows absent from the export and the exported set no larger and
no smaller than the live one.

### The sitemap carries the survivors and none of the retired

The served sitemap lists **1427** dish URLs, which is the live published
count. All eight surviving slugs are present in it, and all eight
retired slugs are absent from it.

## A FINDING THAT IS NOT THIS MIGRATION'S FAULT

The production health check reports **1 FAIL and 0 WARN** at the time of
this receipt, and the failure is **deploy drift**, not the apply:

```
FAIL  the DEPLOYED scripts have DRIFTED from the source
        DRIFT  build-web-live.sh
```

The deployed copy of the web build script is byte-identical to the
version that was on `main` **before** pull request #486 landed, and
#486 changed that file. The timer runs the deployed copy, so it is
running the previous behaviour. This is the drift check doing its job:
it found a change that had not been propagated to the deployed copy.

Two things are worth separating here:

* **what it is** — a deployed artefact that is one pull request behind
  its source. The fix is the host's own re-install step, which needs
  privileges this account does not have. It was **not** performed, and
  no attempt was made to perform it.
* **what it costs** — this is measured, not asserted. The changed
  behaviour concerns how the build reaches the host's API, and the
  deployed copy is the one the timer invokes. The next timer tick is
  the live test of the consequence, and that observation belongs to
  whoever owns the host, not to this receipt.

Every other check is clean: disk at 44%, the Open Data export timer
armed with its next elapse and its last run exited 0, the public export
URLs answering 200 with the pinned build immutable and the permissive
cross-origin header on both tiers, the backup's last SUCCESS, the
hindsight service on the loopback, and the web port published on the
loopback only.

**This migration did not cause the drift, and fixing it is a separate,
unauthorised host change.** It is recorded here rather than omitted,
because a receipt that reports only the clean checks would be a receipt
that says everything is fine when the health check does not.

## WHAT THE RECEPT DOES NOT CLAIM

* **The apply's own report is the owner's account of the apply.** The
  ledger row, the sha and the counts above were read back from live
  independently; the gate's own log is not reproduced here.
* **No statement is made about the deploy having run for this
  migration.** The apply was a database change; the served pages were
  already carrying the merged state when these checks ran, which is why
  the retired slugs answer 301 and the survivors answer 200.
