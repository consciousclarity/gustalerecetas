# MIGRATION RECEIPT — `0066_c2_content_batch.sql`

**The C2 content batch — six descriptions rewritten to their sources.**

**NOT APPLIED TO LIVE.** This receipt records the work as it stands in the
repository. Nothing in this PR has touched the live database. The
migration is behind the owner-only `approved-live` label and waits for
the owner to apply it by direct `psql`, exactly as the other migrations
in this chain were applied.

---

## What this migration does

It rewrites the description of six published dishes, so that no sentence
asserts a standing or a detail the source does not support.

Two kinds of change are here:

1. **A STATUS or ATTRIBUTION word with no claim behind it.** "the
   national dish of Greece", "among the most famous", "the ethnic
   festive season" — these assert a standing the record cannot support.
2. **A DETAIL the source does not contain.** The knife-cut-noodle draft
   mentioned beef broth; the source does not. The Hyderabadi biryani
   draft said "raita"; the source says "dahi chutney".

The six dishes:

| dish | what changed |
|---|---|
| `moussaka-greek` | the standing claim goes; the construction is described instead |
| `biryani-hyderabadi` | "raita" and "among the most famous" go; "dahi chutney and mirchi ka salan" are named |
| `knife-cut-noodles` | the beef-broth claim goes; the Datong comparison is kept |
| `kuksi` | the description is aligned with the source |
| `luwombo` | "reserved for kings and princes" is kept; the standing claim about other ethnic groups goes |
| `ayam-pansuh` | "the ethnic festive season" becomes "the festive season" |

## The sources

Every new sentence was checked against the source it claims:

```
ayam-pansuh         Wikipedia, "Ayam pansuh"
biryani-hyderabadi  Wikipedia, "Hyderabadi biryani"
knife-cut-noodles   Wikipedia, "Knife-cut noodles"
kuksi               Wikipedia, "Kuksi"
luwombo             Wikipedia, "Luwombo"
moussaka-greek      Wikipedia, "Moussaka" (and "Moussaka" for the
                    Greek name muzakas)
```

Two claims were **corrected** during that check, not merely softened:

- **knife-cut-noodles** — a beef-broth claim was removed. The source
  says the style from Datong became the most famous. It says nothing
  about broth.
- **biryani-hyderabadi** — "raita" was replaced with "dahi chutney",
  which is what the source names.

---

## The two bugs this PR fixed before it could be applied

The migration as it was written in #288 **could not be applied to live
and could not pass CI**. Both failures were found by running it, and
both are fixed here. They are recorded here because both are the kind
of thing that looks fine in a diff and fails on contact with a real
database.

### Bug 1 — the UPDATE guard matched nothing, and the assertion blamed the wrong thing

The moussaka rewrite is guarded on the OLD text:

```sql
AND s.text = 'Considered the national dish of Greece.';
```

That is live's text, and it is correct for live. But the **CI seed**
(`packages/db/seed-moussaka.sql`) carries the shorter variant:

```
'The national dish of Greece.'
```

So on CI the UPDATE matched **zero rows**, the sentence was never
rewritten, and the assertion at the end then fired:

```
ERROR:  moussaka-greek still claims to be a national dish
```

That is the worst shape of bug: the migration reported a content
failure for a row it had never touched. The guard now matches **both**
variants, and only those:

```sql
AND s.text IN ('Considered the national dish of Greece.',
                'The national dish of Greece.');
```

It stays a guard rather than a blind UPDATE: the migration must not
overwrite a sentence that says something else, because it was reviewed
against these two texts and no other.

### Bug 2 — the migration had no success marker, so a silent no-op would have passed

`0066` had **eight `RAISE EXCEPTION` assertions and no marker at all**.
`scripts/check-ci-markers.sh` exists precisely to catch that: a gate
that does not report is treated as a gate that did not run, and a
migration that silently did nothing would have looked exactly like one
that succeeded.

The assertions are now counted, and the marker is emitted:

```
C2_CONTENT_BATCH_PROOFS: 7 passed, 0 failed
```

The counting follows the pattern `0065` already uses for
`D4_MIGRATION_PROOFS`.

---

## The database-shape guard

The migration now asks the question it actually depends on — **are the
six target dishes present?** — and takes one of two paths:

```sql
SELECT count(*) = 6 AS have_all_six
  FROM dishes
 WHERE slug IN ('ayam-pansuh', 'biryani-hyderabadi', 'knife-cut-noodles',
                'kuksi', 'luwombo', 'moussaka-greek') \gset
\if :have_all_six
```

- **All six present** → the migration runs its real body and its real
  assertions.
- **Not all six present** → it is a clean no-op, and it says so:

```
C2_CONTENT_BATCH_PROOFS: 0 passed, 0 failed (skipped -- the six target dishes are not present in this database)
```

This is the same pattern migration `0059` uses for the 56 family
descriptions, and the same reasoning: "the gate ran and the database is
in the state this gate requires" is a **different statement** from "the
gate applied its rows", and the marker says which of the two happened.

**On live the skip path is unreachable.** Live carries all six dishes
(all six are `published` content), so live always runs the real body.
The guard exists for databases that do not carry that content.

### It is a guard, not a fixture

The fixture that makes the real body testable in CI lives in
`packages/db/seed-c2-content-fixtures.sql`, which is a **seed**, not a
migration — the same pattern as `packages/db/seed-atlas-fixtures.sql`
and `packages/db/seed-moussaka.sql`.

**The live gate applies one file at a time, by path, from
`db/migrations/`** (`scripts/apply-migration-live.sh`), so a file in
`packages/db/` is never picked up by it. Putting these six dishes in a
migration would have put them on live.

The fixture carries **live's exact pre-migration text**, so the
migration has something real to rewrite and its assertions are real
assertions. It was corrected once during this work: the first draft
gave the biryani a placeholder long description containing "raita",
which made the migration's own "raita" assertion fail for a reason
that had nothing to do with the migration. The fixture now carries
live's text verbatim.

---

## The verification

### The full CI chain, on a chain-built database

```console
$ bash scripts/ci-migration-chain.sh gustale_ci
--- the C2 content fixtures
--- the C2 content batch
psql:<stdin>:371: NOTICE:  C2_CONTENT_BATCH_PROOFS: 7 passed, 0 failed
...
FULL_CI_CHAIN_OK=1
CHAIN_RC=0
```

### The real body, on a database shaped like live

A second database was built with live's exact pre-migration rows for all
six dishes, and the migration was applied there:

```console
$ psql -f db/migrations/0066_c2_content_batch.sql
C2: all six target dishes are present - running the content batch
psql:<stdin>:371: NOTICE:  C2_CONTENT_BATCH_PROOFS: 7 passed, 0 failed
APPLY_RC=0
```

### The idempotence proof

The migration was applied a **second time** to the same live-shaped
database, unchanged:

```console
C2: all six target dishes are present - running the content batch
psql:<stdin>:371: NOTICE:  C2_CONTENT_BATCH_PROOFS: 7 passed, 0 failed
RERUN_RC=0
```

The second run reports the same result, because the assertions verify
the **result**, not the attempt.

### The result matches live's post-migration content

Both databases end with the same six descriptions, which are the ones
the source supports:

```
ayam-pansuh|A Malaysian chicken dish of Sarawak's Dayaks, cooked in a water-filled bamboo stalk with seasonings and covered with leaves from the cassava plant. It is often served to guests during the festive season.
biryani-hyderabadi|A mixed rice dish of layered basmati rice, marinated meat, fried onions, saffron and whole spices. The meat is usually goat, and sometimes chicken or beef. A biryani is usually served with dahi chutney and mirchi ka salan.
knife-cut-noodles|A Chinese noodle associated with Shanxi, made by thinly slicing a block of dough directly into boiling water. The resulting ribbons are fairly thick and chewy when cooked; among the knife-cut noodle variations in Shanxi, the style from Datong is the best known.
kuksi|A cold, often spicy noodle dish with beef from the Koryo-saram cuisine of Koryo-saram communities in the former Soviet Union, a variation on janchi-guksu.
luwombo|A Ugandan stew or sauce made with smoked young leaves of the Ndiizi banana plant. Reserved for Buganda's kings and princes from 1887, it is now eaten by the Baganda generally and by other Ugandan communities.
moussaka-greek|A layered casserole of fried eggplant, minced meat, and béchamel sauce, baked until golden. It is made of three layers: aubergine fried in olive oil, ground meat with tomato and onion, and béchamel on top.
```

---

## The CI chain

A migration that is not in the CI chain is a migration that is never
applied in CI, in the Nightly, or in the local reproduction. `0066` was
added to all three lists, and the validator that keeps them in
agreement passes once the `ci.yml` patch is applied:

| file | what was added |
|---|---|
| `scripts/ci-migration-chain.sh` | `MIGRATION_0066=...` and the run block |
| `scripts/repro-ci-db.sh` | the same step, for the local reproduction |
| `.github/workflows/ci.yml` | **as a patch file** — see below |

### The `ci.yml` change ships as a patch file

The GitHub App (`gustale-bot`) has **no `workflows` scope**, so it cannot
create or update a file under `.github/workflows/`. The `ci.yml` change
therefore ships as **`docs/ci-0066-migration-chain.patch`**, which the
owner applies:

```console
$ git apply docs/ci-0066-migration-chain.patch
```

The patch adds two things:

1. the `0066` run step, with the `C2_CONTENT_BATCH_PROOFS` marker
   check;
2. the C2 fixture seed, in its own step immediately before that run
   step, so the assertions run for real instead of being skipped.

### Why the fixture seed has its own step

The seed cannot go in the shared seed step at the top of the CI job. It
writes to `description_sentences`, and that table does not exist at that
point in the job: it is created by
`0025_adr002_description_sentences.sql`, which is applied further down.
Seeded there, it fails with

```
psql:packages/db/seed-c2-content-fixtures.sql:98: ERROR:
relation "description_sentences" does not exist
```

It cannot go before the sentence population either, in the other
direction: `scripts/populate_description_sentences.py` refuses to
append to a table that already holds rows (`already holds N rows;
refusing to append`), so a seed that wrote the sentences first breaks
that step instead.

So the seed runs after the population and immediately before the
migration that rewrites the rows — the same order
`scripts/ci-migration-chain.sh` (the Nightly) and
`scripts/repro-ci-db.sh` (the local reproduction) use. The local
reproduction is what made the difference visible: it applied the
migrations before the seed, so it passed while the CI did not.

### The chain order

`0066` comes after `0065` (D4), because D4 widens the sentence
vocabulary that this migration's sentence-managed dishes write into:

```
0064_reconcile_the_ledger
0065_recipe_layout_and_sentence_fields     (D4)
0066_c2_content_batch                      (this migration)
0067_relation_slug_normalisation           (D21-7, a separate PR)
```

---

## What the owner has to do

1. Apply the `ci.yml` patch:

   ```console
   $ git apply docs/ci-0066-migration-chain.patch
   ```

2. Merge this PR under the `approved-live` label.

3. Apply the migration to live by direct `psql` — the owner applies
   migrations; the agent does not write to live.

The file's checksum as it stands in this branch:

```console
$ sha256sum db/migrations/0066_c2_content_batch.sql
fe0a5bf2177499e1eb1c9e1bc7fe2cdf61f96a8f403345369349cb2c5042f1a0  db/migrations/0066_c2_content_batch.sql
```

**Note.** The checksum changes if this file is revised before the apply.
Compare the file on the branch that actually gets applied, the same way
the other receipts in this chain do.

---

## The live ledger

The live ledger is `public.gus_migrations_applied`. As of 2026-11-22 it
holds **14 rows**, ending at `0064_reconcile_the_ledger` (applied
2026-11-20). There is **no `0066` row**, and none of the `0065`
migrations, because none of them has been applied.

**This migration has not been applied to live, and this PR does not
apply it.** The ledger will gain its row when the owner runs it.
