# MIGRATION RECEIPT — gus-259-vanguard-metadata-cleanup

**APPLIED TO LIVE AND VERIFIED.** This receipt records the artefact, the
apply and the read-back verification. The apply was performed through the
same gated path as its predecessors, and every number below was measured on
live afterwards with read-only queries.

## THE ARTEFACT

| | |
|---|---|
| Migration | `db/migrations/gus-259-vanguard-metadata-cleanup.sql` |
| sha256 | `620842866b39d4cdec3562fc5d743b424eb22e3e747ff401b834bf749a5f0a78` |
| PR | #517, merged as `409cd5f` |
| Ledger row | **absent — see THE LEDGER ROW IS STILL OWED** below |
| Declared delta | `media +0`, `ingredients +0` |

The sha256 was verified in two places, and both agree:

| where | value |
|---|---|
| the file on `main` | `620842866b39d4cdec3562fc5d743b424eb22e3e747ff401b834bf749a5f0a78` |
| the declaration binding | `620842866b39d4cdec3562fc5d743b424eb22e3e747ff401b834bf749a5f0a78` |

The declared delta is bound to that digest:

```
620842866b39d4cdec3562fc5d743b424eb22e3e747ff401b834bf749a5f0a78  media +0
620842866b39d4cdec3562fc5d743b424eb22e3e747ff401b834bf749a5f0a78  ingredients +0
```

`media +0` and `ingredients +0` are the honest shape of the change: every
row is rewritten in place, so neither count may move.

## WHAT THE CHANGE DID

Four defects, each one visible to a reader or to the catalogue's integrity
rules.

**Three `public.media` rows had their `alt_text` rewritten.** Two of them
carried a private email address in the text the API serves and the export
publishes — the alt text of a Wikimedia Commons photograph whose original
description named the photographer and, in one case, their address. The
`credit` column already carries the Commons attribution for both, so the
personal sentence duplicated an attribution that was already there. The
third row was a published cover whose alt text was an unfilled template:
`Chole bhature: {Wiki Loves Food 2015`. The photograph's own title is the
honest description, and the row now carries it.

**Five `public.ingredients` rows had their `category` corrected.** Four of
them were filed under a category that misdescribed the ingredient:

| ingredient | was | now | why |
|---|---|---|---|
| `coconut-milk` | `coconut` | `cream-and-cream-products` | coconut milk is pressed from grated coconut — it is made, and the category decides which anatomy layer the ingredient lands in |
| `tomato-paste` | `processed-tomato-products` | `paste` | a paste is a paste, and the taxonomy has a `paste` leaf |
| `fresh-corn-masa` | `maize-starch` | `cereal-and-cereal-like-flours` | masa is ground dried maize — a cereal flour |
| `huitlacoche` | `other-fruiting-vegetables` | `fungi` | huitlacoche is the corn smut — a fungus |

The fifth is `bechamel-sauce`, a published duplicate of the published
`bechamel` row ("Béchamel sauce", category `sauce`, used by one published
dish). The duplicate carried `category IS NULL` and was referenced by no
dish at all. It is retired to `draft` and given the same category as the
row it duplicates, so the catalogue has one published Béchamel sauce and
the retired row is still well formed.

Every target category already existed in `public.ingredient_categories` and
in the app's leaf list. Nothing new was invented: the migration only moves
rows onto leaves that were already there.

## THE APPLY'S OWN REPORT, ATTRIBUTED

The apply was performed by the owner through the repository's sanctioned
script, `scripts/apply-migration-live.sh`, on 2026-12-18, and reported:

```
LIVE_MIGRATION_OK=1
GUS259_VANGUARD_METADATA_CLEANUP_PROOFS 5 passed / 0 failed
ATLAS_SCHEMA_TESTS 47 passed / 0 failed
media +0, ingredients +0
```

The two counts that the migration does not move are the ones the declaration
binds, and both are zero because every row is rewritten in place.

## THE INDEPENDENT VERIFICATION

Every check below was measured on live afterwards with read-only queries,
from a separate connection, and not transcribed from the apply's own
report.

### The corrections are on live

The three media rows, read back:

| id | `alt_text` now | serves |
|---|---|---|
| `462ceff1…` | `Chole bhature from Nagpur` | `chole-bhature` (**published**) |
| `a2b523a5…` | `rougail: Assiette de rougail saucisse` | `rougaille` (draft) |
| `da3fcc9d…` | `po' boy: Shrimp Po Boy from Crabby Jack's Rastaurant in New Orleans, Louisiana.` | `po-boy` (draft) |

The five ingredient rows, read back:

| slug | `category` | `status` | used by |
|---|---|---|---|
| `coconut-milk` | `cream-and-cream-products` | draft | `laksa` (published), `tom-yum` (published) |
| `tomato-paste` | `paste` | draft | `laksa` (published), `moussaka-greek` (published) |
| `fresh-corn-masa` | `cereal-and-cereal-like-flours` | draft | (no dish) |
| `huitlacoche` | `fungi` | draft | (no dish) |
| `bechamel-sauce` | `sauce` | **draft** | (no dish) |

The retired duplicate is referenced by no dish (`0` links), and the
catalogue carries no published ingredient with a null category:

| check | result |
|---|---|
| published ingredients with `category IS NULL` | **0** |
| `bechamel-sauce` links to a dish | **0** |
| the four target categories present in `public.ingredient_categories` | **4** |

### The counts did not move

| table | before the apply | now | delta |
|---|---:|---:|---:|
| `public.media` | 1341 | **1341** | **+0** |
| `public.ingredients` | 45 | **45** | **+0** |
| `public.media_attachments` | 1339 | **1339** | **+0** |

The before-counts are the shape of the copy of live that was dumped
read-only for the rehearsal, and they match the declaration's `+0`.

### The catalogue is clean now

The scan is not limited to the three rows the migration targeted. It runs
over **all 1341** media rows on live:

| check | result |
|---|---|
| media rows whose `alt_text` contains an email address | **0** |
| media rows whose `alt_text` contains an unfilled `{…}` placeholder | **0** |
| media rows whose `credit` contains an email address | **0** |
| media rows whose `rights_credit` contains an email address | **0** |
| published dishes whose cover `alt_text` contains an email address | **0** |
| published dishes whose cover `alt_text` contains a brace | **0** |

### THE LEDGER ROW IS STILL OWED

`public.gus_migrations_applied` carries **no row** for this migration, and
no row carries this migration's sha256:

| check | result |
|---|---|
| ledger rows naming gus-259 | **0** |
| ledger rows carrying `62084286…` | **0** |
| duplicate names in the ledger | **0** |

This is expected of the artefact, and it is Rule 1a that says so: **the
migration never writes the ledger; the procedure does, after the apply
commits.** `scripts/apply-migration-live.sh` applies the file and checks
the counts; it does not insert the row. The step is a separate write, and
it has not been made:

```sql
INSERT INTO public.gus_migrations_applied
       (name, applied_at, applied_by, sha256, note)
VALUES ('gus-259-vanguard-metadata-cleanup', now(), 'Hermes',
        '620842866b39d4cdec3562fc5d743b424eb22e3e747ff401b834bf749a5f0a78',
        'Applied live via apply-migration-live.sh (PR #517)');
```

Exactly one row, then `scripts/check-live-ledger.py --live` must PASS. The
ledger's most recent row is still `gus-258-fish-sauce-category` from
2026-12-15. Until this row exists, the ledger does not know that this
migration was applied, and Rule 11's freeze on the applied file rests on
the receipt rather than on the ledger.

**The receipt does not treat this as done.** Everything below is verified;
the ledger row is the one outstanding step, and it is a live write, so it
is the owner's.

### The idempotence claim, measured on live's real shape

The migration is guarded on the defect rather than on the old string, so a
second run rewrites nothing. Live's current state was measured with the
migration's own filters:

| check | live now |
|---|---|
| targeted media rows present | 3 |
| …of which still need a rewrite | **0** |
| targeted ingredient rows present | 5 |
| …of which still need a correction | **0** |

### THE REHEARSAL

The migration was re-run against a **disposable copy of live** — dumped
read-only, restored into a local Postgres 18 cluster on its own port, and
removed afterwards. Four runs, zero touches to live:

| run | shape | result |
|---|---|---|
| 1 | live's **current** (post-apply) shape | 3 media rows present, **0 needing a rewrite**; 5 ingredient rows present, **0 needing a correction**; **5 proofs passed, 0 failed**; `media +0`, `ingredients +0` — the idempotence claim, on the shape live is actually in |
| 2 | the **pre-apply** shape, reconstructed in the copy | **3 media rows rewritten, 5 ingredient rows corrected**, 5 proofs passed, `media +0`, `ingredients +0` — and the copy's rows then **matched live exactly** |
| 3 | the target category absent | **refused**: `P3 FAILED: a target category does not exist in public.ingredient_categories`; the row kept its original category; the transaction rolled back |
| 4 | the atlas constraint suite | **ATLAS_SCHEMA_TESTS: 47 passed, 0 failed** |

Run 2 is the load-bearing one. It is the same migration file, on the same
copy, against the state before the apply — and it produced precisely the
state live is in now, which is what makes the live read-back a measurement
rather than a coincidence. Run 1 is the same file against live's actual
current shape, and it changed nothing.

Run 4 needed the cluster roles the dump does not carry; they were created
in the disposable cluster only (`gustale_credential_issuer`,
`gustale_migrator`, `gustale_open_data`), and the suite passed 47 of 47.
Live's own roles are present and untouched.

## THE READER SEES IT

### The served dish page

`https://gustale.com/dishes/chole-bhature/` serves HTTP **200** and the
cover now renders the photograph's own title:

```html
<img src="/media/dishes/chole-bhature/cover-1536w.webp" … alt="Chole bhature from Nagpur" class="dish-cover__img" …>
```

The old placeholder is gone from the page:

| check | result |
|---|---|
| `Chole bhature from Nagpur` on the page | **present** |
| `Wiki Loves Food 2015` on the page | **absent** |

### The API

`GET /api/dishes/chole-bhature` serves the corrected `altText` on both the
cover attachment and the cover image:

```json
"altText": "Chole bhature from Nagpur"
```

The category moves are visible in the API too:

| dish | ingredient | `category` served |
|---|---|---|
| `laksa` | `coconut-milk` | `cream-and-cream-products` |
| `laksa` | `tomato-paste` | `paste` |
| `tom-yum` | `coconut-milk` | `cream-and-cream-products` |
| `moussaka-greek` | `tomato-paste` | `paste` |

### The served dish pages

The pages carry the new category and not the old one:

| page | `cream-and-cream-products` | `processed-tomato-products` |
|---|---|---|
| `https://gustale.com/dishes/laksa/` | **present** | absent |
| `https://gustale.com/dishes/tom-yum/` | **present** | absent |
| `https://gustale.com/dishes/moussaka-greek/` | absent | absent |

### The sitemap

`https://gustale.com/sitemap-en.xml` serves **233** URLs.

## THE COVERS ARE COMPLETE

The published catalogue carries a cover on every dish.

| check | result |
|---|---|
| published dishes on live | **100** |
| published dishes **with** a cover | **100** |
| published dishes **without** a cover | **0** |
| published dishes whose cover row has no object | **0** |

The census is parent-side: it counts published **dishes**, not attachments.

## THE REBUILD RAN AND PUBLISHED

The static web rebuild ran after the apply and after the export:

| | |
|---|---|
| started | `2026-12-18 09:12:55 WITA` (`01:12:55 UTC`) |
| finished | `2026-12-18 09:15:37 WITA` (`01:15:37 UTC`) |
| `ExecMainStatus` | **0** |
| `Result` | **success** |

The export was generated at `01:12:54 UTC`, one second before the rebuild
started, so the served pages carry the corrected rows.

## THE EXPORT

Open Data v1 was republished after the apply:

| check | result |
|---|---|
| `buildId` | `b64b3d9e9599` |
| `generatedAt` | `2026-12-18T01:12:54.732815+00:00` |
| `counts.dishes` | **100** |
| `counts.media` | **101** |
| `counts.media_attachments` | **100** |
| `counts.ingredients` | **28** |
| `counts.dish_practice_notes` | **526** |
| Pinned URL `https://gustale.com/open-data/v1/b64b3d9e9599/dataset.json` | HTTP **200** |
| Unknown build `https://gustale.com/open-data/v1/000000000000/dataset.json` | HTTP **404** |

The export's own live test passes against the published build, with the
live database attached so the published-set comparison actually ran rather
than being skipped:

```
manifest: 1.0.0, build b64b3d9e9599
verified 45 file checksums
sqlite: 53 tables and views
sqlite: 100 distinct dish slugs
live: 100 published, 1375 not published; exported set matches exactly
sqlite: 3 place associations, all evidenced
manifest: 0 media credit(s) contain an email address
sqlite: every exported source_id resolves to an exported source

ALL CHECKS PASS
```

### TWO WITNESSES, BEFORE AND AFTER

The previous published build (`aab079ace6b5`, generated `01:03:05 UTC`)
predates the apply and the new one (`b64b3d9e9599`, `01:12:54 UTC`)
follows it. Both were fetched and their exported SQLite opened `mode=ro`,
so the change is visible in the published bytes themselves:

| | build `aab079ace6b5` (before) | build `b64b3d9e9599` (after) |
|---|---|---|
| the `chole-bhature` cover's `alt_text` | `Chole bhature: {Wiki Loves Food 2015` | `Chole bhature from Nagpur` |
| `coconut-milk`'s category | `coconut` | `cream-and-cream-products` |
| `tomato-paste`'s category | `processed-tomato-products` | `paste` |
| `bechamel` (the published row) | `sauce`, published | `sauce`, published |

The exported SQLite, opened `mode=ro`, holds **53** tables and views and
**27,169** string cells, and a scan of every one of them finds **0** e-mail
addresses and **0** research-key shapes. The exported media rows' `alt_text`
holds no email address and no brace.

The export's own statement about itself:

| `privacyNotes` field | value |
|---|---|
| `mediaCreditsContainingAnEmailAddress` | **0** |
| `privateObjectKeysExported` | **0** |
| `actorColumnsExported` | **0** |
| `aiGeneratedMedia` | 10 |

## THE HOST IS HEALTHY

The production health check reports **healthy — 0 FAIL, 0 WARN**:

| check | result |
|---|---|
| disk usage | PASS, 38% full |
| deploy drift | PASS, **5 artefacts in sync** |
| the Open Data export timer | PASS, armed, last run exited 0 |
| the public Open Data URLs | PASS, including the pinned build `b64b3d9e9599` |
| the backup | PASS, last SUCCESS 0h ago |
| the hindsight bind | PASS, loopback only |
| the web port | PASS, loopback only |

The API reports its own build:

```json
{"status":"ok","build":{"sha":"7316e72bd83771ae3518ae19e0797da4fd5678cd","shortSha":"7316e72","ref":"refs/heads/main"}}
```

## WHAT THE RECEIPT DOES NOT CLAIM

* **The apply's own report is the owner's account of the apply.** The
  `LIVE_MIGRATION_OK=1` line, the proof counts and the `+0` counts above
  are the owner's; everything else in this receipt was measured afterwards
  with read-only queries, from a separate connection.
* **The ledger row is not written.** It is owed, and it is the owner's
  write. Until it exists, `public.gus_migrations_applied` does not record
  this migration, and `scripts/check-live-ledger.py --live` will not see it.
* **This receipt does not claim the migration is the only way these rows
  could have reached that state.** It claims the state, the count, and that
  the same file, run against the pre-apply shape, reproduces it exactly.
* **The two draft-dish media rows are not in the export.** They serve
  `rougaille` and `po-boy`, which are not published, so the export never
  carried them and does not carry them now. The change to them is real on
  live and visible to the API; it is simply not part of the published
  bytes.
* **Rule 11 freezes the file.** The migration is applied, so
  `db/migrations/gus-259-vanguard-metadata-cleanup.sql` is frozen. A
  defect found after this apply is repaired by a new migration number, never
  by editing this one.
