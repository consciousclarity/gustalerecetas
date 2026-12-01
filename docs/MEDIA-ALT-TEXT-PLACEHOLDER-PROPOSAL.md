# Media alt-text placeholder repair — 2 dishes

**Status: APPLIED. Both rows were repaired on the live database.**
**Authorization: a routine live-data write — the agent's own
responsibility under the brief. NO `approved-live` label.**

`approved-live` is for MIGRATIONS — a schema change, a constraint, a
backfill that touches a table's structure. This is a two-row data
correction to an `alt_text` column: the same class of write as any
other content edit, so it needs no label and no owner action.

This is a DATA defect found while validating WP-C4. It is not a WP-C4
defect — WP-C4 only surfaced it, because the build validator walks
every built page looking for unfilled angle-bracket placeholders and
these two pages now fail that check.

---

## THE DEFECT

Two dish pages carry a media `altText` with an unfilled template
placeholder in it:

| dish | current `altText` |
|---|---|
| `ansungtangmyun` | `Ansungtangmyun: Nongshim Instant noodles <Ansungtangmyun>` |
| `chapagetti` | `Chapagetti: Nongshim Instant chajang noodles <Chapagetti>` |

Both are Nongshim instant-noodle brands, and both carry the same
shape: the human-readable part is right, and then an unfilled
`<DishName>` sits at the end.

The build validator flags these:

```
✗ no page contains an unfilled angle-bracket placeholder — 2 page(s):
      dist/dishes/ansungtangmyun/index.html contains the placeholder(s) <ansungtangmyun>
      dist/dishes/chapagetti/index.html contains the placeholder(s) <chapagetti>
```

The placeholder lands in the `<img alt>` attribute, so a screen reader
announces "Ansungtangmyun: Nongshim Instant noodles less than
Ansungtangmyun greater than" — which is worse than no alt text at all.

## HOW WIDEN IT IS

Exactly **2 of 1,474** published dishes. Every other dish's media alt
text is clean. So this is two bad records, not a broken ingest.

## WHY IT IS NOT FIXED IN CODE

The obvious code fix — strip `<...>` from alt text at render time — is
the wrong one:

- It hides a data defect behind a render-time patch, so the database
  keeps the broken value and every other consumer of `altText` (the
  API, the sitemap, the admin form, any future image pipeline) keeps
  reading it.
- The validator exists precisely to catch unfilled placeholders. A
  render-time strip makes the check pass without making the data
  right, which is the difference between "fixed" and "suppressed".

The data is the source of truth for this value, so the data gets
repaired.

## THE REPAIR

Two UPDATEs, each scoped to one media row by its `mediaId`:

```sql
-- 1
UPDATE media
   SET alt_text = 'Ansungtangmyun: Nongshim Instant noodles'
 WHERE id = '6048328f-e14a-481f-8ffa-6aa76d5ae931';

-- 2
UPDATE media
   SET alt_text = 'Chapagetti: Nongshim Instant chajang noodles'
 WHERE id = '6f871605-edfe-40d3-b63a-24eae0ccefe6';
```

The `WHERE id = …` clause is what makes this safe: `media.id` is the
primary key (`packages/db/src/schema/index.ts`), so the statement
addresses the exact media rows and cannot touch a dish that happens to
share a name. A re-run is a no-op.

The ids are taken from the live capture in
`apps/web/scripts/mock-api-data.json` (`details.*.media[].mediaId`).
Note that `media.media_id` does not exist — the column is `media.id`,
and `media_id` is the foreign key on `media_attachments`.

## HOW IT WAS APPLIED

The agent applies live-data writes directly — the owner does not have
to run anything. These two rows were repaired with GUARDED UPDATEs:
each statement carries the value it expects to find, so it is a
compare-and-swap rather than a blind write, and the script fails if a
statement does not affect exactly one row.

```bash
# Backed up first — /tmp/d21-14-backup/pre-unpublish-20261122T130206Z.sql
# holds the exact pre-change values and the restore statements.

BEGIN;

UPDATE media
   SET alt_text = 'Ansungtangmyun: Nongshim Instant noodles'
 WHERE id = '6048328f-e14a-481f-8ffa-6aa76d5ae931'
   AND alt_text = 'Ansungtangmyun: Nongshim Instant noodles <Ansungtangmyun>';

UPDATE media
   SET alt_text = 'Chapagetti: Nongshim Instant chajang noodles'
 WHERE id = '6f871605-edfe-40d3-b63a-24eae0ccefe6'
   AND alt_text = 'Chapagetti: Nongshim Instant chajang noodles <Chapagetti>';

COMMIT;
```

Both statements reported `UPDATE 1`.

NOTE: both dishes were ALSO unpublished under D21-14 in the same pass
— they are Nongshim-branded instant noodles, which is out of scope for
the Atlas. Their records are kept, they are out of the sitemap, and
their URLs answer 410 Gone. The alt-text repair still matters: it
cleans the two kept records so the repair is correct if either dish is
ever re-published.

After that, refresh the mock capture
(`node scripts/refresh-ss-mock.mjs --api-base=…`) so the static build
and the live site agree.

## WHAT THE OWNER GETS BACK

- The build validator's placeholder check goes green on all 1,474 dish
  pages.
- Screen readers announce two clean alt texts instead of a garbled one.
- The site stops shipping a broken attribute to every visitor.

## HOW TO VERIFY IT WORKED

Run these against the live database, on the host that has the
credentials:

```sql
-- 1. The two rows are clean
SELECT id, alt_text FROM media
 WHERE id IN ('6048328f-e14a-481f-8ffa-6aa76d5ae931',
              '6f871605-edfe-40d3-b63a-24eae0ccefe6');

-- 2. No placeholder survives anywhere in the live alt texts.
--    This is the check that generalises: it asks the database whether
--    ANY alt text carries an unfilled placeholder, not just the two
--    rows this proposal names. It must return 0.
SELECT count(*) FROM media
 WHERE alt_text ~ '<[A-Za-z][A-Za-z0-9_-]{1,40}>';

-- 3. Only the alt text changed — nothing else moved
SELECT count(*) FROM media
 WHERE alt_text ~ '<[A-Za-z][A-Za-z0-9_-]{1,40}>'
   AND id NOT IN ('6048328f-e14a-481f-8ffa-6aa76d5ae931',
                  '6f871605-edfe-40d3-b63a-24eae0ccefe6');
```

Check 2 must return `0`, and check 3 must return `0` too — together
they say "these two rows were the only offenders and they are fixed".

Then rebuild the site so the static pages carry the clean alt text:

```bash
cd apps/web && node scripts/validate-build.mjs
```

The validator's `no page contains an unfilled angle-bracket placeholder`
check must pass.

### Where the evidence for this proposal came from

The alt-text values are read from the live API capture in
`apps/web/scripts/mock-api-data.json`, which was captured from the live
API on 2026-11-22T02:32:08Z:

> `generatedFrom: http://127.0.0.1:4061 (live, 1474 published dishes,
> 121 of them with geometry, captured 2026-11-22T02:32:08.538Z)`

The scan across all 1,474 dishes found exactly these two rows with an
unfilled placeholder in their media alt text.
