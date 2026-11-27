# The `editorial_review_queue` geo-join is name-only — a latent fan-out

**Found:** 2026-11-25, while closing PR #317.
**Status:** latent. It does **not** fan out on live data today. It is a
defect in the query's shape, not in the data it currently runs against.

## The concern

`db/migrations/0039_journey_place_queue.sql`, in the queue INSERT:

```sql
LEFT JOIN geo_entities g ON g.name = b.place_name
```

The join is on **name alone**. `geo_entities.name` is **not unique** — it
carries no unique constraint, and in practice the same name appears on
several rows with a different `entity_type`. On live:

| name | rows |
|---|---|
| Central | 8 |
| Western | 8 |
| Northern | 8 |
| Eastern | 6 |
| Saint John | 5 |
| Amazonas | 4 |

and the duplicates are often of **different kinds** — `American Samoa`
exists as both a `country` and a `region`.

Because the join is a `LEFT JOIN` and the row is inserted once per
joined row, a place name that matches N `geo_entities` rows produces N
queue rows for the same `(dish, place)`. The migration's own distinct
step — `SELECT DISTINCT … GROUP BY b.dish_id, b.place_name` — dedupes
the **journey beats**, not the **join**, so it does not prevent this.

## What was measured

Against live:

- the join produces **31 rows** and the base query produces **31 rows**
  — no fan-out today;
- **no** queued `place_name` matches more than one `geo_entities` row;
- **no** duplicate `(subject_id, subject_value)` queue rows exist;
- 6 of the 31 queue rows resolved to a geo entity, each to exactly one.

So the defect is **latent**. It bites when a journey names a place whose
name is ambiguous in `geo_entities` — "Central", "Northern" and "Eastern"
are ordinary region names, and a journey that names one of them would
fan out.

## Why it is not fixed here

**0039 is applied to live.** Its effects are there: the live
`editorial_review_queue_category_check` constraint includes
`journey_place_without_association` (0039 adds it), and all 31 live
queue rows carry the `detail` shape only 0039's INSERT produces
(`geoEntityType`, `existingAssociations`, `firstSequence`).

Its ledger row is not filed under `0039_journey_place_queue.sql` — the
live ledger's closest row is `gus-238-journey-editorial-fields`, whose
checksum matches a different file — so the ledger does not by itself
say 0039 ran. The schema does. Either way, an applied migration is
immutable, so the fix belongs in a **new** migration, which would have
to:

1. disambiguate the join — match on `entity_type` as well as name, or
   pick the single best row per name deterministically (prefer
   `status = 'active'`, then a fixed tie-break such as `id`);
2. **delete the duplicate queue rows** the old join may already have
   produced, if any are found;
3. keep the `detail->>'geoEntityId'` / `geoEntityType'` values pointing at
   a row a reviewer can actually act on.

## The risk if it is left

A reviewer sees the same place in the queue more than once and resolves
it twice — which is exactly the failure the migration's own
distinct-one-row-per-(dish, place) comment says it is preventing. The
detail block would also carry an arbitrary `geoEntityId`, so the
"does this place resolve to a known entity?" hint a reviewer relies on
could point at the wrong row — for example a `region` when the journey
meant a `country`.

**Suggested action:** raise a new migration against the geo-join, once the
owner decides whether the queue's `geoEntityId` should mean "the place
named in the journey" (a `place`/`region`/`country` row) or "any entity
with that name".
