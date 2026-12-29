-- Rollback of gus-274-techniques-from-own-text.sql. The old values come back
-- with new ids and the provenance 'preparation', which is where they were from.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_list    text;
BEGIN
  CREATE TEMP TABLE gus274 (slug text PRIMARY KEY, old_set text[], new_set text[]) ON COMMIT DROP;
  INSERT INTO gus274 VALUES
    ('bandeja-paisa', ARRAY['steaming']::text[], ARRAY['frying']::text[]),
    ('bubur-ayam', ARRAY['steaming']::text[], ARRAY['simmering']::text[]),
    ('bulgur', ARRAY['steaming']::text[], ARRAY['boiling']::text[]),
    ('chow-mein', ARRAY['steaming','stir-frying']::text[], ARRAY['stir-frying']::text[]),
    ('hainanese-chicken-rice', ARRAY['steaming']::text[], ARRAY['poaching']::text[]),
    ('jollof-rice', ARRAY['steaming']::text[], ARRAY['simmering']::text[]),
    ('lomo-saltado', ARRAY['steaming','stir-frying']::text[], ARRAY['stir-frying']::text[]),
    ('paella-valenciana', ARRAY['steaming']::text[], ARRAY['simmering']::text[]),
    ('pad-thai', ARRAY['boiling','simmering','stir-frying']::text[], ARRAY['stir-frying']::text[]),
    ('kung-pao-chicken', ARRAY['frying','stir-frying']::text[], ARRAY['stir-frying']::text[]),
    ('char-siu', ARRAY['frying']::text[], ARRAY['roasting']::text[]),
    ('risotto-alla-milanese', ARRAY['frying']::text[], ARRAY['simmering']::text[]),
    ('moussaka-greek', ARRAY['frying']::text[], ARRAY['baking']::text[]),
    ('moussaka-levant', ARRAY['frying']::text[], ARRAY['roasting']::text[]),
    ('doner-kebab', ARRAY['grilling','skewering']::text[], ARRAY['spit-roasting']::text[]),
    ('iskender-kebab', ARRAY['grilling','skewering']::text[], ARRAY['spit-roasting']::text[]),
    ('shawarma', ARRAY['grilling','skewering']::text[], ARRAY['roasting']::text[]),
    ('babi-guling', ARRAY['grilling','skewering']::text[], ARRAY['spit-roasting']::text[]),
    ('ikan-bakar', ARRAY['grilling','skewering']::text[], ARRAY['grilling']::text[]),
    ('chiles-en-nogada', ARRAY['braising','stewing']::text[], ARRAY['roasting']::text[]),
    ('kimchi-jjigae', ARRAY['braising','stewing']::text[], ARRAY['simmering']::text[]),
    ('goulash-hungarian', ARRAY['braising','stewing']::text[], ARRAY['simmering']::text[]),
    ('menemen', ARRAY['poaching','simmering']::text[], ARRAY['simmering']::text[]),
    ('mapo-tofu', ARRAY['poaching','simmering']::text[], ARRAY['simmering']::text[]),
    ('falafel', ARRAY[]::text[], ARRAY['frying']::text[]),
    ('baba-ganoush', ARRAY[]::text[], ARRAY['roasting']::text[]),
    ('pempek', ARRAY[]::text[], ARRAY['frying']::text[]);

  -- Every technique must be in the vocabulary.
  SELECT string_agg(DISTINCT t, ', ') INTO v_list
    FROM gus274 g, unnest(g.old_set || g.new_set) AS t
   WHERE NOT EXISTS (SELECT 1 FROM public.dish_techniques v WHERE v.slug = t);
  IF v_list IS NOT NULL THEN
    RAISE EXCEPTION 'gus-274: not in the vocabulary: %', v_list;
  END IF;

  -- Only a dish that shows exactly the values listed here is touched. A retired
  -- row (0080) is not shown and does not count.
  CREATE TEMP TABLE gus274_todo ON COMMIT DROP AS
  SELECT d.id AS dish_id, g.slug, g.old_set, g.new_set
    FROM gus274 g JOIN public.dishes d ON d.slug = g.slug
   WHERE ARRAY(SELECT v.slug FROM public.dish_dish_techniques j JOIN public.dish_techniques v ON v.id = j.value_id
                WHERE j.dish_id = d.id AND j.status = 'active' ORDER BY v.slug COLLATE "C") = g.new_set;

  DELETE FROM public.dish_dish_techniques j USING gus274_todo t, public.dish_techniques v
   WHERE j.dish_id = t.dish_id AND j.status = 'active' AND v.id = j.value_id AND NOT (v.slug = ANY (t.old_set));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.dish_dish_techniques (dish_id, value_id, provenance, status)
  SELECT t.dish_id, v.id, 'preparation', 'active'
    FROM gus274_todo t JOIN public.dish_techniques v ON v.slug = ANY (t.old_set)
   WHERE NOT (v.slug = ANY (t.new_set))
  ON CONFLICT (dish_id, value_id) DO UPDATE SET status = 'active', provenance = EXCLUDED.provenance;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.dishes SET updated_at = now() WHERE id IN (SELECT dish_id FROM gus274_todo);

  RAISE NOTICE 'gus-274 down: % change(s)', v_changed;
END $$;

COMMIT;
