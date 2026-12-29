-- Rollback of gus-268. Puts back exactly the values it replaced, the
-- "unlayered" pin and the unsourced place included, so use it only to undo a
-- faulty apply. The source rows stay: they are true and harmless.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_dish   CONSTANT uuid := 'd4c7d489-3d10-446d-8fd6-29357fef63a2';
  c_legacy CONSTANT uuid := '0153a5be-8901-41ed-8bc7-849a08caeeb7'; -- "Associated with Turkey", from the import
  c_sent   CONSTANT uuid := '08e34a0b-1f53-40c1-bbe7-6979ccda1e6a'; -- its one sentence on live
  c_pin    CONSTANT uuid := '32d0d5f5-d114-4ef4-8de1-9892de24a3b9'; -- the "unlayered" pin
  c_assoc  CONSTANT uuid := '8be084bc-25d4-50b6-a400-c77edfc8aecb';
  v_n       integer;
  v_changed integer := 0;
BEGIN
  -- THE GUARD: the live dish with its live association, or nothing happens.
  IF NOT EXISTS (SELECT 1 FROM public.dishes d JOIN public.dish_place_associations a ON a.dish_id = d.id
                  WHERE d.id = c_dish AND d.slug = 'musakka-turkish' AND a.id = c_legacy) THEN
    RAISE NOTICE 'gus-268 down: the live dish is not in this database -- skipped cleanly';
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.dish_place_associations WHERE id = c_assoc) THEN
    RAISE NOTICE 'gus-268 down: nothing to undo';
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.description_sentences WHERE id = c_sent AND text = $gus268$Fried eggplant with minced meat and onion, often with tomato and long green peppers on top, and no white sauce. It can be cooked in a pan on the stove, layered in a tray, or turned out upside down on a copper plate. A poet in Istanbul already had a wish for it in the eighteenth century.$gus268$) THEN
    RAISE EXCEPTION 'gus-268 down: the intro was edited since; not undone';
  END IF;
  DELETE FROM public.dish_place_associations WHERE id = c_assoc;
  UPDATE public.dish_place_associations SET publication_state = 'published', updated_at = now() WHERE id = c_legacy;
  DELETE FROM public.citations WHERE id IN ('19415e16-96a7-53b3-8e1c-dafab5389e12', 'f035a208-dbe4-596b-8d3b-a4528bcaec21');
  DELETE FROM public.dish_ingredients WHERE dish_id = c_dish;
  DELETE FROM public.ingredients i
   WHERE i.created_by = 'gus-268' AND i.status = 'draft'
     AND NOT EXISTS (SELECT 1 FROM public.dish_ingredients x WHERE x.ingredient_id = i.id)
     AND NOT EXISTS (SELECT 1 FROM public.recipe_ingredients x WHERE x.ingredient_id = i.id);
  DELETE FROM public.description_sentences WHERE dish_id = c_dish AND field::text = 'long' AND locale = 'en';
  UPDATE public.description_sentences SET text = $gus268$A Turkish aubergine dish of fried slices in tomato-pepper meat sauce, typically without béchamel and often served with pilav.$gus268$ WHERE id = c_sent;
  UPDATE public.dishes SET short_description = $gus268$A Turkish aubergine dish of fried slices in tomato-pepper meat sauce, typically without béchamel and often served with pilav.$gus268$, long_description = NULL,
         disambiguation_summary = $gus268$Unlike Greek baked béchamel moussaka, Turkish patlıcan musakka is an unlayered stovetop braise of sautéed eggplant, minced meat, tomatoes, and green peppers with no dairy custard.$gus268$, updated_at = now()
   WHERE id = c_dish;
  INSERT INTO public.dish_locations (id, dish_id, location_type, latitude, longitude, label, country_code, admin_region, notes)
  VALUES (c_pin, c_dish, 'variation_point', 41.0082, 28.9784, $gus268$Istanbul (Stovetop Patlıcan Musakka)$gus268$, 'TR', 'Istanbul', $gus268$Unlayered stovetop braised eggplant and minced meat without béchamel.$gus268$)
  ON CONFLICT (id) DO NOTHING;
  UPDATE public.dish_sensory_profiles SET flavor_tags = ARRAY['savory', 'tangy', 'garlicky', 'earthy'], updated_at = now() WHERE dish_id = c_dish;
  UPDATE public.dish_accompaniments SET frequency = 'essential', updated_at = now()
   WHERE id = '95a877da-71d8-47f5-a7c3-606d256d02f9' AND dish_id = c_dish;
  RAISE NOTICE 'gus-268 down: the page is as it was';
END $$;

COMMIT;
