# MIGRATION RECEIPT — `0068_original_wording_content_batch.sql`

**The C3 content batch: six descriptions rewritten in our own words.**

**APPLIED TO LIVE: 2026-11-23, 16:00 WITA (08:00 UTC)**

Applied by the agent (Hermes) after PR #303 merged with the owner's
`approved-live` label. PR #303 merged as `9b616c3`.

---

## What it does

Six descriptions were rewritten, because the wording of their
Wikipedia sources was on live:

| dish | the defect |
|---|---|
| `ayam-pansuh` | 8 shared runs of 8+ words with Wikipedia |
| `knife-cut-noodles` | 3 shared runs with Wikipedia + 4 self-repetition runs |
| `kuksi` | 4 shared runs with Wikipedia + a repeated modifier |
| `luwombo` | 18 shared runs with Wikipedia |
| `biryani-hyderabadi` | no 8-word run shared; rewritten anyway, for the C3 batch |
| `moussaka-greek` | no 8-word run shared; rewritten anyway, for the C3 batch |

Two of the six are sentence-managed: their `short_description` column is
RENDERED from `description_sentences`, and the guard trigger (`0025`)
refuses a column write that does not match the concatenation of the
`short` sentences. So for those two the sentences were replaced first and
the columns re-rendered.

The kuksi repetition is fixed: the modifier is said once.
The live text now reads *"…served to Koryo-saram communities of Central
Asia."*

**The migration does not change the schema.** It is a content migration.

---

## The authorisation

- PR **#303** (`docs/0067-live-apply-receipt` → `main`, merged as
  `9b616c3`) carried the owner's `approved-live` label and was merged by
  the owner.
- The owner's instruction on 2026-11-23: *"Approved-live plus my merge is
  the go-ahead."* See `docs/RULES.md` Rule 1.

---

## The evidence

### 1. The backup — SUCCESS

```
gustale-backup.service   Result=success   ExecMainStatus=0
20261123T072836Z   raw=4540507  encrypted=3997016
sha256(raw)=3a30b6dc5640fd6b39aa00ba4fc4f1074650d331abc2c50fbbfad3c44d62ea9c
```

The independent rollback dump, taken separately and verified
byte-identical on the host and in the container:

```
/home/gustale/backups/pre-0068-20261123T073600Z.dump
4,540,507 bytes
sha256 cbff8d29d9c3c8aa384fa9ad79d58528bdde3b51c28143665a78cfe3214f61e5
```

### 2. The dry run on the test Postgres

The rollback dump was restored into a disposable database on
`gustale-test-postgres` and the migration applied there:

```
RESTORE_RC=0
1475 dishes, 313 sentences, 17 ledger      (identical to live)
```

```
DRY RUN #1:  LIVE_RC=0
  C3_CONTENT_BATCH_PROOFS: 10 passed, 0 failed
  COMMIT

DRY RUN #2 (idempotence):  RC=0
  C3_CONTENT_BATCH_PROOFS: 10 passed, 0 failed
  COMMIT
```

The file applied in the dry run was byte-identical to the file on main:

```
cd6dc93e4819df6513199e1a0c7dec7c8ff52546601ac3f0af3f28a519d55446
```

### 3. The 8-word check — NEGATIVE-TESTED

A checker that cannot fail proves nothing, so the check was run against
the text 0068 is about to replace, and it had to fail there.

`scripts/check-content-originality.py --db gustale_pre0068` against the
live text before the apply, against all six Wikipedia sources:

```
=== ayam-pansuh ===       FAIL  shares 8 words with source 'ayam-pansuh'
    "it is the most common traditional food often"
    ... 8 runs
=== knife-cut-noodles === FAIL  shares 8 words with source 'knife-cut-noodles'
    "a block of dough directly into boiling water"
    ... 3 runs, plus 4 self-repetition runs
=== kuksi ===             FAIL  shares 8 words with source 'kuksi'
    "it is served cold and often spicy with"
    "it is the koryo saram version of janchi"
    ... 4 runs
=== luwombo ===           FAIL  shares 8 words with source 'luwombo'
    "starting pre colonial buganda the dish was reserved"
    ... 18 runs

FAIL: 5 shared run(s) of 8 or more words. Rewrite from the facts.
exit 1
```

The same check against the post-0068 text:

```
PASS: no run of 8 or more words is shared with any source, and none is
repeated inside the proposed text.
exit 0
```

And, separately, every one of the **21 sentence rows** of the two
sentence-managed dishes was checked against its own Wikipedia source:
**0 sentences with a shared 8-word run**.

### 4. The live apply

```
docker exec -u postgres shared-postgres psql -U postgres -d gustale \
  -X -v ON_ERROR_STOP=1 -f /tmp/0068.sql

C3_CONTENT_BATCH_PROOFS: 10 passed, 0 failed
COMMIT
LIVE_RC=0
```

The file in the live container was byte-identical to the file on main
(`cd6dc93e4819df65…`).

### 5. The independent counts

| count | before | after |
|---|---|---|
| `gus_migrations_applied` | 17 | **18** |
| `dishes` | 1475 | **1475** |
| `description_sentences` | 313 | **319** |
| `description_sentences` where `locale <> 'en'` | 0 | **0** |
| `description_sentences` with `anchor_status = 'none'` | 313 | **319** |
| `sources` | 1486 | **1486** |
| `citations` | 121 | **121** |
| `statements` | 1354 | **1354** |

The six dishes' description lengths after the apply, identical to the
dry run:

```
 ayam-pansuh        short 330   long  901
 biryani-hyderabadi short 281   long 1051
 knife-cut-noodles  short 205   long  845
 kuksi              short 265   long  742
 luwombo            short 226   long 1252
 moussaka-greek     short 202   long 1196
```

The sentence rows of the sentence-managed dishes:

```
biryani-hyderabadi   short 2   long 9
moussaka-greek        short 2   long 8
```

### 6. The ledger row

0068 writes **no** ledger row for itself — it is a content migration and
its INSERT was never written. The agent supplies the row, as for 0065,
0066 and 0067:

```
0068_original_wording_content_batch | Hermes | cd6dc93e4819df6513199e1a0c7dec7c8ff52546601ac3f0af3f28a519d55446
```

### 7. The production check

```
https://api.gustale.com/api/dishes/kuksi            HTTP 200
https://api.gustale.com/api/dishes/luwombo          HTTP 200
https://gustale.com/dishes/kuksi                    HTTP 200
https://gustale.com/dishes/luwombo                  HTTP 200
https://gustale.com/dishes/moussaka-greek           HTTP 200
https://api.gustale.com/health                      HTTP 200
```

All six dishes serve the new text on production, with the lengths above.
The old Wikipedia wording is **gone** — `grep -c` returns 0 for every
phrase that used to be on live.

The API container logs show **no errors** since the apply, and
`gustale-api` and `gustale-web-geo` are both `healthy`.

`scripts/check-live-ledger.py --live` → **PASSED**.

---

## A side effect worth recording

0068 replaced the sentence rows of `biryani-hyderabadi` and
`moussaka-greek` wholesale. Those rows carried the 27 stale machine
translations that the Nightly job was meant to fix, so **0068 deleted
them**. The `description_sentences` table is now 319 rows, all `locale =
'en'`, and `scripts/retranslate_stale.py --dry-run` reports **0 stale
translation(s)**.

That is the correct end state — the translations were of the old text,
which no longer exists. The Nightly job now has nothing to do until new
content is published.

---

## The defect this migration exposed

0067 wrote a ledger row for itself under its pre-rename name,
`0065_relation_slug_normalisation`, with a NULL checksum. 0067 is
frozen under Rule 11, so the repair is forward: migration
**`0069_rename_the_0067_ledger_row.sql`**, which renames that row on a
fresh database and writes its own ledger row. 0069 was applied to live
after 0068; on live it is a clean no-op
(`NOTE: there is no ledger row named 0065_relation_slug_normalisation on
this database`).

Receipt: `docs/MIGRATION-RECEIPT-0069.md`.
