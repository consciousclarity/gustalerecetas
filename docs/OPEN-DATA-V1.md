# Open Data v1 — the runbook

**What this is.** A public, downloadable export of Gustale's published
catalogue, served from `https://gustale.com/open-data/v1/`. Four
formats, one manifest:

    dataset.json                 the manifest — the entry point
    dishes.jsonld                JSON-LD 1.1 @graph, one node per dish
    tables/*.parquet             one typed Parquet file per table
    gustale-open-data-v1.sqlite  one file: indexed, with FTS5 search

**Who owns what.** The exporter reads live Postgres **read-only** and
writes **only** to disk. It never writes to the database, never writes
to MinIO, and never touches a container. The database read goes through
`scripts/lib/db_guard.py`, so it carries the same live-approval signals
every other live read does.

**The licence, stated precisely.** The *data* — prose, structure,
claims, citations — is **CC-BY-SA-4.0**. The *code* is **AGPL-3.0**.
The *images* are NOT covered by the content licence: every image keeps
its own licence, in the `license` column of the `media` table, exactly
as the site records it. Some of those are CC0, some are Creative Commons
Attribution (not ShareAlike), some are older versions, and **ten are
AI-generated and carry no Creative Commons licence at all**. The
`normalized_license` column is a convenience normalisation of the same
licence and grants nothing; the `license` column is authoritative. The
manifest states all of this in `license` and `licenseNotice`.

---

## 1. What is in the export, and what is not

**The single source of truth is `scripts/lib/open_data_allowlist.py`.**
Every exported table, every exported column and every filter is
declared there, and the exporter imports it. The test suite asserts
against it. If a column is not in that file, it does not leave the
building.

**In:** published dishes (`status = 'published'`, dish and drink), their
names in every language, their covers and drawings, their lineage,
journey, venues, culture items, practice notes, anatomy, taxonomy,
relations, the claims behind them, and the sources those claims rest on.

**Out**, and why — the manifest's `exclusions` array says all of this
to the consumer as well:

- **Unpublished dishes.** Drafts and archived dishes are not served by
  the site and are not served here.
- **2,713 `legacy_unreviewed` place associations.** These are
  discovery data — a place association nobody has reviewed. Publishing
  them would assert unreviewed geography as fact. Only the 3
  `evidence_status = 'evidenced'` rows are exported.
- **Every actor identifier.** No `created_by`, `uploaded_by`,
  `verified_by`, `published_by`, `reviewed_by` or `added_by` column is
  exported. `citations.added_by` is the sharpest case: it is a UUID of
  a human account.
- **Every credential and session table.** `users`, `session`,
  `passkey`, `publish_credential`, `service_accounts` and the rest.
- **Editorial workflow.** `edit_history`, the review queues, the status
  logs.
- **Private object storage.** Only media in the public `dishes/`
  namespace is exported, and only the site-relative path is published.
  No bucket name, no credential, no private key.
- **AI-generated images are NOT hidden.** They are exported with
  `license = 'AI-generated'`, because hiding them would misdescribe the
  catalogue. They are flagged as not Creative Commons licensed.

**One thing worth knowing.** Three Wikimedia Commons credit lines quote
the uploader's email address. The credit is reproduced verbatim, because
the credit IS the attribution and a Creative Commons attribution must be
complete — and because the live API already serves that exact string
for the same image, so the export discloses nothing the site does not
already serve. The count is in the manifest's `privacyNotes` so it is
visible rather than buried.

**Duplicate slugs are NOT merged.** `gus-245` has not been applied, so
both `shakshouka` and `shakshuka` are live published pages. The export
publishes what is published and contains **no `canonical_slug`
column**, so there is nowhere for a merge decision to hide. The
allowlist test asserts that.

---

## 2. The fingerprint, and why it is not `/api/content-version`

`source_fingerprint` is a SHA-256 over the **content** of every
exported table plus the two ledgers, computed in Postgres.

It is **not** `/api/content-version`, and that is deliberate. The
content-version endpoint is a *site-render* fingerprint: it watches the
tables the dish page renders, and it counts several of them. It does
not watch `media`, `sources`, `citations` or `dish_practice_notes` —
all of which this export publishes. It also cannot see a column that
exists on live and not in the CI-shaped manifest, which is why it
restricts itself to the base schema.

The export's fingerprint reads the same columns the data is read from,
using `to_jsonb(t)->>'col'`, so it means the same thing on a CI-shaped
database and on live. The ledgers are included because a migration that
changes the *data* — not the row count — must move it: `gus-251`
rewrote a journey beat's scope note and the row count stayed at 72.

**`--if-changed` compares the fingerprint against a state file and
exits without writing anything when they match.** That is what makes a
publish-time run cheap: the timer fires hourly and writes a new export
only when the content actually changed. The fingerprint is computed
*before* any write, so an unchanged run touches nothing.

---

## 3. The artefact contract

```
https://gustale.com/open-data/v1/dataset.json
https://gustale.com/open-data/v1/dishes.jsonld
https://gustale.com/open-data/v1/tables/dishes.parquet
https://gustale.com/open-data/v1/gustale-open-data-v1.sqlite
https://gustale.com/open-data/v1/schemas.json
```

and, for a pinned build:

```
https://gustale.com/open-data/v1/<build-id>/dataset.json
```

`build-id` is the first 12 hex characters of the fingerprint, so the
same content always lands at the same URL and a pinned link never
changes under the reader.

**Two cache tiers, because "immutable" is only true of one of them.**

| Path | Cache | Why |
|---|---|---|
| `/open-data/v1/<build-id>/…` | `max-age=31536000, immutable` | the bytes of one build never change |
| `/open-data/v1/…` | `max-age=300` | the current build's bytes change when the content changes |

Caddy computes an ETag from the file's size and mtime and answers a
matching `If-None-Match` with a 304, so the short max-age costs a
revalidation rather than a download.

**`dataset.json`** carries: `schemaVersion` (`1.0.0`), `generatedAt`,
`sourceFingerprint`, `buildId`, `generator`, `license`,
`mediaLicenses` (a histogram), `licenseNotice`, `counts` (per table),
`coverage`, `privacyNotes`, `exclusions`, and `files[]` — every file
with its `path`, `format`, `bytes`, `sha256` and `rowCount`, plus both
its `latestPath` and its `immutablePath`.

**`dishes.jsonld`** is JSON-LD 1.1. Every node's `@id` is
`https://gustale.com/dishes/<slug>` — the single domain, Rule 12. Each
dish carries its alternate names, its cover with that image's own
licence, its place as a linked node, its claims with their sources, and
its relations.

**`tables/*.parquet`** are typed, one file per table, zstd-compressed.
`schemas.json` carries every table's schema so a consumer does not need
pyarrow to read it.

**`gustale-open-data-v1.sqlite`** is the file the MCP server reads. It
has an index on every join column, an FTS5 index over the canonical
name, both descriptions and **every name the dish goes by**, and four
views shaped for the MCP tools:

| View | For |
|---|---|
| `v_dish_sources` | `get_sources_for_dish` — claim, source, URL, **and the review status** |
| `v_dish_lineage` | `get_lineage` |
| `v_dish_cuisine` / `v_dish_family` | `get_dish` |
| `v_dish_media` | `get_dish` — the cover, with its licence and credit |

The review status is in the sources view **on purpose**. A claim
without its source is not a Gustale tool, it is a plausible-sounding
one — and a claim without its review status is a pending claim
presented as settled.

---

## 4. Running it

### Locally, against live, read-only

```bash
uv venv ~/.hermes/cache/scratch/open-data-venv --python 3.12
uv pip install --python ~/.hermes/cache/scratch/open-data-venv/bin/python \
    'psycopg[binary]' pyarrow

export PGPASSWORD='…'                      # from /home/deploy/shared/.env
export DSN="postgresql://postgres:${PGPASSWORD}@127.0.0.1:5432/gustale"

GUSTALE_LIVE_DB_ALLOW=1 \
GUSTALE_LIVE_PURPOSE='the Open Data v1 read-only export' \
~/.hermes/cache/scratch/open-data-venv/bin/python scripts/export-open-data.py \
    --dsn "$DSN" --db gustale \
    --out-dir ~/.hermes/cache/scratch/open-data-dryrun \
    --state-file ~/.hermes/cache/scratch/open-data-state.json
```

The three signals are the guard's, not the exporter's:
`GUSTALE_LIVE_DB_ALLOW=1`, a `GUSTALE_LIVE_PURPOSE` that matches the
purpose the script declares, and the script's own presence on
`ALLOWED_LIVE_READERS` in `scripts/lib/db_guard.py`. Remove any one of
them and the read is refused.

### The tests

```bash
# unit — no database, no network; this is the one for CI
~/.hermes/cache/scratch/open-data-venv/bin/python scripts/test-export-open-data.py

# against a real export
bash scripts/test-export-open-data-live.sh <export-dir> "$DSN"
```

The unit suite proves: no forbidden table or column name exists in any
artefact's schema; no forbidden value appears in any artefact's bytes;
the JSON-LD parses and every `@id` is on the single domain; the Parquet
files read back and are typed; the SQLite file opens, its indexes
exist, and its FTS5 index answers a real search; two writes produce the
same checksums; and `--if-changed` is a genuine no-op.

The live suite additionally proves the exported dish set is **exactly**
the live published set — no archived dish, no published dish missing —
and runs the leak scan over the real bytes.

#### The live suite needs an interpreter that can reach the database

**The DSN argument is a contract, not a hint.** Passing one asks the
suite to prove that the export contains exactly the live published
dish set, and that is the check that catches a published-set regression
in any future change. So when a DSN is given, the suite **refuses to
run** rather than quietly skipping that comparison:

```
A LIVE DSN WAS GIVEN, BUT python3 CANNOT IMPORT psycopg.
```

It exits `2` (a usage/environment error) with that message and prints
what to do. The earlier behaviour was worse than a skip: the DSN was
accepted, everything else ran and passed, and the comparison itself
died on a missing import — so the run looked like a pass with one
unexplained line at the end.

The interpreter is chosen in this order:

1. `$PYTHON`, if it is set.
2. `/home/deploy/gustale-open-data/.venv/bin/python`, if it exists.
   This is the PRODUCTION venv, and it is the one with `psycopg`
   installed.
3. `python3` from `PATH`.

On the production host, `python3` has `sqlite3` but **not** `psycopg`,
so the default would fail every live comparison. That is why the
production venv is preferred automatically. On a workstation, point
`PYTHON` at whichever interpreter has the driver:

```bash
PYTHON=~/.hermes/cache/scratch/open-data-venv/bin/python \
  bash scripts/test-export-open-data-live.sh <export-dir> "$DSN"
```

Omit the DSN argument entirely to run the offline checks only. The
suite then says so explicitly — `live: no DSN given — the
published/archived check was SKIPPED` — so a skipped check never reads
as a passed one.

### The SQLite timestamps are ISO-8601 UTC strings

Python 3.12 deprecated `sqlite3`'s default datetime adapter, and the
`DeprecationWarning` it emits appeared in the systemd journal on every
export run. The exporter does not rely on the adapter: it converts each
timestamp itself and stores the text, so the value in the SQLite file is
explicit and inspectable:

```
2026-12-07T09:50:18.200599+00:00
```

The **Parquet** path is deliberately unchanged — there the column stays
a real `timestamp[us, tz=UTC]`, because a typed column is worth having.
Both halves are pinned by the unit suite, so the change cannot leak
into the Parquet writer.

### The exporter refuses to run unsafely

The session is opened with `default_transaction_read_only=on`, and the
exporter then runs `SHOW default_transaction_read_only` and **refuses to
continue unless it says `on`**. That is the difference between "the
exporter does not write" and "the exporter cannot write". Every
statement it issues is a `SELECT`, and the test suite asserts that
against the generated SQL.

---

## 5. The one-time root install

Nothing below has been installed on the host. These are the steps, and
they need root.

### 5.1 The output directory

```bash
install -d -o gustale -g gustale -m 0755 /srv/gustale-open-data
install -d -o gustale -g gustale -m 0755 /srv/gustale-open-data/v1
install -d -o gustale -g gustale -m 0755 /var/lib/gustale-open-data
```

### 5.2 The exporter and its environment

**The exporter runs from the build checkout, not from a copy.** This is
a correctness requirement, not a preference, and the reason is
`scripts/lib/db_guard.py`.

The guard decides whether a process may reach the live database by
looking at **the calling script's path, resolved relative to the repo
root** — and it derives the repo root from its own file's location
(`scripts/lib/db_guard.py` → two levels up → the checkout root). It
then compares that relative path against the allowlist, **exactly**.

The allowlist key is `scripts/export-open-data.py`. So the script must
sit at `<root>/scripts/export-open-data.py`.

Installing it **flat**, as `/home/deploy/gustale-open-data/export-open-data.py`,
makes the relative path `gustale-open-data/export-open-data.py`, which
matches nothing — and **every single run would be refused with
`LiveDatabaseRefused`**. The same applies to a copy of `db_guard.py`
placed beside a flat script.

So the unit runs `/home/deploy/gustale-build/scripts/export-open-data.py`.
That checkout is kept at the current `main` by the CI deploy, which
also means there is **no second copy to fall out of date**: the code
that runs is the code that is on main. The checkout is root-owned but
world-readable and world-executable (0755 directories, 0644 files), so
`gustale` can read and run it.

What the root install actually does:

```bash
install -d -o gustale -g gustale -m 0755 /home/deploy/gustale-open-data

# The virtualenv. It lives OUTSIDE the build checkout, because the
# checkout must stay clean for the deploy.
uv venv /home/deploy/gustale-open-data/.venv --python 3.12
uv pip install --python /home/deploy/gustale-open-data/.venv/bin/python \
    'psycopg[binary]' pyarrow
```

That is all. The script itself is not copied anywhere: the service
points at the build checkout.

**If you want a copy instead**, it must preserve the `scripts/` +
`scripts/lib/` layout — `/home/deploy/gustale-open-data/scripts/export-open-data.py`
and `/home/deploy/gustale-open-data/scripts/lib/db_guard.py` — so that
the relative path still resolves to `scripts/export-open-data.py`. A flat
copy does not work.

### 5.3 The DSN — and the role it should use

**Do not use the live superuser.** Create a role that can only read the
tables the export actually reads.

**Do not use `GRANT SELECT ON ALL TABLES IN SCHEMA public`.** That
would hand the export role the ability to read `users`, `session`,
`passkey`, `publish_credential` and every other private table — a
read-only role that can read the password table is not least-privilege,
it is a smaller blast radius.

The grant list is **generated from the allowlist**, so it cannot drift
from the queries the exporter runs:

```bash
python3 scripts/export-open-data.py --print-grants gustale_open_data
```

That prints the exact statements — 44 tables, none of them private.
Review the output, then run it as a superuser:

```sql
CREATE ROLE gustale_open_data LOGIN PASSWORD '…';
GRANT CONNECT ON DATABASE gustale TO gustale_open_data;
GRANT USAGE ON SCHEMA public TO gustale_open_data;
GRANT SELECT ON TABLE public.categories, public.citations, … TO gustale_open_data;
```

(The `…` is the generated list. Copy it from the command, do not type
it — the list is derived from the SQL, so a hand-typed copy is exactly
the drift this exists to prevent.)

Then the environment file:

```bash
cat > /home/deploy/gustale-open-data/export.env <<'EOF'
OPEN_DATA_DSN=postgresql://gustale_open_data:…@127.0.0.1:5432/gustale
GUSTALE_LIVE_DB_ALLOW=1
GUSTALE_LIVE_PURPOSE=the Open Data v1 read-only export
EOF
chown gustale:gustale /home/deploy/gustale-open-data/export.env
chmod 0600 /home/deploy/gustale-open-data/export.env
```

The `GUSTALE_LIVE_DB_ALLOW` and `GUSTALE_LIVE_PURPOSE` lines are the
guard's signals, so the systemd service can read live without anyone
being at a terminal.

### 5.4 The systemd units

```bash
install -o root -g root -m 0644 \
    /home/deploy/gustale-build/infra/prod/systemd/gustale-open-data.service \
    /etc/systemd/system/gustale-open-data.service
install -o root -g root -m 0644 \
    /home/deploy/gustale-build/infra/prod/systemd/gustale-open-data.timer \
    /etc/systemd/system/gustale-open-data.timer

systemctl daemon-reload
systemctl enable --now gustale-open-data.timer
```

### 5.5 Caddy

The vhost change is in `infra/prod/caddy/sites/gustale.com.caddy`. The
live file is `/etc/caddy/sites/gustale.com.caddy`.

```bash
install -o root -g root -m 0644 \
    /home/deploy/gustale-build/infra/prod/caddy/sites/gustale.com.caddy \
    /etc/caddy/sites/gustale.com.caddy

caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl reload caddy
```

**Validate before you reload.** The new block adds two `handle` blocks
with disjoint matchers: the versioned tier matches
`^/open-data/v1/[0-9a-f]{12}/` and the latest tier matches
`^/open-data/v1/` and explicitly NOT the versioned pattern. They are
disjoint rather than merely ordered, so the cache header does not
depend on which rule Caddy happens to consider first.

### 5.6 The first run

```bash
systemctl start gustale-open-data.service
journalctl -u gustale-open-data -n 50 --no-pager

curl -sI https://gustale.com/open-data/v1/dataset.json
```

Expect `200` with `cache-control: public, max-age=300`, and the
manifest's `sourceFingerprint` in the body.

---

## 6. What happens on a publish

The timer fires hourly and the exporter compares its fingerprint with
the state file. If the content has not changed, it exits without
writing anything. If it has, it writes:

- the current tier, at `/srv/gustale-open-data/v1/…`
- the immutable tier, at `/srv/gustale-open-data/v1/<build-id>/…`

**No database migration is involved, and none is needed.** The export
reads what is already there. Publishing a dish changes
`dishes.updated_at`; a bundle or a migration changes a depth table; the
fingerprint moves either way, and the next run writes a new export.

---

## 7. Known limits

- **The catalogue is shallow in depth.** 1,438 published dishes, but
  only 5 carry culture items, venues and journey beats together, and
  `dish_practice_notes` is empty. The export is honest about this: the
  manifest's `coverage` block counts it, so a consumer knows what they
  are getting.
- **The media licences are per item and mostly not the content
  licence.** Read `license`, not `normalized_license`, when you need
  the rights.
- **Three credit lines contain an email address.** See §1.
- **The build-id directory grows.** Each changed export leaves an
  immutable copy behind, so `/srv/gustale-open-data/v1/` would grow
  without bound. `scripts/export-open-data.py --keep-builds N` bounds
  it: it keeps the `N` most recent build directories and prunes the
  rest. The systemd unit runs it with `--keep-builds 10`. The rules
  the prune obeys: only directories whose name is exactly 12 hex
  characters are candidates (so `tables/`, `dataset.json`, the SQLite
  file and the JSON-LD are never at risk); the **active** build is
  never pruned, because a reader may be following its URL; and a
  symlink pointing out of the tree is skipped rather than followed.
  Without the flag every build is kept — the flag is opt-in, so a
  scheduled export cannot start deleting published builds because a
  default changed.
- **The `@gustale/mcp` server is not in this PR.** It is the consumer
  of these artefacts, and it should be built against the files rather
  than the database — that is the whole point of the export. The views
  in the SQLite file are shaped for its five tools.
