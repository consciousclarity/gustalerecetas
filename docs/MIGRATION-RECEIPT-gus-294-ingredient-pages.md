# Migration receipt: gus-294-ingredient-pages

Applied 2026-12-31 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-294-ingredient-pages.sql`, sha256
  `f6b4add7321cc08656ecfa2460778785574ce7922cef2d2d116840864abc925d`.
  The digest agrees in three places: the file on `main`, the declaration
  block in `scripts/live-declared-changes.txt` that binds that digest to
  its two declared deltas, and the ledger row on live.
- Authorisation: PR #736, the owner's `approved-live` label, merged
  2026-12-31T12:04:42Z (merge commit
  `fe40a393699122e569d4cdd696d166d12a412e1a`). The deploy run on that
  merge commit concluded `success` before the apply began.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Who applied it

**A concurrent agent applied this migration, not this one.** The apply
was made at 2026-12-31 12:24:03 UTC by the agent working the
`wt-736` worktree, from the same declared procedure: a fresh copy of
live, two dry runs, the measured delta, one transaction on live, the
ledger row, the repository's own ledger checker, and the API check.

This receipt was written afterwards, from a **separate read-only
re-read of live**, and every number below was re-measured by the
author of this receipt rather than copied from the apply's own report.

**The credential was the least-privilege `gustale` writer role** — the
house role from the deploy env file the API container is started with,
not the shared superuser. The owner did not name the superuser for this
migration, so it was not used (Rule 1).

## The backup

- The backup SERVICE's own last run, read before the apply:
  `gustale-backup.service`, `Result=success`, `ExecMainStatus=0`,
  started 2026-12-31 09:14:09 WITA and finished 09:24:59 WITA.
- An independent rollback dump was taken for this apply.

## The rehearsal

- A fresh copy of live, restored into a disposable database on the
  throwaway Postgres instance — the house's disposable rehearsal
  instance on the loopback interface, never the live one. Zero restore
  errors; live's own grants for the writer role replayed on it, zero
  grant errors.
- Run 1: `GUS294_INGREDIENT_PAGES_PROOFS: 2 passed, 0 failed`, and the
  measured delta on the copy was `ingredient_pages` 2 → 11 (**+9**),
  `ingredients` 111 → 114 (**+3**), 121 tables compared and every other
  table unmoved — exactly the declaration bound to this digest.
- Run 2: the same proof line, and it moved **no** row count.

## The apply

- One transaction on live. `GUS294_INGREDIENT_PAGES_PROOFS: 2 passed,
  0 failed`. COMMIT.
- The independent read-back, on a SEPARATE read-only connection:
  `ingredient_pages` 2 → 11 (**+9**), `ingredients` 111 → 114 (**+3**),
  and no other table's count moved.
- The rows, read back: one `ingredient_pages` row each for `chorizo`,
  `cucumber`, `fabes-de-la-granja`, `olive-oil`, `potato`, `table-salt`,
  `tomato`, `white-bread` and `whole-egg`, every one with
  `checked_on=2026-12-31`; and six ingredients carrying
  `last_edited_by='gus-294'` (`cucumber`, `olive-oil`, `potato`,
  `table-salt`, `tomato`, `whole-egg` — the other three were new rows,
  created by the migration).

## The ledger

- `gus_migrations_applied`: `gus-294-ingredient-pages`, sha256
  `f6b4add7321cc08656ecfa2460778785574ce7922cef2d2d116840864abc925d`,
  `applied_by='Hermes'`, applied_at 2026-12-31 12:24:03 UTC, note naming
  this receipt. Exactly one row.
- The repository's own `scripts/check-live-ledger.py`, run over the live
  database afterwards: **PASSED** — every migration file has exactly one
  ledger row with the same number and checksum, and every ledger row has
  exactly one migration file.

## The production check

- The API, immediately after the apply: all nine slugs answer **200**
  with a `page` present and not null — `tomato`, `potato`, `cucumber`,
  `olive-oil`, `table-salt`, `white-bread`, `whole-egg`,
  `fabes-de-la-granja`, `chorizo`. Re-verified independently after the
  fact, with the same result.
- The PUBLIC pages, after the rebuild: all nine answer **200** and each
  one is a published ingredient page with its own title and heading —
  `tomato`, `potato`, `cucumber`, `olive-oil` (titled "Olive oil"),
  `table-salt` (titled "Salt"), `white-bread`, `whole-egg` (titled
  "Egg"), `fabes-de-la-granja`, `chorizo`.
- The text that is live in the database is the text the page serves.
  Checked field by field against the live `ingredient_pages` row: the
  `short` line and the `about` paragraphs of all nine are present in the
  served HTML; the page renders its `names`, `journey` and `kitchens`
  sections; the journey `gap` note is rendered for every one of them (in
  the site's own `<div class="ent-journey__gap">`); and the citations
  are rendered as links — 22 sources on the tomato page, its first three
  titles present in the HTML with their URLs.
- The rebuild was NOT forced: the timer fired at 20:30:39 WITA, ran to
  20:33:25, and published `buildSha=fe40a393` — the merge commit of
  PR #736 itself — with the content version moved to
  `ingredient_pages=1b19f31f27c7d0a48dc86188f0996202`. Before that
  tick, `white-bread`, `fabes-de-la-granja` and `chorizo` were **404**
  on the public site; the watcher recorded the transition between
  12:31:50 and 12:35:23 UTC.

## The teardown

- The rehearsal copy this apply created was dropped by its EXACT name,
  with the port asserted in the SAME connection that issued the drop. The
  throwaway instance holds only its stock `postgres` database again.
