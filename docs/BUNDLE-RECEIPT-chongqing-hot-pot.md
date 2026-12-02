# BUNDLE APPLY RECEIPT — `chongqing-hot-pot.depth`

**Applied to live on 2026-12-02, by Hermes Agent, over SSH to
`root@62.72.7.218`, with `scripts/gustale-import --apply`.**

**The apply exited 0. It was a ZERO-DELTA NO-OP: nothing was written.**

---

## Read this first — the outcome is a no-op, and that is correct

The owner's instruction for this apply was: *"Confirm `public.gus_bundles_applied`
now has its first row (chongqing-hot-pot), edit_history recorded the audit row."*

**Neither happened, and neither should have.**

Live already holds the Chongqing hot pot's depth rows, because the
**pilot migration `db/migrations/gus-246-chongqing-hot-pot-depth.sql`
wrote them** — 7 culture items, 7 culture translations, 4 venues,
4 venue translations. The bundle in `docs/bundles/chongqing-hot-pot.depth.yaml`
is the *same depth record*, expressed as a declarative bundle. So the
bundle's keyed diff against live is **EMPTY**: the database is already
at this content.

The importer's contract for an empty keyed diff is explicit — it writes
**no rows, no `edit_history` row and no ledger row** — and
`db/migrations/0073_bundles_applied_ledger.sql` says the same thing in
its own comment:

> "the importer decides 'is this a no-op?' by computing the dry-run delta
> against the CURRENT state and checking that the KEYED diff is empty —
> which is the only sound test, and which needs no ledger at all."

and:

> "the key is a surrogate `id`, **one row per APPLY**"

A no-op is not an apply, so there is no row to write. `gus_bundles_applied`
therefore remains **empty on live**, and that is the correct state, not a
failure.

**What this means for the next bundle:** the first row of
`gus_bundles_applied` will be written by the first bundle whose content
is *not* already in the database — that is, by a genuinely new dish.
Until then, the table is correctly empty.

---

## The authorisation

| | |
|---|---|
| Owner go | explicit, in the request: *"You have my explicit go-ahead to run `scripts/gustale-import docs/bundles/chongqing-hot-pot.depth.yaml --apply` against live"* |
| PR carrying the importer | [#390](https://github.com/consciousclarity/gustale.com/pull/390) — *feat(db): the bundle importer, and the canonical Chongqing bundle* — **MERGED** (`6c0768ae`), `approved-live` applied by the owner |
| PR carrying the live capability | [#391](https://github.com/consciousclarity/gustale.com/pull/391) — *feat(db): let the bundle importer reach live, THROUGH the guard* — CI **1309** green, Live approval gate **680** green. **Awaiting the owner's merge** (it touches a gate script). |

The apply itself was run with the **#391** code, applied to the VPS as a
byte-identical copy of the branch's files, because the guard change is
what allows the importer to name the live database at all.

---

## The guard did its job

The importer does **not** name the live database on its own authority.
`scripts/lib/db_guard.py` decides, from three independent signals, each
of which narrows:

1. the script is on the guard's allowlist — `scripts/gustale-import` is on
   **both** the readers and the writers list, because a dry run is a READ
   and an `--apply` is a WRITE;
2. `GUSTALE_LIVE_DB_ALLOW=1` is set for the invocation;
3. `GUSTALE_LIVE_PURPOSE` names this exact operation.

Behind all three stands the live-approval gate
(`scripts/check-live-approval.sh`), which records the owner's go.

Both halves were verified independently before the apply:

```
live without any signal      -> REFUSED ("GUSTALE_LIVE_DB_ALLOW is not set for this invocation")
live with the wrong purpose  -> REFUSED ("GUSTALE_LIVE_PURPOSE is 'something else', but this
                                        operation is 'scripts/gustale-import'")
```

The third signal — the bundle's own **binding** in
`scripts/live-declared-changes.txt` — is what limits *what* the apply may
write. It carries the deltas the bundle is allowed to make:

```
bundle:fce71efea52dda7c6bfc7fdcc4087bbea2d88b6ef506a523aa11c815ce3fce48 dish_culture_items +7
bundle:fce71efea52dda7c6bfc7fdcc4087bbea2d88b6ef506a523aa11c815ce3fce48 dish_culture_item_translations +7
bundle:fce71efea52dda7c6bfc7fdcc4087bbea2d88b6ef506a523aa11c815ce3fce48 dish_venues +4
bundle:fce71efea52dda7c6bfc7fdcc4087bbea2d88b6ef506a523aa11c815ce3fce48 dish_venue_translations +4
```

---

## The backup, before the apply

`gustale-backup.service` was started and completed successfully:

```
Dec 02 21:25:25 backup.py: === Starting encrypted Gustale offsite backup 20261202T132525Z ===
Dec 02 21:25:32 backup.py: Database uploaded: raw=4623076 encrypted=4033658 sha256=8db0054b90248a51caefbfa65a7cdab3a4f824735b2ccab37ffdc800ee91a951
```

`Result=success`, `ExecMainStatus=0`.

An **independent `pg_dump -Fc` rollback dump** was taken as well, per
Rule 1 step 1:

```
-rw-r--r-- 1 root root 4623114 Dec  2 21:29 /root/gustale-rollback-20261202T132944Z.dump
sha256  46a88e27ca17da3109661f14eadfdb0aa9e69cb0cfc34576ddfbcc24645913d0
```

---

## The dry run, on a production-shaped copy

Rule 1 step 2 — restore the rollback dump into a disposable database on
the **TEST** Postgres, apply twice, and the second run must be a no-op.

```bash
cat /root/gustale-rollback-20261202T132944Z.dump \
  | docker exec -i -u postgres gustale-test-postgres \
      pg_restore -U postgres -d bundle_dryrun_probe
```

The restored copy carried the pilot's rows, exactly as live does:

```
culture_items | culture_trans | venues | venue_trans | bundle_ledger | edit_history
7             | 7             | 4      | 4           | 0             | 1739
```

**Apply #1** on the copy:

```
bundle:   chongqing-hot-pot.depth
sha256:   fce71efea52dda7c6bfc7fdcc4087bbea2d88b6ef506a523aa11c815ce3fce48
database: bundle_dryrun_probe
diff:     no changes  (0 change(s))

NO-OP: the database already holds this bundle's state, so nothing was written -- no rows, no edit_history row and no ledger row.
```

**Apply #2** on the copy: the identical output, and the counts after both
applies were **byte-identical to the baseline**:

```
7 | 7 | 4 | 4 | 0 | 1739      (unchanged)
```

The disposable database was dropped afterwards.

---

## The live dry run, and the live apply

Both against `shared-postgres` on `127.0.0.1:5432`, in container mode
(`GUSTALE_PG_CONTAINER=shared-postgres` — there is no host `psql` on the
VPS), as the `gustale` user, which is the user the rebuild service runs
as.

The **live dry run**:

```
bundle:   chongqing-hot-pot.depth
sha256:   fce71efea52dda7c6bfc7fdcc4087bbea2d88b6ef506a523aa11c815ce3fce48
database: gustale
diff:     no changes  (0 change(s))

DRY RUN: nothing was written. Re-run with --apply to write it.
```

The sha256 matches the sha256 bound in `scripts/live-declared-changes.txt`
byte for byte, so the bundle the importer parsed is the bundle the
declaration authorises.

The **live apply**:

```
bundle:   chongqing-hot-pot.depth
sha256:   fce71efea52dda7c6bfc7fdcc4087bbea2d88b6ef506a523aa11c815ce3fce48
database: gustale
diff:     no changes  (0 change(s))

NO-OP: the database already holds this bundle's state, so nothing was written -- no rows, no edit_history row and no ledger row.
```

Exit code **0**.

---

## The counts, read back independently

Fresh queries over a separate connection, after the apply:

```sql
SELECT
 (SELECT count(*) FROM dish_culture_items ci JOIN dishes d ON d.id=ci.dish_id WHERE d.slug='chongqing-hot-pot'),
 (SELECT count(*) FROM dish_culture_item_translations t JOIN dish_culture_items ci ON ci.id=t.culture_item_id JOIN dishes d ON d.id=ci.dish_id WHERE d.slug='chongqing-hot-pot'),
 (SELECT count(*) FROM dish_venues v JOIN dishes d ON d.id=v.dish_id WHERE d.slug='chongqing-hot-pot'),
 (SELECT count(*) FROM dish_venue_translations t JOIN dish_venues v ON v.id=t.venue_id JOIN dishes d ON d.id=v.dish_id WHERE d.slug='chongqing-hot-pot'),
 (SELECT count(*) FROM public.gus_bundles_applied),
 (SELECT count(*) FROM edit_history);
```

```
7 | 7 | 4 | 4 | 0 | 1739
```

**Identical to the pre-apply baseline.** Every count unchanged. Nothing
was written, so nothing could have changed.

---

## The production check

The site and the API, not only the database:

```
https://gustale.com/dishes/chongqing-hot-pot       -> 200
https://api.gustale.com/health                     -> 200
https://gustale.com/                               -> 200
```

A **200 is not proof** — a baked not-found page also returns 200 — so the
**body** was checked:

```
bytes: 79465
"Chongqing hot pot museum"
"Chongqing hot pot shops that still run"
"Chongqing hot pot is similar to the dry"
not-found markers found: 0
```

The page is the real dish. The API resolves the dish with
`dish.slug = chongqing-hot-pot` and `content_type = dish`, and the
endpoint returns `availableLanguages`, `dimensions`, `evidence`,
`names`, `preparations`, `sources` and `media` — a live, complete record.

**`/dishes/chongqing-hot-pot` is unaffected and still 200.**

---

## The ledger

`public.gus_bundles_applied` holds **0 rows** on live, and that is
correct: no bundle has ever made a change to live. The ledger records
**applies**, and this bundle made none.

| | |
|---|---|
| `public.gus_bundles_applied` | 0 rows — no apply has changed live |
| `public.gus_migrations_applied` | 66 rows — unchanged by this apply |

---

## The row that this apply did NOT write, and why it should not exist

Had the bundle's content differed from live's, the apply would have
written exactly one row:

```sql
INSERT INTO public.gus_bundles_applied
  (bundle_sha256, bundle_key, dish_slug, dish_id, bundle_path,
   importer_version, applied_at, applied_by, pr_number, row_deltas)
VALUES (...);
```

Because the keyed diff was empty, there is no apply to record. Writing a
row for a no-op would make the table claim that a bundle had been applied
when it had not been — and `superseded_by` and `bundle_key` are built on
the assumption that each row IS an apply.

---

## The state of the importer's own proofs

These are the local proofs, from the merged PR #390, all green:

| suite | result |
|---|---|
| `scripts/test-bundle-import.py` | ALL PASS (36 checks) |
| `scripts/test-bundle-parser.py` | ALL PASS |
| `scripts/test-bundle-declarations.py` | ALL PASS (81 checks) |
| `scripts/test-live-declared-changes.py` | ALL PASS (184 checks) |
| `scripts/test-db-guard.py` | ALL PASS (13 checks) |

The proof that matters for this receipt is the **post-pilot live copy →
zero-delta idempotent no-op**, and it is proof #2 of that suite: it runs
against a production-shaped database, applies twice, and asserts that the
second apply writes nothing. That is the same shape as this receipt's
live copy exercise, and it passed here too.

---

## The next step

The bundle factory is proven end to end against live. The first bundle
that **writes** something — a genuinely new dish — will write the first
row of `gus_bundles_applied`, and that apply will get its own receipt.

For that to happen, the importer needs to be able to reach live from the
**merged** code, which means **PR #391 must be merged**.
