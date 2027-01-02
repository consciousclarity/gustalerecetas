#!/usr/bin/env bash
# Run the EXACT CI migration chain against a throwaway database.
#
# This proves that the CI workflow's migration order works end to end,
# including the GUS-242 data migrations that run after the seed. It is
# the local counterpart of the CI job, so a chain that passes here
# passes there.
#
# Usage: bash scripts/ci-migration-chain.sh [dbname]
set -euo pipefail

DB="${1:-gustale_cichain_test}"
cd "$(dirname "$0")/.."

# THE LIVE DATABASE IS NOT A CHAIN TARGET.
#
# This script DROPs the database it is given and recreates it:
#
#     DROP DATABASE IF EXISTS $DB; CREATE DATABASE $DB;
#
# So `bash scripts/ci-migration-chain.sh gustale` would DROP THE LIVE
# DATABASE AND RECREATE IT EMPTY. That is the single most destructive
# command in the repository, and it used to be one typo away.
#
# The default (gustale_cichain_test) is a disposable database, and the
# chain is meant to run against throwaway databases. Live is only
# reachable with the explicit per-invocation opt-in, and even then the
# chain's own DROP makes it a terrible idea -- use
# scripts/apply-migration-live.sh, which goes through the live-approval
# gate.
#
# The guard refuses the live NAME (`gustale`) outright, with no
# environment-variable escape. That was not always so: the CI's service
# container used to be named `gustale` too, so the guard had to ask
# WHICH SERVER it was talking to -- and a stale GUSTALE_DB_IS_THROWAWAY=1
# in a production shell let it hand out the live name, which this
# script then DROPPED on 2026-11-06.
#
# The CI's database is now named `gustale_ci`, so the live NAME is
# unique on every host and can be refused by name alone.
# The Python that runs the guard. Resolved before the guard is called,
# because the guard decides whether this script may touch the database
# it is about to DROP.
PYTHON_BIN="${PYTHON_BIN:-python3}"
command -v "$PYTHON_BIN" >/dev/null 2>&1 || {
  echo "::error::no python3 on PATH; cannot vet the chain's target database."
  exit 1
}

GUSTALE_CHAIN_DB="$("$PYTHON_BIN" scripts/lib/db_guard.py ci-migration-chain.sh "$DB")" || {
  echo "::error::the migration chain refuses to target the live database."
  echo "::error::It DROPs and recreates its target, so live must never be one."
  echo "::error::Use a throwaway database, or scripts/apply-migration-live.sh."
  exit 1
}
DB="$GUSTALE_CHAIN_DB"

DRIZZLE_FILES=()
while IFS= read -r f; do DRIZZLE_FILES+=("$f"); done < <(
  git ls-files 'packages/db/drizzle/*.sql' | sort
)

# The migration lists come from db/migrations/MANIFEST.toml -- the ONE
# list. They used to be written down here AND in ci.yml AND in
# scripts/repro-ci-db.sh, and the three drifted: 0034 was in this script
# and missing from ci.yml, and 0035 was in neither.
#
# Read them from the manifest:
#
#   schema  -- the tables the later migrations read and write
#   data    -- the GUS-242 data migrations, which run AFTER the seed
#              because they read it
#
# The `chain` phase is applied one migration at a time further down, with
# its own proofs between them, so it is not read here.
MANIFEST_READER=scripts/read-migration-manifest.py

GUS_FILES=()
while IFS= read -r f; do GUS_FILES+=("$f"); done < <(
  python3 "$MANIFEST_READER" --phase schema
)

DATA_MIGRATIONS=()
while IFS= read -r f; do DATA_MIGRATIONS+=("$f"); done < <(
  python3 "$MANIFEST_READER" --phase data
)

if [ ${#GUS_FILES[@]} -eq 0 ] || [ ${#DATA_MIGRATIONS[@]} -eq 0 ]; then
  echo "FAILED: the migration manifest produced an empty list"
  exit 1
fi

# 0032 is run SEPARATELY, after the sentence population below, because
# it asserts that every published dish has a 'short' description
# sentence — which is only true once the sentences exist. Running it
# inside the migration list made it fail in CI with "3 published
# dishes have no short description sentence": correct behaviour, wrong
# moment.
MIGRATION_0032=db/migrations/0032_gus239_archive_dish_translations.sql
MIGRATION_0033=db/migrations/0033_gus239_english_names.sql
MIGRATION_0034=db/migrations/0034_gus242_fix_corrupted_tradition.sql


# 0035 restores `categories.kind` — a column that was in the LIVE database
# since 2026-06-25 but in no committed migration. It is idempotent
# (ADD COLUMN IF NOT EXISTS) and touches nothing else, so it can run at
# any point in the chain; it goes here, with the other numbered migrations,
# so the chain stays in one place.
#
# It matters that it is in THIS list: without it, `GET /api/dishes`
# returns 500 on a database built from the committed chain, because the
# query reads `c.kind`. The regression test is
# apps/api/test/dishes-list.test.ts.
MIGRATION_0035=db/migrations/0035_categories_kind.sql

# 0036 is ADR-004's additive schema — the three evidence axes on
# `statements`, `claim_dates`, `dish_place_associations`, the relation_types
# vocabulary, the normalized-pair index, the cycle triggers and the two
# identity tables. Additive and idempotent: it drops, renames and retypes
# nothing, and it creates only what does not already exist.
#
# The constraint tests run right after it, because a schema that exists but
# does not hold is worse than no schema.
MIGRATION_0036=db/migrations/0036_atlas_schema.sql
ATLAS_CONSTRAINT_TESTS=scripts/test_atlas_schema.sql
ATLAS_TRIGGER_ESCALATION_TEST=scripts/test_atlas_trigger_escalation.sql
MARK_DISPOSABLE=scripts/mark_disposable_db.sql
CI_MIGRATION_ROLE=scripts/ci-migration-role.sql

# 0037 is the P2 backfill: the legacy places & traditions data moves into
# dish_place_associations, and what cannot be decided goes to the editorial
# queue. It is restartable (ON CONFLICT DO NOTHING) and reversible (every
# row carries a legacy provenance), and it asserts its own outcome.
MIGRATION_0037=db/migrations/0037_atlas_backfill.sql

# 0038 is the publish credential. The `verified` and `published`
# transitions used to be guarded by a NAME check — an actor matching
# `%agent%` or `%hermes%` was refused — which passes every other name.
# The rule is now positive: the actor must HOLD a verified
# `publish_credential` row, and the default is deny.
#
# It is additive and idempotent: it creates one table and replaces one
# function.
MIGRATION_0038=db/migrations/0038_publish_credential.sql

# 0039 queues the journey places that produced NO association.
#
# The P2 backfill read the legacy origin, cuisine and tradition fields.
# It did not read `dish_journey_beats` — so a place named only in a
# dish's journey produced no association and was silently dropped. On
# live that is 30 of 35 journey beats across all 12 dishes that have
# them. 0039 puts every one of them in the editorial queue, where a
# reviewer decides. It creates no association and decides nothing.
MIGRATION_0039=db/migrations/0039_journey_place_queue.sql

# The per-dish backfill assertions.
#
# 0037 asserts its outcome in AGGREGATE. Both sides of that comparison
# are computed from the same legacy tables, so a mapping that is wrong
# in the same way on both sides passes. This asserts the EXACT
# association rows the four reference dishes must have, and the
# count-snapshot guard with NON-ZERO baselines — so a backfill that
# produced nothing fails.
ATLAS_BACKFILL_ASSERTIONS=scripts/test_atlas_backfill.sql

# 0040 is the PUBLICATION PREDICATE (ADR-004 D8.2).
#
# D8.2 says: "a single SQL function is the only thing that decides what
# the public may see", and it names
# published_claims_for_dish(p_dish_id uuid). That function DID NOT
# EXIST — the route wrote the filter out by hand, three times. This
# migration creates the three predicates and the route uses them, so a
# claim cannot be public on one surface and draft on another.
#
# It WRITES NO ROWS. The FIXTURES are a separate SEED (below), because
# the brief's §13 says fixtures never enter the live database, and a
# migration IS what the live chain runs.
MIGRATION_0040=db/migrations/0040_atlas_publication_predicate.sql

# 238b REPLACES the publication predicate from 0040, so it must run
# after it — the GUS section runs BEFORE the base section and the
# atlas schema does not exist yet at that point.
#
# It narrows what is public: an association is hidden until it is
# EVIDENCED and REVIEWED (the owner's rule, 2026-11-13). Nothing is
# deleted.
MIGRATION_238B=db/migrations/gus-238b-association-review-visibility.sql

# The FIXTURES — a SEED, not a migration.
#
# The brief's §12: the model is "demonstrated with isolated fixtures".
# The brief's §13: "Fixtures never enter the live database or the
# production content pipeline."
#
# So this is a SEED and it lives OUTSIDE db/migrations/, which is what
# keeps the live migration chain from ever running it. It is applied by
# CI, by the Nightly and by the local reproduction — the three places
# that need a populated atlas — and by nothing else.
#
# (Alejandro's decision, 2026-10-31.)
ATLAS_FIXTURE_SEED=packages/db/seed-atlas-fixtures.sql

# 0041 is the ROLE SEPARATION for the publish credential.
#
# 0038's guard checked that the credential's ACCOUNT is real. It did not
# check WHO wrote the row — and the bot's role (gustale) could insert a
# valid credential for a real account, which IS a publish credential.
#
# 0041 takes the WRITE privilege away from the bot's role and gives it
# to a NOLOGIN issuer role that is granted to no login role. It also
# strengthens the trigger, so the check is on the WRITER and not only
# on the privilege.
MIGRATION_0042=db/migrations/0042_credential_trigger_revocation.sql
MIGRATION_0043=db/migrations/0043_taxonomy_canonicalisation.sql
MIGRATION_0044=db/migrations/0044_not_a_dish_queue.sql
MIGRATION_0045=db/migrations/0045_credential_guard_comment.sql
MIGRATION_0046=db/migrations/0046_source_candidates.sql
MIGRATION_0047=db/migrations/0047_publish_credential_session_binding.sql
# 0048 refuses a publish credential for a BOT account. It is a
# function and a trigger; it writes NO content rows.
MIGRATION_0048=db/migrations/0048_bot_credential_guard.sql
# 0050 is the association review ledger (Option C): the ledger table,
# the association <-> source link table, the entity-integrity trigger
# and the 50-row pilot. It writes no published rows.
MIGRATION_0050=db/migrations/0050_association_review_ledger.sql
# 0051 is the family CLASSIFICATION: the class becomes a column on
# dish_families. It writes no content rows.
MIGRATION_0051=db/migrations/0051_family_classification.sql
# 0052 is the RECIPES schema (item 2 of the recipes task): the five
# recipes tables, the system actors, the kill switch, the confidence
# computation and the auto-publish function. It writes NO content rows.
MIGRATION_0052=db/migrations/0052_recipes_schema.sql
# 0053 is the recipes PUBLISHED view (item 4 of the recipes task): the
# API's read model. A recipe is live because its STATEMENTS are
# published, not because a column says so, so the published-ness is a
# DERIVED VIEW. It writes NO content rows.
MIGRATION_0053=db/migrations/0053_recipes_published_view.sql
# 0054 is the INGREDIENT CATEGORY vocabulary, enforced: the foreign key
# from `ingredients.category` to `ingredient_categories.slug`. The
# vocabulary itself is the 435-row table that the GUS-242 seed created
# long ago; this migration only makes the database refuse a category
# that is not in it. It writes NO content rows.
MIGRATION_0054=db/migrations/0054_ingredient_category_fk.sql
# 0055 is the SOURCING AVAILABILITY tables and columns (ADR-008,
# GUS-1102): ingredient_availability, ingredient_substitutes,
# recipe_ingredient_substitutes, plus recipe_ingredients.is_key /
# accepted_forms / cost_weight and ingredients.ubiquitous. It is
# strictly ADDITIVE -- every new column has a DEFAULT, every new table
# starts empty -- and it writes NO content rows. It comes after 0052
# (the recipes schema), because recipe_ingredient_substitutes
# references recipe_ingredients.
MIGRATION_0055=db/migrations/0055_sourcing_availability.sql

# 0061 is the INGREDIENT ALIASES table (migration 0061). It is the
# mechanism behind the béchamel merge: a retired slug that must keep
# resolving because it has a live public URL.
MIGRATION_0061=db/migrations/0061_ingredient_aliases.sql

# 0062 is the INGREDIENT SOURCING VOCABULARY (GUS-1108): the 21
# reviewed ingredient rows the sourcing research attaches to. It is
# additive -- it writes 21 rows into `ingredients` and touches
# nothing else -- and it comes after 0055, because the availability
# rows it exists for live in the tables 0055 creates.
MIGRATION_0062=db/migrations/0062_ingredients_sourcing_vocabulary.sql
MIGRATION_0041=db/migrations/0041_credential_role_separation.sql
# 0049 adds `dishes.content_type` -- an EXPLICIT EDITORIAL field, with
# no sync trigger (Alejandro's decision), and a verified backfill of the
# nine drinks. It writes CONTENT rows (it backfills a column), so it
# runs in the chain and not in the fixture seed.
MIGRATION_0049=db/migrations/0049_content_type.sql
# 0059 sets a ONE-LINE DESCRIPTION on the 56 FORM families that carry a
# published dish and have no description. It writes CONTENT rows (the
# descriptions), so it runs in the chain and not in the fixture seed.
#
# IT MUST RUN BEFORE 0058. 0058 sets `listed` from the description:
# a FORM family is listed only when it has one. So the descriptions have
# to be in place before the flag is computed, or 0058 would mark those
# 56 families unlisted and take the family off every dish that uses it.
#
# It is numbered 0059 because 0058 is taken by the `listed` migration.
# Two migrations must never share a number.
MIGRATION_0059=db/migrations/0059_dish_families_descriptions.sql
# 0058 adds `dish_families.listed` -- which families are part of the
# PUBLISHED family vocabulary -- and deletes the single Musakka
# `dish_variants` row whose slug collides with a published dish. It
# writes CONTENT rows (the backfill) and deletes one row, so it runs in
# the chain and not in the fixture seed.
#
# It is numbered 0058 rather than 0056 because PR #219 already claims
# 0056 and 0057 for the ingredient alias table and the sourcing
# vocabulary. Two migrations must never share a number.
MIGRATION_0058=db/migrations/0058_dish_families_listed.sql

# 0060 is WP-B2: it publishes the legacy associations as Unverified. It
# MUST run after 0037 (which creates the rows) and after 238b (which
# tightens the publication predicate it builds the union on).
MIGRATION_0060=db/migrations/0060_legacy_associations_published.sql

# 0063 RECORDS 0061 IN THE LEDGER. It writes exactly one row and
# nothing else.
#
# 0061 was applied to live on 2026-11-19 but omitted its own
# `INSERT INTO public.gus_migrations_applied`. An applied migration is
# frozen (Rule 11), so the gap is closed in a NEW number rather than by
# editing 0061.
#
# The number is 0063, not 0062: this migration was applied to live as
# `0062_record_0061_in_the_ledger.sql` and then RENUMBERED, because
# 0062 was already taken by `0062_ingredients_sourcing_vocabulary.sql`
# (applied to live on 2026-11-11). Two migrations must never share a
# number.
#
# It MUST run after 0060, because 0060 creates the ledger table in the
# chain (and 0063 creates it with IF NOT EXISTS so it is also
# self-contained).
MIGRATION_0063=db/migrations/0063_record_0061_in_the_ledger.sql

# 0064 RECONCILES THE LEDGER. It writes ONLY `public.gus_migrations_applied`
# -- it reads the domain tables to count rows, and writes no domain row.
#
# It was merged into main by PR #277 but was never added to the migration
# lists, so no CI database, no nightly database and no local database ran
# it. The lists' own comments said "0064 is on a branch that is not merged
# yet", which stopped being true when #277 merged.
#
# It runs here, right after 0063, which is the migration whose row it
# repairs. It is idempotent: every insert is guarded and the renames are
# conditional.
MIGRATION_0064=db/migrations/0064_reconcile_the_ledger.sql

# 0065 is D4 — the recipe content model. It widens the
# `recipe_sentences.field` CHECK with six more values (precondition,
# key_moment, failure, variation, keeping, evidence) and adds a nullable
# `recipes.recipe_layout jsonb` column.
#
# It is numbered 0065, not 0064: 0064 is the ledger reconciliation on
# the branch `db/0064-reconcile-the-ledger`, which is not merged yet.
# Two migrations must never share a number, and the unmerged one gets
# the lower number because it was written first.
MIGRATION_0065=db/migrations/0065_recipe_layout_and_sentence_fields.sql

# ── 0066: the C2 content batch ────────────────────────────────────────
#
# Six descriptions rewritten to their sources. It is a DATA migration:
# it rewrites `dishes.short_description` / `long_description` and the
# `description_sentences` rows behind them, and it asserts the result.
#
# It comes after 0065 (D4), because D4 widens the sentence vocabulary
# that this migration's sentence-managed dishes write into.
MIGRATION_0066=db/migrations/0066_c2_content_batch.sql

# 0067 is D21-7 — the relation slug normalisation. It renames the two
# hyphenated vocabulary slugs (`similar-serving`, `shared-ingredient`)
# to the underscore spelling, corrects the denormalised mirror on
# dish_relations, and adds the trigger that stops the second spelling
# coming back.
#
# It is numbered 0067, not 0065: 0065 belongs to D4, and 0066 to the
# C2 content batch. Two migrations must never share a number.
MIGRATION_0067=db/migrations/0067_relation_slug_normalisation.sql

# 0068 is the C3 content batch — the six descriptions rewritten in our
# own words. 0066 rewrote those six descriptions and, while doing it,
# put a source's wording on live: the knife-cut-noodles long description
# was the Wikipedia paragraph word for word, and the others carried
# eight-word runs of it. 0066 is frozen (Rule 11), so 0068 fixes the
# live data forward.
#
# It comes LAST in the chain because it is a content migration: it
# rewrites rows that 0066 created, and asserts on the result.
MIGRATION_0068=db/migrations/0068_original_wording_content_batch.sql

# 0069 renames the ledger row 0067 wrote FOR ITSELF.
#
# 0067 writes its own ledger row -- every migration in this chain does --
# but it writes it under the name the file had before it was renumbered
# from 0065_ to 0067_. The INSERT inside the file was never updated with
# the rename, so a database built from the chain ends up with a ledger
# row that no migration file matches, and the number 0065 names two
# different migrations.
#
# 0067 is applied to production and is therefore frozen (Rule 11), so
# its file cannot be edited. The data is repaired by this migration
# instead, exactly as 0064 did for 0054_ingredients_category_fk.
#
# It comes LAST because it repairs the ledger row that 0067 wrote: on
# any database where 0067 has already been applied, the row it wrote is
# still wrong.
MIGRATION_0069=db/migrations/0069_rename_the_0067_ledger_row.sql

# 0070 adds the archival-scan rights provenance to `media`.
#
# Four nullable columns: rights_statement (the licence URI), source_url
# (the item page), holding_institution and rights_credit. They exist because
# `media.license` is a free-text label rather than a URI, and `media.credit`
# is a sentence with the author, the work, the source and the institution
# mashed together -- and RESEARCH-SOURCES.md §7 needs those four as separate
# facts.
#
# It comes LAST because it is purely additive: the columns stay NULL for
# every existing row, so nothing that renders today changes. There is NO
# CHECK constraint on the rights URI on purpose: the allowlist (Public
# Domain Mark 1.0, CC0 1.0, CC BY) applies to archival SCANS, and the table
# also holds covers, so a CHECK would refuse the many covers licensed
# CC BY-SA. The allowlist is enforced by check_atlas.py, which can tell a
# scan from a cover.
MIGRATION_0070=db/migrations/0070_media_rights_fields.sql

# 0071 publishes the Atlas content batch: nasi-goreng's researched
# wording, its seven journey beats and their sources, the
# stuffed-leaves lineage threading, and the fried-rice family fix.
#
# It comes after 0070 because it is a CONTENT migration: it reads the
# schema the whole chain has built and writes rows into it. The three
# records publish ATOMICALLY -- one transaction, one rollback.
#
# It writes NO ledger row (docs/RULES.md Rule 1a). The apply procedure
# writes that row, with this file's SHA-256, and then runs
# scripts/check-live-ledger.py --live.
MIGRATION_0071=db/migrations/0071_atlas_publication_batch.sql

# The archival scan declarations. Two nullable columns on `media`: which
# allowed transformation was applied to a BY-SA scan, and the share-alike
# obligation that travels with it.
#
# It comes after 0071 because 0071 is already live and 0071's content
# rows are what the declarations are added on top of: this is the order
# the two reach production in.
#
# It writes NO ledger row (docs/RULES.md Rule 1a). The apply procedure
# writes that row, with this file's SHA-256, and then runs
# scripts/check-live-ledger.py --live.
MIGRATION_0072=db/migrations/0072_media_rights_declarations.sql

# gus-245 merges the three DUPLICATE dish slugs the identity audit
# found (docs/IDENTITY-AUDIT-2026-11-29.md): shakshouka into
# shakshuka, manti-food into manti, and menemen-food into menemen.
#
# It comes LAST, after 0072, because it is a DATA migration over rows
# that every earlier migration has already touched: the sentences
# (0025 and the population), the names (0023/0024), the dimensions
# (gus-241) and the claims model (0027) all have to be in place
# before it moves anything, and the merged result has to survive the
# whole chain.
#
# ON THE CI FIXTURE, IT DOES NOTHING, AND SAYS SO.
#
# The chain builds a FIXTURE database -- 25 dishes -- and none of the
# six slugs this migration merges is in it. The chain exists to prove
# the migrations APPLY in order against a schema; it is not a copy of
# live and it is not supposed to be. So the migration recognises three
# states: the six dishes are present (merge, and assert the result);
# none of them are present (say so and exit cleanly, WITHOUT
# asserting, because asserting a merge on a database that has never
# heard of these dishes asserts a falsehood); or SOME of them are
# present (refuse -- a half-applied merge is a state to stop on, not
# to continue from).
#
# It writes NO ledger row (docs/RULES.md Rule 1a). The apply procedure
# writes that row, with this file's SHA-256, and then runs
# scripts/check-live-ledger.py --live.
MIGRATION_GUS245=db/migrations/gus-245-dish-duplicate-merges.sql

# gus-246 is the Chongqing full-depth pilot: the 21 canonical sources and
# the curated depth rows for one dish (8 culture items, 5 venues, 8 name
# forms, 6 stories).
#
# It comes LAST, after gus-245, because it is a DATA migration over rows
# that every earlier migration has already touched, and because it needs
# the depth tables that gus-243 creates.
#
# ON THE CI FIXTURE, IT DOES NOTHING, AND SAYS SO.
#
# The chain builds a FIXTURE database -- 25 dishes -- and
# 'chongqing-hot-pot' is not among them. The migration checks for the
# dish FIRST and, finding it absent, writes NOTHING -- not even the 21
# sources, which belong to this pilot -- and exits cleanly. It must not
# assert a depth row on a database that has never heard of this dish:
# that would assert a falsehood. It still REPORTS the skip, so the
# marker check can tell a step that did nothing from a step that did not
# run.
#
# The WRITE path is proven separately, on a database that DOES carry the
# dish: the migration writes 21 sources, 8 culture items, 8 culture
# translations, 5 venues, 5 venue translations, 8 name forms and 6
# stories, all 21 assertions pass, and a second apply is a no-op.
#
# It writes NO ledger row (docs/RULES.md Rule 1a). The apply procedure
# writes that row, with this file's SHA-256, and then runs
# scripts/check-live-ledger.py --live.
MIGRATION_GUS246=db/migrations/gus-246-chongqing-hot-pot-depth.sql

# gus-247 is the Chongqing pilot's ANATOMY: the media row for the drawing
# and the eight parts with their citations.
#
# It comes after gus-246 because it needs the depth tables gus-243 creates
# and it lands the same dish's rows in the same go-live.
#
# ON THE CI FIXTURE, IT DOES NOTHING, AND SAYS SO. The chain builds a
# FIXTURE database -- 25 dishes -- and 'chongqing-hot-pot' is not among
# them. The migration checks for the dish FIRST and, finding it absent,
# writes NOTHING and exits cleanly. It still REPORTS the skip, so the
# marker check can tell a step that did nothing from a step that did not
# run.
#
# It writes NO ledger row (docs/RULES.md Rule 1a). The apply procedure
# writes that row, with the file's SHA-256, and then runs
# scripts/check-live-ledger.py --live.
MIGRATION_GUS247=db/migrations/gus-247-chongqing-hot-pot-anatomy.sql

# gus-248 is the Chongqing pilot's RECORD: the title and the names, the
# intro and the About, the nine history chapters and the two movements
# between them, and the move into the 'chinese-hot-pot' family.
#
# It comes LAST, after gus-246 and gus-247, because it cites the 21
# sources gus-246 seeds and it lands the same dish's rows in the same
# go-live.
#
# ON THE CI FIXTURE, IT DOES NOTHING, AND SAYS SO, for the same reason:
# the dish is not there, so the migration writes NOTHING and exits
# cleanly, and still REPORTS the skip.
#
# It writes NO ledger row (docs/RULES.md Rule 1a). The apply procedure
# writes that row, with the file's SHA-256, and then runs
# scripts/check-live-ledger.py --live.
MIGRATION_GUS248=db/migrations/gus-248-chongqing-hot-pot-pilot-record.sql

# gus-249 is the Chongqing pilot's PLACES: the three the record researched
# and cited -- Chongqing, Sichuan and China -- written as reviewed place
# associations, with their citations, so the page stops saying 'Associated
# with: No evidence' and the 'Where it belongs' section has something to
# show.
#
# It comes AFTER gus-246, because it CITES the 21 sources gus-246 seeds,
# and after gus-248, because it lands the same dish's rows in the same
# go-live.
#
# The entities are resolved by their ISO CODE and never by uuid: the live
# CN row and the chain fixture's CN row are different rows with different
# ids and different names.
#
# ON THE CI FIXTURE, IT DOES NOTHING, AND SAYS SO, for the same reason:
# the dish is not there, so the migration writes NOTHING and exits
# cleanly, and still REPORTS the skip.
#
# It writes NO ledger row (docs/RULES.md Rule 1a). The apply procedure
# writes that row, with the file's SHA-256, and then runs
# scripts/check-live-ledger.py --live.
MIGRATION_GUS249=db/migrations/gus-249-chongqing-hot-pot-places.sql

# gus-250 clears the SEEDED journey beats on `pho-vietnamese`, so the
# researched bundle `docs/bundles/pho-vietnamese.depth.yaml` can carry
# the dish's real history.
#
# The seed gave the dish three unsourced Wikipedia summaries. The
# bundle carries six dated, sourced beats -- but the importer REFUSES a
# bundle that deletes a row, and it cannot match the seeded rows either,
# because a bundle beat's id is DERIVED (uuid5 over
# `journey-beat:<slug>:<key>`) while the seeded rows carry RANDOM ids
# the seeder let Postgres generate. So the migration clears them and the
# bundle writes the researched ones.
#
# The delete predicate is a PROPERTY, never an id: the beat belongs to
# the dish AND carries no locator AND carries no title. A bundle-written
# beat always carries a locator, so the predicate can never touch one,
# and the ids differ on every copy of live -- so the migration does the
# same work in CI as on live.
#
# It writes NO ledger row (docs/RULES.md Rule 1a). The apply procedure
# writes that row, with the file's SHA-256.
MIGRATION_GUS250=db/migrations/gus-250-pho-vietnamese-seeded-journey-beats.sql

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
# It comes AFTER gus-248, because it UPDATES a row gus-248 wrote.
#
# It writes NO ledger row (docs/RULES.md Rule 1a). The apply procedure
# writes that row, with the file's SHA-256, and then runs
# scripts/check-live-ledger.py --live.
MIGRATION_GUS251=db/migrations/gus-251-chongqing-hot-pot-scope-note-reader-text.sql
MIGRATION_GUS252=db/migrations/gus-252-chongqing-locator-and-citation-text-reader-text.sql
MIGRATION_GUS253=db/migrations/gus-253-chongqing-verbatim-source-locators.sql
MIGRATION_GUS254=db/migrations/gus-254-clean-media-credit-emails.sql
MIGRATION_GUS255=db/migrations/gus-255-ai-illustration-flag-backfill.sql
MIGRATION_GUS256=db/migrations/gus-256-dish-duplicate-merges-phase2.sql
MIGRATION_GUS257=db/migrations/gus-257-vanguard-100-catalogue.sql
MIGRATION_GUS258=db/migrations/gus-258-fish-sauce-category.sql
MIGRATION_GUS259=db/migrations/gus-259-vanguard-metadata-cleanup.sql

# 0073 CREATES THE BUNDLE LEDGER: `public.gus_bundles_applied`, the
# audit trail of the DISH DEPTH BUNDLES that scripts/gustale-import
# applies as one transaction.
#
# It is its OWN table and NOT a row in public.gus_migrations_applied:
# that ledger is one row per SQL FILE, and a bundle is DATA -- it has
# no file in db/migrations/ and must not be counted among the
# migrations.
#
# It runs LAST, because the importer writes its first row and the table
# must exist before that can happen.
#
# It writes NO ledger row (docs/RULES.md Rule 1a). The apply procedure
# writes that row, with the file's SHA-256, and then runs
# scripts/check-live-ledger.py --live.
MIGRATION_0073=db/migrations/0073_bundles_applied_ledger.sql

# 0074 -- the ANATOMY ILLUSTRATION JOBS.
#
# It creates ONE table and adds four nullable columns to `media` and four
# to `dish_anatomy_parts`. It writes no rows and touches no existing row.
#
# It runs AFTER 0073, because 0073 is the bundle ledger and the importer
# writes its first row there; the illustration job table is independent of
# it, so the only ordering requirement is that both are in place before
# the application code that reads them.
#
# It writes NO ledger row (docs/RULES.md Rule 1a). The apply procedure
# writes that row, with the file's SHA-256.
MIGRATION_0074=db/migrations/0074_anatomy_illustration_jobs.sql
MIGRATION_0075=db/migrations/0075_dish_practice_notes.sql
MIGRATION_0076=db/migrations/0076_dish_spectrum.sql
MIGRATION_0077=db/migrations/0077_dish_divergence_taxonomy.sql
MIGRATION_0078=db/migrations/0078_dish_divergence_vanguard_rollout.sql
MIGRATION_0079=db/migrations/0079_vanguard_spectrum_backfill.sql
MIGRATION_GUS278=db/migrations/gus-278-bakso-notes-adopted.sql
MIGRATION_GUS270=db/migrations/gus-270-soto-family-draft.sql
MIGRATION_GUS271=db/migrations/gus-271-paella-family-draft.sql
MIGRATION_GUS260=db/migrations/gus-260-falafel-shakshuka-places.sql
MIGRATION_GUS269=db/migrations/gus-269-pizza-family-draft.sql
MIGRATION_0080=db/migrations/0080_editorial_scope_and_locale.sql
MIGRATION_GUS277=db/migrations/gus-277-families-for-dishes-without-one.sql
MIGRATION_GUS268=db/migrations/gus-268-turkish-musakka.sql
MIGRATION_0081=db/migrations/0081_ramen_ingredients.sql
MIGRATION_GUS267=db/migrations/gus-267-kurume-ramen-draft.sql
MIGRATION_0082=db/migrations/0082_ramen_page_fixes.sql
MIGRATION_GUS282=db/migrations/gus-282-places-with-a-source.sql
MIGRATION_GUS281=db/migrations/gus-281-places-with-a-source.sql
MIGRATION_GUS280=db/migrations/gus-280-regional-forms-with-a-source.sql
MIGRATION_GUS279=db/migrations/gus-279-places-with-a-source.sql
MIGRATION_GUS265=db/migrations/gus-265-greek-moussaka-list.sql
MIGRATION_GUS261=db/migrations/gus-261-unsourced-pilots-to-draft.sql
MIGRATION_GUS276=db/migrations/gus-276-places-with-a-source.sql
MIGRATION_GUS266=db/migrations/gus-266-arroz-places-ramen-note.sql
MIGRATION_GUS262=db/migrations/gus-262-wrong-dish-names.sql
MIGRATION_GUS283=db/migrations/gus-283-places-with-a-source.sql
MIGRATION_GUS264=db/migrations/gus-264-wrong-live-texts.sql
MIGRATION_GUS291=db/migrations/gus-291-four-dishes-from-israel-drafts.sql
MIGRATION_GUS290=db/migrations/gus-290-about-texts-from-old-print.sql
MIGRATION_GUS289=db/migrations/gus-289-eight-more-about-texts.sql
MIGRATION_GUS288=db/migrations/gus-288-about-texts-with-a-source.sql
MIGRATION_GUS287=db/migrations/gus-287-pages-with-more-to-say.sql
MIGRATION_GUS286=db/migrations/gus-286-texts-about-the-source.sql
MIGRATION_GUS285=db/migrations/gus-285-history-with-a-source.sql
MIGRATION_GUS284=db/migrations/gus-284-texts-without-wikipedia.sql
MIGRATION_GUS263=db/migrations/gus-263-wrong-first-lines.sql
MIGRATION_GUS273=db/migrations/gus-273-names-from-page-titles.sql
MIGRATION_0083=db/migrations/0083_search_demand.sql
MIGRATION_0085=db/migrations/0085_ingredient_pages.sql
MIGRATION_0086=db/migrations/0086_recipe_owner_publish.sql
MIGRATION_GUS292=db/migrations/gus-292-paella-valenciana-recipe-draft.sql
MIGRATION_GUS293=db/migrations/gus-293-ingredient-pages.sql
MIGRATION_GUS294=db/migrations/gus-294-ingredient-pages.sql
MIGRATION_GUS295=db/migrations/gus-295-four-spanish-dishes-with-recipes-drafts.sql
MIGRATION_GUS275=db/migrations/gus-275-families-from-own-text.sql
MIGRATION_GUS274=db/migrations/gus-274-techniques-from-own-text.sql
MIGRATION_GUS272=db/migrations/gus-272-table-and-taste-sources.sql

# In CI mode the Postgres client must be FOUND, not assumed. On a
# Debian-family GitHub runner `psql` is /usr/bin/psql, but on some images
# the client lives under /usr/lib/postgresql/<version>/bin — and a script
# that only tries PATH fails on the second one. The same fallback is used
# by scripts/populate_description_sentences.py.
PSQL_BIN=""
if [ "${CHAIN_MODE:-}" = "ci" ]; then
  if command -v psql >/dev/null 2>&1; then
    PSQL_BIN="$(command -v psql)"
  else
    PSQL_BIN="$(ls -1 /usr/lib/postgresql/*/bin/psql 2>/dev/null | sort | tail -1)"
  fi
  if [ -z "$PSQL_BIN" ]; then
    echo "FAILED: no psql client found (looked on PATH and under /usr/lib/postgresql/*/bin)" >&2
    exit 1
  fi
  # A GitHub runner reaches the Postgres SERVICE container on 127.0.0.1
  # (the service is published to the runner's host). The variable is here
  # so a containerised simulation can point somewhere else; the default is
  # the runner's own arrangement.
  PG_HOST="${PG_HOST:-127.0.0.1}"
  # The port is configurable for the same reason the host is: PostgreSQL
  # is not always on 5432. The default is unchanged, so the runner's
  # arrangement — the service published on 5432 — is what runs.
  PG_PORT="${PG_PORT:-5432}"
fi

run_pg() {
  if [ "${CHAIN_MODE:-}" = "ci" ]; then
    # AS `postgres` — THE ADMIN — EXACTLY AS LIVE DOES.
    #
    # On live the migrations run as `postgres`, which owns the tables.
    # The chain does the same here, so the CI's schema arrangement is
    # the one live has.
    #
    # The chain must NOT run as the bot. The bot's role is an ordinary
    # role now — on live and in CI — and it does not own the tables the
    # atlas migrations ALTER. A chain that ran as the bot would fail
    # with "must be owner of table", which is the correct behaviour: it
    # is the proof that the bot is not an admin.
    PGPASSWORD="${PGPASSWORD:-gustale}" "$PSQL_BIN" -h "$PG_HOST" -p "$PG_PORT" -U postgres -d "$DB" -v ON_ERROR_STOP=1 "$@"
  else
    # The DEDICATED TEST POSTGRES, never `shared-postgres`.
    # `DROP DATABASE` is cluster-scoped, and the production cluster
    # hosts the live database and five other projects' databases.
    test_pg_run "$DB" "$@"
  fi
}

# The chain runs in THREE environments, and the one difference that
# actually breaks is whether the `shared-postgres` container exists:
#
#   - the live host / a dev box: the container holds the database
#   - the CI runner (and the Nightly runner): Postgres is a SERVICE
#     container reachable at 127.0.0.1, with PGPASSWORD=gustale, and
#     there is NO `shared-postgres` container to `docker exec` into
#
# The first version of this script only knew the first case, which is
# exactly why the Nightly could not use it: the Nightly's runner has no
# `shared-postgres` container. `CHAIN_MODE=ci` selects the service path.
# It is a variable rather than a guess because "is the container there" is
# not the same question as "which host do I run on" — the Nightly and the
# CI both run on a GitHub runner, and the live host is the one with the
# container.
# The DEDICATED TEST POSTGRES. Sourced here so both modes can use it:
# the CI mode does NOT need it (it has a service container), but the
# container mode does, and the container mode's container is NEVER
# `shared-postgres`.
# shellcheck source=scripts/lib/test_pg.sh
source scripts/lib/test_pg.sh

if [ "${CHAIN_MODE:-}" = "ci" ]; then
  echo "=== creating $DB (CI mode: Postgres service on 127.0.0.1) ==="
  # AS `postgres`, THE SUPERUSER.
  #
  # The bot's role `gustale` is an ORDINARY role now, and it may not be
  # the owner of the database it is about to use. The service's
  # superuser is `postgres` — that is the arrangement live has.
  PGPASSWORD="${PGPASSWORD:-gustale}" "$PSQL_BIN" -h "$PG_HOST" -p "$PG_PORT" -U postgres -d postgres \
    -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $DB;" -c "CREATE DATABASE $DB;" >/dev/null

else
  # THE PRODUCTION CONTAINER IS NOT A TEST TARGET.
  #
  # `DROP DATABASE` and `CREATE DATABASE` are CLUSTER-SCOPED, and
  # `shared-postgres` hosts the LIVE database and five other projects'
  # databases. On 2026-11-06 a `DROP DATABASE` aimed at this cluster
  # destroyed the live database.
  #
  # So the chain's local mode uses the DEDICATED TEST POSTGRES
  # (scripts/lib/test_pg.sh) on its own port. Production is not an
  # option here, and there is no environment variable that can make it
  # one.
  echo "=== creating $DB (container mode: the dedicated test Postgres) ==="
  test_pg_up
  test_pg_create "$DB"
fi

# THE ROLE SETUP, IN THE CHAIN ITSELF — IN BOTH MODES.
#
# This step creates the cluster's roles: the migration role, the bot's
# ordinary role, and the issuer role. They are cluster-wide, so they
# persist across the chain's throwaway databases.
#
# It lives HERE, in the chain, rather than in a workflow, because the
# chain is what several different callers use — the CI workflow, the
# Nightly workflow, the devcontainer and the local reproduction — and
# only the CI workflow ran the role setup. The Nightly worked without it
# precisely because its bot was a superuser, and that is the
# arrangement being removed.
#
# It runs in BOTH modes, because the grants it sets are what give the
# bot its rights on the tables the chain is about to create. In CI mode
# the chain connects as the superuser `postgres`; in container mode it
# does the same, through `docker exec`.
#
# Doing it in the chain means every caller gets the same roles and the
# same grants by construction, and none of them can drift.
echo "--- the role setup"
if [ "${CHAIN_MODE:-}" = "ci" ]; then
  # STDIN, NOT -f <path>.
  #
  # `psql -f <path>` reads the file relative to psql's OWN working
  # directory, which is not necessarily the shell's. On the runner it
  # is the same, so it works there — but it is the only step in this
  # script that reads a file by path, and it is the one step that
  # breaks when psql's cwd is not the repo root (a containerised psql,
  # for instance, where the file is on the host and not in the
  # container).
  #
  # Every other step here pipes the file in with `-f -`. This one now
  # does the same, so the whole script behaves identically no matter
  # where psql runs.
  PGPASSWORD="${PGPASSWORD:-gustale}" "$PSQL_BIN" -h "$PG_HOST" -p "$PG_PORT" -U postgres -d "$DB" \
    -v ON_ERROR_STOP=1 -f - < "$CI_MIGRATION_ROLE" >/tmp/ci_role_setup.log 2>&1 \
    || { echo "FAILED: the role setup"; grep -E 'ERROR|NOTICE' /tmp/ci_role_setup.log | tail -12; exit 1; }
else
  # STDIN, NOT -f.
  #
  # `docker exec -f` reads the file from inside the container, and the
  # chain's migration files live on the HOST. Every other migration in
  # this script is piped in with `-f -` for exactly that reason.
  test_pg_run "$DB" -f - \
    -f - < "$CI_MIGRATION_ROLE" >/tmp/ci_role_setup.log 2>&1 \
    || { echo "FAILED: the role setup"; grep -E 'ERROR|NOTICE' /tmp/ci_role_setup.log | tail -12; exit 1; }
fi
grep -E 'CI_MIGRATION_ROLE_OK' /tmp/ci_role_setup.log | tail -1 || true

fail=0

# THE EXTENSIONS.
#
# The base schema needs `uuid-ossp` and `postgis`, and so does the GUS
# chain (the geo tables are PostGIS). The script creates the DATABASE
# above but never created the EXTENSIONS — in CI the workflow did it,
# and in container mode nothing did, so the first migration failed on a
# missing function.
#
# The script owns the database it creates, so it must own the
# extensions too. CREATE EXTENSION IF NOT EXISTS is idempotent, so this
# is safe whether or not they are already there.
echo "--- the extensions"
run_pg -c 'CREATE EXTENSION IF NOT EXISTS postgis;' >/dev/null 2>&1 \
  || { echo "FAILED: postgis extension"; fail=1; }
run_pg -c 'CREATE EXTENSION IF NOT EXISTS "uuid-ossp";' >/dev/null 2>&1 \
  || { echo "FAILED: uuid-ossp extension"; fail=1; }
[ $fail -eq 0 ] || exit 1

for f in "${DRIZZLE_FILES[@]}"; do
  echo "--- drizzle: $f"
  out=$(run_pg -f - < "$f" 2>&1) || { echo "FAILED: $f"; echo "$out" | grep -E 'ERROR' | tail -5; fail=1; break; }
done
[ $fail -eq 0 ] || exit 1

for f in "${GUS_FILES[@]}"; do
  echo "--- gus: $f"
  run_pg -f - < "$f" >/dev/null 2>&1 || { echo "FAILED: $f"; fail=1; break; }
done
[ $fail -eq 0 ] || exit 1

# The GUS-243 journeys proofs.
#
# These run HERE, right after the GUS chain, because they test the
# tables the chain just created. They are the only place the new
# invariants are asserted: a culture item with no source, a
# quotation over 25 words, a citation whose source has been deleted.
#
# ON_ERROR_STOP IS 0, deliberately. Most of these cases EXPECT the
# database to refuse the write, and with ON_ERROR_STOP=1 the first
# refusal would abort the run before the later cases were reached. The
# script reads the refusals out of the log and fails if a case that
# was supposed to be refused was NOT refused.
echo "--- the GUS-243 journeys proofs"
GUS243_JOURNEYS_TESTS=scripts/test_gus_243_journeys.sql
# stdout and stderr go to SEPARATE files, and the refusals are counted
# from stderr ALONE. In container mode psql runs through `docker exec`,
# which carries stdout and stderr as separate streams. psql writes an
# error's "psql:<stdin>:NN: " prefix and its "ERROR: ..." text in
# separate writes to unbuffered stderr, so with `>log 2>&1` a chunk of
# stdout can land between them. The anchored count below then misses
# that refusal, and the proof fails at random: it passed on the #355 PR
# and failed on the same tree on main (run 46255577532). One stream on
# its own keeps its order, so the count is exact.
run_pg -v ON_ERROR_STOP=0 -f - < "$GUS243_JOURNEYS_TESTS" \
  >/tmp/gus243_journeys.out 2>/tmp/gus243_journeys.err || true
cat /tmp/gus243_journeys.out /tmp/gus243_journeys.err >/tmp/gus243_journeys.log
grep -E 'ERROR' /tmp/gus243_journeys.log | wc -l | grep -qE '^[0-9]+$' || {
  echo "FAILED: the GUS-243 journeys proofs did not run"; fail=1; }
# Every "TEST n" block must have produced exactly the refusals it
# claims.
#
# The count reads the log for lines that BEGIN with an ERROR, because
# psql prefixes its own errors with "psql:<stdin>:NN: ". The test file
# also ECHOES the words "expect one ERROR" in its own prose, so the
# pattern is anchored to the psql prefix and cannot match the prose.
#
# 20 refusals are expected: four NOT NULL columns on the culture items
# and venues, the RESTRICT on deleting a cited source, five CHECK
# constraints (word count, year, change direction, change element,
# story status, gap status, continuation confidence), the one-quote
# unique index, and the NOT NULL source on a quotation. gus-244 adds 4:
# the NOT NULL source and locator on name forms and on stories, and 2
# more: deleting a name form's own source, and deleting a story's own
# source, must both be refused.
GUS243_EXPECTED_REFUSALS=20
GUS243_ACTUAL_REFUSALS=$(grep -cE '^psql:<stdin>:[0-9]+: ERROR:' /tmp/gus243_journeys.err || true)
if [ "$GUS243_ACTUAL_REFUSALS" -ne "$GUS243_EXPECTED_REFUSALS" ]; then
  echo "FAILED: the GUS-243 journeys proofs: expected $GUS243_EXPECTED_REFUSALS refusals, got $GUS243_ACTUAL_REFUSALS"
  echo "  the refusals psql reported (stderr):"
  grep -E 'ERROR:' /tmp/gus243_journeys.err | head -30
  fail=1
fi
[ $fail -eq 0 ] || exit 1
grep -E '=== culture_items' /tmp/gus243_journeys.log | tail -1 || true

echo "--- seed (moussaka + journey, one psql session)"
run_pg -f - < packages/db/seed-moussaka.sql >/dev/null 2>&1 || { echo "FAILED: seed-moussaka"; fail=1; }
[ $fail -eq 0 ] || exit 1
run_pg -f - < packages/db/seed-journey.sql >/dev/null 2>&1 || { echo "FAILED: seed-journey"; fail=1; }
[ $fail -eq 0 ] || exit 1

for f in "${DATA_MIGRATIONS[@]}"; do
  echo "--- data: $f"
  out=$(run_pg -f - < "$f" 2>&1) || { echo "FAILED: $f"; echo "$out" | tail -5; fail=1; break; }
  echo "$out" | grep -E '^GUS-242:' | head -1 || true
done
[ $fail -eq 0 ] || exit 1



# The database is a DISPOSABLE copy, and it says so.
#
# The atlas constraint tests refuse to run against a database that is
# not marked disposable (scripts/mark_disposable_db.sql). The default is
# deny: an unmarked database is refused, whatever its name.
#
# The mark is applied HERE, immediately after this script creates the
# database, and never to production.
echo "--- mark the database as disposable"
run_pg -f - < scripts/mark_disposable_db.sql >/dev/null 2>&1 \
  || { echo "FAILED: the disposable marker"; fail=1; }
[ $fail -eq 0 ] || exit 1

echo ""
echo "=== the resulting state ==="
run_pg -c "
  select 'tables' as what, count(*)::text as n from information_schema.tables
   where table_schema='public' and table_type='BASE TABLE'
  union all select 'dishes', count(*)::text from dishes
  union all select 'ingredient_categories', count(*)::text from ingredient_categories
  union all select 'dish_families', count(*)::text from dish_families
  union all select 'dish_techniques', count(*)::text from dish_techniques
  union all select 'dish_traditions', count(*)::text from dish_traditions
  union all select 'dish_cuisines', count(*)::text from dish_cuisines
  union all select 'countries', count(*)::text from geo_entities where entity_type='country'
  union all select 'geo_entities', count(*)::text from geo_entities;
"

# ── The sentence layer's own checks ─────────────────────────────────────
#
# ADR-002 Q9 requires TWO instruments: the boundary fixture set (the
# splitter puts boundaries in the right places) and the concat check
# (the sentence table and the live column agree byte-for-byte).
#
# The CI seed is smaller than live, so the population runs against
# whatever the seed produced. The fixture set is checked FIRST — it
# does not depend on the data at all.
echo ""
echo "--- the sentence boundary fixture set"
python3 scripts/split_sentences.py --check || { echo "FAILED: the boundary fixtures"; fail=1; }
[ $fail -eq 0 ] || exit 1

echo "--- the sentence population (against the CI seed)"
python3 scripts/populate_description_sentences.py --apply --db "$DB" >/tmp/sent_pop.log 2>&1 \
  || { echo "FAILED: the sentence population"; tail -12 /tmp/sent_pop.log; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'sentences' /tmp/sent_pop.log | head -2 || true

echo ""
echo "--- the GUS-239 archive (after the sentences exist)"
run_pg -f - < "$MIGRATION_0032" >/tmp/m0032.log 2>&1 || { echo "FAILED: 0032"; tail -12 /tmp/m0032.log; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'NOTICE' /tmp/m0032.log | head -2 || true

# 0033 adds the English name to dish_names for every dish that lacks
# one. It must run AFTER the archive, because the archive's assertion
# is about the coverage the API now depends on, and the English name
# is part of that coverage.
echo "--- the GUS-239 English names"
run_pg -f - < "$MIGRATION_0033" >/tmp/m0033.log 2>&1 || { echo "FAILED: 0033"; tail -12 /tmp/m0033.log; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'NOTICE' /tmp/m0033.log | head -2 || true

# The FOUR REFERENCE DISHES — rendang, chicken-tikka-masala,
# tacos-al-pastor and falafel — with the EXACT legacy shape they have
# on live. Without this seed the backfill has almost nothing to read,
# and `ATLAS_BACKFILL_OK=1` proves only that the migration EXECUTES.
#
# IT RUNS HERE, AFTER the GUS-242 data migrations, after the sentence
# population, and after 0032 and 0033:
#
#   1. `dish_dish_cuisines.provenance` is added by
#      db/migrations/gus-242-schema-prep.sql. Seeded before it, the seed
#      fails and — being one transaction — silently discards the dishes
#      it had already inserted.
#   2. 0032 asserts that every PUBLISHED dish has a `dish_names` row and
#      a 'short' description sentence. Seeded before 0032, the four new
#      published dishes break that assertion.
#
# The per-dish assertions caught both misorderings.
#
# IT USED TO SIT AT THE TOP OF THIS FILE — before `run_pg` was defined
# and before the database was created — where it could not run at all.
# Bash treats an undefined command as a failure, so every run printed
# "FAILED: seed-atlas-references" and then exited before creating the
# database or applying a single migration. The chain was broken, and
# the failure looked like a data problem rather than a misplaced block.
echo "--- seed: the atlas reference dishes"
run_pg -f - < packages/db/seed-atlas-references.sql >/tmp/atlas_refs.log 2>&1 \
  || { echo "FAILED: seed-atlas-references"; tail -12 /tmp/atlas_refs.log; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'NOTICE|INSERT' /tmp/atlas_refs.log | head -4 || true

# 0034 fixes the one corrupted row in the 1e traditions load — a row
# whose Wikidata Q-id is for Algerian cuisine but which carried
# Tunisian text. It is a rename, so it must run AFTER the traditions
# exist (0019), which they do by this point in the chain.
echo "--- the corrupted tradition row"
run_pg -f - < "$MIGRATION_0034" >/tmp/m0034.log 2>&1 || { echo "FAILED: 0034"; tail -12 /tmp/m0034.log; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'NOTICE|GUS-242' /tmp/m0034.log | head -2 || true

# 0035 restores `categories.kind`. Idempotent, so it is safe here and
# safe on live (where the column already exists and this is a no-op).
echo "--- the categories.kind column"
run_pg -f - < "$MIGRATION_0035" >/tmp/m0035.log 2>&1 || { echo "FAILED: 0035"; tail -12 /tmp/m0035.log; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'NOTICE' /tmp/m0035.log | head -2 || true


# 0036 — ADR-004's additive schema. Idempotent, so it is safe here and
# safe on live (where it creates only what does not exist).
echo "--- the ADR-004 atlas schema"
run_pg -f - < "$MIGRATION_0036" >/tmp/m0036.log 2>&1 || { echo "FAILED: 0036"; tail -12 /tmp/m0036.log; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'NOTICE' /tmp/m0036.log | head -3 || true

# The constraint tests: every case asserts that a bad write is REFUSED.
#
# They run HERE, before 0038 — the D9 publish-credential cases need the
# 0038 table, so the suite is run AGAIN after 0038 below. The first run
# covers D1-D8; the second covers everything including D9.
echo "--- the ADR-004 atlas constraints"
run_pg -v ON_ERROR_STOP=1 -f - < "$ATLAS_CONSTRAINT_TESTS" >/tmp/atlas_constraints.log 2>&1 \
  || { echo "FAILED: the atlas constraint tests"; grep -E 'FAIL|ERROR' /tmp/atlas_constraints.log | head -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'ATLAS_SCHEMA_TESTS' /tmp/atlas_constraints.log | tail -1 || true

# 0037 — the P2 backfill. It asserts its own outcome, so a failure here
# means the backfill did not do what it says it does.
echo "--- the ADR-004 atlas backfill"
run_pg -f - < "$MIGRATION_0037" >/tmp/m0037.log 2>&1 || { echo "FAILED: 0037"; grep -E 'ERROR|NOTICE' /tmp/m0037.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'ATLAS_BACKFILL_OK|reconciliation' /tmp/m0037.log | tail -2 || true

# 0038 — the publish credential. Additive and idempotent.
echo "--- the publish credential"
run_pg -f - < "$MIGRATION_0038" >/tmp/m0038.log 2>&1 || { echo "FAILED: 0038"; grep -E 'ERROR|NOTICE' /tmp/m0038.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'PUBLISH_CREDENTIAL_OK' /tmp/m0038.log | tail -1 || true

# The constraint tests AGAIN, now with the D9 publish-credential cases.
echo "--- the atlas constraints (with the publish credential)"
run_pg -v ON_ERROR_STOP=1 -f - < "$ATLAS_CONSTRAINT_TESTS" >/tmp/atlas_constraints2.log 2>&1 \
  || { echo "FAILED: the atlas constraint tests (with the publish credential)"; grep -E 'FAIL|ERROR' /tmp/atlas_constraints2.log | head -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'ATLAS_SCHEMA_TESTS' /tmp/atlas_constraints2.log | tail -1 || true

# 0039 — the journey places that produced no association, queued rather
# than dropped.
echo "--- the journey place queue"
run_pg -f - < "$MIGRATION_0039" >/tmp/m0039.log 2>&1 || { echo "FAILED: 0039"; grep -E 'ERROR|NOTICE' /tmp/m0039.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'ATLAS_JOURNEY_QUEUE_OK' /tmp/m0039.log | tail -1 || true

# 0040 — the publication predicate. It writes NO rows.
echo "--- the publication predicate"
run_pg -f - < "$MIGRATION_0040" >/tmp/m0040.log 2>&1 || { echo "FAILED: 0040"; grep -E 'ERROR|NOTICE' /tmp/m0040.log | tail -12; fail=1; }

# 238b and 238c come AFTER 0040, and not in the GUS_FILES list above.
#
# 238b replaces the function 0040 creates
# (`published_associations_for_dish`), and it references the table 0036
# creates (`dish_place_associations`). In the GUS_FILES list -- which
# runs BEFORE 0036 and 0040 -- it failed with:
#
#     ERROR:  type "dish_place_associations" does not exist
#
# So it belongs here, where its dependencies exist.
echo "--- the association review visibility"
run_pg -f - < "db/migrations/gus-238b-association-review-visibility.sql" >/tmp/m238b.log 2>&1 || { echo "FAILED: 238b"; grep -E 'ERROR|NOTICE' /tmp/m238b.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'NOTICE' /tmp/m238b.log | head -2 || true

echo "--- the GUS-238 constraint idempotence and ledger"
run_pg -f - < "db/migrations/gus-238c-constraint-idempotence-and-ledger.sql" >/tmp/m238c.log 2>&1 || { echo "FAILED: 238c"; grep -E 'ERROR|NOTICE|GUS_238C_OK' /tmp/m238c.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'GUS_238C_OK' /tmp/m238c.log | tail -1 || true
run_pg -f - < "$MIGRATION_238B" >/tmp/m238b.log 2>&1 || { echo "FAILED: 238b"; grep -E "ERROR|NOTICE" /tmp/m238b.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'ATLAS_PUBLICATION_PREDICATE_OK' /tmp/m0040.log | tail -1 || true

# 0041 — the role separation for the publish credential.
#
# It comes FIRST, because it creates the roles the later ones need:
# 0042 revokes privileges from the bot's role on a table 0041 hands to
# the issuer role, and 0045 rewrites the guard function 0041 installs.
echo "--- the credential role separation"
run_pg -f - < "$MIGRATION_0041" >/tmp/m0041.log 2>&1 || { echo "FAILED: 0041"; grep -E 'ERROR|NOTICE' /tmp/m0041.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'ATLAS_CREDENTIAL_SEPARATION_OK' /tmp/m0041.log | tail -1 || true

# 0042 — revokes the TRIGGER escalation on publish_credential.
echo "--- the credential trigger revocation"
run_pg -f - < "$MIGRATION_0042" >/tmp/m0042.log 2>&1 || { echo "FAILED: 0042"; grep -E 'ERROR|NOTICE' /tmp/m0042.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'NOTICE' /tmp/m0042.log | head -4 || true

# The D10 ESCALATION CHECK — a separate step, run after 0042.
#
# It cannot live in the main constraint suite, because it asserts a
# GRANT state that only 0041 and 0042 establish: the bot holds SELECT on
# publish_credential (0041 grants it) and holds neither TRIGGER nor
# REFERENCES (0042 revokes them). The main suite runs before and after
# 0038 — before either of those.
#
# So the escalation check is its own file, its own step, and its own
# report line. It is the step that proves the bot cannot plant a trigger
# on the credential table.
echo "--- the credential escalation check"
# The disposable marker, first. The escalation test refuses to run
# against a database nobody marked for it — and the chain's database is
# created by the chain itself, so the chain marks it.
run_pg -f - < "$MARK_DISPOSABLE" >/tmp/mark_disposable.log 2>&1 \
  || { echo "FAILED: the disposable marker"; grep -E 'ERROR' /tmp/mark_disposable.log | head -6; fail=1; }
run_pg -v ON_ERROR_STOP=1 -f - < "$ATLAS_TRIGGER_ESCALATION_TEST" >/tmp/atlas_escalation.log 2>&1 \
  || { echo "FAILED: the credential escalation check"; grep -E 'FAIL|ERROR' /tmp/atlas_escalation.log | head -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'ATLAS_TRIGGER_ESCALATION' /tmp/atlas_escalation.log | tail -1 || true

# 0043 — the taxonomy canonicalisation.
echo "--- the taxonomy canonicalisation"
run_pg -f - < "$MIGRATION_0043" >/tmp/m0043.log 2>&1 || { echo "FAILED: 0043"; grep -E 'ERROR|NOTICE' /tmp/m0043.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'NOTICE' /tmp/m0043.log | head -8 || true

# 0044 — the not-a-dish queue item.
echo "--- the not-a-dish queue item"
run_pg -f - < "$MIGRATION_0044" >/tmp/m0044.log 2>&1 || { echo "FAILED: 0044"; grep -E 'ERROR|NOTICE' /tmp/m0044.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'NOTICE' /tmp/m0044.log | head -6 || true

# 0045 — corrects the guard function's comment.
echo "--- the credential guard comment"
run_pg -f - < "$MIGRATION_0045" >/tmp/m0045.log 2>&1 || { echo "FAILED: 0045"; grep -E 'ERROR|NOTICE' /tmp/m0045.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'NOTICE' /tmp/m0045.log | head -8 || true

# ── 0046: the candidate-source table (GUS-1010) ─────────────────────
#
# The table that holds CANDIDATE sources, awaiting review. It is NOT
# `sources` and NOT `claim_citations`, and nothing in it is ever
# verified.
run_pg -f - < "$MIGRATION_0046" >/tmp/m0046.log 2>&1 || { echo "FAILED: 0046"; grep -E 'ERROR|NOTICE' /tmp/m0046.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'NOTICE' /tmp/m0046.log | head -8 || true

# ── 0047: the publish credential is bound to the session ────────────
#
# The publisher is derived from the Better Auth session, never supplied
# by the caller. The migration carries its own behavioural proof and
# FAILS if the caller-supplied actor is still accepted.
run_pg -f - < "$MIGRATION_0047" >/tmp/m0047.log 2>&1 || { echo "FAILED: 0047"; grep -E 'ERROR|NOTICE' /tmp/m0047.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'NOTICE' /tmp/m0047.log | head -8 || true

# ── 0048: the bot credential guard ─────────────────────────────────
#
# It comes AFTER 0047, because 0047 REPLACES the guard function and
# 0048 amends the replacement. Run 0048 first and 0047 would undo it.
#
# It writes NO content rows -- only a function and a trigger.
echo "--- the bot credential guard"
run_pg -f - < "$MIGRATION_0048" >/tmp/m0048.log 2>&1 || { echo "FAILED: 0048"; grep -E 'ERROR|NOTICE' /tmp/m0048.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'BOT_CREDENTIAL_GUARD_OK' /tmp/m0048.log | tail -1 || true

# The bot guard's REGRESSION TEST. It proves the bot's credential is
# REFUSED and a human's is ALLOWED -- and it FAILS when the guard is
# absent.
echo "--- the bot credential guard's regression test"
run_pg -f - < "$(dirname "$0")/test_bot_credential_guard.sql" >/tmp/bot_guard_test.log 2>&1 || { echo "FAILED: the bot credential guard's test"; grep -E 'ERROR|NOTICE' /tmp/bot_guard_test.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'BOT_CREDENTIAL_GUARD_TEST_OK' /tmp/bot_guard_test.log | tail -1 || true
[ $fail -eq 0 ] || exit 1
grep -E 'NOTICE' /tmp/m0047.log | head -8 || true

# ── 0049: the content_type column and its verified backfill ───────────
#
# It comes LAST, because it reads `dish_dish_families` and
# `dish_families` -- the taxonomy the earlier migrations establish --
# and because it backfills a column on `dishes`, which the atlas
# fixtures seed also touches.
#
# It carries its own behavioural proof and FAILS if the backfill is not
# exactly the nine verified drinks.
echo "--- the content_type column and its verified drink backfill"
run_pg -f - < "$MIGRATION_0049" >/tmp/m0049.log 2>&1 || { echo "FAILED: 0049"; grep -E 'ERROR|NOTICE' /tmp/m0049.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'CONTENT_TYPE_BACKFILL_OK' /tmp/m0049.log | tail -1 || true

# The FIXTURES — a seed, and NOT part of the migration chain.
echo "--- the atlas fixtures (seed, never a migration)"
run_pg -f - < "$ATLAS_FIXTURE_SEED" >/tmp/atlas_fixtures.log 2>&1 || { echo "FAILED: the atlas fixtures"; grep -E 'ERROR|NOTICE' /tmp/atlas_fixtures.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'ATLAS_FIXTURES_OK' /tmp/atlas_fixtures.log | tail -1 || true

# ── 0050: the association review ledger (Option C) ─────────────────
#
# It comes AFTER the seed, because the pilot samples the association
# table and the seed is what creates the fixture associations. Run it
# before the seed and the pilot would have nothing to sample.
#
# It writes no published rows and re-points nothing.
echo "--- the association review ledger"
run_pg -f - < "$MIGRATION_0050" >/tmp/m0050.log 2>&1 || { echo "FAILED: 0050"; grep -E 'ERROR|NOTICE' /tmp/m0050.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E '0050: ok' /tmp/m0050.log | tail -1 || true

# ── 0051: the family classification ────────────────────────────────
#
# It comes AFTER the seed, because its assertions count the families
# that carry a published dish, and the seed is what creates the
# fixture dishes and their family links.
echo "--- the family classification"
run_pg -f - < "$MIGRATION_0051" >/tmp/m0051.log 2>&1 || { echo "FAILED: 0051"; grep -E 'ERROR|NOTICE' /tmp/m0051.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E '0051: ok' /tmp/m0051.log | tail -1 || true

# ── 0052: the recipes schema (item 2) ─────────────────────────────
#
# It comes AFTER 0051, because it amends the `statements` subject-type
# CHECK and the 0048 credential guard -- both of which must be in their
# FINAL shape before 0052 widens them. And it comes after the seed,
# because its proof asserts against a real statement and a real dish.
#
# It writes NO content rows: no recipe, no ingredient, no statement.
# The kill switch it creates ships `disabled`, so the auto-publish path
# is dormant on arrival.
echo "--- the recipes schema"
run_pg -f - < "$MIGRATION_0052" >/tmp/m0052.log 2>&1 || { echo "FAILED: 0052"; grep -E 'ERROR|NOTICE' /tmp/m0052.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'RECIPES_SCHEMA_OK' /tmp/m0052.log | tail -1 || true

# ── 0053: the recipes published view (item 4) ──────────────────────
#
# It comes AFTER 0052, because it reads the tables 0052 creates -- the
# recipes, their sentences, their claims, the statements and the
# confidence. It is a VIEW plus the indexes the API's three queries
# need; it writes NO content rows.
#
# Its proof runs inside its own transaction, so a failed proof rolls it
# back and leaves no trace.
echo "--- the recipes published view"
run_pg -f - < "$MIGRATION_0053" >/tmp/m0053.log 2>&1 || { echo "FAILED: 0053"; grep -E 'ERROR|NOTICE' /tmp/m0053.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'RECIPES_PUBLISHED_VIEW_OK' /tmp/m0053.log | tail -1 || true

# ── 0054: the ingredient category vocabulary, enforced ──────────────
#
# It comes AFTER 0020 (the GUS-242 vocabulary seed) and after
# gus-014-118-dimensions.sql (the 55 project rows), because the
# foreign key points at the table they create. Both are applied long
# before this point in the chain.
#
# It adds ONE foreign key -- `ingredients.category` ->
# `ingredient_categories.slug` -- so the database refuses a category
# that is not in the 435-row vocabulary. It writes NO content rows.
#
# Its proof runs inside its own transaction, so a failed proof rolls it
# back and leaves no trace.
echo "--- the ingredient category vocabulary"
run_pg -f - < "$MIGRATION_0054" >/tmp/m0054.log 2>&1 || { echo "FAILED: 0054"; grep -E 'ERROR|NOTICE' /tmp/m0054.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'INGREDIENT_CATEGORY_FK_OK' /tmp/m0054.log | tail -1 || true

# ── 0055: the sourcing availability tables and columns ──────────────
#
# ADR-008's data model. Three tables, four columns, all additive.
# The proof runs inside the migration's own transaction, so a failed
# proof rolls it back and leaves no trace.
echo "--- the sourcing availability tables"
run_pg -f - < "$MIGRATION_0055" >/tmp/m0055.log 2>&1 || { echo "FAILED: 0055"; grep -E 'ERROR|NOTICE' /tmp/m0055.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'INGREDIENT_SOURCING_AVAILABILITY_OK' /tmp/m0055.log | tail -1 || true

# The family descriptions.
#
# 0059 sets a one-line description on the 56 FORM families that carry a
# published dish and have none. It MUST run before 0058: 0058 computes
# `listed` from the description, so the descriptions have to be in place
# first, or those 56 families would be marked unlisted and every dish
# using them would lose its family.
echo "--- the family descriptions"
run_pg -f - < "$MIGRATION_0059" >/tmp/m0059.log 2>&1 || { echo "FAILED: 0059"; grep -E 'ERROR|NOTICE' /tmp/m0059.log | tail -14; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E '0059: ok' /tmp/m0059.log | tail -1 || true

# The listed families and the Musakka variant.
#
# 0058 adds `dish_families.listed` -- which families are part of the
# PUBLISHED vocabulary -- and deletes the one Musakka `dish_variants`
# row whose slug collides with a published dish. Its own assertions
# run inside its transaction, so a failed proof rolls it back.
echo "--- the listed families and the Musakka variant"
run_pg -f - < "$MIGRATION_0058" >/tmp/m0058.log 2>&1 || { echo "FAILED: 0058"; grep -E 'ERROR|NOTICE' /tmp/m0058.log | tail -14; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E '0058: ok' /tmp/m0058.log | tail -1 || true

# The legacy associations, published as Unverified.
#
# 0060 is WP-B2. It publishes the 2,713 rows ADR-004's backfill (0037)
# created out of the legacy places & traditions fields, types them all
# `legacy_unreviewed` (no source supports them, so calling them an
# established tradition would assert a fact nothing backs), and adds the
# ONE function the public reads through -- the union of the reviewed rule
# and the legacy rule.
#
# It MUST run after 0037 (which creates the rows) and after 238b (which
# tightens `published_associations_for_dish`), because it reads the
# function 238b replaces and re-creates it as part of the union.
echo "--- the legacy associations, published as Unverified"
run_pg -f - < "$MIGRATION_0060" >/tmp/m0060.log 2>&1 || { echo "FAILED: 0060"; grep -E 'ERROR|NOTICE' /tmp/m0060.log | tail -14; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E '0060: ok' /tmp/m0060.log | tail -1 || true

# ── 0061: the ingredient aliases table ──────────────────────────────
#
# The alias mechanism behind the béchamel merge: a retired slug keeps
# resolving, because it has a live public URL. Strictly additive -- one
# new table and at most one alias row.
#
# It is numbered 0061 so it sorts AFTER the migrations live has already
# applied (0058, 0059, 0060): an applied migration is frozen, so its
# number cannot be reused by a migration that has not run yet.
#
# It depends on nothing except `ingredients`, so it can run at the end
# of the chain.
echo "--- the ingredient aliases table"
run_pg -f - < "$MIGRATION_0061" >/tmp/m0061.log 2>&1 || { echo "FAILED: 0061"; grep -E 'ERROR|NOTICE' /tmp/m0061.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'INGREDIENT_ALIASES_OK' /tmp/m0061.log | tail -1 || true

# ── 0062: the ingredient sourcing vocabulary ─────────────────────────
#
# The 21 reviewed ingredient rows (GUS-1108), all `draft`. It is
# additive -- it writes 21 rows into `ingredients` and touches nothing
# else -- and it comes after 0055, because the availability rows it
# exists for live in the tables 0055 creates.
echo "--- the ingredient sourcing vocabulary"
run_pg -f - < "$MIGRATION_0062" >/tmp/m0062.log 2>&1 || { echo "FAILED: 0062"; grep -E 'ERROR|NOTICE' /tmp/m0062.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E '0062: all 6 proofs passed' /tmp/m0062.log | tail -1 || true
# ── 0063: record 0061 in the ledger ───────────────────────────────────
#
# 0061 was applied to live on 2026-11-19 without writing its own ledger
# row. An applied migration is frozen, so the gap is closed here rather
# than by editing 0061.
#
# It writes ONE row (the ledger entry for 0061) and nothing else, and
# its P4 proof checks that the alias table 0061 created still holds
# exactly its one row -- a ledger migration must not disturb the data.
#
# The number is 0063, not 0062: this migration was applied to live as
# `0062_record_0061_in_the_ledger.sql` and then RENUMBERED, because
# 0062 was already taken by `0062_ingredients_sourcing_vocabulary.sql`
# (applied to live on 2026-11-11). Two migrations must never share a
# number.
echo "--- record 0061 in the ledger"
run_pg -f - < "$MIGRATION_0063" >/tmp/m0063.log 2>&1 || { echo "FAILED: 0063"; grep -E 'ERROR|NOTICE' /tmp/m0063.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'GUS_LEDGER_0061_OK' /tmp/m0063.log | tail -1 || true

# 0064: reconcile the ledger.
#
# It repairs the ledger rows that 0061, 0062 and 0063 could not write
# themselves, renames the row whose name does not match its file, and
# removes the row for the migration number that no longer exists. It
# writes no domain row, so nothing else can move.
echo "--- reconcile the ledger"
run_pg -f - < "$MIGRATION_0064" >/tmp/m0064.log 2>&1 || { echo "FAILED: 0064"; grep -E 'ERROR|NOTICE' /tmp/m0064.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'GUS_LEDGER_0064_OK' /tmp/m0064.log | tail -1 || true

# ── 0065: D4, the recipe content model ─────────────────────────────────
#
# Widens the `recipe_sentences.field` CHECK with six more values and adds
# a nullable `recipes.recipe_layout jsonb` column. Additive: nothing is
# dropped, renamed or retyped, and the column stays NULL until the writer
# fills it -- so a recipe written before this migration keeps rendering
# from the scalar columns alone.
#
# It is numbered 0065, not 0064: 0064 is the ledger reconciliation, which
# runs just above it. Two migrations must never share a number.
echo "--- the recipe content model (D4)"
run_pg -f - < "$MIGRATION_0065" >/tmp/m0065.log 2>&1 || { echo "FAILED: 0065"; grep -E 'ERROR|NOTICE' /tmp/m0065.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'D4_MIGRATION_PROOFS' /tmp/m0065.log | tail -1 || true

# The D4 CONSTRAINT TESTS, against the schema the chain produces.
#
# They assert that all nine sentence fields are ACCEPTED, that a value
# outside the vocabulary is still REFUSED, that the layout column is
# jsonb and nullable, and that the fixtures were cleaned up. They refuse
# to run against a database that is not marked disposable.
echo "--- the D4 constraint tests"
run_pg -v ON_ERROR_STOP=1 -f - < scripts/test_recipe_d4_schema.sql >/tmp/d4_constraints.log 2>&1 \
  || { echo "FAILED: the D4 constraint tests"; grep -E 'FAIL|ERROR' /tmp/d4_constraints.log | head -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'D4_SCHEMA_TESTS' /tmp/d4_constraints.log | tail -1 || true

# The C2 content fixtures. CI/dev ONLY — never live.
#
# These carry the six dishes that migration 0066 rewrites, with the
# PRE-migration text, so 0066's assertions run for real instead of
# being skipped for want of the rows. They go HERE, after the sentence
# table exists and the sentences are populated, and immediately before
# the migration that consumes them.
echo "--- seed (the C2 content fixtures)"
run_pg -f - < packages/db/seed-c2-content-fixtures.sql >/dev/null 2>&1 || { echo "FAILED: seed-c2-content-fixtures"; fail=1; }
[ $fail -eq 0 ] || exit 1

# ── 0066: the C2 content batch ────────────────────────────────────────
#
# Six descriptions rewritten to their sources. It comes after 0065 (D4),
# because D4 widens the sentence vocabulary that this migration's
# sentence-managed dishes write into.
echo "--- the C2 content batch"
run_pg -f - < "$MIGRATION_0066" >/tmp/m0066.log 2>&1 || { echo "FAILED: 0066"; grep -E 'ERROR|NOTICE' /tmp/m0066.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'C2_CONTENT_BATCH_PROOFS' /tmp/m0066.log | tail -1 || true

# ── 0067: D21-7, the relation slug normalisation ───────────────────────
#
# Renames the two hyphenated vocabulary slugs to the underscore
# spelling, corrects the denormalised mirror on dish_relations, and
# adds the trigger that stops the second spelling coming back.
#
# It comes LAST in the chain because it is a rename of the RELATION
# vocabulary, and everything above it either reads those slugs or
# asserts against them.
echo "--- the relation slug normalisation (D21-7)"
run_pg -f - < "$MIGRATION_0067" >/tmp/m0067.log 2>&1 || { echo "FAILED: 0067"; grep -E 'ERROR|NOTICE' /tmp/m0067.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'D21-7_RELATION_SLUGS_OK' /tmp/m0067.log | tail -1 || true

# The C3 content batch — the six descriptions rewritten in our own words.
#
# It runs AFTER 0067 because it is a content migration over rows that
# 0066 wrote: it rewrites the descriptions and asserts on the result.
echo "--- the C3 content batch (original wording)"
run_pg -f - < "$MIGRATION_0068" >/tmp/m0068.log 2>&1 || { echo "FAILED: 0068"; grep -E 'ERROR|NOTICE' /tmp/m0068.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'C3_CONTENT_BATCH_PROOFS' /tmp/m0068.log | tail -1 || true

# The ledger row 0067 wrote for itself, under its pre-rename name.
#
# It runs AFTER 0067 because it repairs the row 0067 wrote. On a fresh
# chain the row is renamed; on a database where the correct row already
# exists the stale one is removed; where neither applies, nothing
# happens. All three branches are safe to run twice.
echo "--- the 0067 ledger row rename"
run_pg -f - < "$MIGRATION_0069" >/tmp/m0069.log 2>&1 || { echo "FAILED: 0069"; grep -E 'ERROR|NOTICE' /tmp/m0069.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'CONFIRMED.*0067|CONFIRMED.*ledger row' /tmp/m0069.log | tail -1 || true

# The media rights fields.
#
# It runs AFTER everything else because it is purely additive: four nullable
# columns on `media` that stay NULL for every existing row. Nothing that
# renders before this migration renders differently after it.
echo "--- the media rights fields"
run_pg -f - < "$MIGRATION_0070" >/tmp/m0070.log 2>&1 || { echo "FAILED: 0070"; grep -E 'ERROR|NOTICE' /tmp/m0070.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'MEDIA_RIGHTS_PROOFS' /tmp/m0070.log | tail -1 || true

# The Atlas content batch.
#
# It runs after 0070 because it is a CONTENT migration: it reads the
# schema the whole chain has built and writes rows into it. The three
# records publish ATOMICALLY -- one transaction, one rollback, so the
# batch cannot half-publish.
echo "--- the atlas content batch"
run_pg -f - < "$MIGRATION_0071" >/tmp/m0071.log 2>&1 || { echo "FAILED: 0071"; grep -E 'ERROR|NOTICE' /tmp/m0071.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'ATLAS_0071_PROOFS' /tmp/m0071.log | tail -1 || true

# The archival scan declarations. Two nullable columns on `media`, so the
# API can record which transformation was applied to a BY-SA scan and the
# share-alike obligation that travels with it.
#
# It runs after 0071 because 0071 is already live and 0071's content
# rows are what the declarations are added on top of: this is the order
# the two reach production in.
echo "--- the archival scan declarations"
run_pg -f - < "$MIGRATION_0072" >/tmp/m0072.log 2>&1 || { echo "FAILED: 0072"; grep -E 'ERROR|NOTICE' /tmp/m0072.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'MEDIA_RIGHTS_DECLARATIONS_PROOFS' /tmp/m0072.log | tail -1 || true

# The three duplicate-slug merges. LAST, for the reasons in the
# MIGRATION_GUS245 comment above.
#
# The marker check is what makes this step mean something: a migration
# that skipped cleanly still has to REPORT that it skipped, or
# scripts/check-ci-markers.sh would treat a step that did nothing as a
# step that did not run.
echo "--- the duplicate-slug merges"
run_pg -f - < "$MIGRATION_GUS245" >/tmp/mgus245.log 2>&1 || { echo "FAILED: gus-245"; grep -E 'ERROR|NOTICE' /tmp/mgus245.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'GUS245_MERGE_PROOFS' /tmp/mgus245.log | tail -1 || true

# The Chongqing depth pilot. LAST, for the reasons in the
# MIGRATION_GUS246 comment above.
#
# The marker check is what makes this step mean something: a migration
# that skipped cleanly still has to REPORT that it skipped, or
# scripts/check-ci-markers.sh would treat a step that did nothing as a
# step that did not run.
echo "--- the Chongqing depth pilot"
run_pg -f - < "$MIGRATION_GUS246" >/tmp/mgus246.log 2>&1 || { echo "FAILED: gus-246"; grep -E 'ERROR|NOTICE' /tmp/mgus246.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
# The marker must be PRESENT and must not report a failure. A migration
# whose assertion bodies were removed still exits 0, and a gate that ran
# but did not report is a gate that did not run.
bash scripts/check-ci-markers.sh "the Chongqing depth pilot" "GUS246_DEPTH_PROOFS" /tmp/mgus246.log \
  || { echo "FAILED: the gus-246 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'GUS246_DEPTH_PROOFS' /tmp/mgus246.log | tail -1 || true

echo "--- the Chongqing pilot's anatomy"
run_pg -f - < "$MIGRATION_GUS247" >/tmp/mgus247.log 2>&1 || { echo "FAILED: gus-247"; grep -E 'ERROR|NOTICE' /tmp/mgus247.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the Chongqing pilot's anatomy" "GUS247_ANATOMY_PROOFS" /tmp/mgus247.log \
  || { echo "FAILED: the gus-247 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'GUS247_ANATOMY_PROOFS' /tmp/mgus247.log | tail -1 || true

echo "--- the Chongqing pilot's record"
run_pg -f - < "$MIGRATION_GUS248" >/tmp/mgus248.log 2>&1 || { echo "FAILED: gus-248"; grep -E 'ERROR|NOTICE' /tmp/mgus248.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the Chongqing pilot's record" "GUS248_PILOT_PROOFS" /tmp/mgus248.log \
  || { echo "FAILED: the gus-248 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'GUS248_PILOT_PROOFS' /tmp/mgus248.log | tail -1 || true

echo "--- the Chongqing pilot's places"
run_pg -f - < "$MIGRATION_GUS249" >/tmp/mgus249.log 2>&1 || { echo "FAILED: gus-249"; grep -E 'ERROR|NOTICE' /tmp/mgus249.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the Chongqing pilot's places" "GUS249_PLACE_PROOFS" /tmp/mgus249.log \
  || { echo "FAILED: the gus-249 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'GUS249_PLACE_PROOFS' /tmp/mgus249.log | tail -1 || true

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
echo "--- the pho journey fixture"
run_pg -f - < packages/db/seed-pho-journey.sql >/dev/null 2>&1 || { echo "FAILED: seed-pho-journey"; fail=1; }
[ $fail -eq 0 ] || exit 1

echo "--- the seeded pho journey beats"
run_pg -f - < "$MIGRATION_GUS250" >/tmp/mgus250.log 2>&1 || { echo "FAILED: gus-250"; grep -E 'ERROR|NOTICE' /tmp/mgus250.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the seeded pho journey beats" "GUS250_PROOFS" /tmp/mgus250.log \
  || { echo "FAILED: the gus-250 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1
LOG=/tmp/mgus250.log
# A "0 passed" marker means the migration did NOT exercise the
# delete -- the dish was not on this database. `check-ci-markers.sh`
# only rejects a NON-ZERO failed count, so on its own it would accept
# "0 passed, 0 failed" and the run would be GREEN while proving
# nothing about the delete. The pass count is checked here instead.
if ! grep -qE 'GUS250_PROOFS: [1-9][0-9]* passed' "$LOG"; then
  echo "FAILED: the gus-250 marker reports no passing proof; the delete was not exercised." >&2
  grep -E 'GUS250_PROOFS|GUS250_SKIPPED' "$LOG" >&2 || true
  exit 1
fi
grep -E 'GUS250_PROOFS' "$LOG" | tail -1 || true

# The Chongqing journey fixture -- the research-KEYED beat that gus-251
# rewrites. The CI database is a FIXTURE of 25 dishes and
# 'chongqing-hot-pot' is not among them, so without this the migration
# would find no dish, report "skipped cleanly", and
# `scripts/check-ci-markers.sh` would ACCEPT that line -- it only rejects
# a NON-ZERO failed count. The run would be GREEN while the rewrite
# went untested.
echo "--- the Chongqing journey fixture"
run_pg -f - < packages/db/seed-chongqing-journey.sql >/dev/null 2>&1 || { echo "FAILED: seed-chongqing-journey"; fail=1; }
[ $fail -eq 0 ] || exit 1

echo "--- the Chongqing pilot's scope note"
run_pg -f - < "$MIGRATION_GUS251" >/tmp/mgus251.log 2>&1 || { echo "FAILED: gus-251"; grep -E 'ERROR|NOTICE' /tmp/mgus251.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the Chongqing pilot's scope note" "GUS251_SCOPE_NOTE_PROOFS" /tmp/mgus251.log \
  || { echo "FAILED: the gus-251 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'GUS251_SCOPE_NOTE_PROOFS' /tmp/mgus251.log | tail -1 || true

# gus-252 removes the RESEARCH KEYS from the reader-facing LOCATOR of
# three Chongqing journey beats, and from the leading "[key] " of SIXTY
# source citation texts.
#
# It runs HERE, immediately after gus-251, because the two migrations
# rewrite the SAME beat -- and the fixture that gives them a keyed
# beat to rewrite is applied once, above, for both of them.
echo "--- the Chongqing locators and the citation texts"
run_pg -f - < "$MIGRATION_GUS252" >/tmp/mgus252.log 2>&1 || { echo "FAILED: gus-252"; grep -E 'ERROR|NOTICE' /tmp/mgus252.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the Chongqing locators and the citation texts" "GUS252_READER_TEXT_PROOFS" /tmp/mgus252.log \
  || { echo "FAILED: the gus-252 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1

# A "0 passed" marker means the migration did NOT exercise the rewrite
# -- the keyed beat was not on this database. `check-ci-markers.sh` only
# rejects a NON-ZERO failed count, so on its own it would accept "0
# passed, 0 failed" and the run would be GREEN while proving nothing
# about the rewrite. The pass count is checked here instead.
if ! grep -qE 'GUS252_READER_TEXT_PROOFS: [1-9][0-9]* passed' /tmp/mgus252.log; then
  echo "FAILED: the gus-252 marker reports no passing proof; the rewrite was not exercised." >&2
  grep -E 'GUS252_READER_TEXT_PROOFS|GUS252_SKIPPED' /tmp/mgus252.log >&2 || true
  exit 1
fi
grep -E 'GUS252_READER_TEXT_PROOFS' /tmp/mgus252.log | tail -1 || true

# gus-253 rewrites the `source_locator` of eleven Chongqing culture
# items and venues from a DESCRIPTION of a passage ("the passage
# beginning 抗战时期，国府西迁……") into the PASSAGE itself.
#
# It runs HERE, immediately after gus-252, because it is the same
# subject -- the Chongqing reader-facing columns -- and because the
# fixture that gives it something to rewrite is applied just above, for
# it.
#
# THE FIXTURE IS WHAT MAKES THIS STEP MEANINGFUL.
#
# The CI database is a FIXTURE of 25 dishes, and 'chongqing-hot-pot'
# is not among them. Without the fixture the migration would find no
# rows, report "rewrote 0 locator(s)", and pass -- while the rewrite,
# which is the entire point of the migration, went untested.
echo "--- the Chongqing verbatim source locators"
run_pg -f - < packages/db/seed-chongqing-locators.sql >/dev/null 2>&1 || { echo "FAILED: seed-chongqing-locators"; fail=1; }
[ $fail -eq 0 ] || exit 1
run_pg -f - < "$MIGRATION_GUS253" >/tmp/mgus253.log 2>&1 || { echo "FAILED: gus-253"; grep -E 'ERROR|NOTICE' /tmp/mgus253.log | tail -12; fail=1; }
run_pg -f - < "$MIGRATION_GUS254" >/tmp/mgus254.log 2>&1 || { echo "FAILED: gus-254"; grep -E 'ERROR|NOTICE' /tmp/mgus254.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1

# The rewrite is the entire point of the migration, so the count of
# rewritten rows is asserted to be EXACTLY eleven. A "0 row(s)" rewrite
# would mean the fixture did not land -- and the migration would have
# passed on an untouched database.
if ! grep -qE 'gus-253: rewrote 11 locator\(s\)' /tmp/mgus253.log; then
  echo "FAILED: the gus-253 rewrite did not touch the eleven keyed rows; the fixture did not land." >&2
  grep -E 'gus-253' /tmp/mgus253.log >&2 || true
  exit 1
fi
grep -E 'gus-253' /tmp/mgus253.log | tail -1 || true

echo "--- the reader-text leak gate"
# The reader-text guard (scripts/lib/bundle_reader_text.py) is wired
# into the DEPTH-BUNDLE path. The MIGRATION path had no guard, so a
# migration could write reader prose carrying a bare capture key and
# nothing would stop it. That is exactly what happened: gus-248 wrote
# the Chongqing pilot's beat 3 scope_note with "(s23)", "(s09)" and
# "s08" in it. gus-251 fixed that row; this gate stops the next one.
#
# It runs AFTER the migrations, because the migrations are what write
# the reader-facing rows.
# The password comes from PGPASSWORD, as every other connection in this
# repo does -- so it is not in the command line and not in this file.
if [ "${CHAIN_MODE:-}" = "ci" ]; then
  PGPASSWORD="${PGPASSWORD:-gustale}" python3 scripts/check-reader-text-leaks.py \
    --db-url "postgresql://postgres@$PG_HOST:$PG_PORT/$DB" \
    >/tmp/reader_text_leaks.log 2>&1 || { echo "FAILED: the reader-text leak gate"; tail -12 /tmp/reader_text_leaks.log; fail=1; }
else
  python3 scripts/check-reader-text-leaks.py --container "$TEST_PG_CONTAINER" --database "$DB" \
    >/tmp/reader_text_leaks.log 2>&1 || { echo "FAILED: the reader-text leak gate"; tail -12 /tmp/reader_text_leaks.log; fail=1; }
fi
[ $fail -eq 0 ] || exit 1
grep -E 'GUS_READER_TEXT_LEAK_PROOFS' /tmp/reader_text_leaks.log | tail -1 || true

echo "--- the bundle ledger"
run_pg -f - < "$MIGRATION_0073" >/tmp/m0073.log 2>&1 || { echo "FAILED: 0073"; grep -E 'ERROR|NOTICE' /tmp/m0073.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the bundle ledger" "BUNDLES_APPLIED_PROOFS" /tmp/m0073.log \
  || { echo "FAILED: the 0073 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'BUNDLES_APPLIED_PROOFS' /tmp/m0073.log | tail -1 || true

echo "--- the anatomy illustration jobs"
run_pg -f - < "$MIGRATION_0074" >/tmp/m0074.log 2>&1 || { echo "FAILED: 0074"; grep -E 'ERROR|NOTICE' /tmp/m0074.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the anatomy illustration jobs" "ANATOMY_ILLUSTRATION_JOBS_PROOFS" /tmp/m0074.log \
  || { echo "FAILED: the 0074 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'ANATOMY_ILLUSTRATION_JOBS_PROOFS' /tmp/m0074.log | tail -1 || true

# The marker check only rejects a NON-ZERO FAILED count. A migration whose
# proofs all SKIPPED would pass it -- "0 passed, 0 failed -- skipped
# cleanly" is a pass for the marker check. So the PASS count is asserted
# too: this migration always has proofs to run, because it creates the
# table it proves.
#
# The pattern is the one the repo already uses: grep for a line that says
# how many PASSED, and require it to be a non-zero number.
grep -E 'ANATOMY_ILLUSTRATION_JOBS_PROOFS: [1-9][0-9]* passed' /tmp/m0074.log >/dev/null \
  || { echo "FAILED: 0074 did not report a non-zero PASS count"; grep -E 'ANATOMY_ILLUSTRATION_JOBS_PROOFS' /tmp/m0074.log | tail -3; fail=1; }
[ $fail -eq 0 ] || exit 1

echo "--- the AI-illustration flag backfill"
# The proofs must RUN. A migration whose own proof did not execute would
# exit 0 and prove nothing -- so the marker is required, and so is a
# non-zero PASS count (the marker check alone only rejects a non-zero
# FAILED count).
#
# It runs HERE, after 0074, and not with the other GUS migrations,
# because 0074 is what CREATES `media.is_ai_illustration`. The column
# this migration writes does not exist before 0074 has run, so a
# migration placed earlier fails with "column is_ai_illustration does
# not exist" -- on the chain's own fixture as surely as on live.
run_pg -f - < "$MIGRATION_GUS255" >/tmp/mgus255.log 2>&1 || { echo "FAILED: gus-255"; grep -E 'ERROR|NOTICE' /tmp/mgus255.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the AI-illustration flag backfill" "GUS255_AI_ILLUSTRATION_FLAG_PROOFS" /tmp/mgus255.log \
  || { echo "FAILED: the gus-255 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'GUS255_AI_ILLUSTRATION_FLAG_PROOFS: [1-9][0-9]* passed' /tmp/mgus255.log >/dev/null \
  || { echo "FAILED: gus-255 did not report a non-zero PASS count"; grep -E 'GUS255_AI_ILLUSTRATION_FLAG_PROOFS' /tmp/mgus255.log | tail -3; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'GUS255_AI_ILLUSTRATION_FLAG_PROOFS' /tmp/mgus255.log | tail -1 || true

echo "--- the practice notes"
run_pg -f - < "$MIGRATION_0075" >/tmp/m0075.log 2>&1 || { echo "FAILED: 0075"; grep -E 'ERROR|NOTICE' /tmp/m0075.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the practice notes" "DISH_PRACTICE_NOTES_PROOFS" /tmp/m0075.log \
  || { echo "FAILED: the 0075 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'DISH_PRACTICE_NOTES_PROOFS' /tmp/m0075.log | tail -1 || true

# The marker check only rejects a NON-ZERO FAILED count, so the PASS
# count is asserted too: this migration always has proofs to run,
# because it creates the table it proves.
grep -E 'DISH_PRACTICE_NOTES_PROOFS: [1-9][0-9]* passed' /tmp/m0075.log >/dev/null \
  || { echo "FAILED: 0075 did not report a non-zero PASS count"; grep -E 'DISH_PRACTICE_NOTES_PROOFS' /tmp/m0075.log | tail -3; fail=1; }
[ $fail -eq 0 ] || exit 1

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
run_pg -t -A -c "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='dish_practice_notes';" >/tmp/m0075_cols.txt 2>&1
if [ "$(tr -d ' \n' </tmp/m0075_cols.txt)" != "28" ]; then
  echo "FAILED: 0075 left no practice-notes table behind ($(tr -d ' \n' </tmp/m0075_cols.txt) columns, expected 28)"
  fail=1
fi
[ $fail -eq 0 ] || exit 1

# ---------------------------------------------------------------------
# gus-256 -- THE PHASE 2 DUPLICATE MERGES.
#
# Eight more pairs of catalogue slugs that are the same dish under two
# names, each merged into the surviving record. The rules and the
# reasons are in the migration's own header.
#
# WHY IT IS HERE, AFTER 0075 AND NOT BEFORE: the merge ARCHIVES eight
# dishes and moves prose onto eight survivors. It reads the sentence
# rows and the dimension rows that 0075 does not touch, and it writes
# nothing 0075 depends on, so either order would work. It goes last
# because it is the newest migration and the chain applies them in
# order.
#
# The FIXTURE case is the one that matters here. The chain's fixture
# database carries ONE of the sixteen target dishes -- `moussaka-greek`,
# which packages/db/seed-moussaka.sql inserts as a published dish --
# and the migration's guard REFUSES on a partial set:
#
#   the merge is in a PARTIAL state: 1 of the 16 dishes are present
#   and 1 of the 8 survivors are.
#
# That refusal is the migration WORKING. It will not merge the pairs it
# can find and leave the rest alone, because a partial merge is worse
# than none, and it is the same refusal it makes on any database
# carrying only some of the pairs.
#
# So the chain asserts that the migration RAN and SAID SO -- one of its
# own three verdicts must appear: the proofs notice (it merged and all
# eleven passed), the skipped-cleanly notice (it found none of the
# sixteen), or the partial-state error (it found some and refused).
# A migration that produced none of those exited without saying
# anything, which proves nothing, so that is the failure.
#
# ON_ERROR_STOP stays ON, so the refusal ROLLS BACK -- nothing the
# migration half did is left behind -- and the exit code is ignored
# here because the verdict is read from the log, not from the exit.
# ---------------------------------------------------------------------
echo "--- the phase 2 duplicate merges"
run_pg -f - < "$MIGRATION_GUS256" >/tmp/mgus256.log 2>&1 || true
if grep -qE 'GUS256_DUPLICATE_MERGE_PROOFS: [0-9]+ passed, [0-9]+ failed' /tmp/mgus256.log; then
  echo "  the migration merged and reported its proofs"
elif grep -q 'the merge is in a PARTIAL state' /tmp/mgus256.log; then
  echo "  the migration refused a PARTIAL set -- the guard worked"
elif grep -q 'skipped cleanly' /tmp/mgus256.log; then
  echo "  the migration found none of the sixteen and skipped cleanly"
else
  echo "FAILED: the gus-256 migration reported nothing -- it did not run"
  grep -E 'ERROR|NOTICE' /tmp/mgus256.log | tail -12 || true
  fail=1
fi
[ $fail -eq 0 ] || exit 1
grep -E 'GUS256_DUPLICATE_MERGE_PROOFS|PARTIAL state|skipped cleanly' /tmp/mgus256.log | tail -2 || true

# gus-257 -- THE VANGUARD 100 CATALOGUE.
#
# Demotes every published row that is not one of the hundred flagship
# dishes. The rules and the reasons are in the migration's own header.
#
# WHAT THE FIXTURE DATABASE CAN PROVE
# ------------------------------------
# The fixture carries only a FRACTION of the hundred -- CI's own run
# measured nineteen of the hundred present -- and it carries PUBLISHED
# rows that are not among the hundred at all: `dolma` and `hummus`
# (created by migration 0071), `gazpacho` (seed-journey), and `kuksi`
# and `luwombo` (seed-c2-content).
#
# The migration's guard REFUSES to narrow a catalogue that is not the
# catalogue: it requires all hundred to be present, and on this fixture
# it skips cleanly, writing nothing.
#
# That skip is not a formality. A migration WITHOUT the guard demotes
# those published rows -- the write lands, the fixture's own published
# dishes become drafts, and the checks that read them see a different
# database. The guard is what keeps the fixture intact, and it is the
# same skip the migration makes on any database that does not carry the
# hundred.
#
# So the chain asserts that the migration RAN and SAID SO -- one of its
# own two verdicts must appear:
#
#   * the proofs notice         -- it narrowed the catalogue and all
#                                   four proofs passed;
#   * the skipped-cleanly notice -- it found fewer than the hundred
#                                   and wrote nothing.
#
# A migration that produced NONE of those exited without saying
# anything, which proves nothing, so that is the failure.
echo "--- the Vanguard 100 catalogue"
run_pg -f - < "$MIGRATION_GUS257" >/tmp/mgus257.log 2>&1 || true
if grep -qE 'GUS257_VANGUARD_100_PROOFS: [0-9]+ passed, [0-9]+ failed' /tmp/mgus257.log; then
  echo "  the migration narrowed the catalogue and reported its proofs"
elif grep -q 'skipped cleanly' /tmp/mgus257.log; then
  echo "  the migration does not carry all 100 Vanguard slugs and skipped cleanly"
else
  echo "FAILED: the gus-257 migration reported nothing -- it did not run"
  grep -E 'ERROR|NOTICE' /tmp/mgus257.log | tail -12 || true
  fail=1
fi
[ $fail -eq 0 ] || exit 1
grep -E 'GUS257_VANGUARD_100_PROOFS|skipped cleanly' /tmp/mgus257.log | tail -2 || true

# gus-258 -- reclassify `fish-sauce` from `fish` to `savoury-sauces`.
echo "--- reclassify fish-sauce category"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS258" >/tmp/mgus258.log 2>&1 \
  || { echo "FAILED: gus-258"; grep -E 'ERROR|NOTICE' /tmp/mgus258.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the gus-258 proofs" "GUS258_FISH_SAUCE_CATEGORY_PROOFS" /tmp/mgus258.log \
  || { echo "FAILED: the gus-258 marker check"; fail=1; }
grep -qE 'GUS258_FISH_SAUCE_CATEGORY_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus258.log \
  || { echo "FAILED: gus-258 did not report a non-zero PASS count"; grep -E 'GUS258_FISH_SAUCE_CATEGORY_PROOFS' /tmp/mgus258.log | tail -3; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'GUS258_FISH_SAUCE_CATEGORY_PROOFS' /tmp/mgus258.log | tail -1 || true

# gus-259 -- the Vanguard 100 metadata cleanup: three media alt texts
# that carried a private address or an unfilled placeholder, and five
# ingredient categories (one of them a published duplicate with no
# category and no dish).
echo "--- the Vanguard 100 metadata cleanup"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS259" >/tmp/mgus259.log 2>&1 \
  || { echo "FAILED: gus-259"; grep -E 'ERROR|NOTICE' /tmp/mgus259.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the gus-259 proofs" "GUS259_VANGUARD_METADATA_CLEANUP_PROOFS" /tmp/mgus259.log \
  || { echo "FAILED: the gus-259 marker check"; fail=1; }
grep -qE 'GUS259_VANGUARD_METADATA_CLEANUP_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus259.log \
  || { echo "FAILED: gus-259 did not report a non-zero PASS count"; grep -E 'GUS259_VANGUARD_METADATA_CLEANUP_PROOFS' /tmp/mgus259.log | tail -3; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'GUS259_VANGUARD_METADATA_CLEANUP_PROOFS' /tmp/mgus259.log | tail -1 || true

# 0076 -- the dish data spectrum: regional name scope, ingredient roles,
# compound ingredient components, sensory profiles, serving profiles, and
# dish accompaniments ("served with").
echo "--- 0076 dish data spectrum"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_0076" >/tmp/m0076.log 2>&1 \
  || { echo "FAILED: 0076_dish_spectrum"; grep -E 'ERROR|NOTICE' /tmp/m0076.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the dish data spectrum" "DISH_SPECTRUM_0076_PROOFS" /tmp/m0076.log \
  || { echo "FAILED: the 0076 marker check"; fail=1; }
grep -qE 'DISH_SPECTRUM_0076_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/m0076.log \
  || { echo "FAILED: 0076 did not report a non-zero PASS count"; grep -E 'DISH_SPECTRUM_0076_PROOFS' /tmp/m0076.log | tail -3; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'DISH_SPECTRUM_0076_PROOFS' /tmp/m0076.log | tail -1 || true

# 0077 -- culinary polysemy & geographic divergence (Tiers 1-4),
# DB-backed 1-hop slug redirects, and vertical-slice pilot entities.
echo "--- 0077 dish divergence taxonomy"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_0077" >/tmp/m0077.log 2>&1 \
  || { echo "FAILED: 0077_dish_divergence_taxonomy"; grep -E 'ERROR|NOTICE' /tmp/m0077.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the dish divergence taxonomy" "DISH_DIVERGENCE_0077_PROOFS" /tmp/m0077.log \
  || { echo "FAILED: the 0077 marker check"; fail=1; }
grep -qE 'DISH_DIVERGENCE_0077_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/m0077.log \
  || { echo "FAILED: 0077 did not report a non-zero PASS count"; grep -E 'DISH_DIVERGENCE_0077_PROOFS' /tmp/m0077.log | tail -3; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'DISH_DIVERGENCE_0077_PROOFS' /tmp/m0077.log | tail -1 || true

# 0078 -- culinary polysemy & geographic divergence (Phase 3 Vanguard rollout).
echo "--- 0078 dish divergence Vanguard rollout"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_0078" >/tmp/m0078.log 2>&1 \
  || { echo "FAILED: 0078_dish_divergence_vanguard_rollout"; grep -E 'ERROR|NOTICE' /tmp/m0078.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the dish divergence Vanguard rollout" "DISH_DIVERGENCE_0078_PROOFS" /tmp/m0078.log \
  || { echo "FAILED: the 0078 marker check"; fail=1; }
grep -qE 'DISH_DIVERGENCE_0078_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/m0078.log \
  || { echo "FAILED: 0078 did not report a non-zero PASS count"; grep -E 'DISH_DIVERGENCE_0078_PROOFS' /tmp/m0078.log | tail -3; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'DISH_DIVERGENCE_0078_PROOFS' /tmp/m0078.log | tail -1 || true

# 0079 -- Vanguard 100 Dish Data Spectrum backfill.
echo "--- 0079 Vanguard spectrum backfill"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_0079" >/tmp/m0079.log 2>&1 \
  || { echo "FAILED: 0079_vanguard_spectrum_backfill"; grep -E 'ERROR|NOTICE' /tmp/m0079.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the Vanguard 100 spectrum backfill" "DISH_SPECTRUM_0079_PROOFS" /tmp/m0079.log \
  || { echo "FAILED: the 0079 marker check"; fail=1; }
grep -qE 'DISH_SPECTRUM_0079_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/m0079.log \
  || { echo "FAILED: 0079 did not report a non-zero PASS count"; grep -E 'DISH_SPECTRUM_0079_PROOFS' /tmp/m0079.log | tail -3; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'DISH_SPECTRUM_0079_PROOFS' /tmp/m0079.log | tail -1 || true

# gus-278 -- the bakso notes. Guarded on two LIVE row ids, so on this
# database it must report that it skipped, or prove itself.
echo "--- gus-278 the bakso notes"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS278" >/tmp/mgus278.log 2>&1 \
  || { echo "FAILED: gus-278"; grep -E 'ERROR|NOTICE' /tmp/mgus278.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS278_BAKSO_NOTES_ADOPTED_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus278.log \
  || { echo "FAILED: gus-278 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-270 -- the soto family, a draft. Guarded on the LIVE row of soto-ayam, so on
# this database it must report that it skipped, or prove itself.
echo "--- gus-270 the soto family, a draft"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS270" >/tmp/mgus270.log 2>&1 \
  || { echo "FAILED: gus-270"; grep -E 'ERROR|NOTICE' /tmp/mgus270.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS270_SOTO_FAMILY_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus270.log \
  || { echo "FAILED: gus-270 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-271 -- the paella family, a draft. Guarded on the LIVE row of paella-valenciana, so on
# this database it must report that it skipped, or prove itself.
echo "--- gus-271 the paella family, a draft"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS271" >/tmp/mgus271.log 2>&1 \
  || { echo "FAILED: gus-271"; grep -E 'ERROR|NOTICE' /tmp/mgus271.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS271_PAELLA_FAMILY_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus271.log \
  || { echo "FAILED: gus-271 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-260 -- falafel and shakshuka places. Guarded on two live dish ids, so
# on this fixture database it must report that it skipped.
echo "--- gus-260 falafel and shakshuka places"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS260" >/tmp/mgus260.log 2>&1 \
  || { echo "FAILED: gus-260"; grep -E 'ERROR|NOTICE' /tmp/mgus260.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS260_FALAFEL_SHAKSHUKA_PLACES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus260.log \
  || { echo "FAILED: gus-260 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-269 -- the pizza family, a draft. Guarded on the LIVE row of pizza-margherita, so on
# this database it must report that it skipped, or prove itself.
echo "--- gus-269 the pizza family, a draft"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS269" >/tmp/mgus269.log 2>&1 \
  || { echo "FAILED: gus-269"; grep -E 'ERROR|NOTICE' /tmp/mgus269.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS269_PIZZA_FAMILY_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus269.log \
  || { echo "FAILED: gus-269 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# 0080 -- editorial scope and locale: translated places and dates, a source
# scoped to its form, parts not named after their dish, soups not braised.
echo "--- 0080 editorial scope and locale"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_0080" >/tmp/m0080.log 2>&1 \
  || { echo "FAILED: 0080_editorial_scope_and_locale"; grep -E 'ERROR|NOTICE' /tmp/m0080.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the editorial scope and locale fixes" "EDITORIAL_SCOPE_0080_PROOFS" /tmp/m0080.log \
  || { echo "FAILED: the 0080 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-277 -- the families for dishes without one. It looks for dishes that are recorded as
# having no evidence for a family; here it may find none, and must prove itself.
echo "--- gus-277 the families for dishes without one"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS277" >/tmp/mgus277.log 2>&1 \
  || { echo "FAILED: gus-277"; grep -E 'ERROR|NOTICE' /tmp/mgus277.log | tail -12; fail=1; }
grep -qE 'GUS277_FAMILIES_FOR_DISHES_WITHOUT_ONE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus277.log \
  || { echo "FAILED: gus-277 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-268 -- the Turkish musakka. Guarded on a LIVE association row, so on
# this fixture database it must report that it skipped, or prove itself.
echo "--- gus-268 the Turkish musakka"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS268" >/tmp/mgus268.log 2>&1 \
  || { echo "FAILED: gus-268"; grep -E 'ERROR|NOTICE' /tmp/mgus268.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS268_TURKISH_MUSAKKA_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus268.log \
  || { echo "FAILED: gus-268 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# 0081 -- the ramen's three ingredients: three catalogue rows and three
# dish rows. Kansui is core, not optional, and carries a note.
echo "--- 0081 the ramen ingredients"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_0081" >/tmp/m0081.log 2>&1 \
  || { echo "FAILED: 0081_ramen_ingredients"; grep -E 'ERROR|NOTICE' /tmp/m0081.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the ramen ingredients" "0081_RAMEN_INGREDIENTS_PROOFS" /tmp/m0081.log \
  || { echo "FAILED: the 0081 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-267 -- Kurume ramen as a draft. Guarded on the LIVE ramen row, so on
# this fixture database it must report that it skipped, or prove itself.
echo "--- gus-267 Kurume ramen, a draft"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS267" >/tmp/mgus267.log 2>&1 \
  || { echo "FAILED: gus-267"; grep -E 'ERROR|NOTICE' /tmp/mgus267.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS267_KURUME_RAMEN_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus267.log \
  || { echo "FAILED: gus-267 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# 0082 -- the live ramen page's five database fixes.
echo "--- 0082 the ramen page fixes"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_0082" >/tmp/m0082.log 2>&1 \
  || { echo "FAILED: 0082_ramen_page_fixes"; grep -E 'ERROR|NOTICE' /tmp/m0082.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the ramen page fixes" "0082_RAMEN_PAGE_FIXES_PROOFS" /tmp/m0082.log \
  || { echo "FAILED: the 0082 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-282 -- thirty-five more dishes with a sourced place. Guarded on thirty-five
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-282 thirty-five more dishes with a sourced place"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS282" >/tmp/mgus282.log 2>&1 \
  || { echo "FAILED: gus-282"; grep -E 'ERROR|NOTICE' /tmp/mgus282.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS282_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus282.log \
  || { echo "FAILED: gus-282 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-281 -- eighteen more dishes with a sourced place. Guarded on eighteen
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-281 eighteen more dishes with a sourced place"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS281" >/tmp/mgus281.log 2>&1 \
  || { echo "FAILED: gus-281"; grep -E 'ERROR|NOTICE' /tmp/mgus281.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS281_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus281.log \
  || { echo "FAILED: gus-281 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-280 -- the regional forms of empanada and soto ayam. Guarded on five
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-280 the regional forms of empanada and soto ayam"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS280" >/tmp/mgus280.log 2>&1 \
  || { echo "FAILED: gus-280"; grep -E 'ERROR|NOTICE' /tmp/mgus280.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS280_REGIONAL_FORMS_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus280.log \
  || { echo "FAILED: gus-280 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-279 -- eleven more places with a source. Guarded on eleven
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-279 eleven more places with a source"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS279" >/tmp/mgus279.log 2>&1 \
  || { echo "FAILED: gus-279"; grep -E 'ERROR|NOTICE' /tmp/mgus279.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS279_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus279.log \
  || { echo "FAILED: gus-279 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-265 -- the Greek moussaka list and texts. Guarded on a sentence row that
# only LIVE has, so on this fixture database it must report that it skipped.
echo "--- gus-265 the Greek moussaka list"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS265" >/tmp/mgus265.log 2>&1 \
  || { echo "FAILED: gus-265"; grep -E 'ERROR|NOTICE' /tmp/mgus265.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS265_GREEK_MOUSSAKA_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus265.log \
  || { echo "FAILED: gus-265 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-261 -- the five unsourced pilot dishes back to draft. Guarded on the
# five LIVE dish ids, so on this fixture database -- which carries its own
# copies under different ids, because 0077 generates them -- it must report
# that it skipped. The divergence test and the accessibility gate need those
# copies published.
echo "--- gus-261 the unsourced pilots to draft"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS261" >/tmp/mgus261.log 2>&1 \
  || { echo "FAILED: gus-261"; grep -E 'ERROR|NOTICE' /tmp/mgus261.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS261_UNSOURCED_PILOTS_TO_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus261.log \
  || { echo "FAILED: gus-261 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-276 -- the places with a source. Guarded on five
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-276 the places with a source"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS276" >/tmp/mgus276.log 2>&1 \
  || { echo "FAILED: gus-276"; grep -E 'ERROR|NOTICE' /tmp/mgus276.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS276_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus276.log \
  || { echo "FAILED: gus-276 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-266 -- the places of arroz con pollo and one ramen note. Guarded on two
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-266 the places of arroz con pollo"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS266" >/tmp/mgus266.log 2>&1 \
  || { echo "FAILED: gus-266"; grep -E 'ERROR|NOTICE' /tmp/mgus266.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS266_ARROZ_PLACES_RAMEN_NOTE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus266.log \
  || { echo "FAILED: gus-266 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-262 -- the wrong dish names. Guarded on the thirteen LIVE dish ids,
# so on this fixture database it must report that it skipped.
echo "--- gus-262 the wrong dish names"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS262" >/tmp/mgus262.log 2>&1 \
  || { echo "FAILED: gus-262"; grep -E 'ERROR|NOTICE' /tmp/mgus262.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS262_WRONG_DISH_NAMES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus262.log \
  || { echo "FAILED: gus-262 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-283 -- the last seventeen dishes with a sourced place. Guarded on seventeen
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-283 the last seventeen dishes with a sourced place"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS283" >/tmp/mgus283.log 2>&1 \
  || { echo "FAILED: gus-283"; grep -E 'ERROR|NOTICE' /tmp/mgus283.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS283_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus283.log \
  || { echo "FAILED: gus-283 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-264 -- the wrong live texts. Guarded on the seven LIVE dish ids,
# so on this fixture database it must report that it skipped. It touches no dish
# that gus-263 touches, so the two may run in either order.
echo "--- gus-264 the wrong live texts"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS264" >/tmp/mgus264.log 2>&1 \
  || { echo "FAILED: gus-264"; grep -E 'ERROR|NOTICE' /tmp/mgus264.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS264_WRONG_LIVE_TEXTS_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus264.log \
  || { echo "FAILED: gus-264 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-291 -- four dishes from Israel, drafts. Guarded on the
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-291 four dishes from Israel, drafts"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS291" >/tmp/mgus291.log 2>&1 \
  || { echo "FAILED: gus-291"; grep -E 'ERROR|NOTICE' /tmp/mgus291.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS291_FOUR_DISHES_FROM_ISRAEL_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus291.log \
  || { echo "FAILED: gus-291 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-290 -- eight texts from old print. Guarded on eight
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-290 eight texts from old print"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS290" >/tmp/mgus290.log 2>&1 \
  || { echo "FAILED: gus-290"; grep -E 'ERROR|NOTICE' /tmp/mgus290.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS290_ABOUT_TEXTS_FROM_OLD_PRINT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus290.log \
  || { echo "FAILED: gus-290 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-289 -- eight more texts with a source. Guarded on eight
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-289 eight more texts with a source"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS289" >/tmp/mgus289.log 2>&1 \
  || { echo "FAILED: gus-289"; grep -E 'ERROR|NOTICE' /tmp/mgus289.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS289_EIGHT_MORE_ABOUT_TEXTS_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus289.log \
  || { echo "FAILED: gus-289 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-288 -- eight texts with a source. Guarded on eight
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-288 eight texts with a source"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS288" >/tmp/mgus288.log 2>&1 \
  || { echo "FAILED: gus-288"; grep -E 'ERROR|NOTICE' /tmp/mgus288.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS288_ABOUT_TEXTS_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus288.log \
  || { echo "FAILED: gus-288 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-287 -- eight pages with more to say. Guarded on eight
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-287 eight pages with more to say"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS287" >/tmp/mgus287.log 2>&1 \
  || { echo "FAILED: gus-287"; grep -E 'ERROR|NOTICE' /tmp/mgus287.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS287_PAGES_WITH_MORE_TO_SAY_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus287.log \
  || { echo "FAILED: gus-287 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-286 -- four pages without the cited source. Guarded on four
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-286 four pages without the cited source"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS286" >/tmp/mgus286.log 2>&1 \
  || { echo "FAILED: gus-286"; grep -E 'ERROR|NOTICE' /tmp/mgus286.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS286_TEXTS_ABOUT_THE_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus286.log \
  || { echo "FAILED: gus-286 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-285 -- three pages, how sure their history is. Guarded on three
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-285 three pages, how sure their history is"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS285" >/tmp/mgus285.log 2>&1 \
  || { echo "FAILED: gus-285"; grep -E 'ERROR|NOTICE' /tmp/mgus285.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS285_HISTORY_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus285.log \
  || { echo "FAILED: gus-285 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-284 -- six pages with their own text. Guarded on six
# LIVE row ids, so on this fixture database it must report that it skipped.
echo "--- gus-284 six pages with their own text"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS284" >/tmp/mgus284.log 2>&1 \
  || { echo "FAILED: gus-284"; grep -E 'ERROR|NOTICE' /tmp/mgus284.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS284_TEXTS_WITHOUT_WIKIPEDIA_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus284.log \
  || { echo "FAILED: gus-284 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-263 -- the wrong first lines. Guarded on the seven LIVE dish ids,
# so on this fixture database it must report that it skipped.
echo "--- gus-263 the wrong first lines"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS263" >/tmp/mgus263.log 2>&1 \
  || { echo "FAILED: gus-263"; grep -E 'ERROR|NOTICE' /tmp/mgus263.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS263_WRONG_FIRST_LINES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus263.log \
  || { echo "FAILED: gus-263 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-273 -- the names from page titles. Every row is found by dish, language and name, so on
# this database it changes nothing or only the seed rows, and must prove itself.
echo "--- gus-273 the names from page titles"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS273" >/tmp/mgus273.log 2>&1 \
  || { echo "FAILED: gus-273"; grep -E 'ERROR|NOTICE' /tmp/mgus273.log | tail -12; fail=1; }
grep -qE 'GUS273_NAMES_FROM_PAGE_TITLES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus273.log \
  || { echo "FAILED: gus-273 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# 0083 -- the counted search words.
echo "--- 0083 the search demand table"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_0083" >/tmp/m0083.log 2>&1 \
  || { echo "FAILED: 0083_search_demand"; grep -E 'ERROR|NOTICE' /tmp/m0083.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the search demand table" "0083_SEARCH_DEMAND_PROOFS" /tmp/m0083.log \
  || { echo "FAILED: the 0083 marker check"; fail=1; }

# 0086 -- the owner's publish step for recipes, and its test.
echo "--- 0086 the owner's publish step for recipes"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_0086" >/tmp/m0086.log 2>&1 \
  || { echo "FAILED: 0086_recipe_owner_publish"; grep -E 'ERROR|NOTICE' /tmp/m0086.log | tail -12; fail=1; }
bash scripts/check-ci-markers.sh "the owner's publish step" "RECIPE_OWNER_PUBLISH_0086_PROOFS" /tmp/m0086.log \
  || { echo "FAILED: the 0086 marker check"; fail=1; }
run_pg -v ON_ERROR_STOP=1 -f - < scripts/test_recipe_owner_publish.sql >/tmp/owner_publish.log 2>&1 \
  || { echo "FAILED: test_recipe_owner_publish"; grep -E 'ERROR|NOTICE' /tmp/owner_publish.log | tail -12; fail=1; }
bash scripts/check-ci-markers.sh "the owner's publish tests" "RECIPE_OWNER_PUBLISH_TESTS" /tmp/owner_publish.log \
  || { echo "FAILED: the owner's publish tests"; fail=1; }

# gus-292 -- the recipe for paella valenciana, a draft. Guarded on the LIVE row.
echo "--- gus-292 the recipe for paella valenciana, a draft"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS292" >/tmp/mgus292.log 2>&1 \
  || { echo "FAILED: gus-292"; grep -E 'ERROR|NOTICE' /tmp/mgus292.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS292_PAELLA_RECIPE_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus292.log \
  || { echo "FAILED: gus-292 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# 0085 -- the researched ingredient pages.
echo "--- 0085 the ingredient pages table"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_0085" >/tmp/m0085.log 2>&1 \
  || { echo "FAILED: 0085_ingredient_pages"; grep -E 'ERROR|NOTICE' /tmp/m0085.log | tail -12; fail=1; }
[ $fail -eq 0 ] || exit 1
bash scripts/check-ci-markers.sh "the ingredient pages table" "0085_INGREDIENT_PAGES_PROOFS" /tmp/m0085.log \
  || { echo "FAILED: the 0085 marker check"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-293 the researched ingredient pages. Needs 0085.
echo "--- gus-293 the researched ingredient pages"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS293" >/tmp/mgus293.log 2>&1 \
  || { echo "FAILED: gus-293"; grep -E 'ERROR|NOTICE' /tmp/mgus293.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS293_INGREDIENT_PAGES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus293.log \
  || { echo "FAILED: the gus-293 migration reported nothing -- it did not run."; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-294 the researched ingredient pages. Needs 0085.
echo "--- gus-294 the researched ingredient pages"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS294" >/tmp/mgus294.log 2>&1 \
  || { echo "FAILED: gus-294"; grep -E 'ERROR|NOTICE' /tmp/mgus294.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS294_INGREDIENT_PAGES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus294.log \
  || { echo "FAILED: the gus-294 migration reported nothing -- it did not run."; fail=1; }
# gus-295 four Spanish dishes with their recipes, drafts. Needs 0086 and gus-292.
echo "--- gus-295 four Spanish dishes with their recipes, drafts"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS295" >/tmp/mgus295.log 2>&1 \
  || { echo "FAILED: gus-295"; grep -E 'ERROR|NOTICE' /tmp/mgus295.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS295_FOUR_SPANISH_DISHES_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus295.log \
  || { echo "FAILED: the gus-295 migration reported nothing -- it did not run."; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-275 -- the families from the own text. Every row is found by dish and by its present value, so on
# this database it changes nothing or only the seed rows, and must prove itself.
echo "--- gus-275 the families from the own text"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS275" >/tmp/mgus275.log 2>&1 \
  || { echo "FAILED: gus-275"; grep -E 'ERROR|NOTICE' /tmp/mgus275.log | tail -12; fail=1; }
grep -qE 'GUS275_FAMILIES_FROM_OWN_TEXT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus275.log \
  || { echo "FAILED: gus-275 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-274 -- the techniques from the own text. Every row is found by dish and by its present value, so on
# this database it changes nothing or only the seed rows, and must prove itself.
echo "--- gus-274 the techniques from the own text"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS274" >/tmp/mgus274.log 2>&1 \
  || { echo "FAILED: gus-274"; grep -E 'ERROR|NOTICE' /tmp/mgus274.log | tail -12; fail=1; }
grep -qE 'GUS274_TECHNIQUES_FROM_OWN_TEXT_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus274.log \
  || { echo "FAILED: gus-274 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# gus-272 -- the sources of side dishes and tastes. On this database it corrects the rows
# that 0079 wrote, and must prove itself, or report that it skipped.
echo "--- gus-272 the sources of side dishes and tastes"
run_pg -v ON_ERROR_STOP=1 -f - < "$MIGRATION_GUS272" >/tmp/mgus272.log 2>&1 \
  || { echo "FAILED: gus-272"; grep -E 'ERROR|NOTICE' /tmp/mgus272.log | tail -12; fail=1; }
grep -qE 'skipped cleanly|GUS272_TABLE_AND_TASTE_PROOFS: [1-9][0-9]* passed, 0 failed' /tmp/mgus272.log \
  || { echo "FAILED: gus-272 reported nothing -- it did not run"; fail=1; }
[ $fail -eq 0 ] || exit 1

# The constraint tests a THIRD time — against the FINAL schema.
#
# The first two runs (before 0038 and after 0038) test the schema at
# those two points. This one tests the schema a DEPLOYMENT ENDS UP WITH:
# every migration applied, including 0047 (the session binding) and 0048
# (the bot credential guard), plus the fixtures seed.
#
# WHY IT IS NEEDED — TWO REASONS, BOTH REAL
#
# 1. The D9 publish-credential cases are SESSION-BOUND. They present a
#    Better Auth session token, and only 0047's `statement_set_status`
#    accepts a session token — the pre-0047 function compares its third
#    argument against `publish_credential.actor` directly, so a session
#    token is compared as though it were an account id and the transition
#    is refused. The second suite run is BEFORE 0047, so on that database
#    the D9 credential cases CANNOT pass.
#
# 2. The fixtures seed creates statements with status 'published', and a
#    published statement makes the D8 case a NO-OP: the gate trigger
#    returns early when the status does not change, so "UPDATE status to
#    'published'" on an already-published statement is not a transition
#    and is (correctly) accepted. The suite's fixture selection now
#    avoids published statements, but the third run is what PROVES that
#    on the state a deployment really has.
#
# So the third run is the one that tests the final schema. Without it,
# the chain proves that the migrations APPLY and nothing more.
run_pg -v ON_ERROR_STOP=1 -f - < "$ATLAS_CONSTRAINT_TESTS" >/tmp/atlas_constraints3.log 2>&1 \
  || { echo "FAILED: the atlas constraint tests (against the final schema)"; grep -E 'FAIL|ERROR' /tmp/atlas_constraints3.log | head -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'ATLAS_SCHEMA_TESTS' /tmp/atlas_constraints3.log | tail -1 || true

# The PER-DISH backfill assertions. LAST, because they assert the state
# the whole chain produces: the reference dishes' association rows AND
# the journey places in the editorial queue.
#
# 0037's own assertion is an AGGREGATE one: the counts against the
# legacy tables. Both sides come from the same tables, so a mapping that
# is wrong in the same way on both sides passes. This asserts the EXACT
# association rows the four reference dishes must have, and the
# count-snapshot guard with NON-ZERO baselines — a backfill that produced
# nothing FAILS it.
echo "--- the atlas backfill assertions"
run_pg -v ON_ERROR_STOP=1 -f - < "$ATLAS_BACKFILL_ASSERTIONS" >/tmp/atlas_backfill_assertions.log 2>&1 \
  || { echo "FAILED: the atlas backfill assertions"; grep -E 'FAIL|ERROR' /tmp/atlas_backfill_assertions.log | head -12; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'ATLAS_BACKFILL_ASSERTIONS|ATLAS_COUNT_GUARD' /tmp/atlas_backfill_assertions.log | tail -2 || true

# The WP-C4 thread fixtures. CI/dev ONLY — never live.
#
# The thread-contract tests assert that a thread with no published dish
# is HIDDEN, that a thread's claims carry their own evidence, and that
# "Influenced" only appears where a source exists. They are written to
# FAIL on empty data rather than pass vacuously — which is right, but it
# means they need a database that HAS threads.
#
# The chain-built database has none: `lineages` and `dish_lineages` are
# seeded only by `packages/db/src/seed.ts`, the TypeScript seeder, which
# needs the FULL dish catalogue and refuses to run against the small CI
# fixture ("ERROR dish-lineages-orphans (8)"). So the test could not
# pass in CI as written.
#
# This fixture creates one thread WITH published dishes and one WITHOUT,
# which is exactly the pair the contracts are about. The claims and their
# sources are the dishes' journey beats, which `seed-journey.sql` has
# already created by this point.
#
# It runs here, at the very end of the chain: everything it writes to
# has to exist first.
echo "--- seed: the WP-C4 thread fixtures"
run_pg -f - < packages/db/seed-wp-c4-thread-fixtures.sql >/tmp/wp_c4_threads.log 2>&1 \
  || { echo "FAILED: seed-wp-c4-thread-fixtures"; tail -12 /tmp/wp_c4_threads.log; fail=1; }
[ $fail -eq 0 ] || exit 1
grep -E 'INSERT' /tmp/wp_c4_threads.log | head -4 || true

echo ""
if [ $fail -eq 0 ]; then
  echo "FULL_CI_CHAIN_OK=1"
else
  echo "FULL_CI_CHAIN_OK=0"
  exit 1
fi
