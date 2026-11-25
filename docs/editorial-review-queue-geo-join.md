# The editorial_review_queue geo-join

**A note, not a change.** This belongs to neither PR #315 (the 0071 content
migration) nor PR #317 (the archival-scan media work). It is written down so
the next person to touch the journey-place queue knows what is behind it.

## The concern, in two lines

Migration `0039_journey_place_queue.sql` finds the geo entity for a journey
place by an **exact name match** (`LEFT JOIN geo_entities g ON g.name =
b.place_name`), so seven of the eleven open `journey_place_without_association`
rows have **no `geoEntityId` at all** — their place is free text
("Global", "Levantine cities", "Egypt / Levant", "Batavia", "Soerabaja",
"Padang", "The Hague") and no geo entity carries that exact name.

Because the row carries no geo entity, an editorial tool that joins the queue
to the geo table on `detail->>'geoEntityId'` sees a null and the place
disappears — seven of the eleven places a reviewer was asked to resolve
cannot be located on the map, and the four that can ("Goa", "New York",
"Portugal", "United Kingdom") are reachable only by exact string equality.

## The evidence

Measured on the test database (`gustale_ci`, the live catalogue's shape):

```
   place_name    | exact_name_matches | loose_matches
------------------+--------------------+---------------
 Batavia          |                  0 |             0
 Egypt / Levant   |                  0 |             0
 Global           |                  0 |             0
 Levantine cities |                  0 |             0
 Padang           |                  0 |             0
 Soerabaja        |                  0 |             0
 The Hague        |                  0 |             0
 Goa              |                  1 |             2
 New York         |                  1 |             1
 Portugal         |                  1 |             1
 United Kingdom   |                  1 |             1
```

The four that resolve do so on **exact** equality. "Goa" has two loose
matches and one exact — a different `geo_entities` row would have been
picked by any looser rule, so the join is not merely incomplete, it is
brittle in the other direction too.

Note that "Global", "Levantine cities" and "Egypt / Levant" are not places
at all. They are regions and a catch-all. No geo entity should ever carry
those names, so the join **cannot** be fixed by widening it — the queue row
is a legitimate "this place name is not a place we know" signal, and it
needs a different resolution path (a region, a manual mapping, or a
different category) rather than a better join.

## What this is NOT

- It is not a live-data defect that needs fixing today. The queue is a
  **review backlog**: every row is a place a human still has to resolve.
  A row with no geo entity is a row that needs more work, not a bug that
  needs a patch.
- It is not a correctness bug in the site's dish pages. The queue is
  internal; nothing the visitor sees depends on it.
- It does not block either PR. `0039` is applied and immutable (Rule 11),
  and neither #315 nor #317 touches this table or this join.

## What a future change would have to decide

1. **Which join is meant.** Is the queue row keyed on the geo entity, or on
   the free-text place name? The two give different answers for these
   seven rows, and the code that reads the queue has to pick one.
2. **What a region is.** "Global" and "Levantine cities" need a home. Either
   a `geo_entities` row of a new kind, or a queue category that says
   "this name is not a place".
3. **Whether "Batavia" and "Soerabaja" should resolve.** They are the
   historical names of Jakarta and Surabaya. Whether the catalogue should
   carry historical names as aliases of the modern place, and whether the
   journey should name the place as it was named at the time, is an
   editorial decision about the dish journeys themselves — not a join
   decision.

Until those three are answered, the join is left exactly as `0039` wrote
it, and this note records why.
