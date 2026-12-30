-- gus-271: paella, the page of the whole family, as a DRAFT; and the
-- ingredients of paella-valenciana.
--
-- WHAT THIS IS
-- ------------
-- One new dish, `paella`, with its names, texts, place, three main sources and
-- the link to `paella-valenciana`. Its history, disputes and forms come from
-- docs/bundles/paella.depth.yaml, applied after it. The row is a draft: not in
-- the API, the sitemap or the search. It goes public in a last, separate step.
--
-- THE OLD ADDRESS. `paella` redirects to `paella-valenciana` today. The API
-- asks for a published dish first, so the redirect holds while the new page is
-- a draft and gives way when it is published. The website has the same
-- redirect in apps/web/src/lib/dish-redirects.ts: that line goes in a pull
-- request of its own, merged right after publishing.
--
-- THE ARCHIVED STUB. The merge of gus-256 left an archived row that still has
-- the slug `paella`. It becomes `paella-wikidata-archived` and stays archived,
-- the way 0077 did it for ramen. Nothing is deleted.
--
-- VISIBLE AT ONCE, on the published page of paella-valenciana, which has no
-- ingredients today:
--   * its name: "Paella valenciana" instead of "Paella";
--   * fifteen ingredients, twelve of them always;
--   * a new intro. The old one mixes the Valencian dish with seafood paella;
--   * the two lines "one of the best-known dishes" go: no source;
--   * lemon rests on the tourist office now. The decree it named does not
--     mention lemon.
--
-- WHAT IT DOES NOT DO
-- -------------------
--   * It does not touch the photo, the two regional forms or the map pins.
--   * It names no origin. Spain is an established tradition, with a source.
--   * It invents no quantities, times or serving profile.
--
-- THE CATALOGUE. An ingredient that live already has under one of the names
-- listed below is used as it is; only a missing one is created, as a draft.
--
-- THE GUARD is the live row of paella-valenciana, by id and slug. If a dish called
-- paella exists that this file did not make, or paella-valenciana has
-- ingredients already, it stops.
--
-- Rollback: db/migrations/rollback/gus-271-paella-family-draft.down.sql
-- No ledger row is written here (docs/RULES.md Rule 1a).

BEGIN;
SET LOCAL standard_conforming_strings = on;

DO $$
DECLARE
  c_child CONSTANT uuid := '8c143316-666b-4c9a-99ee-3cc9864a80d3';
  c_dish  CONSTANT uuid := '3d42d0a4-292d-5dc1-b185-3d438601d581';
  v_geo     uuid;
  v_type    uuid;
  v_new     boolean;
  v_n       integer;
  v_changed integer := 0;
  v_passed  integer := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.dishes WHERE id = c_child AND slug = 'paella-valenciana') THEN
    RAISE NOTICE 'gus-271: the live paella-valenciana page is not in this database -- skipped cleanly';
    RETURN;
  END IF;
  -- The archived stub of an earlier merge still holds the address. It moves
  -- out of the way and stays archived, the way 0077 did it for ramen.
  UPDATE public.dishes SET slug = 'paella-wikidata-archived', updated_at = now()
   WHERE id = '4a67abaf-4cea-4fd1-9c0c-e06a05a9b7a0' AND slug = 'paella' AND status = 'archived';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_changed := v_changed + v_n;
  IF EXISTS (SELECT 1 FROM public.dishes WHERE slug = 'paella' AND id <> c_dish) THEN
    RAISE EXCEPTION 'gus-271: a dish called paella exists already, under another id';
  END IF;

  -- Everything the new rows point at must exist BEFORE anything is written.
  SELECT id INTO v_geo FROM public.geo_entities WHERE iso_code = 'ES' AND entity_type = 'country';
  SELECT id INTO v_type FROM public.relation_types WHERE slug = 'regional_variant_of';
  IF v_geo IS NULL OR v_type IS NULL
     OR (SELECT count(*) FROM public.dish_families WHERE slug = 'rice-dish') <> 1
     OR (SELECT count(*) FROM public.dish_cuisines WHERE slug = 'spanish') <> 1
     OR (SELECT count(*) FROM public.dish_courses WHERE slug = 'main-course') <> 1
     OR (SELECT count(*) FROM public.dish_techniques WHERE slug = 'simmering') <> 1 THEN
    RAISE EXCEPTION 'gus-271: the country, the relation type, or a category it needs is missing';
  END IF;

  -- 1. THE DISH, as a draft. A second run leaves it alone, also when it has
  --    been published in the meantime.
  --    No point on the map: the evidence places the family in a country,
  --    not in a city. Its forms carry their own places.
  INSERT INTO public.dishes
    (id, canonical_name, slug, short_description, long_description, origin_geo_id, origin_location,
     status, content_type, entity_role, modeling_pattern, divergence_tier, divergence_evidence_status)
  VALUES (c_dish, $gus271$Paella$gus271$, 'paella',
     $gus271$Rice cooked dry in a wide, shallow metal pan, and named after the pan. The Valencian paella of today has chicken, rabbit and beans, and orange wood is the fire people prefer for it; seafood and mixed paellas exist beside it. A traveller ate "una paella valenciana" in Valencia in 1857. An older name, arroz a la valenciana, is in a London book of 1770.$gus271$,
     $gus271$Paella is first of all the Valencian word for a pan. Dictionaries trace it through Old French to the Latin patella. Before it named a dish, people cooked rice "in the Valencian way", and that was not one recipe. Joseph Baretti's, from Madrid, has pigs' feet and blood pudding. A Mexican dictionary of 1845 has chicken, saffron and roasted chillies.

The historians Frédéric Duhart and Xavier Medina see the start of paella with farm workers near Valencia, who put rice instead of breadcrumbs into their pans outdoors. In 1859 the writer Pascual Pérez gave a strict list: duck or chicken, pork, chorizo, eel, tomato and rice, with snails if you like. Anything else he called a corruption. His twelve to twenty diners sat around one pan and ate from it, each from their own part.

Emigrants took paella to Oran in Algeria, where more than 100,000 Spaniards lived in 1901. Families who left after 1962 brought it to southern France. In the Basque Country and Galicia it became home cooking only in the 1960s and 1970s. Since 2021 the paella of Valencia is protected as cultural heritage.$gus271$,
     v_geo, NULL, 'draft', 'dish', 'HUB', 'UMBRELLA_PARENT_WITH_CHILD_ENTITIES', 1, 'unevidenced')
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_new := v_n = 1;
  v_changed := v_changed + v_n;

  IF NOT v_new THEN
    RAISE NOTICE 'gus-271: the dish is here already; nothing is written over it';
  ELSE
    IF EXISTS (SELECT 1 FROM public.dish_ingredients WHERE dish_id = c_child) THEN
      RAISE EXCEPTION 'gus-271: paella-valenciana has ingredients already; not the page I know';
    END IF;
    IF (SELECT string_agg(text, '' ORDER BY position) FROM public.description_sentences
         WHERE dish_id = c_child AND field::text = 'short' AND locale = 'en' AND id IN ('e7f3e10a-b353-4be3-aeaa-fb9d301affa2', '8846a6de-512b-40be-b376-14972bee3ce5', 'a691f4d8-ab34-4696-b4cd-974fed51fc28', 'e300f502-e9c2-475c-b6f5-a83ae3674941')) IS DISTINCT FROM $gus271$A Valencian rice dish with saffron, olive oil, vegetables, and a choice of seafood, meat, or beans. Cooked in a wide, shallow pan over an open fire. A Spanish rice dish from the Valencian Community, an identifying symbol of the region. Versions include rabbit, chicken, duck and snails; livestock; or seafood.$gus271$
       OR (SELECT short_description FROM public.dishes WHERE id = c_child) IS DISTINCT FROM $gus271$A Valencian rice dish with saffron, olive oil, vegetables, and a choice of seafood, meat, or beans. Cooked in a wide, shallow pan over an open fire. A Spanish rice dish from the Valencian Community, an identifying symbol of the region. Versions include rabbit, chicken, duck and snails; livestock; or seafood.$gus271$ THEN
      RAISE EXCEPTION 'gus-271: the intro of paella-valenciana was edited; not the text I know';
    END IF;
    UPDATE public.description_sentences SET text = $gus271$The paella of Valencia: round rice cooked dry in a wide, shallow pan with chicken, rabbit, flat green beans and garrofó, a large white bean. $gus271$ WHERE id = 'e7f3e10a-b353-4be3-aeaa-fb9d301affa2';
    UPDATE public.description_sentences SET text = $gus271$Saffron and sweet paprika go in, and a sprig of rosemary near the end. $gus271$ WHERE id = '8846a6de-512b-40be-b376-14972bee3ce5';
    UPDATE public.description_sentences SET text = $gus271$Snails, artichokes or duck may be added. $gus271$ WHERE id = 'a691f4d8-ab34-4696-b4cd-974fed51fc28';
    UPDATE public.description_sentences SET text = $gus271$About garlic in the pan and lemon beside it, cooks do not agree.$gus271$ WHERE id = 'e300f502-e9c2-475c-b6f5-a83ae3674941';
    UPDATE public.dishes SET short_description = $gus271$The paella of Valencia: round rice cooked dry in a wide, shallow pan with chicken, rabbit, flat green beans and garrofó, a large white bean. Saffron and sweet paprika go in, and a sprig of rosemary near the end. Snails, artichokes or duck may be added. About garlic in the pan and lemon beside it, cooks do not agree.$gus271$, updated_at = now() WHERE id = c_child;
    v_changed := v_changed + 5;
    -- Its name, now that the family has a page of its own.
    UPDATE public.dishes SET canonical_name = 'Paella valenciana', long_description = NULL
     WHERE id = c_child AND canonical_name = 'Paella' AND long_description = 'Paella is regarded as one of the community''s identifying symbols. It is one of the best-known dishes in Spanish cuisine.';
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'gus-271: the name or the long text of paella-valenciana was edited; not the page I know';
    END IF;
    UPDATE public.dish_names SET name = CASE language WHEN 'ca' THEN 'paella valenciana' ELSE 'Paella valenciana' END
     WHERE dish_id = c_child AND is_primary AND (language, name) IN (('en', 'Paella'), ('es', 'Paella'), ('ca', 'paella'));
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;
    UPDATE public.dish_names SET is_primary = false WHERE dish_id = c_child AND language = 'en' AND name = 'paella' AND is_primary;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;
    -- Lemon: the decree it named does not mention lemon, the tourist office does.
    UPDATE public.dish_accompaniments
       SET source_id = 'b0f99cd9-cffe-546a-a78f-a95dd8c7fdc6', locator = 'There are also those who serve it with sliced lemon',
           explanation = 'Some cooks serve it, others do not.', scope_note = NULL, updated_at = now()
     WHERE id = 'cb94d4e1-ab2c-41cc-8600-782d189de72e' AND dish_id = c_child AND source_id = '2eba0486-65e8-5425-8535-8e80abc21940';
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;
    INSERT INTO public.description_sentences (id, dish_id, field, locale, position, text) VALUES
    ('149fb423-55fa-5ea2-ba9a-27d13e39a12d', c_dish, 'short', 'en', 1, $gus271$Rice cooked dry in a wide, shallow metal pan, and named after the pan. $gus271$),
    ('90ac8b04-10fc-50b2-92df-8f99fd114aa5', c_dish, 'short', 'en', 2, $gus271$The Valencian paella of today has chicken, rabbit and beans, and orange wood is the fire people prefer for it; seafood and mixed paellas exist beside it. $gus271$),
    ('72d66db8-2970-5b5f-939f-ace9c8c185c9', c_dish, 'short', 'en', 3, $gus271$A traveller ate "una paella valenciana" in Valencia in 1857. $gus271$),
    ('40ff7e31-00b4-5c86-815b-a5fef581b411', c_dish, 'short', 'en', 4, $gus271$An older name, arroz a la valenciana, is in a London book of 1770.$gus271$),
    ('42f4df8d-dc9b-56c2-880d-282f82804aa6', c_dish, 'long', 'en', 1, $gus271$Paella is first of all the Valencian word for a pan. $gus271$),
    ('9c165aaa-1701-5929-9977-7d0bd5be567e', c_dish, 'long', 'en', 2, $gus271$Dictionaries trace it through Old French to the Latin patella. $gus271$),
    ('dae63c5e-318e-5bcc-9ef0-f7292fd06816', c_dish, 'long', 'en', 3, $gus271$Before it named a dish, people cooked rice "in the Valencian way", and that was not one recipe. $gus271$),
    ('d8ec2fe3-66a7-52a0-ba5a-d986bf09fe2b', c_dish, 'long', 'en', 4, $gus271$Joseph Baretti's, from Madrid, has pigs' feet and blood pudding. $gus271$),
    ('33f36185-beac-511b-8a94-c3d52ab1ff13', c_dish, 'long', 'en', 5, $gus271$A Mexican dictionary of 1845 has chicken, saffron and roasted chillies.

$gus271$),
    ('6b91a717-db4c-5873-800d-718d2566309b', c_dish, 'long', 'en', 6, $gus271$The historians Frédéric Duhart and Xavier Medina see the start of paella with farm workers near Valencia, who put rice instead of breadcrumbs into their pans outdoors. $gus271$),
    ('cd64571c-9628-5234-9f4a-f4c474bed7ed', c_dish, 'long', 'en', 7, $gus271$In 1859 the writer Pascual Pérez gave a strict list: duck or chicken, pork, chorizo, eel, tomato and rice, with snails if you like. $gus271$),
    ('6244adfc-c205-549c-96b8-a64b6535eed5', c_dish, 'long', 'en', 8, $gus271$Anything else he called a corruption. $gus271$),
    ('59317272-7242-5492-ae5f-33e78ad84e33', c_dish, 'long', 'en', 9, $gus271$His twelve to twenty diners sat around one pan and ate from it, each from their own part.

$gus271$),
    ('93b33ecf-95b8-559c-8c2a-2e1660aee258', c_dish, 'long', 'en', 10, $gus271$Emigrants took paella to Oran in Algeria, where more than 100,000 Spaniards lived in 1901. $gus271$),
    ('c1f90932-fd8a-5e44-9743-db555b916bab', c_dish, 'long', 'en', 11, $gus271$Families who left after 1962 brought it to southern France. $gus271$),
    ('2a4d2dcf-b208-5261-b338-86c6e5f664a0', c_dish, 'long', 'en', 12, $gus271$In the Basque Country and Galicia it became home cooking only in the 1960s and 1970s. $gus271$),
    ('874dcf91-c0a1-561d-be7b-4be7778e57d7', c_dish, 'long', 'en', 13, $gus271$Since 2021 the paella of Valencia is protected as cultural heritage.$gus271$);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    INSERT INTO public.dish_names (dish_id, language, script, name, kind, is_primary) VALUES
      (c_dish, 'es', 'Latn', $gus271$paella$gus271$, 'endonym', true),
      (c_dish, 'ca', 'Latn', $gus271$paella$gus271$, 'endonym', true),
      (c_dish, 'en', 'Latn', $gus271$Paella$gus271$, 'exonym', true),
      (c_dish, 'de', 'Latn', $gus271$Paella$gus271$, 'exonym', true),
      (c_dish, 'fr', 'Latn', $gus271$paella$gus271$, 'exonym', true),
      (c_dish, 'pt', 'Latn', $gus271$paella$gus271$, 'exonym', true),
      (c_dish, 'id', 'Latn', $gus271$paella$gus271$, 'exonym', true),
      (c_dish, 'ja', 'Jpan', $gus271$パエリア$gus271$, 'exonym', true);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    INSERT INTO public.dish_dish_families (dish_id, value_id, is_primary) SELECT c_dish, id, true FROM public.dish_families WHERE slug = 'rice-dish';
    INSERT INTO public.dish_dish_cuisines (dish_id, value_id, is_primary) SELECT c_dish, id, true FROM public.dish_cuisines WHERE slug = 'spanish';
    INSERT INTO public.dish_dish_courses (dish_id, value_id) SELECT c_dish, id FROM public.dish_courses WHERE slug = 'main-course';
    INSERT INTO public.dish_dish_techniques (dish_id, value_id) SELECT c_dish, id FROM public.dish_techniques WHERE slug = 'simmering';
    v_changed := v_changed + 4;

    -- 2. THE INGREDIENTS of paella-valenciana.
    CREATE TEMP TABLE gus271_ing (position integer, name text, slugs text[], category text, optional boolean, note text) ON COMMIT DROP;
    INSERT INTO gus271_ing VALUES
    (1, $gus271$Round-grain rice$gus271$, ARRAY['round-grain-rice', 'short-grain-rice', 'paella-rice'], 'rice', false, NULL::text),
    (2, $gus271$Chicken$gus271$, ARRAY['chicken', 'whole-chicken'], 'chicken', false, $gus271$On the bone.$gus271$),
    (3, $gus271$Rabbit$gus271$, ARRAY['rabbit'], 'mammals-meat', false, $gus271$On the bone.$gus271$),
    (4, $gus271$Green beans$gus271$, ARRAY['green-beans', 'flat-green-beans'], 'beans-with-pods-and-similar', false, $gus271$Ferradura, says the tourist office of Valencia.$gus271$),
    (5, $gus271$Garrofó beans$gus271$, ARRAY['garrofo-beans'], 'pulses-dried-legume-seeds', false, $gus271$Large and white.$gus271$),
    (6, $gus271$Tomato$gus271$, ARRAY['tomato'], 'produce', false, $gus271$Grated.$gus271$),
    (7, $gus271$Olive oil$gus271$, ARRAY['olive-oil'], 'vegetable-fats-and-oils-edible', false, NULL::text),
    (8, $gus271$Sweet paprika$gus271$, ARRAY['sweet-paprika', 'paprika'], 'fruit-spices', false, NULL::text),
    (9, $gus271$Saffron$gus271$, ARRAY['saffron'], 'spice', false, NULL::text),
    (10, $gus271$Rosemary$gus271$, ARRAY['rosemary', 'fresh-rosemary'], 'aromatic-herbs', false, $gus271$One sprig near the end.$gus271$),
    (11, $gus271$Water$gus271$, ARRAY['water', 'drinking-water'], 'liquid', false, NULL::text),
    (12, $gus271$Salt$gus271$, ARRAY['table-salt', 'salt'], 'seasonings', false, NULL::text),
    (13, $gus271$Snails$gus271$, ARRAY['land-snails', 'snails'], NULL::text, true, NULL::text),
    (14, $gus271$Artichokes$gus271$, ARRAY['artichokes', 'artichoke'], 'globe-artichokes-and-similar', true, NULL::text),
    (15, $gus271$Duck$gus271$, ARRAY['duck', 'whole-duck'], 'poultry', true, NULL::text);
    INSERT INTO public.ingredients (canonical_name, slug, category, status, created_by)
    SELECT x.name, x.slugs[1], x.category, 'draft', 'gus-271' FROM gus271_ing x
     WHERE NOT EXISTS (SELECT 1 FROM public.ingredients i WHERE i.slug = ANY (x.slugs));
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;
    RAISE NOTICE 'gus-271: % ingredient(s) added to the catalogue, % found there', v_n, 15 - v_n;
    INSERT INTO public.dish_ingredients (dish_id, ingredient_id, position, is_optional, role, preparation_note)
    SELECT c_child, (SELECT i.id FROM public.ingredients i WHERE i.slug = ANY (x.slugs) ORDER BY array_position(x.slugs, i.slug) LIMIT 1),
           x.position, x.optional, CASE WHEN x.optional THEN 'optional' ELSE 'core' END, x.note
      FROM gus271_ing x;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    -- 3. THE SOURCES these rows need. The bundle declares the same rows.
    INSERT INTO public.sources (id, source_type, title, url, year, language, citation_text, source_class) VALUES
    ('fd898bba-1983-5b7f-be89-81f47772337a', 'web', $gus271$Gaspar Núñez de Arce, Inauguración del Canal del Ebro$gus271$, $gus271$https://archive.org/details/inauguraciondel00arcegoog$gus271$, 1857, 'es', $gus271$Núñez de Arce, Gaspar. Inauguración del Canal del Ebro. Madrid, 1857.$gus271$, 'S1'),
    ('f8f7e57d-922b-55cb-9716-d7db23d793d1', 'web', $gus271$Diccionario de la lengua española — paella$gus271$, $gus271$https://dle.rae.es/paella$gus271$, NULL::integer, 'es', $gus271$Real Academia Española. Diccionario de la lengua española: “paella”.$gus271$, 'S5'),
    ('194fe659-0ee4-56dc-aede-58d8ab5cb95e', 'web', $gus271$Duhart and Medina, Notes on Rice in Western European Food Cultures$gus271$, $gus271$https://zenodo.org/records/10594113$gus271$, 2023, 'en', $gus271$Duhart, Frédéric, and F. Xavier Medina. “Notes on Rice in Western European Food Cultures in General and Paella in Particular.” 2023. DOI 10.5281/zenodo.10594114.$gus271$, 'S2'),
    ('2eba0486-65e8-5425-8535-8e80abc21940', 'web', $gus271$Decreto 176/2021, de declaración de bien de interés cultural inmaterial de la paella valenciana — Boletín Oficial del Estado$gus271$, $gus271$https://www.boe.es/diario_boe/txt.php?id=BOE-A-2022-4133$gus271$, 2022, 'es', $gus271$Decreto 176/2021, de 29 de octubre, del Consell, de declaración de bien de interés cultural, con categoría de bien inmaterial, de la paella valenciana, «el arte de unir y compartir». BOE núm. 63, 15 de marzo de 2022 (BOE-A-2022-4133).$gus271$, 'S1'),
    ('b0f99cd9-cffe-546a-a78f-a95dd8c7fdc6', 'web', $gus271$Traditional Valencian Paella Recipe — Visit València$gus271$, $gus271$https://www.visitvalencia.com/en/what-to-do-valencia/gastronomy/what-to-eat/paella-valenciana-recipe$gus271$, NULL::integer, 'en', $gus271$Traditional Valencian Paella Recipe. Fundación Visit València.$gus271$, 'S3'),
    ('c82bb5f9-dc44-5d99-8e2a-2093b6bca8f3', 'web', $gus271$Roselló Verdeguer and Giménez Folqués, El español hablado en Valencia$gus271$, $gus271$https://roderic.uv.es/handle/10550/64758$gus271$, 2017, 'es', $gus271$Roselló Verdeguer, Jorge, and David Giménez Folqués. “El español hablado en Valencia.” Foro de Profesores de E/LE 13, 2017.$gus271$, 'S2')
    ON CONFLICT (id) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;
    INSERT INTO public.citations (id, source_id, target_type, target_id, claim_text, location) VALUES
    ('021985dc-f79f-5d47-b3cf-184b83779bd0', 'fd898bba-1983-5b7f-be89-81f47772337a', 'dish', c_dish, $gus271$The oldest use of the name found, 1857.$gus271$, $gus271$convidaron á comer una paella valen- ciana.$gus271$),
    ('028bef89-509a-53f2-8e51-edc75858d991', 'f8f7e57d-922b-55cb-9716-d7db23d793d1', 'dish', c_dish, $gus271$The word: from Valencian, through Old French, from the Latin patella.$gus271$, $gus271$Del valenciano paella$gus271$),
    ('88a980ed-e6dc-5078-9728-30f2a990708b', '194fe659-0ee4-56dc-aede-58d8ab5cb95e', 'dish', c_dish, $gus271$Paella began with farm workers near Valencia, who put rice instead of breadcrumbs into their pans.$gus271$, $gus271$In the new food procurement environment, they replaced bread with rice in their paella.$gus271$),
    ('425d1a6c-8623-51e1-976e-1a7fbcf41a96', 'b0f99cd9-cffe-546a-a78f-a95dd8c7fdc6', 'dish', c_child, $gus271$The ingredients, and what cooks disagree about.$gus271$, $gus271$It is very typical in València to add snails, artichokes, or even duck.$gus271$),
    ('775e9d05-4587-5b40-bd6b-b1bc04d81fde', 'c82bb5f9-dc44-5d99-8e2a-2093b6bca8f3', 'dish', c_child, $gus271$The main ingredients of paella valenciana.$gus271$, $gus271$arroz rendondo, pollo, conejo, garrofó, judías y romero fresco.$gus271$);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_changed := v_changed + v_n;

    -- 4. THE PLACE, and the link to paella-valenciana.
    INSERT INTO public.dish_place_associations
      (id, dish_id, relationship_type, entity_kind, entity_id, explanation, provenance,
       evidence_status, research_outcome, review_state, publication_state)
    VALUES ('33204e67-f49a-5c81-a846-baf78c121287', c_dish, 'established_tradition', 'place', v_geo,
       $gus271$The Valencian government protects paella valenciana as cultural heritage, by a decree of 2021 printed in the state gazette.$gus271$, 'editorial',
       'evidenced', 'completed', 'accepted', 'published');
    INSERT INTO public.association_sources (association_id, source_id, locator, is_primary)
    VALUES ('33204e67-f49a-5c81-a846-baf78c121287', '2eba0486-65e8-5425-8535-8e80abc21940', $gus271$Se declara Bien de Interés Cultural Inmaterial, la paella valenciana$gus271$, true);
    INSERT INTO public.dish_relations (id, from_dish_id, to_dish_id, relation_type, relation_type_id, reason, is_symmetric, status, direction_known)
    VALUES ('4ddf8ca4-8ce4-570a-98cb-d5d638b5c3f9', c_dish, c_child, 'regional_variant_of', v_type,
       $gus271$The paella of Valencia, with chicken, rabbit and beans.$gus271$, false, 'active', true);
    v_changed := v_changed + 3;
  END IF;

  RAISE NOTICE 'gus-271: % row(s) landed this run', v_changed;

  -- THE PROOFS. Each one raises, so a failure rolls everything back.
  IF v_new AND (SELECT status FROM public.dishes WHERE id = c_dish) <> 'draft' THEN
    RAISE EXCEPTION 'P1: the new dish is visible';
  END IF;
  v_passed := v_passed + 1;

  IF v_new AND ((SELECT count(*) FROM public.dish_ingredients WHERE dish_id = c_child) <> 15
                OR EXISTS (SELECT 1 FROM public.dish_ingredients WHERE dish_id = c_dish)) THEN
    RAISE EXCEPTION 'P2: the ingredient list is not complete, or stands on the wrong page';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dishes d WHERE d.id = c_dish
              AND (d.short_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = c_dish AND s.field::text = 'short' AND s.locale = 'en')
                OR d.long_description IS DISTINCT FROM (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s
                     WHERE s.dish_id = c_dish AND s.field::text = 'long' AND s.locale = 'en'))) THEN
    RAISE EXCEPTION 'P3: the texts disagree with their sentences';
  END IF;
  v_passed := v_passed + 1;

  IF NOT EXISTS (SELECT 1 FROM public.dish_relations WHERE from_dish_id = c_dish AND to_dish_id = c_child AND relation_type = 'regional_variant_of') THEN
    RAISE EXCEPTION 'P4: the link to paella-valenciana is missing';
  END IF;
  v_passed := v_passed + 1;

  IF EXISTS (SELECT 1 FROM public.dish_place_associations WHERE dish_id = c_dish AND relationship_type = 'historical_emergence') THEN
    RAISE EXCEPTION 'P5: a place is called the origin';
  END IF;
  v_passed := v_passed + 1;

  IF v_new AND EXISTS (SELECT 1 FROM public.dishes d WHERE d.id = c_child AND d.short_description IS DISTINCT FROM
       (SELECT string_agg(s.text, '' ORDER BY s.position) FROM public.description_sentences s WHERE s.dish_id = c_child AND s.field::text = 'short' AND s.locale = 'en')) THEN
    RAISE EXCEPTION 'P6: the intro of paella-valenciana disagrees with its sentences';
  END IF;
  v_passed := v_passed + 1;

  RAISE NOTICE 'GUS271_PAELLA_FAMILY_DRAFT_PROOFS: % passed, 0 failed', v_passed;
END $$;

COMMIT;
