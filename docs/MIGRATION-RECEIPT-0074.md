# MIGRATION RECEIPT — 0074_anatomy_illustration_jobs

Applied to **live** production on 2026-12-06 under the owner's `approved-live`
authorisation, after PR #418 merged to `main`.

## THE ARTEFACT

| | |
|---|---|
| Migration | `db/migrations/0074_anatomy_illustration_jobs.sql` |
| sha256 | `0391f7146da31e0d0c63272c0ef05746d314576282b16bc268bf809bd797bfa0` |
| `main` at apply time | `d90c9969f89926d573307ad803431127d4797d0e` |
| Command | `bash scripts/apply-migration-live.sh db/migrations/0074_anatomy_illustration_jobs.sql` |
| Result | `LIVE_MIGRATION_OK=1` |

The declared changes were bound to that exact sha256 in
`scripts/live-declared-changes.txt` (lines 151–153):

```
0391f7146da31e0d0c63272c0ef05746d314576282b16bc268bf809bd797bfa0  media +0
0391f7146da31e0d0c63272c0ef05746d314576282b16bc268bf809bd797bfa0  dish_anatomy_parts +0
0391f7146da31e0d0c63272c0ef05746d314576282b16bc268bf809bd797bfa0  dish_venues +0
```

**Every declared delta is `+0`.** The migration is strictly additive: it
creates objects and adds nullable columns, and it touches **no existing row**.

## WHAT THE GATE DID

`scripts/apply-migration-live.sh` ran its full sequence, in order:

1. **The snapshot** — the row counts before the write.
2. **The fixture check** — the preview fixtures must not be on live.
3. **The dry run** — a restore of live onto the dedicated test Postgres, with
   the migration and the count check run there. A failure here stops
   everything and live is never touched.
4. **The apply** — the migration AND the count check in **one transaction**, so
   a failed check rolls the migration back.
5. **Independent verification** — the counts read back on a separate
   connection and compared against the declared deltas.

The gate's own report:

```
--- the diff against the snapshot ---
IDENTICAL: every table count except the declared ones is unchanged
  declared: dish_anatomy_parts +0
  declared: dish_venues +0
  declared: media +0

--- the fixture check, again, AFTER the apply ---
  still no fixture row — correct

LIVE_MIGRATION_OK=1
```

## INDEPENDENT VERIFICATION

Read back from the live `shared-postgres` container on the `gustale`
database, **not** from the gate's own report:

| Probe | Before | After |
|---|---|---|
| `anatomy_illustration_jobs` table exists | 0 | **1** |
| `anatomy_illustration_jobs` column count | — | **19** |
| `media` new columns present | 0 | **4** |
| `dish_anatomy_parts` new columns present | 0 | **2** |
| `media` rows | 1340 | **1340** |
| `dish_anatomy_parts` rows | 8 | **8** |
| `dish_venues` rows | 23 | **23** |
| `anatomy_illustration_jobs` rows | — | **0** |

The four `media` columns: `asset_version`, `scope_caption`, `provenance`,
`is_ai_illustration`.

The two `dish_anatomy_parts` columns: `asset_version`, `review_state`.

`dish_anatomy_parts` already carried `label`, `label_zh` and `what_it_does`
from the earlier Phase A reader-text migration; those three were **not**
re-added and **not** modified.

### THE LEGACY ROWS ARE UNTOUCHED

All 8 existing Chongqing anatomy parts have:

```
parts_asset_version_nulls = 8
parts_review_state_nulls  = 8
```

Both new columns are NULL on every legacy row. The reader path treats a NULL
`asset_version` as "not version-pinned", so the hand-authored drawing and its
eight annotations keep rendering exactly as before — confirmed below.

## THE LIVE SITE AFTER THE APPLY

| Container | Image | Status |
|---|---|---|
| `gustale-api` | `gustale-api:d90c9969f89926d573307ad803431127d4797d0e` | healthy (FailingStreak 0) |
| `gustale-web-geo` | `gustale-web-geo:live-data-d90c996-geo` | healthy |

| Probe | Status |
|---|---|
| `https://gustale.com/` | 200 |
| `https://gustale.com/dishes/laksa/` | 200 |
| `https://gustale.com/dishes/pho-vietnamese/` | 200 |
| `https://gustale.com/dishes/chongqing-hot-pot/` | 200 |
| `https://api.gustale.com/health` | 200 |
| `https://api.gustale.com/api/dishes/laksa` | 200 |
| `https://api.gustale.com/api/dishes/laksa/depth` | 200 |
| `https://api.gustale.com/api/dishes/chongqing-hot-pot/depth` | 200 |

## ZERO PREVIEW LEAK

The Phase C preview fixture is committed in the repository but must never be
served by production:

| Probe | Status |
|---|---|
| `https://gustale.com/preview/laksa-illustration.jpg` | **404** |
| `https://gustale.com/media/preview/laksa-illustration.jpg` | **404** |

The production build strips `dist/preview/` entirely (verified in the local
mock build: `dist/preview` does not exist and no `laksa-illustration*` file is
in `dist`).

## THE LEGACY ANATOMY STILL SERVES

`GET /api/dishes/chongqing-hot-pot/depth` on live returns the anatomy with
its media and **all 8 parts**, with their coordinates intact:

```
media url: /media/dishes/chongqing-hot-pot/anatomy.svg
media alt: A top-down line diagram of a nine-cell Chongqing hot pot set
parts: 8
   1 'The pot' 19.81 41
   2 'Grid walls' 29.25 33
   3 'The cells' 35 51
   4 'Holes and one broth' 40.75 57.6
```

## WHAT WAS DELIBERATELY NOT DONE

- **The laksa illustration fixture was NOT written into the live database.**
  `anatomy_illustration_jobs` has **0 rows** and no `media` row was added.
  The fixture exists only as a local preview asset.
- No dish record was changed. The migration touched no existing row.
- No image was generated against the live MiniMax key.
