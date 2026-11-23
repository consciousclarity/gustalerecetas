# MIGRATION RECEIPT — `0068_original_wording_content_batch.sql`

**The C3 content batch — six descriptions rewritten in our own words.**

**NOT APPLIED TO LIVE.** This receipt records the migration, the check it
was built against, the proofs it makes and the dry runs that verified
them. The owner applies it to production by direct `psql` — the command
is below. **Until that command is run, production still carries the
copied Wikipedia text.**

| | |
|---|---|
| File | `db/migrations/0068_original_wording_content_batch.sql` |
| SHA-256 | `cd6dc93e4819df6513199e1a0c7dec7c8ff52546601ac3f0af3f28a519d55446` |
| Bytes | 29,917 |
| Written | 2026-11-23 |
| Dry run | `FULL_CI_CHAIN_OK=1`, `C3_CONTENT_BATCH_PROOFS: 10 passed, 0 failed` |
| Live apply | **not done** |

---

## What this migration does

0066 rewrote six descriptions so that no sentence asserted a standing or a
detail the source did not support. It did what it said — and it put a
source's **wording** on live while doing it.

`ATLAS_STYLE.md` hard rule 3 says:

> **3. Original wording.** Never share a run of 8 or more words with a
> source (numbers and units don't count).

0066 broke that rule for **all six** dishes it touched:

| dish | the violation |
|---|---|
| `knife-cut-noodles` | the `long_description` is the Wikipedia paragraph **word for word**, and the `short_description` shares long runs with it |
| `ayam-pansuh` | the `long_description` is Wikipedia's sentence **minus one word** — "It is the most common traditional food often served to guests in Sarawak, especially during the festive season." |
| `luwombo` | the `long_description` is Wikipedia's sentence almost unchanged — "…but has since become eaten by the general Baganda populace…" |
| `biryani-hyderabadi` | the `short_description` ends "A biryani is usually served with dahi chutney and mirchi ka salan." — **eight words** of the source |
| `moussaka-greek` | the second short sentence describes the construction in the source's own words — "It is made of three layers: aubergine fried in olive oil, ground meat with tomato and onion, and béchamel on top." |
| `kuksi` | "the Koryo-saram cuisine of Koryo-saram communities" says the same thing **twice** |

### The rule that was broken

`ATLAS-STYLE.md`: **"S6 (reference works) is DISCOVERY ONLY."** Wikipedia may
tell you *which facts* are worth writing down. It may never tell you *how
to write them down*. 0066 used it as a sentence bank.

### The second consequence: a licence

Wikipedia text is **CC BY-SA**. Publishing it without the attribution the
licence requires is a licence breach — so the copied sentences had to come
off live whether or not the style rule had been noticed. The biryani long
text even carried a citation line inside the dish's prose:

```
[Source: Wikipedia -- Hyderabadi biryani, accessed 2026-10-17, https://en.wikipedia.org/wiki/Hyderabadi_biryani]
```

That line is attribution for text we are no longer publishing, so it goes
with the text. A dish's sources belong in the `statements` and
`sentence_claims` tables, which is where they already are.

### 0066 is frozen

Under **Rule 11** an applied migration is immutable. 0066 was applied to
live on 2026-11-22. So 0068 fixes the **live data forward**: it does not
edit 0066 and it does not change the schema.

---

## The six descriptions, rewritten

All six are rewritten **from the facts**, in our own words: the short
description, the long description, and — for the two sentence-managed
dishes — the sentences themselves.

The `kuksi` repetition is fixed: the modifier is said **once**.

Every rewritten description stays inside the style budgets
(`docs/ATLAS-STYLE.md` §6): the short description is 2–3 sentences and
35–70 words, the long description is 80–250 words.

| dish | short | long |
|---|---|---|
| `ayam-pansuh` | 58 w / 3 s | 161 w / 2 ¶ |
| `biryani-hyderabadi` | 54 w / 2 s | 184 w / 3 ¶ |
| `knife-cut-noodles` | 36 w / 2 s | 152 w / 2 ¶ |
| `kuksi` | 48 w / 2 s | 135 w / 2 ¶ |
| `luwombo` | 40 w / 2 s | 216 w / 3 ¶ |
| `moussaka-greek` | 36 w / 2 s | 212 w / 3 ¶ |

---

## The 8-word check

The check is `scripts/check-content-originality.py`. It is a **new**
script: the existing `tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py`
checks Atlas **JSON records** against a `--sources-dir`, and a content
migration is neither — its text is in a `.sql` file and, once applied, in
the database.

The check was run **against the database**, not against the proposal
file, so it checks the text the migration actually wrote:

```
python3 scripts/check-content-originality.py \
  --db <database> \
  --slug ayam-pansuh --slug biryani-hyderabadi --slug knife-cut-noodles \
  --slug kuksi --slug luwombo --slug moussaka-greek \
  --source ayam-pansuh=sources/ayam-pansuh.txt \
  --source biryani-hyderabadi=sources/biryani-hyderabadi.txt \
  --source knife-cut-noodles=sources/knife-cut-noodles.txt \
  --source kuksi=sources/kuksi.txt \
  --source luwombo=sources/luwombo.txt \
  --source moussaka-greek=sources/moussaka-greek.txt
```

Every dish was checked against **every** source — 36 checks — not only
against its own. The output is in the PR body.

### The checker is negative-tested

A green check from a checker that cannot fail proves nothing. So the
**old 0066 text** was loaded into a database and pushed back through the
checker. It reports **every** violation the review found:

| dish | what the negative run reports |
|---|---|
| `ayam-pansuh` | 8 shared runs — "it is the most common traditional food often", … |
| `biryani-hyderabadi` | 5 shared runs — "a biryani is usually served with dahi chutney", … |
| `knife-cut-noodles` | 45 shared runs **and** 15 internal repetitions — "as the name implies unlike pulled noodles they are", … |
| `kuksi` | 11 shared runs — "it is served cold and often spicy with beef", … |
| `luwombo` | 19 shared runs — "has since become eaten by the general baganda populace", … |
| `moussaka-greek` | its copied run is **seven** words, so the 8-word rule does not catch it — the SQL assertion does (see below) |

`moussaka-greek` is the one the 8-word check does **not** catch, and that
is why the migration also carries the SQL assertions.

### The database reader had a bug — found and fixed during this work

The first version of the `--db` reader took psql's tabular output. psql
**wraps** a long value across several lines, so the reader was silently
checking **half** the text — and still reporting a PASS. The text came
back as a JSON aggregate instead. The token counts before and after the
fix are the evidence: `kuksi` 131 tokens before, 177 after.

---

## The SQL assertions

Ten assertions run inside the migration, on the result rather than on the
attempt. Each one checks a string the review found:

- the source citation line (`[source`) on any of the six
- the `kuksi` repetition (`koryo-saram cuisine of koryo-saram`)
- the five copied runs (ayam-pansuh, biryani, knife-cut-noodles, luwombo,
  moussaka-greek)
- the `short_description` column matches its sentences, for both
  sentence-managed dishes
- all six carry a rewritten description

They were **negative-tested** against the old text: every one of the six
copied-string assertions fires on it.

The witness is `C3_CONTENT_BATCH_PROOFS: 10 passed, 0 failed`.

---

## The writes

Two of the six are **sentence-managed**: their `short_description` column
is rendered from `description_sentences`, and the guard trigger (0025)
refuses a column write that does not match the concatenation of the
`'short'` sentences.

| dish | sentences on live | what this migration does |
|---|---|---|
| `biryani-hyderabadi` | 2 short, **11 long** | both fields replaced, both columns re-rendered |
| `moussaka-greek` | 2 short, 0 long | both fields replaced, both columns re-rendered |
| the other four | none | the columns are written directly |

The sentences are written with the **ONE splitter**
(`scripts/split_sentences.py`), the same splitter the sanctioned writer
(`scripts/populate_description_sentences.py`) uses, so the column and the
sentences agree with it byte-for-byte.

For the two sentence-managed dishes the sentences are written **first** and
the column **second**, inside one transaction. The trigger compares OLD
against NEW and only fires when the column changes, so that order passes.

Both fields are cleared before they are written back. The unique
constraint is `(dish_id, field, locale, position)`, so a sentence that
still exists at position 1 cannot be re-inserted — and the rewritten
short pair is a different number of sentences from the old one.

**`moussaka-greek` gains long sentences.** On live it has an **empty**
`long_description` and no long sentences, while `sentence_managed` is
true — so the model says the column is rendered from the sentences, and
the sentences say nothing. Writing the long text as long sentences is
what makes the dish coherent with its own model, and it is what gives the
dish a long description at all.

---

## The translations

Rewriting an English sentence makes its translations **stale** — the
database marks a translation stale when the English source sentence
changes.

0066 already left **27 stale translations** on live: three English
sentences × nine locales. Those three are exactly the biryani and
moussaka sentences this migration replaces, so 0068 creates **27 more**.

The nightly's re-translate job is what clears them. It could not run at
all — the workflow forwarded two variables that were never defined, so the
MiniMax token never reached the VPS. That is fixed in the same PR series.

---

## Idempotence

Every statement is written so that re-running it is a no-op: the `UPDATE`
matches on the dish slug and sets the text absolutely, and the sentence
rows are deleted and re-inserted at fixed positions. The assertions
verify the **result**, not the attempt, so a second run reports the same
state rather than failing.

---

## The CI/database-shape guard

This migration rewrites **six specific dishes**. The CI database carries
the C2 content fixtures, and those six are among them — so on CI the
migration **runs its real body**.

The guard still asks the question the migration actually depends on: are
the target dishes present? If they are not, the migration is a clean
no-op and says so, on the same pattern 0066 uses:

```
C3_CONTENT_BATCH_PROOFS: 0 passed, 0 failed (skipped -- the six target dishes are not present in this database)
```

It is **not** a fixture. A fixture would be CI-only data invented to make
a gate pass; this is a real content migration that has nothing to do on a
database that does not carry the content. The live database carries all
six dishes, so on live the migration **always** runs its real body — the
skip path is unreachable there.

---

## The dry runs

```
$ bash scripts/ci-migration-chain.sh
...
--- the C2 content batch
NOTICE:  C2_CONTENT_BATCH_PROOFS: 7 passed, 0 failed
--- the relation slug normalisation (D21-7)
NOTICE:  D21-7_RELATION_SLUGS_OK=1
--- the C3 content batch (original wording)
NOTICE:  C3_CONTENT_BATCH_PROOFS: 10 passed, 0 failed
...
FULL_CI_CHAIN_OK=1
```

---

## The live apply

The owner applies this by **direct `psql`** on the VPS. The command:

```bash
ssh <host> 'sudo -u gustale psql -d gustale -v ON_ERROR_STOP=1 \
  -f db/migrations/0068_original_wording_content_batch.sql'
```

**Order:** apply the migration FIRST, then rebuild the web. The dish page
renders the descriptions from the database, so a rebuild before the
migration would publish the old text again.

The live apply is recorded by the owner in
`public.gus_migrations_applied` — this migration writes **no** ledger row
of its own, exactly as 0065 and 0066 do not.

---

## The CI patch

`.github/workflows/ci.yml` must apply 0068 too, or the CI database does
not have the migration and the route that reads it returns 500. The App
has **no workflow scope**, so the change ships as a patch file the owner
applies:

```
docs/ci-0068-migration-chain.patch
```

The owner applies it **before** the PR merges, exactly as with
`docs/ci-0067-migration-chain.patch`. Until then
`scripts/validate-ci-migration-chain.py` reports the three-list mismatch —
which is the validator working, not a bug.

The other two lists are updated in this PR:

- `scripts/ci-migration-chain.sh` (the Nightly database)
- `scripts/repro-ci-db.sh` (the local reproduction)
