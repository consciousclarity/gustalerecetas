-- Rollback of gus-270: takes the draft of soto out again, the ingredients of
-- soto-ayam, and the catalogue rows the migration made, where
-- nothing else uses them. It refuses once soto is published: then a page is
-- live, and taking it down is a decision, not a rollback.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_child CONSTANT uuid := 'ba0f4361-a550-5865-b954-974e77a9ba6f';
  c_dish  CONSTANT uuid := '4918e92c-6e59-5a1c-b48b-a49a52d188ac';
  v_n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = c_dish AND slug = 'soto') THEN
    RAISE NOTICE 'gus-270 down: the dish is not in this database -- skipped cleanly';
    RETURN;
  END IF;
  IF (SELECT status FROM public.dishes WHERE id = c_dish) = 'published' THEN
    RAISE EXCEPTION 'gus-270 down: the page is published; not a rollback';
  END IF;
  DELETE FROM public.citations WHERE id IN ('6b17fb86-65b5-5648-b499-f355e552eb78', '1d32dff7-d19f-5be7-bd46-be4cdecc847d', 'ecd01a17-78a3-5872-966f-9edccc24adf2', '18e4a30d-e692-5622-a426-5d40886fbdac');
  DELETE FROM public.dish_ingredients WHERE dish_id = c_child;
  DELETE FROM public.dishes WHERE id = c_dish;
  UPDATE public.description_sentences SET text = $gus270$An Indonesian clear chicken soup fragrant with turmeric, lemongrass, and lime leaves, served with rice or vermicelli, shredded chicken, boiled egg, bean sprouts, and crispy shallots.$gus270$ WHERE id = '6cdbadaf-a67c-404d-b191-67764f961b55' AND text = $gus270$Chicken boiled until tender, pulled into shreds and served in its clear, golden broth with turmeric, ginger, cloves and cinnamon. In the state cookbook of 1967 crushed fried garlic goes on top. Glass noodles, bean sprouts and potato crisps may go in too, and rice is eaten with it.$gus270$;
  UPDATE public.dishes SET short_description = $gus270$An Indonesian clear chicken soup fragrant with turmeric, lemongrass, and lime leaves, served with rice or vermicelli, shredded chicken, boiled egg, bean sprouts, and crispy shallots.$gus270$, updated_at = now() WHERE id = c_child AND short_description = $gus270$Chicken boiled until tender, pulled into shreds and served in its clear, golden broth with turmeric, ginger, cloves and cinnamon. In the state cookbook of 1967 crushed fried garlic goes on top. Glass noodles, bean sprouts and potato crisps may go in too, and rice is eaten with it.$gus270$;
  UPDATE public.dish_sensory_profiles SET flavor_tags = array_append(flavor_tags, 'herbaceous') WHERE dish_id = c_child AND NOT 'herbaceous' = ANY (flavor_tags);
  UPDATE public.dish_sensory_profiles SET flavor_tags = array_append(flavor_tags, 'citrusy') WHERE dish_id = c_child AND NOT 'citrusy' = ANY (flavor_tags);
  DELETE FROM public.ingredients i
   WHERE i.created_by = 'gus-270' AND i.status = 'draft'
     AND NOT EXISTS (SELECT 1 FROM public.dish_ingredients x WHERE x.ingredient_id = i.id)
     AND NOT EXISTS (SELECT 1 FROM public.recipe_ingredients x WHERE x.ingredient_id = i.id);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE 'gus-270 down: the draft is gone, with % ingredient(s). The source rows stay: they are true and harmless', v_n;
END $$;

COMMIT;
