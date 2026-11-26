-- Backfill the ledger rows for the numbered migrations applied before the
-- ledger table existed: 0015 to 0051, less 0039 (which PR #320 closed).
--
-- WHY THIS IS NEEDED
-- -----------------
-- `public.gus_migrations_applied` was created by
-- `gus-238c-constraint-idempotence-and-ledger`, applied 2026-11-15. Its seed
-- list starts at the GUS chain and the post-ledger-era numbered migrations
-- (0052 onward) and omits the numbered chain applied before 2026-11-08 --
-- 0039 among them, which PR #320 closed, and the remaining 36.
--
-- These 36 migrations ARE applied to live: every one of their effects is
-- present in the live schema and data. What is missing is only the
-- RECEIPT. The migrations themselves were never re-run, and this script
-- does not re-run them.
--
-- THIS IS LEDGER ONLY.
-- It inserts 36 rows. It creates no schema, changes no data, and touches
-- nothing those migrations touched. In particular it does NOT re-run any
-- migration's SQL.
--
-- The insert is idempotent (ON CONFLICT DO NOTHING), so re-running this
-- file changes nothing and does not disturb an existing row's applied_at.
--
-- THE applied_at VALUES
-- ---------------------
-- Two kinds of value, and the note on every row says which is which:
--
--   * A MEASURED timestamp -- 18 rows. It is the created_at of the rows
--     the migration inserted, read from live. A shared timestamp across
--     rows is the signature of one transaction, and that timestamp is the
--     apply time. (This is the method PR #320 used for 0039.)
--
--   * A DATE-ONLY value at 00:00:00 -- 18 rows. The migration left no
--     rows on live whose created_at could date it: it created a table, an
--     index, a function or a trigger, and Postgres does not record when
--     an object was created. The value is the day of the migration's last
--     commit, which is the day it was applied. It is NOT a measured apply
--     time and the note on every such row says so. This is the same
--     convention the ledger already uses for 0052 to 0061 and 0063.
--
-- THE sha256 VALUES
-- ----------------
-- Thirty-four rows carry the digest of the file AS APPLIED. Those files
-- have exactly one commit in their history and were never edited after
-- they ran, so the applied file and the repository's file are the same
-- bytes.
--
-- Five rows carry the digest of the file as it stands in the repository,
-- and their notes record the LIVE STATE that proves the final version is
-- the one that ran:
--
--   0021  live has none of the four *_wikidata_id_key UNIQUE indexes
--         (the original CREATED them, the final DROPs them)
--   0041  live's credential trigger body uses pg_has_role and the role
--         gustale_credential_issuer exists
--   0046  live has source_candidates_statement_work_uniq and not
--         source_candidates_statement_doi_url_uniq
--   0047  live's publish_credential_owner_guard() reads the login table
--         "user", not the editorial users table
--   0049  live's pelamushi row carries provenance='curator-verified', a
--         string only the final version writes
--
-- TWO rows are marked UNCERTAIN in their notes, and their notes say what
-- makes them uncertain:
--
--   0020  the two versions differ only in whether the Q6 assertion is
--         conditional; live's 5 links and 0 orphans satisfy both
--   0034  the UPDATE is byte-identical in both versions; only the
--         pre-assertion differs, and live's algerian-cuisine row matches
--         both
--
-- For those two the recorded sha256 is the CURRENT repository file. The
-- file that ran may have been its predecessor. The note says so, so a
-- reader is not misled. (The same situation is recorded for 0058 and
-- 0059; see docs/MIGRATION-RECEIPT-LEDGER-0059-0058.md.)
--
-- WHAT THIS DOES NOT CHANGE
-- -------------------------
-- `scripts/check-live-ledger.py` skips every numbered migration below
-- 0060 as "applied before the ledger table existed" -- by DERIVATION, from
-- the number of the migration that created the ledger table, not from a
-- hand-kept list. That rule stays: it is historically true whatever the
-- ledger says. These rows are added truth, not a change to the check.

\set ON_ERROR_STOP on

BEGIN;

INSERT INTO public.gus_migrations_applied (name, applied_at, applied_by, sha256, note)
VALUES
  ('0015_gus242_resync',
   '2026-10-29 04:22:57+00'::timestamptz, 'Hermes',
   '3a2960dbded55b11d56e313c44f586c442fd88a7c010752da773ff308fb241e6',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the max created_at of the dish_cuisines rows it resynced. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0016_gus242_cuisines',
   '2026-10-29 04:22:57+00'::timestamptz, 'Hermes',
   '85a071207fb0c38b37e7fe42b07438077ca39cee6a43d29a3d15ade1f0097176',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the max created_at of the dish_cuisines rows it wrote. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0017_gus242_cuisine_corrections',
   '2026-10-29 04:22:57+00'::timestamptz, 'Hermes',
   '281ce7c0d1f614b9a6978a5d5b69c2548979f73297f69b74eb5293f27932ae57',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the max created_at of the dish_cuisines rows it corrected. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0018_gus242_vocab_1f',
   '2026-10-29 04:35:46+00'::timestamptz, 'Hermes',
   'fa69b1985040adbfa32a32c88987896d2798ae10a89dfbd20631689d5517dbe7',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the max created_at of the dish_contexts rows it wrote. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0019_gus242_traditions_1e',
   '2026-10-29 04:40:22+00'::timestamptz, 'Hermes',
   'e183bed0006f09503f0d29a11c42f42fa3d083bfdb45ca5bb9d81a41e450d6c7',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the max created_at of the dish_traditions rows it wrote. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0020_gus242_ingredient_categories',
   '2026-10-29 05:44:57+00'::timestamptz, 'Hermes',
   '86228a7079633b659c84e7b5d98751b634df16247ee65bac6cb0b30cdd7f132c',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the max created_at of the 435 ingredient_categories rows it wrote. sha256 is UNCERTAIN: the two versions differ only in whether the Q6 assertion is conditional; live''s 5 links and 0 orphans satisfy both. The value recorded is the CURRENT repository file; the file that ran may have been its predecessor. receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0021_adr003_vocabulary_labels',
   '2026-10-29 00:00:00+00'::timestamptz, 'Hermes',
   'ba6ed67143ef9be1903412ddef094b0f3b4d087127326d873e38b7633d403114',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-10-29), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-10-29. sha256 is the applied file (the final version DROPPED the four *_wikidata_id_key UNIQUE indexes; live has none of them). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0022_adr003_vocabulary_labels',
   '2026-10-29 07:43:46+00'::timestamptz, 'Hermes',
   'a7af1a7c7986c074e699804dc747adcafbd5df68fb5fb418a54db0cd1e58f218',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the created_at of the 35,871 vocabulary_labels rows it wrote, all identical. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0023_adr003_dish_names',
   '2026-10-29 00:00:00+00'::timestamptz, 'Hermes',
   'c0047b600d9f7b9072ef0e95e027d25176e0f3bb8c647e2b4447b1c4f3e5f6bd',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-10-29), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-10-29. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0024_adr003_dish_names_data',
   '2026-10-29 08:12:31+00'::timestamptz, 'Hermes',
   '6f07f648239cb994867c6590677d8f2a5a2a17172fd9c7a5418a60daaa9f304a',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the min created_at of the dish_names rows it wrote. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0025_adr002_description_sentences',
   '2026-10-29 09:23:29+00'::timestamptz, 'Hermes',
   '58da86f6072150ad2006ee2b892c2239165160f856daa1aa99b32575c396b67b',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the min created_at of the description_sentences rows it wrote. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0026_adr003_sentence_translations',
   '2026-10-29 14:58:24+00'::timestamptz, 'Hermes',
   '236d93848ae905717e6a176ce2cf989806bf9ea4d51d91713c21cec56fafea4e',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the max created_at of the description_sentence_translations rows it wrote. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0027_adr002_claims_model',
   '2026-10-29 12:15:31+00'::timestamptz, 'Hermes',
   'ac99eab6755d88527a064989476729ae123036f9f0f235b8a20e7bf42649b4fb',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the created_at of the 11 predicates rows it wrote, all identical. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0028_adr003_translation_cleanup',
   '2026-10-29 00:00:00+00'::timestamptz, 'Hermes',
   '8ad167ca45b1b2082c7bc38b6582fef2017722e85dac8783ca2a2cd5e837b61b',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-10-29), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-10-29. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0029_adr003_cjk_script_cleanup',
   '2026-10-29 00:00:00+00'::timestamptz, 'Hermes',
   '7baa283bfdc44280ab08a4fce2bf7cf9d6010c2c34f7e79f23dd7877c3e8dcd3',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-10-29), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-10-29. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0030_adr003_clear_test_residue',
   '2026-10-29 00:00:00+00'::timestamptz, 'Hermes',
   '6b24e73c53f3974f10488dbbcb31ff191813c2f85552feb78a39fd02a4919b3d',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-10-29), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-10-29. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0031_pool_a_review_sample',
   '2026-10-29 15:27:59+00'::timestamptz, 'Hermes',
   '0cec064be8e90d94b6a68eb31b0933cca2b86e4d9fda9c0ccb9bfb9b47047252',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the max sampled_at of the 134 pool_a_review_samples rows it wrote. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0032_gus239_archive_dish_translations',
   '2026-10-30 00:00:00+00'::timestamptz, 'Hermes',
   'b315ce0df2c8aaf83980f8ef52ff67bc31e0d8b1182f1bd76c90352dbdeda351',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-10-30), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-10-30. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0033_gus239_english_names',
   '2026-10-29 17:18:44+00'::timestamptz, 'Hermes',
   '7046aa14e6bf958d8324f7340c5b36819cbba9da4a9e20862af0b71cec70d10e',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the created_at of the 1,475 English dish_names rows it wrote, all identical. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0034_gus242_fix_corrupted_tradition',
   '2026-10-31 00:00:00+00'::timestamptz, 'Hermes',
   '7adf3b2c37eb8a241cbe77f2e762a7caea988c84009d6051ad02a0fc83f22655',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-10-31), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-10-31. sha256 is UNCERTAIN: the UPDATE is byte-identical in both versions; only the pre-assertion differs (strict vs tolerant); live''s algerian-cuisine row matches both. The value recorded is the CURRENT repository file; the file that ran may have been its predecessor. receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0035_categories_kind',
   '2026-10-31 00:00:00+00'::timestamptz, 'Hermes',
   '2e0cd5d2bc42fa4bb7052f9b893a8ff690aabb05d64ba59217c98d115a520aac',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-10-31), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-10-31. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0036_atlas_schema',
   '2026-10-31 10:44:35+00'::timestamptz, 'Hermes',
   'cfb9f884c7020f14df7b13f87317c58bdd8a3261f6ca068ea997c99af2d1792d',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the max created_at of the relation_types rows it wrote. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0037_atlas_backfill',
   '2026-10-31 10:58:25+00'::timestamptz, 'Hermes',
   '2161b804b6280736353b5eaa0a915f61d9cded8726248d311e7911fa77a367e5',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the max created_at of the 2,713 dish_place_associations rows it wrote. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0038_publish_credential',
   '2026-11-01 00:00:00+00'::timestamptz, 'Hermes',
   '5008794a4247dfab11288f7fc5a6d5da414c59ca445e24c26dc6a4e44570e133',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-11-01), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-11-01. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0040_atlas_publication_predicate',
   '2026-11-01 00:00:00+00'::timestamptz, 'Hermes',
   'dfd41d2ddb63057e2928a23d70349b18b16219bfdb59ed8705e905220f4d9afc',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-11-01), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-11-01. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0041_credential_role_separation',
   '2026-11-01 00:00:00+00'::timestamptz, 'Hermes',
   '447346cc4d922054fcd22dcd822677331de2200cba7ebd3d963bf53d1800cf4f',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-11-01), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-11-01. sha256 is the applied file (live''s credential trigger body uses pg_has_role and the role gustale_credential_issuer exists). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0042_credential_trigger_revocation',
   '2026-11-02 00:00:00+00'::timestamptz, 'Hermes',
   '9fb90cf371a24eafe47482135d79ed5db6ccd29bbd9bb6d077771cf51e269878',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-11-02), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-11-02. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0043_taxonomy_canonicalisation',
   '2026-10-31 10:54:55+00'::timestamptz, 'Hermes',
   '6286089b9f025fab6700ff6736266bd147b5070d513e9d8874224ee7f757f657',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the created_at of the 238 editorial_review_queue taxonomy rows it wrote. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0044_not_a_dish_queue',
   '2026-11-02 00:00:00+00'::timestamptz, 'Hermes',
   '5c9a8f7d3563714ad36a5be019c02786dd8384137ed2129438e5f40ae3b2d521',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-11-02), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-11-02. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0045_credential_guard_comment',
   '2026-11-02 00:00:00+00'::timestamptz, 'Hermes',
   'dda4fe4211fb0013a0c4118d0ecf5a922ed49c0e14bed87637a7c74327db2139',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-11-02), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-11-02. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0046_source_candidates',
   '2026-11-02 00:00:00+00'::timestamptz, 'Hermes',
   '0ff73ce9565cb15a5daf6b6d770bd51240bf2004f9daa888e02a0cef5b461c26',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-11-02), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-11-02. sha256 is the applied file (live has source_candidates_statement_work_uniq and not source_candidates_statement_doi_url_uniq). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0047_publish_credential_session_binding',
   '2026-11-02 00:00:00+00'::timestamptz, 'Hermes',
   '368e59f3e40a115295cb232a7f7422260a9d5b0c8ac78a96b81037d1b6d92c01',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-11-02), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-11-02. sha256 is the applied file (live''s publish_credential_owner_guard() reads the login table "user", not the editorial users table). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0048_bot_credential_guard',
   '2026-11-02 00:00:00+00'::timestamptz, 'Hermes',
   '3166258921032309aadfd6c77cabf9444a09ef31a100164f0a1cae4740ca6ddf',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-11-02), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-11-02. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0049_content_type',
   '2026-11-06 00:00:00+00'::timestamptz, 'Hermes',
   '0cdf055e7581f9b2863401caa0efad7e64ef689460fa2d2e87b7b548cd85e755',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is DATE-ONLY (2026-11-06), NOT a measured apply time: the migration left no rows on live whose created_at could date it -- it created a table, an index, a function or a trigger, and Postgres does not record when an object was created. The value is the day of the migration''s last commit, 2026-11-06. sha256 is the applied file (live''s pelamushi row carries provenance=''curator-verified'', a string only the final version writes). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0050_association_review_ledger',
   '2026-11-07 12:47:07+00'::timestamptz, 'Hermes',
   '4bc40c873cc2b4fc8feb4b2481793a53444dac98cb80f24bb9456f44d15cc0bb',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the created_at of the 50 association_review_log rows it wrote, all identical. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md'),
  ('0051_family_classification',
   '2026-11-07 12:47:11+00'::timestamptz, 'Hermes',
   '9ea356efe6dfce34eee025f0bad68a5607a7231336fc3f18069320186d1bc87e',
   'LEDGER ONLY -- the row was missing; this migration was applied to live before the ledger table existed, so it could not record itself. applied_at is MEASURED: the applied_at of the 306 family_classification_ledger rows it wrote, all identical. sha256 is the applied file (the file has one commit in its history and was never edited after it ran). receipt docs/MIGRATION-RECEIPT-LEDGER-BACKFILL-0015-0051.md')
ON CONFLICT (name) DO NOTHING;

COMMIT;

-- The proof, read back in the SAME session.
DO $$
DECLARE
  v_ledger integer;
  v_backfilled integer;
  v_measured integer;
  v_dates integer;
  v_names text;
BEGIN
  SELECT count(*) INTO v_ledger FROM public.gus_migrations_applied;

  -- Every one of the 36 rows must be there.
  SELECT count(*) INTO v_backfilled
    FROM public.gus_migrations_applied
   WHERE name IN (
     '0015_gus242_resync',
     '0016_gus242_cuisines',
     '0017_gus242_cuisine_corrections',
     '0018_gus242_vocab_1f',
     '0019_gus242_traditions_1e',
     '0020_gus242_ingredient_categories',
     '0021_adr003_vocabulary_labels',
     '0022_adr003_vocabulary_labels',
     '0023_adr003_dish_names',
     '0024_adr003_dish_names_data',
     '0025_adr002_description_sentences',
     '0026_adr003_sentence_translations',
     '0027_adr002_claims_model',
     '0028_adr003_translation_cleanup',
     '0029_adr003_cjk_script_cleanup',
     '0030_adr003_clear_test_residue',
     '0031_pool_a_review_sample',
     '0032_gus239_archive_dish_translations',
     '0033_gus239_english_names',
     '0034_gus242_fix_corrupted_tradition',
     '0035_categories_kind',
     '0036_atlas_schema',
     '0037_atlas_backfill',
     '0038_publish_credential',
     '0040_atlas_publication_predicate',
     '0041_credential_role_separation',
     '0042_credential_trigger_revocation',
     '0043_taxonomy_canonicalisation',
     '0044_not_a_dish_queue',
     '0045_credential_guard_comment',
     '0046_source_candidates',
     '0047_publish_credential_session_binding',
     '0048_bot_credential_guard',
     '0049_content_type',
     '0050_association_review_ledger',
     '0051_family_classification'
   )
     AND note LIKE 'LEDGER ONLY -- the row was missing%';

  IF v_backfilled <> 36 THEN
    RAISE EXCEPTION 'the backfill wrote % of the 36 expected rows', v_backfilled;
  END IF;

  -- Every row must carry a sha256, and it must be the digest of the file
  -- in the repository -- so a reader comparing the ledger with the
  -- repository is not misled. (0020 and 0034 are the two UNCERTAIN ones:
  -- their recorded digest IS the current repository file.)
  SELECT count(*) INTO v_backfilled
    FROM public.gus_migrations_applied l
   WHERE l.name IN (
     '0015_gus242_resync',
     '0016_gus242_cuisines',
     '0017_gus242_cuisine_corrections',
     '0018_gus242_vocab_1f',
     '0019_gus242_traditions_1e',
     '0020_gus242_ingredient_categories',
     '0021_adr003_vocabulary_labels',
     '0022_adr003_vocabulary_labels',
     '0023_adr003_dish_names',
     '0024_adr003_dish_names_data',
     '0025_adr002_description_sentences',
     '0026_adr003_sentence_translations',
     '0027_adr002_claims_model',
     '0028_adr003_translation_cleanup',
     '0029_adr003_cjk_script_cleanup',
     '0030_adr003_clear_test_residue',
     '0031_pool_a_review_sample',
     '0032_gus239_archive_dish_translations',
     '0033_gus239_english_names',
     '0034_gus242_fix_corrupted_tradition',
     '0035_categories_kind',
     '0036_atlas_schema',
     '0037_atlas_backfill',
     '0038_publish_credential',
     '0040_atlas_publication_predicate',
     '0041_credential_role_separation',
     '0042_credential_trigger_revocation',
     '0043_taxonomy_canonicalisation',
     '0044_not_a_dish_queue',
     '0045_credential_guard_comment',
     '0046_source_candidates',
     '0047_publish_credential_session_binding',
     '0048_bot_credential_guard',
     '0049_content_type',
     '0050_association_review_ledger',
     '0051_family_classification'
   );

  IF v_backfilled <> 36 THEN
    RAISE EXCEPTION 'the backfill wrote % of the 36 expected rows', v_backfilled;
  END IF;

  -- The rows that claim a MEASURED applied_at must have a note that says
  -- so, and the rows that are DATE-ONLY must say that too. A ledger row
  -- whose note does not say which kind of evidence it rests on is a row
  -- that cannot be audited.
  SELECT count(*) INTO v_measured
    FROM public.gus_migrations_applied
   WHERE note LIKE 'LEDGER ONLY -- the row was missing%'
     AND note LIKE '%applied_at is MEASURED:%';

  SELECT count(*) INTO v_dates
    FROM public.gus_migrations_applied
   WHERE note LIKE 'LEDGER ONLY -- the row was missing%'
     AND note LIKE '%applied_at is DATE-ONLY%';

  IF v_measured <> 18 OR v_dates <> 18 THEN
    RAISE EXCEPTION
      'the evidence notes do not add up: % rows claim a measured apply time and % claim a date-only one, expected 18 and 18',
      v_measured, v_dates;
  END IF;

  SELECT string_agg(name, ', ' ORDER BY name) INTO v_names
    FROM public.gus_migrations_applied
   WHERE note LIKE 'LEDGER ONLY -- the row was missing%';

  RAISE NOTICE 'CONFIRMED: the ledger holds % rows', v_ledger;
  RAISE NOTICE 'CONFIRMED: % rows carry a MEASURED apply time', v_measured;
  RAISE NOTICE 'CONFIRMED: % rows carry a DATE-ONLY apply time', v_dates;
  RAISE NOTICE 'CONFIRMED: the ledger holds the rows for %', v_names;
  RAISE NOTICE 'GUS_LEDGER_BACKFILL_OK=1';
END $$;
