-- rollback/0080_editorial_scope_and_locale.down.sql
--
-- Puts back every value 0080 changed, from the log 0080 wrote. A row edited
-- by hand after 0080 is left alone: the log's new value no longer matches it.
-- A row 0080 added and an editor changed since is kept. The added columns are
-- dropped last, unless an edited translation still uses them.

BEGIN;

DO $$
DECLARE
  c record;
BEGIN
  IF to_regclass('public.gus_0080_changes') IS NULL THEN
    RAISE NOTICE '0080 rollback: nothing to undo';
    RETURN;
  END IF;

  FOR c IN SELECT * FROM public.gus_0080_changes ORDER BY id DESC LOOP
    IF c.column_name = '+' THEN
      -- A row 0080 added goes only while it still says what 0080 wrote.
      EXECUTE format(
        'DELETE FROM public.%I WHERE id = $1 AND jsonb_build_array(%s)::text = $2',
        c.table_name,
        CASE c.table_name
          WHEN 'dish_culture_item_translations' THEN 'label, scope_note, place_label, period_label'
          WHEN 'dish_venue_translations' THEN 'name, name_gloss, place_label, years_label'
          WHEN 'dish_dish_techniques' THEN 'value_id, provenance, status'
        END)
      USING c.row_id, c.new_value;
    ELSE
      EXECUTE format(
        'UPDATE public.%1$I SET %2$I = $1::%3$s WHERE id = $2 AND %2$I::text IS NOT DISTINCT FROM $3',
        c.table_name, c.column_name,
        CASE WHEN c.column_name = 'source_id' THEN 'uuid' ELSE 'text' END)
      USING c.old_value, c.row_id, c.new_value;
    END IF;
  END LOOP;
END
$$;

-- An edited English translation survives, so the columns it may use have to
-- survive with it. They are nullable and unused by older code.
DO $$
DECLARE
  v_kept int;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'dish_culture_item_translations'
       AND column_name = 'place_label') THEN
    RETURN;
  END IF;
  SELECT (SELECT count(*) FROM public.dish_culture_item_translations
           WHERE place_label IS NOT NULL OR period_label IS NOT NULL)
       + (SELECT count(*) FROM public.dish_venue_translations
           WHERE place_label IS NOT NULL OR years_label IS NOT NULL)
    INTO v_kept;
  IF v_kept > 0 THEN
    RAISE NOTICE '0080 rollback: % edited translations kept, and their columns with them', v_kept;
    RETURN;
  END IF;
  ALTER TABLE public.dish_culture_item_translations
    DROP COLUMN IF EXISTS place_label, DROP COLUMN IF EXISTS period_label;
  ALTER TABLE public.dish_venue_translations
    DROP COLUMN IF EXISTS place_label, DROP COLUMN IF EXISTS years_label;
END
$$;

DROP TABLE IF EXISTS public.gus_0080_changes;

COMMIT;
