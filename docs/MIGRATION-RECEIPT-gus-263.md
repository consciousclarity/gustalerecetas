# Migration receipt: gus-263-wrong-first-lines

Applied 2026-12-26 (UTC), verified on a separate read-only connection
the same day.

## The artefact

- Migration: `db/migrations/gus-263-wrong-first-lines.sql`, sha256
  `def44c440bed6d8c039f3259d466ea508b0b80cf9d30fffad269db07545b6354`.
  The digest agrees in three places: the file on `main`, the
  declaration binding in `scripts/live-declared-changes.txt`, and the
  ledger row on live.
- Authorisation: PR #632, owner's `approved-live` label, merged
  2026-12-25T08:46:53Z (merge commit `85767624`); the owner then
  directed the apply ("Apply #632, with the same steps as #630",
  re-confirmed 2026-12-26).
- Pre-apply check: the Delhi High Court butter-chicken case (Rupa
  Gujral & Ors v Daryaganj Hospitality) was re-checked on 2026-12-26 —
  no ruling; the case remains pending, so the hedged wording shipped by
  this migration is still the correct one.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), shared `postgres` superuser (the docker gate
  is unavailable to the agent's account).
  **The owner did NOT name the superuser for this migration.** His
  direction was "Apply #632, with the same steps as #630", which names
  the STEPS — the backup, the dry runs, the single transaction, the
  ledger row, the receipt, the production check — and the credential was
  carried over from #630's precedent instead of being asked for. That
  carry-over is recorded here because the earlier wording of this line
  read as though the credential had been authorised, and it had not
  been: "same steps as before" does not carry the credential. See Rule 1
  in `docs/RULES.md`.

## Backup

- `pg_dump -Fc`, read-only, taken before any write on 2026-12-26:
  `pre-gus263-20261226-145945.dump` (5,805,993 bytes, sha256
  `396f176d54bb9bc0…`).

## Rehearsal

- Restore of the fresh dump into a disposable database on the test
  Postgres cluster. One benign restore notice: `SET transaction_timeout`
  is unknown to the test server's older major version (the dump tools
  are newer); it affects only that SET statement, no data. The copy
  matched live exactly on all seven checked tables (dishes 1479,
  dish_names 2909, description_sentences 340, dish_dish_techniques 185,
  description_sentence_translations 2583, dish_practice_notes 734,
  gus_migrations_applied 88; published 100).
- Run 1 (fresh copy): `gus-263: 10 change(s) landed this run`,
  `GUS263_WRONG_FIRST_LINES_PROOFS: 7 passed, 0 failed`.
- Runs 2 and 3 (idempotence): 0 changes, proofs 7/7.
- These match the declaration exactly (description_sentences +2 net;
  dishes +0, dish_dish_techniques +0, description_sentence_translations
  +0).
- The rehearsal database was dropped after the apply; the test cluster
  holds only its stock databases again.

## Apply

- One transaction over loopback psql on 2026-12-26. COMMIT.
  `gus-263: 10 change(s) landed this run`, proofs 7/7 — identical to
  the rehearsal.

## Ledger

- `gus_migrations_applied`: `gus-263-wrong-first-lines`, sha256
  `def44c440bed…`, `applied_by='Hermes'`, applied_at 2026-12-26
  15:01:26 UTC, note naming PR #632, the loopback path, the credential
  and the owner's direction. Verified in both directions.
  **The note's own words are "credential: shared postgres superuser,
  owner-authorised".** The apply was directed, but the superuser was not
  separately named for this migration, so "owner-authorised" overstates
  what the owner said. The ledger row is a live row and is not edited
  here; this receipt records the difference.

  **Was the superuser NEEDED? No — the house writer role would have been
  enough.** This was measured, not assumed, on 2026-12-31:

  - the migration writes only DATA. It touches `description_sentences`,
    `dishes` and `dish_dish_techniques` — `UPDATE`, `INSERT` and
    `DELETE` on the first two and `UPDATE` on the third — and creates
    its own TEMP tables. It alters no table, creates no index, changes
    no column type, and writes no extension.
  - on live, the `gustale` writer role holds SELECT, INSERT, UPDATE,
    DELETE, TRUNCATE, REFERENCES and TRIGGER on `description_sentences`
    and `dishes`, the same on `dish_dish_techniques`, and TEMP on the
    database. It is a member of no role, and it owns neither table.
  - REHEARSED, on a copy of live with live's own grants for `gustale`
    replayed on it: the migration's own bytes, run as `gustale`, landed
    **5 change(s)** and cleared every sentence guard. It then stopped on
    a DATA check of its own — "P3: a derived description column
    disagrees with its sentences" — because a later migration rewrote
    the derived columns after this one landed, so the copy no longer
    holds the state this migration expects.
  - the SAME bytes on the SAME copy, as the superuser, stopped on the
    SAME guard with the SAME message. So what stopped it was the
    migration's own precondition, not the privilege.

  So the superuser was a credential that was neither asked for nor
  needed: the least-privilege role could do this work. Rule 1b is what
  makes that a rule and not a habit — and this receipt is the first
  case where the habit was measured and found wanting.

## Independent read-back (separate read-only connection)

All seven dishes checked on live:

- **butter-chicken** — the About now says the dish comes from the Moti
  Mahal restaurants, that the Gujral and Jaggi families each claim it,
  and that the question has been before the Delhi High Court since 2024
  (hedged, not asserted). The trailing `[Source: Wikipedia …]` sentence
  is gone (0 remaining); the derived `short_description` /
  `long_description` columns were re-rendered from the new sentences.
- **pizza-margherita** — `origin_date_earliest`/`origin_date_latest`
  are NULL; the 1889 naming is no longer stated as fact.
- **vindaloo** — first line now reads "A Goan curry of Portuguese
  origin" (century wording corrected).
- **poutine** — `origin_date_earliest`=1957, `origin_date_latest`=1972.
- **chicken-tikka-masala** — origin story no longer stated as settled.
- **rawon** — the keluak poison warning sentence is present (1 row).
- **peking-duck** — technique link is now `roasting` (was `frying`).

Published dishes: still 100.

## Outstanding

- The static rebuild is timer-driven: the served pages pick the new
  first lines up on the rebuild timer's next tick; they were not
  force-rebuilt. The Open Data export republishes on its own timer.
- The dish-level citation on rawon still quotes the pre-edit short
  description in its `claim_text` — deliberately untouched, as named in
  PR #632.
