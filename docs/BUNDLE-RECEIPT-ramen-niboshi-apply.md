# BUNDLE RECEIPT — ramen.depth.yaml (#618, digest `ce0e0337`): the niboshi correction, applied to live

**APPLIED TO LIVE AND VERIFIED.** This receipt records one correction
bundle — no migration, no schema change, four `dish_practice_notes` rows
updated in place, nothing inserted, nothing deleted — and the independent
read-back on the public site and API.

## 1. The artefact

| | |
|---|---|
| Artefact | `docs/bundles/ramen.depth.yaml` |
| sha256 | `ce0e03371b0fb5afc851f445808be5c7a9411be629a9b927ec7ffd95c3cc76b7` |
| Authorisation | PR #618, `approved-live` label + owner merge (merge commit `c0006ee7`, 2026-12-24 21:02 WITA) |
| Declared binding | `bundle:ce0e0337…` in `scripts/live-declared-changes.txt`: `dish_practice_notes +0 +0 +4`, `sources +0 +0 +0`, `dish_journey_beats +0 +0 +0`, `dish_culture_items +0 +0 +0` |
| Applied by | Hermes, 2026-12-25 ~09:34 WITA |

The file's sha256 was re-measured on `main` (`f76b8e5d`) before anything
was touched: it matches the digest in the work order and in the
declaration.

## 2. Backup

- `gustale-backup.service`: last timer run 2026-12-25 09:11 WITA,
  `Result=success`, `ExecMainStatus=0`.
- Independent rollback dump (read-only `pg_dump -Fc` over the loopback):
  - path: `/home/hermes/.hermes/cache/scratch/apply-20261225/pre-ramen-bundle-20261225.dump`
  - size: 5,036,777 bytes
  - sha256: `7e3fd2046d634caf4766ea73c5da5dccf8f78a1fd1d847e5cd6f6a4fc614f27e`

## 3. Dry run (twice, on a disposable copy — never on the production cluster)

The rehearsal ran on the agent-owned throwaway Postgres
(127.0.0.1:5544, PG 18.1, data directory under the session scratch), on a
fresh database `rehearsal` restored from the dump above through the
established shim/adapt path (postgis and uuid-ossp stand-ins; the 76
restore messages are all extension-tail stand-in errors, zero data
errors). The copy matched live's baseline: published 100, draft 1331,
archived 48; "dried sardine" present in the ramen practice notes.

Both dry runs (`scripts/gustale-import docs/bundles/ramen.depth.yaml
--db rehearsal`) exited 0 and printed the identical diff:

```
diff: dish_practice_notes +0 ~4 -0  (4 change(s))
  UPDATE … 98415598 (Yonezawa)           on (divergence_axes)
  UPDATE … 1bf5690d (Kitakata)           on (divergence_axes, what_changes)
  UPDATE … 6d2e212f (Niigata assari shoyu) on (divergence_axes, what_changes)
  UPDATE … e3c932cf (Tsubame sebura)     on (divergence_axes, what_changes)
```

Exactly the declared `+0 +0 +4` on `dish_practice_notes`, nothing else.

## 4. The apply

One apply against live `gustale` over the loopback, through the
sanctioned importer with all three guard signals
(`GUSTALE_LIVE_DB_ALLOW=1`, the exact `GUSTALE_LIVE_PURPOSE`, the
allowed-writer script), exit 0:

```
APPLIED: 4 change(s) in one transaction, and the ledger row was written.
```

Ledger: `gus_bundles_applied` carries
`ce0e03371b0fb5afc851f445808be5c7a9411be629a9b927ec7ffd95c3cc76b7`,
applied_at `2026-12-25 01:34:53 UTC`.

## 5. Independent read-back

- Live database: **0** ramen practice notes contain "sardine" in any
  reader-facing text field. The four corrected rows read (excerpt):
  - Kitakata: "…clear soy soup of pork bone, chicken bone and small dried fish (niboshi)."
  - Niigata assari shoyu: "…chicken-bone and small dried fish (niboshi) soup lightly seasoned with soy sauce."
  - Tsubame sebura: "…pork back fat in a soup of small dried fish (niboshi)…"
  - Yonezawa: divergence axis only; the prose never named sardine.
- API `https://api.gustale.com/api/dishes/ramen`: **0** occurrences of
  "dried sardine"; "small dried fish (niboshi)" present (7 matches).
- Public page `https://gustale.com/dishes/ramen` after the next
  `gustale-rebuild-web.timer` run (2026-12-25 09:41 WITA,
  `Result=success`): **0** occurrences of "dried sardine", "niboshi"
  present. The word is gone from the ramen page.

No other table was written; the declared deltas held exactly.
