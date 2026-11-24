# Finding — the checker in PR #310 is stricter than the one #312 was validated against

Prepared: 2026-11-24 · Against: PR #312 (`docs/research-pilot-phase5`) and PR #310 (`feature/atlas-research-sources`)
· Status: **finding FIXED in #312; no live write, nothing published**

---

## 1. The finding in one line

The three pilot records were validated with the checker **as it stood on #312's branch**. PR #310 carries a
**strictly stronger** checker. The moment #310 is merged, `moussaka-greek` **fails** it — `FAIL: 2 error(s)` —
even though `README.md` and `REVIEW-research-pilot.md` both state `PASS: 0 error(s), 0 warning(s)`.

This is a documentation-and-data defect, not a claim defect. The evidence exists in the source sheets. It was never
written into the machine-readable records in the two structured fields the stronger checker looks for.

---

## 2. What was measured, and how

Both PRs branch from the same base (`4e52db67b2`). Their checkers differ:

| | PR #310 (`e7c18c8eb596`) | PR #312 (`a807d17000aa`) |
|---|---|---|
| G3 — a HIGH record needs an S1–S5 source **absent from Wikipedia's reference lists** (`in_wikipedia_refs: false`) | present | **absent** |
| G4 — a HIGH dish needs **≥3 items flagged `specific: true`**, each backed by an S1–S5 source | present | **absent** |
| G6 — originality against the **reference** (Wikipedia) texts, via `--reference-dir` | present | **absent** |
| `--reference-dir` is mutually exclusive with `--sources-dir` | present | **absent** |

Re-running each record against **each** checker, with the retained `.work/` corpus in place:

| record | #312's checker | **#310's checker (the merged one)** |
|---|---|---|
| `moussaka-greek` (HIGH) | `PASS: 0 error(s), 0 warning(s)` | **`FAIL: 2 error(s), 2 warning(s)`** |
| `nasi-goreng` (MEDIUM) | `PASS: 0 error(s), 0 warning(s)` | `PASS: 0 error(s), 1 warning(s)` |
| `stuffed-leaves` (MEDIUM) | `PASS: 0 error(s), 0 warning(s)` | `PASS: 0 error(s), 0 warning(s)` |

**Which checker wins the merge is not a matter of choice.** `git merge-tree --write-tree` on the two tips resolves
the checker file to #310's version — the stronger one. The merged tree's checker is `e7c18c8eb596`, byte-identical
to #310's. The two PRs touch disjoint paths, so the merge itself is clean; it is the *checker* that changes.

---

## 3. The two errors, exactly

```
ERROR agent.confidence: HIGH needs at least one independent S1-S5 source that Wikipedia does not cite
       (in_wikipedia_refs: false, G3); not yet marked: s01-ball2003, s02-pontic2022, s03-kadim2022,
       s04-aubriot2018, s05-gbif-wcvp
ERROR agent.confidence: HIGH needs at least 3 specifics from S1-S5 sources (G4); 0 marked.
       Fewer is allowed, but then the record is not HIGH and agent.gaps says where Hermes looked
```

Their cause, read straight out of the committed record:

```
=== moussaka-greek-record.json ===
sources:  s01-ball2003  tier=S2  independent=True  in_wikipedia_refs=<UNSET>
          s02-pontic2022 tier=S2 independent=True  in_wikipedia_refs=<UNSET>
          s03-kadim2022   tier=S2  independent=True  in_wikipedia_refs=<UNSET>
          s04-aubriot2018 tier=S2  independent=True  in_wikipedia_refs=<UNSET>
          s05-gbif-wcvp   tier=S3  independent=True  in_wikipedia_refs=<UNSET>
items flagged specific: true  ->  intro: 0   about: 0   places: 0   chapters: 0
```

All three records are affected in the same way: `nasi-goreng` has 10 independent S1–S5 sources with
`in_wikipedia_refs` unset and 0 items flagged `specific`; `stuffed-leaves` has 7 and 0. Only `moussaka-greek`
trips the gate, because only it proposes **HIGH** — and G3/G4 are HIGH-only rules.

---

## 4. The evidence already exists — in the source sheets

This is the part that matters, because it means the fix is a transcription job, not more research.

`moussaka-greek-source-sheet.md` line 13 already records, for `s01-ball2003`:

> **yes** — absent from the EN and EL Wikipedia reference lists

and the sheet's fact table already enumerates **14 specifics** (line 47: *"G4 check: 14 specifics, all from S1–S5
sources with a locator"*). `REVIEW-research-pilot.md` §"Gate results" likewise records **G3 pass (5 sources)** and
**G4 pass (14 specifics)** in its hand-assessed table.

So the analysis was done and is written down. It was carried into the record in prose but not in the two fields the
checker reads. The stronger checker reads the fields, not the prose — and the fields are empty.

> **Note on the review's own table.** `REVIEW-research-pilot.md` §"Gate results" reports G3 and G4 as *pass* for
> `moussaka-greek`. That table is a hand assessment of the **source sheet**, and it is correct on the evidence. It is
> not the checker's verdict, and it does not survive the merge. The two are not in conflict about the facts — only
> about whether the facts reached the record.

---

## 5. The fix, and proof that it works

Three fields' worth of work per record — no research, no new sources, no change to any claim:

1. set `"in_wikipedia_refs": false` on every independent S1–S5 source, from the sheet's own "independent? (not in
   Wikipedia refs)" column;
2. flag `specific: true` on at least 3 items that carry an S1–S5 source id — the sheet already names them, and the
   checker verifies each flagged item is source-backed;
3. for G6, produce the reference `.txt` files from the Wikipedia article texts.

Applied to the three records and re-run against the merged tree's checker:

```
moussaka-greek   PASS: 0 error(s), 1 warning(s), dish 'moussaka-greek', confidence proposed HIGH
nasi-goreng      PASS: 0 error(s), 0 warning(s), dish 'nasi-goreng', confidence proposed MEDIUM
stuffed-leaves   PASS: 0 error(s), 0 warning(s), lineage 'stuffed-leaves', confidence proposed MEDIUM
```

**FAIL (2 errors) → PASS (0 errors)** for `moussaka-greek`, from the field values alone. The transcription was done
by a script that reads the source sheets (`~/.hermes/scripts/apply_pilot_g3_g4.py`) rather than by hand, so the
values come from the sheets and not from recollection.

For G6, the reference `.txt` files were produced for all three records and the reference-only check now passes for
every one:

```
moussaka-greek   PASS (reference originality only): 0 error(s), 0 warning(s), dish 'moussaka-greek'
nasi-goreng      PASS (reference originality only): 0 error(s), 0 warning(s), dish 'nasi-goreng'
stuffed-leaves   PASS (reference originality only): 0 error(s), 0 warning(s), lineage 'stuffed-leaves'
```

The remaining `1 warning(s)` on `moussaka-greek` is the G6 advisory itself — the HIGH-confidence record still wants
its Wikipedia distance check, which the second command supplies. All three records pass **both** commands with
`0 error(s)`.

Two traps found while fetching the reference texts, for whoever re-does this:

- `Sarma (food)` on English Wikipedia is a **disambiguation page** ("Sarma may refer to…"), not the dish. The
  correct title is `Sarma (food)`.
- `Gemista` **redirects to** `Dolma` — the two articles are the same text. Fetching both produces two identical
  files and an inflated reference set. One is enough.

The records also remain **valid against the record schema** after the change, and Biome formats them with no lint
errors.

---

## 6. What this does NOT change

- **No claim is wrong.** Every source, locator and statement in the three records stands. This finding is about two
  structured fields and a warning.
- **Nothing was published.** No live write, no `approved-live` label, no migration applied.
- **The merge is clean.** #310 and #312 touch disjoint paths; `git merge-tree` succeeds.
- **The other two records still pass** the stronger checker.

---

## 7. What the owner needs to decide

**The merge hazard is removed.** The three records now pass the stricter checker, so whichever order #310 and #312
merge in, the merged tree is green on its own terms. The finding no longer blocks the merge.

What remains is the owner's normal call:

1. **Merge order.** #310 first is the cheaper order — #312 then has to be re-checked under the stronger gate either
   way, and it now passes it. Merging #312 first would merge a *weaker* checker into `main` first, which is the one
   order that leaves a window in which the gate is weaker than it should be.
2. **Whether the field values should be reviewed before merge.** The transcription is mechanical and script-driven,
   and the values come from the source sheets the pilot already produced — but they are new assertions in a committed
   record, so a second pair of eyes is reasonable.
3. **G6 reference texts are not committed.** They live under `.work/atlas/*/reference/` and were fetched from
   Wikipedia. They are reproducible from the source sheets' URLs, but anyone re-running the G6 check needs to
   re-fetch them.

---

## 8. How to reproduce this finding

```bash
cd <repo>

# 1. the two checkers
git show origin/feature/atlas-research-sources:tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py > /tmp/check310.py
git show origin/docs/research-pilot-phase5:tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py > /tmp/check312.py
diff /tmp/check310.py /tmp/check312.py | head -40     # G3, G4, G6 exist only in 310

# 2. the merged tree keeps 310's checker
git merge-tree --write-tree origin/feature/atlas-research-sources origin/docs/research-pilot-phase5

# 3. the records against the merged checker
git show <merged-tree>:tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py > /tmp/check_merged.py
git show <merged-tree>:docs/research-pilot-phase5/moussaka-greek-record.json > /tmp/m.json
python3 /tmp/check_merged.py /tmp/m.json --sources-dir .work/atlas/dish-moussaka-greek/sources
# -> FAIL: 2 error(s), 2 warning(s)   (against the PRE-FIX record)

# 4. the FIXED record, same checker
python3 /tmp/check_merged.py docs/research-pilot-phase5/moussaka-greek-record.json \
  --sources-dir .work/atlas/dish-moussaka-greek/sources
# -> PASS: 0 error(s), 1 warning(s), dish 'moussaka-greek', confidence proposed HIGH

# 5. and the G6 half, which needs the reference texts
python3 /tmp/check_merged.py docs/research-pilot-phase5/moussaka-greek-record.json \
  --reference-dir .work/atlas/dish-moussaka-greek/reference
# -> PASS (reference originality only): 0 error(s), 0 warning(s), dish 'moussaka-greek'
```

Step 3 needs the *pre-fix* record, which is `git show <merged-tree>:...` — the merged tree was computed before the
fix. To reproduce the original failure from the current branch, remove the two field sets from the record and
re-run.
