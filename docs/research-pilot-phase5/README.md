# Research pilot, Phase 5 — source sheets and validated records

Prepared: 2026-11-23 · Companion to `REVIEW-research-pilot.md` in this directory.

These are the working artefacts of the Phase 5 research pilot, committed here so that the research record is
reviewable and survives independently of the agent's working tree (the `.work/` tree is git-excluded and was the
site of a truncated write on 2026-11-23 — see §10 of the review report).

**Nothing here is published.** The records are at review state A5. They have not been written to live, and the
`approved-live` label has not been applied to anything.

## Contents

| file | what it is |
|---|---|
| `REVIEW-research-pilot.md` | **The review report.** Gate compliance, verified vs unverified claims, before/after against the live records, throughput and requests per record, the eggplant storage proposal, and what needs the owner. |
| `FINDING-checker-merge.md` | **The merge finding.** Why `moussaka-greek` failed the stricter checker that PR #310 brings, what was missing, and what was done about it. |
| `moussaka-greek-source-sheet.md` | Source sheet for the moussaka dish pilot (5 sources, 97 lines). |
| `moussaka-greek-record.json` | The validated Atlas record. Checker: `PASS: 0 error(s), 0 warning(s)`, confidence proposed **HIGH**. |
| `nasi-goreng-source-sheet.md` | Source sheet for the nasi goreng dish pilot (10 sources, 259 lines). |
| `nasi-goreng-record.json` | The validated Atlas record. Checker: `PASS: 0 error(s), 0 warning(s)`, confidence proposed **MEDIUM**. |
| `stuffed-leaves-source-sheet.md` | Source sheet for the lineage pilot (7 sources, 25 located specifics, 248 lines). |
| `stuffed-leaves-record.json` | The validated Atlas record. Checker: `PASS: 0 error(s), 0 warning(s)`, confidence proposed **MEDIUM**. |
| `eggplant-source-sheet.md` | The "How it travelled" source sheet (29 located specifics, 224 lines). **No record** — the Atlas has no `ingredient` kind, and the storage proposal is §7 of the review report. |
| `chongqing-hot-pot-source-sheet.md` | Source sheet for the Chongqing hot pot dish pilot (24 sources assessed, 19 carried, 249 lines). Source tier of the carried set: 8 S2, 5 S3, 1 S5, 5 S6. |
| `chongqing-hot-pot-brief.md` | The dish brief for the Chongqing hot pot pilot — the nearest relative, the strongest real story, how much it varies, what leads, and eat it or cook it. |
| `chongqing-hot-pot-record.json` | The validated Atlas record for Chongqing hot pot. Checker: `PASS: 0 error(s), 1 warning(s)` against the sources, the Wikipedia references and the 1,438-page catalogue; confidence proposed **MEDIUM**. |
| `chongqing-hot-pot-diff.md` | The record against the live record: every live claim kept, removed or contradicted, and why. |
| `chongqing-hot-pot-verify-report.md` | The stage-3 verification: the three gates, the three hand G6 comparisons, the vocabulary decisions and the twelve gaps. |
| `laksa-source-sheet.md` | Source sheet for the **laksa** bundle (22 sources, 64 facts, every locator located). The research record behind `docs/bundles/laksa.depth.yaml`. |
| `laksa-source-ledger.json` | The machine-verified ledger for that sheet: every quote, with its tier and its Wikipedia-reference-list status. |
| `laksa-captures/` | The **22 source captures** the sheet's source table names, committed so the evidence survives independently of the agent's working tree (1.6 MB — far smaller than the 87 MB corpus the earlier pilots kept out of the repository). `scripts/check-bundle-locators.py` reads these. |

## The laksa bundle's locators

`docs/bundles/laksa.depth.yaml` carries **49 locators**. A locator is a pointer into a source, and a pointer can
point at a place that does not exist, so every locator is checked against the capture of the source it names:

```bash
python3 scripts/check-bundle-locators.py \
  --bundle docs/bundles/laksa.depth.yaml \
  --research docs/research-pilot-phase5/laksa-captures
# 49/49 locator(s) resolve in their own capture
```

Four differences are capture artefacts and are normalised away: PDF soft hyphens, a locator that quotes from
mid-sentence (so its first character is lower case where the capture capitalises it), markdown links, and a locator
that quotes the first part of a passage and stops. `scripts/rehearse-laksa.sh` runs this check **before** it touches
a database.

## Re-running the checks

```bash
cd <repo>
python3 tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py \
  docs/research-pilot-phase5/nasi-goreng-record.json
```

Run against the committed copy this reports `PASS: 0 error(s), 1 warning(s)`. The single warning is expected and
informational:

> `originality: run with --sources-dir to check wording against the sources`

The originality gate needs the source text to compare the record's wording against, and the source text is not
committed (87 MB). Passing `--sources-dir` with the retained corpus in place clears it — as it did when the records
were validated:

```bash
python3 tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py \
  .work/atlas/dish-nasi-goreng/record.json --sources-dir .work/atlas/dish-nasi-goreng/sources
# PASS: 0 error(s), 0 warning(s), dish 'nasi-goreng', confidence proposed MEDIUM
```

`--sources-dir` and `--reference-dir` are mutually exclusive: the first checks wording against the retrieved source
corpus (gates G1–G5), the second checks the record's wording against the Wikipedia article (gate G6). Run both:

```bash
# G1-G5: wording against the source corpus
python3 tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py \
  docs/research-pilot-phase5/moussaka-greek-record.json \
  --sources-dir .work/atlas/dish-moussaka-greek/sources
# PASS: 0 error(s), 1 warning(s), dish 'moussaka-greek', confidence proposed HIGH

# G6: distance from the Wikipedia article
python3 tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py \
  docs/research-pilot-phase5/moussaka-greek-record.json \
  --reference-dir .work/atlas/dish-moussaka-greek/reference
# PASS (reference originality only): 0 error(s), 0 warning(s), dish 'moussaka-greek'
```

The `1 warning(s)` above is the G6 advisory — the HIGH confidence record still needs its Wikipedia distance check,
which the second command supplies. All three records pass both commands with `0 error(s)`.

The checker reads the record's own `sources` array; the retained source files (PDFs and extracted text) live in the
agent's working tree under `.work/atlas/*/sources/` and are not committed — they are 87 MB and are trimmed once the
records are published. The Wikipedia article texts used by G6 live under `.work/atlas/*/reference/` and are also not
committed. Every source URL needed to re-fetch them is in the source sheets.

## What a reader should take from this

The three records carry **5, 10 and 7 independent sources** respectively, against a live corpus where every pilot
record had **one** source (Wikipedia) and **zero** statements. The Chongqing hot pot record carries **19**.

The Chongqing record differs from its first draft in kind, not only in size. The draft asserted a birthplace
(`originated_in: Chongqing`), a creator (the Ma brothers), five place entities that matched no catalogue code,
a `simmer` technique that is not in the live vocabulary, and no family at all. The sources will support none of
those: the scholarship says the birthplace cannot be established, the 1926 and 1934 restaurant dates disagree
with each other, the catalogue has no rows for the wharves or the streets, the live technique is `simmering`,
and `chinese-hot-pot` is the real family. The record was rewritten against the live vocabulary and the
disputes carried rather than settled — which is the point of the pilot. Each new record attaches a locator and an excerpt to
every fact, states which claims it could not support, and refuses to claim a place of origin for a dish for which no
located source states one.
