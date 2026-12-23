-- rollback/0080_editorial_scope_and_locale.down.sql
--
-- Puts back every value 0080 changed, from the log 0080 wrote. A row edited
-- by hand after 0080 is left alone: the log's new value no longer matches it.
-- The added translation columns are dropped last.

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
      EXECUTE format('DELETE FROM public.%I WHERE id = $1', c.table_name) USING c.row_id;
    ELSIF c.table_name = 'dish_culture_item_translations' THEN
      DELETE FROM public.dish_culture_item_translations
       WHERE culture_item_id = c.row_id AND locale = 'en';
    ELSIF c.table_name = 'dish_venue_translations' THEN
      DELETE FROM public.dish_venue_translations
       WHERE venue_id = c.row_id AND locale = 'en';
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

DROP TABLE IF EXISTS public.gus_0080_changes;
ALTER TABLE public.dish_culture_item_translations
  DROP COLUMN IF EXISTS place_label, DROP COLUMN IF EXISTS period_label;
ALTER TABLE public.dish_venue_translations
  DROP COLUMN IF EXISTS place_label, DROP COLUMN IF EXISTS years_label;

COMMIT;
