# Migration receipt — `gus-251-chongqing-hot-pot-scope-note-reader-text`

The migration that replaces the **research furniture** in
`chongqing-hot-pot`'s journey-beat scope note with the reader-grade
attribution a diner can act on.

| | |
|---|---|
| **Migration** | `db/migrations/gus-251-chongqing-hot-pot-scope-note-reader-text.sql` |
| **File SHA-256** | `5c713008388fbb8e8c7e7817cc6c9b4637cc45fef019987bf5a89fa526b3c80d` |
| **Bound as** | `5c713008388fbb8e8c7e7817cc6c9b4637cc45fef019987bf5a89fa526b3c80d` in `scripts/live-declared-changes.txt` |
| **Declared delta** | `dish_journey_beats +0` |
| **Dish** | `chongqing-hot-pot` |
| **Carried by** | PR #404 (merged to `main` as `dd4eeb7`), which carried PR #403's content forward — see "Why this migration was numbered 251" below |
| **Approved by** | owner `approved-live` label on PR #404, plus an explicit go for this apply |
| **Where it ran** | the VPS, through `scripts/apply-migration-live.sh` |
| **Ledger row** | `public.gus_migrations_applied` — `gus-251-chongqing-hot-pot-scope-note-reader-text`, `applied_by` `Hermes`, sha as above |

## The change

**One row's text rewritten. No rows added, no rows deleted, no rows moved.**

`chongqing-hot-pot` carries a journey beat whose scope note was written for
the research pipeline rather than for the reader. It quoted three internal
source keys:

- `(s23)` — a capture file's identifier
- `(s09)` — a capture file's identifier
- `s08` — a capture file's identifier

A reader on `gustale.com` cannot look up `s08`. They can look up *Chongqing's
culture commission*, or *National Geographic*, or *Technium* — so that is what
the scope note now says. The `+0` delta is the honest shape of the change:
the row was always there; only its wording changed.

## Why this migration was numbered 251

PR #398 carried the same fix under the number **250**. It collided with the
phở migration `gus-250-pho-vietnamese-seeded-journey-beats.sql`, which was
already applied to live on 2026-12-04. PR #398 was closed as superseded and
the work re-cut off `main` as **gus-251** in PR #403.

PR #403 was then merged forward by PR #404 — the owner merged #404 directly,
having first verified that it was a strict superset of all eight commits in
#403. The content of #403 is therefore on `main` byte-identically; the
*migration number* is 251 and the file is the one named above.

**The proof that the content is intact** (not the history, which squash-merges
rewrite): diffing `main` against the #403 branch, excluding the files #404
added and the shared declaration file, yields **zero** differing paths.

## Verified, independently

The migration's own proofs are not verification. Fresh queries, before and
after:

| | before | after |
|---|---|---|
| the Chongqing rows carrying a research key | **1** | **0** |
| `dish_journey_beats` (total) | 65 | 65 |

The scope note as it now stands in live — beat 3, *"The wharf pots of the late
Qing"*:

> The start is disputed: accounts name Luzhou, Zigong and a slaughterhouse
> (Technium, 2022); the Daoguang date lacks support (National Geography,
> 2014); a fifth date comes from Chongqing's culture commission (2024).

All nine of the dish's beats were read back after the apply, and none of
them carries a research key.

The key count was read with a predicate on the *shape* of a research key —
`\(s[0-9]{2}\)` or a bare `s[0-9]{2}` — not on a list of the three known
strings, so a leak under a different identifier would also have been caught.

**At the API**, not only in the database:

```
GET https://api.gustale.com/api/compare?a=chongqing-hot-pot&b=laksa
  -> HTTP 200, 33,600 bytes
  the research keys in the payload: NONE
  '(s23)' absent   '(s09)' absent   's08' absent
  'Technium' present   'National Geography' present   'culture commission' present
```

The reader-grade attributions are present, and the three keys are not.

## The ledger row

The gate `scripts/apply-migration-live.sh` applies the migration and verifies
the declared counts. It does **not** write the ledger row — that is the apply
*procedure*'s job, by the owner's standing rule (*"a migration file NEVER
writes `public.gus_migrations_applied`; the apply procedure writes the row
with the file's sha256"*). The row was written with the sha256 of the file
**as it was applied**, read back off the VPS before the write.

```
name       | gus-251-chongqing-hot-pot-scope-note-reader-text
applied_at | 2026-12-04 10:19:08.42279+00
applied_by | Hermes
sha256     | 5c713008388fbb8e8c7e7817cc6c9b4637cc45fef019987bf5a89fa526b3c80d
```

After the write, `scripts/check-live-ledger.py --live` was run against live:

```
PASSED -- every migration file has exactly one ledger row with the same
number and checksum, and every ledger row has exactly one migration file.
```

That check is **bidirectional** by design: a ledger missing a row passes a
row→file check that only asks "does every recorded row have a file", and a
stale row passes a file→row check that only asks "does every file have a
row". Both directions are required, and both now hold with gus-251 present.

## The gate's own verdict

```
IDENTICAL: every table count except the declared ones is unchanged
GATE_RC=0
```

The declared delta was `dish_journey_beats +0`, and the count did not change.

## Reproducing this receipt

```
ssh -i ~/.ssh/gustale-cd/id_ed25519 root@62.72.7.218 \
  "docker exec -u postgres shared-postgres psql -U postgres -d gustale -t -A -c \
   \"SELECT count(*) FROM public.dish_journey_beats b JOIN public.dishes d ON d.id=b.dish_id \
    WHERE d.slug='chongqing-hot-pot' AND (b.scope_note ~ '\\\\(s[0-9]{2}\\\\)|\\\\bs[0-9]{2}\\\\b')\""

GUSTALE_SSH_KEY=$HOME/.ssh/gustale-cd/id_ed25519 \
  python3 scripts/check-live-ledger.py --live
```

The first must print `0`. The second must print `PASSED`.
