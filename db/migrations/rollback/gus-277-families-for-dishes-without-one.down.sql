-- Rollback of gus-277. The twelve families go and the "no evidence" records
-- come back.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
BEGIN
  CREATE TEMP TABLE gus277 (slug text PRIMARY KEY, family text) ON COMMIT DROP;
  INSERT INTO gus277 VALUES
    ('chow-mein', 'noodle-dish'),
    ('bubur-ayam', 'porridge'),
    ('char-siu', 'pork-dish'),
    ('shakshuka', 'egg-dish'),
    ('menemen', 'egg-dish'),
    ('sushi', 'rice-dish'),
    ('ikan-bakar', 'fish-dish'),
    ('ceviche-peruvian', 'fish-dish'),
    ('kung-pao-chicken', 'chicken-dish'),
    ('lomo-saltado', 'beef-dish'),
    ('poutine', 'potato-dish'),
    ('chiles-en-nogada', 'stuffed-pepper');

  CREATE TEMP TABLE gus277_todo ON COMMIT DROP AS
  SELECT j.id AS row_id, d.id AS dish_id
    FROM gus277 g
    JOIN public.dishes d ON d.slug = g.slug
    JOIN public.dish_dish_families j ON j.dish_id = d.id AND j.provenance = 'description-derived'
    JOIN public.dish_families f ON f.id = j.value_id AND f.slug = g.family;

  DELETE FROM public.dish_dish_families j USING gus277_todo t WHERE j.id = t.row_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.dish_dimension_unset (dish_id, dimension, reason)
  SELECT dish_id, 'family', 'no_evidence' FROM gus277_todo;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.dishes SET updated_at = now() WHERE id IN (SELECT dish_id FROM gus277_todo);
  RAISE NOTICE 'gus-277 down: % change(s)', v_changed;
END $$;

COMMIT;
