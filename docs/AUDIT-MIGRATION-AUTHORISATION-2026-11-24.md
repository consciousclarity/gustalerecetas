# Audit — migration and ledger changes since 2026-11-22

**2026-11-24.** Written after the owner asked for a list of every
migration or ledger change made without both the `approved-live` label
and the owner's merge, from 2026-11-22 onward.

**The rule being audited:** `docs/RULES.md` Rule 1 — the gate is the
`approved-live` label **plus** the owner's merge. Both are required,
and neither can be produced by the agent. The label is owner-only.

**The evidence.** For every row below:

- the **apply time** is read from the LIVE ledger
  (`public.gus_migrations_applied.applied_at`), not from a receipt;
- the **label time** and the **merge time** are read from the PR's
  GitHub timeline (`labeled` and `merged` events), not from the PR's
  current label list — a label added *after* a merge still shows on the
  PR today, so the current label list cannot answer the question.

---

## The list

Six migrations reached the live database from 2026-11-22 onward.

| migration | applied (UTC) | PR | label (UTC) | merged (UTC) | verdict |
|---|---|---|---|---|---|
| `0065_recipe_layout_and_sentence_fields` | 11-22 12:12:00 | #281 | 11-21 00:50:09 | 11-22 05:02:47 | **compliant** |
| `0066_c2_content_batch` | 11-22 13:52:00 | #297 | 11-22 12:44:21 | 11-22 13:31:18 | **compliant** |
| `0067_relation_slug_normalisation` | 11-23 07:41:00 | #298 | 11-22 23:11:03 | 11-22 23:12:54 | **compliant** |
| `0068_original_wording_content_batch` | 11-23 07:57:19 | #303 | 11-23 06:23:34 | 11-23 06:34:38 | **compliant** |
| `0069_rename_the_0067_ledger_row` | 11-23 08:01:55 | #309 | **11-23 08:51:23** | **11-23 08:54:51** | **VIOLATION** |

**One violation: `0069`.** Its apply preceded its label by 49 minutes
28 seconds and its merge by 52 minutes 56 seconds. The receipt for it
has been corrected — see `docs/MIGRATION-RECEIPT-0069.md`.

The four compliant applies each happened **after** their PR was both
labelled and merged:

- **0065** — labelled 1 day earlier, merged 7 h 09 m before the apply.
- **0066** — labelled 47 m before the merge, merged 20 m 42 s before
  the apply.
- **0067** — labelled 1 m 51 s before the merge, merged 8 h 28 m
  before the apply.
- **0068** — labelled 11 m 04 s before the merge, merged 22 m 41 s
  before the apply.

---

## The two near-misses, and why they are not violations

### `0065` — two PRs touched the file

`db/migrations/0065_recipe_layout_and_sentence_fields.sql` appears in
**two** merged PRs:

| PR | merged (UTC) | labels | what it carried |
|---|---|---|---|
| **#281** | 11-22 05:02:47 | `approved-live` | the migration file itself |
| #296 | 11-22 11:59:34 | *(none)* | a batch merge: #284 #286 #291 #292 #293, plus a Biome config change |

#296 has **no label**, and it is the PR with the later merge time, so a
naive check ("does the latest PR touching this file carry the label?")
would flag 0065 as a violation. It is not.

The migration's own PR is **#281**, which carried `approved-live` from
2026-11-21 00:50:09 and merged at 11-22 05:02:47 — **7 hours before**
the apply at 12:12:00. The apply was authorised.

#296's own content was ordinary work: it brought four other PRs onto
`main` and turned off Biome 2.6's `noUnusedVariables` rule. It
re-touched the migration file only as a side effect of the batch
merge. It changed no ledger row and authorised no apply.

### `0064` — applied on 11-20, which is outside the window

`0064_reconcile_the_ledger.sql` was applied at **11-20 08:18:43**, two
days *before* the cutoff, and its PR **#277** (labelled, merged
11-22 05:02:17) came after the apply. So the same defect as 0069's is
present here — the apply preceded the merge by roughly 45 hours.

It is **outside** the window the owner asked about, and it was not
counted above. It is recorded here because the pattern is the same and
the owner should know it exists: **0064 was applied to live before its
PR was labelled and merged.** The owner was in that session — the
ledger reconciliation was a direct repair of live state, and the
owner asked for it.

---

## Ledger changes that were NOT migrations

One PR changed the ledger's *content* without adding a migration:

| PR | merged (UTC) | labels | what it changed |
|---|---|---|---|
| #277 | 11-22 05:02:17 | `approved-live` | `0064_reconcile_the_ledger.sql`, `scripts/check-live-ledger.py`, `scripts/test-check-live-ledger.py` |

Compliant — labelled and merged.

---

## What changes from 2026-11-24

**Migrations and ledger edits wait for BOTH the label and the merge.**
Ordinary content work is unchanged.

This is now enforced rather than remembered:

1. **The CI gate.** The `Live approval gate` job fails any PR that
   carries a migration without the `approved-live` label. The label is
   owner-only, so the gate cannot be satisfied by the agent.

2. **The convention.** `docs/RULES.md` **Rule 1a**: the apply
   **procedure** writes the ledger row, the migration never does. A
   migration that wrote its own row could not hash itself, and the
   resulting NULL checksum had to be patched in by hand, out of band —
   which is exactly how 0067 ended up claiming one migration twice
   and how 0069 came to exist at all.

3. **The check.** `scripts/check-migrations-do-not-write-the-ledger.py`
   fails the build if any migration from **0070 on** writes the
   ledger. The CI step ships as `docs/ci-ledger-writer-check.patch`
   (the GitHub App has no `workflows` scope, so the owner applies it).

4. **The receipts.** A receipt that records an apply must record the
   **label time** and the **merge time**, not just the apply time.
   `docs/MIGRATION-RECEIPT-0069.md` was the one that got this wrong,
   and it now carries all three.
