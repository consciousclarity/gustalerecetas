-- gus-292: the recipe for paella valenciana, as a DRAFT.
--
-- WHAT THIS IS
-- ------------
-- The first recipe of Gustale: 14 ingredients, 14 steps and the notes, in Spanish (the
-- original) and English. It is put together from 11 sources, six of them cooks
-- and bodies from Valencia. The proof, a quote for every line, is in
-- gustale-state: docs/drafts/recipes/paella-valenciana/ (evidence.yaml,
-- record.json); the saved pages are in captures/recipes/paella-valenciana/.
--
-- NOTHING BECOMES VISIBLE. Every statement is a draft, so the view
-- recipe_published does not list the recipe. It goes public when Alejandro
-- reads it at /admin/recipes and presses "Publish" (0086).
--
-- THE AMOUNTS are those of the regional tourist board, written for four
-- servings. Only the garrofó is not: the board counts 24 beans, and Visit
-- València and Restaurante Levante both come to 200 g.
--
-- WHERE COOKS DISAGREE, the recipe says so: broth before rice, paprika,
-- garlic, salt.
--
-- NOT COOKED YET: recipe_layout.kitchen_tested is not_cooked, so the page says
-- "Not yet cooked by Gustale, needs review".
--
-- THE GUARD is the live paella-valenciana row, by id and slug. Needs 0086.
-- Rollback: db/migrations/rollback/gus-292-paella-valenciana-recipe-draft.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  v_pred uuid;
  v_n    integer;
  v_ok   integer := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = '8c143316-666b-4c9a-99ee-3cc9864a80d3' AND slug = 'paella-valenciana') THEN
    RAISE NOTICE 'gus-292: the live paella-valenciana page is not in this database -- skipped cleanly';
    RETURN;
  END IF;
  SELECT id INTO v_pred FROM public.predicates WHERE slug = 'recipe_instruction';
  IF v_pred IS NULL THEN
    RAISE EXCEPTION 'gus-292: apply 0086 first';
  END IF;
  IF EXISTS (SELECT 1 FROM public.recipes WHERE slug = 'paella-valenciana' AND id <> 'e156a596-fdb0-5a5c-87aa-7050df22ed2c') THEN
    RAISE EXCEPTION 'gus-292: another recipe has this address';
  END IF;
  SELECT count(*) INTO v_n FROM (VALUES
    ('a72be61d-5fa3-4ac6-a559-a1a751e5b920'::uuid,'olive-oil'),
    ('c65cd8e2-bf74-49ca-8faa-00b39d02dfba'::uuid,'chicken'),
    ('d918c0e2-2324-4fe6-94dd-97dfad6afcbe'::uuid,'rabbit'),
    ('2027886a-53a4-4c28-bb4b-506adbedc6ec'::uuid,'green-beans'),
    ('be0ba388-bd77-4c77-a61a-a192a3cc9d1c'::uuid,'tomato'),
    ('1d055207-82d7-47e4-aa0d-b99ca4904d0b'::uuid,'sweet-paprika'),
    ('e0f49e06-900c-41e0-be43-de083adb9bb1'::uuid,'water'),
    ('e0f49e06-900c-41e0-be43-de083adb9bb1'::uuid,'water'),
    ('ab093fb2-fa66-4354-b011-bd6cc5f21f2a'::uuid,'table-salt'),
    ('9efe3ae1-e135-4b26-a12e-a025a6540a51'::uuid,'saffron'),
    ('edc784c4-ad1e-456f-be79-526c79bf9552'::uuid,'garrofo-beans'),
    ('a591cfd1-256a-483f-803f-69909e038e30'::uuid,'round-grain-rice'),
    ('ab1f9025-c04f-416e-8783-54b0c7cdaa41'::uuid,'rosemary'),
    ('48f6411b-3394-4edb-9079-451e40a75d55'::uuid,'land-snails')) AS x(id, slug) JOIN public.ingredients i ON i.id = x.id AND i.slug = x.slug;
  IF v_n <> 14 THEN
    RAISE EXCEPTION 'gus-292: only % of the 14 ingredients are in the catalogue under the id and slug the live API gives', v_n;
  END IF;

  IF EXISTS (SELECT 1 FROM public.recipes WHERE id = 'e156a596-fdb0-5a5c-87aa-7050df22ed2c') THEN
    RAISE NOTICE 'gus-292: the recipe is here already; nothing is written over it';
  ELSE
  INSERT INTO public.sources (id, source_type, title, year, publisher, url, citation_text, language, source_class, source_classed_at, source_classed_by, created_by) VALUES
    ('a80d7310-c40a-5198-bee7-3cc59dc92ca4','web',$gus292$La Recepta$gus292$,NULL,$gus292$Concurs Internacional de Paella Valenciana de Sueca$gus292$,$gus292$https://concursodepaella.com/la-recepta/$gus292$,$gus292$Concurs Internacional de Paella Valenciana de Sueca. La Recepta.$gus292$,'ca','S3'::source_class,now(),'gus-292','gus-292'),
    ('fcc97048-0a7a-58e5-89c8-24d3e481e3e3','web',$gus292$La paella valenciana: el ritual de nuestra tierra$gus292$,NULL,$gus292$Fundació Visit València$gus292$,$gus292$https://www.visitvalencia.com/que-hacer-valencia/gastronomia/que-comer-valencia/receta-paella-valenciana$gus292$,$gus292$Fundació Visit València. La paella valenciana: el ritual de nuestra tierra.$gus292$,'es','S3'::source_class,now(),'gus-292','gus-292'),
    ('1c133f2f-4833-54ed-b4d3-1c331948c271','web',$gus292$Paella Valenciana (recipe sheet)$gus292$,2023,$gus292$Turisme Comunitat Valenciana$gus292$,$gus292$https://multimedia.comunitatvalenciana.com/02DE7ACEB70B406FB083C79314A85B50/doc/3502033B71664D279541A3778485E8DD/Paella_Valenciana_ES_1.pdf$gus292$,$gus292$Turisme Comunitat Valenciana. Paella Valenciana (recipe sheet).$gus292$,'es','S3'::source_class,now(),'gus-292','gus-292'),
    ('7431cefb-4e2e-555b-ba91-e1f7f5302e7c','web',$gus292$Restaurante Levante (Benisanó)$gus292$,2026,$gus292$Agua de Benassal$gus292$,$gus292$https://aguabenassal.com/2026/03/10/restaurante-levante-benisano/$gus292$,$gus292$Agua de Benassal. Restaurante Levante (Benisanó).$gus292$,'es','S4'::source_class,now(),'gus-292','gus-292'),
    ('2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','web',$gus292$La receta de la «auténtica» Paella Valenciana (method of Paellas Velarte)$gus292$,2016,$gus292$Valencia Bonita$gus292$,$gus292$https://www.valenciabonita.es/2016/01/13/paella-valenciana/$gus292$,$gus292$Valencia Bonita. La receta de la «auténtica» Paella Valenciana (method of Paellas Velarte).$gus292$,'es','S4'::source_class,now(),'gus-292','gus-292'),
    ('cba7eb70-e2a5-5c6a-a3f5-489f2d9a541c','web',$gus292$Gastronomía: Una paella valenciana (Caius Apicius on the cook Donís Marco)$gus292$,2002,$gus292$Libertad Digital$gus292$,$gus292$https://www.libertaddigital.com/cultura/2002-09-23/gastronomia-una-paella-valenciana-1275318192/$gus292$,$gus292$Libertad Digital. Gastronomía: Una paella valenciana (Caius Apicius on the cook Donís Marco).$gus292$,'es','S6'::source_class,now(),'gus-292','gus-292'),
    ('2e1738fd-a13f-5c8e-bb36-ed17c783e78b','web',$gus292$Combinaciones tiempo-temperatura necesarias para el cocinado seguro de los alimentos$gus292$,2021,$gus292$Agencia Española de Seguridad Alimentaria y Nutrición (AESAN)$gus292$,$gus292$https://www.aesan.gob.es/dam/jcr:93104ea0-6546-4e98-ba54-6862810e4049/TIEMPO-TEMPERATURA.pdf$gus292$,$gus292$Agencia Española de Seguridad Alimentaria y Nutrición (AESAN). Combinaciones tiempo-temperatura necesarias para el cocinado seguro de los alimentos.$gus292$,'es','S3'::source_class,now(),'gus-292','gus-292'),
    ('d097013f-8f5e-5693-8263-3d45688797cb','web',$gus292$Rafael Vidal, el maestro de la paella que recorre el mundo$gus292$,2019,$gus292$Economía 3$gus292$,$gus292$https://economia3.com/2019/10/20/227052-rafael-vidal-el-maestro-de-la-paella-que-recorre-el-mundo/$gus292$,$gus292$Economía 3. Rafael Vidal, el maestro de la paella que recorre el mundo.$gus292$,'es','S6'::source_class,now(),'gus-292','gus-292'),
    ('ba629fe2-ecc0-587b-93bc-c3adddd5985b','web',$gus292$Paella valenciana (uf!), with Rafael Vidal’s amounts$gus292$,2010,$gus292$El Cocinero Fiel$gus292$,$gus292$http://elcocinerofiel.com/2010/11/18/paella-valenciana-uf/$gus292$,$gus292$El Cocinero Fiel. Paella valenciana (uf!), with Rafael Vidal’s amounts.$gus292$,'es','S6'::source_class,now(),'gus-292','gus-292'),
    ('73e6865b-8bcc-5278-bce7-492cca6c1425','web',$gus292$Decreto 176/2021: la paella valenciana, Bien de Interés Cultural$gus292$,2021,$gus292$Generalitat Valenciana (DOGV)$gus292$,$gus292$https://dogv.gva.es/datos/2021/11/09/pdf/2021_11298.pdf$gus292$,$gus292$Generalitat Valenciana (DOGV). Decreto 176/2021: la paella valenciana, Bien de Interés Cultural.$gus292$,'es','S3'::source_class,now(),'gus-292','gus-292'),
    ('086aa17c-639a-5a6a-b55d-fcd76a97927c','web',$gus292$Paella valenciana$gus292$,NULL,$gus292$Real Academia de Gastronomía$gus292$,$gus292$https://realacademiadegastronomia.com/recetas/paella-valenciana/$gus292$,$gus292$Real Academia de Gastronomía. Paella valenciana.$gus292$,'es','S5'::source_class,now(),'gus-292','gus-292')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.recipes (id, dish_id, slug, title, content_type, servings, prep_minutes, cook_minutes, difficulty, status, review_state, created_by, last_edited_by, is_primary, recipe_layout) VALUES
    ('e156a596-fdb0-5a5c-87aa-7050df22ed2c', '8c143316-666b-4c9a-99ee-3cc9864a80d3', 'paella-valenciana', $gus292$Paella valenciana — chicken, rabbit and garrofó$gus292$, 'recipe', 4, NULL, 60, 2, 'draft', 'in_review', 'gus-292', 'gus-292', true,
     $gus292${"schema_version": "3.0", "total_min": 60, "active_min": 27, "timeline": [{"key": "t-meat", "minutes": 15, "mode": "active"}, {"key": "t-veg", "minutes": 7, "mode": "active"}, {"key": "t-broth", "minutes": 15, "mode": "waiting"}, {"key": "t-high", "minutes": 5, "mode": "active"}, {"key": "t-low", "minutes": 13, "mode": "waiting"}, {"key": "t-rest", "minutes": 5, "mode": "waiting"}], "sections": [{"key": "paella"}, {"key": "optional", "optional": true}], "equipment": [{"key": "eq-pan", "size": "42–55 cm"}, {"key": "eq-thermo"}], "steps": [{"key": "s1", "section": "paella", "key_moment": false, "cue_missing": false, "position": 1, "cue": {"es": "hasta que esté muy caliente", "en": "until it is properly hot"}}, {"key": "s2", "section": "paella", "key_moment": true, "cue_missing": false, "time_min": 15, "time_max": 15, "position": 2, "cue": {"es": "hasta que tenga el mismo color por todas partes", "en": "until they are evenly browned on all sides"}}, {"key": "s3", "section": "paella", "key_moment": false, "cue_missing": true, "position": 3, "cue": {"es": null, "en": null}}, {"key": "s4", "section": "paella", "key_moment": false, "cue_missing": false, "position": 4, "cue": {"es": "hasta que esté oscuro y casi caramelizado", "en": "until it is dark and almost caramelised"}}, {"key": "s5", "section": "paella", "key_moment": false, "cue_missing": true, "time_min": 1, "time_max": 1, "dispute": "v-paprika", "position": 5, "cue": {"es": null, "en": null}}, {"key": "s6", "section": "paella", "key_moment": false, "cue_missing": false, "position": 6, "cue": {"es": "la altura", "en": "how high it stands"}}, {"key": "s7", "section": "paella", "key_moment": false, "cue_missing": true, "dispute": "v-salt", "position": 7, "cue": {"es": null, "en": null}}, {"key": "s8", "section": "paella", "key_moment": true, "cue_missing": false, "time_min": 15, "time_max": 15, "dispute": "v-broth", "position": 8, "cue": {"es": "hasta que el caldo vuelva a la altura que marcaste", "en": "until the broth is back at the height you noted"}}, {"key": "s9", "section": "paella", "key_moment": false, "cue_missing": false, "position": 9, "cue": {"es": "por igual toda la paella", "en": "evenly across the whole pan"}}, {"key": "s10", "section": "paella", "key_moment": false, "cue_missing": true, "time_min": 5, "time_max": 5, "position": 10, "cue": {"es": null, "en": null}}, {"key": "s11", "section": "paella", "key_moment": false, "cue_missing": true, "time_min": 5, "time_max": 5, "position": 11, "cue": {"es": null, "en": null}}, {"key": "s12", "section": "paella", "key_moment": true, "cue_missing": false, "time_min": 5, "time_max": 8, "position": 12, "cue": {"es": "hasta que no quede agua pero el arroz no esté del todo seco", "en": "until the water is gone but the rice is not quite dry"}}, {"key": "s13", "section": "paella", "key_moment": false, "cue_missing": true, "time_min": 5, "time_max": 5, "position": 13, "cue": {"es": null, "en": null}}, {"key": "s14", "section": "paella", "key_moment": false, "cue_missing": false, "position": 14, "cue": {"es": null, "en": null}}], "images": [{"key": "img-hero", "role": "hero", "kind": "photo", "reuse_atlas_image": true, "prompt": null}], "method_decisions": [{"key": "d-meat", "topic": "ingredient", "choice": "Chicken and rabbit, no seafood and no sausage", "applies_to": {"ingredients": ["chicken", "rabbit"]}, "basis": "dish_identity", "source_ids": ["r-01", "r-03", "r-04", "r-05", "r-06", "r-07"], "reason": "All six cooks and bodies from Valencia use this pair, and none of them adds seafood or sausage."}, {"key": "d-amounts", "topic": "quantity", "choice": "The amounts of the regional tourist board, written for 4 servings", "applies_to": {"ingredients": ["rice", "oil", "green-beans", "water-first", "water-rest"]}, "basis": "consensus", "source_ids": ["r-01", "r-04", "r-05"], "alternatives": [{"text": "3 glasses of rice and 6 glasses of water", "source_ids": ["r-03"]}], "reason": "Its rice, oil and beans agree with Sueca or Benisanó at the same size, so nothing has to be scaled or averaged."}, {"key": "d-garrofo", "topic": "quantity", "choice": "200 g of garrofó", "applies_to": {"ingredients": ["garrofo"]}, "basis": "consensus", "source_ids": ["r-03", "r-05"], "alternatives": [{"text": "24 beans", "source_ids": ["r-04"]}], "reason": "Two independent cooks come to 200 g for four, while a count of 24 beans cannot be weighed out."}, {"key": "d-paprika", "topic": "ingredient", "choice": "Sweet paprika goes in", "applies_to": {"steps": ["s5"], "ingredients": ["paprika"]}, "basis": "consensus", "source_ids": ["r-01", "r-03", "r-04", "r-06"], "alternatives": [{"text": "No paprika", "source_ids": ["r-05"]}], "reason": "Four sources from Valencia use it; Rafael Vidal leaves it out of his ten basics and calls it a habit of the coast."}, {"key": "d-order", "topic": "order", "choice": "Tomato first, then paprika, then water straight away", "applies_to": {"steps": ["s4", "s5", "s6"]}, "basis": "consensus", "source_ids": ["r-03", "r-06"], "alternatives": [{"text": "Paprika first, tomato a few seconds later", "source_ids": ["r-04"]}], "reason": "Water stops the paprika from burning, so it follows at once and not after the tomato has cooked down."}, {"key": "d-broth", "topic": "technique", "choice": "Boil the broth down to a mark on the pan before the rice goes in", "applies_to": {"steps": ["s6", "s8"]}, "basis": "consensus", "source_ids": ["r-01", "r-03", "r-04", "r-06", "r-07"], "alternatives": [{"text": "Rice goes in as soon as the water boils", "source_ids": ["r-05"]}], "reason": "Five of the six boil meat and vegetables in the water first, which makes the broth without any stock."}, {"key": "d-rice", "topic": "time", "choice": "Rice for 15 to 18 minutes: 5 on high, 5 on medium, 5 to 8 on very low", "applies_to": {"steps": ["s10", "s11", "s12"]}, "basis": "consensus", "source_ids": ["r-01", "r-04", "r-05"], "alternatives": [{"text": "10 to 15 minutes in all", "source_ids": ["r-06"]}], "reason": "Sueca cooks it for 18 minutes and Benisanó for 17, both going from a strong flame to a weak one."}, {"key": "d-stir", "topic": "technique", "choice": "No stirring once the rice is spread", "applies_to": {"steps": ["s9"]}, "basis": "dish_identity", "source_ids": ["r-11"], "reason": "The Valencian decree advises against it because the starch would bind the grains, which should stay loose."}, {"key": "d-safe", "topic": "safety", "choice": "Chicken reaches 74 °C in the centre", "applies_to": {"steps": ["s8"], "ingredients": ["chicken"]}, "basis": "safety_authority", "source_ids": ["r-08"], "reason": "The Spanish food safety agency sets this temperature for poultry."}], "kitchen_tested": {"status": "not_cooked"}, "labels": {"es": {"timeline": {"t-meat": "Dorar el pollo y el conejo", "t-veg": "Sofreír judías, tomate y pimentón", "t-broth": "Reducir el caldo", "t-high": "Arroz a fuego fuerte", "t-low": "Arroz a fuego cada vez más bajo", "t-rest": "Reposo"}, "sections": {"paella": "Para la paella", "optional": "Si quieres"}, "equipment": {"eq-pan": "paella", "eq-thermo": "termómetro de carne"}}, "en": {"timeline": {"t-meat": "Brown the chicken and rabbit", "t-veg": "Fry beans, tomato and paprika", "t-broth": "Boil the broth down", "t-high": "Rice on high heat", "t-low": "Rice on falling heat", "t-rest": "Rest"}, "sections": {"paella": "For the paella", "optional": "If you like"}, "equipment": {"eq-pan": "paella pan", "eq-thermo": "meat thermometer"}}}}$gus292$::jsonb);

  INSERT INTO public.recipe_translations (recipe_id, locale, title, description, is_original) VALUES
    ('e156a596-fdb0-5a5c-87aa-7050df22ed2c', 'es', $gus292$Paella valenciana — pollo, conejo y garrofó$gus292$, $gus292$Arroz seco en una paella ancha y baja, cocido en un caldo de pollo, conejo, bajoqueta y garrofó, con azafrán y pimentón dulce.$gus292$, true),
    ('e156a596-fdb0-5a5c-87aa-7050df22ed2c', 'en', $gus292$Paella valenciana — chicken, rabbit and garrofó$gus292$, $gus292$Rice cooked dry in a wide, shallow pan over a broth of chicken, rabbit, flat green beans and garrofó, with saffron and sweet paprika.$gus292$, false);

  INSERT INTO public.recipe_ingredients (id, recipe_id, ingredient_id, quantity, unit, is_optional, preparation_note, position, is_key, accepted_forms, cost_weight) VALUES
    ('94e8c1b0-c2d5-5e46-979d-8b7c97201fe5','e156a596-fdb0-5a5c-87aa-7050df22ed2c','a72be61d-5fa3-4ac6-a559-a1a751e5b920',$gus292$120$gus292$,$gus292$ml$gus292$,false,$gus292$extra virgin$gus292$,1,false,NULL,'major'),
    ('eb8e0839-3d4d-537b-8687-88a2bc58b3fa','e156a596-fdb0-5a5c-87aa-7050df22ed2c','c65cd8e2-bf74-49ca-8faa-00b39d02dfba',$gus292$480$gus292$,$gus292$g$gus292$,false,$gus292$in pieces of 60–90 g$gus292$,2,true,NULL,'major'),
    ('390c276c-8c0c-521b-b545-328cccacdf84','e156a596-fdb0-5a5c-87aa-7050df22ed2c','d918c0e2-2324-4fe6-94dd-97dfad6afcbe',$gus292$320$gus292$,$gus292$g$gus292$,false,$gus292$in pieces of 60–90 g$gus292$,3,true,NULL,'major'),
    ('49aa24c7-2010-5eab-96f3-b3e92c510682','e156a596-fdb0-5a5c-87aa-7050df22ed2c','2027886a-53a4-4c28-bb4b-506adbedc6ec',$gus292$200$gus292$,$gus292$g$gus292$,false,$gus292$the flat kind, ferradura if you can get it, cut up$gus292$,4,true,NULL,'major'),
    ('ce1d8c41-bc30-5952-a037-061a1537726f','e156a596-fdb0-5a5c-87aa-7050df22ed2c','be0ba388-bd77-4c77-a61a-a192a3cc9d1c',$gus292$2$gus292$,NULL,false,$gus292$ripe, grated$gus292$,5,false,NULL,'major'),
    ('159bdb00-7c85-5cba-b2c2-e778fe634d6f','e156a596-fdb0-5a5c-87aa-7050df22ed2c','1d055207-82d7-47e4-aa0d-b99ca4904d0b',$gus292$0.8$gus292$,$gus292$tsp$gus292$,false,NULL,6,false,NULL,'minor'),
    ('1a9c4e56-b502-501b-af62-254d342265d9','e156a596-fdb0-5a5c-87aa-7050df22ed2c','e0f49e06-900c-41e0-be43-de083adb9bb1',$gus292$1200$gus292$,$gus292$ml$gus292$,false,$gus292$the first part$gus292$,7,false,NULL,'major'),
    ('192d2adf-cced-5ad5-aee7-4d9d47f05075','e156a596-fdb0-5a5c-87aa-7050df22ed2c','e0f49e06-900c-41e0-be43-de083adb9bb1',$gus292$1400$gus292$,$gus292$ml$gus292$,false,$gus292$the second part$gus292$,8,false,NULL,'major'),
    ('8965eeb9-a42a-574f-b243-3ccdc6e8e865','e156a596-fdb0-5a5c-87aa-7050df22ed2c','ab093fb2-fa66-4354-b011-bd6cc5f21f2a',$gus292$28$gus292$,$gus292$g$gus292$,false,$gus292$about; cooks differ, see the notes$gus292$,9,false,NULL,'minor'),
    ('a16e37e1-5992-5c43-81be-f0ce4536fafc','e156a596-fdb0-5a5c-87aa-7050df22ed2c','9efe3ae1-e135-4b26-a12e-a025a6540a51',$gus292$32$gus292$,$gus292$threads$gus292$,false,$gus292$about$gus292$,10,true,NULL,'minor'),
    ('e0f1f71c-33a5-5063-953d-b5197a3e31ef','e156a596-fdb0-5a5c-87aa-7050df22ed2c','edc784c4-ad1e-456f-be79-526c79bf9552',$gus292$200$gus292$,$gus292$g$gus292$,false,$gus292$fresh$gus292$,11,true,ARRAY['fresh']::text[],'major'),
    ('9d6bdd79-9a87-5006-86fc-a9eb3106551d','e156a596-fdb0-5a5c-87aa-7050df22ed2c','a591cfd1-256a-483f-803f-69909e038e30',$gus292$400$gus292$,$gus292$g$gus292$,false,$gus292$from Valencia if you can get it$gus292$,12,true,NULL,'major'),
    ('0b6735bf-19f3-5437-b865-9b330f195ba2','e156a596-fdb0-5a5c-87aa-7050df22ed2c','ab1f9025-c04f-416e-8783-54b0c7cdaa41',$gus292$1$gus292$,$gus292$small sprig$gus292$,true,NULL,13,false,ARRAY['fresh']::text[],'minor'),
    ('da51b138-9bc0-5e10-ae0b-a3ca726bdc1e','e156a596-fdb0-5a5c-87aa-7050df22ed2c','48f6411b-3394-4edb-9079-451e40a75d55',$gus292$12$gus292$,NULL,true,$gus292$purged and cleaned$gus292$,14,false,NULL,'major');

  INSERT INTO public.recipe_ingredient_substitutes (id, recipe_ingredient_id, substitute_ingredient_id, substitute_form, suitability, change_note, source_id, status, created_by) VALUES
    ('9c9d20d5-1f1a-5975-8b9f-f97c87dc9f14', 'e0f1f71c-33a5-5063-953d-b5197a3e31ef', 'edc784c4-ad1e-456f-be79-526c79bf9552', 'dried', 'suitable', $gus292$It has to be cooked beforehand.$gus292$, 'cba7eb70-e2a5-5c6a-a3f5-489f2d9a541c', 'draft', 'gus-292');

  -- The Spanish lines are the originals; the English ones point at them.
  INSERT INTO public.recipe_sentences (id, recipe_id, field, locale, position, text, source_sentence_id, anchor_status, is_original) VALUES
    ('7b0d7fe8-5729-5d62-a77a-fdc8010eafe1','e156a596-fdb0-5a5c-87aa-7050df22ed2c','intro','es',1,$gus292$Arroz seco en una paella ancha y baja, cocido en un caldo de pollo, conejo, bajoqueta y garrofó, con azafrán y pimentón dulce.$gus292$,NULL,'full',true),
    ('b11317d5-e182-572d-94ff-dd6eac9ec971','e156a596-fdb0-5a5c-87aa-7050df22ed2c','intro','es',2,$gus292$Es la paella de la huerta, con pollo, conejo, judía verde plana y garrofó, una alubia blanca y grande. El caldo nace en el mismo recipiente y el arroz se lo bebe entero. Familia y amigos la comen juntos del mismo recipiente. El grano queda seco y suelto, con una capa fina y tostada debajo, el socarrat.$gus292$,NULL,'full',true),
    ('81359b48-f830-569f-a494-f94d6322f03e','e156a596-fdb0-5a5c-87aa-7050df22ed2c','precondition','es',1,$gus292$Cocina con leña, o con un paellero de gas.$gus292$,NULL,'full',true),
    ('46110a7c-7409-5ac1-94d4-908b6c879b69','e156a596-fdb0-5a5c-87aa-7050df22ed2c','precondition','es',2,$gus292$Trocea el pollo y el conejo en piezas de 60–90 g y ralla los tomates.$gus292$,NULL,'full',true),
    ('b3a01425-422e-5bdb-a636-0615f93ef940','e156a596-fdb0-5a5c-87aa-7050df22ed2c','precondition','es',3,$gus292$Mide las dos partes del agua en dos jarras.$gus292$,NULL,'full',true),
    ('5d21b9ee-f29c-5276-b98f-1be717c6a70e','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','es',1,$gus292$Coloca la paella bien nivelada; para cuatro raciones mide 42–55 cm. Calienta el aceite a fuego medio hasta que esté muy caliente.$gus292$,NULL,'full',true),
    ('3c617035-d022-5a0b-801e-b0877929668b','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','es',2,$gus292$Dora la carne a fuego medio durante unos 15 minutos, dándole la vuelta, hasta que tenga el mismo color por todas partes.$gus292$,NULL,'full',true),
    ('a81086d0-cb87-5af2-b9db-fa1c4d6e8231','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','es',3,$gus292$Aparta la carne al borde y fríe las judías verdes en el centro unos minutos. Una judía poco frita ablanda el arroz.$gus292$,NULL,'full',true),
    ('eca5e457-e5bc-5bb2-9a24-188e7cd73a56','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','es',4,$gus292$Baja el fuego y echa el tomate en el centro. Remuévelo a ratos hasta que esté oscuro y casi caramelizado.$gus292$,NULL,'full',true),
    ('6cee8220-5ecf-5b7f-97bc-82dd8795bee5','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','es',5,$gus292$Incorpora el pimentón a fuego bajo, 1 minuto como mucho, con el agua ya a mano. El pimentón se quema si el agua tarda.$gus292$,NULL,'full',true),
    ('ac942bb7-af71-5b35-a4d8-f999116fc20a','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','es',6,$gus292$Vierte la primera parte del agua y fíjate en la altura, por ejemplo respecto a los remaches de las asas. Luego echa la segunda parte.$gus292$,NULL,'full',true),
    ('35c52abd-895b-55e1-b5e5-3da6811811b6','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','es',7,$gus292$Echa la sal, el garrofó y el azafrán, majado en el mortero. Si pones caracoles, entran también ahora.$gus292$,NULL,'full',true),
    ('02e4fa4b-3c3c-5116-8d84-f4c07b5fba2d','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','es',8,$gus292$Hierve a fuego medio 15 minutos o más, hasta que el caldo vuelva a la altura que marcaste. El trozo de pollo más grueso debe llegar a 74 °C por dentro.$gus292$,NULL,'full',true),
    ('c6e15262-cc05-5d93-ad58-3b4c63944d2f','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','es',9,$gus292$Esparce el arroz para que cubra por igual toda la paella. A partir de ahora no lo remuevas.$gus292$,NULL,'full',true),
    ('4bf87526-38a9-56f1-b5f2-7c5b5f12f4d0','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','es',10,$gus292$Hierve 5 minutos a fuego fuerte. Prueba el caldo mientras quede y corrige la sal.$gus292$,NULL,'full',true),
    ('606579fe-52e8-57d5-83fb-1389570575a0','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','es',11,$gus292$Baja a fuego medio y sigue 5 minutos.$gus292$,NULL,'full',true),
    ('dd14d4b7-4ec6-5030-a64f-ac0aef4be393','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','es',12,$gus292$Termina con 5–8 minutos a fuego muy bajo, hasta que no quede agua pero el arroz no esté del todo seco. En esta fase pon el romero encima y luego quítalo.$gus292$,NULL,'full',true),
    ('4e2a999b-30a1-594b-9eb6-9b11afd68568','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','es',13,$gus292$Fuera del fuego, espera 5 minutos.$gus292$,NULL,'full',true),
    ('9ea15d40-5b0f-522a-be83-878b789f504b','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','es',14,$gus292$Lleva la paella al centro de la mesa y comed todos de ella, con cucharas de madera.$gus292$,NULL,'full',true),
    ('8e55d65e-6dfb-5a79-bf6a-3ca12db232ae','e156a596-fdb0-5a5c-87aa-7050df22ed2c','key_moment','es',1,$gus292$Dora la carne despacio y por igual: de ahí sale el sabor, porque no se añade caldo hecho.$gus292$,NULL,'full',true),
    ('05bae6c8-91c9-5eee-9f56-d4faaccc56da','e156a596-fdb0-5a5c-87aa-7050df22ed2c','key_moment','es',2,$gus292$Deja que el caldo baje hasta la marca: es el líquido que pide el arroz.$gus292$,NULL,'full',true),
    ('c6cf3a1c-0be8-53bf-ae14-3fbe8c6e8a2e','e156a596-fdb0-5a5c-87aa-7050df22ed2c','key_moment','es',3,$gus292$Mantén el fuego muy bajo al final, para que el líquido se vaya antes de que el fondo se queme.$gus292$,NULL,'full',true),
    ('cdf1a1c5-96c8-54f1-a069-57e778b5d355','e156a596-fdb0-5a5c-87aa-7050df22ed2c','failure','es',1,$gus292$Si el pimentón se pone negro, ha estado demasiado en el aceite caliente, así que baja antes el fuego y ten el agua a mano.$gus292$,NULL,'full',true),
    ('37d7f3a0-e4c9-5181-9111-830fcabb4073','e156a596-fdb0-5a5c-87aa-7050df22ed2c','failure','es',2,$gus292$Si el fondo sabe a quemado, el fuego final fue demasiado fuerte o largo, así que olvida el socarrat hasta conocer tu paella y tu fuego.$gus292$,NULL,'full',true),
    ('98a01977-8d91-510f-8f53-ec5eaecf1279','e156a596-fdb0-5a5c-87aa-7050df22ed2c','variation','es',1,$gus292$No hay acuerdo sobre el caldo: cinco de nuestras seis fuentes valencianas lo hierven antes del arroz; el Restaurante Levante de Benisanó echa el arroz en cuanto rompe a hervir.$gus292$,NULL,'full',true),
    ('06698a0e-1c0d-5109-91ea-cb5d313d4af2','e156a596-fdb0-5a5c-87aa-7050df22ed2c','variation','es',2,$gus292$Rafael Vidal, de esa casa, no pone pimentón y lo considera costumbre de la costa.$gus292$,NULL,'full',true),
    ('87f4bd6e-c6f9-5c47-a3ed-69c5b5e49b12','e156a596-fdb0-5a5c-87aa-7050df22ed2c','variation','es',3,$gus292$El concurso de Sueca añade un diente de ajo; Visit València dice que las opiniones están divididas.$gus292$,NULL,'full',true),
    ('5ad8c560-7e56-53c0-b7f1-abbe0573ee50','e156a596-fdb0-5a5c-87aa-7050df22ed2c','variation','es',4,$gus292$El ente turístico de la región da 28 g de sal; una lista anterior de Vidal equivale a 20 g.$gus292$,NULL,'full',true),
    ('db260cff-9799-547d-b867-e2e90da9549a','e156a596-fdb0-5a5c-87aa-7050df22ed2c','variation','es',5,$gus292$Según el lugar y la temporada entran también alcachofas, pato, higaditos o tavella, una alubia blanca.$gus292$,NULL,'full',true),
    ('46a9cc8b-844a-5920-8a02-63b6e599af05','e156a596-fdb0-5a5c-87aa-7050df22ed2c','note','es',1,$gus292$Garrofó seco, en lugar del tierno. Cuécelo antes. Judía de Lima blanca y grande, en lugar del garrofó. El garrofó es una judía de Lima; fuera de Valencia es lo más parecido. Si es seca, cuécela antes.$gus292$,NULL,'full',true),
    ('900fce8d-337e-59bb-8748-9d22b4ea17bf','e156a596-fdb0-5a5c-87aa-7050df22ed2c','keeping','es',1,$gus292$Enfría las sobras enseguida: 4 °C en el centro antes de 2,5 horas. Recaliéntalas al menos a 74 °C en el centro.$gus292$,NULL,'full',true),
    ('a9b9a40f-a0af-52a5-9196-88a58283db71','e156a596-fdb0-5a5c-87aa-7050df22ed2c','evidence','es',1,$gus292$Los ingredientes están bien documentados; se discuten el caldo, el pimentón, el ajo y la sal. No se halló ninguna receta fechada de esta versión anterior a 2002.$gus292$,NULL,'full',true);
  INSERT INTO public.recipe_sentences (id, recipe_id, field, locale, position, text, source_sentence_id, anchor_status, is_original) VALUES
    ('21dd3bdd-6404-5fe0-b33b-1f78dafde9ad','e156a596-fdb0-5a5c-87aa-7050df22ed2c','intro','en',1,$gus292$Rice cooked dry in a wide, shallow pan over a broth of chicken, rabbit, flat green beans and garrofó, with saffron and sweet paprika.$gus292$,'7b0d7fe8-5729-5d62-a77a-fdc8010eafe1','full',false),
    ('8a0aa676-8f2c-5da9-ba32-991106bd3e3e','e156a596-fdb0-5a5c-87aa-7050df22ed2c','intro','en',2,$gus292$This is the inland paella of the Valencian vegetable plain, with chicken, rabbit, flat green beans and garrofó, a large white bean. The broth is made in the pan itself, and the rice drinks it up. Families and friends eat it together from the pan. The grains should be dry and loose, with a thin toasted layer underneath, the socarrat.$gus292$,'b11317d5-e182-572d-94ff-dd6eac9ec971','full',false),
    ('3e6b98d5-2874-5030-bf3f-5d83f95a8953','e156a596-fdb0-5a5c-87aa-7050df22ed2c','precondition','en',1,$gus292$Cook over wood, or over a gas ring made for paella.$gus292$,'81359b48-f830-569f-a494-f94d6322f03e','full',false),
    ('479e0fff-d140-52ad-874a-13dec95c653d','e156a596-fdb0-5a5c-87aa-7050df22ed2c','precondition','en',2,$gus292$Cut the chicken and rabbit into pieces of 60–90 g, and grate the tomatoes.$gus292$,'46110a7c-7409-5ac1-94d4-908b6c879b69','full',false),
    ('7e6adea9-2acd-522c-843f-fc4e5a76d4c6','e156a596-fdb0-5a5c-87aa-7050df22ed2c','precondition','en',3,$gus292$Measure the two parts of the water into two jugs.$gus292$,'b3a01425-422e-5bdb-a636-0615f93ef940','full',false),
    ('bbcc3887-96fc-504b-aae1-e0aff0906975','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','en',1,$gus292$Set the paella pan level on the burner; for four servings it measures 42–55 cm (17–22 in). Heat the oil over medium heat until it is properly hot.$gus292$,'5d21b9ee-f29c-5276-b98f-1be717c6a70e','full',false),
    ('c3524001-f461-585c-8778-e9d20c52f6d7','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','en',2,$gus292$Fry the chicken and rabbit over medium heat for about 15 minutes, turning the pieces, until they are evenly browned on all sides.$gus292$,'3c617035-d022-5a0b-801e-b0877929668b','full',false),
    ('70411f84-daa0-5edb-8a8d-89b15608c4af','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','en',3,$gus292$Push the meat to the rim and fry the green beans in the middle for a few minutes. Beans that are not fried well make the rice soft.$gus292$,'a81086d0-cb87-5af2-b9db-fa1c4d6e8231','full',false),
    ('d3bf8702-8ffc-5281-a8c9-219f10dd982a','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','en',4,$gus292$Turn the heat to low and add the tomato to the middle. Stir now and then until it is dark and almost caramelised.$gus292$,'eca5e457-e5bc-5bb2-9a24-188e7cd73a56','full',false),
    ('b8957178-f6d7-59ab-aea1-c6e074b2217e','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','en',5,$gus292$Stir in the paprika over low heat for 1 minute at most, with the water ready beside the pan. Paprika burns if the water comes too late.$gus292$,'6cee8220-5ecf-5b7f-97bc-82dd8795bee5','full',false),
    ('82b7bce4-9215-5eb1-aeb3-7e01a15df9e9','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','en',6,$gus292$Pour in the first part of the water and note how high it stands, for example against the rivets of the handles. Then add the second part.$gus292$,'ac942bb7-af71-5b35-a4d8-f999116fc20a','full',false),
    ('718782f1-4fff-51ee-b7f3-d08175d8a3f0','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','en',7,$gus292$Add the salt, the garrofó beans and the saffron, crushed in a mortar. If you use snails, they go in now too.$gus292$,'35c52abd-895b-55e1-b5e5-3da6811811b6','full',false),
    ('2a8f479a-1fbb-54f0-8210-2d467325b6fd','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','en',8,$gus292$Boil over medium heat for 15 minutes or longer, until the broth is back at the height you noted. The thickest piece of chicken should reach 74 °C (165 °F) inside.$gus292$,'02e4fa4b-3c3c-5116-8d84-f4c07b5fba2d','full',false),
    ('0d82c7ac-11c2-58d3-b63f-442bc47ac06c','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','en',9,$gus292$Scatter the rice so that it lies evenly across the whole pan. Do not stir it from now on.$gus292$,'c6e15262-cc05-5d93-ad58-3b4c63944d2f','full',false),
    ('099afac1-d933-5f12-864c-6a30b2311552','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','en',10,$gus292$Boil over high heat for 5 minutes. Taste the broth while there is still some, and correct the salt.$gus292$,'4bf87526-38a9-56f1-b5f2-7c5b5f12f4d0','full',false),
    ('e2af6db9-f347-59d4-b13a-74543bd2eb39','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','en',11,$gus292$Turn the heat down to medium and cook for 5 minutes.$gus292$,'606579fe-52e8-57d5-83fb-1389570575a0','full',false),
    ('e3e72276-6fc8-5ac4-856c-b1f3c8271951','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','en',12,$gus292$Cook over very low heat for the last 5–8 minutes, until the water is gone but the rice is not quite dry. Lay the rosemary on top for this stage and lift it off again.$gus292$,'dd14d4b7-4ec6-5030-a64f-ac0aef4be393','full',false),
    ('8613b60a-6799-5c6a-8109-26527e1df4cd','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','en',13,$gus292$Take the pan off the heat and let the paella rest for 5 minutes.$gus292$,'4e2a999b-30a1-594b-9eb6-9b11afd68568','full',false),
    ('970fe9d3-6a83-5033-8da6-c91c8b70e7b6','e156a596-fdb0-5a5c-87aa-7050df22ed2c','step','en',14,$gus292$Put the pan in the middle of the table and eat straight from it, with wooden spoons.$gus292$,'9ea15d40-5b0f-522a-be83-878b789f504b','full',false),
    ('ad33187e-cd4d-55df-a52c-e0778f979727','e156a596-fdb0-5a5c-87aa-7050df22ed2c','key_moment','en',1,$gus292$Brown the meat slowly and evenly; it gives the broth its flavour, because no stock goes in.$gus292$,'8e55d65e-6dfb-5a79-bf6a-3ca12db232ae','full',false),
    ('1dad82e3-b03a-58a1-a545-f9df78aa45d3','e156a596-fdb0-5a5c-87aa-7050df22ed2c','key_moment','en',2,$gus292$Let the broth sink to the mark; that leaves the right amount of liquid for the rice.$gus292$,'05bae6c8-91c9-5eee-9f56-d4faaccc56da','full',false),
    ('3acc4720-0063-5b76-9fa1-2b36fea17687','e156a596-fdb0-5a5c-87aa-7050df22ed2c','key_moment','en',3,$gus292$Keep the heat very low at the end, so the liquid goes before the bottom burns.$gus292$,'c6cf3a1c-0be8-53bf-ae14-3fbe8c6e8a2e','full',false),
    ('5aeea264-63ef-5c07-ab67-462e6ad63b3e','e156a596-fdb0-5a5c-87aa-7050df22ed2c','failure','en',1,$gus292$If the paprika turns black, it stayed in the hot oil too long, so lower the heat first and keep the water within reach.$gus292$,'cdf1a1c5-96c8-54f1-a069-57e778b5d355','full',false),
    ('1e70b61c-0e88-5be1-bc7e-3d231735cb92','e156a596-fdb0-5a5c-87aa-7050df22ed2c','failure','en',2,$gus292$If the bottom tastes burnt, the heat was too high for too long at the end, so skip the socarrat until you know your pan and burner.$gus292$,'37d7f3a0-e4c9-5181-9111-830fcabb4073','full',false),
    ('98b4891e-6da8-5bc2-af43-1df042203e82','e156a596-fdb0-5a5c-87aa-7050df22ed2c','variation','en',1,$gus292$Accounts differ on the broth: five of our six Valencian sources boil it before the rice goes in; Restaurante Levante in Benisanó adds the rice as soon as the water boils.$gus292$,'98a01977-8d91-510f-8f53-ec5eaecf1279','full',false),
    ('00f9a99b-cafa-5c5f-9696-155dc45752c8','e156a596-fdb0-5a5c-87aa-7050df22ed2c','variation','en',2,$gus292$Rafael Vidal of that restaurant leaves out paprika and calls it a habit of the coast.$gus292$,'06698a0e-1c0d-5109-91ea-cb5d313d4af2','full',false),
    ('c4e80a63-a1a3-5613-8a11-a48fdef079a8','e156a596-fdb0-5a5c-87aa-7050df22ed2c','variation','en',3,$gus292$The Sueca contest adds one clove of garlic; Visit València says opinions are divided.$gus292$,'87f4bd6e-c6f9-5c47-a3ed-69c5b5e49b12','full',false),
    ('f03a4f9a-c813-59a9-a834-e4a273c360e9','e156a596-fdb0-5a5c-87aa-7050df22ed2c','variation','en',4,$gus292$The regional tourist board gives 28 g of salt; an older list from Vidal comes to 20 g.$gus292$,'5ad8c560-7e56-53c0-b7f1-abbe0573ee50','full',false),
    ('cb4faffd-a34c-5f84-b132-89af573cb253','e156a596-fdb0-5a5c-87aa-7050df22ed2c','variation','en',5,$gus292$Artichokes, duck, chicken and rabbit livers or white tavella beans go in too, depending on place and season.$gus292$,'db260cff-9799-547d-b867-e2e90da9549a','full',false),
    ('0ecfeddf-0916-5299-b9c5-38dc27f069b5','e156a596-fdb0-5a5c-87aa-7050df22ed2c','note','en',1,$gus292$Dried garrofó, instead of the fresh beans. It has to be cooked beforehand. Large white lima beans, instead of garrofó. Garrofó is a lima bean, so they are the nearest thing abroad. Dried ones have to be cooked beforehand too.$gus292$,'46a9cc8b-844a-5920-8a02-63b6e599af05','full',false),
    ('a53c2d75-d71b-5ca0-a4a9-c8a867fd9f3b','e156a596-fdb0-5a5c-87aa-7050df22ed2c','keeping','en',1,$gus292$Chill leftovers at once: 4 °C (39 °F) in the centre within 2.5 hours. Reheat them to at least 74 °C (165 °F) in the centre.$gus292$,'900fce8d-337e-59bb-8748-9d22b4ea17bf','full',false),
    ('b8feef2a-b8de-57cc-829d-1fd9a44a1c2f','e156a596-fdb0-5a5c-87aa-7050df22ed2c','evidence','en',1,$gus292$The ingredients are well attested; the broth, paprika, garlic and salt are disputed. No dated recipe older than 2002 was found for this version.$gus292$,'a9b9a40f-a0af-52a5-9196-88a58283db71','full',false);

  INSERT INTO public.statements (id, subject_type, subject_id, predicate_id, value_type, value_literal, claim_class, status, evidence_status, independence, qualifiers) VALUES
    ('570e471a-6fa7-5903-a9c1-ae8b52931e07','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Arroz seco en una paella ancha y baja, cocido en un caldo de pollo, conejo, bajoqueta y garrofó, con azafrán y pimentón dulce.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "intro", "position": 1}$gus292$::jsonb),
    ('a517869f-0306-5270-aaee-f9bbb227cee2','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Es la paella de la huerta, con pollo, conejo, judía verde plana y garrofó, una alubia blanca y grande. El caldo nace en el mismo recipiente y el arroz se lo bebe entero. Familia y amigos la comen juntos del mismo recipiente. El grano queda seco y suelto, con una capa fina y tostada debajo, el socarrat.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "intro", "position": 2}$gus292$::jsonb),
    ('bbb1755a-b2a8-5394-83db-412b42b68137','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Cocina con leña, o con un paellero de gas.$gus292$,'documented','draft','evidenced','single',$gus292${"field": "precondition", "position": 1}$gus292$::jsonb),
    ('6bf876d9-fdc6-599f-926f-373c1c5d225c','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Trocea el pollo y el conejo en piezas de 60–90 g y ralla los tomates.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "precondition", "position": 2}$gus292$::jsonb),
    ('e949e33e-0b9c-5935-a103-c36201482f02','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Mide las dos partes del agua en dos jarras.$gus292$,'documented','draft','evidenced','single',$gus292${"field": "precondition", "position": 3}$gus292$::jsonb),
    ('85850607-be16-5c0d-9cc4-44d2a2609410','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Coloca la paella bien nivelada; para cuatro raciones mide 42–55 cm. Calienta el aceite a fuego medio hasta que esté muy caliente.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "step", "position": 1}$gus292$::jsonb),
    ('5f922f80-b67d-5092-95c5-60506ec81a16','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Dora la carne a fuego medio durante unos 15 minutos, dándole la vuelta, hasta que tenga el mismo color por todas partes.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "step", "position": 2}$gus292$::jsonb),
    ('408cc618-ccd5-5869-863b-b501edba2d7c','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Aparta la carne al borde y fríe las judías verdes en el centro unos minutos. Una judía poco frita ablanda el arroz.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "step", "position": 3}$gus292$::jsonb),
    ('13545d8e-6cab-5ae4-9aaf-a77e9d775f5c','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Baja el fuego y echa el tomate en el centro. Remuévelo a ratos hasta que esté oscuro y casi caramelizado.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "step", "position": 4}$gus292$::jsonb),
    ('78471d7f-bc6a-53c3-a86f-5bbbbc8ee1d3','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Incorpora el pimentón a fuego bajo, 1 minuto como mucho, con el agua ya a mano. El pimentón se quema si el agua tarda.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "step", "position": 5}$gus292$::jsonb),
    ('c09c92ef-a576-54d9-b61d-526885ffba2b','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Vierte la primera parte del agua y fíjate en la altura, por ejemplo respecto a los remaches de las asas. Luego echa la segunda parte.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "step", "position": 6}$gus292$::jsonb),
    ('a2b0bb46-adb1-50c7-891c-4e1aa3e0f3ac','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Echa la sal, el garrofó y el azafrán, majado en el mortero. Si pones caracoles, entran también ahora.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "step", "position": 7}$gus292$::jsonb),
    ('2ca5a9b8-cd56-5c70-96f6-e2086d3dd831','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Hierve a fuego medio 15 minutos o más, hasta que el caldo vuelva a la altura que marcaste. El trozo de pollo más grueso debe llegar a 74 °C por dentro.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "step", "position": 8}$gus292$::jsonb),
    ('5e7ec383-824c-5e2b-bf45-a66f30f4ad8e','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Esparce el arroz para que cubra por igual toda la paella. A partir de ahora no lo remuevas.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "step", "position": 9}$gus292$::jsonb),
    ('bb9812c5-95cd-5177-987a-670cbdd36c65','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Hierve 5 minutos a fuego fuerte. Prueba el caldo mientras quede y corrige la sal.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "step", "position": 10}$gus292$::jsonb),
    ('3e821f73-9c3f-53b7-87f0-9ba354ed4f7e','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Baja a fuego medio y sigue 5 minutos.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "step", "position": 11}$gus292$::jsonb),
    ('d5f1b098-b08a-5755-83fa-dcb71733c2f3','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Termina con 5–8 minutos a fuego muy bajo, hasta que no quede agua pero el arroz no esté del todo seco. En esta fase pon el romero encima y luego quítalo.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "step", "position": 12}$gus292$::jsonb),
    ('81114949-c971-5dad-9fc0-434e54c3dbe3','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Fuera del fuego, espera 5 minutos.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "step", "position": 13}$gus292$::jsonb),
    ('69707990-2c3f-5286-b4d7-342d1ec1b5b5','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Lleva la paella al centro de la mesa y comed todos de ella, con cucharas de madera.$gus292$,'documented','draft','evidenced','single',$gus292${"field": "step", "position": 14}$gus292$::jsonb),
    ('dbb62867-7167-5644-8e34-ae6f69d78337','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Dora la carne despacio y por igual: de ahí sale el sabor, porque no se añade caldo hecho.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "key_moment", "position": 1}$gus292$::jsonb),
    ('8d8e6522-bbda-5b7d-a5bc-90daa598d810','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Deja que el caldo baje hasta la marca: es el líquido que pide el arroz.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "key_moment", "position": 2}$gus292$::jsonb),
    ('1611ccee-2b20-518b-bf9e-bbd17b27b5b6','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Mantén el fuego muy bajo al final, para que el líquido se vaya antes de que el fondo se queme.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "key_moment", "position": 3}$gus292$::jsonb),
    ('81a39f56-8b19-5ac7-9eaf-dd3392bdb25a','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Si el pimentón se pone negro, ha estado demasiado en el aceite caliente, así que baja antes el fuego y ten el agua a mano.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "failure", "position": 1}$gus292$::jsonb),
    ('3d0304c0-2f8d-59eb-af08-32084c1296b6','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Si el fondo sabe a quemado, el fuego final fue demasiado fuerte o largo, así que olvida el socarrat hasta conocer tu paella y tu fuego.$gus292$,'documented','draft','evidenced','single',$gus292${"field": "failure", "position": 2}$gus292$::jsonb),
    ('2fa0d5d3-13b3-5aa1-942f-ebbd9394fccf','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$No hay acuerdo sobre el caldo: cinco de nuestras seis fuentes valencianas lo hierven antes del arroz; el Restaurante Levante de Benisanó echa el arroz en cuanto rompe a hervir.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "variation", "position": 1}$gus292$::jsonb),
    ('81c378cf-e158-5120-a2c4-71f5ac7e9100','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Rafael Vidal, de esa casa, no pone pimentón y lo considera costumbre de la costa.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "variation", "position": 2}$gus292$::jsonb),
    ('dca9e0a1-2690-55a3-b6ba-95766d95a2b6','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$El concurso de Sueca añade un diente de ajo; Visit València dice que las opiniones están divididas.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "variation", "position": 3}$gus292$::jsonb),
    ('508a16c1-ace9-5d8f-ac4b-d3f889159d8f','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$El ente turístico de la región da 28 g de sal; una lista anterior de Vidal equivale a 20 g.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "variation", "position": 4}$gus292$::jsonb),
    ('aa8afdf7-8ed7-5aad-ac40-66ea880ce2ad','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Según el lugar y la temporada entran también alcachofas, pato, higaditos o tavella, una alubia blanca.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "variation", "position": 5}$gus292$::jsonb),
    ('1115f55f-7ebd-5257-af10-5f013645861f','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Garrofó seco, en lugar del tierno. Cuécelo antes. Judía de Lima blanca y grande, en lugar del garrofó. El garrofó es una judía de Lima; fuera de Valencia es lo más parecido. Si es seca, cuécela antes.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "note", "position": 1}$gus292$::jsonb),
    ('29927e7b-cbba-54b4-8a56-1a30b66920f7','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Enfría las sobras enseguida: 4 °C en el centro antes de 2,5 horas. Recaliéntalas al menos a 74 °C en el centro.$gus292$,'documented','draft','evidenced','single',$gus292${"field": "keeping", "position": 1}$gus292$::jsonb),
    ('b0ddc27b-4ac9-54e6-8e83-63e0988e9a4c','recipe','e156a596-fdb0-5a5c-87aa-7050df22ed2c',v_pred,'literal',$gus292$Los ingredientes están bien documentados; se discuten el caldo, el pimentón, el ajo y la sal. No se halló ninguna receta fechada de esta versión anterior a 2002.$gus292$,'documented','draft','evidenced','corroborated',$gus292${"field": "evidence", "position": 1}$gus292$::jsonb);
  INSERT INTO public.recipe_claims (recipe_sentence_id, statement_id) VALUES
    ('7b0d7fe8-5729-5d62-a77a-fdc8010eafe1','570e471a-6fa7-5903-a9c1-ae8b52931e07'),
    ('21dd3bdd-6404-5fe0-b33b-1f78dafde9ad','570e471a-6fa7-5903-a9c1-ae8b52931e07'),
    ('b11317d5-e182-572d-94ff-dd6eac9ec971','a517869f-0306-5270-aaee-f9bbb227cee2'),
    ('8a0aa676-8f2c-5da9-ba32-991106bd3e3e','a517869f-0306-5270-aaee-f9bbb227cee2'),
    ('81359b48-f830-569f-a494-f94d6322f03e','bbb1755a-b2a8-5394-83db-412b42b68137'),
    ('3e6b98d5-2874-5030-bf3f-5d83f95a8953','bbb1755a-b2a8-5394-83db-412b42b68137'),
    ('46110a7c-7409-5ac1-94d4-908b6c879b69','6bf876d9-fdc6-599f-926f-373c1c5d225c'),
    ('479e0fff-d140-52ad-874a-13dec95c653d','6bf876d9-fdc6-599f-926f-373c1c5d225c'),
    ('b3a01425-422e-5bdb-a636-0615f93ef940','e949e33e-0b9c-5935-a103-c36201482f02'),
    ('7e6adea9-2acd-522c-843f-fc4e5a76d4c6','e949e33e-0b9c-5935-a103-c36201482f02'),
    ('5d21b9ee-f29c-5276-b98f-1be717c6a70e','85850607-be16-5c0d-9cc4-44d2a2609410'),
    ('bbcc3887-96fc-504b-aae1-e0aff0906975','85850607-be16-5c0d-9cc4-44d2a2609410'),
    ('3c617035-d022-5a0b-801e-b0877929668b','5f922f80-b67d-5092-95c5-60506ec81a16'),
    ('c3524001-f461-585c-8778-e9d20c52f6d7','5f922f80-b67d-5092-95c5-60506ec81a16'),
    ('a81086d0-cb87-5af2-b9db-fa1c4d6e8231','408cc618-ccd5-5869-863b-b501edba2d7c'),
    ('70411f84-daa0-5edb-8a8d-89b15608c4af','408cc618-ccd5-5869-863b-b501edba2d7c'),
    ('eca5e457-e5bc-5bb2-9a24-188e7cd73a56','13545d8e-6cab-5ae4-9aaf-a77e9d775f5c'),
    ('d3bf8702-8ffc-5281-a8c9-219f10dd982a','13545d8e-6cab-5ae4-9aaf-a77e9d775f5c'),
    ('6cee8220-5ecf-5b7f-97bc-82dd8795bee5','78471d7f-bc6a-53c3-a86f-5bbbbc8ee1d3'),
    ('b8957178-f6d7-59ab-aea1-c6e074b2217e','78471d7f-bc6a-53c3-a86f-5bbbbc8ee1d3'),
    ('ac942bb7-af71-5b35-a4d8-f999116fc20a','c09c92ef-a576-54d9-b61d-526885ffba2b'),
    ('82b7bce4-9215-5eb1-aeb3-7e01a15df9e9','c09c92ef-a576-54d9-b61d-526885ffba2b'),
    ('35c52abd-895b-55e1-b5e5-3da6811811b6','a2b0bb46-adb1-50c7-891c-4e1aa3e0f3ac'),
    ('718782f1-4fff-51ee-b7f3-d08175d8a3f0','a2b0bb46-adb1-50c7-891c-4e1aa3e0f3ac'),
    ('02e4fa4b-3c3c-5116-8d84-f4c07b5fba2d','2ca5a9b8-cd56-5c70-96f6-e2086d3dd831'),
    ('2a8f479a-1fbb-54f0-8210-2d467325b6fd','2ca5a9b8-cd56-5c70-96f6-e2086d3dd831'),
    ('c6e15262-cc05-5d93-ad58-3b4c63944d2f','5e7ec383-824c-5e2b-bf45-a66f30f4ad8e'),
    ('0d82c7ac-11c2-58d3-b63f-442bc47ac06c','5e7ec383-824c-5e2b-bf45-a66f30f4ad8e'),
    ('4bf87526-38a9-56f1-b5f2-7c5b5f12f4d0','bb9812c5-95cd-5177-987a-670cbdd36c65'),
    ('099afac1-d933-5f12-864c-6a30b2311552','bb9812c5-95cd-5177-987a-670cbdd36c65'),
    ('606579fe-52e8-57d5-83fb-1389570575a0','3e821f73-9c3f-53b7-87f0-9ba354ed4f7e'),
    ('e2af6db9-f347-59d4-b13a-74543bd2eb39','3e821f73-9c3f-53b7-87f0-9ba354ed4f7e'),
    ('dd14d4b7-4ec6-5030-a64f-ac0aef4be393','d5f1b098-b08a-5755-83fa-dcb71733c2f3'),
    ('e3e72276-6fc8-5ac4-856c-b1f3c8271951','d5f1b098-b08a-5755-83fa-dcb71733c2f3'),
    ('4e2a999b-30a1-594b-9eb6-9b11afd68568','81114949-c971-5dad-9fc0-434e54c3dbe3'),
    ('8613b60a-6799-5c6a-8109-26527e1df4cd','81114949-c971-5dad-9fc0-434e54c3dbe3'),
    ('9ea15d40-5b0f-522a-be83-878b789f504b','69707990-2c3f-5286-b4d7-342d1ec1b5b5'),
    ('970fe9d3-6a83-5033-8da6-c91c8b70e7b6','69707990-2c3f-5286-b4d7-342d1ec1b5b5'),
    ('8e55d65e-6dfb-5a79-bf6a-3ca12db232ae','dbb62867-7167-5644-8e34-ae6f69d78337'),
    ('ad33187e-cd4d-55df-a52c-e0778f979727','dbb62867-7167-5644-8e34-ae6f69d78337'),
    ('05bae6c8-91c9-5eee-9f56-d4faaccc56da','8d8e6522-bbda-5b7d-a5bc-90daa598d810'),
    ('1dad82e3-b03a-58a1-a545-f9df78aa45d3','8d8e6522-bbda-5b7d-a5bc-90daa598d810'),
    ('c6cf3a1c-0be8-53bf-ae14-3fbe8c6e8a2e','1611ccee-2b20-518b-bf9e-bbd17b27b5b6'),
    ('3acc4720-0063-5b76-9fa1-2b36fea17687','1611ccee-2b20-518b-bf9e-bbd17b27b5b6'),
    ('cdf1a1c5-96c8-54f1-a069-57e778b5d355','81a39f56-8b19-5ac7-9eaf-dd3392bdb25a'),
    ('5aeea264-63ef-5c07-ab67-462e6ad63b3e','81a39f56-8b19-5ac7-9eaf-dd3392bdb25a'),
    ('37d7f3a0-e4c9-5181-9111-830fcabb4073','3d0304c0-2f8d-59eb-af08-32084c1296b6'),
    ('1e70b61c-0e88-5be1-bc7e-3d231735cb92','3d0304c0-2f8d-59eb-af08-32084c1296b6'),
    ('98a01977-8d91-510f-8f53-ec5eaecf1279','2fa0d5d3-13b3-5aa1-942f-ebbd9394fccf'),
    ('98b4891e-6da8-5bc2-af43-1df042203e82','2fa0d5d3-13b3-5aa1-942f-ebbd9394fccf'),
    ('06698a0e-1c0d-5109-91ea-cb5d313d4af2','81c378cf-e158-5120-a2c4-71f5ac7e9100'),
    ('00f9a99b-cafa-5c5f-9696-155dc45752c8','81c378cf-e158-5120-a2c4-71f5ac7e9100'),
    ('87f4bd6e-c6f9-5c47-a3ed-69c5b5e49b12','dca9e0a1-2690-55a3-b6ba-95766d95a2b6'),
    ('c4e80a63-a1a3-5613-8a11-a48fdef079a8','dca9e0a1-2690-55a3-b6ba-95766d95a2b6'),
    ('5ad8c560-7e56-53c0-b7f1-abbe0573ee50','508a16c1-ace9-5d8f-ac4b-d3f889159d8f'),
    ('f03a4f9a-c813-59a9-a834-e4a273c360e9','508a16c1-ace9-5d8f-ac4b-d3f889159d8f'),
    ('db260cff-9799-547d-b867-e2e90da9549a','aa8afdf7-8ed7-5aad-ac40-66ea880ce2ad'),
    ('cb4faffd-a34c-5f84-b132-89af573cb253','aa8afdf7-8ed7-5aad-ac40-66ea880ce2ad'),
    ('46a9cc8b-844a-5920-8a02-63b6e599af05','1115f55f-7ebd-5257-af10-5f013645861f'),
    ('0ecfeddf-0916-5299-b9c5-38dc27f069b5','1115f55f-7ebd-5257-af10-5f013645861f'),
    ('900fce8d-337e-59bb-8748-9d22b4ea17bf','29927e7b-cbba-54b4-8a56-1a30b66920f7'),
    ('a53c2d75-d71b-5ca0-a4a9-c8a867fd9f3b','29927e7b-cbba-54b4-8a56-1a30b66920f7'),
    ('a9b9a40f-a0af-52a5-9196-88a58283db71','b0ddc27b-4ac9-54e6-8e83-63e0988e9a4c'),
    ('b8feef2a-b8de-57cc-829d-1fd9a44a1c2f','b0ddc27b-4ac9-54e6-8e83-63e0988e9a4c');
  INSERT INTO public.claim_citations (id, statement_id, source_id, stance, locator, retrieved_at) VALUES
    ('270109f9-4472-5973-bfab-47d1bb58cc51','570e471a-6fa7-5903-a9c1-ae8b52931e07','a80d7310-c40a-5198-bee7-3cc59dc92ca4','supports',$gus292$Elaboració$gus292$,'2026-12-31'::timestamptz),
    ('a07ee437-5c37-5220-a4d7-390f2ce3d757','570e471a-6fa7-5903-a9c1-ae8b52931e07','fcc97048-0a7a-58e5-89c8-24d3e481e3e3','supports',$gus292$Ingredientes para 4 personas$gus292$,'2026-12-31'::timestamptz),
    ('ba6da5c2-7802-5fee-8ad2-596f60f7f898','570e471a-6fa7-5903-a9c1-ae8b52931e07','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, ingredients; PDF, step 5$gus292$,'2026-12-31'::timestamptz),
    ('ae96b59b-13fc-5f99-ae61-3e5dab7623dd','570e471a-6fa7-5903-a9c1-ae8b52931e07','7431cefb-4e2e-555b-ba91-e1f7f5302e7c','supports',$gus292$Ingredientes$gus292$,'2026-12-31'::timestamptz),
    ('c7334d25-1974-53f0-9f28-77373ee5a245','a517869f-0306-5270-aaee-f9bbb227cee2','a80d7310-c40a-5198-bee7-3cc59dc92ca4','supports',$gus292$Elaboració$gus292$,'2026-12-31'::timestamptz),
    ('241497f9-7dd3-5d6c-8597-3901bf5ac306','a517869f-0306-5270-aaee-f9bbb227cee2','fcc97048-0a7a-58e5-89c8-24d3e481e3e3','supports',$gus292$Preparación en 11 sencillos pasos; Ingredientes para 4 personas$gus292$,'2026-12-31'::timestamptz),
    ('f3e1c58a-9b0b-540b-8d5a-92bb3d29240b','a517869f-0306-5270-aaee-f9bbb227cee2','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 7$gus292$,'2026-12-31'::timestamptz),
    ('29951383-08f0-5104-a6cc-89b23d82e206','a517869f-0306-5270-aaee-f9bbb227cee2','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('6e9f7973-2796-5410-b1bb-a8e7ff918a37','a517869f-0306-5270-aaee-f9bbb227cee2','d097013f-8f5e-5693-8263-3d45688797cb','supports',$gus292$Interview: the debate about the recipe$gus292$,'2026-12-31'::timestamptz),
    ('bbcd134d-5e96-5c67-b9e6-284344ce60f0','a517869f-0306-5270-aaee-f9bbb227cee2','73e6865b-8bcc-5278-bce7-492cca6c1425','supports',$gus292$Anexo, 3 b)$gus292$,'2026-12-31'::timestamptz),
    ('41c2a8c3-2fb6-5705-b91e-ce999e4d3826','bbb1755a-b2a8-5394-83db-412b42b68137','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('95f46785-6971-57f3-98db-61b33a468b05','6bf876d9-fdc6-599f-926f-373c1c5d225c','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, ingredients$gus292$,'2026-12-31'::timestamptz),
    ('a6581719-048d-5293-b1e6-ded968f7b76d','6bf876d9-fdc6-599f-926f-373c1c5d225c','7431cefb-4e2e-555b-ba91-e1f7f5302e7c','supports',$gus292$Ingredientes$gus292$,'2026-12-31'::timestamptz),
    ('7fc9a9cd-0cc0-5613-8117-8ea8cccaf925','e949e33e-0b9c-5935-a103-c36201482f02','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, ingredients$gus292$,'2026-12-31'::timestamptz),
    ('82b7be1f-b1a4-5742-bd49-7528e99c53ce','85850607-be16-5c0d-9cc4-44d2a2609410','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 1$gus292$,'2026-12-31'::timestamptz),
    ('d29d8857-7a46-5438-8d87-bcbce57d4182','85850607-be16-5c0d-9cc4-44d2a2609410','7431cefb-4e2e-555b-ba91-e1f7f5302e7c','supports',$gus292$Elaboración$gus292$,'2026-12-31'::timestamptz),
    ('2b09d833-f853-5c03-95e2-bbc9d4a04d7f','85850607-be16-5c0d-9cc4-44d2a2609410','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('155d5dc9-4bca-5e0f-a1bb-0c86e9f3f7af','5f922f80-b67d-5092-95c5-60506ec81a16','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 2$gus292$,'2026-12-31'::timestamptz),
    ('87e901c9-47bf-5784-9010-307116588321','5f922f80-b67d-5092-95c5-60506ec81a16','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('8bd7728c-c27f-583c-b8cf-9ee93d009f0b','408cc618-ccd5-5869-863b-b501edba2d7c','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 3$gus292$,'2026-12-31'::timestamptz),
    ('ddba1d48-8388-5520-b88a-3241fb70f3fe','408cc618-ccd5-5869-863b-b501edba2d7c','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('0f03513a-91aa-5110-9d45-c71ade61dd99','408cc618-ccd5-5869-863b-b501edba2d7c','cba7eb70-e2a5-5c6a-a3f5-489f2d9a541c','supports',$gus292$Article text$gus292$,'2026-12-31'::timestamptz),
    ('f86ed008-9d03-5431-a6ec-961c9bb4ea10','13545d8e-6cab-5ae4-9aaf-a77e9d775f5c','7431cefb-4e2e-555b-ba91-e1f7f5302e7c','supports',$gus292$Elaboración$gus292$,'2026-12-31'::timestamptz),
    ('def44596-187a-5732-82e8-9e80f8543631','13545d8e-6cab-5ae4-9aaf-a77e9d775f5c','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('a537f9c6-dabb-5718-a28a-c147c446b492','78471d7f-bc6a-53c3-a86f-5bbbbc8ee1d3','fcc97048-0a7a-58e5-89c8-24d3e481e3e3','supports',$gus292$Preparación en 11 sencillos pasos$gus292$,'2026-12-31'::timestamptz),
    ('a48a2a97-2e11-5ddf-b2e1-dfd8dc319f0a','78471d7f-bc6a-53c3-a86f-5bbbbc8ee1d3','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('cfb8bcf9-c55a-53c8-95a0-621c9f58fd0d','c09c92ef-a576-54d9-b61d-526885ffba2b','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 5$gus292$,'2026-12-31'::timestamptz),
    ('6161eccd-7741-5761-ab7e-fb647c705fb1','c09c92ef-a576-54d9-b61d-526885ffba2b','cba7eb70-e2a5-5c6a-a3f5-489f2d9a541c','supports',$gus292$Article text$gus292$,'2026-12-31'::timestamptz),
    ('c86f5ebe-bae8-5830-adff-f093c4aa624d','a2b0bb46-adb1-50c7-891c-4e1aa3e0f3ac','fcc97048-0a7a-58e5-89c8-24d3e481e3e3','supports',$gus292$Preparación en 11 sencillos pasos$gus292$,'2026-12-31'::timestamptz),
    ('0ad04ec9-4edc-5515-bec4-9da55cbbcfbc','a2b0bb46-adb1-50c7-891c-4e1aa3e0f3ac','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 6$gus292$,'2026-12-31'::timestamptz),
    ('6d59dd63-45e5-5d80-9c91-25cb1188eb24','a2b0bb46-adb1-50c7-891c-4e1aa3e0f3ac','7431cefb-4e2e-555b-ba91-e1f7f5302e7c','supports',$gus292$Elaboración$gus292$,'2026-12-31'::timestamptz),
    ('5f4e8450-5783-5431-83cb-638a00eec830','2ca5a9b8-cd56-5c70-96f6-e2086d3dd831','fcc97048-0a7a-58e5-89c8-24d3e481e3e3','supports',$gus292$Preparación en 11 sencillos pasos$gus292$,'2026-12-31'::timestamptz),
    ('214dbff4-5729-58c0-a409-536e7fd6878a','2ca5a9b8-cd56-5c70-96f6-e2086d3dd831','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 7$gus292$,'2026-12-31'::timestamptz),
    ('832b82ef-253a-5eba-b7dd-cd96663f9b2e','2ca5a9b8-cd56-5c70-96f6-e2086d3dd831','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('c3267569-2ebb-5511-b95a-d16bbb2dcc1d','2ca5a9b8-cd56-5c70-96f6-e2086d3dd831','2e1738fd-a13f-5c8e-bb36-ed17c783e78b','supports',$gus292$Resumen$gus292$,'2026-12-31'::timestamptz),
    ('75a7d795-e206-5ce3-9a20-20d5a05b5a78','5e7ec383-824c-5e2b-bf45-a66f30f4ad8e','a80d7310-c40a-5198-bee7-3cc59dc92ca4','supports',$gus292$Elaboració$gus292$,'2026-12-31'::timestamptz),
    ('e4337875-4e29-5c43-9eae-ed4f6309f043','5e7ec383-824c-5e2b-bf45-a66f30f4ad8e','73e6865b-8bcc-5278-bce7-492cca6c1425','supports',$gus292$Anexo, 3 b)$gus292$,'2026-12-31'::timestamptz),
    ('959a34a3-0a7e-53f2-b048-dbc03d954cbb','bb9812c5-95cd-5177-987a-670cbdd36c65','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 8$gus292$,'2026-12-31'::timestamptz),
    ('b5b8297e-c03a-51e6-b746-228f6ef3f89c','bb9812c5-95cd-5177-987a-670cbdd36c65','7431cefb-4e2e-555b-ba91-e1f7f5302e7c','supports',$gus292$Elaboración$gus292$,'2026-12-31'::timestamptz),
    ('b6bbbda9-bf62-5955-966a-f55f3c534526','bb9812c5-95cd-5177-987a-670cbdd36c65','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('960bf6cf-b5ff-5d76-a947-e511b0aa56f3','3e821f73-9c3f-53b7-87f0-9ba354ed4f7e','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 8$gus292$,'2026-12-31'::timestamptz),
    ('f6007f40-ede9-555f-8c0e-1f6fa4e0b991','3e821f73-9c3f-53b7-87f0-9ba354ed4f7e','7431cefb-4e2e-555b-ba91-e1f7f5302e7c','supports',$gus292$Elaboración$gus292$,'2026-12-31'::timestamptz),
    ('cd605dc8-3e0a-5269-b10e-e4567f49abb6','d5f1b098-b08a-5755-83fa-dcb71733c2f3','fcc97048-0a7a-58e5-89c8-24d3e481e3e3','supports',$gus292$Preparación en 11 sencillos pasos$gus292$,'2026-12-31'::timestamptz),
    ('64f11d94-fa04-5023-8dcb-a2724a91301e','d5f1b098-b08a-5755-83fa-dcb71733c2f3','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 8$gus292$,'2026-12-31'::timestamptz),
    ('46d5811e-670a-5f73-9e4f-73a8fb4ffe08','d5f1b098-b08a-5755-83fa-dcb71733c2f3','7431cefb-4e2e-555b-ba91-e1f7f5302e7c','supports',$gus292$Elaboración$gus292$,'2026-12-31'::timestamptz),
    ('101b1338-33d7-5f02-bea7-85c3015ffd15','81114949-c971-5dad-9fc0-434e54c3dbe3','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 9$gus292$,'2026-12-31'::timestamptz),
    ('4e9789ae-3b37-5d01-ab45-fc87c1ad9a9c','81114949-c971-5dad-9fc0-434e54c3dbe3','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('eb944b58-f3e5-5432-ba39-6237748ae15f','69707990-2c3f-5286-b4d7-342d1ec1b5b5','fcc97048-0a7a-58e5-89c8-24d3e481e3e3','supports',$gus292$Ingredientes para 4 personas$gus292$,'2026-12-31'::timestamptz),
    ('580088d2-ae8d-5ddd-a9e9-e83a1c6cb4e5','dbb62867-7167-5644-8e34-ae6f69d78337','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 2$gus292$,'2026-12-31'::timestamptz),
    ('03d330d5-2d97-57b9-9fb4-42918a794abb','dbb62867-7167-5644-8e34-ae6f69d78337','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('7125a928-ac07-57d5-a018-d92c44d8c254','8d8e6522-bbda-5b7d-a5bc-90daa598d810','fcc97048-0a7a-58e5-89c8-24d3e481e3e3','supports',$gus292$Preparación en 11 sencillos pasos$gus292$,'2026-12-31'::timestamptz),
    ('ebef70a0-fc71-50b3-8cfa-200f5a1d35c1','8d8e6522-bbda-5b7d-a5bc-90daa598d810','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 7$gus292$,'2026-12-31'::timestamptz),
    ('6eb48328-daf8-5244-8619-0f8d0cc1a9b5','8d8e6522-bbda-5b7d-a5bc-90daa598d810','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('06d37baf-e3b3-546c-8519-a71da1d952d5','1611ccee-2b20-518b-bf9e-bbd17b27b5b6','fcc97048-0a7a-58e5-89c8-24d3e481e3e3','supports',$gus292$Preparación en 11 sencillos pasos$gus292$,'2026-12-31'::timestamptz),
    ('50ca23a6-7901-51ff-8663-010f6432d759','1611ccee-2b20-518b-bf9e-bbd17b27b5b6','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 8$gus292$,'2026-12-31'::timestamptz),
    ('07fa6b34-7f65-555c-97bb-c23b8b1a524c','1611ccee-2b20-518b-bf9e-bbd17b27b5b6','7431cefb-4e2e-555b-ba91-e1f7f5302e7c','supports',$gus292$Elaboración$gus292$,'2026-12-31'::timestamptz),
    ('f9e68006-2e73-5b5c-a40c-10158af1a00e','81a39f56-8b19-5ac7-9eaf-dd3392bdb25a','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 3$gus292$,'2026-12-31'::timestamptz),
    ('334358f0-484f-5a43-927a-1a604495068c','81a39f56-8b19-5ac7-9eaf-dd3392bdb25a','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('ceb41abb-c7fb-56f0-8d33-6363c0349c23','3d0304c0-2f8d-59eb-af08-32084c1296b6','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('d78bb0d4-740b-5345-a30f-a778f29d2fd4','2fa0d5d3-13b3-5aa1-942f-ebbd9394fccf','7431cefb-4e2e-555b-ba91-e1f7f5302e7c','supports',$gus292$Elaboración$gus292$,'2026-12-31'::timestamptz),
    ('c2d359b9-50f4-5824-8826-6790303ec116','2fa0d5d3-13b3-5aa1-942f-ebbd9394fccf','2dec637e-5c7f-5d7c-bf63-ea54f014d5dd','supports',$gus292$Preparación$gus292$,'2026-12-31'::timestamptz),
    ('9c54a426-9553-576d-b7fe-f4d5773d40c6','2fa0d5d3-13b3-5aa1-942f-ebbd9394fccf','cba7eb70-e2a5-5c6a-a3f5-489f2d9a541c','supports',$gus292$Article text$gus292$,'2026-12-31'::timestamptz),
    ('f61fadda-e0a7-532f-b2bd-728d6635770d','2fa0d5d3-13b3-5aa1-942f-ebbd9394fccf','a80d7310-c40a-5198-bee7-3cc59dc92ca4','supports',$gus292$Elaboració$gus292$,'2026-12-31'::timestamptz),
    ('a59387ba-55a0-5a05-9631-3f34af1af166','2fa0d5d3-13b3-5aa1-942f-ebbd9394fccf','fcc97048-0a7a-58e5-89c8-24d3e481e3e3','supports',$gus292$Preparación en 11 sencillos pasos$gus292$,'2026-12-31'::timestamptz),
    ('26403ab0-e9ab-5786-9577-853cfdfc6490','2fa0d5d3-13b3-5aa1-942f-ebbd9394fccf','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, step 7$gus292$,'2026-12-31'::timestamptz),
    ('083540ea-84a7-59ce-a6d7-e812d327bf0b','81c378cf-e158-5120-a2c4-71f5ac7e9100','a80d7310-c40a-5198-bee7-3cc59dc92ca4','supports',$gus292$Elaboració$gus292$,'2026-12-31'::timestamptz),
    ('8907815c-a765-5f03-8df9-a5d8b113b5ae','81c378cf-e158-5120-a2c4-71f5ac7e9100','d097013f-8f5e-5693-8263-3d45688797cb','supports',$gus292$Interview: the debate about the recipe$gus292$,'2026-12-31'::timestamptz),
    ('bbf2b346-4dba-52cc-a0aa-0bc1504ce227','81c378cf-e158-5120-a2c4-71f5ac7e9100','7431cefb-4e2e-555b-ba91-e1f7f5302e7c','supports',$gus292$Ingredientes$gus292$,'2026-12-31'::timestamptz),
    ('1452ea2b-615b-5040-a87a-cd90bc296534','dca9e0a1-2690-55a3-b6ba-95766d95a2b6','a80d7310-c40a-5198-bee7-3cc59dc92ca4','supports',$gus292$Elaboració$gus292$,'2026-12-31'::timestamptz),
    ('f1fe7c6f-6553-5d9c-b031-6fe0b2dcff0a','dca9e0a1-2690-55a3-b6ba-95766d95a2b6','fcc97048-0a7a-58e5-89c8-24d3e481e3e3','supports',$gus292$Ingredientes para 4 personas$gus292$,'2026-12-31'::timestamptz),
    ('77dabec2-64fc-5dfe-a7f4-c5d9e802fe4e','508a16c1-ace9-5d8f-ac4b-d3f889159d8f','7431cefb-4e2e-555b-ba91-e1f7f5302e7c','supports',$gus292$Ingredientes$gus292$,'2026-12-31'::timestamptz),
    ('7d2d4adb-ade2-53ab-99f1-a9a9abc7bd40','508a16c1-ace9-5d8f-ac4b-d3f889159d8f','ba629fe2-ecc0-587b-93bc-c3adddd5985b','supports',$gus292$Ingredientes para 10$gus292$,'2026-12-31'::timestamptz),
    ('8fdd0b28-0cf8-5835-8879-fd39e5aa260b','508a16c1-ace9-5d8f-ac4b-d3f889159d8f','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, ingredients$gus292$,'2026-12-31'::timestamptz),
    ('c87d4c57-91fa-534c-8717-a151cfc7b7e0','aa8afdf7-8ed7-5aad-ac40-66ea880ce2ad','a80d7310-c40a-5198-bee7-3cc59dc92ca4','supports',$gus292$Elaboració$gus292$,'2026-12-31'::timestamptz),
    ('c283e37b-d55b-5664-9ba0-d0692ed3ee22','aa8afdf7-8ed7-5aad-ac40-66ea880ce2ad','fcc97048-0a7a-58e5-89c8-24d3e481e3e3','supports',$gus292$Ingredientes para 4 personas$gus292$,'2026-12-31'::timestamptz),
    ('b7288742-7ecd-59b4-81e1-41d5ca814829','aa8afdf7-8ed7-5aad-ac40-66ea880ce2ad','7431cefb-4e2e-555b-ba91-e1f7f5302e7c','supports',$gus292$Ingredientes$gus292$,'2026-12-31'::timestamptz),
    ('43011fb8-2deb-5b29-a26a-4b30e680b4c9','1115f55f-7ebd-5257-af10-5f013645861f','cba7eb70-e2a5-5c6a-a3f5-489f2d9a541c','supports',$gus292$Article text$gus292$,'2026-12-31'::timestamptz),
    ('ae8c532d-3f45-59a2-843c-6b24bfb3246d','1115f55f-7ebd-5257-af10-5f013645861f','086aa17c-639a-5a6a-b55d-fcd76a97927c','supports',$gus292$Ingredientes$gus292$,'2026-12-31'::timestamptz),
    ('ef3b5983-5c0d-5235-8649-7aaf4136e499','29927e7b-cbba-54b4-8a56-1a30b66920f7','2e1738fd-a13f-5c8e-bb36-ed17c783e78b','supports',$gus292$Resumen$gus292$,'2026-12-31'::timestamptz),
    ('158a8525-501b-5c9a-9b4f-be7efbc56faa','b0ddc27b-4ac9-54e6-8e83-63e0988e9a4c','a80d7310-c40a-5198-bee7-3cc59dc92ca4','supports',$gus292$Elaboració$gus292$,'2026-12-31'::timestamptz),
    ('d6006327-1d69-5404-a834-f964aba0072e','b0ddc27b-4ac9-54e6-8e83-63e0988e9a4c','fcc97048-0a7a-58e5-89c8-24d3e481e3e3','supports',$gus292$Ingredientes para 4 personas$gus292$,'2026-12-31'::timestamptz),
    ('bdf0143d-354e-5e9c-9096-5cfe460663be','b0ddc27b-4ac9-54e6-8e83-63e0988e9a4c','1c133f2f-4833-54ed-b4d3-1c331948c271','supports',$gus292$PDF, ingredients; PDF, step 5$gus292$,'2026-12-31'::timestamptz),
    ('cbd0e230-7592-53f3-aaea-641ab34bbb2d','b0ddc27b-4ac9-54e6-8e83-63e0988e9a4c','7431cefb-4e2e-555b-ba91-e1f7f5302e7c','supports',$gus292$Ingredientes$gus292$,'2026-12-31'::timestamptz);
  END IF;

  -- The proofs.
  SELECT count(*) INTO v_n FROM public.recipe_sentences WHERE recipe_id = 'e156a596-fdb0-5a5c-87aa-7050df22ed2c';
  IF v_n <> 64 THEN RAISE EXCEPTION 'gus-292: % lines, 64 expected', v_n; END IF;
  v_ok := v_ok + 1;
  SELECT count(*) INTO v_n FROM public.recipe_ingredients WHERE recipe_id = 'e156a596-fdb0-5a5c-87aa-7050df22ed2c';
  IF v_n <> 14 THEN RAISE EXCEPTION 'gus-292: % ingredients, 14 expected', v_n; END IF;
  v_ok := v_ok + 1;
  SELECT count(*) INTO v_n FROM public.recipe_sentences rs
   WHERE rs.recipe_id = 'e156a596-fdb0-5a5c-87aa-7050df22ed2c' AND NOT EXISTS (
     SELECT 1 FROM public.recipe_claims rc JOIN public.claim_citations c ON c.statement_id = rc.statement_id
       JOIN public.sources src ON src.id = c.source_id
      WHERE rc.recipe_sentence_id = rs.id AND c.stance = 'supports' AND btrim(c.locator) <> ''
        AND src.source_class IN ('S1','S2','S3','S4','S5'));
  IF v_n <> 0 THEN RAISE EXCEPTION 'gus-292: % lines have no usable source', v_n; END IF;
  v_ok := v_ok + 1;
  IF public.recipe_compute_confidence('e156a596-fdb0-5a5c-87aa-7050df22ed2c') ->> 'level' = 'low' THEN RAISE EXCEPTION 'gus-292: the recipe is LOW'; END IF;
  v_ok := v_ok + 1;
  RAISE NOTICE 'GUS292_PAELLA_RECIPE_DRAFT_PROOFS: % passed, 0 failed', v_ok;
END $$;

COMMIT;
