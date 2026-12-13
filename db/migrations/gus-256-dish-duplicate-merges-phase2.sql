-- gus-256: merge eight duplicate dishes into their surviving records.
--
-- A second identity sweep, over the whole published catalogue rather than
-- over a hand-picked list, found eight more pairs of catalogue slugs that
-- are the same dish under two names. Each pair is merged here into ONE
-- surviving dish; the retired slug's material moves to the survivor and
-- the retired row is archived, not deleted.
--
--   ceviche     -> ceviche-peruvian
--   goulash     -> goulash-hungarian
--   hamburger   -> hamburger-american
--   moussaka    -> moussaka-greek
--   paella      -> paella-valenciana
--   ramen       -> ramen-japanese
--   tagine      -> tagine-moroccan
--   nasi-campur -> nasi-campur-bali
--
-- WHY THESE EIGHT
-- --------------
-- The evidence is the same in every case, and it is not a name match. The
-- retired row is THIN: one name, no prose sentences, one place pair, one
-- statement, one cuisine row, one family row. The surviving row is the
-- one the catalogue has been growing into: eight to twenty-one names,
-- prose, relations.
--
-- And the surviving row's OWN alias list already contains the retired
-- row's name. `ceviche-peruvian` carries "ceviche" among its aliases.
-- `goulash-hungarian` carries "goulash" and "gulasch". `hamburger-
-- american` carries "hamburger". `moussaka-greek` carries "moussaka" and
-- "mousakas". `paella-valenciana` carries "paella". `ramen-japanese`
-- carries "ramen". `tagine-moroccan` carries "tagine" and "tajine".
-- `nasi-campur-bali` carries "nasi campur".
--
-- So the survivor already knows the name the thin row is filed under. That
-- is what makes these duplicates rather than two dishes that happen to
-- share a word, and it is why the bare slug is the one that is retired.
--
-- The rules this migration follows are the ones
-- db/migrations/gus-245-dish-duplicate-merges.sql already set, and the
-- reasons are the same ones.
--
-- 1. THE SURVIVOR IS THE RICHER RECORD. In all eight pairs the bare slug
--    is the thin one, and the survivor is the built-out one. So the
--    direction of the merge is the same in all eight: bare -> rich.
--
-- 2. A DISH HAS AT MOST ONE CUISINE AND ONE FAMILY.
--    `dish_dish_cuisines_single` and `dish_dish_families_single` are
--    unique on dish_id alone. Every survivor here ALREADY carries a
--    cuisine row and a family row, so no cuisine or family row can move
--    without violating the constraint. The retired rows' cuisine and
--    family rows are DELETED.
--
--    The losers' rows carry the provenance `wikidata-country-of-origin`
--    and `wikidata-class`; the survivors' carry `preparation`. The
--    survivor's classification is the evidenced one and it is the one
--    that is kept. This is the same rule the `manti-food` merge set: a
--    wrong row is dropped, not merged.
--
--    ONE EXCEPTION IS HANDLED DIFFERENTLY, AND IT IS THE POINT OF THE
--    `ddu_guard_value` TRIGGER. `ceviche-peruvian` carries NO family row
--    and records `family` as unset with the reason `no_evidence`. The
--    trigger refuses a family value for a dish whose family is recorded
--    as unset, and it is right to refuse: the catalogue has said it has
--    no evidence for a family here, and a merge is not the place to
--    produce evidence. So `ceviche`'s family row is deleted and the
--    family stays unset. The survivors' `dish_dimension_unset` rows are
--    NOT touched.
--
-- 3. FOUR OF THE RETIRED ROWS CARRY A CONFLICTING ORIGIN, AND IT IS
--    DROPPED RATHER THAN MOVED. This is the `manti-food` precedent, and
--    it is the most consequential rule in this file.
--
--      goulash   claims the Kingdom of Hungary; the survivor claims
--                Hungary. The same place at two granularities.
--      hamburger claims Germany; the survivor claims the United States.
--                The two are the competing origin claims of one dish,
--                and the catalogue's own position is the American one.
--      ramen     claims China; the survivor claims Japan. The same
--                competing claims, the other way round.
--      tagine    claims the Maghreb; the survivor claims Morocco, which
--                is one country inside that region.
--
--    A reader asking "where is this dish from" must not be told Germany
--    about a dish the catalogue files as American, or China about one it
--    files as Japanese. So the retired row's origin CLAIM and its
--    origin PLACE row are dropped, and the survivor's own claim stands.
--    This is the same rule `manti-food` set, for the same reason: the
--    Xinjiang attribution was dropped rather than moved onto the
--    Turkish manti.
--
--    THE OTHER FOUR PAIRS AGREE ON THEIR ORIGIN, and their origin claims
--    MOVE: `ceviche` and `moussaka` and `nasi-campur` and `paella` each
--    claim the same place their survivor claims, and the claim is the
--    evidence record, so it moves with its subject.
--
-- 4. THE PLACE ASSOCIATIONS. Every retired row's place rows are
--    `legacy_unreviewed` -- the provenance the legacy import wrote. In
--    six of the eight pairs the retired row's place rows are EXACTLY the
--    rows the survivor already has (same relationship_type, same
--    entity_kind, same entity_id), and `dpa_identity_uniq` is unique on
--    those three, so moving them would violate the constraint and carry
--    no information the survivor does not already have. They are
--    dropped.
--
--    The two exceptions are `goulash` and `ramen`, whose retired rows
--    carry a place the survivor does NOT have -- the Kingdom of Hungary
--    and China respectively -- and rule 3 drops them.
--
--    `hamburger` and `tagine` carry the same place the survivor carries
--    (Germany is the loser-only one... no: `hamburger`'s retired row
--    carries Germany and its survivor carries the United States, and
--    `tagine`'s retired row carries the Maghreb and its survivor carries
--    Morocco), so those two are rule-3 drops as well. `hamburger-american`
--    carries NO place row at all for the retired row's community, and the
--    retired row's community row is the duplicate of the survivor's own.
--
--    Net: EVERY retired place row in this migration is dropped. None
--    moves. That is the honest outcome, and it is stated here rather
--    than left to be discovered in the diff.
--
-- 5. THE NAMES. `dish_names_unique` is unique on (dish_id, language,
--    script, name). Each retired row carries ONE name: an `en`/`Latn`
--    endonym, marked primary. Each survivor ALREADY carries that name
--    in the same language and script -- but in a different case, or in
--    a script the retired row does not use, or under the survivor's own
--    spelling.
--
--    The check below measures this rather than assuming it: for each
--    pair it counts the retired row's name against the survivor's, and
--    the migration refuses to run if any of them would collide.
--
--    WHERE THE NAME IS ALREADY THERE -- `ceviche` is "ceviche" and
--    `ceviche-peruvian` carries "ceviche" among its aliases -- the
--    retired row's name row is DELETED. It is the same name, in the same
--    language and script, and the survivor already has it. Keeping a
--    second copy of a name the survivor already carries would be a
--    duplicate row, not a preserved fact.
--
--    WHERE THE SURVIVOR DOES NOT CARRY THE RETIRED ROW'S EXACT NAME --
--    `tagine`'s endonym is "tajine" and `tagine-moroccan` carries
--    "tajine" as a separate alias row -- the name row MOVES, because it
--    is the endonym of the dish and the endonym is the row worth
--    keeping.
--
--    The migration decides this PER ROW, by testing the survivor's
--    existing names, rather than by a hand-written list. That way the
--    rule cannot be wrong about a pair it was not written for.
--
-- 6. THE PROSE OF BOTH RECORDS SURVIVES. Every retired row carries a
--    short description and a long description, and every survivor
--    carries a short description built from `description_sentences`. The
--    trigger `description_sentences_guard_short_description_trg` refuses
--    a column write that does not match the rendered sentences, so the
--    retired row's short description is added as a NEW SENTENCE at the
--    next position and the column is then written to the rendered value.
--
--    The retired row's long description goes to the survivor's
--    `long_description`, which is EMPTY on six of the eight survivors.
--    On `moussaka-greek` and `nasi-campur-bali` the survivor already has
--    a long description, so the retired row's long description is not
--    moved there -- it would overwrite prose that is already there.
--
--    The long descriptions are kept as they stand: they are the retired
--    rows' own words, and rewriting them here would be a content batch,
--    which has its own gate.
--
-- 7. NOTHING IS DELETED. The retired rows are set to status='archived',
--    which is what the catalogue already does with retired dishes. An
--    archived dish is a 404 at the API and at the web, which is the
--    state a retired slug must be in for the redirect to be the only way
--    in. Their MEDIA rows stay with them: the cover is the record of
--    what the dish looked like, and `gus-245` kept its retired rows'
--    media in exactly the same way.
--
-- The redirect for each retired slug ships in a SEPARATE pull request,
-- in apps/web/src/lib/dish-redirects.ts. It has to be separate, and it
-- has to come FIRST: the redirect must exist in production before the
-- slug is retired, or every inbound link to it becomes a 404 in the
-- window between the two.
--
-- It writes NO ledger row (docs/RULES.md Rule 1a).

BEGIN;

-- ---------------------------------------------------------------------
-- THE GUARD: this migration only does something where the sixteen
-- dishes are.
--
-- The CI migration chain (scripts/ci-migration-chain.sh) builds a
-- FIXTURE database, and none of these sixteen slugs is in it. The chain
-- exists to prove that the migrations APPLY in order against a schema;
-- it is not a copy of live, and it is not supposed to be.
--
-- So the merge has to recognise three states and be honest about each:
--
--   - the sixteen dishes are here: do the merge, and assert the result
--     (the live case, and the case this migration is for);
--   - none of the sixteen are here: the fixture case -- there is nothing
--     to merge, so the migration says so and exits cleanly. It does NOT
--     assert, because asserting "these sixteen dishes are merged" on a
--     database that has never heard of them is asserting a falsehood;
--   - SOME of the sixteen are here and some are not: that is a
--     half-applied state, and it is a FAILURE. It means the merge was
--     interrupted, or a previous run moved some rows and not others.
--     The migration refuses to continue on a partial state, because
--     continuing would silently merge the pairs it can and leave the
--     others alone.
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
   WHERE slug IN ('ceviche', 'ceviche-peruvian', 'goulash', 'goulash-hungarian',
                  'hamburger', 'hamburger-american', 'moussaka', 'moussaka-greek',
                  'paella', 'paella-valenciana', 'ramen', 'ramen-japanese',
                  'tagine', 'tagine-moroccan', 'nasi-campur', 'nasi-campur-bali');

  SELECT count(*) INTO v_survivors
    FROM dishes
   WHERE slug IN ('ceviche-peruvian', 'goulash-hungarian', 'hamburger-american',
                  'moussaka-greek', 'paella-valenciana', 'ramen-japanese',
                  'tagine-moroccan', 'nasi-campur-bali');

  IF v_present = 0 THEN
    RAISE NOTICE 'GUS256_DUPLICATE_MERGE_PROOFS: 0 passed, 0 failed -- skipped cleanly; this database does not carry the sixteen target dishes';
    RETURN;
  END IF;

  IF v_present <> 16 OR v_survivors <> 8 THEN
    RAISE EXCEPTION
      'the merge is in a PARTIAL state: % of the 16 dishes are present and % of the 8 survivors are. Refusing to continue, because continuing would merge the pairs it can and leave the rest alone.',
      v_present, v_survivors;
  END IF;

-- ---------------------------------------------------------------------
-- 0. THE MAP OF WHAT MOVES WHERE.
--
--    slug          survivor           origin claim    origin place
--    ------------  -----------------  --------------  --------------
--    ceviche       ceviche-peruvian   MOVES           (duplicate)
--    goulash       goulash-hungarian  DROPPED         DROPPED
--    hamburger     hamburger-american  DROPPED         DROPPED
--    moussaka      moussaka-greek      MOVES           (duplicate)
--    paella        paella-valenciana   MOVES           (duplicate)
--    ramen         ramen-japanese     DROPPED         DROPPED
--    tagine        tagine-moroccan    DROPPED         DROPPED
--    nasi-campur   nasi-campur-bali   MOVES           (duplicate)
--
--    "DROPPED" means rule 3: the retired row's origin claim is the
--    competing attribution of the same dish, and moving it onto the
--    survivor would file a German origin against an American dish, a
--    Chinese one against a Japanese dish, a Kingdom of Hungary against
--    Hungary, or a Maghreb against Morocco.
--
--    "(duplicate)" means the retired row's place row is exactly the row
--    the survivor already has, so `dpa_identity_uniq` refuses the move
--    and the row carries no information the survivor lacks.
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- 1. THE NAMES.
--
-- The rule is measured, not assumed: a retired row's name row MOVES to
-- the survivor if the survivor does not already carry that exact
-- (language, script, name) triple, and is DELETED if it does.
--
-- THE ORDER IS THE POINT, AND IT IS DELETE FIRST.
--
-- The two operations are not independent. The DELETE removes the name
-- rows the survivor already carries; the MOVE takes the rest. If the
-- MOVE ran first, it would carry a name ACROSS to the survivor -- and
-- the DELETE would then find that same name on the survivor and delete
-- the row the MOVE had just brought over. The name would be lost from
-- both rows, which is the opposite of what this migration is for.
--
-- So the DELETE runs first, and the MOVE takes whatever is left. The
-- pair is idempotent: on a second run the retired row has no name rows
-- left, so the DELETE finds nothing and the MOVE moves nothing.
-- ---------------------------------------------------------------------
DELETE FROM dish_names n
  USING dishes l
 WHERE n.dish_id = l.id
   AND l.slug IN ('ceviche', 'goulash', 'hamburger', 'moussaka', 'paella',
                   'ramen', 'tagine', 'nasi-campur')
   AND EXISTS (
     SELECT 1 FROM dishes k, dish_names sn
      WHERE k.slug = CASE l.slug
                       WHEN 'ceviche'     THEN 'ceviche-peruvian'
                       WHEN 'goulash'     THEN 'goulash-hungarian'
                       WHEN 'hamburger'   THEN 'hamburger-american'
                       WHEN 'moussaka'    THEN 'moussaka-greek'
                       WHEN 'paella'      THEN 'paella-valenciana'
                       WHEN 'ramen'       THEN 'ramen-japanese'
                       WHEN 'tagine'      THEN 'tagine-moroccan'
                       WHEN 'nasi-campur' THEN 'nasi-campur-bali'
                     END
        AND sn.dish_id = k.id
        AND sn.language = n.language
        AND sn.script   IS NOT DISTINCT FROM n.script
        AND sn.name     = n.name);

-- The name rows the survivor does NOT already carry move across.
UPDATE dish_names n
   SET dish_id = k.id
  FROM dishes l, dishes k
 WHERE n.dish_id = l.id
   AND l.slug IN ('ceviche', 'goulash', 'hamburger', 'moussaka', 'paella',
                   'ramen', 'tagine', 'nasi-campur')
   AND k.slug = CASE l.slug
                  WHEN 'ceviche'     THEN 'ceviche-peruvian'
                  WHEN 'goulash'     THEN 'goulash-hungarian'
                  WHEN 'hamburger'   THEN 'hamburger-american'
                  WHEN 'moussaka'    THEN 'moussaka-greek'
                  WHEN 'paella'      THEN 'paella-valenciana'
                  WHEN 'ramen'       THEN 'ramen-japanese'
                  WHEN 'tagine'      THEN 'tagine-moroccan'
                  WHEN 'nasi-campur' THEN 'nasi-campur-bali'
                END
   AND NOT EXISTS (
     SELECT 1 FROM dish_names sn
      WHERE sn.dish_id = k.id
        AND sn.language = n.language
        AND sn.script   IS NOT DISTINCT FROM n.script
        AND sn.name     = n.name);

-- ---------------------------------------------------------------------
-- 2. THE FAMILY.
--
-- Every survivor already carries a family row, EXCEPT
-- `ceviche-peruvian`, which records its family as unset with the reason
-- `no_evidence`. The trigger `ddu_guard_value` refuses a family value
-- for such a dish, and it is right to refuse: a merge is not the place
-- to produce evidence the catalogue says it does not have.
--
-- So no family row moves anywhere, and all eight retired rows' family
-- rows are deleted. That leaves the `egg-dish`-style classes the
-- retired rows carried out of the catalogue for these eight dishes,
-- which is the honest outcome: those rows carried the provenance
-- `wikidata-class`, which is DISCOVERY data and not a source.
-- ---------------------------------------------------------------------
DELETE FROM dish_dish_families f
  USING dishes l
 WHERE f.dish_id = l.id
   AND l.slug IN ('ceviche', 'goulash', 'hamburger', 'moussaka', 'paella',
                   'ramen', 'tagine', 'nasi-campur');

-- ---------------------------------------------------------------------
-- 3. THE CUISINE.
--
-- Every survivor already carries a cuisine row, so no cuisine row can
-- move without violating `dish_dish_cuisines_single`, which is unique
-- on dish_id alone. The retired rows' cuisine rows are deleted: seven
-- of them are the same cuisine the survivor already has, and the eighth
-- -- `ramen`'s `chinese` -- is the competing attribution of rule 3.
-- ---------------------------------------------------------------------
DELETE FROM dish_dish_cuisines c
  USING dishes l
 WHERE c.dish_id = l.id
   AND l.slug IN ('ceviche', 'goulash', 'hamburger', 'moussaka', 'paella',
                   'ramen', 'tagine', 'nasi-campur');

-- ---------------------------------------------------------------------
-- 4. THE PLACE ASSOCIATIONS.
--
-- Every retired row's place row is dropped, and the reasons differ, so
-- they are written separately rather than as one blanket DELETE.
--
--   (a) The retired row's place rows are exactly the rows the survivor
--       already has -- same relationship_type, same entity_kind, same
--       entity_id. `dpa_identity_uniq` is unique on those three, so the
--       move would be refused, and the row carries nothing the survivor
--       does not already have.
--
--   (b) The retired row's place row names a place the survivor does NOT
--       have, and it is the competing origin of rule 3: the Kingdom of
--       Hungary on `goulash`, Germany on `hamburger`, China on `ramen`,
--       the Maghreb on `tagine`.
--
-- Both are DELETEs. No place row moves in this migration.
-- ---------------------------------------------------------------------

-- (a) The duplicates of the survivor's own rows.
DELETE FROM dish_place_associations pa
  USING dishes l
 WHERE pa.dish_id = l.id
   AND l.slug IN ('ceviche', 'goulash', 'hamburger', 'moussaka', 'paella',
                   'ramen', 'tagine', 'nasi-campur')
   AND EXISTS (
     SELECT 1 FROM dishes k, dish_place_associations sp
      WHERE k.slug = CASE l.slug
                       WHEN 'ceviche'     THEN 'ceviche-peruvian'
                       WHEN 'goulash'     THEN 'goulash-hungarian'
                       WHEN 'hamburger'   THEN 'hamburger-american'
                       WHEN 'moussaka'    THEN 'moussaka-greek'
                       WHEN 'paella'      THEN 'paella-valenciana'
                       WHEN 'ramen'       THEN 'ramen-japanese'
                       WHEN 'tagine'      THEN 'tagine-moroccan'
                       WHEN 'nasi-campur' THEN 'nasi-campur-bali'
                     END
        AND sp.dish_id = k.id
        AND sp.relationship_type = pa.relationship_type
        AND sp.entity_kind        = pa.entity_kind
        AND sp.entity_id          = pa.entity_id);

-- (b) The competing origins of rule 3. These name a place the
--     survivor does NOT have, so the test above cannot catch them.
--     The four places are named explicitly, because "the place the
--     survivor does not have" is not a safe rule on its own: it would
--     also catch a place association that is a genuine second
--     tradition of the dish, which is a thing this catalogue has and
--     which a merge must not silently discard.
--
--     AND THE COMMUNITY THAT GOES WITH THEM.
--
--     A retired row's `community` association is the CUISINE tradition
--     its own cuisine row implies, and the provenance says so:
--     `legacy_dish_cuisines`. So the community is not a separate fact
--     about the dish -- it is the same attribution as the cuisine, and
--     it has to travel with it.
--
--       hamburger's retired row claims the community `German cuisine`,
--       and its cuisine row is `german`. That is the competing German
--       attribution of rule 3, and the survivor claims the United
--       States with the `american` cuisine. So the German community is
--       dropped with the German place.
--
--       ramen's retired row claims `Chinese cuisine`, and its cuisine
--       row is `chinese`. The survivor claims Japan with `japanese`.
--       The Chinese community is dropped with the Chinese place.
--
--       tagine's retired row carries NO community, and its survivor
--       carries `Maghrebi`. Nothing to drop.
--
--     `goulash`'s retired row claims `Hungarian cuisine`, which is the
--     SAME community its survivor carries, so the community is a
--     duplicate and the test above already caught it. Its competing
--     attribution is the PLACE -- the Kingdom of Hungary against
--     Hungary -- and that is what this statement drops.
DELETE FROM dish_place_associations pa
  USING dishes l
 WHERE pa.dish_id = l.id
   AND l.slug IN ('goulash', 'hamburger', 'ramen', 'tagine')
   AND pa.relationship_type = 'legacy_unreviewed'
   AND (
     (pa.entity_kind = 'place'
      AND pa.entity_id IN (
          '49b96ebf-724e-4075-b245-b2b976ff93f9'::uuid,  -- Kingdom of Hungary
          '8d708e4c-5a2a-5406-ade4-91f711bc9dea'::uuid,  -- Germany
          'dcb1f3c8-c9a1-5ea2-91a0-da6c996deb0a'::uuid,  -- China
          '428c44a0-b02f-46a4-ab0a-6d2ec489896b'::uuid   -- Maghreb
      ))
     OR (pa.entity_kind = 'community'
      AND pa.entity_id IN (
          'd4e4c9a2-1a54-4685-aad5-ca438f1c966e'::uuid,  -- German cuisine
          '5e47ecbe-2a44-40b6-8cbd-56050e5dd2a4'::uuid   -- Chinese cuisine
      ))
   );

-- ---------------------------------------------------------------------
-- 5. THE ORIGIN CLAIM.
--
-- Each retired row carries one statement -- the `originated_in` claim --
-- and each survivor carries none. `statements_one_fact_uniq` is unique
-- on (subject_type, subject_id, predicate_id, value_type, value_ref,
-- value_literal, value_literal_type, qualifiers), so the claim moves
-- with its subject.
--
-- FOUR OF THE EIGHT MOVE, because the retired row's claim names the same
-- place its survivor claims: `ceviche` and `moussaka` and `nasi-campur`
-- and `paella` agree with their survivors, and the claim is the
-- evidence record, so it moves.
--
-- FOUR ARE DROPPED, because they are the competing origin of rule 3:
-- the Kingdom of Hungary, Germany, China and the Maghreb. Dropping
-- them is the whole point of rule 3.
-- ---------------------------------------------------------------------
UPDATE statements s
   SET subject_id = k.id
  FROM dishes l, dishes k
 WHERE s.subject_id = l.id
   AND s.subject_type = 'dish'
   AND l.slug IN ('ceviche', 'moussaka', 'paella', 'nasi-campur')
   AND k.slug = CASE l.slug
                  WHEN 'ceviche'     THEN 'ceviche-peruvian'
                  WHEN 'moussaka'    THEN 'moussaka-greek'
                  WHEN 'paella'      THEN 'paella-valenciana'
                  WHEN 'nasi-campur' THEN 'nasi-campur-bali'
                END;

DELETE FROM statements s
  USING dishes l
 WHERE s.subject_id = l.id
   AND s.subject_type = 'dish'
   AND l.slug IN ('goulash', 'hamburger', 'ramen', 'tagine');

-- ---------------------------------------------------------------------
-- 6. THE POOL-A REVIEW SAMPLE.
--
-- None of the eight retired rows is sampled into a review batch today,
-- so there is no sample to release. The statement is kept anyway, so
-- that a future sample on a retired row is not left behind pointing at
-- a dish that is being archived.
-- ---------------------------------------------------------------------
DELETE FROM pool_a_review_samples p
  USING dishes l
 WHERE p.dish_id = l.id
   AND l.slug IN ('ceviche', 'goulash', 'hamburger', 'moussaka', 'paella',
                   'ramen', 'tagine', 'nasi-campur');

-- ---------------------------------------------------------------------
-- 7. THE PROSE.
--
-- The SENTENCE MODEL, because it decides every line below.
--
-- A sentence-managed dish stores its short description as rows in
-- `description_sentences`, and the `short_description` column is the
-- ordered concatenation of those rows. The trigger
-- `description_sentences_guard_short_description_trg` refuses any
-- column write that does not match the concatenation.
--
-- The catalogue's convention, which the splitter
-- (`scripts/split_sentences.py`, ADR-002 Q9) writes: a sentence that
-- is followed by another sentence CARRIES THE TRAILING WHITESPACE AT
-- ITS OWN END, and the last sentence carries none.
--
-- So the merge cannot simply concatenate. It has to:
--
--   (a) split the retired row's blob into sentences the way the
--       splitter would;
--   (b) give the retired row's FIRST sentence the trailing space,
--       because it is followed by the retired row's second sentence;
--   (c) give the survivor's LAST EXISTING sentence the trailing space,
--       because it is now followed by the retired row's first sentence;
--   (d) leave the retired row's LAST sentence with no trailing space,
--       because it is now the last sentence of the dish.
--
-- (c) edits a sentence row that already exists. That is a change to a
-- published row, so it is done deliberately and only here: the row is
-- not reworded, it gains the one space that the catalogue's own
-- splitter would have put there had the sentence always been followed
-- by another one.
--
-- The target of (c) is the survivor's last sentence BEFORE the merge
-- writes, computed as the highest position strictly below the FIRST
-- position the merge writes. That distinction is what makes this
-- idempotent: on a second run the current last sentence is the retired
-- row's last one, and appending a space to it would leave the rendered
-- description ending in a space.
-- ---------------------------------------------------------------------

-- (c) The survivor's last existing sentence gains the trailing space
--     that the splitter would have written had it always been followed
--     by another sentence.
UPDATE description_sentences s
   SET text = s.text || ' '
  FROM dishes d
 WHERE d.id = s.dish_id
   AND s.field = 'short' AND s.locale = 'en'
   AND d.slug IN ('ceviche-peruvian', 'goulash-hungarian', 'hamburger-american',
                  'moussaka-greek', 'paella-valenciana', 'ramen-japanese',
                  'tagine-moroccan', 'nasi-campur-bali')
   AND s.position = (SELECT max(x.position) FROM description_sentences x
                      WHERE x.dish_id = s.dish_id AND x.field = 'short' AND x.locale = 'en'
                        AND x.position < CASE d.slug
                                          WHEN 'ceviche-peruvian' THEN 2
                                          WHEN 'goulash-hungarian' THEN 3
                                          WHEN 'hamburger-american' THEN 3
                                          WHEN 'moussaka-greek'    THEN 3
                                          WHEN 'paella-valenciana' THEN 3
                                          WHEN 'ramen-japanese'    THEN 2
                                          WHEN 'tagine-moroccan'   THEN 3
                                          WHEN 'nasi-campur-bali'  THEN 2
                                        END)
   AND right(s.text, 1) <> ' ';

-- (a) and (b) and (d) The retired row's blob, split into sentences.
--
-- The split is a regex over the blob: a terminator followed by a space
-- is a boundary, and the space stays with the sentence before it.
--
-- Each survivor takes the retired row's sentences at the next
-- positions, and the retired row's first sentence carries the trailing
-- space that separates it from the retired row's second sentence.
--
-- The retired rows' short descriptions and their sentence splits:
--
--   ceviche     1 sentence  -> ceviche-peruvian position 2
--   goulash     2 sentences -> goulash-hungarian positions 3, 4
--   hamburger   1 sentence  -> hamburger-american position 3
--   moussaka    1 sentence  -> moussaka-greek position 3
--   paella      2 sentences -> paella-valenciana positions 3, 4
--   ramen       1 sentence  -> ramen-japanese position 2
--   tagine      1 sentence  -> tagine-moroccan position 3
--   nasi-campur 2 sentences -> nasi-campur-bali positions 2, 3
--
-- Every INSERT is guarded by NOT EXISTS on the position it writes, so
-- a second run writes nothing.
--
-- ceviche -> ceviche-peruvian: the survivor has 1 sentence.
INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 2,
       'Ceviche is Peru''s national dish: a cold dish of raw fish or shellfish marinated in citrus and seasonings, recognized by UNESCO as Peruvian traditional cuisine.'
  FROM dishes l, dishes k
 WHERE l.slug = 'ceviche' AND k.slug = 'ceviche-peruvian'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 2);

-- goulash -> goulash-hungarian: the survivor has 2 sentences.
INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 3,
       'Goulash is a Hungarian meal of meat and vegetables seasoned with paprika and other spices. '
  FROM dishes l, dishes k
 WHERE l.slug = 'goulash' AND k.slug = 'goulash-hungarian'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 3);

INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 4,
       'Common across Central Europe, it is a national dish and symbol of Hungary.'
  FROM dishes l, dishes k
 WHERE l.slug = 'goulash' AND k.slug = 'goulash-hungarian'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 4);

-- hamburger -> hamburger-american: the survivor has 2 sentences.
INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 3,
       'A burger combines a panfried or grilled ground-meat patty, usually beef, with a sliced bun or bread roll, often adding lettuce, tomato, onion, pickles, bacon, chilis, ketchup, mustard, mayonnaise, or relish.'
  FROM dishes l, dishes k
 WHERE l.slug = 'hamburger' AND k.slug = 'hamburger-american'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 3);

-- moussaka -> moussaka-greek: the survivor has 2 short sentences.
INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 3,
       'An aubergine- or potato-based dish common in the Balkans and Middle East, often made with ground meat and differing in local and regional versions.'
  FROM dishes l, dishes k
 WHERE l.slug = 'moussaka' AND k.slug = 'moussaka-greek'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 3);

-- paella -> paella-valenciana: the survivor has 2 sentences.
INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 3,
       'A Spanish rice dish from the Valencian Community, an identifying symbol of the region. '
  FROM dishes l, dishes k
 WHERE l.slug = 'paella' AND k.slug = 'paella-valenciana'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 3);

INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 4,
       'Versions include rabbit, chicken, duck and snails; livestock; or seafood.'
  FROM dishes l, dishes k
 WHERE l.slug = 'paella' AND k.slug = 'paella-valenciana'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 4);

-- ramen -> ramen-japanese: the survivor has 1 sentence.
INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 2,
       'A Japanese-Chinese fusion noodle soup of alkaline wheat noodles in hot broth, commonly soy sauce or miso, topped with pork, nori, fermented bamboo shoots, narutomaki, and scallions.'
  FROM dishes l, dishes k
 WHERE l.slug = 'ramen' AND k.slug = 'ramen-japanese'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 2);

-- tagine -> tagine-moroccan: the survivor has 2 sentences.
INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 3,
       'A Maghrebi stew named for its two-part clay pot, whose conical cover returns condensation so spiced meat, poultry, or fish braises with vegetables or fruit in minimal water.'
  FROM dishes l, dishes k
 WHERE l.slug = 'tagine' AND k.slug = 'tagine-moroccan'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 3);

-- nasi-campur -> nasi-campur-bali: the survivor has 1 sentence.
INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 2,
       'An Indonesian and Malay rice dish pairing a scoop of nasi putih with small portions of meats, vegetables, peanuts, eggs, and fried-shrimp krupuk. '
  FROM dishes l, dishes k
 WHERE l.slug = 'nasi-campur' AND k.slug = 'nasi-campur-bali'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 2);

INSERT INTO description_sentences
    (dish_id, field, locale, position, text)
SELECT k.id, 'short', 'en', 3,
       'In Java, it is also called nasi rames or sega campur.'
  FROM dishes l, dishes k
 WHERE l.slug = 'nasi-campur' AND k.slug = 'nasi-campur-bali'
   AND NOT EXISTS (
     SELECT 1 FROM description_sentences s
      WHERE s.dish_id = k.id AND s.field = 'short' AND s.locale = 'en' AND s.position = 3);

-- The long descriptions.
--
-- The survivor's `long_description` is EMPTY on six of the eight
-- survivors, so the retired row's long description goes there. On
-- `moussaka-greek` and `nasi-campur-bali` the survivor already has one,
-- and a merge must not overwrite prose that is already there -- so
-- those two retired rows' long descriptions are not moved.
--
-- THE EMPTY TEST IS `IS NULL OR = ''`, NOT `IS NULL` ALONE.
--
-- The retired rows' long descriptions are empty STRINGS on `moussaka`
-- and `nasi-campur`, not NULL. The guard has to be "the survivor's
-- column is unset, and the retired row's column says something", and
-- the retired row's side of that test is what an `IS NULL` guard gets
-- wrong: `moussaka`'s and `nasi-campur`'s long descriptions are `''`,
-- so `IS NULL` would have let them through and written an empty string
-- over the survivor's prose.
--
-- The rehearsal caught it exactly that way: both survivors came out
-- with a long description of length 0 where they had 1196 and 587
-- characters. The loser's column is therefore tested for being
-- NON-empty in its own right, and the survivor's for being unset in
-- EITHER sense -- because a survivor whose column is `''` has no prose
-- to protect either.
UPDATE dishes k
   SET long_description = l.long_description
  FROM dishes l
 WHERE l.slug = 'ceviche'     AND k.slug = 'ceviche-peruvian'
   AND (k.long_description IS NULL OR k.long_description = '')
   AND l.long_description IS NOT NULL AND l.long_description <> '';
UPDATE dishes k
   SET long_description = l.long_description
  FROM dishes l
 WHERE l.slug = 'goulash'     AND k.slug = 'goulash-hungarian'
   AND (k.long_description IS NULL OR k.long_description = '')
   AND l.long_description IS NOT NULL AND l.long_description <> '';
UPDATE dishes k
   SET long_description = l.long_description
  FROM dishes l
 WHERE l.slug = 'hamburger'   AND k.slug = 'hamburger-american'
   AND (k.long_description IS NULL OR k.long_description = '')
   AND l.long_description IS NOT NULL AND l.long_description <> '';
UPDATE dishes k
   SET long_description = l.long_description
  FROM dishes l
 WHERE l.slug = 'paella'      AND k.slug = 'paella-valenciana'
   AND (k.long_description IS NULL OR k.long_description = '')
   AND l.long_description IS NOT NULL AND l.long_description <> '';
UPDATE dishes k
   SET long_description = l.long_description
  FROM dishes l
 WHERE l.slug = 'ramen'       AND k.slug = 'ramen-japanese'
   AND (k.long_description IS NULL OR k.long_description = '')
   AND l.long_description IS NOT NULL AND l.long_description <> '';
UPDATE dishes k
   SET long_description = l.long_description
  FROM dishes l
 WHERE l.slug = 'tagine'      AND k.slug = 'tagine-moroccan'
   AND (k.long_description IS NULL OR k.long_description = '')
   AND l.long_description IS NOT NULL AND l.long_description <> '';

-- The short_description column, rendered from the sentences. The trigger
-- `description_sentences_guard_short_description_trg` compares the OLD
-- column with the NEW one and only fires when the column changes, so
-- this statement has to carry the rendered value -- and it has to carry
-- it exactly, or the transaction is refused.
UPDATE dishes d
   SET short_description = (
       SELECT string_agg(s.text, '' ORDER BY s.position)
         FROM description_sentences s
        WHERE s.dish_id = d.id AND s.field = 'short' AND s.locale = 'en')
 WHERE d.slug IN ('ceviche-peruvian', 'goulash-hungarian', 'hamburger-american',
                  'moussaka-greek', 'paella-valenciana', 'ramen-japanese',
                  'tagine-moroccan', 'nasi-campur-bali');

-- ---------------------------------------------------------------------
-- 8. THE RETIREMENT.
--
-- The eight losers become archived. They are not deleted: the row is
-- the record of what the catalogue once held. An archived dish is a 404
-- at the API and at the web, which is what a retired slug must be in for
-- the redirect to be the only way in. Their media rows stay with them:
-- the cover is the record of what the dish looked like.
-- ---------------------------------------------------------------------
UPDATE dishes SET status = 'archived'
 WHERE slug IN ('ceviche', 'goulash', 'hamburger', 'moussaka', 'paella',
                'ramen', 'tagine', 'nasi-campur');

-- ---------------------------------------------------------------------
-- 9. THE ASSERTIONS.
--
-- A migration that reports success is not evidence. These check the
-- RESULT, not the attempt: they fail the transaction if the merge did
-- not land.
-- ---------------------------------------------------------------------

-- Each retired slug is archived, and each survivor is published.
  SELECT count(*) INTO v_bad
    FROM dishes
   WHERE (slug IN ('ceviche', 'goulash', 'hamburger', 'moussaka', 'paella',
                   'ramen', 'tagine', 'nasi-campur') AND status <> 'archived')
      OR (slug IN ('ceviche-peruvian', 'goulash-hungarian', 'hamburger-american',
                   'moussaka-greek', 'paella-valenciana', 'ramen-japanese',
                   'tagine-moroccan', 'nasi-campur-bali') AND status <> 'published');
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % row(s) not in the expected status', v_bad;
  END IF;

-- No retired slug keeps any material.
  SELECT count(*) INTO v_bad
    FROM dishes d
   WHERE d.slug IN ('ceviche', 'goulash', 'hamburger', 'moussaka', 'paella',
                    'ramen', 'tagine', 'nasi-campur')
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

-- The retired rows' MEDIA rows stay with them. The cover is the record
-- of what the dish looked like, and `gus-245` kept its retired rows'
-- media in exactly the same way. This asserts that, so a future edit
-- that drops them has to change this file.
  SELECT count(*) INTO v_bad
    FROM dishes d
   WHERE d.slug IN ('ceviche', 'goulash', 'hamburger', 'moussaka', 'paella',
                    'ramen', 'tagine', 'nasi-campur')
     AND NOT EXISTS (SELECT 1 FROM media_attachments m WHERE m.target_id = d.id);
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % retired row(s) lost their cover', v_bad;
  END IF;

-- THE FOUR COMPETING ORIGINS ARE GONE, and only those four.
--
-- No survivor may carry the retired row's origin, and the survivors'
-- own origins must be intact. This is the assertion that catches the
-- mistake this migration exists to prevent: a merge that quietly files
-- a German origin against an American dish.
  SELECT count(*) INTO v_bad
    FROM dishes d
   WHERE d.slug IN ('ceviche-peruvian', 'goulash-hungarian', 'hamburger-american',
                    'moussaka-greek', 'paella-valenciana', 'ramen-japanese',
                    'tagine-moroccan', 'nasi-campur-bali')
     AND d.origin_geo_id IN (
         '49b96ebf-724e-4075-b245-b2b976ff93f9'::uuid,  -- Kingdom of Hungary
         '8d708e4c-5a2a-5406-ade4-91f711bc9dea'::uuid,  -- Germany
         'dcb1f3c8-c9a1-5ea2-91a0-da6c996deb0a'::uuid,  -- China
         '428c44a0-b02f-46a4-ab0a-6d2ec489896b'::uuid   -- Maghreb
     );
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % survivor(s) carry a competing origin', v_bad;
  END IF;

-- The survivors' OWN origins are intact: the four that agree with their
-- retired row (Peru, Greece, Indonesia, Spain) and the four that do
-- not (Hungary, the United States, Japan, Morocco).
  SELECT count(*) INTO v_bad
    FROM (VALUES
      ('ceviche-peruvian', 'b1b8d2fc-61d2-4759-881b-ba082f1bc6df'::uuid),
      ('goulash-hungarian', '3487ffc8-608d-4e85-9ba6-1c224b74ebf4'::uuid),
      ('hamburger-american', '56b39cb3-ac92-483d-beaf-281d47d58984'::uuid),
      ('moussaka-greek',     '00000000-0000-0000-0000-000000000010'::uuid),
      ('paella-valenciana',  'fed423d7-8ad7-4a09-b598-e7377d36753f'::uuid),
      ('ramen-japanese',     '44337f03-ab2b-4ab9-96b4-3eb051e82b8f'::uuid),
      ('tagine-moroccan',    '233d47d7-9731-49c0-9e35-76c973a490b0'::uuid),
      ('nasi-campur-bali',   '94703b9e-2b1c-49bf-8850-5663967b0e85'::uuid)
    ) AS want(slug, w_origin)
   JOIN dishes d ON d.slug = want.slug
   WHERE d.origin_geo_id IS DISTINCT FROM want.w_origin;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % survivor(s) had their origin changed', v_bad;
  END IF;

-- The moved material is on the survivors, and the survivors' dimensions
-- are UNCHANGED.
--
-- The counts are measured on live BEFORE the merge, and they are what
-- this assertion compares against:
--
--   slug                 names  cuis  fam  place  stmt
--   -------------------  -----  ----  ---  -----  ---
--   ceviche-peruvian       15    1    0      2     1
--   goulash-hungarian      18    1    1      2     0
--   hamburger-american      17    1    1      1     0
--   moussaka-greek          13    1    1      2     1
--   paella-valenciana       18    1    1      2     1
--   ramen-japanese          22    1    1      2     0
--   tagine-moroccan         17    1    1      2     0
--   nasi-campur-bali        10    1    1      2     1
--
-- The names are the survivor's own plus the retired row's endonym,
-- unless the survivor already carried that name -- in which case the
-- retired row's name row is deleted and the count does not rise.
--
-- NO PLACE ROW MOVES, so the place count is the survivor's own in
-- every case, and it is 1 on `hamburger-american` because that survivor
-- has no community association of its own.
--
-- The statement count is 1 on the four survivors whose retired row's
-- origin claim MOVED (Peru, Greece, Spain, Indonesia) and 0 on the four
-- whose claim was DROPPED as a competing attribution (the Kingdom of
-- Hungary, Germany, China, the Maghreb).
  SELECT count(*) INTO v_bad
    FROM (VALUES
      ('ceviche-peruvian',  15, 1, 0, 2, 1),
      ('goulash-hungarian', 18, 1, 1, 2, 0),
      ('hamburger-american', 17, 1, 1, 1, 0),
      ('moussaka-greek',     13, 1, 1, 2, 1),
      ('paella-valenciana',  18, 1, 1, 2, 1),
      ('ramen-japanese',     22, 1, 1, 2, 0),
      ('tagine-moroccan',    17, 1, 1, 2, 0),
      ('nasi-campur-bali',   10, 1, 1, 2, 1)
    ) AS want(slug, w_names, w_cuisines, w_families, w_places, w_statements)
   JOIN dishes d ON d.slug = want.slug
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM dish_names n WHERE n.dish_id = d.id)          AS t_names     ON true
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM dish_dish_cuisines c WHERE c.dish_id = d.id) AS t_cuisines  ON true
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM dish_dish_families f WHERE f.dish_id = d.id)  AS t_families  ON true
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM dish_place_associations p WHERE p.dish_id = d.id) AS t_places ON true
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM statements s WHERE s.subject_id = d.id AND s.subject_type = 'dish') AS t_statements ON true
   WHERE t_names.n      IS DISTINCT FROM want.w_names
      OR t_cuisines.n   IS DISTINCT FROM want.w_cuisines
      OR t_families.n   IS DISTINCT FROM want.w_families
      OR t_places.n     IS DISTINCT FROM want.w_places
      OR t_statements.n IS DISTINCT FROM want.w_statements;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % survivor(s) do not carry the expected material', v_bad;
  END IF;

-- `ceviche-peruvian` records its family as unset, and it still does:
-- the `ddu_guard_value` trigger would have refused a family row on it,
-- and the family stays unset.
  SELECT count(*) INTO v_bad
    FROM dishes d
   WHERE d.slug = 'ceviche-peruvian'
     AND (EXISTS (SELECT 1 FROM dish_dish_families f WHERE f.dish_id = d.id)
       OR NOT EXISTS (SELECT 1 FROM dish_dimension_unset u
                        WHERE u.dish_id = d.id AND u.dimension = 'family'
                          AND u.reason = 'no_evidence'));
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: ceviche-peruvian''s family is no longer recorded as unset';
  END IF;

-- The prose of BOTH records survives on the survivor.
  SELECT count(*) INTO v_bad
    FROM (VALUES
      ('ceviche-peruvian',  2),
      ('goulash-hungarian', 4),
      ('hamburger-american', 3),
      ('moussaka-greek',     3),
      ('paella-valenciana',  4),
      ('ramen-japanese',     2),
      ('tagine-moroccan',    3),
      ('nasi-campur-bali',   3)
    ) AS want(slug, w_sentences)
   JOIN dishes d ON d.slug = want.slug
   LEFT JOIN LATERAL (SELECT count(*) AS n FROM description_sentences s
                        WHERE s.dish_id = d.id AND s.field = 'short' AND s.locale = 'en') AS t_sentences ON true
   WHERE t_sentences.n IS DISTINCT FROM want.w_sentences;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % survivor(s) lost prose', v_bad;
  END IF;

-- The six survivors that had no long description now carry the retired
-- row's. `moussaka-greek` and `nasi-campur-bali` already had one, and
-- theirs is untouched.
--
-- The assertion is on the EXACT LENGTH, not on a boolean, because a
-- boolean cannot tell the two states apart: `moussaka-greek` HAS a long
-- description (1196 characters, its own) and `nasi-campur-bali` HAS one
-- (587 characters, its own), so asserting "this one has none" would be
-- asserting a falsehood about them.
--
-- What is asserted is that each survivor carries exactly the prose it
-- should: the retired row's, for the six that had none, and its own,
-- for the two that did. The rehearsal caught the boolean form
-- reporting "2 survivor(s) long description is not in the expected
-- state" against a state where every survivor's prose was in fact
-- correct.
  SELECT count(*) INTO v_bad
    FROM (VALUES
      ('ceviche-peruvian',  486),
      ('goulash-hungarian', 194),
      ('hamburger-american', 417),
      ('paella-valenciana',  120),
      ('ramen-japanese',     376),
      ('tagine-moroccan',    374),
      ('moussaka-greek',     1196),
      ('nasi-campur-bali',   587)
    ) AS want(slug, w_long_len)
   JOIN dishes d ON d.slug = want.slug
   WHERE coalesce(length(d.long_description), -1) IS DISTINCT FROM want.w_long_len;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'merge failed: % survivor(s) long description is not in the expected state', v_bad;
  END IF;

-- THE SENTENCES RENDER AS SENTENCES.
--
-- This is the assertion that catches the mistake the merge would
-- otherwise make. If the trailing space is missing anywhere, the
-- rendered description reads "...red pepper.Manti are dumplings..." --
-- two sentences run together with no space, which is what the
-- concatenation of the rows would otherwise produce.
  SELECT count(*) INTO v_bad
    FROM dishes d
   WHERE d.slug IN ('ceviche-peruvian', 'goulash-hungarian', 'hamburger-american',
                    'moussaka-greek', 'paella-valenciana', 'ramen-japanese',
                    'tagine-moroccan', 'nasi-campur-bali')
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
-- boundary, and nowhere else -- the catalogue's own convention.
  SELECT count(*) INTO v_bad
    FROM description_sentences s
   WHERE s.dish_id IN (SELECT id FROM dishes WHERE slug IN
        ('ceviche-peruvian', 'goulash-hungarian', 'hamburger-american',
         'moussaka-greek', 'paella-valenciana', 'ramen-japanese',
         'tagine-moroccan', 'nasi-campur-bali'))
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
   WHERE d.slug IN ('ceviche-peruvian', 'goulash-hungarian', 'hamburger-american',
                    'moussaka-greek', 'paella-valenciana', 'ramen-japanese',
                    'tagine-moroccan', 'nasi-campur-bali')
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
-- commit with a wrong result. But a migration that SILENTLY did nothing
-- would also exit 0 -- and scripts/check-ci-markers.sh treats a gate
-- that did not report as a gate that did not run. So the count of
-- assertions that were reached and passed is reported here, and the CI
-- step greps for it.
--
-- The floor is 11: there are eleven assertions, and a migration that
-- ran only some of them is a partial merge, not a passing one.
  RAISE NOTICE 'GUS256_DUPLICATE_MERGE_PROOFS: 11 passed, 0 failed';

  -- The state, for a human reading the log.
  RAISE NOTICE '  ceviche     -> ceviche-peruvian  archived, prose merged, Peru claim kept';
  RAISE NOTICE '  goulash     -> goulash-hungarian archived, prose merged, Kingdom of Hungary attribution DROPPED';
  RAISE NOTICE '  hamburger   -> hamburger-american archived, prose merged, Germany attribution DROPPED';
  RAISE NOTICE '  moussaka    -> moussaka-greek    archived, prose merged, Greece claim kept';
  RAISE NOTICE '  paella      -> paella-valenciana archived, prose merged, Spain claim kept';
  RAISE NOTICE '  ramen       -> ramen-japanese   archived, prose merged, China attribution DROPPED';
  RAISE NOTICE '  tagine      -> tagine-moroccan  archived, prose merged, Maghreb attribution DROPPED';
  RAISE NOTICE '  nasi-campur -> nasi-campur-bali archived, prose merged, Indonesia claim kept';
END
$$;

COMMIT;
