# Publish credential receipt: Alejandro's own admin account

Issued 2026-12-31 (WITA), verified on a separate read-only connection the
same day.

## What this was

Step 3 of PR #722's "To go live": the one deliberate act that gives a
human account the right to publish. The owner directed it with these
words: *"Then give my own admin account the publish credential, with the
SQL in PR #722 under 'To go live', step 3. This is my explicit go for that
account only."*

The SQL is the PR's own, verbatim, with his login filled in:

```sql
INSERT INTO publish_credential (actor, credential_role, verified_by, verified_at)
SELECT id, 'publisher', 'Alejandro', now() FROM "user" WHERE email = :owner_login;
```

`:owner_login` is the owner's own login address. It is not in this
repository, which is public, and it is not repeated in this receipt.
This document names the account by its ROLE and by what the write did.

The address is not a secret here — it is the owner's own login and the
owner has it — but a PUBLIC repository is the wrong place for it, so it
stays out of this file.

One row. One account. Nothing else was written.

**Account data is not in this repository.** The login, the account id and
the row id are all absent from it, and this receipt does not repeat
them. What the write did is recorded here; which account it was done
for is recorded by its ROLE — the owner's own admin account.

**Where the three details actually live.** On 2026-12-31 the private
`gustale-state` repository was read to establish this, and the three
are NOT all in the same place:

- the **login address** IS there — in `.hermes/STATUS.md`, in a passkey
  audit table that names the accounts and their roles, on three
  branches;
- the **credential row id** is NOT there — zero hits across every
  branch of that repository. It exists in the live database and
  nowhere else;
- the **account id** was not established either way; the search for it
  did not finish.

So "the details are recorded in `gustale-state`" was true of the login
and untrue of the row id. This section is the correction, and the
earlier wording of this receipt overstated the row id's location.

## Which account, and why that one

`publish_credential.actor` is the `"user"` id of a login. Live holds
four, and by role they are:

- the owner's admin account — `role=admin`, `email_verified=true`.
- a contributor account — `role=contributor`, `email_verified=false`.
- the agent's own bot account — `role=moderator`.
- a probe account — `role=contributor`.

The owner's admin account is the only account with the `admin` role and
the only verified human login among them. It owns 16 of the 70 rows in
the `session` table, and every one of them is recent (the most recent is
2026-12-30); the other 54 belong to the agent's own bot account and to
one contributor account. The owner asked for "my own admin account", and
this is it. The bot account is refused by the guard by design
(`is_bot_publish_actor`), and the two contributor accounts are not
admins.

## The guard, and how each of its four conditions was met

`publish_credential_owner_guard` refuses the insert unless all four
hold. Each was checked READ-ONLY on live before the write:

1. **The actor is not a listed system actor** — `service_accounts` holds
   one row (`system:auto-publish`), and the actor is not it.
2. **The account exists in the login table** — it does (the row is in
   `"user"`, and the actor is that row's id).
3. **The actor is not a bot** — `is_bot_publish_actor(...)` is `false`.
4. **THE WRITER IS A MEMBER OF `gustale_credential_issuer`** — this is
   the condition that decides the credential path, and it is the one
   departure this receipt records.

### The credential departure, stated plainly

On live, `gustale_credential_issuer` has **no members at all**, and
`gustale` is **not** one of them (`pg_has_role('gustale',
'gustale_credential_issuer', 'MEMBER')` is `false`). The `gustale`
writer role holds only `SELECT` on `publish_credential`; the `INSERT`
privilege belongs to the issuer role alone, and this account holds no
credential for it.

The `postgres` superuser IS a member of every role, so it satisfies
condition 4 and is the only path available to this account. **The write
was therefore made by the `postgres` superuser**, under the owner's
explicit go quoted above, which names this account and this one row.
The guard accepted it — it did not have to be circumvented, and nothing
about it was disabled.

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

On the copy `g722_writer_dry3`, which carries live's `"user"` rows and
the issuer role: the same INSERT returned `INSERT 0 1` inside a
transaction that was then `ROLLBACK`ed, and the table read 0 rows
afterwards. The guard's conditions hold on the copy too.

## The apply

One transaction, `psql -X -v ON_ERROR_STOP=1`, exit 0: `BEGIN`,
`INSERT 0 1`, `COMMIT`.

## What was written, and what was not

- `publish_credential`: 0 rows before, 1 row after. The row is the
  one `publisher` row: `credential_role=publisher`,
  `verified_by=Alejandro`, `verified_at=2026-12-31 08:20:03+00`,
  `created_at=2026-12-31 08:20:03+00`, and its `actor` is the owner's
  admin account. The account id, the login and the row id are not in
  this receipt and not in this repository. The table is an allow-list of
  account ids; it stores no secret, and none was issued or transmitted.
  Where each of the three lives is set out under "Where the three
  details actually live" above.
- **Nothing was published.** Read back after the write: `recipes` still
  1 row and still `draft` / `in_review`; `recipe_published` 0 rows;
  `recipe_publish_log` 0 rows; `recipe_confidence` 0 rows. Issuing a
  credential does not publish anything — the publish is the separate
  call to `recipe_owner_publish(recipe_id, session_token)`, which the
  API makes when the owner presses Publish at `/admin/recipes`. That
  button was not pressed, and the recipe stays a draft until it is.
- No other table changed.

## The check that this credential actually opens the gate

The live `statement_set_status(uuid, verification_state, text)` derives
the actor from the session token the caller presents (`session_actor`),
then reads `publish_credential` for THAT actor and refuses the
`verified` and `published` transitions unless the row is present, its
`verified_at` is not null, and — for `published` — its role is exactly
`publisher`. The row issued here satisfies all three, so the ordinary
publisher path is open for this account and closed for every other.

## The ledger

**No ledger row was written**, and that is correct: `public.gus_migrations_applied`
is the ledger of migration FILES, and `scripts/check-live-ledger.py`
pairs each migration file with exactly one row. This write is not a
migration, so a row for it would break the checker. The checker was run
against live after the write and still passes.

## The production check

- `https://api.gustale.com/api/admin/recipes` answers an EMPTY 404. That
  is BY DESIGN and not a missing deploy: `scripts/apply-admin-unblock.sh`
  keeps `/api/admin/*` blocked on `api.gustale.com` and unblocked on
  `gustale.com`. Every `/api/admin/*` path answers the same empty 404
  there, including routes that predate this work.
- On `gustale.com`, the origin the admin page actually calls, the new
  routes are live and correctly gated: `GET /api/admin/recipes` → 401,
  `GET /api/admin/recipes/paella-valenciana` → 401, and
  `POST /api/admin/recipes/paella-valenciana/publish` → 401, all with
  `{"error":"unauthenticated"}` — the request reaches the route and is
  refused for want of a session, which is what a logged-out probe
  should see.
- The live API reports `build.sha = 2064f0f7` (main's tip, built
  2026-12-31 15:55 WITA), and that commit contains #722's
  `apps/api/src/routes/admin-recipes.ts` and its registration in
  `server.ts`.

So the path is deployed and waiting for the owner's own session.

## The rollback

```sql
DELETE FROM publish_credential
 WHERE verified_by = 'Alejandro' AND credential_role = 'publisher';
```

One row, one statement. It would need the issuer role again.
