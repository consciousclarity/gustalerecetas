-- gus-274: 27 dishes whose technique contradicts their own first lines.
--
-- THE DEFECT
-- ----------
-- The technique was copied from the preparation bucket (GUS-014): everything
-- in "Rice bowl" became Steaming. So the page says "Technique: Steaming" for
-- paella, for chow mein and for a rice porridge. char siu is "Frying" and its
-- text says roasted; doner kebab is "Grilling" and its text says a vertical
-- spit. Three dishes had no technique, and the page then shows the name of the
-- bucket ("Small plates & preserves") as if it were one.
--
-- WHAT CHANGES (old -> new, and the words on the page that say so)
-- ------------
--   bandeja-paisa           steaming                -> frying        "chicharrón, fried egg"
--   bubur-ayam              steaming                -> simmering     "chicken rice porridge"
--   bulgur                  steaming                -> boiling       "Parboiled, dried, and cracked wheat"
--   chow-mein               steaming + stir-frying  -> stir-frying   "noodles stir-fried with vegetables"
--   hainanese-chicken-rice  steaming                -> poaching      "poached chicken"
--   jollof-rice             steaming                -> simmering     "long-grain rice simmered in a tomato-and-red-pepper sauce"
--   lomo-saltado            steaming + stir-frying  -> stir-frying   "chifa stir-fry of beef"
--   paella-valenciana       steaming                -> simmering     "the page: the broth boils with the rice in it and evaporates"
--   pad-thai                boiling + simmering + stir-frying-> stir-frying   "A stir-fried rice noodle dish"
--   kung-pao-chicken        frying + stir-frying    -> stir-frying   "A Sichuan stir-fry of chicken"
--   char-siu                frying                  -> roasting      "before being roasted and sliced"
--   risotto-alla-milanese   frying                  -> simmering     "cooked in a bone-marrow-enriched beef broth"
--   moussaka-greek          frying                  -> baking        "baked until the top is golden brown"
--   moussaka-levant         frying                  -> roasting      "roasted eggplant is cooked with tomatoes"
--   doner-kebab             grilling + skewering    -> spit-roasting "stacked on a vertical spit, slowly roasted"
--   iskender-kebab          grilling + skewering    -> spit-roasting "sliced döner meat"
--   shawarma                grilling + skewering    -> roasting      "slow-roasted, thinly sliced meat"
--   babi-guling             grilling + skewering    -> spit-roasting "spit-roasted over coconut husk fire"
--   ikan-bakar              grilling + skewering    -> grilling      "Indonesian grilled fish"
--   chiles-en-nogada        braising + stewing      -> roasting      "Roasted poblano chiles"
--   kimchi-jjigae           braising + stewing      -> simmering     "simmered together until bubbling"
--   goulash-hungarian       braising + stewing      -> simmering     "A Hungarian soup of meat"
--   menemen                 poaching + simmering    -> simmering     "softly scrambled eggs cooked with tomatoes"
--   mapo-tofu               poaching + simmering    -> simmering     "silken tofu simmered in a fiery red sauce"
--   falafel                 nothing                 -> frying        "Deep-fried balls or patties"
--   baba-ganoush            nothing                 -> roasting      "fire-roasted eggplant"
--   pempek                  nothing                 -> frying        "boiled, sliced, and fried"
--
-- No new fact comes in: each value repeats what the dish's own text says.
-- iskender-kebab is made of doner meat, so it takes the technique of the doner.
--
-- WHAT IT LEAVES ALONE
-- --------------------
--   bibimbap, nasi-campur-bali, nasi-padang, biryani-hyderabadi: Steaming fits
--     (steamed rice; a sealed pot).
--   sushi ("Boiling"), empanada (baked or fried), and the stews that say
--     Braising and Stewing: nothing on the page contradicts them clearly.
--   The bucket itself (dish_preparations, "Rice bowl"). The filter in the list
--     of dishes still uses it; that is a change in the code.
--
-- Rollback: db/migrations/rollback/gus-274-techniques-from-own-text.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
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
                WHERE j.dish_id = d.id AND j.status = 'active' ORDER BY v.slug COLLATE "C") = g.old_set;

  DELETE FROM public.dish_dish_techniques j USING gus274_todo t, public.dish_techniques v
   WHERE j.dish_id = t.dish_id AND j.status = 'active' AND v.id = j.value_id AND NOT (v.slug = ANY (t.new_set));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  INSERT INTO public.dish_dish_techniques (dish_id, value_id, provenance, status)
  SELECT t.dish_id, v.id, 'description-derived', 'active'
    FROM gus274_todo t JOIN public.dish_techniques v ON v.slug = ANY (t.new_set)
   WHERE NOT (v.slug = ANY (t.old_set))
  ON CONFLICT (dish_id, value_id) DO UPDATE SET status = 'active', provenance = EXCLUDED.provenance;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.dishes SET updated_at = now() WHERE id IN (SELECT dish_id FROM gus274_todo);

  RAISE NOTICE 'gus-274: % change(s) landed this run, on % dish(es)', v_changed, (SELECT count(*) FROM gus274_todo);

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  SELECT string_agg(t.slug, ', ') INTO v_list FROM gus274_todo t
   WHERE ARRAY(SELECT v.slug FROM public.dish_dish_techniques j JOIN public.dish_techniques v ON v.id = j.value_id
                WHERE j.dish_id = t.dish_id AND j.status = 'active' ORDER BY v.slug COLLATE "C") <> t.new_set;
  IF v_list IS NOT NULL THEN
    RAISE EXCEPTION 'P1: these dishes do not hold the new technique: %', v_list;
  END IF;
  v_passed := v_passed + 1;

  SELECT string_agg(g.slug, ', ') INTO v_list FROM gus274 g JOIN public.dishes d ON d.slug = g.slug
   WHERE ARRAY(SELECT v.slug FROM public.dish_dish_techniques j JOIN public.dish_techniques v ON v.id = j.value_id
                WHERE j.dish_id = d.id AND j.status = 'active' ORDER BY v.slug COLLATE "C") = g.old_set;
  IF v_list IS NOT NULL THEN
    RAISE EXCEPTION 'P2: these dishes still hold the old technique: %', v_list;
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS274_TECHNIQUES_FROM_OWN_TEXT_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
