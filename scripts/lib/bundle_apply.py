"""
The WRITE side: one transaction, the rows, the edit_history row, the
ledger row.

THE TRANSACTION

Everything is written in ONE transaction. If any part fails, nothing
is written. There is no partial apply: the database never ends up
with the rows but not the ledger, or the ledger but not the rows.

The order inside the transaction is fixed and it is the dependency
order:

  1. `sources` -- a culture item points at one;
  2. `dish_culture_items` -- a translation points at one;
  3. `dish_culture_item_translations`;
  4. `dish_venues`;
  5. `dish_venue_translations`;
  6. `edit_history` -- so the write is attributable;
  7. `public.gus_bundles_applied` -- the ledger row.

THE LEDGER ROW

The ledger row is written LAST, and it is written even when the
diff was empty but an apply happened -- which is the ADOPTION case.

THE ADOPTION CASE, AND WHY IT IS DIFFERENT

On a database that already has the pilot's rows -- live, after the
Chongqing pilot was applied by hand -- the first bundle apply finds
the state ALREADY CONVERGED. The diff is empty. So there is no
"previous apply" for this bundle: the ledger has no row for this
`bundle_key`.

What should happen? Two answers are possible and only one is right:

  * "nothing happened, so write nothing" -- then the ledger never
    learns that this bundle is the current state of this bundle, and
    the next apply has nothing to supersede. The ledger stays
    permanently EMPTY for this dish, and the ledger's promise -- "the
    current state of this bundle is the latest non-superseded apply"
    -- is false.

  * "write an ADOPTION row with zero deltas" -- the ledger records
    that this bundle's content IS the database's content, as of now.
    The row has the bundle's sha256 and an empty delta set. The next
    apply supersedes it normally.

So the rule is: **the ledger gains exactly one row the first time a
bundle converges on a database, and exactly zero rows on every later
run.** That is what makes the ledger's row count a usable signal:
one row per apply, plus one adoption row, and never a second row for
the same content.

THE `superseded_by` POINTER

The pointer runs OLD -> NEW. The row that this apply replaces has its
`superseded_by` set to the NEW row's id; the new row's `superseded_by`
is NULL. That is what makes the table's partial index --
`WHERE superseded_by IS NULL` -- mean "the current apply", which is
how the design proposal defines the bundle's current state.

The new row's id is PRE-GENERATED, so the pointer can be set in the
same statement that inserts the new row, with no second pass.
"""

from __future__ import annotations

import uuid
from typing import Any

from bundle_diff import Diff

#: The version of the importer, recorded on every ledger row so a
#: bundle applied by an older importer can be recognised.
IMPORTER_VERSION = "gustale-import/1"


def _q(value: Any) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return repr(value)
    return "'" + str(value).replace("'", "''") + "'"


def _placeholders(n: int) -> str:
    return ", ".join(["%s"] * n)


def write_bundle(bundle: Any, conn: Any, diff: Diff) -> None:
    """Write the bundle, the edit_history row and the ledger row."""
    from bundle_apply_rows import write_rows

    write_rows(bundle, conn, diff)

    # The edit_history row. The columns are the ones the table really
    # has: `target_type`, `target_id` (a uuid), `action`, `diff`
    # (jsonb), `comment`.
    #
    # `user_id` is NULL: there is no FK from edit_history to users on
    # live, and a NULL is the honest value for a write made by a script
    # rather than by a person at a desk.
    #
    # `diff` carries the KEYED diff -- the rows that changed and the
    # columns that changed on each -- not a count. A count is not a
    # state, so a history row that records only counts cannot be used
    # later to work out what actually happened.
    import json

    diff_payload = {
        "bundle_key": bundle.bundle_key,
        "bundle_sha256": bundle.sha256,
        "changes": [
            {
                "table": c.table,
                "action": c.action,
                "key": {k: str(v) for k, v in c.key.items()},
                "changed_columns": sorted(c.changed_columns),
            }
            for c in diff.changes
        ],
    }

    dish_id = conn.query(
        "SELECT id::text AS id FROM public.dishes WHERE slug = %s", [bundle.dish_slug]
    )
    conn.execute(
        """
        INSERT INTO public.edit_history
            (user_id, target_type, target_id, action, diff, comment)
        VALUES (%s, %s, %s, %s, %s::jsonb, %s)
        """,
        [
            None,
            "dish",
            dish_id[0]["id"] if dish_id else None,
            "bundle_apply",
            json.dumps(diff_payload, ensure_ascii=False, default=str),
            f"bundle {bundle.bundle_key} sha256 {bundle.sha256}",
        ],
    )

    _write_ledger_row(bundle, conn, diff)


def _write_ledger_row(bundle: Any, conn: Any, diff: Diff) -> None:
    """The `gus_bundles_applied` row, and the pointer it supersedes.

    The ledger table is created by migration 0073. If it is absent,
    the apply REFUSES: writing the rows without the ledger would
    leave the database in a state the ledger cannot describe, and the
    next apply would not know what it was superseding.
    """
    exists = conn.query(
        "SELECT to_regclass('public.gus_bundles_applied')::text AS t"
    )
    if not exists or not exists[0].get("t"):
        raise RuntimeError(
            "the table public.gus_bundles_applied does not exist. Apply "
            "migration 0073_bundles_applied_ledger.sql first: without the "
            "ledger, an apply would write rows that nothing records, and the "
            "next apply would not know what it was superseding."
        )

    import json

    # The new row's id is pre-generated so the pointer can be set in
    # the same transaction, without a second read of the new row.
    new_id = str(uuid.uuid4())

    # The row this apply replaces: the current apply for this
    # `bundle_key`, which is the one with no `superseded_by`.
    current = conn.query(
        """
        SELECT id::text AS id
        FROM public.gus_bundles_applied
        WHERE bundle_key = %s AND superseded_by IS NULL
        ORDER BY applied_at DESC
        LIMIT 1
        """,
        [bundle.bundle_key],
    )

    row_deltas = json.dumps(diff.counts, sort_keys=True)

    dish_id = conn.query(
        "SELECT id::text AS id FROM public.dishes WHERE slug = %s", [bundle.dish_slug]
    )

    if current:
        # Set the OLD row's pointer to the NEW row's id. This is the
        # OLD -> NEW direction: the old row names the apply that
        # replaced it.
        conn.execute(
            "UPDATE public.gus_bundles_applied SET superseded_by = %s WHERE id = %s",
            [new_id, current[0]["id"]],
        )

    conn.execute(
        """
        INSERT INTO public.gus_bundles_applied
            (id, bundle_sha256, bundle_key, dish_slug, dish_id, bundle_path,
             importer_version, applied_by, pr_number, row_deltas, superseded_by)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, NULL)
        """,
        [
            new_id,
            bundle.sha256,
            bundle.bundle_key,
            bundle.dish_slug,
            dish_id[0]["id"] if dish_id else None,
            bundle.path,
            IMPORTER_VERSION,
            "gustale-import",
            None,
            row_deltas,
        ],
    )
