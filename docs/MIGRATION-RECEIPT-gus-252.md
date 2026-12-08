# MIGRATION RECEIPT — gus-252-chongqing-locator-and-citation-text-reader-text

Applied to **live** production on 2026-12-08 under the owner's explicit
authorisation, after PR #439 merged to `main`.

## THE ARTEFACT

| | |
|---|---|
| Migration | `db/migrations/gus-252-chongqing-locator-and-citation-text-reader-text.sql` |
| sha256 | `fd63fe340ae82853bad96f60f34197df2aac555b5f0409dbeaefd66ea1d3f6cf` |
| `main` at apply time | `63389195cee99f514c6ad6f461fe6040205cd404` |
| Command | `bash scripts/apply-migration-live.sh db/migrations/gus-252-chongqing-locator-and-citation-text-reader-text.sql` |
| Result | `LIVE_MIGRATION_OK=1` |
| Applied at | `2026-12-07 23:48:15.65721+00` (2026-12-08 07:48 WITA) |

The sha256 was verified against the file on `main` before the apply, and
again after it. It is the same digest in all three places: the file on
`main`, the ledger row on live, and the declaration in
`scripts/live-declared-changes.txt`.

The declared change was bound to that exact sha256 in
`scripts/live-declared-changes.txt`:

```
fd63fe340ae82853bad96f60f34197df2aac555b5f0409dbeaefd66ea1d3f6cf  dish_journey_beats +0
fd63fe340ae82853bad96f60f34197df2aac555b5f0409dbeaefd66ea1d3f6cf  sources +0
```

**Both declared deltas are `+0`.** The migration rewrites the TEXT of rows
that already exist. It adds no row, deletes no row and moves no row, so
every table's row count is unchanged by design. `+0` is the honest shape
of the change.

## THE CHANGE

Two reader-facing columns carried the research's own capture keys. A
capture key is an identifier into a directory of research captures, and no
capture directory ships with the site. So the attribution was **honest and
unreadable**: it told a reader that some unnamed source says something,
and then named that source with an identifier the reader cannot act on.

**ONE. `dish_journey_beats.locator`, on THREE of the Chongqing pilot's
nine beats.** The locator is "where in that source to look", and the site
renders it as the beat's citation. Three of them named a corroborating
source by its capture key.

**TWO. `sources.citation_text`, on SIXTY rows.** The key was a PREFIX
there — `[s20-nanningzhiye-liaoxinyue] 从饮食文化层视角看重庆火锅之流变`
— and the API serves `citation_text` verbatim, so the key reached the
served HTML of `/dishes/chongqing-hot-pot/`, `/dishes/laksa/`,
`/dishes/bouillabaisse/` and `/dishes/pho-vietnamese/`.

The fix keeps the attribution and loses only the identifiers. Each claim
stays next to a source a reader can look up, by that source's own title
and year.

This is the SAME defect `gus-251` fixed in `scope_note`, one column over:
`gus-251` cleaned ONE row's scope note and said so, and it could not have
caught these, because the gate that catches them does not read `locator`.

## THE GATE

`scripts/apply-migration-live.sh` ran its full sequence, in order:

1. **The snapshot** — the row counts before the write.
2. **The fixture check** — the preview fixtures must not be on live.
3. **The dry run** — a restore of live onto the dedicated test Postgres,
   with the migration and the count check run there. A failure here stops
   everything and live is never touched.
4. **The apply** — the migration AND the count check in **one transaction**,
   so a failed check rolls the migration back.
5. **Independent verification** — the counts read back on a separate
   connection and compared against the declared deltas.

The gate's own report, as reported by the owner of the apply:

```
LIVE_MIGRATION_OK=1
GUS252_READER_TEXT_PROOFS: 6 passed, 0 failed
```

and the count check over the 112 tables the gate snapshots:

```
IDENTICAL: every table count except the declared ones is unchanged
  declared: dish_journey_beats +0
  declared: sources +0
```

**112 of 112 table counts verified against the declared deltas.** The
migration's proofs are not verification; they are the migration agreeing
with itself. The section below is the verification.

## THE INDEPENDENT VERIFICATION

Read back on live, on a **separate connection**, after the apply, with
`default_transaction_read_only=on` asserted for the session.

### The leaks are gone

| | before | after |
|---|---|---|
| `dish_journey_beats` rows carrying a research key | **3** | **0** |
| ...of which on `chongqing-hot-pot` | **3** | **0** |
| `sources.citation_text` rows with a LEADING `[sNN-…]` key | **60** | **0** |
| `sources.citation_text` rows with a key ANYWHERE | **60** | **0** |

The key count was read with a predicate on the **shape** of a research
key — `s[0-9]{2}-[a-z0-9-]+` — not on a list of the sixty-three known
strings, so a leak under a different identifier would also have been
caught.

### The counts did not move

| table | rows |
|---|---|
| `dishes` | 1475 |
| `dish_journey_beats` | 72 |
| `sources` | 1561 |
| `dish_culture_items` | 47 |
| `dish_venues` | 23 |
| `dish_anatomy_parts` | 8 |
| `dish_practice_notes` | 0 |

**Every count is identical to the before-snapshot.** Nothing else moved.

### The three locators, as they now read

Before, on live:

```
beat 3: "para. 2, the 宰房街 and 马氏兄弟 passage. Corroborated by
         s07-3gmuseum-huoguo and s09-cng-lanyong."
beat 4: "pp.63–65, citing the 1949 primary record. Corroborated by
         s09-cng-lanyong and, for the wharf labour,
         s23-technium-wan-dechsubha p.713."
beat 8: "the 井字格（现九宫格） sentence in s02-cqcb-linwenyu. … corroborated
         separately by s39-sdnews-jiugongge, … and by s41-jiemian-jiugongge, …"
```

After, read back off live:

```
beat 3: "… Corroborated by the Chongqing China Three Gorges Museum (2014)
         and National Geography (2014)."
beat 4: "… Corroborated by National Geography (2014) and, for the wharf
         labour, Yao Wan and Thawascha Dechsubha, Technium…"
beat 8: "the 井字格（现九宫格） sentence in Chongqing Morning News (2023);
         corroborated by Jinan Daily (2017) and Jiemian (2015): …"
```

**The attribution got better, not thinner.** Each corroborating source is
now named the way a reader would look it up — by its publication and its
year — and the capture key is gone.

The other six beats of the dish were read back too, and none of them
carries a key. And the **sixty** rewritten `citation_text` rows now open
with the source's own title:

```
"从饮食文化层视角看重庆火锅之流变"
"ต้มยำกุ้ง (Tomyum kung) — หนังสือชุดองค์ความรู้มรดกภูมิปัญญาทางวัฒนธรรม…"
"Étymologie de BOUILLABAISSE — Portail lexicographique"
```

## THE LEDGER ROW

Rule 1a: *the apply procedure writes the ledger row; the migration never
does.*

```
name       | gus-252-chongqing-locator-and-citation-text-reader-text
applied_at | 2026-12-07 23:48:15.65721+00
applied_by | Hermes
sha256     | fd63fe340ae82853bad96f60f34197df2aac555b5f0409dbeaefd66ea1d3f6cf
note       | receipt docs/MIGRATION-RECEIPT-gus-252.md
```

The ledger holds **70 rows** — 69 before this apply, and this one. It is
row 70, and its checksum is the digest of the file as applied.

`scripts/check-live-ledger.py --container` was run against live after the
write, and **PASSED**: every migration file has exactly one ledger row
with the same number and checksum, and every ledger row has exactly one
migration file. That check is **bidirectional** by design — a ledger
missing a row passes a row→file check that only asks "does every recorded
row have a file", and a stale row passes a file→row check that only asks
"does every file have a row". Both directions hold with gus-252 present.

**This receipt's own check, of gus-252 in both directions.** The
container-based check needs the docker socket, which the auditing account
does not have, so the pair was verified directly against live on a
read-only session:

```
file sha256   : fd63fe340ae82853bad96f60f34197df2aac555b5f0409dbeaefd66ea1d3f6cf
ledger sha256 : fd63fe340ae82853bad96f60f34197df2aac555b5f0409dbeaefd66ea1d3f6cf
MATCH         : True
file -> row   : one row, one number, matching checksum
row -> file   : one file, matching checksum
ledger note   : receipt docs/MIGRATION-RECEIPT-gus-252.md
```

The note names this receipt, and this receipt is that file.

The declaration binding was checked from the repository side as well:
every SQL declaration binds to a migration file that exists, no migration
declares the same table twice, and every declared table is in the schema.

## THE PRODUCTION CHECK

The site is not a database. After the apply:

| check | result |
|---|---|
| `https://api.gustale.com/health` | 200, `{"status":"ok"}` |
| `https://gustale.com/dishes/chongqing-hot-pot/` | 200 |
| `https://gustale.com/dishes/laksa/` | 200 |
| `https://gustale.com/preview/` | **404** — no preview fixture leaked |
| `https://gustale.com/dishes/preview/` | **404** |
| `https://gustale.com/open-data/v2/` | **404** |
| `https://gustale.com/open-data/v1/dataset.json` | 200, `Access-Control-Allow-Origin: *` |

The API's `build.sha` matches the deployed SHA, so the running API is the
build this deploy shipped.

### One thing the health check found, and it is NOT this migration

The production health watchdog reports **1 FAIL, 0 WARN** at the time of
writing — the deploy-drift check:

```
FAIL  the DEPLOYED scripts have DRIFTED from the source
        DRIFT  the rebuild timer script
        DRIFT  the web build script
      the timer runs the deployed copy -- it is running the OLD code
```

**This drift was introduced by the repository rename, not by gus-252.**
The deployed copies still name the old repository slug in two places — the
rebuild timer's origin URL and the web build's default registry path —
while the source on `main` names the new one. The rename changed those
strings repository-wide, and the timer's copy of the script is what still
carries the old spelling.

**What it actually costs, measured rather than assumed.** The 08:16 tick
was the first to run the stale copy end to end, and it **succeeded**:
the service exited 0, it fetched, rebuilt and deployed, and the four dish
pages were still clean afterwards. So the two old-slug strings are
inert where they sit:

- the timer's **fetch** resolves, because GitHub redirects a renamed
  repository — `github.com/consciousclarity/gustale.com` returns 200 and
  lands on `gustalerecetas`;
- the timer's **build** never publishes, because the timer runs the build
  with the no-push flag set and the image is used from the local docker
  cache. The registry path in that script is a *tag name*, not a
  destination.

The one visible artefact is a cosmetic one: the rebuild's state file now
records the web image under the old registry path, while the image the
CI deploy published carries the new one. Nothing consumes that field — it
is written, never read — so it misleads a reader of the state file and
nothing else.

**So the drift is a correctness smell, not an outage.** It is recorded
here because the receipt's own health line would otherwise read
"healthy" when the watchdog says otherwise, and because the fix is
cheap: the deployed copies are re-installed from the repository by the
project's own installer. **This receipt does not authorise that** — it
is a separate host change.

**The Open Data export rolled a fresh build after the apply.** The export's
build id moved to `82d4577e510b`, generated at `2026-12-07T23:51:27Z` —
three minutes after the migration was applied.

**The static site publishes from the API's data, so it needed a rebuild.**
The static pages are baked, and the build that was live at the moment of
the apply had been produced *before* the migration ran, so it still
carried the old text in its embedded payload. The rebuild picks the change
up on its own: the site's content version hashes the CONTENT of the
tables the pages render, and the `journey_beats` entry of that version
moved when the three locators were rewritten — which invalidates the
snapshot cache and re-fetches every dish.

**Both were verified after the rebuild.** The four dish pages whose HTML
carried the keys — `/dishes/chongqing-hot-pot/`, `/dishes/laksa/`,
`/dishes/bouillabaisse/` and `/dishes/pho-vietnamese/` — now carry **no**
research key, in a leading `[sNN-…]` prefix or anywhere else, and the
reader-grade attribution is present in the same pages:

```
chongqing-hot-pot: 0 bracketed keys, 0 key-like tokens
  present: Technium   National Geography   China Three Gorges Museum
           Jinan Daily   Jiemian   Chongqing Morning News
laksa / bouillabaisse / pho-vietnamese: 0 bracketed keys, 0 key-like tokens
```

At the API, on the sources route that serves `citation_text` verbatim:

```
GET https://api.gustale.com/api/sources?limit=500
  -> 47 sources, 47 carrying a citationText, 0 with a [sNN-] prefix
  "从饮食文化层视角看重庆火锅之流变"       (title: The transformation of Chongqing
                                              hot pot seen through…, year 2023)
  "中国麻辣火锅的源头在重庆"              (title: The source of China's mala hot pot
                                              is Chongqing, year 2023)
  "Carnet du patrimoine : la bouillabaisse — un « bouil-à baisse »…"
  "Singaporean food that spans dialect groups"
```

**The attribution is what a reader can act on**, and the identifier they
cannot is gone.

**A NOTE ON WHAT THE OPEN DATA EXPORT CARRIES, because "no keys there" is
not evidence of this migration.** The export's per-dish `citation` entries
hold the dish's own claim text and the claim's location — not
`sources.citation_text`. The sixty rewritten rows are therefore **not in
the export at all**, and the export carried no research key before the
apply either. The export's fresh build id is evidence that the export ran
after the apply; the evidence that the sixty rows are clean is the
database and the API above.

## WHAT IS STILL TO COME

Nothing. This migration changed text in rows that already existed, and it
changed exactly that.

The Phase D `dish_practice_notes` table still holds **0 rows**, as it did
before this apply: `0075_dish_practice_notes` created the table and the
depth bundles populate it, which is a separate decision and is not part
of this receipt.
