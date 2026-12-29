-- Rollback for gus-265-greek-moussaka-list.sql: the old list, the old texts,
-- the old dates and the old marker. The same guard, the same comparison:
-- anything that is neither new nor old stops the rollback. The ingredient
-- rows that come back get new row ids; nothing refers to the old ones.

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_dish  CONSTANT uuid := '00000000-0000-0000-0000-000000000020';
  c_mark  CONSTANT uuid := 'bcbc32be-9acb-4148-ab18-925ef77699b7'; -- its first sentence on live
  c_prep  CONSTANT uuid := '2d3c8d40-1bc4-4e70-9717-85cf369dcca8';
  c_salad CONSTANT uuid := '227d7674-71ff-42f7-b745-ff73cfb9974f';
  c_part  CONSTANT uuid := '02511643-7d6e-47ab-ae98-2e99444db35a'; -- marker 2, "Minced meat"
  v_n       integer;
  v_changed integer := 0;
BEGIN
  -- THE GUARD: the LIVE dish, or nothing happens. The test databases hold a
  -- dish with the same id and slug from the seed, so the row id of its first
  -- sentence on live is part of the question.
  IF NOT EXISTS (SELECT 1 FROM public.dishes d JOIN public.description_sentences s ON s.dish_id = d.id
                  WHERE d.id = c_dish AND d.slug = 'moussaka-greek' AND s.id = c_mark) THEN
    RAISE NOTICE 'gus-265 down: the live dish is not in this database -- skipped cleanly';
    RETURN;
  END IF;

  -- 2. THE INGREDIENT LIST: what stands there, what will stand there.
  CREATE TEMP TABLE gus265_old (slug text PRIMARY KEY, position integer, quantity text, unit text, is_optional boolean, role text, note text) ON COMMIT DROP;
  INSERT INTO gus265_old VALUES
    ('eggplant', 0, NULL::text, NULL::text, false, 'core', NULL::text),
    ('potato', 1, NULL::text, NULL::text, false, 'core', NULL::text),
    ('beef-mince', 2, NULL::text, NULL::text, false, 'core', NULL::text),
    ('bechamel', 3, NULL::text, NULL::text, false, 'core', NULL::text),
    ('onion', 4, NULL::text, NULL::text, false, 'core', NULL::text),
    ('olive-oil', 5, NULL::text, NULL::text, false, 'core', NULL::text),
    ('white-wine', 6, NULL::text, NULL::text, false, 'core', NULL::text),
    ('tomato-paste', 7, NULL::text, NULL::text, false, 'core', NULL::text),
    ('cinnamon', 8, NULL::text, NULL::text, false, 'core', NULL::text),
    ('plain-butter', 9, NULL::text, NULL::text, false, 'core', NULL::text),
    ('wheat-flour', 10, NULL::text, NULL::text, false, 'core', NULL::text),
    ('whole-milk', 11, NULL::text, NULL::text, false, 'core', NULL::text),
    ('whole-egg', 12, NULL::text, NULL::text, false, 'core', NULL::text),
    ('nutmeg', 13, NULL::text, NULL::text, false, 'core', NULL::text),
    ('table-salt', 14, NULL::text, NULL::text, false, 'core', NULL::text),
    ('black-pepper', 15, NULL::text, NULL::text, false, 'core', NULL::text),
    ('grated-cheese', 16, NULL::text, NULL::text, true, 'optional', NULL::text),
    ('lamb-mince', 17, NULL::text, NULL::text, true, 'optional', 'In place of beef, in Larousse’s French recipe.');
  CREATE TEMP TABLE gus265_new (slug text PRIMARY KEY, position integer, quantity text, unit text, is_optional boolean, role text, note text) ON COMMIT DROP;
  INSERT INTO gus265_new VALUES
    ('eggplant', 0, '4', 'medium', false, 'core', NULL::text),
    ('lamb-mince', 1, '500', 'g', false, 'core', NULL::text),
    ('tomato', 2, '400', 'g', false, 'core', NULL::text),
    ('bechamel', 3, '500', 'ml', false, 'core', NULL::text),
    ('onion', 4, NULL::text, NULL::text, false, 'core', NULL::text),
    ('garlic', 5, NULL::text, NULL::text, false, 'core', NULL::text),
    ('potato', 6, NULL::text, NULL::text, false, 'core', NULL::text),
    ('carrot', 7, NULL::text, NULL::text, true, 'optional', NULL::text),
    ('whole-egg', 8, NULL::text, NULL::text, false, 'core', NULL::text),
    ('whole-milk', 9, NULL::text, NULL::text, false, 'core', NULL::text),
    ('wheat-flour', 10, NULL::text, NULL::text, false, 'core', NULL::text),
    ('plain-butter', 11, NULL::text, NULL::text, false, 'core', NULL::text),
    ('olive-oil', 12, NULL::text, NULL::text, false, 'core', NULL::text),
    ('table-salt', 13, NULL::text, NULL::text, false, 'core', NULL::text),
    ('black-pepper', 14, NULL::text, NULL::text, false, 'core', NULL::text),
    ('bay-leaf', 15, NULL::text, NULL::text, false, 'core', NULL::text),
    ('nutmeg', 16, NULL::text, NULL::text, false, 'core', NULL::text),
    ('cinnamon', 17, NULL::text, NULL::text, false, 'core', NULL::text),
    ('allspice', 18, NULL::text, NULL::text, false, 'core', NULL::text),
    ('kefalotyri', 19, NULL::text, NULL::text, false, 'core', NULL::text),
    ('tomato-paste', 20, NULL::text, NULL::text, true, 'optional', NULL::text),
    ('parsley', 21, NULL::text, NULL::text, true, 'optional', NULL::text),
    ('beef-mince', 22, NULL::text, NULL::text, true, 'optional', NULL::text);
  CREATE TEMP TABLE gus265_here ON COMMIT DROP AS
    SELECT i.slug, x.position, x.quantity, x.unit, x.is_optional, x.role, x.preparation_note AS note
      FROM public.dish_ingredients x JOIN public.ingredients i ON i.id = x.ingredient_id
     WHERE x.dish_id = c_dish;

  -- A list that is neither the old one nor the new one means that somebody
  -- edited it after this file was written. Then stop.
  IF NOT EXISTS (SELECT 1 FROM ((TABLE gus265_here EXCEPT TABLE gus265_new) UNION ALL (TABLE gus265_new EXCEPT TABLE gus265_here)) z) THEN
    RAISE NOTICE 'gus-265 down: the ingredient list is in place already';
  ELSIF EXISTS (SELECT 1 FROM ((TABLE gus265_here EXCEPT TABLE gus265_old) UNION ALL (TABLE gus265_old EXCEPT TABLE gus265_here)) z)
     OR EXISTS (SELECT 1 FROM public.dish_ingredients WHERE dish_id = c_dish AND (variant_id IS NOT NULL OR regional_scope IS NOT NULL)) THEN
    RAISE EXCEPTION 'gus-265 down: the ingredient list is not the one I know';
  ELSE
    IF (SELECT count(*) FROM gus265_new n JOIN public.ingredients i ON i.slug = n.slug) <> 23 THEN
      RAISE EXCEPTION 'gus-265 down: an ingredient is missing from the catalogue';
    END IF;
    DELETE FROM public.dish_ingredients x USING public.ingredients i
     WHERE x.dish_id = c_dish AND i.id = x.ingredient_id AND i.slug NOT IN (SELECT slug FROM gus265_new);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;
    UPDATE public.dish_ingredients x
       SET position = n.position, quantity = n.quantity, unit = n.unit, is_optional = n.is_optional, role = n.role, preparation_note = n.note
      FROM gus265_new n JOIN public.ingredients i ON i.slug = n.slug
     WHERE x.dish_id = c_dish AND x.ingredient_id = i.id
       AND (x.position, x.quantity, x.unit, x.is_optional, x.role, x.preparation_note) IS DISTINCT FROM (n.position, n.quantity, n.unit, n.is_optional, n.role, n.note);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;
    INSERT INTO public.dish_ingredients (dish_id, ingredient_id, position, quantity, unit, is_optional, role, preparation_note)
    SELECT c_dish, i.id, n.position, n.quantity, n.unit, n.is_optional, n.role, n.note
      FROM gus265_new n JOIN public.ingredients i ON i.slug = n.slug
     WHERE NOT EXISTS (SELECT 1 FROM public.dish_ingredients x WHERE x.dish_id = c_dish AND x.ingredient_id = i.id);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;
  END IF;

  -- 3. MINCED BEEF: its name and its page.
  IF (SELECT count(*) FROM public.ingredients WHERE slug = 'beef-mince'
        AND canonical_name IN ('Beef, minced', 'Beef, minced (lamb alternative)')) <> 1 THEN
    RAISE EXCEPTION 'gus-265 down: beef-mince holds a name I do not know';
  END IF;
  UPDATE public.ingredients SET canonical_name = 'Beef, minced (lamb alternative)', status = 'draft', updated_at = now()
   WHERE slug = 'beef-mince' AND (canonical_name, status) IS DISTINCT FROM ('Beef, minced (lamb alternative)', 'draft');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 4. THE DRAWING: marker 2, "Minced meat", names the meat of the list.
  IF (SELECT count(*) FROM public.dish_anatomy_parts WHERE id = c_part AND dish_id = c_dish
        AND component_ref IN ('beef-mince', 'lamb-mince')) <> 1 THEN
    RAISE EXCEPTION 'gus-265 down: the meat marker of the drawing is not the one I know';
  END IF;
  UPDATE public.dish_anatomy_parts SET component_ref = 'lamb-mince' WHERE id = c_part AND component_ref = 'beef-mince';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 5. THE TEXTS, by live row id: what stands there, what will stand there.
  CREATE TEMP TABLE gus265_sentences (id uuid PRIMARY KEY, old_text text NOT NULL, new_text text NOT NULL) ON COMMIT DROP;
  INSERT INTO gus265_sentences VALUES
    -- short 1
    ('bcbc32be-9acb-4148-ab18-925ef77699b7'::uuid,
     $gus265$Eggplant and potato in layers with minced meat, under a thick béchamel, baked until the top is golden brown. $gus265$,
     $gus265$A baked casserole built in stacked layers: fried aubergine, minced meat cooked with tomato and onion, and a pale sauce poured over the top. $gus265$),
    -- short 2
    ('373c0fa2-3f11-48fb-9094-89ee68019bcb'::uuid,
     $gus265$The recipe of Greece’s tourism board seasons the meat with a pinch of cinnamon. $gus265$,
     $gus265$It is cut into squares and served hot, straight from the dish. $gus265$),
    -- short 3
    ('7cecc6ff-a308-49cc-8462-4cc915e4aa28'::uuid,
     $gus265$The white sauce is a modern part of the dish: the cookbook author Nikolaos Tselementes brought it into Greek cooking in the early twentieth century.$gus265$,
     $gus265$An aubergine- or potato-based dish common in the Balkans and Middle East, often made with ground meat and differing in local and regional versions.$gus265$),
    -- long 1
    ('e768847b-8e6a-45f6-a247-f36301f48c31'::uuid,
     $gus265$A modern Greek dictionary defines mousakás with its sauce: minced meat with eggplant or potatoes, béchamel poured over it, baked in the oven. $gus265$,
     $gus265$Greek moussaka is a layered bake whose ingredients are cooked separately and then stacked in a shallow pan. $gus265$),
    -- long 2
    ('a909b554-8559-485b-9ed1-6599beb21e2c'::uuid,
     $gus265$The tourism board’s recipe uses both vegetables, with beef, onion, white wine and a spoon of tomato paste. Larousse’s French recipe takes lamb and fresh tomatoes, and says that lamb is the tradition.

$gus265$,
     $gus265$Sliced aubergine is fried and drained, minced meat — usually lamb — is browned and simmered with tomato and onion, and the two go down in alternating courses. $gus265$),
    -- long 3
    ('353572b1-a9b5-4297-81ba-15dfb9315e95'::uuid,
     $gus265$Nikolaos Tselementes wanted Greek food to be closer to French food. $gus265$,
     $gus265$The pan is filled with a milk-based sauce, either set with egg into a custard or thickened with flour into a béchamel, and the whole goes into the oven until the top takes colour and the layers have settled into one another.

$gus265$),
    -- long 4
    ('3e0d58be-729b-4e4d-b77b-bb5ea957b367'::uuid,
     $gus265$In his cookbook he argued for béchamel and for fewer spices, against what he called “oriental” influence. $gus265$,
     $gus265$The name reaches English from Greek mousakás and from the other Balkan languages, all of them borrowing from Ottoman Turkish, which had itself taken the word from an Arabic term for a pounded or moistened dish. $gus265$),
    -- long 5
    ('671ee074-2ddf-45ae-875b-7bbd7caa220a'::uuid,
     $gus265$The anthropologist Sofia Grigoriadou counts Greek moussaka among the “traditional” dishes that he invented. Writers do not agree on the year.

$gus265$,
     $gus265$Food historian Charles Perry connects it to an Arabic word for something moistened, which fits a dish that sits in broth.

$gus265$),
    -- long 6
    ('96bf309e-b590-4dd8-a577-fd12d33044d4'::uuid,
     $gus265$It was not the only musaca with béchamel. A cookbook printed in Budapest in 1908 has one of cauliflower and veal. $gus265$,
     $gus265$The word covers quite different food depending on where it is used. $gus265$),
    -- long 7
    ('3e3e7b88-2688-4b83-982f-36db7ef7d675'::uuid,
     $gus265$The woman who sent the recipe in calls it a Greek dish, and says that friends brought it back from their honeymoon in Greece.

$gus265$,
     $gus265$In Romania the meat may be replaced by mushrooms or by sautéed onions and rice, and Greek cooks have also worked out a meatless form suited to fast days. $gus265$),
    -- long 8
    ('fa0df07f-d1f1-44ba-adba-789d9ba9eeba'::uuid,
     $gus265$The word came into Greek from Turkish, and into Turkish from Arabic. In Sofia, a study of students’ food keeps “Greek moussaka” apart from the older Bulgarian musaka: it came in with the restaurants.$gus265$,
     $gus265$Elsewhere in the Balkans and the Middle East, moussaka may rest on aubergine or on potato, and the topping may be a custard, a béchamel or nothing.$gus265$);
  IF (SELECT count(*) FROM gus265_sentences e JOIN public.description_sentences s
        ON s.id = e.id AND s.dish_id = c_dish AND s.text IN (e.old_text, e.new_text)) <> 11
     OR (SELECT count(*) FROM public.description_sentences WHERE dish_id = c_dish AND locale = 'en') <> 11 THEN
    RAISE EXCEPTION 'gus-265 down: a sentence is missing, is new, or holds a text I do not know';
  END IF;
  UPDATE public.description_sentences s SET text = e.new_text
    FROM gus265_sentences e WHERE s.id = e.id AND s.text = e.old_text;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  UPDATE public.dishes d
     SET short_description = (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                               WHERE s.dish_id = c_dish AND s.field::text = 'short' AND s.locale = 'en'),
         long_description  = (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                               WHERE s.dish_id = c_dish AND s.field::text = 'long' AND s.locale = 'en')
   WHERE d.id = c_dish AND v_n > 0;

  -- The note on the relatives of the dish, and the two dates.
  IF (SELECT count(*) FROM public.dishes d WHERE d.id = c_dish AND d.disambiguation_summary IN (
        $gus265$Greek moussaka is baked under a thick béchamel; the Turkish musakka on record has none. The word came into Greek from Turkish. Nikolaos Tselementes brought the white sauce into Greek cooking in the early twentieth century, and writers do not agree on the year.$gus265$,
        $gus265$Greek moussaka shares an Arabic-Ottoman etymological root (musaqqa'a) with Turkish musakka and Levantine maghmour. Its modern form — a layered oven-baked casserole topped with a thick béchamel — was popularized by Nikolaos Tselementes in the 1920s; the attribution is disputed, as Nikolaos Vasilakis published a béchamel «Μουσακά α λα Τούρκα» in 1892.$gus265$)) <> 1 THEN
    RAISE EXCEPTION 'gus-265 down: the note on the relatives holds a text I do not know';
  END IF;
  UPDATE public.dishes d SET disambiguation_summary =
        $gus265$Greek moussaka shares an Arabic-Ottoman etymological root (musaqqa'a) with Turkish musakka and Levantine maghmour. Its modern form — a layered oven-baked casserole topped with a thick béchamel — was popularized by Nikolaos Tselementes in the 1920s; the attribution is disputed, as Nikolaos Vasilakis published a béchamel «Μουσακά α λα Τούρκα» in 1892.$gus265$
   WHERE d.id = c_dish AND d.disambiguation_summary =
        $gus265$Greek moussaka is baked under a thick béchamel; the Turkish musakka on record has none. The word came into Greek from Turkish. Nikolaos Tselementes brought the white sauce into Greek cooking in the early twentieth century, and writers do not agree on the year.$gus265$;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dishes d SET origin_date_earliest = 1920, origin_date_latest = 1950
   WHERE d.origin_date_earliest IS NOT DISTINCT FROM NULL AND d.origin_date_latest IS NOT DISTINCT FROM NULL AND d.id = c_dish;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 6. THE PREPARATION, and the salad that quoted a source without a salad.
  IF (SELECT count(*) FROM public.dish_preparations WHERE id = c_prep AND dish_id = c_dish AND steps IN (
        $gus265$Sauté the onions in olive oil and add the minced beef. Add tomato paste dissolved in water, cinnamon, salt and pepper, and simmer. Brown the potatoes in a pan and grill the eggplants until lightly cooked. Layer the potatoes, half of the eggplants, the meat and the rest of the eggplants, spread the béchamel on top, and bake at a moderate temperature until it is golden brown. The recipe lists a glass of white wine without saying when it goes in.$gus265$,
        $gus265$Brown the minced lamb with onion, garlic, cinnamon, and allspice; simmer until thick. Fry the eggplant slices. Layer eggplant and meat sauce in a baking dish, top with béchamel and kefalotyri, and bake at 180°C until golden.$gus265$)) <> 1 THEN
    RAISE EXCEPTION 'gus-265 down: the preparation holds a text I do not know';
  END IF;
  UPDATE public.dish_preparations SET duration_minutes = 90, steps =
        $gus265$Brown the minced lamb with onion, garlic, cinnamon, and allspice; simmer until thick. Fry the eggplant slices. Layer eggplant and meat sauce in a baking dish, top with béchamel and kefalotyri, and bake at 180°C until golden.$gus265$
   WHERE id = c_prep AND steps =
        $gus265$Sauté the onions in olive oil and add the minced beef. Add tomato paste dissolved in water, cinnamon, salt and pepper, and simmer. Brown the potatoes in a pan and grill the eggplants until lightly cooked. Layer the potatoes, half of the eggplants, the meat and the rest of the eggplants, spread the béchamel on top, and bake at a moderate temperature until it is golden brown. The recipe lists a glass of white wine without saying when it goes in.$gus265$;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  UPDATE public.dish_accompaniments
     SET source_id = '338d993e-3554-57fa-aef4-0206f01c6b01'::uuid, evidence_status = 'likely', scope_note = $gus265$Corroborated by verified depth bundle (s10-larousse-moussaka).$gus265$, updated_at = now()
   WHERE id = c_salad AND dish_id = c_dish AND source_id IS NOT DISTINCT FROM NULL::uuid AND evidence_status = 'unverified';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- 7. The two catalogue rows go again, if the migration made them and
  --    nothing else uses them.
  DELETE FROM public.ingredients i
   WHERE i.slug IN ('white-wine', 'grated-cheese') AND i.status = 'draft' AND i.created_by = 'gus-265'
     AND NOT EXISTS (SELECT 1 FROM public.dish_ingredients x WHERE x.ingredient_id = i.id)
     AND NOT EXISTS (SELECT 1 FROM public.recipe_ingredients x WHERE x.ingredient_id = i.id);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;

  -- The rebuild notice, only when this run changed something.
  IF v_changed > 0 THEN
    UPDATE public.dishes SET updated_at = now() WHERE id = c_dish;
  END IF;
  RAISE NOTICE 'gus-265 down: % change(s) landed this run', v_changed;
END $$;

COMMIT;
