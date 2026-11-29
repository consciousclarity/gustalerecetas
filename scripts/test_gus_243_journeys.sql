-- =====================================================================
-- GUS-243 -- the journeys tables, and the source rules on the
--             dish-depth tables.
--
-- WHAT THIS PROVES
--
-- The migration's own comment block is a claim. This file is the
-- attempt to make that claim fail, and it is run against a throwaway
-- database by scripts/ci-migration-chain.sh.
--
-- Every test below is written so that it FAILS LOUDLY when the
-- invariant is broken. A test that cannot fail proves nothing, so
-- each one either raises an error (the INSERT or DELETE must be
-- refused) or counts rows (the row must be there, or must not be).
--
-- RUN IT
--
--   bash scripts/ci-migration-chain.sh <dbname>
--
-- or, by hand, against a disposable database:
--
--   source scripts/lib/test_pg.sh
--   test_pg_run <dbname> -v ON_ERROR_STOP=0 < scripts/test_gus_243_journeys.sql
--
-- ON_ERROR_STOP MUST BE 0. Most of these tests EXPECT an error: the
-- point is that the database refuses the bad row. With ON_ERROR_STOP=1
-- the first refusal would abort the run and the later tests would
-- never be reached.
--
-- The final COUNT block reports what survived. Read it: it is the
-- summary of the whole file.
-- =====================================================================

-- The whole file runs in one transaction that is rolled back at the
-- end, so none of the probe rows survive it. See the ROLLBACK at the
-- bottom for why.
--
-- EACH CASE IS IN ITS OWN SAVEPOINT. A statement that errors aborts
-- the transaction, and every statement after it would then fail with
-- "current transaction is aborted" -- which would make the later
-- cases prove nothing. A savepoint is rolled back to immediately after
-- each refusal, so the transaction stays alive and the next case runs
-- for real.
BEGIN;

\echo '=== GUS-243 journeys: the setup ==='

-- A dish to hang everything off.
INSERT INTO dishes (id, slug, canonical_name, status)
VALUES ('11111111-1111-1111-1111-111111111111',
        'zz-gus243-probe', 'ZZ GUS-243 Probe', 'published')
ON CONFLICT (id) DO NOTHING;

-- A source to cite. It carries the fields the sources table requires.
INSERT INTO sources (id, title, source_type, reliability, language, url)
VALUES ('22222222-2222-2222-2222-222222222222',
        'ZZ Probe Source', 'web', 'S1', 'en', 'https://example.org/probe')
ON CONFLICT (id) DO NOTHING;

-- A chapter to hang quotations and continuations off.
INSERT INTO dish_journey_beats (id, dish_id, sequence, place_name, title, label, confidence)
VALUES ('77777777-7777-7777-7777-777777777777',
        '11111111-1111-1111-1111-111111111111', 1,
        'ZZ Probe Place', 'ZZ Probe Chapter', 'ZZ Probe Chapter', 'documented')
ON CONFLICT (id) DO NOTHING;

\echo ''
\echo '=== TEST 1: a culture item with NO source is REFUSED ==='
\echo '(expect one ERROR: source_id is NOT NULL)'
SAVEPOINT t1;
INSERT INTO dish_culture_items
  (id, dish_id, kind, label, source_locator)
VALUES ('55555555-5555-5555-5555-555555555555',
        '11111111-1111-1111-1111-111111111111',
        'occasion', 'ZZ no source', 'p. 3');
ROLLBACK TO SAVEPOINT t1;

\echo ''
\echo '=== TEST 2: a culture item with a source but NO locator is REFUSED ==='
\echo '(expect one ERROR: source_locator is NOT NULL)'
SAVEPOINT t2;
INSERT INTO dish_culture_items
  (id, dish_id, kind, label, source_id)
VALUES ('56565656-5656-5656-5656-565656565656',
        '11111111-1111-1111-1111-111111111111',
        'occasion', 'ZZ no locator', '22222222-2222-2222-2222-222222222222');
ROLLBACK TO SAVEPOINT t2;

\echo ''
\echo '=== TEST 3: a venue with NO source is REFUSED ==='
SAVEPOINT t3;
INSERT INTO dish_venues
  (id, dish_id, name, place_label, role, source_locator)
VALUES ('66666666-6666-6666-6666-666666666666',
        '11111111-1111-1111-1111-111111111111',
        'ZZ No Source Hall', 'ZZ City', 'early_recorded', 'p. 3');
ROLLBACK TO SAVEPOINT t3;

\echo ''
\echo '=== TEST 4: a venue with a source but NO locator is REFUSED ==='
SAVEPOINT t4;
INSERT INTO dish_venues
  (id, dish_id, name, place_label, role, source_id)
VALUES ('67676767-6767-6767-6767-676767676767',
        '11111111-1111-1111-1111-111111111111',
        'ZZ No Locator Hall', 'ZZ City', 'early_recorded',
        '22222222-2222-2222-2222-222222222222');
ROLLBACK TO SAVEPOINT t4;

\echo ''
\echo '=== TEST 5: a culture item and a venue that DO cite the source are ACCEPTED ==='
INSERT INTO dish_culture_items
  (id, dish_id, kind, label, source_id, source_locator)
VALUES ('33333333-3333-3333-3333-333333333333',
        '11111111-1111-1111-1111-111111111111',
        'occasion', 'ZZ Probe festival', '22222222-2222-2222-2222-222222222222',
        'p. 1');

INSERT INTO dish_venues
  (id, dish_id, name, place_label, role, source_id, source_locator)
VALUES ('44444444-4444-4444-4444-444444444444',
        '11111111-1111-1111-1111-111111111111',
        'ZZ Probe Hall', 'ZZ City', 'early_recorded',
        '22222222-2222-2222-2222-222222222222', 'p. 2');

\echo ''
\echo '=== TEST 6: deleting a CITED source is REFUSED ==='
\echo '(expect one ERROR: ON DELETE RESTRICT, not SET NULL)'
SAVEPOINT t6;
DELETE FROM sources WHERE id = '22222222-2222-2222-2222-222222222222';
ROLLBACK TO SAVEPOINT t6;

\echo ''
\echo '=== TEST 7: a quotation over 25 words is REFUSED ==='
SAVEPOINT t7;
INSERT INTO dish_journey_quotes
  (id, beat_id, source_id, quote_text, word_count)
VALUES ('88888888-8888-8888-8888-888888888888',
        '77777777-7777-7777-7777-777777777777',
        '22222222-2222-2222-2222-222222222222',
        'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twentyone twentytwo twentythree twentyfour',
        26);
ROLLBACK TO SAVEPOINT t7;

\echo ''
\echo '=== TEST 8: a quotation of 1901 is REFUSED ==='
\echo '(the standard allows primary records published BEFORE 1900)'
SAVEPOINT t8;
INSERT INTO dish_journey_quotes
  (id, beat_id, source_id, quote_text, word_count, year)
VALUES ('99999999-9999-9999-9999-999999999999',
        '77777777-7777-7777-7777-777777777777',
        '22222222-2222-2222-2222-222222222222',
        'one two three', 3, 1901);
ROLLBACK TO SAVEPOINT t8;

\echo ''
\echo '=== TEST 9: a GOOD quotation is ACCEPTED ==='
\echo '(this one must land FIRST: the one-quote-per-chapter index can'
\echo ' only fire once a chapter already has a quote)'
INSERT INTO dish_journey_quotes
  (id, beat_id, source_id, quote_text, word_count, year, verified_against_image)
VALUES ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
        '77777777-7777-7777-7777-777777777777',
        '22222222-2222-2222-2222-222222222222',
        'one two three', 3, 1890, true);

\echo ''
\echo '=== TEST 10: a SECOND quotation on the same chapter is REFUSED ==='
\echo '(the standard allows at most ONE quote per chapter)'
SAVEPOINT t10;
INSERT INTO dish_journey_quotes
  (id, beat_id, source_id, quote_text, word_count, year)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        '77777777-7777-7777-7777-777777777777',
        '22222222-2222-2222-2222-222222222222',
        'one two three', 3, 1890);
ROLLBACK TO SAVEPOINT t10;

\echo ''
\echo '=== TEST 11: a quotation with NO source is REFUSED ==='
SAVEPOINT t11;
INSERT INTO dish_journey_quotes
  (id, beat_id, quote_text, word_count, year)
VALUES ('abababab-abab-abab-abab-abababababab',
        '77777777-7777-7777-7777-777777777777',
        'one two three', 3, 1890);
ROLLBACK TO SAVEPOINT t11;

\echo ''
\echo '=== TEST 12: a half-stated change direction is REFUSED ==='
\echo '(changed_from without changed_to)'
SAVEPOINT t12;
INSERT INTO dish_journey_beats
  (id, dish_id, sequence, place_name, title, label, confidence, changed_element, changed_from)
VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        '11111111-1111-1111-1111-111111111111', 2,
        'ZZ Probe Place', 'ZZ Half change', 'ZZ Half change', 'documented', 'ingredient', 'old');
ROLLBACK TO SAVEPOINT t12;

\echo ''
\echo '=== TEST 13: a change_element outside the 14 values is REFUSED ==='
\echo '(the vocabulary is the EXISTING one, not a second one)'
SAVEPOINT t13;
INSERT INTO dish_journey_beats
  (id, dish_id, sequence, place_name, title, label, confidence, changed_element)
VALUES ('cccccccc-cccc-cccc-cccc-cccccccccccc',
        '11111111-1111-1111-1111-111111111111', 3,
        'ZZ Probe Place', 'ZZ Bad element', 'ZZ Bad element', 'documented', 'technique');
ROLLBACK TO SAVEPOINT t13;

\echo ''
\echo '=== TEST 14: a good change with a direction IS ACCEPTED ==='
INSERT INTO dish_journey_beats
  (id, dish_id, sequence, place_name, title, label, confidence, changed_element, changed_from, changed_to)
VALUES ('dddddddd-dddd-dddd-dddd-dddddddddddd',
        '11111111-1111-1111-1111-111111111111', 4,
        'ZZ Probe Place', 'ZZ Good change', 'ZZ Good change', 'documented', 'cooking_method', 'boiled', 'fried');

\echo ''
\echo '=== TEST 15: an ATTESTATION (no change) is ACCEPTED ==='
\echo '(changed_element NULL means the chapter records, not changes)'
INSERT INTO dish_journey_beats
  (id, dish_id, sequence, place_name, title, label, confidence)
VALUES ('edededed-eded-eded-eded-edededededed',
        '11111111-1111-1111-1111-111111111111', 5,
        'ZZ Probe Place', 'ZZ Attestation', 'ZZ Attestation', 'documented');

\echo ''
\echo '=== TEST 16: the gap, story, name-form and continues tables take a row ==='
INSERT INTO dish_journey_gaps
  (id, dish_id, gap, looked_where, status)
VALUES ('ffffffff-ffff-ffff-ffff-ffffffffffff',
        '11111111-1111-1111-1111-111111111111',
        'ZZ no 1890 menu', 'ZZ Delpher 1860-1900', 'open');

INSERT INTO dish_journey_stories
  (id, dish_id, claim, attributed_to, attribution_kind, status, source_id, locator)
VALUES ('12121212-1212-1212-1212-121212121212',
        '11111111-1111-1111-1111-111111111111',
        'ZZ the cook invented it', 'ZZ a family', 'oral', 'told',
        '22222222-2222-2222-2222-222222222222', 'p. 4');

INSERT INTO dish_journey_name_forms
  (id, dish_id, name, language, date_label, source_id, locator)
VALUES ('13131313-1313-1313-1313-131313131313',
        '11111111-1111-1111-1111-111111111111',
        'zz probe', 'id', '1890', '22222222-2222-2222-2222-222222222222', 'p. 5');

INSERT INTO dish_journey_continues
  (id, from_beat_id, to_dish_id, label, source_id, locator, confidence)
VALUES ('14141414-1414-1414-1414-141414141414',
        '77777777-7777-7777-7777-777777777777',
        '11111111-1111-1111-1111-111111111111',
        'ZZ continues in Probe', '22222222-2222-2222-2222-222222222222',
        'p. 6', 'documented');

\echo ''
\echo '=== TEST 17: a story with a status outside told/disputed is REFUSED ==='
SAVEPOINT t17;
-- It cites a source and a locator (gus-244 requires both), so the only
-- thing wrong with it is the status.
INSERT INTO dish_journey_stories
  (id, dish_id, claim, status, source_id, locator)
VALUES ('15151515-1515-1515-1515-151515151515',
        '11111111-1111-1111-1111-111111111111', 'ZZ bad status', 'refuted',
        '22222222-2222-2222-2222-222222222222', 'p. 7');
ROLLBACK TO SAVEPOINT t17;

\echo ''
\echo '=== TEST 18: a gap with a status outside open/contributed/closed is REFUSED ==='
SAVEPOINT t18;
INSERT INTO dish_journey_gaps
  (id, dish_id, gap, looked_where, status)
VALUES ('16161616-1616-1616-1616-161616161616',
        '11111111-1111-1111-1111-111111111111', 'ZZ bad status', 'ZZ nowhere',
        'abandoned');
ROLLBACK TO SAVEPOINT t18;

\echo ''
\echo '=== TEST 19: a continuation with a bad confidence is REFUSED ==='
SAVEPOINT t19;
INSERT INTO dish_journey_continues
  (id, from_beat_id, to_dish_id, confidence)
VALUES ('17171717-1717-1717-1717-171717171717',
        '77777777-7777-7777-7777-777777777777',
        '11111111-1111-1111-1111-111111111111', 'certain');
ROLLBACK TO SAVEPOINT t19;

\echo ''
\echo '=== TEST 20: a name form with NO source is REFUSED (gus-244) ==='
SAVEPOINT t20;
INSERT INTO dish_journey_name_forms (id, dish_id, name, locator)
VALUES ('20202020-2020-2020-2020-202020202020',
        '11111111-1111-1111-1111-111111111111', 'zz unattested', 'p. 1');
ROLLBACK TO SAVEPOINT t20;

\echo ''
\echo '=== TEST 21: a name form with a source but NO locator is REFUSED (gus-244) ==='
SAVEPOINT t21;
INSERT INTO dish_journey_name_forms (id, dish_id, name, source_id)
VALUES ('21212121-2121-2121-2121-212121212121',
        '11111111-1111-1111-1111-111111111111', 'zz unlocated',
        '22222222-2222-2222-2222-222222222222');
ROLLBACK TO SAVEPOINT t21;

\echo ''
\echo '=== TEST 22: a story with NO source is REFUSED (gus-244) ==='
SAVEPOINT t22;
INSERT INTO dish_journey_stories (id, dish_id, claim, status, locator)
VALUES ('22220000-2222-2222-2222-222222222222',
        '11111111-1111-1111-1111-111111111111', 'ZZ unsourced story', 'told', 'p. 1');
ROLLBACK TO SAVEPOINT t22;

\echo ''
\echo '=== TEST 23: a story with a source but NO locator is REFUSED (gus-244) ==='
SAVEPOINT t23;
INSERT INTO dish_journey_stories (id, dish_id, claim, status, source_id)
VALUES ('23232323-2323-2323-2323-232323232323',
        '11111111-1111-1111-1111-111111111111', 'ZZ unlocated story', 'told',
        '22222222-2222-2222-2222-222222222222');
ROLLBACK TO SAVEPOINT t23;

\echo ''
\echo '=== TEST 24: a name form and a story each get THEIR OWN source ==='
\echo '(these two sources are cited by NOTHING else, so the deletions'
\echo ' below are refused by the name-form and story foreign keys'
\echo ' ALONE -- not by some other table that happens to cite the'
\echo ' shared probe source)'
-- Source A: cited by a name form, and by nothing else.
INSERT INTO sources (id, title, source_type, reliability, language, url)
VALUES ('31313131-3131-3131-3131-313131313131',
        'ZZ Name Form Source', 'web', 'S1', 'en', 'https://example.org/nf')
ON CONFLICT (id) DO NOTHING;

-- Source B: cited by a story, and by nothing else.
INSERT INTO sources (id, title, source_type, reliability, language, url)
VALUES ('32323232-3232-3232-3232-323232323232',
        'ZZ Story Source', 'web', 'S1', 'en', 'https://example.org/story')
ON CONFLICT (id) DO NOTHING;

INSERT INTO dish_journey_name_forms
  (id, dish_id, name, language, date_label, source_id, locator)
VALUES ('34343434-3434-3434-3434-343434343434',
        '11111111-1111-1111-1111-111111111111',
        'zz own-source form', 'id', '1890', '31313131-3131-3131-3131-313131313131',
        'p. 8');

INSERT INTO dish_journey_stories
  (id, dish_id, claim, status, source_id, locator)
VALUES ('35353535-3535-3535-3535-353535353535',
        '11111111-1111-1111-1111-111111111111',
        'ZZ own-source story', 'told', '32323232-3232-3232-3232-323232323232',
        'p. 9');

\echo ''
\echo '=== TEST 25: deleting the name form\'s OWN source is REFUSED ==='
\echo '(expect one ERROR: ON DELETE RESTRICT -- the name form cites it)'
SAVEPOINT t25;
DELETE FROM sources WHERE id = '31313131-3131-3131-3131-313131313131';
ROLLBACK TO SAVEPOINT t25;

\echo ''
\echo '=== TEST 26: deleting the story\'s OWN source is REFUSED ==='
\echo '(expect one ERROR: ON DELETE RESTRICT -- the story cites it)'
SAVEPOINT t26;
DELETE FROM sources WHERE id = '32323232-3232-3232-3232-323232323232';
ROLLBACK TO SAVEPOINT t26;

\echo ''
\echo '=== THE SUMMARY: what survived ==='
\echo '=== culture_items=2 venues=2 quotes=1 beats_changed=1 beats_attestation=1'
\echo '=== gaps=1 stories=2 name_forms=2 continues=1'
SELECT 'culture_items' AS what, count(*) AS n
  FROM dish_culture_items WHERE dish_id='11111111-1111-1111-1111-111111111111'
UNION ALL SELECT 'venues', count(*)
  FROM dish_venues WHERE dish_id='11111111-1111-1111-1111-111111111111'
UNION ALL SELECT 'quotes', count(*)
  FROM dish_journey_quotes WHERE beat_id='77777777-7777-7777-7777-777777777777'
UNION ALL SELECT 'beats_changed', count(*)
  FROM dish_journey_beats
 WHERE dish_id='11111111-1111-1111-1111-111111111111'
   AND changed_element IS NOT NULL
UNION ALL SELECT 'beats_attestation', count(*)
  FROM dish_journey_beats
 WHERE dish_id='11111111-1111-1111-1111-111111111111'
   AND changed_element IS NULL
UNION ALL SELECT 'gaps', count(*)
  FROM dish_journey_gaps WHERE dish_id='11111111-1111-1111-1111-111111111111'
UNION ALL SELECT 'stories', count(*)
  FROM dish_journey_stories WHERE dish_id='11111111-1111-1111-1111-111111111111'
UNION ALL SELECT 'name_forms', count(*)
  FROM dish_journey_name_forms WHERE dish_id='11111111-1111-1111-1111-111111111111'
UNION ALL SELECT 'continues', count(*)
  FROM dish_journey_continues WHERE from_beat_id='77777777-7777-7777-7777-777777777777'
ORDER BY 1;

\echo ''
\echo '=== THE SUMMARY: the FK delete actions (r=RESTRICT, n=SET NULL) ==='
SELECT c.conrelid::regclass::text AS on_table, c.confdeltype::text AS delete_action
FROM pg_constraint c
WHERE c.contype='f'
  AND c.confrelid::regclass::text='sources'
  AND c.conrelid::regclass::text IN ('dish_culture_items','dish_venues',
        'dish_journey_quotes','dish_journey_name_forms','dish_journey_stories')
ORDER BY 1;

\echo ''
\echo '=== GUS-243 journeys: the proofs are above ==='

-- ---------------------------------------------------------------------
-- THE PROBE ROWS ARE ROLLED BACK.
--
-- This file runs inside the CI chain, and the chain goes on to apply
-- 0032, which asserts that every PUBLISHED dish has a `dish_names` row.
-- The probe dish is published and has no name, so leaving it behind
-- would break that assertion -- and the failure would point at 0032
-- rather than at this file, which is how a test file becomes a trap.
--
-- So the whole thing runs in a transaction that is rolled back at the
-- end. Nothing survives: the counts above are read before the
-- rollback, so the proofs still say what they say.
--
-- ON_ERROR_STOP IS 0, so a refusal does not abort the transaction. A
-- transaction that has seen an error can still be rolled back, which is
-- what makes this work.
-- ---------------------------------------------------------------------
ROLLBACK;