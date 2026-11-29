# MIGRATION RECEIPT — `gus-245-dish-duplicate-merges.sql`

**NOT YET APPLIED TO LIVE.**

This receipt records the merge that retires three duplicate dish slugs.
The migration has been **proved against a byte-verified copy of the live
dump**, but it has **not been applied to live**. Applying it requires the
owner's `approved-live` label on the pull request, and until that label
is on the PR the migration is reviewed, not run.

**What is in this file**

- What the migration does, and why each decision was made.
- The proof it was run against, and how that proof was built.
- The exact command the owner runs to apply it, and what the gate will
  check.

---

## The rule this file obeys

`docs/RULES.md` **Rule 1a**: a migration file never writes
`public.gus_migrations_applied`. The apply procedure writes that row,
carrying the file's SHA-256, and then runs
`scripts/check-live-ledger.py --live`.

`scripts/check-migrations-do-not-write-the-ledger.py` checks this and
passes:

```
=== from 0070 on, a migration must not write the ledger ===
  OK  3 migration(s) from 0070 on checked;
      none of them writes the ledger.
```

**Rule 11** — once applied, this file is immutable. A correction
requires a new migration number.

---

## What the migration does

Three pairs of catalogue slugs are the same dish under two names. The
identity audit (`docs/IDENTITY-AUDIT-2026-11-29.md`, added by `2e67bd3`
in #358) found them; the live records confirm them.

| retired | survives | why |
|---|---|---|
| `shakshouka` | `shakshuka` | the English spelling and the Maghrebi one |
| `manti-food` | `manti` | a name collision in the legacy import |
| `menemen-food` | `menemen` | the same name collision |

For each pair the migration **moves the material to the survivor**,
**keeps the best prose**, and **archives** the retired row.

### Archiving, not deleting

`dishes.status` is `draft` / `published` / `archived`. **37 dishes are
already archived** on live, and an archived slug returns 404 at both the
API and the web — `pretz`, `samyang-ramen` and `extra-gum` were checked.
Archiving is therefore the established retirement mechanism, and it is
the one the redirect mechanism was built for: the retired slug has to be
a 404 for the redirect to be the only way in.

### The survivor is the richer record

| survivor | names before | names after |
|---|---|---|
| `shakshuka` | 17 | 18 |
| `manti` | 14 | 15 |
| `menemen` | 11 | 12 |

The retired rows carried **one name each** — the endonym in Latin script.
That name moves to the survivor.

### The prose is on the RETIRED row

All three survivors are `sentence_managed` with an empty
`long_description`; all three retired rows carried the prose. The
migration moves it.

**The sentences are split, not concatenated.** The catalogue stores one
row per sentence, and the `short_description` column is their ordered
concatenation — the trigger `description_sentences_guard_short_description_trg`
refuses any write that disagrees with it. So the retired row's blob is
split the way `scripts/split_sentences.py` (ADR-002 Q9) would split it.

**The trailing space belongs at the end of the sentence before a
boundary.** That is the splitter's own rule — a terminator ends a
sentence only when it is FOLLOWED BY WHITESPACE, and the whitespace
belongs to the preceding sentence. **26 of the 29** multi-sentence
dishes in the catalogue follow this exactly. So:

- the survivor's last existing sentence gains a trailing space, because
  it is now followed by another sentence;
- the retired row's first sentence carries a trailing space, because it
  is followed by the retired row's second sentence;
- the retired row's last sentence carries none, because it is now the
  last sentence of the dish.

Without this the render reads `...red pepper.Manti are dumplings...` —
two sentences run together. The migration asserts against that
specifically (see the proof below).

### The retired rows' `long_description` goes to the survivor

Both are single sentences or three, and they are kept **as they stand**.
Rewriting them would be a content batch, which has its own gate.

### What moves, and what is DROPPED

This is the part that needs the most care, so it is worth being exact.

**Moves to the survivor:**

- one `dish_names` row each (the endonym). No index collision — all
  three candidates report `collides = 0` under the case-sensitive
  `dish_names_unique` index.
- `shakshouka`'s Egypt place association → `shakshuka`. Egypt is a
  distinct, defensible origin for shakshuka, and the survivor's own
  origin (Israel) is kept alongside it.
- `shakshouka`'s Egypt `originated_in` claim → `shakshuka`.
- `menemen-food`'s Turkey `originated_in` claim → `menemen` — it is
  identical to the survivor's own claim.

**DROPPED, not moved:**

- `manti-food`'s **Xinjiang origin and `chinese` cuisine**. Turkish
  manti is not a Chinese dish; the attribution belongs to a different
  dish that shares the name. Moving it would put a wrong origin on the
  survivor, so the migration drops it and the assertion proves the
  survivor carries neither.
- `menemen-food`'s place associations — they are identical to
  `menemen`'s own rows. The survivor already has them.
- `manti-food`'s `pool_a_review_samples` row. Its subject was the
  Xinjiang `originated_in` statement, which was dropped as erroneous,
  so the sample cannot be re-pointed at a surviving claim. The slot in
  batch 7 is released.

**The retired rows' `dish_dish_cuisines` and `dish_dish_families` rows
are DROPPED, never moved.** Three independent reasons:

1. `dish_dish_cuisines_single` and `dish_dish_families_single` are
   unique on `dish_id` alone — a dish has at most one cuisine and at
   most one family, so a row can never be moved alongside the
   survivor's. A census of the whole catalogue confirms it: the
   distribution is 0/1/2+, and no dish has more than one.
2. The survivor's row carries provenance `preparation`; the retired
   rows' carry `wikidata-class` — discovery data, not evidence.
3. `shakshuka` and `menemen` deliberately carry
   `dish_dimension_unset(dimension='family', reason='no_evidence')`, and
   the `ddu_guard_value()` trigger REFUSES a family there. Asserting a
   family the catalogue records as unevidenced would be wrong on the
   merits. This is the `chow-mein` precedent from #0071.

**The retired rows carry no categories, techniques or preparations.**
Every such row already belongs to the survivor.

---

## The proof

### The proving ground is a COPY of live, not live

The migration was applied to a **byte-verified copy of the live dump**,
never to live. Every write in this work happened inside the
`gustale-test-postgres` container.

The dump was taken on the VPS from the `shared-postgres` container as
the **postgres** role (not `gustale`, which cannot read
`recipe_auto_publish_token`):

```
15218219 bytes
sha256  d05379a1e1e735bfafd49da8cbfb06ffbafd061e70a0e50dd3362c7b83c39beb
```

The same digest was computed on the VPS and on the reviewing host after
the copy was transferred. They agree, so the copy is the live database.

The copy's fingerprint was checked against live before anything was
applied:

```
dishes=1475  sources=1493  statements=1354  sentences=323
names=2848   dpa=2713      poola=134        cuisines=1471
families=1446
```

### The results

**A fresh apply** exits 0 and reports the witness:

```
NOTICE:  GUS245_MERGE_PROOFS: 9 passed, 0 failed
NOTICE:    shakshouka   -> shakshuka    archived, prose merged, Egypt claim kept
NOTICE:    manti-food   -> manti        archived, prose merged, Xinjiang attribution DROPPED
NOTICE:    menemen-food -> menemen      archived, prose merged, duplicate rows dropped
```

**The rendered prose**, read back from the copy:

```
shakshuka:
  Eggs poached in a spiced sauce of tomatoes, peppers, onions, garlic,
  and chili. Origin disputed between North African and Levantine
  kitchens; eaten across Israel, Tunisia, Libya, and the Maghreb. A
  Maghrebi dish of eggs poached in tomatoes, olive oil, peppers, onion,
  and garlic, flavored with cumin, paprika, and cayenne pepper. Popular
  across North Africa and the Middle East.

manti:
  Small Turkish dumplings filled with seasoned meat, boiled or steamed,
  and served with garlic yogurt, melted butter, dried mint, and red
  pepper. Manti are dumplings in Turkish, Uyghur, and Central Asian
  cuisines, also found in West Asia, the Caucasus, and the Balkans.
  Spiced lamb or ground beef is wrapped in thin dough, then boiled or
  steamed.

menemen:
  A Turkish breakfast of softly scrambled eggs cooked with tomatoes,
  green peppers, olive oil, and spices, sometimes enriched with onion,
  cheese, or sucuk. A Turkish breakfast dish of eggs, tomato, green
  peppers, and ground black and red pepper cooked in olive oil, commonly
  served with bread and sometimes made with onions.
```

**The state after the merge**, read back from the copy:

| | shakshuka | manti | menemen |
|---|---|---|---|
| names | 18 | 15 | 12 |
| cuisines | 1 | 1 | 1 |
| families | 0 | 1 | 0 |
| places | 4 | 2 | 2 |
| statements | 1 | 0 | 1 |
| sentences | 4 | 3 | 2 |
| origin | Israel | Turkey | Turkey |

All three retired rows are `archived` and carry **zero** material — no
names, no places, no statements, no sentences, no pool-A samples.

The families are `0 / 1 / 0` because `shakshuka` and `menemen` carry
`dish_dimension_unset(family, reason='no_evidence')` and `manti`'s
`dumpling` family was already there. The `dish_dimension_unset` rows
survive the merge untouched, with their reasons intact.

### The idempotence proof

The migration was applied **four times** to the same database. All four
runs exited 0, and the fingerprint — a hash over the slug, status,
prose, names, cuisines, families, places, statements and unset
dimensions of every dish — was **identical** after each run.

This caught a real bug. The first version of the trailing-space fix
targeted the dish's *current* last sentence, which on the second run is
the retired row's last sentence — so it appended a space there and the
render ended with a space. The fix now targets the position *below* the
first position the merge writes, which is the same position on every
run and is therefore touched once.

### The negative proof

**The assertions were run against the UNMERGED data.** Each one was
executed on its own against a fresh copy of live with the merge not
applied:

| # | assertion | on unmerged data |
|---|---|---|
| 1 | the statuses | **fails** — detects the unmerged state |
| 2 | the retired rows carry no material | **fails** — detects it |
| 3 | the moved material is on the survivors | **fails** — detects it |
| 4 | the survivors' dimensions are unchanged | passes — an invariant guard |
| 5 | the dropped attributions are gone | passes — an invariant guard |
| 6 | the prose of both records survives | **fails** — detects it |
| 7 | the sentences render as sentences | passes — an invariant guard |
| 8 | the trailing space is only on non-final sentences | passes — an invariant guard |
| 9 | the column agrees with the sentences | passes — an invariant guard |

Assertions 4, 5, 7, 8 and 9 passing on the unmerged data is **correct
and intended**: they assert that the merge did not CHANGE something it
should not have changed, and on the unmerged data nothing has been
changed. Asserting them the other way round would be asserting that the
merge HAPPENED.

**The broken-merge proof.** The merge was then re-run with the
trailing-space convention deliberately omitted — the exact mistake the
prose work could have made. The migration **rejected it**:

```
ERROR:  merge failed: 3 survivor(s) render with a broken sentence boundary
```

So the assertion that catches the run-together prose is proved to
catch it, rather than merely being present.

### The partial-state proof

The migration distinguishes three states, and the middle one is a
refusal. With **four** of the six dishes present:

```
ERROR:  the merge is in a PARTIAL state: 4 of the 6 dishes are present
and 2 of the 3 survivors are. Refusing to continue, because continuing
would merge the pairs it can and leave the rest alone.
```

And with **none** of the six present — which is the CI fixture — it
says so and exits cleanly:

```
NOTICE:  GUS245_MERGE_PROOFS: 0 passed, 0 failed -- skipped cleanly;
this database does not carry the six target dishes
```

### The CI chain

The full CI migration chain runs with the new migration in place:

```
FULL_CI_CHAIN_OK=1
```

and the fixture reports the clean skip. The whole chain's other
witnesses are unchanged: `C2_CONTENT_BATCH_PROOFS: 7 passed`,
`D21-7_RELATION_SLUGS_OK=1`, `C3_CONTENT_BATCH_PROOFS: 10 passed`,
`MEDIA_RIGHTS_PROOFS: 3 passed`, `ATLAS_0071_PROOFS: 27 passed`,
`MEDIA_RIGHTS_DECLARATIONS_PROOFS: 9 passed`,
`ATLAS_SCHEMA_TESTS: 47 passed`, `ATLAS_BACKFILL_ASSERTIONS: 8 passed`,
`ATLAS_COUNT_GUARD: 8 passed`.

---

## The redirect is in the same pull request

The redirect map (`apps/web/src/lib/dish-redirects.ts`) and this
migration ship **together**. That is the point of the mechanism: the
redirect must exist BEFORE the merge, and the map's own doc comment
says the first real entry arrives with the merge that retires its slug,
in the same pull request, so the two cannot disagree.

The generated nginx rules are committed (`apps/web/nginx.conf`), and
they were checked against a **real nginx 1.27.5**:

```
PASS  the retired slug redirects          /dishes/shakshouka -> 301 /dishes/shakshuka
PASS  the trailing slash redirects        /dishes/shakshouka/ -> 301 /dishes/shakshuka
PASS  the second retired slug redirects   /dishes/manti-food -> 301 /dishes/manti
PASS  the locale is carried across        /fr/dishes/shakshouka -> 301 /fr/dishes/shakshuka
PASS  the query string survives           /dishes/shakshouka?utm_source=x -> 301 /dishes/shakshuka?utm_source=x
PASS  a longer slug is not caught         /dishes/shakshouka-with-eggs -> 404
PASS  the surviving slug is not redirected /dishes/shakshuka -> 404
PASS  the path redirects still work       /lineages/chili-condiment -> 301 /history/chili-condiment
PASS  the Location is relative            /dishes/shakshouka -> /dishes/shakshuka
PASS  the Location is relative            /fr/dishes/shakshouka -> /fr/dishes/shakshuka

=== all 10 dish redirect checks PASSED ===
```

---

## The apply

**This has not run.** The owner's `approved-live` label is required,
and the pull request does not have it.

When it is authorised, the apply is:

```bash
# on the VPS, from the deploy checkout
bash scripts/apply-migration-live.sh db/migrations/gus-245-dish-duplicate-merges.sql
```

**The file's SHA-256, as reviewed:**

```
a8334e1d7546d58d1973ac8fbf43af28fd5551ebe9d8e3c6ca3fd6334a187282
```

The gate recomputes that digest on the VPS checkout and inside the gate
itself before the write. All three must agree — the same check the
`gus-244` receipt records.

**`scripts/live-expected-counts.txt` was refreshed in this pull
request.** The file was recorded on 2026-11-09 and never refreshed, so
its `sources` count was **1486** while live had grown to **1493**
through ordinary content work. The gate compares the live counts BEFORE
and AFTER a migration, so a stale expectation there is a gate that
aborts every apply on a table this migration does not touch. The other
eleven counts were re-read from live on 2026-11-30 and were still exact.

**The counts this migration changes**, for the receipt of the apply:

| table | before | after | why |
|---|---|---|---|
| dishes | 1475 | 1475 | three of them move to `archived`; none is created or destroyed |
| sources | 1493 | 1493 | untouched |
| statements | 1354 | **1353** | the Xinjiang `originated_in` claim is dropped; two claims move |
| claim_citations | 1354 | **1353** | the same claim's citation goes with it |
| dish_names | 2848 | **2848** | three names MOVE to the survivors; none is created or destroyed |
| dish_place_associations | 2713 | **2709** | four are dropped; one moves to `shakshuka` |
| everything else | — | unchanged | |

The place associations, exactly:

| retired row | what it carried | what happened |
|---|---|---|
| `shakshouka` | Egypt place, Egyptian community | **moved** to `shakshuka` |
| `manti-food` | Xinjiang place, Chinese community | **dropped** — wrong attribution |
| `menemen-food` | Turkey place, Turkish community | **dropped** — identical to `menemen`'s own rows |

The names, exactly: `shakshuka` gained `shakshuka` (en/Latn), `manti`
gained `manti` (en/Latn), `menemen` gained `menemen` (en/Latn). Each was
the retired row's single endonym.

**The ledger row**, written by the apply procedure, not by the file:

```
gus-245-dish-duplicate-merges | a8334e1d7546d58d1973ac8fbf43af28fd5551ebe9d8e3c6ca3fd6334a187282
```
