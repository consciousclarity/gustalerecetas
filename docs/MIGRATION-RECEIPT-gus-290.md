# Migration receipt: gus-290-about-texts-from-old-print

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-290-about-texts-from-old-print.sql`,
  sha256 `0d092e524b52e5c0cfa4c20d5bf9e6dc4504c7d94a567bb214c8217b1211010a`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt` (`sources +32`,
  `citations +34`, `description_sentences +0`, `dishes +0`), and the
  ledger row on live.
- Authorisation: PR #710, the owner's `approved-live` label, merged
  2026-12-30T12:22:38Z; the owner's standing rule of 2026-12-30 says that a
  merged, green-deploy `approved-live` pull request is applied by the agent
  without a further message, and the CI run for this merge commit
  (`1c16e0a6`) concluded `success` before the apply began.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.
- This is link 2 of the two-link chain in PR #710; it was applied second,
  after gus-289, as the pull request orders them. Its rehearsal copy was
  taken from live AFTER gus-289 had landed, so it rehearsed against the
  state this link would actually find. As the pull request states, two of
  the sources it cites (De Locomotief, 1876 and 1878) were already live
  from gus-279, so the measured delta is `sources +32`, which is exactly
  what the declaration binds.

## Backup

- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-290.dump` (`pg_dump -Fc`, 5,183,519 bytes, sha256
  `46fe73cd80b9771bdcb62126b404744970d7d67fde1b3d1fc67d9c3ef6647d3b`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-290_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-290: 74 change(s) landed this run`,
  `GUS290_ABOUT_TEXTS_FROM_OLD_PRINT_PROOFS: 3 passed, 0 failed` — the
  notices the pull request states. Measured on the copy: `sources` +32,
  `citations` +34, `description_sentences` and `dishes` unmoved, every
  other table unmoved.
- Run 2 (idempotence, same copy): `gus-290: 0 change(s) landed this run`,
  proofs 3 passed / 0 failed, and no row count moved.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-290: 74 change(s) landed this run`,
  `GUS290_ABOUT_TEXTS_FROM_OLD_PRINT_PROOFS: 3 passed, 0 failed`,
  `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `citations` 238 → 272 (+34); `sources` 1967 → 1999 (+32);
  `description_sentences` and `dishes` unmoved. Every other table
  unmoved. Measured == declared.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-290-about-texts-from-old-print`, applied_by
  `Hermes`, sha256 as above, note
  `receipt docs/MIGRATION-RECEIPT-gus-290.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- API, immediately after the apply: `GET /api/dishes/mole-poblano`
  carries "The chocolate came late" and `GET /api/dishes/sushi` carries
  "gestures of a sorcerer" — the two strings the pull request names.
- Public pages after the rebuild tick: the timer ticked at
  2026-12-30 21:00:01 WITA, the unit went inactive at 21:03:00 with
  `Result=success`, `ExecMainStatus=0` — a new run, distinguished from
  the previous one by its start timestamp (the previous run started
  20:30:01, so its build snapshot predates this apply's write). After the tick, the served
  page `https://gustale.com/dishes/mole-poblano` carries "The chocolate
  came late" and `https://gustale.com/dishes/sushi` carries "gestures of
  a sorcerer" — the two strings the pull request names, read over public
  HTTPS.

## Teardown

- This job's own rehearsal copy `gus-290_dry` on 127.0.0.1:5544 was
  dropped by its exact name after the apply was verified (port asserted
  on the same connection: 5544). The post-drop database list shows only
  `postgres`, `template0`, `template1`. Nothing else was dropped.
