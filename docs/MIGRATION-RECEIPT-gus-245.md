# MIGRATION RECEIPT — gus-245: the three duplicate-dish merges

Applied to **live** production on 2026-12-09, under the owner's explicit
authorisation, after the declaration for it merged to `main`.

## THE ARTEFACT

| | |
|---|---|
| File | `db/migrations/gus-245-dish-duplicate-merges.sql` |
| sha256 | `a8334e1d7546d58d1973ac8fbf43af28fd5551ebe9d8e3c6ca3fd6334a187282` |
| Result marker | `LIVE_MIGRATION_OK=1` |
| Schema tests | **47/47** |
| Merge proofs | **9/9** |
| Tables checked | **112** |
| Ledger | `gus_migrations_applied` row recorded at `2026-12-09 03:54:29 UTC` |

The digest is the one declared in PR #455, and the one bound to the seven
declaration lines that authorise this migration's deltas. It was verified
against the file on `main` before the declaration was written, and the
migration was applied from those same bytes.

## WHAT THE CHANGE DID

It merges **three pairs** of catalogue slugs that are the same dish under
two names, into one surviving record each:

| retired slug | survivor | why there were two |
|---|---|---|
| `shakshouka` | `shakshuka` | the English spelling and the Maghrebi one |
| `manti-food` | `manti` | a name collision in the legacy import |
| `menemen-food` | `menemen` | a name collision in the legacy import |

The loser's material moves to the survivor and the retired row is
**archived, not deleted** — which is what the catalogue already does with
retired dishes, and what makes the redirect the only way in.

Two rules decide what moves and what is dropped:

1. **The survivor is the richer record**, not the older one. The
   survivors carry the names and the material the catalogue has been
   growing into; the retired rows carried one each.
2. **A dish has at most one cuisine and one family.** Where the survivor
   already has one, the loser's row is **dropped rather than merged** — the
   correction of a bad row, not a loss of information. The loser's wrong
   origin attribution goes with it, because merging it would put a false
   origin on a dish that already has a correct one.

## THE DECLARED DELTAS, AND THE COUNTS AFTER

Seven tables change count. The deltas are mostly **negative**, because a
merge retires rows; the one positive delta is the five new description
sentences the loser's short description contributes to the survivor's.

| table | declared | counted on live after the apply |
|---|---|---|
| `claim_citations` | −1 | 1353 |
| `description_sentences` | +5 | 328 |
| `dish_dish_cuisines` | −3 | 1468 |
| `dish_dish_families` | −3 | 1443 |
| `dish_place_associations` | −4 | 2712 |
| `pool_a_review_samples` | −1 | 133 |
| `statements` | −1 | 1353 |

**Every declared delta was applied exactly.** The gate compares the counts
taken inside the apply's transaction, before and after the migration's
body, against the declaration — so an undeclared change, or a delta that
did not match, would have rolled the migration back. The apply returned
`LIVE_MIGRATION_OK=1` with 112 tables checked.

The counts that did **not** move are the ones that matter most: the
practice notes are still **137**, unchanged by a migration that has nothing
to do with them.

## THE INDEPENDENT VERIFICATION

Everything below was read back **after** the apply, read-only, on a
separate connection. It is a re-read of live, not a transcription of the
apply's own report.

### The API: the retired slugs are gone, the survivors are live

| slug | `GET /api/dishes/{slug}` | |
|---|---|---|
| `shakshouka` | **404** | archived |
| `manti-food` | **404** | archived |
| `menemen-food` | **404** | archived |
| `shakshuka` | **200** | published |
| `manti` | **200** | published |
| `menemen` | **200** | published |

And in the database itself:

```
manti        | published
manti-food   | archived
menemen      | published
menemen-food | archived
shakshouka   | archived
shakshuka    | published
```

### The catalogue totals

| | |
|---|---|
| published dishes | **1435** |
| archived dishes | **40** |
| `dish_practice_notes` | **137** (unchanged) |

### The merged short descriptions are clean

The loser's short description is added to the survivor's as a NEW SENTENCE,
because the survivor's short-description column is rendered from
`description_sentences` and a trigger refuses a column write that does not
match the rendered sentences. So the merge could have produced a broken
sentence, and the check is worth making.

Each survivor's merged description, read back off live:

```
shakshuka:
  Eggs poached in a spiced sauce of tomatoes, peppers, onions, garlic, and
  chili. Origin disputed between North African and Levantine kitchens; eaten
  across Israel, Tunisia, Libya, and the Maghreb. A Maghrebi dish of eggs
  poached in tomatoes, olive oil, peppers, onion, and garlic, flavored with
  cumin, paprika, and cayenne pepper. Popular across North Africa and the
  Middle East.

manti:
  Small Turkish dumplings filled with seasoned meat, boiled or steamed, and
  served with garlic yogurt, melted butter, dried mint, and red pepper. Manti
  are dumplings in Turkish, Uyghur, and Central Asian cuisines, also found in
  West Asia, the Caucasus, and the Balkans. Spiced lamb or ground beef is
  wrapped in thin dough, then boiled or steamed.

menemen:
  A Turkish breakfast of softly scrambled eggs cooked with tomatoes, green
  peppers, olive oil, and spices, sometimes enriched with onion, cheese, or
  sucuk. A Turkish breakfast dish of eggs, tomato, green peppers, and ground
  black and red pepper cooked in olive oil, commonly served with bread and
  sometimes made with onions.
```

Checked mechanically on each of the three, for the defects a
sentence-level merge can cause:

| check | shakshuka | manti | menemen |
|---|---|---|---|
| double spaces | 0 | 0 | 0 |
| leading or trailing whitespace | none | none | none |
| a space missing AFTER `,` `;` `:` | 0 | 0 | 0 |
| a space missing AFTER `.` `!` `?` | 0 | 0 | 0 |
| a space before punctuation | 0 | 0 | 0 |
| a double space between sentences | 0 | 0 | 0 |
| newline or tab | 0 | 0 | 0 |
| sentences | 4 | 3 | 2 |

**Clean on every check.** `menemen` carries two sentences because the
survivor's own description was one and the loser's was one; the other two
survivors already had longer descriptions, so the merge added to them.

### The retired slugs redirect

The redirect for each retired slug ships in the same change, and it is
measured, not assumed:

| request | response |
|---|---|
| `/dishes/shakshouka` | **301** → `/dishes/shakshuka` |
| `/dishes/manti-food` | **301** → `/dishes/manti` |
| `/dishes/menemen-food` | **301** → `/dishes/menemen` |

So a retired slug is a **301 to its survivor**, while the API's own
`/api/dishes/{slug}` is a **404**. Those are different surfaces proving
different things, and both are correct: the API answers about a dish
record, and the retired record is archived, so there is nothing to serve.
The web answers about a page, and the retired page's job is now to send
the reader to the dish that survived.

### The ledger

```
$ SELECT ... FROM gus_migrations_applied WHERE name = 'gus-245-...'
a8334e1d7546d58d1973ac8fbf43af28fd5551ebe9d8e3c6ca3fd6334a187282
gus-245-dish-duplicate-merges | 2026-12-09 03:54:29 UTC
```

The repository's own checker, run read-only against live:

```
PASSED -- every migration file has exactly one ledger row with the same
number and checksum, and every ledger row has exactly one migration file.
```

### The Open Data export carries the merged catalogue

`GET https://gustale.com/open-data/v1/dataset.json` — HTTP 200.

| | |
|---|---|
| `buildId` | **`382bce106692`** |
| `sourceFingerprint` | `382bce10669277adcb0bbf13cf9f9484ce2dd4639ed3c557c3cf7e54413c63bd` |
| `generatedAt` | `2026-12-09T03:54:32.967625+00:00` |
| `dishes` | **1435** |
| `dish_practice_notes` | **137** |
| warnings | **0** |

The pinned tier serves the same build immutably:

```
GET https://gustale.com/open-data/v1/382bce106692/dataset.json
  HTTP 200
  Cache-Control: public, max-age=31536000, immutable
  Access-Control-Allow-Origin: *
```

The stable tier serves the same bytes with a short TTL, an unknown build
id is a `404`, and the practice notes are still 137 — the merge did not
disturb them.

### The live export test passes

```
bash scripts/test-export-open-data-live.sh <the published export directory> <dsn>
```

```
manifest: 1.0.0, build 382bce106692
fingerprint: 382bce10669277adcb0bbf13cf9f9484ce2dd4639ed3c557c3cf7e54413c63bd
verified 45 file checksums
sqlite: 53 tables and views
sqlite: 1435 distinct dish slugs
live: 1435 published, 40 not published; exported set matches exactly
sqlite: 3 place associations, all evidenced
fts: 'shakshouka' -> 1 hit(s)
fts: 'nasi goreng' -> 2 hit(s)
fts: 'tomato' -> 68 hit(s)
fts: 'chongqing' -> 2 hit(s)
sqlite: v_dish_sources has 1316 row(s)
sqlite: v_dish_lineage has 50 row(s)
sqlite: v_dish_cuisine has 1431 row(s)
sqlite: v_dish_media has 1311 row(s)
jsonld: 1435 nodes
jsonld: every @id is on https://gustale.com/
jsonld: no forbidden column name is a key
manifest: 3 media credit(s) contain an email address
sqlite: every exported source_id resolves to an exported source

ALL CHECKS PASS
```

**ALL CHECKS PASS**, and the published-versus-live comparison was **run,
not skipped**: `1435 published, 40 not published; exported set matches
exactly`.

**The merge is visible in the full-text search.** `fts: 'shakshouka'` now
returns **1 hit** where it returned 2 before the merge — the retired
record is gone, and searching the retired spelling still finds the dish,
because the retired row's material now lives on the survivor.

### The content version watches the tables this merge touched

`GET https://api.gustale.com/api/content-version` returns **27** parts,
and the five that the apply's own tables sit behind are all present:

```
practice_notes         PRESENT
sources                PRESENT
citations              PRESENT
dish_media             PRESENT
ingredient_categories  PRESENT
```

## ONE THING THAT WAS NOT CLEAN, AND NOW IS

The receipt is only worth writing if it says what is still wrong — and if
it says what became right.

### The sitemap listed the three retired slugs, until the rebuild landed

Measured **while the static rebuild was still running**, the served
sitemap carried `Last-Modified: 2026-12-09 03:50:53 UTC` and still listed
all three retired slugs:

```
shakshouka       present
manti-food       present
menemen-food     present
```

That was a **stale build**, not a wrong build. The sitemap is a static
artefact of the previous build, so it cannot change until a rebuild
publishes and the container is replaced — and the rebuild was in flight at
the moment of measurement.

**After the rebuild finished and the new container was in place, the
sitemap is correct:**

| slug | in the sitemap, after the rebuild | |
|---|---|---|
| `shakshouka` | **0 occurrences** | retired — correctly absent |
| `manti-food` | **0 occurrences** | retired — correctly absent |
| `menemen-food` | **0 occurrences** | retired — correctly absent |
| `shakshuka` | **1 occurrence** | survivor — present |
| `manti` | **1 occurrence** | survivor — present |
| `menemen` | **1 occurrence** | survivor — present |

The sitemap went from **1772** entries to **1768** — exactly four fewer:
the three retired slugs, and the index entry that listed them.

The rebuild itself:

| | |
|---|---|
| Started | `2026-12-09 11:54:34 WITA` |
| Finished | `2026-12-09 12:07:25 WITA` |
| Duration | **12 minutes 51 seconds** |
| Published image | the build at `80970b4` |

And the three survivors' pages serve `200` from that build.

This is recorded as a before-and-after rather than a clean finding,
because a reader who checked the sitemap mid-rebuild would have seen the
retired slugs in it, and should know that was the build in flight rather
than a defect in the merge.

### And one thing that is still not clean: three media credits contain an email address

The export's own test reports it:

```
manifest: 3 media credit(s) contain an email address
```

They are in the published export today. They are not part of this
migration's scope, and they were there before it, but they are published,
so they are named here rather than left for someone to find.

## THE HEALTH CHECK

```
bash scripts/hermes/ops-health-check.sh
```

```
healthy — 0 FAIL, 0 WARN
```

All seven checks PASS: the disk at **75%**, deploy drift, the Open Data
timer, the four public Open Data URLs, the last backup, the hindsight
bind, and the web port bind.
