# Bundle receipt — `laksa`

The first ledger row in the platform's history: `public.gus_bundles_applied`
row **#1** is this bundle.

| | |
|---|---|
| **Dish** | `laksa` (`11c79d7b-4bfc-5791-8fd6-091802fa45ba`) |
| **Bundle** | `docs/bundles/laksa.depth.yaml` |
| **Bundle key** | `laksa.depth` |
| **Bundle SHA-256** | `7c533055d6509edcc40327bc4fdfe8c7ac97ee388df4327e9fefefe08c009db3` |
| **Importer** | `gustale-import/1` |
| **Applied at** | `2026-12-03 04:43:55.148253+00` |
| **Applied by** | `gustale-import` |
| **Carried by** | commit `49c5c1c` — *feat(db): the laksa bundle -- the SECOND production depth bundle (#392)* |
| **Approved by** | owner `approved-live` label on PR #392, plus an explicit go for this apply |
| **Where it ran** | `/home/gustale/gustale-rebuild-checkout` on the VPS, through the guard |

## The change

**43 inserts, 0 updates, 0 deletes**, in **one transaction**.

| table | insert | update | delete |
|---|---|---|---|
| `sources` | 10 | 0 | 0 |
| `dish_culture_items` | 10 | 0 | 0 |
| `dish_dish_ingredient_categories` | 8 | 0 | 0 |
| `dish_journey_beats` | 6 | 0 | 0 |
| `dish_ingredients` | 4 | 0 | 0 |
| `dish_lineages` | 2 | 0 | 0 |
| `dish_venues` | 2 | 0 | 0 |
| `dish_journey_movements` | 1 | 0 | 0 |

**No row was updated and no row was deleted.** The live `laksa` row already
existed and held no depth content at all, so the bundle only ever added.
Nothing that was already on the page was touched.

## Why these ten cards

The bundle was curated down from a research pool of **41 rows** to **10
shipped culture items**. The full pool, with source, locator, confidence and
evidence kind per row, is committed at
`docs/research-pilot-phase5/laksa-depth/laksa-culture-rows.json` — the same
shape as the Chongqing pilot (28 research rows, 7 shipped).

**Ten sources ship** because the bundle declares only the sources its ten
cards actually cite. The importer inserts every declared source, so an
uncited source would have become a live row that no page references.

## The three guards that stood between the bundle and live

1. **The bundle binding.** `scripts/live-declared-changes.txt` records this
   exact digest and these exact per-action deltas. The importer refuses any
   other delta, so an approval to apply *this* bundle is not an approval to
   write anything else.
2. **The live-approval gate.** `scripts/check-live-approval.sh` reads the
   owner's `approved-live` label at the PR's head SHA. The local run
   reported `LIVE_APPROVAL_GATE=missing_label` before the label and
   passed after it.
3. **The guard's three signals.** `scripts/gustale-import` reaches live only
   when the calling script is on the guard's allowlist (read from the call
   stack), `GUSTALE_LIVE_DB_ALLOW=1` is set for the invocation, and
   `GUSTALE_LIVE_PURPOSE` names this exact operation.

## What was measured, and how

| check | result |
|---|---|
| dry run against live | 43 changes, **nothing written** |
| digest on the VPS checkout | `7c533055…` — identical to the reviewed bytes |
| duplication check | 25 claims against **1438** published intros (the whole corpus: slug sets match live exactly) |
| sameness check | passed |
| reader-text leak guard | passed — 0 findings |
| locator gate | 18/18 — every locator resolves in the capture of the source it names |
| ledger row | row #1, `bundle_sha256` = the reviewed digest, `row_deltas` recording every table |
| `edit_history` | exactly **one** `bundle_apply` row, naming the same digest |
| `GET /api/dishes/laksa/depth` | **HTTP 200**, `culture` = 10 cards, `venues` = 2 |

**The ledger row and the `edit_history` row carry the same digest**, so the
database can prove which bytes were applied without consulting the repo.

## The page

`https://gustale.com/dishes/laksa` — HTTP 200, with the ten culture cards
and the two venues, each with its citation and its evidence label.

**Zero research-key leaks.** The rendered page carries no source key
(`s19`), no `gus-NNN`, no `.sql` or `.yaml` filename, no capture filename,
and none of the research commentary ("in the same paragraph", "the source
does not say", "the source's own framing"). The API response was scanned
against the same patterns: 0 findings.

## What this bundle deliberately does not claim

- **No birthplace.** The reviewed sources disagree, and none establishes
  one, so the cards say the regions cannot be reconciled into a single
  origin rather than picking a winner.
- **No settled origin of the name.** The card records the disagreement.
- **No date for the Johor palace story.** The accounts differ about the
  year, so the card says they disagree and no year is given.
- **No 344-page sweep.** The Indonesian heritage inventory entry carries no
  start date, and only its Riau entry was read — the scope note says so.
- **No claim that the southern form came first.** The northern fish-stock
  laksa is a separate dish that shares the name.
