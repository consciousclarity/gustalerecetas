# Migration receipt: gus-291-four-dishes-from-israel-drafts

Applied 2026-12-31 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-291-four-dishes-from-israel-drafts.sql`,
  sha256 `f0102bc2d5ab0d39c93a6ed474605047456c673209cc5569058a821e5a63fc4a`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt` (`dishes +4`,
  `dish_names +13`, `description_sentences +74`, `dish_dish_families +4`,
  `dish_dish_cuisines +4`, `dish_dish_courses +4`,
  `dish_dish_techniques +4`, `ingredients +19`, `dish_ingredients +39`,
  `sources +16`, `citations +16`, `dish_place_associations +4`,
  `association_sources +4`), and the ledger row on live.
- Authorisation: PR #714, the owner's `approved-live` label, merged
  2026-12-31T00:32:52Z; the owner's standing rule of 2026-12-30 says that a
  merged, green-deploy `approved-live` pull request is applied by the agent
  without a further message, and the CI run for this merge commit
  (`3816417b`) concluded `success` before the apply began.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-291.dump` (`pg_dump -Fc`, 5,192,174 bytes, sha256
  `2dad7ed36ea6e9ca3577beb6ff3a53dce6c1212646a409b72fb87b898d481270`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-291_dry`, restored from the plain dump taken for this
  apply, with **zero restore errors**; every public base table with an
  identical row count to live.
- Run 1 (fresh copy): `gus-291: 19 ingredient(s) added to the catalogue,
  13 found there`, `gus-291: 205 row(s) landed this run`,
  `GUS291_FOUR_DISHES_FROM_ISRAEL_PROOFS: 4 passed, 0 failed` — the
  notices the pull request states. Measured on the copy: exactly the 13
  declared tables moved, every other table unmoved.
- Run 2 (idempotence, same copy): `gus-291: the four dishes are here
  already; nothing is written over them`, `gus-291: 0 row(s) landed this
  run`, proofs 4 passed / 0 failed, and no row count moved.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-291: 19 ingredient(s) added to the catalogue, 13 found there`,
  `gus-291: 205 row(s) landed this run`,
  `GUS291_FOUR_DISHES_FROM_ISRAEL_PROOFS: 4 passed, 0 failed`.

## Counts before and after (live, separate read-only connection)

- `dishes` 1483 → 1487 (+4); `dish_names` 2907 → 2920 (+13);
  `description_sentences` 406 → 480 (+74); `dish_dish_families`
  1451 → 1455 (+4); `dish_dish_cuisines` 1464 → 1468 (+4);
  `dish_dish_courses` 120 → 124 (+4); `dish_dish_techniques`
  173 → 177 (+4); `ingredients` 92 → 111 (+19); `dish_ingredients`
  113 → 152 (+39); `sources` 1999 → 2015 (+16); `citations`
  272 → 288 (+16); `dish_place_associations` 2809 → 2813 (+4);
  `association_sources` 122 → 126 (+4). Every other table unmoved.
  Measured == declared.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-291-four-dishes-from-israel-drafts`, applied_by
  `Hermes`, sha256 as above, note
  `receipt docs/MIGRATION-RECEIPT-gus-291.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED** (142 checks OK).

## Production check

- API, immediately after the apply: `GET /api/dishes/ptitim`,
  `GET /api/dishes/sabich`, `GET /api/dishes/jerusalem-mixed-grill` and
  `GET /api/dishes/ziva` all answer **404** — the four dishes are drafts,
  and the pull request's production check is that they stay invisible
  until published in the admin.
- Public pages after the rebuild tick: the timer ticked at
  2026-12-31 09:11:29 WITA, the unit went inactive at 09:14:25 with
  `Result=success` — a new run, distinguished from the previous one by
  its start timestamp (the previous run started 08:41:25, so its build
  snapshot predates this apply's write). After the tick, the served
  pages `https://gustale.com/dishes/ptitim`,
  `https://gustale.com/dishes/sabich`,
  `https://gustale.com/dishes/jerusalem-mixed-grill` and
  `https://gustale.com/dishes/ziva` all answer **404**, and none of the
  four slugs appears in the served English sitemap (271 URLs) — the
  drafts are invisible to readers, as the pull request requires.

## Teardown

- This job's own rehearsal copy `gus-291_dry` on 127.0.0.1:5544 was
  dropped by its exact name after the apply was verified and the
  production check was complete (port asserted on the same connection:
  5544). The post-drop database list shows only `postgres`,
  `template0`, `template1`. Nothing else was dropped.
