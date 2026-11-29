-- gus-244: a name form and a story must cite their record.
--
-- gus-243 made source_id and source_locator NOT NULL, with ON DELETE
-- RESTRICT, on culture items, venues and quotations. It left two journey
-- tables nullable:
--
--   dish_journey_name_forms  a dated form of the dish's name. The standard
--                            allows only ATTESTED forms, never an etymology
--                            guessed from sound, so a form with no record is
--                            not allowed.
--   dish_journey_stories     an origin story as an ATTRIBUTED account. The
--                            account needs the record that carries it.
--
-- This migration gives both tables the same rule as culture items:
--   * source_id NOT NULL, ON DELETE RESTRICT (a cited source may not be
--     deleted out from under the row)
--   * locator NOT NULL
--
-- Both tables are empty when this runs (gus-243 created them and nothing
-- writes to them yet), so SET NOT NULL cannot fail on existing rows. The
-- migration is idempotent: a second run changes nothing.
--
-- It writes NO ledger row (docs/RULES.md Rule 1a).

BEGIN;

ALTER TABLE dish_journey_name_forms ALTER COLUMN source_id SET NOT NULL;
ALTER TABLE dish_journey_name_forms ALTER COLUMN locator SET NOT NULL;
ALTER TABLE dish_journey_name_forms
  DROP CONSTRAINT IF EXISTS dish_journey_name_forms_source_id_fkey;
ALTER TABLE dish_journey_name_forms
  ADD CONSTRAINT dish_journey_name_forms_source_id_fkey
  FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE RESTRICT;

ALTER TABLE dish_journey_stories ALTER COLUMN source_id SET NOT NULL;
ALTER TABLE dish_journey_stories ALTER COLUMN locator SET NOT NULL;
ALTER TABLE dish_journey_stories
  DROP CONSTRAINT IF EXISTS dish_journey_stories_source_id_fkey;
ALTER TABLE dish_journey_stories
  ADD CONSTRAINT dish_journey_stories_source_id_fkey
  FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE RESTRICT;

COMMENT ON COLUMN dish_journey_name_forms.source_id IS
  'The record that attests this form. Required: no record, no form.';
COMMENT ON COLUMN dish_journey_stories.source_id IS
  'The record that carries this account. Required: no record, no story.';

COMMIT;
