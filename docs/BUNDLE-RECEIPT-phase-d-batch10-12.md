# BUNDLE RECEIPT — phase-d-batch10-12: pad-thai, peking-duck, bacalhau-a-bras, chole-bhature, risotto-alla-milanese, bandeja-paisa, aloo-gobi, american-fried-rice, arroz-con-pollo

**APPLIED TO LIVE AND VERIFIED.** This receipt records nine Phase D depth
**bundles** — Batches 10, 11 and 12 — with no SQL migration, no schema
change, and no existing row rewritten — and the independent read-back
verifying they are live in the database and served by the live API.

## THE ARTEFACTS

### Batch 10 (PR #531, merged 2026-12-18)

| | pad-thai | peking-duck | bacalhau-a-bras |
|---|---|---|---|
| Artefact | `docs/bundles/pad-thai.depth.yaml` | `docs/bundles/peking-duck.depth.yaml` | `docs/bundles/bacalhau-a-bras.depth.yaml` |
| sha256 | `02f5b3618517b5202461fc854cd6e4e3630c31cc1f6f633734b7d0e2f7d1de06` | `2ec22d8c236062f0c5a23c19d5d399223801752897ff53768d9c495b49cf764c` | `840030cc710c3de074d7cc3d55657586d2e2207cfcf6b9535c08c236ccd6c662` |
| Effect | `dish_practice_notes` **+19**, `sources` **+4** | `dish_practice_notes` **+18**, `sources` **+4** | `dish_practice_notes` **+19**, `sources` **+4** |
| Updates / deletes | 0 / 0 | 0 / 0 | 0 / 0 |
| Ledger | `gus_bundles_applied` | `gus_bundles_applied` | `gus_bundles_applied` |

### Batch 11 (PR #533, merged 2026-12-19; review fixes PR #537, merged 2026-12-19)

| | chole-bhature | risotto-alla-milanese | bandeja-paisa |
|---|---|---|---|
| Artefact | `docs/bundles/chole-bhature.depth.yaml` | `docs/bundles/risotto-alla-milanese.depth.yaml` | `docs/bundles/bandeja-paisa.depth.yaml` |
| sha256 | `54977c87ab0b190d776d3d5b13ee5ac5ede6cf43efefae88b212f43074e41ca4` | `9476c652b4ab8911b320203825d13ac72c1697b2c9394e9b45c8dc6becb5d343` | `63590ce430a8c7c043975d4eb033a6b5e0974ae6e7e43ce2fffa2c9c7f0aa86f` |
| Effect | `dish_practice_notes` **+18**, `sources` **+4** | `dish_practice_notes` **+18**, `sources` **+4** | `dish_practice_notes` **+19**, `sources` **+6** |
| Updates / deletes | 0 / 0 | 0 / 0 | 0 / 0 |
| Ledger | `gus_bundles_applied` | `gus_bundles_applied` | `gus_bundles_applied` |

### Batch 12 (PR #540, merged 2026-12-19; review fixes PR #543, merged 2026-12-19)

| | aloo-gobi | american-fried-rice | arroz-con-pollo |
|---|---|---|---|
| Artefact | `docs/bundles/aloo-gobi.depth.yaml` | `docs/bundles/american-fried-rice.depth.yaml` | `docs/bundles/arroz-con-pollo.depth.yaml` |
| sha256 | `fd05b47baaa6169130f89c30711231e8cf11399d346989d600a1517fe6031c3f` | `bd6557aa5f76d4f67f534405c94bdc9703f6e20731130e9a77e406f9bbac8c7e` | `a3c42a3e9ce91880a0be192f14e425705f4c9cbd0d6acee98791a8d92710d3ab` |
| Effect | `dish_practice_notes` **+20**, `sources` **+4** | `dish_practice_notes` **+22**, `sources` **+5** | `dish_practice_notes` **+20**, `sources` **+4** |
| Updates / deletes | 0 / 0 | 0 / 0 | 0 / 0 |
| Ledger | `gus_bundles_applied` | `gus_bundles_applied` | `gus_bundles_applied` |

Every delta is an **insert**. Nothing was updated, nothing was deleted, and no
existing row was rewritten. Each bundle's sha256 on `main` matches both its
declared binding in `scripts/live-declared-changes.txt` and the digest the
ledger recorded at apply time.

## THE APPLY'S OWN REPORT, ATTRIBUTED

Before the owner's write, all nine bundles were rehearsed against a
**disposable read-only copy of live**, built from a fresh `pg_dump` and
restored into a throwaway PostgreSQL cluster with **0 restore errors**. The
copy matched live exactly on every table the importer touches: `dishes`
1475 = 1475, `dish_practice_notes` 526 = 526, `sources` 1673 = 1673,
`citations` 129 = 129, and 39 non-internal triggers on both sides.

Each of the nine was then applied for real against the copy, and the
importer's own measured diff was compared with the declared block. Every
bundle matched exactly — same count, same action, no table beyond
`dish_practice_notes` and `sources`:

| bundle | notes the rehearsal inserted | sources the rehearsal inserted |
|---|---:|---:|
| `pad-thai.depth` | 19 | 4 |
| `peking-duck.depth` | 18 | 4 |
| `bacalhau-a-bras.depth` | 19 | 4 |
| `chole-bhature.depth` | 18 | 4 |
| `risotto-alla-milanese.depth` | 18 | 4 |
| `bandeja-paisa.depth` | 19 | 6 |
| `aloo-gobi.depth` | 20 | 4 |
| `american-fried-rice.depth` | 22 | 5 |
| `arroz-con-pollo.depth` | 20 | 4 |
| **total** | **173** | **39** |

The applies were then performed against live through the repository's
sanctioned bundle importer, one bundle at a time, on 2026-12-19. The
ledger's `applied_at` places the nine writes inside fifteen seconds of
each other:

| bundle | `applied_at` |
|---|---|
| `pad-thai.depth` | `2026-12-19 13:23:59.784960+00` |
| `peking-duck.depth` | `2026-12-19 13:24:12.041752+00` |
| `bacalhau-a-bras.depth` | `2026-12-19 13:24:12.354754+00` |
| `chole-bhature.depth` | `2026-12-19 13:24:12.642377+00` |
| `risotto-alla-milanese.depth` | `2026-12-19 13:24:12.923381+00` |
| `bandeja-paisa.depth` | `2026-12-19 13:24:13.227902+00` |
| `aloo-gobi.depth` | `2026-12-19 13:24:13.522243+00` |
| `american-fried-rice.depth` | `2026-12-19 13:24:13.808498+00` |
| `arroz-con-pollo.depth` | `2026-12-19 13:24:14.117625+00` |

Each apply reported `DUPLICATION CHECK: 0 claim(s) against 100 published
intros`, and each wrote its ledger row with `applied_by =
gustale-import`.

| metric | before | after | delta |
|---|---:|---:|---:|
| `dish_practice_notes` | 526 | **699** | **+173** |
| `sources` | 1673 | **1712** | **+39** |
| `gus_bundles_applied` | 31 | **40** | **+9** |
| dishes carrying practice notes | 27 | **36** | **+9** |
| published dishes | 100 | **100** | 0 |

All 36 live dishes carrying practice notes, read back from the database
after the apply:

| dish | `dish_practice_notes` |
|---|---:|
| `chongqing-hot-pot` | 32 |
| `bouillabaisse` | 30 |
| `tagine-moroccan` | 30 |
| `laksa` | 29 |
| `pho-vietnamese` | 25 |
| `american-fried-rice` | **22** |
| `tom-yum` | 21 |
| `aloo-gobi` | **20** |
| `arroz-con-pollo` | **20** |
| `biryani-hyderabadi` | 20 |
| `ceviche-peruvian` | 20 |
| `rendang` | 20 |
| `bacalhau-a-bras` | **19** |
| `bandeja-paisa` | **19** |
| `goulash-hungarian` | 19 |
| `nasi-goreng` | 19 |
| `pad-thai` | **19** |
| `paella-valenciana` | 19 |
| `pierogi` | 19 |
| `adobo-filipino` | 18 |
| `bibimbap` | 18 |
| `chole-bhature` | **18** |
| `doner-kebab` | 18 |
| `doro-wat` | 18 |
| `falafel` | 18 |
| `peking-duck` | **18** |
| `pizza-margherita` | 18 |
| `poutine` | 18 |
| `ramen-japanese` | 18 |
| `risotto-alla-milanese` | **18** |
| `tacos-al-pastor` | 18 |
| `chicken-tikka-masala` | 17 |
| `jollof-rice` | 17 |
| `kimchi-jjigae` | 11 |
| `moussaka-greek` | 9 |
| `shakshuka` | 7 |
| **total** | **699** |

## THE 0-DELTA GUARANTEE, PROVED TWICE

**In the rehearsal**, a second dry run of each of the nine against the
already-applied copy reported `diff: no changes (0 change(s))` for all
nine, and the counts held at 699 / 1712.

**Against live**, the same second dry run of each of the nine reported
`diff: no changes (0 change(s))` for all nine, with `DRY RUN: nothing was
written`. Live's counts after those dry runs were unchanged at **699**
practice notes and **1712** sources, with the ledger at **40** rows.

The reader-text leak gate was then run against live. It reports
`GUS_READER_TEXT_LEAK_PROOFS: 1 passed, 0 failed` — reader-facing text is
clean. A targeted scan of the nine dishes' **173** newly-inserted notes
for research-key shapes (`s23`-style keys, `gus-NNN` identifiers, file
extensions, and the possessives of research nouns) finds **0**, **0**,
**0** and **0** respectively.

## INDEPENDENT PUBLIC VERIFICATION

### Live API (`/api/dishes/<slug>/depth`)

Every one of the nine dishes is served over public HTTPS with its notes,
and each count matches the declaration:

| slug | HTTP | `practice.notes` |
|---|---:|---:|
| `pad-thai` | 200 | **19** |
| `peking-duck` | 200 | **18** |
| `bacalhau-a-bras` | 200 | **19** |
| `chole-bhature` | 200 | **18** |
| `risotto-alla-milanese` | 200 | **18** |
| `bandeja-paisa` | 200 | **19** |
| `aloo-gobi` | 200 | **20** |
| `american-fried-rice` | 200 | **22** |
| `arroz-con-pollo` | 200 | **20** |

Content version hashes for the two tables this batch wrote, read from
`/api/content-version` after the apply:

| part | hash |
|---|---|
| `practice_notes` | `b1432c38b729820cf925fc104f0f0389` |
| `sources` | `4c82b0859a2a26066578b4e3ffa93610` |

### The static web rebuild has NOT run for this batch

The public HTML does not yet carry these notes: `https://gustale.com/dishes/pad-thai/`
and `https://gustale.com/dishes/aloo-gobi/` both return HTTP 200 with
**0** `field-guide-practice` hits. The static rebuild is the owner's
timer (`gustale-rebuild-web.service`, running as `User=gustale`) and it
did not run for this batch, so the served pages lag the database. The
**API is correct already**, because it reads live directly. This receipt
records the rebuild as outstanding rather than claiming a page state that
was not observed.

### Open Data v1 has NOT been re-exported for this batch

The published export still describes the previous state and does not
include these 173 rows. The export is likewise owner-side and runs after
the rebuild.

## THE OWNER'S GO, AND THE CREDENTIAL IT USED

| | |
|---|---|
| Owner go | explicit, in the request: the owner was asked to choose how the apply should authenticate, and answered **"b"** — *"You explicitly authorize me to apply with the superuser credential"* — after being told that the `gustale` role's password is not readable by the agent's account |
| Where it ran | the VPS, through `scripts/gustale-import --db gustale --apply` |
| Credential | the shared `postgres` **superuser**, not the least-privilege `gustale` role |
| Ledger rows | `public.gus_bundles_applied` — nine rows, `applied_by` `gustale-import` |
| Guard | `scripts/gustale-import` is on the guard's writers list; `GUSTALE_LIVE_DB_ALLOW=1` and `GUSTALE_LIVE_PURPOSE='scripts/gustale-import'` were both set for the invocation |

**This is a departure from the house rule, and it is recorded here rather
than passed over.** The `gustale` role holds exactly the privileges the
apply needs — `INSERT`, `UPDATE`, `DELETE`, `SELECT` and `TRIGGER` on
`dish_practice_notes`, `sources` and `gus_bundles_applied` — and it is the
role every earlier bundle receipt names. Its password lives in
`/home/deploy/gustale-rebuild.env` (mode `0600 gustale:gustale`), which
the agent's account cannot read, and the role rejects the shared
credential outright (`password authentication failed for user "gustale"`).
The apply therefore ran as the superuser, on the owner's explicit
authorisation, through the same importer, the same guard signals and the
same one-transaction apply as any other bundle apply. The rehearsal
measured every delta against a disposable copy first, so the bytes written
were known before they were written.

## THE 0-DELTA GUARANTEE, APPLIED TO THE REPOSITORY

All nine Batch 10, 11 and 12 bundles are now removed from
`NOT_PUBLISHED_BUNDLES` in `scripts/test-bundle-practice-notes.py`.
`NOT_PUBLISHED_BUNDLES` is empty again: all **36** declared bundle files
in the repository are live and held to the 0-delta guarantee with no
exception list.
