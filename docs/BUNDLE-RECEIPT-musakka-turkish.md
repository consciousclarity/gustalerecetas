# BUNDLE RECEIPT — musakka-turkish.depth.yaml (#667, digest `44efab61`): the depth of the page, applied to live

**APPLIED TO LIVE AND VERIFIED.** Twelve rows inserted — three sources,
three journey beats, three culture items, three practice notes —
exactly the declared `+3 +3 +3 +3`, nothing updated, nothing deleted.

## 1. The artefact

| | |
|---|---|
| Artefact | `docs/bundles/musakka-turkish.depth.yaml` |
| sha256 | `44efab61f3237579ec57cfd5b442cce7fd636b1e64aa35b13eabd917dd00034c` |
| Authorisation | PR #667, `approved-live` label + owner merge (2026-12-29T09:57:08Z); owner directed the apply 2026-12-29, after `gus-268-turkish-musakka` |
| Declared binding | `bundle:44efab61…` in `scripts/live-declared-changes.txt`: `sources +3 +0 +0`, `dish_journey_beats +3 +0 +0`, `dish_culture_items +3 +0 +0`, `dish_practice_notes +3 +0 +0` |
| Applied by | Hermes, 2026-12-29 ~18:46 WITA, through `scripts/gustale-import` with all three guard signals (`GUSTALE_LIVE_DB_ALLOW=1`, `GUSTALE_LIVE_PURPOSE='scripts/gustale-import'`, allowed-writer script) |

## 2. Backup

- `gustale-backup.service`: last run 2026-12-29 09:13:08–09:24:59 WITA,
  `Result=success`, `ExecMainStatus=0` — before any write of this
  batch.
- Independent rollback dump (read-only `pg_dump -Fc` over the
  loopback): `backup-pre-musakka-bundle.dump`, 5,050,574 bytes, sha256
  `ef199ebe46b36aa8f60bcbaee96bed6af60d9666a106ce6d39afbaf1e602caa1`.

## 3. Dry run and rehearsal (disposable copy on the test Postgres)

- Fresh copy restored from the dump through the sanctioned shim/adapt
  path; the copy matched live exactly (120/120 public base tables,
  identical row counts; only the extension-owned `spatial_ref_sys`
  data absent, as always).
- Editorial-sameness catalogue rebuilt fresh from the live site
  (100 published intros) before the importer ran.
- Dry run on the copy: `dish_culture_items +3, dish_journey_beats +3,
  dish_practice_notes +3, sources +3 (12 change(s))` — exactly the
  declaration. Duplication check: 9 claims against 100 published
  intros, no collision.
- Rehearsal apply on the copy: `APPLIED: 12 change(s) in one
  transaction, and the ledger row was written.`
- Second apply on the copy: `NO-OP: the database already holds this
  bundle's state (0 change(s))`.

## 4. The apply

One apply against live `gustale` over the loopback, exit 0:

```
APPLIED: 12 change(s) in one transaction, and the ledger row was written.
```

Ledger: `gus_bundles_applied` carries exactly one row with
`44efab61f3237579ec57cfd5b442cce7fd636b1e64aa35b13eabd917dd00034c`,
applied_at `2026-12-29 10:46:20 UTC`.

Second apply on live: `NO-OP (0 change(s))` — no rows, no
edit_history row, no second ledger row.

## 5. Counts before and after

Exact `count(*)` snapshot of all 120 public base tables before and
after. The only differences:

- `sources` 1764 → 1767 (+3)
- `dish_journey_beats` 79 → 82 (+3)
- `dish_culture_items` 54 → 57 (+3)
- `dish_practice_notes` 734 → 737 (+3)
- `edit_history` 1845 → 1846 (the importer's own row, by design)
- `gus_bundles_applied` 43 → 44 (the importer's own ledger row, by
  design)

Exactly the declared `+3 +3 +3 +3`; nothing else changed.

## 6. Independent read-back

- Live database: the bundle's ledger row present exactly once.
- API `https://api.gustale.com/api/dishes/musakka-turkish`: HTTP 200,
  the new occasion culture item (`Afyonkarahisar`, the sünnet-daveti
  tradition) present.
- Public page `https://gustale.com/dishes/musakka-turkish`: HTTP 200;
  the rebuilt page follows the next `gustale-rebuild-web.timer` run.
- `GET https://api.gustale.com/health`: ok, build `5b3304d`.

No photo was touched; no migration or bundle file was edited.
