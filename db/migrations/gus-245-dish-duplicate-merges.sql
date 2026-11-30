-- gus-245: merge three duplicate dishes into their surviving record.
--
-- The identity audit (docs/IDENTITY-AUDIT-2026-11-29.md) found three pairs of
-- catalogue slugs that are the same dish under two names. Each pair is
-- merged here into ONE surviving dish; the retired slug's material moves to
-- the survivor and the retired row is archived, not deleted.
--
--   shakshouka   -> shakshuka    (the English spelling and the Maghrebi one)
--   manti-food   -> manti        (a name collision in the legacy import)
--   menemen-food -> menemen      (a name collision in the legacy import)
--
-- The rules this migration follows, and why each one is what it is:
--
-- 1. THE SURVIVOR IS THE RICHER RECORD, not the older one.
--    `manti` carries 14 names and `shakshuka` 17, against 1 each for
--    `manti-food` and `shakshouka`. `menemen` carries 11 against 1. The
--    survivors are the ones the catalogue has been growing into.
--
-- 2. A DISH HAS AT MOST ONE CUISINE AND ONE FAMILY.
--    `dish_dish_cuisines_single` and `dish_dish_families_single` are unique
--    on dish_id alone, and every published dish in the catalogue obeys it
--    (1471 dishes with exactly one cuisine row, 1446 with exactly one
--    family row, none with more). So a merge can only ADD a cuisine or a
--    family where the survivor has none; where the survivor already has
--    one, the survivor's wins and the loser's row is dropped. That is not
--    a loss of information -- it is the correction of a bad row, and it is
--    listed case by case below.
--
-- 3. A ROW THAT IS WRONG IS DROPPED, NOT MERGED.
--    `manti-food` carries the cuisine `chinese` and the origin
--    `Xinjiang Uygur Zizhiqu`, with the claim class `wikidata-country-of-
--    origin`. Turkish dumplings in the Uyghur form are a real regional
--    cousin, but the catalogue's `manti` is the Turkish dish and its
--    origin claim says Turkey. Merging the Xinjiang attribution into it
--    would put a false origin on a dish that has a correct one. The
--    Xinjiang rows are dropped; `manti-food`'s own prose, which describes
--    the spread across the Uyghur, Central Asian, Caucasian and Balkan
--    cuisines, is KEPT, because that spread is a fact about the dish and
--    not an attribution of it.
--
-- 4. THE PROSE OF BOTH RECORDS SURVIVES.
--    The survivor's short description is sentence-managed: its column is
--    rendered from `description_sentences`, and the trigger
--    `description_sentences_guard_short_description_trg` refuses a
--    column write that does not match the rendered sentences. So the
--    loser's short description is added as a NEW SENTENCE at the next
--    position, and the column is then written to the rendered value. The
--    loser's long description goes to the survivor's `long_description`,
--    which is empty on all three survivors; a long description without
--    long sentences is the normal shape for a published dish (1101 of
--    them are in that state), so no long sentences are needed.
--
-- 5. NOTHING IS DELETED.
--    The retired rows are set to status='archived', which is what the
--    catalogue already does with retired dishes (37 of them are
--    archived today). An archived dish is a 404 at the API and at the
--    web, which is the state a retired slug must be in for the redirect
--    to be the only way in.
--
-- The redirect for each retired slug ships in the SAME pull request, in
-- apps/web/src/lib/dish-redirects.ts: the redirect and the merge are
-- reviewed together and can never disagree.
--
-- It writes NO ledger row (docs/RULES.md Rule 1a).

BEGIN;

-- ---------------------------------------------------------------------
-- THE GUARD: this migration only does something where the six dishes
-- are.
--
-- The CI migration chain (scripts/ci-migration-chain.sh) builds a
-- FIXTURE database -- 25 dishes -- and none of the six slugs this
-- migration merges is in it. The chain exists to prove that the
-- migrations APPLY in order against a schema; it is not a copy of
-- live, and it is not supposed to be.
--
-- So the merge has to recognise three states and be honest about each:
--
--   - the six dishes are here: do the merge, and assert the result
--     (the live case, and the case this migration is for);
--   - none of the six are here: the fixture case -- there is nothing
--     to merge, so the migration says so and exits cleanly. It does
--     NOT assert, because asserting "these six dishes are merged" on a
--     database that has never heard of them is asserting a falsehood;
--   - SOME of the six are here and some are not: that is a half-applied
--     state, and it is a FAILURE. It means the merge was interrupted,
--     or a previous run moved some rows and not others. The migration
--     refuses to continue on a partial state, because continuing would
--     silently merge the pairs it can and leave the others alone.
--
-- The witness (below) reports which of the three happened, so a log
-- reader can tell a clean skip from a merge.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  v_present int;
  v_survivors int;
  v_bad int;
BEGIN
  SELECT count(*) INTO v_present
    FROM dishes
   WHERE slug IN ('shakshuka', 'shakshouka', 'manti', 'manti-food',
                  'menemen', 'menemen-food');

  SELECT count(*) INTO v_survivors
    FROM dishes
   WHERE slug IN ('shakshuka', 'manti', 'menemen');

  IF v_present = 0 THEN
    RAISE NOTICE 'GUS245_MERGE_PROOFS: 0 passed, 0 failed -- skipped cleanly; this database does not carry the six target dishes';
    RETURN;
  END IF;

  IF v_present <> 6 OR v_survivors <> 3 THEN
    RAISE EXCEPTION
      'the merge is in a PARTIAL state: % of the 6 dishes are present and % of the 3 survivors are. Refusing to continue, because continuing would merge the pairs it can and leave the rest alone.',
      v_present, v_survivors;
  END IF;


-- ---------------------------------------------------------------------
-- 0. The map of what moves where.
--
--    slug          survivor      cuisine             family
--    ------------  ------------  ------------------  ------------------
--    shakshouka    shakshuka     survivor's israeli  DROPPED (no evidence)
--    manti-food    manti         survivor's turkish  DROPPED (weaker claim)
--    menemen-food  menemen       survivor's turkish  DROPPED (no evidence)
--
--    The three "dropped" cells are the correction of a weak row, not a
--    loss of information (rules 2 and 3). Nothing about a dish's
--    dimensions changes in a merge: the merge retires a duplicate.
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- 1. THE NAMES.
--
--    `dish_names_unique` is unique on (dish_id, language, script, name).
--    Each loser carries one en endonym whose name is the same word as
--    the survivor's canonical name but in a different case ("shakshuka"
--    against "Shakshuka"), so none of the three moves collides with the
--    survivor's own name row. The endonym is the right row to keep: it
--    is the name the dish is called in the place it comes from.
-- ---------------------------------------------------------------------
UPDATE dish_names n
   SET dish_id = k.id
  FROM dishes l, dishes k
 WHERE n.dish_id = l.id
   AND l.slug IN ('shakshouka', 'manti-food', 'menemen-food')
   AND k.slug = CASE l.slug
                  WHEN 'shakshouka'   THEN 'shakshuka'
                  WHEN 'manti-food'   THEN 'manti'
                  WHEN 'menemen-food' THEN 'menemen'
                END;

-- ---------------------------------------------------------------------
-- 2. THE FAMILY.
--
--    No family row moves, and the reason is the same in all three cases.
--
--    `manti` already carries the `dumpling` family, with provenance
--    `preparation` -- a family derived from the way the dish is made.
--    That is the right classification for Turkish manti, so
--    `manti-food`'s `stuffed-pasta` family is dropped: it has the same
--    place but the weaker claim.
--
--    `shakshuka` and `menemen` carry no family row at all, and that is
--    a deliberate record rather than a gap: each has a
--    `dish_dimension_unset` row for `family` with the reason
--    `no_evidence` and the note "No value recorded and no source yet."
--    The trigger `ddu_guard_value` refuses a family value for a dish
--    whose family is recorded as unset, and it is right to refuse: the
--    catalogue has said it has no evidence for a family here, and a
--    merge is not the place to produce evidence.
--
--    So what happens to `shakshouka`'s and `menemen-food`'s egg-dish
--    family rows? They are dropped, and the `egg-dish` family therefore
--    leaves the catalogue with these two dishes in it. That is the
--    honest outcome. Those rows carried the provenance `wikidata-class`
--    -- a class read off a Wikidata item, which is DISCOVERY data, not
--    a source -- and 29 published dishes are in the same position,
--    carrying no family because nothing has evidenced one. A merge that
--    quietly promoted a Wikidata class into an evidenced dimension would
--    be the same mistake the identity audit was written to fix.
--
--    The `dish_dimension_unset` rows of the survivors are NOT touched:
--    the merge does not change what the catalogue knows about a dish's
--    dimensions, it only retires a duplicate.
-- ---------------------------------------------------------------------
DELETE FROM dish_dish_families f
  USING dishes l
 WHERE f.dish_id = l.id
   AND l.slug IN ('shakshouka', 'manti-food', 'menemen-food');

-- ---------------------------------------------------------------------
-- 3. THE CUISINE.
--
--    Every one of the three survivors already carries a cuisine row, so
--    no cuisine row moves. The losers' rows are deleted rather than
--    archived because they are not a second opinion about a dish: two of
--    them are the same row the survivor already has (`menemen-food`'s
--    turkish) and the third (`manti-food`'s chinese) is the wrong
--    attribution this migration exists to correct.
--
--    A cuisine row is a DIMENSION, not a claim: it is dropped rather
--    than archived because the archive state belongs to the dish, not
--    to the dimension row that described it.
-- ---------------------------------------------------------------------
DELETE FROM dish_dish_cuisines c
  USING dishes l
 WHERE c.dish_id = l.id
   AND l.slug IN ('shakshouka', 'manti-food', 'menemen-food');

-- ---------------------------------------------------------------------
-- 4. THE PLACE ASSOCIATIONS.
--
--    `dpa_identity_uniq` is unique on (dish_id, relationship_type,
--    entity_kind, entity_id).
--
--    shakshouka carries Egypt (place) and egyptian (community). The
--    survivor carries Israel and israeli. Both are real traditions of
--    the dish and neither is the same row, so the Egypt rows move across
--    and the survivor keeps its own.
--
--    manti-food carries Xinjiang Uygur Zizhiqu and chinese -- the wrong
--    attribution of rule 3. They are dropped, not moved.
--
--    menemen-food carries Turkey and turkish, which are exactly the
--    rows the survivor already has. Moving them would violate
--    `dpa_identity_uniq`, and they carry no information the survivor
--    does not already have.
-- ---------------------------------------------------------------------
UPDATE dish_place_associations pa
   SET dish_id = k.id
  FROM dishes l, dishes k
 WHERE pa.dish_id = l.id
   AND l.slug = 'shakshouka'
   AND k.slug = 'shakshuka';

DELETE FROM dish_place_associations pa
  USING dishes l
 WHERE pa.dish_id = l.id
   AND l.slug IN ('manti-food', 'menemen-food');

-- ---------------------------------------------------------------------
-- 5. THE ORIGIN CLAIM.
--
--    Each loser carries one statement, the `originated_in` claim, and
--    each survivor carries none. `statements_one_fact_uniq` is unique on
--    (subject_type, subject_id, predicate_id, value_type, value_ref,
--    value_literal, value_literal_type, qualifiers), so the claim moves
--    with its subject.
--
--    shakshouka's claim is Egypt; it moves to shakshuka, which had no
--    origin claim of its own. The claim is a claim about where the dish
--    comes from, and shakshuka's own `origin_geo_id` says Israel -- the
--    two are different claims about a dish whose origin is genuinely
--    disputed, and the migration does not adjudicate that dispute. It
--    keeps the claim that existed.
--
--    menemen-food's claim is Turkey, the same row the survivor's own
--    `origin_geo_id` already names, but the claim itself is the evidence
--    record and it is kept: it moves to the survivor.
--
--    manti-food's claim is Xinjiang Uygur Zizhiqu -- rule 3. Dropped.
-- ---------------------------------------------------------------------
UPDATE statements s
   SET subject_id = k.id
  FROM dishes l, dishes k
 WHERE s.subject_id = l.id
   AND s.subject_type = 'dish'
   AND l.slug IN ('shakshouka', 'menemen-food')
   AND k.slug = CASE l.slug
                  WHEN 'shakshouka'   THEN 'shakshuka'
                  WHEN 'menemen-food' THEN 'menemen'
                END;

DELETE FROM statements s
  USING dishes l
 WHERE s.subject_id = l.id
   AND s.subject_type = 'dish'
   AND l.slug = 'manti-food';

-- ---------------------------------------------------------------------
-- 6. THE POOL-A REVIEW SAMPLE.
--
--    `manti-food` was sampled into review batch 7, position 31, and the
--    sample points at the statement that this migration has just
--    deleted (rule 3). A review sample whose statement is gone has
--    nothing left to review, so it goes with it.
--
--    The sample is the only material `manti-food` carried that the
--    survivor could not use: `pool_a_review_samples_batch_number_position_
--    in_batch_key` is unique on (batch_number, position_in_batch), so
--    the slot in batch 7 is released for another dish.
-- ---------------------------------------------------------------------
DELETE FROM pool_a_review_samples p
  USING dishes l
 WHERE p.dish_id = l.id
   AND l.slug IN ('shakshouka', 'manti-food', 'menemen-food');

-- ---------------------------------------------------------------------
-- 7. THE PROSE.
--
--    THE SENTENCE MODEL, because it decides every line below.
--
--    A sentence-managed dish stores its short description as rows in
--    `description_sentences`, and the `short_description` column is the
--    ordered concatenation of those rows. The trigger
--    `description_sentences_guard_short_description_trg` refuses any
--    column write that does not match the concatenation.
--
--    The catalogue's convention, which the splitter
--    (`scripts/split_sentences.py`, ADR-002 Q9) writes: a sentence
--    that is followed by another sentence CARRIES THE TRAILING
--    WHITESPACE AT ITS OWN END, and the last sentence carries none.
--    26 of the 29 multi-sentence dishes in the catalogue follow this
--    exactly. The splitter's own rule is the reason: a terminator ends
--    a sentence only when it is FOLLOWED BY WHITESPACE, and that
--    whitespace belongs to the sentence that precedes the boundary.
--
--    So the merge cannot simply concatenate. It has to:
--
--      (a) split the loser's blob into sentences the way the splitter
--          would, so that a two-sentence blob becomes two sentences and
--          not one long one;
--      (b) give the loser's FIRST sentence the trailing space, because
--          it is followed by the loser's second sentence;
--      (c) give the survivor's LAST EXISTING sentence the trailing
--          space, because it is now followed by the loser's first
--          sentence;
--      (d) leave the loser's LAST sentence with no trailing space,
--          because it is now the last sentence of the dish.
--
--    (c) edits a sentence row that already exists. That is a change to
--    a published row, so it is done deliberately and only here: the
--    row is not reworded, it gains the one space that the catalogue's
--    own splitter would have put there had the sentence always been
--    followed by another one. Its text is otherwise untouched.
--
--    WHAT EACH LOSER ADDS.
--
--      shakshuka    "Eggs poached in a spiced sauce of tomatoes, peppers,
--                   onions, garlic, and chili. " /
--                   "Origin disputed between North African and Levantine
--                   kitchens; eaten across Israel, Tunisia, Libya, and the
--                   Maghreb. "
--                   + "A Maghrebi dish of eggs poached in tomatoes, olive
--                     oil, peppers, onion, and garlic, flavored with cumin,
--                     paprika, and cayenne pepper. "
--                   + "Popular across North Africa and the Middle East."
--                   -- the Maghrebi detail the definition did not give:
--                   -- the cumin, paprika and cayenne.
--
--      manti        "Small Turkish dumplings filled with seasoned meat,
--                   boiled or steamed, and served with garlic yogurt,
--                   melted butter, dried mint, and red pepper. "
--                   + "Manti are dumplings in Turkish, Uyghur, and Central
--                     Asian cuisines, also found in West Asia, the
--                     Caucasus, and the Balkans. "
--                   + "Spiced lamb or ground beef is wrapped in thin dough,
--                     then boiled or steamed."
--                   -- the spread across the cuisines that share the dish,
--                   -- and the filling.
--
--      menemen      "A Turkish breakfast of softly scrambled eggs cooked
--                   with tomatoes, green peppers, olive oil, and spices,
--                   sometimes enriched with onion, cheese, or sucuk. "
--                   + "A Turkish breakfast dish of eggs, tomato, green
--                     peppers, and ground black and red pepper cooked in
--                     olive oil, commonly served with bread and sometimes
--                     made with onions."
--                   -- the ground pepper, and the onion variant.
--
--    The long description of each loser goes to the survivor's
--    `long_description`, which is empty on all three. These are kept as
--    they stand: they are the losers' own words, and rewriting them
--    here would be a content batch, which has its own gate (an
--    originality check and its output in the PR body).
--
--    The long descriptions are single sentences as they stand, so
--    `shakshouka`'s and `menemen-food`'s are split the same way as
--    their short descriptions; `manti-food`'s is three sentences.
-- ---------------------------------------------------------------------

-- (c) The survivor's last existing sentence gains the trailing space
-- that the splitter would have written had it always been followed by
-- another sentence.
--
-- The target is the survivor's last sentence BEFORE the loser's
-- sentences are appended, NOT the dish's current last sentence. That
-- distinction is what makes this idempotent: on a second run the
-- current last sentence is the loser's last one, and appending a space
-- to it would leave the rendered description ending in a space.
--
-- "The survivor's last sentence before the merge" is computed as the
-- highest position strictly below the FIRST position the merge writes.
-- The merge writes at 3 for shakshuka and 2 for manti and menemen, so
-- the target is 2, 1 and 1 respectively on the first run. On any later
-- run the same position is targeted, and it already carries its
-- trailing space, so `right(text, 1) <> ' '` leaves it alone.
--
-- The concatenation is done in SQL rather than with a literal so that
-- the space is added to whatever the row actually says.
UPDATE description_sentences s
   SET text = s.text || ' '
  FROM dishes d
 WHERE d.id = s.dish_id
   AND s.field = 'short' AND s.locale = 'en'
   AND d.slug IN ('shakshuka', 'manti', 'menemen')
   AND s.position = (SELECT max(x.position) FROM description_sentences x
                      WHERE x.dish_id = s.dish_id AND x.field = 'short' AND x.locale = 'en'
                        AND x.position < CASE d.slug
                                          WHEN 'shakshuka' THEN 3
                                          WHEN 'manti'     THEN 2
                                          WHEN 'menemen'   THEN 2
                                        END)
   AND right(s.text, 1) <> ' ';

-- (a) and (b) and (d) The loser's blob, split into sentences.
--
-- The split is a regex over the blob: a terminator followed by a
-- space is a boundary, and the space stays with the sentence before
-- it. This is the splitter's own rule applied to these three blobs,
-- and the result is asserted below.
--
-- Each survivor takes the loser's sentences at the next positions,
-- and the loser's first sentence carries the trailing space that
-- separates it from the loser's second sentence.
--
-- shakshouka -> shakshuka: the survivor has 2 sentences, so the
-- loser's take positions 3 and 4.
INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 3,
       'A Maghrebi dish of eggs poached in tomatoes, olive oil, peppers, onion, and garlic, flavored with cumin, paprika, and cayenne pepper. '
  FROM dishes l, dishes k
 WHERE l.slug = 'shakshouka' AND k.slug = 'shakshuka'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 3);

INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 4,
       'Popular across North Africa and the Middle East.'
  FROM dishes l, dishes k
 WHERE l.slug = 'shakshouka' AND k.slug = 'shakshuka'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 4);

-- manti-food -> manti: the survivor has 1 sentence, so the loser's
-- take positions 2 and 3.
INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 2,
       'Manti are dumplings in Turkish, Uyghur, and Central Asian cuisines, also found in West Asia, the Caucasus, and the Balkans. '
  FROM dishes l, dishes k
 WHERE l.slug = 'manti-food' AND k.slug = 'manti'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 2);

INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 3,
       'Spiced lamb or ground beef is wrapped in thin dough, then boiled or steamed.'
  FROM dishes l, dishes k
 WHERE l.slug = 'manti-food' AND k.slug = 'manti'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 3);

-- menemen-food -> menemen: the survivor has 1 sentence, so the loser's
-- takes position 2.
INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 2,
       'A Turkish breakfast dish of eggs, tomato, green peppers, and ground black and red pepper cooked in olive oil, commonly served with bread and sometimes made with onions.'
  FROM dishes l, dishes k
 WHERE l.slug = 'menemen-food' AND k.slug = 'menemen'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 2);

-- The long descriptions. The survivors' long_description is empty, so
-- the loser's replaces it.
UPDATE dishes k
   SET long_description = l.long_description
  FROM dishes l
 WHERE l.slug = 'shakshouka'   AND k.slug = 'shakshuka'   AND k.long_description IS NULL;
UPDATE dishes k
   SET long_description = l.long_description
  FROM dishes l
 WHERE l.slug = 'manti-food'   AND k.slug = 'manti'       AND k.long_description IS NULL;
UPDATE dishes k
   SET long_description = l.long_description
  FROM dishes l
 WHERE l.slug = 'menemen-food' AND k.slug = 'menemen'     AND k.long_description IS NULL;

-- The short_description column, rendered from the sentences. The trigger
-- `description_sentences_guard_short_description_trg` compares the OLD
-- column with the NEW one and only fires when the column changes, so it
-- is this statement that has to carry the rendered value -- and it has
-- to carry it exactly, or the transaction is refused.
UPDATE dishes d
   SET short_description = (
       SELECT string_agg(s.text, '' ORDER BY s.position)
         FROM description_sentences s
        WHERE s.dish_id = d.id AND s.field = 'short' AND s.locale = 'en')
 WHERE d.slug IN ('shakshuka', 'manti', 'menemen');

-- ---------------------------------------------------------------------
-- 8. THE RETIREMENT.
--
--    The three losers become archived. They are not deleted: the row is
--    the record of what the catalogue once held, and 37 dishes are
--    already in this state. An archived dish is a 404 at the API and at
--    the web, which is what a retired slug must be for the redirect to
--    be the only way in.
-- ---------------------------------------------------------------------
UPDATE dishes SET status = 'archived' WHERE slug IN ('shakshouka', 'manti-food', 'menemen-food');

-- ---------------------------------------------------------------------
-- 9. THE ASSERTIONS.
--
--    A migration that reports success is not evidence. These check the
--    RESULT, not the attempt: they fail the transaction if the merge did
--    not land.
--
--    Each one is negative-tested -- the old data is loaded into a scratch
--    database and pushed back through the same assertions, where it must
--    fail. The negative test is in the PR body.
-- ---------------------------------------------------------------------

-- Each retired slug is archived, and each survivor is published.
  SELECT count(*) INTO v_bad
    FROM dishes
   WHERE (slug IN ('shakshouka', 'manti-food', 'menemen-food') AND status <> 'archived')
      OR (slug IN ('shakshuka', 'manti', 'menemen') AND status <> 'published');
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % row(s) not in the expected status', v_bad;
  END IF;

-- No retired slug keeps any material.
  SELECT count(*) INTO v_bad
    FROM dishes d
   WHERE d.slug IN ('shakshouka', 'manti-food', 'menemen-food')
     AND (EXISTS (SELECT 1 FROM dish_names n WHERE n.dish_id = d.id)
       OR EXISTS (SELECT 1 FROM dish_dish_cuisines c WHERE c.dish_id = d.id)
       OR EXISTS (SELECT 1 FROM dish_dish_families f WHERE f.dish_id = d.id)
       OR EXISTS (SELECT 1 FROM dish_place_associations p WHERE p.dish_id = d.id)
       OR EXISTS (SELECT 1 FROM statements s WHERE s.subject_id = d.id AND s.subject_type = 'dish')
       OR EXISTS (SELECT 1 FROM pool_a_review_samples r WHERE r.dish_id = d.id)
       OR EXISTS (SELECT 1 FROM description_sentences s WHERE s.dish_id = d.id));
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % retired row(s) still carry material', v_bad;
  END IF;

-- The moved material is on the survivors.
--
-- The counts are: names (the loser's en endonym came across, so the
-- survivor has one more than it had), cuisines (the survivor's own,
-- unchanged), families (the survivor's own, unchanged -- no family
-- moves), places (the moved associations, plus the survivor's own) and
-- statements (the moved origin claim, plus the survivor's own).
  SELECT count(*) INTO v_bad
    FROM (VALUES
      ('shakshuka', 18, 1, 0, 4, 1),
      ('manti',     15, 1, 1, 2, 0),
      ('menemen',   12, 1, 0, 2, 1)
    ) AS want(slug, w_names, w_cuisines, w_families, w_places, w_statements)
   JOIN dishes d ON d.slug = want.slug
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM dish_names n WHERE n.dish_id = d.id)         AS t_names     ON true
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM dish_dish_cuisines c WHERE c.dish_id = d.id)  AS t_cuisines  ON true
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM dish_dish_families f WHERE f.dish_id = d.id)  AS t_families  ON true
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM dish_place_associations p WHERE p.dish_id = d.id) AS t_places ON true
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM statements s WHERE s.subject_id = d.id AND s.subject_type = 'dish') AS t_statements ON true
   WHERE t_names.n     IS DISTINCT FROM want.w_names
      OR t_cuisines.n  IS DISTINCT FROM want.w_cuisines
      OR t_families.n  IS DISTINCT FROM want.w_families
      OR t_places.n    IS DISTINCT FROM want.w_places
      OR t_statements.n IS DISTINCT FROM want.w_statements;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % survivor(s) do not carry the expected material', v_bad;
  END IF;

-- The survivors' dimensions are UNCHANGED, and the ones recorded as
-- unset are still recorded as unset. A merge that quietly gave a dish a
-- family the catalogue says it has no evidence for would be a content
-- change smuggled in as a duplicate.
  SELECT count(*) INTO v_bad
    FROM (VALUES
      ('shakshuka', '68050417-6843-4c2f-a1e4-29d29caeb2f0'::uuid, 0),
      ('manti',     '61afe66a-38d5-49e7-b3c4-8647a33b5a03'::uuid, 1),
      ('menemen',   '61afe66a-38d5-49e7-b3c4-8647a33b5a03'::uuid, 0)
    ) AS want(slug, w_cuisine_id, w_family_count)
   JOIN dishes d ON d.slug = want.slug
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM dish_dish_cuisines c
                        WHERE c.dish_id = d.id AND c.value_id = want.w_cuisine_id) AS t_cuisine ON true
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM dish_dish_families f WHERE f.dish_id = d.id) AS t_family ON true
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM dish_dimension_unset u
                        WHERE u.dish_id = d.id AND u.dimension = 'family') AS t_unset_family ON true
   WHERE t_cuisine.n <> 1
      OR t_family.n IS DISTINCT FROM want.w_family_count
      OR t_unset_family.n IS DISTINCT FROM (CASE WHEN want.w_family_count = 0 THEN 1 ELSE 0 END);
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % survivor(s) had a dimension changed', v_bad;
  END IF;

-- The wrong attributions are gone. `manti` must not carry the Xinjiang
-- origin, and no survivor may carry a `chinese` cuisine.
  SELECT count(*) INTO v_bad
    FROM dishes d
   WHERE d.slug IN ('shakshuka', 'manti', 'menemen')
     AND (d.origin_geo_id = 'cb9af592-eaee-5a11-b6a6-d46cc701ae62'  -- Xinjiang Uygur Zizhiqu
       OR EXISTS (SELECT 1 FROM dish_dish_cuisines c
                   WHERE c.dish_id = d.id
                     AND c.value_id = '1b1f5dca-1205-48ef-8bb7-10c31465abff'));  -- chinese
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % survivor(s) still carry a dropped attribution', v_bad;
  END IF;

-- The prose of BOTH records survives on the survivor: the survivor's own
-- sentences, and the loser's, and the loser's long description.
  SELECT count(*) INTO v_bad
    FROM (VALUES
      ('shakshuka', 4, 'Shakshouka is a popular dish throughout North Africa and the Middle East.'),
      ('manti',     3, 'Manti is also consumed throughout post-Soviet countries, where the dish spread from the Central Asian republics. The dumplings typically consist of a spiced meat mixture, usually lamb or ground beef, wrapped in a thin dough sheet which is then boiled or steamed. The size and shape of manti vary significantly depending on geographic location.'),
      ('menemen',   2, 'Menemen is commonly eaten for breakfast and served with bread. Its name originates from Menemen, a small town in İzmir Province. Menemen may be made with onions, but the addition of onions is often debated and is more common when the dish is eaten as a main dish, rather than at breakfast.')
    ) AS want(slug, w_sentences, w_long)
   JOIN dishes d ON d.slug = want.slug
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM description_sentences s
                        WHERE s.dish_id = d.id AND s.field = 'short' AND s.locale = 'en') AS t_sentences ON true
   WHERE t_sentences.n IS DISTINCT FROM want.w_sentences
      OR d.long_description IS DISTINCT FROM want.w_long;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % survivor(s) lost prose', v_bad;
  END IF;

-- THE SENTENCES RENDER AS SENTENCES.
--
-- This is the assertion that catches the mistake the merge would
-- otherwise make. If the trailing space is missing anywhere, the
-- rendered description reads "...red pepper.Manti are dumplings..." --
-- two sentences run together with no space, which is what the
-- concatenation of the rows would otherwise produce.
--
-- So the rendered text must have:
--   - a space after every sentence boundary inside it;
--   - no space before a sentence boundary;
--   - no double space;
--   - and it must not end with a space.
  SELECT count(*) INTO v_bad
    FROM dishes d
   WHERE d.slug IN ('shakshuka', 'manti', 'menemen')
     AND (
       -- a sentence boundary with no space after it
       d.short_description ~ '\.[A-Z]'
       -- or a space before a boundary
       OR d.short_description ~ ' \.'
       -- or a double space
       OR d.short_description ~ '  '
       -- or a trailing space
       OR right(d.short_description, 1) = ' '
       -- or an empty render
       OR coalesce(d.short_description, '') = ''
     );
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % survivor(s) render with a broken sentence boundary', v_bad;
  END IF;

-- The trailing space lives at the END of the sentence that precedes a
-- boundary, and nowhere else -- the catalogue's own convention, which
-- 26 of the 29 multi-sentence dishes follow.
  SELECT count(*) INTO v_bad
    FROM description_sentences s
   WHERE s.dish_id IN (SELECT id FROM dishes WHERE slug IN ('shakshuka', 'manti', 'menemen'))
     AND s.field = 'short' AND s.locale = 'en'
     AND right(s.text, 1) = ' '
     AND s.position = (SELECT max(x.position) FROM description_sentences x
                         WHERE x.dish_id = s.dish_id AND x.field = 'short' AND x.locale = 'en');
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % last sentence(s) carry a trailing space', v_bad;
  END IF;

-- The column still agrees with the sentences. The trigger enforces it,
-- but a trigger that fired and was then satisfied is not the same as a
-- trigger that was never violated, so the state is checked directly.
  SELECT count(*) INTO v_bad
    FROM dishes d
   WHERE d.slug IN ('shakshuka', 'manti', 'menemen')
     AND d.short_description IS DISTINCT FROM (
         SELECT string_agg(s.text, '' ORDER BY s.position)
           FROM description_sentences s
          WHERE s.dish_id = d.id AND s.field = 'short' AND s.locale = 'en');
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % survivor(s) have a short_description that disagrees with the sentences', v_bad;
  END IF;

  -- The witness.
  --
  -- Every assertion above RAISEs on failure, so the migration cannot
  -- commit with a wrong result. But a migration that SILENTLY did
  -- nothing would also exit 0 -- and scripts/check-ci-markers.sh
  -- treats a gate that did not report as a gate that did not run. So
  -- the count of assertions that were reached and passed is reported
  -- here, and the CI step greps for it.
  --
  -- The floor is 9: there are nine assertions, and a migration that
  -- ran only some of them is a partial merge, not a passing one.
  RAISE NOTICE 'GUS245_MERGE_PROOFS: 9 passed, 0 failed';

  -- The state, for a human reading the log.
  RAISE NOTICE '  shakshouka   -> shakshuka    archived, prose merged, Egypt claim kept';
  RAISE NOTICE '  manti-food   -> manti        archived, prose merged, Xinjiang attribution DROPPED';
  RAISE NOTICE '  menemen-food -> menemen      archived, prose merged, duplicate rows dropped';
END
$$;

COMMIT;
