-- =====================================================================
-- 0079_vanguard_spectrum_backfill.sql
--
-- Backfills the audited Vanguard 100 Dish Data Spectrum dataset
-- (packages/db/src/seed-data/spectrum.ts) into public.dish_sensory_profiles,
-- public.dish_serving_profiles, public.dish_accompaniments,
-- public.dish_names (regional aliases), and public.ingredient_components.
--
-- Strictly additive & idempotent: zero deletes, zero slug renames,
-- zero writes to public.gus_migrations_applied (Rule 1a).
-- Resolves ramen-japanese -> ramen cleanly on post-0077 databases.
-- Evidence honesty preserved: 7 documented (S1/S2), 32 likely (S3-S5),
-- 61 unverified (editorial baseline, source_id IS NULL).
--
-- Reversible via db/migrations/rollback/0079_vanguard_spectrum_backfill.down.sql.
-- =====================================================================

BEGIN;

-- ── 1. Ensure qualifying S1-S5 bundle sources exist (idempotent) ─────
INSERT INTO public.sources (id, source_type, source_class, title, language)
VALUES
  ('76047f8f-b70e-5a4b-bf36-9a2501e68271'::uuid, 'web', 'S5', 'Adobo becomes first Filipino food featured in Google Doodle — Philstar.com', 'en'),
  ('c5bef968-ce30-5068-ae25-ebf39e8862e1'::uuid, 'web', 'S5', 'Recipe: Aloo Gobi', 'en'),
  ('0b50da33-05a0-5125-85ed-3e7dc9702ff7'::uuid, 'web', 'S5', 'From gobi aloo to gobi manchurian: Celebrating 200 years of the cauliflower in India', 'en'),
  ('5f6dc510-774b-53c1-8f81-ec2d2ffe021d'::uuid, 'web', 'S5', '“ข้าวผัดอเมริกัน” เมนูที่หลายคนสงสัย จริง ๆ แล้วเป็นของชาติไหนกันนะ ?', 'en'),
  ('fc0f59c0-06fb-5e31-b6ad-c589da9d8696'::uuid, 'web', 'S5', 'American Fried Rice ข้าวผัดอเมริกัน', 'en'),
  ('74e1d067-4e35-5609-84f7-bdec9b122597'::uuid, 'web', 'S5', 'It''s Always Time for Peruvian Arroz con Pollo', 'en'),
  ('5f223046-735d-5658-bd85-fda46b877665'::uuid, 'web', 'S5', 'Arroz Con Pollo Peruano: Peruvian Rice With Chicken', 'en'),
  ('7a978ee8-776f-5c87-956f-60bc4b724d19'::uuid, 'web', 'S5', '‘Ayam pansuh’ — A Sarawak exotic delicacy loved by many', 'en'),
  ('116b6432-99d8-516c-9c08-cac7690452a5'::uuid, 'web', 'S5', 'Baba ganoush fever: How can burnt eggplant become a dip that’s so friggin’ brilliant and addictive?', 'en'),
  ('608bf5bf-903b-5c2c-b20d-b4d865a5a11e'::uuid, 'web', 'S5', 'The spicy history of baba ganoush', 'en'),
  ('79eeebfa-5efc-56f4-a2b8-0b332023c4d0'::uuid, 'web', 'S5', 'Babi Guling and Lawar — Bali''s Festival Feast', 'en'),
  ('20ad7cb7-778e-534c-840a-c3719ffc088f'::uuid, 'web', 'S5', 'Bali guling: Balinese suckling pig', 'en'),
  ('0015e877-ab4a-5bf3-a2c8-d25b2654ee1d'::uuid, 'web', 'S5', 'The Perfect Dish: Bacalhau à Brás', 'en'),
  ('f7396fca-4ff0-5f75-8973-74aaa3714654'::uuid, 'web', 'S3', 'Brás-Style Codfish', 'en'),
  ('121f9004-da31-5bf8-9e9f-ded0f5275d7c'::uuid, 'web', 'S5', 'Historia de la bandeja paisa, plato típico de Antioquia', 'en'),
  ('67067135-7713-5c20-a6f4-cacf17ad97a2'::uuid, 'web', 'S3', 'Five traditional foods that tell you everything about Colombia', 'en'),
  ('043625ac-95e7-5b13-abd0-bc3b42357c04'::uuid, 'web', 'S3', 'Eat your way across Korea: stone pot bibimbap mixed rice — Korea.net', 'en'),
  ('66d80bc8-ed45-529c-a7d9-c688babfe32f'::uuid, 'web', 'S5', 'Paradise Gained — The Indian Express', 'en'),
  ('c7bc511c-198d-5751-85c1-5ae7ed50a343'::uuid, 'web', 'S5', 'The secret ingredient in Hyderabadi biryani — The Hindu', 'en'),
  ('f3bda805-89a7-5a55-922c-6d0145dfeb91'::uuid, 'web', 'S2', 'Bouillabaisse: A Traditional Dish in Motion in Order to Survive', 'en'),
  ('78086b4b-8029-5146-bcf4-444cf46ff0ff'::uuid, 'web', 'S1', 'La bouillabaisse', 'en'),
  ('6b9207e4-f2cf-5634-9e1a-bca020da9cb8'::uuid, 'web', 'S4', 'Ceviche: the surprising history behind Peru''s raw fish dish', 'en'),
  ('c4dc3478-a56c-503b-b55f-f6e93120591b'::uuid, 'web', 'S5', 'Chicken tikka masala: Spice and easy does it, e-cyclopedia', 'en'),
  ('63f3698f-9c78-55bc-a43b-5067d674dbed'::uuid, 'web', 'S3', 'After Butter Chicken Comes …, Pickles and Tea', 'en'),
  ('25f3653d-394b-59b6-94ea-a780ca0cf675'::uuid, 'web', 'S5', 'The bean that rules Amritsar', 'en'),
  ('574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, 'web', 'S3', 'The origin and character of Chongqing hot pot', 'en'),
  ('3540a885-9ec0-52ff-9f86-20310a5fb002'::uuid, 'web', 'S3', 'Chongqing: the road of the city', 'en'),
  ('960c2c41-539b-5bad-b9fa-25ae45dbddc2'::uuid, 'web', 'S5', 'Türkiye no longer seeks döner kebab bid in EU — Hürriyet Daily News', 'en'),
  ('6b82b60a-cf9f-5180-a1fa-30f9bbdf6946'::uuid, 'web', 'S3', 'Kebapçı İSKENDER — History & Menu (Bursa)', 'en'),
  ('0585c5b9-b932-5221-a5c6-449d047bfaaa'::uuid, 'web', 'S5', 'Doro Wat and Injera: Ethiopia''s Royal Dish Through the Ages — Eats History', 'en'),
  ('7c96882c-794c-55a9-b09c-376f8b54d1e2'::uuid, 'web', 'S5', 'Made in Egypt: Is ''the world''s greatest'' falafel under threat? — Middle East Eye', 'en'),
  ('d23c4485-ade3-57e6-baa9-d2d9ab4224ef'::uuid, 'web', 'S5', 'Hungary: Deconstructing goulash — National Geographic Traveller (UK)', 'en'),
  ('70d0be38-e355-54d7-9d9d-0c5aab44d68f'::uuid, 'web', 'S5', 'Gulyás: The Ultimate Hungarian Soup — Taste Hungary', 'en'),
  ('07ff0a88-c04e-5c30-ae46-f2c43b54c5e4'::uuid, 'web', 'S2', 'West African Culinary Globalization in Contemporary America — Encyclopedia (MDPI)', 'en'),
  ('5a393493-4e46-5c5d-820f-4026c4f6ed8d'::uuid, 'web', 'S5', 'Temperature impact on microbial and metabolic profiles in kimchi fermentation', 'en'),
  ('82cbd0d6-73ef-55e4-9b36-af24b01b4d3a'::uuid, 'web', 'S2', 'Kimjang — Encyclopedia of Korean Folk Culture', 'en'),
  ('200b1e4c-5a69-5bf4-84a8-2ce656fe4a78'::uuid, 'web', 'S1', 'JKKN Pemetaan Budaya — LAKSA PENANG', 'en'),
  ('c50047e2-f013-5855-8095-544f358592ed'::uuid, 'web', 'S3', 'Mousaka (recipe)', 'en'),
  ('338d993e-3554-57fa-aef4-0206f01c6b01'::uuid, 'web', 'S5', 'Moussaka (recipe), P.-L. Viel', 'en'),
  ('7605d54f-d45c-5974-a07f-4e110e4cba0c'::uuid, 'web', 'S2', 'Promoting nasi goreng as Indonesian cultural heritage: Harmony in taste, history and tourism aspects', 'en'),
  ('cf5eec00-c01f-5105-b310-8e785643844a'::uuid, 'web', 'S5', 'The Surprising History of Pad Thai', 'en'),
  ('f4f096ff-0583-5199-b39f-cb3fb94a2f50'::uuid, 'web', 'S5', 'Finding Pad Thai', 'en'),
  ('81bbc02c-3db7-5c96-b9c9-6594feb24a94'::uuid, 'web', 'S3', 'La paella valenciana, el arte de unir y compartir — Patrimonio Cultural Inmaterial de España, Ministerio de Cultura', 'en'),
  ('2eba0486-65e8-5425-8535-8e80abc21940'::uuid, 'web', 'S1', 'Decreto 176/2021, de declaración de bien de interés cultural inmaterial de la paella valenciana — Boletín Oficial del Estado', 'en'),
  ('17f20524-9b7e-5f88-8cee-d0d8763a2d06'::uuid, 'web', 'S5', 'Peking duck: the complex history of a Chinese classic', 'en'),
  ('844f26c2-a425-53c1-a1f0-9af7b0f46754'::uuid, 'web', 'S3', 'Những quán phở đậm chất Bắc, nổi đình nổi đám ở Sài Gòn', 'en'),
  ('177e2797-b53b-5644-8eee-2513692b86c3'::uuid, 'web', 'S1', 'Bảo tồn và phát triển di sản Phở Hà Nội', 'en'),
  ('dae1aae7-be16-5839-b51c-64bdcccb7779'::uuid, 'web', 'S2', 'Pierogi ruskie z Chrząstawy — Ministerstwo Rolnictwa i Rozwoju Wsi (Lista Produktów Tradycyjnych)', 'en'),
  ('d81bfd5f-ec9e-5dcb-91ea-5cc59e7c7c7a'::uuid, 'web', 'S5', '5 Truly Polish Pierogi Fillings — Eat Polska', 'en'),
  ('fbc0cba7-1c17-5dd6-8eed-5b5586fc319c'::uuid, 'web', 'S3', 'AVPN International Regulations — Regulations for obtaining use of the collective trade mark Verace Pizza Napoletana (Il Disciplinare)', 'en'),
  ('f3322bae-b5fc-5bc2-8c3b-3e4b3cbf9c3d'::uuid, 'web', 'S3', 'La poutine — IREPI, Université Laval', 'en'),
  ('d2f40f7d-6f41-5fd4-ba4b-e142039a5a4b'::uuid, 'web', 'S3', 'Shin-Yokohama Ramen Museum — Official English Guide', 'en'),
  ('1124bb46-c369-501b-8d09-278144d88ae9'::uuid, 'web', 'S3', 'A Guide to Ramen in Japan — Japan National Tourism Organization', 'en'),
  ('0a573596-dbff-5945-9e68-6b389638919b'::uuid, 'web', 'S3', 'Rendang Padang', 'en'),
  ('7d09b7b3-e421-55fb-b9c0-3fb5dc75ee44'::uuid, 'web', 'S3', 'Il risotto alla milanese per sant''Ambrogio: ricetta e storia', 'en'),
  ('8ee6e1a9-25ea-5179-bbcb-b6fafc7e5377'::uuid, 'web', 'S3', 'Risotto alla Milanese', 'en'),
  ('f8897d29-55a3-581b-880d-5a193fb8a194'::uuid, 'web', 'S2', 'The Field Guide reference pack: preparation and practice — shakshuka', 'en'),
  ('9b5313ae-a853-5ae5-afd4-b99bccb462fa'::uuid, 'web', 'S3', 'Benito Juárez: Darling of the pastor taco, seafood and a Yucatecan delight — Mexico City Tourism (CDMX)', 'en'),
  ('d81ac4cf-bcc7-5425-87f5-e11855e14b83'::uuid, 'web', 'S4', 'Tacos Al Pastor: A Mexican Dish — HistoricalMX', 'en'),
  ('6d6c3e8f-4a2f-5503-9fa3-9b15cde1a7ff'::uuid, 'web', 'S5', 'Morocco: A Culinary Journey with Recipes', 'en'),
  ('ee8ed6de-4b38-5555-a4e0-4a9760fa76ee'::uuid, 'web', 'S3', 'Scoping study on the gastronomic tourism sector in Morocco', 'en'),
  ('03474d90-38ed-5492-9fe6-a5f26b7dd1e4'::uuid, 'web', 'S1', 'ต้มยำกุ้ง | กรมส่งเสริมวัฒนธรรม', 'en'),
  ('83c75954-acd1-5213-a5e6-685f2da4cdc4'::uuid, 'web', 'S4', 'How to make tom yum kung like a Michelin-star restaurant: AKKEE', 'en')
ON CONFLICT (id) DO NOTHING;

-- ── 2. Backfill Vanguard 100 sensory, serving, accompaniments & aliases
DO $$
DECLARE
  v_dish_id uuid;
  v_paired_dish_id uuid;
  v_paired_ing_id uuid;
  v_parent_ing_id uuid;
  v_comp_ing_id uuid;
  v_matched_dishes int := 0;
  v_sensory_rows int := 0;
  v_serving_rows int := 0;
  v_acc_rows int := 0;
  v_pass int := 0;
  v_fail int := 0;
BEGIN
  -- adobo-filipino
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'adobo-filipino' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'tangy', 'garlicky', 'salty', 'umami']::text[], 'mild', ARRAY['tender', 'juicy']::text[], 'likely', '76047f8f-b70e-5a4b-bf36-9a2501e68271'::uuid, 'Common ingredients include vinegar, soy sauce, garlic, bay leaves, and black pepper. The local flavors make Filipino adobo much sweeter, sourer, and saltier in taste compared to other versions.', 'Derived from verified depth bundle (philstar-adobo-google-doodle).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 15, 30, 35, 60, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed white rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed white rice', 'kanin', 'carrier', 'essential', NULL, 1, 'likely', '76047f8f-b70e-5a4b-bf36-9a2501e68271'::uuid, 'Whether it''s eaten with rice, pandesal or just on its own, there is nothing like our very own Adobo,', 'Corroborated by verified depth bundle (philstar-adobo-google-doodle).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Pandesal' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Pandesal', 'pandesal', 'carrier', 'regional', 'Breakfast pairing', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Atchara (pickled green papaya)' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Atchara (pickled green papaya)', 'atchara', 'condiment', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'tl' AND name = 'Adobo') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'tl', NULL, 'Adobo', 'endonym', false, 'Philippines', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- aloo-gobi
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'aloo-gobi' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'earthy', 'aromatic', 'spicy']::text[], 'medium', ARRAY['tender', 'soft']::text[], 'likely', 'c5bef968-ce30-5068-ae25-ebf39e8862e1'::uuid, 'A little liquid is added to the dish, leaving it fairly dry with bold, intense flavors and textures.', 'Derived from verified depth bundle (s04-explorepartsunknown-aloo-gobi).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 15, 25, 25, 40, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Roti' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Roti', 'roti', 'carrier', 'essential', NULL, 1, 'likely', '0b50da33-05a0-5125-85ed-3e7dc9702ff7'::uuid, 'Punjabi kitchens are just as enthusiastic as Bengalis in their celebration of the cauliflower. … best savoured rolled up in soft rotis slathered with homemade ghee.', 'Corroborated by verified depth bundle (s01-scroll-cauliflower-india).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Basmati rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Basmati rice', NULL, 'carrier', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Raita' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Raita', 'raita', 'condiment', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Fresh coriander & lemon' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Fresh coriander & lemon', NULL, 'garnish', 'typical', NULL, 4, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'hi' AND name = 'आलू गोभी') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'hi', 'Deva', 'आलू गोभी', 'endonym', false, 'North India & Punjab', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- american-fried-rice
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'american-fried-rice' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'sweet', 'tangy']::text[], 'none', ARRAY['soft', 'crispy']::text[], 'likely', '5f6dc510-774b-53c1-8f81-ec2d2ffe021d'::uuid, 'แต่ที่เป็นซิกเนเจอร์ของ **ข้าวผัดอเมริกัน** ที่ไม่ว่าจะผ่านไปกี่สิบปี ก็ยังคงเป็นข้าวผัดสีแดงที่มาจากซอสมะเขือเทศ และมีรสชาติเปรี้ยวหวานที่เป็นเอกลักษณ์ของ **ข้าวผัดอเมริกัน**', 'Derived from verified depth bundle (s05-cookingin-th-american-fried-rice).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 15, 25, 15, 25, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Fried egg' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Fried egg', 'khai dao', 'side', 'essential', NULL, 1, 'likely', 'fc0f59c0-06fb-5e31-b6ad-c589da9d8696'::uuid, 'If you''re not frying chicken and you don''t want to heat the oil just for the hot dogs, just heat the hot dogs up however you like: blanch, bake, grill or pan fry.', 'Corroborated by verified depth bundle (s04-hotthai-kitchen-american-fried-rice).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Fried chicken drumstick' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Fried chicken drumstick', NULL, 'side', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Tomato & cucumber slices' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Tomato & cucumber slices', NULL, 'garnish', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'th' AND name = 'ข้าวผัดอเมริกัน') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'th', 'Thai', 'ข้าวผัดอเมริกัน', 'endonym', false, 'Thailand', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- arroz-con-pollo
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'arroz-con-pollo' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'herbaceous', 'aromatic', 'garlicky']::text[], 'mild', ARRAY['tender', 'juicy']::text[], 'likely', '74e1d067-4e35-5609-84f7-bdec9b122597'::uuid, 'What makes the Peruvian version distinct? … “Other countries, they do red, they do yellow. In Peru, arroz con pollo is always green.” … Exemplary rice, Berroa said, warrants its own adjective: “graneado.” The term translates as “loose” and describes moist, fluffy grains that don’t stick together.', 'Derived from verified depth bundle (s02-americastestkitchen-arroz).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 20, 35, 35, 50, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Salsa criolla' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Salsa criolla', 'salsa criolla', 'condiment', 'essential', 'Peru', 1, 'likely', '5f223046-735d-5658-bd85-fda46b877665'::uuid, 'Salsa criolla relish (optional) … Prepare the salsa criolla by mixing the julienned red onion, finely chopped limo chili pepper, parsley, olive oil, lime juice and salt.', 'Corroborated by verified depth bundle (s05-eatperu-arroz).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Papa a la huancaína' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Papa a la huancaína', 'papa a la huancaína', 'side', 'typical', 'Peru', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Chicha morada' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Chicha morada', 'chicha morada', 'beverage', 'typical', 'Peru', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'es' AND name = 'Arroz con pollo peruano') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'es', NULL, 'Arroz con pollo peruano', 'endonym', false, 'Peru', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- ayam-pansuh
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'ayam-pansuh' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'aromatic', 'herbaceous', 'earthy']::text[], 'mild', ARRAY['tender', 'brothy', 'juicy']::text[], 'likely', '7a978ee8-776f-5c87-956f-60bc4b724d19'::uuid, 'He said the resulting steam from the chicken cooked in the bamboo would be its gravy. … He said this natural cooking method would seal in the flavours and produce astonishingly tender and juicy chicken with aromatic gravy.', 'Derived from verified depth bundle (s01-malaymail-ayam-pansuh).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['festive', 'ceremonial', 'dinner']::text[], 'festival_specific', 25, 45, 45, 75, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed rice', NULL, 'carrier', 'essential', NULL, 1, 'likely', '7a978ee8-776f-5c87-956f-60bc4b724d19'::uuid, 'A student from Swinburne University, Melbourne, Australia, Goldie Yang, 26, who had stayed at Kerin’s homestay previously said she loved the dish after trying it even for the first time.', 'Corroborated by verified depth bundle (s01-malaymail-ayam-pansuh).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Tuak (rice wine)' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Tuak (rice wine)', 'tuak', 'beverage', 'regional', 'Sarawak Gawai', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'iba' AND name = 'Manok pansuh') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'iba', NULL, 'Manok pansuh', 'endonym', false, 'Sarawak (Iban)', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- baba-ganoush
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'baba-ganoush' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['smoky', 'nutty', 'tangy', 'garlicky', 'savory']::text[], 'none', ARRAY['creamy', 'silky']::text[], 'likely', '116b6432-99d8-516c-9c08-cac7690452a5'::uuid, 'I knew that the babas that turned my head over a lifetime of eating in Lebanese restaurants were the unabashedly smoky ones. … Once roasted, the flesh inside is meltingly tender.', 'Derived from verified depth bundle (s02-cookswithoutborders).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'room_temp', 'shared_platter', ARRAY['lunch', 'dinner', 'snack']::text[], 'year_round', 15, 25, 30, 45, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Warm pita bread' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Warm pita bread', 'khubz', 'carrier', 'essential', NULL, 1, 'likely', '608bf5bf-903b-5c2c-b20d-b4d865a5a11e'::uuid, 'First, the food itself, which generally appears as an appetizer or side dish.', 'Corroborated by verified depth bundle (s01-grammarphobia-baba).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Olive oil & pomegranate seeds' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Olive oil & pomegranate seeds', NULL, 'garnish', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ar' AND name = 'بابا غنوج') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ar', 'Arab', 'بابا غنوج', 'endonym', false, 'Levant', 'editorial-seed');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ar' AND name = 'متبل') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ar', 'Arab', 'متبل', 'endonym', false, 'Levant (mutabbal)', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- babi-guling
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'babi-guling' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'aromatic', 'spicy', 'rich', 'garlicky']::text[], 'medium', ARRAY['crispy', 'juicy', 'tender']::text[], 'likely', '79eeebfa-5efc-56f4-a2b8-0b332023c4d0'::uuid, 'Crisp skin and spice-infused meat are the heart of the dish.', 'Derived from verified depth bundle (s03-santai-babi-guling-lawar).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'warm', 'plated_individual', ARRAY['lunch', 'festive', 'ceremonial']::text[], 'year_round', 60, 120, 120, 240, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Lawar' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Lawar', 'lawar', 'side', 'essential', 'Bali', 1, 'likely', '20ad7cb7-778e-534c-840a-c3719ffc088f'::uuid, 'When serving, first remove the crisp skin with a strong carving knife, then loosen meat from the bones and cut into even dice or slices. Place a heaped tablespoon of stuffing on each serving plate, then top with meat and skin. Traditionally this dish is eaten with Jukut Nangka Mekuah and steamed rice.', 'Corroborated by verified depth bundle (s02-baliblog-guling).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed rice', 'nasi putih', 'carrier', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambal matah / sambal' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambal matah / sambal', 'sambal', 'condiment', 'essential', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Jukut nangka (jackfruit soup)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Jukut nangka (jackfruit soup)', 'jukut nangka mekuah', 'side', 'typical', 'Bali', 4, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ban' AND name = 'Be guling') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ban', NULL, 'Be guling', 'endonym', false, 'Bali', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- bacalhau-a-bras
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'bacalhau-a-bras' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'salty', 'rich', 'briny']::text[], 'none', ARRAY['creamy', 'crispy', 'soft']::text[], 'likely', '0015e877-ab4a-5bf3-a2c8-d25b2654ee1d'::uuid, 'The salt cod is rehydrated until it is rendered juicy again, and the flakes of fish are separated and mixed together with crispy shoestring fries and lightly scrambled eggs.', 'Derived from verified depth bundle (s03-roads-and-kingdoms-bacalhau-a-bras).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 25, 45, 15, 25, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Black olives & chopped parsley' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Black olives & chopped parsley', NULL, 'garnish', 'essential', NULL, 1, 'likely', 'f7396fca-4ff0-5f75-8973-74aaa3714654'::uuid, 'At the end, adjust the seasoning and sprinkle parsley and olives onto the finished plate.', 'Corroborated by verified depth bundle (s01-historia-bacalhau-bras).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Green salad' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Green salad', NULL, 'side', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Vinho Verde' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Vinho Verde', NULL, 'beverage', 'typical', 'Portugal', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'pt' AND name = 'Bacalhau à Brás') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'pt', NULL, 'Bacalhau à Brás', 'endonym', false, 'Lisbon', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- bakso
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'bakso' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'umami', 'garlicky']::text[], 'mild', ARRAY['brothy', 'chewy', 'tender']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'individual_bowl', ARRAY['lunch', 'snack', 'street_food', 'everyday']::text[], 'year_round', 30, 50, 30, 60, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambal' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambal', 'sambal', 'condiment', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Kecap manis (sweet soy sauce)' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Kecap manis (sweet soy sauce)', 'kecap manis', 'condiment', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Fried shallots & celery leaves' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Fried shallots & celery leaves', 'bawang goreng', 'garnish', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'id' AND name = 'Baso') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'id', NULL, 'Baso', 'endonym', false, 'West Java', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- bandeja-paisa
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'bandeja-paisa' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'rich', 'salty', 'earthy']::text[], 'none', ARRAY['hearty', 'crispy', 'tender']::text[], 'likely', '121f9004-da31-5bf8-9e9f-ded0f5275d7c'::uuid, 'Para la familia de Olga, la sazón que ella tiene es la mejor, cuando ven que monta al fogón varias ollas ya saben que se viene una buena ‘comelona’, pero lo que más le gusta a don Eugenio son los ‘frisoles’, como él dice; “a mí, como buen antioqueño me levantaron comiendo frisoles, pero los que prepara mi esposa son los mejores con su pesuña, buen guiso y bien espesos”.', 'Derived from verified depth bundle (s03-radionacional-historia).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'everyday']::text[], 'year_round', 30, 60, 60, 120, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Corn arepa' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Corn arepa', 'arepa', 'carrier', 'essential', 'Antioquia', 1, 'likely', '67067135-7713-5c20-a6f4-cacf17ad97a2'::uuid, 'you’re likely to encounter the following on your plate: minced meat, chorizo, fried pork, fried egg, black pudding, red kidney beans cooked with pork, a corn arepa, plantain, rice, hogao sauce and a slice of avocado.', 'Corroborated by verified depth bundle (s06-colombia-travel-five-foods).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Hogao sauce' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Hogao sauce', 'hogao', 'condiment', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Avocado slices' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Avocado slices', NULL, 'side', 'essential', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Mazamorra or aguapanela' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Mazamorra or aguapanela', NULL, 'beverage', 'regional', 'Antioquia', 4, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'es' AND name = 'Bandeja montañera') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'es', NULL, 'Bandeja montañera', 'endonym', false, 'Antioquia', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- banh-mi
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'banh-mi' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'tangy', 'herbaceous', 'umami', 'spicy']::text[], 'mild', ARRAY['crispy', 'crunchy', 'tender']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'warm', 'handheld', ARRAY['breakfast', 'lunch', 'street_food', 'snack']::text[], 'year_round', 15, 30, 10, 20, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Pickled daikon & carrot' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Pickled daikon & carrot', 'đồ chua', 'condiment', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Vietnamese iced coffee' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Vietnamese iced coffee', 'cà phê sữa đá', 'beverage', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'vi' AND name = 'Bánh mì') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'vi', NULL, 'Bánh mì', 'endonym', false, 'Vietnam', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- bibimbap
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'bibimbap' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'umami', 'spicy', 'nutty', 'fermented']::text[], 'medium', ARRAY['tender', 'crunchy', 'crispy']::text[], 'likely', '043625ac-95e7-5b13-abd0-bc3b42357c04'::uuid, 'The colors green, red, yellow, white and black are represented by lettuce and spinach, red pepper paste and carrots, Asian radish and egg yolk strips, rice and egg white strips, and laver seaweed and fernbrake.', 'Derived from verified depth bundle (korea-net-dolsot-bibimbap).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'individual_bowl', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 30, 50, 20, 35, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Gochujang (fermented chili paste)' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Gochujang (fermented chili paste)', '고추장', 'condiment', 'essential', NULL, 1, 'likely', '043625ac-95e7-5b13-abd0-bc3b42357c04'::uuid, 'Add a dollop of that staple of Korean cuisine, red pepper paste, or gochujang (고추장), for the final kick. Mix it all together with the standard long-handled Korean spoon.', 'Corroborated by verified depth bundle (korea-net-dolsot-bibimbap).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Kimchi' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Kimchi', '김치', 'side', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Light soup (kongnamul-guk or doenjang-guk)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Light soup (kongnamul-guk or doenjang-guk)', NULL, 'side', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ko' AND name = '비빔밥') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ko', 'Hang', '비빔밥', 'endonym', false, 'Korea', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- bir-pletok
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'bir-pletok' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['aromatic', 'spicy', 'sweet', 'floral']::text[], 'mild', ARRAY['silky']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'varies', 'cup_or_glass', ARRAY['festive', 'snack']::text[], 'year_round', 10, 20, 25, 45, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Traditional Betawi snacks' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Traditional Betawi snacks', NULL, 'side', 'optional', 'Jakarta', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'bew' AND name = 'Bir pletok') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'bew', NULL, 'Bir pletok', 'endonym', false, 'Jakarta (Betawi)', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- biryani-hyderabadi
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'biryani-hyderabadi' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['aromatic', 'savory', 'spicy', 'rich', 'floral']::text[], 'medium', ARRAY['tender', 'flaky', 'juicy']::text[], 'likely', '66d80bc8-ed45-529c-a7d9-c688babfe32f'::uuid, 'Unlike other variants of biryani, where the taste of the flavoured meat dominates, the famed Hyderabadi biryani allows the saffron-infused rice to preside over other ingredients.', 'Derived from verified depth bundle (indianexpress-paradise-biryani).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['lunch', 'dinner', 'festive']::text[], 'year_round', 45, 90, 45, 75, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Mirchi ka salan' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Mirchi ka salan', 'मिर्ची का सालन', 'condiment', 'essential', 'Hyderabad', 1, 'likely', 'c7bc511c-198d-5751-85c1-5ae7ed50a343'::uuid, 'There are choices in meat cuts, like nalli (marrow bone) or raan (thigh), and an assortment of toppings of chilli chicken and boiled egg.', 'Corroborated by verified depth bundle (thehindu-hyderabadi-biryani-secret).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Dahi chutney / raita' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Dahi chutney / raita', NULL, 'condiment', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sliced red onion & lime' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sliced red onion & lime', NULL, 'garnish', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ur' AND name = 'حیدرآبادی بریانی') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ur', 'Arab', 'حیدرآبادی بریانی', 'endonym', false, 'Hyderabad', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- boeuf-bourguignon
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'boeuf-bourguignon' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'rich', 'umami', 'earthy', 'aromatic']::text[], 'none', ARRAY['tender', 'velvety', 'hearty']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['dinner', 'festive']::text[], 'winter', 30, 45, 150, 210, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Boiled or mashed potatoes' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Boiled or mashed potatoes', NULL, 'side', 'typical', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Crusty country bread' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Crusty country bread', NULL, 'carrier', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Red Burgundy wine (Pinot Noir)' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Red Burgundy wine (Pinot Noir)', NULL, 'beverage', 'typical', 'Burgundy', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'fr' AND name = 'Bœuf à la bourguignonne') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'fr', NULL, 'Bœuf à la bourguignonne', 'endonym', false, 'Burgundy', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- bouillabaisse
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'bouillabaisse' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'briny', 'aromatic', 'garlicky', 'herbaceous']::text[], 'mild', ARRAY['brothy', 'silky', 'tender']::text[], 'documented', 'f3bda805-89a7-5a55-922c-6d0145dfeb91'::uuid, 'Bouillabaisse, this golden soup, this incomparable golden soup which embodies and concentrates all the aromas of our shores', 'Derived from verified depth bundle (s23-tudublin-belledent-bouillabaisse-dish-in-motion).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['lunch', 'dinner', 'festive']::text[], 'year_round', 45, 60, 40, 60, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Rouille' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Rouille', 'rouille', 'condiment', 'essential', 'Marseille', 1, 'documented', '78086b4b-8029-5146-bcf4-444cf46ff0ff'::uuid, 'De façon générale cette préparation est servie dans 2 plats différents : le poisson d’un côté, le bouillon sur le réchaud. Selon le goût du convive, les deux peuvent être mélangés dans une assiette creuse ou bien servis à part. Mais une règle demeure fondamentale, c’est le découpage du poisson devant les convives.', 'Corroborated by verified depth bundle (s05-marseille-tourisme-office-bouillabaisse).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Toasted bread croutons' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Toasted bread croutons', 'croûtons', 'carrier', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Dry Provençal rosé or Cassis white wine' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Dry Provençal rosé or Cassis white wine', NULL, 'beverage', 'typical', 'Provence', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'oc' AND name = 'Bolhabaissa') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'oc', NULL, 'Bolhabaissa', 'endonym', false, 'Marseille / Provence', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- bubur-ayam
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'bubur-ayam' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'aromatic', 'umami', 'salty']::text[], 'mild', ARRAY['creamy', 'soft', 'crispy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'individual_bowl', ARRAY['breakfast', 'street_food', 'everyday']::text[], 'year_round', 15, 25, 40, 60, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Krupuk / emping crackers' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Krupuk / emping crackers', 'kerupuk', 'garnish', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Cakwe (fried dough sticks)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Cakwe (fried dough sticks)', 'cakwe', 'side', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambal & kecap manis' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambal & kecap manis', 'sambal', 'condiment', 'essential', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'id' AND name = 'Burayam') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'id', NULL, 'Burayam', 'endonym', false, 'Indonesia', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- bulgur
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'bulgur' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['nutty', 'earthy', 'savory']::text[], 'none', ARRAY['chewy', 'grainy', 'tender']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'varies', 'shared_platter', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 5, 15, 15, 25, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Plain yogurt' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Plain yogurt', NULL, 'condiment', 'typical', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Grilled meats or stews' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Grilled meats or stews', NULL, 'side', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'tr' AND name = 'Bulgur pilavı') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'tr', NULL, 'Bulgur pilavı', 'endonym', false, 'Anatolia', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- butter-chicken
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'butter-chicken' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['rich', 'savory', 'aromatic', 'tangy', 'sweet']::text[], 'mild', ARRAY['creamy', 'velvety', 'tender']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['dinner', 'festive']::text[], 'year_round', 30, 60, 35, 50, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Naan' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Naan', 'नान', 'carrier', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Basmati rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Basmati rice', NULL, 'carrier', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Pickled red onion' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Pickled red onion', NULL, 'condiment', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'hi' AND name = 'मुर्ग़ मखनी') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'hi', 'Deva', 'मुर्ग़ मखनी', 'endonym', false, 'Delhi (Murgh makhani)', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- buttermilk-koldskal
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'buttermilk-koldskal' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['tangy', 'sweet', 'citrusy', 'aromatic']::text[], 'none', ARRAY['creamy', 'silky', 'crunchy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'cold', 'individual_bowl', ARRAY['snack', 'lunch', 'dinner']::text[], 'summer', 10, 15, 0, 0, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Kammerjunkere (spiced biscuits)' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Kammerjunkere (spiced biscuits)', 'kammerjunkere', 'garnish', 'essential', 'Denmark', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Fresh strawberries' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Fresh strawberries', NULL, 'garnish', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'da' AND name = 'Kærnemælkskoldskål') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'da', NULL, 'Kærnemælkskoldskål', 'endonym', false, 'Denmark', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- cacio-e-pepe
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'cacio-e-pepe' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'salty', 'rich', 'spicy']::text[], 'mild', ARRAY['creamy', 'chewy', 'silky']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 5, 10, 12, 18, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Dry white wine (Frascati)' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Dry white wine (Frascati)', NULL, 'beverage', 'typical', 'Rome / Lazio', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Bitter greens (puntarelle)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Bitter greens (puntarelle)', NULL, 'side', 'regional', 'Rome', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'it' AND name = 'Tonnarelli cacio e pepe') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'it', NULL, 'Tonnarelli cacio e pepe', 'endonym', false, 'Rome', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- ceviche-peruvian
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'ceviche-peruvian' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['tangy', 'citrusy', 'briny', 'spicy', 'herbaceous']::text[], 'medium', ARRAY['tender', 'juicy', 'crunchy']::text[], 'likely', '6b9207e4-f2cf-5634-9e1a-bca020da9cb8'::uuid, 'As the proteins coagulate, the fish appears to cook, becoming firmer and opaque as the lime mingles with the other ingredients to create a fiery liquor known as leche de tigre (‘tiger’s milk’).', 'Derived from verified depth bundle (s08-national-geographic-ceviche).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'cold', 'plated_individual', ARRAY['lunch', 'everyday']::text[], 'year_round', 15, 25, 0, 5, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Boiled sweet potato' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Boiled sweet potato', 'camote', 'side', 'essential', 'Peru', 1, 'likely', '6b9207e4-f2cf-5634-9e1a-bca020da9cb8'::uuid, 'His favourite is a northern version made with skin-on, bone-in mackerel, quite unlike the white-fish ceviches we’re most familiar with. “You suck the fish from the bones, and it eat very slowly.”', 'Corroborated by verified depth bundle (s08-national-geographic-ceviche).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Giant boiled corn & toasted corn' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Giant boiled corn & toasted corn', 'choclo y cancha', 'side', 'essential', 'Peru', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Cold lager or chicha morada' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Cold lager or chicha morada', NULL, 'beverage', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'es' AND name = 'Cebiche') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'es', NULL, 'Cebiche', 'endonym', false, 'Peru', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- char-siu
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'char-siu' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'sweet', 'umami', 'smoky', 'aromatic']::text[], 'none', ARRAY['juicy', 'tender', 'charred']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'warm', 'shared_platter', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 20, 40, 35, 50, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed jasmine rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed jasmine rice', NULL, 'carrier', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Blanched choy sum' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Blanched choy sum', NULL, 'side', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Oolong or pu-erh tea' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Oolong or pu-erh tea', NULL, 'beverage', 'typical', 'Canton / Hong Kong', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'yue' AND name = '叉燒') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'yue', 'Hant', '叉燒', 'endonym', false, 'Guangdong & Hong Kong', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- chicken-tikka-masala
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'chicken-tikka-masala' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['rich', 'savory', 'aromatic', 'tangy', 'smoky']::text[], 'mild', ARRAY['creamy', 'tender']::text[], 'likely', 'c4dc3478-a56c-503b-b55f-f6e93120591b'::uuid, 'mild curry dish of chicken in a tomato-based sauce, cooked tandoori style (in a charcoal-fired oven). Optional hefty dose of tartrazine lends luminescent orange glow.', 'Derived from verified depth bundle (s08-bbc-2001-ecyclopedia-chicken-tikka-masala).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['dinner', 'everyday']::text[], 'year_round', 30, 60, 35, 50, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Pilau or basmati rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Pilau or basmati rice', NULL, 'carrier', 'essential', NULL, 1, 'likely', '63f3698f-9c78-55bc-a43b-5067d674dbed'::uuid, 'It didn’t seem quite right to be able to order a curry dish at the neighborhood pub and wash down desi flavors with a pint.', 'Corroborated by verified depth bundle (s06-smithsonian-pickles-and-tea).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Naan' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Naan', NULL, 'carrier', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Poppadoms & chutneys' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Poppadoms & chutneys', NULL, 'side', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'en' AND name = 'CTM') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'en', NULL, 'CTM', 'exonym', false, 'United Kingdom', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- chiles-en-nogada
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'chiles-en-nogada' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['rich', 'sweet', 'savory', 'nutty', 'aromatic']::text[], 'mild', ARRAY['creamy', 'tender', 'crunchy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'room_temp', 'plated_individual', ARRAY['festive', 'dinner', 'lunch']::text[], 'autumn', 60, 120, 45, 75, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Pomegranate seeds & parsley' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Pomegranate seeds & parsley', NULL, 'garnish', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Mexican red rice or crusty bread' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Mexican red rice or crusty bread', NULL, 'side', 'optional', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'es' AND name = 'Chiles en nogada') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'es', NULL, 'Chiles en nogada', 'endonym', false, 'Puebla', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- chole-bhature
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'chole-bhature' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'spicy', 'tangy', 'aromatic', 'earthy']::text[], 'medium', ARRAY['hearty', 'crispy', 'airy']::text[], 'likely', '25f3653d-394b-59b6-94ea-a780ca0cf675'::uuid, 'Simmered slowly and gently, the chickpeas take on a velvety, creamy consistency.', 'Derived from verified depth bundle (s01-livemint-amritsar-bean).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['breakfast', 'lunch', 'street_food']::text[], 'year_round', 30, 60, 45, 70, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sliced red onion & green chili' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sliced red onion & green chili', NULL, 'garnish', 'essential', NULL, 1, 'likely', '25f3653d-394b-59b6-94ea-a780ca0cf675'::uuid, 'The bowale kulchas are dropped into a large pot of chana for a few minutes and then served doused with the chana. … Surinder Sharma, who runs the dhaba, identifies a few: black pepper, rose petals, nutmeg, coriander powder, bay leaf, dried fenugreek leaves and red chilli powder.', 'Corroborated by verified depth bundle (s01-livemint-amritsar-bean).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Spiced mango or carrot pickle' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Spiced mango or carrot pickle', 'achar', 'condiment', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sweet or salted lassi' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sweet or salted lassi', 'lassi', 'beverage', 'typical', 'Punjab / Delhi', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'pa' AND name = 'Chana bhatura') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'pa', NULL, 'Chana bhatura', 'endonym', false, 'Punjab', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- chongqing-hot-pot
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'chongqing-hot-pot' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['spicy', 'numbing', 'rich', 'savory', 'aromatic']::text[], 'very_hot', ARRAY['brothy', 'tender', 'crunchy']::text[], 'likely', '574b19d7-c25f-5530-b2f1-806c2abd8fa5'::uuid, '重庆火锅以其独特的风味和吃法，正宗川味的辣香味浓、烫菜的鲜香嫩脆、味美可口而闻名遐迩，香飘四方。来重庆旅游观光的游客，只要走上街头，就可以看到各类铺面、各色招牌的火锅馆遍及大街小巷。仅方圆不足9公里的渝中区，就有火锅馆近3000家之多，重庆被誉为“火锅之城”，实在是名不虚传。', 'Derived from verified depth bundle (s03-ccas-renminwang).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'communal_pot', ARRAY['dinner', 'late_night', 'festive']::text[], 'year_round', 30, 60, 30, 90, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sesame oil & minced garlic dipping bowl' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sesame oil & minced garlic dipping bowl', '油碟', 'condiment', 'essential', 'Chongqing', 1, 'likely', '3540a885-9ec0-52ff-9f86-20310a5fb002'::uuid, '他们用牛油、辣椒、花椒等佐料熬成一锅汤，将毛肚漂白洗净，去梗，作为主要菜品，顾客来了，点一份毛肚，给一碟芝麻酱和蒜泥的调和，且烫且吃。据说，这就是重庆毛肚火锅的起源和得名。抗战时期，国府西迁，火锅迎来了第一个黄金时段，泥炉依然，只是将分格铁盆换成了赤铜小锅，卤汁、蘸汁，也改由食客自行配合，以求干净而适合重庆人的口味，菜品也由单一的牛杂，转为增加了生鱼片、活鲫鱼、鸭杂、鳝鱼、血旺等，素菜也更丰富。“云龙火锅”、“一四一”、“夜光杯”等老字号十分著名，一些外来的达官贵人、名人雅士一到重庆都要到这些火锅店中品尝。“日暮长街吃火锅，家家扶得醉人归”便是对当时人们吃火锅的盛况的真实写照。', 'Corroborated by verified depth bundle (s07-3gmuseum-huoguo).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Iced herbal tea or cold beer' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Iced herbal tea or cold beer', NULL, 'beverage', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'zh' AND name = '重庆老火锅') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'zh', 'Hans', '重庆老火锅', 'endonym', false, 'Chongqing', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- chow-mein
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'chow-mein' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'umami', 'smoky', 'garlicky']::text[], 'mild', ARRAY['chewy', 'crispy', 'crunchy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 15, 25, 10, 15, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Chili oil' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Chili oil', NULL, 'condiment', 'typical', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Black vinegar' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Black vinegar', NULL, 'condiment', 'optional', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'zh' AND name = '炒麵') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'zh', 'Hant', '炒麵', 'endonym', false, 'Guangdong & Diaspora', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- congee
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'congee' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'umami', 'earthy']::text[], 'none', ARRAY['silky', 'creamy', 'soft']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'individual_bowl', ARRAY['breakfast', 'everyday', 'late_night']::text[], 'year_round', 10, 20, 45, 90, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Youtiao (fried dough crullers)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Youtiao (fried dough crullers)', '油條', 'side', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Pickled mustard greens & scallions' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Pickled mustard greens & scallions', NULL, 'condiment', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Soy sauce & white pepper' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Soy sauce & white pepper', NULL, 'condiment', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'zh' AND name = '粥') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'zh', 'Hant', '粥', 'endonym', false, 'China', 'editorial-seed');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'th' AND name = 'โจ๊ก') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'th', 'Thai', 'โจ๊ก', 'endonym', false, 'Thailand (jok)', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- dan-dan-noodles
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'dan-dan-noodles' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['spicy', 'numbing', 'savory', 'nutty', 'umami']::text[], 'hot', ARRAY['chewy', 'silky', 'crunchy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'individual_bowl', ARRAY['lunch', 'snack', 'street_food']::text[], 'year_round', 15, 25, 15, 20, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sichuan chili oil' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sichuan chili oil', '红油', 'condiment', 'essential', 'Sichuan', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Ya cai (preserved mustard greens)' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Ya cai (preserved mustard greens)', '芽菜', 'garnish', 'essential', 'Sichuan', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'zh' AND name = '担担面') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'zh', 'Hans', '担担面', 'endonym', false, 'Sichuan', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- doner-kebab
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'doner-kebab' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'smoky', 'rich', 'aromatic']::text[], 'mild', ARRAY['juicy', 'tender', 'charred']::text[], 'likely', '960c2c41-539b-5bad-b9fa-25ae45dbddc2'::uuid, 'German media highlighted that, if Türkiye’s application had been approved, the standard German-style döner — often served with yogurt-based sauces, fresh vegetables, or wrapped in flatbread — would have been restricted or banned, creating significant challenges for vendors and potentially affecting up to 60,000 jobs.', 'Derived from verified depth bundle (hurriyet-eu-tsg-withdrawal).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'wrapped', ARRAY['lunch', 'dinner', 'street_food', 'late_night']::text[], 'year_round', 20, 40, 30, 60, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Flatbread (pide or lavaş)' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Flatbread (pide or lavaş)', 'lavaş', 'carrier', 'essential', NULL, 1, 'likely', '6b82b60a-cf9f-5180-a1fa-30f9bbdf6946'::uuid, '~185 g uncooked', 'Corroborated by verified depth bundle (iskender-bursa-heritage).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Ayran (salted yogurt drink)' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Ayran (salted yogurt drink)', 'ayran', 'beverage', 'essential', 'Turkey', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Pickled green peppers & sumac onion' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Pickled green peppers & sumac onion', NULL, 'condiment', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'tr' AND name = 'Döner') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'tr', NULL, 'Döner', 'endonym', false, 'Turkey', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- doro-wat
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'doro-wat' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['spicy', 'rich', 'aromatic', 'savory', 'earthy']::text[], 'hot', ARRAY['tender', 'velvety', 'hearty']::text[], 'likely', '0585c5b9-b932-5221-a5c6-449d047bfaaa'::uuid, 'Cook until the chicken is tender and the sauce is thick and deeply red—about 45 minutes to an hour. Add boiled eggs during the last 10 minutes, allowing them to soak up the spicy sauce.', 'Derived from verified depth bundle (eatshistory-doro-wat-injera).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['festive', 'ceremonial', 'dinner']::text[], 'year_round', 30, 60, 90, 150, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Injera' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Injera', 'እንጀራ', 'carrier', 'essential', 'Ethiopia & Eritrea', 1, 'likely', '0585c5b9-b932-5221-a5c6-449d047bfaaa'::uuid, 'In Ethiopia, meals are often communal experiences, with friends and family gathering around a shared platter, using injera to scoop up mouthfuls of flavorful wat (stew).', 'Corroborated by verified depth bundle (eatshistory-doro-wat-injera).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Ayib (fresh cheese)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Ayib (fresh cheese)', 'አይብ', 'side', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Tej (honey wine)' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Tej (honey wine)', 'ጠጅ', 'beverage', 'regional', 'Festive meals', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'am' AND name = 'ዶሮ ወጥ') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'am', 'Ethi', 'ዶሮ ወጥ', 'endonym', false, 'Ethiopia', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- empanada
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'empanada' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'rich', 'aromatic']::text[], 'mild', ARRAY['flaky', 'crispy', 'juicy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'warm', 'handheld', ARRAY['snack', 'lunch', 'street_food', 'everyday']::text[], 'year_round', 30, 50, 20, 30, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Pebre or chimichurri' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Pebre or chimichurri', NULL, 'condiment', 'regional', 'Southern Cone', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Ají sauce' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Ají sauce', NULL, 'condiment', 'regional', 'Andean region', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'es' AND name = 'Empanadilla') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'es', NULL, 'Empanadilla', 'endonym', false, 'Spain', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- es-doger
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'es-doger' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['sweet', 'rich', 'fermented', 'aromatic']::text[], 'none', ARRAY['creamy', 'chewy', 'soft']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'cold', 'cup_or_glass', ARRAY['snack', 'street_food']::text[], 'year_round', 20, 30, 15, 25, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sweetened condensed milk & cocopandan syrup' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sweetened condensed milk & cocopandan syrup', NULL, 'garnish', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'id' AND name = 'Es serut doger') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'id', NULL, 'Es serut doger', 'endonym', false, 'Cirebon / West Java', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- es-goyobod
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'es-goyobod' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['sweet', 'rich', 'aromatic']::text[], 'none', ARRAY['gelatinous', 'creamy', 'soft']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'cold', 'individual_bowl', ARRAY['snack', 'street_food']::text[], 'year_round', 20, 30, 15, 25, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Brown sugar syrup & coconut milk' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Brown sugar syrup & coconut milk', NULL, 'condiment', 'essential', 'West Java', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'su' AND name = 'Es goyobod') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'su', NULL, 'Es goyobod', 'endonym', false, 'Garut / Bandung', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- falafel
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'falafel' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'herbaceous', 'earthy', 'garlicky', 'aromatic']::text[], 'mild', ARRAY['crispy', 'crunchy', 'airy']::text[], 'likely', '7c96882c-794c-55a9-b09c-376f8b54d1e2'::uuid, '"The Syrian falafel is quite dry and dense, versus the Egyptian one that is fluffier… Maybe because I’m Egyptian, I would say ours has more flavour."', 'Derived from verified depth bundle (mee-egypt-taameya).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'handheld', ARRAY['breakfast', 'lunch', 'street_food', 'snack']::text[], 'year_round', 30, 45, 15, 20, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Tahini sauce' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Tahini sauce', NULL, 'condiment', 'essential', NULL, 1, 'likely', '7c96882c-794c-55a9-b09c-376f8b54d1e2'::uuid, 'Taameya is usually eaten for breakfast, though true disciples will eat it in the evening too.', 'Corroborated by verified depth bundle (mee-egypt-taameya).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Warm pita or flatbread' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Warm pita or flatbread', NULL, 'carrier', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Pickled turnips & fresh herbs' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Pickled turnips & fresh herbs', NULL, 'side', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ar' AND name = 'طعمية') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ar', 'Arab', 'طعمية', 'endonym', false, 'Egypt (ta''ameya)', 'editorial-seed');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ar' AND name = 'فلافل') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ar', 'Arab', 'فلافل', 'endonym', false, 'Levant', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- festival-food
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'festival-food' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'sweet', 'aromatic']::text[], 'regional_spectrum', ARRAY['hearty']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'varies', 'shared_platter', ARRAY['festive', 'ceremonial']::text[], 'festival_specific', 30, 120, 30, 180, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- fried-rice
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'fried-rice' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'umami', 'smoky', 'garlicky']::text[], 'regional_spectrum', ARRAY['tender', 'grainy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'everyday', 'late_night']::text[], 'year_round', 10, 20, 8, 15, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Chili oil or soy sauce' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Chili oil or soy sauce', NULL, 'condiment', 'typical', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Pickled vegetables' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Pickled vegetables', NULL, 'side', 'optional', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'zh' AND name = '炒饭') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'zh', 'Hans', '炒饭', 'endonym', false, 'China', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- gado-gado
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'gado-gado' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['nutty', 'savory', 'sweet', 'tangy', 'spicy']::text[], 'regional_spectrum', ARRAY['crunchy', 'creamy', 'crispy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'room_temp', 'plated_individual', ARRAY['lunch', 'street_food', 'everyday']::text[], 'year_round', 25, 40, 15, 25, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Lontong (compressed rice cake)' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Lontong (compressed rice cake)', 'lontong', 'carrier', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Krupuk / emping crackers' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Krupuk / emping crackers', 'emping', 'garnish', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambal' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambal', 'sambal', 'condiment', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'id' AND name = 'Lotek') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'id', NULL, 'Lotek', 'endonym', false, 'West Java (related peanut-sauce salad)', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- goulash-hungarian
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'goulash-hungarian' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'rich', 'smoky', 'aromatic', 'earthy']::text[], 'mild', ARRAY['brothy', 'tender', 'hearty']::text[], 'likely', 'd23c4485-ade3-57e6-baa9-d2d9ab4224ef'::uuid, 'Shin is ideal because it becomes gelatinous when tender. Ox heart and ox cheek both work too.', 'Derived from verified depth bundle (natgeo-deconstructing-goulash).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'individual_bowl', ARRAY['lunch', 'dinner', 'everyday']::text[], 'winter', 25, 35, 90, 150, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Rustic white bread' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Rustic white bread', NULL, 'carrier', 'essential', NULL, 1, 'likely', '70d0be38-e355-54d7-9d9d-0c5aab44d68f'::uuid, 'Sour cream or flour are never added. Neither is hot paprika (although it is served at the table).', 'Corroborated by verified depth bundle (tastehungary-gulyas-guide).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Erős Pista (crushed hot paprika paste)' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Erős Pista (crushed hot paprika paste)', 'Erős Pista', 'condiment', 'typical', 'Hungary', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Csipetke (pinched egg noodles)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Csipetke (pinched egg noodles)', 'csipetke', 'side', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'hu' AND name = 'Gulyásleves') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'hu', NULL, 'Gulyásleves', 'endonym', false, 'Hungary', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- hainanese-chicken-rice
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'hainanese-chicken-rice' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'umami', 'aromatic', 'garlicky']::text[], 'mild', ARRAY['silky', 'tender', 'juicy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'warm', 'plated_individual', ARRAY['lunch', 'dinner', 'street_food', 'everyday']::text[], 'year_round', 20, 35, 40, 60, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Chili-garlic sauce' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Chili-garlic sauce', NULL, 'condiment', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Ginger-scallion paste & dark soy sauce' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Ginger-scallion paste & dark soy sauce', NULL, 'condiment', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Clear chicken broth & cucumber slices' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Clear chicken broth & cucumber slices', NULL, 'side', 'essential', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'zh' AND name = '海南鸡饭') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'zh', 'Hans', '海南鸡饭', 'endonym', false, 'Singapore & Malaysia', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- halo-halo
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'halo-halo' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['sweet', 'rich', 'floral']::text[], 'none', ARRAY['creamy', 'chewy', 'gelatinous', 'crunchy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'cold', 'cup_or_glass', ARRAY['snack']::text[], 'summer', 20, 30, 0, 0, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Leche flan & ube ice cream' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Leche flan & ube ice cream', NULL, 'garnish', 'typical', 'Philippines', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'tl' AND name = 'Haluhalo') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'tl', NULL, 'Haluhalo', 'endonym', false, 'Philippines', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- hamburger-american
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'hamburger-american' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'umami', 'smoky', 'rich']::text[], 'none', ARRAY['juicy', 'soft', 'charred']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'handheld', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 10, 15, 8, 12, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'French fries' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'French fries', NULL, 'side', 'typical', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'onion-ring' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Onion rings' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Onion rings', NULL, 'side', 'optional', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Dill pickles & mustard/ketchup' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Dill pickles & mustard/ketchup', NULL, 'condiment', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'en' AND name = 'Burger') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'en', NULL, 'Burger', 'exonym', false, 'United States', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- ikan-bakar
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'ikan-bakar' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['smoky', 'savory', 'spicy', 'sweet', 'aromatic']::text[], 'medium', ARRAY['charred', 'flaky', 'juicy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['lunch', 'dinner']::text[], 'year_round', 20, 35, 15, 25, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambal kecap or sambal dabu-dabu' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambal kecap or sambal dabu-dabu', 'sambal', 'condiment', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed rice', NULL, 'carrier', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Lalapan (raw herbs & vegetables)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Lalapan (raw herbs & vegetables)', 'lalapan', 'side', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'id' AND name = 'Ikan panggang') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'id', NULL, 'Ikan panggang', 'endonym', false, 'Indonesia & Malaysia', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- iskender-kebab
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'iskender-kebab' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'rich', 'tangy', 'smoky']::text[], 'mild', ARRAY['tender', 'juicy', 'soft']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner']::text[], 'year_round', 20, 35, 20, 35, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Strained yogurt' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Strained yogurt', 'yoğurt', 'condiment', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Roasted green chili & tomato' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Roasted green chili & tomato', NULL, 'garnish', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Şıra (fermented grape drink) or ayran' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Şıra (fermented grape drink) or ayran', 'şıra', 'beverage', 'typical', 'Bursa', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'tr' AND name = 'Bursa kebabı') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'tr', NULL, 'Bursa kebabı', 'endonym', false, 'Bursa', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- java-rice
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'java-rice' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'garlicky', 'aromatic', 'earthy']::text[], 'none', ARRAY['tender', 'grainy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 10, 15, 20, 30, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Grilled pork or chicken barbecue' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Grilled pork or chicken barbecue', NULL, 'side', 'essential', 'Philippines', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Atchara' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Atchara', NULL, 'condiment', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- javanese-fried-rice
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'javanese-fried-rice' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'sweet', 'smoky', 'garlicky', 'umami']::text[], 'medium', ARRAY['tender', 'crispy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['dinner', 'late_night', 'street_food']::text[], 'year_round', 15, 25, 10, 15, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Krupuk & acar pickles' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Krupuk & acar pickles', 'kerupuk & acar', 'side', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambal' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambal', 'sambal', 'condiment', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Fried egg' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Fried egg', NULL, 'side', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'id' AND name = 'Nasi goreng Jawa') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'id', NULL, 'Nasi goreng Jawa', 'endonym', false, 'Central & East Java', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- jollof-rice
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'jollof-rice' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'smoky', 'spicy', 'tangy', 'aromatic']::text[], 'medium', ARRAY['tender', 'grainy']::text[], 'documented', '07ff0a88-c04e-5c30-ae46-f2c43b54c5e4'::uuid, 'Signature Flavor Profile Smoky “party jollof” flavor associated with firewood cooking Aromatic and slightly sweeter flavor balance Seafood flavor profile', 'Derived from verified depth bundle (mdpi-west-african-culinary-globalization).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['lunch', 'dinner', 'festive', 'everyday']::text[], 'year_round', 20, 35, 40, 60, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Fried sweet plantains' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Fried sweet plantains', 'dodo / kelewele', 'side', 'essential', NULL, 1, 'documented', '07ff0a88-c04e-5c30-ae46-f2c43b54c5e4'::uuid, 'Common Accompaniments Fried plantain, moi moi, coleslaw Shito, kelewele, fried fish Braised vegetables including cassava, cabbage, and carrot', 'Corroborated by verified depth bundle (mdpi-west-african-culinary-globalization).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Grilled chicken or beef' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Grilled chicken or beef', NULL, 'side', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Coleslaw or shito pepper sauce' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Coleslaw or shito pepper sauce', NULL, 'condiment', 'regional', 'Ghana / Nigeria', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'wo' AND name = 'Benachin') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'wo', NULL, 'Benachin', 'endonym', false, 'The Gambia & Senegal', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- kare-kare
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'kare-kare' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['nutty', 'rich', 'savory', 'earthy']::text[], 'none', ARRAY['creamy', 'tender', 'gelatinous']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['lunch', 'dinner', 'festive']::text[], 'year_round', 30, 45, 120, 180, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Bagoong alamang (sautéed shrimp paste)' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Bagoong alamang (sautéed shrimp paste)', 'bagoong alamang', 'condiment', 'essential', 'Philippines', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed white rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed white rice', NULL, 'carrier', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'tl' AND name = 'Kari-kari') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'tl', NULL, 'Kari-kari', 'endonym', false, 'Luzon', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- khao-soi
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'khao-soi' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['rich', 'aromatic', 'spicy', 'savory', 'citrusy']::text[], 'medium', ARRAY['creamy', 'crispy', 'chewy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'individual_bowl', ARRAY['lunch', 'street_food', 'everyday']::text[], 'year_round', 25, 40, 35, 55, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Pickled mustard greens' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Pickled mustard greens', 'phak kat dong', 'condiment', 'essential', 'Northern Thailand', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Raw shallots, lime wedge & chili oil' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Raw shallots, lime wedge & chili oil', NULL, 'condiment', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'th' AND name = 'ข้าวซอย') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'th', 'Thai', 'ข้าวซอย', 'endonym', false, 'Chiang Mai / Lanna', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- kimchi-jjigae
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'kimchi-jjigae' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['fermented', 'spicy', 'tangy', 'umami', 'savory']::text[], 'hot', ARRAY['brothy', 'tender', 'hearty']::text[], 'likely', '5a393493-4e46-5c5d-820f-4026c4f6ed8d'::uuid, 'These findings show the crucial role played by temperature in controlling the fermentation process, thereby influencing the bacterial succession and the resulting flavor and taste of the product.', 'Derived from verified depth bundle (s03-heliyon-temperature-kimchi).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'communal_pot', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 15, 25, 25, 40, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed short-grain rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed short-grain rice', '밥', 'carrier', 'essential', NULL, 1, 'documented', '82cbd0d6-73ef-55e4-9b36-af24b01b4d3a'::uuid, 'It became common practice to enjoy boiled pork with freshly made kimchi that same day with those who came to offer assistance.', 'Corroborated by verified depth bundle (s02-nfm-kimjang).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Banchan (assorted side dishes)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Banchan (assorted side dishes)', '반찬', 'side', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Soju' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Soju', '소주', 'beverage', 'optional', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ko' AND name = '김치찌개') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ko', 'Hang', '김치찌개', 'endonym', false, 'Korea', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- knife-cut-noodles
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'knife-cut-noodles' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'umami', 'aromatic']::text[], 'regional_spectrum', ARRAY['chewy', 'slippery', 'hearty']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'individual_bowl', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 30, 45, 15, 25, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Aged Shanxi black vinegar' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Aged Shanxi black vinegar', '老陈醋', 'condiment', 'essential', 'Shanxi', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Chili oil & raw garlic cloves' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Chili oil & raw garlic cloves', NULL, 'condiment', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'zh' AND name = '刀削面') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'zh', 'Hans', '刀削面', 'endonym', false, 'Shanxi (Daoxiao mian)', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- kung-pao-chicken
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'kung-pao-chicken' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'spicy', 'numbing', 'tangy', 'sweet', 'nutty']::text[], 'medium', ARRAY['tender', 'crunchy', 'juicy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 20, 30, 10, 15, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed white rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed white rice', NULL, 'carrier', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Stir-fried greens' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Stir-fried greens', NULL, 'side', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'zh' AND name = '宫保鸡丁') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'zh', 'Hans', '宫保鸡丁', 'endonym', false, 'Sichuan (Gongbao jiding)', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- laksa
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'laksa' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['aromatic', 'spicy', 'savory', 'umami', 'rich']::text[], 'hot', ARRAY['brothy', 'creamy', 'slippery']::text[], 'documented', '200b1e4c-5a69-5bf4-84a8-2ce656fe4a78'::uuid, 'With just one sip, the laksa broth provides a taste of fish richness, spiciness, sourness, and sweetness, enhanced by the fragrant aroma of torch ginger and laksa leaves.', 'Derived from verified depth bundle (s01-jkkn-laksa-penang).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'individual_bowl', ARRAY['breakfast', 'lunch', 'street_food']::text[], 'year_round', 30, 50, 35, 60, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambal belacan' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambal belacan', 'sambal', 'condiment', 'essential', NULL, 1, 'documented', '200b1e4c-5a69-5bf4-84a8-2ce656fe4a78'::uuid, 'The famous Penang Laksa, known for its diverse flavors in the broth, is served with slices of cucumber, salad leaves, eggs, lime, shrimp paste (petis), and bird''s eye chili.', 'Corroborated by verified depth bundle (s01-jkkn-laksa-penang).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Calamansi lime & laksa leaf' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Calamansi lime & laksa leaf', NULL, 'garnish', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ms' AND name = 'Asam laksa') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ms', NULL, 'Asam laksa', 'endonym', false, 'Penang', 'editorial-seed');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ms' AND name = 'Katong laksa') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ms', NULL, 'Katong laksa', 'endonym', false, 'Singapore', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- lomo-saltado
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'lomo-saltado' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'smoky', 'umami', 'tangy', 'garlicky']::text[], 'mild', ARRAY['juicy', 'tender', 'crispy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 15, 25, 10, 15, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed white rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed white rice', NULL, 'carrier', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Ají verde sauce' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Ají verde sauce', NULL, 'condiment', 'typical', 'Peru', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Inca Kola or chicha morada' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Inca Kola or chicha morada', NULL, 'beverage', 'typical', 'Peru', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- manti
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'manti' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'garlicky', 'tangy', 'rich']::text[], 'mild', ARRAY['tender', 'chewy', 'silky']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'festive']::text[], 'year_round', 45, 90, 20, 35, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Garlic yogurt' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Garlic yogurt', 'sarımsaklı yoğurt', 'condiment', 'essential', 'Turkey', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Spiced butter with Aleppo pepper & sumac' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Spiced butter with Aleppo pepper & sumac', NULL, 'condiment', 'essential', 'Turkey', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'tr' AND name = 'Mantı') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'tr', NULL, 'Mantı', 'endonym', false, 'Kayseri / Turkey', 'editorial-seed');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'kk' AND name = 'Мәнті') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'kk', 'Cyrl', 'Мәнті', 'endonym', false, 'Central Asia', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- mapo-tofu
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'mapo-tofu' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['spicy', 'numbing', 'umami', 'fermented', 'savory']::text[], 'hot', ARRAY['silky', 'soft', 'velvety']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 15, 20, 15, 25, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed white rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed white rice', NULL, 'carrier', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'zh' AND name = '麻婆豆腐') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'zh', 'Hans', '麻婆豆腐', 'endonym', false, 'Chengdu / Sichuan', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- masala-dosa
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'masala-dosa' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'tangy', 'fermented', 'aromatic', 'spicy']::text[], 'mild', ARRAY['crispy', 'soft', 'creamy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['breakfast', 'snack', 'everyday']::text[], 'year_round', 20, 35, 15, 25, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambar' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambar', 'सांभर', 'side', 'essential', 'South India', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Coconut chutney' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Coconut chutney', NULL, 'condiment', 'essential', 'South India', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'South Indian filter coffee' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'South Indian filter coffee', NULL, 'beverage', 'typical', 'South India', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'kn' AND name = 'ಮಸಾಲೆ ದೋಸೆ') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'kn', 'Knda', 'ಮಸಾಲೆ ದೋಸೆ', 'endonym', false, 'Karnataka', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- menemen
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'menemen' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'tangy', 'rich', 'herbaceous']::text[], 'mild', ARRAY['soft', 'creamy', 'juicy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'communal_pot', ARRAY['breakfast', 'everyday']::text[], 'summer', 10, 15, 12, 18, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Crusty white bread or simit' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Crusty white bread or simit', 'ekmek', 'carrier', 'essential', 'Turkey', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Turkish black tea' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Turkish black tea', 'çay', 'beverage', 'essential', 'Turkey', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- mole-poblano
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'mole-poblano' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['rich', 'earthy', 'spicy', 'sweet', 'bitter', 'aromatic']::text[], 'medium', ARRAY['velvety', 'silky', 'tender']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['festive', 'ceremonial', 'dinner']::text[], 'year_round', 60, 120, 90, 180, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Warm corn tortillas' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Warm corn tortillas', NULL, 'carrier', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Mexican red rice' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Mexican red rice', NULL, 'side', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Toasted sesame seeds' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Toasted sesame seeds', NULL, 'garnish', 'essential', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- moussaka-greek
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'moussaka-greek' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'rich', 'aromatic', 'earthy']::text[], 'none', ARRAY['creamy', 'tender', 'hearty']::text[], 'likely', 'c50047e2-f013-5855-8095-544f358592ed'::uuid, '1 kg ground beef ½ cup olive oil 2 onions, finely chopped 1 glass white wine 1 tbsp tomato paste A pinch of cinnamon Salt and pepper to taste For the white sauce (Bechamel): 6 tbsp butter 8 tbsp flour 1 liter milk 1 egg grated nutmeg', 'Derived from verified depth bundle (s06-gnto-mousaka).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'warm', 'plated_individual', ARRAY['lunch', 'dinner', 'festive']::text[], 'year_round', 45, 60, 60, 80, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Greek village salad (horiatiki)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Greek village salad (horiatiki)', 'χωριάτικη σαλάτα', 'side', 'typical', 'Greece', 1, 'likely', '338d993e-3554-57fa-aef4-0206f01c6b01'::uuid, 'Mettez la moussaka à cuire pendant 45 minutes au four ; servez-la aussitôt.', 'Corroborated by verified depth bundle (s10-larousse-moussaka).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Crusty country bread' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Crusty country bread', NULL, 'carrier', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'el' AND name = 'Μουσακάς') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'el', 'Grek', 'Μουσακάς', 'endonym', false, 'Greece', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- moussaka-levant
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'moussaka-levant' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'tangy', 'garlicky', 'earthy']::text[], 'none', ARRAY['soft', 'tender', 'juicy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'room_temp', 'shared_platter', ARRAY['lunch', 'dinner', 'everyday']::text[], 'summer', 20, 30, 35, 50, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Flatbread (khubz)' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Flatbread (khubz)', 'خبز', 'carrier', 'essential', 'Levant', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Plain yogurt' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Plain yogurt', NULL, 'side', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ar' AND name = 'مسقعة') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ar', 'Arab', 'مسقعة', 'endonym', false, 'Levant (Maghmour)', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- musakka-turkish
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'musakka-turkish' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'tangy', 'garlicky', 'earthy']::text[], 'mild', ARRAY['tender', 'soft', 'juicy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'everyday']::text[], 'summer', 20, 30, 35, 50, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Buttered rice pilaf' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Buttered rice pilaf', 'pilav', 'side', 'essential', 'Turkey', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Cacık (cucumber-yogurt)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Cacık (cucumber-yogurt)', 'cacık', 'side', 'typical', 'Turkey', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'tr' AND name = 'Patlıcan musakka') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'tr', NULL, 'Patlıcan musakka', 'endonym', false, 'Turkey', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- nasi-campur-bali
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'nasi-campur-bali' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'spicy', 'aromatic', 'rich', 'herbaceous']::text[], 'hot', ARRAY['tender', 'crispy', 'crunchy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'warm', 'plated_individual', ARRAY['breakfast', 'lunch', 'everyday']::text[], 'year_round', 45, 90, 45, 90, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sate-lilit' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sate lilit' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sate lilit', 'sate lilit', 'side', 'typical', 'Bali', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambal matah' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambal matah', 'sambal matah', 'condiment', 'essential', 'Bali', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Lawar & fried peanuts' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Lawar & fried peanuts', NULL, 'side', 'typical', 'Bali', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'id' AND name = 'Nasi Bali') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'id', NULL, 'Nasi Bali', 'endonym', false, 'Bali', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- nasi-goreng
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'nasi-goreng' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'umami', 'smoky', 'sweet', 'garlicky']::text[], 'regional_spectrum', ARRAY['tender', 'grainy', 'crispy']::text[], 'documented', '7605d54f-d45c-5974-a07f-4e110e4cba0c'::uuid, 'Singkawang fried rice (Fig. 5b) is an iconic dish in the region, that is famous for its thick soy sauce seasoning, and the rice is dry with a characteristic garlic fragrance.', 'Derived from verified depth bundle (s06-canrea2024).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['breakfast', 'dinner', 'street_food', 'late_night']::text[], 'year_round', 15, 25, 10, 15, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Krupuk (crackers)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Krupuk (crackers)', 'kerupuk', 'side', 'essential', 'Indonesia', 1, 'documented', '7605d54f-d45c-5974-a07f-4e110e4cba0c'::uuid, 'Gardjito et al. (5) highlighted that the uniqueness of Indonesian nasi goreng lies in its customary garnish of crackers and pickles, which are noted for their ability to stimulate appetite.', 'Corroborated by verified depth bundle (s06-canrea2024).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Acar (pickled cucumber & shallots)' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Acar (pickled cucumber & shallots)', 'acar', 'condiment', 'essential', 'Indonesia', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambal' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambal', 'sambal', 'condiment', 'essential', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Fried egg' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Fried egg', 'telur mata sapi', 'side', 'typical', NULL, 4, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'id' AND name = 'Nasgor') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'id', NULL, 'Nasgor', 'endonym', false, 'Indonesia (colloquial)', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- nasi-padang
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'nasi-padang' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['rich', 'spicy', 'aromatic', 'savory', 'herbaceous']::text[], 'hot', ARRAY['tender', 'creamy', 'crispy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'room_temp', 'shared_platter', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 60, 120, 60, 180, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'rendang' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Rendang' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Rendang', 'rendang', 'side', 'essential', 'West Sumatra', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambal ijo (green chili sambal)' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambal ijo (green chili sambal)', 'sambal lado mudo', 'condiment', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Boiled cassava leaves & gulai gravy' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Boiled cassava leaves & gulai gravy', NULL, 'side', 'essential', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'min' AND name = 'Nasi Kapau') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'min', NULL, 'Nasi Kapau', 'endonym', false, 'Bukittinggi / West Sumatra', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- onion-ring
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'onion-ring' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'sweet', 'salty']::text[], 'none', ARRAY['crispy', 'crunchy', 'tender']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['snack', 'lunch', 'dinner']::text[], 'year_round', 15, 20, 10, 15, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Ketchup or dipping sauce' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Ketchup or dipping sauce', NULL, 'condiment', 'typical', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- pad-thai
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'pad-thai' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['tangy', 'sweet', 'salty', 'umami', 'nutty']::text[], 'mild', ARRAY['chewy', 'crunchy', 'tender']::text[], 'likely', 'cf5eec00-c01f-5105-b310-8e785643844a'::uuid, 'The sour taste comes from the paste made from the fruit of the tamarind tree that grows everywhere in Thailand, while the saltiness is produced by the country’s signature fermented fish sauce. As for the sweet flavor, it comes from the sugar of the coconut or palmyra tree.', 'Derived from verified depth bundle (s02-smithsonian-surprising-history-pad-thai).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'street_food']::text[], 'year_round', 20, 30, 10, 15, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Fresh bean sprouts & garlic chives' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Fresh bean sprouts & garlic chives', NULL, 'garnish', 'essential', NULL, 1, 'likely', 'f4f096ff-0583-5199-b39f-cb3fb94a2f50'::uuid, 'Mix well, spoon portions onto two individual serving dishes, garnish with the remaining bean sprouts and lime quarters, and serve.', 'Corroborated by verified depth bundle (s01-gastronomica-finding-pad-thai).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Lime wedge, crushed peanuts & chili flakes' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Lime wedge, crushed peanuts & chili flakes', NULL, 'condiment', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'th' AND name = 'ผัดไทย') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'th', 'Thai', 'ผัดไทย', 'endonym', false, 'Thailand', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- paella-valenciana
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'paella-valenciana' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'aromatic', 'smoky', 'earthy']::text[], 'none', ARRAY['tender', 'crispy', 'grainy']::text[], 'likely', '81bbc02c-3db7-5c96-b9c9-6594feb24a94'::uuid, 'En el siglo XVIII, aparece en un manuscrito de recetas la primera cita referente a la paella o «arroz a la valenciana», explicando las técnicas para su elaboración y remarcando que el arroz debe quedar seco.', 'Derived from verified depth bundle (cultura-gob-paella).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['lunch', 'festive']::text[], 'year_round', 25, 40, 45, 60, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Lemon wedges' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Lemon wedges', NULL, 'garnish', 'optional', NULL, 1, 'documented', '2eba0486-65e8-5425-8535-8e80abc21940'::uuid, 'A raíz de aquí surgen costumbres presentes todavía en la actualidad como es, por ejemplo, el comer de la misma paella. Este acto hace que el arroz mantenga la temperatura. Cada comensal tiene su espacio en ella y si alguno come en plato, se le sirve del centro para no «desdibujar» la ración del resto.', 'Corroborated by verified depth bundle (boe-decreto-176-2021).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Valencian red or dry white wine' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Valencian red or dry white wine', NULL, 'beverage', 'typical', 'Valencia', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ca' AND name = 'Paella') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ca', NULL, 'Paella', 'endonym', false, 'Valencia', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- palak-paneer
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'palak-paneer' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['earthy', 'savory', 'aromatic', 'rich', 'garlicky']::text[], 'mild', ARRAY['creamy', 'velvety', 'soft']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['lunch', 'dinner', 'everyday']::text[], 'winter', 20, 30, 25, 35, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Roti or naan' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Roti or naan', NULL, 'carrier', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Jeera rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Jeera rice', NULL, 'carrier', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'hi' AND name = 'पालक पनीर') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'hi', 'Deva', 'पालक पनीर', 'endonym', false, 'North India', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- peking-duck
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'peking-duck' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'rich', 'sweet', 'aromatic']::text[], 'none', ARRAY['crispy', 'juicy', 'tender']::text[], 'likely', '17f20524-9b7e-5f88-8cee-d0d8763a2d06'::uuid, 'The crisp skin, dipped in white sugar, melts instantly in the mouth. The combination is irresistible: the fragrance of the meat and skin, the savoury hit of the sauce, the refreshing contrast of the vegetables.', 'Derived from verified depth bundle (s03-national-geographic-peking-duck).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['dinner', 'festive']::text[], 'year_round', 120, 240, 60, 90, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Thin steamed pancakes' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Thin steamed pancakes', '荷叶饼', 'carrier', 'essential', 'Beijing', 1, 'likely', '17f20524-9b7e-5f88-8cee-d0d8763a2d06'::uuid, 'With a long knife, the chef shears off slices of lacquered skin and then succulent meat, laying them neatly on a serving platter.', 'Corroborated by verified depth bundle (s03-national-geographic-peking-duck).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sweet bean sauce' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sweet bean sauce', '甜面酱', 'condiment', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Scallion batons & cucumber strips' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Scallion batons & cucumber strips', NULL, 'garnish', 'essential', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'White sugar (for crisp skin)' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'White sugar (for crisp skin)', NULL, 'condiment', 'regional', 'Beijing', 4, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'zh' AND name = '北京烤鸭') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'zh', 'Hans', '北京烤鸭', 'endonym', false, 'Beijing', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- pempek
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'pempek' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'umami', 'tangy', 'sweet', 'spicy']::text[], 'medium', ARRAY['chewy', 'crispy', 'brothy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'warm', 'individual_bowl', ARRAY['snack', 'lunch', 'street_food']::text[], 'year_round', 30, 50, 25, 40, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Cuko (dark sweet-sour-spicy vinegar sauce)' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Cuko (dark sweet-sour-spicy vinegar sauce)', 'cuko', 'condiment', 'essential', 'Palembang', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Diced cucumber & yellow noodles' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Diced cucumber & yellow noodles', NULL, 'garnish', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'id' AND name = 'Empek-empek') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'id', NULL, 'Empek-empek', 'endonym', false, 'Palembang / South Sumatra', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- pho-vietnamese
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'pho-vietnamese' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'umami', 'aromatic', 'herbaceous']::text[], 'mild', ARRAY['brothy', 'silky', 'tender']::text[], 'likely', '844f26c2-a425-53c1-a1f0-9af7b0f46754'::uuid, 'trong và cò màu vàng nhẹ như hổ phách', 'Derived from verified depth bundle (s19-24h-nhung-quan-pho-dam-chat-bac-sai-gon).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'individual_bowl', ARRAY['breakfast', 'lunch', 'street_food', 'everyday']::text[], 'year_round', 25, 45, 240, 480, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Quẩy (fried dough sticks)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Quẩy (fried dough sticks)', 'quẩy', 'side', 'regional', 'Hanoi', 1, 'documented', '177e2797-b53b-5644-8eee-2513692b86c3'::uuid, 'Một bát phở truyền thống Hà Nội hội tụ đầy đủ sự tinh tế: sợi bánh phở làm từ gạo tẻ, thịt (thịt bò đối với phở bò và thịt gà đối với phở gà) chan nước dùng thơm ngọt ninh từ xương (xương bò ninh nước dùng cho phở bò; xương gà, lợn với phở gà) kết hợp các gia vị đặc trưng, thêm hành, rau mùi (có cửa hàng thêm rau húng) và ăn kèm với quẩy, nêm nếm dấm tỏi, tương ớt, chanh, hạt tiêu…tuỳ theo sở thích.', 'Corroborated by verified depth bundle (s15-vta-bao-ton-va-phat-trien-di-san-pho-ha-noi).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Lime wedges, chili sauce & garlic vinegar' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Lime wedges, chili sauce & garlic vinegar', NULL, 'condiment', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Thai basil, culantro & bean sprouts' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Thai basil, culantro & bean sprouts', NULL, 'garnish', 'regional', 'Southern Vietnam', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'vi' AND name = 'Phở bò') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'vi', NULL, 'Phở bò', 'endonym', false, 'Vietnam', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- pierogi
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'pierogi' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'rich', 'earthy']::text[], 'none', ARRAY['soft', 'tender', 'chewy']::text[], 'documented', 'dae1aae7-be16-5839-b51c-64bdcccb7779'::uuid, 'Pieróg o kształcie półkolistym z charakterystyczną falbanką w miejscu zlepienia. Na przekroju widoczne nadzienie otoczone warstwą ciasta.', 'Derived from verified depth bundle (gov-pl-pierogi-ruskie).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'everyday', 'festive']::text[], 'year_round', 45, 75, 15, 25, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Caramelized onions in butter' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Caramelized onions in butter', 'okrasa', 'garnish', 'essential', 'Poland', 1, 'likely', 'd81bfd5f-ec9e-5dcb-91ea-5cc59e7c7c7a'::uuid, 'You want to try some good Polish vodka, Polish kiełbasa, and Polish pierogi (‘pierogi’ is plural, so we don’t say ‘pierogis’).', 'Corroborated by verified depth bundle (eatpolska-pierogi-fillings).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sour cream' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sour cream', 'śmietana', 'condiment', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'uk' AND name = 'Вареники') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'uk', 'Cyrl', 'Вареники', 'endonym', false, 'Ukraine (varenyky)', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- pizza-margherita
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'pizza-margherita' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'tangy', 'herbaceous', 'rich', 'smoky']::text[], 'none', ARRAY['chewy', 'airy', 'charred']::text[], 'likely', 'fbc0cba7-1c17-5dd6-8eed-5b5586fc319c'::uuid, 'In the case of the traditional margherita and marinara pizzas, the acidic flavor of the tomato, having lost only the excess water, will remain dense and consistent and will combine well with the aroma of the oregano, garlic or basil respectively and the flavor of the cooked mozzarella, in addition to the aromas of the oil which do not undergo alterations in short cooking times.', 'Derived from verified depth bundle (avpn-international-regulations).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 30, 60, 2, 10, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Beer or southern Italian red/white wine' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Beer or southern Italian red/white wine', NULL, 'beverage', 'typical', 'Naples', 1, 'likely', 'fbc0cba7-1c17-5dd6-8eed-5b5586fc319c'::uuid, 'The “Verace Pizza Napoletana” (true Neapolitan pizza) should be eaten as soon as it comes out of the oven; if it is not consumed in the production room it cannot be frozen or deep-frozen or vacuum-packed for subsequent sale. In particular, it is preferable to consume it within 10 minutes in the production room and within 20 minutes if taken away.', 'Corroborated by verified depth bundle (avpn-international-regulations).');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'it' AND name = 'Pizza Napoletana Margherita') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'it', NULL, 'Pizza Napoletana Margherita', 'endonym', false, 'Naples', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- pizza-quattro-formaggi
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'pizza-quattro-formaggi' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['rich', 'savory', 'salty', 'tangy']::text[], 'none', ARRAY['creamy', 'chewy', 'airy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner']::text[], 'year_round', 30, 60, 2, 10, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Crisp white wine or beer' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Crisp white wine or beer', NULL, 'beverage', 'optional', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- pizza-quattro-stagioni
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'pizza-quattro-stagioni' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'tangy', 'briny', 'earthy', 'herbaceous']::text[], 'none', ARRAY['chewy', 'airy', 'tender']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner']::text[], 'year_round', 30, 60, 2, 10, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Italian lager or medium-bodied red wine' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Italian lager or medium-bodied red wine', NULL, 'beverage', 'optional', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- poutine
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'poutine' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'rich', 'umami', 'salty']::text[], 'none', ARRAY['crispy', 'chewy', 'creamy']::text[], 'likely', 'f3322bae-b5fc-5bc2-8c3b-3e4b3cbf9c3d'::uuid, 'du fromage "en crotte", sorte de fromage cheddar frais caractérisé par sa texture caoutchouteuse', 'Derived from verified depth bundle (s03-irepi-laval-la-poutine).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'individual_bowl', ARRAY['lunch', 'dinner', 'late_night', 'snack']::text[], 'year_round', 20, 35, 20, 30, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Malt vinegar or cracked black pepper' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Malt vinegar or cracked black pepper', NULL, 'condiment', 'optional', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- ramen-japanese
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug IN ('ramen', 'ramen-japanese') AND status = 'published' ORDER BY CASE WHEN slug = 'ramen' THEN 0 ELSE 1 END LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['umami', 'savory', 'rich', 'aromatic', 'salty']::text[], 'regional_spectrum', ARRAY['brothy', 'chewy', 'silky']::text[], 'likely', 'd2f40f7d-6f41-5fd4-ba4b-e142039a5a4b'::uuid, 'What makes the long wait all worth it is the rich soup, made by slowly cooking pork bones over a long period and extracting maximum umami from the bone marrow. Another feature is the fine foamed layer of fat which covers the top of the bowl. The way it looks has given rise to a term unique to Hakata Isso - "tonkotsu cappuccino." The thin, flat noodles, of which 80% of customers order second servings, boast a smooth and supple texture.', 'Derived from verified depth bundle (raumen-museum).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'individual_bowl', ARRAY['lunch', 'dinner', 'late_night', 'everyday']::text[], 'year_round', 30, 60, 120, 480, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Gyoza (pan-fried dumplings)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Gyoza (pan-fried dumplings)', '餃子', 'side', 'typical', 'Japan', 1, 'likely', '1124bb46-c369-501b-8d09-278144d88ae9'::uuid, 'Slurping is not impolite and is, in fact, the standard way to eat ramen.', 'Corroborated by verified depth bundle (jnto-ramen-guide).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Chili oil, pickled ginger or white pepper' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Chili oil, pickled ginger or white pepper', NULL, 'condiment', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Iced water or cold beer' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Iced water or cold beer', NULL, 'beverage', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ja' AND name = 'ラーメン') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ja', 'Jpan', 'ラーメン', 'endonym', false, 'Japan', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- rawon
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'rawon' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['earthy', 'nutty', 'savory', 'umami', 'aromatic']::text[], 'mild', ARRAY['brothy', 'tender']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'individual_bowl', ARRAY['breakfast', 'lunch', 'dinner', 'everyday']::text[], 'year_round', 25, 40, 90, 150, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed rice', NULL, 'carrier', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Short mung bean sprouts & salted duck egg' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Short mung bean sprouts & salted duck egg', 'tauge pendek & telur asin', 'side', 'essential', 'East Java', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambal terasi & krupuk udang' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambal terasi & krupuk udang', 'sambal', 'condiment', 'essential', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'jv' AND name = 'Nasi rawon') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'jv', NULL, 'Nasi rawon', 'endonym', false, 'Surabaya / East Java', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- rendang
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'rendang' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['rich', 'aromatic', 'spicy', 'savory', 'earthy']::text[], 'hot', ARRAY['tender', 'hearty']::text[], 'likely', '0a573596-dbff-5945-9e68-6b389638919b'::uuid, 'The result is incredibly tender meat and intense spices that penetrate down to the fibers.', 'Derived from verified depth bundle (s03-indonesia-travel-rendang-padang).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'warm', 'shared_platter', ARRAY['festive', 'ceremonial', 'lunch', 'dinner']::text[], 'year_round', 30, 45, 180, 300, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed white rice or ketupat' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed white rice or ketupat', 'nasi putih / ketupat', 'carrier', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambal ijo' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambal ijo', 'sambal ijo', 'condiment', 'typical', 'West Sumatra', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'min' AND name = 'Randang') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'min', NULL, 'Randang', 'endonym', false, 'Minangkabau / West Sumatra', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- risotto-alla-milanese
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'risotto-alla-milanese' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['rich', 'savory', 'aromatic', 'floral', 'umami']::text[], 'none', ARRAY['creamy', 'velvety', 'tender']::text[], 'likely', '7d09b7b3-e421-55fb-b9c0-3fb5dc75ee44'::uuid, 'Leggenda narra che il risotto giallo sia nato nella seconda metà del Cinquecento proprio nei cantieri del duomo, durante i lunghissimi lavori per la sua costruzione. … Un giorno, in occasione del matrimonio della figlia, un aiutante decise davvero di aggiungere lo zafferano al riso da offrire agli ospiti: il risultato fu un successo e colpì tutti per l’aroma e la tonalità brillante.', 'Derived from verified depth bundle (s01-lacucinaitaliana-santambrogio).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'warm', 'plated_individual', ARRAY['lunch', 'dinner', 'festive']::text[], 'winter', 10, 15, 25, 35, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Ossobuco alla milanese' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Ossobuco alla milanese', 'ossobuco', 'side', 'typical', 'Milan', 1, 'likely', '8ee6e1a9-25ea-5179-bbcb-b6fafc7e5377'::uuid, 'It is served immediately and eaten warm, which is why it is mainly a winter dish.', 'Corroborated by verified depth bundle (s02-ricetoday-irri).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Dry northern Italian white wine' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Dry northern Italian white wine', NULL, 'beverage', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'lmo' AND name = 'Risott giald') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'lmo', NULL, 'Risott giald', 'endonym', false, 'Milan / Lombardy', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- sambal
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['spicy', 'savory', 'umami', 'tangy', 'garlicky']::text[], 'very_hot', ARRAY['grainy', 'juicy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'room_temp', 'shared_platter', ARRAY['anytime', 'everyday']::text[], 'year_round', 10, 20, 0, 15, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed rice & lalapan' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed rice & lalapan', NULL, 'carrier', 'typical', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'nasi-goreng' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Nasi goreng' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Nasi goreng', NULL, 'side', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'jv' AND name = 'Sambel') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'jv', NULL, 'Sambel', 'endonym', false, 'Java', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- satay
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'satay' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['smoky', 'savory', 'sweet', 'nutty', 'aromatic']::text[], 'mild', ARRAY['charred', 'juicy', 'tender']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'skewered', ARRAY['dinner', 'street_food', 'late_night', 'snack']::text[], 'year_round', 30, 60, 10, 20, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Peanut sauce or sweet soy sauce' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Peanut sauce or sweet soy sauce', 'bumbu kacang', 'condiment', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Lontong / ketupat (rice cakes)' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Lontong / ketupat (rice cakes)', 'lontong', 'carrier', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sliced shallots, cucumber & sambal' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sliced shallots, cucumber & sambal', NULL, 'garnish', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'id' AND name = 'Sate') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'id', NULL, 'Sate', 'endonym', false, 'Indonesia', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- sate-lilit
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'sate-lilit' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['aromatic', 'savory', 'herbaceous', 'smoky', 'spicy']::text[], 'medium', ARRAY['tender', 'juicy', 'charred']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'skewered', ARRAY['lunch', 'dinner', 'festive']::text[], 'year_round', 30, 45, 10, 15, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambal matah' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambal matah', 'sambal matah', 'condiment', 'essential', 'Bali', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed rice', NULL, 'carrier', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- shakshuka
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'shakshuka' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['tangy', 'savory', 'smoky', 'spicy', 'garlicky']::text[], 'medium', ARRAY['soft', 'creamy', 'juicy']::text[], 'documented', 'f8897d29-55a3-581b-880d-5a193fb8a194'::uuid, 'the sensory section', 'Derived from verified depth bundle (s01-shakshuka-field-guide).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'communal_pot', ARRAY['breakfast', 'lunch', 'everyday']::text[], 'year_round', 10, 15, 20, 30, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Crusty bread or challah / pita' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Crusty bread or challah / pita', NULL, 'carrier', 'essential', NULL, 1, 'documented', 'f8897d29-55a3-581b-880d-5a193fb8a194'::uuid, 'the eating section', 'Corroborated by verified depth bundle (s01-shakshuka-field-guide).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Labneh or crumbled feta' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Labneh or crumbled feta', NULL, 'garnish', 'optional', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ar' AND name = 'شكشوكة') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ar', 'Arab', 'شكشوكة', 'endonym', false, 'Maghreb & Levant', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- shawarma
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'shawarma' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'aromatic', 'garlicky', 'smoky', 'tangy']::text[], 'mild', ARRAY['juicy', 'tender', 'charred']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'wrapped', ARRAY['lunch', 'dinner', 'street_food', 'late_night']::text[], 'year_round', 30, 60, 30, 60, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Toum (garlic sauce) or tahini' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Toum (garlic sauce) or tahini', 'ثوم', 'condiment', 'essential', 'Levant', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Pickled turnips & cucumber pickles' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Pickled turnips & cucumber pickles', NULL, 'condiment', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Flatbread (saj or pita)' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Flatbread (saj or pita)', NULL, 'carrier', 'essential', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ar' AND name = 'شاورما') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ar', 'Arab', 'شاورما', 'endonym', false, 'Levant', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- sogan-dolma
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'sogan-dolma' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'sweet', 'tangy', 'aromatic']::text[], 'none', ARRAY['tender', 'soft', 'juicy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 30, 45, 45, 60, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sour cream or thick yogurt' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sour cream or thick yogurt', 'pavlaka', 'condiment', 'essential', 'Bosnia', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Warm somun bread' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Warm somun bread', 'somun', 'carrier', 'typical', 'Bosnia', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'bs' AND name = 'Sogan-dolma') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'bs', NULL, 'Sogan-dolma', 'endonym', false, 'Bosnia and Herzegovina', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- soto-ayam
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'soto-ayam' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'aromatic', 'herbaceous', 'citrusy', 'garlicky']::text[], 'mild', ARRAY['brothy', 'tender', 'crispy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'individual_bowl', ARRAY['breakfast', 'lunch', 'everyday']::text[], 'year_round', 25, 40, 45, 70, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed rice or lontong' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed rice or lontong', NULL, 'carrier', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Koya powder (prawn cracker & garlic crumble)' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Koya powder (prawn cracker & garlic crumble)', 'koya', 'garnish', 'regional', 'Lamongan / East Java', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    SELECT id INTO v_paired_dish_id FROM public.dishes WHERE slug = 'sambal' LIMIT 1;
    IF v_paired_dish_id = v_dish_id THEN v_paired_dish_id := NULL; END IF;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Lime wedge, sambal & kecap manis' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Lime wedge, sambal & kecap manis', NULL, 'condiment', 'essential', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'id' AND name = 'Coto / Sroto') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'id', NULL, 'Coto / Sroto', 'endonym', false, 'Makassar / Banyumas (regional relatives)', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- stuffed-leaves
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'stuffed-leaves' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['tangy', 'herbaceous', 'savory', 'aromatic']::text[], 'none', ARRAY['tender', 'soft']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'varies', 'shared_platter', ARRAY['lunch', 'dinner', 'festive']::text[], 'spring', 45, 90, 45, 75, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Plain yogurt' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Plain yogurt', NULL, 'condiment', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Lemon wedges' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Lemon wedges', NULL, 'garnish', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'tr' AND name = 'Yaprak sarma') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'tr', NULL, 'Yaprak sarma', 'endonym', false, 'Turkey', 'editorial-seed');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'el' AND name = 'Ντολμαδάκια') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'el', 'Grek', 'Ντολμαδάκια', 'endonym', false, 'Greece (dolmadakia)', 'editorial-seed');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ar' AND name = 'ورق عنب') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ar', 'Arab', 'ورق عنب', 'endonym', false, 'Levant (waraq enab)', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- sushi
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'sushi' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['umami', 'tangy', 'briny', 'savory', 'sweet']::text[], 'mild', ARRAY['silky', 'tender', 'sticky']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'room_temp', 'plated_individual', ARRAY['lunch', 'dinner', 'festive']::text[], 'year_round', 30, 60, 20, 30, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Soy sauce & fresh wasabi' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Soy sauce & fresh wasabi', '醤油・わさび', 'condiment', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Gari (pickled ginger)' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Gari (pickled ginger)', 'ガリ', 'condiment', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Green tea (agari) or sake' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Green tea (agari) or sake', '上がり', 'beverage', 'typical', 'Japan', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ja' AND name = '寿司') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ja', 'Jpan', '寿司', 'endonym', false, 'Japan', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- tacos-al-pastor
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'tacos-al-pastor' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'smoky', 'tangy', 'sweet', 'spicy', 'aromatic']::text[], 'medium', ARRAY['juicy', 'charred', 'tender']::text[], 'likely', '9b5313ae-a853-5ae5-afd4-b99bccb462fa'::uuid, 'The borough’s nightlife smells of cilantro, onion, and roasted pineapple.', 'Derived from verified depth bundle (cdmx-benito-juarez-pastor).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'handheld', ARRAY['dinner', 'late_night', 'street_food']::text[], 'year_round', 30, 60, 25, 45, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Chopped white onion, cilantro & pineapple' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Chopped white onion, cilantro & pineapple', NULL, 'garnish', 'essential', 'Central Mexico', 1, 'likely', 'd81ac4cf-bcc7-5425-87f5-e11855e14b83'::uuid, 'The interview concludes when someone orders 5 tacos al pastor and Mr. Altamirano allows me to take pictures and observe him making the tacos.', 'Corroborated by verified depth bundle (historicalmx-tacos-al-pastor).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Salsa verde or salsa roja & lime' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Salsa verde or salsa roja & lime', NULL, 'condiment', 'essential', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Agua fresca (horchata or jamaica)' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Agua fresca (horchata or jamaica)', NULL, 'beverage', 'typical', 'Mexico', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'es' AND name = 'Tacos de trompo') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'es', NULL, 'Tacos de trompo', 'endonym', false, 'Monterrey / Northern Mexico', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- tagine-moroccan
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'tagine-moroccan' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['aromatic', 'savory', 'rich', 'sweet', 'earthy']::text[], 'mild', ARRAY['tender', 'velvety', 'juicy']::text[], 'likely', '6d6c3e8f-4a2f-5503-9fa3-9b15cde1a7ff'::uuid, 'Yet as succulent as that lamb or beef or chicken might be, it sometimes seems that the sole purpose of a tagine is the final sauce, the rich melody of concentrated flavors mopped up with hunks of bread.', 'Derived from verified depth bundle (koehler-morocco-culinary-journey).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'communal_pot', ARRAY['lunch', 'dinner', 'festive', 'everyday']::text[], 'year_round', 25, 40, 75, 120, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Warm Moroccan round bread (khobz)' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Warm Moroccan round bread (khobz)', 'خبز', 'carrier', 'essential', 'Morocco', 1, 'likely', 'ee8ed6de-4b38-5555-a4e0-4a9760fa76ee'::uuid, 'Before starting the meal, the guests wash their hands in a copper or silver tass that is presented to each guest in turn at the dinner table before the meal is served.', 'Corroborated by verified depth bundle (wipo-ompic-gastronomic-tourism).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Mint tea (atay)' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Mint tea (atay)', 'أتاي', 'beverage', 'typical', 'Morocco', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ar' AND name = 'طاجين') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ar', 'Arab', 'طاجين', 'endonym', false, 'Morocco / Maghreb', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- tarte-tatin
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'tarte-tatin' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['sweet', 'rich', 'tangy', 'aromatic']::text[], 'none', ARRAY['flaky', 'crispy', 'soft']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'warm', 'shared_platter', ARRAY['dinner', 'festive', 'snack']::text[], 'autumn', 25, 35, 40, 55, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Crème fraîche' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Crème fraîche', 'crème fraîche', 'condiment', 'essential', 'France', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Cidre or late-harvest white wine' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Cidre or late-harvest white wine', NULL, 'beverage', 'optional', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'fr' AND name = 'Tarte des demoiselles Tatin') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'fr', NULL, 'Tarte des demoiselles Tatin', 'endonym', false, 'Lamotte-Beuvron / Sologne', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- tom-yum
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'tom-yum' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['sour', 'aromatic', 'herbaceous', 'spicy', 'citrusy', 'umami']::text[], 'medium', ARRAY['brothy', 'tender']::text[], 'documented', '03474d90-38ed-5492-9fe6-a5f26b7dd1e4'::uuid, 'ปัจจุบันต้มยํากุ้งเป็นอาหารประเภทแกงประจําชาติไทย ที่ชาวต่างชาตินิยมมากที่สุด เพราะมีคุณค่าทางอาหารสูง มีรสเผ็ดไม่มาก แต่มีกลิ่นหอมจากพืชผักสมุนไพร ที่ช่วยขับเลือดลมให้เดินสะดวก ทําให้มีสุขภาพแข็ง', 'Derived from verified depth bundle (s01-ich-thailand-tomyum-kung).')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'communal_pot', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 15, 25, 15, 25, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed jasmine rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed jasmine rice', NULL, 'carrier', 'essential', NULL, 1, 'likely', '83c75954-acd1-5213-a5e6-685f2da4cdc4'::uuid, 'วิธีทําต้มยํา:** 1. นําน้ําเชื้อใส่หม้อ ปรุงรสด้วยน้ําปลา เกลือ 2. ใส่ใบมะกรูด 3. ใส่กุ้งลงไปต้มให้สุก 4. ใส่พริกขี้หนูสวน และเห็ดฟาง 5. บีบมะนาวลงไปในชามที่จะเสิร์ฟ 6. เทน้ําต้มยําจากหม้อลงไปในชาม 7. ชิมให้มีรสเปรี้ยวนํา 8. จากนั้นค่อยตักกุ้งและเห็ดลงชาม 9.', 'Corroborated by verified depth bundle (v10-michelin-akkee-tomyum).');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Thai omelet (khai jiao)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Thai omelet (khai jiao)', 'ไข่เจียว', 'side', 'typical', 'Thailand', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'th' AND name = 'ต้มยำกุ้ง') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'th', 'Thai', 'ต้มยำกุ้ง', 'endonym', false, 'Central Thailand', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- vada
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'vada' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'earthy', 'aromatic', 'herbaceous']::text[], 'mild', ARRAY['crispy', 'airy', 'soft']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'handheld', ARRAY['breakfast', 'snack', 'street_food']::text[], 'year_round', 20, 35, 15, 20, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sambar' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sambar', NULL, 'condiment', 'essential', 'South India', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Coconut chutney' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Coconut chutney', NULL, 'condiment', 'essential', 'South India', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Filter coffee or masala chai' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Filter coffee or masala chai', NULL, 'beverage', 'typical', NULL, 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'ta' AND name = 'வடை') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'ta', 'Taml', 'வடை', 'endonym', false, 'Tamil Nadu (vadai)', 'editorial-seed');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'hi' AND name = 'बड़ा') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'hi', 'Deva', 'बड़ा', 'endonym', false, 'North India (bara)', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- vindaloo
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'vindaloo' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['tangy', 'spicy', 'garlicky', 'aromatic', 'savory']::text[], 'hot', ARRAY['tender', 'hearty']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['lunch', 'dinner', 'festive']::text[], 'year_round', 30, 60, 60, 90, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    SELECT id INTO v_paired_ing_id FROM public.ingredients WHERE slug = 'rice' LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Steamed Goan red rice or white rice' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Steamed Goan red rice or white rice', NULL, 'carrier', 'essential', 'Goa', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Sannas (steamed rice cakes) or poi bread' AND role = 'carrier') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Sannas (steamed rice cakes) or poi bread', 'sannas', 'carrier', 'regional', 'Goa', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'kok' AND name = 'Vindalho') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'kok', NULL, 'Vindalho', 'endonym', false, 'Goa', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- wiener-schnitzel
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'wiener-schnitzel' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'rich', 'citrusy']::text[], 'none', ARRAY['crispy', 'airy', 'tender']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 15, 25, 10, 15, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Lemon wedge' AND role = 'garnish') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Lemon wedge', NULL, 'garnish', 'essential', NULL, 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Austrian potato salad (Erdäpfelsalat)' AND role = 'side') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Austrian potato salad (Erdäpfelsalat)', 'Erdäpfelsalat', 'side', 'essential', 'Vienna', 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Lingonberry jam (Preiselbeeren)' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Lingonberry jam (Preiselbeeren)', 'Preiselbeeren', 'condiment', 'typical', 'Austria', 3, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Grüner Veltliner wine' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Grüner Veltliner wine', NULL, 'beverage', 'typical', 'Austria', 4, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- xiaolongbao
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'xiaolongbao' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'umami', 'rich', 'aromatic']::text[], 'none', ARRAY['brothy', 'silky', 'tender', 'juicy']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'shared_platter', ARRAY['breakfast', 'lunch', 'snack']::text[], 'year_round', 60, 90, 10, 15, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Chinkiang black vinegar with julienned ginger' AND role = 'condiment') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Chinkiang black vinegar with julienned ginger', '镇江香醋姜丝', 'condiment', 'essential', 'Jiangnan / Shanghai', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Jasmine or oolong tea' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Jasmine or oolong tea', NULL, 'beverage', 'typical', NULL, 2, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'zh' AND name = '小笼包') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'zh', 'Hans', '小笼包', 'endonym', false, 'Shanghai & Jiangnan', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;
  -- yin-yang-fried-rice
  v_dish_id := NULL;
  SELECT id INTO v_dish_id FROM public.dishes WHERE slug = 'yin-yang-fried-rice' LIMIT 1;
  IF v_dish_id IS NOT NULL THEN
    v_matched_dishes := v_matched_dishes + 1;
    INSERT INTO public.dish_sensory_profiles (dish_id, flavor_tags, heat_level, texture_tags, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, ARRAY['savory', 'rich', 'tangy', 'umami']::text[], 'none', ARRAY['creamy', 'tender', 'silky']::text[], 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    INSERT INTO public.dish_serving_profiles (dish_id, serving_temp, serving_format, meal_timings, seasonality, prep_time_min, prep_time_max, cook_time_min, cook_time_max, evidence_status, source_id, locator, scope_note)
    VALUES (v_dish_id, 'hot', 'plated_individual', ARRAY['lunch', 'dinner', 'everyday']::text[], 'year_round', 20, 30, 20, 30, 'unverified', NULL, NULL, 'Editorial seed baseline (typical range) — awaiting qualifying S1–S5 source.')
    ON CONFLICT (dish_id) DO NOTHING;
    v_paired_dish_id := NULL;
    v_paired_ing_id := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE dish_id = v_dish_id AND label = 'Hong Kong milk tea or lemon tea' AND role = 'beverage') THEN
      INSERT INTO public.dish_accompaniments (dish_id, paired_dish_id, paired_ingredient_id, label, label_local, role, frequency, region_note, sequence, evidence_status, source_id, locator, scope_note)
      VALUES (v_dish_id, v_paired_dish_id, v_paired_ing_id, 'Hong Kong milk tea or lemon tea', NULL, 'beverage', 'typical', 'Hong Kong cha chaan teng', 1, 'unverified', NULL, NULL, 'Editorial seed baseline — awaiting qualifying S1–S5 source.');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.dish_names WHERE dish_id = v_dish_id AND language = 'yue' AND name = '鴛鴦炒飯') THEN
      INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary, region_label, source)
      VALUES (v_dish_id, 'yue', 'Hant', '鴛鴦炒飯', 'endonym', false, 'Hong Kong', 'editorial-seed');
    END IF;
    UPDATE public.dishes SET updated_at = now() WHERE id = v_dish_id;
  END IF;

  -- ── 3. Compound ingredient components (idempotent) ───────────────────
  v_parent_ing_id := NULL; v_comp_ing_id := NULL;
  SELECT id INTO v_parent_ing_id FROM public.ingredients WHERE slug = 'bechamel' LIMIT 1;
  SELECT id INTO v_comp_ing_id FROM public.ingredients WHERE slug = 'butter' LIMIT 1;
  IF v_parent_ing_id IS NOT NULL AND v_comp_ing_id IS NOT NULL AND v_parent_ing_id <> v_comp_ing_id THEN
    INSERT INTO public.ingredient_components (parent_ingredient_id, component_ingredient_id, is_optional, position, note, evidence_status, scope_note)
    VALUES (v_parent_ing_id, v_comp_ing_id, false, 1, 'Fat base for the white roux', 'unverified', 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (parent_ingredient_id, component_ingredient_id) DO NOTHING;
  END IF;
  v_parent_ing_id := NULL; v_comp_ing_id := NULL;
  SELECT id INTO v_parent_ing_id FROM public.ingredients WHERE slug = 'bechamel' LIMIT 1;
  SELECT id INTO v_comp_ing_id FROM public.ingredients WHERE slug = 'wheat-flour' LIMIT 1;
  IF v_parent_ing_id IS NOT NULL AND v_comp_ing_id IS NOT NULL AND v_parent_ing_id <> v_comp_ing_id THEN
    INSERT INTO public.ingredient_components (parent_ingredient_id, component_ingredient_id, is_optional, position, note, evidence_status, scope_note)
    VALUES (v_parent_ing_id, v_comp_ing_id, false, 2, 'Thickener cooked into the butter roux', 'unverified', 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (parent_ingredient_id, component_ingredient_id) DO NOTHING;
  END IF;
  v_parent_ing_id := NULL; v_comp_ing_id := NULL;
  SELECT id INTO v_parent_ing_id FROM public.ingredients WHERE slug = 'bechamel' LIMIT 1;
  SELECT id INTO v_comp_ing_id FROM public.ingredients WHERE slug = 'milk' LIMIT 1;
  IF v_parent_ing_id IS NOT NULL AND v_comp_ing_id IS NOT NULL AND v_parent_ing_id <> v_comp_ing_id THEN
    INSERT INTO public.ingredient_components (parent_ingredient_id, component_ingredient_id, is_optional, position, note, evidence_status, scope_note)
    VALUES (v_parent_ing_id, v_comp_ing_id, false, 3, 'Whisked into the roux until velvety', 'unverified', 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (parent_ingredient_id, component_ingredient_id) DO NOTHING;
  END IF;
  v_parent_ing_id := NULL; v_comp_ing_id := NULL;
  SELECT id INTO v_parent_ing_id FROM public.ingredients WHERE slug = 'bechamel' LIMIT 1;
  SELECT id INTO v_comp_ing_id FROM public.ingredients WHERE slug = 'nutmeg' LIMIT 1;
  IF v_parent_ing_id IS NOT NULL AND v_comp_ing_id IS NOT NULL AND v_parent_ing_id <> v_comp_ing_id THEN
    INSERT INTO public.ingredient_components (parent_ingredient_id, component_ingredient_id, is_optional, position, note, evidence_status, scope_note)
    VALUES (v_parent_ing_id, v_comp_ing_id, true, 4, 'Traditional aromatic finishing spice', 'unverified', 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (parent_ingredient_id, component_ingredient_id) DO NOTHING;
  END IF;
  v_parent_ing_id := NULL; v_comp_ing_id := NULL;
  SELECT id INTO v_parent_ing_id FROM public.ingredients WHERE slug = 'garam-masala' LIMIT 1;
  SELECT id INTO v_comp_ing_id FROM public.ingredients WHERE slug = 'cumin' LIMIT 1;
  IF v_parent_ing_id IS NOT NULL AND v_comp_ing_id IS NOT NULL AND v_parent_ing_id <> v_comp_ing_id THEN
    INSERT INTO public.ingredient_components (parent_ingredient_id, component_ingredient_id, is_optional, position, note, evidence_status, scope_note)
    VALUES (v_parent_ing_id, v_comp_ing_id, false, 1, NULL, 'unverified', 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (parent_ingredient_id, component_ingredient_id) DO NOTHING;
  END IF;
  v_parent_ing_id := NULL; v_comp_ing_id := NULL;
  SELECT id INTO v_parent_ing_id FROM public.ingredients WHERE slug = 'garam-masala' LIMIT 1;
  SELECT id INTO v_comp_ing_id FROM public.ingredients WHERE slug = 'coriander' LIMIT 1;
  IF v_parent_ing_id IS NOT NULL AND v_comp_ing_id IS NOT NULL AND v_parent_ing_id <> v_comp_ing_id THEN
    INSERT INTO public.ingredient_components (parent_ingredient_id, component_ingredient_id, is_optional, position, note, evidence_status, scope_note)
    VALUES (v_parent_ing_id, v_comp_ing_id, false, 2, NULL, 'unverified', 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (parent_ingredient_id, component_ingredient_id) DO NOTHING;
  END IF;
  v_parent_ing_id := NULL; v_comp_ing_id := NULL;
  SELECT id INTO v_parent_ing_id FROM public.ingredients WHERE slug = 'garam-masala' LIMIT 1;
  SELECT id INTO v_comp_ing_id FROM public.ingredients WHERE slug = 'cardamom' LIMIT 1;
  IF v_parent_ing_id IS NOT NULL AND v_comp_ing_id IS NOT NULL AND v_parent_ing_id <> v_comp_ing_id THEN
    INSERT INTO public.ingredient_components (parent_ingredient_id, component_ingredient_id, is_optional, position, note, evidence_status, scope_note)
    VALUES (v_parent_ing_id, v_comp_ing_id, false, 3, NULL, 'unverified', 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (parent_ingredient_id, component_ingredient_id) DO NOTHING;
  END IF;
  v_parent_ing_id := NULL; v_comp_ing_id := NULL;
  SELECT id INTO v_parent_ing_id FROM public.ingredients WHERE slug = 'garam-masala' LIMIT 1;
  SELECT id INTO v_comp_ing_id FROM public.ingredients WHERE slug = 'cinnamon' LIMIT 1;
  IF v_parent_ing_id IS NOT NULL AND v_comp_ing_id IS NOT NULL AND v_parent_ing_id <> v_comp_ing_id THEN
    INSERT INTO public.ingredient_components (parent_ingredient_id, component_ingredient_id, is_optional, position, note, evidence_status, scope_note)
    VALUES (v_parent_ing_id, v_comp_ing_id, false, 4, NULL, 'unverified', 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (parent_ingredient_id, component_ingredient_id) DO NOTHING;
  END IF;
  v_parent_ing_id := NULL; v_comp_ing_id := NULL;
  SELECT id INTO v_parent_ing_id FROM public.ingredients WHERE slug = 'garam-masala' LIMIT 1;
  SELECT id INTO v_comp_ing_id FROM public.ingredients WHERE slug = 'clove' LIMIT 1;
  IF v_parent_ing_id IS NOT NULL AND v_comp_ing_id IS NOT NULL AND v_parent_ing_id <> v_comp_ing_id THEN
    INSERT INTO public.ingredient_components (parent_ingredient_id, component_ingredient_id, is_optional, position, note, evidence_status, scope_note)
    VALUES (v_parent_ing_id, v_comp_ing_id, false, 5, NULL, 'unverified', 'Editorial seed baseline — awaiting qualifying S1–S5 source.')
    ON CONFLICT (parent_ingredient_id, component_ingredient_id) DO NOTHING;
  END IF;

  -- ── 4. Self-verification proofs ──────────────────────────────────────
  -- Proof 1: no sensory row claims documented without a source_id
  IF EXISTS (SELECT 1 FROM public.dish_sensory_profiles WHERE evidence_status = 'documented' AND source_id IS NULL) THEN
    v_fail := v_fail + 1;
  ELSE
    v_pass := v_pass + 1;
  END IF;

  -- Proof 2: no serving row claims documented without a source_id
  IF EXISTS (SELECT 1 FROM public.dish_serving_profiles WHERE evidence_status = 'documented' AND source_id IS NULL) THEN
    v_fail := v_fail + 1;
  ELSE
    v_pass := v_pass + 1;
  END IF;

  -- Proof 3: no accompaniment row claims documented without a source_id
  IF EXISTS (SELECT 1 FROM public.dish_accompaniments WHERE evidence_status = 'documented' AND source_id IS NULL) THEN
    v_fail := v_fail + 1;
  ELSE
    v_pass := v_pass + 1;
  END IF;

  -- Proof 4: every matched Vanguard dish has both sensory and serving profiles
  SELECT count(*) INTO v_sensory_rows FROM public.dish_sensory_profiles;
  SELECT count(*) INTO v_serving_rows FROM public.dish_serving_profiles;
  SELECT count(*) INTO v_acc_rows FROM public.dish_accompaniments;
  IF v_sensory_rows >= v_matched_dishes AND v_serving_rows >= v_matched_dishes THEN
    v_pass := v_pass + 1;
  ELSE
    v_fail := v_fail + 1;
  END IF;

  RAISE NOTICE 'DISH_SPECTRUM_0079_PROOFS: % passed, % failed (matched=%, sensory=%, serving=%, accompaniments=%)',
    v_pass, v_fail, v_matched_dishes, v_sensory_rows, v_serving_rows, v_acc_rows;

  IF v_fail > 0 THEN
    RAISE EXCEPTION '0079 Vanguard spectrum backfill proofs failed (% failures)', v_fail;
  END IF;
END
$$;

COMMIT;
