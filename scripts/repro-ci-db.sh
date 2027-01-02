#!/usr/bin/env bash
# Reproduce the CI job's ephemeral database, exactly.
#
# The CI job's steps, in order:
#   1. Apply schema to ephemeral DB  (the extensions, the drizzle chain,
#      then the GUS-xxx chain)
#   2. Apply seed                    (seed-moussaka, seed-journey)
#   3. Apply the GUS-242 data migrations
#   4. Build db package
#   5. Populate the description sentences
#   6. Apply the GUS-239 archive
#   7. Run vitest
#
# The order was found empirically by scripts/find_migration_order.py, and
# it is NOT alphabetical — neither chain alone works.
#
# This script runs the database parts, so a CI failure can be reproduced
# and debugged on the host instead of by guessing.
#
# Usage: bash scripts/repro-ci-db.sh [database-name]

set -uo pipefail

DB="${1:-gustale_ci_repro}"

# The DEDICATED TEST POSTGRES, never `shared-postgres`.
#
# `DROP DATABASE` is CLUSTER-SCOPED, and the production cluster hosts
# the live database and five other projects' databases. On 2026-11-06
# a `DROP DATABASE` aimed at this cluster destroyed the live database.
# The CI reproduction runs on the test container, which is exactly what
# the CI runner does (its own Postgres service).
# shellcheck source=scripts/lib/test_pg.sh
source scripts/lib/test_pg.sh
CONTAINER="$TEST_PG_CONTAINER"

echo "=== creating $DB ==="
test_pg_up
test_pg_create "$DB"

# The ATLAS migrations run as the `postgres` SUPERUSER, exactly as they
# run on live.
#
# The CI's PostgreSQL service container creates the database with
# POSTGRES_USER=gustale, so the migrations used to run as gustale — and
# the publish_credential table was OWNED BY gustale. An owner cannot
# have its own privileges revoked, so the credential role separation
# (0041) could not take effect there, and its own assertion caught it:
#
#     ERROR: the bot role may still INSERT into publish_credential
#
# Running as postgres makes the CI's arrangement IDENTICAL to live's:
# the table is owned by postgres, the REVOKE is real, and the
# separation is proved where it will actually run.
run_pg() {
  docker exec -u postgres -i "$CONTAINER" psql -U postgres -d "$DB" \
    -v ON_ERROR_STOP=1 "$@"
}

fail=0
step() { echo "--- $1"; }

step "the extensions"
run_pg -c 'CREATE EXTENSION IF NOT EXISTS postgis;' \
       -c 'CREATE EXTENSION IF NOT EXISTS "uuid-ossp";' >/dev/null || fail=1

# The CI runner creates the database as the gustale user, so gustale
# OWNS the tables. Here the database is created by the postgres
# superuser, so gustale has no grants — and every test query fails
# with "permission denied for table categories", which looks like a
# test failure and is not one.

# The database is a DISPOSABLE copy, and it says so.
#
# The atlas constraint tests refuse to run against a database that is
# not marked disposable (scripts/mark_disposable_db.sql). The default is
# deny: an unmarked database is refused, whatever its name.
#
# The mark is applied HERE, immediately after this script creates the
# database, and never to production.
run_pg -f - < "$(dirname "$0")/mark_disposable_db.sql" >/dev/null 2>&1 \
  || { echo "  FAILED: the disposable marker"; fail=1; }
step "the CI migration role setup"
#
# This step was MISSING, and it made the local reproduction drift from
# CI.
#
# The CI's migration chain runs `scripts/ci-migration-role.sql` before
# the migrations. That file creates the `gustale_migrator` role, the
# `gustale_credential_issuer` role, and the bot's role as an ORDINARY
# login (not a superuser) -- and it asserts that arrangement.
#
# Without it, this script failed at migration 0045 with:
#
#     ERROR:  role "gustale_migrator" does not exist
#
# The failure was a setup gap, not a migration bug, and it made the
# local reproduction unusable for the migrations that follow.
#
# IT RUNS BEFORE THE MIGRATIONS, because the migrations depend on the
# arrangement it establishes. It is idempotent, so a re-run is safe.
run_pg -f - < "$(dirname "$0")/ci-migration-role.sql" > /tmp/repro_ci_migration_role.log 2>&1 \
  || { echo "  FAILED: the CI migration role setup"; grep -E 'ERROR' /tmp/repro_ci_migration_role.log | head -6; fail=1; }
grep -E 'CI_MIGRATION_ROLE_OK' /tmp/repro_ci_migration_role.log | tail -1 || true

step "the grants"
# THESE MIRROR THE CI's scripts/ci-migration-role.sql EXACTLY.
#
# The script above already ran that file, so the roles and their
# privileges are the CI's. What follows must NOT widen them -- the
# earlier version of this step did, and it made the local reproduction
# MORE PERMISSIVE than CI:
#
#   GRANT ALL ON SCHEMA public TO gustale
#     gave the bot CREATE on the schema. The CI does not: only
#     gustale_migrator and gustale_credential_issuer get CREATE, and
#     the bot is an ordinary role with USAGE. A test that creates a
#     table therefore passes here and fails in CI with
#     `permission denied for schema public` (code 42501) -- which is
#     how PR #456's first CI run failed.
#
#   GRANT ALL PRIVILEGES ON ALL TABLES/SEQUENCES
#     gave the bot more than live has. On live the bot holds exactly
#     `gustale=arwdDxt/postgres` on an ordinary table -- SELECT,
#     INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER -- and
#     `gustale=rwU/postgres` on sequences: SELECT, UPDATE, USAGE.
#     "ALL" is a superset: it adds MAINTAIN, SET and the owner-adjacent
#     rights. The point of the whole arrangement is that the CI's
#     privilege set is not STRONGER than production's.
#
# So this step grants exactly what live grants. A local run now
# enforces the same privilege separation as the CI, by default.
run_pg -c "REVOKE CREATE ON SCHEMA public FROM gustale;" \
       -c "GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public TO gustale;" \
       -c "GRANT SELECT, UPDATE, USAGE ON ALL SEQUENCES IN SCHEMA public TO gustale;" \
       -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLES TO gustale;" \
       -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, UPDATE, USAGE ON SEQUENCES TO gustale;" \
       >/dev/null || fail=1

step "the drizzle chain"
mapfile -t drizzle_files < <(cd "$(dirname "$0")/.." && git ls-files 'packages/db/drizzle/*.sql' | LC_ALL=C sort)
for f in "${drizzle_files[@]}"; do
  run_pg -f - < "$(dirname "$0")/../$f" >/dev/null 2>&1 || { echo "  FAILED: $f"; fail=1; break; }
done

step "the GUS-xxx chain"
# The migration lists come from db/migrations/MANIFEST.toml -- the ONE
# list, shared with ci.yml and scripts/ci-migration-chain.sh. They used to
# be written down here AND in those two, and the three drifted.
#
#   schema  -- the tables the later migrations read and write
#   data    -- the GUS-242 data migrations, which run AFTER the seed
#              because they read it
#
# The `chain` phase is applied one migration at a time further down, with
# its own proofs between them, so it is not read here.
MANIFEST_READER="$(dirname "$0")/read-migration-manifest.py"

# The schema migrations: the tables the later migrations read and write.
gus_files=()
while IFS= read -r f; do gus_files+=("$f"); done < <(
  python3 "$MANIFEST_READER" --phase schema
)

if [ ${#gus_files[@]} -eq 0 ]; then
  echo "  FAILED: the migration manifest produced an empty schema list"
  fail=1
fi
for f in "${gus_files[@]}"; do
  run_pg -f - < "$(dirname "$0")/../$f" >/dev/null 2>&1 || { echo "  FAILED: $f"; fail=1; break; }
done

step "the seed"
run_pg -f - < "$(dirname "$0")/../packages/db/seed-moussaka.sql" >/dev/null 2>&1 || { echo "  FAILED: seed-moussaka"; fail=1; }
run_pg -f - < "$(dirname "$0")/../packages/db/seed-journey.sql" >/dev/null 2>&1 || { echo "  FAILED: seed-journey"; fail=1; }

step "the GUS-242 data migrations"
data_migrations=()
while IFS= read -r f; do data_migrations+=("$f"); done < <(
  python3 "$MANIFEST_READER" --phase data
)

if [ ${#data_migrations[@]} -eq 0 ]; then
  echo "  FAILED: the migration manifest produced an empty data list"
  fail=1
fi
for f in "${data_migrations[@]}"; do
  if ! run_pg -f - < "$(dirname "$0")/../$f" >/dev/null 2>&1; then
    echo "  FAILED: $f"
    run_pg -f - < "$(dirname "$0")/../$f" 2>&1 | grep -E 'ERROR' | head -3
    fail=1
  fi
done

step "the grants, again (the migrations and the seed created tables)"
# THE SAME SET AS ABOVE, and for the same reason: the migrations and
# the seed created tables after the first grant, and the bot needs the
# same rights on them that it has on the ones that already existed.
# The grant is the live grant -- arwdDxt on tables, rwU on sequences --
# NOT "ALL", and the bot gets NO CREATE on the schema.
run_pg -c "GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public TO gustale;" \
       -c "GRANT SELECT, UPDATE, USAGE ON ALL SEQUENCES IN SCHEMA public TO gustale;" \
       >/dev/null || fail=1

# The FOUR REFERENCE DISHES — rendang, chicken-tikka-masala,
# tacos-al-pastor and falafel.
#
# This seed is what makes the backfill testable. Without it the CI
# database holds three dishes, the backfill produces five associations,
# and `ATLAS_BACKFILL_OK=1` proves only that migration 0037 EXECUTES on
# a nearly-empty database. A backfill that produced ZERO associations
# would have passed the same gate.
#
# With it, the CI database holds the acceptance fixtures with the EXACT
# legacy shape they have on live, and the per-dish assertions can check
# the association rows themselves rather than a total.
#
# IT RUNS HERE, AFTER the GUS-242 data migrations, and not with the
# other seed files. The reason is `dish_dish_cuisines.provenance`: that
# column is added by db/migrations/gus-242-schema-prep.sql, so a seed
# that writes the column runs BEFORE the schema has it and fails with
#
#     ERROR: column "provenance" of relation "dish_dish_cuisines" does not exist
#
# The seed file is one transaction, so that error discards the four
# dishes it had already inserted — and the failure is SILENT, because
# the script only reports "FAILED: seed-atlas-references" at the end.
#
# The first run of this seed was in exactly that position, and the
# symptom was the per-dish assertions reporting that all four reference
# dishes had ZERO associations. The assertions caught it.
step "the state before the population"
echo "  the dishes:            $(run_pg -tAc 'select count(*) from dishes;' 2>&1|tail -1)"
echo "  the sentences:         $(run_pg -tAc 'select count(*) from description_sentences;' 2>&1|tail -1)"
echo "  the sentence_managed:  $(run_pg -tAc 'select count(*) from dishes where sentence_managed;' 2>&1|tail -1)"

step "the sentence population"
python3 "$(dirname "$0")/populate_description_sentences.py" --apply --db "$DB" 2>&1 | tail -12
[ "${PIPESTATUS[0]}" -eq 0 ] || { echo "  FAILED: the population"; fail=1; }

step "the GUS-239 archive"
run_pg -f - < "$(dirname "$0")/../db/migrations/0032_gus239_archive_dish_translations.sql" 2>&1 | grep -E 'NOTICE|ERROR' | head -3
[ "${PIPESTATUS[0]}" -eq 0 ] || { echo "  FAILED: 0032"; fail=1; }

step "the GUS-239 English names"
run_pg -f - < "$(dirname "$0")/../db/migrations/0033_gus239_english_names.sql" 2>&1 | grep -E 'NOTICE|ERROR' | head -3
run_pg -f - < "$(dirname "$0")/../db/migrations/0033_gus239_english_names.sql" >/dev/null 2>&1 || { echo "  FAILED: 0033"; fail=1; }

# 0034 fixes the one corrupted row in the 1e traditions load. It must run
# AFTER the traditions exist (0019), which they do by this point.
step "the corrupted-tradition fix"
run_pg -f - < "$(dirname "$0")/../db/migrations/0034_gus242_fix_corrupted_tradition.sql" 2>&1 | grep -E 'NOTICE|ERROR' | head -3
run_pg -f - < "$(dirname "$0")/../db/migrations/0034_gus242_fix_corrupted_tradition.sql" >/dev/null 2>&1 || { echo "  FAILED: 0034"; fail=1; }

# The FOUR REFERENCE DISHES — rendang, chicken-tikka-masala,
# tacos-al-pastor and falafel.
#
# This seed is what makes the backfill testable. Without it the CI
# database holds three dishes, the backfill produces five associations,
# and `ATLAS_BACKFILL_OK=1` proves only that migration 0037 EXECUTES on
# a nearly-empty database. A backfill that produced ZERO associations
# would have passed the same gate.
#
# With it, the CI database holds the acceptance fixtures with the EXACT
# legacy shape they have on live, and the per-dish assertions can check
# the association rows themselves rather than a total.
#
# WHERE IT RUNS, AND WHY
#
# It runs HERE — after the GUS-242 data migrations, after the sentence
# population, and after 0032 and 0033 — for three reasons, each of which
# cost a build:
#
#   1. `dish_dish_cuisines.provenance` is added by
#      db/migrations/gus-242-schema-prep.sql. Seeded before it, the seed
#      fails with "column provenance of relation dish_dish_cuisines does
#      not exist", and — being one transaction — that discards the four
#      dishes it had already inserted. The failure is SILENT.
#
#   2. 0032 asserts that every PUBLISHED dish has a `dish_names` row and
#      a 'short' description sentence. Seeded before 0032, the four new
#      published dishes break that assertion and 0032 fails.
#
#   3. The sentence population refuses to append to a table that already
#      holds rows, so the four dishes must be seeded BEFORE it to be
#      covered by it — which then requires 0032 to run after them.
#      0032 runs after the population and before 0033, so the reference
#      dishes sit between the population and 0033.
#
# The order that satisfies all three is: population -> 0032 -> 0033 ->
# reference dishes -> 0034 onwards. And 0032/0033 must tolerate the
# reference dishes' absence, which they do — 0032's assertion counts
# only the dishes that exist at the time it runs.
#
# The per-dish assertions caught every one of these misorderings. That
# is what they are for.
step "the atlas reference dishes"
run_pg -f - < "$(dirname "$0")/../packages/db/seed-atlas-references.sql" >/dev/null 2>&1 \
  || { echo "  FAILED: seed-atlas-references"; fail=1; }

# 0035 restores `categories.kind` — the column that was in the LIVE
# database since 2026-06-25 but in no committed migration. Without it,
# `GET /api/dishes` returns 500 on a database built from the committed
# chain.
step "the categories.kind column"
run_pg -f - < "$(dirname "$0")/../db/migrations/0035_categories_kind.sql" 2>&1 | grep -E 'NOTICE|ERROR' | head -3
run_pg -f - < "$(dirname "$0")/../db/migrations/0035_categories_kind.sql" >/dev/null 2>&1 || { echo "  FAILED: 0035"; fail=1; }

# 0036 is ADR-004's additive schema: the three evidence axes on
# `statements`, `claim_dates`, `dish_place_associations`, the
# relation_types vocabulary, the normalized-pair index, the cycle triggers
# and the two identity tables. Additive and idempotent.
step "the ADR-004 atlas schema"
run_pg -f - < "$(dirname "$0")/../db/migrations/0036_atlas_schema.sql" 2>&1 | grep -E 'NOTICE|ERROR' | head -4
run_pg -f - < "$(dirname "$0")/../db/migrations/0036_atlas_schema.sql" >/dev/null 2>&1 || { echo "  FAILED: 0036"; fail=1; }

# The constraint tests: every case asserts that a bad write is REFUSED. A
# schema that exists but does not hold is worse than no schema, so the
# tests are part of the reproduction, not an afterthought.
#
# They run HERE, before 0038 — the D9 publish-credential cases need the
# 0038 table, so the suite is run AGAIN after 0038 below. The first run
# covers D1-D8; the second covers everything including D9.
step "the ADR-004 atlas constraints"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/test_atlas_schema.sql" > /tmp/repro_atlas_constraints.log 2>&1 \
  || { echo "  FAILED: the atlas constraint tests"; grep -E 'FAIL|ERROR' /tmp/repro_atlas_constraints.log | head -12; fail=1; }
grep -E 'ATLAS_SCHEMA_TESTS' /tmp/repro_atlas_constraints.log | tail -1 || true

# 0037 is the P2 backfill: the legacy places & traditions data moves into
# dish_place_associations, and what cannot be decided goes to the editorial
# queue. It asserts its own outcome.
step "the ADR-004 atlas backfill"
run_pg -f - < "$(dirname "$0")/../db/migrations/0037_atlas_backfill.sql" > /tmp/repro_atlas_backfill.log 2>&1 \
  || { echo "  FAILED: 0037"; grep -E 'ERROR' /tmp/repro_atlas_backfill.log | head -6; fail=1; }
grep -E 'ATLAS_BACKFILL_OK' /tmp/repro_atlas_backfill.log | tail -1 || true

# 0038 is the publish credential: the `verified` and `published`
# transitions now require an actor that HOLDS a verified
# `publish_credential` row, instead of an actor whose NAME does not
# contain "agent" or "hermes". It is additive and idempotent.
step "the publish credential"
run_pg -f - < "$(dirname "$0")/../db/migrations/0038_publish_credential.sql" > /tmp/repro_publish_credential.log 2>&1 \
  || { echo "  FAILED: 0038"; grep -E 'ERROR' /tmp/repro_publish_credential.log | head -6; fail=1; }
grep -E 'PUBLISH_CREDENTIAL_OK' /tmp/repro_publish_credential.log | tail -1 || true

# The D9 constraint cases — the publish credential is proved here, so the
# constraint tests run AFTER 0038, not before it.
step "the publish credential constraints"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/test_atlas_schema.sql" > /tmp/repro_atlas_constraints2.log 2>&1 \
  || { echo "  FAILED: the atlas constraint tests (with the publish credential)"; grep -E 'FAIL|ERROR' /tmp/repro_atlas_constraints2.log | head -12; fail=1; }
grep -E 'ATLAS_SCHEMA_TESTS' /tmp/repro_atlas_constraints2.log | tail -1 || true

# 0039 queues the journey places that produced NO association.
#
# The backfill read the legacy origin, cuisine and tradition fields. It
# did not read `dish_journey_beats` — so a place named only in a dish's
# journey produced no association, and was silently dropped. On live
# that is 30 of 35 journey beats across all 12 dishes that have them.
#
# 0039 puts every one of them in the editorial queue, where a reviewer
# decides. It creates no association and decides nothing.
step "the journey place queue"
run_pg -f - < "$(dirname "$0")/../db/migrations/0039_journey_place_queue.sql" > /tmp/repro_journey_queue.log 2>&1 \
  || { echo "  FAILED: 0039"; grep -E 'ERROR' /tmp/repro_journey_queue.log | head -6; fail=1; }
grep -E 'ATLAS_JOURNEY_QUEUE_OK' /tmp/repro_journey_queue.log | tail -1 || true

# 0040 is the PUBLICATION PREDICATE (ADR-004 D8.2). It writes NO rows.
#
# D8.2 says "a single SQL function is the only thing that decides what
# the public may see", and it names published_claims_for_dish(). That
# function did not exist — the route wrote the filter out by hand,
# three times. This creates the three predicates.
step "the publication predicate"
run_pg -f - < "$(dirname "$0")/../db/migrations/0040_atlas_publication_predicate.sql" > /tmp/repro_publication.log 2>&1 \
  || { echo "  FAILED: 0040"; grep -E 'ERROR' /tmp/repro_publication.log | head -6; fail=1; }
grep -E 'ATLAS_PUBLICATION_PREDICATE_OK' /tmp/repro_publication.log | tail -1 || true

# 238b and 238c come AFTER 0040, and NOT in the GUS_FILES list above.
#
# 238b REPLACES the function 0040 creates
# (`published_associations_for_dish`), and it references the table 0036
# creates (`dish_place_associations`). In the GUS_FILES list -- which
# runs BEFORE 0036 and 0040 -- it failed with:
#
#     ERROR:  type "dish_place_associations" does not exist
#
# So it belongs here, where its dependencies exist.
step "the association review visibility"
run_pg -f - < "$(dirname "$0")/../db/migrations/gus-238b-association-review-visibility.sql" > /tmp/repro_238b.log 2>&1 \
  || { echo "  FAILED: 238b"; grep -E 'ERROR|NOTICE' /tmp/repro_238b.log | tail -8; fail=1; }
run_pg -f - < "$(dirname "$0")/../db/migrations/gus-238c-constraint-idempotence-and-ledger.sql" > /tmp/repro_238c.log 2>&1 \
  || { echo "  FAILED: 238c"; grep -E 'ERROR|NOTICE|GUS_238C_OK' /tmp/repro_238c.log | tail -8; fail=1; }
grep -E 'GUS_238C_OK' /tmp/repro_238c.log | tail -1 || true

# The FIXTURES — a SEED, not a migration.
#
# The brief's §12: the model is "demonstrated with isolated fixtures".
# The brief's §13: "Fixtures never enter the live database or the
# production content pipeline."
#
# So it is a SEED and it lives OUTSIDE db/migrations/, which is what
# keeps the live migration chain from ever running it. Applied by CI,
# the Nightly and the local reproduction — the three places that need a
# populated atlas — and by nothing else.
step "the credential role separation"
run_pg -f - < "$(dirname "$0")/../db/migrations/0041_credential_role_separation.sql" > /tmp/repro_credsep.log 2>&1 \
  || { echo "  FAILED: 0041"; grep -E 'ERROR' /tmp/repro_credsep.log | head -6; fail=1; }
grep -E 'ATLAS_CREDENTIAL_SEPARATION_OK' /tmp/repro_credsep.log | tail -1 || true

# 0042 — revokes the TRIGGER escalation on publish_credential. It comes
# after 0041 because 0041 creates the roles it works on.
step "the credential trigger revocation"
run_pg -f - < "$(dirname "$0")/../db/migrations/0042_credential_trigger_revocation.sql" > /tmp/repro_0042.log 2>&1 \
  || { echo "  FAILED: 0042"; grep -E 'ERROR' /tmp/repro_0042.log | head -6; fail=1; }
grep -E 'PUBLISH_CREDENTIAL_TRIGGER_REVOKED' /tmp/repro_0042.log | tail -1 || true

# The escalation check — a separate file, run after 0042. It asserts a
# GRANT state that only 0041 and 0042 establish.
step "the credential escalation check"
run_pg -f - < "$(dirname "$0")/mark_disposable_db.sql" > /tmp/repro_mark.log 2>&1 \
  || { echo "  FAILED: the disposable marker"; grep -E 'ERROR' /tmp/repro_mark.log | head -4; fail=1; }
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/test_atlas_trigger_escalation.sql" > /tmp/repro_escalation.log 2>&1 \
  || { echo "  FAILED: the credential escalation check"; grep -E 'FAIL|ERROR' /tmp/repro_escalation.log | head -8; fail=1; }
grep -E 'ATLAS_TRIGGER_ESCALATION' /tmp/repro_escalation.log | tail -1 || true

# 0043 — the taxonomy canonicalisation.
step "the taxonomy canonicalisation"
run_pg -f - < "$(dirname "$0")/../db/migrations/0043_taxonomy_canonicalisation.sql" > /tmp/repro_0043.log 2>&1 \
  || { echo "  FAILED: 0043"; grep -E 'ERROR' /tmp/repro_0043.log | head -6; fail=1; }
grep -E 'TAXONOMY_CANONICALISED' /tmp/repro_0043.log | tail -1 || true

# 0044 — the not-a-dish queue item.
step "the not-a-dish queue item"
run_pg -f - < "$(dirname "$0")/../db/migrations/0044_not_a_dish_queue.sql" > /tmp/repro_0044.log 2>&1 \
  || { echo "  FAILED: 0044"; grep -E 'ERROR' /tmp/repro_0044.log | head -6; fail=1; }
grep -E 'NOT_A_DISH_QUEUED' /tmp/repro_0044.log | tail -1 || true

# 0045 — corrects the credential guard function's comment.
step "the credential guard comment"
run_pg -f - < "$(dirname "$0")/../db/migrations/0045_credential_guard_comment.sql" > /tmp/repro_0045.log 2>&1 \
  || { echo "  FAILED: 0045"; grep -E 'ERROR' /tmp/repro_0045.log | head -6; fail=1; }
grep -E 'CREDENTIAL_GUARD_COMMENT_CORRECTED' /tmp/repro_0045.log | tail -1 || true

# 0046 — the candidate-source table (GUS-1010). NOT `sources`, NOT
# `claim_citations`, and nothing in it is ever verified.
step "the source candidates table"
run_pg -f - < "$(dirname "$0")/../db/migrations/0046_source_candidates.sql" > /tmp/repro_0046.log 2>&1 \
  || { echo "  FAILED: 0046"; grep -E 'ERROR' /tmp/repro_0046.log | head -6; fail=1; }
grep -E 'SOURCE_CANDIDATES_TABLE_READY' /tmp/repro_0046.log | tail -1 || true

# 0047 — the publish credential is bound to the Better Auth session. The
# publisher is derived from the session, never supplied by the caller.
# The migration carries its own behavioural proof and FAILS if the
# caller-supplied actor is still accepted.
step "the publish credential session binding"
run_pg -f - < "$(dirname "$0")/../db/migrations/0047_publish_credential_session_binding.sql" > /tmp/repro_0047.log 2>&1 \
  || { echo "  FAILED: 0047"; grep -E 'ERROR' /tmp/repro_0047.log | head -6; fail=1; }
grep -E 'SESSION_BINDING_PROOF_OK' /tmp/repro_0047.log | tail -1 || true

# 0048 — refuses a publish credential for a BOT account.
# It must run AFTER 0047: 0047 REPLACES the guard function, 0048 amends it.
step "the bot credential guard"
run_pg -f - < "$(dirname "$0")/../db/migrations/0048_bot_credential_guard.sql" > /tmp/repro_0048.log 2>&1 \
  || { echo "  FAILED: 0048"; grep -E 'ERROR' /tmp/repro_0048.log | head -6; fail=1; }
grep -E 'BOT_CREDENTIAL_GUARD_OK' /tmp/repro_0048.log | tail -1 || true

step "the bot credential guard's regression test"
run_pg -f - < "$(dirname "$0")/../scripts/test_bot_credential_guard.sql" > /tmp/repro_bot_guard.log 2>&1 \
  || { echo "  FAILED: the bot credential guard's test"; grep -E 'ERROR' /tmp/repro_bot_guard.log | head -6; fail=1; }
grep -E 'BOT_CREDENTIAL_GUARD_TEST_OK' /tmp/repro_bot_guard.log | tail -1 || true

# 0049 — adds `dishes.content_type`, an EXPLICIT EDITORIAL field with
# a verified backfill, and re-points Pelamushi's family from 'drink' to
# 'dessert'.
#
# It must run BEFORE the API tests: `GET /api/dishes` and
# `GET /api/dishes/:slug` both SELECT `dishes.content_type`, so
# without this column every dish query returns 500:
#
#     ERROR: column "content_type" does not exist
#
# The migration carries its own behavioural proof and FAILS if the
# backfill does not land.
step "the content_type column and its verified backfill"
run_pg -f - < "$(dirname "$0")/../db/migrations/0049_content_type.sql" > /tmp/repro_0049.log 2>&1 \
  || { echo "  FAILED: 0049"; grep -E 'ERROR' /tmp/repro_0049.log | head -6; fail=1; }
grep -E 'CONTENT_TYPE_BACKFILL_OK' /tmp/repro_0049.log | tail -1 || true

step "the atlas fixtures"
run_pg -f - < "$(dirname "$0")/../packages/db/seed-atlas-fixtures.sql" > /tmp/repro_fixtures.log 2>&1 \
  || { echo "  FAILED: the atlas fixtures"; grep -E 'ERROR' /tmp/repro_fixtures.log | head -6; fail=1; }
grep -E 'ATLAS_FIXTURES_OK' /tmp/repro_fixtures.log | tail -1 || true

# 0050 — the association review ledger (Option C). It runs AFTER the
# atlas fixtures, because the pilot samples the association table and
# the fixtures are what create those rows.
step "the association review ledger"
run_pg -f - < "$(dirname "$0")/../db/migrations/0050_association_review_ledger.sql" > /tmp/repro_0050.log 2>&1 \
  || { echo "  FAILED: 0050"; grep -E 'ERROR' /tmp/repro_0050.log | head -6; fail=1; }
grep -E '0050: ok' /tmp/repro_0050.log | tail -1 || true

# 0051 — the family classification. It runs AFTER the seed, because
# its assertions count the families carrying a published dish.
step "the family classification"
run_pg -f - < "$(dirname "$0")/../db/migrations/0051_family_classification.sql" > /tmp/repro_0051.log 2>&1 \
  || { echo "  FAILED: 0051"; grep -E 'ERROR' /tmp/repro_0051.log | head -6; fail=1; }
grep -E '0051: ok' /tmp/repro_0051.log | tail -1 || true

# 0052 — the RECIPES schema (ADR-007 + ADR-007-A1 §8).
#
# It is the recipes property's schema: the five recipe tables, the
# service accounts, the confidence function, the auto-publish function
# and its authorisation token table.
#
# It runs LAST, because it amends `statement_set_status()` -- the
# function 0047 wrote and 0048 amended -- and it widens the
# `statements_subject_type_check` constraint to accept 'recipe'.
#
# It carries its own behavioural proof and FAILS if any of it does not
# hold: the system actor has no credential, a forged token is refused,
# a real HIGH recipe is published, and the migration leaves no content
# rows behind.
step "the recipes schema"
run_pg -f - < "$(dirname "$0")/../db/migrations/0052_recipes_schema.sql" > /tmp/repro_0052.log 2>&1 \
  || { echo "  FAILED: 0052"; grep -E 'ERROR' /tmp/repro_0052.log | head -6; fail=1; }
grep -E 'RECIPES_SCHEMA_OK' /tmp/repro_0052.log | tail -1 || true

# 0053 — the recipes PUBLISHED VIEW (ADR-007-A1 §8.4).
#
# It is the API's read model: a recipe is live because its STATEMENTS
# are published, not because a column says so, so the published-ness is
# a derived view. The view also carries the SCOPE clause -- every
# statement must be about THIS recipe -- so a shared Atlas statement
# can never make a recipe look published.
#
# It runs after 0052, because it reads the tables 0052 creates. It is a
# view plus indexes; it writes no content rows, and its proof runs
# inside its own transaction.
step "the recipes published view"
run_pg -f - < "$(dirname "$0")/../db/migrations/0053_recipes_published_view.sql" > /tmp/repro_0053.log 2>&1 \
  || { echo "  FAILED: 0053"; grep -E 'ERROR' /tmp/repro_0053.log | head -6; fail=1; }
grep -E 'RECIPES_PUBLISHED_VIEW_OK' /tmp/repro_0053.log | tail -1 || true

# 0054 — the INGREDIENT CATEGORY vocabulary, enforced.
#
# The vocabulary is the 435-row `ingredient_categories` table that the
# GUS-242 seed created long ago; this migration adds the foreign key
# that makes `ingredients.category` a value FROM that table rather than
# free text. The database then refuses a category that does not exist,
# so ADR-007-A1 §3.3's "the category is from the existing category
# vocabulary" becomes a lookup rather than a judgement.
#
# It writes no content rows, and its proof runs inside its own
# transaction.
step "the ingredient category vocabulary"
run_pg -f - < "$(dirname "$0")/../db/migrations/0054_ingredient_category_fk.sql" > /tmp/repro_0054.log 2>&1 \
  || { echo "  FAILED: 0054"; grep -E 'ERROR' /tmp/repro_0054.log | head -6; fail=1; }
grep -E 'INGREDIENT_CATEGORY_FK_OK' /tmp/repro_0054.log | tail -1 || true

# 0055 — the SOURCING AVAILABILITY tables and columns (ADR-008).
#
# Three tables (ingredient_availability, ingredient_substitutes,
# recipe_ingredient_substitutes) and four columns
# (recipe_ingredients.is_key / accepted_forms / cost_weight, and
# ingredients.ubiquitous). Strictly additive: every new column has a
# DEFAULT and every new table starts empty. It writes no content rows,
# and its proof runs inside its own transaction.
step "the sourcing availability tables"
run_pg -f - < "$(dirname "$0")/../db/migrations/0055_sourcing_availability.sql" > /tmp/repro_0055.log 2>&1 \
  || { echo "  FAILED: 0055"; grep -E 'ERROR' /tmp/repro_0055.log | head -6; fail=1; }
grep -E 'INGREDIENT_SOURCING_AVAILABILITY_OK' /tmp/repro_0055.log | tail -1 || true

# The family descriptions.
#
# 0059 sets a one-line description on the 56 FORM families that carry a
# published dish and have none. It MUST run before 0058: 0058 computes
# `listed` from the description, so the descriptions have to be in place
# first, or those 56 families would be marked unlisted and every dish
# using them would lose its family.
step "the family descriptions"
run_pg -f - < "$(dirname "$0")/../db/migrations/0059_dish_families_descriptions.sql" > /tmp/repro_0059.log 2>&1 \
  || { echo "  FAILED: 0059"; grep -E 'ERROR' /tmp/repro_0059.log | head -8; fail=1; }
grep -E '0059: ok' /tmp/repro_0059.log | tail -1 || true

# The listed families and the Musakka variant.
#
# 0058 adds `dish_families.listed` -- which families are part of the
# PUBLISHED vocabulary -- and deletes the one Musakka `dish_variants`
# row whose slug collides with a published dish. Its own assertions
# run inside its transaction, so a failed proof rolls it back.
step "the listed families and the Musakka variant"
run_pg -f - < "$(dirname "$0")/../db/migrations/0058_dish_families_listed.sql" > /tmp/repro_0058.log 2>&1 \
  || { echo "  FAILED: 0058"; grep -E 'ERROR' /tmp/repro_0058.log | head -8; fail=1; }
grep -E '0058: ok' /tmp/repro_0058.log | tail -1 || true

# The legacy associations, published as Unverified.
#
# 0060 is WP-B2. It publishes the 2,713 rows ADR-004's backfill (0037)
# created out of the legacy places & traditions fields, types them all
# `legacy_unreviewed`, and adds the ONE function the public reads
# through. It MUST run after 0037 and after 238b.
step "the legacy associations, published as Unverified"
run_pg -f - < "$(dirname "$0")/../db/migrations/0060_legacy_associations_published.sql" > /tmp/repro_0060.log 2>&1 \
  || { echo "  FAILED: 0060"; grep -E 'ERROR' /tmp/repro_0060.log | head -8; fail=1; }
grep -E '0060: ok' /tmp/repro_0060.log | tail -1 || true

# The INGREDIENT ALIASES table (migration 0061).
#
# It is numbered 0061 so it sorts AFTER the migrations live has already
# applied (0058, 0059, 0060): an applied migration is frozen, so its
# number cannot be reused by a migration that has not run yet.
run_pg -f - < "$(dirname "$0")/../db/migrations/0061_ingredient_aliases.sql" > /tmp/repro_0061.log 2>&1 \
  || { echo "  FAILED: 0061"; grep -E 'ERROR' /tmp/repro_0061.log | head -6; fail=1; }
grep -E 'INGREDIENT_ALIASES_OK' /tmp/repro_0061.log | tail -1 || true

# The INGREDIENT SOURCING VOCABULARY (migration 0062).
#
# The 21 reviewed ingredient rows (GUS-1108), all `draft`. Additive --
# it writes 21 rows into `ingredients` and touches nothing else.
run_pg -f - < "$(dirname "$0")/../db/migrations/0062_ingredients_sourcing_vocabulary.sql" > /tmp/repro_0062.log 2>&1 \
  || { echo "  FAILED: 0062"; grep -E 'ERROR' /tmp/repro_0062.log | head -6; fail=1; }
grep -E '0062: all 6 proofs passed' /tmp/repro_0062.log | tail -1 || true
# Record 0061 in the ledger.
#
# 0061 was applied to live on 2026-11-19 without writing its own ledger
# row. An applied migration is frozen (Rule 11), so the gap is closed in
# a NEW number rather than by editing 0061. It writes ONE row and
# nothing else.
#
# The number is 0063, not 0062: this migration was applied to live as
# `0062_record_0061_in_the_ledger.sql` and then RENUMBERED, because 0062
# was already taken by `0062_ingredients_sourcing_vocabulary.sql`
# (applied to live on 2026-11-11).
step "record 0061 in the ledger"
run_pg -f - < "$(dirname "$0")/../db/migrations/0063_record_0061_in_the_ledger.sql" > /tmp/repro_0063.log 2>&1 \
  || { echo "  FAILED: 0063"; grep -E 'ERROR' /tmp/repro_0063.log | head -8; fail=1; }
grep -E 'GUS_LEDGER_0061_OK' /tmp/repro_0063.log | tail -1 || true

# Reconcile the ledger (migration 0064).
#
# It repairs the ledger rows that 0061, 0062 and 0063 could not write
# themselves, renames the row whose name does not match its file, and
# removes the row for the migration number that no longer exists. It writes
# ONLY `public.gus_migrations_applied` -- no domain row -- so nothing else
# can move.
#
# It was merged into main by PR #277 but was never added to the migration
# lists, so no CI database, no nightly database and no local database ran
# it. It is idempotent: every insert is guarded and the renames are
# conditional.
step "reconcile the ledger"
run_pg -f - < "$(dirname "$0")/../db/migrations/0064_reconcile_the_ledger.sql" > /tmp/repro_0064.log 2>&1 \
  || { echo "  FAILED: 0064"; grep -E 'ERROR' /tmp/repro_0064.log | head -8; fail=1; }
grep -E 'GUS_LEDGER_0064_OK' /tmp/repro_0064.log | tail -1 || true

# D4 — the recipe content model (migration 0065).
#
# Widens the `recipe_sentences.field` CHECK with six more values
# (precondition, key_moment, failure, variation, keeping, evidence) and
# adds a nullable `recipes.recipe_layout jsonb` column. Additive: nothing
# is dropped, renamed or retyped, and the column stays NULL until the
# writer fills it.
#
# It is numbered 0065, not 0064: 0064 is the ledger reconciliation on the
# branch `db/0064-reconcile-the-ledger`, which is not merged yet. Two
# migrations must never share a number.
step "the recipe content model (D4)"
run_pg -f - < "$(dirname "$0")/../db/migrations/0065_recipe_layout_and_sentence_fields.sql" > /tmp/repro_0065.log 2>&1 \
  || { echo "  FAILED: 0065"; grep -E 'ERROR' /tmp/repro_0065.log | head -8; fail=1; }
grep -E 'CONFIRMED' /tmp/repro_0065.log | tail -6 || true

# The C2 content fixtures. CI/dev ONLY — never live.
#
# These carry the six dishes that migration 0066 rewrites, with the
# PRE-migration text, so 0066's assertions run for real instead of
# being skipped for want of the rows. They go HERE, after the sentence
# table exists and the sentences are populated, and immediately before
# the migration that consumes them.
run_pg -f - < "$(dirname "$0")/../packages/db/seed-c2-content-fixtures.sql" >/dev/null 2>&1 || { echo "  FAILED: seed-c2-content-fixtures"; fail=1; }

# 0066 — the C2 content batch.
#
# Six descriptions rewritten to their sources. It comes after 0065 (D4),
# because D4 widens the sentence vocabulary that this migration's
# sentence-managed dishes write into.
step "the C2 content batch"
run_pg -f - < "$(dirname "$0")/../db/migrations/0066_c2_content_batch.sql" > /tmp/repro_0066.log 2>&1 \
  || { echo "  FAILED: 0066"; grep -E 'ERROR' /tmp/repro_0066.log | head -8; fail=1; }
grep -E 'C2_CONTENT_BATCH_PROOFS' /tmp/repro_0066.log | tail -1 || true

# D21-7 — the relation slug normalisation (migration 0067).
#
# Renames the two hyphenated vocabulary slugs (`similar-serving`,
# `shared-ingredient`) to the underscore spelling, corrects the
# denormalised mirror on dish_relations, and adds the trigger that stops
# the second spelling coming back.
#
# It is numbered 0067, not 0065: 0065 belongs to D4, and 0066 to the C2
# content batch. Two migrations must never share a number.
#
# It comes LAST, after 0066: it is a rename of the RELATION vocabulary,
# and everything above it either reads those slugs or asserts against
# them.
step "the relation slug normalisation (D21-7)"
run_pg -f - < "$(dirname "$0")/../db/migrations/0067_relation_slug_normalisation.sql" > /tmp/repro_0067.log 2>&1 \
  || { echo "  FAILED: 0067"; grep -E 'ERROR' /tmp/repro_0067.log | head -8; fail=1; }
grep -E 'D21-7_RELATION_SLUGS_OK' /tmp/repro_0067.log | tail -1 || true

# The C3 content batch — the six descriptions rewritten in our own words.
#
# It comes LAST, after 0067: it is a content migration over rows that
# 0066 wrote, and it asserts on the result.
step "the C3 content batch (original wording)"
run_pg -f - < "$(dirname "$0")/../db/migrations/0068_original_wording_content_batch.sql" > /tmp/repro_0068.log 2>&1 \
  || { echo "  FAILED: 0068"; grep -E 'ERROR' /tmp/repro_0068.log | head -8; fail=1; }
grep -E 'C3_CONTENT_BATCH_PROOFS' /tmp/repro_0068.log | tail -1 || true

# The ledger row 0067 wrote for itself, under its pre-rename name.
#
# It comes LAST, after 0067: it repairs the row 0067 wrote. On a fresh
# chain the row is renamed; on a database where the correct row already
# exists the stale one is removed. All three branches are safe to run
# twice.
step "the 0067 ledger row rename"
run_pg -f - < "$(dirname "$0")/../db/migrations/0069_rename_the_0067_ledger_row.sql" > /tmp/repro_0069.log 2>&1 \
  || { echo "  FAILED: 0069"; grep -E 'ERROR' /tmp/repro_0069.log | head -8; fail=1; }
grep -E 'CONFIRMED.*0067|CONFIRMED.*ledger row' /tmp/repro_0069.log | tail -1 || true

# The media rights fields.
#
# It comes LAST because it is purely additive: four nullable columns on
# `media` that stay NULL for every existing row. Nothing that renders before
# this migration renders differently after it.
step "the media rights fields"
run_pg -f - < "$(dirname "$0")/../db/migrations/0070_media_rights_fields.sql" > /tmp/repro_0070.log 2>&1 \
  || { echo "  FAILED: 0070"; grep -E 'ERROR' /tmp/repro_0070.log | head -8; fail=1; }
grep -E 'MEDIA_RIGHTS_PROOFS' /tmp/repro_0070.log | tail -1 || true

# The Atlas content batch.
#
# It runs after 0070 because it is a CONTENT migration: it reads the schema
# the whole chain has built and writes rows into it. The three records
# publish ATOMICALLY -- one transaction, one rollback.
step "the atlas content batch"
run_pg -f - < "$(dirname "$0")/../db/migrations/0071_atlas_publication_batch.sql" > /tmp/repro_0071.log 2>&1 \
  || { echo "  FAILED: 0071"; grep -E 'ERROR' /tmp/repro_0071.log | head -8; fail=1; }
grep -E 'ATLAS_0071_PROOFS' /tmp/repro_0071.log | tail -1 || true

# The archival scan declarations. Two nullable columns on `media`, so the
# API can record which transformation was applied to a BY-SA scan and the
# share-alike obligation that travels with it.
#
# It runs after 0071 because 0071 is already live and 0071's content
# rows are what the declarations are added on top of: this is the order
# the two reach production in.
step "the archival scan declarations"
run_pg -f - < "$(dirname "$0")/../db/migrations/0072_media_rights_declarations.sql" > /tmp/repro_0072.log 2>&1 \
  || { echo "  FAILED: 0072"; grep -E 'ERROR' /tmp/repro_0072.log | head -8; fail=1; }
grep -E 'MEDIA_RIGHTS_DECLARATIONS_PROOFS' /tmp/repro_0072.log | tail -1 || true

# The three duplicate-slug merges: shakshouka into shakshuka,
# manti-food into manti, menemen-food into menemen.
#
# It runs LAST, after 0072, because it is a DATA migration over rows
# every earlier migration has already touched -- the sentences, the
# names, the dimensions and the claims model all have to be in place
# before it moves anything.
#
# On this FIXTURE it does nothing, and says so. The fixture holds 25
# dishes and none of the six slugs; the migration recognises that and
# exits cleanly without asserting, because asserting a merge on a
# database that has never heard of these dishes asserts a falsehood.
# It still REPORTS the skip, so the marker check below is satisfied and
# a step that did nothing is not mistaken for a step that did not run.
step "the duplicate-slug merges"
run_pg -f - < "$(dirname "$0")/../db/migrations/gus-245-dish-duplicate-merges.sql" > /tmp/repro_gus245.log 2>&1 \
  || { echo "  FAILED: gus-245"; grep -E 'ERROR' /tmp/repro_gus245.log | head -8; fail=1; }
grep -E 'GUS245_MERGE_PROOFS' /tmp/repro_gus245.log | tail -1 || true

# The Chongqing full-depth pilot: the 21 canonical sources and the
# curated depth rows for one dish. It runs LAST, after gus-245, because
# it is a DATA migration over rows that every earlier migration has
# already touched, and because it needs the depth tables that
# gus-243 creates.
#
# On this FIXTURE it does nothing, and says so. The fixture holds 25
# dishes and 'chongqing-hot-pot' is not among them, so the migration
# finds the dish absent, writes NOTHING, and exits cleanly without
# asserting. It still REPORTS the skip, so the marker check below is
# satisfied and a step that did nothing is not mistaken for a step that
# did not run.
step "the Chongqing depth pilot"
run_pg -f - < "$(dirname "$0")/../db/migrations/gus-246-chongqing-hot-pot-depth.sql" > /tmp/repro_gus246.log 2>&1 \
  || { echo "  FAILED: gus-246"; grep -E 'ERROR' /tmp/repro_gus246.log | head -8; fail=1; }
bash scripts/check-ci-markers.sh "the Chongqing depth pilot" "GUS246_DEPTH_PROOFS" /tmp/repro_gus246.log \
  || { echo "  FAILED: the gus-246 marker check"; fail=1; }
grep -E 'GUS246_DEPTH_PROOFS' /tmp/repro_gus246.log | tail -1 || true

# The Chongqing pilot's ANATOMY: the media row for the drawing and the
# eight parts with their citations. It runs after gus-246, because it
# needs the depth tables gus-243 creates and it lands the same dish's
# rows in the same go-live.
#
# On this FIXTURE it does nothing, and says so, for the same reason:
# 'chongqing-hot-pot' is not among the 25 fixture dishes.
step "the Chongqing pilot's anatomy"
run_pg -f - < "$(dirname "$0")/../db/migrations/gus-247-chongqing-hot-pot-anatomy.sql" > /tmp/repro_gus247.log 2>&1 \
  || { echo "  FAILED: gus-247"; grep -E 'ERROR' /tmp/repro_gus247.log | head -8; fail=1; }
bash scripts/check-ci-markers.sh "the Chongqing pilot's anatomy" "GUS247_ANATOMY_PROOFS" /tmp/repro_gus247.log \
  || { echo "  FAILED: the gus-247 marker check"; fail=1; }
grep -E 'GUS247_ANATOMY_PROOFS' /tmp/repro_gus247.log | tail -1 || true

# The Chongqing pilot's RECORD: the title and the names, the intro and
# the About, the nine history chapters and the two movements between
# them, and the move into the 'chinese-hot-pot' family. It runs LAST,
# because it cites the 21 sources gus-246 seeds and it lands the same
# dish's rows in the same go-live.
#
# On this FIXTURE it does nothing, and says so, for the same reason.
step "the Chongqing pilot's record"
run_pg -f - < "$(dirname "$0")/../db/migrations/gus-248-chongqing-hot-pot-pilot-record.sql" > /tmp/repro_gus248.log 2>&1 \
  || { echo "  FAILED: gus-248"; grep -E 'ERROR' /tmp/repro_gus248.log | head -8; fail=1; }
bash scripts/check-ci-markers.sh "the Chongqing pilot's record" "GUS248_PILOT_PROOFS" /tmp/repro_gus248.log \
  || { echo "  FAILED: the gus-248 marker check"; fail=1; }
grep -E 'GUS248_PILOT_PROOFS' /tmp/repro_gus248.log | tail -1 || true

# The Chongqing pilot's PLACES: the three the record researched and cited
# -- Chongqing, Sichuan and China -- written as reviewed place
# associations with their citations, so the page stops saying
# 'Associated with: No evidence'.
#
# It comes after gus-246 (it cites the 21 sources) and after gus-248 (it
# lands the same dish's rows in the same go-live). The entities are
# resolved by their ISO CODE and never by uuid, because the live CN row
# and the chain fixture's CN row are different rows with different ids.
#
# On this FIXTURE it does nothing, and says so, for the same reason.
step "the Chongqing pilot's places"
run_pg -f - < "$(dirname "$0")/../db/migrations/gus-249-chongqing-hot-pot-places.sql" > /tmp/repro_gus249.log 2>&1 \
  || { echo "  FAILED: gus-249"; grep -E 'ERROR' /tmp/repro_gus249.log | head -8; fail=1; }
bash scripts/check-ci-markers.sh "the Chongqing pilot's places" "GUS249_PLACE_PROOFS" /tmp/repro_gus249.log \
  || { echo "  FAILED: the gus-249 marker check"; fail=1; }
grep -E 'GUS249_PLACE_PROOFS' /tmp/repro_gus249.log | tail -1 || true

# The SEEDED pho journey beats. The seed gave `pho-vietnamese` three
# unsourced Wikipedia summaries; the researched bundle carries six dated,
# sourced beats. The importer refuses a bundle that deletes a row, and it
# cannot match the seeded rows (a bundle beat's id is derived; the
# seeded rows carry random ids), so the migration clears them and the
# bundle writes the researched ones.
#
# The delete predicate is a PROPERTY -- the beat carries no locator and
# no title -- never an id, so it does the same work on every copy of
# live. A bundle-written beat always carries a locator, so the
# predicate can never touch one.
step "the seeded pho journey beats"
# The SEEDED pho journey beats, so the gus-250 migration has something
# to clear.
#
# It runs HERE, immediately before gus-250, and NOT earlier:
#
#   * AFTER the data migrations, because
#     `packages/db/seed-journey.sql` cannot carry it -- that file's
#     transaction rolls back before the `dish_translations` table exists,
#     so everything it writes after that point is discarded. A fixture in
#     a rolled-back transaction is a fixture that does not exist. See
#     packages/db/seed-pho-journey.sql.
#
#   * AFTER 0071, because 0071 asserts the total dish count is exactly
#     25 or 1475, and the fixture adds a dish. 0071 is already live and
#     already applied, so its assertion describes the database as it was
#     when it was written -- and the fixture is not part of that.
#
# WITHOUT this fixture the migration proves NOTHING here: the dish would
# be absent, the migration would report "skipped cleanly", and
# `scripts/check-ci-markers.sh` would accept that line -- it only
# rejects a NON-ZERO failed count. The run would be GREEN while the
# delete -- the whole point of the migration -- went untested.
run_pg -f - < "$(dirname "$0")/../packages/db/seed-pho-journey.sql" >/dev/null 2>&1 || { echo "  FAILED: seed-pho-journey"; fail=1; }
run_pg -f - < "$(dirname "$0")/../db/migrations/gus-250-pho-vietnamese-seeded-journey-beats.sql" > /tmp/repro_gus250.log 2>&1 \
  || { echo "  FAILED: gus-250"; grep -E 'ERROR' /tmp/repro_gus250.log | head -8; fail=1; }
bash scripts/check-ci-markers.sh "the seeded pho journey beats" "GUS250_PROOFS" /tmp/repro_gus250.log \
  || { echo "  FAILED: the gus-250 marker check"; fail=1; }
LOG=/tmp/repro_gus250.log
# A "0 passed" marker means the migration did NOT exercise the
# delete -- the dish was not on this database. `check-ci-markers.sh`
# only rejects a NON-ZERO failed count, so on its own it would accept
# "0 passed, 0 failed" and the run would be GREEN while proving
# nothing about the delete. The pass count is checked here instead.
if ! grep -qE 'GUS250_PROOFS: [1-9][0-9]* passed' "$LOG"; then
  echo "  FAILED: the gus-250 marker reports no passing proof; the delete was not exercised."
  grep -E 'GUS250_PROOFS|GUS250_SKIPPED' "$LOG" || true
  fail=1
fi
grep -E 'GUS250_PROOFS' "$LOG" | tail -1 || true

# gus-251 removes the RESEARCH KEYS from one reader-facing scope_note.
#
# gus-248 wrote the Chongqing pilot's journey beats, and beat 3's
# scope_note named the capture that carries each claim as a bare key --
# "(s23)", "(s09)", "s08". The intent was honest attribution; the form
# was unreadable, because a reader has no way to resolve a capture key.
#
# The site's own reader-text guard (scripts/lib/bundle_reader_text.py)
# refuses a research key in any reader-facing field. It is wired into
# the DEPTH-BUNDLE path; the pilot's beats came through the MIGRATION
# path, which has no such guard. So one row reached production carrying
# the furniture. It is the only such row in the live database.
#
# The fix keeps the attribution and loses only the ids: the same three
# claims, each next to a source a reader can look up.
#
# It comes after gus-248, because it UPDATES a row gus-248 wrote.
#
# On this FIXTURE it does nothing, and says so, for the same reason: the
# dish is not there.
# The Chongqing journey fixture -- the research-KEYED beat that gus-251
# rewrites. The CI database is a FIXTURE of 25 dishes and
# 'chongqing-hot-pot' is not among them, so without this the migration
# would find no dish, report "skipped cleanly", and the marker check
# would ACCEPT that line -- it only rejects a NON-ZERO failed count.
step "the Chongqing journey fixture"
run_pg -f - < "$(dirname "$0")/../packages/db/seed-chongqing-journey.sql" > /dev/null 2>&1 \
  || { echo "  FAILED: seed-chongqing-journey"; fail=1; }

step "the Chongqing pilot's scope note"
run_pg -f - < "$(dirname "$0")/../db/migrations/gus-251-chongqing-hot-pot-scope-note-reader-text.sql" > /tmp/repro_gus251.log 2>&1 \
  || { echo "  FAILED: gus-251"; grep -E 'ERROR' /tmp/repro_gus251.log | head -8; fail=1; }

# gus-252 removes the RESEARCH KEYS from the reader-facing LOCATOR of
# three Chongqing journey beats, and from the leading "[key] " of SIXTY
# source citation texts. It runs HERE, right after gus-251, because the
# two rewrite the SAME beat.
run_pg -f - < "$(dirname "$0")/../db/migrations/gus-252-chongqing-locator-and-citation-text-reader-text.sql" > /tmp/repro_gus252.log 2>&1 \
  || { echo "  FAILED: gus-252"; grep -E 'ERROR' /tmp/repro_gus252.log | head -8; fail=1; }
bash scripts/check-ci-markers.sh "the Chongqing pilot's scope note" "GUS251_SCOPE_NOTE_PROOFS" /tmp/repro_gus251.log \
  || { echo "  FAILED: the gus-251 marker check"; fail=1; }
grep -E 'GUS251_SCOPE_NOTE_PROOFS' /tmp/repro_gus251.log | tail -1 || true

# gus-253 rewrites the `source_locator` of eleven Chongqing culture
# items and venues from a DESCRIPTION of a passage into the PASSAGE
# itself. It runs HERE, right after gus-252, because it is the same
# subject -- the Chongqing reader-facing columns.
#
# THE FIXTURE IS WHAT MAKES THIS STEP MEANINGFUL.
#
# The CI database is a FIXTURE of 25 dishes and 'chongqing-hot-pot' is
# not among them, so without the fixture the migration would find no
# rows, report "rewrote 0 locator(s)", and pass -- while the rewrite,
# which is the entire point of the migration, went untested.
step "the Chongqing locator fixture"
run_pg -f - < "$(dirname "$0")/../packages/db/seed-chongqing-locators.sql" > /dev/null 2>&1 \
  || { echo "  FAILED: seed-chongqing-locators"; fail=1; }

run_pg -f - < "$(dirname "$0")/../db/migrations/gus-253-chongqing-verbatim-source-locators.sql" > /tmp/repro_gus253.log 2>&1 \
  || { echo "  FAILED: gus-253"; grep -E 'ERROR' /tmp/repro_gus253.log | head -8; fail=1; }

# The rewrite is the entire point of the migration, so the count of
# rewritten rows is asserted to be EXACTLY eleven. A "0 row(s)" rewrite
# would mean the fixture did not land -- and the migration would have
# passed on an untouched database.
if ! grep -qE 'gus-253: rewrote 11 locator\(s\)' /tmp/repro_gus253.log; then
  echo "  FAILED: the gus-253 rewrite did not touch the eleven keyed rows; the fixture did not land."
  grep -E 'gus-253' /tmp/repro_gus253.log || true
  fail=1
fi
grep -E 'gus-253' /tmp/repro_gus253.log | tail -1 || true

run_pg -f - < "$(dirname "$0")/../db/migrations/gus-254-clean-media-credit-emails.sql" > /tmp/repro_gus254.log 2>&1 \
  || { echo "  FAILED: gus-254"; grep -E 'ERROR' /tmp/repro_gus254.log | head -8; fail=1; }

# The proofs must RUN. A migration whose own proof did not execute would
# exit 0 and prove nothing.
if ! grep -qE 'GUS254_MEDIA_CREDIT_PROOFS: 3 passed, 0 failed' /tmp/repro_gus254.log; then
  echo "  FAILED: the gus-254 proofs did not run."
  grep -E 'gus-254' /tmp/repro_gus254.log || true
  fail=1
fi
grep -E 'gus-254' /tmp/repro_gus254.log | tail -1 || true

# The READER-TEXT LEAK GATE.
#
# The reader-text guard (scripts/lib/bundle_reader_text.py) is wired
# into the DEPTH-BUNDLE path. The MIGRATION path had no guard, so a
# migration could write reader prose carrying a bare capture key and
# nothing would stop it. That is exactly what happened: gus-248 wrote
# the Chongqing pilot's beat 3 scope_note with "(s23)", "(s09)" and
# "s08" in it. gus-251 fixed that row; this gate stops the next one.
#
# It runs AFTER the migrations, because the migrations are what write
# the reader-facing rows.
step "the reader-text leak gate"
python3 scripts/check-reader-text-leaks.py --container "$CONTAINER" --database "$DB" \
  > /tmp/repro_reader_text_leaks.log 2>&1 \
  || { echo "  FAILED: the reader-text leak gate"; tail -12 /tmp/repro_reader_text_leaks.log; fail=1; }
bash scripts/check-ci-markers.sh "the reader-text leak gate" "GUS_READER_TEXT_LEAK_PROOFS" /tmp/repro_reader_text_leaks.log \
  || { echo "  FAILED: the reader-text leak gate marker check"; fail=1; }
grep -E 'GUS_READER_TEXT_LEAK_PROOFS' /tmp/repro_reader_text_leaks.log | tail -1 || true

# The BUNDLE LEDGER: public.gus_bundles_applied, the audit trail of the
# DISH DEPTH BUNDLES that scripts/gustale-import applies as one
# transaction.
#
# It is its OWN table and NOT a row in public.gus_migrations_applied:
# that ledger is one row per SQL FILE, and a bundle is DATA -- it has
# no file in db/migrations/ and must not be counted among the
# migrations.
#
# It runs after the pilot's places, because it is the last migration in
# the chain.
step "the bundle ledger"
run_pg -f - < "$(dirname "$0")/../db/migrations/0073_bundles_applied_ledger.sql" > /tmp/repro_0073.log 2>&1 \
  || { echo "  FAILED: 0073"; grep -E 'ERROR' /tmp/repro_0073.log | head -8; fail=1; }
bash scripts/check-ci-markers.sh "the bundle ledger" "BUNDLES_APPLIED_PROOFS" /tmp/repro_0073.log \
  || { echo "  FAILED: the 0073 marker check"; fail=1; }
grep -E 'BUNDLES_APPLIED_PROOFS' /tmp/repro_0073.log | tail -1 || true

# The ANATOMY ILLUSTRATION JOBS.
#
# `public.anatomy_illustration_jobs` is the ledger of illustration
# generation attempts. One row per (dish, preparation, brief revision),
# and the UNIQUE constraint on that triple IS the idempotency key: a
# retry, a double-click and a web rebuild all resolve to the SAME row,
# so a completed MiniMax call is never paid for twice.
#
# It also adds four nullable columns to `media` and four to
# `dish_anatomy_parts`. Every existing row is untouched.
#
# It writes NO ledger row (docs/RULES.md Rule 1a).
step "the anatomy illustration jobs"
run_pg -f - < "$(dirname "$0")/../db/migrations/0074_anatomy_illustration_jobs.sql" > /tmp/repro_0074.log 2>&1 \
  || { echo "  FAILED: 0074"; grep -E 'ERROR' /tmp/repro_0074.log | head -8; fail=1; }
bash scripts/check-ci-markers.sh "the anatomy illustration jobs" "ANATOMY_ILLUSTRATION_JOBS_PROOFS" /tmp/repro_0074.log \
  || { echo "  FAILED: the 0074 marker check"; fail=1; }
# The marker check only rejects a NON-ZERO FAILED count, so a migration
# whose proofs all SKIPPED would pass it. This migration always has
# proofs to run -- it creates the table it proves -- so a non-zero PASS
# count is asserted too.
grep -qE 'ANATOMY_ILLUSTRATION_JOBS_PROOFS: [1-9][0-9]* passed' /tmp/repro_0074.log \
  || { echo "  FAILED: 0074 reported no passing proof"; grep -E 'ANATOMY_ILLUSTRATION_JOBS_PROOFS' /tmp/repro_0074.log | tail -3; fail=1; }
grep -E 'ANATOMY_ILLUSTRATION_JOBS_PROOFS' /tmp/repro_0074.log | tail -1 || true

# The AI-illustration flag backfill.
#
# It runs HERE, after 0074, because 0074 is what CREATES
# `media.is_ai_illustration`. The column does not exist before 0074 has
# run, so a migration placed earlier fails on the fixture with "column
# is_ai_illustration does not exist".
#
# The proofs must RUN. A migration whose own proof did not execute would
# exit 0 and prove nothing.
run_pg -f - < "$(dirname "$0")/../db/migrations/gus-255-ai-illustration-flag-backfill.sql" > /tmp/repro_gus255.log 2>&1 \
  || { echo "  FAILED: gus-255"; grep -E 'ERROR' /tmp/repro_gus255.log | head -8; fail=1; }

if ! grep -qE 'GUS255_AI_ILLUSTRATION_FLAG_PROOFS: 3 passed, 0 failed' /tmp/repro_gus255.log; then
  echo "  FAILED: the gus-255 proofs did not run."
  grep -E 'gus-255' /tmp/repro_gus255.log || true
  fail=1
fi
grep -E 'gus-255' /tmp/repro_gus255.log | tail -1 || true

# 0075 -- the PRACTICE NOTES.
#
# The Phase D table: the dish's preparations, its sensory portrait, its
# "at the table" instructions, its kitchen questions, its present-day
# contexts and its optional interactive study.
#
# It creates ONE table and touches no existing row. It writes NO ledger
# row (docs/RULES.md Rule 1a).
step "the practice notes"
run_pg -f - < "$(dirname "$0")/../db/migrations/0075_dish_practice_notes.sql" > /tmp/repro_0075.log 2>&1 \
  || { echo "  FAILED: 0075"; grep -E 'ERROR' /tmp/repro_0075.log | head -8; fail=1; }
bash scripts/check-ci-markers.sh "the practice notes" "DISH_PRACTICE_NOTES_PROOFS" /tmp/repro_0075.log \
  || { echo "  FAILED: the 0075 marker check"; fail=1; }
# The marker check only rejects a NON-ZERO FAILED count, so a migration
# whose proofs all SKIPPED would pass it. This migration always has
# proofs to run -- it creates the table it proves -- so a non-zero PASS
# count is asserted too.
grep -qE 'DISH_PRACTICE_NOTES_PROOFS: [1-9][0-9]* passed' /tmp/repro_0075.log \
  || { echo "  FAILED: 0075 reported no passing proof"; grep -E 'DISH_PRACTICE_NOTES_PROOFS' /tmp/repro_0075.log | tail -3; fail=1; }
# THE TABLE MUST ACTUALLY EXIST AFTER THE MIGRATION.
#
# A marker check cannot see this. Every proof in 0075 runs INSIDE the
# migration's transaction, so a migration whose COMMIT was missing
# still reports "12 passed, 0 failed" -- and then Postgres rolls the
# transaction back and the table is not there. The marker is emitted
# from inside the very transaction whose loss it should have detected.
#
# So the existence is asserted HERE, from a fresh connection, after the
# migration has ended.
run_pg -t -A -c "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='dish_practice_notes';" >/tmp/repro_0075_cols.txt 2>&1
if [ "$(tr -d ' \n' </tmp/repro_0075_cols.txt)" != "28" ]; then
  echo "  FAILED: 0075 left no practice-notes table behind ($(tr -d ' \n' </tmp/repro_0075_cols.txt) columns, expected 28)"
  fail=1
fi
grep -E 'DISH_PRACTICE_NOTES_PROOFS' /tmp/repro_0075.log | tail -1 || true

# gus-256 -- THE PHASE 2 DUPLICATE MERGES.
#
# Eight more pairs of catalogue slugs that are the same dish under two
# names, each merged into the surviving record. The rules and the
# reasons are in the migration's own header.
#
# This is a MERGE migration, so it needs the same proof discipline the
# others get: the migration's own assertions run inside its transaction
# and fail it if the merge did not land. What this step adds is that the
# migration RAN AT ALL -- a migration that reported nothing would exit 0
# and prove nothing.
#
# The fixture database here carries ONE of the sixteen target dishes --
# `moussaka-greek`, which packages/db/seed-moussaka.sql inserts as a
# published dish -- and the migration's guard REFUSES on a partial set:
#
#   the merge is in a PARTIAL state: 1 of the 16 dishes are present
#   and 1 of the 8 survivors are.
#
# That refusal is the migration WORKING: it will not merge the pairs it
# can find and leave the rest alone, because a partial merge is worse
# than none. So the step asserts that the migration RAN and SAID SO --
# one of its own three verdicts must appear: the proofs notice (it
# merged and all eleven passed), the skipped-cleanly notice (it found
# none of the sixteen), or the partial-state error (it found some and
# refused). A migration that produced none of those exited without
# saying anything, which proves nothing, so that is the failure.
step "the phase 2 duplicate merges"
run_pg -f - < "$(dirname "$0")/../db/migrations/gus-256-dish-duplicate-merges-phase2.sql" > /tmp/repro_gus256.log 2>&1 || true
if grep -qE 'GUS256_DUPLICATE_MERGE_PROOFS: [0-9]+ passed, [0-9]+ failed' /tmp/repro_gus256.log; then
  echo "  the migration merged and reported its proofs"
elif grep -q 'the merge is in a PARTIAL state' /tmp/repro_gus256.log; then
  echo "  the migration refused a PARTIAL set -- the guard worked"
elif grep -q 'skipped cleanly' /tmp/repro_gus256.log; then
  echo "  the migration found none of the sixteen and skipped cleanly"
else
  echo "  FAILED: the gus-256 migration reported nothing -- it did not run."
  grep -E 'ERROR' /tmp/repro_gus256.log | head -8 || true
  fail=1
fi
grep -E 'GUS256_DUPLICATE_MERGE_PROOFS|PARTIAL state|skipped cleanly' /tmp/repro_gus256.log | tail -2 || true

# gus-257 -- THE VANGUARD 100 CATALOGUE.
#
# Demotes every published row that is not one of the hundred flagship
# dishes. The rules and the reasons are in the migration's own header.
#
# This is a NARROWING migration, so it needs the same proof discipline
# the others get: the migration's own assertions run inside its
# transaction and fail it if the narrowing did not land. What this step
# adds is that the migration RAN AT ALL -- a migration that reported
# nothing would exit 0 and prove nothing.
#
# The fixture database here carries only a FRACTION of the hundred --
# CI's own run measured nineteen of the hundred present -- and it
# carries PUBLISHED rows that are not among the hundred at all:
# `dolma` and `hummus` (created by migration 0071), `gazpacho`
# (seed-journey), and `kuksi` and `luwombo` (seed-c2-content).
#
# The migration's guard requires all hundred, so on this fixture it
# skips cleanly and writes nothing. That skip is load-bearing: without
# the guard the migration would demote those published rows, the
# fixture's own dishes would become drafts, and the checks that read
# them would see a different database.
step "the Vanguard 100 catalogue"
run_pg -f - < "$(dirname "$0")/../db/migrations/gus-257-vanguard-100-catalogue.sql" > /tmp/repro_gus257.log 2>&1 || true
if grep -qE 'GUS257_VANGUARD_100_PROOFS: [0-9]+ passed, [0-9]+ failed' /tmp/repro_gus257.log; then
  echo "  the migration narrowed the catalogue and reported its proofs"
elif grep -q 'skipped cleanly' /tmp/repro_gus257.log; then
  echo "  the migration does not carry all 100 Vanguard slugs and skipped cleanly"
else
  echo "  FAILED: the gus-257 migration reported nothing -- it did not run."
  grep -E 'ERROR' /tmp/repro_gus257.log | head -8 || true
  fail=1
fi
grep -E 'GUS257_VANGUARD_100_PROOFS|skipped cleanly' /tmp/repro_gus257.log | tail -2 || true

step "reclassify fish-sauce category"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-258-fish-sauce-category.sql" > /tmp/repro_gus258.log 2>&1 \
  || { echo "  FAILED: gus-258"; grep -E 'ERROR' /tmp/repro_gus258.log | head -8; fail=1; }
if ! grep -qE 'GUS258_FISH_SAUCE_CATEGORY_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus258.log; then
  echo "  FAILED: the gus-258 proofs did not run."
  grep -E 'gus-258|GUS258' /tmp/repro_gus258.log || true
  fail=1
fi
grep -E 'GUS258_FISH_SAUCE_CATEGORY_PROOFS' /tmp/repro_gus258.log | tail -1 || true

step "the Vanguard 100 metadata cleanup"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-259-vanguard-metadata-cleanup.sql" > /tmp/repro_gus259.log 2>&1 \
  || { echo "  FAILED: gus-259"; grep -E 'ERROR' /tmp/repro_gus259.log | head -8; fail=1; }
if ! grep -qE 'GUS259_VANGUARD_METADATA_CLEANUP_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus259.log; then
  echo "  FAILED: the gus-259 proofs did not run."
  grep -E 'gus-259|GUS259' /tmp/repro_gus259.log || true
  fail=1
fi
grep -E 'GUS259_VANGUARD_METADATA_CLEANUP_PROOFS' /tmp/repro_gus259.log | tail -1 || true

step "0076 dish data spectrum"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/0076_dish_spectrum.sql" > /tmp/repro_0076.log 2>&1 \
  || { echo "  FAILED: 0076_dish_spectrum"; grep -E 'ERROR' /tmp/repro_0076.log | head -8; fail=1; }
if ! grep -qE 'DISH_SPECTRUM_0076_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_0076.log; then
  echo "  FAILED: the 0076 proofs did not run."
  grep -E 'DISH_SPECTRUM_0076_PROOFS' /tmp/repro_0076.log || true
  fail=1
fi
grep -E 'DISH_SPECTRUM_0076_PROOFS' /tmp/repro_0076.log | tail -1 || true

step "0077 dish divergence taxonomy"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/0077_dish_divergence_taxonomy.sql" > /tmp/repro_0077.log 2>&1 \
  || { echo "  FAILED: 0077_dish_divergence_taxonomy"; grep -E 'ERROR' /tmp/repro_0077.log | head -8; fail=1; }
if ! grep -qE 'DISH_DIVERGENCE_0077_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_0077.log; then
  echo "  FAILED: the 0077 proofs did not run."
  grep -E 'DISH_DIVERGENCE_0077_PROOFS' /tmp/repro_0077.log || true
  fail=1
fi
grep -E 'DISH_DIVERGENCE_0077_PROOFS' /tmp/repro_0077.log | tail -1 || true

step "0078 dish divergence Vanguard rollout"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/0078_dish_divergence_vanguard_rollout.sql" > /tmp/repro_0078.log 2>&1 \
  || { echo "  FAILED: 0078_dish_divergence_vanguard_rollout"; grep -E 'ERROR' /tmp/repro_0078.log | head -8; fail=1; }
if ! grep -qE 'DISH_DIVERGENCE_0078_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_0078.log; then
  echo "  FAILED: the 0078 proofs did not run."
  grep -E 'DISH_DIVERGENCE_0078_PROOFS' /tmp/repro_0078.log || true
  fail=1
fi
grep -E 'DISH_DIVERGENCE_0078_PROOFS' /tmp/repro_0078.log | tail -1 || true

step "0079 Vanguard spectrum backfill"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/0079_vanguard_spectrum_backfill.sql" > /tmp/repro_0079.log 2>&1 \
  || { echo "  FAILED: 0079_vanguard_spectrum_backfill"; grep -E 'ERROR' /tmp/repro_0079.log | head -8; fail=1; }
if ! grep -qE 'DISH_SPECTRUM_0079_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_0079.log; then
  echo "  FAILED: the 0079 proofs did not run."
  grep -E 'DISH_SPECTRUM_0079_PROOFS' /tmp/repro_0079.log || true
  fail=1
fi
grep -E 'DISH_SPECTRUM_0079_PROOFS' /tmp/repro_0079.log | tail -1 || true

# gus-278 -- the bakso notes. Guarded on two LIVE row ids, so on this
# database it must report that it skipped, or prove itself.
step "gus-278 the bakso notes"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-278-bakso-notes-adopted.sql" > /tmp/repro_gus278.log 2>&1 \
  || { echo "  FAILED: gus-278"; grep -E 'ERROR' /tmp/repro_gus278.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS278_BAKSO_NOTES_ADOPTED_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus278.log; then
  echo "  FAILED: the gus-278 migration reported nothing -- it did not run."
  fail=1
fi

# gus-270 -- the soto family, a draft. Guarded on the LIVE row of soto-ayam, so on
# this database it must report that it skipped, or prove itself.
step "gus-270 the soto family, a draft"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-270-soto-family-draft.sql" > /tmp/repro_gus270.log 2>&1 \
  || { echo "  FAILED: gus-270"; grep -E 'ERROR' /tmp/repro_gus270.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS270_SOTO_FAMILY_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus270.log; then
  echo "  FAILED: the gus-270 migration reported nothing -- it did not run."
  fail=1
fi

# gus-271 -- the paella family, a draft. Guarded on the LIVE row of paella-valenciana, so on
# this database it must report that it skipped, or prove itself.
step "gus-271 the paella family, a draft"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-271-paella-family-draft.sql" > /tmp/repro_gus271.log 2>&1 \
  || { echo "  FAILED: gus-271"; grep -E 'ERROR' /tmp/repro_gus271.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS271_PAELLA_FAMILY_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus271.log; then
  echo "  FAILED: the gus-271 migration reported nothing -- it did not run."
  fail=1
fi

step "gus-260 falafel and shakshuka places"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-260-falafel-shakshuka-places.sql" > /tmp/repro_gus260.log 2>&1 \
  || { echo "  FAILED: gus-260"; grep -E 'ERROR' /tmp/repro_gus260.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS260_FALAFEL_SHAKSHUKA_PLACES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus260.log; then
  echo "  FAILED: the gus-260 migration reported nothing -- it did not run."
  fail=1
fi

# gus-269 -- the pizza family, a draft. Guarded on the LIVE row of pizza-margherita, so on
# this database it must report that it skipped, or prove itself.
step "gus-269 the pizza family, a draft"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-269-pizza-family-draft.sql" > /tmp/repro_gus269.log 2>&1 \
  || { echo "  FAILED: gus-269"; grep -E 'ERROR' /tmp/repro_gus269.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS269_PIZZA_FAMILY_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus269.log; then
  echo "  FAILED: the gus-269 migration reported nothing -- it did not run."
  fail=1
fi

step "0080 editorial scope and locale"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/0080_editorial_scope_and_locale.sql" > /tmp/repro_0080.log 2>&1 \
  || { echo "  FAILED: 0080_editorial_scope_and_locale"; grep -E 'ERROR' /tmp/repro_0080.log | head -8; fail=1; }
if ! grep -qE 'EDITORIAL_SCOPE_0080_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_0080.log; then
  echo "  FAILED: the 0080 proofs did not run."
  fail=1
fi

# gus-277 -- the families for dishes without one. It looks for dishes that are recorded as
# having no evidence for a family; here it may find none, and must prove itself.
step "gus-277 the families for dishes without one"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-277-families-for-dishes-without-one.sql" > /tmp/repro_gus277.log 2>&1 \
  || { echo "  FAILED: gus-277"; grep -E 'ERROR' /tmp/repro_gus277.log | head -8; fail=1; }
if ! grep -qE 'GUS277_FAMILIES_FOR_DISHES_WITHOUT_ONE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus277.log; then
  echo "  FAILED: the gus-277 migration reported nothing -- it did not run."
  fail=1
fi

# gus-268 -- the Turkish musakka. Guarded on a LIVE association row, so on
# this reproduction database it must report that it skipped, or prove itself.
step "gus-268 the Turkish musakka"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-268-turkish-musakka.sql" > /tmp/repro_gus268.log 2>&1 \
  || { echo "  FAILED: gus-268"; grep -E 'ERROR' /tmp/repro_gus268.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS268_TURKISH_MUSAKKA_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus268.log; then
  echo "  FAILED: the gus-268 migration reported nothing -- it did not run."
  fail=1
fi

step "0081 the ramen ingredients"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/0081_ramen_ingredients.sql" > /tmp/repro_0081.log 2>&1 \
  || { echo "  FAILED: 0081_ramen_ingredients"; grep -E 'ERROR' /tmp/repro_0081.log | head -8; fail=1; }
if ! grep -qE '0081_RAMEN_INGREDIENTS_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_0081.log; then
  echo "  FAILED: the 0081 proofs did not run."
  fail=1
fi

# gus-267 -- Kurume ramen as a draft. Guarded on the LIVE ramen row, so on
# this reproduction database it must report that it skipped, or prove itself.
step "gus-267 Kurume ramen, a draft"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-267-kurume-ramen-draft.sql" > /tmp/repro_gus267.log 2>&1 \
  || { echo "  FAILED: gus-267"; grep -E 'ERROR' /tmp/repro_gus267.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS267_KURUME_RAMEN_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus267.log; then
  echo "  FAILED: the gus-267 migration reported nothing -- it did not run."
  fail=1
fi

step "0082 the ramen page fixes"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/0082_ramen_page_fixes.sql" > /tmp/repro_0082.log 2>&1 \
  || { echo "  FAILED: 0082_ramen_page_fixes"; grep -E 'ERROR' /tmp/repro_0082.log | head -8; fail=1; }
if ! grep -qE '0082_RAMEN_PAGE_FIXES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_0082.log; then
  echo "  FAILED: the 0082 proofs did not run."
  fail=1
fi

# gus-282 -- thirty-five more dishes with a sourced place. Guarded on thirty-five
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-282 thirty-five more dishes with a sourced place"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-282-places-with-a-source.sql" > /tmp/repro_gus282.log 2>&1 \
  || { echo "  FAILED: gus-282"; grep -E 'ERROR' /tmp/repro_gus282.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS282_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus282.log; then
  echo "  FAILED: the gus-282 migration reported nothing -- it did not run."
  fail=1
fi

# gus-281 -- eighteen more dishes with a sourced place. Guarded on eighteen
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-281 eighteen more dishes with a sourced place"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-281-places-with-a-source.sql" > /tmp/repro_gus281.log 2>&1 \
  || { echo "  FAILED: gus-281"; grep -E 'ERROR' /tmp/repro_gus281.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS281_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus281.log; then
  echo "  FAILED: the gus-281 migration reported nothing -- it did not run."
  fail=1
fi

# gus-280 -- the regional forms of empanada and soto ayam. Guarded on five
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-280 the regional forms of empanada and soto ayam"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-280-regional-forms-with-a-source.sql" > /tmp/repro_gus280.log 2>&1 \
  || { echo "  FAILED: gus-280"; grep -E 'ERROR' /tmp/repro_gus280.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS280_REGIONAL_FORMS_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus280.log; then
  echo "  FAILED: the gus-280 migration reported nothing -- it did not run."
  fail=1
fi

# gus-279 -- eleven more places with a source. Guarded on eleven
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-279 eleven more places with a source"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-279-places-with-a-source.sql" > /tmp/repro_gus279.log 2>&1 \
  || { echo "  FAILED: gus-279"; grep -E 'ERROR' /tmp/repro_gus279.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS279_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus279.log; then
  echo "  FAILED: the gus-279 migration reported nothing -- it did not run."
  fail=1
fi

# gus-265 -- the Greek moussaka list and texts. Guarded on a sentence row that
# only LIVE has, so on this reproduction database it must report that it skipped.
step "gus-265 the Greek moussaka list"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-265-greek-moussaka-list.sql" > /tmp/repro_gus265.log 2>&1 \
  || { echo "  FAILED: gus-265"; grep -E 'ERROR' /tmp/repro_gus265.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS265_GREEK_MOUSSAKA_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus265.log; then
  echo "  FAILED: the gus-265 migration reported nothing -- it did not run."
  fail=1
fi

# gus-261 -- the five unsourced pilot dishes back to draft. Guarded on the
# five LIVE dish ids, so on this reproduction -- which carries its own copies
# under different ids, because 0077 generates them -- it must skip.
step "gus-261 the unsourced pilots to draft"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-261-unsourced-pilots-to-draft.sql" > /tmp/repro_gus261.log 2>&1 \
  || { echo "  FAILED: gus-261"; grep -E 'ERROR' /tmp/repro_gus261.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS261_UNSOURCED_PILOTS_TO_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus261.log; then
  echo "  FAILED: the gus-261 migration reported nothing -- it did not run."
  fail=1
fi

# gus-276 -- the places with a source. Guarded on five
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-276 the places with a source"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-276-places-with-a-source.sql" > /tmp/repro_gus276.log 2>&1 \
  || { echo "  FAILED: gus-276"; grep -E 'ERROR' /tmp/repro_gus276.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS276_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus276.log; then
  echo "  FAILED: the gus-276 migration reported nothing -- it did not run."
  fail=1
fi

# gus-266 -- the places of arroz con pollo and one ramen note. Guarded on two
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-266 the places of arroz con pollo"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-266-arroz-places-ramen-note.sql" > /tmp/repro_gus266.log 2>&1 \
  || { echo "  FAILED: gus-266"; grep -E 'ERROR' /tmp/repro_gus266.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS266_ARROZ_PLACES_RAMEN_NOTE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus266.log; then
  echo "  FAILED: the gus-266 migration reported nothing -- it did not run."
  fail=1
fi

# gus-262 -- the wrong dish names. Guarded on the thirteen LIVE dish ids,
# so on this reproduction it must skip.
step "gus-262 the wrong dish names"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-262-wrong-dish-names.sql" > /tmp/repro_gus262.log 2>&1 \
  || { echo "  FAILED: gus-262"; grep -E 'ERROR' /tmp/repro_gus262.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS262_WRONG_DISH_NAMES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus262.log; then
  echo "  FAILED: the gus-262 migration reported nothing -- it did not run."
  fail=1
fi

# gus-283 -- the last seventeen dishes with a sourced place. Guarded on seventeen
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-283 the last seventeen dishes with a sourced place"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-283-places-with-a-source.sql" > /tmp/repro_gus283.log 2>&1 \
  || { echo "  FAILED: gus-283"; grep -E 'ERROR' /tmp/repro_gus283.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS283_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus283.log; then
  echo "  FAILED: the gus-283 migration reported nothing -- it did not run."
  fail=1
fi

# gus-264 -- the wrong live texts. Guarded on the seven LIVE dish ids,
# so on this reproduction it must skip. It touches no dish
# that gus-263 touches, so the two may run in either order.
step "gus-264 the wrong live texts"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-264-wrong-live-texts.sql" > /tmp/repro_gus264.log 2>&1 \
  || { echo "  FAILED: gus-264"; grep -E 'ERROR' /tmp/repro_gus264.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS264_WRONG_LIVE_TEXTS_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus264.log; then
  echo "  FAILED: the gus-264 migration reported nothing -- it did not run."
  fail=1
fi

# gus-291 -- four dishes from Israel, drafts. Guarded on the
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-291 four dishes from Israel, drafts"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-291-four-dishes-from-israel-drafts.sql" > /tmp/repro_gus291.log 2>&1 \
  || { echo "  FAILED: gus-291"; grep -E 'ERROR' /tmp/repro_gus291.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS291_FOUR_DISHES_FROM_ISRAEL_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus291.log; then
  echo "  FAILED: the gus-291 migration reported nothing -- it did not run."
  fail=1
fi

# gus-290 -- eight texts from old print. Guarded on eight
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-290 eight texts from old print"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-290-about-texts-from-old-print.sql" > /tmp/repro_gus290.log 2>&1 \
  || { echo "  FAILED: gus-290"; grep -E 'ERROR' /tmp/repro_gus290.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS290_ABOUT_TEXTS_FROM_OLD_PRINT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus290.log; then
  echo "  FAILED: the gus-290 migration reported nothing -- it did not run."
  fail=1
fi

# gus-289 -- eight more texts with a source. Guarded on eight
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-289 eight more texts with a source"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-289-eight-more-about-texts.sql" > /tmp/repro_gus289.log 2>&1 \
  || { echo "  FAILED: gus-289"; grep -E 'ERROR' /tmp/repro_gus289.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS289_EIGHT_MORE_ABOUT_TEXTS_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus289.log; then
  echo "  FAILED: the gus-289 migration reported nothing -- it did not run."
  fail=1
fi

# gus-288 -- eight texts with a source. Guarded on eight
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-288 eight texts with a source"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-288-about-texts-with-a-source.sql" > /tmp/repro_gus288.log 2>&1 \
  || { echo "  FAILED: gus-288"; grep -E 'ERROR' /tmp/repro_gus288.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS288_ABOUT_TEXTS_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus288.log; then
  echo "  FAILED: the gus-288 migration reported nothing -- it did not run."
  fail=1
fi

# gus-287 -- eight pages with more to say. Guarded on eight
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-287 eight pages with more to say"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-287-pages-with-more-to-say.sql" > /tmp/repro_gus287.log 2>&1 \
  || { echo "  FAILED: gus-287"; grep -E 'ERROR' /tmp/repro_gus287.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS287_PAGES_WITH_MORE_TO_SAY_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus287.log; then
  echo "  FAILED: the gus-287 migration reported nothing -- it did not run."
  fail=1
fi

# gus-286 -- four pages without the cited source. Guarded on four
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-286 four pages without the cited source"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-286-texts-about-the-source.sql" > /tmp/repro_gus286.log 2>&1 \
  || { echo "  FAILED: gus-286"; grep -E 'ERROR' /tmp/repro_gus286.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS286_TEXTS_ABOUT_THE_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus286.log; then
  echo "  FAILED: the gus-286 migration reported nothing -- it did not run."
  fail=1
fi

# gus-285 -- three pages, how sure their history is. Guarded on three
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-285 three pages, how sure their history is"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-285-history-with-a-source.sql" > /tmp/repro_gus285.log 2>&1 \
  || { echo "  FAILED: gus-285"; grep -E 'ERROR' /tmp/repro_gus285.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS285_HISTORY_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus285.log; then
  echo "  FAILED: the gus-285 migration reported nothing -- it did not run."
  fail=1
fi

# gus-284 -- six pages with their own text. Guarded on six
# LIVE row ids, so on this reproduction database it must report that it skipped.
step "gus-284 six pages with their own text"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-284-texts-without-wikipedia.sql" > /tmp/repro_gus284.log 2>&1 \
  || { echo "  FAILED: gus-284"; grep -E 'ERROR' /tmp/repro_gus284.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS284_TEXTS_WITHOUT_WIKIPEDIA_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus284.log; then
  echo "  FAILED: the gus-284 migration reported nothing -- it did not run."
  fail=1
fi

# gus-263 -- the wrong first lines. Guarded on the seven LIVE dish ids,
# so on this reproduction it must skip.
step "gus-263 the wrong first lines"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-263-wrong-first-lines.sql" > /tmp/repro_gus263.log 2>&1 \
  || { echo "  FAILED: gus-263"; grep -E 'ERROR' /tmp/repro_gus263.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS263_WRONG_FIRST_LINES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus263.log; then
  echo "  FAILED: the gus-263 migration reported nothing -- it did not run."
  fail=1
fi

# gus-273 -- the names from page titles. Every row is found by dish, language and name, so on
# this database it changes nothing or only the seed rows, and must prove itself.
step "gus-273 the names from page titles"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-273-names-from-page-titles.sql" > /tmp/repro_gus273.log 2>&1 \
  || { echo "  FAILED: gus-273"; grep -E 'ERROR' /tmp/repro_gus273.log | head -8; fail=1; }
if ! grep -qE 'GUS273_NAMES_FROM_PAGE_TITLES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus273.log; then
  echo "  FAILED: the gus-273 migration reported nothing -- it did not run."
  fail=1
fi

step "0083 the search demand table"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/0083_search_demand.sql" > /tmp/repro_0083.log 2>&1 \
  || { echo "  FAILED: 0083_search_demand"; grep -E 'ERROR' /tmp/repro_0083.log | head -8; fail=1; }
if ! grep -qE '0083_SEARCH_DEMAND_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_0083.log; then
  echo "  FAILED: the 0083 proofs did not run."
  fail=1
fi

step "0085 the ingredient pages table"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/0085_ingredient_pages.sql" > /tmp/repro_0085.log 2>&1 \
  || { echo "  FAILED: 0085_ingredient_pages"; grep -E 'ERROR' /tmp/repro_0085.log | head -8; fail=1; }
if ! grep -qE '0085_INGREDIENT_PAGES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_0085.log; then
  echo "  FAILED: the 0085 proofs did not run."
  fail=1
fi

step "0086 the owner's publish step for recipes"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/0086_recipe_owner_publish.sql" > /tmp/repro_0086.log 2>&1 \
  || { echo "  FAILED: 0086_recipe_owner_publish"; grep -E 'ERROR' /tmp/repro_0086.log | head -8; fail=1; }
if ! grep -qE 'RECIPE_OWNER_PUBLISH_0086_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_0086.log; then
  echo "  FAILED: the 0086 proofs did not run."
  fail=1
fi

step "gus-292 the recipe for paella valenciana, a draft"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-292-paella-valenciana-recipe-draft.sql" > /tmp/repro_gus292.log 2>&1 \
  || { echo "  FAILED: gus-292"; grep -E 'ERROR' /tmp/repro_gus292.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS292_PAELLA_RECIPE_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus292.log; then
  echo "  FAILED: the gus-292 migration reported nothing -- it did not run."
  fail=1
fi

step "gus-293 the researched ingredient pages"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-293-ingredient-pages.sql" > /tmp/repro_gus293.log 2>&1 \
  || { echo "  FAILED: gus-293"; grep -E 'ERROR' /tmp/repro_gus293.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS293_INGREDIENT_PAGES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus293.log; then
  echo "  FAILED: the gus-293 migration reported nothing -- it did not run."
  fail=1
fi

step "gus-294 the researched ingredient pages"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-294-ingredient-pages.sql" > /tmp/repro_gus294.log 2>&1 \
  || { echo "  FAILED: gus-294"; grep -E 'ERROR' /tmp/repro_gus294.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS294_INGREDIENT_PAGES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus294.log; then
  echo "  FAILED: the gus-294 migration reported nothing -- it did not run."
  fail=1
fi

step "gus-295 four Spanish dishes with their recipes, drafts"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-295-four-spanish-dishes-with-recipes-drafts.sql" > /tmp/repro_gus295.log 2>&1 \
  || { echo "  FAILED: gus-295"; grep -E 'ERROR' /tmp/repro_gus295.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS295_FOUR_SPANISH_DISHES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus295.log; then
  echo "  FAILED: the gus-295 migration reported nothing -- it did not run."
  fail=1
fi

# gus-275 -- the families from the own text. Every row is found by dish and by its present value, so on
# this database it changes nothing or only the seed rows, and must prove itself.
step "gus-275 the families from the own text"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-275-families-from-own-text.sql" > /tmp/repro_gus275.log 2>&1 \
  || { echo "  FAILED: gus-275"; grep -E 'ERROR' /tmp/repro_gus275.log | head -8; fail=1; }
if ! grep -qE 'GUS275_FAMILIES_FROM_OWN_TEXT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus275.log; then
  echo "  FAILED: the gus-275 migration reported nothing -- it did not run."
  fail=1
fi

# gus-274 -- the techniques from the own text. Every row is found by dish and by its present value, so on
# this database it changes nothing or only the seed rows, and must prove itself.
step "gus-274 the techniques from the own text"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-274-techniques-from-own-text.sql" > /tmp/repro_gus274.log 2>&1 \
  || { echo "  FAILED: gus-274"; grep -E 'ERROR' /tmp/repro_gus274.log | head -8; fail=1; }
if ! grep -qE 'GUS274_TECHNIQUES_FROM_OWN_TEXT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus274.log; then
  echo "  FAILED: the gus-274 migration reported nothing -- it did not run."
  fail=1
fi

# gus-272 -- the sources of side dishes and tastes. On this database it corrects the rows
# that 0079 wrote, and must prove itself, or report that it skipped.
step "gus-272 the sources of side dishes and tastes"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/../db/migrations/gus-272-table-and-taste-sources.sql" > /tmp/repro_gus272.log 2>&1 \
  || { echo "  FAILED: gus-272"; grep -E 'ERROR' /tmp/repro_gus272.log | head -8; fail=1; }
if ! grep -qE 'skipped cleanly|GUS272_TABLE_AND_TASTE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/repro_gus272.log; then
  echo "  FAILED: the gus-272 migration reported nothing -- it did not run."
  fail=1
fi

# The PER-DISH backfill assertions. LAST, because they assert the state
# the whole chain produces: the reference dishes' association rows AND
# the journey places in the editorial queue.
#
# 0037 asserts its outcome in AGGREGATE — the counts against the legacy
# tables. That is a good check and it is not enough: both sides are
# computed from the same legacy tables, so a mapping that is wrong in the
# same way on both sides passes.
#
# This asserts the EXACT association rows the four reference dishes must
# have — the relationship type, the entity kind, the entity and the
# provenance — and the count-snapshot guard with NON-ZERO baselines. A
# backfill that produced nothing would fail it.
step "the atlas backfill assertions"
run_pg -v ON_ERROR_STOP=1 -f - < "$(dirname "$0")/test_atlas_backfill.sql" > /tmp/repro_atlas_backfill_assertions.log 2>&1 \
  || { echo "  FAILED: the atlas backfill assertions"; grep -E 'FAIL|ERROR' /tmp/repro_atlas_backfill_assertions.log | head -12; fail=1; }
grep -E 'ATLAS_BACKFILL_ASSERTIONS|ATLAS_COUNT_GUARD' /tmp/repro_atlas_backfill_assertions.log | tail -2 || true

# The WP-C4 thread fixtures. CI/dev ONLY — never live.
#
# The thread-contract tests need a database that HAS threads: they are
# written to fail on empty data rather than pass vacuously, and the
# chain-built database has no `lineages` or `dish_lineages` rows (they
# come from the TypeScript seeder, which needs the full dish catalogue).
#
# This creates one thread WITH published dishes and one WITHOUT — the
# pair the contracts are about. The claims and their sources are the
# dishes' journey beats, which `seed-journey.sql` has already created.
step "the WP-C4 thread fixtures"
run_pg -f - < "$(dirname "$0")/../packages/db/seed-wp-c4-thread-fixtures.sql" > /tmp/repro_wp_c4_threads.log 2>&1 \
  || { echo "  FAILED: seed-wp-c4-thread-fixtures"; grep -E 'ERROR' /tmp/repro_wp_c4_threads.log | head -8; fail=1; }
grep -E 'INSERT' /tmp/repro_wp_c4_threads.log | head -4 || true

echo ""
if [ $fail -eq 0 ]; then
  echo "CI_DB_REPRO_OK=1"
else
  echo "CI_DB_REPRO_OK=0"
fi
exit $fail
