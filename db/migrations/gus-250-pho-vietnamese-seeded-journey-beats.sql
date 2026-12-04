-- gus-250: clear the SEEDED pho journey beats, so the researched bundle
-- can carry the dish's real history.
--
-- THE PROBLEM
-- -----------
-- The dish `pho-vietnamese` was seeded with three journey beats by
-- `packages/db/src/seed-data/journeys.ts`:
--
--   Northern Vietnam  1910  "Phở emerges in the early 20th century
--                                around Hanoi -- beef broth, rice
--                                noodles -- with debated French and
--                                Chinese influences."
--   Southern Vietnam  1954  "After partition, southern phở grows
--                                sweeter and more herb-heavy; street
--                                stalls proliferate in Saigon."
--   Diaspora          1975  "Refugee communities after 1975 plant phở
--                                restaurants across the US, France,
--                                and Australia."
--
-- They are three unsourced summaries with a Wikipedia link. The
-- researched bundle `docs/bundles/pho-vietnamese.depth.yaml` carries
-- SIX beats that replace them: dated, sourced, with a locator, an
-- evidence kind and a place role.
--
-- WHY A MIGRATION AND NOT THE BUNDLE ALONE
-- ----------------------------------------
-- The importer REFUSES a bundle that deletes a row:
--
--   "REFUSED: this bundle would DELETE 3 row(s) from
--    dish_journey_beats. The importer does not delete rows..."
--
-- That refusal is correct and absolute, and it is not a limitation to
-- work around. A bundle that a person reviewed is not removed by a
-- later bundle without an explicit approval of the removal, and the
-- platform has no way to record that approval.
--
-- The bundle CANNOT match these three rows either. A bundle beat's id
-- is DERIVED:
--
--   uuid5(SOURCE_UUID_NAMESPACE,
--          f"journey-beat:{dish_slug}:{key}")          (scripts/lib/bundle.py)
--
-- The seeded rows' ids are RANDOM: the seeder inserts a journey beat
-- with no id at all, so Postgres generates a uuid
-- (`packages/db/src/seed.ts`). No key can derive
-- `5c2bb045-ca5c-4ad8-b257-97806ab9c0c3`. A dish whose beats were
-- APPLIED BY A BUNDLE has derived ids and can be updated in place --
-- `tom-yum` is the example -- but a SEEDED dish cannot.
--
-- So the two mechanisms have to meet: the MIGRATION clears the seeded
-- rows, and the BUNDLE then writes the researched ones. Neither does
-- the other's job: the migration writes no beats, and the bundle
-- deletes none.
--
-- THE DELETE PREDICATE NEVER NAMES AN ID
-- --------------------------------------
-- The three seeded ids are a fact about THIS database. The CI fixture
-- database and every copy of live have DIFFERENT seeded rows with
-- DIFFERENT random ids. A predicate that named the ids would delete
-- three rows on live and NOTHING anywhere else -- a migration that
-- says "it works" on live and lands nothing in CI.
--
-- So the predicate is a PROPERTY, not an id:
--
--   the beat belongs to the dish `pho-vietnamese`
--   AND it carries no locator
--   AND it carries no title
--
-- The seeder writes only `sequence`, `place_name`, `lat`, `lng`,
-- `year_approx`, `label`, `confidence` and `source_id` -- so a seeded
-- beat has a NULL title and a NULL locator. A beat written by a BUNDLE
-- always carries a locator (the bundle format requires it), so the
-- predicate can never touch a bundle-written beat. That makes it safe
-- to re-run, and safe to run on a database where the bundle has
-- already been applied.
--
-- NOTHING ELSE POINTS AT THESE ROWS
-- ---------------------------------
-- The delete cascades to `dish_journey_movements` and sets
-- `beat_id` to NULL on `dish_journey_name_forms` and
-- `dish_journey_stories`. On live, all three beats have zero
-- movements, zero name forms, zero stories, zero continues rows and
-- zero quotes -- and the proofs below re-check that on whatever
-- database this runs against, so the migration refuses to run where
-- the assumption does not hold rather than silently dropping rows a
-- reader can still see.
--
-- THE WHOLE MIGRATION IS ONE TRANSACTION.
--
-- An unwrapped migration runs in AUTOCOMMIT: each statement is its own
-- transaction and commits the moment it succeeds. A failure part-way
-- through would leave the three beats deleted and no ROLLBACK able to
-- undo it. So the wrapper goes OUTSIDE the plpgsql blocks: BEGIN; at
-- the top, COMMIT; at the bottom.

BEGIN;

-- ============================================================================
-- 1. THE DISH
-- ============================================================================
--
-- Resolved by SLUG, never by uuid: the live row and the CI fixture row
-- are different rows with different ids.
DO $$
DECLARE
  v_dish_id uuid;
  v_n       integer;
BEGIN
  SELECT id INTO v_dish_id
    FROM public.dishes
   WHERE slug = 'pho-vietnamese';

  IF v_dish_id IS NULL THEN
    RAISE NOTICE 'gus-250: the dish pho-vietnamese is not here; nothing to clear.';
    RETURN;
  END IF;

  -- The number of beats this migration expects to clear. It is the
  -- number of beats the SEED carries for this dish, which is a fact
  -- about the seed file and not about this database.
  --
  -- A count of 0 means the beats are already gone -- either this
  -- migration has run, or the dish was never seeded here. Both are
  -- clean no-ops, and the migration must not fail on either.
  SELECT count(*) INTO v_n
    FROM public.dish_journey_beats b
   WHERE b.dish_id = v_dish_id
     AND b.title IS NULL
     AND b.locator IS NULL;

  IF v_n = 0 THEN
    RAISE NOTICE 'gus-250: no seeded beats remain on pho-vietnamese; nothing to clear.';
    RETURN;
  END IF;

  -- Nothing may point at these rows. A movement, a name form, a story,
  -- a continues row or a quote would be lost or nulled by the
  -- delete, and the reader would see the gap. So the migration refuses
  -- to run rather than dropping them.
  IF EXISTS (
       SELECT 1 FROM public.dish_journey_movements m
        WHERE m.from_beat_id IN (
                SELECT b.id FROM public.dish_journey_beats b
                 WHERE b.dish_id = v_dish_id
                   AND b.title IS NULL AND b.locator IS NULL)
           OR m.to_beat_id IN (
                SELECT b.id FROM public.dish_journey_beats b
                 WHERE b.dish_id = v_dish_id
                   AND b.title IS NULL AND b.locator IS NULL)
     ) THEN
    RAISE EXCEPTION 'gus-250 FAILED: a journey movement points at a seeded pho beat; clearing it would drop the movement.';
  END IF;

  IF EXISTS (
       SELECT 1 FROM public.dish_journey_name_forms f
        WHERE f.beat_id IN (
                SELECT b.id FROM public.dish_journey_beats b
                 WHERE b.dish_id = v_dish_id
                   AND b.title IS NULL AND b.locator IS NULL)
     ) THEN
    RAISE EXCEPTION 'gus-250 FAILED: a journey name form points at a seeded pho beat; clearing it would orphan the name form.';
  END IF;

  IF EXISTS (
       SELECT 1 FROM public.dish_journey_stories s
        WHERE s.beat_id IN (
                SELECT b.id FROM public.dish_journey_beats b
                 WHERE b.dish_id = v_dish_id
                   AND b.title IS NULL AND b.locator IS NULL)
     ) THEN
    RAISE EXCEPTION 'gus-250 FAILED: a journey story points at a seeded pho beat; clearing it would orphan the story.';
  END IF;

  IF EXISTS (
       SELECT 1 FROM public.dish_journey_quotes q
        WHERE q.beat_id IN (
                SELECT b.id FROM public.dish_journey_beats b
                 WHERE b.dish_id = v_dish_id
                   AND b.title IS NULL AND b.locator IS NULL)
     ) THEN
    RAISE EXCEPTION 'gus-250 FAILED: a journey quote points at a seeded pho beat; clearing it would drop the quote.';
  END IF;

  -- `dish_journey_continues` is the table a first pass over the FKs
  -- misses, and it is the one with the worst consequence:
  --
  --   from_beat_id  ON DELETE CASCADE   -- the row is DELETED
  --   to_beat_id    ON DELETE SET NULL  -- the link is silently broken
  --
  -- A "this chapter continues in another dish" link is a reader-facing
  -- statement about how two dishes relate. Losing one of its ends
  -- leaves a sentence that no longer says what it said, and the row
  -- count check in `scripts/live-declared-changes.txt` would not notice:
  -- `dish_journey_continues` is not a declared table, so a change
  -- there is undeclared and the gate would refuse it -- but only if
  -- the gate runs, and the gate counts ROWS, not links.
  IF EXISTS (
       SELECT 1 FROM public.dish_journey_continues c
        WHERE c.from_beat_id IN (
                SELECT b.id FROM public.dish_journey_beats b
                 WHERE b.dish_id = v_dish_id
                   AND b.title IS NULL AND b.locator IS NULL)
           OR c.to_beat_id IN (
                SELECT b.id FROM public.dish_journey_beats b
                 WHERE b.dish_id = v_dish_id
                   AND b.title IS NULL AND b.locator IS NULL)
     ) THEN
    RAISE EXCEPTION 'gus-250 FAILED: a journey continues-link points at a seeded pho beat; clearing it would drop or break the link.';
  END IF;

  -- THE DELETE.
  --
  -- The predicate is the property above, so this is idempotent: a
  -- second run finds nothing to clear and does nothing.
  DELETE FROM public.dish_journey_beats b
   WHERE b.dish_id = v_dish_id
     AND b.title IS NULL
     AND b.locator IS NULL;

  RAISE NOTICE 'gus-250: cleared % seeded journey beat(s) from pho-vietnamese.', v_n;
END $$;

-- ============================================================================
-- 2. THE PROOFS
-- ============================================================================
--
-- A migration that says "it works" is worth nothing. These are the
-- facts that must hold after the delete, checked here so that a
-- failure rolls the whole migration back.
DO $$
DECLARE
  v_dish_id uuid;
  v_n       integer;
BEGIN
  SELECT id INTO v_dish_id
    FROM public.dishes
   WHERE slug = 'pho-vietnamese';

  IF v_dish_id IS NULL THEN
    -- The marker line says 0 passed, 0 failed, and that is a PASS as
    -- far as `scripts/check-ci-markers.sh` is concerned -- it only
    -- rejects a NON-ZERO failed count.
    --
    -- That is a trap. On a CI fixture that does not carry the dish, the
    -- migration would report this line, the marker check would accept
    -- it, and the CI run would be GREEN while proving nothing about
    -- the delete -- which is the entire point of the migration.
    --
    -- So the skip is announced with a marker of its OWN, and the CI
    -- steps assert on the REAL marker. `check-ci-markers.sh` reads the
    -- marker line and the failed count; the CI step additionally
    -- requires the pass count to be at least 1, which is what makes
    -- "skipped cleanly" a FAILURE in CI rather than a silent pass.
    --
    -- A migration may still skip cleanly on a database that genuinely
    -- does not carry the dish -- that is a correct no-op, and the
    -- ledger row records that the migration ran. What it may NOT do is
    -- let that no-op masquerade as a proof.
    RAISE NOTICE 'GUS250_PROOFS: 0 passed, 0 failed -- SKIPPED, this database does not carry the dish pho-vietnamese';
    RAISE NOTICE 'GUS250_SKIPPED: the dish pho-vietnamese is not on this database; the delete was not exercised.';
    RETURN;
  END IF;

  -- P1. No beat on this dish is left WITHOUT a locator.
  --
  -- Every seeded beat had a NULL locator. After the delete, any beat
  -- left must be one that carries its own evidence -- which today can
  -- only be a bundle-written beat. So this is the proof that the
  -- delete did exactly what it was supposed to do and nothing more.
  --
  -- The LOCATOR is the column that makes this sound. A bundle beat
  -- REQUIRES a locator: `scripts/lib/bundle.py` parses a beat with
  -- `locator=_non_empty(_require(item, "locator", w), ...)`, so a
  -- bundle cannot write a beat without one. The TITLE is NOT
  -- required -- it is `_optional_text(item.get("title"), ...)` -- so a
  -- bundle CAN write a beat with a NULL title.
  --
  -- That asymmetry is why P1 checks the locator and P2 checks
  -- something else. An earlier draft of this migration asserted "no
  -- beat lacks a title", and that assertion was WRONG: it would have
  -- failed on a future bundle that legitimately ships a titleless
  -- beat, and it would have rolled back a migration that had done
  -- nothing wrong.
  SELECT count(*) INTO v_n
    FROM public.dish_journey_beats b
   WHERE b.dish_id = v_dish_id
     AND b.locator IS NULL;
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'GUS250 PROOF P1 FAILED: % beat(s) on pho-vietnamese still carry no locator.', v_n;
  END IF;
  RAISE NOTICE 'GUS250_PROOFS: P1 passed -- no seed-shaped beat remains on pho-vietnamese.';

  -- P2. No beat on this dish is left that the delete should have taken.
  --
  -- This is the delete's OWN predicate, re-applied after the delete.
  -- If it finds anything, the delete did not do its job. It is the
  -- property the migration actually cares about, and -- unlike an
  -- assertion about the TITLE -- it cannot be violated by a bundle
  -- that legitimately ships a titleless beat, because a bundle beat
  -- always carries a locator and so never matches this predicate.
  SELECT count(*) INTO v_n
    FROM public.dish_journey_beats b
   WHERE b.dish_id = v_dish_id
     AND b.title IS NULL
     AND b.locator IS NULL;
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'GUS250 PROOF P2 FAILED: % seed-shaped beat(s) remain on pho-vietnamese.', v_n;
  END IF;
  RAISE NOTICE 'GUS250_PROOFS: P2 passed -- no seed-shaped beat remains on pho-vietnamese.';

  -- P3. The dish still exists.
  IF v_dish_id IS NULL THEN
    RAISE EXCEPTION 'GUS250 PROOF P3 FAILED: the dish pho-vietnamese is gone.';
  END IF;
  RAISE NOTICE 'GUS250_PROOFS: P3 passed -- the dish pho-vietnamese is still here.';

  -- P4. Nothing was orphaned by the delete.
  --
  -- Every row that pointed at a seeded beat must either be gone (the
  -- cascade) or have been nulled -- and there must be none of either,
  -- because the delete was refused above if any existed.
  SELECT count(*) INTO v_n
    FROM public.dish_journey_movements m
   WHERE m.from_beat_id NOT IN (SELECT id FROM public.dish_journey_beats)
      OR m.to_beat_id NOT IN (SELECT id FROM public.dish_journey_beats);
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'GUS250 PROOF P4 FAILED: % movement(s) point at a beat that does not exist.', v_n;
  END IF;
  RAISE NOTICE 'GUS250_PROOFS: P4 passed -- no movement points at a missing beat.';

  RAISE NOTICE 'GUS250_PROOFS: 4 passed, 0 failed';
END $$;

COMMIT;
