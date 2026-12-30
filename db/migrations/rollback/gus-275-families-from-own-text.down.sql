-- Rollback of gus-275-families-from-own-text.sql. The old families come back
-- in the same rows, with the provenance 'preparation' (the default of the
-- table); the old categories come back with new ids.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
BEGIN
  CREATE TEMP TABLE gus275_fam (slug text PRIMARY KEY, old_family text, new_family text) ON COMMIT DROP;
  INSERT INTO gus275_fam VALUES
    ('pad-thai', 'noodle-soup', 'noodle-dish'),
    ('dan-dan-noodles', 'noodle-soup', 'noodle-dish'),
    ('babi-guling', 'kebab', 'pork-dish'),
    ('bulgur', 'rice-dish', 'cooked-grain'),
    ('festival-food', 'dumpling', 'bread'),
    ('congee', 'soup', 'porridge'),
    ('goulash-hungarian', 'stew', 'soup');
  CREATE TEMP TABLE gus275_cat (slug text, category text) ON COMMIT DROP;
  INSERT INTO gus275_cat VALUES
    ('pad-thai', 'noodle-soup'),
    ('dan-dan-noodles', 'noodle-soup'),
    ('babi-guling', 'kebab'),
    ('bulgur', 'rice-dish'),
    ('congee', 'soup'),
    ('bubur-ayam', 'soup'),
    ('bandeja-paisa', 'rice-dish');

  UPDATE public.dish_dish_families j SET value_id = o.id, provenance = 'preparation'
    FROM gus275_fam g JOIN public.dishes d ON d.slug = g.slug
    JOIN public.dish_families o ON o.slug = g.old_family
    JOIN public.dish_families n ON n.slug = g.new_family
   WHERE j.dish_id = d.id AND j.value_id = n.id AND j.provenance = 'description-derived';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.dish_categories (dish_id, category_id, is_primary)
  SELECT d.id, c.id, false
    FROM gus275_cat g JOIN public.dishes d ON d.slug = g.slug JOIN public.categories c ON c.slug = g.category
   WHERE EXISTS (SELECT 1 FROM public.dish_categories x WHERE x.dish_id = d.id)
     AND NOT EXISTS (SELECT 1 FROM public.dish_categories x WHERE x.dish_id = d.id AND x.category_id = c.id);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  RAISE NOTICE 'gus-275 down: % change(s)', v_changed;
END $$;

COMMIT;
